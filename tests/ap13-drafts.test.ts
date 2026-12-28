import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialDraft, editDraft, freezeDraft, acceptReceipt, parseFormDraft, rebaseDraft, unsettled, type FormDraft, type Target } from '../packages/offline/draft-state.ts';
import { DraftController, type DraftPorts } from '../packages/offline/draft-controller.ts';
import { DraftRecovery, type RecoveryPorts } from '../packages/offline/draft-recovery.ts';
import { MutationTransferError } from '../packages/offline/mutation-client.ts';
import { openVault } from '../packages/offline/crypto.ts';
import type { Envelope } from '../packages/offline/model.ts';
const target: Target = { caseId: '11111111-1111-4111-8111-111111111111', kind: 'health', entryId: null };
const session = { actor: 'editor', installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', csrf: 'fresh', draftRecoveryAllowed: true };
const origin = 'https://synthetic.invalid', password = 'synthetic draft password!';
const fresh = () => initialDraft(target, 3, { note: 'base' }, { note: 'draft' });
const receipt = (w: FormDraft) => ({ caseId: w.target.caseId, mutationId: w.pending!.id, revision: w.pending!.revision + 1, status: 'committed' as const, committedAt: new Date().toISOString() });
function memory() {
  let envelope: Envelope | null = null; let fail = false;
  const ports: RecoveryPorts = { read: async () => structuredClone(envelope), write: async (_slot, value, expected) => {
    if (fail) throw new Error('quota'); assert.deepEqual(envelope, expected); envelope = structuredClone(value);
  }, persist: async () => false };
  return { ports, fail: () => { fail = true; }, recover: () => { fail = false; }, get: () => envelope };
}
function controller(work = fresh(), overrides: Partial<DraftPorts> = {}, store = memory()) {
  const recovery = new DraftRecovery(origin, { ...session }, work.target, store.ports);
  const c = new DraftController(work, { ...session }, recovery, () => {}, { session: async () => ({ ...session }), current: async () => ({ revision: 7, values: { note: 'other' } }), send: async w => receipt(w), ...overrides });
  return { c, recovery, store };
}
function gate<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
test('AP13: late acknowledgement advances base but preserves newer typing and requires a second command', async () => {
  const first = gate<unknown>(), entered = gate<FormDraft>();
  const { c } = controller(fresh(), { send: async w => { entered.resolve(w); return first.promise; } });
  const sending = c.save(), command = await entered.promise;
  c.edit({ note: 'newer during transfer' }); first.resolve(receipt(command));
  assert.equal(await sending, false); assert.equal(c.work.values.note, 'newer during transfer'); assert.equal(c.work.base.note, 'draft');
  assert.equal(c.work.revision, 4); assert.equal(c.work.pending, null); assert.equal(c.local, false);
  const next = freezeDraft(c.work); assert.notEqual(next.pending!.id, command.pending!.id); assert.equal(next.pending!.revision, 4);
});
test('AP13: lost response retries immutable ID and body while retaining later edits', async () => {
  const commands: FormDraft[] = []; const { c } = controller(fresh(), { send: async w => { commands.push(w); if (commands.length === 1) throw new MutationTransferError(0); return receipt(w); } });
  assert.equal(await c.save(), false); c.edit({ note: 'newer' }); assert.equal(await c.save(), false);
  assert.deepEqual(commands[0].pending, commands[1].pending); assert.equal(c.work.values.note, 'newer'); assert.equal(c.work.base.note, 'draft');
});
test('AP13: wrong target, identity, revision and receipt kind never confirm', () => {
  const work = freezeDraft(fresh()), ok = receipt(work);
  for (const changed of [{ caseId: crypto.randomUUID() }, { mutationId: crypto.randomUUID() }, { revision: 3 }, { status: 'queued' }, { committedAt: 'invalid' }, { committedAt: 1 }]) assert.throws(() => acceptReceipt(work, { ...ok, ...changed }));
  const fields = { note: ' n ', freeDetail: ' text ', reportRelevant: true, topicCodes: [], reportTargets: [] };
  const doc = freezeDraft(initialDraft({ ...target, kind: 'documentation', entryId: crypto.randomUUID() }, 2, fields));
  assert.throws(() => acceptReceipt(doc, receipt(doc)));
  const committed = acceptReceipt(doc, { ...receipt(doc), operation: 'documentation.edit.v1', entryId: doc.target.entryId });
  assert.equal(committed.values.note, 'n'); assert.equal(unsettled(committed), false);
});
test('AP13: invalid unfinished documentation is encryptable but cannot be sent', async () => {
  const fields = { note: 'private', freeDetail: '', reportRelevant: true, topicCodes: [], reportTargets: [] };
  const work = initialDraft({ ...target, kind: 'documentation', entryId: crypto.randomUUID() }, 1, fields);
  assert.throws(() => freezeDraft(work));
  const { recovery } = controller(work); const encrypted = await recovery.export(work, password);
  assert.ok(!JSON.stringify(encrypted).includes('private'));
  assert.deepEqual((await openVault(encrypted, password, origin, parseFormDraft)).work.values, work.values);
});
test('AP13: 401 and different-account return preserve input and prohibit an unauthorized transmission', async () => {
  let calls = 0, mode = 'expired'; const { c } = controller(fresh(), { session: async () => { if (mode === 'expired') throw new MutationTransferError(401); return { ...session, actor: mode }; }, send: async w => { calls++; return receipt(w); } });
  await c.save(); assert.equal(c.outcome, 'authenticate'); assert.equal(c.work.values.note, 'draft');
  mode = 'outsider'; await c.save(); assert.equal(calls, 0); assert.match(c.error, /Zugang/);
  mode = 'editor'; assert.equal(await c.save(), true); assert.equal(calls, 1);
});
test('AP13: definitive conflict can be rebased explicitly, uncertain/forbidden commands cannot', async () => {
  for (const status of [0, 403, 409, 412, 422, 429, 503]) {
    const { c } = controller(fresh(), { send: async () => { throw new MutationTransferError(status, status === 429 ? 5000 : 0); } });
    await c.save(); const pending = structuredClone(c.work.pending); c.edit({ note: 'conflict draft' });
    if ([412, 422].includes(status)) { await c.rebase(); assert.equal(c.work.values.note, 'conflict draft'); assert.equal(c.work.revision, 7); assert.deepEqual(c.work.history, [pending]); assert.equal(c.work.pending, null); }
    else { await assert.rejects(c.rebase()); assert.deepEqual(c.work.pending, pending); }
    if (status === 429) assert.ok(c.retryAt > Date.now());
  }
});
test('AP13: local confirmation requires completed storage; quota failure retains encrypted rescue and blocks transmission', async () => {
  const { c, recovery, store } = controller(); await c.protect(password);
  assert.equal(c.local, true); assert.equal(recovery.retained, false); store.fail(); await c.persist();
  assert.equal(c.local, false, 'a failed write must invalidate earlier acknowledgement even without new input'); c.edit({ note: 'after quota' }); await c.persist();
  assert.equal(c.local, false); assert.match(c.localError, /quota/); assert.equal(await c.save(), false);
  assert.ok(c.work.pending); const rescued = await recovery.export(c.work, '');
  const restored = (await openVault(rescued, password, origin, parseFormDraft)).work; assert.deepEqual(restored, c.work);
  store.recover(); assert.equal(await c.save(), true); assert.equal(c.local, true);
});
test('AP13: recovery after process loss restores pending identity and checks account, installation, target and passphrase', async () => {
  const { c, recovery, store } = controller(fresh(), { send: async () => { throw new MutationTransferError(0); } });
  await c.protect(password); await c.save(); c.edit({ note: 'after uncertain save' }); await c.persist();
  const reload = controller(initialDraft(target, 3, { note: 'base' }), {}, store).c;
  await reload.restore(password); assert.deepEqual(reload.work, c.work);
  await assert.rejects(new DraftRecovery(origin, session, target, store.ports).restore('incorrect password long'));
  for (const altered of [{ actor: 'other' }, { installationId: crypto.randomUUID() }]) await assert.rejects(new DraftRecovery(origin, { ...session, ...altered }, target, store.ports).restore(password));
  await assert.rejects(new DraftRecovery(origin, session, { ...target, caseId: crypto.randomUUID() }, store.ports).restore(password));
  assert.ok(recovery.vault);
});
test('AP13: an existing local vault or unsaved current form cannot be overwritten by import/unlock', async () => {
  const { c, store, recovery } = controller(); await c.protect(password); const encrypted = await recovery.export(c.work, '');
  await assert.rejects(new DraftRecovery(origin, session, target, store.ports).restore(password, encrypted));
  const other = controller(fresh(), {}, store).c; await assert.rejects(other.restore(password)); assert.equal(other.work.values.note, 'draft');
  await assert.rejects(new DraftRecovery(origin, session, target, store.ports).create(c.work, password));
});
test('AP13: delayed unlock never replaces newly typed text or opens the stored vault', async () => {
  const { c, store } = controller(); await c.protect(password);
  const waiting = gate<Envelope | null>(), entered = gate<void>();
  const ports = { ...store.ports, read: async () => { entered.resolve(); return waiting.promise; } };
  const recovery = new DraftRecovery(origin, session, target, ports);
  const other = new DraftController(initialDraft(target, 3, { note: 'base' }), session, recovery, () => {}, { session: async () => session, current: async () => ({ revision: 3, values: { note: 'base' } }), send: async w => receipt(w) });
  const unlock = other.restore(password); await entered.promise; other.edit({ note: 'typed while unlocking' }); waiting.resolve(store.get()); await unlock;
  assert.equal(other.work.values.note, 'typed while unlocking'); assert.equal(recovery.vault, undefined); assert.match(other.error, /weitergeschrieben/);
});
test('AP13: office policy defaults to denied for persistence, rescue export remains possible', async () => {
  const recovery = new DraftRecovery(origin, { ...session, draftRecoveryAllowed: false }, target, memory().ports);
  await assert.rejects(recovery.create(fresh(), password), /nicht freigegeben/); assert.ok(await recovery.export(fresh(), password));
});
test('AP13: disposing a case during a delayed save prevents late confirmation from changing its draft', async () => {
  const entered = gate<FormDraft>(), wait = gate<unknown>(); const { c } = controller(fresh(), { send: async w => { entered.resolve(w); return wait.promise; } });
  const operation = c.save(), command = await entered.promise; c.dispose(); wait.resolve(receipt(command)); await operation;
  assert.equal(c.work.revision, 3); assert.ok(c.work.pending); assert.equal(c.work.receipt, null);
});
test('AP13: malformed decrypted draft/history is rejected instead of changing state', () => {
  const work = fresh();
  for (const patch of [{ pending: false }, { receipt: false }, { target: { ...target, entryId: crypto.randomUUID() } }, { history: [null] }, { sequence: -1 }, { values: { note: 'x', unknown: true } }]) assert.throws(() => parseFormDraft({ ...work, ...patch }));
  let pending = freezeDraft(work);
  for (let i = 0; i < 8; i++) pending = freezeDraft(rebaseDraft(pending, i + 4, { note: 'server' }));
  assert.throws(() => rebaseDraft(pending, 20, { note: 'server' }));
});
test('AP13/AP22: revoked case access prevents unlocking; policy withdrawal preserves ongoing draft recovery', async () => {
  const { c, store } = controller(); await c.protect(password); const kept = structuredClone(store.get());
  const denied = controller(initialDraft(target, 3, { note: 'base' }), { current: async () => { throw new MutationTransferError(403); } }, store).c;
  await denied.restore(password); assert.equal(denied.recovery.vault, undefined); assert.equal(denied.work.values.note, 'base'); assert.deepEqual(store.get(), kept);
  c.recovery.session.draftRecoveryAllowed = false; c.edit({ note: 'own input after withdrawal' }); await c.persist();
  assert.equal(c.local, true); assert.notDeepEqual(store.get(), kept);
  assert.equal((await openVault(store.get(), password, origin, parseFormDraft)).work.values.note, 'own input after withdrawal');
  assert.ok(await c.recovery.export(c.work, ''));
  await assert.rejects(new DraftRecovery(origin, { ...session, draftRecoveryAllowed: false }, target, memory().ports).create(fresh(), password), /nicht freigegeben/);
});
