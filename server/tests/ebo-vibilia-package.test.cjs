'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { preparePackage } = require('../src/modules/ebo/vibilia-package');
const { hash, prepare, InputError } = require('../src/modules/ebo/exchange');

// Simuliert nur die Dateideskriptoren eines gespeicherten Ausgangs.
function example(changes = {}) {
  const sources = new Map();
  function add(name, bytes, receipt = false) {
    const descriptor = { id: randomUUID(), name, sha256: hash(bytes), size: bytes.length, receipt, original: false };
    sources.set(descriptor.id, { ...descriptor, bytes });
    return descriptor;
  }
  const main = add('Schreiben.pdf', Buffer.from('%PDF-1.7\nTest\n%%EOF'));
  const other = add('Anlage.pdf', Buffer.from('%PDF-1.7\nDokument\n%%EOF'));
  const profile = { from: 'Büro Test & Team', fromSafeId: 'DE.Test.Absender' };
  const draft = { id: randomUUID(), caseId: 'Lokal', revision: randomUUID(),
    to: 'Amtsgericht Bonn', toCourtCode: 'R3201', toSafeId: 'DE.Test.Empfaenger',
    subject: 'Antrag', subjectArea: '004', ownRef: '0001', otherRef: 'Neu',
    replyTo: randomUUID(), priority: '010', confidentialReason: 'Personal',
    documentClasses: ['015', '001'], files: [main, other], ...changes };
  const { fields, file } = prepare(draft, profile);
  const xml = add(file.name, file.bytes);
  const receipt = add('Nachweis.xml', Buffer.from('<nachweis/>'), true);
  const entry = { ...draft, ...fields, kind: 'prepared', files: [main, other, xml, receipt] };
  const read = id => sources.get(id);
  return { entry, main, other, xml, receipt, read, add };
}
function rejected(fn) {
  assert.throws(fn, error => error instanceof InputError && error.status === 409 &&
    !/Vertraulich|Schreiben.pdf|DE\.Test/.test(error.message));
}

test('Freigegebene Originalbytes bleiben unverändert und die Belege werden gar nicht erst gelesen', () => {
  const { entry, main, other, xml, receipt, read } = example();
  const before = structuredClone(entry);
  const accessed = [];
  const result = preparePackage(entry, id => {
    accessed.push(id);
    return read(id);
  });
  assert.equal(accessed.includes(receipt.id), false);
  assert.equal(accessed.length, 3);
  assert.deepEqual(result.files.map(f => f.name), [main.name, other.name, xml.name]);
  assert.equal(result.messageId, entry.messageId);
  assert.equal(result.version, entry.version);
  assert.equal(result.fromSafeId, entry.fromSafeId);
  assert.equal(result.toSafeId, entry.toSafeId);
  assert.equal(result.toCourtCode, 'R3201');
  for (const key of ['caseId', 'revision', 'id', 'receipts']) assert.ok(!(key in result));
  for (const [i, descriptor] of [main, other, xml].entries()) {
    const { name, size, sha256, id } = descriptor;
    const { bytes } = read(id);
    assert.deepEqual(result.files[i], { name, size, sha256, bytes });
    result.files[i].bytes.fill(0);
    assert.equal(hash(bytes), sha256);
  }
  assert.deepEqual(entry, before);
});

test('Übernahme ist offline auch bei noch ausstehender SAFE-Suche möglich', () => {
  const { entry, read } = example({ to: 'Behörde Test', toCourtCode: '', toSafeId: '', otherRef: 'unbekannt' });
  assert.equal(preparePackage(entry, read).toSafeId, '');
});

test('Entwürfe, Eingänge und Änderungen an Identität oder Adressierung sind gesperrt', () => {
  const { entry, read } = example();
  for (const kind of ['draft', 'inbox', '']) {
    let count = 0;
    rejected(() => preparePackage({ ...entry, kind }, () => count++));
    assert.equal(count, 0);
  }
  for (const change of [
    { messageId: randomUUID() }, { version: '2' }, { replyTo: randomUUID() },
    { from: 'Vertraulich' }, { toCourtCode: 'B1204' }, { to: 'Vertraulich' },
    { toSafeId: 'DE.Test.Fremd' }, { fromSafeId: entry.toSafeId }, { fromSafeId: 'test@example.org' },
    { subjectArea: '058' }, { priority: '' }, { confidentialReason: '' },
    { documentClasses: ['001', '001'] }, { otherRef: 'XY' }
  ]) rejected(() => preparePackage({ ...entry, ...change }, read));
});

test('Zusätzliche, doppelte, umsortierte, umbenannte oder fehlende Anlagen werden abgewiesen', () => {
  const { entry, main, other, xml, add, read } = example();
  const extra = add('Fremd.pdf', read(main.id).bytes);
  for (const files of [
    [main, other], [xml], [main, xml], [main, other, extra, xml],
    [main, extra, xml], [other, main, xml], [main, other, xml, xml],
    [main, { ...other, id: main.id }, xml], [main, { ...other, name: 'SCHREIBEN.PDF' }, xml],
    [main, { ...other, receipt: true }, xml], [main, { ...other, original: true }, xml]
  ]) rejected(() => preparePackage({ ...entry, files }, read));
  const alternative = add(xml.name, Buffer.from(read(xml.id).bytes.toString().replace('Anlage.pdf', 'Fremd.pdf')));
  const accessed = [];
  rejected(() => preparePackage({ ...entry, files: [main, other, alternative] }, id => {
    accessed.push(id);
    return read(id);
  }));
  assert.deepEqual(accessed, [alternative.id]);
});

test('Dateileser muss passende Kennung, Länge und Byteprüfsumme liefern', () => {
  const { entry, main, xml, read, add } = example();
  for (const f of [main, xml]) {
    const original = read(f.id);
    for (const forged of [
      undefined, { ...original, id: randomUUID() }, { ...original, receipt: true },
      { ...original, bytes: Buffer.alloc(f.size) }, { ...original, name: 'Fremd.pdf' },
      { ...original, size: 0 }, { ...original, sha256: 'unbekannt' }
    ]) rejected(() => preparePackage(entry, id => id === f.id ? forged : read(id)));
  }
  rejected(() => preparePackage(entry, () => { throw Error('Vertraulich'); }));
  const files = entry.files.slice();
  files[0] = add(main.name, Buffer.from('Vertraulich'));
  rejected(() => preparePackage({ ...entry, files }, read));
  files[0] = main;
  files[2] = add(xml.name, Buffer.from('<fehler/>'));
  rejected(() => preparePackage({ ...entry, files }, read));
});
