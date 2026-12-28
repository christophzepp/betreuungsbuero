import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fixture, caseId, otherCaseId, originalData } from '../tools/test-lab/fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { Fault } from '@betreuungsbuero/contracts';
const exec = promisify(execFile);
const command = (revision: number, note: string) => ({ schemaVersion: 1, caseId, mutationId: randomUUID(), expectedRevision: revision, note });
const status = (expected: number) => (error: unknown) => error instanceof Fault && error.status === expected;
test('PostgreSQL: atomic writes, concurrency, replay, revocation and restart', { timeout: 60000 }, async t => {
  const db = await fixture();
  t.after(() => db.close());
  t.diagnostic((await db.pool.query('SELECT version()')).rows[0].version);
  let notes = healthNotes(postgresNotes(db.writerPool));
  await t.test('durability settings and required note shape enforced', async () => {
    for (const data of [{}, { healthInfo: {} }, { healthInfo: { notes: null } }]) {
      await assert.rejects(db.pool.query('INSERT INTO poc_cases(id,title,data) VALUES($1,$2,$3)', [randomUUID(), 'Invalid fixture', data]), (error: unknown) => (error as { code: string }).code === '23514');
    }
    for (const setting of ['fsync', 'full_page_writes', 'synchronous_commit']) assert.equal((await db.pool.query(`SHOW ${setting}`)).rows[0][setting], 'on');
  });
  const first = command(1, 'Bestätigt');
  let receipt: Awaited<ReturnType<typeof notes.change>>;
  await t.test('commit persists note, receipt, audit and outbox while retaining unknown fields', async () => {
    receipt = await notes.change('editor', first);
    assert.equal(receipt.revision, 2);
    const row = (await db.pool.query('SELECT * FROM poc_cases WHERE id=$1', [caseId])).rows[0];
    assert.deepEqual(row.data, { ...originalData, healthInfo: { ...originalData.healthInfo, notes: 'Bestätigt' } });
    for (const table of ['poc_receipts', 'poc_audit', 'poc_outbox']) assert.equal(Number((await db.pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count), 1);
  });
  await t.test('old revision retry returns the same receipt; changed payload or target fails', async () => {
    assert.deepEqual(await notes.change('editor', first), receipt);
    await assert.rejects(notes.change('editor', { ...first, note: 'Andere Änderung' }), status(409));
    await assert.rejects(notes.change('editor', { ...first, caseId: otherCaseId }), status(409));
    assert.deepEqual(await notes.receipt('editor', caseId, first.mutationId), receipt);
    await assert.rejects(notes.receipt('reader', caseId, first.mutationId), status(404));
  });
  await t.test('separate OS processes cannot both update one base revision', async () => {
    const results = await Promise.all(['Prozess A', 'Prozess B'].map(note => exec(process.execPath, ['--import', 'tsx', 'tests/write-child.ts'], {
      env: { ...process.env, POC_DB: JSON.stringify(db.options), POC_CHANGE: JSON.stringify(command(2, note)) }, timeout: 15000,
    }).then(result => JSON.parse(result.stdout))));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 412]);
    assert.equal((await notes.read('editor', caseId)).revision, 3);
  });
  await t.test('simultaneous identical requests have one effect and one receipt', async () => {
    const change = command(3, 'Einmalig');
    const results = await Promise.all(Array.from({ length: 4 }, () => notes.change('editor', change)));
    for (const result of results) assert.deepEqual(result, results[0]);
    assert.equal((await notes.read('editor', caseId)).revision, 4);
    assert.equal(Number((await db.pool.query('SELECT count(*) FROM poc_outbox WHERE mutation_id=$1', [change.mutationId])).rows[0].count), 1);
  });
  await t.test('missing session, read-only role and wrong case cannot write', async () => {
    await assert.rejects(notes.change(null, command(4, 'Nein')), status(401));
    await assert.rejects(notes.change('reader', command(4, 'Nein')), status(403));
    await assert.rejects(notes.read('outsider', caseId), status(404));
    await assert.rejects(notes.read('reader', otherCaseId), status(404));
    assert.equal((await notes.read('editor', caseId)).revision, 4);
  });
  await t.test('failure inserting follow-up rolls back the note and receipt too', async () => {
    await db.pool.query(`CREATE FUNCTION reject_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
      CREATE TRIGGER fail_outbox BEFORE INSERT ON poc_outbox FOR EACH ROW EXECUTE FUNCTION reject_outbox()`);
    const change = command(4, 'Nicht übernommen');
    await assert.rejects(notes.change('editor', change));
    assert.equal((await notes.read('editor', caseId)).note, 'Einmalig');
    await assert.rejects(notes.receipt('editor', caseId, change.mutationId), status(404));
    await db.pool.query('DROP TRIGGER fail_outbox ON poc_outbox; DROP FUNCTION reject_outbox()');
  });
  await t.test('revoked write permission rejects even an already committed retry', async () => {
    await db.pool.query('UPDATE poc_access SET can_write=false WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    await assert.rejects(notes.change('editor', first), status(403));
    await db.pool.query('DELETE FROM poc_access WHERE actor=$1 AND case_id=$2', ['editor', caseId]);
    await assert.rejects(notes.receipt('editor', caseId, first.mutationId), status(404));
    await db.pool.query('INSERT INTO poc_access VALUES($1,$2,true)', ['editor', caseId]);
  });
  await t.test('database restart retains the original receipt and replay identity', async () => {
    await db.restart(); notes = healthNotes(postgresNotes(db.writerPool));
    assert.equal((await notes.read('editor', caseId)).revision, 4);
    assert.deepEqual(await notes.change('editor', first), receipt);
  });
});
