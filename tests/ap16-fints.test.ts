import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {fints} from '@betreuungsbuero/application/fints';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import {bankDirectory,fintsConfig} from '@betreuungsbuero/persistence/fints-process';
import type {BankReply,Challenge,FintsRequest,FintsResult,FintsTransport,Outcome} from '@betreuungsbuero/application/fints-ports';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';

const iban='DE12500105170648489890',receiver='DE89370400440532013000';
const account:FintsResult={type:'result',iban,holder:'Künstliches Testkonto',bic:'INGDDEFFXXX',currency:'EUR'};
const login={userId:'demo-kennung',customerId:'demo-kunde',pin:'niemals-speichern'};
const posting:BankTransaction={id:'ft:primary',bookingDate:'2004-01-31',valueDate:'2004-02-02',purpose:'Beispiel',counterparty:'Test',amount:'-0.01',currency:'EUR'};
const prompt=(kind:Challenge['kind']):Challenge=>({type:'challenge',kind,message:'Bankhinweis'});
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
function synthetic(){
 const actions:string[]=[],answers:string[]=[];
 let expected:BankReply[]=[],last:FintsRequest|undefined;
 const transport:FintsTransport={
  host(blz){assert.equal(blz,'50010517');return 'bank.invalid';},
  async open(request){
   assert.equal(request.pin,login.pin);assert.equal(request.iban,iban);
   last=request;actions.push(request.action);
   const sequence=expected;expected=[];
   return {async receive(answer){if(answer)answers.push(answer);const item=sequence.shift();if(!item)throw Error('offline');return item;},close(){}};
  }
 };
 return {transport,actions,answers,set(...rows:BankReply[]){expected=rows;},last:()=>last};
}
function question(o:Outcome,kind:string){
 assert.equal(o.type,'challenge');assert.equal(o.prompt.kind,kind);
 assert.doesNotMatch(JSON.stringify(o),/niemals-speichern|demo-kennung|demo-kunde|432109/);
 return o.token;
}
function done(o:Outcome){assert.equal(o.type,'done');return o;}

test('AP16 FinTS accepts only the operator directory and HTTPS endpoints',()=>{
 const directory=bankDirectory('10000000=Bank|Ort|ABC|09||https://secure.example.org/service|300|300|\n20000000=X|||||http://plain.example.org/',
   {'30000000':'https://custom.example.org/'});
 assert.equal(directory('10000000').hostname,'secure.example.org');
 assert.equal(directory('30000000').hostname,'custom.example.org');
 assert.throws(()=>directory('20000000'),status(422));
 for(const url of ['https://h:pw@example.org/','https://127.0.0.1/','https://[::1]/','http://example.org','https://example.org:8080/']){
   assert.throws(()=>bankDirectory('',{'10000000':url}));
 }
 assert.throws(()=>fintsConfig({java:'java',jar:'x.jar',productId:'X'}));
});

test('AP16 direct FinTS through PostgreSQL: access, old dates, migration, TAN and durable order guards',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),journal=fintsJournal(db.writerPool);
 let now=Date.now(),fallback=0;
 const legacy=finance(repo,{readTransactions:async key=>{fallback++;return {providerAccountKey:key,transactions:[]};},
   submitOrders:async()=>{fallback++;return {providerId:'forbidden'};}});
 const bank=synthetic(),api=fints(repo,journal,bank.transport,()=>now);t.after(()=>api.close());
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const newAccount=await legacy.change('editor',{caseId,expectedRevision:1,mutationId:randomUUID(),section:'accounts',entry:'new',action:'add',parent:'',reason:'',
  changes:{institution:'Testbank',iban,providerKey:'hibiscus:7'}});
 const entry=newAccount.entry,u={caseId,entry,actor:'editor',session:'private-session'};
 const initial=await repo.bankSync(u.actor,{caseId,entry,expectedRevision:newAccount.revision,mutationId:randomUUID()},
   {providerAccountKey:'hibiscus:7',transactions:[{...posting,id:'hx:1'},{...posting,id:'hx:2',amount:'10.00'}]});
 const start=async(action:string,fields:Record<string,string>={})=>api.perform(u,{action,revision:String((await api.view(u)).revision),...login,...fields});
 const answer=(token:string,value='yes')=>api.perform(u,{action:'answer',token,answer:value});
 const window={from:'1999-12-01',through:'2010-03-17'};

 await t.test('reject wrong case, view-only, spoofed binding, IBAN mismatch and replay',async()=>{
   await assert.rejects(api.view({...u,caseId:otherCaseId}),status(422));
   await assert.rejects(api.view({...u,actor:'reader'}),status(403));
    assert.throws(()=>legacy.change(u.actor,{caseId,entry,section:'accounts',parent:'',action:'change',expectedRevision:initial.revision,mutationId:randomUUID(),reason:'Test',changes:{fintsIban:iban}}),status(422));
   await assert.rejects(start('sync',window),status(409));assert.equal(bank.actions.length,0);
   bank.set({...account,iban:receiver});await assert.rejects(start('connect'),status(502));
   bank.set(prompt('push'),account);
   const token=question(await start('connect'),'push');
   await assert.rejects(api.perform({...u,session:'other'},{action:'answer',token,answer:'yes'}),status(409));
   const confirmation=question(await answer(token),'bind');
   await assert.rejects(answer(token),status(409));
   assert.equal((await api.view(u)).bound,false);done(await answer(confirmation));
   const view=await api.view(u);assert.equal(view.bound,true);
   await assert.rejects(legacy.sync(u.actor,{caseId,entry,expectedRevision:view.revision,mutationId:randomUUID()}),status(422));
   assert.equal(fallback,0);
 });
 await t.test('arbitrary historical windows, exact duplicate counts, explicit overlap review, date-filtered read-only history',async()=>{
   const response:FintsResult={...account,transactions:[posting,{...posting,id:'ft:second'},{...posting,id:'ft:conflict',amount:'10.00',purpose:'Andere Buchung'}],
     balance:'23.01',balanceDay:'2026-01-18'};
   bank.set({...prompt('method'),options:[{label:'chipTAN',value:'910'}]},prompt('tan'),response);
   const m=question(await start('sync',window),'method');assert.equal(bank.last()?.from,window.from);assert.equal(bank.last()?.through,window.through);
   await assert.rejects(answer(m,'999'),status(422));
   const tan=question(await answer(m,'910'),'tan');
   const choice=question(await answer(tan,'432109'),'reconcile');
   const imported=done(await answer(choice,'include'));
   assert.equal(imported.balance,'23.01');assert.equal((await api.view(u)).balance,'23.01');
   assert.deepEqual(imported.window,window);
   assert.equal((await legacy.transactions('reader',caseId,entry)).length,4);
   assert.equal((await legacy.bookingHistory('reader',caseId,entry,{from:'2004-01-31',through:'2004-01-31'})).rows.length,4);
   assert.equal((await legacy.bookingHistory('reader',caseId,entry,{from:'2004-02-01',through:'2004-02-01'})).rows.length,0);
   bank.set(response);assert.match(done(await start('sync',window)).message,/0 neu/);
   await assert.rejects(start('sync',{from:window.through,through:window.from}),status(422));
   bank.set({...account,transactions:[{...posting,bookingDate:'2011-01-01'}]});await assert.rejects(start('sync',window),status(502));
   assert.equal((await legacy.transactions('reader',caseId,entry)).length,4);
 });
 const target={name:'Ziel',iban:receiver,bic:'',amount:'1.01',purpose:'Synthetisch',debtorName:'Testkonto'};
 async function approve(){
   const id=randomUUID(),order={caseId,id,note:'',account:entry,action:'create',mutationId:randomUUID(),expectedRevision:(await api.view(u)).revision,
     payments:[{...target,debtorIban:iban,debtorBic:'',date:'2038-01-01',id:randomUUID()}]};
   const r=await legacy.order(u.actor,order);
   await legacy.order(u.actor,{...order,action:'approve',account:'',payments:[],mutationId:randomUUID(),expectedRevision:r.revision});
   return id;
 }
 await t.test('one confirmed transfer, no Hibiscus path, cancellation, VoP, push and parallel replay',async()=>{
   const orderId=await approve();
   await assert.rejects(legacy.order(u.actor,{caseId,id:orderId,account:'',action:'submit',payments:[],note:'',mutationId:randomUUID(),expectedRevision:(await api.view(u)).revision}),status(409));
   bank.set(prompt('send'));
   const cancel=question(await start('transfer',{orderId}),'send');
   done(await api.perform(u,{action:'cancel',token:cancel}));
   assert.equal((await repo.orders.get(u.actor,caseId,orderId)).state,'approved');
   bank.set(prompt('send'),prompt('vop'),prompt('push'),{...account,reference:'Transfer-1'});
   const send=question(await start('transfer',{orderId}),'send');
   const outstanding=answer(send);await assert.rejects(answer(send),status(409));
   const vop=question(await outstanding,'vop');
   assert.equal((await repo.orders.get(u.actor,caseId,orderId)).state,'unknown');
   const push=question(await answer(vop),'push');
   done(await answer(push));assert.equal((await repo.orders.get(u.actor,caseId,orderId)).state,'submitted');
   await assert.rejects(start('transfer',{orderId}),status(409));assert.equal(fallback,0);
 });
 await t.test('revocation after sending keeps a transfer blocked, expired TAN cannot resume',async()=>{
   const orderId=await approve();bank.set(prompt('send'),prompt('tan'),{...account,reference:'never'});
   const tan=question(await answer(question(await start('transfer',{orderId}),'send')),'tan');
   await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=false WHERE actor='editor'");
   await assert.rejects(answer(tan,'123456'),status(503));
   assert.equal((await repo.orders.get(u.actor,caseId,orderId)).state,'unknown');
   await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=true WHERE actor='editor'");
   bank.set(prompt('tan'));const expired=question(await start('list'),'tan');now+=360000;
   await assert.rejects(answer(expired,'123456'),status(409));assert.ok(!bank.answers.includes('123456'));
 });
 await t.test('bank standing orders require live snapshot, journal and distinct confirmation',async()=>{
   const form={...target,unit:'M',day:'3',interval:'1',first:'2038-03-03',last:''};
   const row={...target,id:'bank-7',unit:'M' as const,day:3,interval:1,first:form.first,last:''};
   bank.set(prompt('send'),{...account,reference:'bank-7'});
   done(await answer(question(await start('create',form),'send')));
   await assert.rejects(start('delete',{originalId:'bank-7',listToken:'missing'}),status(409));
   for(const action of ['edit','delete']){
     bank.set({...account,orders:[row]});
     const listToken=done(await start('list')).listToken!;
     bank.set(prompt('send'),{...account,reference:'bank-7'});
     const token=question(await start(action,{...(action==='edit'?form:{}),listToken,originalId:row.id}),'send');
     assert.equal(bank.last()?.original?.id,'bank-7');done(await answer(token));
   }
   bank.set(prompt('send'));
   await assert.rejects(answer(question(await start('create',form),'send')),status(503));
   const pending=await api.view(u);assert.equal(pending.pending.length,1);
   await assert.rejects(start('create',form),status(409));
   done(await api.perform(u,{action:'resolve',id:pending.pending[0].id,note:'Bankbestand manuell abgeglichen',revision:String(pending.revision)}));
   assert.equal((await api.view(u)).pending.length,0);
 });
 const meta=await db.pool.query("SELECT jsonb_agg(r) records FROM poc_receipts r WHERE case_id=$1",[caseId]);
 assert.doesNotMatch(JSON.stringify(meta.rows),/niemals-speichern|demo-kennung|432109|private-session/);
});
