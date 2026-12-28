import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {parseStatement} from '@betreuungsbuero/domain/finance-statement';
const iban='DE89370400440532013000';
const ntry=(ref:string,amount='0.10')=>`<Ntry><AcctSvcrRef>${ref}</AcctSvcrRef><Amt Ccy="EUR">${amount}</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-10-02</Dt></BookgDt><ValDt><Dt>2026-10-01</Dt></ValDt><NtryDtls><TxDtls><RltdPties><Cdtr><Nm>Test &amp; Co</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Beleg ${ref}</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;
const camt=(entries:string)=>`<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Id>stmt-1</Id><Acct><Id><IBAN>${iban}</IBAN></Id><Ccy>EUR</Ccy></Acct>${entries}</Stmt></BkToCstmrStmt></Document>`;
import {fints} from '@betreuungsbuero/application/fints';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import {orderDates} from '@betreuungsbuero/contracts/finance-orders';
import {StatementReview} from '@betreuungsbuero/contracts/finance-statement';
import {invoiceValues} from '../apps/web/bank-invoice.ts';
import {action as apiUpload} from '../apps/web/routes/finance-statement-api.ts';
import {action as upload} from '../apps/web/routes/finance-statement.ts';
import type {ActionFunctionArgs} from 'react-router';

test('month anchors, leap years, labelled invoice data and ambiguity',()=>{
 assert.deepEqual(orderDates('2024-01-31',{interval:'monatlich',through:'2024-04-30'}),['2024-01-31','2024-02-29','2024-03-31','2024-04-30']);
 assert.equal(orderDates('2024-02-29',{interval:'jährlich',through:'2028-03-01'}).at(-1),'2028-02-29');
 assert.throws(()=>orderDates('2025-01-01',{interval:'täglich',through:'2025-12-01'}));
 const text='Zahlungsempfänger: Test AG\nIBAN: '+iban+'\nRechnungsnummer: 23/45\nGesamtbetrag: 1.234,56 EUR';
 assert.deepEqual(invoiceValues(text),{iban,bic:'',name:'Test AG',purpose:'Rechnung 23/45',amount:'1234.56'});
 assert.equal(invoiceValues(text+'\nZahlbetrag: 45,00 €').amount,'');
 assert.equal(invoiceValues(text+'\nIBAN: DE12500105170648489890').iban,'');
 assert.equal(invoiceValues('IBAN: DE89370400440532013001').iban,'');
});

for(const fileFirst of [true,false])test('FinTS and CAMT keep one posting and both source identities, file first = '+fileFirst,async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),s=finance(repo),actor='editor';
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true);INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const {entry}=await s.change(actor,{caseId,mutationId:randomUUID(),section:'accounts',entry:'new',parent:'',expectedRevision:1,action:'add',changes:{iban,institution:'Test'},reason:''});
 const text=camt(ntry('Probe','10.00')),parsed=parseStatement(text).transactions[0];
 const booking={...parsed,id:'ft:2026-10-02:probe:1'},recipient='DE12500105170648489890',pid=randomUUID();
 const revision=async()=>(await s.read(actor,caseId,'accounts')).revision;
 const load=async(text:string,decisions?:string[])=>s.importStatement(actor,{caseId,entry,mutationId:randomUUID(),expectedRevision:await revision(),text,...(decisions?{decisions}:{})});
 if(fileFirst)await load(text);
 const api=fints(repo,fintsJournal(db.writerPool),{host:()=> 'bank.invalid',async open(request){
   assert.ok(request.action==='sync'||request.action==='connect');
   return {close(){},async receive(){return {type:'result',iban,holder:'Beispiel',bic:'COBADEFFXXX',currency:'EUR',...(request.action==='sync'?{transactions:[booking],references:[{id:booking.id,iban:recipient,endToEndId:'SF'+pid.replaceAll('-','')}]}:{})}}};
 }});t.after(()=>api.close());
 const u={actor,caseId,entry,session:'offline'},login={userId:'synthetic',pin:'test-only'};
 const start=await api.perform(u,{action:'connect',revision:String(await revision()),...login});assert.equal(start.type,'challenge');
 assert.equal((await api.perform(u,{action:'answer',token:start.token,answer:'yes'})).type,'done');
 const p={id:pid,date:'2026-10-02',name:'Test',iban:recipient,bic:'',amount:'10.00',purpose:'Probe',debtorName:'Testfall',debtorIban:iban,debtorBic:''};
 const id=randomUUID();
 const command={caseId,id,mutationId:randomUUID(),expectedRevision:await revision(),action:'create',account:entry,payments:[p,{...p,id:randomUUID()}],note:''};
 const first=await s.order(actor,command);
 assert.deepEqual(await s.order(actor,command),first);
 const drafts=await s.orders(actor,caseId);
 assert.equal(drafts.length,2);assert.ok(drafts.every(o=>o.direct&&o.payments.length===1&&o.state==='draft'));
 const transition=async(action:'approve'|'submit',token?:string)=>repo.orders.change(actor,{caseId,id,mutationId:randomUUID(),expectedRevision:await revision(),action,account:'',payments:[],note:''},token);
 const token=randomUUID();await transition('approve');await transition('submit',token);await repo.orders.finish(caseId,id,token,'Test');
 const window={from:'2026-10-01',through:'2026-10-31'},history=async()=>(await s.bookingHistory(actor,caseId,entry,window)).rows;
 for(let i=0;i<2;i++){
  const result=await api.perform(u,{action:'sync',revision:String(await revision()),...window,...login});
  assert.equal(result.type,'done');await load(text);
  assert.deepEqual(await history(),[fileFirst?parsed:booking]);
 }
 const order=await s.reviewOrder(actor,caseId,id);
 assert.equal(order.state,'submitted');assert.deepEqual(order.booking,{id:fileFirst?parsed.id:booking.id,date:'2026-10-02',exact:true});
 const original=await db.pool.query('SELECT original,transactions FROM poc_bank_statement_files WHERE case_id=$1',[caseId]);
 assert.equal(original.rows.length,1);assert.equal(original.rows[0].original,text);assert.deepEqual(original.rows[0].transactions,[parsed]);
 if(!fileFirst){
  const alternate=camt(ntry('Second','9.99')).replace('<Document','\r\n<Document');
  const other={...booking,id:'ft:unknown',amount:'-9.99'};
  await repo.bankSync(actor,{caseId,entry,mutationId:randomUUID(),window,expectedRevision:await revision()},{transactions:[other],providerAccountKey:'fints:'+iban});
  await assert.rejects(load(alternate),StatementReview);
  assert.equal((await history()).length,2);
  const form=new URLSearchParams({csrf:'session',revision:String(await revision()),entry,mutationId:randomUUID(),text:alternate});
  const origin='https://test.invalid';
  const review=await upload({request:new Request(origin+'/kontoauszug',{method:'POST',headers:{origin},body:form}),context:createAppContext({actor,finance:s,csrf:'session',origin,closeUnreadBody(){}} as AppContext),params:{caseId}} as unknown as ActionFunctionArgs);
  const html=await review.text();assert.match(html,/Umsätze vergleichen/);assert.ok(html.includes(Buffer.from(alternate).toString('base64url')));
  const send=(decisions:string[])=>apiUpload({
    request:new Request(origin+'/finance-statements',{method:'POST',headers:{origin,'x-csrf-token':'session',
     'content-type':'application/json','if-match':'"'+form.get('revision')+'"','idempotency-key':form.get('mutationId')!},
     body:JSON.stringify({entry,text:alternate,decisions})}),
    context:createAppContext({actor,finance:s,csrf:'session',origin,closeUnreadBody(){}} as AppContext),params:{caseId}
  } as unknown as ActionFunctionArgs);
  const conflict=await send([]);
  assert.equal(conflict.init?.status,409);
  assert.ok('review' in conflict.data);
  assert.deepEqual(conflict.data.review,{incoming:parseStatement(alternate).transactions[0],candidates:[other]});
  const resumed=await send([other.id]);
  assert.ok('revision' in resumed.data);
  await load(alternate);
  assert.equal((await history()).length,2);
  assert.equal((await db.pool.query('SELECT count(*) FROM poc_bank_file_links')).rows[0].count,'2');
 }
});
