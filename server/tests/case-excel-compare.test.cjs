'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'excel-compare-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'db.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'documents'),ENCRYPTION_KEY:'8'.repeat(64)});
const db = require('../src/database');
const cases = require('../src/modules/cases/routes');
const auth = require('../src/middleware/authentication');
const barrier = require('../src/middleware/application-write-barrier');
const audit = require('../src/middleware/audit');
const storage = require('../src/modules/documents/routes').intern.documentStorage;
const express = require('express');
const demo = 'de300001-0000-4000-8000-000000000001';
let server, origin, locked;
const messages = [];
const master = {person:{lastName:'Muster',firstName:'Eva',birthDate:'03.04.1980'},care:{fileNumber:'AZ-1'},
  handkasse:[{id:'alt',type:'einnahme',amount:20,purpose:'Vorher',extra:true}],
  archives:[{id:'Archiv',snapshot:{text:'bleibt'}}], accounting:{details:'nicht übertragen'},extra:{test:1}};
const contact = {institution:'Vormals',role:'Heim',extra:'nur in der Datenbank'};
const note = {date:'10.04.2026',note:'Bisher',photos:[{id:'anhang',filename:'anhang.pdf',extra:'bleibt',mimeType:'application/pdf'}]};
const getCase=id=>db.prepare('SELECT * FROM cases WHERE id=?').get(id);
const read = (table,id) => JSON.parse(db.prepare('SELECT data_json FROM '+table+' WHERE id=?').get(id).data_json);
const all = table => db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all();
const snapshot = () => ['cases','case_reports','case_contacts','case_doku_entries','addressbook_history','audit_log'].map(all);
const change = (path,value) => ({path,value});
const edit = change(['stammdaten','person','city'],'Dresden');
function body(revision,changes=[edit],caseId='mine'){return {caseId,revision,changes};}
async function request(data,caseId='mine',role='manager',windowId='one') {
  const response = await fetch(origin+'/api/cases/'+caseId+'/excel-compare',{
    method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json','X-Window-Id':windowId,'test-role':role},
    body:JSON.stringify(data)
  });
  return {status:response.status,body:await response.json(),cache:response.headers.get('cache-control')};
}
async function preview(id){
  const r=await request(undefined,id);assert.equal(r.status,200,r.body.error);assert.match(r.cache,/no-store/);
  return r.body;
}
before(async()=>{
  db.exec(`INSERT INTO users(id,username,password_hash,is_admin,allow_online,active,allow_case_management)
    VALUES(1,'admin','x',1,1,1,1),(2,'fachkraft','x',0,1,1,1),(3,'keine-verwaltung','x',0,1,1,0)`);
  const insert=db.prepare('INSERT INTO cases(id,owner_user_id,archived) VALUES(?,?,?)');
  for(const [id,owner] of [['mine',2],['copy',2],['other',1],['shared',1],['read',1],['archive',2],[demo,2]]){
    insert.run(id,owner,id==='archive'?1:0);
  }
  db.exec(`INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'write'),('read',2,'read');
    INSERT INTO office_contacts(id,data_json) VALUES('office','{"institution":"Zentrale"}');
    INSERT INTO case_reports(case_id,report_id,data_json) VALUES('mine','initial','{"text":"Unberührt"}');`);
  cases.setRealtime({
    canEditOverviewDeadline(id,user,windowId){return !locked || (id==='mine'&&user===2&&windowId==='holder');},
    broadcastToCase(id,msg,windowId){messages.push({id,msg,windowId,transaction:db.inTransaction});}
  });
  const app = express();
  app.use(barrier.middleware,express.json(),(req,res,next)=>{
    const role=req.get('test-role');
    req.session=role==='none'?{}:{userId:role==='admin'?1:role==='stale'?3:2,isAdmin:role==='admin'||role==='stale',
      displayName:'Tester',mode:role==='demo'?'demo':'online',allowCaseManagement:role!=='no-manager',
      canViewCases:role!=='no-view',canEditCases:role!=='no-edit',canViewAllCases:true};
    next();
  });
  app.use('/api',auth.requireOnlineMode,audit.verarbeitungsLog());
  app.use('/api/cases',cases);
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve)});
  origin='http://127.0.0.1:'+server.address().port;
});
beforeEach(()=>{
  db.exec(`DELETE FROM case_doku_entries; DELETE FROM case_contacts; DELETE FROM audit_log; DELETE FROM addressbook_history;
    UPDATE users SET active=1,permissions_json='{}' WHERE id=2;`);
  db.prepare("UPDATE cases SET label='Muster, Eva',file_number='AZ-1',stammdaten_json=?").run(JSON.stringify(master));
  db.prepare("INSERT INTO case_contacts(id,case_id,data_json) VALUES('old-contact','mine',?)").run(JSON.stringify(contact));
  db.prepare("INSERT INTO case_doku_entries(id,case_id,data_json) VALUES('old-note','mine',?)").run(JSON.stringify(note));
  messages.length=0;locked=false;
});
after(async()=>{
  cases.setRealtime(null);
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});

test('Vorschau liest die gezielte Akte konsistent und ohne Änderungen oder Berichte',async()=>{
  const before=snapshot();
  const data=await preview();
  assert.equal(data.caseId,'mine');assert.equal(data.label,'Muster, Eva');assert.equal(data.fileNumber,'AZ-1');
  assert.match(data.revision,/^[0-9a-f]{64}$/);assert.equal(data.revision,(await preview()).revision);
  const {accounting,archives,...visibleMaster}=master;
  assert.deepEqual(data.current.stammdaten,visibleMaster);
  assert.deepEqual(data.current.contacts,[{...contact,id:'old-contact'}]);
  assert.equal(data.current.documentationEntries[0].id,'old-note');
  assert.equal(data.current.documentationEntries[0].photos[0].extra,undefined);
  assert.equal(data.current.reports,undefined);
  assert.deepEqual(snapshot(),before);assert.deepEqual(messages,[]);
});
test('Nur gewählte Felder ändern, IDs und fremde Felder erhalten, neue Zeilen mit serverseitigen IDs anfügen',async()=>{
  const {revision}=await preview();
  const changes=[
    change(['stammdaten','person','houseNumber'],'18'),
    change(['stammdaten','handkasse',0,'purpose'],'Neuer Zweck'),
    change(['stammdaten','fristen','+'],{title:'Meldung',dueDate:'2026-04-04'}),
    change(['stammdaten','assets','begin','+'],{category:'Konto',details:'Girokonto',amount:0}),
    change(['contacts',0,'institution'],'Haus'),
    change(['contacts',0,'tags','+'],'Büro'),
    change(['contacts','+'],{institution:'Schule'}),
    change(['documentationEntries',0,'note'],'Ergänzung'),
    change(['documentationEntries','+'],{date:'10.06.2026',note:'Neuer Vermerk'})
  ];
  const other=getCase('other');
  const r=await request(body(revision,changes));
  assert.equal(r.status,200,r.body.error);
  const {events,...confirmation}=r.body;
  assert.deepEqual(confirmation,{ok:true,caseId:'mine',revision:(await preview()).revision,applied:changes.length});
  assert.equal(messages[0].msg.type,'excel-compare');
  assert.deepEqual(events,messages[0].msg.events);
  assert.notEqual(r.body.revision,revision);
  const updated=JSON.parse(getCase('mine').stammdaten_json);
  assert.deepEqual(updated.person,{...master.person,house:'18',houseNumber:'18',address:'18'});
  assert.deepEqual(updated.handkasse,[{...master.handkasse[0],purpose:'Neuer Zweck'}]);
  assert.match(updated.fristen[0].id,/^[a-f0-9-]{36}$/);
  assert.match(updated.assets.begin[0].id,/^[a-f0-9-]{36}$/);assert.equal(updated.assets.begin[0].amount,0);
  assert.deepEqual(updated.archives,master.archives);assert.deepEqual(updated.accounting,master.accounting);
  assert.deepEqual(getCase('other'),other);assert.equal(all('case_reports')[0].data_json,'{"text":"Unberührt"}');
  assert.deepEqual(read('case_contacts','old-contact'),{...contact,institution:'Haus',tags:['Büro']});
  assert.deepEqual(read('case_doku_entries','old-note'),{...note,note:'Ergänzung'});
  assert.equal(all('addressbook_history').length,2);
  for(const table of ['case_contacts','case_doku_entries']){
    const rows=all(table);assert.equal(rows.length,2);
    assert.match(rows[1].id,/^[0-9a-f-]{36}$/);assert.equal(rows[1].case_id,'mine');assert.equal(rows[1].updated_by,2);
    assert.equal(JSON.parse(rows[1].data_json).id,undefined);
  }
  assert.equal(all('audit_log').length,1);assert.equal(all('audit_log')[0].case_id,'mine');
  assert.doesNotMatch(JSON.stringify(all('audit_log')),/Schule|Meldung|Zweck|Girokonto|Vermerk/);
  assert.equal(messages.length,1);assert.ok(messages.every(m=>!m.transaction&&m.windowId==='one'&&m.id==='mine'));
  const patches=events[0].patches;
  assert.ok(patches.some(p=>p.path==='handkasse.0.purpose'&&p.value==='Neuer Zweck'));
  assert.ok(patches.some(p=>p.path==='person.house'&&p.value==='18'));
  assert.ok(patches.some(p=>p.path==='assets.begin'&&p.value[0].id===updated.assets.begin[0].id));
  assert.ok(!patches.some(p=>p.path==='handkasse'||p.path==='accounting'||p.path==='assets'));
  assert.deepEqual(events.slice(1).map(m=>[m.type,m.action]),
    [['contact','update'],['contact','create'],['doku-entry','update'],['doku-entry','create']]);
  assert.equal((await request(body(revision,changes))).status,409);
});
test('Unterlisten bestehender und neuer Kontakte erhalten jeweils eigene IDs, Textlisten bleiben unverändert',async()=>{
  const {revision}=await preview();
  const way={label:'Telefon',type:'phone',value:'0123 4567',preferred:false};
  const person={name:'Zuständig',contactWays:[way]};
  const address={label:'Standort',street:'Testweg',house:'10'};
  const field={label:'Gruppe',type:'select',value:'A',options:['A','B']};
  const changes=[
    change(['contacts',0,'people','+'],person),
    change(['contacts',0,'addresses','+'],address),
    change(['contacts',0,'customFields','+'],field),
    change(['contacts',0,'contactWays','+'],way),
    change(['contacts','+'],{institution:'Schule',people:[person],addresses:[address],customFields:[field],contactWays:[way]})
  ];
  const response=await request(body(revision,changes));
  assert.equal(response.status,200,response.body.error);
  const ids=new Set();
  for(const row of all('case_contacts')){
    const data=JSON.parse(row.data_json);
    for(const child of [data.addresses[0],data.people[0],data.people[0].contactWays[0],data.customFields[0],data.contactWays[0]]){
      assert.match(child.id,/^[a-f0-9-]{36}$/);
      ids.add(child.id);
    }
    assert.deepEqual(data.customFields[0].options,['A','B']);
  }
  assert.equal(ids.size,10);
  const second=await preview();
  const index=second.current.contacts.findIndex(c=>c.id==='old-contact');
  const more=body(second.revision,[change(['contacts',index,'people',0,'contactWays','+'],{type:'email',label:'Postfach',value:'test@example.invalid'})]);
  assert.equal((await request(more)).status,200);
  const ways=read('case_contacts','old-contact').people[0].contactWays;
  assert.equal(ways.length,2);assert.ok(ids.has(ways[0].id));assert.ok(!ids.has(ways[1].id));
});
test('Revision bindet Fall, Kontakt-, Dokumentations- und Stammdaten auch bei gleichem Zeitstempel',async()=>{
  const rev=(await preview()).revision;
  assert.equal((await request(body(rev,[edit],'copy'),'copy')).status,409);
  assert.equal((await request(body(rev,[edit],'copy'))).status,400);
  for(const sql of [
    "UPDATE case_contacts SET data_json='{}' WHERE id='old-contact'",
    "UPDATE case_doku_entries SET data_json='{}' WHERE id='old-note'",
    "UPDATE cases SET stammdaten_json='{}' WHERE id='mine'",
    "UPDATE cases SET label='Manuell' WHERE id='mine'"]){
    const previous=await preview();db.exec(sql);const before=snapshot();
    assert.equal((await request(body(previous.revision))).status,409);
    assert.deepEqual(snapshot(),before);
  }
  assert.deepEqual(messages,[]);
  const latest=await preview();
  const attempts=await Promise.all([request(body(latest.revision)),request(body(latest.revision))]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  assert.equal(all('audit_log').length,1);
});
test('Eine neue E-Mail-Adresse überschreibt den bevorzugten Kontaktweg nicht stillschweigend',async()=>{
  const email='vorher@example.invalid',newEmail='neu@example.invalid';
  const way={id:'w',label:'Büro',type:'email',value:email,preferred:true};
  db.prepare("UPDATE case_contacts SET data_json=? WHERE id='old-contact'").run(JSON.stringify({...contact,email,contactWays:[way]}));
  const {revision}=await preview(),before=snapshot();
  const primary=change(['contacts',0,'email'],newEmail);
  const preferred=change(['contacts',0,'contactWays',0,'value'],newEmail);
  for(const partial of [primary,preferred]){
    const response=await request(body(revision,[edit,partial]));
    assert.equal(response.status,400);assert.match(response.body.error,/Kontaktweg/);
    assert.deepEqual(snapshot(),before);
  }
  assert.equal((await request(body(revision,[primary,preferred]))).status,200);
  assert.deepEqual(read('case_contacts','old-contact'),{...contact,email:newEmail,contactWays:[{...way,value:newEmail}]});
});
test('Sitzung, aktuelle Online-Rechte, Freigabe, Archiv, Demo und Bearbeitungssperre schützen den Zielfall',async()=>{
  for(const [id,role,status] of [['mine','none',401],['mine','no-view',403],['mine','no-manager',403],['mine','stale',403],
    ['other','manager',403],['archive','admin',409],[demo,'admin',403],['missing','admin',404],['mine','demo',403]]){
    assert.equal((await request(undefined,id,role)).status,status);
  }
  assert.equal((await request(body((await preview('read')).revision,[edit],'read'),'read')).status,403);
  const input=body((await preview()).revision);
  assert.equal((await request(input,'mine','no-edit')).status,403);
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{editCases:false}}));
  assert.equal((await request(input)).status,403);
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=2");
  locked=true;assert.equal((await request(input)).status,409);
  const lock=await barrier.begin('Test');try{assert.equal((await request(input,'mine','manager','holder')).status,503)}finally{lock.release()}
  assert.deepEqual(messages,[]);assert.deepEqual(all('audit_log'),[]);
  assert.equal((await request(input,'mine','manager','holder')).status,200);
  locked=false;
  assert.equal((await request(body((await preview('shared')).revision,[edit],'shared'),'shared')).status,200);
});
test('Entzug nach Vorschau und nachträgliche Archivierung verhindern auch einen bestätigten Import',async()=>{
  const input=body((await preview('shared')).revision,[edit],'shared');
  try{
    db.exec("UPDATE case_access SET level='read' WHERE case_id='shared'");
    assert.equal((await request(input,'shared')).status,403);
    db.exec("UPDATE case_access SET level='write' WHERE case_id='shared'; UPDATE cases SET archived=1 WHERE id='shared'");
    assert.equal((await request(input,'shared')).status,409);
    db.exec("UPDATE cases SET archived=0 WHERE id='shared'");
    for (const patch of [{caseManagement:false},{viewCases:false}]){
      db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:patch}));
      assert.equal((await request(undefined,'shared')).status,403);
      assert.equal((await request(input,'shared')).status,403);
    }
    assert.deepEqual(JSON.parse(getCase('shared').stammdaten_json),master);
    assert.deepEqual(messages,[]);assert.deepEqual(all('audit_log'),[]);
  }finally{
    db.exec("UPDATE case_access SET level='write' WHERE case_id='shared'; UPDATE cases SET archived=0 WHERE id='shared'; UPDATE users SET permissions_json='{}' WHERE id=2");
  }
});
test('Abgleich weist nicht freigegebene Änderungen, technische IDs und versteckte Komplettimporte zurück',async()=>{
  const {revision}=await preview(),before=snapshot();
  const invalid=[
    change(['contacts',0,'id'],'other'),change(['contacts','+'],{id:'x',institution:'Fremd'}),
    change(['contacts','+'],{lastName:'Ziel','people.contactWays':[{label:'Verdeckt',value:'0123',type:'phone'}]}),
    change(['stammdaten','handkasse',0,'type'],'Umbuchung'),change(['stammdaten','handkasse',0,'amount'],-200),
    change(['stammdaten','handkasse',0,'amount'],'0'),change(['stammdaten','person','lastName'],'Name\nZweite Zeile'),
    change(['stammdaten','care','fileNumber'],'AZ\r\nZweite Zeile'),
    change(['documentationEntries',0,'photos'],[]),change(['stammdaten','person','__proto__'],'abc'),
    change(['stammdaten','handkasse',55,'purpose'],'abc'),change(['reports','initial'],'abc'),
    change(['stammdaten','archives','+'],{id:'x'}),change(['stammdaten','accounting','x'],'abc')
  ];
  for (const data of [{...body(revision),stammdaten:{}},body(revision,[]),...invalid.map(c=>body(revision,[edit,c]))]){
    assert.equal((await request(data)).status,400);
  }
  assert.deepEqual(snapshot(),before);assert.deepEqual(messages,[]);
});
test('Zentrale Kontakte, verknüpfte Fristen und automatische Vermerke werden nicht überschrieben',async()=>{
  db.exec("INSERT INTO addressbook_links VALUES('old-contact','office')");
  const fristen=[{calendarPlan:1},{todoId:'t'},{calEventId:'e'},{source:'derived'},{source:'schuldenregulierung'}]
    .map((details,i)=>({id:'f'+i,title:'Bleibt',...details}));
  const assets={begin:[{category:'Extern',amount:200,source:'schuldenregulierung'}]};
  db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='mine'").run(JSON.stringify({...master,fristen,assets}));
  db.prepare("UPDATE case_doku_entries SET data_json=? WHERE id='old-note'").run(JSON.stringify({...note,_autoDoku:{sourceId:'f'}}));
  const addNote=db.prepare("INSERT INTO case_doku_entries (id,case_id,data_json) VALUES(?,'mine',?)");
  addNote.run('linked-note',JSON.stringify({...note,sourceProfileId:'profile'}));
  addNote.run('export-note',JSON.stringify({...note,sourceExportId:'export'}));
  const {revision,current}=await preview();
  assert.equal(current.contacts[0].centralContactId,'office');
  const before=snapshot();
  for(const protectedChange of [change(['contacts',0,'institution'],'Andere'),
    change(['stammdaten','assets','begin',0,'amount'],100),
    ...fristen.map((_,i)=>change(['stammdaten','fristen',i,'title'],'Neu')),
    ...current.documentationEntries.map((_,i)=>change(['documentationEntries',i,'note'],'Unzulässig'))]){
    assert.equal((await request(body(revision,[edit,protectedChange]))).status,400);
  }
  assert.deepEqual(snapshot(),before);
  assert.equal((await request(body(revision,[change(['contacts',0,'role'],'Zulässig')]))).status,200);
  assert.deepEqual(read('case_contacts','old-contact'),{...contact,role:'Zulässig'});
  assert.equal(read('office_contacts','office').institution,'Zentrale');
});
test('Bei Fehlern werden auch vorherige Teiländerungen und der Kontaktverlauf zurückgerollt',async()=>{
  const {revision}=await preview();
  const input=body(revision,[edit,change(['contacts',0,'institution'],'Darf nicht bleiben'),
    change(['documentationEntries','+'],{date:'10.06.2026',note:'Neue Notiz'})]);
  for(const table of ['case_doku_entries','audit_log']){
    const before=snapshot();
    db.exec("CREATE TEMP TRIGGER failbefore BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'Testfehler'); END");
    try{
      const response=await request(input);
      assert.equal(response.status,500);
      assert.doesNotMatch(response.body.error,/Testfehler/);
      assert.deepEqual(snapshot(),before);assert.deepEqual(messages,[]);
    }finally{db.exec('DROP TRIGGER failbefore')}
  }
  assert.equal((await request(input)).status,200);
});
test('Bezeichnung, gerichtliches Aktenzeichen und Fallordner folgen der Auswahl, individuelle Titel bleiben erhalten',async()=>{
  const old=storage.ensureCaseLayout('mine',2);
  const oldFile=path.join(storage.root(),old.caseRoot.storageRelpath,'Test.txt');
  fs.writeFileSync(oldFile,'Inhalt');
  const changes=[change(['stammdaten','person','lastName'],'Neuername'),change(['stammdaten','care','fileNumber'],'AZ-2')];
  const r=await request(body((await preview()).revision,changes));
  assert.equal(r.status,200,r.body.error);assert.equal(r.body.storageWarning,undefined);
  assert.equal(getCase('mine').file_number,'AZ-2');assert.equal(getCase('mine').label,'Neuername, Eva');
  const moved=storage.caseRootInfo('mine',false);
  assert.match(moved.folderName,/Neuername/);
  assert.equal(fs.readFileSync(path.join(storage.root(),moved.storageRelpath,'Test.txt'),'utf8'),'Inhalt');
  db.exec("UPDATE cases SET label='Eigener Titel' WHERE id='mine'");
  const sync=storage.syncCaseRoot;
  storage.syncCaseRoot=()=>{throw Error('Testfehler')};
  try{
    const r2=await request(body((await preview()).revision,[change(['stammdaten','person','lastName'],'Drittername')]));
    assert.equal(r2.status,200);assert.equal(r2.body.storageWarning,true);
    assert.equal(getCase('mine').label,'Eigener Titel');
    assert.equal(JSON.parse(getCase('mine').stammdaten_json).person.lastName,'Drittername');
  }finally{storage.syncCaseRoot=sync}
});
