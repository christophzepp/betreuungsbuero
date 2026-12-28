import { reportJobs } from '@betreuungsbuero/persistence/report-jobs';
import { reportWorker } from '@betreuungsbuero/application/report-worker';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { PDFDocument } from 'pdf-lib';
import { parseReportRequest, type ReportRequest } from '@betreuungsbuero/contracts/report';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { entryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
import { selectReportEntries } from '@betreuungsbuero/domain/report-selection';
import { reports } from '@betreuungsbuero/application/reports';
import { postgresReports } from '@betreuungsbuero/persistence/postgres-report';
import { reportArtifacts, renderReport, hash, canonical } from '@betreuungsbuero/pdf/artifacts';
const request = (): ReportRequest => ({ exportId: randomUUID(), caseId, target: 'initial.contact_notes', from: '2026-09-01', to: '2026-09-30' });
const approved = { ...documentationData, reportRelevant: true, reportSummary: 'Freigegebener Text mit ÄÖÜ, ß und €.' };
test('report selection preserves explicit targets, topic fallback and inclusive date precedence', () => {
  const select = (data: Record<string, unknown>) => selectReportEntries([{ id: entryId, revision: 7, data }], request());
  assert.equal(select(approved)[0].text, approved.reportSummary);
  assert.equal(select({ ...approved, reportTargets: [], date: '2030-01-01' })[0].date, '2026-09-26');
  assert.equal(select({ ...approved, occurredAt: undefined, date: '2026-09-30' }).length, 1);
  assert.equal(select({ ...approved, occurredAt: undefined, date: '2026-09-01' }).length, 1);
  for (const data of [{ ...approved, reportTargets: ['legacy.report'] }, { ...approved, reportRelevant: false }, { ...approved, occurredAt: '2026-10-01' }]) assert.throws(() => select(data), { code: 'REPORT_EMPTY' });
  for (const data of [{ ...approved, reportRelevant: 'true' }, { ...approved, reportTargets: null }, { ...approved, reportSummary: '' }, { ...approved, occurredAt: '2026-09-31' }, { ...approved, occurredAt: undefined, date: '' }]) assert.throws(() => select(data), { code: 'REPORT_SOURCE_INVALID' });
  assert.throws(() => parseReportRequest({ ...request(), from: '2026-02-30' }), { code: 'INVALID_REPORT_REQUEST' });
  assert.throws(() => parseReportRequest({ ...request(), note: 'Client text must not be exported' }), { code: 'INVALID_REPORT_REQUEST' });
  assert.throws(() => selectReportEntries(Array.from({ length: 101 }, () => ({ id: entryId, revision: 1, data: approved })), request()), { code: 'REPORT_LIMIT' });
});
test('immutable report snapshots, worker output and artifact access', { timeout: 90000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  const repository = () => postgresReports(db.writerPool), artifacts = reportArtifacts(db.artifactDirectory);
  const service = () => {
    const r = reports(repository(), artifacts);
    return { ...r, async create(actor: string, input: ReportRequest) {
      const reserved = await r.enqueue(actor, input);
      if (reserved.status === 'pending') await reportWorker(reportJobs(db.writerPool), artifacts, renderReport).once();
      return r.read(actor, input.caseId, input.exportId);
    } };
  };
  const approve = async (text = approved.reportSummary) => db.pool.query('UPDATE poc_documentation SET data=$3,revision=revision+1 WHERE case_id=$1 AND id=$2', [caseId, entryId, { ...approved, reportSummary: text }]);
  await approve();
  const input = request(); let bytes: Buffer;
  await t.test('captures one committed snapshot and renders a complete, reproducible PDF outside the web process', async () => {
    const record = await service().create('editor', input);
    assert.equal(record.status, 'ready'); assert.equal(record.snapshot.entries.length, 1); assert.equal(record.snapshot.entries[0].revision, 2);
    assert.doesNotMatch(JSON.stringify(record), /Interne synthetische Notiz|historicalExtra|photos|contactLink/);
    assert.equal(record.manifest!.snapshotSha256, hash(canonical(record.snapshot)));
    bytes = await readFile(join(db.artifactDirectory, `${input.exportId}.pdf`));
    assert.equal(record.manifest!.sha256, hash(bytes));
    assert.equal((await PDFDocument.load(bytes)).getPageCount(), 2);
    assert.equal(hash(await renderReport(record.snapshot)), hash(bytes));
  });
  await t.test('later source edits do not alter the original bytes or an idempotent retry', async () => {
    const old = await service().read('editor', caseId, input.exportId); await approve('Später geänderter Text');
    assert.deepEqual(await service().create('editor', input), old);
    assert.equal(hash(await readFile(join(db.artifactDirectory, `${input.exportId}.pdf`))), hash(bytes));
    await assert.rejects(service().create('editor', { ...input, to: '2026-09-29' }), { status: 409 });
  });
  await t.test('read-only access can export but every lookup and download enforces current case permission', async () => {
    const own = await service().create('reader', request()); assert.equal(own.status, 'ready');
    for (const operation of [() => service().read(null, caseId, input.exportId), () => service().read('outsider', caseId, input.exportId), () => service().read('editor', otherCaseId, input.exportId)]) await assert.rejects(operation);
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['reader', caseId]);
    await assert.rejects(service().download('reader', caseId, own.snapshot.exportId), { status: 404 });
  });
  await t.test('snapshot stays consistent when a second connection commits between case and entry reads', async () => {
    const before = await db.pool.query('SELECT revision FROM poc_documentation WHERE case_id=$1 AND id=$2', [caseId, entryId]);
    const real = await db.pool.connect();
    const wrapped = { async connect() { return {
      query: async (sql: string, values?: unknown[]) => {
        if (sql.startsWith('SELECT id,revision,data')) {
          await db.pool.query('UPDATE poc_documentation SET revision=revision+1,data=data || $3::jsonb WHERE case_id=$1 AND id=$2', [caseId, entryId, { reportSummary: 'Parallel abgeschlossener Text' }]);
        }
        return real.query(sql, values);
      }, release: () => real.release(),
    }; } } as unknown as Pool;
    const reserved = await postgresReports(wrapped).reserve('editor', request());
    assert.equal(reserved.record.snapshot.entries[0].revision, before.rows[0].revision);
    assert.equal(reserved.record.snapshot.entries[0].text, 'Später geänderter Text');
    await db.pool.query("UPDATE poc_report_exports SET status='failed' WHERE id=$1", [reserved.record.snapshot.exportId]);
  });
  await t.test('unsupported characters fail visibly and never produce a downloadable replacement glyph', async () => {
    await approve('Nicht darstellbarer Text: 界'); const failed = request();
    assert.equal((await service().create('editor', failed)).failure, 'PDF_UNSUPPORTED_TEXT');
    assert.equal((await service().read('editor', caseId, failed.exportId)).status, 'failed');
    await assert.rejects(service().download('editor', caseId, failed.exportId), { code: 'PDF_NOT_READY' });
    assert.equal((await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2', [caseId, entryId])).rows[0].data.reportSummary, 'Nicht darstellbarer Text: 界');
  });
  await t.test('storage and worker failures remain failed; an interrupted pending reservation never masquerades as ready', async () => {
    await approve();
    const failed = request(), broken = reports(repository(), { ...artifacts, write: async () => { throw new Error('Injected disk failure'); } });
    await broken.enqueue('editor', failed);
    await reportWorker(reportJobs(db.writerPool), { ...artifacts, write: async () => { throw new Error('Injected disk failure'); } }, renderReport).once();
    assert.equal((await service().read('editor', caseId, failed.exportId)).status, 'pending');
    const pending = request(); await repository().reserve('editor', pending);
    assert.equal((await service().enqueue('editor', pending)).status, 'pending');
    await assert.rejects(service().download('editor', caseId, pending.exportId), { code: 'PDF_NOT_READY' });
  });
  await t.test('concurrent same-key reservations yield exactly one snapshot and can be checked after uncertainty', async () => {
    const key = request(); const result = await Promise.allSettled([repository().reserve('editor', key), repository().reserve('editor', key)]);
    assert.equal(result.filter(r => r.status === 'fulfilled' && r.value.created).length, 1);
    assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_report_exports WHERE id=$1', [key.exportId])).rows[0].n, 1);
    assert.equal((await repository().reserve('editor', key)).created, false);
  });
  await t.test('PDF survives a database restart and corrupted stored bytes cannot be downloaded', async () => {
    await db.restart();
    const download = await service().download('editor', caseId, input.exportId); const chunks = [];
    for await (const chunk of download.stream) chunks.push(chunk);
    assert.equal(hash(Buffer.concat(chunks)), hash(bytes));
    await writeFile(join(db.artifactDirectory, `${input.exportId}.pdf`), 'corrupted');
    await assert.rejects(service().download('editor', caseId, input.exportId), { code: 'PDF_NOT_READY' });
    const blocked = await service().read('editor',caseId,input.exportId);
    assert.equal(blocked.status,'failed'); assert.equal(blocked.failure,'DOCUMENT_INTEGRITY');
    assert.equal(blocked.manifest!.sha256,hash(bytes));
  });
});
