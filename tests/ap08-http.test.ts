import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, caseId } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { followUpJobs } from '@betreuungsbuero/persistence/follow-up';
import { followUpWorker } from '@betreuungsbuero/application/follow-up';
import { Fault } from '@betreuungsbuero/contracts';
import { startServer } from './harness/server.ts';
test('AP08 HTTP: a failed folder job is distinct from a confirmed write; retry advice survives the HTTP boundary', { timeout: 30000 }, async t => {
  const db = await fixture(), notes = healthNotes(postgresNotes(db.writerPool)), app = await startServer(notes);
  t.after(async () => { await app.close(); await db.close(); });
  const login = await fetch(app.origin + '/_demo/session', { method: 'POST', redirect: 'manual', headers: { origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' }, body: 'actor=editor' });
  const cookie = login.headers.get('set-cookie')!.split(';')[0], headers = { cookie };
  const session = await (await fetch(app.origin + '/api/v2/offline-session', { headers })).json();
  const id = randomUUID(), command = { schemaVersion: 1, caseId, mutationId: id, expectedRevision: 1, note: 'Durably saved' };
  const receipt = await notes.change('editor', command);
  await followUpWorker(followUpJobs(db.followUpPool), { ensureCaseFolder: async () => { throw new Error('private filesystem path'); } }).once();
  const response = await fetch(`${app.origin}/faelle/${caseId}/gesundheit?mutation=${id}`, { headers }), html = await response.text();
  assert.equal(response.status, 200); assert.match(html, /Auf dem Server bestätigt/); assert.match(html, /Fachdaten sind gespeichert/); assert.match(html, /Ordnernachführung wird nach einem Fehler erneut versucht/);
  assert.doesNotMatch(html, /private filesystem path/);
  const result = await (await fetch(`${app.origin}/api/v2/cases/${caseId}/mutations/${id}/status`, { headers })).json();
  assert.deepEqual(result.receipt, receipt); assert.equal(result.followUp.status, 'retrying');
  const original = notes.change;
  try {
    for (const [code,status,action] of [['RATE_LIMITED',429,'wait'],['INTERNAL_ERROR',500,'resolve'],['RESULT_UNCONFIRMED',503,'resolve']] as const) {
      notes.change = async () => { throw new Fault(status,code,'Sichere Testmeldung'); };
      const response = await fetch(`${app.origin}/api/v2/cases/${caseId}/health/note`, { method: 'PATCH', headers: { cookie, origin: app.origin, 'x-csrf-token': session.csrf, 'idempotency-key': randomUUID(), 'if-match':'"2"', 'content-type':'application/json' }, body: JSON.stringify({ schemaVersion:1,changes:{note:'unconfirmed'} }) });
      const body = await response.json(); assert.equal(response.status,status); assert.equal(body.retryAction,action); assert.equal(body.retryable,true);
      const nativeId = randomUUID();
      const native = await fetch(`${app.origin}/faelle/${caseId}/gesundheit`, { method: 'POST', headers: { cookie, origin: app.origin, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ csrf: session.csrf, revision: '2', mutationId: nativeId, note: 'Frozen native draft' }) });
      const html = await native.text(); assert.equal(native.status,status); assert.match(html, /<button disabled/); assert.match(html, /Quittung in neuem Tab prüfen/);
      assert.ok(html.includes(nativeId)); assert.match(html, /Frozen native draft/);
    }
  } finally { notes.change = original; }
  assert.equal((await notes.read('editor',caseId)).revision,2);
});
