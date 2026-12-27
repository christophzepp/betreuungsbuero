'use strict';

// Keine Serverinstanz und kein Netz. Nur die temporäre SQLite-Datenbank und
// simulierte Antworten an der Transportgrenze der produktiven Adapter.
const {test,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-availability-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'pilot.sqlite'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:'46'.repeat(32)});
const db=require('../src/database');
const {encrypt,decryptStrict}=require('../src/security/crypto');
const sync=require('../src/modules/calendar/sync');
const runner=require('../src/modules/sync/runner');
const account=id=>db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(id);
const token=encrypt('synthetic-access'),refresh=encrypt('synthetic-refresh');
let calls=[];
beforeEach(t=>{
  calls=[];
  t.mock.method(global,'fetch',async()=>{calls.push('unexpected');throw Error('Unerwarteter Transportaufruf.');});
  db.exec('DELETE FROM calendar_events;DELETE FROM todos;DELETE FROM connection_calendars;DELETE FROM calendar_connections;');
  for(const provider of ['microsoft','google']) {
    db.prepare("INSERT INTO calendar_connections (id,provider,calendar_id,task_list_id,client_id,client_secret_encrypted,access_token_encrypted,refresh_token_encrypted) VALUES (?,?,'work','list','test',?,?,?)")
      .run(provider,provider,encrypt('synthetic-secret'),token,refresh);
  }
});
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('Fehlende, leere und beschädigte OAuth-Werte verhindern jeden Kalender- und Aufgabenabruf',async()=>{
  for (const provider of ['microsoft','google']) {
    for(const field of ['refresh_token_encrypted','access_token_encrypted']) {
      for (const value of ['',encrypt(' '),'kein-internes-format']) {
        const c={...account(provider),[field]:value};
        await assert.rejects(sync.fetchEvents(c),{code:'CALENDAR_UNAUTHORIZED'});
        await assert.rejects(sync.fetchTodos(c),{code:'CALENDAR_UNAUTHORIZED'});
      }
    }
  }
  assert.deepEqual(calls,[]);
});
test('Unbekannte oder explizit leere, deaktivierte und abgewählte Ziele fallen nicht auf Altwerte zurück',async()=>{
  assert.throws(()=>sync.listSelectedCalendars('unknown','task'),{code:'CALENDAR_INVALID_TARGET'});
  assert.throws(()=>sync.listSelectedCalendars('microsoft','falsch'),{code:'CALENDAR_INVALID_TARGET'});
  const c=account('microsoft');
  assert.equal(sync.listSelectedCalendars(c.id,'event')[0].remote_id,'work');
  for(const ref of ['',null,' ','..','als-ob',' ungültig','work\n']) {
    await assert.rejects(sync.fetchEvents(c,ref),{code:'CALENDAR_INVALID_TARGET'});
    await assert.rejects(sync.fetchTodos(c,ref),{code:'CALENDAR_INVALID_TARGET'});
  }
  db.exec("INSERT INTO connection_calendars(id,connection_id,kind,remote_id,selected) VALUES('e','microsoft','event','work',0),('t','microsoft','task','list',0)");
  assert.deepEqual(sync.listSelectedCalendars(c.id,'event'),[]);
  await assert.rejects(sync.fetchEvents(c),{code:'CALENDAR_INVALID_TARGET'});
  await assert.rejects(sync.fetchTodos(c),{code:'CALENDAR_INVALID_TARGET'});
  db.exec("UPDATE calendar_connections SET enabled=0 WHERE id='microsoft'");
  await assert.rejects(sync.fetchEvents(c),{code:'CALENDAR_UNAUTHORIZED'});
  await assert.rejects(sync.fetchTodos(account(c.id)),{code:'CALENDAR_UNAVAILABLE'});
  assert.deepEqual(calls,[]);
});
test('Autorisierungsfehler ist kein Leerbestand. Lokale Verknüpfungen bleiben unverändert, andere Konten laufen weiter.',async()=>{
  db.exec("UPDATE calendar_connections SET refresh_token_encrypted='' WHERE id='microsoft'");
  db.exec("INSERT INTO calendar_events(id,title,start_at,end_at,source,connection_id,calendar_ref,external_uid) VALUES('e','Intern','2028-07-14T09:00','2028-07-14T10:00','microsoft','microsoft','work','external-event')");
  db.exec("INSERT INTO todos(id,title,source,connection_id,calendar_ref,external_uid) VALUES('t','Intern','microsoft','microsoft','list','external-task')");
  global.fetch.mock.mockImplementation(async url=>{calls.push(new URL(url).hostname);return Response.json({items:[]});});
  const events=await runner.syncEvents(null),tasks=await runner.syncTodos(null);
  assert.equal(events.errors.length,1);
  assert.equal(tasks.errors.length,1);
  assert.equal(calls.length,2);
  assert.ok(calls.every(host=>host.endsWith('.googleapis.com')));
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='calendar_plan_links'").get()) {
    assert.equal(db.prepare('SELECT count(*) n FROM calendar_plan_links').get().n,0);
  }
  assert.equal(db.prepare('SELECT title FROM calendar_events').get().title,'Intern');
  assert.equal(db.prepare('SELECT title FROM todos').get().title,'Intern');
});
test('Nur ein erfolgreiches leeres Ergebnis zählt als leer',async()=>{
  global.fetch.mock.mockImplementation(async()=>Response.json({value:[]}));
  assert.deepEqual(await sync.fetchEvents(account('microsoft')),[]);
  assert.deepEqual(await sync.fetchTodos(account('microsoft')),[]);
  global.fetch.mock.mockImplementation(async()=>Response.json({value:[]},{status:403}));
  await assert.rejects(sync.fetchEvents(account('microsoft')));
  await assert.rejects(sync.fetchTodos(account('microsoft')));
});
test('Microsoft-Refresh auf Seite eins gilt auf der Folgeseite und im nächsten Abruf. Rotierte Werte bleiben verschlüsselt.',async()=>{
  const c=account('microsoft');
  let rotations=0;
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    const target=new URL(url);
    if (opts.method==='POST') {
      rotations++;
      assert.equal(opts.body.get('refresh_token'),'synthetic-refresh');
      return Response.json({access_token:'access-2',refresh_token:'refresh-2',expires_in:3600});
    }
    calls.push(opts.headers.Authorization);
    if (calls.length===1) return new Response('',{status:401});
    if (target.pathname.endsWith('/events')) return Response.json({value:[]});
    if (!target.search) return Response.json({value:[{id:'one',title:'Eins',status:'notStarted'}],'@odata.nextLink':url+'?$skiptoken=two'});
    return Response.json({value:[{id:'two',title:'Zwei',status:'completed'}]});
  });
  assert.deepEqual((await sync.fetchTodos(c)).map(x=>x.uid),['one','two']);
  assert.deepEqual(await sync.fetchEvents(c),[]);
  assert.equal(rotations,1);
  assert.deepEqual(calls,['Bearer synthetic-access','Bearer access-2','Bearer access-2','Bearer access-2']);
  const fresh=account('microsoft');
  assert.equal(decryptStrict(fresh.access_token_encrypted),'access-2');
  assert.equal(decryptStrict(fresh.refresh_token_encrypted),'refresh-2');
  assert.equal(c.access_token_encrypted,fresh.access_token_encrypted);
  assert.equal(c.refresh_token_encrypted,fresh.refresh_token_encrypted);
  assert.ok(Date.parse(fresh.token_expires_at)>Date.now());
});
test('Google behält ohne Rotation den bisherigen Refresh-Token und verwendet beim nächsten Abruf den neuen Zugriff',async()=>{
  const c=account('google');
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    if (opts.method==='POST') return Response.json({access_token:'access-3',expires_in:3600});
    calls.push(opts.headers.Authorization);
    if (calls.length===1) return new Response('',{status:401});
    return Response.json({items:[{id:'one'}]});
  });
  assert.deepEqual((await sync.fetchTodos(c)).map(x=>x.uid),['one']);
  assert.deepEqual((await sync.fetchTodos(c)).map(x=>x.uid),['one']);
  assert.deepEqual(calls,['Bearer synthetic-access','Bearer access-3','Bearer access-3']);
  assert.equal(account('google').refresh_token_encrypted,refresh);
});
test('Weder verspäteter Refresh noch leere Antwort überschreiben eine bestehende Autorisierung',async()=>{
  const c=account('microsoft'),replacement=encrypt('replacement');
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    if (opts.method!=='POST') return new Response('',{status:401});
    db.prepare("UPDATE calendar_connections SET refresh_token_encrypted=? WHERE id='microsoft'").run(replacement);
    return Response.json({access_token:'late-token',refresh_token:'late-refresh'});
  });
  await assert.rejects(sync.fetchTodos(c),{code:'CALENDAR_UNAVAILABLE'});
  assert.equal(account(c.id).refresh_token_encrypted,replacement);
  assert.equal(account(c.id).access_token_encrypted,token);
  global.fetch.mock.mockImplementation(async(url,opts)=>opts.method==='POST'?Response.json({}):new Response('',{status:401}));
  await assert.rejects(sync.fetchTodos(account('google')),{code:'CALENDAR_UNAUTHORIZED'});
  assert.equal(account('google').access_token_encrypted,token);
});

test('Wird die Berechtigung während des Abrufs entzogen, bleibt auch ein gültiger Antwortkörper ohne Wirkung',async()=>{
  const conn=account('microsoft');
  global.fetch.mock.mockImplementation(async()=>{
    db.exec("UPDATE calendar_connections SET refresh_token_encrypted='' WHERE id='microsoft'");
    return Response.json({value:[]});
  });
  await assert.rejects(sync.fetchEvents(conn),{code:'CALENDAR_UNAUTHORIZED'});
});
