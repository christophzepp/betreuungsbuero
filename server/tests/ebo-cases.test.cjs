'use strict';
const {test,before,beforeEach,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID,randomBytes}=require('node:crypto');
const express=require('express');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-cases-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'only-tests.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'documents'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),DEMO_PACKAGE_BUILD:'0'});
const db=require('../src/database');
const {buildXJustiz}=require('../src/modules/ebo/xjustiz');
const tools=require('../src/modules/ebo/case-tools');
const store=require('../src/modules/ebo/store');
const portable=require('../src/modules/backup/portable-data');
let server,origin;
function rights(overrides={}) {
  const online={menuEmail:true,viewCases:true,editCases:true,menuCalendar:true,menuDeadlines:true,menuTasks:true,
    viewAllCases:false,sendMail:false,...overrides};
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online}));
}
function update(id,number,courtName='Amtsgericht Bonn',fileNumber=number) {
  db.prepare('UPDATE cases SET file_number=?,stammdaten_json=? WHERE id=?')
    .run(number,JSON.stringify({care:{fileNumber,courtName},fristen:[]}),id);
}
const seed="INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)";
before(async()=>{
  db.exec(seed);
  for(const [id,owner] of [['mine',2],['other',2],['hidden',1],['shared',1],['old',2]]) {
    db.prepare('INSERT INTO cases(id,label,owner_user_id,archived) VALUES(?,?,?,?)')
      .run(id,'Akte '+id,owner,Number(id==='old'));
  }
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'read')");
  const app=express();
  app.use(express.json(),(req,res,next)=>{
    const userId=Number(req.get('test-actor'));
    req.session={userId,mode:'online',isAdmin:userId===1,displayName:'Test',canEditCases:true,canViewCases:true};
    next();
  },require('../src/middleware/audit').verarbeitungsLog());
  app.use('/api/ebo',require('../src/modules/ebo/routes'));
  await new Promise((ok,fail)=>{server=app.listen(0,'127.0.0.1',ok).once('error',fail);});
  origin='http://127.0.0.1:'+server.address().port+'/api/ebo';
});
beforeEach(()=>{
  db.exec("DELETE FROM ebo_messages;DELETE FROM ebo_profiles;DELETE FROM calendar_plan_links;DELETE FROM calendar_events;"+
    "DELETE FROM todos;DELETE FROM case_doku_entries;DELETE FROM user_ui_prefs;UPDATE cases SET owner_user_id=2,archived=0 WHERE id='mine'");
  rights();
  update('mine','B-0431/26','Amtsgericht Bonn','123 XVII 8/26');
  update('other','B-0432/26');
  update('hidden','Secret-3');
  update('shared','Read-4');
  update('old','Old-5');
});
after(async()=>{
  if(server)await new Promise(ok=>server.close(ok));
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});
async function call(method,url,body,status=200,actor=2) {
  const response=await fetch(origin+url,{method,headers:{'test-actor':String(actor),'X-Ebo-User':String(actor),
    'Content-Type':'application/json','X-Window-Id':'test'},body:JSON.stringify(body)});
  const data=await response.json();
  assert.equal(response.status,status,method+' '+url+' '+(data.error||response.status));
  assert.match(response.headers.get('cache-control'),/no-store/);
  return data;
}
function body(fields={}) {
  const xml=buildXJustiz({messageId:randomUUID(),createdAt:'2026-12-01T10:00:00Z',from:'Amtsgericht Bonn',
    to:'Testbüro',subject:'Vertraulicher Betreff',otherRef:'B-0431/26',messageType:'0005006',files:[],...fields});
  return {files:[{name:'xjustiz_nachricht.xml',base64:Buffer.from(xml).toString('base64')}]};
}
const incoming=async fields=>(await call('POST','/import',body(fields))).message;
const here=m=>'/messages/'+m.id;
const read=(m,status,actor)=>call('GET',here(m)+'/plan?revision='+m.revision,undefined,status,actor);
const create=(m,changes={},status,actor)=>call('POST',here(m)+'/plan',{caseId:m.caseId,revision:m.revision,
  title:'Antwort prüfen',kind:'deadline',dueDate:'2040-04-04',dueTime:'10:15',confirm:true,...changes},status,actor);
const count=table=>db.prepare('SELECT count(*) n FROM '+table).get().n;
const records=()=>JSON.parse(db.prepare("SELECT stammdaten_json FROM cases WHERE id='mine'").get().stammdaten_json);
const followup={kind:'followup',title:'Rückmeldung prüfen',dueTime:''};

test('Eingang verknüpft nur eindeutige strukturierte Zeichen, wahrt Original und erzeugt keinen Termin',async()=>{
  const payload=body({otherRef:'b-0431 / 26'});
  const m=(await call('POST','/import',payload)).message;
  assert.equal(m.caseId,'mine');
  assert.equal(m.assignment,'reference');
  assert.equal((await call('POST','/import',payload)).duplicate,true);
  assert.equal((await incoming({otherRef:'neu',ownRef:'123 XVII 8/26'})).assignment,'court');
  for(const fields of [{otherRef:'neu',ownRef:'123 XVII 8/26',from:'Amtsgericht Köln'},
    {from:'Amtsgericht Köln'},{toCourtCode:'R3201'},
    {otherRef:'B-0431',subject:'B-0431/26'},{otherRef:'B-0431/26',ownRef:'B-0432/26'},
    {otherRef:'Read-4'},{otherRef:'Old-5'},{otherRef:'Secret-3'}])assert.equal((await incoming(fields)).caseId,'');
  assert.equal(count('calendar_events')+count('todos'),0);
  assert.deepEqual(records().fristen,[]);
  const manual=(await call('PATCH',here(m),{revision:m.revision,caseId:'other'})).message;
  assert.equal(manual.assignment,null);
  assert.deepEqual(manual.files,m.files);
  assert.equal((await call('POST','/import',payload)).message.caseId,'other');
  await call('POST',here(manual)+'/match',{revision:manual.revision},409);
});
test('Auch fremde und archivierte Dubletten verhindern eine Zuordnung. Nachprüfung bindet nur freie Eingänge.',async()=>{
  for(const id of ['hidden','old','other']){
    update(id,'B-0431/26');
    const m=await incoming();
    assert.equal(m.caseId,'');
    assert.equal(m.assignment,null);
    assert.equal((await call('POST',here(m)+'/match',{revision:m.revision})).matched,false);
    update(id,'Old-4');
    const result=await call('POST',here(m)+'/match',{revision:m.revision});
    assert.equal(result.matched,true);
    assert.equal(result.message.caseId,'mine');
    assert.deepEqual(result.message.files,m.files);
    await call('POST',here(m)+'/match',{revision:m.revision},409);
  }
  rights({editCases:false});
  const m=await incoming();
  assert.equal(m.caseId,'');
  await call('POST',here(m)+'/match',{revision:m.revision},403);
});
test('Antwort braucht einen eindeutigen Paketbezug, passende Gegenstelle und widerspruchsfreie Daten',async()=>{
  const a=store.authorizedUser(2);
  const messageId=randomUUID();
  const outgoing={messageId,to:'Amtsgericht Bonn',toCourtCode:'R3201',toSafeId:'gericht'};
  store.save(a,null,outgoing,[],'prepared','mine');
  const reply={replyTo:messageId,from:'Amtsgericht Bonn'};
  assert.deepEqual(tools.matchImport(a,reply),{caseId:'mine',assignment:'reply'});
  const no={caseId:'',assignment:null};
  for(const fields of [{from:'Unbekannt'},{fromSafeId:'anderes'},{fromCourtCode:'R1234'},
    {simulation:true},{missing:['Dokument.pdf']},{otherRef:'B-0432/26'},{relatedCases:[{reference:'B-0432/26'}]}])
    assert.deepEqual(tools.matchImport(a,{...reply,...fields}),no);
  store.setProfile(2,{revision:''},{from:'Testbüro',fromSafeId:'meins'});
  assert.deepEqual(tools.matchImport(a,{toSafeId:'anderes',otherRef:'B-0431/26'}),no);
  store.save(a,null,outgoing,[],'prepared','other');
  assert.deepEqual(tools.matchImport(a,reply),no);
});
test('Frist, Kalendereintrag und Wiedervorlage sind lokal verknüpft und auch bei paralleler Wiederholung einmalig',async()=>{
  const m=await incoming();
  assert.deepEqual((await read(m)).plan.items,[]);
  assert.equal((await read(m)).plan.caseDisplay,'Akte mine · B-0431/26');
  const results=await Promise.all([create(m,{warningDays:[14,1,0]}),create(m,{title:'Antwort  prüfen',warningDays:[14,1,0]})]);
  assert.deepEqual(results.map(r=>r.duplicate).sort(),[false,true]);
  const first=results.find(r=>!r.duplicate);
  assert.equal(first.refreshRequired,undefined);
  assert.equal(first.fristen.length,1);
  const fr=first.fristen[0];
  assert.equal(fr.sourceId,m.id);
  assert.equal(fr.sourceModule,'ebo');
  assert.equal(fr.responsibleUserId,2);
  assert.deepEqual(fr.warningDays,[14,1,0]);
  assert.deepEqual(records().fristen,[fr]);
  assert.equal(records().care.fileNumber,'123 XVII 8/26');
  assert.equal(count('case_doku_entries'),1);
  const event=db.prepare('SELECT * FROM calendar_events WHERE id=?').get(fr.calEventId);
  assert.equal(event.case_id,'mine');
  assert.equal(event.source,'local');
  assert.equal(event.start_at.slice(0,16),'2040-04-04T10:15');
  const again=await create(m,followup);
  assert.equal(again.duplicate,false);
  assert.equal(again.refreshRequired,undefined);
  const todo=db.prepare("SELECT * FROM todos WHERE item_type='followup'").get();
  assert.equal(todo.due_at,'2040-04-04');
  assert.equal(todo.source_module,'ebo');
  assert.equal(todo.source_id,m.id);
  assert.equal(todo.case_id,'mine');
  assert.doesNotMatch(JSON.stringify([event,todo,fr]),/Vertraulicher Betreff/);
  assert.equal(count('calendar_status_sync'),0);
  assert.equal(db.prepare("SELECT count(*) n FROM calendar_plan_links WHERE status='local' AND case_id='mine'").get().n,2);
  db.exec('UPDATE todos SET done=1');
  assert.equal((await create(m,followup)).duplicate,true);
  assert.equal((await read(m)).plan.items.find(it=>it.kind==='followup').done,true);
  assert.equal(count('todos'),1);
  await call('PATCH',here(m),{revision:m.revision,caseId:'other'},409);
  assert.equal((await call('GET',here(m))).message.caseId,'mine');
});
test('Fehler, Sperren, ungültige Daten und Testpost erzeugen keine Einträge',async t=>{
  const m=await incoming();
  for(const invalid of [{dueDate:'2040-02-31'},{dueTime:'24:61'},{confirm:false},{title:' '},{title:'<script>'},
    {kind:'event'},{warningDays:[-1]},{dueTime:'07:00'},{warningTime:'11:00'},{warningTime:'12:60'},
    {...followup,warningDays:[7]},{...followup,warningTime:'07:00'}])await create(m,invalid,400);
  await create(m,{revision:'alt'},409);
  await create(m,{caseId:'other'},409);
  const testMessage=store.save(store.authorizedUser(2),null,{simulation:true},[],'inbox','mine');
  await read(testMessage,409);
  await create(testMessage,followup,409);
  const cases=require('../src/modules/cases/routes');
  const original=cases.canEditDeadline;
  t.after(()=>{cases.canEditDeadline=original;});
  cases.canEditDeadline=()=>false;
  await create(m,{},409);
  cases.canEditDeadline=original;
  db.exec("CREATE TRIGGER reject_update BEFORE UPDATE OF stammdaten_json ON cases BEGIN SELECT RAISE(FAIL,'Testfehler'); END");
  try {await create(m,{},500);}finally{db.exec('DROP TRIGGER reject_update');}
  db.prepare("INSERT INTO user_ui_prefs(user_id,pref_key,data_json) VALUES(2,'calendar-sources',?)")
    .run(JSON.stringify({localCalendar:false,localTasks:false}));
  await create(m,{},409);
  await create(m,followup,409);
  for(const table of ['case_doku_entries','calendar_events','todos','calendar_plan_links'])assert.equal(count(table),0);
  assert.deepEqual(records().fristen,[]);
});
test('Eine frühe Frist erreicht den vorhandenen Erinnerungsdienst rechtzeitig',async()=>{
  const m=await incoming();
  const {fristen:[fr]}=await create(m,{dueTime:'07:00',warningTime:'06:15',warningDays:[1,0]});
  const model=require('../src/modules/calendar/reminder-model');
  const schedule=model.schedule(fr,model.officeCalendar(),fr.dueDate);
  assert.ok(schedule.some(item=>item.day==='2040-04-04' && item.time==='06:15'));
  assert.ok(schedule.some(item=>item.day==='2040-04-03' && item.time==='06:15'));
});
test('Benutzerwechsel, Berechtigungsentzug und Fallwechsel prüfen aktuelle Rechte bei jedem Zugriff',async()=>{
  const m=await incoming();
  await read(m,404,1);
  await create(m,{},404,1);
  await create(m,followup);
  for(const key of ['menuDeadlines','menuCalendar']){
    rights({[key]:false});
    assert.equal((await read(m)).plan.allowed.deadline,false);
    await create(m,{},403);
  }
  rights({menuTasks:false});
  assert.deepEqual((await read(m)).plan.items,[]);
  await create(m,followup,403);
  rights({menuTasks:false,menuDeadlines:false});
  await read(m,403);
  rights({editCases:false});
  assert.equal((await read(m)).plan.canEdit,false);
  await create(m,{},403);
  rights({viewCases:false});
  await read(m,404);
  rights();
  await call('PATCH',here(m),{revision:m.revision,caseId:'other'},409);
  db.exec("UPDATE cases SET archived=1 WHERE id='mine'");
  await read(m,404);
  await create(m,{},404);
});
test('Eine portable Fallsicherung erhält Termine, Warnungen und Bezüge ohne Postfachinhalt oder externe Aufträge',async t=>{
  const m=await incoming();
  const [fr]=(await create(m,{dueTime:'',warningDays:[1,0]})).fristen;
  await create(m,followup);
  const data=portable.caseData(db,'mine');
  assert.doesNotMatch(JSON.stringify(data),/Vertraulicher Betreff|xjustiz_nachricht/);
  const idx=require.resolve('../src/database/index'),cache=require.cache[idx],originalPath=process.env.DB_PATH;
  let target;
  try {
    process.env.DB_PATH=path.join(root,'restore.sqlite3');
    delete require.cache[idx];
    target=require(idx);
  } finally {require.cache[idx]=cache;process.env.DB_PATH=originalPath;}
  t.after(()=>target.close());
  target.exec(seed);
  const defs=portable.restoreDefinitions('case');
  portable.restorePayload(target,data,defs,{dryRun:true});
  portable.restorePayload(target,data,defs);
  assert.deepEqual(JSON.parse(target.prepare("SELECT stammdaten_json FROM cases WHERE id='mine'").get().stammdaten_json).fristen,[fr]);
  assert.equal(target.prepare("SELECT count(*) n FROM calendar_plan_links WHERE status='local'").get().n,2);
  assert.equal(target.prepare("SELECT source_id FROM calendar_plan_links WHERE kind='event' AND local_id=?").get(fr.calEventId).source_id,fr.id);
  assert.equal(target.prepare("SELECT source_id FROM todos WHERE item_type='followup'").get().source_id,m.id);
  assert.equal(target.prepare('SELECT count(*) n FROM ebo_messages').get().n,0);
  assert.equal(target.prepare('SELECT count(*) n FROM calendar_status_sync').get().n,0);
});
