'use strict';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-days-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'files'),ENCRYPTION_KEY:'8'.repeat(64)});
const db=require('../src/database');
const series=require('../src/modules/calendar/series');
const app=require('express')();
let server,origin;
const base={origin:'2027-03-21T09:00',until:'2027-03-21T10:00',
  rule:JSON.stringify({freq:'weekly',interval:1,count:3}),revision:0};
const day='2027-03-28';
const query=async (url,body,actor=1,method=body?'PUT':'GET')=>{
  const response=await fetch(origin+url,{method,headers:{Actor:String(actor),'Content-Type':'application/json'},body:JSON.stringify(body)});
  return {status:response.status,...await response.json()};
};
const patch=(data,actor=1,d=day)=>query('/series/s/'+d,{...base,...data},actor);
before(async()=>{
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'eins','x',1,1,1),(2,'zwei','x',0,1,1)");
  const stammdaten=JSON.stringify({secret:'stammdaten',fristen:[{id:'fr',dueDate:day,todoId:'old',note:'nur im Detail'}]});
  const insert=db.prepare('INSERT INTO cases(id,label,owner_user_id,stammdaten_json,archived) VALUES(?,?,?,?,?)');
  insert.run('one','Mara Test',1,stammdaten,0);
  insert.run('two','Mara Test',2,stammdaten,0);
  insert.run('three','Archiv',1,stammdaten,1);
  db.prepare("INSERT INTO calendar_events(id,title,case_id,case_label,start_at,end_at,recurrence_rule,external_uid) VALUES('s','Erstgespräch','one','Mara Test',?,?,?,'uid')").run(base.origin,base.until,base.rule);
  app.use(require('express').json(),(req,res,next)=>{
    const actor=Number(req.get('Actor'));
    req.session={userId:actor,mode:'online',isAdmin:actor===1,canEditCases:true,canViewCases:true};
    next();
  });
  app.use('/series',series.router);
  app.use('/index',require('../src/modules/calendar/day-index'));
  app.use('/admin',require('../src/modules/admin/routes'));
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
  origin='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});

test('Index liefert eindeutige Namen, nur Fristendaten, keine fremden oder archivierten Fälle',async()=>{
  const result=await query('/index');
  assert.equal(result.deadlines.length,2);
  assert.notEqual(result.deadlines[0].caseDisplay,result.deadlines[1].caseDisplay);
  assert.ok(result.deadlines.every(x=>x.fr.todoId==='old'&&!x.fr.note));
  const detail=await query('/index?detail=1',undefined,2);
  assert.deepEqual(detail.cases.map(x=>x.caseId),['two']);
  assert.equal(detail.deadlines.length,1);
  assert.equal(detail.deadlines[0].fr.note,'nur im Detail');
  assert(!JSON.stringify(detail).includes('secret'));
});
test('Gebundene private Ziele lassen sich pausieren, aber weder umwidmen noch versehentlich trennen',async()=>{
  const url='/admin/calendar-connections/only';
  db.exec("INSERT INTO calendar_connections(id,provider,enabled,display_name,owner_user_id,visibility) VALUES('only','google',1,'Eigen',1,'private')");
  db.exec("INSERT INTO todos(id,title,connection_id,visibility,owner_user_id) VALUES('mine','Test','only','private',1)");
  assert.equal((await query(url,{visibility:'public'})).status,409);
  assert.equal((await query(url,{username:'andere-person'})).status,409);
  assert.equal((await query(url,undefined,1,'DELETE')).status,409);
  assert.equal((await query(url,{enabled:false})).status,200);
  assert.deepEqual(db.prepare("SELECT connection_id,visibility FROM todos WHERE id='mine'").get(),{connection_id:'only',visibility:'private'});
});
test('Kein Schreiben auf fremde Serien, außerhalb der Folge oder mit ungültigem Zeitraum',async()=>{
  assert.equal((await patch({state:'cancelled'},2)).status,403);
  for(const d of ['2027-03-27','2027-04-11','2027-02-31'])assert.equal((await patch({state:'done'},1,d)).status,409);
  assert.equal((await patch({state:'moved',startAt:'2027-02-31T12:15',endAt:'2027-03-30T12:15'})).status,400);
  assert.equal(series.has('s'),false);
});
test('Ein Vorkommen über die Zeitumstellung verschieben, erledigen und zurücknehmen, alte Stände gesperrt',async()=>{
  const move={state:'moved',startAt:'2027-03-27T09:00',endAt:'2027-03-27T10:00'};
  const moved=await patch(move);
  assert.equal(moved.status,200,moved.error);
  assert.deepEqual(moved.exceptions,[{...move,revision:1,day}]);
  assert.equal(moved.exceptionReview,true);
  assert.equal(series.has('s'),true);
  assert.equal((await patch(move)).status,409);
  assert.equal((await patch({revision:1,state:'cancelled',rule:''})).status,409);
  const completed=await patch({revision:1,state:'done'});
  assert.equal(completed.exceptions[0].state,'done');
  const row=db.prepare("SELECT * FROM calendar_events WHERE id='s'").get();
  assert.equal(row.start_at,base.origin);
  assert.equal(row.recurrence_rule,base.rule);
  assert.equal(series.contains(row,'2027-04-04'),true);
  const reset=await patch({revision:2,state:'reset'});
  assert.equal(reset.exceptionReview,false);
  assert.equal(series.has('s'),false);
  assert.equal((await patch({state:'cancelled'})).status,409);
});
