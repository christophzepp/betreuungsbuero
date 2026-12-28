import {mkdir,readdir} from 'node:fs/promises';
import {followUpWorker} from '@betreuungsbuero/application/follow-up';
import {followUpJobs} from '@betreuungsbuero/persistence/follow-up';
import {caseFolders} from '@betreuungsbuero/persistence/case-folders';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId,originalData} from '../tools/test-lab/fixture.ts';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {caseQuery,type CaseQuery} from '@betreuungsbuero/contracts/cases';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
const query:CaseQuery={q:'',state:'all',year:'',cursor:'',limit:100};
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP14: strict bounded filters reject ambiguous/oversized inputs',()=>{
  assert.equal(caseQuery(new URLSearchParams()).limit,25);
  for(const s of ['limit=101','limit=0','state=other','q=x&q=y','year=26','other=x','q='+ 'a'.repeat(201)])assert.throws(()=>caseQuery(new URLSearchParams(s)),status(422));
});
test('AP14: authorized case catalogue, 2,000 cases, OCC, atomic creation and archive', {timeout:90000},async t=>{
  const db=await fixture();t.after(()=>db.close());const service=cases(postgresCases(db.writerPool));
  await t.test('2,000 authorized cases are visited exactly once in bounded stable pages; huge case fields never travel',async()=>{
    await db.pool.query(`INSERT INTO poc_cases(id,title,data) SELECT ('a0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Lastfall '||n,'{"healthInfo":{"notes":""}}' FROM generate_series(1,2000) n;
      INSERT INTO poc_access SELECT 'load',id,true FROM poc_cases WHERE title LIKE 'Lastfall %'`);
    await db.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{privateLarge}',to_jsonb(repeat('SECRET-LARGE',1000000))) WHERE id=$1",[caseId]);
    let cursor='',seen:string[]=[];
    do{const page=await service.list('load',{...query,cursor});assert.equal(page.total,2000);assert.ok(page.items.length<=100);seen.push(...page.items.map(x=>x.caseId));cursor=page.next??'';}while(cursor);
    assert.equal(seen.length,2000);assert.equal(new Set(seen).size,2000);assert.deepEqual(seen,[...seen].sort());
    const small=await service.read('editor',caseId);assert.ok(JSON.stringify(small).length<600);assert.doesNotMatch(JSON.stringify(small),/SECRET-LARGE|medications/);
    await db.pool.query('UPDATE poc_cases SET data=$1 WHERE id=$2',[originalData,caseId]);
  });
  await t.test('all list/count/search/archive paths exclude foreign and explicitly granted demo cases',async()=>{
    const demo='de300001-0000-4000-8000-000000000001';
    await db.pool.query("INSERT INTO poc_cases(id,title,data) VALUES($1,'Demo SECRET',$2)",[demo,originalData]);
    await db.pool.query("INSERT INTO poc_access VALUES('reader',$1,true)",[demo]);
    assert.equal((await service.list('reader',query)).total,1);
    for(const q of ['Beta','Demo SECRET','Lastfall','%','_'])assert.equal((await service.list('reader',{...query,q})).total,0);
    for(const id of [demo,otherCaseId,randomUUID()])await assert.rejects(service.read('reader',id),status(404));
    assert.equal((await service.list('outsider',query)).total,0);await assert.rejects(service.list(null,query),status(401));
    await assert.rejects(service.change('reader',{caseId:demo,mutationId:randomUUID(),expectedRevision:1,fields:{title:'demo',fileNumber:''},archived:false}),status(404));
  });
  await t.test('cursor is query/actor-bound and a removed preceding row cannot skip the next visible row',async()=>{
    const first=await service.list('editor',{...query,limit:1});assert.ok(first.next);
    await assert.rejects(service.list('reader',{...query,cursor:first.next!}),status(422));
    await assert.rejects(service.list('editor',{...query,q:'changed',cursor:first.next!}),status(422));
    await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);
    const next=await service.list('editor',{...query,cursor:first.next!});assert.deepEqual(next.items.map(x=>x.caseId),[otherCaseId]);assert.equal(next.total,1);
    await db.pool.query("INSERT INTO poc_access VALUES('editor',$1,true)",[caseId]);
  });
  const command={caseId:randomUUID(),mutationId:randomUUID(),fields:{title:'Neu % Fall',fileNumber:'AZ_14'}};
  await t.test('creation requires office capability, same-key races return one durable receipt and grant no other actor',async()=>{
    await assert.rejects(service.create('reader',command),status(403));
    const results=await Promise.all([service.create('editor',command),service.create('editor',command)]);assert.deepEqual(results[0],results[1]);
    assert.deepEqual(await service.receipt('editor',command.caseId,command.mutationId),results[0]);
    for(const table of ['poc_cases','poc_receipts','poc_audit','poc_outbox']){const column=table==='poc_cases'?'id':'case_id';
      if(table==='poc_outbox')assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_outbox WHERE mutation_id=$1',[command.mutationId])).rows[0].n,1);
      else assert.equal((await db.pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE ${column}=$1`,[command.caseId])).rows[0].n,1);}
    await assert.rejects(service.read('reader',command.caseId),status(404));
    await assert.rejects(service.create('editor',{...command,fields:{...command.fields,title:'different'}}),status(409));
    assert.equal((await service.list('editor',{...query,q:'%'})).total,1);assert.equal((await service.list('editor',{...query,q:'AZ_14'})).total,1);
  });
  await t.test('renaming/archive/restore preserve ID, unknown data, timestamp, and whole-case revision conflicts',async()=>{
    const c={caseId,mutationId:randomUUID(),expectedRevision:1,fields:{title:'Alpha archiviert',fileNumber:'AZ14'},archived:true};
    const first=await service.change('editor',c);assert.equal(first.revision,2);const archive=await service.read('editor',caseId);assert.ok(archive.archivedAt);
    assert.equal((await service.list('reader',{...query,state:'active'})).total,0);
    assert.equal((await service.list('reader',{...query,state:'archived',year:archive.archivedAt!.slice(0,4)})).total,1);
    assert.deepEqual(await service.change('editor',c),first);
    await assert.rejects(service.change('editor',{...c,mutationId:randomUUID()}),status(412));
    await service.change('editor',{...c,expectedRevision:2,mutationId:randomUUID(),fields:{...c.fields,title:'Name neu'}});
    assert.equal((await service.read('editor',caseId)).archivedAt,archive.archivedAt);
    const notes=healthNotes(postgresNotes(db.writerPool));await notes.change('editor',{schemaVersion:1,caseId,mutationId:randomUUID(),expectedRevision:3,note:'Parallel'});
    await assert.rejects(service.change('editor',{...c,expectedRevision:3,mutationId:randomUUID()}),status(412));
    await service.change('editor',{...c,expectedRevision:4,mutationId:randomUUID(),archived:false});
    assert.equal((await service.read('editor',caseId)).archivedAt,null);
    const stored=(await db.pool.query('SELECT data FROM poc_cases WHERE id=$1',[caseId])).rows[0].data;
    assert.deepEqual(stored.unknownLegacyField,originalData.unknownLegacyField);assert.equal(stored.healthInfo.notes,'Parallel');
  });
  await t.test('case events create stable directories and expose follow-up separately from immutable receipts',async()=>{
    const before=await service.status('editor',command.caseId,command.mutationId);assert.equal(before.followUp.status,'pending');
    await mkdir(db.artifactDirectory);
    const worker=followUpWorker(followUpJobs(db.followUpPool),caseFolders(db.artifactDirectory));
    while(await worker.once()){ /* Drain the finite synthetic jobs. */ }
    const after=await service.status('editor',command.caseId,command.mutationId);assert.equal(after.followUp.status,'completed');assert.deepEqual(after.receipt,before.receipt);
    const dirs=await readdir(db.artifactDirectory);assert.ok(dirs.includes(command.caseId));assert.ok(dirs.includes(caseId));
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM poc_outbox WHERE state<>'completed'")).rows[0].n,0);
    await assert.rejects(service.status('reader',command.caseId,command.mutationId),status(404));
  });
  await t.test('ordinary case write rights do not imply office management, revoke blocks writes and old receipts',async()=>{
    await db.pool.query("INSERT INTO poc_access VALUES('case-editor',$1,true)",[caseId]);
    await assert.rejects(service.change('case-editor',{caseId,mutationId:randomUUID(),expectedRevision:5,fields:{title:'x',fileNumber:''},archived:false}),status(403));
    await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[command.caseId]);
    await assert.rejects(service.receipt('editor',command.caseId,command.mutationId),status(404));
    await assert.rejects(service.create('editor',command),status(404));
  });
  await t.test('an outbox failure rolls back case, grant, receipt and audit; same intent succeeds afterwards',async()=>{
    const c={...command,caseId:randomUUID(),mutationId:randomUUID()};
    await db.pool.query("CREATE FUNCTION public.ap14_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$; CREATE TRIGGER ap14_fail BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION ap14_fail()");
    try{await assert.rejects(service.create('editor',c));assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_cases WHERE id=$1',[c.caseId])).rows[0].n,0);
      assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_access WHERE case_id=$1',[c.caseId])).rows[0].n,0);
    }finally{await db.pool.query('DROP TRIGGER ap14_fail ON poc_outbox; DROP FUNCTION ap14_fail()');}
    assert.equal((await service.create('editor',c)).status,'committed');
  });
  await t.test('documentation loader returns only 25 short summaries and rechecks case grants',async()=>{
    await db.pool.query(`INSERT INTO poc_documentation(case_id,id,data) SELECT $1,('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,jsonb_build_object('date','2026-09-30','reportSummary',repeat('a',1000),'private','DO-NOT-TRANSFER') FROM generate_series(1,60) n`,[caseId]);
    const first=await service.documentation('reader',caseId,'');assert.equal(first.items.length,25);assert.ok(first.next);assert.doesNotMatch(JSON.stringify(first),/DO-NOT-TRANSFER/);
    for(const entry of first.items)assert.ok((entry.summary?.length??0)<=240);
    await assert.rejects(service.documentation('reader',otherCaseId,''),status(404));
  });
  await t.test('writer role cannot bypass metadata functions and creation remains durable across restart',async()=>{
    await assert.rejects(db.writerPool.query("UPDATE poc_cases SET catalog_archived_at=now() WHERE id=$1",[caseId]));
    await assert.rejects(db.writerPool.query("INSERT INTO poc_case_managers VALUES('reader')"));
    await db.restart();const service2=cases(postgresCases(db.writerPool));assert.equal((await service2.read('editor',caseId)).revision,5);
  });
});
