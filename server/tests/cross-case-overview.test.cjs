'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-case-'));
Object.assign(process.env, { RUNTIME_ROOT:root, DB_PATH:path.join(root, 'test.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'data'), ENCRYPTION_KEY:'8'.repeat(64) });
const db = require('../src/database');
const app = require('express')();
let server, origin;
const demo = 'de300001-0000-4000-8000-000000000001';
const payload = {
  person:{firstName:'Eva', photo:'EXCLUDE_PHOTO'}, care:{fileNumber:'AZ1'},
  contactProfile:{notes:'Hinweis'}, rechtlicherBetreuer:'p', vertretung:'v',
  accounting:{text:'EXCLUDE_ACCOUNTING'}, other:'EXCLUDE_PRIVATE',
  exportHistory:[{id:'e',subject:'Brief',status:'sent',body:'EXCLUDE_BODY',events:[{type:'sent'}]}],
  archives:[{id:'v',title:'Version',reportId:'r',snapshot:{text:'EXCLUDE_ARCHIVE'}}],
  fristen:[{id:'one',status:'offen',title:'Prüfen',note:'nur im Detail'},{id:'two',status:'erledigt'}]
};
before(async () => {
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)");
  const insert = db.prepare('INSERT INTO cases(id,label,owner_user_id,stammdaten_json,archived) VALUES(?,?,?,?,?)');
  for (const [id,owner] of [['mine',2],['shared',1],['foreign',1],['archived',2],[demo,2]]) {
    insert.run(id,'Test '+id,owner,JSON.stringify(payload),id==='archived'?1:0);
  }
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'read')");
  db.prepare("INSERT INTO case_contacts(id,case_id,data_json) VALUES('c','mine',?)").run(JSON.stringify({lastName:'Kontakt',extra:'Zusatz'}));
  db.prepare("INSERT INTO case_doku_entries(id,case_id,data_json) VALUES('d','mine',?)").run(JSON.stringify({note:'Test',extra:true,photos:[{id:'a',mimeType:'image/jpeg',filename:'a.jpg',uploadedAt:'2026-04-04T11:00:00.000Z'}]}));
  db.prepare("INSERT INTO case_reports(case_id,report_id,data_json) VALUES('mine','r',?)").run(JSON.stringify({text:'EXCLUDE_REPORT'}));
  app.use((req,res,next)=>{
    const role=req.get('test-role');
    req.session={userId:role==='admin'?1:2,isAdmin:role==='admin',canViewAllCases:role==='all',mode:'online',canViewCases:role!=='blocked',canViewDocuments:role==='admin'};
    next();
  });
  app.use('/cases',require('../src/modules/cases/routes'));
  app.use('/deadlines',require('../src/modules/calendar/day-index'));
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve)});
  origin='http://127.0.0.1:'+server.address().port;
});
after(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});
async function get(path,role='reader'){
  const r=await fetch(origin+path,{headers:{'test-role':role}});
  return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};
}
test('Fallüberblick behält Schreibdatensätze intakt, ohne Arbeitsstände oder Dateiinhalte zu verteilen',async()=>{
  const r=await get('/cases/cross-case?id=mine','admin');
  assert.equal(r.status,200);assert.match(r.cache,/no-store/);
  const {data}=r.body.cases[0];
  assert.doesNotMatch(JSON.stringify(data),/EXCLUDE/);
  assert.equal(data.stammdaten.archives[0].title,'Version');
  assert.equal(data.stammdaten.exportHistory[0].events[0].type,'sent');
  assert.equal(data.stammdaten.rechtlicherBetreuer,'p');
  assert.deepEqual(data.stammdaten.fristen,payload.fristen);
  const full=await get('/cases/mine/load','admin');
  assert.deepEqual(full.body.stammdaten.data,payload);
  assert.equal(full.body.reports.reports[0].data.text,'EXCLUDE_REPORT');
  for(const [items,records] of [[data.contacts,full.body.contacts.contacts],[data.documentationEntries,full.body.dokuEntries.entries]]){
    assert.equal(items.length,1);assert.deepEqual(items,records.map(r=>({...r.data,id:r.id})));
  }
});
test('Eigentümer, Freigaben, Archiv und Demo werden beim Abruf neu geprüft',async()=>{
  const path='/cases/cross-case?id=foreign&id=mine&id=shared&id=archived&id=missing&id='+demo;
  assert.equal((await get(path,'blocked')).status,403);
  assert.deepEqual((await get(path,'admin')).body.cases.map(c=>c.id),['foreign','mine','shared']);
  assert.deepEqual((await get(path,'all')).body.cases.map(c=>c.id),['foreign','mine','shared']);
  const data=(await get(path)).body.cases;
  assert.deepEqual(data.map(c=>c.id),['mine','shared']);
  assert.ok(!data[1].data.contacts.length&&!data[1].data.documentationEntries.length);
  try {
    db.exec("DELETE FROM case_access WHERE case_id='shared'");
    assert.deepEqual((await get(path)).body.cases.map(c=>c.id),['mine']);
    assert.equal((await get('/cases/foreign/load')).status,403);
    assert.deepEqual((await get('/cases/cross-case?id=foreign&id='+demo)).body.cases,[]);
    db.exec("UPDATE cases SET owner_user_id=NULL WHERE id='foreign'");
    assert.deepEqual((await get(path)).body.cases.map(c=>c.id),['foreign','mine']);
  } finally {
    db.exec("UPDATE cases SET owner_user_id=1 WHERE id='foreign'; INSERT OR REPLACE INTO case_access(case_id,user_id,level) VALUES('shared',2,'read')");
  }
});
test('Unvollständige Archiv- und Versanddaten blockieren weder einen Fall noch die Gruppe',async()=>{
  const legacy={
    archives:[null,[],false,{snapshot:{text:'EXCLUDE'}},{title:'Brieffassung'}],
    exportHistory:[null,42,'EXCLUDE',{subject:'Antrag',events:[null,{},[],{type:'sent',payload:'EXCLUDE'}]}]
  };
  const malformed={archives:'EXCLUDE',exportHistory:{body:'EXCLUDE'}};
  const insert=db.prepare('INSERT INTO cases(id,label,owner_user_id,stammdaten_json) VALUES(?,?,2,?)');
  try{
    insert.run('legacy','Alt',JSON.stringify(legacy));
    insert.run('malformed','Unvollständig',JSON.stringify(malformed));
    const r=await get('/cases/cross-case?id=legacy&id=mine&id=malformed');
    assert.equal(r.status,200);
    assert.deepEqual(r.body.cases.map(c=>c.id),['legacy','mine','malformed']);
    assert.deepEqual(r.body.cases[0].data.stammdaten,{
      archives:[{title:'Brieffassung'}],exportHistory:[{subject:'Antrag',events:[{type:'sent'}]}]
    });
    assert.deepEqual(r.body.cases[2].data.stammdaten,{archives:[],exportHistory:[]});
    assert.doesNotMatch(JSON.stringify(r.body),/EXCLUDE/);
    assert.deepEqual((await get('/cases/legacy/load')).body.stammdaten.data,legacy);
  }finally{db.exec("DELETE FROM cases WHERE id IN ('legacy','malformed')")}
});
test('Ungültige, mehrdeutige und zu große Gruppen werden abgewiesen',async()=>{
  for(const query of ['','id=','id=mine&id=mine',Array.from({length:25},(_,i)=>'id='+i).join('&')]){
    assert.equal((await get('/cases/cross-case?'+query)).status,400);
  }
});
test('Kurzliste enthält offene Fristen ohne Datum, der Posteingang lädt nur Fristen seines Zielfalls',async()=>{
  const summary=await get('/deadlines?summary=1');
  assert.deepEqual(summary.body.cases.map(c=>c.caseId).sort(),['mine','shared']);
  assert.deepEqual(summary.body.deadlines.map(d=>d.caseId).sort(),['mine','shared']);
  for(const row of summary.body.deadlines)assert.deepEqual(row.fr,{id:'one',title:'Prüfen'});
  const detail=await get('/deadlines?detail=1&caseId=mine','admin');
  assert.deepEqual(detail.body.cases.map(c=>c.caseId),['mine']);
  assert.deepEqual(detail.body.deadlines.map(d=>d.fr),payload.fristen);
  assert.deepEqual((await get('/deadlines?detail=1&caseId=foreign')).body.deadlines,[]);
  assert.equal((await get('/deadlines?summary=1','blocked')).status,403);
});
