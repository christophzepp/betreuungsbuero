import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {finance} from '@betreuungsbuero/application/finance';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {loader,action} from '../apps/web/routes/finance.ts';

const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
const iban='DE12500105170648489890',other='DE89370400440532013000',providerKey='hibiscus:15';
const actor='editor',origin='https://test.example.invalid',csrf='test.session';
test('Return to verified Hibiscus preserves source IDs and orders, requires authority and refuses open payments',async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),journal=fintsJournal(db.writerPool);
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,true);INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const {entry}=await repo.change(actor,{caseId,mutationId:randomUUID(),section:'accounts',parent:'',entry:'new',action:'add',
  changes:{institution:'Testbank',iban,providerKey},expectedRevision:1,reason:''});
 const revision=async()=>Number((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision);
 const cmd=async()=>({caseId,mutationId:randomUUID(),entry,expectedRevision:await revision()});
 const connect=async()=>repo.change(actor,{...await cmd(),section:'accounts',parent:'',action:'change',changes:{providerKey,fintsIban:iban},reason:'Geprüft'});
 const transaction={id:'ft:1',bookingDate:'2005-04-04',valueDate:'2005-04-04',amount:'7.25',currency:'EUR' as const,counterparty:'Firma',purpose:'April'};
 const providerAccount={providerAccountKey:providerKey,iban,currency:'EUR',name:'Test',bic:'',holder:'Test',balance:null,balanceDay:null};
 let rows=[providerAccount],calls=0,bookings=[{...transaction,id:'hx:1'}],revoke=false;
 const service=finance(repo,{
  async listAccounts(){calls++;if(revoke)await db.pool.query("UPDATE poc_bank_grants SET can_manage=false WHERE actor='editor'");return rows;},
  async readTransactions(){return {providerAccountKey:providerKey,transactions:bookings};}
 });
 const context=createAppContext({actor,csrf,origin,finance:service,closeUnreadBody(){}} as AppContext);
 const params={caseId,section:'bank'},pattern='/faelle/:caseId/finanzen/:section',url=new URL(origin+'/faelle/'+caseId+'/finanzen/bank?entry='+encodeURIComponent(entry));
 const post=async(fields:Record<string,string>)=>action({context,params,pattern,url,request:new Request(url,{method:'POST',headers:{origin},
  body:new URLSearchParams({csrf,entry,mutationId:randomUUID(),revision:String(await revision()),...fields})})});
 await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 await connect();
 await repo.bankSync(actor,await cmd(),{providerAccountKey:providerKey,transactions:[transaction,{...transaction,id:'ft:2',purpose:'Mai'}]});
 assert.match(await (await loader({context,params,url,pattern,request:new Request(url)})).text(),/Zuordnung prüfen und auf Hibiscus umstellen/);
 await assert.rejects(service.restoreHibiscus('reader',await cmd()),status(403));
 await assert.rejects(service.restoreHibiscus(actor,{...await cmd(),caseId:otherCaseId}),status(422));
 await assert.rejects(service.restoreHibiscus(actor,{...await cmd(),expectedRevision:2}),status(412));
 assert.equal((await post({action:'restore',confirm:'yes',csrf:'wrong'})).status,403);
 assert.equal((await post({action:'restore'})).status,422);
 const claim={...await cmd(),id:randomUUID(),providerKey,action:'create' as const,details:'Test'};
 await journal.claim(actor,claim);
 await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 await journal.resolve(actor,caseId,entry,claim.id,'Bei Bank geprüft',await revision());
 const oid=randomUUID(),payment={id:randomUUID(),date:'2038-10-10',name:'Empfänger',amount:'1.00',purpose:'Test',iban:other,bic:'',debtorIban:iban,debtorName:'Test',debtorBic:''};
 const order=async(action:'create'|'approve'|'cancel')=>service.order(actor,{caseId,mutationId:randomUUID(),expectedRevision:await revision(),
  id:oid,action,account:action==='create'?entry:'',payments:action==='create'?[payment]:[],note:action==='cancel'?'Abbruch':''});
 await order('create');await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 await order('approve');await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 await order('cancel');assert.equal(calls,0);
 rows=[{...providerAccount,iban:other}];await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 rows=[providerAccount,{...providerAccount,providerAccountKey:'hibiscus:16'}];await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(409));
 rows=[providerAccount];revoke=true;await assert.rejects(service.restoreHibiscus(actor,await cmd()),status(403));
 await db.pool.query("UPDATE poc_bank_grants SET can_manage=true WHERE actor='editor'");revoke=false;
 assert.equal((await repo.bankAccount(actor,caseId,entry,true)).direct,true);
 const previous=await cmd();
 assert.equal((await post({action:'restore',confirm:'yes',mutationId:previous.mutationId})).status,303);
 assert.equal((await service.restoreHibiscus(actor,previous)).revision,previous.expectedRevision+1);
 assert.equal((await repo.bankAccount(actor,caseId,entry,true)).direct,false);
 assert.equal((await repo.orders.get(actor,caseId,oid))?.state,'cancelled');
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_hibiscus_returns')).rows[0].n,'1');
 assert.equal((await db.pool.query('SELECT state FROM poc_fints_journal WHERE id=$1',[claim.id])).rows[0].state,'resolved');
 await assert.rejects(db.writerPool.query('SELECT * FROM poc_hibiscus_returns'),/permission denied/);
 await service.sync(actor,await cmd()); // identical FinTS booking
 bookings=[...bookings,{...transaction,id:'hx:2',purpose:'Mai, andere Bezeichnung'}];
 await assert.rejects(repo.bankSync(actor,{...await cmd(),expectedRevision:2},
  {providerAccountKey:providerKey,transactions:bookings}),status(412));
 await assert.rejects(repo.change(actor,{...await cmd(),section:'accounts',parent:'',action:'change',
   changes:{iban:other},reason:'Umwidmung'}),status(409));
 const review=await post({});assert.equal(review.status,200);const html=await review.text();assert.match(html,/Vorhandene Buchung behalten/);
 const hash=/name="digest" value="([a-f0-9]+)"/.exec(html)![1];
 assert.equal((await post({decisions:'[]',answer:'ft:2',digest:'f'.repeat(64)})).status,409);
 assert.equal((await post({decisions:'[]',answer:'ft:2',digest:hash})).status,302);
 await service.sync(actor,await cmd());
 assert.deepEqual((await service.transactions(actor,caseId,entry)).map(t=>t.id),['ft:1','ft:2']);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_hibiscus_links')).rows[0].n,'2');
 await connect();assert.equal((await repo.bankAccount(actor,caseId,entry,true)).direct,true);
});

import {officeFixture} from './helpers/office-fixture.ts';
import {textCell} from '@betreuungsbuero/persistence/migration-values';
import {loader as registry} from '../apps/web/routes/office.ts';
test('Verified initial and supplemental archives expose only explicitly assigned office accounts, without activating orders',async t=>{
 const {db,service}=await officeFixture(t),api=finance(postgresFinance(db.writerPool));
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,false),('reader',true,false)");
 const legacy=(table:string,values:Record<string,string|null>)=>({table,ordinal:1,values:Object.fromEntries(Object.entries(values)
  .map(([k,v])=>[k,v===null?{type:'null'}:textCell(v)]))});
 const account={id:'O1',iban,case_assignment_mode:'manual',manual_case_id:null,connection_id:'hibiscus-gateway',enabled:'1',hibiscus_id:'21'};
 const order={id:'P1',case_id:null,konto_iban:iban,betrag_cents:'1023',empfaenger_name:'<Firma>',matched_tx_id:'TX1',status:'eingereicht'};
 const sourceRows=[
  legacy('bank_accounts_discovered',account),
  legacy('bank_accounts_discovered',{...account,id:'not-office',iban:other,manual_case_id:'a-case',hibiscus_id:'22'}),
  legacy('bank_payment_orders',order),
  legacy('bank_payment_orders',{...order,id:'foreign',konto_iban:other}),
  legacy('bank_payment_orders',{...order,id:'case-order',case_id:'abc'}),
  legacy('bank_recurring_payments',{...order,id:'R1',intervall:'monatlich'}),
  legacy('bank_transactions',{id:'TX1',amount:'12.01',currency:'EUR',account_iban:iban,connection_id:'hibiscus-gateway',purpose:'sicher',raw_json:'secret'})
 ];
 const key='1'.repeat(64);
 await db.pool.query("INSERT INTO poc_care_imports(identity,source_identity,mapping_identity,plan) VALUES($1,'s','m','{}')",[key]);
 const insert=(hash:string,plan:unknown)=>db.pool.query("INSERT INTO poc_bank_imports(identity,source_identity,care_identity,plan,at) VALUES($1,'s',$2,$3,clock_timestamp())",[hash,key,plan]);
 await insert('2'.repeat(64),{sourceRows});
 await insert('3'.repeat(64),{kind:'bank-supplement',source:{plan:{sourceRows}}});
 await assert.rejects(api.officeBankHistory('reader'),status(403));
 const rows=await api.officeBankHistory(actor);assert.equal(rows.items.length,4);assert.ok(rows.items.every(r=>r.iban===iban));
 assert.equal(rows.items.find(r=>r.id==='P1')?.amount,'10.23');
 assert.equal(rows.items.find(r=>r.id==='TX1')?.amount,'12.01');
 const context=createAppContext({actor,csrf,origin,finance:api,office:service,closeUnreadBody(){}} as AppContext);
 const url=new URL(origin+'/buero/transaction?bankarchiv=1');
 const view=await registry({url,params:{kind:'transaction'},pattern:'/buero/:kind',context,request:new Request(url)});
 assert.equal(view.status,200);const body=await view.text();
 assert.match(body,/&lt;Firma&gt;/);assert.match(body,/Zugeordneter Umsatz TX1/);
 assert.doesNotMatch(body,/secret|foreign|case-order|<form/);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_office_bank_orders')).rows[0].n,'0');
 await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{banks}',$2) WHERE id=$1",[caseId,JSON.stringify([{iban}])]);
 assert.equal((await api.officeBankHistory(actor)).items.length,0);
});
