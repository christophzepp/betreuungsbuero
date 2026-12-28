import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVault, openVault, revise } from '@betreuungsbuero/offline/crypto';
import { draft, initialWork, parseWork, checkReceipt } from '@betreuungsbuero/offline/model';
const password = 'Nur synthetische Offlinepassphrase 42!';
const scope = { origin: 'http://127.0.0.1:4188', installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', actor: 'editor', deviceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', mode: 'poc' as const };
const work = () => initialWork({ caseId: '11111111-1111-4111-8111-111111111111', title: 'Künstlicher Fall', revision: 1, note: 'Geheime Testnotiz', canWrite: true });
test('encrypted work copy round-trips without exporting the key or plaintext', async () => {
  const v = await createVault(work(), scope, password);
  assert.equal(v.key.extractable, false);
  assert.doesNotMatch(JSON.stringify(v.envelope), /Geheime Testnotiz|Künstlicher Fall|Offlinepassphrase/);
  assert.deepEqual((await openVault(JSON.parse(JSON.stringify(v.envelope)), password, scope.origin)).work, work());
  const next = await revise(v, draft(v.work, 'Neuer Entwurf'));
  assert.notEqual(next.envelope.iv, v.envelope.iv); assert.equal(next.envelope.generation, 2);
  assert.equal((await openVault(next.envelope, password, scope.origin)).work.note, 'Neuer Entwurf');
});
test('wrong password, tampered ciphertext and authenticated scope are rejected', async () => {
  const v = await createVault(work(), scope, password);
  await assert.rejects(openVault(v.envelope, 'Eine falsche Passphrase!', scope.origin));
  const ciphertext = (v.envelope.ciphertext[0] === 'A' ? 'B' : 'A') + v.envelope.ciphertext.slice(1);
  await assert.rejects(openVault({ ...v.envelope, ciphertext }, password, scope.origin));
  for (const modified of [{ ...v.envelope, generation: 8 }, { ...v.envelope, scope: { ...scope, actor: 'reader' } }, { ...v.envelope, scope: { ...scope, installationId: scope.deviceId } }]) await assert.rejects(openVault(modified, password, scope.origin));
  await assert.rejects(openVault(v.envelope, password, 'https://different.invalid'));
});
test('unsupported format and excessive KDF parameters fail before expensive decryption', async () => {
  const v = await createVault(work(), scope, password);
  for (const altered of [{ ...v.envelope, format: 2 }, { ...v.envelope, iterations: 2000000000 }, { ...v.envelope, iv: 'abcd' }, { ...v.envelope, ciphertext: 'a'.repeat(5 * 1024 * 1024) }]) await assert.rejects(openVault(altered, password, scope.origin));
  await assert.rejects(createVault(work(), scope, 'short'));
});
test('a sent command cannot be changed; only a matching receipt allows the next revision', () => {
  const pending = draft(work(), 'Änderung');
  assert.deepEqual(draft(pending, 'Änderung'), pending);
  assert.throws(() => draft({ ...pending, phase: 'sending' }, 'Andere Änderung'));
  const receipt = { status: 'committed' as const, caseId: pending.caseId, mutationId: pending.command!.mutationId, revision: 2, committedAt: '2026-09-25T12:00:00Z' };
  for (const bad of [{ ...receipt, status: 'ok' }, { ...receipt, mutationId: scope.deviceId }, { ...receipt, revision: 8 }]) assert.throws(() => checkReceipt(bad, pending.command!));
  const confirmed = parseWork({ ...pending, phase: 'confirmed', receipt });
  const next = draft(confirmed, 'Nächste Änderung');
  assert.equal(next.baseRevision, 2); assert.equal(next.baseNote, 'Änderung'); assert.notEqual(next.command!.mutationId, pending.command!.mutationId);
  assert.throws(() => parseWork({ ...pending, note: 'Nicht zum Auftrag passend' }));
});

test('maximum-size notes survive Unicode and JSON escape expansion', async () => {
  const base = { ...work(), baseNote: '\u0001'.repeat(8000), note: '\u0001'.repeat(8000) };
  const changed = draft(base, '\u0002'.repeat(8000));
  const v = await createVault(changed, scope, password);
  assert.ok(JSON.stringify(v.envelope).length < 262144);
  assert.deepEqual((await openVault(v.envelope, password, scope.origin)).work, changed);
});
