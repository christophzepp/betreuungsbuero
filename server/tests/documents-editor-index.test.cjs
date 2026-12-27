'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { randomBytes } = require('node:crypto');
const { DEMO_CASES } = require('../src/modules/demo/data-identities');

test('Dokumenteneditor lädt die vollständige, berechtigte Fallliste aus SQLite', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-editor-index-'));
  Object.assign(process.env, {
    RUNTIME_ROOT:root, DB_PATH:path.join(root, 'test.sqlite3'),
    DOCUMENTS_DATA_ROOT:path.join(root, 'data'), ENCRYPTION_KEY:randomBytes(32).toString('hex')
  });
  const db = require('../src/database');
  const app = express();
  let userId = 1;
  app.use((req, _res, next) => {
    // Eine alte Sitzung darf aktuelle Einschränkungen nicht überstimmen.
    req.session = {userId, mode:'online', isAdmin:true, canViewAllCases:true, canViewDocuments:true};
    next();
  });
  app.use('/api/documents', require('../src/modules/documents/routes'));
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
    fs.rmSync(root, {recursive:true, force:true});
  });
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/documents/';
  const index = 'editor-index?caseId=case-a';
  const existing = 'ordner-dateien?area=case&caseId=case-a';
  async function get(url, status = 200) {
    const response = await fetch(base + url);
    const body = await response.json();
    assert.equal(response.status, status, url + ' ' + (body.error || ''));
    if (status === 200) assert.match(response.headers.get('cache-control'), /no-store/);
    else assert.equal(body.files, undefined);
    return body;
  }
  db.exec(`
    INSERT INTO users (id, username, password_hash, is_admin, allow_online, active)
      VALUES (1,'editor','x',0,1,1),(2,'admin','x',1,1,1);
    INSERT INTO cases (id,label,owner_user_id) VALUES ('case-a','Beispiel A',1),('case-b','Beispiel B',2);
    INSERT INTO doc_folders (id,case_id,parent_id,name) VALUES
      ('top','case-a','','Akte'),('inner','case-a','top','Briefe'),('deep','case-a','inner','2026'),
      ('x','case-a','y','X'),('y','case-a','x','Y'),('elsewhere','case-b','','Fremd');
    INSERT INTO doc_files (id,case_id,folder_id,name,visibility,deleted_at) VALUES
      ('top-level','case-a','','Im Hauptordner.pdf','standard',''),
      ('loop','case-a','x','Verwaist.pdf','standard',''),
      ('lost','case-a','elsewhere','Unbekannter Ordner.pdf','standard',''),
      ('secret','case-a','deep','Admin.pdf','admin',''),
      ('removed','case-a','deep','Papierkorb.pdf','standard','2026-03-05'),
      ('foreign','case-b','elsewhere','Anderer Fall.pdf','standard','');
    INSERT INTO doc_files (id,area,name) VALUES ('office','office','Büro.pdf');
  `);
  const file = db.prepare(`INSERT INTO doc_files
    (id,case_id,folder_id,name,mime_type,updated_at,cloud_mount_id,note)
    VALUES (?,'case-a','deep',?,'application/pdf','2026-03-04 03:02:01',?,'Interne Notiz')`);
  for (let i=0; i<125; i++) file.run('doc-' + i, 'Dokument ' + i + '.pdf', i ? '' : 'cloud');
  const rights = extra => db.prepare('UPDATE users SET permissions_json=? WHERE id=1')
    .run(JSON.stringify({online:{docsAllCases:false, viewAllCases:false, ...extra}}));
  rights({});

  await t.test('Alle Ordner und Cloud-Dateien ohne Dateiabrufe, Pfadzyklen oder fallfremde Namen', async sub => {
    const storageCalls = [];
    for (const name of ['existsSync','statSync','lstatSync','readdirSync','readFileSync']) {
      const read = fs[name];
      sub.mock.method(fs, name, (...args) => {
        if (String(args[0]).startsWith(root)) storageCalls.push(name);
        return read(...args);
      });
    }
    const {caseId, files} = await get(index);
    assert.deepEqual(storageCalls, []);
    assert.equal(caseId, 'case-a');
    assert.equal(files.length, 128);
    assert.equal(new Set(files.map(item => item.id)).size, 128);
    assert.deepEqual(files.find(item => item.id === 'doc-0'), {
      id:'doc-0', name:'Dokument 0.pdf', mimeType:'application/pdf',
      updatedAt:'2026-03-04 03:02:01', pfad:'Akte/Briefe/2026'
    });
    for (const id of ['top-level','loop','lost']) assert.equal(files.find(item => item.id === id).pfad, '');
    assert.ok(!files.some(item => ['removed','office','foreign','secret'].includes(item.id)));
  });
  await t.test('Die Ordnerliste übernimmt die Sichtbarkeit und begrenzt Teilbäume nach Kennung', async () => {
    assert.equal((await get(existing)).expectedCount, 128);
    const branch = await get(existing + '&folderId=inner');
    assert.equal(branch.files.length, 125);
    assert.ok(branch.files.every(item => item.pfad === '2026'));
    assert.equal((await get(existing + '&folderId=elsewhere')).files.length, 0);
    userId = 2;
    for (const url of [index, existing]) {
      const {files} = await get(url);
      assert.equal(files.length, 129);
      assert.ok(files.some(item => item.id === 'secret'));
      assert.ok(!files.some(item => item.id === 'removed'));
    }
    userId = 1;
  });
  await t.test('Nur alte verwaltete Arbeitsmappen verschwinden aus dem Editor, die Ablage bleibt vollständig', async () => {
    db.exec(`INSERT INTO doc_files (id,case_id,name,managed,artifact_kind) VALUES
      ('master','case-a','Stammdaten.xlsx',1,'case-master-xlsx'),
      ('addresses','case-a','Adressverzeichnis.xlsx',1,'case-addresses-xlsx'),
      ('original','case-a','Eigene Tabelle.xlsx',0,'')`);
    const ids = (await get(index)).files.map(item => item.id);
    assert.ok(ids.includes('original'));
    assert.ok(!ids.includes('master') && !ids.includes('addresses'));
    const archive = (await get(existing)).files.map(item => item.id);
    assert.ok(archive.includes('master') && archive.includes('addresses') && archive.includes('original'));
  });
  await t.test('Nur eine konkrete Akte, niemals Verwaltung, Büro oder Vorführbestand', async () => {
    await get('editor-index', 400);
    await get(index + '&area=office', 400);
    await get(index + '&area=management', 403);
    userId = 2;
    await get('editor-index?caseId=absent', 404);
    await get('editor-index?caseId=' + DEMO_CASES[0].id, 403);
    userId = 1;
  });
  await t.test('Aktuelle Rechte und Lesevertretung gelten unmittelbar beim Wechsel', async () => {
    const other = 'editor-index?caseId=case-b';
    await get(other, 403);
    rights({docsAllCases:true});
    await get(other, 403);
    rights({editDocuments:false});
    db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES ('case-b',1,'read')");
    assert.deepEqual((await get(other)).files.map(item => item.id), ['foreign']);
    db.exec("DELETE FROM case_access WHERE case_id='case-b'");
    await get(other, 403);
    for (const key of ['menuFileExplorer','viewDocuments','viewCases']) {
      rights({[key]:false});
      await get(index, 403);
    }
    userId = 0;
    await get(index, 401);
  });
});
