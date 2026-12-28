import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fixture, caseId, otherCaseId, originalData } from '../tools/test-lab/fixture.ts';
import { entryId, otherEntryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
import { serverProcess } from './harness/occ-client.ts';
const notePath = (id = caseId) => `/api/v2/cases/${id}/health/note`;
const documentPath = (id: string) => `/api/v2/cases/${caseId}/documentation/${id}`;
const fields = (text: string) => ({ freeDetail: text, note: 'Internal', reportRelevant: true, topicCodes: ['contact'], reportTargets: ['initial.contact_notes'] });
test('AP07 F05/F06/F07: two users and two HTTP processes share atomic OCC, never RAM locks', { timeout: 60000 }, async t => {
  const db = await fixture(), servers: Awaited<ReturnType<typeof serverProcess>>[] = [];
  t.after(async () => { await Promise.all(servers.map(server => server.close())); await db.close(); });
  await db.pool.query('INSERT INTO poc_access VALUES($1,$2,true),($1,$3,true)', ['colleague', caseId, otherCaseId]);
  servers.push(await serverProcess(db.options, 'editor'), await serverProcess(db.options, 'colleague'));
  assert.notEqual(servers[0].pid, servers[1].pid); assert.notEqual(servers[0].pid, process.pid);
  const request = (server: number, path: string, init: RequestInit = {}) => fetch(servers[server].origin + path, { ...init, headers: { 'x-test-auth': 'ap07', ...init.headers } });
  const patch = (server: number, path: string, revision: number, changes: unknown, token?: string, mutationId = randomUUID()) => request(server, path, {
    method: 'PATCH', headers: { origin: servers[server].origin, 'x-csrf-token': 'test-csrf', 'content-type': 'application/json', 'if-match': `"${revision}"`, 'idempotency-key': mutationId, ...(token ? { 'x-test-delay': token } : {}) }, body: JSON.stringify({ schemaVersion: 1, changes }),
  });
  async function concurrent(table: 'poc_cases' | 'poc_documentation', execute: () => Promise<Response>[]) {
    const lock = await db.pool.connect(); let calls: Promise<Response>[] = [];
    try {
      await lock.query('BEGIN'); await lock.query(`SELECT * FROM ${table} FOR UPDATE`); calls = execute();
      const deadline = Date.now() + 5000; let blocked = 0;
      while (Date.now() < deadline) {
        blocked = Number((await db.pool.query("SELECT count(*) FROM pg_stat_activity WHERE usename='poc_writer' AND wait_event_type='Lock' AND query LIKE 'SELECT public.poc_apply_%'")).rows[0].count);
        if (blocked >= 2) break; await pause(10);
      }
      assert.equal(blocked, 2, 'Both independent processes reached the database row lock');
      await lock.query('COMMIT'); return await Promise.all(calls);
    } finally { await lock.query('ROLLBACK'); lock.release(); await Promise.allSettled(calls); }
  }
  await t.test('F05 same note revision has one winner and an authorized current-value conflict', async () => {
    const results = await concurrent('poc_cases', () => ['A', 'B'].map((text, index) => patch(index, notePath(), 1, { note: text })));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 412]);
    const conflict = await results.find(r => r.status === 412)!.json();
    assert.equal(conflict.conflict.expectedRevision, 1); assert.equal(conflict.conflict.current.revision, 2); assert.equal(conflict.conflict.resource.caseId, caseId);
    assert.doesNotMatch(JSON.stringify(conflict), /unknownLegacyField|medications/);
    const row = (await db.pool.query('SELECT data,revision FROM poc_cases WHERE id=$1', [caseId])).rows[0];
    assert.equal(row.data.healthInfo.notes, conflict.current.note); assert.deepEqual(row.data.unknownLegacyField, originalData.unknownLegacyField);
  });
  await t.test('F05 documentation conflict carries the entry ID and both approved and internal current text', async () => {
    const results = await concurrent('poc_documentation', () => ['A document', 'B document'].map((text, index) => patch(index, documentPath(entryId), 1, fields(text))));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 412]);
    const conflict = (await results.find(r => r.status === 412)!.json()).conflict;
    assert.equal(conflict.resource.entryId, entryId); assert.equal(conflict.current.revision, 2); assert.equal(conflict.current.fields.note, 'Internal');
    assert.doesNotMatch(JSON.stringify(conflict), /unknownLegacy|contactLink|fixture-attachment/);
  });
  await t.test('F06 independent stable entry IDs both commit, preserving their neighbours and unknown fields', async () => {
    const results = await concurrent('poc_documentation', () => [patch(0, documentPath(entryId), 2, fields('Entry A')), patch(1, documentPath(otherEntryId), 1, fields('Entry B'))]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    const rows = (await db.pool.query('SELECT id,data,revision FROM poc_documentation WHERE case_id=$1 ORDER BY id', [caseId])).rows;
    assert.deepEqual(rows.map(row => row.data.freeDetail), ['Entry A', 'Entry B']); assert.deepEqual(rows.map(row => row.revision), [3, 2]);
    for (const row of rows) { assert.deepEqual(row.data.photos, documentationData.photos); assert.deepEqual(row.data.unknownLegacy, documentationData.unknownLegacy); }
    assert.equal((await request(0, documentPath('0'))).status, 404);
  });
  await t.test('old HTTP, direct SQL and missing-revision compatibility writes cannot bypass the protected store', async () => {
    const old = `/api/cases/${caseId}/stammdaten`;
    for (const headers of [{}, { 'if-match': '"2"' }] as Record<string, string>[]) {
      const result = await request(0, old, { method: 'PATCH', headers }); assert.equal(result.status, 'if-match' in headers ? 409 : 428);
      assert.doesNotMatch(await result.text(), /unsafeLegacyHandlerReached/);
    }
    const unsafe = await request(1, `/_unsafe/${caseId}/note`, { method: 'POST' }); assert.equal(unsafe.status, 403); assert.equal((await unsafe.json()).code, '42501');
    const result = await request(0, `/_compat/${caseId}/note`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() }, body: JSON.stringify({ patches: [{ path: 'healthInfo.notes', value: 'must not overwrite' }] }) });
    assert.equal(result.status, 428); assert.equal((await (await request(0, notePath())).json()).revision, 2);
  });
  await t.test('F07 delayed GET/PATCH remain bound to the original case after another case is edited', async () => {
    const get = request(0, notePath(), { headers: { 'x-test-delay': 'old-get' } }); await servers[0].held('old-get');
    const save = patch(0, notePath(), 2, { note: 'Late Alpha' }, 'old-patch'); await servers[0].held('old-patch');
    assert.equal((await patch(0, notePath(otherCaseId), 1, { note: 'Independent Beta' })).status, 200);
    servers[0].release('old-get'); servers[0].release('old-patch');
    assert.equal((await (await get).json()).caseId, caseId); assert.equal((await (await save).json()).caseId, caseId);
    assert.equal((await (await request(1, notePath(otherCaseId))).json()).note, 'Independent Beta');
    assert.equal((await (await request(1, notePath())).json()).note, 'Late Alpha');
  });
});
