import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Fault, parseChange } from '@betreuungsbuero/contracts';
import { parseDocumentationChange } from '@betreuungsbuero/contracts/documentation';
import { parseReportRequest } from '@betreuungsbuero/contracts/report';
import { day, zonedInstant, money, minorUnits, schemas, documentationFields } from '@betreuungsbuero/contracts/definitions';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { checkDictionary, fields } from '@betreuungsbuero/contracts/dictionary';
import { inspectLegacy } from '@betreuungsbuero/contracts/legacy';
import { openapi } from '@betreuungsbuero/contracts/openapi';
import { formRevision } from '@betreuungsbuero/contracts/values';
const id = '11111111-1111-4111-8111-111111111111';
const base = { schemaVersion: 1, caseId: id, mutationId: id, expectedRevision: 1 };
const fieldValues = { freeDetail: ' Vorgang ', note: ' Intern ', reportRelevant: true, topicCodes: ['legacy.topic'], reportTargets: ['legacy.target'] };
const fault = (code: string) => (e: unknown) => e instanceof Fault && e.code === code;
test('AP06: schemas, inferred types and historical command adapters retain their wire contract', () => {
  assert.deepEqual(parseChange({ ...base, note: '  Notiz\n' }), { ...base, note: '  Notiz\n' });
  const parsed = parseDocumentationChange({ ...base, entryId: id, changes: fieldValues });
  assert.deepEqual(parsed.changes, { ...fieldValues, freeDetail: 'Vorgang', note: 'Intern' });
  for (const extra of [{ reportSummary: 'Own summary' }, { photos: [] }, { note: 7 }]) {
    assert.throws(() => parseDocumentationChange({ ...base, entryId: id, changes: { ...fieldValues, ...extra } }), fault('INVALID_DOCUMENTATION'));
  }
  assert.throws(() => documentationFields.parse({ ...fieldValues, freeDetail: '\t ' }));
  assert.throws(() => documentationFields.parse({ ...fieldValues, topicCodes: ['\0'] }));
  assert.throws(() => documentationFields.parse({ ...fieldValues, topicCodes: ['same', 'same'] }));
  assert.throws(() => parseChange({ ...base, caseId: id + '\n', note: '' }), fault('INVALID_INPUT'));
  assert.throws(() => parseChange({ ...base, schemaVersion: 2, note: '' }), fault('INVALID_INPUT'));
  assert.throws(() => parseChange({ ...base, expectedRevision: 1.2, note: '' }), fault('INVALID_INPUT'));
  assert.throws(() => parseChange({ ...base, expectedRevision: null, note: '' }), fault('REVISION_REQUIRED'));
  assert.throws(() => parseChange({ ...base, note: '😀'.repeat(4001) }), fault('INVALID_INPUT'));
  assert.throws(() => parseChange({ ...base, note: '', healthInfo: { notes: 'second definition' } }), fault('INVALID_INPUT'));
  const uppercase = 'AAAAAAAA-AAAA-4AAA-AAAA-AAAAAAAAAAAA';
  assert.equal(parseChange({ ...base, caseId: uppercase, note: '' }).caseId, uppercase);
  assert.ok(new RegExp(schemas.Uuid.pattern as string).test(uppercase));
  assert.equal(openapi.components.schemas.ChangeNote, schemas.ChangeNote);
  assert.equal(openapi.components.schemas.DocumentationFields, schemas.DocumentationFields);
});
test('AP06: duplicate JSON keys including escaped names fail before any last-value-wins conversion', () => {
  for (const input of ['{"note":"a","note":"b"}', '{"note":"a","n\\u006fte":"b"}', '{"changes":{"note":"a","note":"b"}}', '[{"x":1,"x":1}]']) {
    assert.throws(() => parseJson(input), fault('AMBIGUOUS_INPUT'));
  }
  for (const input of ['', '{', '[1,]', '{"a":}', '{"a":1,}', 'true false', '01', 'NaN', '{"a":"\n"}', '['.repeat(66) + '0' + ']'.repeat(66)]) assert.throws(() => parseJson(input), fault('INVALID_JSON'));
  for (const input of ['null', '1e2', '-12.25', 'true', '"escaped \\" quote"', '{"a":1,"b":["b",null,{"a":2}]}', '{"__proto__":{"safe":true}}']) assert.deepEqual(parseJson(input), JSON.parse(input));
});
test('AP06: date, UTC origin zone, IDs, exact EUR and revision spellings never coerce legacy values', () => {
  assert.equal(day.parse('2024-02-29'), '2024-02-29');
  for (const input of ['2023-02-29', '2026-02-30', '28.09.2026', '0000-01-01', '2026-09-28T00:00:00Z']) assert.throws(() => day.parse(input));
  assert.deepEqual(zonedInstant.parse({ utc: '2026-03-29T01:30:00.000Z', originZone: 'Europe/Berlin' }), { utc: '2026-03-29T01:30:00.000Z', originZone: 'Europe/Berlin' });
  for (const originZone of ['UTC', 'Etc/GMT+2', 'CET']) assert.equal(zonedInstant.parse({ utc: '2026-09-28T10:00:00.000Z', originZone }).originZone, originZone);
  for (const input of [{ utc: '2026-09-28T10:00:00.000Z' }, { utc: '2026-09-28T12:00:00+02:00', originZone: 'Europe/Berlin' }, { utc: '2026-09-28T10:00:00.000Z', originZone: 'Not/AZone' }]) assert.throws(() => zonedInstant.parse(input));
  assert.equal(minorUnits({ currency: 'EUR', amount: '999999999999999.99' }), 99999999999999999n);
  assert.equal(minorUnits({ currency: 'EUR', amount: '-0.01' }), -1n);
  for (const amount of [0.1, '1,20', '01.20', '1.2', '1e2', '1000000000000000.00', ' 1.00', '1.00\n']) assert.throws(() => money.parse({ currency: 'EUR', amount }));
  assert.throws(() => money.parse({ currency: 'USD', amount: '1.00' }));
  for (const input of ['0', '1e0', '0x1', ' 1 ', '9007199254740992', '1\n']) assert.ok(Number.isNaN(formRevision(input)));
  assert.equal(formRevision(''), null); assert.equal(formRevision('17'), 17);
  assert.throws(() => parseReportRequest({ exportId: id, caseId: id, target: 'initial.contact_notes', from: '2026-10-01', to: '2026-09-28' }), fault('INVALID_REPORT_REQUEST'));
});
test('AP06: dictionary rejects duplicate facts and retains unknown or ambiguous raw legacy JSON', () => {
  assert.equal(checkDictionary().modules, 32);
  assert.throws(() => checkDictionary([...fields, { ...fields[0], owner: 'second' }]), /Duplicate/);
  assert.throws(() => checkDictionary([...fields, { ...fields[0], id: 'different' }]), /Duplicate/);
  assert.throws(() => checkDictionary([...fields, { ...fields.find(f=>f.id==='case.health.note')!, id: 'parent', path: 'healthInfo' }]), /Overlapping/);
  const raw = '{ "person": {"birthDate": "31.02.2020"}, "healthInfo": {"notes": "  unchanged "}, "unknownLegacy": {"amount": "1,23"} }';
  const inspected = inspectLegacy(raw, 'case');
  assert.equal(inspected.raw, raw); assert.equal(inspected.migrationApproved, false);
  assert.deepEqual(inspected.issues, [{ path: 'person.birthDate', code: 'UNRESOLVED_DATE' }, { path: 'unknownLegacy', code: 'UNKNOWN_FIELD' }]);
  assert.doesNotMatch(JSON.stringify(inspected.issues), /1,23|31.02.2020/);
  for (const invalid of ['{"x":1,"x":2}', '{damaged', 'null']) { const report = inspectLegacy(invalid, 'case'); assert.equal(report.raw, invalid); assert.equal(report.migrationApproved, false); assert.ok(report.issues.length); }
});
