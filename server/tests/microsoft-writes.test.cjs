'use strict';

// Keine Serverinstanz und kein Netz. Nur die temporäre SQLite-Datenbank und
// simulierte Antworten an der Transportgrenze der produktiven Adapter.
const {test,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'.ms-availability-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'pilot.sqlite'),
  DOCUMENTS_DATA_ROOT:path.join(root,'docs'),ENCRYPTION_KEY:'46'.repeat(32)});
const db=require('../src/database');
const {encrypt,decryptStrict}=require('../src/security/crypto');
const sync=require('../src/modules/calendar/sync');
const account=(id='microsoft')=>db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(id);
const token=encrypt('synthetic-access'),refresh=encrypt('synthetic-refresh');
const event={title:'Termin',startAt:'2035-09-10T09:00',endAt:'2035-09-10T09:30'};
const todo={title:'Aufgabe',dueAt:'2035-09-10T09:00'};
const operations=[
  ['POST', c=>sync.pushEvent(c,event),'/me/calendars/work/events'],
  ['POST', c=>sync.pushTodo(c,todo),'/me/todo/lists/list/tasks'],
  ['PATCH',c=>sync.pushEvent(c,{...event,uid:'e'}),'/me/events/e'],
  ['PATCH',c=>sync.pushTodo(c,{...todo,uid:'t'}),'/me/todo/lists/list/tasks/t'],
  ['DELETE',c=>sync.deleteRemoteEvent(c,{external_uid:'e',calendar_ref:'work'}),'/me/events/e'],
  ['DELETE',c=>sync.deleteRemoteTodo(c,{external_uid:'t',calendar_ref:'list'}),'/me/todo/lists/list/tasks/t']
];
const success=(method,path)=>method==='DELETE'?new Response(null,{status:204}):
  method==='PATCH'?Response.json({id:path.split('/').pop()}):Response.json({id:'answer'},{status:201});
let calls=[];
beforeEach(t=>{
  calls=[];
  t.mock.method(global,'fetch',async()=>{calls.push('unexpected');throw Error('Unerwarteter Transportaufruf.');});
  db.exec('DELETE FROM calendar_events;DELETE FROM todos;DELETE FROM connection_calendars;DELETE FROM calendar_connections;');
  db.prepare("INSERT INTO calendar_connections (id,provider,calendar_id,task_list_id,client_id,client_secret_encrypted,access_token_encrypted,refresh_token_encrypted) VALUES ('microsoft','microsoft','work','list','test',?,?,?)")
    .run(encrypt('synthetic-secret'),token,refresh);
});
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true});});

test('Alle sechs Schreibwege speichern beide erneuerten Token vor dem einzigen Wiederholungsversuch',async()=>{
  const c=account();
  for(const [method,mutate,path] of operations) {
    const previous=decryptStrict(c.refresh_token_encrypted);
    const key=method+path;
    const sent=[];
    global.fetch.mock.mockImplementation(async(url,opts)=>{
      const target=new URL(url);
      if (target.hostname==='login.microsoftonline.com') {
        assert.equal(opts.body.get('refresh_token'),previous);
        sent.push('refresh');
        return Response.json({access_token:'access'+key,refresh_token:'refresh'+key});
      }
      assert.equal(target.pathname,'/v1.0'+path);
      assert.equal(opts.method,method);
      sent.push(method);
      if (sent.length===1) return new Response(null,{status:401});
      assert.equal(opts.headers.Authorization,'Bearer access'+key);
      assert.equal(decryptStrict(account().access_token_encrypted),'access'+key);
      assert.equal(decryptStrict(account().refresh_token_encrypted),'refresh'+key);
      return success(method,path);
    });
    const result=await mutate(c);
    assert.deepEqual(sent,[method,'refresh',method]);
    if (method!=='DELETE') assert.equal(result.uid,method==='PATCH'?path.split('/').pop():'answer');
    assert.equal(c.access_token_encrypted,account().access_token_encrypted);
    assert.equal(c.refresh_token_encrypted,account().refresh_token_encrypted);
  }
});

test('Parallele Anmeldung vor der Tokenantwort verhindert erneute POST-, PATCH- und DELETE-Aufrufe',async()=>{
  for(const [method,mutate] of operations) {
    const c=account();
    const replacement=encrypt('new-login'),replacementRefresh=encrypt('new-refresh');
    const sent=[];
    global.fetch.mock.mockImplementation(async(url,opts)=>{
      if (new URL(url).hostname==='login.microsoftonline.com') {
        db.prepare('UPDATE calendar_connections SET access_token_encrypted=?,refresh_token_encrypted=?').run(replacement,replacementRefresh);
        sent.push('refresh');
        return Response.json({access_token:'late',refresh_token:'outdated'});
      }
      sent.push(opts.method);
      return new Response(null,{status:401});
    });
    await assert.rejects(mutate(c),{code:'CALENDAR_UNAVAILABLE'});
    assert.deepEqual(sent,[method,'refresh']);
    assert.equal(account().access_token_encrypted,replacement);
    assert.equal(account().refresh_token_encrypted,replacementRefresh);
    await assert.rejects(mutate(c),{code:'CALENDAR_UNAUTHORIZED'});
    assert.deepEqual(sent,[method,'refresh']);
  }
});

test('Erfolgreiche Schreibantwort nach paralleler Anmeldung wird weder neu zugeordnet noch nochmals gesendet',async()=>{
  for(const [method,mutate,path] of operations) {
    const c=account(),replacement=encrypt('new-login');
    const sent=[];
    global.fetch.mock.mockImplementation(async(url,opts)=>{
      sent.push(opts.method);
      db.prepare('UPDATE calendar_connections SET access_token_encrypted=?').run(replacement);
      return success(method,path);
    });
    await assert.rejects(mutate(c),{code:'CALENDAR_UNAUTHORIZED'});
    assert.deepEqual(sent,[method]);
    assert.equal(account().access_token_encrypted,replacement);
  }
});

test('Löschen einer Aufgabe verwendet deren ausgewählte Liste. Abwahl nach dem ersten Versuch verhindert Wiederholung.',async()=>{
  db.exec("INSERT INTO connection_calendars(id,connection_id,kind,remote_id,selected) VALUES('t','microsoft','task','list',1),('extra','microsoft','task','second/list',1)");
  const c=account(),row={external_uid:'id',calendar_ref:'second/list'};
  global.fetch.mock.mockImplementation(async(url,opts)=>{
    if (new URL(url).hostname==='login.microsoftonline.com') {
      db.exec("UPDATE connection_calendars SET selected=0 WHERE id='extra'");
      return Response.json({access_token:'updated'});
    }
    calls.push([opts.method,new URL(url).pathname]);
    return new Response(null,{status:401});
  });
  await assert.rejects(sync.deleteRemoteTodo(c,row),{code:'CALENDAR_INVALID_TARGET'});
  assert.deepEqual(calls,[['DELETE','/v1.0/me/todo/lists/second%2Flist/tasks/id']]);
  assert.equal(account().refresh_token_encrypted,refresh);
});

test('HTTP-Fehler, fehlende IDs und fremde PATCH-Bestätigungen sind kein Erfolg und lösen keine Neuanlage aus',async()=>{
  for(const [method,mutate] of operations) {
    const invalid=[
      ...[403,404,409,412,429,500,503].map(status=>Response.json({error:{message:'unvertrauenswürdig'}},{status})),
      Response.json({id:'other'},{status:202}),Response.json({id:'other'},{status:206}),
      Response.json({}),Response.json({id:' '}),Response.json({id:'..'}),Response.json({id:42}),
      Response.json({id:'ok',error:{message:'unvertrauenswürdig'}}),new Response('kein JSON')
    ];
    if (method!=='DELETE') invalid.push(new Response(null,{status:204}));
    if (method==='PATCH') invalid.push(Response.json({id:'other'}));
    for (const response of invalid) {
      const sent=[];
      global.fetch.mock.mockImplementation(async(url,opts)=>{sent.push(opts.method);return response;});
      await assert.rejects(mutate(account()),error=>{
        assert.match(error.message,/nicht eindeutig bestätigt/);
        assert.doesNotMatch(error.message,/unvertrauenswürdig/);
        return true;
      });
      assert.deepEqual(sent,[method]);
    }
  }
  const unexpected=[];
  global.fetch.mock.mockImplementation(async(url,opts)=>{unexpected.push(opts.method);return Response.json({id:'answer'});});
  for (const uid of [undefined,null,'',' ','.','..']) {
    await assert.rejects(sync.pushEvent(account(),{...event,uid}),/nicht eindeutig bestätigt/);
    await assert.rejects(sync.pushTodo(account(),{...todo,uid}),/nicht eindeutig bestätigt/);
  }
  assert.deepEqual(unexpected,[]);
});
