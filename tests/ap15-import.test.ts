import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fixture} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {careImportCli} from '@betreuungsbuero/persistence/care-import-cli';
import {parseCareImportMapping,sqliteArchiveInstant} from '@betreuungsbuero/contracts/care-import';
import {projectCareImport} from '@betreuungsbuero/domain/care-import-project';
import {canonical,digest} from '@betreuungsbuero/persistence/migration-values';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
const status=(n:number)=>(e:unknown)=>(e as {status:number}).status===n;
test('AP15: verified AP10 archive enters the runtime with original identities, rights and normalized stores',{timeout:60000},async t=>{
 const db=await fixture(),target=await migrationTarget(db.pool,db.adminOptions);t.after(async()=>{await target.close();await db.close();});await mkdir(db.artifactDirectory);
 const f=await careImportFixture(join(db.artifactDirectory,'source')),output=join(db.artifactDirectory,'archive'),run=await migrateSqlite(target.pool,{snapshot:f.snapshot,policy:f.policy,output});assert.equal(run.status,'verified',await readFile(join(output,'diagnostics.ndjson'),'utf8'));f.mapping.sourceIdentity=run.sourceIdentity;
 const options={snapshot:f.snapshot,policy:f.policy,objects:join(output,'objects'),mapping:f.mapping},p=await prepareCareImport(target.pool,options);assert.equal(p.identity,digest(canonical(p.plan)));assert.doesNotMatch(JSON.stringify(p),/DO_NOT_LOG|password_hash|secretCiphertext/);
 await t.test('preview is deterministic and changed source state or copy is rejected',async()=>{
  assert.deepEqual(await prepareCareImport(target.pool,options),p);
  await target.pool.query("UPDATE sf_migration_run SET state='blocked'");await assert.rejects(prepareCareImport(target.pool,options),/SOURCE_NOT_VERIFIED/);await target.pool.query("UPDATE sf_migration_run SET state='verified'");
  await target.pool.query("UPDATE sf_cases SET data=data-'amount'");await assert.rejects(prepareCareImport(target.pool,options),/SOURCE_MISMATCH/);await target.pool.query('UPDATE sf_cases SET data=raw_json::jsonb');
 });
 await t.test('runtime credentials, wrong preview and nonempty target cannot import',async()=>{
  await assert.rejects(applyCareImport(db.writerPool,p,p.identity),/OWNER_REQUIRED/);await assert.rejects(applyCareImport(db.pool,p,'a'.repeat(64)),/PREVIEW_CHANGED/);await assert.rejects(applyCareImport(db.pool,p,p.identity),/TARGET_NOT_EMPTY/);
 });
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');
 await t.test('a failure after case writes rolls everything back',async()=>{
  await db.pool.query("CREATE FUNCTION fail_import() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic import failure'; END $$; CREATE TRIGGER fail_import BEFORE INSERT ON poc_care_source_rows FOR EACH ROW EXECUTE FUNCTION fail_import()");
  await assert.rejects(applyCareImport(db.pool,p,p.identity),/synthetic import failure/);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_cases')).rows[0].n,0);assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_care_imports')).rows[0].n,0);
  await db.pool.query('DROP TRIGGER fail_import ON poc_care_source_rows');
 });
 await t.test('all imported stores and UTC archive timestamps agree; replay adds nothing',async()=>{
  assert.equal((await applyCareImport(db.pool,p,p.identity)).status,'imported');assert.equal((await applyCareImport(db.pool,p,p.identity)).status,'already-imported');
  const service=care(postgresCare(db.writerPool)),id=f.mapping.cases[0].runtimeId,doc=f.mapping.cases[0].documentation[0].runtimeId;
  assert.equal(await service.legacyCase('legacy-local-91',f.mapping.cases[0].legacyId),id);await assert.rejects(service.legacyCase('outsider',f.mapping.cases[0].legacyId),status(404));
  assert.equal((await service.read('legacy-local-91',id,'documentation',doc)).record?.legacyId,'eintrag-alt');
  assert.equal((await service.read('legacy-local-91',id,'health')).legacyCaseId,f.mapping.cases[0].legacyId);
  assert.equal((await service.read('legacy-local-91',id,'health')).record?.values.notes,'Keine echten Falldaten.');assert.equal((await service.read('legacy-online-91',id,'health')).canWrite,false);
  assert.equal((await service.read('legacy-local-91',id,'documentation',doc)).record?.values.note,'synthetisch');assert.equal((await service.read('legacy-local-91',id,'report-initial')).record?.values.health_notes,'Bewusst manuell');
  await assert.rejects(service.read('outsider',id,'person'),status(404));await assert.rejects(service.change('legacy-online-91',{caseId:id,section:'health',entry:'',expectedRevision:1,mutationId:randomUUID(),action:'change',changes:{notes:'Denied'}}),status(403));
  const row=(await db.pool.query('SELECT data,catalog_archived_at FROM poc_cases WHERE id=$1',[f.mapping.cases[1].runtimeId])).rows[0];assert.equal(row.catalog_archived_at.toISOString(),'2026-09-28T14:03:04.000Z');assert.equal(row.data.amount,'123456789012345.67');assert.equal(row.data.nullable,null);
  const before=(await db.pool.query('SELECT original FROM poc_legacy_cases WHERE case_id=$1',[id])).rows[0].original;assert.equal(JSON.parse(before.stammdaten_json).person.name,'Synthetisch Ä');
  await assert.rejects(db.writerPool.query('DELETE FROM poc_care_imports'),/permission denied/);
 });
 await t.test('CLI makes a private review artifact and refuses a changed preview before any target write',async()=>{
  const config=join(db.artifactDirectory,'source-config.json'),policy=join(db.artifactDirectory,'policy.json'),map=join(db.artifactDirectory,'mapping.json'),preview=join(db.artifactDirectory,'preview.json');
  const clean=({host,port,user,password,database}:typeof target.config)=>({host,port,user,password,database});await writeFile(config,JSON.stringify(clean(target.config)),{mode:0o600});await writeFile(policy,f.policy);await writeFile(map,JSON.stringify(f.mapping));
  const args=['--source',config,'--snapshot',f.snapshot,'--policy',policy,'--objects',options.objects,'--mapping',map,'--output',preview];assert.equal((await careImportCli(['prepare',...args])).identity,p.identity);if(process.platform!=='win32')assert.equal((await stat(preview)).mode&0o777,0o600);
  assert.equal(JSON.parse(await readFile(preview,'utf8')).identity,p.identity);await assert.rejects(careImportCli(['prepare',...args]),/EEXIST/);
  const destination=join(db.artifactDirectory,'target-config.json');await writeFile(destination,JSON.stringify(clean(db.adminOptions)),{mode:0o600});
  const applyArgs=['--source',config,'--target',destination,'--snapshot',f.snapshot,'--policy',policy,'--objects',options.objects,'--mapping',map];
  await assert.rejects(careImportCli(['apply',...applyArgs,'--expect','0'.repeat(64),'--output',join(db.artifactDirectory,'rejected.json')]),/CARE_IMPORT_PREVIEW_CHANGED/);
  assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_legacy_cases')).rows[0].n,2);
  assert.equal((await careImportCli(['apply',...applyArgs,'--expect',p.identity,'--output',join(db.artifactDirectory,'replayed.json')])).status,'already-imported');
 });
 await target.close();await db.restart();assert.equal((await db.pool.query('SELECT count(*)::int n FROM poc_legacy_cases')).rows[0].n,2);
});
test('AP15: ambiguous identities, owner access, local/online differences and source collisions fail closed',()=>{
 const mapping=parseCareImportMapping({version:1,sourceIdentity:'a'.repeat(64),cases:[{legacyId:'old',runtimeId:randomUUID(),documentation:[]}],actors:[{legacyId:'1',local:'local',online:'online'},{legacyId:'2',local:'reader',online:null}]});
 const tables={cases:[{id:'old',label:'Fall',owner_user_id:'2',stammdaten_json:'{"healthInfo":{"notes":""},"unknown":false}'}],users:[{id:'1',allow_local:1,allow_online:1,permissions_json:'{"local":{"viewAllCases":true},"online":{"viewCases":false}}'},{id:'2',allow_local:1,allow_online:0}],case_access:[]};
 assert.deepEqual(projectCareImport(tables,mapping).cases[0].grants,[{actor:'local',write:false},{actor:'reader',write:true}]);
 assert.throws(()=>parseCareImportMapping({...mapping,actors:[{legacyId:'1',local:'same',online:'same'}]}),status(422));
 assert.throws(()=>projectCareImport({...tables,case_access:[{case_id:'old',user_id:'1',level:'owner'}]},mapping),status(422));
 assert.throws(()=>projectCareImport({...tables,cases:[{...tables.cases[0],owner_user_id:'missing'}]},mapping),status(422));
 assert.throws(()=>projectCareImport({...tables,users:[{...tables.users[0],can_view_documents:0},tables.users[1]]},mapping),status(422));
 const conflicting={...tables,cases:[{...tables.cases[0],stammdaten_json:'{"contactProfile":{"turnusDays":14}}'}],office_json:[{key:'kontaktmonitor',data_json:'{"entries":[{"caseId":"old","turnusDays":30}]}'}]};assert.throws(()=>projectCareImport(conflicting,mapping),status(422));
 assert.throws(()=>sqliteArchiveInstant('2026-02-30 14:00:00'),status(422));assert.throws(()=>sqliteArchiveInstant('28.09.2026'),status(422));
});
