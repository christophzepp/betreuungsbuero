import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Fault } from '@betreuungsbuero/contracts';
import { parseChange } from '@betreuungsbuero/contracts';
import { parseDocumentationChange } from '@betreuungsbuero/contracts/documentation';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { assertOccRole } from '@betreuungsbuero/persistence/occ';
import { fixture, caseId } from '../tools/test-lab/fixture.ts';
import { entryId } from '../tools/test-lab/documentation-fixture.ts';
const failure = (code: string) => (error: unknown) => error instanceof Fault && error.code === code;
const command = (revision: number, note = '') => ({ schemaVersion: 1 as const, caseId, mutationId: randomUUID(), expectedRevision: revision, note });
test('AP07: missing or unsupported revisions fail before repository access', () => {
  const missing = { schemaVersion: 1, caseId, mutationId: randomUUID(), note: '' };
  assert.throws(() => parseChange(missing), failure('REVISION_REQUIRED'));
  assert.throws(() => parseDocumentationChange({ schemaVersion: 1, caseId, entryId, mutationId: randomUUID(), changes: {} }), failure('REVISION_REQUIRED'));
  for (const value of [0, -1, 2147483648, '1', 1.1]) assert.throws(() => parseChange({ ...missing, expectedRevision: value }), failure('INVALID_INPUT'));
});
test('AP07: narrow database privileges close direct, forgotten and accidentally privileged writers', { timeout: 60000 }, async t => {
  const db = await fixture(); t.after(() => db.close());
  const repository = postgresNotes(db.writerPool);
  await t.test('runtime cannot update, insert, delete or truncate protected rows or alter rights', async () => {
    await assertOccRole(db.writerPool);
    for (const sql of ["UPDATE poc_cases SET revision=revision+1", "DELETE FROM poc_cases", "INSERT INTO poc_cases SELECT * FROM poc_cases",
      "UPDATE poc_documentation SET data='{}'", "DELETE FROM poc_documentation", "INSERT INTO poc_documentation SELECT * FROM poc_documentation",
      'TRUNCATE poc_documentation', "UPDATE poc_access SET can_write=true", "ALTER FUNCTION public.poc_apply_note(text,uuid,integer,text) RENAME TO bypass"]) {
      await assert.rejects(db.writerPool.query(sql), (e: unknown) => (e as { code: string }).code === '42501');
    }
  });
  await t.test('owner and later granted table or column privileges never silently activate an unsafe repository', async () => {
    await assert.rejects(postgresNotes(db.pool).change('editor', command(1)), failure('OCC_NOT_READY'));
    for (const privilege of ['UPDATE', 'UPDATE(data)']) {
      await db.pool.query(`GRANT ${privilege} ON poc_cases TO poc_writer`);
      try { await assert.rejects(repository.change('editor', command(1)), failure('OCC_NOT_READY')); }
      finally { await db.pool.query(`REVOKE ${privilege} ON poc_cases FROM poc_writer`); }
    }
    assert.equal((await repository.read('editor', caseId)).revision, 1);
  });
  await t.test('direct procedure calls also require revision, real rights and a narrow field set', async () => {
    const pg = (code: string) => (e: unknown) => (e as { code: string }).code === code;
    await assert.rejects(db.writerPool.query('SELECT poc_apply_note($1,$2,$3,$4)', ['editor', caseId, null, 'no']), pg('P0428'));
    await assert.rejects(db.writerPool.query('SELECT poc_apply_note($1,$2,$3,$4)', ['reader', caseId, 1, 'no']), pg('P0403'));
    await assert.rejects(db.writerPool.query('SELECT poc_apply_note($1,$2,$3,$4)', ['outsider', caseId, 1, 'no']), pg('P0404'));
    await assert.rejects(db.writerPool.query('SELECT poc_apply_note($1,$2,$3,$4)', ['editor', caseId, 1, '😀'.repeat(4001)]), pg('P0422'));
    for (const patch of [{}, { photos: [] }, { freeDetail: 'public', note: 'private', reportRelevant: true, reportSummary: 'private', topicCodes: [], reportTargets: [] }]) {
      await assert.rejects(db.writerPool.query('SELECT poc_apply_documentation($1,$2,$3,$4,$5)', ['editor', caseId, entryId, 1, patch]), pg('P0422'));
    }
    await assert.rejects(repository.change('editor', { ...command(1), expectedRevision: undefined as unknown as number }), failure('REVISION_REQUIRED'));
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_receipts')).rows[0].count), 0);
  });
  await t.test('SQL and TypeScript enforce the same UTF-16 text limit without altering supported characters', async () => {
    for (const [index, text] of ['界'.repeat(8000), '😀'.repeat(4000), ''].entries()) {
      const saved = await repository.change('editor', command(index + 1, text)); assert.equal(saved.revision, index + 2);
      assert.equal((await repository.read('editor', caseId)).note, text);
    }
  });
  await t.test('counter exhaustion is explicit and committed retries still resolve before the old-base check', async () => {
    await db.pool.query('UPDATE poc_cases SET revision=2147483646 WHERE id=$1', [caseId]);
    const last = command(2147483646, 'Last representable revision'), receipt = await repository.change('editor', last);
    assert.equal(receipt.revision, 2147483647); assert.deepEqual(await repository.change('editor', last), receipt);
    await assert.rejects(repository.change('editor', command(2147483647, 'must not wrap')), failure('REVISION_EXHAUSTED'));
    assert.equal((await repository.read('editor', caseId)).note, last.note);
    await db.pool.query('UPDATE poc_documentation SET revision=2147483647 WHERE case_id=$1 AND id=$2', [caseId, entryId]);
    await assert.rejects(postgresDocumentation(db.writerPool).change('editor', { schemaVersion: 1, caseId, entryId, mutationId: randomUUID(), expectedRevision: 2147483647,
      changes: { freeDetail: '', note: '', reportRelevant: false, topicCodes: [], reportTargets: [] } }), failure('REVISION_EXHAUSTED'));
  });
});
