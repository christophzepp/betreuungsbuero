'use strict';

const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const express = require('express');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-ebo-'));
Object.assign(process.env, {
  RUNTIME_ROOT: root, DB_PATH: path.join(root, 'test.sqlite3'), DEMO_PACKAGE_BUILD: '0',
  DOCUMENTS_DATA_ROOT: path.join(root, 'documents'), ENCRYPTION_KEY: randomBytes(32).toString('hex')
});
const db = require('../src/database');
const auth = require('../src/middleware/authentication');
const audit = require('../src/middleware/audit');
const { pack, unpack } = require('../src/modules/ebo/bundle');
const { buildXJustiz, parseXJustiz } = require('../src/modules/ebo/xjustiz');
const demo = require('../src/modules/demo/data-identities').DEMO_CASES[0].id;
let pdf;
const upload = (name, bytes) => ({ name, base64: bytes.toString('base64') });
const draft = { subject: 'Vertraulicher Antrag', caseId: 'mine', to: 'Amtsgericht Bonn',
  toCourtCode: 'R3201', otherRef: 'neu' };
const sender = { revision: '', from: 'Testbüro', fromSafeId: '' };
const rights = { menuEmail: true, viewCases: true, editCases: true, sendMail: true,
  viewDocuments: true, editDocuments: true };
function permissions(changes = {}) {
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2')
    .run(JSON.stringify({ online: { ...rights, ...changes }, local: rights }));
}
let server, origin;

before(async () => {
  const document=await require('pdf-lib').PDFDocument.create();
  document.addPage().drawText('Vertraulicher Testinhalt');
  pdf=Buffer.from(await document.save());
  draft.files=[upload('Antrag Test.pdf',pdf)];
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)");
  for (const [id, owner] of [['mine', 2], ['theirs', 1], ['shared', 1], ['archive', 2], [demo, 2]]) {
    db.prepare('INSERT INTO cases(id,label,owner_user_id,archived) VALUES(?,?,?,?)')
      .run(id, 'Test ' + id, owner, Number(id === 'archive'));
  }
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'read')");
  const app = express();
  app.use(express.json(), (req, res, next) => {
    const userId = Number(req.get('test-actor'));
    // Nach Rechteentzug dürfen alte Sitzungsflags keine Freigabe erteilen.
    if (userId) req.session = { userId, isAdmin: userId === 1, mode: req.get('test-mode'),
      canSendMail: true, canViewCases: true, canEditCases: true, canViewDocuments: true, canEditDocuments: true };
    next();
  });
  app.use('/api', auth.requireOnlineMode, audit.verarbeitungsLog());
  app.use('/api/ebo', require('../src/modules/ebo/routes'));
  await new Promise((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', resolve).once('error', reject);
  });
  origin = 'http://127.0.0.1:' + server.address().port + '/api/ebo';
});
beforeEach(() => {
  db.exec("DELETE FROM ebo_messages; DELETE FROM ebo_profiles; DELETE FROM audit_log; UPDATE cases SET owner_user_id=2 WHERE id='mine'");
  permissions();
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  db.close();
  fs.rmSync(root, { recursive: true, force: true });
});

async function call(method, route, body, { actor = 2, mode = 'online', header = actor, status, binary } = {}) {
  const headers = { 'test-actor': String(actor), 'test-mode': mode, 'Content-Type': 'application/json' };
  if (header != null) headers['X-Ebo-User'] = String(header);
  const res = await fetch(origin + route, { method, headers, body: JSON.stringify(body) });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (status) {
    assert.equal(res.status, status, method + ' ' + route);
    return;
  }
  assert.ok(res.ok, method + ' ' + route + ' ' + res.status + ' ' + bytes.toString().slice(0, 180));
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  if (binary) {
    assert.match(res.headers.get('content-disposition') || '', /^attachment/i);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.match(res.headers.get('content-security-policy') || '', /sandbox/);
    return bytes;
  }
  return bytes.length ? JSON.parse(bytes) : {};
}

function incoming(id = randomUUID()) {
  const xml = buildXJustiz({ messageId: id, createdAt: '2026-12-01T10:00:00Z',
    from: 'Gericht Teststadt', to: sender.from, subject: 'Anfrage', files: ['Brief.pdf'] });
  const files = [{ name: 'xjustiz_nachricht.xml', bytes: Buffer.from(xml) },
    { name: 'Brief.pdf', bytes: pdf }, { name: 'Nachweis.html', bytes: Buffer.from('<script>1</script>') }];
  const bytes = pack(files);
  return { bytes, files, body: { files: [upload('Export.zip', bytes)] } };
}

test('Nur eine passende Online-Sitzung mit aktueller Menüfreigabe erreicht das Postfach', async () => {
  await call('GET', '/', undefined, { actor: 0, status: 401 });
  for (const options of [{ mode: 'local' }, { header: null }, { header: 1 }]) {
    await call('GET', '/', undefined, { ...options, status: 403 });
  }
  permissions({ menuEmail: false });
  await call('GET', '/', undefined, { status: 403 });
  await call('POST', '/drafts', draft, { status: 403 });
  permissions({ viewAllCases: true });
  for (const caseId of ['theirs', 'shared', demo, 'archive', 'missing']) {
    await call('POST', '/drafts', { ...draft, caseId }, { status: 403 });
  }
  assert.deepEqual((await call('GET', '/')).messages, []);
});

test('Ungültige Adresse, Gerichtszuordnung, PDF und Import werden ohne Teilstand abgewiesen', async () => {
  await call('PUT', '/profile', { ...sender, fromSafeId: 'post@example.org' }, { status: 400 });
  for (const change of [
    { to: 'Amtsgericht Teststadt' },
    { toSafeId: 'post@example.org' },
    { priority:'000' }, { documentClasses:['999'] }, { documentClasses:[] },
    { files: [upload('Antrag.pdf', Buffer.from('<html>'))] },
    { files: [upload('Antrag Test.pdf', pdf), upload('Antrag_Test.pdf', pdf)] }
  ]) await call('POST', '/drafts', { ...draft, ...change }, { status: 400 });
  await call('POST', '/import', { files: [upload('Test.zip', pdf)] }, { status: 400 });
  await call('POST', '/import', { files: [upload('xjustiz_nachricht.xml', Buffer.from('<test/>'))] }, { status: 422 });
  assert.deepEqual((await call('GET', '/')).messages, []);
  assert.equal(db.prepare('SELECT count(*) n FROM ebo_files').get().n, 0);
});

test('Entwürfe sind persönlich, revisionsgebunden und nach Entzug des Fallrechts nicht abrufbar', async () => {
  await call('PUT', '/profile', sender);
  await call('PUT', '/profile', sender, { status: 409 });
  const { message } = await call('POST', '/drafts', draft);
  assert.equal(message.kind, 'draft');
  const file = message.files[0];
  assert.equal(file.name, 'Antrag_Test.pdf');
  const route = '/messages/' + message.id;
  const other = await call('GET', '/', undefined, { actor: 1 });
  assert.deepEqual(other.messages, []);
  assert.equal(other.profile.from, '');
  for (const suffix of ['', '/files/' + file.id]) {
    await call('GET', route + suffix, undefined, { actor: 1, status: 404 });
  }
  const update = { ...draft, files: [], keep: [file.id], revision: message.revision, subject: 'Nachtrag' };
  const endpoint = '/drafts/' + message.id;
  const { message: changed } = await call('PUT', endpoint, update);
  assert.notEqual(changed.revision, message.revision);
  assert.equal(changed.files[0].id, file.id);
  await call('PUT', endpoint, update, { status: 409 });
  await call('DELETE', endpoint, { revision: message.revision }, { status: 409 });
  db.exec("UPDATE cases SET owner_user_id=1 WHERE id='mine'");
  assert.deepEqual((await call('GET', '/')).messages, []);
  await call('GET', route + '/files/' + file.id, undefined, { status: 404 });
  db.exec("UPDATE cases SET owner_user_id=2 WHERE id='mine'");
  await call('DELETE', endpoint, { revision: changed.revision });
  await call('GET', route, undefined, { status: 404 });
  assert.equal(db.prepare('SELECT count(*) n FROM ebo_files WHERE message_id=?').get(message.id).n, 0);
});

test('Freigabe bindet Profil und Entwurf. Nachweise verändern das Übergabepaket nicht', async () => {
  const { profile } = await call('PUT', '/profile', sender);
  const { message } = await call('POST', '/drafts', {...draft,priority:'001',confidentialReason:'Personalsache',documentClasses:['003']});
  const route = '/messages/' + message.id;
  const release = { revision: message.revision, profileRevision: profile.revision, confirm: true };
  const access=await call('GET','/');
  assert.equal(access.canSend,false);
  assert.equal(access.canPrepare,true);
  permissions({ sendMail: false });
  assert.equal((await call('GET', '/')).canPrepare, false);
  await call('POST', route + '/prepare', release, { status: 403 });
  permissions();
  await call('POST', route + '/prepare', { ...release, profileRevision: '' }, { status: 409 });
  await call('POST', route + '/prepare', { ...release, confirm: false }, { status: 400 });
  await call('GET', route + '/package', undefined, { status: 409 });
  const { message: ready } = await call('POST', route + '/prepare', release);
  assert.equal(ready.kind, 'prepared');
  await call('POST', route + '/prepare', release, { status: 409 });
  await call('DELETE', '/drafts/' + ready.id, { revision: ready.revision }, { status: 409 });
  await call('GET', route + '/package', undefined, { actor: 1, status: 404 });
  const bytes = await call('GET', route + '/package', undefined, { binary: true });
  const files = await unpack([{ name: 'Paket.zip', bytes }]);
  const meta = parseXJustiz(files.find(f => f.name === 'xjustiz_nachricht.xml').bytes);
  assert.equal(meta.messageId, ready.messageId);
  assert.equal(meta.priority,'001');
  assert.equal(meta.confidentialReason,'Personalsache');
  assert.deepEqual(meta.documentClasses,['003']);
  assert.deepEqual(meta.files, ['Antrag_Test.pdf']);
  assert.deepEqual(files.find(f => f.name === meta.files[0]).bytes, pdf);
  const { message: result } = await call('POST', route + '/receipts', {
    revision: ready.revision, files: [upload('Beleg.pdf', pdf)]
  });
  assert.equal(result.kind, 'prepared');
  assert.equal(result.files.filter(f => f.receipt).length, 1);
  assert.deepEqual(await call('GET', route + '/package', undefined, { binary: true }), bytes);
  for (const table of ['ebo_profiles', 'ebo_messages', 'ebo_files']) {
    for (const { payload } of db.prepare('SELECT payload FROM ' + table).all()) {
      assert.ok(Buffer.isBuffer(payload));
      assert.ok(!payload.includes(pdf) && !payload.includes(sender.from) && !payload.includes(draft.subject));
    }
  }
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM audit_log').all()), /Vertraulicher Antrag|Antrag_Test|Testbüro/);
});

test('Übergabeprüfung liest nur den eigenen freigegebenen Stand und übergibt keine Inhalte', async () => {
  const { profile } = await call('PUT', '/profile', sender);
  const { message } = await call('POST', '/drafts', draft);
  const route = '/messages/' + message.id;
  const check = (revision, options) => call('POST', route + '/preflight', {revision}, options);
  await check(message.revision, {status:409});
  const { message: ready } = await call('POST', route + '/prepare', {
    revision: message.revision, profileRevision: profile.revision, confirm: true
  });
  await check(undefined, {status:409});
  await check(message.revision, {status:409});
  await check(ready.revision, {actor:1, status:404});
  await check(ready.revision, {header:null, status:403});
  for (const right of ['sendMail','editCases']) {
    permissions({[right]: false});
    await check(ready.revision, {status:403});
  }
  permissions();
  const report = {transport:'offline', version:ready.version, pdfs:1,
    bytes:ready.files.reduce((sum,f)=>sum+f.size,0), hasSenderId:false, hasRecipientId:false};
  assert.deepEqual(await check(ready.revision), report);
  assert.deepEqual((await call('GET', route)).message, ready);
  const {message:withReceipt} = await call('POST', route + '/receipts', {
    revision:ready.revision, files:[upload('Beleg.pdf', pdf)]
  });
  await check(ready.revision,{status:409});
  assert.deepEqual(await check(withReceipt.revision), report);
  const damage = db.prepare('UPDATE ebo_files SET payload=zeroblob(100) WHERE id=?');
  damage.run(withReceipt.files.find(f=>f.receipt).id);
  assert.deepEqual(await check(withReceipt.revision), report);
  damage.run(ready.files[0].id);
  await check(withReceipt.revision, {status:409});
  db.exec("UPDATE cases SET owner_user_id=1 WHERE id='mine'");
  await check(withReceipt.revision, {status:404});
});

test('SAFE-Karte bleibt privat, revisionsgebunden und kann lokal widerrufen werden', async () => {
  const {profile}=await call('PUT','/profile',sender);
  const values={name:sender.from,street:'Musterweg',houseNumber:'3',postalCode:'53111',city:'Bonn'};
  const save={revision:profile.revision,action:'save',...values};
  await call('PUT','/profile/safe',{...save,registered:true},{status:400});
  const saved=await call('PUT','/profile/safe',save);
  assert.equal(saved.safeStatus.state,'draft');
  await call('PUT','/profile/safe',save,{status:409});
  const consent={action:'consent',revision:saved.profile.revision,version:saved.safeStatus.version,confirm:true};
  const confirmed=await call('PUT','/profile/safe',consent);
  assert.equal(confirmed.safeStatus.state,'ready');
  assert.equal(confirmed.safeStatus.registered,false);
  assert.equal((await call('GET','/',undefined,{actor:1})).safeStatus.state,'empty');
  assert.ok(!db.prepare('SELECT payload FROM ebo_profiles').get().payload.includes('Musterweg'));
  const revised=await call('PUT','/profile',{...sender,revision:confirmed.profile.revision,fromSafeId:'DE.Test.NeueID'});
  assert.equal(revised.safeStatus.state,'draft');
  assert.deepEqual(revised.profile.safe.card,values);
  const removed=await call('PUT','/profile/safe',{action:'revoke',confirm:true,revision:revised.profile.revision});
  assert.equal(removed.profile.safe.card,undefined);
  assert.equal(removed.safeStatus.canSend,false);
  assert.equal(removed.safeStatus.state,'revoked');
});

test('A14 · Festgeschriebener Ausgang wird vor jeder simulierten Übergabe erneut mit dem Verzeichnis abgeglichen',async()=>{
  const {checkTestHandover}=require('../src/modules/ebo/handover');
  const {createTestDirectory}=require('../src/modules/ebo/safe-directory');
  const fromSafeId='DE.Test.Absender',toSafeId='DE.Test.Empfaenger';
  const {profile}=await call('PUT','/profile',{...sender,fromSafeId});
  const card={name:sender.from,street:'Musterweg',houseNumber:'3',postalCode:'53111',city:'Bonn'};
  const saved=await call('PUT','/profile/safe',{action:'save',revision:profile.revision,...card});
  const confirmed=await call('PUT','/profile/safe',{action:'consent',version:saved.safeStatus.version,
    confirm:true,revision:saved.profile.revision});
  const profileRevision=confirmed.profile.revision;
  const {message}=await call('POST','/drafts',{...draft,toSafeId});
  const route='/messages/'+message.id;
  const {message:prepared}=await call('POST',route+'/prepare',{revision:message.revision,profileRevision,confirm:true});
  const url='https://test.invalid/inbox';
  const certificate={trusted:true,revoked:false,validFrom:Date.now()-1e4,validUntil:Date.now()+1e5,fingerprint:'a'.repeat(64)};
  const row={registered:true,active:true,identified:true,revoked:false,certificate,intermediary:{url,certificate}};
  const from={...row,safeId:fromSafeId,roles:['egvp_ebo'],card};
  const to={...row,safeId:toSafeId,roles:['egvp_justiz'],card:{...card,name:draft.to},courtCode:draft.toCourtCode};
  const calls=[];
  let removePermission=false;
  const directory=createTestDirectory({senderId:fromSafeId,intermediaries:[url],read(request) {
    calls.push(request.safeId);
    if(removePermission && request.safeId===toSafeId)permissions({sendMail:false});
    return {request,complete:true,records:[from,to].filter(r=>r.safeId===request.safeId)};
  }});
  const req={session:{userId:2,mode:'online'},get:k=>k==='X-Ebo-User'?'2':''};
  const run=(changes={})=>checkTestHandover(req,{id:message.id,revision:prepared.revision,profileRevision,...changes},directory);
  assert.throws(()=>run({revision:message.revision}),{status:409});
  assert.throws(()=>run({profileRevision:profile.revision}),{status:409});
  assert.equal(calls.length,0);
  assert.deepEqual(run(),{mode:'test',matched:true,registered:false,canSend:false,sent:false,messageId:prepared.messageId});
  to.registered=false;
  assert.throws(()=>run(),{status:409});
  assert.deepEqual(calls,[fromSafeId,toSafeId,fromSafeId,toSafeId]);
  to.registered=true;
  removePermission=true;
  assert.throws(()=>run(),{status:403});
  permissions();
  from.registered=false;
  assert.throws(()=>run(),{status:409});
  assert.equal(calls.at(-1),fromSafeId);
  assert.deepEqual((await call('GET',route)).message,prepared);
});

test('Prüfbericht bindet Dokumente an die eigene Revision und trennt Signaturhinweise vom Transport',async()=>{
  const receipt=incoming();
  const {message}=await call('POST','/import',{files:[
    ...receipt.files.reverse().map(f=>upload(f.name,f.bytes)),upload('Brief.pdf.p7s',Buffer.from('unbestätigt')),
    upload('Unbekannt.p7s',pdf),upload('vhn.xml.p7s',pdf)]});
  const route='/messages/'+message.id+'/report',body={revision:message.revision};
  await call('POST',route,body,{actor:1,status:404});
  await call('POST',route,{revision:''},{status:409});
  const report=await call('POST',route,{...body,verified:true,creation:'2020-01-01',qesVerified:true});
  assert.equal(report.mode,'offline');
  assert.equal(report.creation,null);
  assert.equal(report.qesVerified,false);
  assert.equal(report.transportVerified,false);
  assert.deepEqual(report.documents.map(f=>f.name),['Brief.pdf','Nachweis.html']);
  assert.equal(report.documents[0].state,'structure');
  assert.equal(report.documents[0].detached,1);
  assert.equal(report.documents[0].pages,1);
  assert.equal(report.documents[1].referenced,false);
  assert.deepEqual(report.orphaned,['Unbekannt.p7s']);
  assert.equal(report.signedVhnPresent,true);
  assert.doesNotMatch(JSON.stringify(report),/Vertraulicher Testinhalt|base64|<script>/);
  const raw=await call('POST',route,{...body,download:true,demo:true,messageId:'FREMD'}, {binary:true});
  assert.match(raw.toString(),/Kein amtlicher Prüfvermerk/);
  assert.doesNotMatch(raw.toString(),/FREMD|<script>|OSCI-Testprotokoll/);
});

test('Mehrfachadressierung, Dateiaustausch und aktive PDF-Inhalte werden vor Festschreibung abgefangen',async()=>{
  const {profile}=await call('PUT','/profile',sender);
  for(const key of ['toSafeIds','recipients','cc','bcc'])
    await call('POST','/drafts',{...draft,[key]:['DE.Test.ZweitesZiel']},{status:400});
  const active=await require('pdf-lib').PDFDocument.create();
  active.addPage();active.addJavaScript('qa','void 0');
  for(const bytes of [Buffer.from('%PDF-1.7\n%%EOF'),Buffer.from(await active.save())]){
    const {message}=await call('POST','/drafts',{...draft,files:[upload('Test.pdf',bytes)]});
    const route='/messages/'+message.id;
    await call('POST',route+'/prepare',{revision:message.revision,profileRevision:profile.revision,confirm:true},{status:422});
    assert.equal((await call('GET',route)).message.kind,'draft');
  }
});

test('Zusätzliche TIFF-Datei und Signatur werden passend nummeriert und im Prüfbericht zugeordnet',async()=>{
  const {profile}=await call('PUT','/profile',sender);
  // Einzelpixel im klassischen TIFF mit einer Bildzeile und Daten ab Byte 62.
  const image=Buffer.alloc(63);image.write('II');image.writeUInt16LE(42,2);image.writeUInt32LE(8,4);
  image.writeUInt16LE(4,8);
  for(const [i,tag] of [256,257,273,279].entries()){
    const base=10+i*12;image.writeUInt16LE(tag,base);image.writeUInt16LE(4,base+2);
    image.writeUInt32LE(1,base+4);image.writeUInt32LE(tag===273?62:1,base+8);
  }
  const sig=Buffer.from('300f06092a864886f70d010702a0023000','hex');
  const fields={...draft,participants:[{lastName:'Muster'}],relatedCases:[{authority:'Test',reference:'123'}],
    eventCodes:['016'],files:[...draft.files,upload('Bild.tif',image),upload('Antrag Test.pdf.p7s',sig)]};
  const {message}=await call('POST','/drafts',fields);
  assert.deepEqual(message.files.map(f=>f.name),['01_Antrag_Test.pdf','01_Antrag_Test.pdf.p7s','02_Bild.tif']);
  const route='/messages/'+message.id;
  const release={revision:message.revision,profileRevision:profile.revision,confirm:true};
  await call('POST',route+'/prepare',release,{status:400});
  const {message:prepared}=await call('POST',route+'/prepare',{...release,confirmTiff:true});
  const report=await call('POST',route+'/report',{revision:prepared.revision});
  assert.deepEqual(report.documents.map(f=>f.state),['structure','structure']);
  assert.equal(report.documents[0].detached,1);
  assert.equal(report.qesVerified,false);
  assert.equal(report.address.directoryChecked,false);
  assert.equal(report.address.currentProfile,true);
  assert.match(report.subject,/Antrag/);
  await call('POST','/drafts',{...draft,files:[upload('Bild.tif',image.subarray(0,60))]},{status:400});
  await call('POST','/drafts',{...draft,files:[upload('Archiv.zip.p7s',sig)]},{status:400});
});

test('Basisnachricht wird als einzelne XML-Datei exportiert und nur ohne Anlagen angenommen',async()=>{
  const {profile}=await call('PUT','/profile',sender);
  const fields={...draft,messageType:'0005006'};
  await call('POST','/drafts',fields,{status:400});
  const {message}=await call('POST','/drafts',{...fields,files:[]});
  const route='/messages/'+message.id;
  const {message:ready}=await call('POST',route+'/prepare',
    {revision:message.revision,profileRevision:profile.revision,confirm:true});
  const report=await call('POST',route+'/report',{revision:ready.revision});
  assert.equal(report.count,1);assert.deepEqual(report.documents,[]);
  const bytes=await call('GET',route+'/package',undefined,{binary:true});
  const {message:received}=await call('POST','/import',{files:[upload('Basis.zip',bytes)]});
  assert.equal(received.messageType,'0005006');
  const xml=(await unpack([{name:'Basis.zip',bytes}]))[0];
  await call('POST','/import',{files:[upload(xml.name,xml.bytes),upload('Brief.pdf',pdf)]},{status:422});
});

test('Import archiviert das ZIP bytegenau, erkennt Dubletten pro Nutzer und schützt vor Austausch', async () => {
  const { bytes, files, body } = incoming();
  const { message, duplicate } = await call('POST', '/import', body);
  assert.equal(duplicate, false);
  assert.equal(message.kind, 'inbox');
  assert.equal(message.unread, true);
  const route = '/messages/' + message.id;
  const repeated = await call('POST', '/import', body);
  assert.equal(repeated.duplicate, true);
  assert.equal(repeated.message.id, message.id);
  const other = await call('POST', '/import', body, { actor: 1 });
  assert.equal(other.duplicate, false);
  assert.notEqual(other.message.id, message.id);
  await call('POST', '/import', { files: files.map(f => upload(f.name,
    f.name === 'Brief.pdf' ? Buffer.concat([pdf, Buffer.from('geändert')]) : f.bytes)) }, { status: 409 });
  const original = message.files.find(f => f.original);
  assert.equal(original.name, 'Export.zip');
  const download = f => call('GET', route + '/files/' + f.id, undefined, { binary: true });
  assert.deepEqual(await download(original), bytes);
  for (const file of files) assert.deepEqual(await download(message.files.find(f => f.name === file.name)), file.bytes);
  assert.equal((await call('GET', '/')).messages.length, 1);
});

test('Erst die bestätigte Einzelablage kopiert das PDF ins freigegebene Falldokumentenverzeichnis', async () => {
  const { message } = await call('POST', '/import', incoming().body);
  const route = '/messages/' + message.id;
  const assignment = { revision: message.revision, caseId: 'mine', unread: false };
  await call('PATCH', route, { ...assignment, caseId: 'theirs' }, { status: 403 });
  const { message: assigned } = await call('PATCH', route, assignment);
  assert.equal(assigned.caseId, 'mine');
  assert.equal(assigned.unread, false);
  await call('PATCH', route, assignment, { status: 409 });
  const detail = (await call('GET', route)).message;
  const file = detail.files.find(f => f.name === 'Brief.pdf');
  const endpoint = route + '/files/' + file.id + '/file';
  const approval = { revision: detail.revision, confirm: true };
  await call('POST', endpoint, { ...approval, confirm: false }, { status: 400 });
  const html = detail.files.find(f => f.name === 'Nachweis.html');
  await call('POST', route + '/files/' + html.id + '/file', approval, { status: 400 });
  permissions({ editDocuments: false });
  await call('POST', endpoint, approval, { status: 403 });
  permissions();
  assert.equal(db.prepare('SELECT count(*) n FROM doc_files').get().n, 0);
  const { fileId } = await call('POST', endpoint, approval);
  const documents = require('../src/modules/documents/routes').intern;
  const saved = documents.dateiZeile(fileId);
  assert.equal(saved.area, 'case');
  assert.equal(saved.case_id, 'mine');
  assert.deepEqual(fs.readFileSync(documents.findBlobPath(saved)), pdf);
  const repeated = await call('POST', endpoint, approval);
  assert.equal(repeated.fileId, fileId);
  assert.equal(db.prepare('SELECT count(*) n FROM doc_files').get().n, 1);
  await call('PATCH', route, { revision: detail.revision, caseId: '' }, { status: 409 });
});

test('Teilimport verhindert keine spätere vollständige Übernahme. VHN bleibt eine ungeprüfte Angabe',async()=>{
  const {files}=incoming();
  const xml=files[0];
  await call('POST','/import',{files:[upload(xml.name,xml.bytes)]},{status:422});
  assert.equal((await call('GET','/')).messages.length,0);
  const digest=require('node:crypto').createHash('sha256').update(pdf).digest('base64');
  const vhn=Buffer.from('<VHN Version="2.0"><Fachlich><Absender><Nutzer_ID>safe-test-00001</Nutzer_ID></Absender>'+
    '<Dokument Algorithm="SHA256"><Hashwert>'+digest+'</Hashwert></Dokument></Fachlich></VHN>');
  const {message}=await call('POST','/import',{files:[...files.map(f=>upload(f.name,f.bytes)),upload('vhn.xml',vhn)]});
  assert.deepEqual(message.vhn,{claimedSender:'safe-test-00001',matches:1,total:1});
  assert.equal(message.fromSafeId,'');
  assert.equal(message.kind,'inbox');
  assert.equal(message.verified,undefined);
  assert.throws(()=>db.prepare('DELETE FROM users WHERE id=2').run(),/FOREIGN KEY/);
});

test('Gerichtsverzeichnis liefert Kennziffern. Reply bezieht sich nur auf einen eigenen Eingang derselben Akte',async()=>{
  const {items}=await call('GET','/courts');
  assert.equal(items.R3201,'Amtsgericht Bonn');
  const {message:letter}=await call('POST','/import',incoming().body);
  await call('POST','/drafts',{...draft,replyId:letter.id},{status:409});
  await call('POST','/drafts',{...draft,caseId:'',replyId:letter.id},{actor:1,status:404});
  const {message}=await call('POST','/drafts',{...draft,caseId:'',replyId:letter.id});
  assert.equal(message.replyTo,letter.messageId);
  const {profile}=await call('PUT','/profile',sender);
  const {message:ready}=await call('POST','/messages/'+message.id+'/prepare',
    {revision:message.revision,profileRevision:profile.revision,confirm:true});
  const xml=ready.files.find(f=>f.name==='xjustiz_nachricht.xml');
  const content=await call('GET','/messages/'+ready.id+'/files/'+xml.id,undefined,{binary:true});
  assert.ok(content.includes('<tns:fremdeNachrichtenID>'+letter.messageId+'</tns:fremdeNachrichtenID>'));
});

test('Private Originale fehlen in den portablen Büro-, Fall- und Arbeitsdaten',async()=>{
  const {officeData,moduleData,caseData,workExportData}=require('../src/modules/backup/portable-data');
  await call('PUT','/profile',sender);
  const {message}=await call('POST','/drafts',draft);
  const secret=db.prepare('SELECT payload FROM ebo_files WHERE id=?').get(message.files[0].id).payload;
  for(const result of [officeData(db),moduleData(db),caseData(db,'mine'),workExportData(db)]) {
    const data=JSON.stringify(result);
    assert.ok(!data.includes(message.files[0].id));
    assert.ok(!data.includes(JSON.stringify(secret)));
    assert.doesNotMatch(data,/Vertraulicher Antrag|Antrag_Test|Testbüro/);
  }
});

test('Manipulierte Anlage oder geänderte Fallbindung wird nicht als Original ausgeliefert',async()=>{
  const {message}=await call('POST','/drafts',draft);
  const file=message.files[0];
  const bytes=db.prepare('SELECT payload FROM ebo_files WHERE id=?').get(file.id).payload;
  bytes[bytes.length-1]^=1;
  db.prepare('UPDATE ebo_files SET payload=? WHERE id=?').run(bytes,file.id);
  await call('GET','/messages/'+message.id+'/files/'+file.id,undefined,{status:500});
  db.prepare("UPDATE ebo_messages SET case_id='' WHERE id=?").run(message.id);
  await call('GET','/messages/'+message.id,undefined,{status:500});
});
