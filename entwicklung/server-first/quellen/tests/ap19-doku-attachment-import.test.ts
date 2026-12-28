import {test,type TestContext} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {careImportFixture} from '../tools/test-lab/care-import-fixture.ts';
import {migrationTarget,migrationCase,migrationDocument} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {prepareCareImport} from '@betreuungsbuero/persistence/care-import-source';
import {applyCareImport} from '@betreuungsbuero/persistence/care-import-target';
import {prepareFileImport,applyFileImport} from '@betreuungsbuero/persistence/file-import';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {blankFile} from '@betreuungsbuero/contracts/files';
import {digest} from '@betreuungsbuero/persistence/migration-values';
import {inspectDocuments} from '../ops/backup/document-preview.ts';
import {dokuImportCli} from '../ops/doku-attachment-import-main.ts';
import {applyDoku,listDoku,prepareDoku} from '../packages/persistence/doku-attachment-import.ts';
import {projectDoku} from '../packages/persistence/doku-attachment-project.ts';

const actor='legacy-local-91',entry='eintrag-alt',slot='foto-alt',direct='doc_files:'+migrationDocument;
const link={entry,slot,file:migrationDocument,detail:JSON.stringify({caseId:migrationCase,entryId:entry,photoId:slot,sha256:digest('Synthetic current document')})};
async function setup(t:TestContext){
 const db=await fixture(),source=await migrationTarget(db.pool,db.adminOptions);
 t.after(async()=>{await source.close();await db.close();});
 const dir=db.artifactDirectory,out=join(dir,'verified'),root=join(dir,'target');
 await mkdir(dir);await mkdir(root);await mkdir(join(root,'office'));
 const f=await careImportFixture(join(dir,'source'),sqlite=>{
  sqlite.exec(`CREATE TABLE doc_links(module TEXT NOT NULL, owner_id TEXT NOT NULL, slot TEXT NOT NULL,
    file_id TEXT NOT NULL REFERENCES doc_files(id), detail_json TEXT NOT NULL, PRIMARY KEY(module,owner_id,slot));`);
  const add=sqlite.prepare('INSERT INTO doc_links VALUES(?,?,?,?,?)');
  add.run('doku-photo',entry,slot,migrationDocument,link.detail);
  add.run('doku-photo','abgetrennt',slot,migrationDocument,'{}');
  add.run('other',entry,slot,migrationDocument,'{}');
  sqlite.prepare('UPDATE case_doku_entries SET data_json=? WHERE id=?').run(JSON.stringify({
   date:'2026-09-28',note:'synthetisch',fileId:migrationDocument,
   photos:[{id:slot,size:26},{id:'missing',size:26}]
  }),entry);
 });
 const rules=JSON.parse(f.policy),text={types:['text']};
 rules.tables.doc_links={identity:['module','owner_id','slot'],columns:{
  module:text,owner_id:text,slot:text,file_id:{...text,reference:{table:'doc_files',column:'id'}},detail_json:text
 }};
 rules.tables.case_doku_entries.columns.data_json.json.properties.photos={type:'array',items:{type:'object',
   properties:{id:{type:'string'},size:{type:'number'}}}};
 const policy=JSON.stringify(rules),migrated=await migrateSqlite(source.pool,{snapshot:f.snapshot,policy,output:out});
 assert.equal(migrated.status,'verified',await readFile(join(out,'diagnostics.ndjson'),'utf8'));
 f.mapping.sourceIdentity=migrated.sourceIdentity;
 const opts={snapshot:f.snapshot,policy,objects:join(out,'objects'),mapping:f.mapping},care=await prepareCareImport(source.pool,opts);
 const files=await prepareFileImport(source.pool,opts,{version:1,actors:{[direct]:actor},
  timestamps:{[direct]:'2026-10-03T08:00:00Z','doc_versions:version_alt_1':'2026-10-02T08:00:00Z'},
  values:{[direct]:{...blankFile(),name:'Original.txt'}},versionOrder:{[direct]:['doc_versions:version_alt_1']}});
 const store=await documentFiles(root);
 await db.pool.query('TRUNCATE poc_cases,poc_case_managers CASCADE');
 await applyCareImport(db.pool,care,care.identity);
 await applyFileImport(db.pool,files,files.identity,opts.objects,{case:store,office:await documentFiles(join(root,'office'))});
 await db.pool.query('INSERT INTO poc_file_grants VALUES($1,true,true)',[actor]);
 await db.pool.query('INSERT INTO poc_identity_users(id,username,display_name,online_allowed,administrator,revision) VALUES($1,$1,$1,true,true,1)',[actor]);
 const input={sourceImport:files.identity,snapshot:f.snapshot},[old,head]=files.plan.versions;
 const bindings=[{legacyCase:migrationCase,entry,slot:'',versionId:old.id},{legacyCase:migrationCase,entry,slot,versionId:head.id}];
 const mapping={version:1 as const,actor,bindings};
 const c=f.mapping.cases[0],caseId=c.runtimeId,entryId=c.documentation[0].runtimeId;
 const read=()=>postgresCare(db.writerPool).attachments(actor,caseId,'documentation',entryId,'');
 const prepare=()=>prepareDoku(db.pool,input,mapping,store);
 const apply=(expected:string)=>applyDoku(db.pool,input,mapping,store,expected);
 return {db,files,care,dir,root,store,mapping,input,caseId,entryId,read,prepare,apply};
}

test('AP19/AP15 verbindet alte Dokumentationsanlagen nur nach Versionswahl und Freigabe',{timeout:90000},async t=>{
 const {db,files,care,dir,root,store,mapping,input,caseId,entryId,read,prepare,apply}=await setup(t);
 const [old,head]=files.plan.versions;
 const config=join(dir,'config'),choice=join(dir,'choice'),results=(name:string)=>join(dir,name);
 const {host,port,user,password,database}=db.adminOptions;
 await writeFile(config,JSON.stringify({host,port,user,password,database}),{mode:0o600});
 await writeFile(choice,JSON.stringify(mapping),{mode:0o600});
 const cmd=(mode:string,...rest:string[])=>dokuImportCli([mode,config,input.snapshot,input.sourceImport,results(mode),...rest]);
 assert.deepEqual(await cmd('list'),{status:'listed',choices:2,blocked:2});
 const listed=await listDoku(db.pool,input);
 assert.deepEqual(listed.blocked.map(r=>r.reason),['missing-link','orphan']);
 assert.deepEqual(listed.choices.map(r=>r.versions.length),[2,1]);
 assert.doesNotMatch(JSON.stringify(listed),/synthetisch|DO_NOT_LOG/i);
 const {identity,plan}=await prepare();
 assert.equal((await cmd('prepare',root,choice) as {identity:string}).identity,identity);
 assert.deepEqual(plan.entries.map(e=>e.expectedRevision),[1,2]);
 assert.equal((await read()).files.length,0);
 await t.test('Bestand, Version, Fall, Foto und Kennungen müssen zusammenpassen',async()=>{
  await assert.rejects(listDoku(db.writerPool,input),/OWNER_REQUIRED/);
  const [a,b]=mapping.bindings;
  for(const bindings of [[a,a],[{...b,versionId:old.id}],[{...a,legacyCase:'anderer'}],[{...a,versionId:head.id},b]])
   await assert.rejects(prepareDoku(db.pool,input,{...mapping,bindings},store),/REFERENCE|VERSION/);
  const project=(detail:string)=>projectDoku(care.plan,files.plan,[{...link,detail}]);
  for(const detail of ['{"caseId":"falsch"}','{"entryId":"falsch"}','{"sha256":"falsch"}','{"caseId":"a","caseId":"b"}'])
   assert.equal(project(detail).choices.length,1);
  assert.throws(()=>projectDoku(care.plan,files.plan,[link,link]),/DUPLICATE_LINK/);
  const other=structuredClone(files.plan);
  other.items[0].scope=care.plan.cases[1].runtimeId;
  assert.equal(projectDoku(care.plan,other,[link]).choices.length,0);
 });
 await t.test('Zieländerung, Rechteentzug, abweichende Bytes und falscher Vorschauhash sperren den Import',async()=>{
  await assert.rejects(apply('f'.repeat(64)),/PREVIEW_CHANGED/);
  const installation=(await db.pool.query('SELECT installation_id FROM poc_installation')).rows[0].installation_id;
  await db.pool.query('UPDATE poc_installation SET installation_id=$1',[randomUUID()]);
  await assert.rejects(apply(identity),/PREVIEW_CHANGED/);
  await db.pool.query('UPDATE poc_installation SET installation_id=$1',[installation]);
  await db.pool.query('UPDATE poc_documents SET head=$1',[old.id]);
  await assert.rejects(apply(identity),/TARGET_OR_RIGHTS/);
  await db.pool.query('UPDATE poc_documents SET head=$1',[head.id]);
  await db.pool.query('UPDATE poc_file_items SET deleted=true');
  await assert.rejects(apply(identity),/TARGET_OR_RIGHTS/);
  await db.pool.query('UPDATE poc_file_items SET deleted=false');
  for(const [table,column] of [['poc_identity_users','active'],['poc_file_grants','can_write'],['poc_access','can_write']]){
   const filter=table==='poc_identity_users'?'id':'actor';
   await db.pool.query(`UPDATE ${table} SET ${column}=false WHERE ${filter}=$1`,[actor]);
   await assert.rejects(apply(identity),/TARGET_OR_RIGHTS/);
   await db.pool.query(`UPDATE ${table} SET ${column}=true WHERE ${filter}=$1`,[actor]);
  }
  await db.pool.query('UPDATE poc_documentation SET revision=2');
  await assert.rejects(apply(identity),/PREVIEW_CHANGED/);
  await db.pool.query('UPDATE poc_documentation SET revision=1');
  const path=join(root,'objects',head.id+'.blob'),original=await readFile(path);
  await writeFile(path,Buffer.alloc(original.length));
  await assert.rejects(apply(identity),/Dokumentbytes/);
  await writeFile(path,original);
  assert.equal((await read()).files.length,0);
 });
 await t.test('Ein Abbruch beim zweiten Verweis rollt den ersten und seine Historie zurück',async()=>{
  await db.pool.query(`CREATE FUNCTION refuse_link() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.revision=3 THEN RAISE EXCEPTION 'simulate failure'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER refuse BEFORE INSERT ON poc_care_attachment_history FOR EACH ROW EXECUTE FUNCTION refuse_link()`);
  await assert.rejects(apply(identity),/simulate failure/);
  await db.pool.query('DROP TRIGGER refuse ON poc_care_attachment_history');
  const page=await read();
  assert.equal(page.revision,1);assert.equal(page.history.length+page.files.length,0);
 });
 await t.test('Die bestätigte Übernahme ist im Facheintrag sichtbar, wiederholbar und durch die Sicherungsprüfung gedeckt',async()=>{
  assert.equal((await cmd('apply',root,choice,identity)).status,'imported');
  assert.equal((await apply(identity)).status,'already-imported');
  const page=await read();
  assert.equal(page.revision,3);assert.equal(page.history.length,2);
  assert.deepEqual(page.files.map(f=>f.versionId).sort(),[old.id,head.id].sort());
  assert.equal((await inspectDocuments(db.adminOptions,root)).verified,2);
  assert.deepEqual((await db.pool.query('SELECT data FROM poc_documentation')).rows[0].data,
   care.plan.cases.find(c=>c.runtimeId===caseId)!.documentation[0].data);
  await postgresCare(db.writerPool).attach(actor,{caseId,entry:entryId,section:'documentation',action:'detach',
   expectedRevision:3,mutationId:randomUUID(),versionId:old.id});
  await assert.rejects(apply(identity),/ALREADY_PROCESSED/);
  assert.deepEqual((await read()).files.map(f=>f.versionId),[head.id]);
 });
});
