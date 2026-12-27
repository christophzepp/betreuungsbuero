'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns');
const { validateConfig, testConnection, listFolders, backupNote } = require('../src/integrations/notes');

const next = { provider:'nextcloud', url:'https://cloud.example/office/index.php/', username:'user', password:'test-secret' };
const clip = { provider:'joplin', url:'http://localhost:41184', token:'test-clip-token' };
const note = { key:'a'.repeat(32), title:'Gäste', markdown:'# Liste\n\n- **Eintrag**\n- [Link](https://example.org)' };
const folder = { id:'b'.repeat(32), is_shared:0, title:'Privat' };

// Keine echten Socket-Verbindungen. Die Anbieter erhalten die tatsächlichen Requests des Adapters.
function provider(t, client, handle) {
  const calls = [];
  t.mock.method(client, 'request', (url, opts, reply) => {
    const req = new EventEmitter();
    req.end = bytes => {
      const call = { url, ...opts, body:bytes && JSON.parse(bytes.toString()) };
      calls.push(call);
      const [statusCode, result, headers = {}] = handle(call);
      const stream = Readable.from([Buffer.from(JSON.stringify(result))]);
      reply(Object.assign(stream, { statusCode, headers }));
    };
    return req;
  });
  return calls;
}

function notesCloud(t) {
  const state = {};
  state.calls = provider(t, https, ({ url, method, body, headers }) => {
    const path = url.pathname.slice('/office/index.php/apps/notes/api/v1'.length);
    if (path === '/settings') return [200, { notesPath:'Notes', fileSuffix:'.md' }];
    if (path === '/notes' && method === 'POST') {
      state.record = { ...body, id:42, etag:'v1' };
      if (state.lost) throw new Error('test-secret');
      return [200, state.record];
    }
    if (path === '/notes') return [200, state.list || (state.record ? [state.record] : []), state.headers];
    if (path === '/notes/42' && method === 'PUT') {
      if (state.race || headers['If-Match'] !== state.record.etag) return [412, {}];
      state.record = { ...body, id:42, etag:'v2' };
    }
    return state.record ? [200, state.record] : [404, {}];
  });
  state.writes = () => state.calls.filter(call => call.method !== 'GET');
  return state;
}

test('Nextcloud Notes prüft die API und aktualisiert exakt eine Kopie mit If-Match', async t => {
  const cloud = notesCloud(t);
  let approvals = 0;
  const options = { beforeWrite() { approvals++; } };
  const initial = await backupNote(next, note, null, options);
  assert.deepEqual(await backupNote(next, note, initial, options), initial);
  const updated = await backupNote(next, { ...note, markdown:'Aktualisiert' }, initial, options);
  assert.equal(approvals, 2);
  assert.deepEqual(cloud.writes().map(c => [c.method, c.headers['If-Match']]), [['POST', undefined], ['PUT', 'v1']]);
  assert.equal(cloud.writes()[0].body.content, note.markdown);
  assert.equal(cloud.record.category, 'Betreuungsbuero');
  assert.equal(cloud.record.content, 'Aktualisiert');
  assert.equal(updated.remoteId, '42');
  assert.equal(updated.revision, 'v2');
  assert.equal(cloud.calls[1].url.searchParams.get('exclude'), 'content');
  for (const { url, headers } of cloud.calls) {
    assert.equal(url.origin, 'https://cloud.example');
    assert.match(url.pathname, /^\/office\/index\.php\/apps\/notes\/api\/v1\//);
    assert.equal(headers.Authorization, 'Basic ' + Buffer.from('user:test-secret').toString('base64'));
    assert.ok(!url.href.includes('test-secret'));
  }
});

test('Nextcloud lehnt fremde Bearbeitung, verschobene, fehlende und doppelte Zuordnungen ab', async t => {
  const cloud = notesCloud(t), last = await backupNote(next, note), saved = cloud.record;
  for (const changed of [{ content:'fremd' }, { title:'Fremd' }, { title:42 }, { category:'Familie' }, { readonly:true }, { isShared:true }, { id:43 }]) {
    cloud.record = { ...saved, ...changed };
    await assert.rejects(backupNote(next, note, last), { code:'CONFLICT' });
  }
  cloud.record = null;
  await assert.rejects(backupNote(next, note, last), { code:'CONFLICT' });
  cloud.list = [saved, { ...saved, id:77 }];
  await assert.rejects(backupNote(next, note, { pending:true }), { code:'CONFLICT' });
  assert.equal(cloud.writes().length, 1);
});

test('Unklare Neuanlage wird ohne zweite Übertragung abgeglichen', async t => {
  const cloud = notesCloud(t);
  cloud.lost = true;
  await assert.rejects(backupNote(next, note), { code:'UNCERTAIN' });
  assert.equal((await backupNote(next, note, { pending:true })).remoteId, '42');
  cloud.record = null;
  await assert.rejects(backupNote(next, note, { pending:true }), { code:'UNCERTAIN' });
  cloud.headers = { 'x-notes-chunk-cursor':'more' };
  await assert.rejects(backupNote(next, note), { code:'BAD_RESPONSE' });
  assert.equal(cloud.writes().length, 1);
});

test('Bei gemeldeter Freigabe oder uneindeutiger Kategorie erfolgt kein POST', async t => {
  const cloud = notesCloud(t);
  cloud.list = [{ id:21, title:'Beispiel', category:'Betreuungsbuero', isShared:true }];
  await assert.rejects(backupNote(next, note), { code:'CONFLICT' });
  cloud.list = [{ id:21, title:'Beispiel', category:'Rezepte' }];
  await assert.rejects(backupNote(next, note), { code:'BAD_RESPONSE' });
  assert.equal(cloud.writes().length, 0);
});

test('Berechtigung vor Übertragung erneut prüfen und parallele Änderung mit 412 abweisen', async t => {
  const cloud = notesCloud(t);
  const last = await backupNote(next, note), newer = { ...note, title:'Neu' };
  await assert.rejects(backupNote(next, newer, last, { beforeWrite() { throw new Error('gesperrt'); } }), /gesperrt/);
  cloud.race = true;
  await assert.rejects(backupNote(next, newer, last), { code:'CONFLICT' });
  assert.equal(cloud.writes().length, 2);
  assert.equal(cloud.record.etag, 'v1');
});

test('Exakter Zielzustand nach verlorenem PUT genügt, fehlender Versionsbeleg blockiert', async t => {
  const cloud = notesCloud(t);
  const first = await backupNote(next, note);
  const changed = { ...note, markdown:'Neue Fassung' };
  const second = await backupNote(next, changed, first);
  assert.deepEqual(await backupNote(next, changed, first), second);
  cloud.record.etag = '*';
  await assert.rejects(backupNote(next, note, second), { code:'BAD_RESPONSE' });
  assert.equal(cloud.writes().length, 2);
});

test('Joplin zeigt nur private aktive Notizbücher und verlangt bei mehreren eine Wahl', async t => {
  const shared = { ...folder, id:'1'.repeat(32), is_shared:1 };
  const child = { ...folder, parent_id:folder.id, id:'2'.repeat(32), title:'Unterordner' };
  provider(t, http, ({ url }) => url.searchParams.get('page') === '1' ? [200, { items:[shared, folder], has_more:true }] :
    [200, { items:[child, { ...child, id:'3'.repeat(32), parent_id:shared.id }, { ...folder, id:'4'.repeat(32), deleted_time:123 }] }]);
  assert.deepEqual(await listFolders(clip), [{ id:folder.id, title:folder.title }, { id:child.id, title:'Privat / Unterordner' }]);
  await assert.rejects(testConnection(clip), { code:'INVALID_CONFIG' });
  await assert.rejects(testConnection({ ...clip, folderId:shared.id }), { code:'INVALID_CONFIG' });
  assert.equal(await testConnection({ ...clip, folderId:child.id }), true);
});

test('Joplin verwirft widersprüchliche Seiten und verknüpft keine fremden Inhalte', async t => {
  let duplicate = true;
  const calls = provider(t, http, ({ url }) => {
    if (url.pathname === '/folders') return [200, { items:[folder], has_more:duplicate }];
    return [200, { id:url.pathname.split('/').at(-1), parent_id:folder.id, title:note.title, body:'Fremd', updated_time:42, is_shared:0 }];
  });
  await assert.rejects(listFolders(clip), { code:'BAD_RESPONSE' });
  duplicate = false;
  await assert.rejects(backupNote(clip, note), { code:'CONFLICT' });
  assert.ok(calls.every(c => c.method === 'GET'));
});

test('Joplin nutzt unveränderliche Fassungen, erkennt Konflikte und wiederholt kein POST', async t => {
  const records = new Map();
  const calls = provider(t, http, ({ url, method, body }) => {
    if (url.pathname === '/folders') return [200, { items:[folder] }];
    if (method === 'POST') {
      records.set(body.id, { ...body, is_shared:0, updated_time:42 });
      return [200, body];
    }
    const record = records.get(url.pathname.split('/').at(-1));
    return record ? [200, record] : [404, {}];
  });
  const first = await backupNote(clip, note);
  assert.match(first.remoteId, /^[a-f0-9]{32}$/);
  assert.deepEqual(await backupNote(clip, note, { pending:true }), first);
  const second = await backupNote(clip, { ...note, markdown:'Änderung' }, first);
  assert.notEqual(first.remoteId, second.remoteId);
  assert.deepEqual(await backupNote(clip, note, second), first);
  records.get(first.remoteId).body = 'Fremder Text';
  await assert.rejects(backupNote(clip, note, first), { code:'CONFLICT' });
  assert.equal(calls.filter(c => c.method !== 'GET').length, 2);
  assert.ok(calls.every(c => c.url.origin === 'http://127.0.0.1:41184' && c.url.searchParams.get('token') === clip.token));
});

test('Lokale Dateien und eingebettete Medien werden vor dem ersten Request abgewiesen', async t => {
  const calls = provider(t, http, () => [500, {}]);
  for (const markdown of ['![Bild](https://example.org/a)', '[embedded_pdf](https://example.org/a)', '<IMG src="a">',
    '[Text](file:///a)', '[Text](C:\\Pfad)', '[Text](/Dokument)', '[a](../Datei)', 'x'.repeat(1024 * 1024 + 1)]) {
    await assert.rejects(backupNote(clip, { ...note, markdown }), { code:'INVALID_NOTE' });
  }
  assert.equal(calls.length, 0);
});

test('Nur HTTPS und lokale Clipper-Ports, LAN-Freigabe an exakten Host und Port gebunden', async t => {
  const previous = process.env.NOTE_BACKUP_LAN_HOSTS;
  t.after(() => previous == null ? delete process.env.NOTE_BACKUP_LAN_HOSTS : process.env.NOTE_BACKUP_LAN_HOSTS = previous);
  process.env.NOTE_BACKUP_LAN_HOSTS = '192.168.1.5:8443,cloud.office';
  assert.equal(validateConfig({ ...next, url:'https://192.168.1.5:8443' }).url, 'https://192.168.1.5:8443');
  for (const url of ['http://cloud.office', 'https://127.1', 'https://[::ffff:7f00:1]', 'https://169.254.1.1',
    'https://192.168.1.5', 'https://user:pass@example.org', 'https://example.org?token=bad', 'https://example.org/#bad']) {
    assert.throws(() => validateConfig({ ...next, url }), { code:'INVALID_CONFIG' });
  }
  for (const url of ['http://localhost:41183', 'http://127.0.0.1:41194/path', 'http://example.org:41184']) {
    assert.throws(() => validateConfig({ ...clip, url }), { code:'INVALID_CONFIG' });
  }
  const calls = provider(t, https, () => [200, { notesPath:'Notes', fileSuffix:'.md' }]);
  await testConnection(next);
  t.mock.method(dns, 'lookup', (host, opts, cb) => cb(null, [{ address:'192.168.1.5', family:4 }]));
  await testConnection({ ...next, url:'https://cloud.office' });
  const lookup = call => new Promise(resolve => call.lookup(call.url.hostname, { all:true }, error => resolve(error)));
  assert.ok(await lookup(calls[0]));
  assert.equal(await lookup(calls[1]), null);
});

test('Fehler und Redirects geben weder Zugangsdaten noch Anbietertexte zurück', async t => {
  let status = 401;
  const calls = provider(t, https, () => [status, { error:next.password }, { location:'https://other.example' }]);
  for (status of [401, 302, 500, 200]) {
    await assert.rejects(testConnection(next), err => !String(err).includes(next.password) && !!err.code);
  }
  assert.equal(calls.length, 4);
});

const {caseFolders,listNotes,previewNote}=require('../src/integrations/notes');
test('Joplin fragt nur den gewählten Ordner ab, lädt Seiten ohne Texte und prüft beim Einzelabruf die Zugehörigkeit erneut',async t=>{
  const id='a'.repeat(32), folderId=folder.id;
  const cfg={...clip,folderId};
  const item={id,parent_id:folderId,title:'Extern',body:'**Extern**',updated_time:1000,is_shared:0,markup_language:1};
  let changed={},missing=false;
  const calls=provider(t,http,({url})=>{
    if(url.pathname==='/folders')return [200,{items:missing?[{...folder,id:'c'.repeat(32)}]:[folder]}];
    if(url.pathname==='/folders/'+folderId+'/notes'){
      if(url.searchParams.get('page')==='1')return [200,{items:[item],has_more:true}];
      return [200,{items:[{...item,id:'c'.repeat(32),title:'Andere Fassung',updated_time:2000},
        { ...item,is_todo:1 },{ ...item,is_shared:1 },{ ...item,parent_id:'c'.repeat(32) },{ ...item,deleted_time:1 },
        { ...item,is_conflict:1 },{ ...item,encryption_applied:1 },{ ...item,is_locked:1 },{ ...item,markup_language:2 }]}];
    }
    if(url.pathname==='/notes/'+id)return [200,url.searchParams.get('fields').includes('body')?{...item,...changed}:item];
    return [404,{}];
  });
  assert.deepEqual((await listNotes(cfg)).map(n=>n.title),['Andere Fassung','Extern']);
  assert.ok(calls.every(c=>!c.url.searchParams.get('fields').includes('body')));
  assert.deepEqual(await previewNote(cfg,id),{id,title:'Extern',modified:'1970-01-01T00:00:01.000Z',markdown:item.body});
  for(changed of [{parent_id:'c'.repeat(32)},{is_shared:1},{is_conflict:1},{deleted_time:1},
    {body:'The content of this note is locked'}])await assert.rejects(previewNote(cfg,id),{code:'EXTERNAL_NOTE'});
  missing=true;
  await assert.rejects(listNotes(cfg),{code:'INVALID_CONFIG'});
  await assert.rejects(previewNote(cfg,id),{code:'INVALID_CONFIG'});
  assert.ok(calls.every(c=>c.method==='GET'));
});
test('Nextcloud bietet private Kategorien an, prüft neue Unterpfade und ignoriert unpassende oder geteilte Notizen',async t=>{
  const category='Projekt/Ordner 1',cfg={...next,category};
  const record={id:1,title:'Titel',content:'Extern',category,modified:1};
  let changed={};
  const calls=provider(t,https,({url})=>{
    if(url.pathname.endsWith('/notes'))return [200,[record,{...record,id:2,category:'Anderer Fall'},
      {...record,id:3,category:'Geteilt',shareTypes:[3]},{...record,id:4,category:'Geteilt/Unterordner'},
      {...record,id:5,category:'Lesbar',readonly:true},{...record,id:6,category:''}]];
    return [200,url.searchParams.has('exclude')?record:{...record,...changed}];
  });
  const expected=['Anderer Fall',category];
  assert.deepEqual((await caseFolders(next)).map(f=>f.id),expected);
  assert.equal(calls[0].url.searchParams.get('exclude'),'content,title');
  assert.equal((await caseFolders(next,'Neue/Kategorie')).id,'Neue/Kategorie');
  for(const path of ['Geteilt/Unterordner','Geteilt/Neuer Ordner','Lesbar','/A','A//B',' .','A/../B','A/.B','A/ B','A|B',
    'A*B','A?B','A:B','A\\B','x'.repeat(256)])await assert.rejects(caseFolders(next,path),{code:'INVALID_CONFIG'});
  assert.deepEqual(await listNotes(cfg),[{id:'1',title:record.title,modified:'1970-01-01T00:00:01.000Z'}]);
  assert.equal(calls.at(-1).url.searchParams.get('category'),category);
  assert.equal(calls.at(-1).url.searchParams.get('exclude'),'content');
  assert.equal((await previewNote(cfg,'1')).markdown,'Extern');
  for(changed of [{category:'falsch'},{readonly:true},{isShared:true},{shareTypes:[0]}]){
    await assert.rejects(previewNote(cfg,'1'),{code:'EXTERNAL_NOTE'});
  }
  for(changed of [{content:'[Verweis](../file)'},{content:'![Bild](https://example.org)'},{content:'x'.repeat(1048577)}]){
    await assert.rejects(previewNote(cfg,'1'),{code:'INVALID_NOTE'});
  }
  assert.ok(calls.every(c=>c.method==='GET'));
});
