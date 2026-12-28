import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {migrationSnapshot,migrationTarget,migrationPolicy,migrationCase} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
import {sqliteSnapshot} from '@betreuungsbuero/persistence/migration-source';
import {postgresMigrationReader,installMigrationSchema,assertDurability} from '@betreuungsbuero/persistence/migration-target';
import {compareMigration} from '@betreuungsbuero/persistence/migration-compare';
import {verifyProjection,verifyObjects,verifyArchive} from '@betreuungsbuero/persistence/migration-verify';
import {canonical,textValue,textCell} from '@betreuungsbuero/persistence/migration-values';
import {hashFile} from '@betreuungsbuero/persistence/migration-files';
const collect=async<T>(items:AsyncIterable<T>)=>{const result:T[]=[];for await(const item of items)result.push(item);return result;};
test('AP10: two fresh PostgreSQL targets preserve every SQLite field, legacy ID, blob and document reference',{timeout:90000},async t=>{
  const db=await fixture(),targets:Awaited<ReturnType<typeof migrationTarget>>[]=[];let source:Awaited<ReturnType<typeof sqliteSnapshot>>|undefined;
  t.after(async()=>{await source?.close();for(const target of targets)await target.close();await db.close();});
  await mkdir(db.artifactDirectory);const root=await migrationSnapshot(join(db.artifactDirectory,'source')),before=await hashFile(join(root,'source.sqlite'));
  const results=[];
  for(let n=0;n<2;n++){
    const target=await migrationTarget(db.pool,db.adminOptions);targets.push(target);
    const output=join(db.artifactDirectory,'output-'+n),result=await migrateSqlite(target.pool,{snapshot:root,policy:JSON.stringify(migrationPolicy),output});results.push(result);
    assert.equal(result.status,'verified',await readFile(join(output,'diagnostics.ndjson'),'utf8'));assert.equal(result.issues,0);assert.equal(result.productionApproved,false);
    assert.equal((await target.pool.query('SELECT count(*)::int n FROM sf_cases')).rows[0].n,2);
    const actual=(await target.pool.query('SELECT id,data FROM sf_cases WHERE id=$1',[migrationCase])).rows[0];assert.equal(actual.id,migrationCase);assert.equal(actual.data.amount,'123456789012345.67');assert.equal(actual.data.person.name,'Synthetisch Ä');
    const reader=postgresMigrationReader(target.pool),row=(await collect(reader.rows('exact_values')))[0];
    assert.deepEqual(row.cells[1],{type:'null'});assert.equal(textValue(row.cells[2]),'');assert.equal(textValue(row.cells[6]),'a\u0000b');assert.deepEqual(row.cells[4],{type:'integer',value:'9223372036854775807'});
    assert.deepEqual(await collect(verifyObjects(reader,join(output,'objects'))),[]);
    const log=await readFile(join(output,'diagnostics.ndjson'),'utf8');assert.equal(log,'');
    await installMigrationSchema(target.pool);
    await assert.rejects(()=>migrateSqlite(target.pool,{snapshot:root,policy:JSON.stringify(migrationPolicy),output:join(db.artifactDirectory,'refuse-'+n)}),/TARGET_NOT_EMPTY/);
  }
  assert.deepEqual(results[0],results[1]);assert.deepEqual(await hashFile(join(root,'source.sqlite')),before);
  source=await sqliteSnapshot(root);
  for(const target of targets){
    const reader=postgresMigrationReader(target.pool);assert.deepEqual(await collect(compareMigration(source.reader,reader)),[]);
    // Same inspection contract on both drivers: every table, ordered row and identity lookup.
    for(const adapter of [source.reader,reader]){assert.equal(await adapter.find('cases','id',textCell(migrationCase)),true);assert.equal(await adapter.find('cases','id',textCell('missing')),false);assert.equal((await adapter.documents()).length,2);}
  }
  assert.deepEqual(await collect(compareMigration(postgresMigrationReader(targets[0].pool),postgresMigrationReader(targets[1].pool))),[]);
  console.log('AP10 deterministic migration '+canonical(results[0]));
});
test('AP10 F20: unknown fields, malformed JSON, missing files and local-only accounts preserve archive and block approval',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const root=await migrationSnapshot(join(db.artifactDirectory,'source'),sqlite=>{
    sqlite.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run('{"unknown-secret-field":"DO_NOT_LOG_HEALTH_VALUE","amount":"1,20"}',migrationCase);
    sqlite.prepare('UPDATE cases SET stammdaten_json=? WHERE id=?').run('{broken DO_NOT_LOG_BAD_JSON','legacy-id-without-uuid');
    sqlite.exec('UPDATE users SET allow_online=0; CREATE TABLE unknown_values(id TEXT,data TEXT);');sqlite.prepare('INSERT INTO unknown_values VALUES(?,?)').run('DO_NOT_LOG_IDENTIFIER','DO_NOT_LOG_UNKNOWN_VALUE');
  });
  await unlink(join(root,'files/old.bin'));target=await migrationTarget(db.pool,db.adminOptions);
  const output=join(db.artifactDirectory,'output'),result=await migrateSqlite(target.pool,{snapshot:root,policy:JSON.stringify(migrationPolicy),output});
  assert.equal(result.status,'blocked');assert.ok(result.issues>=6);
  const log=await readFile(join(output,'diagnostics.ndjson'),'utf8');assert.doesNotMatch(log,/DO_NOT_LOG|unknown-secret-field|password|fall_ä|stammdaten_json/);
  for(const code of ['UNKNOWN_TABLE','UNKNOWN_JSON_FIELD','UNRESOLVED_MONEY','INVALID_OR_AMBIGUOUS_JSON','LOCAL_ONLY_ACCOUNT_REQUIRES_ASSIGNMENT','DOCUMENT_BYTES_MISSING_OR_MISMATCH'])assert.match(log,new RegExp(code));
  const reader=postgresMigrationReader(target.pool),rows=await collect(reader.rows('cases'));assert.ok(rows.some(r=>r.cells.some(c=>c.type==='text'&&textValue(c).includes('DO_NOT_LOG_BAD_JSON'))));
  assert.equal((await target.pool.query('SELECT production_approved FROM sf_migration_run')).rows[0].production_approved,false);
});
test('AP10: independent field/projection/file comparison catches omissions and tampering',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined,source:Awaited<ReturnType<typeof sqliteSnapshot>>|undefined;
  t.after(async()=>{await source?.close();await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const root=await migrationSnapshot(join(db.artifactDirectory,'source'));target=await migrationTarget(db.pool,db.adminOptions);const output=join(db.artifactDirectory,'output');
  await migrateSqlite(target.pool,{snapshot:root,policy:JSON.stringify(migrationPolicy),output});source=await sqliteSnapshot(root);const reader=postgresMigrationReader(target.pool);
  await target.pool.query("UPDATE sf_source_rows SET cells=jsonb_set(cells,'{1}',$1::jsonb) WHERE table_name='exact_values'",[JSON.stringify(textCell(''))]);
  const differences=await collect(compareMigration(source.reader,reader));assert.ok(differences.some(x=>x.code==='FIELD_MISMATCH'&&x.column===1));
  await target.pool.query("UPDATE sf_cases SET data=data-'nullable' WHERE id=$1",[migrationCase]);
  assert.ok((await collect(verifyProjection(source.reader,target.pool,migrationPolicy))).some(x=>x.code==='CASE_JSON_FIELD_MISMATCH'));
  await target.pool.query("UPDATE sf_cases SET source_row=source_row+1 WHERE id=$1",[migrationCase]);
  assert.ok((await collect(verifyProjection(source.reader,target.pool,migrationPolicy))).some(x=>x.code==='CASE_SOURCE_REFERENCE_MISMATCH'));
  await target.pool.query("UPDATE sf_document_references SET object_sha256=NULL WHERE ordinal=0");
  await writeFile(join(output,'objects',source.manifest.databaseSha256),'damaged source archive');
  const archive=await collect(verifyArchive(target.pool,join(output,'objects'),source.manifest.databaseSha256));
  for(const code of ['DOCUMENT_STORAGE_REFERENCE_MISMATCH','SOURCE_ARCHIVE_MISMATCH'])assert.ok(archive.some(x=>x.code===code));
  const refs=await reader.documents();await writeFile(join(output,'objects',refs[0].sha256),'damaged');
  assert.ok((await collect(verifyObjects(reader,join(output,'objects')))).some(x=>x.code==='DOCUMENT_OBJECT_MISMATCH'));
  await target.pool.query("DELETE FROM sf_source_rows WHERE table_name='users'");assert.ok((await collect(compareMigration(source.reader,reader))).some(x=>x.code==='ROW_COUNT_MISMATCH'));
});
test('AP10: migration refuses unmarked databases, changed sources, populated targets and unsafe durability',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  await assert.rejects(()=>installMigrationSchema(db.pool),/TARGET_NOT_ISOLATED/);
  assert.equal((await assertDurability(db.pool)).fsync,'on');const client=await db.pool.connect();try{await client.query('SET synchronous_commit=off');await assert.rejects(()=>assertDurability(client),/UNSAFE_DURABILITY/);await client.query('RESET synchronous_commit');}finally{client.release();}
  const root=await migrationSnapshot(join(db.artifactDirectory,'source'));await writeFile(join(root,'source.sqlite-wal'),'not sealed');await assert.rejects(()=>sqliteSnapshot(root),/SOURCE_NOT_SEALED/);await unlink(join(root,'source.sqlite-wal'));
  const manifest=JSON.parse(await readFile(join(root,'snapshot.json'),'utf8'));manifest.databaseSha256='a'.repeat(64);await writeFile(join(root,'snapshot.json'),JSON.stringify(manifest));await assert.rejects(()=>sqliteSnapshot(root),/SOURCE_HASH_MISMATCH/);
  target=await migrationTarget(db.pool,db.adminOptions);await target.pool.query('CREATE TABLE unrelated(id integer)');await assert.rejects(()=>installMigrationSchema(target!.pool),/TARGET_NOT_EMPTY/);
});
