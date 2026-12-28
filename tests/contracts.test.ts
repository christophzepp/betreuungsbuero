import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChange, Fault } from '@betreuungsbuero/contracts';
const valid = { schemaVersion: 1, caseId: '11111111-1111-4111-8111-111111111111', mutationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', expectedRevision: 1, note: '' };
test('strict command preserves empty strings and rejects undeclared data', () => {
  assert.equal(parseChange(valid).note, '');
  for (const input of [null, [], { ...valid, arbitrary: true }, { ...valid, schemaVersion: 2 }, { ...valid, note: '\0' }, { ...valid, note: 'a'.repeat(8001) }, { ...valid, expectedRevision: 1.5 }, { ...valid, expectedRevision: '1' }, { ...valid, mutationId: '../case' }]) {
    assert.throws(() => parseChange(input), (error: unknown) => error instanceof Fault && error.status === 422);
  }
});
test('missing revision has an explicit precondition failure', () => {
  assert.throws(() => parseChange({ ...valid, expectedRevision: null }), (error: unknown) => error instanceof Fault && error.status === 428);
});
