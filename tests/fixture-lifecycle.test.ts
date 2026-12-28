import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drainingPool } from '../tools/test-lab/draining-pool.ts';
import { fixture } from '../tools/test-lab/fixture.ts';

test('fixture drain waits for every PostgreSQL socket before restart and supports repeated close', { timeout: 30000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  const managed = drainingPool(db.options); t.after(() => managed.close());
  let removed = 0;
  managed.pool.on('remove', () => removed++);
  const clients = await Promise.all(Array.from({ length: 3 }, () => managed.pool.connect()));
  for (const client of clients) client.release();
  await Promise.all([managed.close(), managed.close()]);
  assert.equal(removed, 3, 'close must await actual client termination, not merely an empty pool');
  for (let i = 0; i < 3; i++) {
    await db.restart();
    assert.equal((await db.pool.query('SELECT count(*)::int AS n FROM poc_cases')).rows[0].n, 2);
  }
});
