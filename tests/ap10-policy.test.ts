import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {migrationSnapshot,migrationTarget,migrationPolicy,migrationCase} from '../tools/test-lab/migration-fixture.ts';
import {readPolicy,inspectJson} from '@betreuungsbuero/persistence/migration-policy';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {installMigrationSchema} from '@betreuungsbuero/persistence/migration-target';
test('AP10: policy is explicit; malformed rules, unknown formats, ambiguous JSON and unsafe numbers fail closed',()=>{
  assert.deepEqual(readPolicy(JSON.stringify(migrationPolicy)),migrationPolicy);
  for(const change of [
    (p:any)=>{p.approveUnknown=true;},(p:any)=>{p.tables.cases.columns.stammdaten_json.json={type:'string',format:''};},(p:any)=>{p.tables.cases.columns.stammdaten_json.json={type:'any'};},
    (p:any)=>{p.tables.cases.columns.stammdaten_json.json={type:'string',format:'guess-date'};},
    (p:any)=>{p.tables.cases.columns.id.reference={table:'missing',column:'id'};},
  ]){const p=structuredClone(migrationPolicy);change(p);assert.throws(()=>readPolicy(JSON.stringify(p)),/POLICY_INVALID/);}
  assert.equal(inspectJson('{"a":1,"a":2}',{type:'object',properties:{a:{type:'number'}}}).issues[0].code,'INVALID_OR_AMBIGUOUS_JSON');
  for(const value of ['1.234567890123456789','-0','1e-999'])assert.equal(inspectJson(value,{type:'number'}).issues[0].code,'UNSAFE_JSON_NUMBER');
  assert.deepEqual(inspectJson('1.25',{type:'number'}).issues,[]);
  assert.equal(inspectJson('9007199254740993',{type:'number'}).issues[0].code,'UNSAFE_JSON_NUMBER');
  assert.equal(inspectJson('"31.12.2026"',{type:'string',format:'day'}).issues[0].code,'UNRESOLVED_DATE');
});
test('AP10: broken JSON references, swapped file manifests and unknown empty-table columns block migration',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const snapshot=await migrationSnapshot(join(db.artifactDirectory,'source'),sqlite=>{
    sqlite.prepare('UPDATE case_doku_entries SET data_json=?').run(JSON.stringify({date:'2026-09-28',note:'Synthetic',fileId:'missing-document'}));
    sqlite.exec('DELETE FROM office_json; ALTER TABLE office_json ADD COLUMN unknown_column TEXT');
    sqlite.exec('PRAGMA foreign_keys=OFF');sqlite.prepare('UPDATE cases SET created_by=999 WHERE id=?').run(migrationCase);
  });
  const path=join(snapshot,'snapshot.json'),manifest=JSON.parse(await readFile(path,'utf8'));
  Object.assign(manifest.files[0],{relativePath:manifest.files[1].relativePath,bytes:manifest.files[1].bytes,sha256:manifest.files[1].sha256});
  manifest.files[1].version='99';
  await writeFile(path,JSON.stringify(manifest));await writeFile(join(snapshot,'unlisted-secret-name.txt'),'DO_NOT_LOG_UNLISTED');
  target=await migrationTarget(db.pool,db.adminOptions);const output=join(db.artifactDirectory,'output');
  const result=await migrateSqlite(target.pool,{snapshot,policy:JSON.stringify(migrationPolicy),output});assert.equal(result.status,'blocked');
  const log=await readFile(join(output,'diagnostics.ndjson'),'utf8');
  for(const code of ['BROKEN_JSON_REFERENCE','BROKEN_SQLITE_FOREIGN_KEY','BROKEN_REFERENCE','DOCUMENT_METADATA_MISMATCH','UNKNOWN_COLUMN','UNLISTED_SOURCE_FILE'])assert.match(log,new RegExp(code));
  assert.doesNotMatch(log,/DO_NOT_LOG|secret-name|unknown_column|missing-document/);
});
test('AP10: source/output overlap and post-installation schema drift are refused',{timeout:30000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const snapshot=await migrationSnapshot(join(db.artifactDirectory,'source'));target=await migrationTarget(db.pool,db.adminOptions);
  await assert.rejects(()=>migrateSqlite(target!.pool,{snapshot,policy:JSON.stringify(migrationPolicy),output:join(snapshot,'output')}),/SOURCE_OUTPUT_OVERLAP/);
  await installMigrationSchema(target.pool);await target.pool.query('ALTER TABLE sf_cases DROP COLUMN raw_json');
  await assert.rejects(()=>installMigrationSchema(target!.pool),/TARGET_SCHEMA_DRIFT/);
});
