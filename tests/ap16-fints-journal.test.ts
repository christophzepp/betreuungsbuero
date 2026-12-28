import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fintsJournal} from '@betreuungsbuero/persistence/fints-journal';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {installCarePermissions} from '../ops/care-permissions-install.ts';
import {reconciliation,saveBookings} from '../packages/application/fints-sync.ts';
import type {BankTransaction} from '@betreuungsbuero/contracts/finance-bank';

const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
const iban='DE12500105170648489890',providerKey='fints:'+iban;
test('FinTS standing orders retain one durable reservation, recheck payment rights and never replay a bank action',{timeout:90000},async t=>{
  const db=await fixture();t.after(()=>db.close());
  const repo=postgresFinance(db.writerPool);
  let journal=fintsJournal(db.writerPool);
  await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,true)");
  const {entry}=await repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:1,
    section:'accounts',parent:'',entry:'new',action:'add',changes:{institution:'Testbank',iban},reason:''});
  assert.deepEqual(await journal.check('editor',caseId,entry),{canPay:false,pending:[]});
  await assert.rejects(journal.check('reader',caseId,entry),status(403));
  await assert.rejects(journal.check('editor',otherCaseId,entry),status(404));
  const claim={caseId,id:randomUUID(),entry,providerKey,expectedRevision:2,action:'create' as const,details:'Testmiete 42 EUR monatlich'};
  await assert.rejects(journal.claim('editor',claim),status(403));
  await db.pool.query("INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
  await assert.rejects(journal.claim('editor',claim),status(409));
  await repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:2,section:'accounts',parent:'',
    entry,action:'change',changes:{providerKey,fintsIban:iban},reason:'Geprüft'});
  claim.expectedRevision=3;
  await assert.rejects(journal.claim('editor',{...claim,providerKey:'hibiscus:1'}),status(409));
  const pair=await Promise.allSettled([journal.claim('editor',claim),journal.claim('editor',claim)]);
  assert.equal(pair.filter(x=>x.status==='fulfilled'&&x.value===4).length,1);
  assert.equal(pair.filter(x=>x.status==='rejected'&&x.reason.status===412).length,1);
  await db.restart();journal=fintsJournal(db.writerPool);
  const {pending}=await journal.check('editor',caseId,'0');
  assert.equal(pending.length,1);assert.equal(pending[0].id,claim.id);
  assert.equal(pending[0].details,claim.details);assert.equal(pending[0].action,'create');
  assert.equal(new Date(pending[0].at).toISOString(),pending[0].at);
  await assert.rejects(journal.claim('editor',{...claim,id:randomUUID(),expectedRevision:4}),status(409));
  await journal.assertPending('editor',caseId,claim.id);
  await assert.rejects(journal.assertPending('reader',caseId,claim.id),status(409));
  await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=false WHERE actor='editor'");
  await assert.rejects(journal.assertPending('editor',caseId,claim.id),status(403));
  await assert.rejects(journal.resolve('editor',caseId,entry,claim.id,'Geprüft',4),status(403));
  await journal.finish(caseId,claim.id,'BANK-42');
  await journal.finish(caseId,claim.id,'BANK-42');
  await assert.rejects(journal.finish(caseId,claim.id,'OTHER'),status(409));
  await db.pool.query("UPDATE poc_bank_payment_grants SET can_pay=true WHERE actor='editor'");
  await assert.rejects(journal.claim('editor',{...claim,expectedRevision:5}),status(409));
  const edit={...claim,action:'edit' as const,id:randomUUID(),expectedRevision:5};
  assert.equal(await journal.claim('editor',edit),6);
  await assert.rejects(journal.resolve('editor',caseId,entry,edit.id,' ',6),status(422));
  await assert.rejects(journal.resolve('editor',caseId,entry,edit.id,'Geprüft',5),status(412));
  await journal.resolve('editor',caseId,entry,edit.id,'Im Bankportal geprüft',6);
  await assert.rejects(journal.finish(caseId,edit.id,'LATE'),status(409));
  assert.deepEqual((await journal.check('editor',caseId,entry)).pending,[]);
  assert.deepEqual((await db.pool.query('SELECT state,result FROM poc_fints_journal ORDER BY started_at')).rows,
    [{state:'confirmed',result:'BANK-42'},{state:'resolved',result:'Im Bankportal geprüft'}]);
  assert.equal((await db.pool.query("SELECT count(*)::int n FROM poc_receipts WHERE operation='finance.fints.v1'")).rows[0].n,4);
  await assert.rejects(db.writerPool.query('SELECT * FROM poc_fints_journal'),/permission denied/);
  await assert.rejects(db.writerPool.query('DELETE FROM poc_fints_journal'),/permission denied/);
});

test('FinTS keeps existing Hibiscus history and requires a confirmed IBAN for the same binding',{timeout:90000},async t=>{
  const db=await fixture();t.after(()=>db.close());
  const repo=postgresFinance(db.writerPool),journal=fintsJournal(db.writerPool);
  await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true);INSERT INTO poc_bank_payment_grants VALUES('editor',true)");
  const {entry}=await repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:1,section:'accounts',
    parent:'',entry:'new',action:'add',changes:{institution:'Testbank',iban,providerKey:'hibiscus:5'},reason:''});
  const claim={caseId,id:randomUUID(),entry,providerKey:'hibiscus:5',expectedRevision:2,action:'delete' as const,details:'Löschung DA-123'};
  await assert.rejects(journal.claim('editor',claim),status(409));
  const bind=(fintsIban:string,expectedRevision:number)=>repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision,
    section:'accounts',parent:'',entry,action:'change',changes:{fintsIban},reason:'Synthetische Zuordnung'});
  await bind(iban,2);
  assert.equal(await journal.claim('editor',{...claim,expectedRevision:3}),4);
  await assert.rejects(bind('',4),status(409));
  await journal.assertPending('editor',caseId,claim.id);
  // Simulate inconsistent legacy data as the test owner. An open claim can
  // no longer be detached through the application or generic finance writer.
  await db.pool.query("UPDATE poc_fints_journal SET iban=$2 WHERE id=$1",[claim.id,'DE89370400440532013000']);
  await assert.rejects(journal.assertPending('editor',caseId,claim.id),status(409));
  await db.pool.query("UPDATE poc_fints_journal SET iban=$2 WHERE id=$1",[claim.id,iban]);
  await db.pool.query('REVOKE EXECUTE ON FUNCTION public.poc_fints_check(text,uuid,text) FROM poc_writer');
  await assert.rejects(journal.check('editor',caseId,entry),/permission denied/);
  assert.deepEqual(await installCarePermissions(db.pool,'poc_writer'),{installed:false});
  assert.equal((await journal.check('editor',caseId,entry)).pending[0].id,claim.id);
});

test('FinTS overlap decisions survive restart without changing the Hibiscus originals or reusing a match',{timeout:90000},async t=>{
  const db=await fixture();t.after(()=>db.close());
  let repo=postgresFinance(db.writerPool);
  await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false)");
  const providerAccountKey='hibiscus:25',window={from:'2001-02-01',through:'2001-02-28'};
  const {entry}=await repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:1,section:'accounts',
    parent:'',entry:'new',action:'add',changes:{institution:'Testbank',iban,providerKey:providerAccountKey},reason:''});
  const row:BankTransaction={id:'hx:1',bookingDate:'2001-02-16',valueDate:'2001-02-15',amount:'7.25',currency:'EUR',
    counterparty:'Testkonto',purpose:'Februar'};
  const old=[row,{...row,id:'hx:2',purpose:'Andere alte Bezeichnung'}];
  const now=[{...row,id:'ft:auto'},{...row,id:'ft:manual',purpose:'Neue Bezeichnung'}];
  const cmd=(expectedRevision:number)=>({caseId,entry,mutationId:randomUUID(),expectedRevision,window});
  await repo.bankSync('editor',cmd(2),{providerAccountKey,transactions:old});
  await repo.change('editor',{caseId,mutationId:randomUUID(),expectedRevision:3,section:'accounts',
    parent:'',entry,action:'change',changes:{providerKey:providerAccountKey,fintsIban:iban},reason:'Geprüft'});
  await assert.rejects(repo.bankSync('editor',cmd(4),{providerAccountKey,transactions:old}),status(412));
  const scan=async(rows:BankTransaction[])=>reconciliation(providerAccountKey,window,rows,await repo.bankWindow('editor',caseId,entry,window));
  const first=await scan(now);
  assert.equal(first.next()?.kind,'reconcile');
  assert.equal(first.next('0'),undefined);
  assert.deepEqual(first.fresh,[]);
  assert.deepEqual(first.links.map(l=>l.sourceId),['hx:1','hx:2']);
  await saveBookings(repo,'editor',caseId,entry,4,providerAccountKey,window,first.fresh,
    {type:'result',currency:'EUR',iban,bic:'',holder:'Test',transactions:now},first.links);
  await db.restart();repo=postgresFinance(db.writerPool);
  const again=await scan(now);
  assert.equal(again.next(),undefined);assert.deepEqual(again.fresh,[]);assert.deepEqual(again.links,[]);
  assert.deepEqual(await repo.bankTransactions('reader',caseId,entry,''),old);
  const extra={...now[1],id:'ft:extra'};
  const third=await scan([...now,extra]);
  assert.equal(third.next(),undefined);assert.deepEqual(third.fresh,[extra]);
  await assert.rejects(scan([{...now[1],purpose:'Nachträglich geändert'}]),status(502));
  await assert.rejects(repo.bankSync('editor',cmd(5),{providerAccountKey,transactions:[extra]},
    [{sourceId:'hx:1',incoming:{...row,id:'ft:reuse'}}]),status(409));
  await assert.rejects(repo.bankSync('editor',cmd(5),{providerAccountKey,transactions:[now[0]]}),status(409));
  assert.deepEqual(await repo.bankTransactions('reader',caseId,entry,''),old);
  assert.equal((await repo.bankAccount('editor',caseId,entry,true)).revision,5);
  await assert.rejects(db.writerPool.query('DELETE FROM poc_fints_booking_links'),/permission denied/);
});
