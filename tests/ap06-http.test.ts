import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Fault } from '@betreuungsbuero/contracts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { legacyAdapters } from '@betreuungsbuero/application/legacy-adapter';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { entryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
import { startServer } from './harness/server.ts';
const status = (n: number) => (e: unknown) => e instanceof Fault && e.status === n;
test('AP06: HTTP, form and legacy bridge use authorized commands and one durable writer', { timeout: 60000 }, async t => {
  const db = await fixture(), notes = healthNotes(postgresNotes(db.writerPool)), documentation = documentationEntries(postgresDocumentation(db.writerPool));
  const legacy = legacyAdapters(notes, documentation), app = await startServer(notes, 0, documentation);
  t.after(async () => { await app.close(); await db.close(); });
  const request = (path: string, init: RequestInit = {}) => fetch(app.origin + path, { redirect: 'manual', ...init });
  const session = await request('/_demo/session', { method: 'POST', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ actor: 'editor' }) });
  const cookie = session.headers.get('set-cookie')!.split(';')[0];
  const html = await (await request(`/faelle/${caseId}/gesundheit`, { headers: { cookie } })).text();
  const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1];
  const patch = (body: string, path = `/api/v2/cases/${caseId}/health/note`, mutationId: string = randomUUID()) => request(path, {
    method: 'PATCH', headers: { cookie, origin: app.origin, 'x-csrf-token': csrf, 'content-type': 'application/json', 'if-match': '"1"', 'idempotency-key': mutationId }, body,
  });
  await t.test('duplicate names, unknown fields and redundant case IDs never write', async () => {
    const before = await notes.read('editor', caseId);
    for (const body of ['{"schemaVersion":1,"changes":{"note":"a","note":"b"}}', '{"schemaVersion":1,"changes":{"note":"a","n\\u006fte":"b"}}']) {
      const result = await patch(body); assert.equal(result.status, 422); assert.equal((await result.json()).code, 'AMBIGUOUS_INPUT');
    }
    for (const body of [{ schemaVersion: 1, changes: { note: '', reportSummary: 'secret' } }, { schemaVersion: 1, caseId: otherCaseId, changes: { note: '' } }]) assert.equal((await patch(JSON.stringify(body))).status, 422);
    assert.deepEqual(await notes.read('editor', caseId), before);
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_receipts')).rows[0].count), 0);
  });
  await t.test('native duplicate scalars and coercible revisions also fail', async () => {
    for (const revision of ['1e0', '0x1', ' 1 ', '9007199254740992']) {
      const form = new URLSearchParams({ csrf, mutationId: randomUUID(), revision, note: 'must not save' });
      assert.equal((await request(`/faelle/${caseId}/gesundheit`, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: form })).status, 422);
    }
    const form = new URLSearchParams({ csrf, mutationId: randomUUID(), revision: '1', note: 'first' }); form.append('note', 'second');
    assert.equal((await request(`/faelle/${caseId}/gesundheit`, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: form })).status, 422);
  });
  await t.test('legacy health shape and JSON replay share a single receipt', async () => {
    const mutationId = randomUUID(), identity = { caseId, mutationId, expectedRevision: 1 };
    const receipt = await legacy.health('editor', identity, { patches: [{ path: 'healthInfo.notes', value: 'Same command' }] });
    const replay = await patch(JSON.stringify({ schemaVersion: 1, changes: { note: 'Same command' } }), undefined, mutationId);
    assert.equal(replay.status, 200); assert.deepEqual(await replay.json(), receipt);
    await assert.rejects(legacy.health('editor', identity, { patches: [{ path: 'healthInfo.notes', value: 'one' }, { path: 'healthInfo.notes', value: 'two' }] }), status(422));
    assert.equal((await notes.read('editor', caseId)).revision, 2);
  });
  await t.test('documentation bridge preserves unedited legacy data and rejects independently supplied summary', async () => {
    const changes = { freeDetail: ' Published ', note: ' Private ', reportRelevant: true, topicCodes: ['legacy.topic'], reportTargets: ['legacy.target'] };
    const mutationId = randomUUID(), identity = { caseId, entryId, mutationId, expectedRevision: 1 };
    const receipt = await legacy.documentation('editor', identity, changes);
    const replay = await patch(JSON.stringify({ schemaVersion: 1, changes }), `/api/v2/cases/${caseId}/documentation/${entryId}`, mutationId);
    assert.equal(replay.status, 200); assert.deepEqual(await replay.json(), receipt);
    await assert.rejects(legacy.documentation('editor', { ...identity, mutationId: randomUUID(), expectedRevision: 2 }, { ...changes, reportSummary: 'second definition' }), status(422));
    const row = (await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2', [caseId, entryId])).rows[0].data;
    assert.equal(row.reportSummary, 'Published'); assert.equal(row.note, 'Private');
    for (const key of ['unknownLegacy', 'photos', 'contactLink', 'date', 'occurredAt']) assert.deepEqual(row[key], documentationData[key as keyof typeof documentationData]);
  });
  await t.test('every adapter applies current case rights, including committed retries', async () => {
    const identity = { caseId, mutationId: randomUUID(), expectedRevision: 2 }, payload = { patches: [{ path: 'healthInfo.notes', value: 'denied' }] };
    await assert.rejects(legacy.health(null, identity, payload), status(401));
    await assert.rejects(legacy.health('reader', identity, payload), status(403));
    await assert.rejects(legacy.health('outsider', identity, payload), status(404));
    await assert.rejects(legacy.health('reader', { ...identity, caseId: otherCaseId }, payload), status(404));
    const committed = await notes.change('editor', { schemaVersion: 1, ...identity, note: 'last authorized write' });
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    assert.equal((await patch('{"schemaVersion":1,"changes":{"note":"last authorized write"}}', undefined, committed.mutationId)).status, 404);
    await assert.rejects(notes.receipt('editor', caseId, committed.mutationId), status(404));
    const foreign = await request(`/api/v2/cases/${caseId}/documentation/${entryId}`, { headers: { cookie } }); assert.equal(foreign.status, 404);
    assert.doesNotMatch(await foreign.text(), /Published|Private/);
  });
});
