'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'quick-entries-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'db.sqlite3'),
  DOCUMENTS_DATA_ROOT:path.join(root,'documents'),ENCRYPTION_KEY:'8'.repeat(64)});
const db = require('../src/database');
const cases = require('../src/modules/cases/routes');
const auth = require('../src/middleware/authentication');
const barrier = require('../src/middleware/application-write-barrier');
const audit = require('../src/middleware/audit');
const express = require('express');
const demo = 'de300001-0000-4000-8000-000000000001';
let server, origin, locked;
const messages = [];
const cash = {section:'handkasse',entry:{id:'B-1',amount:'12,30',date:'2026-03-19',type:'einnahme',purpose:'Testzweck'}};
const asset = {section:'assets',list:'begin',entry:{id:'A-1',category:'Konto',amount:0}};
const approval = {section:'approvals',entry:{id:'G-1',category:'Wohnung',matter:'Vertrag',status:'beantragt'}};
function withNote(payload,sourceModule='cash',action='booked') {
  const sourceId=payload.entry.id;
  return {...payload,documentation:{
    source:'auto:'+sourceModule,detail:'Testvermerk',date:'19.03.2026',year:'2026',
    _autoDoku:{sourceId,sourceModule,action,key:[sourceModule,sourceId,action].join(':').toLowerCase(),
      createdAt:'2026-03-19T13:00:00Z',updatedAt:'2026-03-19T13:00:00Z',isPlanning:action==='created'}
  }};
}
const baseline = {person:{lastName:'Unverändert'},unbekannt:{wert:12},handkasse:[{amount:20,extra:true}],
  assets:{end:[{id:'alt',amount:7}],sonstiges:'bleibt'}, accounting:{details:'nicht übertragen'}};
function current(id='mine') { return JSON.parse(db.prepare('SELECT stammdaten_json FROM cases WHERE id=?').get(id).stammdaten_json); }
function notes() { return db.prepare('SELECT id,data_json,case_id,updated_by FROM case_doku_entries').all(); }
function audits() { return db.prepare('SELECT * FROM audit_log').all(); }
async function send(payload,caseId='mine',role='worker',windowId='one') {
  const response = await fetch(origin+'/api/cases/'+caseId+'/stammdaten/quick-entries',{
    method:'POST',headers:{'Content-Type':'application/json','X-Window-Id':windowId,'test-role':role},body:JSON.stringify(payload)
  });
  return {status:response.status,body:await response.json()};
}
before(async()=>{
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)");
  const insert = db.prepare('INSERT INTO cases(id,label,owner_user_id,archived) VALUES(?,?,?,?)');
  for(const [id,owner] of [['mine',2],['theirs',1],['shared',1],['read',1],['archive',2],[demo,2]]){
    insert.run(id,'Test '+id,owner,id==='archive'?1:0);
  }
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES('shared',2,'write'),('read',2,'read')");
  cases.setRealtime({
    canEditOverviewDeadline(id,user,windowId){return !locked || (id==='mine'&&user===2&&windowId==='holder');},
    broadcastToCase(id,msg,windowId){messages.push({id,msg,windowId,transaction:db.inTransaction});}
  });
  const app = express();
  app.use(barrier.middleware,express.json(),(req,res,next)=>{
    const role=req.get('test-role');
    req.session={userId:role==='admin'?1:2,isAdmin:role==='admin',displayName:'Tester',mode:role==='demo'?'demo':'online',
      canViewCases:role!=='no-view',canEditCases:role!=='no-edit',canViewAllCases:true};
    next();
  });
  app.use('/api',auth.requireOnlineMode,audit.verarbeitungsLog());
  app.use('/api/cases',cases);
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve)});
  origin='http://127.0.0.1:'+server.address().port;
});
beforeEach(()=>{
  db.exec("DELETE FROM case_doku_entries; DELETE FROM audit_log; UPDATE users SET active=1,permissions_json='{}'");
  db.prepare('UPDATE cases SET stammdaten_json=?').run(JSON.stringify(baseline));
  messages.length=0;locked=false;
});
after(async()=>{
  cases.setRealtime(null);
  if(server)await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});

test('Buchung und Vermerk einmal anfügen, nur die betroffene Liste und den Vermerk nach Commit verteilen',async()=>{
  const body=withNote(cash);
  const responses=await Promise.all([send(body),send(body)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  const reply={ok:true,section:'handkasse',list:'',entryId:'B-1',caseId:'mine'};
  assert.deepEqual(responses.find(r=>r.status===201).body,reply);
  assert.deepEqual(responses.find(r=>r.status===200).body,{...reply,dedup:true});
  const handkasse=[...baseline.handkasse,cash.entry];
  assert.deepEqual(current(),{...baseline,handkasse});
  assert.deepEqual(current('theirs'),baseline);
  const rows=notes();assert.equal(rows.length,1);assert.equal(rows[0].case_id,'mine');assert.equal(rows[0].updated_by,2);
  assert.deepEqual(JSON.parse(rows[0].data_json),body.documentation);
  assert.deepEqual(messages,[
    {id:'mine',windowId:'one',transaction:false,msg:{type:'patch',scope:'stammdaten',patches:[{path:'handkasse',value:handkasse}],updatedBy:'Tester'}},
    {id:'mine',windowId:'one',transaction:false,msg:{type:'doku-entry',action:'create',entry:{id:rows[0].id,data:body.documentation},updatedBy:'Tester'}}
  ]);
  assert.equal(audits().length,1);assert.equal(audits()[0].case_id,'mine');assert.equal(audits()[0].actor_user_id,2);
  assert.doesNotMatch(JSON.stringify(audits()),/Testzweck|Testvermerk|12,30/);
});

test('Unterschiedliche Zugriffe ergänzen die aktuelle Liste und bleiben nach Freigabe auf den Zielfall begrenzt',async()=>{
  const other={...cash,entry:{...cash.entry,id:'B-2',type:'ausgabe'}};
  const results=await Promise.all([send(cash),send(other)]);
  assert.ok(results.every(r=>r.status===201));
  assert.deepEqual(current().handkasse.slice(1).map(e=>e.id).sort(),['B-1','B-2']);
  for(const [i,list] of ['begin','end','debtsBegin','debtsEnd'].entries()){
    const entry={...asset.entry,id:'position'+i};
    const r=await send({...asset,entry,list},'shared');
    assert.equal(r.status,201);assert.equal(r.body.list,list);
    assert.deepEqual(current('shared').assets[list].at(-1),entry);
    assert.equal(messages.at(-1).msg.patches[0].path,'assets.'+list);
  }
  assert.equal(current('shared').assets.sonstiges,'bleibt');
  assert.deepEqual(current('shared').assets.end[0],baseline.assets.end[0]);
  assert.deepEqual(current().assets,baseline.assets);
  assert.equal((await send(withNote(approval,'approval','processed'),'shared')).status,201);
  assert.deepEqual(current('shared').approvals,[approval.entry]);
  assert.equal(notes().length,1);assert.equal(notes()[0].case_id,'shared');
  db.prepare("UPDATE cases SET stammdaten_json='{}' WHERE id='mine'").run();
  assert.equal((await send(asset)).status,201);assert.deepEqual(current(),{assets:{begin:[asset.entry]}});
});

test('Abweichender Inhalt, andere Liste, abweichender Vermerk und widersprüchlicher Bestand führen zum Konflikt',async()=>{
  const body=withNote(cash);
  assert.equal((await send(body)).status,201);
  for(const changed of [cash,{...body,entry:{...body.entry,amount:9}},{...body,documentation:{...body.documentation,detail:'Anders'}}]){
    assert.equal((await send(changed)).status,409);
  }
  assert.equal((await send(asset)).status,201);
  assert.equal((await send({...asset,list:'debtsBegin'})).status,409);
  for(const stored of [{handkasse:null},{handkasse:{}},{handkasse:[cash.entry,cash.entry]},{handkasse:[null]},{}]){
    db.prepare("UPDATE cases SET stammdaten_json=? WHERE id='mine'").run(JSON.stringify(stored));
    assert.equal((await send(body)).status,409);
    assert.deepEqual(current(),stored);
  }
  assert.equal(notes().length,1);assert.equal(audits().length,2);assert.equal(messages.length,3);
});

test('Keine Übernahme fremder Pfade, Dateiverweise oder unpassender Auto-Doku',async()=>{
  const doc=withNote(cash).documentation;
  for(const body of [{},{...cash,section:'reports'},{...cash,list:'end'},{...asset,list:'__proto__'},
      {...asset,list:undefined},{...cash,entry:{...cash.entry,id:''}},{...cash,entry:{...cash.entry,amount:-1}},
      {...asset,entry:{...asset.entry,amount:'1-2'}},{...approval,entry:{...approval.entry,matter:''}},
      {...cash,patches:[]},{...cash,documentation:[doc]},{...cash,documentation:{...doc,id:'existing'}},
      {...cash,documentation:{...doc,photos:[{}]}},{...asset,documentation:doc},
      {...cash,documentation:{...doc,_autoDoku:{...doc._autoDoku,key:'other'}}},
      {...cash,documentation:{...doc,_autoDoku:{...doc._autoDoku,sourceId:'other'}}},withNote(cash,'approval','processed')]){
    assert.equal((await send(body)).status,400);
  }
  assert.deepEqual(current(),baseline);
  assert.deepEqual([messages.length,notes().length,audits().length],[0,0,0]);
});

test('Fallrechte, Kontostatus, Archiv, Demo, aktive Bearbeitung und Sicherungssperre werden geprüft',async()=>{
  for(const [id,role,status] of [['mine','no-view',403],['mine','no-edit',403],['read','worker',403],
    ['theirs','worker',403],['archive','admin',409],[demo,'admin',403],['missing','admin',404],['mine','demo',403]]){
    assert.equal((await send(cash,id,role)).status,status);
  }
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{editCases:false}}));
  assert.equal((await send(cash)).status,403);
  db.exec("UPDATE users SET permissions_json='{}' WHERE id=2");
  db.exec('UPDATE users SET active=0 WHERE id=2');
  assert.equal((await send(cash)).status,403);
  db.exec('UPDATE users SET active=1 WHERE id=2');
  locked=true;assert.equal((await send(cash)).status,409);
  const lock=await barrier.begin('Test');
  try{assert.equal((await send(cash,'mine','worker','holder')).status,503)}finally{lock.release()}
  assert.deepEqual([messages.length,notes().length,audits().length],[0,0,0]);
  assert.equal((await send(cash,'mine','worker','holder')).status,201);
});

test('Fehler bei Vermerk oder Protokoll nehmen alle Änderungen zurück, ein erneuter Versuch ist möglich',async()=>{
  for(const table of ['case_doku_entries','audit_log'])for(const cause of ["ABORT,'Testfehler'",'IGNORE']){
    db.exec("CREATE TEMP TRIGGER failbefore BEFORE INSERT ON "+table+" BEGIN SELECT RAISE("+cause+"); END");
    try{
      const response=await send(withNote(cash));
      assert.equal(response.status,500);
      assert.doesNotMatch(response.body.error,/Testfehler/);
      assert.deepEqual(current(),baseline);
      assert.deepEqual([messages.length,notes().length,audits().length],[0,0,0]);
    }finally{db.exec('DROP TRIGGER failbefore')}
  }
  assert.equal((await send(withNote(cash))).status,201);
});
