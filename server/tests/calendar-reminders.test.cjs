'use strict';
const assert=require('node:assert/strict');
const {test,beforeEach,after}=require('node:test');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-calendar-warning-'));
process.env.DB_PATH=path.join(root,'cases.sqlite3');
process.env.RUNTIME_ROOT=root;
process.env.PUBLIC_BASE_URL='https://office.example.invalid';
process.env.ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
const db=require('../src/database/index');
const model=require('../src/modules/calendar/reminder-model');
const service=require('../src/modules/calendar/reminder-service');
const push=require('../src/modules/calendar/reminder-push');
const router=require('../src/modules/calendar/reminder-routes');
const webpush=require('web-push');
const date=iso=>new Date(iso);
const now=date('2027-01-15T07:00:00Z');
const dueDate='2027-01-18';
const base={id:'a',title:'Vertraulicher Testtitel',calendarPlan:1,status:'offen',dueDate,priority:'high'};
const ref={caseId:'case-a',deadlineId:'a',dueDate,day:'2027-01-15',time:'08:00'};
const save=entries=>db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='case-a'").run(JSON.stringify({fristen:entries,other:'erhalten'}));
const raw=()=>db.prepare("SELECT stammdaten_json FROM cases WHERE id='case-a'").get().stammdaten_json;
const plan=(bis='2027-01-18',von='2027-01-11')=>db.prepare("INSERT OR REPLACE INTO office_json(key,data_json) VALUES('vertretungsplan',?)")
  .run(JSON.stringify({eintraege:[{person:'owner',vertretung:'deputy',von,bis}]}));
const grant=(level='write')=>db.prepare("INSERT OR REPLACE INTO case_access(case_id,user_id,level) VALUES('case-a',2,?)").run(level);
const revoke=()=>db.prepare("DELETE FROM case_access WHERE case_id='case-a' AND user_id=2").run();
function subscription(n){
  const pair=crypto.createECDH('prime256v1');
  return {endpoint:'https://web.push.apple.com/synthetic-'+n,keys:{
    p256dh:pair.generateKeys().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}};
}
function register(userId){
  const sub=subscription(userId),publicKey=push.publicKey();
  const {id}=push.enroll(userId,{subscription:sub,publicKey},now);
  return {id,sub,publicKey};
}
db.exec("INSERT INTO users(id,username,display_name,password_hash,allow_online,is_admin) VALUES(1,'owner','Büro','x',1,0),(2,'sub','Vertretung','x',1,0),(3,'admin','Admin','x',1,1),(4,'other','Andere','x',1,0)");
db.exec("INSERT INTO persons(id,user_id) VALUES('owner',1),('deputy',2),('other',4)");
db.exec("INSERT INTO cases(id,owner_user_id,label) VALUES('case-a',1,'Fall Test'),('case-b',4,'Fremdfall')");
beforeEach(()=>{
  db.exec('DELETE FROM calendar_reminder_ack;DELETE FROM calendar_reminder_settings;DELETE FROM calendar_reminder_devices;DELETE FROM calendar_reminder_keys;DELETE FROM case_access;UPDATE users SET active=1;');
  save([base]);grant();plan();
});
after(()=>{db.close();fs.rmSync(root,{recursive:true,force:true})});

test('13, 14 – Montagsfrist, individuelles Datum und bürofreie Tage über Jahresgrenzen',()=>{
  const f=model.normalizeFields(base);
  assert.deepEqual(f,{warningDays:[7,1,0],warningTime:'08:00',officeDeadline:false,critical:false,responsibleUserId:null});
  const times=(entry,options)=>model.schedule(entry,model.officeCalendar(options),'2027-01-01').map(w=>w.day+' '+w.time);
  assert.deepEqual(times(base),['2027-01-11 08:00','2027-01-15 08:00','2027-01-17 08:00','2027-01-18 08:00']);
  assert.deepEqual(times(base,{...model.DEFAULTS,closed:['2027-01-15']}),['2027-01-11 08:00','2027-01-14 08:00','2027-01-17 08:00','2027-01-18 08:00']);
  assert.deepEqual(times({...base,warningDays:[1,3],warningTime:'09:45'}),['2027-01-15 09:45','2027-01-17 09:45']);
  assert.deepEqual(times({...base,calendarPlan:undefined,remindDays:12}),['2027-01-06 08:00','2027-01-18 08:00']);
  const day=model.officeCalendar({...model.DEFAULTS,region:'BW'});
  assert.equal(day('2027-01-06'),false);
  assert.equal(model.officeCalendar({...model.DEFAULTS,region:'BE'})('2027-01-06'),true);
  assert.equal(model.officeCalendar({...model.DEFAULTS,opened:['2027-01-03']})('2027-01-03'),true);
  assert.ok(times({...base,dueDate:'2027-01-04'}).includes('2026-12-31 08:00'));
  for(const entry of [{warningDays:[3,3]},{warningDays:[366]},{warningDays:[-1]},{warningDays:[]},
    {warningDays:[0.5]},{warningTime:'24:00'},{critical:'false'},{officeDeadline:'on'},{responsibleUserId:0}]){
    assert.throws(()=>model.normalizeFields(entry),{status:400});
  }
});

test('Bürozeit, regionale Feiertage und optimistische Sicherung der Büroarbeitstage',()=>{
  const settings={...service.settings(),region:'BW',workdays:[2,3,4,5],closed:['2027-01-15']};
  assert.throws(()=>service.setSettings(1,settings),{status:403});
  assert.equal(service.setSettings(3,settings).revision,1);
  assert.throws(()=>service.setSettings(3,settings),{status:409});
  assert.throws(()=>service.setSettings(3,{...settings,revision:1,opened:['2027-01-15']}),{status:400});
  assert.throws(()=>service.setSettings(3,{...settings,revision:1,workdays:[]}),{status:400});
  assert.equal(service.summary(1,now).notices.length,0);
  assert.equal(service.summary(1,date('2027-01-14T07:00:00Z')).notices.length,1);
  assert.deepEqual(model.localNow(date('2027-03-28T06:00:00Z'),'Europe/Berlin'),{day:'2027-03-28',time:'08:00'});
  assert.deepEqual(model.localNow(date('2027-10-31T07:00:00Z'),'Europe/Berlin'),{day:'2027-10-31',time:'08:00'});
});

test('7, 7a – Markierungen sind geteilt, fallbezogen und ändern keine Kalenderdaten oder Warnungen',()=>{
  const rows=Array.from({length:10},(_,i)=>({...base,id:'a'+i,calEventId:'event-'+i}));
  save(rows);
  const mark=(userId,i,officeDeadline)=>service.markOffice(userId,{...service.summary(userId,now).deadlines[i],officeDeadline});
  const stale=service.summary(2,now).deadlines[0];
  for(let i=0;i<3;i++)mark(1,i,true);
  assert.equal(service.summary(2,now).office.length,3);
  assert.throws(()=>service.markOffice(2,{...stale,officeDeadline:false}),{status:409});
  mark(2,0,false);
  assert.equal(service.summary(1,now).office.length,2);
  assert.equal(service.summary(2,now).notices.length,10);
  assert.equal(service.summary(3,now).notices.length,0);
  assert.equal(service.summary(4,now).office.length,0);
  const stored=JSON.parse(raw());
  assert.equal(stored.other,'erhalten');
  assert.deepEqual(stored.fristen.map(({officeDeadline,...r})=>r),rows);
  assert.equal(db.prepare('SELECT count(*) n FROM calendar_reminder_ack').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM calendar_events').get().n,0);
  const former=service.summary(2,now).office[0];
  grant('read');
  assert.throws(()=>service.markOffice(2,{...former,officeDeadline:false}),{status:403});
  revoke();
  const view=service.summary(2,now);
  assert.equal(view.office.length,0);assert.equal(view.notices.length,0);
  assert.throws(()=>service.markOffice(2,{...former,officeDeadline:false}),{status:403});
});

test('16, 17 – Bestätigung gehört zum Zeitpunkt und zur Person. Ende der Vertretung und Entzug greifen sofort',()=>{
  const original=raw();
  assert.throws(()=>service.acknowledge(2,ref,date('2027-01-15T06:59:59Z')),{status:409});
  assert.throws(()=>service.acknowledge(3,ref,now),{status:403});
  assert.deepEqual(service.acknowledge(2,ref,now),{confirmed:true,repeated:false});
  assert.equal(service.acknowledge(2,ref,now).repeated,true);
  assert.equal(service.summary(1,now).notices[0].confirmations[0].by,'Vertretung');
  service.acknowledge(1,ref,now);
  assert.equal(service.summary(2,now).notices[0].confirmations.length,2);
  assert.equal(raw(),original);
  const due=service.summary(2,date('2027-01-18T07:00Z'));
  assert.equal(due.due.length,1);assert.equal(due.notices.length,1);
  assert.equal(due.notices[0].confirmations.length,0);
  const next=date('2027-01-19T07:00Z');
  assert.equal(service.summary(2,next).notices.length,0);
  assert.equal(service.summary(1,next).overdue.length,1);
  assert.equal(service.summary(1,next).notices.length,1);
  revoke();assert.throws(()=>service.acknowledge(2,ref,now),{status:403});
  assert.throws(()=>service.validateResponsible({responsibleUserId:2},'case-a'),{status:400});
  save([{...base,status:'erledigt'}]);
  assert.equal(service.summary(1,next).notices.length,0);
  assert.throws(()=>service.acknowledge(1,ref,now),{status:409});
});

test('Gleichnamige Fälle bleiben unterscheidbar. Bürofristen ohne Datum erzeugen keine Warnung.',()=>{
  const put=db.prepare("UPDATE cases SET label=?,stammdaten_json=? WHERE id='case-b'");
  const other=db.prepare("SELECT label,stammdaten_json FROM cases WHERE id='case-b'").get();
  try{
    put.run('Fall Test',JSON.stringify({fristen:[{...base,dueDate:'',officeDeadline:true}]}));
    const admin=service.summary(3,now);
    assert.equal(new Set(admin.deadlines.map(row=>row.caseLabel)).size,2);
    assert.equal(admin.office.length,1);
    const own=service.summary(4,now);
    assert.equal(own.overdue.length,0);
    assert.equal(own.notices.length,0);
    assert.equal(own.upcoming.length,0);
    assert.equal(own.office[0].caseLabel,'Fall Test');
    service.markOffice(4,{...own.office[0],officeDeadline:false});
    assert.equal(service.summary(4,now).office.length,0);
  }finally{put.run(other.label,other.stammdaten_json)}
});

test('Eine explizite Zuständigkeit ersetzt die Fallzuständigkeit und gibt selbst keine Berechtigung',()=>{
  save([{...base,responsibleUserId:2}]);
  assert.equal(service.summary(1,now).notices.length,0);
  assert.equal(service.summary(2,now).notices.length,1);
  assert.throws(()=>service.acknowledge(1,ref,now),{status:403});
  revoke();
  assert.equal(service.summary(2,now).deadlines.length,0);
  assert.equal(service.summary(1,now).deadlines[0].responsible,'');
});

test('15a – Hohe Priorität ist keine Freigabe. Kritische Fristen erzeugen ausschließlich neutrale, gerätegebundene Meldungen',async()=>{
  const first=register(1),second=register(2);
  assert.notEqual(first.id,second.id);
  const sent=[];
  const send=async(sub,body,options)=>{
    sent.push({endpoint:sub.endpoint,body});
    const details=webpush.generateRequestDetails(sub,body,options);
    assert.ok(details.headers.Authorization);
    assert.equal(details.headers['Content-Encoding'],'aes128gcm');
    assert.equal(details.body.includes(Buffer.from(body)),false);
  };
  await push.tick(()=>now,send);assert.deepEqual(sent,[]);
  save([{...base,critical:true,priority:'normal',officeDeadline:false}]);
  await Promise.all([push.tick(()=>now,send),push.tick(()=>now,send)]);
  assert.equal(sent.length,2);
  assert.equal(push.devices(1)[0].lastOk,+now);
  const rawDevice=JSON.stringify(db.prepare('SELECT * FROM calendar_reminder_devices').all());
  assert.equal(rawDevice.includes(first.sub.endpoint),false);
  const token=JSON.parse(sent.find(s=>s.endpoint===first.sub.endpoint).body).token;
  for(const s of sent)assert.match(s.body,/^\{"token":"[\w-]{43}"\}$/);
  assert.equal(push.authorizeDisplay(2,token,now),false);
  assert.equal(push.authorizeDisplay(1,token,now),true);
  assert.equal(push.authorizeDisplay(1,token,now),false);
  revoke();
  const secondToken=JSON.parse(sent.find(s=>s.endpoint===second.sub.endpoint).body).token;
  assert.equal(push.authorizeDisplay(2,secondToken,now),false);
  await push.tick(()=>date('2027-01-17T07:00Z'),send);
  assert.equal(sent.length,3);
  save([{...base,critical:false}]);
  assert.equal(push.authorizeDisplay(1,JSON.parse(sent[2].body).token,date('2027-01-17T07:01Z')),false);
  save([{...base,critical:true,status:'erledigt'}]);
  await push.tick(()=>date('2027-01-19T07:00Z'),send);
  assert.equal(sent.length,3);
});

test('Nur öffentliche Push-Dienste, keine dauernden Wiederholungen und keine Weitergabe nach Widerruf',async()=>{
  const {sub,id}=register(1);register(2);
  for(const endpoint of ['http://web.push.apple.com/synthetic','https://127.0.0.1/x','https://web.push.apple.com.example.org/x',
    'https://web.push.apple.com@localhost/x','https://fcm.googleapis.com/send','https://web.push.apple.com:444/x']){
    assert.throws(()=>push.validateSubscription({...sub,endpoint}),{status:400});
  }
  for(const ip of ['127.0.0.1','169.254.169.254','10.0.0.1','::1','::ffff:192.168.3.2','fe80::ab','fc00::42'])assert.equal(push.publicAddress(ip),false);
  assert.throws(()=>push.revoke(2,id),{status:404});
  save([{...base,critical:true}]);
  let called=0;
  const send=async()=>{called++;revoke();throw Object.assign(new Error('abgelehnt'),{statusCode:503})};
  await push.tick(()=>now,send);await push.tick(()=>now,send);
  assert.equal(called,1);
  assert.equal(push.devices(1)[0].errorStatus,503);
  await push.tick(()=>new Date(+now+180000),async()=>{called++;throw Object.assign(new Error('gelöscht'),{statusCode:410})});
  assert.equal(called,2);
  assert.equal(push.devices(1).length,0);
});

test('Worker prüft die Anmeldung vor der Anzeige und übernimmt keine mitgelieferten Texte',async()=>{
  let authorized=false;
  const handlers={},shown=[],worker={addEventListener:(type,fn)=>{handlers[type]=fn},registration:{showNotification:(...args)=>shown.push(args)}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../frontend/calendar-reminder-sw.js'),'utf8'),{
    self:worker,fetch:async()=>Response.json({show:authorized})
  });
  const invoke=()=>{let job;handlers.push({data:{json:()=>({token:'x'.repeat(43),title:'vertraulicher Inhalt'})},waitUntil:p=>{job=p}});return job};
  await invoke();assert.deepEqual(shown,[]);
  authorized=true;await invoke();
  assert.equal(JSON.stringify(shown),JSON.stringify([['Kritische Frist',{body:'Bitte in der Software prüfen.'}]]));
});

test('API sperrt lokale Sitzungen, prüft aktuelle Konten und vermeidet Falldaten in Geräteantworten',async()=>{
  const get=path=>router.stack.find(layer=>layer.route?.path===path).route.stack.at(-1).handle;
  const mode=router.stack.find(layer=>layer.handle.name==='requireOnlineMode');
  assert.ok(mode);
  let status=200,response;
  const res={status(n){status=n;return this},json(obj){response=obj}};
  const req={session:{userId:1,mode:'local'}};
  mode.handle(req,res,()=>assert.fail('Lokalmodus ist nicht online'));
  assert.equal(status,403);
  req.session.mode='online';
  get('/')(req,res);
  assert.equal(response.deadlines.length,1);
  db.exec('UPDATE users SET active=0 WHERE id=1');
  status=200;get('/')(req,res);
  assert.equal(status,403);
  assert.equal(JSON.stringify(response).includes('Testtitel'),false);
});
