import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {action,loader} from '../apps/web/routes/office-bank.ts';
import {loader as registry} from '../apps/web/routes/office.ts';
import {financeRuntime} from '../ops/finance-runtime.ts';
import {caseListBody} from '../apps/web/case-list-html.ts';
import {caseQuery} from '@betreuungsbuero/contracts/cases';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import {identityAuthorize} from '../apps/server/identity-policy.ts';
import {identityFixture} from './helpers/identity-fixture.ts';
import {officeFixture} from './helpers/office-fixture.ts';
import {caseId} from '../tools/test-lab/fixture.ts';
import {officeBankRuntime} from '../ops/office-runtime.ts';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import type {BankReply,FintsTransport,FintsResult,Outcome} from '@betreuungsbuero/application/fints-ports';

const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
const iban='DE12500105170648489890',receiver='DE89370400440532013000';
const account:FintsResult={type:'result',iban,holder:'Testbüro',bic:'INGDDEFFXXX',currency:'EUR'};
const send:BankReply={type:'challenge',kind:'send',message:'Senden?'};
function token(o:Outcome,kind:string){assert.equal(o.type,'challenge');assert.equal(o.prompt.kind,kind);return o.token;}
function done(o:Outcome){assert.equal(o.type,'done');return o;}

test('AP16 office accounts use separate grants, payment journal, publication and matching',{timeout:90000},async t=>{
 const {db,service,save,change}=await officeFixture(t),actor='editor';
 let queue:BankReply[]=[];
 const transport:FintsTransport={host:()=> 'bank.invalid',async open(request){
  assert.equal(request.iban,iban);const rows=queue;queue=[];
  return {close(){},async receive(){const item=rows.shift();if(!item)throw Error('offline');return item;}};
 }};
 const api=officeBankRuntime(db.writerPool,transport),live=api.direct!;
 t.after(()=>api.close());
 const id=randomUUID(),entry='ref:'+id,s={actor,caseId:id,entry,session:'private-session'};
 const origin='https://office.example.invalid',output=await financeRuntime(db.writerPool);
 const args=(user:string,path:string,init?:RequestInit)=>{
  const context=createAppContext({actor:user,csrf:s.session,origin,officeBank:api,office:service,finance:output,closeUnreadBody(){}} as AppContext);
  const url=new URL(origin+path);return {context,params:{},url,pattern:'/buero-bank',request:new Request(url,init)};
 };
 const get=(user:string,suffix='')=>loader(args(user,'/buero-bank'+suffix));
 const suffix='?entry='+encodeURIComponent(entry);
 const post=(fields:Record<string,string>,url='')=>action(args(actor,'/buero-bank'+url,
  {method:'POST',headers:{origin},body:new URLSearchParams({csrf:s.session,entry,...fields})}));
 const input={id,iban,institution:'Testbank',holder:'Büro',category:'geschaeftlich'};
 const revision=async()=> (await api.accounts(actor,id)).accounts[0].revision;
 const start=async(action:string,fields:Record<string,string>={})=>live.perform(s,{action,revision:String(await revision()),
   userId:'test-kennung',pin:'test-secret',...fields});
 const answer=(token:string,answer='yes')=>live.perform(s,{action:'answer',token,answer});
 const window={from:'2004-01-03',through:'2011-01-01'},day='2005-07-04';
 await assert.rejects(api.accounts(actor),status(403));
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,true);INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 await assert.rejects(api.accounts('reader'),status(403));
 assert.equal((await get('reader')).status,403);
 assert.equal((await post({action:'add',csrf:'wrong'})).status,403);
 const first=await api.add(actor,{...input,id:randomUUID()});
 await api.discard(actor,first,1);
 await assert.rejects(api.accounts(actor,first),status(404));
 await api.add(actor,input);
 await assert.rejects(db.writerPool.query('SELECT * FROM poc_office_bank_accounts'),/permission denied/);
 await assert.rejects(db.writerPool.query('DELETE FROM poc_office_bank_orders'),/permission denied/);
 const finance=postgresFinance(db.writerPool);
 const addCase=(value:string)=>finance.change(actor,{caseId,mutationId:randomUUID(),section:'accounts',entry:'new',action:'add',parent:'',reason:'',
  expectedRevision:1,changes:{iban:value,institution:'Fallbank'}});
 await assert.rejects(addCase('DE12 5001 0517 0648 4898 90'),status(409));
 await addCase(receiver);
 await assert.rejects(api.add(actor,{...input,id:randomUUID(),iban:receiver}),status(409));
 await assert.rejects(live.view({...s,entry:'ref:'+caseId}),status(409));
 queue=[account];
 done(await answer(token(await start('connect'),'bind')));
 await assert.rejects(api.discard(actor,id,await revision()),status(409));
 const t1={id:'ft:1',bookingDate:day,valueDate:day,amount:'125.00',currency:'EUR' as const,counterparty:'Firma',purpose:'Rechnung 001-2005'};
 const t2={...t1,id:'ft:2',amount:'-31.70',purpose:'Ausgabe'};
 const response={...account,transactions:[t1,t2],balance:'93.30',balanceDay:day};
 queue=[response];done(await start('sync',window));
 queue=[response];assert.match(done(await start('sync',window)).message,/0 neu/);
 assert.equal((await api.accounts(actor,id)).accounts[0].balance,'93.30');
 const listing=await get(actor);
 assert.equal(listing.status,200);assert.match(await listing.text(),/Onlinebanking öffnen/);
 const synced=await get(actor,suffix+'&tab=history');
 assert.equal(synced.status,200);const html=await synced.text();assert.match(html,/Ausgabe/);assert.doesNotMatch(html,/\/faelle/);
 const csv=await get(actor,suffix+'&tab=history&export=csv');assert.equal(csv.status,200);assert.match(await csv.text(),/Ausgabe/);
 const pdf=await get(actor,suffix+'&tab=history&export=pdf');assert.equal(pdf.status,200);assert.equal((await pdf.text()).slice(0,4),'%PDF');
 const draft=await post({revision:String(await revision()),text:'Empfänger: Beispiel GmbH\nIBAN: '+receiver+'\nGesamtbetrag: 125,00 EUR'},'?invoice=1');
 assert.equal(draft.status,200);const prepared=await draft.text();
 assert.match(prepared,/Beispiel GmbH/);assert.match(prepared,/125,00/);assert.doesNotMatch(prepared,/\/faelle/);
 assert.equal((await api.orders(actor,id)).length,0);
 assert.equal((await service.read(actor,'transaction')).items.length,0);
 assert.equal((await api.history(actor,id,{from:'2007-01-01',through:'2007-01-01'})).items.length,0);
 const old=await save('transaction',{day,amount:t2.amount,title:'Frühere Hibiscus-Buchung'});
 const rows=(await api.history(actor,id,window)).items;
 const income=rows.find(x=>x.data.id===t1.id)!,expense=rows.find(x=>x.data.id===t2.id)!;
 assert.equal(expense.matches[0].id,old);
 const prior=await revision();
 await assert.rejects(api.publish(actor,id,prior,[{id:income.id,choice:''},{id:expense.id,choice:''}]),status(409));
 assert.equal((await service.read(actor,'transaction')).items.length,1);
 const published=await api.publish(actor,id,prior,[{id:income.id,choice:''},{id:expense.id,choice:old}]);
 assert.equal(published[1],old);assert.equal((await service.read(actor,'transaction')).items.length,2);
 await assert.rejects(api.publish(actor,id,await revision(),[{id:income.id,choice:''}]),status(409));
 await assert.rejects(change('remove',published[0]),status(409));
 const receiptForm=await registry({...args(actor,'/buero/receipt?entry=new&transactionId='+old),params:{kind:'receipt'}});
 assert.equal(receiptForm.status,200);assert.match(await receiptForm.text(),/Vorschlag aus der Buchung/);
 const invoice=await save('invoice',{day}),receipt=await save('receipt',{day,transactionId:old});
 await change('issue',invoice);
 assert.equal((await service.detail(actor,receipt)).references?.transaction?.id,old);
 const [proposal]=(await service.suggestions(actor)).proposals;
 assert.equal(proposal.transactionId,published[0]);assert.equal(proposal.invoiceId,invoice);
 await change('payment',invoice,{transactionId:published[0],amount:t1.amount,day,paymentId:randomUUID()});
 assert.equal((await service.suggestions(actor)).proposals.length,0);
 // Direct feed first. One conflicting file row must be reviewed before any new row is committed.
 const mt=':20:Test\n:25:'+iban+'\n:28C:1/1\n:60F:C050701EUR200,00\n:61:050704D31,70NTRFNONREF//BANKREF\n:86:105?20Unterschied?32Firma'+
  '\n:61:120103D5,50NTRFNONREF//NR2\n:86:105?20Datei?32Firma\n:62F:C120103EUR162,80\n-}';
 const upload=async(data:Record<string,string>)=>post({mutationId:randomUUID(),revision:String(await revision()),...data},'?statement=1');
 const review=await upload({text:mt});assert.equal(review.status,200);assert.match(await review.text(),/Zuordnung auswählen/);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_office_bank_files')).rows[0].n,'0');
 assert.equal((await upload({original:Buffer.from(mt).toString('base64url'),decisions:'[]',answer:t2.id})).status,303);
 assert.equal((await upload({text:mt})).status,303);
 assert.equal((await upload({text:mt.replace(iban,receiver)})).status,422);
 assert.equal((await upload({text:mt.replace('D5,50','D5,51')})).status,409);
 assert.equal((await db.pool.query('SELECT original FROM poc_office_bank_files')).rows[0].original,mt);
 // File first. A later FinTS import must retain the file's original identifier and link the FinTS ID once.
 const day2='2012-01-03',fileRange={from:day2,through:day2};
 const t3={...t2,id:'ft:file',amount:'-5.50',bookingDate:day2,valueDate:day2,purpose:'Datei'};
 queue=[{...account,transactions:[t3]}];done(await start('sync',fileRange));
 queue=[{...account,transactions:[t3]}];assert.match(done(await start('sync',fileRange)).message,/0 neu/);
 const fileRows=(await api.history(actor,id,fileRange)).items;
 assert.equal(fileRows.length,1);assert.equal(fileRows[0].data.id,'mt940:ref:NR2');
 const {rows:[file]}=await db.pool.query("SELECT links FROM poc_office_bank_rows WHERE id=$1",[fileRows[0].id]);assert.deepEqual(file.links.ft,t3);
 const target={name:'Ziel',iban:receiver,bic:'',amount:'1.01',purpose:'Test',debtorName:'Büro'};
 const payment={...target,debtorIban:iban,debtorBic:'',date:'2038-01-01',id:randomUUID()};
 const cmd={caseId:id,id:payment.id,mutationId:randomUUID(),expectedRevision:await revision(),action:'create',account:entry,
   payments:[payment],note:'',recurrence:{interval:'monatlich',through:'2038-03-01'}};
 const saved=await api.order(actor,cmd);
 assert.equal((await api.orders(actor,id)).length,3);
 await assert.rejects(api.order(actor,cmd),status(412));
 const approve=async(orderId:string)=>api.order(actor,{caseId:id,id:orderId,mutationId:randomUUID(),
   expectedRevision:await revision(),action:'approve',account:'',payments:[],note:''});
 await approve(saved.orderId);
 const next=async(orderId:string)=>answer(token(await start('transfer',{orderId}),'send'));
 queue=[send,{type:'challenge',kind:'push',message:'App'}, {...account,reference:'BANK-1'}];
 done(await answer(token(await next(saved.orderId),'push')));
 await assert.rejects(start('transfer',{orderId:saved.orderId}),status(409));
 const second=(await api.orders(actor,id)).find(o=>o.state==='draft')!;
 await approve(second.id);queue=[send,{type:'challenge',kind:'tan',message:'TAN'},{...account,reference:'invalid'}];
 const tan=token(await next(second.id),'tan');
 await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=false WHERE actor='editor'");
 await assert.rejects(answer(tan,'123456'),status(503));
 assert.equal((await api.orders(actor,id)).find(o=>o.id===second.id)?.state,'unknown');
 await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=true WHERE actor='editor'");
 const checkBooking=async(id:string,day:string,ref:string,destination=receiver)=>{
  queue=[{...account,transactions:[{...t2,id,amount:'-1.01',bookingDate:day,valueDate:day,purpose:'Auftrag '+id}],
   references:[{id,endToEndId:ref,iban:destination}]}];
  done(await start('sync',{from:day,through:day}));
 };
 const find=async(key:string)=>(await api.orders(actor,id)).find(o=>o.id===key)!;
 const ref='SF'+payment.id.replaceAll('-','');
 await checkBooking('ft:foreign','2038-01-01',ref,iban);
 await checkBooking('ft:mismatch','2038-01-01','unrelated');
 await checkBooking('ft:late','2038-01-16','');
 assert.equal((await find(saved.orderId)).booking,undefined);
 await checkBooking('ft:similar','2038-01-15','');
 assert.equal((await find(saved.orderId)).booking?.exact,false);
 await checkBooking('ft:ambiguous','2038-01-04','');
 assert.equal((await find(saved.orderId)).booking,undefined);
 await checkBooking('ft:exact','2038-01-04',ref);
 const match=await find(saved.orderId);assert.equal(match.booking?.exact,true);assert.equal(match.state,'submitted');
 const orderPage=await get(actor,suffix+'&tab=orders');
 assert.match(await orderPage.text(),/Umsatz mit passender Ende-zu-Ende-Referenz/);
 const single=await get(actor,suffix+'&tab=history&booking='+match.booking?.id);
 const detail=await single.text();assert.match(detail,/Auftrag ft:exact/);assert.doesNotMatch(detail,/Auftrag ft:ambiguous/);
 await checkBooking('ft:duplicate','2038-01-04',ref);
 assert.equal((await find(saved.orderId)).booking,undefined);
 const standing={...target,unit:'M',day:'3',interval:'1',first:'2038-03-03',last:''};
 queue=[send,{...account,reference:'B-1'}];done(await answer(token(await start('create',standing),'send')));
 queue=[send];await assert.rejects(answer(token(await start('create',standing),'send')),status(503));
 const pending=await live.view(s);assert.equal(pending.pending.length,1);
 await assert.rejects(start('create',standing),status(409));
 done(await live.perform(s,{action:'resolve',id:pending.pending[0].id,note:'Abgeglichen',revision:String(pending.revision)}));
 assert.equal((await live.view(s)).pending.length,0);
 const formId=randomUUID();
 const preview=await post({...target,action:'draft',id:formId,mutationId:randomUUID(),revision:String(await revision()),
  amount:'6,5',date:'2038-01-31',interval:'monatlich',through:'2038-03-31'});
 assert.equal(preview.status,200);assert.match(await preview.text(),/28.02.2038[^]*31.03.2038/);
 assert.equal((await api.orders(actor,id)).some(o=>o.id===formId),false);
 const localDraft=await post({...target,action:'draft',id:formId,mutationId:randomUUID(),revision:String(await revision()),
  amount:'6,5',date:'2038-05-01',interval:'',through:''});
 assert.equal(localDraft.status,200);assert.match(await localDraft.text(),/6,50 EUR/);
 const confirmed=await post({action:'approve',id:formId,mutationId:randomUUID(),revision:String(await revision())});
 assert.equal(confirmed.status,303);assert.ok(confirmed.headers.get('Location')?.startsWith('/buero-bank?'));
 queue=[send];const prompt=await post({action:'transfer',revision:String(await revision()),userId:'synthetic',pin:'synthetic-pin',orderId:formId});
 assert.equal(prompt.status,200);const summary=await prompt.text();assert.doesNotMatch(summary,/synthetic-pin|\/faelle/);
 const challenge=/name="token" value="([^"]+)"/.exec(summary);assert.ok(challenge);
 assert.equal((await post({action:'cancel',token:challenge[1]})).status,200);
 assert.equal((await find(formId)).state,'approved');
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_orders')).rows[0].n,'0');
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_bank_transactions')).rows[0].n,'0');
 await db.pool.query("UPDATE poc_bank_grants SET can_manage=false WHERE actor='editor'");
 const readOnly=await get(actor);assert.equal(readOnly.status,200);
 const listingView=await readOnly.text();assert.match(listingView,/Gespeicherte Umsätze/);
 assert.doesNotMatch(listingView,/Onlinebanking öffnen|Bürokonto hinzufügen/);assert.equal((await get(actor,suffix)).status,403);
 assert.equal((await api.history(actor,id,window)).items.length,2);await assert.rejects(live.view(s),status(403));
});

test('AP16 office finance and bank permissions work independently of case access',async t=>{
 const {db,user,services}=await identityFixture(t);
 const api=officeBankRuntime(db.writerPool);t.after(()=>api.close());
 const permissions={...emptyPermissions(),viewFinance:true,editFinance:true,menuOfficeOrganization:true,menuOfficeFinance:true,
  viewBankData:true,manageBankConnections:true,initiatePayments:true};
 const grant=(key?:keyof typeof permissions)=>user('9',{onlineAllowed:true,permissions:key?{...permissions,[key]:false}:permissions});
 await grant();const principal=await services.identity.user('9');
 assert.equal(principal.permissions.viewCases,false);identityAuthorize(principal,'/buero-bank','GET');
 const page=await api.accounts('9');assert.ok(page.canPay&&page.canManage);
 for(const key of ['menuOfficeOrganization','menuOfficeFinance','viewFinance','viewBankData'] as const){
  await grant(key);await assert.rejects(api.accounts('9'),status(403));
  if(key.startsWith('menu')){
   const denial=await services.identity.user('9');assert.throws(()=>identityAuthorize(denial,'/buero-bank','GET'),status(403));
  }
 }
 await grant('manageBankConnections');assert.equal((await api.accounts('9')).canManage,false);
 await grant('initiatePayments');assert.equal((await api.accounts('9')).canPay,false);
 const menu=(enabled:boolean)=>caseListBody({items:[],canManage:false,next:null,total:0},caseQuery(new URLSearchParams()),'csrf',null,null,enabled);
 assert.match(menu(true),/href="\/buero-bank"/);assert.doesNotMatch(menu(false),/href="\/buero-bank"/);
});
