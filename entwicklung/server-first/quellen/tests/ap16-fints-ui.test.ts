import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import type {Challenge,Fints,FintsView,Standing,Outcome} from '@betreuungsbuero/application/fints-ports';
import type {OrderCommand} from '@betreuungsbuero/contracts/finance-orders';
import {action,loader} from '../apps/web/routes/finance-fints.ts';
import {loader as orders} from '../apps/web/routes/finance-orders.ts';
import {loader as finance} from '../apps/web/routes/finance.ts';

const caseId=randomUUID(),entry='ref:'+randomUUID(),csrf='test.session',origin='https://office.example.invalid';
const path=`/faelle/${caseId}/onlinebanking`;
const basic:FintsView={title:'Testfall',iban:'DE12500105170648489890',institution:'Bank <script>',holder:'Test',revision:2,
 blz:'50010517',host:'bank.example.invalid',bound:true,canPay:true,pending:[]};
const order:Standing={id:'X"<>&',name:'Ziel',iban:'DE89370400440532013000',bic:'',amount:'131.90',purpose:'Miete',unit:'M',day:2,interval:1,first:'2027-01-02',last:''};
const tx={bookingDate:'2005-05-01',valueDate:'2005-05-02',amount:'-131.90',currency:'EUR' as const,counterparty:'<Konto>',purpose:'<img onerror=x>'};
const login={userId:'synthetic-login',customerId:'synthetic-id',pin:'synthetic-pin',revision:'2'};
const selection={type:'challenge' as const,token:randomUUID(),summary:'Referenz <Test>',sent:false};
function fixture(view=basic,financial?:unknown){
 const requests:Record<string,string>[]=[];
 let result:Outcome={type:'done',message:'Erledigt'};
 const fints:Fints={
  async view(){return view;},close(){},
  async perform(scope,input){
   assert.deepEqual(scope,{actor:'editor',session:csrf,caseId,entry});
   requests.push(input);
   if(input.answer==='unexpected')throw Error('Do not reflect '+input.answer);
   return result;
  }
 };
 const context=createAppContext({actor:'editor',csrf,origin,closeUnreadBody(){},fints,finance:financial} as AppContext);
 const args={context,params:{caseId},pattern:'/faelle/:caseId/onlinebanking'};
 const get=(suffix='')=>{const url=new URL(origin+path+'?entry='+encodeURIComponent(entry)+suffix);return loader({...args,url,request:new Request(url)});};
 const post=(fields:Record<string,string>,extra='',source=origin)=>{
  const url=new URL(origin+path),body=new URLSearchParams({csrf,entry,...fields}).toString()+extra;
  const request=new Request(url,{method:'POST',headers:{origin:source,'content-type':'application/x-www-form-urlencoded'},body});
  return action({...args,url,request});
 };
 return {get,post,args,requests,reply:(next:Outcome)=>{result=next;}};
}
test('AP16 FinTS uses authenticated POSTs, strict fields and no credentials in HTML or error details',async()=>{
 const app=fixture({...basic,bound:false});
 const home=await app.get();
 assert.equal(home.status,200);assert.match(home.headers.get('Cache-Control')!,/no-store/);
 const body=await home.text();
 assert.match(body,/Zugang und IBAN prüfen/);assert.match(body,/type="password" maxlength="99" required autocomplete="off"/);
 assert.doesNotMatch(body,/<script|onsubmit|name="token"/);
 assert.equal((await app.get('&pin=secret')).status,422);
 const fields={...login,action:'connect'};
 assert.equal((await app.post({...fields,csrf:'wrong'})).status,403);
 assert.equal((await app.post(fields,'','https://foreign.invalid')).status,403);
 assert.equal((await app.post(fields,'&pin=something')).status,422);
 assert.equal((await app.post({...fields,url:'https://foreign.invalid'})).status,422);
 assert.equal((await app.post({...fields,pin:'x'.repeat(25000)})).status,413);
 assert.equal(app.requests.length,0);
 const result=await app.post(fields);
 assert.deepEqual(app.requests,[fields]);assert.doesNotMatch(await result.text(),/synthetic-(pin|login|id)/);
 const error=await app.post({action:'answer',token:randomUUID(),answer:'unexpected'});
 assert.equal(error.status,503);assert.doesNotMatch(await error.text(),/unexpected/);
});
test('AP16 FinTS renders TAN, push, payee verification, explicit send and cancellation without JavaScript',async()=>{
 const app=fixture();
 const render=async(kind:Challenge['kind'],data:Partial<Challenge>={})=>{
  app.reply({...selection,sent:true,prompt:{type:'challenge',kind,message:'Bank <script>1</script>',...data}});
  const r=await app.post({action:'answer',token:randomUUID(),answer:'secret-42'});
  const html=await r.text();
  assert.equal(r.status,200);assert.doesNotMatch(html,/<script|secret-42/);assert.match(html,/value="cancel"/);
  assert.match(html,/Ein Abbruch widerruft keinen/);assert.match(html,/Referenz &lt;Test&gt;/);
  return {html,csp:r.headers.get('Content-Security-Policy')!};
 };
 const image=await render('tan',{image:'data:image/png;base64,QQ=='});
 assert.match(image.csp,/img-src data:/);assert.match(image.html,/<img src=/);assert.match(image.html,/type="password" name="answer"/);
 assert.doesNotMatch((await render('tan',{image:'https://foreign.invalid/qr'})).html,/<img/);
 const optical=(await render('tan',{flicker:'012345',image:'data:image/gif;base64,QQ=='})).html;
 assert.match(optical,/<details class="optical">[^]*blinkendes Licht[^]*<img src="data:image\/gif;[^]*<\/details>[^]*<form/);
 assert.match(optical,/name="optical-size" value="240" checked/);
 assert.match((await render('tan',{flicker:'012345'})).html,/manuelle Eingabe/);
 assert.match((await render('method',{options:[{label:'chipTAN',value:'990'}]})).html,/<option value="990">chipTAN/);
 assert.match((await render('medium',{options:[{label:'Telefon',value:'1'}]})).html,/TAN-Medium/);
 assert.match((await render('medium',{options:[]})).html,/name="answer" required maxlength="32"/);
 assert.match((await render('push')).html,/Freigabestatus prüfen/);
 assert.match((await render('vop')).html,/checkbox" name="answer" value="yes" required/);
 assert.match((await render('send')).html,/Verbindlich an die Bank senden/);
 assert.match((await render('bind')).html,/Konto mit diesem Fall verbinden/);
});
test('AP16 FinTS historical ranges and reconciliation show both records, statement limits and exact decimals',async()=>{
 const app=fixture(),body=await(await app.get()).text();
 assert.doesNotMatch(body,/name="from"[^>]+ min=/);assert.match(body,/name="through"/);
 const input={...login,action:'sync',from:'2005-01-01',through:'2006-12-31'};
 app.reply({...selection,prompt:{type:'challenge',kind:'reconcile',message:'Abgleich',options:[{value:'skip',label:'Bisherige behalten'}],
  preview:[{...tx,id:'ft:1'},{...tx,id:'hibiscus:1'}]}});
 const preview=await(await app.post(input)).text();
 assert.deepEqual(app.requests,[input]);assert.match(preview,/Bisherige Buchung 1 · 01.05.2005/);assert.match(preview,/Bank · 01.05.2005/);
 assert.match(preview,/value="skip"/);assert.doesNotMatch(preview,/<img|synthetic-pin/);
 app.reply({type:'done',message:'OK',balance:'0.00',transactions:Array.from({length:101},(_,i)=>({...tx,id:'ft:'+i}))});
 const done=await(await app.post({action:'answer',answer:'skip',token:selection.token})).text();
 assert.match(done,/0,00 EUR/);assert.match(done,/-131,90 EUR/);assert.match(done,/letzten 100/);assert.match(done,/Alle gespeicherten Umsätze/);
});
test('AP16 FinTS standing order forms are distinct from local series and respect pending locks and payment grants',async()=>{
 const app=fixture(),token=randomUUID(),standing=await(await app.get('&tab=standing')).text();
 assert.match(standing,/Überweisungsserie vorbereiten/);
 assert.match(standing,/Bestand bei der Bank abrufen/);assert.match(standing,/value="create"/);
 const result={type:'done' as const,message:'Abruf',listToken:token,orders:[order]};
 app.reply(result);
 const list=await(await app.post({...login,action:'list'})).text();
 assert.match(list,/value="edit"/);assert.match(list,/value="delete"/);assert.match(list,/name="originalId" value="X&quot;&lt;&gt;&amp;"/);
 assert.match(list,/131,90 EUR/);assert.match(list,/name="listToken"/);assert.doesNotMatch(list,/synthetic-pin/);
 const locked=fixture({...basic,pending:[{id:randomUUID(),action:'edit',at:'2027-01-02',details:'Miete'}]});locked.reply(result);
 const blocked=await(await locked.post({...login,action:'list'})).text();
 assert.match(blocked,/Klärung bestätigen/);assert.doesNotMatch(blocked,/value="edit"|value="delete"/);
 const reader=fixture({...basic,canPay:false});reader.reply(result);
 assert.doesNotMatch(await(await reader.get('&tab=standing')).text(),/value="create"/);
 assert.doesNotMatch(await(await reader.post({...login,action:'list'})).text(),/value="edit"|value="delete"/);
 assert.equal((await reader.post({action:'draft'})).status,403);
});
test('AP16 FinTS saves a draft, approves separately and binds the reviewed transfer to the selected account',async()=>{
 const id=randomUUID(),commands:OrderCommand[]=[];
 const view={...basic};
 const app=fixture(view,{
  async reviewOrder(_actor:string,_case:string,orderId:string){
   return {direct:true,state:'draft',account:orderId===id?entry:'ref:'+randomUUID(),revision:view.revision,payments:commands[0].payments};
  },
  async order(_actor:string,c:OrderCommand){commands.push(c);return {orderId:c.id,revision:++view.revision};}});
 assert.doesNotMatch(await(await app.get('&tab=draft')).text(),/name="pin"/);
 const draft={action:'draft',id,mutationId:randomUUID(),revision:'2',date:'2030-01-01',name:order.name,iban:order.iban,bic:'',amount:'41,5',debtorName:'Test',purpose:order.purpose};
 const first=await app.post(draft);
 assert.equal(first.status,200);assert.match(await first.text(),/Geprüften Auftrag freigeben/);
 assert.equal(commands[0].payments[0].amount,'41.50');assert.equal(commands[0].payments[0].debtorIban,basic.iban);
 assert.equal((await app.post(draft)).status,412);
 assert.equal((await app.post({action:'approve',id:randomUUID(),mutationId:randomUUID(),revision:'3'})).status,409);
 assert.equal(commands.length,1);
 const approved=await app.post({action:'approve',id,mutationId:randomUUID(),revision:'3'});
 assert.equal(approved.status,303);assert.match(approved.headers.get('location')!,new RegExp('order='+id));
 assert.deepEqual(commands.map(c=>c.action),['create','approve']);assert.equal(app.requests.length,0);
 view.transfer=commands[0].payments[0];
 const review=await(await app.get('&order='+id)).text();assert.match(review,/name="orderId"/);assert.match(review,/Bankdialog starten/);assert.match(review,/41,50 EUR/);
});
test('AP16 FinTS creates a series of drafts for the selected account without initiating a bank dialogue',async()=>{
 const commands:OrderCommand[]=[];
 const app=fixture(basic,{async order(_actor:string,c:OrderCommand){commands.push(c);return {orderId:c.id,revision:5};}});
 assert.match(await(await app.get('&tab=draft')).text(),/Einmalige Zahlung/);
 const series={action:'draft',id:randomUUID(),mutationId:randomUUID(),revision:'2',date:'2030-01-01',
   name:order.name,iban:order.iban,bic:'',amount:'41,5',debtorName:'Test',purpose:order.purpose,interval:'monatlich',through:'2030-03-01'};
 const preview=await app.post(series);
 assert.match(await preview.text(),/3 Entwürfe speichern/);assert.equal(commands.length,0);
 const page=await app.post({...series,reviewed:'yes'});
 const body=await page.text();
 assert.equal(page.status,200);assert.match(body,/Überweisungsserie ist als Entwurf/);assert.doesNotMatch(body,/value="approve"|name="pin"/);
 assert.equal(commands[0].account,entry);assert.deepEqual(commands[0].recurrence,{interval:'monatlich',through:'2030-03-01'});
 assert.equal(app.requests.length,0);
});
test('AP16 direct accounts and migrated Hibiscus accounts link to FinTS instead of generic submission',async()=>{
 const id=randomUUID(),url=new URL(origin+path+'?entry='+encodeURIComponent(entry));
 const app=fixture(basic,{
  async read(){return {caseId,revision:2,canWrite:true,record:{entry,values:{fintsIban:basic.iban,providerKey:'hibiscus:1'}},items:[]};},
  async bookingHistory(){return {rows:[],next:null};},
  async orders(){return [{id,direct:true,state:'approved',account:entry,payments:[order]}];}
 });
 const o=new URL(origin+'/faelle/'+caseId+'/zahlungsauftraege');
 const orderPage=await(await orders({...app.args,url:o,request:new Request(o)})).text();
 assert.match(orderPage,/Überweisung über FinTS prüfen/);assert.doesNotMatch(orderPage,/value="submit"/);
 const statement=await(await finance({...app.args,url,request:new Request(url),params:{caseId,section:'bank'}})).text();
 assert.match(statement,/Neue Umsätze über FinTS abrufen/);assert.doesNotMatch(statement,/Kontobuchungen synchronisieren/);
});
test('AP16 cached booking date filter is available to readers and preserves the complete time range on further pages',async()=>{
 const app=fixture(basic,{
  async read(){return {caseId,revision:2,canWrite:false,record:{entry,values:{providerKey:'fints:1'}},items:[]};},
  async bookingHistory(actor:string,id:string,key:string,window:unknown,cursor:string){
   assert.deepEqual([actor,id,key,window,cursor],['editor',caseId,entry,{from:'2001-01-01',through:'2020-01-01'},'100']);
   return {rows:[{...tx,id:'ft:1'}],next:'200'};
  }
 });
 const read=(suffix:string)=>{
  const url=new URL(origin+path+'?entry='+encodeURIComponent(entry)+suffix);
  return finance({...app.args,url,request:new Request(url),params:{caseId,section:'bank'}});
 };
 assert.equal((await read('&from=2001-01-01')).status,422);
 const html=await(await read('&from=2001-01-01&through=2020-01-01&cursor=100')).text();
 assert.match(html,/from=2001-01-01&amp;through=2020-01-01&amp;cursor=200/);
 assert.match(html,/Gespeicherte Umsätze filtern/);assert.doesNotMatch(html,/Neue Umsätze über FinTS|<img|method="post"/);
});
