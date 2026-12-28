import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { randomUUID,createHash } from 'node:crypto';
import { fixture,caseId } from '../tools/test-lab/fixture.ts';
import { documentFiles } from '@betreuungsbuero/persistence/document-files';
import { postgresDocuments } from '@betreuungsbuero/persistence/postgres-documents';
import { documents } from '@betreuungsbuero/application/documents';
import { documentMaintenance } from '@betreuungsbuero/application/document-maintenance';
test('AP09 F11: SIGKILL at ten durable protocol boundaries; restart preserves bytes and exactly one commit', {timeout:90000},async t=>{
  const db=await fixture(); t.after(()=>db.close()); await mkdir(db.artifactDirectory);
  const bytes=Buffer.from('Crash boundary synthetic bytes'),spec={schemaVersion:1 as const,filename:'crash.txt',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),baseVersionId:null};
  for (const hold of ['reserved','chunk-written','file-written','file-synced','object-linked','directory-synced','uploaded','before-commit','db-before-commit','committed']) {
    const key={caseId,documentId:randomUUID(),versionId:randomUUID()};
    const child=fork(fileURLToPath(new URL('./harness/document-process.ts',import.meta.url)),[],{execArgv:['--import','tsx'],stdio:['ignore','ignore','pipe','ipc']});
    let errors=''; child.stderr!.on('data',chunk=>errors+=chunk);
    const message=once(child,'message'),exit=once(child,'exit'),timer=setTimeout(()=>child.kill('SIGKILL'),15000);
    child.send({options:db.options,root:db.artifactDirectory,key,spec,hold});
    try { const [result]=await Promise.race([message,exit.then(()=>{throw new Error(errors||'Child exited early');})]); assert.equal(result.held,hold,JSON.stringify(result)); }
    finally {clearTimeout(timer);child.kill('SIGKILL');await exit;}
    await db.restart();
    const repo=postgresDocuments(db.writerPool),store=await documentFiles(db.artifactDirectory),service=documents(repo,store);
    await collect(documentMaintenance(repo,store).reconcile());
    const recovered=await service.read('editor',key);assert.equal(recovered.state,hold==='committed'?'available':'staged');
    assert.equal(!!recovered.receipt,hold==='committed');
    async function* stream(){yield bytes;}
    await service.upload('editor',key,stream());const receipt=await service.finalize('editor',key);
    assert.equal(receipt.revision,1);assert.deepEqual(await service.finalize('editor',key),receipt);
    const counts=await db.pool.query('SELECT (SELECT count(*)::int FROM poc_receipts WHERE mutation_id=$1) receipts,(SELECT count(*)::int FROM poc_audit WHERE mutation_id=$1) audits,(SELECT count(*)::int FROM poc_outbox WHERE mutation_id=$1) jobs',[key.versionId]);
    assert.deepEqual(counts.rows[0],{receipts:1,audits:1,jobs:1});
  }
});

async function collect<T>(items: AsyncIterable<T>) { const result:T[]=[]; for await (const item of items) result.push(item); return result; }
