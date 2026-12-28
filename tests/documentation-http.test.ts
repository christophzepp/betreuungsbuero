import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, caseId } from '../tools/test-lab/fixture.ts';
import { entryId, otherEntryId } from '../tools/test-lab/documentation-fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { startServer } from './harness/server.ts';
const pagePath = `/faelle/${caseId}/dokumentation/${entryId}`, apiPath = `/api/v2/cases/${caseId}/documentation/${entryId}`;
test('documentation HTTP form and API preserve drafts and require scoped confirmations', { timeout: 60000 }, async t => {
  const db = await fixture(), entries = documentationEntries(postgresDocumentation(db.writerPool));
  const app = await startServer(healthNotes(postgresNotes(db.writerPool)), 0, entries);
  t.after(async () => { await app.close(); await db.close(); });
  const request = (path: string, init: RequestInit = {}) => fetch(app.origin + path, { redirect: 'manual', ...init });
  const login = await request('/_demo/session', { method: 'POST', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'actor=editor' });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const session = await (await request('/api/v2/offline-session', { headers: { cookie } })).json();
  const fields = { freeDetail: 'Gemeinsam gespeicherter Vorgang', note: 'Intern, kein Berichtstext', reportRelevant: true, topicCodes: ['contact', 'legacy.topic'], reportTargets: ['initial.contact_notes', 'legacy.report'] };
  const form = (mutationId: string, revision = '1') => new URLSearchParams({ csrf: session.csrf, mutationId, revision, freeDetail: fields.freeDetail, note: fields.note, reportRelevant: 'yes', topicCodes: 'contact', reportTargets: 'initial.contact_notes' });
  const post = (body: URLSearchParams, headers = {}) => request(pagePath, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded', ...headers }, body });
  const patch = (mutationId: string, changes: unknown = fields, headers = {}) => request(apiPath, { method: 'PATCH', headers: { cookie, origin: app.origin, 'content-type': 'application/json', 'x-csrf-token': session.csrf, 'if-match': '"2"', 'idempotency-key': mutationId, ...headers }, body: JSON.stringify({ schemaVersion: 1, changes }) });
  await t.test('anonymous requests leak no entry; authorized HTML includes historical multiple assignments', async () => {
    assert.equal((await request(apiPath)).status, 401);
    const denied = await request(pagePath); assert.equal(denied.status, 401); assert.doesNotMatch(await denied.text(), /Künstlicher Gesprächsverlauf/);
    const html = await (await request(pagePath, { headers: { cookie } })).text();
    assert.match(html, /legacy.topic/); assert.match(html, /legacy.report/); assert.match(html, /Anlagenverweise: <!-- -->1/);
  });
  const mutationId = randomUUID();
  await t.test('native POST redirects after one complete write and receipt matches entry', async () => {
    const body = form(mutationId); body.append('topicCodes', 'legacy.topic'); body.append('reportTargets', 'legacy.report');
    const response = await post(body); assert.equal(response.status, 303);
    const confirmation = await request(response.headers.get('location')!, { headers: { cookie } });
    assert.match(await confirmation.text(), /Vorgang auf dem Server bestätigt/);
    const stored = await entries.read('editor', caseId, entryId); assert.equal(stored.revision, 2); assert.deepEqual(stored.fields, fields);
    assert.equal(stored.reportSummary, fields.freeDetail); assert.equal(stored.attachmentCount, 1);
    assert.equal((await request(`${apiPath}/mutations/${mutationId}`, { headers: { cookie } })).status, 200);
    for (const path of [`/api/v2/cases/${caseId}/mutations/${mutationId}`, `/api/v2/cases/${caseId}/documentation/${otherEntryId}/mutations/${mutationId}`, pagePath + '?mutation=' + randomUUID()]) assert.equal((await request(path, { headers: { cookie } })).status, 404);
  });
  await t.test('stale form keeps all submitted values and displays current server text without another write', async () => {
    const body = form(randomUUID()); body.set('freeDetail', 'Verlorener Tabentwurf? Nein.'); body.delete('reportRelevant'); body.append('topicCodes', 'family');
    const response = await post(body); assert.equal(response.status, 412);
    const html = await response.text(); assert.match(html, /Verlorener Tabentwurf\? Nein./); assert.match(html, /Gemeinsam gespeicherter Vorgang/); assert.match(html, /<fieldset disabled/);
    assert.equal((await entries.read('editor', caseId, entryId)).revision, 2);
  });
  await t.test('strict API/form boundaries reject CSRF, missing revision, duplicate scalars and undeclared fields', async () => {
    assert.equal((await patch(randomUUID(), fields, { origin: 'https://invalid.example' })).status, 403);
    assert.equal((await patch(randomUUID(), fields, { 'if-match': '' })).status, 428);
    assert.equal((await patch(randomUUID(), { ...fields, photos: [] })).status, 422);
    assert.equal((await patch(randomUUID(), { ...fields, freeDetail: '' })).status, 422);
    const body = form(randomUUID(), '2'); body.append('freeDetail', 'Mehrdeutig'); assert.equal((await post(body)).status, 422);
    const oversized = await patch(randomUUID(), { ...fields, note: 'x'.repeat(262145) });
    assert.equal(oversized.status, 413); assert.equal(oversized.headers.get('connection'), 'close');
    const forbidden = await patch(randomUUID(), { ...fields, note: 'x'.repeat(120000) }, { origin: 'https://invalid.example' });
    assert.equal(forbidden.status, 403); assert.equal(forbidden.headers.get('connection'), 'close');
    assert.equal((await entries.read('editor', caseId, entryId)).revision, 2);
  });
  await t.test('failed service returns safe unconfirmed state; expired session still returns submitted draft', async () => {
    const change = entries.change; entries.change = async () => { throw new Error('private injected storage detail'); };
    try {
      const response = await post(form(randomUUID(), '2')); assert.equal(response.status, 503);
      const html = await response.text(); assert.match(html, /Gemeinsam gespeicherter Vorgang/); assert.match(html, /Quittung in neuem Tab prüfen/); assert.doesNotMatch(html, /private injected storage detail/);
    } finally { entries.change = change; }
    const expired = await post(form(randomUUID(), '2'), { cookie: '' }); assert.equal(expired.status, 401);
    assert.match(await expired.text(), /Intern, kein Berichtstext/);
  });
  await t.test('ignored committed reply replays exactly; text remains escaped and internal note never becomes summary', async () => {
    const id = randomUUID(), changes = { ...fields, freeDetail: '<script>window.pocXss=true</script>' };
    const response = await patch(id, changes); assert.equal(response.status, 200); await response.body?.cancel();
    const receipt = await (await request(`${apiPath}/mutations/${id}`, { headers: { cookie } })).json();
    assert.deepEqual(await (await patch(id, changes)).json(), receipt); assert.equal(receipt.revision, 3);
    const html = await (await request(pagePath, { headers: { cookie } })).text(); assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>window.pocXss=true/);
    assert.equal((await entries.read('editor', caseId, entryId)).reportSummary, changes.freeDetail);
  });
  await t.test('maximum Unicode fields fit the native form contract while oversized requests still fail', async () => {
    const body = form(randomUUID(), '3'); body.set('freeDetail', '界'.repeat(8000)); body.set('note', '語'.repeat(8000));
    assert.ok(body.toString().length > 65536);
    const response = await post(body); assert.equal(response.status, 303);
    const stored = await entries.read('editor', caseId, entryId); assert.equal(stored.fields.freeDetail, '界'.repeat(8000)); assert.equal(stored.fields.note, '語'.repeat(8000));
    const tooLarge = form(randomUUID(), '4'); tooLarge.set('note', 'x'.repeat(262145));
    const rejected = await post(tooLarge); assert.equal(rejected.status, 413); assert.equal(rejected.headers.get('connection'), 'close');
    assert.equal((await entries.read('editor', caseId, entryId)).revision, 4);
  });
  await t.test('JSON encoding also transports the complete allowed text and assignment limits', async () => {
    const values = Array.from({ length: 32 }, (_, i) => String(i).padStart(3, '0') + '\u0001'.repeat(117));
    const changes = { ...fields, freeDetail: '界'.repeat(8000), note: '\u0001'.repeat(8000), topicCodes: values, reportTargets: values };
    assert.ok(JSON.stringify(changes).length > 65536);
    const response = await patch(randomUUID(), changes, { 'if-match': '"4"' }); assert.equal(response.status, 200);
    assert.deepEqual((await entries.read('editor', caseId, entryId)).fields, changes);
  });
});
