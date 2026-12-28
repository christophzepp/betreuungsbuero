import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { serverProcess } from './harness/occ-client.ts';
test('AP08 F03/F04: hard process loss before commit and after commit preserves one logical mutation', { timeout: 60000 }, async t => {
  const db = await fixture(), servers: Awaited<ReturnType<typeof serverProcess>>[] = [];
  t.after(async () => { await Promise.all(servers.map(s => s.close())); await db.close(); });
  const start = async () => { const s = await serverProcess(db.options, 'editor'); servers.push(s); return s; };
  const a = await start(), b = await start();
  const patch = (s: typeof a, id: string, revision: number, text: string, delay?: string) => fetch(`${s.origin}/api/v2/cases/${caseId}/health/note`, {
    method: 'PATCH', headers: { 'x-test-auth': 'ap07', 'x-csrf-token': 'test-csrf', origin: s.origin, 'if-match': `"${revision}"`, 'idempotency-key': id,
      'content-type': 'application/json', ...(delay ? { 'x-test-delay': delay } : {}) }, body: JSON.stringify({ schemaVersion: 1, changes: { note: text } }),
  });
  const get = (path: string, authenticated = true) => fetch(b.origin + path, { headers: authenticated ? { 'x-test-auth': 'ap07' } : {} });
  await t.test('F03: interrupted uncommitted transaction gives no success and identical retry commits once', async () => {
    const id = randomUUID(), lock = await db.pool.connect();
    let pending: Promise<unknown> | undefined;
    try {
      await lock.query('BEGIN'); await lock.query('SELECT id FROM poc_cases WHERE id=$1 FOR UPDATE', [caseId]);
      pending = patch(a, id, 1, 'Before commit').then(() => assert.fail('Killed writer must not confirm success'), () => undefined);
      const until = Date.now() + 5000; let blocked = false;
      while (Date.now() < until) {
        blocked = Number((await db.pool.query("SELECT count(*) FROM pg_stat_activity WHERE usename='poc_writer' AND wait_event_type='Lock' AND query LIKE 'SELECT public.poc_apply_note%'")).rows[0].count) > 0;
        if (blocked) break; await pause(10);
      }
      assert.equal(blocked, true); await a.kill(); await lock.query('ROLLBACK'); await pending;
    } finally { await lock.query('ROLLBACK'); lock.release(); }
    assert.equal((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1', [caseId])).rows[0].revision, 1);
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_receipts WHERE mutation_id=$1', [id])).rows[0].count), 0);
    const saved = await patch(b, id, 1, 'Before commit'); assert.equal(saved.status, 200);
    assert.deepEqual(await (await patch(b, id, 1, 'Before commit')).json(), await saved.json());
  });
  await t.test('F04: killed server after durable commit is resolved by original receipt and protected status endpoint', async () => {
    const c = await start(), id = randomUUID();
    const lost = patch(c, id, 2, 'After commit', 'committed').then(() => assert.fail('Held response should be lost'), () => undefined);
    await c.held('committed'); await c.kill(); await lost;
    const path = `/api/v2/cases/${caseId}/mutations/${id}`;
    const receipt = await (await get(path)).json(); assert.equal(receipt.revision, 3); assert.equal(receipt.status, 'committed');
    const status = await (await get(path + '/status')).json(); assert.deepEqual(status.receipt, receipt); assert.equal(status.followUp.status, 'pending');
    assert.deepEqual(await (await patch(b, id, 2, 'After commit')).json(), receipt);
    assert.equal((await patch(b, id, 2, 'Altered content')).status, 409);
    assert.equal((await get(path + '/status', false)).status, 401);
    assert.equal((await get(path.replace(caseId, otherCaseId) + '/status')).status, 404);
    const page = await get(`/faelle/${caseId}/vorgaenge/${id}`); assert.equal(page.status, 200);
    assert.match(await page.text(), /Fachdaten sind gespeichert.*Ordnernachführung steht noch aus/);
    for (const table of ['poc_receipts','poc_outbox','poc_audit']) assert.equal(Number((await db.pool.query(`SELECT count(*) FROM ${table} WHERE mutation_id=$1`, [id])).rows[0].count), 1);
  });
  await t.test('identical concurrent requests across server processes return one original receipt', async () => {
    const d = await start(), id = randomUUID();
    const responses = await Promise.all([b,d,b,d].map((s,index) => patch(s,index % 2 ? id.toUpperCase() : id,3,'One effect across processes')));
    const receipts = await Promise.all(responses.map(async r => { assert.equal(r.status, 200); return r.json(); }));
    for (const r of receipts) assert.deepEqual(r, receipts[0]);
    assert.equal((await db.pool.query('SELECT revision FROM poc_cases WHERE id=$1', [caseId])).rows[0].revision, 4);
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_outbox WHERE mutation_id=$1', [id])).rows[0].count), 1);
  });
});
