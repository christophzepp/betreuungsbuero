import { reportJobs } from '@betreuungsbuero/persistence/report-jobs';
import { reportWorker } from '@betreuungsbuero/application/report-worker';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { entryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { reports } from '@betreuungsbuero/application/reports';
import { postgresReports } from '@betreuungsbuero/persistence/postgres-report';
import { reportArtifacts, renderReport, hash } from '@betreuungsbuero/pdf/artifacts';
import { startServer } from './harness/server.ts';
test('report HTTP uses server selection only, protects results and supports native downloads', { timeout: 60000 }, async t => {
  const db = await fixture(), service = reports(postgresReports(db.writerPool), reportArtifacts(db.artifactDirectory));
  const app = await startServer(healthNotes(postgresNotes(db.writerPool)), 0, undefined, service);
  const worker = reportWorker(reportJobs(db.writerPool), reportArtifacts(db.artifactDirectory), renderReport); worker.start();
  t.after(async () => { await app.close(); await worker.stop(); await db.close(); });
  const request = (path: string, init: RequestInit = {}) => fetch(app.origin + path, { redirect: 'manual', ...init });
  const login = await request('/_demo/session', { method: 'POST', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'actor=editor' });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const { csrf } = await (await request('/api/v2/offline-session', { headers: { cookie } })).json();
  const path = `/faelle/${caseId}/auszuege`, exportId = randomUUID(), api = `/api/v2/cases/${caseId}/exports/${exportId}`;
  const form = () => new URLSearchParams({ csrf, exportId, target: 'initial.contact_notes', from: '2026-09-01', to: '2026-09-30' });
  const post = (body = form(), headers = {}) => request(path, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded', ...headers }, body });
  await t.test('no approved content gives an explicit error without a stored export', async () => {
    const response = await post(); assert.equal(response.status, 422); assert.match(await response.text(), /keine freigegebenen Texte/);
    assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_report_exports')).rows[0].n, 0);
  });
  await db.pool.query('UPDATE poc_documentation SET data=$3 WHERE case_id=$1 AND id=$2', [caseId, entryId, { ...documentationData, reportRelevant: true, reportSummary: 'HTTP-Auszug <script>kein HTML</script>' }]);
  await t.test('rejects anonymous, foreign-origin, duplicate and client-supplied report text', async () => {
    assert.equal((await request(path)).status, 401);
    assert.equal((await post(form(), { origin: 'https://invalid.example' })).status, 400);
    const wrongToken = form(); wrongToken.set('csrf', 'invalid'); assert.equal((await post(wrongToken)).status, 403);
    const body = form(); body.set('reportSummary', 'Unbestätigter Browsertext'); assert.equal((await post(body)).status, 422);
    body.delete('reportSummary'); body.append('target', 'annual.other_report'); assert.equal((await post(body)).status, 422);
  });
  await t.test('POST confirms only after file and manifest are ready; lost response is recoverable', async () => {
    const response = await post(); assert.equal(response.status, 303); await response.body?.cancel();
    for (let i = 0; i < 100 && (await service.read('editor', caseId, exportId)).status === 'pending'; i++) await new Promise(resolve => setTimeout(resolve, 50));
    const html = await (await request(response.headers.get('location')!, { headers: { cookie } })).text();
    assert.match(html, /PDF auf dem Server bestätigt/); assert.match(html, /PDF herunterladen/);
    assert.equal((await post()).status, 303);
    const manifest = await (await request(api + '/manifest', { headers: { cookie } })).json();
    const file = await request(api + '/pdf', { headers: { cookie } }); assert.equal(file.status, 200);
    assert.equal(file.headers.get('content-type'), 'application/pdf'); assert.match(file.headers.get('content-disposition')!, /attachment/);
    assert.match(file.headers.get('cache-control')!, /no-store/); assert.equal(hash(new Uint8Array(await file.arrayBuffer())), manifest.manifest.sha256);
    assert.doesNotMatch(JSON.stringify(manifest), /Interne synthetische Notiz|Unbestätigter Browsertext/);
  });
  await t.test('every result endpoint denies wrong case, missing session and revoked permission', async () => {
    for (const format of ['pdf', 'manifest']) {
      assert.equal((await request(api + '/' + format)).status, 401);
      assert.equal((await request(api.replace(caseId, otherCaseId) + '/' + format, { headers: { cookie } })).status, 404);
    }
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    for (const suffix of ['/pdf', '/manifest']) assert.equal((await request(api + suffix, { headers: { cookie } })).status, 404);
  });
});
