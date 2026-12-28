'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zipSync, unzipSync, Zip, ZipDeflate } = require('fflate');
const { pack, unpack, zipChunks } = require('../src/modules/ebo/bundle');

const file = (name, data = 'Test') => ({ name, bytes: Buffer.from(data) });
const zip = entries => file('Eingang.ZIP', zipSync(entries));
const xml = file('xjustiz_nachricht.xml', '<test/>');
const pdf = file('Schriftsatz.pdf', '%PDF-1.7');
const html = file('Prüfprotokoll.html', '<script>throw 1</script>');
const invalid = { status: 400, code: 'EBO_BUNDLE_INVALID' };
const limit = { status: 413, code: 'EBO_BUNDLE_LIMIT' };

function eml(files) {
  const parts = ['MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="test"', '',
    '--test', 'Content-Type: text/html', '', '<p>Begleittext</p>'];
  for (const { name, bytes } of files) {
    parts.push('--test', 'Content-Type: ' + (name.endsWith('.html') ? 'text/html' : 'application/octet-stream'),
      'Content-Disposition: attachment; filename="' + name + '"',
      'Content-Transfer-Encoding: base64', '', bytes.toString('base64'));
  }
  parts.push('--test--', '');
  return file('Nachricht.eml', parts.join('\r\n'));
}

test('Übergabe-ZIP ist unabhängig lesbar und enthält die unveränderten Dateien', async () => {
  const bytes = pack([xml, pdf, html]);
  const other = unzipSync(bytes);
  assert.deepEqual(Object.keys(other), [xml.name, pdf.name, html.name]);
  for (const f of [xml, pdf, html]) assert.deepEqual(Buffer.from(other[f.name]), f.bytes);
  const source = file('Paket.zip', bytes);
  assert.deepEqual(await unpack([source]), [xml, pdf, html, { ...source, original: true }]);
});

test('Deflate, Verzeichnisse, UTF-8 und Nachweise bleiben verlustfrei, es gibt keine Rekursion', async () => {
  const inner = file('Weiter.zip', pack([pdf]));
  const source = zip({ Export: { [xml.name]: xml.bytes, [html.name]: html.bytes, [inner.name]: inner.bytes } });
  assert.deepEqual(await unpack([source]), [xml, html, inner, { ...source, original: true }]);
  assert.deepEqual(await unpack([source, pdf]), [source, pdf]);
  assert.deepEqual(await unpack([{ ...pdf, original: true }]), [pdf]);
});

test('Ein beim Schreiben gestreamtes ZIP mit Data Descriptor wird geprüft', async () => {
  const chunks = [];
  const writer = new Zip((error, chunk) => {
    assert.ifError(error);
    chunks.push(chunk);
  });
  const part = new ZipDeflate(xml.name);
  writer.add(part);
  part.push(xml.bytes, true);
  writer.end();
  const source = file('Gericht.zip', Buffer.concat(chunks));
  assert.deepEqual(await unpack([source]), [xml, { ...source, original: true }]);
  source.bytes[source.bytes.indexOf('PK\x07\x08') + 4] ^= 1;
  await assert.rejects(unpack([source]), invalid);
});

test('EML liefert nur Anlagen und Original, auch für HTML und eingebettete Archive', async () => {
  const protocol = file('Nachweis.html', html.bytes);
  const inner = file('Anlagen.zip', pack([pdf]));
  const source = eml([{ ...xml, name: 'Unterordner/' + xml.name }, protocol, inner]);
  assert.deepEqual(await unpack([source]), [xml, protocol, inner, { ...source, original: true }]);
  await assert.rejects(unpack([eml([xml, xml])]), invalid);
  await assert.rejects(unpack([eml([file('../test.xml')])]), invalid);
  await assert.rejects(unpack([eml([])]), invalid);
  await assert.rejects(unpack([file('kaputt.eml')]), invalid);
});

test('Kein Traversal, Namenskonflikt oder durchgereichter Parserfehler', async () => {
  for (const name of ['../Privat.pdf', '/Privat.pdf', 'a/../Privat.pdf', 'C:\\Privat.pdf',
    'a\\..\\Privat.pdf', 'Privat\r\n.pdf', 'Privat\0.pdf', 'Privat\u202e.pdf']) {
    assert.throws(() => pack([file(name)]), invalid);
    await assert.rejects(unpack([zip({ [name]: pdf.bytes })]), error => {
      assert.equal(error.code, invalid.code);
      assert.doesNotMatch(error.message, /Privat/);
      return true;
    });
  }
  await assert.rejects(unpack([zip({ 'a/Brief.pdf': pdf.bytes, 'b/BRIEF.pdf': pdf.bytes })]), invalid);
  await assert.rejects(unpack([zip({ 'eingang.zip': pdf.bytes })]), invalid);
  assert.throws(() => pack([file('Prüfung.xml'), file('Pru\u0308fung.xml')]), invalid);
  await assert.rejects(unpack([file('Privat.zip', 'fehlerhaft')]), invalid);
});

test('Abbruch bei CRC-Fehler, falscher Größe, Verschlüsselung, Link oder abgeschnittenem ZIP', async () => {
  const bytes = zip({ [pdf.name]: pdf.bytes }).bytes;
  const central = bytes.readUInt32LE(bytes.length - 6);
  for (const corrupt of [
    b => { b[14] ^= 1; b[central + 16] ^= 1; },
    b => { b.writeUInt32LE(1, 22); b.writeUInt32LE(1, central + 24); },
    b => { b[6] |= 1; b[central + 8] |= 1; },
    b => { b[central + 41] = 0xa0; },
    b => { b[30] ^= 1; }
  ]) {
    const copy = Buffer.from(bytes);
    corrupt(copy);
    await assert.rejects(unpack([file('Test.zip', copy)]), invalid);
  }
  await assert.rejects(unpack([file('Test.zip', bytes.subarray(0, -1))]), invalid);
});


const { budget } = require('../src/modules/ebo/limits');
const { TYPE, readUpload } = require('../src/modules/ebo/upload');
const { Readable } = require('node:stream');

test('Genau 1.000 Anlagen einschließlich XJustiz, Archiv und EML jeweils zusätzlich', async () => {
  const files = [xml, ...Array.from({ length: 999 }, (_, i) => file(i + '.pdf'))];
  const more = [...files, pdf];
  assert.deepEqual(await unpack(files), files);
  await assert.rejects(unpack(more), limit);
  assert.throws(() => pack(more), limit);
  for (const original of [file('Test.zip', pack(files)), eml(files)]) {
    const result = await unpack([original]);
    assert.deepEqual(result.slice(0, -1), files);
    assert.deepEqual(result.at(-1), { ...original, original: true });
  }
  const externalZip = zip(Object.fromEntries(more.map(f => [f.name, f.bytes])));
  await assert.rejects(unpack([externalZip]), limit);
  await assert.rejects(unpack([eml(more)]), limit);
});

test('Dezimale 200 MB sind zulässig, ein Byte mehr einschließlich XML überschreitet die Grenze', async () => {
  assert.deepEqual(budget, { maxFiles: 1000, maxBytes: 200_000_000, maxOriginalBytes: 300_000_000 });
  // Unveränderliche Testdaten teilen sich einen Puffer. Der eigenständige
  // Lasttest qa-ebo-limits.cjs überträgt das volle Volumen per HTTP.
  const block = Buffer.alloc(200_000, 65);
  const files = Array.from({ length: 999 }, (_, i) => ({ name: i + '.pdf', bytes: block }));
  const exact = [...files, { name: xml.name, bytes: block }];
  const exceeded = [...files, { name: xml.name, bytes: Buffer.alloc(200_001) }];
  assert.equal((await unpack(exact)).length, 1000);
  await assert.rejects(unpack(exceeded), limit);
  function zipSize(entries) {
    let n = 0;
    for (const bytes of zipChunks(entries)) n += bytes.length;
    return n;
  }
  assert.ok(zipSize(exact) > 200_000_000);
  assert.throws(() => zipSize(exceeded), limit);
});

test('Bei ZIP zählt der entpackte Inhalt, Dekompression stoppt auch bei zu kleinen Größenfeldern', async () => {
  const compressed = zip({ 'a.pdf': Buffer.alloc(65536) });
  const central = compressed.bytes.readUInt32LE(compressed.bytes.length - 6);
  for (const [size, expected] of [[200_000_001, limit], [8, invalid]]) {
    compressed.bytes.writeUInt32LE(size, 22);
    compressed.bytes.writeUInt32LE(size, central + 24);
    await assert.rejects(unpack([compressed]), expected);
  }
});

test('Binär-Upload trennt Einzelarchiv und Anlagen schon anhand der Größenangaben', async () => {
  assert.equal(TYPE, 'application/vnd.betreuungsbuero.ebo');
  async function checkHeader(files, importing, expected) {
    const header = Buffer.from(JSON.stringify({ files }));
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32BE(header.length);
    const length = 4 + header.length + files.reduce((total, f) => total + f.size, 0);
    // Absichtlich keine Nutzdaten. Überschreitungen müssen bereits beim
    // Einlesen des Headers und vor einer Speicherreservierung auffallen.
    const request = Readable.from([prefix.subarray(0, 1), prefix.subarray(1), header]);
    request.get = key => key === 'Content-Length' ? String(length) : undefined;
    await assert.rejects(readUpload(request, importing), {status: expected});
  }
  for (const name of ['Export.ZIP', 'Export.eMl']) {
    await checkHeader([{name, size: 300_000_001}], true, 413);
    await checkHeader([{name, size: 200_000_001}], false, 413);
    await checkHeader([{name, size: 200_000_000}, {name: xml.name, size: 1}], true, 413);
  }
  await checkHeader([{name: pdf.name, size: 200_000_001}], true, 413);
});
