import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,createHash } from 'node:crypto';
import { mkdir,writeFile,readFile,unlink,symlink,readdir,lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture,caseId,otherCaseId } from '../tools/test-lab/fixture.ts';
import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { postgresDocuments } from '@betreuungsbuero/persistence/postgres-documents';
import { documents } from '@betreuungsbuero/application/documents';
import { documentMaintenance } from '@betreuungsbuero/application/document-maintenance';
import type { DocumentKey,UploadSpec } from '@betreuungsbuero/contracts/documents';
const bytes=Buffer.from('Synthetisches Dokument <script>unsafe()</script>');
const spec: UploadSpec={schemaVersion:1,filename:'Prüfung.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),baseVersionId:null};
const key=():DocumentKey=>({caseId,documentId:randomUUID(),versionId:randomUUID()});
async function* stream(value=bytes) { yield value; }
test('AP09: immutable replacement, receipts, rights, database boundary and integrity quarantine', {timeout:60000},async t=>{
  const db=await fixture(); t.after(()=>db.close()); await mkdir(db.artifactDirectory);
  const repo=postgresDocuments(db.writerPool),store=await documentFiles(db.artifactDirectory),service=documents(repo,store),id=key();
  await assert.rejects(()=>service.reserve(null,id,spec),{status:401});
  await assert.rejects(()=>service.reserve('reader',id,spec),{status:403});
  await assert.rejects(()=>service.reserve('outsider',id,spec),{status:404});
  assert.equal((await service.reserve('editor',id,spec)).state,'staged');
  await assert.rejects(()=>service.reserve('editor',id,{...spec,filename:'different.txt'}),{code:'KEY_REUSED'});
  await assert.rejects(()=>service.finalize('editor',id),{code:'DOCUMENT_INTEGRITY'});
  await assert.rejects(()=>service.upload('reader',id,stream()),{status:403});
  await assert.rejects(()=>service.read('editor',{...id,caseId:otherCaseId}),{status:404});
  await assert.rejects(()=>service.upload('editor',id,stream(Buffer.from('short'))),{code:'UPLOAD_MISMATCH'});
  await assert.rejects(()=>service.upload('editor',id,stream(Buffer.alloc(bytes.length+1))),{status:413});
  async function* aborted(){yield bytes.subarray(0,8);throw Object.assign(new Error('connection lost'),{code:'ECONNRESET'});}
  await assert.rejects(()=>service.upload('editor',id,aborted()),{code:'ECONNRESET'});
  assert.equal((await service.upload('editor',id,stream())).state,'staged');
  await db.pool.query('UPDATE poc_access SET can_write=false WHERE actor=$1 AND case_id=$2',['editor',caseId]);
  await assert.rejects(()=>service.finalize('editor',id),{status:403});
  assert.equal((await repo.read('reader',id)).state,'staged');
  await db.pool.query('UPDATE poc_access SET can_write=true WHERE actor=$1 AND case_id=$2',['editor',caseId]);
  const [receipt,again]=await Promise.all([service.finalize('editor',id),service.finalize('editor',id)]); assert.deepEqual(receipt,again);
  assert.equal(receipt.revision,1); assert.equal((await service.read('reader',id)).state,'available');
  assert.deepEqual(await service.finalize('editor',id),receipt);
  await service.upload('editor',id,stream()); // Same bytes are harmless, no version overwrite.
  const replacements=[{...id,versionId:randomUUID()},{...id,versionId:randomUUID()}];
  for (const next of replacements) { await service.reserve('editor',next,{...spec,baseVersionId:id.versionId}); await service.upload('editor',next,stream()); }
  const outcomes=await Promise.allSettled(replacements.map(next=>service.finalize('editor',next)));
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1); assert.equal((outcomes.find(x=>x.status==='rejected') as PromiseRejectedResult).reason.code,'DOCUMENT_CONFLICT');
  assert.equal((await service.read('reader',id)).receipt?.revision,1); // Old version and receipt retained.
  for (const sql of ["UPDATE poc_document_versions SET state='available'",'DELETE FROM poc_document_versions','UPDATE poc_documents SET revision=20','DELETE FROM poc_document_alerts']) await assert.rejects(()=>db.writerPool.query(sql),{code:'42501'});
  const target=join(db.artifactDirectory,'objects',id.versionId+'.blob');
  await writeFile(target,Buffer.alloc(bytes.length,120));
  assert.equal((await service.read('reader',id)).state,'blocked');
  await assert.rejects(()=>service.download('reader',id),{code:'DOCUMENT_NOT_READY'});
  assert.equal((await db.pool.query('SELECT code FROM poc_document_alerts WHERE version_id=$1',[id.versionId])).rows[0].code,'DOCUMENT_INTEGRITY');
  assert.deepEqual(await service.finalize('editor',id),receipt); // Historical receipt does not claim present integrity.
  await writeFile(target,bytes); assert.equal((await service.read('reader',id)).state,'blocked'); // No silent unquarantine.
  await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2',['editor',caseId]);
  await assert.rejects(()=>service.finalize('editor',id),{status:404});
  await writeFile(join(db.artifactDirectory,'objects',randomUUID()+'.blob'),bytes);
  assert.ok((await collect(documentMaintenance(repo,store).reconcile())).some(x=>x.result==='orphan-retained'));
  const catalog=await collect(documentMaintenance(repo,store).restoreManifest());
  assert.equal(catalog.filter(x=>x.kind==='version').length,3); assert.ok(catalog.some(x=>x.kind==='file'));
});
test('AP09 F10: injected ENOSPC at each storage boundary and SQL disk-full rollback keep uploads recoverable', {timeout:60000},async t=>{
  const db=await fixture(); t.after(()=>db.close()); await mkdir(db.artifactDirectory); const repo=postgresDocuments(db.writerPool);
  for (const point of ['chunk-written','file-written','file-synced','object-linked','directory-synced','staging-cleaned'] as const) {
    const store=await documentFiles(db.artifactDirectory,{checkpoint:async p=>{if(p===point) throw Object.assign(new Error('test-only disk full'),{code:'ENOSPC'});}});
    const service=documents(repo,store),id=key(); await service.reserve('editor',id,spec);
    await assert.rejects(()=>service.upload('editor',id,stream()),{status:507,code:'STORAGE_FULL'});
    assert.equal((await repo.read('editor',id)).state,'staged'); assert.equal((await repo.read('editor',id)).receipt,null);
    const repaired=documents(repo,await documentFiles(db.artifactDirectory)); await repaired.upload('editor',id,stream()); assert.equal((await repaired.finalize('editor',id)).revision,1);
  }
  const store=await documentFiles(db.artifactDirectory),service=documents(repo,store),id=key(); await service.reserve('editor',id,spec); await service.upload('editor',id,stream());
  await db.pool.query(`CREATE FUNCTION test_disk_full() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test-only full WAL' USING ERRCODE='53100'; END $$;
    CREATE CONSTRAINT TRIGGER ap09_full AFTER INSERT ON poc_receipts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION test_disk_full();`);
  await assert.rejects(()=>service.finalize('editor',id),{status:507});
  assert.equal((await repo.read('editor',id)).state,'staged'); assert.equal((await repo.read('editor',id)).receipt,null);
  assert.equal((await db.pool.query('SELECT revision FROM poc_documents WHERE id=$1',[id.documentId])).rows[0].revision,0);
  await db.pool.query('DROP TRIGGER ap09_full ON poc_receipts');
  assert.equal((await service.finalize('editor',id)).revision,1);
  const original=await readFile(join(db.artifactDirectory,'objects',id.versionId+'.blob')); assert.deepEqual(original,bytes);
});
test('AP09: missing bytes, symlinks, unsafe names and storage capacity limits fail closed', {timeout:30000},async t=>{
  const db=await fixture(); t.after(()=>db.close()); await mkdir(db.artifactDirectory); const repo=postgresDocuments(db.writerPool),store=await documentFiles(db.artifactDirectory),service=documents(repo,store),id=key();
  for (const filename of ['../escape','a/b','a\\b','\u0000',' ','name\n','name\r\n']) await assert.rejects(()=>service.reserve('editor',id,{...spec,filename}),{code:'INVALID_UPLOAD'});
  await assert.rejects(()=>service.reserve('editor',id,{...spec,sha256:spec.sha256+'\n'}),{code:'INVALID_UPLOAD'});
  await service.reserve('editor',id,spec); await service.upload('editor',id,stream()); await service.finalize('editor',id);
  await unlink(join(db.artifactDirectory,'objects',id.versionId+'.blob'));
  const results=await collect(documentMaintenance(repo,store).reconcile()); assert.ok(results.some(x=>x.result==='blocked'));
  assert.equal((await service.read('reader',id)).state,'blocked');
  const next=key(); await service.reserve('editor',next,spec);
  await symlink(join(db.artifactDirectory,'staging'),join(db.artifactDirectory,'objects',next.versionId+'.blob'));
  await assert.rejects(()=>service.upload('editor',next,stream()),{code:'DOCUMENT_INTEGRITY'});
  const small=documents(repo,await documentFiles(db.artifactDirectory,{maxBytes:8}));
  await assert.rejects(()=>small.upload('editor',next,stream()),{status:413});
});

async function collect<T>(items: AsyncIterable<T>) { const result:T[]=[]; for await (const item of items) result.push(item); return result; }

test('AP09 completed and repeated uploads remove only their own staging link after object durability; unrelated recoverable parts stay intact',async t=>{
 const db=await fixture();t.after(()=>db.close());await mkdir(db.artifactDirectory);const store=await documentFiles(db.artifactDirectory),repo=postgresDocuments(db.writerPool),service=documents(repo,store),id=key(),retained=join(db.artifactDirectory,'staging',randomUUID()+'.blob.'+randomUUID()+'.part');await writeFile(retained,Buffer.from('Other unfinished transfer'));await service.reserve('editor',id,spec);for(let n=0;n<4;n++)await service.upload('editor',id,stream());const receipt=await service.finalize('editor',id);assert.equal(receipt.status,'committed');assert.deepEqual(await readFile(join(db.artifactDirectory,'objects',id.versionId+'.blob')),bytes);assert.equal((await lstat(join(db.artifactDirectory,'objects',id.versionId+'.blob'))).nlink,1);assert.equal((await readdir(join(db.artifactDirectory,'staging'))).length,1);assert.equal((await readFile(retained)).toString(),'Other unfinished transfer');assert.deepEqual(await service.finalize('editor',id),receipt);
});
