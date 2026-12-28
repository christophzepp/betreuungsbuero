import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {finance,type DebtDraft,type DebtAllocation} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {loader as form,action as prepare} from '../apps/web/routes/finance-payment.ts';
import {action as allocate} from '../apps/web/routes/finance-bank-debt.ts';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;

test('AP16 creditor drafts, staged rates, submitted vs booked, partial allocation, reversal and documentation',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool),s=finance(repo);
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false); INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const iban='DE12500105170648489890',providerAccountKey='fints:'+iban,receiver='DE89370400440532013000';
 const add={caseId,entry:'new',action:'add' as const,parent:'',reason:''};
 const account=await repo.change('editor',{...add,mutationId:randomUUID(),section:'accounts',expectedRevision:1,
  changes:{institution:'Bank',iban,providerKey:providerAccountKey,fintsIban:iban,accountHolder:'Test'}});
 const debt=await s.change('editor',{...add,mutationId:randomUUID(),section:'debts',expectedRevision:2,
  changes:{glaeubiger:'Test','bankverbindung.iban':receiver,hauptforderung:'21.00',status:'ratenzahlung',
   ratenhoehe:'10.00',ratenintervall:'monatlich',ratenbeginn:'2032-01-31',fristLinked:true,fristBasis:'2031-12-31',dauerauftrag:true}});
 const entries=async()=>(await db.pool.query(`SELECT d.data FROM poc_documentation d JOIN poc_care_mirrors m ON m.case_id=d.case_id AND m.entry_id=d.id
    WHERE d.case_id=$1 AND d.care_removed_at IS NULL ORDER BY m.source`,[caseId])).rows.map(r=>r.data);
 const rest=async()=>(await s.paymentOptions('editor',caseId,debt.entry)).debt!.rest;
 const draft:DebtDraft={caseId,mutationId:randomUUID(),expectedRevision:3,account:account.entry,debt:debt.entry,
  date:'2032-01-31',amount:'10.00',name:'Test',iban:receiver,bic:'',purpose:'Rate',debtorName:'Test',interval:'monatlich',through:''};
 await assert.rejects(s.previewDebtDraft('reader',draft),status(403));
 await assert.rejects(s.previewDebtDraft('editor',{...draft,iban}),status(422));
 await assert.rejects(s.previewDebtDraft('editor',{...draft,interval:'',amount:'21.01'}),status(422));
 assert.deepEqual((await s.previewDebtDraft('editor',draft)).plan.map(p=>[p.date,p.amount]),
  [['2032-01-31','10.00'],['2032-02-29','10.00'],['2032-03-31','1.00']]);
 const csrf='fixture-session',origin='https://office.invalid',pattern='/faelle/:caseId/ueberweisung';
 const context=createAppContext({actor:'editor',csrf,origin,finance:s,fints:{},closeUnreadBody(){}} as AppContext);
 const url=new URL(origin+'/faelle/'+caseId+'/ueberweisung?entry='+encodeURIComponent(debt.entry));
 const args={context,params:{caseId},pattern,url},html=await(await form({...args,request:new Request(url)})).text();
 assert.match(html,/Bankentwurf prüfen/);assert.match(html,/monatlich/);assert.ok(html.includes(receiver));
 const post=async(fields:Record<string,string>,action=prepare)=>{
  const path=action===prepare?url:new URL(origin+'/faelle/'+caseId+'/bankzuordnung');
  return action({...args,url:path,request:new Request(path,{method:'POST',headers:{origin},body:new URLSearchParams({csrf,...fields})})});
 };
 const fields={entry:debt.entry,id:draft.mutationId,revision:'3',account:account.entry,date:draft.date,name:draft.name,
  amount:'10,0',iban:receiver,purpose:draft.purpose,interval:'monatlich',debtorName:'Test',format:'preview'};
 assert.equal((await post({...fields,csrf:'invalid'})).status,403);
 assert.equal((await post({...fields,format:'stage'})).status,422);
 const checked=await(await post(fields)).text();
 assert.match(checked,/2032-03-31 · 1.00 EUR/);assert.match(checked,/Bestehenden Dauerauftrag prüfen/);
 assert.equal((await post({...fields,format:'stage',confirm:'yes'})).status,200);
 const staged=await s.stageDebtDraft('editor',draft);
 assert.equal(staged.count,3);assert.deepEqual(await s.stageDebtDraft('editor',draft),staged);
 await assert.rejects(s.stageDebtDraft('editor',{...draft,expectedRevision:staged.revision,mutationId:randomUUID()}),status(409));
 assert.equal((await s.orders('editor',caseId)).filter(o=>o.direct&&o.state==='draft').length,3);
 const order={caseId,expectedRevision:staged.revision,id:staged.entry,account:'',note:'',payments:[]};
 const approved=await s.order('editor',{...order,action:'approve',mutationId:randomUUID()});
 const token=randomUUID();
 const claimed=await repo.orders.change('editor',{...order,action:'submit',expectedRevision:approved.revision,mutationId:randomUUID()},token);
 assert.deepEqual(await entries(),[]);
 await repo.orders.finish(caseId,staged.entry,token,'BANK-1');
 await repo.orders.finish(caseId,staged.entry,token,'BANK-1');
 assert.equal(await rest(),'21.00');assert.deepEqual((await entries()).map(e=>e.detail),['Überweisung eingereicht']);
 assert.ok(!JSON.stringify(await entries()).includes(receiver));
 const tx={counterparty:'Test',purpose:'Rate',currency:'EUR' as const,valueDate:'2032-01-31'};
 const sync=await repo.bankSync('editor',{caseId,entry:account.entry,expectedRevision:claimed.revision+1,mutationId:randomUUID()},
  {providerAccountKey,transactions:[{...tx,id:'ft:a',bookingDate:'2032-01-31',amount:'-10.00'},
  {...tx,id:'ft:b',bookingDate:'2032-02-29',amount:'-13.00'},{...tx,id:'ft:c',bookingDate:'2032-03-01',amount:'4.00'}]});
 assert.equal((await entries()).length,1);assert.equal(await rest(),'21.00');
 const first:DebtAllocation={caseId,mutationId:randomUUID(),expectedRevision:sync.revision,account:account.entry,debt:debt.entry,
  sourceId:'ft:a',action:'assign',paymentId:'',amount:'10.00',reason:'Geprüft'};
 await assert.rejects(s.assignBooking('reader',first),status(403));
 await assert.rejects(s.assignBooking('editor',{...first,caseId:otherCaseId}));
 await assert.rejects(s.assignBooking('editor',{...first,sourceId:'ft:c'}),status(422));
 await assert.rejects(s.assignBooking('editor',{...first,amount:'10.01'}),status(422));
 const selection={entry:account.entry,sourceId:'ft:a',revision:String(sync.revision),action:'preview'};
 const lookup=await post(selection,allocate);
 assert.equal(lookup.status,200);assert.match(await lookup.text(),/Schuldenzahlung zuordnen/);
 const confirmed={...selection,action:'assign',mutationId:first.mutationId,debt:first.debt,amount:'10,00',reason:first.reason};
 assert.equal((await post(confirmed,allocate)).status,422);
 assert.match(await(await post({...confirmed,confirm:'yes'},allocate)).text(),/Restschuld 11.00 EUR/);
 const paid=await s.assignBooking('editor',first);
 assert.equal(paid.remaining,'11.00');assert.equal(await rest(),'11.00');
 assert.deepEqual(await s.assignBooking('editor',first),paid);
 assert.equal((await db.pool.query("SELECT data FROM poc_care_followups WHERE section='linked-deadlines'")).rows[0].data.dueDate,'2032-03-31');
 await assert.rejects(s.assignBooking('editor',{...first,expectedRevision:paid.revision,mutationId:randomUUID()}),status(409));
 await assert.rejects(s.change('editor',{caseId,expectedRevision:paid.revision,mutationId:randomUUID(),section:'payments',
  action:'remove',parent:debt.entry,entry:paid.entry,changes:{},reason:'Geprüft'}),status(409));
 const last={...first,mutationId:randomUUID(),expectedRevision:paid.revision,sourceId:'ft:b',amount:'11.00'};
 await assert.rejects(s.assignBooking('editor',{...last,amount:'11.01'}),status(422));
 const settled=await s.assignBooking('editor',last);assert.equal(settled.remaining,'0.00');assert.ok(settled.warning);
 assert.equal((await s.bookingAllocation('editor',caseId,account.entry,'ft:b')).available,'2.00');
 assert.equal((await entries()).length,3);
 const tasks=(await db.pool.query("SELECT data FROM poc_care_followups WHERE section='linked-tasks'")).rows;
 assert.match(tasks[0].data.title,/Dauerauftrag/);assert.equal(tasks[0].data.dueDate,'2032-02-29');
 const reverse={...last,mutationId:randomUUID(),expectedRevision:settled.revision,action:'reverse' as const,paymentId:settled.entry.slice(4),amount:'',reason:'Zahlung falsch zugeordnet'};
 const reversed=await s.assignBooking('editor',reverse);
 assert.equal(reversed.remaining,'11.00');assert.equal(await rest(),'11.00');
 assert.deepEqual(await s.assignBooking('editor',reverse),reversed);
 assert.equal((await entries()).length,2);assert.equal((await s.bookingAllocation('editor',caseId,account.entry,'ft:b')).available,'13.00');
});

test('AP16 Hibiscus orders keep their own submission path and only confirmed case events create documentation',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());
 const repo=postgresFinance(db.writerPool);
 let revoke=false;
 const s=finance(repo,{readTransactions:async providerAccountKey=>({providerAccountKey,transactions:[]}),submitOrders:async key=>{
  assert.equal(key,'hibiscus:1');
  if(revoke)await db.pool.query("UPDATE poc_bank_grants SET can_manage=false WHERE actor='editor'");
  return {providerId:'HIBISCUS-TEST'};
 }});
 await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true);INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
 const iban='DE12500105170648489890',receiver='DE89370400440532013000';
 const account=await s.change('editor',{caseId,mutationId:randomUUID(),section:'accounts',parent:'',entry:'new',action:'add',expectedRevision:1,
  changes:{institution:'Bank',iban,providerKey:'hibiscus:1',accountHolder:'Test'},reason:''});
 for(const revokeDuringSend of [false,true]){
  const draft:DebtDraft={caseId,mutationId:randomUUID(),expectedRevision:(await s.read('editor',caseId,'accounts')).revision,account:account.entry,debt:'',
   date:'2032-01-31',amount:'10.00',name:'Test',iban:receiver,bic:'',purpose:'Rate',debtorName:'Test',interval:'',through:''};
  const staged=await s.stageDebtDraft('editor',draft);
  const order={caseId,expectedRevision:staged.revision,id:staged.entry,account:'',note:'',payments:[]};
  const approved=await s.order('editor',{...order,action:'approve',mutationId:randomUUID()});
  revoke=revokeDuringSend;
  await s.order('editor',{...order,action:'submit',expectedRevision:approved.revision,mutationId:randomUUID()});
  assert.equal((await db.pool.query('SELECT state FROM poc_bank_orders WHERE id=$1',[order.id])).rows[0].state,'submitted');
  assert.equal((await db.pool.query("SELECT * FROM poc_care_mirrors WHERE source LIKE 'care:transfer:%'")).rowCount,1);
 }
});
