import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {finance} from '@betreuungsbuero/application/finance';
import {postgresFinance} from '@betreuungsbuero/persistence/postgres-finance';
import {debtFollowUps,debtWarnings} from '@betreuungsbuero/domain/finance-deadlines';
test('AP16 debt deadline is explicit, exact and stable across rendering days',()=>{
 const debt={id:'d',glaeubiger:'Test',hauptforderung:'100.01',ratenhoehe:'10.00',ratenintervall:'monatlich',status:'ratenzahlung',fristLinked:true,fristBasis:'2026-01-31'};
 assert.equal(debtFollowUps(debt)['linked-deadlines'].dueDate,'2026-12-31');
 assert.deepEqual(debtFollowUps({...debt,status:'pausiert'}),{});assert.deepEqual(debtFollowUps({...debt,basisGezahlt:'100.01'}),{});
 assert.throws(()=>debtFollowUps({...debt,fristBasis:''}),/Bezugsdatum/);
 assert.equal(debtWarnings({...debt,dauerauftrag:true,basisGezahlt:'110.00'}).length,3);
});
test('AP16 debt follow-ups commit atomically, retain identities and reject conflicting independent edits',{timeout:90000},async t=>{
 const db=await fixture();t.after(()=>db.close());const service=finance(postgresFinance(db.writerPool));
 const command={caseId,mutationId:randomUUID(),expectedRevision:1,section:'debts',parent:'',entry:'new',action:'add',changes:{glaeubiger:'Test',hauptforderung:'100.00',status:'ratenzahlung',ratenhoehe:'10.00',ratenintervall:'monatlich',fristLinked:true,fristBasis:'2026-10-02'},reason:''};
 let receipt=await service.change('editor',command);assert.deepEqual(await service.change('editor',command),receipt);
 const originals=(await db.pool.query('SELECT section,id,data FROM poc_care_followups WHERE case_id=$1 ORDER BY section',[caseId])).rows;assert.equal(originals.length,3);assert.equal(originals[0].data.status,'draft');
 const change=async(changes:Record<string,string|boolean>)=>{receipt=await service.change('editor',{...command,mutationId:randomUUID(),expectedRevision:receipt.revision,entry:receipt.entry,action:'change',changes,reason:'Geprüft'});};
 await change({status:'pausiert'});assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_followups')).rows[0].n,0);
 await change({status:'ratenzahlung'});assert.deepEqual((await db.pool.query('SELECT id FROM poc_care_followups ORDER BY section')).rows.map(r=>r.id),originals.map(r=>r.id));
 await db.pool.query("UPDATE poc_care_followups SET data=jsonb_set(data,'{title}','\"Unabhängig bearbeitet\"') WHERE section='linked-deadlines'");
 const before=(await service.read('editor',caseId,'debts')).revision;
 await assert.rejects(change({ratenhoehe:'20.00'}),(e:unknown)=>(e as {status:number}).status===409);assert.equal((await service.read('editor',caseId,'debts')).revision,before);
 await db.pool.query('UPDATE poc_care_followups SET data=$1 WHERE id=$2',[originals[1].data,originals[1].id]);
 await change({basisGezahlt:'100.00'});assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_followups')).rows[0].n,0);
 assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_finance_followup_history')).rows[0].n,12);
});
