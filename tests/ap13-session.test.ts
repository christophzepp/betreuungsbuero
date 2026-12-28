import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { startServer, type ServerAdapter } from '../apps/server/server.ts';
test('AP13: encrypted recovery requires explicit office approval and stable installation identity survives a server restart', async t => {
  const db = await fixture(); t.after(() => db.close());
  const service = healthNotes(postgresNotes(db.writerPool)), installationId = crypto.randomUUID();
  const adapter: ServerAdapter = { installationId, authenticate: req => req.headers['x-test-role'] ? { actor: String(req.headers['x-test-role']), csrf: 'synthetic-csrf' } : undefined };
  for (const permitted of [false, true]) {
    const app = await startServer(service, 0, undefined, undefined, undefined, { ...adapter, ...(permitted ? { draftRecoveryAllowed: true } : {}) });
    try {
      const denied = await fetch(app.origin + '/api/v2/offline-session'); assert.equal(denied.status, 401);
      const response = await fetch(app.origin + '/api/v2/offline-session', { headers: { 'x-test-role': 'editor' } });
      assert.equal(response.status, 200); assert.match(response.headers.get('cache-control')!, /no-store/);
      assert.deepEqual(await response.json(), { actor: 'editor', installationId, csrf: 'synthetic-csrf', draftRecoveryAllowed: permitted });
    } finally { await app.close(); }
  }
  await assert.rejects(startServer(service, 0, undefined, undefined, undefined, { ...adapter, installationId: 'invalid' }), /installation identity/);
});
