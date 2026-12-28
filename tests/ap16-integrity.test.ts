import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {finance,type BankProvider} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import type {FinanceCommand} from '@betreuungsbuero/contracts/finance';
import type {BankBatch} from '@betreuungsbuero/contracts/finance-bank';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP16 bank source identities, assignment, revocation and uncertain provider results',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());await db.pool.query("INSERT INTO poc_bank_grants VALUES('editor',true,true),('reader',true,false)");
 let calls=0;let batch:BankBatch={providerAccountKey:'synthetic:1',transactions:[{id:'hx:987',bookingDate:'2026-10-01',valueDate:'2026-09-30',currency:'EUR',amount:'0.10',counterparty:'Künstlich',purpose:'Referenz'}]};
 const provider:BankProvider={async readTransactions(){calls++;return structuredClone(batch);}},service=finance(postgresFinance(db.writerPool),provider);
 const add={caseId,mutationId:randomUUID(),expectedRevision:1,section:'accounts',parent:'',entry:'new',action:'add',changes:{institution:'Kunstbank',providerKey:'synthetic:1'},reason:''};
 const created=await service.change('editor',add),entry=created.entry;
 const command=()=>({caseId,mutationId:randomUUID(),expectedRevision:0,entry});
 await t.test('same provider account cannot be assigned to two cases or account entries',async()=>{
  await assert.rejects(service.change('editor',{...add,caseId:otherCaseId,mutationId:randomUUID()}),status(409));
  await assert.rejects(service.change('editor',{...add,expectedRevision:created.revision,mutationId:randomUUID()}),status(409));
 });
 await t.test('replay uses durable receipt without contacting the provider; separate syncs deduplicate by source ID',async()=>{
  const c={...command(),expectedRevision:created.revision},a=await service.sync('editor',c);assert.equal(calls,1);assert.deepEqual(await service.sync('editor',c),a);assert.equal(calls,1);
  await assert.rejects(service.sync('editor',{...c,expectedRevision:c.expectedRevision+1}),status(409));
  await service.sync('editor',{...command(),expectedRevision:a.revision});assert.equal((await service.transactions('reader',caseId,entry)).length,1);
 });
 await t.test('changed content under an existing source identity is unresolved; no silent replacement or duplicate',async()=>{
  const revision=(await service.read('editor',caseId,'accounts')).revision;batch.transactions[0].amount='0.20';await assert.rejects(service.sync('editor',{...command(),expectedRevision:revision}),status(409));
  assert.equal((await service.transactions('reader',caseId,entry))[0].amount,'0.10');assert.equal((await service.read('editor',caseId,'accounts')).revision,revision);
  batch.transactions[0].amount='0.10';batch.providerAccountKey='foreign';await assert.rejects(service.sync('editor',{...command(),expectedRevision:revision}),status(422));batch.providerAccountKey='synthetic:1';
  await assert.rejects(service.change('editor',{...add,entry,action:'remove',changes:{},reason:'Entfernen',expectedRevision:revision,mutationId:randomUUID()}),status(409));
 });
 await t.test('rights are rechecked after provider call and unconfirmed calls are not blindly retried',async()=>{
  const revision=(await service.read('editor',caseId,'accounts')).revision;
  const revoked=finance(postgresFinance(db.writerPool),{async readTransactions(){await db.pool.query("UPDATE poc_bank_grants SET can_manage=false WHERE actor='editor'");return batch;}});
  await assert.rejects(revoked.sync('editor',{...command(),expectedRevision:revision}),status(403));await db.pool.query("UPDATE poc_bank_grants SET can_manage=true WHERE actor='editor'");
  let attempts=0;const unavailable=finance(postgresFinance(db.writerPool),{async readTransactions(){attempts++;throw new Error('uncertain network result');}});
  await assert.rejects(unavailable.sync('editor',{...command(),expectedRevision:revision}));assert.equal(attempts,1);assert.equal((await service.read('editor',caseId,'accounts')).revision,revision);
  await assert.rejects(service.sync('reader',{...command(),expectedRevision:revision}),status(403));
  await db.pool.query("UPDATE poc_bank_grants SET can_view=false WHERE actor='reader'");await assert.rejects(service.transactions('reader',caseId,entry),status(403));
 });
});
test('AP16 cash recurrence, failed transaction rollback and deletion history',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=finance(postgresFinance(db.writerPool));
 const c:FinanceCommand={caseId,mutationId:randomUUID(),expectedRevision:1,section:'cash',parent:'',entry:'new',action:'add',changes:{date:'2026-01-31',type:'ausgabe',amount:'1.01',purpose:'Serie',interval:'monthly'},reason:''};
 const created=await service.change('editor',c);
 await t.test('series preserves the calendar-overflow reference and never resurrects a removed occurrence',async()=>{
  const command={...c,mutationId:randomUUID(),entry:created.entry,expectedRevision:created.revision,action:'series' as const,changes:{through:'2026-04-30'},reason:'Folgetermine bestätigt'};
  const receipt=await service.change('editor',command);assert.deepEqual(await service.change('editor',command),receipt);
  let page=await service.read('editor',caseId,'cash');assert.equal(page.total,3);assert.equal(page.totals.balance,'-3.03');
  const data=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;assert.deepEqual(data.handkasse.map((v:{date:string})=>v.date),['2026-01-31','2026-03-03','2026-04-03']);
  await service.change('editor',{...command,mutationId:randomUUID(),expectedRevision:page.revision,action:'remove',entry:page.items[1].entry.split('@')[0],changes:{}});
  page=await service.read('editor',caseId,'cash');await service.change('editor',{...command,mutationId:randomUUID(),expectedRevision:page.revision});assert.equal((await service.read('editor',caseId,'cash')).total,2);
  page=await service.read('editor',caseId,'cash');await service.change('editor',{...command,mutationId:randomUUID(),expectedRevision:page.revision,changes:{through:'2026-05-31'}});assert.equal((await service.read('editor',caseId,'cash')).total,3);
 });
 await t.test('outbox failure rolls back source, derived expenses/assets/cash, history and receipt together',async()=>{
  const before=(await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0];
  await db.pool.query("CREATE FUNCTION public.ap16_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test interruption'; END $$; CREATE TRIGGER ap16_fail BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION public.ap16_fail()");
  const command={...c,mutationId:randomUUID(),section:'debts',expectedRevision:before.revision,changes:{glaeubiger:'Test',hauptforderung:'10.00',status:'ratenzahlung',ratenhoehe:'1.00',ratenintervall:'monatlich'}};
  try{await assert.rejects(service.change('editor',command));assert.deepEqual((await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1',[caseId])).rows[0],before);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_finance_history WHERE mutation_id=$1',[command.mutationId])).rows[0].n,0);}finally{await db.pool.query('DROP TRIGGER ap16_fail ON poc_outbox; DROP FUNCTION public.ap16_fail()');}
  await service.change('editor',command);assert.equal((await service.read('editor',caseId,'debts')).totals.rest,'10.00');
 });
});
