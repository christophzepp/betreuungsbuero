import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { transmitMutation, MutationTransferError } from '@betreuungsbuero/offline/mutation-client';
import { checkReceipt } from '@betreuungsbuero/offline/model';
import { retryAdvice } from '@betreuungsbuero/contracts/retry';
const command = { schemaVersion: 1 as const, caseId: randomUUID(), mutationId: randomUUID(), expectedRevision: 1, note: 'Frozen command' };
const receipt = { caseId: command.caseId, mutationId: command.mutationId, revision: 2, status: 'committed', committedAt: '2026-09-28T12:00:00Z' };
const input = { url: '/write', receiptUrl: '/receipt', mutationId: command.mutationId, expectedRevision: 1, csrf: 'csrf', body: { schemaVersion: 1, changes: { note: command.note } },
  resolveFirst: false, accept: (value: unknown) => { checkReceipt(value, command); return value; } };
test('AP08 F09: classify failures, never infer success or silently repeat a mutation', async t => {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; });
  for (const [status, action] of [[413,'edit'],[422,'edit'],[429,'wait'],[500,'resolve'],[503,'resolve'],[401,'authenticate'],[403,'blocked'],[409,'blocked'],[412,'conflict']] as const) {
    await t.test(`HTTP ${status}: ${action}, one send and immutable identity`, async () => {
      const calls: RequestInit[] = [];
      globalThis.fetch = async (_url, init) => { calls.push(init!); return new Response('{}', { status, headers: { 'Retry-After': '12' } }); };
      await assert.rejects(transmitMutation(input), (e: unknown) => e instanceof MutationTransferError && e.action === action && (status !== 429 || e.retryAfterMs === 12000));
      assert.equal(calls.length, 1); assert.equal(calls[0].method, 'PATCH'); assert.equal(new Headers(calls[0].headers).get('idempotency-key'), command.mutationId);
      assert.equal(calls[0].body, JSON.stringify(input.body)); assert.equal(retryAdvice(status).retryable, ['wait','resolve'].includes(action));
    });
  }
  await t.test('invalid successful JSON, wrong scope, duplicates and a 204 all stay unconfirmed', async () => {
    const bad = [new Response('broken', { headers: { 'Content-Type': 'application/json' } }), new Response(JSON.stringify(receipt)),
      Response.json({ ...receipt, caseId: randomUUID() }), new Response('{"status":"committed","status":"committed"}', { headers: { 'Content-Type': 'application/json' } }), new Response(null, { status: 204 })];
    for (const response of bad) {
      globalThis.fetch = async () => response;
      await assert.rejects(transmitMutation(input), (e: unknown) => e instanceof MutationTransferError && e.action === 'resolve');
    }
  });
  await t.test('network failure is unconfirmed; receipt resolution causes no second write', async () => {
    globalThis.fetch = async () => { throw new Error('socket failed'); };
    await assert.rejects(transmitMutation(input), MutationTransferError);
    const calls: string[] = []; globalThis.fetch = async (url, init) => { calls.push(`${init?.method ?? 'GET'} ${url}`); return Response.json(receipt); };
    assert.deepEqual(await transmitMutation({ ...input, resolveFirst: true }), receipt); assert.deepEqual(calls, ['GET /receipt']);
  });
  await t.test('only an explicit absent receipt allows the identical command to be retried', async () => {
    const calls: RequestInit[] = []; globalThis.fetch = async (_url, init) => { calls.push(init!); return calls.length === 1 ? Response.json({ code: 'RECEIPT_NOT_FOUND' }, { status: 404 }) : Response.json(receipt); };
    assert.deepEqual(await transmitMutation({ ...input, resolveFirst: true }), receipt);
    assert.equal(calls.length, 2); assert.equal(calls[1].body, JSON.stringify(input.body)); assert.equal(new Headers(calls[1].headers).get('if-match'), '"1"');
    for (const response of [Response.json({ code: 'NOT_FOUND' }, { status: 404 }), new Response('unavailable', { status: 503 }), Response.json({ ...receipt, revision: 99 })]) {
      let count = 0; globalThis.fetch = async () => { count++; return response; };
      await assert.rejects(transmitMutation({ ...input, resolveFirst: true })); assert.equal(count, 1);
    }
  });
});
