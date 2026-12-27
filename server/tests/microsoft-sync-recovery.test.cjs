'use strict';
// Echte Datenbank, Warteschlange und Microsoft-Adapter. Es gibt keinen Netzwerkzugriff.
const {test,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-recovery-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'pilot.sqlite'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:'46'.repeat(32)});
const db=require('../src/database');
const {encrypt}=require('../src/security/crypto');
const plan=require('../src/modules/calendar/plan-links');
const outbox=require('../src/modules/calendar/status-sync');
const runner=require('../src/modules/sync/runner');
const sync=require('../src/modules/calendar/sync');
const id='7183e900-45af-4948-afeb-84714321afa2';
const row=()=>plan.local('event',id);
const link=()=>plan.get('event',id);
const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
const job=()=>db.prepare('SELECT * FROM calendar_status_sync WHERE local_id=?').get(id);
const remote=(payload,extra={})=>({...payload,id:'outlook',...extra,'@odata.etag':'version-1'});
db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'eins','x',1,1,1)");
db.prepare("INSERT INTO calendar_connections(id,provider,enabled,owner_user_id,calendar_id,access_token_encrypted,refresh_token_encrypted) VALUES('ms','microsoft',1,1,'work',?,?)")
  .run(encrypt('access'),encrypt('refresh'));
beforeEach(t=>{
  db.exec('DELETE FROM calendar_plan_links;DELETE FROM calendar_status_sync;DELETE FROM calendar_events;');
  db.prepare("INSERT INTO calendar_events(id,title,start_at,end_at,all_day,source,connection_id,calendar_ref) VALUES(?,'Test','2031-02-11T00:00:00','2031-02-12T00:00:00',1,'microsoft','ms','work')").run(id);
  plan.create('event',row(),1);
  t.mock.method(global,'fetch',async()=>Response.json({error:'unexpected'},{status:400}));
});
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('Nur eine Sendung trotz Antwortverlust. Passende Transaktionskennung bestätigt, gleicher fremder Termin bleibt eigenständig',async()=>{
  let posts=0,body;
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    if (opts.method==='POST') { posts++;body=JSON.parse(opts.body);throw Error('Antwort verloren'); }
    return Response.json({value:[remote(body,{id:'separat',transactionId:'anderer-auftrag'}),remote(body)]});
  });
  outbox.enqueue('event','create',row(),'',1);
  await outbox.drain();
  assert.equal(body.transactionId,id);
  assert.equal(link().status,'uncertain');
  // Simuliert einen Absturz der Vorgängerversion vor dem Aktualisieren der Zuordnung.
  db.prepare("UPDATE calendar_plan_links SET status='pending' WHERE local_id=?").run(id);
  assert.deepEqual((await runner.syncEvents(1)).errors,[]);
  assert.equal(link().status,'synced');
  assert.equal(job(),undefined);
  assert.equal(row().external_uid,'outlook');
  assert.equal(row().external_etag,'version-1');
  assert.equal(count('calendar_events'),2);
  assert.deepEqual((await runner.syncEvents(1)).errors,[]);
  assert.equal(count('calendar_events'),2);
  assert.equal(posts,1);
});
test('Mehrdeutige Transaktionskennungen, geänderter Inhalt und bereits zugeordnete Kennungen bestätigen keinen Auftrag',async t=>{
  let payload,items=[];
  t.mock.method(sync,'pushEvent',async(c,data)=>{payload=data;throw Error('offline');});
  t.mock.method(sync,'fetchEvents',async()=>items);
  outbox.enqueue('event','create',row(),'',1);
  await outbox.drain();
  const actual={...payload,uid:'eins',transactionId:id};
  items=[actual,{...actual,uid:'zwei'}];
  assert.ok((await runner.syncEvents(1)).errors.length);
  assert.equal(count('calendar_events'),1);
  assert.equal(job().state,'uncertain');
  items=[{...actual,title:'geändert'}];
  await runner.syncEvents(1);
  assert.equal(count('calendar_events'),1);
  assert.equal(job().state,'uncertain');
  db.exec("INSERT INTO calendar_events(id,title,start_at,end_at,source,connection_id,calendar_ref,external_uid) VALUES('anderer','Alt','2031-02-11T00:00:00','2031-02-12T00:00:00','microsoft','ms','work','eins')");
  items=[actual];
  await runner.syncEvents(1);
  assert.equal(row().external_uid,'');
  assert.equal(job().state,'uncertain');
  assert.equal(count('calendar_events'),2);
});
test('404 beim Lesen der Liste bestätigt keine Löschung und löst kein DELETE aus',async()=>{
  const data=plan.external('event',row(),1);
  db.prepare("UPDATE calendar_events SET external_uid='zu-loeschen' WHERE id=?").run(id);
  plan.confirm('event',id,{uid:'zu-loeschen'},data);
  outbox.enqueue('event','delete',row(),'',1);
  db.prepare('DELETE FROM calendar_events WHERE id=?').run(id);
  const methods=[];
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    methods.push(opts.method||'GET');
    return Response.json({error:'nicht gefunden'},{status:404});
  });
  await outbox.drain();
  assert.deepEqual(methods,['GET']);
  assert.equal(job().state,'pending');
  assert.equal(link().status,'pending');
});
test('Eine eindeutige Ablehnung bleibt wiederholbar, ein unklarer Netzfehler sperrt Wiederholung',async()=>{
  const states=[];
  global.fetch.mock.mockImplementation(async()=>{
    states.push([job().state,link().status]);
    if (states.length===1) return Response.json({error:{message:'Ablehnung'}},{status:403});
    throw Error('Verbindung abgebrochen');
  });
  outbox.enqueue('event','create',row(),'',1);
  await outbox.drain();
  assert.equal(link().status,'pending');
  await outbox.drain();
  await outbox.drain();
  assert.equal(link().status,'uncertain');
  assert.deepEqual(states,[['uncertain','uncertain'],['uncertain','uncertain']]);
});
