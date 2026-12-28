import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Fault } from '@betreuungsbuero/contracts';
import { parseDocumentationChange, type DocumentationFields, type DocumentationReceipt } from '@betreuungsbuero/contracts/documentation';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { fixture, caseId, otherCaseId } from '../tools/test-lab/fixture.ts';
import { entryId, otherEntryId, documentationData } from '../tools/test-lab/documentation-fixture.ts';
const fields: DocumentationFields = { freeDetail: ' Gesprächsverlauf ', note: ' Interne Einzelheiten ', reportRelevant: true,
  topicCodes: ['contact', 'legacy.topic'], reportTargets: ['initial.contact_notes', 'legacy.report'] };
const command = (revision: number, changes = fields) => ({ schemaVersion: 1, caseId, entryId, mutationId: randomUUID(), expectedRevision: revision, changes });
const status = (n: number) => (error: unknown) => error instanceof Fault && error.status === n;
test('documentation contract rejects malformed or overbroad changes and preserves explicit values', () => {
  const valid = command(1); assert.equal(parseDocumentationChange(valid).changes.freeDetail, 'Gesprächsverlauf');
  for (const change of [null, { ...valid, photos: [] }, { ...valid, schemaVersion: 2 }, { ...valid, entryId: '../wrong' }, { ...valid, expectedRevision: 1.5 },
    ...[{ ...fields, freeDetail: '' }, { ...fields, note: 'x'.repeat(8001) }, { ...fields, note: '\0' }, { ...fields, reportRelevant: 'false' },
      { ...fields, topicCodes: ['contact', 'contact'] }, { ...fields, reportTargets: [null] }, { ...fields, contactLink: null }].map(changes => ({ ...valid, changes }))]) {
    assert.throws(() => parseDocumentationChange(change), status(422));
  }
  assert.throws(() => parseDocumentationChange({ ...valid, expectedRevision: null }), status(428));
  const empty = parseDocumentationChange(command(1, { ...fields, freeDetail: '', note: '', reportRelevant: false, topicCodes: [], reportTargets: [] }));
  assert.equal(empty.changes.reportRelevant, false); assert.deepEqual(empty.changes.reportTargets, []);
});
test('documentation transaction retains legacy data, scopes receipts and survives failures', { timeout: 60000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  let entries = documentationEntries(postgresDocumentation(db.writerPool));
  const notes = healthNotes(postgresNotes(db.writerPool));
  const raw = async () => (await db.pool.query('SELECT data FROM poc_documentation WHERE case_id=$1 AND id=$2', [caseId, entryId])).rows[0].data;
  const first = command(1); let receipt: DocumentationReceipt;
  await t.test('reading preserves existing text bytes; trimming happens only on an explicit edit', async () => {
    const before = await raw();
    await db.pool.query("UPDATE poc_documentation SET data=jsonb_set(data,'{note}',to_jsonb($3::text)) WHERE case_id=$1 AND id=$2", [caseId, entryId, '  Historische Notiz\n']);
    assert.equal((await entries.read('editor', caseId, entryId)).fields.note, '  Historische Notiz\n');
    await db.pool.query('UPDATE poc_documentation SET data=$3 WHERE case_id=$1 AND id=$2', [caseId, entryId, before]);
  });
  await t.test('one commit stores content, report flag and summary while preserving attachments and unknown fields', async () => {
    receipt = await entries.change('editor', first);
    assert.equal(receipt.entryId, entryId); assert.equal(receipt.revision, 2);
    assert.deepEqual(await raw(), { ...documentationData, ...parseDocumentationChange(first).changes, reportSummary: 'Gesprächsverlauf' });
    assert.doesNotMatch((await raw()).reportSummary, /Interne Einzelheiten/);
    for (const table of ['poc_receipts', 'poc_audit', 'poc_outbox']) assert.equal(Number((await db.pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count), 1);
    assert.equal((await notes.read('editor', caseId)).revision, 1);
    assert.equal((await entries.read('editor', caseId, otherEntryId)).revision, 1);
  });
  await t.test('identical retry returns one receipt; case, entry, operation and content remain bound', async () => {
    assert.deepEqual(await entries.change('editor', first), receipt);
    for (const altered of [{ ...first, entryId: otherEntryId }, { ...first, caseId: otherCaseId }, { ...first, changes: { ...fields, note: 'Anders' } }]) await assert.rejects(entries.change('editor', altered), status(409));
    await assert.rejects(notes.change('editor', { schemaVersion: 1, caseId, mutationId: first.mutationId, expectedRevision: 1, note: 'Anderer Fachvorgang' }), status(409));
    await assert.rejects(notes.receipt('editor', caseId, first.mutationId), status(404));
    await assert.rejects(entries.receipt('editor', caseId, otherEntryId, first.mutationId), status(404));
    assert.deepEqual(await entries.receipt('editor', caseId, entryId, first.mutationId), receipt);
  });
  await t.test('two stale writers have one winner; duplicate concurrent requests have one effect', async () => {
    const results = await Promise.allSettled(['A', 'B'].map(text => entries.change('editor', command(2, { ...fields, freeDetail: text }))));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.ok(results.some(r => r.status === 'rejected' && status(412)(r.reason)));
    const same = command(3); const copies = await Promise.all([entries.change('editor', same), entries.change('editor', same)]);
    assert.deepEqual(copies[0], copies[1]); assert.equal(copies[0].revision, 4);
  });
  await t.test('clearing report approval removes only the derived summary and explicit edited values', async () => {
    await entries.change('editor', command(4, { ...fields, freeDetail: '', note: '', reportRelevant: false, topicCodes: [], reportTargets: [] }));
    const stored = await raw(); assert.equal(stored.reportSummary, ''); assert.equal(stored.reportRelevant, false);
    for (const key of ['photos', 'contactLink', 'unknownLegacy', 'occurredAt', 'date', 'actor']) assert.deepEqual(stored[key], documentationData[key as keyof typeof documentationData]);
  });
  await t.test('outbox failure rolls back content, report flag, receipt and audit together', async () => {
    const before = await raw(), failed = command(5);
    await db.pool.query(`CREATE FUNCTION reject_documentation_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected secret'; END $$;
      CREATE TRIGGER fail_documentation_event BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION reject_documentation_event()`);
    try {
      await assert.rejects(entries.change('editor', failed)); assert.deepEqual(await raw(), before);
      assert.equal((await entries.read('editor', caseId, entryId)).revision, 5);
      for (const table of ['poc_receipts', 'poc_audit', 'poc_outbox']) assert.equal(Number((await db.pool.query(`SELECT count(*) FROM ${table} WHERE mutation_id=$1`, [failed.mutationId])).rows[0].count), 0);
    } finally { await db.pool.query('DROP TRIGGER fail_documentation_event ON poc_outbox; DROP FUNCTION reject_documentation_event()'); }
  });
  await t.test('bad stored fields block editing instead of being silently normalized away', async () => {
    const before = await raw(); await db.pool.query("UPDATE poc_documentation SET data=jsonb_set(data,'{topicCodes}','null') WHERE case_id=$1 AND id=$2", [caseId, entryId]);
    try { await assert.rejects(entries.read('editor', caseId, entryId), status(503)); await assert.rejects(entries.change('editor', command(5)), status(503)); }
    finally { await db.pool.query('UPDATE poc_documentation SET data=$3 WHERE case_id=$1 AND id=$2', [caseId, entryId, before]); }
  });
  await t.test('session, case rights and revocation also protect committed retries', async () => {
    await assert.rejects(entries.change(null, command(5)), status(401)); await assert.rejects(entries.change('reader', command(5)), status(403));
    await assert.rejects(entries.read('reader', otherCaseId, entryId), status(404)); await assert.rejects(entries.read('outsider', caseId, entryId), status(404));
    await db.pool.query('UPDATE poc_access SET can_write=false WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    await assert.rejects(entries.change('editor', first), status(403));
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    await assert.rejects(entries.receipt('editor', caseId, entryId, first.mutationId), status(404));
    await db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)', ['editor', caseId]);
  });
  await t.test('database restart retains original receipt and legacy fields', async () => {
    const before = await raw(); await db.restart(); entries = documentationEntries(postgresDocumentation(db.writerPool));
    assert.deepEqual(await entries.change('editor', first), receipt); assert.deepEqual(await raw(), before);
  });
});
