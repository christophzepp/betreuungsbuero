import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {action,loader} from '../apps/web/routes/banking.ts';
import {financeRuntime} from '../ops/finance-runtime.ts';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {bankingCenter,bankObserver} from '@betreuungsbuero/persistence/banking-center';
import {fintsConfig} from '@betreuungsbuero/persistence/fints-process';
import {accountSeq,type CenterAccount,type CenterOrder} from '@betreuungsbuero/contracts/banking-center';
import {analyze,expectations,topics} from '@betreuungsbuero/application/banking-center';
import {installments,uncovered,paymentStatus} from '@betreuungsbuero/domain/banking-center';
import {officeFixture} from './helpers/office-fixture.ts';
import {officeBankRuntime} from '../ops/office-runtime.ts';
const today='2026-03-20',w={from:'2026-01-01',through:today},filter={...w,today,days:7,floor:'0'};
const iban='DE12500105170648489890',second='DE89370400440532013000';
function key(a:CenterAccount){
 const {cid,entry,office,revision,iban}=a;
 return {cid,entry,office,revision,iban,seq:accountSeq(a)};
}
const order={id:randomUUID(),state:'draft',payments:[{name:'Firma',amount:'100.20',date:today,id:randomUUID(),purpose:'Test'}]} as CenterOrder;
function sample():CenterAccount{
 return {cid:caseId,office:false,entry:'ref:'+randomUUID(),title:'Musterfall',revision:1,iban,institution:'Test',balance:'90.00',
  day:today,bound:true,provider:'fints:'+iban,manager:true,events:[],periodCount:0,report:false,movement:'0',pending:1,canPay:true,
  orders:[order],recent:[],debts:[{status:'ratenzahlung',glaeubiger:'Gläubiger',hauptforderung:'100.00',ratenhoehe:'10.00',
   ratenbeginn:'2026-01-31',ratenintervall:'monatlich',payments:[{datum:'2026-02-01',betrag:'14.30'}]}]};
}
test('Banking center separates permissions, source identities, overlaps and complete period exports',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),finance=await financeRuntime(db.writerPool);
 const banking=bankingCenter(db.writerPool,undefined,false),actor='editor';
 const origin='https://example.invalid',csrf='token';
 const args=(query='',fields?:Record<string,string>)=>{
  const url=new URL('/banking'+query,origin);
  const context=createAppContext({actor,csrf,origin,banking,finance,closeUnreadBody(){}} as AppContext);
  return {context,url,params:{},pattern:'/banking',request:new Request(url,fields?{method:'POST',headers:{origin},body:new URLSearchParams({csrf,...fields})}:undefined)};
 };
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 async function add(id:string,iban:string,providerKey:string){
   return repo.change(actor,{caseId:id,expectedRevision:1,mutationId:randomUUID(),section:'accounts',entry:'new',action:'add',parent:'',reason:'',
     changes:{institution:'Testbank',iban,providerKey,fintsIban:iban}});
 }
 const acc=await add(caseId,iban,'fints:'+iban);
 await add(otherCaseId,second,'hibiscus:2');
 const list=(who=actor)=>banking.list(who,w,today);
 const first=await list();
 assert.equal(first.length,2);assert.equal((await list('reader')).length,1);assert.equal((await list('unknown')).length,0);
 assert.equal(first[0].entry,acc.entry);
 await assert.rejects(banking.group('reader',[key(first[0])],'Zugang'));
 await assert.rejects(banking.group(actor,first.map(key),'Gemischt'));
 await assert.rejects(db.writerPool.query('SELECT * FROM poc_banking_log'),/permission denied/);
 const login=await action(args('?tab=connect',{op:'group',alias:'Meine Sparkasse',account:JSON.stringify(key(first[0]))}));
 assert.equal(login.status,302);
 assert.equal((await action(args('',{csrf:'wrong',op:'group'}))).status,403);
 assert.equal((await list())[0].events[0].item.alias,'Meine Sparkasse');
 assert.equal((await list('reader'))[0].events.length,0);
 await assert.rejects(banking.group(actor,[key(first[0])],'Veraltet'));
 const items=Array.from({length:115},(_,i)=>({id:'ft:'+i,bookingDate:today,valueDate:today,counterparty:'Firma',amount:'1.00',
   purpose:i===114?'=SUM(1)':'Beispiel '+i,currency:'EUR' as const}));
 await repo.bankSync(actor,{caseId,entry:acc.entry,expectedRevision:acc.revision,mutationId:randomUUID(),window:w},
  {providerAccountKey:'fints:'+iban,transactions:items});
 const observer=bankObserver(db.writerPool,false);
 await observer(actor,caseId,acc.entry,{iban,...w,capabilities:['sync','transfer'],gaps:[{from:w.from,through:'2026-01-09',reason:'retention'}]});
 const a=(await list())[0];
 assert.equal(a.periodCount,115);assert.equal(Number(a.movement),115);assert.equal(a.recent.length,115);
 assert.deepEqual(uncovered(a,w.from,today),[{from:w.from,through:'2026-01-09'}]);
 await banking.change(actor,key(a),{op:'verify',...w,opening:'10,00',closing:'124,99'});
 const updated=(await list())[0];
 assert.equal(analyze(updated,filter).difference,1n);
 await banking.change(actor,key(updated),{op:'expect',kind:'pension',amount:'1550,20',match:'Rente',due:'12',start:'2026-01'});
 const current=(await list())[0];
 assert.ok(analyze(current,filter).notes.find(n=>n.topic==='pension'));
 await banking.change(actor,key(current),{op:'remove',id:expectations(current)[0].id});
 assert.deepEqual(expectations((await list())[0]),[]);
 await observer(actor,caseId,acc.entry,{iban,from:w.from,through:'2026-01-09'});
 assert.deepEqual(uncovered((await list())[0],w.from,today),[]);
 for(const tab of ['overview','review','connect','payments','directory']){
   const res=await loader(args('?tab='+tab));assert.equal(res.status,200);assert.match(await res.text(),/Banking-Zentrale/);
 }
 const query='?'+new URLSearchParams({cid:caseId,entry:acc.entry,office:'false',...w})+'&export=';
 const csv=await loader(args(query+'csv'));assert.equal(csv.status,200);
 const data=await csv.text();assert.match(data,/115 Positionen/);assert.match(data,/'=SUM/);assert.match(data,/ft:114/);
 const pdf=await loader(args(query+'pdf'));assert.equal(pdf.status,200);assert.equal((await pdf.text()).slice(0,4),'%PDF');
 await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);
 assert.equal((await list()).length,1);assert.equal((await loader(args(query+'csv'))).status,404);
 await assert.rejects(banking.change(actor,key(current),{op:'alias',alias:'No access'}));
});
test('Office journal and workspace selection require separate office entitlement',async t=>{
 const {db}=await officeFixture(t),actor='editor',id=randomUUID();
 const api=officeBankRuntime(db.writerPool);
 t.after(()=>api.close());
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true)");
 await api.add(actor,{id,iban,institution:'Institut',holder:'Büro',category:'geschaeftlich'});
 const office=bankingCenter(db.writerPool,undefined,true),without=bankingCenter(db.writerPool,undefined,false);
 const [a]=await office.list(actor,w,today);
 assert.equal(a.cid,id);assert.equal(a.office,true);
 await office.group(actor,[key(a)],'Kanzlei');
 assert.equal((await without.list(actor,w,today)).length,0);
 assert.throws(()=>without.export(actor,key(a),w));
 await db.pool.query("UPDATE poc_office_grants SET enabled=false WHERE actor='editor'");
 assert.equal((await office.list(actor,w,today)).length,0);
});
test('Warnings distinguish missing coverage, inferred income, expenses, rates, unknown payments and reversals',()=>{
 const a=sample();
 for(const [name,amount] of [['Jobcenter','10.00'],['Rentenservice','20.00'],['Miete','-10.00'],['Strom','-20.00']]){
  for(const month of ['01','02'])a.recent.push({id:randomUUID(),amount,counterparty:name,purpose:'Test',bookingDate:'2026-'+month+'-01'});
 }
 const result=analyze(a,filter);
 const seen=new Set(result.notes.map(n=>n.topic));
 for(const k of Object.keys(topics))if(k!=='other')assert.ok(seen.has(k as keyof typeof topics),k);
 assert.match(installments(a.debts,today)[0],/5,70/);
 a.recent.push({...a.recent[0],id:randomUUID(),bookingDate:today});
 assert.ok(!analyze(a,filter).notes.some(n=>n.topic==='benefit'));
 assert.equal(paymentStatus(a,{...order,state:'approved'},today).state,'due');
 const annotated:CenterAccount={...a,events:[{kind:'decision',seq:'100',at:today,item:{id:order.id,proof:{id:order.id,status:'returned',note:'Rückgabe laut Beleg'}}},...a.events]};
 assert.equal(paymentStatus(annotated,{...order,state:'unknown'},today).state,'unknown');
 assert.equal(paymentStatus(annotated,{...order,state:'submitted'},today).state,'returned');
 assert.equal(paymentStatus(a,{...order,state:'submitted'},today).state,'submitted');
 assert.equal(paymentStatus(a,{...order,state:'submitted',booking:{id:'b',date:today,exact:true}},today).state,'executed');
 assert.equal(paymentStatus(a,{...order,state:'unknown',booking:{id:'b',date:today,exact:true}},today).state,'unknown');
 assert.throws(()=>fintsConfig({java:'/java',jar:'/a.jar',productId:'EIGENE_PRODUKTKENNUNG'}));
});

test('Cross-case group suggestions and batch status notes remain account-scoped and preserve the dispatch lock',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const actor='editor',repo=postgresFinance(db.writerPool),finance=await financeRuntime(db.writerPool);
 const banking=bankingCenter(db.writerPool,undefined,false),list=()=>banking.list(actor,w,today);
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const iban2='DE'+String(98n-BigInt('500105170648489891131400')%97n).padStart(2,'0')+'500105170648489891';
 for(const [id,number] of [[caseId,iban],[otherCaseId,iban2]]){
  await repo.change(actor,{caseId:id,expectedRevision:1,mutationId:randomUUID(),section:'accounts',entry:'new',action:'add',parent:'',reason:'',
    changes:{institution:'Testbank',iban:number,...(id===caseId?{providerKey:'fints:'+iban,fintsIban:iban}:{})}});
 }
 const [a,b]=await list();
 await bankObserver(db.writerPool,false)(actor,caseId,a.entry,{iban,availableIbans:[iban,iban2,second]});
 const seen=await list();
 assert.equal(seen[1].events[0].kind,'suggest');
 assert.ok(!JSON.stringify(seen).includes(second));
 await assert.rejects(banking.group(actor,[key(a),key(b)],'Alt'));
 await banking.group(actor,seen.map(key),'Testverbund');
 for(const item of await list())assert.equal(item.events[0].item.alias,'Testverbund');
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const id=randomUUID(),payments=['Nord','Süd'].map(name=>({id:randomUUID(),date,name,iban:second,bic:'',amount:'7.25',purpose:'Beispiel',
   debtorName:'Test',debtorIban:iban,debtorBic:''}));
 const receipt=await finance.order(actor,{caseId,expectedRevision:a.revision,mutationId:randomUUID(),action:'create',account:a.entry,id,payments,note:'',batch:true});
 assert.equal((await list())[0].orders[0].payments.length,2);
 const record={op:'decision',id,status:'returned',note:'Rückgabe laut Beleg'};
 await assert.rejects(banking.change(actor,key((await list())[0]),record),{status:403});
 const base={caseId,account:'',id,payments:[],note:''};
 const approved=await finance.order(actor,{...base,expectedRevision:receipt.revision,mutationId:randomUUID(),action:'approve'});
 const token=randomUUID();
 await repo.orders.change(actor,{...base,action:'submit',expectedRevision:approved.revision,mutationId:randomUUID()},token);
 const uncertain=(await list())[0];
 await banking.change(actor,key(uncertain),record);
 assert.equal(analyze((await list())[0],filter).orders[0].state,'unknown');
 await repo.orders.finish(caseId,id,token,'SYNTHETIC');
 const after=(await list())[0];assert.equal(after.orders[0].state,'submitted');
 assert.equal(analyze(after,filter).orders[0].state,'returned');
 await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=false WHERE actor='editor'");
 await assert.rejects(banking.change(actor,key(after),{...record,status:'executed'}),{status:403});
});


test('Office group payments retain a single bank submission and a separate, revocable status note',async t=>{
 const {db}=await officeFixture(t),actor='editor';
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const cid=randomUUID(),entry='ref:'+cid,session={actor,caseId:cid,entry,session:'fixture'};
 const result={type:'result' as const,iban,holder:'Test',bic:'INGDDEFFXXX',currency:'EUR' as const};
 let sent=0;
 const id=randomUUID(),reference='SF'+id.replaceAll('-','');
 const api=officeBankRuntime(db.writerPool,{host:()=>'example.invalid',async open(request){
   if(request.action==='connect')return {close(){},async receive(){return result;}};
   assert.equal(request.action,'batch');assert.equal(request.batchId,id);
   assert.equal(request.payments?.length,2);
   return {close(){},async receive(answer){
    if(!answer)return {type:'challenge',kind:'send',message:'Senden?'};
    assert.equal(answer,'yes');sent++;return {...result,reference};
   }};
 }});
 t.after(()=>api.close());
 const revision=async()=> (await api.accounts(actor,cid)).accounts[0].revision;
 await api.add(actor,{id:cid,iban,institution:'Test',holder:'Büro',category:'geschaeftlich'});
 const perform=async(action:string,fields:Record<string,string>={})=>api.direct!.perform(session,{action,revision:String(await revision()),userId:'synthetic',pin:'synthetic',...fields});
 const bind=await perform('connect');assert.equal(bind.type,'challenge');
 assert.equal((await api.direct!.perform(session,{action:'answer',token:bind.token,answer:'yes'})).type,'done');
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const payments=['Eins','Zwei'].map(name=>({id:randomUUID(),date,name,iban:second,bic:'',amount:'7.25',purpose:'Test',debtorName:'Test',debtorIban:iban,debtorBic:''}));
 const make={caseId:cid,account:entry,id,payments,note:'',batch:true,expectedRevision:await revision(),action:'create',mutationId:randomUUID()};
 await api.order(actor,make);await assert.rejects(api.order(actor,make),{status:412});
 const orders=await api.orders(actor,cid);assert.equal(orders.length,1);assert.equal(orders[0].batch,true);
 await api.order(actor,{caseId:cid,account:'',id,payments:[],note:'',action:'approve',mutationId:randomUUID(),expectedRevision:await revision()});
 const prompt=await perform('transfer',{orderId:id});assert.equal(prompt.type,'challenge');assert.equal(prompt.prompt.kind,'send');assert.equal(sent,0);
 const confirm=()=>api.direct!.perform(session,{action:'answer',token:prompt.token,answer:'yes'});
 assert.equal((await confirm()).type,'done');await assert.rejects(confirm());assert.equal(sent,1);
 const c=bankingCenter(db.writerPool,undefined,true),list=async()=>(await c.list(actor,w,today))[0];
 const a=await list();assert.equal(a.orders[0].payments.length,2);assert.equal(a.orders[0].state,'submitted');
 await c.change(actor,key(a),{op:'decision',id,status:'rejected',note:'Ablehnung laut Auszug'});
 const after=await list();assert.equal(analyze(after,filter).orders[0].state,'rejected');
 await c.change(actor,key(after),{op:'decision',id,status:'clear',note:'Neue Auskunft einholen'});
 assert.equal(analyze(await list(),filter).orders[0].state,'submitted');
 await assert.rejects(perform('transfer',{orderId:id}));assert.equal(sent,1);
});

