import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, rm, readdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { entryId } from '../tools/test-lab/documentation-fixture.ts';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { followUpJobs } from '@betreuungsbuero/persistence/follow-up';
import { caseFolders } from '@betreuungsbuero/persistence/case-folders';
import { followUpWorker } from '@betreuungsbuero/application/follow-up';
import { mutationRetention } from '@betreuungsbuero/contracts/mutation-status';
test('AP08: durable follow-up is separate from the immutable business receipt', { timeout: 60000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  let notes = postgresNotes(db.writerPool), jobs = followUpJobs(db.followUpPool);
  const command = { schemaVersion: 1 as const, caseId, mutationId: randomUUID(), expectedRevision: 1, note: 'Committed despite folder failure' };
  const receipt = await notes.change('editor', command), root = db.artifactDirectory;
  await t.test('commit contains a pending job; folder failure cannot undo or replay business data', async () => {
    assert.equal(receipt.followUp?.status, 'pending');
    await writeFile(root, 'A file instead of a folder');
    assert.equal(await followUpWorker(jobs, caseFolders(root)).once(), true);
    const status = await notes.status('editor', caseId, command.mutationId);
    assert.deepEqual(status.receipt, receipt); assert.equal(status.followUp.status, 'retrying');
    assert.equal(status.followUp.errorCode, 'FOLLOW_UP_FAILED'); assert.equal(status.followUp.attempts, 1);
    assert.doesNotMatch(JSON.stringify(status), /ENOTDIR|exports|node:|Committed despite/);
    assert.deepEqual(await notes.change('editor', command), receipt); assert.equal((await notes.read('editor', caseId)).revision, 2);
    assert.equal(await jobs.claim(), null, 'Backoff prevents an immediate hot retry loop');
  });
  await t.test('queue restart preserves pending work; recovery changes only the follow-up status', async () => {
    await rm(root); await mkdir(root); await db.restart(); notes = postgresNotes(db.writerPool); jobs = followUpJobs(db.followUpPool);
    assert.equal((await notes.status('editor', caseId, command.mutationId)).followUp.status, 'retrying');
    await db.pool.query("UPDATE poc_outbox SET available_at=clock_timestamp()-interval '1 second'");
    await followUpWorker(jobs, caseFolders(root)).once();
    const status = await notes.status('editor', caseId, command.mutationId);
    assert.equal(status.followUp.status, 'completed'); assert.deepEqual(status.receipt, receipt);
    assert.deepEqual(await readdir(root), [caseId]); assert.equal(await jobs.claim(), null);
  });
  await t.test('status is bound to actor, case, operation and entry; rights revocation takes effect', async () => {
    for (const [actor, id] of [['reader', caseId], ['outsider', caseId], ['editor', otherCaseId]])
      await assert.rejects(notes.status(actor, id, command.mutationId), (e: any) => e.status === 404);
    await assert.rejects(postgresDocumentation(db.writerPool).status('editor', caseId, entryId, command.mutationId), (e: any) => e.status === 404);
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    await assert.rejects(notes.status('editor', caseId, command.mutationId), (e: any) => e.status === 404);
    await db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)', ['editor', caseId]);
  });
  await t.test('retention has no automatic deletion; old committed retries survive restart and job completion', async () => {
    assert.equal(mutationRetention.automaticDeletion, false);
    await db.pool.query("UPDATE poc_receipts SET created_at='2000-01-01T00:00:00Z'");
    for (const pool of [db.writerPool, db.followUpPool]) for (const table of ['poc_receipts','poc_outbox'])
      await assert.rejects(pool.query(`DELETE FROM ${table}`), (e: any) => e.code === '42501');
    await assert.rejects(db.followUpPool.query('UPDATE poc_cases SET revision=99'), (e: any) => e.code === '42501');
    await assert.rejects(db.writerPool.query("UPDATE poc_outbox SET state='completed'"), (e: any) => e.code === '42501');
    await assert.rejects(db.followUpPool.query("UPDATE poc_outbox SET payload='{}'"), (e: any) => e.code === '42501');
    assert.deepEqual(await notes.change('editor', command), receipt);
    await assert.rejects(notes.change('editor', { ...command, note: 'different' }), (e: any) => e.code === 'KEY_REUSED');
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_outbox')).rows[0].count), 1);
  });
  await t.test('competing workers claim once; expired ownership cannot acknowledge a later attempt', async () => {
    await notes.change('editor', { ...command, mutationId: randomUUID(), expectedRevision: 2, note: 'Next' });
    const claims = await Promise.all([jobs.claim(), followUpJobs(db.followUpPool).claim()]);
    assert.equal(claims.filter(Boolean).length, 1); const first = claims.find(Boolean)!;
    await db.pool.query("UPDATE poc_outbox SET lease_until=clock_timestamp()-interval '1 second' WHERE job_id=$1", [first.id]);
    const next = (await jobs.claim())!; assert.equal(next.id, first.id); assert.notEqual(next.token, first.token);
    assert.equal(await jobs.finish(first.id, first.token), false); assert.equal(await jobs.fail(first.id, first.token, 'FOLLOW_UP_FAILED', false), false);
    await caseFolders(root).ensureCaseFolder(caseId); assert.equal(await jobs.finish(next.id, next.token), true);
    assert.deepEqual(await readdir(root), [caseId]);
  });
  await t.test('bounded retries end visibly without changing the committed receipt or silently deleting the job', async () => {
    const c = { ...command, mutationId: randomUUID(), expectedRevision: 3, note: 'Retries exhausted' }, saved = await notes.change('editor', c);
    const worker = followUpWorker(jobs, { ensureCaseFolder: async () => { throw new Error('private infrastructure detail'); } });
    for (let attempt = 1; attempt <= 5; attempt++) {
      await db.pool.query("UPDATE poc_outbox SET available_at=clock_timestamp()-interval '1 second' WHERE job_id=$1", [saved.followUp!.jobId]);
      assert.equal(await worker.once(), true);
    }
    const status = await notes.status('editor', caseId, c.mutationId);
    assert.equal(status.followUp.status, 'failed'); assert.equal(status.followUp.attempts, 5); assert.equal(await jobs.claim(), null);
    assert.deepEqual(await notes.change('editor', c), saved); assert.equal((await notes.read('editor', caseId)).revision, 4);
  });
  await t.test('folder adapter rejects path escapes and symlink targets', async () => {
    await assert.rejects(caseFolders(root).ensureCaseFolder('../escape'));
    await symlink(join(root, caseId), join(root, otherCaseId));
    await assert.rejects(caseFolders(root).ensureCaseFolder(otherCaseId));
  });
});
