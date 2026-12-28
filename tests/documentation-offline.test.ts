import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createVault, openVault, maxEnvelopeBytes } from '@betreuungsbuero/offline/crypto';
import { documentInitial, documentDraft, parseDocumentWork } from '@betreuungsbuero/offline/documentation';
import { documentationOperation, type DocumentationView } from '@betreuungsbuero/contracts/documentation';
const scope = { origin: 'https://poc.invalid', installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', actor: 'editor', deviceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', mode: 'poc' as const };
const password = 'Künstliche lange Passphrase';
const view: DocumentationView = { caseId: '11111111-1111-4111-8111-111111111111', entryId: '33333333-3333-4333-8333-333333333333', title: 'Künstlicher Fall', revision: 1, canWrite: true,
  fields: { freeDetail: 'Vorgang', note: 'Interne Notiz', reportRelevant: true, topicCodes: ['historischer-wert'], reportTargets: [] }, reportSummary: 'Vorgang', date: '2026-09-27', actor: 'editor', attachmentCount: 0 };
test('documentation encryption retains old payload support and rejects the wrong payload parser', async () => {
  const work = documentDraft(documentInitial(view), { ...view.fields, freeDetail: 'Geschützter Dokumentationsentwurf' });
  const vault = await createVault(work, scope, password, parseDocumentWork);
  assert.doesNotMatch(JSON.stringify(vault.envelope), /Geschützter|Vorgang|Interne Notiz/);
  assert.deepEqual((await openVault(vault.envelope, password, scope.origin, parseDocumentWork)).work, work);
  await assert.rejects(openVault(vault.envelope, password, scope.origin));
});
test('conflict resolution keeps the original command and binds the next command to the displayed revision', () => {
  const pending = documentDraft(documentInitial(view), { ...view.fields, freeDetail: 'Eigener Text' });
  assert.throws(() => documentDraft({ ...pending, phase: 'sending' }, view.fields));
  assert.throws(() => documentDraft({ ...pending, phase: 'conflict' }, view.fields));
  const resolved = documentDraft({ ...pending, phase: 'conflict' }, { ...view.fields, freeDetail: 'Bewusst abgeglichen' }, { ...view, revision: 3 });
  assert.equal(resolved.baseRevision, 3); assert.deepEqual(resolved.history, [pending.command]);
  assert.notEqual(resolved.command!.mutationId, pending.command!.mutationId);
  assert.throws(() => parseDocumentWork({ ...resolved, fields: { ...resolved.fields, note: 'Unterschoben' } }));
  const receipt = { operation: documentationOperation, status: 'committed', caseId: resolved.caseId, entryId: resolved.entryId, mutationId: resolved.command!.mutationId, revision: 4, committedAt: '2026-09-27T12:00:00Z' };
  assert.throws(() => parseDocumentWork({ ...resolved, phase: 'confirmed', receipt: { ...receipt, entryId: scope.deviceId } }));
  const confirmed = parseDocumentWork({ ...resolved, phase: 'confirmed', receipt });
  assert.equal(documentDraft(confirmed, view.fields).baseRevision, 4);
});
test('maximum texts and eight retained conflict commands survive encryption and backup limits', async () => {
  const fields = { ...view.fields, freeDetail: '\u0001'.repeat(8000), note: '\u0002'.repeat(8000), topicCodes: Array.from({ length: 32 }, (_, n) => `${n}${'界'.repeat(110)}`), reportTargets: [] };
  let work = documentDraft(documentInitial({ ...view, fields }), fields);
  for (let n = 0; n < 8; n++) work = documentDraft({ ...work, phase: 'conflict' }, fields, { ...view, fields, revision: n + 2 });
  const envelope = (await createVault(work, scope, password, parseDocumentWork)).envelope;
  assert.ok(Buffer.byteLength(JSON.stringify(envelope)) <= maxEnvelopeBytes);
  assert.deepEqual((await openVault(envelope, password, scope.origin, parseDocumentWork)).work, work);
  assert.throws(() => documentDraft({ ...work, phase: 'conflict' }, fields, { ...view, revision: 10 }));
});
