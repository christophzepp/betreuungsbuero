import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {entryId} from '../tools/test-lab/documentation-fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {postgresDocumentation} from '@betreuungsbuero/persistence/postgres-documentation';
import {postgresReports} from '@betreuungsbuero/persistence/postgres-report';
import type {CareCommand} from '@betreuungsbuero/contracts/care';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: complete documentation metadata shares entry OCC, preserves attachments and excludes removed records from future reports',{timeout:60000},async t=>{
  const db=await fixture();t.after(()=>db.close());const service=care(postgresCare(db.writerPool));
  const send=async(entry:string,changes:CareCommand['changes'],action:CareCommand['action']='change')=>service.change('editor',{caseId,section:'documentation',entry,action,changes,expectedRevision:(await service.read('editor',caseId,'documentation',entry)).revision,mutationId:randomUUID()});
  await t.test('creation returns stable identity and report approval never uses internal note',async()=>{
    const page=await service.read('editor',caseId,'documentation','new');
    const c:CareCommand={caseId,section:'documentation',entry:'new',action:'add',expectedRevision:page.revision,mutationId:randomUUID(),changes:{date:'2026-09-30',year:'2026',type:'Besuch',freeDetail:'Berichtstext',note:'INTERN',reportRelevant:true,reportTargets:['initial.contact_notes']}};
    const receipt=await service.change('editor',c);assert.deepEqual(await service.change('editor',c),receipt);
    const record=await service.read('editor',caseId,'documentation',receipt.entry);assert.equal(record.record?.values.type,'Besuch');assert.equal(record.revision,1);
    const saved=(await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,receipt.entry])).rows[0].data;assert.equal(saved.reportSummary,'Berichtstext');assert.equal(saved.note,'INTERN');
  });
  await t.test('metadata patch retains attachments, legacy labels and unknown fields exactly',async()=>{
    const before=(await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,entryId])).rows[0].data;
    await send(entryId,{actor:'Neue Person',type:'Gespräch',date:'2026-09-30'});
    const after=(await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,entryId])).rows[0].data;
    for(const key of Object.keys(before).filter(k=>!['actor','type','date'].includes(k)))assert.deepEqual(after[key],before[key],key);
    await assert.rejects(service.change('editor',{caseId,section:'documentation',entry:entryId,action:'change',expectedRevision:1,mutationId:randomUUID(),changes:{note:'stale'}}),status(412));
  });
  await t.test('removal preserves the raw row and historical values, hides it from old editors and future report snapshots',async()=>{
    await send(entryId,{freeDetail:'Entfernter Berichtstext',reportRelevant:true,reportTargets:['initial.contact_notes']});
    const reports=postgresReports(db.writerPool),request={caseId,exportId:randomUUID(),target:'initial.contact_notes' as const,from:'2026-01-01',to:'2026-12-31'};
    const old=await reports.reserve('editor',request);assert.ok(old.record.snapshot.entries.some(e=>e.entryId===entryId));
    await send(entryId,{},'remove');await assert.rejects(service.read('editor',caseId,'documentation',entryId),status(404));
    await assert.rejects(postgresDocumentation(db.writerPool).read('editor',caseId,entryId),status(404));
    const newer=await reports.reserve('editor',{...request,exportId:randomUUID()});assert.ok(!newer.record.snapshot.entries.some(e=>e.entryId===entryId));
    assert.deepEqual((await reports.read('editor',caseId,request.exportId)).snapshot,old.record.snapshot);
    assert.ok((await db.pool.query('SELECT care_removed_at FROM poc_documentation WHERE case_id=$1 AND id=$2',[caseId,entryId])).rows[0].care_removed_at);
    const history=await service.history('editor',caseId,'documentation');assert.equal(history[0].action,'remove');assert.equal(history[0].changes.freeDetail.before,'Entfernter Berichtstext');
  });
});
