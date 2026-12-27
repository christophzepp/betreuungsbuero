'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

test('Fallimport legt ausschließlich eine neue, vollständige Akte an', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-import-new-'));
  Object.assign(process.env, {
    RUNTIME_ROOT:root, DB_PATH:path.join(root, 'test.sqlite3'),
    DOCUMENTS_DATA_ROOT:path.join(root, 'data'), ENCRYPTION_KEY:'b'.repeat(64)
  });
  const db = require('../src/database');
  const app = express();
  const manager = { userId:1, mode:'online', allowCaseManagement:true };
  let session = manager;
  app.use(express.json());
  app.use((req, _res, next) => { req.session = {...session}; next(); });
  app.use('/api/cases', require('../src/modules/cases/routes'));
  const docs = require('../src/modules/documents/routes').intern;
  const storage = docs.documentStorage;
  const folder = name => path.join(storage.root(), 'Fallakten', name[0], name);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(root, {recursive:true, force:true});
  });
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/cases/import-new';
  async function send(input, status) {
    const response = await fetch(base, {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(input)
    });
    const data = await response.json();
    assert.equal(response.status, status, data.error);
    if (status !== 201) assert.equal(data.case, undefined);
    return data;
  }
  db.exec(`
    INSERT INTO users (id, username, password_hash, is_admin, allow_online, active, allow_case_management)
      VALUES (1,'manager','x',0,1,1,1),(2,'admin','x',1,1,1,0),(3,'reader','x',0,1,1,0);
    INSERT INTO cases(id, label, file_number, owner_user_id, stammdaten_json)
      VALUES ('alt','Beispiel, Eva','AZ-123',2,'{"person":{"lastName":"Beispiel","firstName":"Eva","birthDate":"03.04.1980"}}');
    INSERT INTO case_reports(case_id, report_id, data_json) VALUES ('alt','annual','{"title":"Bisher"}');
    INSERT INTO case_doku_entries(id, case_id, data_json) VALUES ('alte-notiz','alt','{"text":"Bisher"}');
    INSERT INTO case_contacts(id, case_id, data_json) VALUES ('alter-kontakt','alt','{"name":"Bisher"}');
  `);
  const old = storage.ensureCaseLayout('alt', 2);
  const oldFile = path.join(storage.root(), old.caseRoot.storageRelpath, 'Original.txt');
  fs.writeFileSync(oldFile, 'Eigenes Original');
  const payload = {
    label:' Beispiel, Eva ', fileNumber:' AZ-123 ', id:'alt', caseId:'alt', ownerUserId:2, archived:true,
    stammdaten:{person:{lastName:'Beispiel',firstName:'Eva',birthDate:'03.04.1980'},care:{fileNumber:'AZ-123'}},
    reports:[{reportId:'annual',data:{title:'Neu'}}],
    dokuEntries:[{id:'alte-notiz',caseId:'alt',row:44,_row:92,_pendingWrite:true,text:'Neuer Text'}],
    contacts:[{id:'alter-kontakt',case_id:'alt',_row:93,_pendingWrite:true,name:'Neuer Kontakt'}]
  };
  const tables = ['cases','case_reports','case_doku_entries','case_contacts','doc_case_roots','doc_folders','audit_log'];
  const snapshot = () => tables.map(table => db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all());
  await t.test('Anmeldung, Modus und aktuell erteilte Fallverwaltung sind erforderlich', async () => {
    const before = snapshot();
    session = {};
    await send(payload, 401);
    session = {...manager, allowCaseManagement:false};
    await send(payload, 403);
    session = {...manager, mode:'local'};
    await send(payload, 403);
    session = {...manager, userId:3, isAdmin:true};
    await send(payload, 403);
    session = manager;
    db.prepare('UPDATE users SET permissions_json=? WHERE id=1').run('{"online":{"caseManagement":false}}');
    await send(payload, 403);
    db.prepare("UPDATE users SET permissions_json='{}' WHERE id=1").run();
    assert.deepEqual(snapshot(), before);
  });
  await t.test('Beschädigte Quellen werden vor dem ersten Schreibzugriff abgewiesen', async () => {
    const before = snapshot();
    for (const change of [
      {label:' '}, {fileNumber:[]}, {archiveOnImport:'false'}, {stammdaten:null}, {stammdaten:[]}, {stammdaten:{person:[]}},
      {reports:{}}, {reports:[null]}, {reports:[{reportId:'', data:{}}]}, {reports:[{reportId:'x', data:[]}]},
      {reports:payload.reports.concat(payload.reports)}, {dokuEntries:[false]}, {contacts:['Text']}
    ]) await send({...payload,...change}, 400);
    assert.deepEqual(snapshot(), before);
  });
  await t.test('Identischer Name, Geburtstag und Aktenzeichen ändern weder bestehende Daten noch die frühere Ablage', async () => {
    const before = snapshot();
    const result = await send({...payload, stammdaten:{...payload.stammdaten,id:'alt',caseId:'alt'}}, 201);
    const id = result.case.id;
    assert.match(id, /^[0-9a-f-]{36}$/);
    assert.equal(result.case.label, 'Beispiel, Eva');
    assert.equal(result.case.fileNumber, 'AZ-123');
    assert.equal(result.case.archived, false);
    assert.equal(result.case.ownerUserId, null);
    assert.equal(result.storage.caseRoot.caseId, id);
    assert.equal(result.storage.caseRoot.folderName, 'Beispiel, Eva 800403 ' + id.slice(0,8));
    assert.equal(storage.caseRootInfo('alt', false).storageRelpath, old.caseRoot.storageRelpath);
    assert.equal(fs.readFileSync(oldFile, 'utf8'), 'Eigenes Original');
    for (const [i, oldRows] of before.entries()) assert.deepEqual(snapshot()[i].slice(0, oldRows.length), oldRows);
    const current = db.prepare('SELECT * FROM cases WHERE id=?').get(id);
    assert.deepEqual(JSON.parse(current.stammdaten_json), payload.stammdaten);
    assert.equal(current.created_by, 1);
    for (const [table, content] of [
      ['case_reports',{title:'Neu'}],['case_contacts',{name:'Neuer Kontakt'}],['case_doku_entries',{text:'Neuer Text'}]
    ]) {
      const row = db.prepare('SELECT * FROM ' + table + ' WHERE case_id=?').get(id);
      assert.deepEqual(JSON.parse(row.data_json), content);
      assert.equal(row.updated_by, 1);
      if (table !== 'case_reports') assert.match(row.id, /^[0-9a-f-]{36}$/);
    }
    assert.equal(db.prepare('SELECT count(*) n FROM doc_folders WHERE case_id=?').get(id).n, 13);
    assert.equal(db.prepare('SELECT count(*) n FROM doc_files').get().n, 0);
    const audit = db.prepare("SELECT * FROM audit_log WHERE action='case.import-new'").get();
    assert.equal(audit.case_id, id);
    assert.equal(audit.target_id, id);
    assert.ok(!audit.details_json.includes('Beispiel'));
  });
  await t.test('Archivimport legt ausschließlich die neue Akte unmittelbar im Archiv an', async () => {
    const active = fs.readdirSync(path.join(storage.root(), 'Fallakten'), {recursive:true}).sort();
    const result = await send({...payload, archiveOnImport:true}, 201);
    assert.equal(result.case.archived, true);
    assert.ok(result.case.archivedAt);
    assert.equal(result.storage.caseRoot.area, 'Fallakten-Archiv');
    assert.equal(db.prepare('SELECT archived_by FROM cases WHERE id=?').get(result.case.id).archived_by, 1);
    assert.deepEqual(fs.readdirSync(path.join(storage.root(), 'Fallakten'), {recursive:true}).sort(), active);
    assert.equal(fs.readFileSync(oldFile, 'utf8'), 'Eigenes Original');
  });
  await t.test('Bei einem Fehler im letzten INSERT verschwinden auch alle vorherigen Zeilen', async () => {
    const before = snapshot();
    db.exec("CREATE TEMP TRIGGER fail_contact BEFORE INSERT ON case_contacts BEGIN SELECT RAISE(ABORT,'Test'); END");
    await send(payload, 500);
    db.exec('DROP TRIGGER fail_contact');
    assert.deepEqual(snapshot(), before);
  });
  await t.test('Ein vorhandener Ordner wird weder zugeordnet noch verändert', async () => {
    const before = snapshot();
    const target = folder('Kollision');
    fs.mkdirSync(target, {recursive:true});
    fs.writeFileSync(path.join(target,'Beleg.txt'), 'Original');
    await send({label:'Kollision', stammdaten:{}}, 409);
    assert.deepEqual(fs.readdirSync(target), ['Beleg.txt']);
    assert.deepEqual(snapshot(), before);
  });
  await t.test('Auch ein später Fehler beim Aufbau der Register lässt keine Teilakte zurück', async () => {
    const before = snapshot();
    db.exec("CREATE TEMP TRIGGER fail_layout BEFORE UPDATE ON doc_folders WHEN OLD.name LIKE '05 - %' BEGIN SELECT RAISE(ABORT,'Test'); END");
    await send({label:'Fehlerfall', stammdaten:{}}, 500);
    db.exec('DROP TRIGGER fail_layout');
    assert.equal(fs.existsSync(folder('Fehlerfall')), false);
    assert.deepEqual(snapshot(), before);
  });
  await t.test('Adminimport bei reiner Cloud-Ablage legt ausschließlich SQL-Register an', async () => {
    session = {userId:2, isAdmin:true, mode:'online'};
    db.prepare("INSERT INTO office_json(key,data_json) VALUES ('documents_storage_target',?)")
      .run('{"localFiles":false,"mountId":"test"}');
    const before = fs.readdirSync(storage.root(), {recursive:true}).sort();
    const result = await send({label:'Cloud', stammdaten:{}}, 201);
    assert.equal(db.prepare('SELECT count(*) n FROM doc_folders WHERE case_id=?').get(result.case.id).n, 13);
    assert.deepEqual(fs.readdirSync(storage.root(), {recursive:true}).sort(), before);
  });
});
