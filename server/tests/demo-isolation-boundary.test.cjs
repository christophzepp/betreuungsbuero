'use strict';
// Alle Anfragen laufen über Loopback und eine neue Datenbank unter einem temporären Verzeichnis.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'demo-boundary-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'tests.sqlite3'),DATA_DIR:path.join(root,'data'),
  DOCUMENTS_DATA_ROOT:path.join(root,'data'),DEMO_PACKAGE_BUILD:'0',SETUP_TOKEN:'',
  SESSION_SECRET:crypto.randomBytes(32).toString('hex'),ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex')});
const db=require('../src/database');
const express=require('express'),app=express();
const {DEMO_CASES}=require('../src/modules/demo/data-identities');
const {createSessionMiddleware,requireOnlineMode}=require('../src/middleware/authentication');
const demo=DEMO_CASES[0];
let server,cookie='';
const password=crypto.randomBytes(24).toString('hex');
const setup={username:'owner',password,passwordRepeat:password,companyName:'Prüfbüro',street:'Test 1',postalCode:'00000',city:'Test'};
const call=async(url,method='GET',body)=>{
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+url,{method,headers:{cookie,'Content-Type':'application/json'},
    body:body==null?undefined:JSON.stringify(body)});
  const signed=response.headers.get('set-cookie');
  if (signed) cookie=signed.split(';')[0];
  return {status:response.status,data:await response.json()};
};
test.before(async()=>{
  app.use(express.json(),require('../src/modules/admin/setup-routes'),createSessionMiddleware());
  app.use('/api',require('../src/modules/auth/routes'));
  app.use('/api/demo',require('../src/modules/demo/routes'));
  app.use('/api',requireOnlineMode);
  for(const [route,modulePath] of Object.entries({status:'settings/status-routes',admin:'admin/routes',persons:'office/persons-routes',
    cases:'cases/routes',signatures:'documents/signature-routes',documents:'documents/routes',mileage:'finance/mileage-routes'})) {
    app.use('/api/'+route,require('../src/modules/'+modulePath));
  }
  server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.on('error',reject);});
});
test.after(async()=>{
  if (server) await new Promise(resolve=>server.close(resolve));
  db.close();fs.rmSync(root,{recursive:true,force:true});
});

test('Vollständiger Paketbau vor Ersteinrichtung belegt keine Nutzer-ID, anschließend erhält die erste Anmeldung ID 1',async()=>{
  assert.equal((await call('setup/state')).data.offen,true);
  const pkg=require('../tools/demo-faelle/paket').bauePaket();
  assert.equal(pkg.faelle.length,5);
  for(const table of ['users','persons','cases','doc_files','doc_folders','todos','calendar_events']) {
    assert.equal(db.prepare('SELECT count(*) n FROM '+table).get().n,0,table);
  }
  assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='users'").get(),undefined);
  assert.equal((await call('setup','POST',setup)).status,201);
  assert.deepEqual(db.prepare('SELECT id,username,is_admin,is_demo FROM users').all(),[{id:1,username:'owner',is_admin:1,is_demo:0}]);
  assert.equal((await call('setup','POST',setup)).status,409);
  assert.equal((await call('setup/state')).data.offen,false);
  const login=await call('login','POST',{username:setup.username,password,mode:'online'});
  assert.equal(login.status,200);
  assert.equal(login.data.user.id,1);
});

test('Admin sieht nur den echten Bestand und kann Vorführkonten auch über direkte IDs nicht zuordnen oder ändern',async()=>{
  db.exec("INSERT INTO users(id,username,password_hash,is_demo,allow_online,active,is_admin) VALUES(2,'DemoAdmin1','x',1,1,1,1);"+
    "INSERT INTO persons(id,user_id,first_name) VALUES('demo-person',2,'Vorführung');"+
    "INSERT INTO cases(id,label,owner_user_id) VALUES('real','Echte Akte',1);"+
    "INSERT INTO case_access(case_id,user_id) VALUES('real',2);"+
    "INSERT INTO signatures(id,owner_user_id,name,data_url,visibility) VALUES('demo-sig',2,'Vorführung','x','public');"+
    "INSERT INTO audit_log(actor_user_id,target_type,target_id,action) VALUES(NULL,'user','2','test.demo');");
  db.prepare("INSERT INTO cases(id,label,owner_user_id) VALUES(?,?,2)").run(demo.id,demo.label);
  for (const id of ['real',demo.id]) {
    db.prepare("INSERT INTO case_documents(id,case_id) VALUES(?,?)").run(id,id);
    db.prepare("INSERT INTO doc_files(id,case_id,name,size) VALUES(?,?,'probe.txt',9)").run(id,id);
    db.prepare("INSERT INTO doc_folders(id,case_id,name) VALUES(?,?,'Test')").run(id,id);
    db.prepare("INSERT INTO todos(id,title,case_id) VALUES(?,'Probe',?)").run(id,id);
    db.prepare("INSERT INTO calendar_events(id,title,start_at,end_at,case_id) VALUES(?,'Probe','2035-09-10','2035-09-11',?)").run(id,id);
  }
  const status=(await call('status')).data.status;
  for (const key of ['faelle','personen','nutzer','termine','aufgaben','dokumente']) assert.equal(status[key],1,key);
  assert.equal(status.audit,db.prepare('SELECT count(*) n FROM audit_log').get().n-1);
  assert.deepEqual((await call('admin/users')).data.users.map(u=>u.id),[1]);
  assert.deepEqual((await call('admin/users/1/cases')).data.faelle.map(c=>c.id),['real']);
  assert.deepEqual((await call('cases')).data.cases.map(c=>c.id),['real']);
  assert.deepEqual((await call('cases/real/access')).data.freigaben,[]);
  assert.deepEqual((await call('persons')).data.persons.map(p=>p.userId),[1]);
  assert.deepEqual((await call('signatures?all=1')).data.signatures,[]);
  assert.deepEqual((await call('signatures')).data.signatures,[]);
  assert.deepEqual((await call('mileage/drivers')).data.drivers.map(u=>u.id),[1]);
  for(const [url,method,body] of [['admin/users/2/cases','GET'],['admin/users/2/cases','PUT',{faelle:[{id:'real',stufe:'owner'}]}],
    ['admin/users/2','PUT',{active:false}],['admin/users/2','DELETE'],['persons/demo-person','PUT',{firstName:'Geändert'}]]) {
    assert.equal((await call(url,method,body)).status,404,method+' '+url);
  }
  for(const body of [{ownerUserId:2},{freigaben:[{userId:2}]}]) assert.equal((await call('cases/real/access','PUT',body)).status,400);
  assert.equal(db.prepare("SELECT owner_user_id FROM cases WHERE id='real'").get().owner_user_id,1);
  assert.equal(db.prepare("SELECT active FROM users WHERE id=2").get().active,1);
});

test('Datei-Explorer lässt die Demoakte aus Ordnern, Zugriff per Datei-ID, Papierkorb und Speicherzählung heraus',async()=>{
  db.prepare("INSERT INTO doc_files(id,case_id,name,size,deleted_at) VALUES('trash',?,'vorführung.txt',11,datetime('now'))").run(demo.id);
  for(const path of ['tree','list','trash']) {
    assert.equal((await call('documents/'+path+'?area=case&caseId='+demo.id)).status,403);
  }
  assert.equal((await call('documents/files/'+demo.id+'/meta')).status,404);
  assert.equal((await call('documents/files/real/meta')).status,200);
  const storage=(await call('documents/speicher')).data;
  assert.deepEqual(storage.bereiche.map(r=>[r.caseId,r.anzahl,r.bytes]),[['real',1,9]]);
  assert.deepEqual(storage.papierkorb,{anzahl:0,bytes:0});
  assert.equal(db.prepare('SELECT count(*) n FROM doc_files').get().n,3);
  assert.equal((await call('demo/paket')).status,403);
});

test('Gleiche Namen sind kein Identitätsbeleg. Alte Rechnungen des Seeds bleiben ausgeblendet.',()=>{
  const {fallZuordnung}=require('../src/modules/cases/case-visibility');
  db.prepare("UPDATE cases SET label=? WHERE id='real'").run(demo.label);
  assert.equal(fallZuordnung('real',demo.label).caseId,'real');
  assert.equal(fallZuordnung('',demo.label).caseId,'real');
  assert.equal(fallZuordnung(demo.id,demo.label).invalidId,true);
  const h=crypto.createHash('sha1').update(demo.id+'|rechnung|0').digest('hex');
  const id=[h.slice(0,8),h.slice(8,12),'4'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-');
  db.prepare("INSERT INTO outgoing_invoices(id,case_label,case_id) VALUES(?,?,'')").run(id,demo.label);
  db.prepare("INSERT INTO outgoing_invoices(id,case_label,case_id) VALUES('real',?,'real')").run(demo.label);
  assert.deepEqual(db.prepare('SELECT id FROM live_outgoing_invoices').all(),[{id:'real'}]);
});
