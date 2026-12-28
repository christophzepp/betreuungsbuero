import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fixture, caseId } from '../tools/test-lab/fixture.ts';
import { entryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
import { reports } from '@betreuungsbuero/application/reports';
import { postgresReports } from '@betreuungsbuero/persistence/postgres-report';
import { reportJobs } from '@betreuungsbuero/persistence/report-jobs';
import { reportWorker } from '@betreuungsbuero/application/report-worker';
import { reportArtifacts, renderReport, hash } from '@betreuungsbuero/pdf/artifacts';
test('durable exports survive killed workers, fence stale owners and bound retries', { timeout: 60000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  await db.pool.query('UPDATE poc_documentation SET data=$3 WHERE case_id=$1 AND id=$2', [caseId, entryId, { ...documentationData, reportRelevant: true, reportSummary: 'Dauerhafter Auftrag' }]);
  const artifacts = reportArtifacts(db.artifactDirectory), service = reports(postgresReports(db.writerPool), artifacts);
  const queue = () => service.enqueue('editor', { exportId: randomUUID(), caseId, target: 'initial.contact_notes', from: '2026-09-01', to: '2026-09-30' });
  async function child(stopAt: 'claim' | 'file' | 'none') {
    const process = fork(new URL('./report-worker-child.ts', import.meta.url), [], { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    t.after(() => { if (process.exitCode === null) process.kill('SIGKILL'); });
    const message = once(process, 'message'); process.send({ options: db.options, directory: db.artifactDirectory, stopAt });
    const [reached] = await message;
    assert.equal(reached, stopAt === 'claim' ? 'claimed' : stopAt === 'file' ? 'file-written' : 'done');
    return process;
  }
  for (const point of ['claim', 'file'] as const) await t.test(`SIGKILL after ${point} resumes from the durable snapshot`, async () => {
    const record = await queue(), id = record.snapshot.exportId; assert.equal(record.status, 'pending');
    const killed = await child(point), exited = once(killed, 'exit'); killed.kill('SIGKILL'); await exited;
    const before = point === 'file' ? hash(await readFile(`${db.artifactDirectory}/${id}.pdf`)) : null;
    await db.pool.query("UPDATE poc_report_exports SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [id]);
    const resumed = await child('none'); if (resumed.exitCode === null) await once(resumed, 'exit');
    const ready = await service.read('editor', caseId, id); assert.equal(ready.status, 'ready');
    if (before) assert.equal(ready.manifest!.sha256, before);
    assert.equal((await db.pool.query('SELECT attempts FROM poc_report_exports WHERE id=$1', [id])).rows[0].attempts, 2);
  });
  await t.test('two claimers cannot own one live job and an expired token cannot complete it', async () => {
    const record = await queue(), jobs = reportJobs(db.writerPool);
    const claims = await Promise.all([jobs.claim(), jobs.claim()]); assert.equal(claims.filter(Boolean).length, 1);
    const old = claims.find(Boolean)!;
    await db.pool.query("UPDATE poc_report_exports SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [record.snapshot.exportId]);
    const current = (await jobs.claim())!; assert.notEqual(current.token, old.token);
    assert.equal(await jobs.finish(old.id, old.token, { fake: true }), false);
    const manifest = await artifacts.write(current.snapshot, await renderReport(current.snapshot));
    assert.equal(await jobs.finish(current.id, current.token, manifest), true);
  });
  await t.test('a changed render recipe fails without silently switching versions', async () => {
    const record = await queue(); await db.pool.query('UPDATE poc_report_exports SET recipe=$2 WHERE id=$1', [record.snapshot.exportId, 'unavailable']);
    await reportWorker(reportJobs(db.writerPool), artifacts, renderReport).once();
    assert.equal((await service.read('editor', caseId, record.snapshot.exportId)).failure, 'PDF_RECIPE_CHANGED');
  });
  await t.test('repeated worker failures stop after three attempts', async () => {
    const record = await queue(), id = record.snapshot.exportId;
    const worker = reportWorker(reportJobs(db.writerPool), artifacts, async () => { throw new Error('Synthetic failure'); });
    for (let i = 0; i < 3; i++) { await worker.once(); await db.pool.query("UPDATE poc_report_exports SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1", [id]); }
    assert.equal((await service.read('editor', caseId, id)).status, 'failed'); assert.equal(await worker.once(), false);
  });
});
