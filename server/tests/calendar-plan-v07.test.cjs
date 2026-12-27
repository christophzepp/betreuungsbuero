'use strict';

// Isolierter Pilot. Der HTTP-Server hört nur am Loopback. Künstliche Fälle,
// eine eigene SQLite-Datei und vollständig ersetzte Netzfunktionen.
const { test,before,after }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-pilot-'));
process.env.DB_PATH=path.join(root,'pilot.sqlite');
process.env.RUNTIME_ROOT=root;
process.env.DOCUMENTS_DATA_ROOT=path.join(root,'docs');
process.env.ENCRYPTION_KEY='45'.repeat(32);
process.env.PUBLIC_BASE_URL='https://buero.example.invalid';
const db=require('../src/database');
const sync=require('../src/modules/calendar/sync');
const plan=require('../src/modules/calendar/plan-links');
const outbox=require('../src/modules/calendar/status-sync');
const runner=require('../src/modules/sync/runner');
const app=require('express')(), cases=require('../src/modules/cases/routes');
const work={connectionId:'work',calendarRef:'work-events'};
const tasks={connectionId:'work',calendarRef:'work-tasks'};
const preferences={version:1,localCalendar:true,localTasks:true,defaultCalendar:work,defaultTasks:null};
let server,origin;
const remote={event:new Map(),task:new Map()};
const sent=[],removed=[];
function push(kind,conn,entry) {
  const uid=entry.uid || (kind==='event'?entry.requestId.replace(/-/g,''):'task-'+entry.requestId);
  const old=remote[kind].get(uid);
  if (entry.etag && entry.etag!==old?.etag) throw Object.assign(Error('Geändert'),{status:412});
  const data={...entry,uid,etag:'v'+(sent.length+1),ref:entry.calendarRef};
  sent.push(data);
  remote[kind].set(uid,data);
  return data;
}
function remove(kind,conn,row) {
  removed.push(row.external_uid);
  remote[kind].delete(row.external_uid);
}
const read=(kind,ref)=>Array.from(remote[kind].values()).filter(row=>row.ref===ref);
before(async()=>{
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'eins','x',1,1,1),(2,'zwei','x',0,1,1)");
  db.exec("INSERT INTO cases(id,label,owner_user_id) VALUES('a','Künstlicher Name',1),('b','Künstlicher Name',2),('c','Ohne Zuständigkeit',NULL)");
  db.exec("INSERT INTO calendar_connections(id,provider,enabled,display_name,owner_user_id,visibility,deadline_export) VALUES('work','google',1,'Arbeitskonto',1,'public',1)");
  db.exec("INSERT INTO connection_calendars(id,connection_id,kind,remote_id,name,selected) VALUES('e','work','event','work-events','Arbeit',1),('t','work','task','work-tasks','Aufgaben',1),('o','work','event','other','Andere',1)");
  sync.pushEvent=async(c,e)=>push('event',c,e);
  sync.pushTodo=async(c,e)=>push('task',c,e);
  sync.deleteRemoteEvent=async(c,r)=>remove('event',c,r);
  sync.deleteRemoteTodo=async(c,r)=>remove('task',c,r);
  sync.fetchEvents=async(c,r)=>read('event',r);
  sync.fetchTodos=async(c,r)=>read('task',r);
  app.use(require('express').json(),(req,res,next)=>{
    const actor=Number(req.get('Actor') || 1);
    req.session={userId:actor,mode:'online',isAdmin:actor===1,canEditCases:true,canViewCases:true,displayName:'Prüfung'};
    next();
  });
  app.use('/api/cases',cases);
  app.use('/api/calendar',require('../src/modules/calendar/routes'));
  app.use('/api/todos',require('../src/modules/calendar/todo-routes'));
  await new Promise(resolve=>{ server=app.listen(0,'127.0.0.1',resolve); });
  origin='http://127.0.0.1:'+server.address().port+'/api/';
});
after(async()=>{
  await outbox.drain();
  if (server) await new Promise(done=>server.close(done));
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});
async function call(path,body,method=body?'POST':'GET',actor=1) {
  const response=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',Actor:String(actor)},body:JSON.stringify(body)});
  return {...await response.json(),status:response.status};
}
function ok(result,status=200) { assert.equal(result.status,status,result.error);return result; }
const make=(id,extra={})=>({id,title:'Vertraulicher Bericht '+id,category:'jahresbericht',dueDate:'2028-02-29',
  note:'Interne Diagnose',status:'offen',...extra});
const save=(deadline,expected=null,extra={},actor=1,caseId='a')=>call('calendar/deadlines/'+caseId+'/'+deadline.id,{deadline,expected,...extra},'PUT',actor);
const get=async id=>ok(await call('calendar/deadlines/a/'+id)).deadline;
const pref=value=>call('calendar/source-preferences',{prefs:value},'PUT');
const target=(value,kind='event',extra={})=>call('calendar/privacy',{...(kind==='event'?work:tasks),kind,audience:value,...extra},'PUT');
const review=async()=>ok(await call('calendar/sync-review')).items;
const event=id=>plan.local('event',id);
const task=id=>plan.local('task',id);
const count=(table)=>db.prepare('SELECT count(*) n FROM '+table).get().n;

test('Ohne Ziel genau ein interner Termin, ohne Fälligkeit keine Kopie. Nur die spätere persönliche Zielwahl liefert nach.',async()=>{
  const a=ok(await save(make('pending')));
  assert.equal(a.syncStatus,'missing-target');
  assert.equal(event(a.deadline.calEventId).all_day,1);
  assert.equal(a.deadline.todoId,'');
  assert.equal((await review())[0].id,a.deadline.calEventId);
  const b=ok(await save(make('without',{dueDate:''})));
  assert.equal(b.deadline.calEventId,'');
  await runner.syncEvents(null);
  assert.equal(sent.length,0);
  assert.equal(ok(await pref(preferences)).resumed,1);
  await outbox.drain();
  assert.equal(sent.length,1);
  assert.equal(sent[0].title,'Frist');
  assert.ok(sent[0].free);
  assert.equal(count('calendar_events'),1);
  assert.equal(count('todos'),0);
  assert.equal(event(a.deadline.calEventId).calendar_ref,work.calendarRef);
  assert.equal(ok(await pref(preferences)).resumed,0);
  assert.equal((await save(make('pending'))).status,409);
  assert.equal((await save(make('blocked'),null,{},2)).status,403);
  const c=ok(await save(make('no-owner',{dueDate:''}),null,{},1,'c'));
  assert.equal(c.deadline.responsibleUserId,1);
});
test('Vorschau trennt Ziele, Fallkürzel, Namensfreigabe, Ort, Link und Gäste',async()=>{
  const sample={kind:'event',caseId:'a',title:'Hausbesuch Diagnose',location:'Privatadresse',description:'Vertraulich',allowLocation:true,includeLink:true};
  const preview=async args=>ok(await call('calendar/preview',{...sample,...args})).preview;
  assert.equal((await preview()).title,'Bürotermin');
  ok(await target('trusted'));
  const coded=await preview();
  assert.match(coded.title,/^\[B-[A-F0-9]+\] Hausbesuch$/);
  assert.ok(coded.description.includes(coded.caseCode));
  assert.ok(coded.description.includes('https://buero.example.invalid/#calendar'));
  assert.equal(coded.location,sample.location);
  assert.notEqual(coded.caseCode,(await preview({caseId:'b'})).caseCode);
  assert.equal((await preview({calendarRef:'other',connectionId:'work'})).display,'neutral');
  assert.equal((await preview({...tasks,kind:'task'})).display,'neutral');
  ok(await target('trusted','event',{display:'name'}));
  const named=await preview();
  assert.match(named.title,/Künstlicher Name/);
  assert.match(named.description,/Künstlicher Name/);
  for (const guest of [{hasGuests:true},{guests:['x']},{attendees:['x']}]) {
    const clean=await preview(guest);
    assert.equal(clean.display,'neutral');
    assert.doesNotMatch(JSON.stringify(clean),/Künstlicher|Diagnose|Vertraulich|Privatadresse|B-|https:/);
  }
  assert.equal((await call('calendar/privacy',{...work,kind:'event',audience:'trusted'},'PUT',2)).status,403);
  assert.equal((await call('calendar/preview',sample,'POST',2)).status,403);
  ok(await target('trusted'));
});
test('Zehn Fristen ergeben zehn freie Termine, keine Aufgaben und keine künstliche Bearbeitungsdauer',async()=>{
  const n=sent.length;
  for(let i=0;i<10;i++) {
    const {deadline}=ok(await save(make('ten'+i,{dueTime:i<8?'':'13:45',critical:i===0,officeDeadline:i===0})));
    const row=event(deadline.calEventId);
    assert.equal(row.start_at,i<8?'2028-02-29T00:00:00':'2028-02-29T13:45:00');
    assert.equal(row.end_at,i<8?'2028-03-01T00:00:00':row.start_at);
    assert.deepEqual(deadline.warningDays,[7,1,0]);
    assert.equal(deadline.warningTime,'08:00');
    assert.equal(deadline.todoId,'');
  }
  await outbox.drain();
  const actual=sent.slice(n);
  assert.equal(actual.length,10);
  assert.equal(new Set(actual.map(x=>x.uid)).size,10);
  assert.equal(actual.filter(x=>x.allDay).length,8);
  assert.ok(actual.every(x=>x.free && x.title.includes('[B-') && !/Diagnose|Vertraulicher/.test(x.description)));
  assert.equal(count('todos'),0);
  const prior=await get('ten0');
  const flag=ok(await save({...prior,officeDeadline:false},prior));
  assert.ok(flag.deadline.critical);
  assert.equal(flag.deadline.calEventId,prior.calEventId);
  await runner.syncEvents(1); await runner.syncTodos(1);
  assert.equal(sent.length,n+10);
  assert.equal(count('todos'),0);
  assert.equal(plan.get('event',prior.calEventId).status,'synced');
  const dto=ok(await call('calendar/events')).events.find(x=>x.id===prior.calEventId);
  assert.equal(dto.deadlineId,prior.id);
  assert.ok(dto.isFrist && dto.free && dto.caseDisplay.includes(dto.caseCode));
  assert.equal((await call('calendar/events/'+dto.id,{title:'Fremd'},'PUT')).status,409);
  assert.equal((await save({...prior,critical:false},prior)).status,409);
});

test('Zeit und Ort am Einzeltermin ändern sich gemeinsam. Fremde Titel, Friständerungen und Löschungen brauchen eine Entscheidung.',async()=>{
  const body={title:'Besprechung Vertraulich',description:'Notiz',location:'intern',startAt:'2028-07-01T10:00',endAt:'2028-07-01T11:00',
    caseId:'a',clientRequestId:'syncable'};
  const a=ok(await call('calendar/events',body),201).event;
  const again=ok(await call('calendar/events',body),201).event;
  assert.equal(again.id,a.id);
  assert.equal((await call('calendar/events',{...body,title:'Andere Anfrage'})).status,409);
  await outbox.drain();
  const uid=event(a.id).external_uid;
  Object.assign(remote.event.get(uid),{startAt:'2028-07-01T11:00:00Z',endAt:'2028-07-01T12:00:00Z',etag:'moved'});
  const fr=await get('ten1'), other=await get('ten2');
  Object.assign(remote.event.get(event(fr.calEventId).external_uid),{startAt:'2028-03-05T00:00:00',endAt:'2028-03-06T00:00:00',etag:'edited'});
  remote.event.delete(event(other.calEventId).external_uid);
  await runner.syncEvents(null);
  assert.equal(event(a.id).start_at,'2028-07-01T13:00:00');
  assert.equal(event(a.id).location,'intern');
  assert.equal(event(a.id).title,body.title);
  assert.equal(event(fr.calEventId).start_at,'2028-02-29T00:00:00');
  assert.equal((await get(fr.id)).status,'offen');
  assert.equal(plan.get('event',fr.calEventId).status,'review');
  assert.equal(plan.get('event',other.calEventId).status,'review');
  assert.ok(event(other.calEventId));
  Object.assign(remote.event.get(uid),{location:'Externer Ort',etag:'place'});
  await runner.syncEvents(1);
  assert.equal(event(a.id).location,'Externer Ort');
  Object.assign(remote.event.get(uid),{title:'Fremder Titel',description:'Fremde Notiz',startAt:'2028-07-01T12:45',etag:'different'});
  await runner.syncEvents(null);
  const item=(await review()).find(r=>r.id===a.id);
  assert.equal(item.local.title,body.title);
  assert.equal(item.remote.title,'Fremder Titel');
  assert.equal((await call('calendar/sync-review/event/'+a.id,{version:'veraltet',choice:'keep'})).status,409);
  ok(await call('calendar/sync-review/event/'+a.id,{version:item.version,choice:'time'}));
  await runner.syncEvents(null);
  assert.equal(event(a.id).start_at,'2028-07-01T12:45:00');
  assert.equal(event(a.id).description,'Notiz');
  assert.equal(plan.get('event',a.id).status,'held');
});
test('Berechtigte Aufgabe und eigenständige Wiedervorlage übernehmen nur den Status, auch bei erneutem Abruf',async()=>{
  const local=ok(await call('todos',{caseId:'a',title:'Nur intern'}),201).todo;
  assert.equal(task(local.id).connection_id,null);
  for(const itemType of ['task','followup']) {
    const t=ok(await call('todos',{...tasks,caseId:'a',title:'Geheim',description:'Notiz',dueAt:'2028-02-29',itemType,
      sourceType:'case',sourceId:'a'}),201).todo;
    await outbox.drain();
    const uid=task(t.id).external_uid;
    const remoteTodo=remote.task.get(uid);
    assert.equal(remoteTodo.title,'Aufgabe');
    Object.assign(remoteTodo,{done:true,etag:'changed-1'});
    const n=count('case_doku_entries');
    await runner.syncTodos(null);
    await runner.syncTodos(null);
    assert.equal(task(t.id).done,1);
    assert.equal(task(t.id).description,'Notiz');
    assert.equal(count('case_doku_entries'),n+1);
    Object.assign(remoteTodo,{done:false,etag:'changed-2'});
    await runner.syncTodos(1);
    assert.equal(task(t.id).done,0);
    const current=(await call('todos')).todos.find(r=>r.id===t.id);
    ok(await call('todos/'+t.id+'/status',{done:true,statusVersion:current.statusVersion},'PATCH'));
    await outbox.drain();
    assert.equal(remote.task.get(uid).done,true);
    assert.equal(remote.task.get(uid).title,'Aufgabe');
  }
});
test('Verschobene Fristserie erhält den ursprünglichen Anker. Nur eine Folgefrist, keine Aufgaben. Zeitblock bleibt erhalten.',async()=>{
  const entry=ok(await save(make('series',{interval:'weekly',dueDate:'2028-05-01',warningDays:[2,0],warningTime:'07:00'})));
  await outbox.drain();
  const fr=entry.deadline;
  const moved=ok(await save({...fr,dueDate:'2028-05-03'},fr)).deadline;
  assert.equal(moved.calEventId,fr.calEventId);
  assert.equal(moved.occurrenceDate,'2028-05-01');
  await outbox.drain();
  const block={caseId:'a',title:'Bearbeiten',blockType:'deadline',blockId:fr.id,startAt:'2028-04-28T09:00',endAt:'2028-04-28T09:30'};
  assert.equal((await call('calendar/events',{...block,blockId:'fremd'})).status,409);
  const b=ok(await call('calendar/events',block),201).event;
  await outbox.drain();
  const finish=()=>call('cases/a/stammdaten/fristen/'+fr.id+'/status',{expected:moved,done:true},'PATCH');
  const results=await Promise.all([finish(),finish()]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  const next=results.find(r=>r.status===200).fristen.filter(x=>x.previousId===fr.id);
  assert.equal(next.length,1);
  assert.equal(next[0].dueDate,'2028-05-08');
  assert.equal(next[0].warningTime,'07:00');
  assert.equal(next[0].todoId,'');
  await outbox.drain();
  assert.ok(event(b.id));
  assert.equal((await call('calendar/events/'+b.id,{startAt:'2028-04-28T09:05'},'PUT')).status,409);
  assert.equal((await call('calendar/events/'+b.id,{},'DELETE')).status,409);
  ok(await call('calendar/events/'+b.id,{confirmBlock:true},'DELETE'));
  await outbox.drain();
  assert.ok(event(next[0].calEventId));
  assert.equal((await get(next[0].id)).dueDate,'2028-05-08');
});
test('Unklare Google-Anlage wird mit eigener ID aus dem Zielbestand bestätigt. Ein fremder gleicher Termin bleibt unabhängig.',async t=>{
  const before=sent.length;
  t.mock.method(sync,'pushEvent',async(c,e)=>{ push('event',c,e);throw new Error('Bestätigung verloren'); });
  const a=ok(await save(make('uncertain')));
  await outbox.drain();
  const id=a.deadline.calEventId;
  assert.equal(plan.get('event',id).status,'uncertain');
  const actual=sent.at(-1);
  remote.event.set('other-uid',{...actual,uid:'other-uid',title:'Unabhängig'});
  await runner.syncEvents(null);
  await runner.syncEvents(null);
  assert.equal(sent.length,before+1);
  assert.equal(event(id).external_uid,actual.uid);
  assert.equal(plan.get('event',id).status,'synced');
  assert.equal(db.prepare("SELECT count(*) n FROM calendar_events WHERE external_uid=?").get(actual.uid).n,1);
  assert.ok(db.prepare("SELECT 1 FROM calendar_events WHERE external_uid='other-uid'").get());
});


test('Ohne lokalen Kalender erst nach Online-Bestätigung speichern. Bei Antwortverlust keine aktive Frist, Warnung oder Dublette',async t=>{
  ok(await pref({...preferences,localCalendar:false}));
  const n=count('calendar_events'),notes=count('case_doku_entries');
  const fp=make('online',{critical:true});
  assert.equal((await save(fp,null,{connectionId:'local'})).status,409);
  const old=sync.pushEvent;
  t.mock.method(sync,'pushEvent',async()=>{ throw new Error('Bestätigung verloren'); });
  assert.equal((await save(fp)).status,502);
  assert.equal((await save(fp)).status,409);
  assert.equal(sync.pushEvent.mock.callCount(),1);
  assert.equal(count('calendar_events'),n);
  assert.equal(count('case_doku_entries'),notes);
  assert.equal((await call('calendar/deadlines/a/'+fp.id)).status,404);
  const item=(await review()).find(r=>r.status==='uncertain' && !r.local);
  assert.ok(item);
  assert.equal((await call('calendar/sync-review/event/'+item.id,{choice:'checked-missing',version:'veraltet'})).status,409);
  ok(await call('calendar/sync-review/event/'+item.id,{choice:'checked-missing',version:item.version}));
  sync.pushEvent.mock.mockImplementation(old);
  const accepted=ok(await save(fp));
  assert.equal(accepted.syncStatus,'synced');
  assert.equal(count('calendar_events'),n+1);
  assert.ok(event(accepted.deadline.calEventId).external_uid);
  assert.equal((await save(fp)).status,409);
  ok(await pref(preferences));
});
test('Ziel bleibt unverändert. Gesperrte Zuständigkeit, fremde Quelle und parallele Änderung verhindern stille Speicherung',async()=>{
  const existing=await get('ten4');
  assert.equal((await save({...existing,priority:'high'},existing,{connectionId:'work',calendarRef:'other'})).status,409);
  assert.equal((await save({...existing,responsibleUserId:2},existing)).status,400);
  const linked=make('linked',{source:'schuldenregulierung',srcRef:'schuld:synthetisch'});
  assert.equal((await save(linked)).status,409);
  const s=ok(await save(linked,null,{linked:true})).deadline;
  await outbox.drain();
  assert.equal((await save({...s,srcRef:'schuld:anders'},s,{linked:true})).status,409);
  assert.equal((await call('calendar/deadlines/a/'+s.id,{expected:s},'DELETE')).status,409);
  ok(await call('calendar/deadlines/a/'+s.id,{expected:s,linked:true},'DELETE'));
  await outbox.drain();
  assert.equal(event(s.calEventId),undefined);
  const item=await get('ten5');
  remote.event.get(event(item.calEventId).external_uid).etag='newer';
  ok(await save({...item,dueDate:'2028-03-01'},item));
  await outbox.drain();
  assert.equal(plan.get('event',item.calEventId).status,'review');
  await runner.syncEvents(null);
  const conflict=(await review()).find(r=>r.id===item.calEventId);
  assert.equal(conflict.isFrist,true);
  assert.equal(conflict.canTakeTime,false);
  assert.equal(conflict.remote.startAt,'2028-02-29T00:00:00');
  assert.equal(conflict.local.startAt,'2028-03-01T00:00:00');
  assert.equal((await call('calendar/sync-review/event/'+item.calEventId,{choice:'time',version:conflict.version})).status,409);
});
test('Persönlicher DAV-Rückweg prüft zugeordnete Vorwarnung genau einmal, lässt Frist und weitere Warnungen aktiv',async()=>{
  const legacy={id:'legacy',status:'offen',title:'Vorwarnung',dueDate:'2020-07-14',remindDays:7,todoId:'warning'};
  db.prepare("UPDATE cases SET stammdaten_json=json_insert(stammdaten_json,'$.fristen[#]',json(?)) WHERE id='a'").run(JSON.stringify(legacy));
  db.exec("INSERT INTO todos(id,title,due_at,item_type,source_type,source_id,case_id) VALUES('warning','Erinnerung','2020-07-07','followup','frist','legacy','a'),('deadline','Frist','2020-07-14','deadline','frist','legacy','a')");
  const version=id=>require('../src/modules/calendar/overview-status').version(task(id),'a');
  const apply=(id,actor=1)=>runner.setFeedStatus(actor,id,true,version(id));
  const n=count('calendar_reminder_ack');
  assert.throws(()=>apply('warning',2),{status:403});
  assert.throws(()=>apply('deadline'),{status:409});
  assert.throws(()=>runner.setFeedStatus(1,'warning',true,'fremd'),{status:412});
  assert.deepEqual(apply('warning'),{warningConfirmed:true,repeated:false,done:true});
  assert.ok(apply('warning').repeated);
  assert.equal(count('calendar_reminder_ack'),n+1);
  assert.equal(task('warning').done,0);
  assert.equal((await get('legacy')).status,'offen');
  const t=ok(await call('todos',{caseId:'a',title:'Wiedervorlage',itemType:'followup',sourceType:'case',sourceId:'a'}),201).todo;
  assert.equal(apply(t.id).done,true);
  assert.ok(apply(t.id).repeated);
});


test('CalDAV, Google und Microsoft kennzeichnen freie Termine und schreiben bei Änderung bedingt. Nur Status für fremde Aufgaben.',async t=>{
  const dav=require('../src/integrations/calendar/caldav');
  const google=require('../src/integrations/calendar/google-calendar');
  const ms=require('../src/integrations/calendar/microsoft-calendar');
  const enc=require('../src/security/crypto').encrypt('synthetic');
  const conn={username:'test',password_encrypted:enc,access_token_encrypted:enc,calendar_url:'https://test.invalid/cal/',calendar_id:'cal',task_list_id:'tasks'};
  const e={title:'Frist',description:'Vertrauliches fehlt',free:true,allDay:true,startAt:'2028-07-12T00:00:00',endAt:'2028-07-13T00:00:00',requestId:'00000000-0000-4000-8000-000000000001'};
  const requests=[];
  t.mock.method(global,'fetch',async(u,opts)=>{
    requests.push(opts);
    if (opts.method==='DELETE' && u.includes('graph.microsoft.com')) return new Response(null,{status:204});
    return new Response(JSON.stringify({id:'r',etag:'one','@odata.etag':'one'}),{status:200,headers:{etag:'one'}});
  });
  const result=await dav.pushEvent(conn,e);
  assert.equal(result.etag,'one');
  assert.equal(requests[0].headers['If-None-Match'],'*');
  assert.match(requests[0].body,/DTSTART;VALUE=DATE:20280712/);
  assert.match(requests[0].body,/DTEND;VALUE=DATE:20280713/);
  assert.match(requests[0].body,/TRANSP:TRANSPARENT/);
  const timed=dav.buildVevent({...e,allDay:false,endAt:e.startAt,reminderMinutes:15});
  assert.doesNotMatch(timed,/DTEND/);
  assert.equal(dav.componentToEvent(dav.parseIcsComponents(timed)[0]).description,e.description);
  assert.match(dav.buildVtodo({title:'Aufgabe',uid:'t',dueAt:'2028-07-12'}),/DUE;VALUE=DATE:20280712/);
  await dav.deleteRemote(conn,result.href,result.etag);
  assert.equal(requests.at(-1).headers['If-Match'],'one');
  for(const adapter of [google,ms]) {
    const saved=await adapter.pushEvent(conn,e);
    const body=JSON.parse(requests.at(-1).body);
    assert.equal(saved.etag,'one');
    if (adapter===google) {assert.equal(body.transparency,'transparent');assert.equal(body.start.date,'2028-07-12');assert.ok(body.id);}
    else {assert.equal(body.showAs,'free');assert.equal(body.isAllDay,true);assert.equal(body.transactionId,e.requestId);}
    await adapter.pushEvent(conn,{...e,uid:'r',etag:'one'});
    assert.equal(requests.at(-1).headers['If-Match'],'one');
    await adapter.pushTodo(conn,{uid:'r',etag:'one',statusOnly:true,done:true,title:'Nicht übertragen'});
    assert.deepEqual(JSON.parse(requests.at(-1).body),{status:'completed'});
    assert.equal(requests.at(-1).headers['If-Match'],'one');
    await adapter.deleteRemoteEvent(conn,'r',null,'one');
    assert.equal(requests.at(-1).headers['If-Match'],'one');
  }
  let attempts=0;
  global.fetch.mock.mockImplementation(async()=>{attempts++;throw new Error('Bestätigung verloren');});
  await assert.rejects(ms.pushTodo(conn,{title:'Neu'}),/Bestätigung verloren/);
  assert.equal(attempts,1);
});
test('Gewählter Aufgabentermin bleibt beim Verschieben eines Vorkommens der Serienanker',async()=>{
  const series=JSON.stringify({freq:'weekly',interval:1,count:3});
  const t=ok(await call('todos',{caseId:'a',title:'Serie',dueAt:'2028-06-05T10:00',recurrenceRule:series}),201).todo;
  const changed=ok(await call('todos/'+t.id,{dueAt:'2028-06-06T14:30',statusVersion:t.statusVersion},'PUT')).todo;
  const result=ok(await call('todos/'+t.id+'/status',{done:true,statusVersion:changed.statusVersion},'PATCH')).todo;
  assert.equal(result.dueAt,'2028-06-12T10:00:00');
  assert.equal(JSON.parse(result.recurrenceRule).count,2);
  assert.equal((await call('todos/'+t.id+'/status',{done:true,statusVersion:changed.statusVersion},'PATCH')).status,409);
});


test('Unterbrechung erlaubt internes Verschieben und Abschließen vor Versand. Wiederanlauf sendet nur den letzten Stand zum ursprünglichen Ziel.',async()=>{
  const n=sent.length;
  db.exec("UPDATE calendar_connections SET enabled=0 WHERE id='work'");
  const a=ok(await save(make('offline-a'))).deadline;
  const b=ok(await save(make('offline-b'))).deadline;
  await outbox.drain();
  assert.equal(sent.length,n);
  assert.equal(plan.get('event',a.calEventId).status,'pending');
  assert.equal(event(a.calEventId).calendar_ref,'work-events');
  ok(await save({...a,dueDate:'2028-04-04'},a));
  ok(await save({...b,status:'erledigt'},b));
  assert.equal(event(b.calEventId),undefined);
  assert.equal(sent.length,n);
  db.exec("UPDATE calendar_connections SET enabled=1 WHERE id='work'");
  ok(await pref({...preferences,defaultCalendar:{connectionId:'work',calendarRef:'other'}}));
  await runner.syncEvents(null);
  assert.equal(sent.length,n+1);
  assert.equal(sent.at(-1).ref,'work-events');
  assert.equal(sent.at(-1).startAt,'2028-04-04T00:00:00');
  ok(await pref(preferences));
});
test('Bereinigte Frist mit interner Altaufgabe bewahrt Verknüpfung und Notiz, Folgefrist ist frei von Altkopien',async()=>{
  const {deadline}=ok(await save(make('converted',{interval:'weekly'})));
  await outbox.drain();
  db.exec("INSERT INTO todos(id,title,description,due_at,item_type,source_type,source_id,case_id) VALUES('legacy-t','Frist','Eigenes','2028-02-29','deadline','frist','converted','a')");
  plan.create('task',task('legacy-t'),1,{},{sourceType:'deadline',sourceId:'converted',status:'local'});
  const data=JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='a'").get().stammdaten_json);
  data.fristen.find(row=>row.id===deadline.id).todoId='legacy-t';
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='a'").run(JSON.stringify(data));
  const same=await get('converted');
  const flag=ok(await save({...same,officeDeadline:true},same)).deadline;
  assert.equal(flag.todoId,'legacy-t');
  assert.equal(task('legacy-t').done,0);
  const updated=ok(await save({...flag,status:'erledigt'},flag));
  assert.equal(task('legacy-t').done,1);
  assert.equal(task('legacy-t').description,'Eigenes');
  assert.equal(updated.deadline.todoId,'legacy-t');
  assert.equal(updated.fristen.find(x=>x.previousId==='converted').todoId,'');
  await outbox.drain();
});
test('Mehrseitige Daten werden vollständig gelesen. Wiederholte Seiten oder fremde Folgeadressen brechen ohne Folgeabruf ab.',async t=>{
  const google=require('../src/integrations/calendar/google-calendar'),ms=require('../src/integrations/calendar/microsoft-calendar');
  const conn={access_token_encrypted:require('../src/security/crypto').encrypt('synthetic'),task_list_id:'tasks'};
  const calls=[];
  t.mock.method(global,'fetch',async(url)=>{
    calls.push(url);
    const page=new URL(url).searchParams.get('pageToken');
    return Response.json(page?{items:[{id:'b'}]}:{items:[{id:'a'}],nextPageToken:'next'});
  });
  assert.deepEqual((await google.fetchTodos(conn)).map(e=>e.uid),['a','b']);
  global.fetch.mock.mockImplementation(async url=>{calls.push(url);return Response.json({value:[],'@odata.nextLink':'https://fremd.invalid/weiter'});});
  await assert.rejects(ms.fetchTodos(conn),/unvollständig/);
  assert.equal(calls.length,3);
  assert.ok(calls.every(url=>!url.includes('fremd')));
  global.fetch.mock.mockImplementation(async()=>Response.json({items:[],nextPageToken:'nochmal'}));
  await assert.rejects(google.fetchTodos(conn),/unvollständig/);
});


test('Wiedervorlage darf keine fremde Dokumentablage verändern und ein wiederholter Auftrag überschreibt keinen neueren Stand',async()=>{
  db.exec("INSERT INTO doc_files(id,area,name,case_id) VALUES('private-doc','case','Prüfung','a')");
  const data={title:'Nachfassen',caseId:'b',dueAt:'2028-07-01',sourceType:'document',sourceId:'private-doc',itemType:'followup',clientRequestId:'file'};
  const n=count('todos');
  assert.equal((await call('todos',data,'POST',2)).status,403);
  assert.equal(count('todos'),n);
  data.caseId='a';
  const first=ok(await call('todos',data),201).todo;
  db.exec("UPDATE doc_files SET resubmit_at='2028-07-03' WHERE id='private-doc'");
  const replay=ok(await call('todos',data),201).todo;
  assert.equal(replay.id,first.id);
  assert.equal((await call('todos/'+first.id,{},'DELETE')).status,409);
  assert.equal(db.prepare("SELECT resubmit_at FROM doc_files WHERE id='private-doc'").get().resubmit_at,'2028-07-03');
});

test('Gemeinsamer Testtag nach Rückabgleich – 10 Fristen, 50 Aufgaben, 5 Wiedervorlagen, 13 Termine und erst nach Bestätigung 14',async()=>{
  const reminders=require('../src/modules/calendar/reminder-service');
  const date='2029-03-26',caseId='a',dueAt=date+'T00:00:00';
  ok(await pref(preferences));
  ok(await target('trusted'));
  const dayEvents=()=>read('event',work.calendarRef).filter(x=>x.startAt?.startsWith(date));
  const office=()=>reminders.summary(1).office.filter(x=>x.dueDate===date);
  for(let i=0;i<55;i++){
    const itemType=i<50?'task':'followup';
    const row=ok(await call('todos',{caseId,itemType,dueAt,title:'Prüfung '+i,
      ...(itemType==='followup'?{sourceType:'case',sourceId:caseId}:{})}),201).todo;
    assert.ok(!row.connectionId);
  }
  for(let i=0;i<10;i++)ok(await save(make('pilot-'+i,{dueDate:date,officeDeadline:i<3,dueTime:i<8?'':'15:30'})));
  for(const [start,end] of [['10:00','11:00'],['12:00','12:30'],['00:00','00:00']]){
    const allDay=start==='00:00';
    ok(await call('calendar/events',{caseId,title:'Besprechung',startAt:date+'T'+start,
      endAt:(allDay?'2029-03-27':date)+'T'+end,allDay}),201);
  }
  await outbox.drain();
  await runner.syncEvents(1);await runner.syncTodos(1);
  const before=dayEvents();
  assert.equal(before.length,13);
  assert.equal(before.filter(e=>e.free).length,10);
  assert.equal(before.filter(e=>e.free&&e.allDay).length,8);
  assert.equal(before.filter(e=>!e.free&&e.allDay).length,1);
  assert.equal(office().length,3);
  reminders.markOffice(1,{...office()[0],officeDeadline:false});
  assert.equal(office().length,2);
  const ids=()=>dayEvents().map(x=>x.uid).sort(),previous=ids();
  assert.equal(new Set(previous).size,13);
  await runner.syncEvents(1);
  assert.deepEqual(ids(),previous);
  const local=ok(await call('todos')).todos.filter(x=>x.dueAt===dueAt);
  assert.equal(local.filter(t=>t.itemType==='task').length,50);
  assert.equal(local.filter(t=>t.itemType==='followup').length,5);
  assert.ok(!read('task',tasks.calendarRef).some(x=>x.dueAt?.startsWith(date)));
  const body={caseId,title:'Bearbeitungszeit',blockType:'deadline',blockId:'pilot-1',
    clientRequestId:'pilot-day-block',startAt:date+'T09:00',endAt:date+'T09:45'};
  const block=ok(await call('calendar/events',body),201).event;
  assert.equal(ok(await call('calendar/events',body),201).event.id,block.id);
  await outbox.drain();await runner.syncEvents(1);
  assert.equal(new Set(ids()).size,14);
  assert.equal((await get('pilot-1')).dueDate,date);
  assert.ok(previous.every(x=>ids().includes(x)));
});
