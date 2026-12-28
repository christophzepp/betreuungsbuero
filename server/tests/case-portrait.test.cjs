'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const express = require('express');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'case-portrait-'));
Object.assign(process.env, {
  RUNTIME_ROOT: root, DB_PATH: path.join(root, 'test.sqlite3'),
  DOCUMENTS_DATA_ROOT: path.join(root, 'documents'), ENCRYPTION_KEY: '7'.repeat(64)
});
const db = require('../src/database');
const auth = require('../src/middleware/authentication');
const cases = require('../src/modules/cases/routes');
const demo = 'de300001-0000-4000-8000-000000000001';
const samples = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  jpeg: '/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z',
  webp: 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==',
  gif: 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
};
const data = (type, image = samples[type]) => 'data:image/' + type + ';base64,' + image;
const record = photo => JSON.stringify({person:{photo,lastName:'Name nur in der Akte'},care:{fileNumber:'Intern'}});
let server, origin;

before(async () => {
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)");
  const insert = db.prepare('INSERT INTO cases(id,label,owner_user_id,archived,stammdaten_json) VALUES(?,?,?,?,?)');
  for (const [id,owner] of [['mine',2],['theirs',1],['shared',1],['archive',2],[demo,2]]) {
    insert.run(id,'Test '+id,owner,id === 'archive' ? 1 : 0,record(data('png')));
  }
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'read')");
  const app = express();
  app.use('/api', (req,res,next) => {
    const role = req.get('test-role');
    if (role !== 'anonymous') req.session = {
      userId:role === 'admin' ? 1 : 2,isAdmin:role === 'admin',mode:role === 'local' ? 'local' : 'online',
      canViewCases:role !== 'no-view',canViewDocuments:true,canViewAllCases:role === 'all'
    };
    next();
  },auth.requireOnlineMode);
  app.use('/api/cases',cases);
  await new Promise((resolve,reject) => { server = app.listen(0,'127.0.0.1',resolve).once('error',reject); });
  origin = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});
function get(id,role='worker',method='GET') {
  return fetch(origin + '/api/cases/' + id + '/portrait',{method,headers:{'test-role':role}});
}
function setPhoto(photo) {
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='mine'").run(record(photo));
}
function privateResponse(res) {
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  for (const key of ['etag','last-modified','content-disposition']) assert.equal(res.headers.get(key),null);
}

test('Fallrecht und Zuordnung gelten auch bei bekanntem Bildpfad. Freigabeentzug greift sofort',async () => {
  for (const [id,role,status] of [
    ['mine','anonymous',401],['mine','local',403],['mine','no-view',403],['mine','worker',200],
    ['theirs','worker',404],['theirs','admin',200],['theirs','all',200],['shared','worker',200],
    [demo,'admin',404],['archive','worker',404],['archive','admin',404],['unknown','admin',404],['unknown','worker',404]
  ]) {
    const res = await get(id,role);
    assert.equal(res.status,status,role + ' ' + id);
    if (status === 404 || status === 200) privateResponse(res);
    const body = Buffer.from(await res.arrayBuffer());
    if (status === 404) assert.equal(body.length,0);
    if (status === 200) assert.deepEqual(body,Buffer.from(samples.png,'base64'));
  }
  db.exec("DELETE FROM case_access WHERE case_id='shared'");
  assert.equal((await get('shared')).status,404);
  assert.equal((await get('theirs','worker','HEAD')).status,404);
});

test('Fallliste meldet nur das Vorhandensein eines Fotos für aktive zugängliche Fälle',async () => {
  const list=async()=>{
    const res=await fetch(origin+'/api/cases',{headers:{'test-role':'worker'}});
    assert.equal(res.status,200);
    const {cases}=await res.json();
    assert.ok(!JSON.stringify(cases).includes('data:image/'));
    assert.ok(!cases.some(c=>c.id==='theirs'||c.id===demo));
    assert.ok(!cases.some(c=>c.archived&&c.hasPortrait));
    return cases.find(c=>c.id==='mine').hasPortrait;
  };
  setPhoto(data('jpeg'));
  assert.equal(await list(),true);
  setPhoto('');
  assert.equal(await list(),false);
});

test('Vier Rasterformate als Bild, ohne andere Stammdaten, Metadaten oder Schreibvorgang',async () => {
  for (const [type,value] of Object.entries(samples)) {
    setPhoto(data(type));
    const before = db.prepare('SELECT total_changes() AS n').get().n;
    const res = await get('mine');
    assert.equal(res.status,200,type);
    privateResponse(res);
    assert.equal(res.headers.get('content-type'),'image/' + type);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()),Buffer.from(value,'base64'));
    assert.equal(db.prepare('SELECT total_changes() AS n').get().n,before);
  }
  const clean = Buffer.from(samples.jpeg,'base64');
  const tagged = Buffer.concat([clean.subarray(0,2),Buffer.from('ffe1000c','hex'),Buffer.from('Exif\0\0TEST'),clean.subarray(2)]);
  setPhoto(data('jpeg',tagged.toString('base64')));
  assert.deepEqual(Buffer.from(await (await get('mine')).arrayBuffer()),clean);
  const png = Buffer.from(samples.png,'base64');
  const note = Buffer.from('000000067445587441005445535400000000','hex');
  note.writeUInt32BE(require('node:zlib').crc32(note.subarray(4,-4)),note.length-4);
  setPhoto(data('png',Buffer.concat([png.subarray(0,-12),note,png.subarray(-12)]).toString('base64')));
  assert.deepEqual(Buffer.from(await (await get('mine')).arrayBuffer()),png);
  const gif = Buffer.from(samples.gif,'base64');
  setPhoto(data('gif',Buffer.concat([gif.subarray(0,19),Buffer.from('21fe045445535400','hex'),gif.subarray(19)]).toString('base64')));
  assert.deepEqual(Buffer.from(await (await get('mine')).arrayBuffer()),gif);
  const webp = Buffer.from(samples.webp,'base64');
  const annotated = Buffer.concat([webp,Buffer.from('455849460400000054455354','hex')]);
  annotated.writeUInt32LE(annotated.length - 8,4);
  setPhoto(data('webp',annotated.toString('base64')));
  assert.deepEqual(Buffer.from(await (await get('mine')).arrayBuffer()),webp);
  const list = await (await fetch(origin + '/api/cases')).text();
  assert.ok(!list.includes('data:image') && !list.includes('"photo"'));
});

test('Keine Abfrage fremder Quellen. Leere, beschädigte und unpassende Bildwerte bleiben leer',async () => {
  const huge = Buffer.from(samples.gif,'base64');
  huge.writeUInt16LE(4096,6);
  for (const value of [
    undefined,null,{},'','https://invalid.example/test.png',data('svg+xml','PHN2Zy8+'),data('png','PHN2Zy8+'),
    data('gif',samples.png),data('jpeg',samples.jpeg+'!!'),data('gif',huge.toString('base64')),
    data('png',Buffer.alloc(512*1024+1).toString('base64')),
    ...Object.entries(samples).map(([type,payload]) => data(type,payload.slice(0,-4))),
    ...Object.keys(samples).map(type => data(type,'AQ=='))
  ]) {
    setPhoto(value);
    const res = await get('mine');
    assert.equal(res.status,204);
    privateResponse(res);
    assert.equal((await res.arrayBuffer()).byteLength,0);
    assert.equal(res.headers.get('content-type'),null);
  }
  db.exec("UPDATE cases SET stammdaten_json='{broken' WHERE id='mine'");
  assert.equal((await get('mine')).status,204);
});
