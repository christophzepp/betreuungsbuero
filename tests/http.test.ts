import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { startServer } from './harness/server.ts';
const pagePath = `/faelle/${caseId}/gesundheit`, apiPath = `/api/v2/cases/${caseId}/health/note`;
function field(html: string, name: string) {
  const value = new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1];
  assert.ok(value, `Missing ${name}`); return value;
}
test('HTTP: built React SSR and JSON share the same write contract', { timeout: 60000 }, async t => {
  const db = await fixture();
  const service = healthNotes(postgresNotes(db.writerPool));
  const app = await startServer(service);
  t.after(async () => { await app.close(); await db.close(); });
  const request = (path: string, init: RequestInit = {}) => fetch(app.origin + path, { redirect: 'manual', ...init });
  async function login(actor: string) {
    const result = await request('/_demo/session', { method: 'POST', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ actor }) });
    assert.equal(result.status, 303);
    return result.headers.get('set-cookie')!.split(';')[0];
  }
  const cookie = await login('editor');
  const first = await request(pagePath, { headers: { cookie } });
  const initialHtml = await first.text();
  const csrf = field(initialHtml, 'csrf');
  const patch = (revision: number, mutationId: string, note: string, headers = {}) => request(apiPath, {
    method: 'PATCH', headers: { cookie, origin: app.origin, 'x-csrf-token': csrf, 'if-match': `"${revision}"`, 'idempotency-key': mutationId, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ schemaVersion: 1, changes: { note } }),
  });
  await t.test('unauthenticated API is 401 JSON and HTML contains no case data', async () => {
    const api = await request(apiPath); assert.equal(api.status, 401); assert.match(api.headers.get('content-type')!, /application\/json/);
    const html = await request(pagePath); assert.equal(html.status, 401); assert.doesNotMatch(await html.text(), /Künstliche Ausgangsnotiz/);
  });
  await t.test('offline shell is empty and restricted; session identity requires authentication', async () => {
    const shell = await request('/aussendienst/');
    assert.equal(shell.status, 200); assert.match(shell.headers.get('cache-control')!, /no-store/);
    assert.match(shell.headers.get('content-security-policy')!, /default-src 'none'/);
    const html = await shell.text();
    assert.match(html, /<noscript>/); assert.match(html, /id="offline-root"/);
    assert.doesNotMatch(html, /Künstliche Ausgangsnotiz|Referenzfall Alpha|poc_session/);
    assert.equal((await request('/api/v2/offline-session')).status, 401);
    const session = await request('/api/v2/offline-session', { headers: { cookie } });
    assert.match(session.headers.get('cache-control')!, /no-store/);
    const identity = await session.json(); assert.equal(identity.actor, 'editor'); assert.equal(identity.csrf, csrf);
    assert.match(identity.installationId, /^[0-9a-f-]{36}$/);
    await app.pause(); await assert.rejects(request('/aussendienst/')); await app.resume();
    assert.deepEqual(await (await request('/api/v2/offline-session', { headers: { cookie } })).json(), identity);
  });
  await t.test('first HTML contains authorized data and native form, no legacy monolith', async () => {
    assert.equal(first.status, 200); assert.match(first.headers.get('cache-control')!, /no-store/);
    assert.match(initialHtml, /Künstliche Ausgangsnotiz/); assert.match(initialHtml, /<form\b[^>]*\bmethod="post"/);
    assert.doesNotMatch(initialHtml, /Referenzfall Beta|unknownLegacyField|v0_7\.html|data:application\/pdf/);
    const script = /href="(\/assets\/[^" ]+\.js)"/.exec(initialHtml)?.[1];
    assert.ok(script); assert.equal((await request(script)).status, 200);
  });
  await t.test('native form commits, redirects and confirms through persisted receipt', async () => {
    const saved = await request(pagePath, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, revision: field(initialHtml, 'revision'), mutationId: field(initialHtml, 'mutationId'), note: 'Ohne JavaScript gespeichert' }) });
    assert.equal(saved.status, 303);
    const confirmed = await request(saved.headers.get('location')!, { headers: { cookie } });
    assert.match(await confirmed.text(), /Auf dem Server bestätigt/);
    assert.equal((await (await request(apiPath, { headers: { cookie } })).json()).revision, 2);
  });
  await t.test('stale native form keeps draft and shows server comparison', async () => {
    const response = await request(pagePath, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, revision: '1', mutationId: randomUUID(), note: 'Mein ungespeicherter Entwurf' }) });
    assert.equal(response.status, 412);
    const html = await response.text();
    assert.match(html, /Mein ungespeicherter Entwurf/); assert.match(html, /Ohne JavaScript gespeichert/); assert.match(html, /<button disabled/);
  });
  await t.test('API rejects missing revision, CSRF, foreign origin, bad schema and oversized body', async () => {
    assert.equal((await patch(2, randomUUID(), 'Nein', { 'if-match': '' })).status, 428);
    assert.equal((await patch(2, randomUUID(), 'Nein', { 'x-csrf-token': '' })).status, 403);
    assert.equal((await patch(2, randomUUID(), 'Nein', { origin: 'https://example.invalid' })).status, 403);
    assert.equal((await patch(2, randomUUID(), 'x'.repeat(8001))).status, 422);
    assert.equal((await patch(2, randomUUID(), 'x'.repeat(70000))).status, 413);
  });
  await t.test('ignored response can be queried and replayed once using the same key', async () => {
    const mutationId = randomUUID();
    const response = await patch(2, mutationId, 'API bestätigt');
    await response.body?.cancel();
    const status = await request(`/api/v2/cases/${caseId}/mutations/${mutationId}`, { headers: { cookie } });
    const receipt = await status.json(); assert.equal(receipt.revision, 3);
    const replay = await patch(2, mutationId, 'API bestätigt'); assert.deepEqual(await replay.json(), receipt);
    assert.equal((await patch(2, mutationId, 'Anderer Inhalt')).status, 409);
    assert.equal((await patch(2, randomUUID(), 'Alter Stand')).status, 412);
  });
  await t.test('receipt URL cannot fabricate success; read-only and other case remain protected', async () => {
    assert.equal((await request(pagePath + '?mutation=' + randomUUID(), { headers: { cookie } })).status, 404);
    const reader = await login('reader');
    const html = await (await request(pagePath, { headers: { cookie: reader } })).text();
    assert.match(html, /readonly/i); assert.match(html, /<button disabled/);
    assert.equal((await patch(3, randomUUID(), 'Nein', { cookie: reader, 'x-csrf-token': field(html, 'csrf') })).status, 403);
    assert.equal((await request(`/api/v2/cases/${otherCaseId}/health/note`, { headers: { cookie: reader } })).status, 404);
  });
  await t.test('unconfirmed storage result preserves form identity and hides internal errors', async () => {
    const original = service.change;
    service.change = async () => { throw new Error('injected storage secret'); };
    try {
      const mutationId = randomUUID();
      const response = await request(pagePath, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrf, revision: '3', mutationId, note: 'Entwurf bei Speicherfehler' }) });
      assert.equal(response.status, 503);
      const html = await response.text();
      assert.match(html, /Entwurf bei Speicherfehler/); assert.equal(field(html, 'mutationId'), mutationId);
      assert.match(html, /<button disabled/); assert.doesNotMatch(html, /injected storage secret/);
    } finally { service.change = original; }
  });
  await t.test('HTML escapes untrusted note content' , async () => {
    assert.equal((await patch(3, randomUUID(), '</textarea>&"\'<script>window.pocXss=true</script>')).status, 200);
    const html = await (await request(pagePath, { headers: { cookie } })).text();
    assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>window.pocXss=true/);
  });
  await t.test('native form accepts the full allowed Unicode note after URL encoding', async () => {
    const note = '界'.repeat(8000);
    const response = await request(pagePath, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ csrf, revision: '4', mutationId: randomUUID(), note }) });
    assert.equal(response.status, 303); assert.equal((await (await request(apiPath, { headers: { cookie } })).json()).note, note);
  });
});

test('explicit HTTPS test origin requires its host and origin and issues secure cookies', { timeout: 60000 }, async t => {
  const db = await fixture(), service = healthNotes(postgresNotes(db.writerPool));
  const publicOrigin = 'https://ap03.example.test';
  const app = await startServer(service, 0, undefined, undefined, publicOrigin);
  t.after(async () => { await app.close(); await db.close(); });
  const request = (host: string, origin: string) => new Promise<{ status: number; headers: IncomingHttpHeaders }>((resolve, reject) => {
    const req = httpRequest(app.listenOrigin + '/_demo/session', { method: 'POST', headers: { host, origin, 'content-type': 'application/x-www-form-urlencoded' } }, res => {
      res.resume(); res.on('end', () => resolve({ status: res.statusCode!, headers: res.headers }));
    }); req.on('error', reject); req.end('actor=editor');
  });
  assert.equal((await request('wrong.example.test', publicOrigin)).status, 400);
  assert.equal((await request('ap03.example.test', 'https://wrong.example.test')).status, 403);
  const login = await request('ap03.example.test', publicOrigin);
  assert.equal(login.status, 303); assert.match(login.headers['set-cookie']![0], /; Secure/);
  assert.match(login.headers['set-cookie']![0], /; HttpOnly/);
  for (const invalid of ['http://ap03.example.test', publicOrigin + '/path', publicOrigin + '/']) await assert.rejects(startServer(service, 0, undefined, undefined, invalid));
});
