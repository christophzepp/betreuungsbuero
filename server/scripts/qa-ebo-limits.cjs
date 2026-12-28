'use strict';

// Getrennter Lasttest mit echten Binärübertragungen und eigener SQLite-Datei.
// Im Projektstamm ausführen mit node server/scripts/qa-ebo-limits.cjs
// Für ZIP-Rückimport, Datenbank und WAL ca. 2 GB temporären Platz vorsehen.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { zipSync } = require('fflate');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const express = require('express');

const total = 200_000_000;
const maxFiles = 1000;
const maxOriginal = 300_000_000;
const started = performance.now();
const testToken = randomBytes(32).toString('hex');

function progress(label) {
  const peak = Math.round(process.resourceUsage().maxRSS / 1024);
  console.log(label + ' · ' + ((performance.now() - started) / 1000).toFixed(1) + ' s · max. RSS ' + peak + ' MiB');
}

function isolate(root) {
  Object.assign(process.env, {
    RUNTIME_ROOT: root, DB_PATH: path.join(root, 'test.sqlite3'), DEMO_PACKAGE_BUILD: '0',
    DATA_DIR: path.join(root, 'data'), DOCUMENTS_DATA_ROOT: path.join(root, 'documents'),
    RUNTIME_SECRETS_DIR: path.join(root, 'secrets'), TOTAL_BACKUP_DESTINATION: path.join(root, 'backups'),
    DOCUMENT_RECOVERY_KEY_FILE: path.join(root, 'secrets', 'recovery'),
    ENCRYPTION_KEY: randomBytes(32).toString('hex'), SESSION_SECRET: randomBytes(32).toString('hex')
  });
}

function testApp(db) {
  const auth = require('../src/middleware/authentication');
  const audit = require('../src/middleware/audit');
  db.prepare('INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,?,?,1,1,1)')
    .run('testkonto', 'x');
  const app = express();
  app.use((req, res, next) => {
    if (req.get('X-Test-Token') !== testToken) return res.sendStatus(403);
    req.session = {userId: 1, isAdmin: true, mode: 'online', canSendMail: true};
    next();
  });
  app.use('/api', express.json(), auth.requireOnlineMode, audit.verarbeitungsLog());
  app.use('/api/ebo', require('../src/modules/ebo/routes'));
  return app;
}

// Einseitige synthetische PDF mit variabler Zahl von Leerzeichen vor xref.
// xref und die Länge des Streams beziehen sich auf die tatsächlichen Positionen.
function pdf(size) {
  let text = '%PDF-1.7\n';
  const offsets = [];
  function object(value) {
    offsets.push(text.length);
    text += offsets.length + ' 0 obj\n' + value + '\nendobj\n';
  }
  object('<< /Type /Catalog /Pages 2 0 R >>');
  object('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources <<>> /Contents 4 0 R >>');
  object('<< /Length 4 >>\nstream\nq Q\n\nendstream');
  const trailer = '\n%%EOF\n';
  const xref = 'xref\n0 5\n0000000000 65535 f \n' +
    offsets.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n';
  // Leerraum vor der Tabelle verschiebt nur den startxref-Zeiger.
  const table = size - xref.length - trailer.length - 10;
  assert.ok(table > text.length);
  return Buffer.from(text.padEnd(table) + xref + String(table).padStart(10, '0') + trailer);
}

function header(fields, files) {
  const json = Buffer.from(JSON.stringify({ ...fields, files }));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(json.length);
  return Buffer.concat([prefix, json]);
}

// Gültige ZIP-Datei mit 1.000 Anlagen und 200 MB Inhalt. Die erlaubten
// Zusatzfelder in lokalem Header und Verzeichnis füllen die Hülle auf 300 MB.
function originalZip() {
  const block = pdf(200_000);
  const files = Array.from({length:maxFiles}, (_,i) => String(i).padStart(4,'0') + '.pdf');
  files[0] = 'xjustiz_nachricht.xml';
  const overhead = files.reduce((n, name) => n + 30 + 46 + 2 * (name.length + 4), 22);
  const fill = (maxOriginal - total - overhead) / 2;
  const extra = Buffer.alloc(Math.ceil(fill / maxFiles));
  const records = files.map((name,i) => {
    const n = Math.floor(fill / maxFiles) + Number(i < fill % maxFiles);
    const bytes = i ? block : Buffer.from('<test/>'.padEnd(block.length));
    return [name, [bytes, {level:0, extra:{0xCAFE:extra.subarray(0,n)}}]];
  });
  const result = zipSync(Object.fromEntries(records));
  assert.equal(result.length, maxOriginal);
  return Buffer.from(result.buffer, result.byteOffset, result.byteLength);
}

function originalEml() {
  const bytes = Buffer.alloc(maxOriginal, Buffer.from('a'.repeat(996) + '\r\n'));
  // Der MIME-Epilog zählt zum Original, aber nicht zur einzigen Anlage.
  bytes.write(['MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="test"', '',
    '--test', 'Content-Type: application/octet-stream', 'Content-Disposition: attachment; filename="Anlage.pdf"',
    'Content-Transfer-Encoding: base64', '', 'VGVzdA==', '--test--', ''].join('\r\n'));
  return bytes;
}

async function wrapper(name, bytes) {
  const { readUpload } = require('../src/modules/ebo/upload');
  const { unpack } = require('../src/modules/ebo/bundle');
  const prefix = header({}, [{name, size: maxOriginal}]);
  function* chunks() {
    yield prefix;
    for (let i = 0; i < bytes.length; i += 131072) yield bytes.subarray(i, i + 131072);
  }
  const req = Readable.from(chunks());
  req.get = key => key === 'Content-Length' ? String(prefix.length + maxOriginal) : undefined;
  const {files} = await readUpload(req, true);
  assert.ok(files[0].bytes.equals(bytes));
  const unpacked = await unpack(files);
  assert.ok(unpacked.at(-1).original);
  assert.equal(unpacked.at(-1).bytes.length, maxOriginal);
  const entries = unpacked.slice(0,-1);
  const archive = name.endsWith('.zip');
  assert.equal(entries.length, archive ? maxFiles : 1);
  assert.equal(entries.reduce((n,f) => n + f.bytes.length,0), archive ? total : 4);
  progress(name + ' · 300.000.000 Bytes über den Binärleser, entpackt und Original separat');
}

async function exercise(origin, db, root) {
  const { TYPE } = require('../src/modules/ebo/upload');
  const { prepare, hash } = require('../src/modules/ebo/exchange');
  const { numberAttachments } = require('../src/modules/ebo/xjustiz');
  const headers = { 'X-Ebo-User': '1', 'X-Test-Token':testToken };
  const request = async (route, options, expected = 200) => {
    const res = await fetch(origin + route, { ...options, redirect: 'error' });
    const data = await res.json();
    assert.equal(res.status, expected, route + ' HTTP ' + res.status + ' ' + (data.error || ''));
    return data;
  };
  function json(method, route, fields, status) {
    return request(route, { method, headers: {...headers, 'Content-Type': 'application/json'},
      body: JSON.stringify(fields) }, status);
  }
  function upload(route, fields, files, stream, status) {
    const prefix = header(fields, files);
    const length = files.reduce((n, file) => n + file.size, prefix.length);
    async function* body() { yield prefix; yield* stream; }
    return request(route, {method: 'POST', headers: {...headers, 'Content-Type': TYPE,
      'Content-Length': String(length)}, body: body(), duplex: 'half'}, status);
  }

  const { budget } = await request('/', {headers});
  assert.deepEqual(budget, {maxBytes: total, maxFiles, maxOriginalBytes: maxOriginal});
  const { profile } = await json('PUT', '/profile', {revision:'', from:'Teststelle', fromSafeId:''});
  const draft = {to:'Testempfang', otherRef:'neu', subject:'Grenztest'};
  const count = () => db.prepare('SELECT count(*) n FROM ebo_files').get().n;
  const makeDraft = (files, status) => upload('/drafts', draft,
    files.map(({name, bytes}) => ({name, size:bytes.length})), files.map(f => f.bytes), status);
  const tiny = pdf(1024);
  const list = Array.from({length:maxFiles}, (_,i) => ({name: 'Test' + i + '.pdf', bytes:tiny}));
  await makeDraft(list, 413); // 1000 PDF plus die noch zu erzeugende XML-Datei
  assert.equal(count(), 0);
  progress('1.001 Anlagen einschließlich XML vor dem Speichern abgewiesen');

  // Zeit und UUID variieren, haben aber konstante Feldlängen. Dieselben
  // Dateinamen und Metadaten wie im späteren Entwurf bestimmen das XML-Budget.
  const docs = list.slice(0, -1);
  const names = numberAttachments(docs.map(f => f.name));
  const xmlSize = prepare({...draft, files:names.map(name => ({name,size:tiny.length}))}, profile).file.bytes.length;
  const available = total - xmlSize;
  const size = Math.floor(available / docs.length);
  const pdfs = [pdf(size), pdf(size + 1), pdf(size + 2)];
  const digests = new Map(pdfs.map(bytes => [bytes, hash(bytes)]));
  const create = extra => docs.map(({name}, i) => ({
    name, bytes: pdfs[Number(i < available % docs.length) + Number(extra && i === 0)]
  }));
  function release(message, status) {
    return json('POST', '/messages/' + message.id + '/prepare',
      {revision: message.revision, profileRevision: profile.revision, confirm:true}, status);
  }

  const {message:over} = await makeDraft(create(true), 200);
  assert.equal(over.files.reduce((n,f) => n + f.size, xmlSize), total + 1);
  await release(over, 413);
  const unchanged = (await request('/messages/' + over.id, {headers})).message;
  assert.equal(unchanged.kind, 'draft');
  assert.equal(unchanged.revision, over.revision);
  assert.equal(count(), maxFiles - 1);
  await json('DELETE', '/drafts/' + over.id, {revision:over.revision});
  assert.equal(count(), 0);
  progress('200.000.001 Bytes einschließlich XML abgewiesen, Entwurf unverändert');

  const files = create(false);
  const {message} = await makeDraft(files, 200);
  const {message:ready} = await release(message, 200);
  assert.equal(ready.kind, 'prepared');
  assert.equal(ready.files.length, maxFiles);
  assert.equal(ready.files.at(-1).name,'xjustiz_nachricht.xml');
  assert.equal(ready.files.at(-1).size, xmlSize);
  assert.equal(ready.files.reduce((n,f) => n + f.size, 0), total);
  files.forEach(({bytes}, i) => {
    assert.equal(ready.files[i].sha256, digests.get(bytes));
    assert.equal(ready.files[i].name, names[i]);
  });
  const route = '/messages/' + ready.id;
  const check = await json('POST', route + '/preflight', {revision:ready.revision});
  assert.equal(check.bytes, total);
  assert.equal(check.pdfs, maxFiles - 1);
  progress('1.000 Anlagen mit 200.000.000 Bytes vorbereitet und geprüft, XML ' + xmlSize + ' Bytes');

  const output = path.join(root, 'Test.zip');
  const res = await fetch(origin + route + '/package', {headers,redirect:'error'});
  assert.equal(res.status, 200);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(output, {flags:'wx'}));
  const zipSize = fs.statSync(output).size;
  assert.ok(zipSize > total && zipSize < maxOriginal);
  progress('ZIP als Stream empfangen, ' + zipSize + ' Bytes');

  const {message:inbox} = await upload('/import', {}, [{name:'Test.zip', size:zipSize}], fs.createReadStream(output), 200);
  assert.equal(inbox.kind, 'inbox');
  assert.equal(inbox.files.length, maxFiles + 1);
  assert.ok(inbox.files.at(-1).original);
  assert.equal(inbox.files.at(-1).size, zipSize);
  for (const [i, f] of ready.files.entries()) {
    assert.equal(inbox.files[i].name, f.name);
    assert.equal(inbox.files[i].sha256, f.sha256);
    assert.equal(inbox.files[i].size, f.size);
  }
  progress('ZIP erneut importiert, 1.000 Dateihashes identisch, Original separat');
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-ebo-limits-'));
  let server, db;
  try {
    isolate(root);
    db = require('../src/database');
    assert.equal(db.name, path.join(root, 'test.sqlite3'));
    const app = testApp(db);
    await new Promise((resolve,reject) => {
      server = app.listen(0, '127.0.0.1', resolve).once('error', reject);
    });
    await exercise('http://127.0.0.1:' + server.address().port + '/api/ebo', db, root);
    await wrapper('Test.eml', originalEml());
    await wrapper('Test.zip', originalZip());
    const { unpack } = require('../src/modules/ebo/bundle');
    const over = Buffer.alloc(maxOriginal + 1);
    for (const name of ['Test.eml', 'Test.zip']) {
      await assert.rejects(unpack([{name, bytes:over}]), {status:413, code:'EBO_BUNDLE_LIMIT'});
    }
    progress('Originale mit 300.000.001 Bytes vor der Inhaltserkennung abgewiesen');
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    if (db) db.close();
    fs.rmSync(root, {recursive:true, force:true});
  }
  progress('Alle Grenztests bestanden und Testverzeichnis entfernt');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
