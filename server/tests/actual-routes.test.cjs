'use strict';
const {test,before,beforeEach,after} = require('node:test');
const assert = require('node:assert/strict');
const {randomBytes} = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const express = require('express');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-actual-routes-'));
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.db'),
  DOCUMENTS_DATA_ROOT:path.join(root,'data'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),
  DEMO_PACKAGE_BUILD:'0',ACTUAL_LAN_HOSTS:''});
const db=require('../src/database');
const secrets=require('../src/security/crypto');
const barrier=require('../src/middleware/application-write-barrier');
const actual=require('../src/integrations/actual');
const demo=require('../src/modules/demo/data-identities').DEMO_CASES[0].id;
const rights={viewCases:true,editCases:true,viewFinance:true,viewBankData:true,manageCredentials:true,manageBankConnections:true};
const config={url:'https://budget.example.org/buero',token:'actual_'+'a'.repeat(43),passphrase:'Musterpasswort'};
const proposal={...config,revision:''};
const budget={fileId:'675a17be-ac10-4604-b44d-4787ac7751fb',groupId:'3686f87f-69fa-4c57-bb24-b29397562a66',
  name:'Musterbudget',encrypted:true};
const other={fileId:'dc401164-0ce6-445e-9af7-d0ee97993f06',groupId:'e1d7f0eb-61fc-40a4-b072-77cee3fd8d8a',
  name:'Separat',encrypted:false};
const report={income:817234,expenses:49000,net:768234,month:'2024-02',count:3,categories:[],recurring:[]};
const mapping=[{id:'cat-1',kind:'expenses',plan:'Interne Fallplanung'}];
const row=(uid=2,id='case')=>db.prepare('SELECT * FROM actual_budget_links WHERE user_id=? AND case_id=?').get(uid,id);
const stored=()=>JSON.parse(secrets.decryptStrict(row().config_encrypted));
const setRights=effective=>db.prepare('UPDATE users SET permissions_json=? WHERE id=2')
  .run(JSON.stringify({online:effective,local:rights}));
let server,origin,calls,remote,hook;

before(async()=>{
  const app=express();
  app.use(express.json(),(req,res,next)=>{
    const userId=Number(req.get('Actor')||2);
    // Eine veraltete Sitzung behauptet Adminrechte. Maßgeblich ist der aktuelle Datensatz.
    req.session={userId,mode:userId===4?'demo':userId===5?'local':'online',isDemo:userId===4,isAdmin:true};
    next();
  });
  app.use(barrier.middleware);
  app.use('/api/actual',require('../src/modules/finance/actual-routes'));
  for(let id=1;id<=5;id++) db.prepare(`INSERT INTO users
    (id,username,password_hash,is_admin,active,allow_online,is_demo,permissions_json)
    VALUES (?,?,?, ?,1,1,?,?)`).run(id,'act-test'+id,'x',Number(id===1),Number(id===4),
    JSON.stringify({online:id===3?{}:rights}));
  for(const [id,owner] of [['case',2],['other',2],['foreign',1],[demo,1]]) {
    db.prepare('INSERT INTO cases(id,label,owner_user_id) VALUES(?,?,?)').run(id,'Fall '+id,owner);
  }
  server=await new Promise((resolve,reject)=>{
    const s=app.listen(0,'127.0.0.1',()=>resolve(s));
    s.once('error',reject);
  });
  origin='http://127.0.0.1:'+server.address().port+'/api/actual/';
});
after(async()=>{
  if(server) await new Promise(resolve=>server.close(resolve));
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});
beforeEach(t=>{
  db.exec(`DELETE FROM actual_budget_links; DELETE FROM audit_log; DELETE FROM case_access;
    UPDATE users SET active=1,allow_online=1 WHERE id=2;
    UPDATE cases SET archived=0,owner_user_id=2 WHERE id IN ('case','other');`);
  setRights(rights);
  calls=[]; remote={...budget}; hook=null;
  t.mock.method(actual,'read',async(cfg,month,today,signal)=>{
    calls.push({cfg,month,today,signal});
    if(hook) await hook(signal);
    return {...remote,report};
  });
});
async function request(path,body,method=body?'POST':'GET',actor=2,headers={}) {
  const response=await fetch(origin+path,{
    method,headers:{'Content-Type':'application/json',Actor:String(actor),...headers},body:JSON.stringify(body)
  });
  const data=await response.json();
  assert.ok(!JSON.stringify(data).includes(config.token));
  assert.ok(!JSON.stringify(data).includes(config.passphrase));
  if(response.ok) assert.match(response.headers.get('Cache-Control'),/no-store/);
  return {status:response.status,...data};
}
async function approved(id='case',data=proposal,actor=2) {
  const {status,...preview}=await request(id+'/preview',data,'POST',actor);
  assert.equal(status,200);
  return {...data,preview,confirm:true};
}
async function connect(id='case',data=proposal,actor=2) {
  const result=await request(id,await approved(id,data,actor),'PUT',actor);
  assert.equal(result.status,200);
  assert.equal(result.connected,true);
  return result;
}

test('Actual verlangt Online-Anmeldung und die aktuellen Akten-, Finanz- und Verbindungsrechte',async()=>{
  assert.equal((await request('case',undefined,'GET',0)).status,401);
  for(const actor of [3,4,5,999]) assert.equal((await request('case/preview',proposal,'POST',actor)).status,403);
  for(const right of Object.keys(rights)) {
    setRights({...rights,[right]:false});
    assert.equal((await request('case/preview',proposal)).status,403,right);
  }
  setRights({...rights,viewAllCases:true});
  for(const id of ['foreign','missing',demo]) assert.equal((await request(id)).status,403,id);
  assert.equal((await request(demo,undefined,'GET',1)).status,403);
  db.exec("INSERT INTO case_access(case_id,user_id,level) VALUES ('foreign',2,'read')");
  assert.equal((await request('foreign')).status,403);
  db.exec("UPDATE case_access SET level='write'");
  assert.equal((await request('foreign')).status,200);
  db.exec("UPDATE cases SET archived=1 WHERE id='case'");
  assert.equal((await request('case/preview',proposal)).status,403);
  db.exec("UPDATE users SET allow_online=0 WHERE id=2");
  assert.equal((await request('other')).status,403);
  db.exec("UPDATE users SET active=0,allow_online=1 WHERE id=2");
  assert.equal((await request('other')).status,403);
  assert.equal(calls.length,0);
});

test('Actual lehnt fremde Formularanfragen und ungültige Verbindungsdaten vor dem Abruf ab',async()=>{
  for(const headers of [{'Sec-Fetch-Site':'cross-site'},{'Content-Type':'text/plain'}]) {
    assert.equal((await request('case/preview',proposal,'POST',2,headers)).status,403);
  }
  for(const [change,code] of [[{url:'http://budget.example.org'},'ADDRESS'],[{token:''},'AUTH'],
    [{token:'actual_short'},'AUTH'],[{passphrase:123},'KEY'],[{passphrase:'x'.repeat(2049)},'KEY']]) {
    assert.equal((await request('case/preview',{...proposal,...change})).code,code);
  }
  assert.equal(calls.length,0);
  assert.equal(row(),undefined);
});

test('Actual bindet die Vorschau an Fall, Person, Zugangsdaten, Budget, Bestätigung und Revision',async()=>{
  const body=await approved();
  assert.equal(row(),undefined);
  assert.equal(body.preview.report,undefined);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].cfg,config);
  assert.equal(calls[0].month,null);
  assert.ok(calls[0].signal instanceof AbortSignal);
  for(const change of [{confirm:false},{confirm:1},{preview:null},{token:'actual_'+'b'.repeat(43)},
    {url:'https://other.example.org'},{passphrase:'anders'},{revision:'fremd'}]) {
    assert.equal((await request('case',{...body,...change},'PUT')).code,'REVIEW');
  }
  for(const change of [{name:'anders'},{fileId:other.fileId},{groupId:other.groupId},{encrypted:false},
    {expires:Date.now()-1},{proof:'fremd'}]) {
    assert.equal((await request('case',{...body,preview:{...body.preview,...change}},'PUT')).code,'REVIEW');
  }
  assert.equal((await request('other',body,'PUT')).code,'REVIEW');
  assert.equal((await request('case',body,'PUT',1)).code,'REVIEW');
  assert.equal(row(),undefined);
  assert.equal((await request('case',body,'PUT')).status,200);
  assert.equal((await request('case',body,'PUT')).code,'REVIEW');
  assert.equal(calls.length,1);
});

test('Actual hält Zugang und Zuordnung persönlich und verschlüsselt. Vergleich enthält nur die Auswertung',async()=>{
  const linked=await connect();
  assert.equal((await request('case',undefined,'GET',1)).connected,false);
  assert.equal((await request('other')).connected,false);
  const saved=await request('case/categories',{revision:linked.revision,mapping:[{...mapping[0],unexpected:'ignore'}]},'PUT');
  assert.deepEqual(saved.mapping,mapping);
  assert.notEqual(saved.revision,linked.revision);
  assert.deepEqual(stored().mapping,mapping);
  assert.equal(stored().token,config.token);
  assert.equal(stored().passphrase,config.passphrase);
  const before=row();
  const result=await request('case/compare',{month:report.month,revision:saved.revision,plan:'Privat',caseId:'other'});
  assert.deepEqual(result,{status:200,report});
  assert.deepEqual(row(),before);
  assert.equal(calls.length,2);
  assert.deepEqual(calls[1].cfg,{...config,fileId:budget.fileId,groupId:budget.groupId});
  assert.equal(calls[1].month,report.month);
  assert.match(calls[1].today,/^\d{4}-\d\d-\d\d$/);
  const log=db.prepare('SELECT * FROM audit_log ORDER BY rowid').all();
  assert.deepEqual(log.map(r=>r.action),['actual.preview','actual.connect','actual.categories','actual.compare']);
  const serialized=JSON.stringify([before,log]);
  for(const value of [config.token,config.passphrase,config.url,budget.name,budget.fileId,budget.groupId,
    mapping[0].plan]) assert.ok(!serialized.includes(value));
  assert.ok(log.every(e=>e.details_json==='{}'));
  assert.equal((await request('case',{revision:saved.revision,confirm:false},'DELETE')).code,'REVIEW');
  assert.equal((await request('case',{revision:linked.revision,confirm:true},'DELETE')).code,'REVIEW');
  assert.equal((await request('case',{revision:saved.revision,confirm:true},'DELETE')).connected,false);
  assert.equal(row(),undefined);
  assert.equal(calls.length,2);
});

test('Actual verlangt nach Ablauf einer echten Vorschau eine neue Bestätigung',async t=>{
  const body=await approved();
  t.mock.method(Date,'now',()=>body.preview.expires+1);
  assert.equal((await request('case',body,'PUT')).code,'REVIEW');
  assert.equal(row(),undefined);
});

test('Actual gibt dasselbe Budget auch bei parallelen Vorschauen nicht für zwei Fälle frei',async()=>{
  const pending=await approved('other');
  await connect();
  assert.equal((await request('other',pending,'PUT')).code,'LINKED');
  for(const change of [{},{fileId:other.fileId},{groupId:other.groupId}]) {
    remote={...budget,...change};
    assert.equal((await request('other/preview',proposal,'POST',1)).code,'LINKED');
  }
  assert.equal(row(2,'other'),undefined);
  remote=other;
  await connect('other');
  assert.equal(row(2,'other').budget_key===row().budget_key,false);
});

test('Actual verknüpft Kategorien nur nach Prüfung und entfernt sie bei einem Budgetwechsel',async()=>{
  const {revision}=await connect();
  for(const invalid of [null,[null],[...mapping,...mapping],[{id:'cat',kind:'income'}],
    [{...mapping[0],kind:'unknown'}],[{...mapping[0],id:''}],[{...mapping[0],plan:'x'.repeat(251)}],
    Array.from({length:501},(_,n)=>({...mapping[0],id:String(n)}))]) {
    assert.equal((await request('case/categories',{revision,mapping:invalid},'PUT')).code,'REVIEW');
  }
  const saved=await request('case/categories',{revision,mapping},'PUT');
  assert.equal((await request('case/categories',{revision,mapping:[]},'PUT')).code,'REVIEW');
  const same=await connect('case',{...proposal,revision:saved.revision});
  assert.deepEqual(same.mapping,mapping);
  remote=other;
  const changed=await connect('case',{...proposal,revision:same.revision});
  assert.deepEqual(changed.mapping,[]);
  assert.equal(stored().passphrase,'');
});

test('Actual prüft Rechte und Zuordnung nach externen Abrufen erneut',async()=>{
  hook=()=>setRights({...rights,viewFinance:false});
  assert.equal((await request('case/preview',proposal)).code,'ACCESS');
  hook=null;
  setRights(rights);
  const {revision}=await connect();
  const body={revision,month:report.month};
  hook=()=>db.exec("UPDATE cases SET owner_user_id=1 WHERE id='case'");
  const blocked=await request('case/compare',body);
  assert.equal(blocked.code,'ACCESS');
  assert.ok(!blocked.report);
  db.exec("UPDATE cases SET owner_user_id=2 WHERE id='case'");
  hook=()=>db.exec('DELETE FROM actual_budget_links');
  const stale=await request('case/compare',body);
  assert.equal(stale.code,'REVIEW');
  assert.ok(!stale.report);
});

test('Actual zeigt keinen Bericht für künftige Monate, ungültige Revisionen oder geänderte Budgets',async()=>{
  const {revision}=await connect();
  for(const month of ['2199-12','2024-13',null]) {
    assert.equal((await request('case/compare',{revision,month})).code,'MONTH');
  }
  assert.equal((await request('case/compare',{revision:'',month:report.month})).code,'REVIEW');
  assert.equal(calls.length,1);
  for(const change of [{name:other.name},{fileId:other.fileId},{groupId:other.groupId}]) {
    remote={...budget,...change};
    const result=await request('case/compare',{revision,month:report.month});
    assert.equal(result.code,'CHANGED');
    assert.equal(result.report,undefined);
  }
});

test('Actual liefert bei einer beschädigten Zuordnung weder Geheimnisse noch einen Abruf',async()=>{
  const {revision}=await connect();
  db.exec("UPDATE actual_budget_links SET config_encrypted='invalid'");
  const state=await request('case');
  assert.equal(state.unreadable,true);
  assert.equal(state.name,undefined);
  assert.equal((await request('case/compare',{revision,month:report.month})).code,'STORAGE');
  assert.equal(calls.length,1);
  assert.equal((await request('case',{revision,confirm:true},'DELETE')).connected,false);
});

test('Actual gibt bei Dienstfehlern keine technischen Details und keine Zugangsdaten zurück',async()=>{
  for(const [code,status] of [['AUTH',400],['KEY',400],['SCOPE',400],['CURRENCY',400],['AMOUNT',422],
    ['SIZE',413],['BUSY',429],['CONNECTION',502],['unexpected',500]]) {
    hook=()=>{throw Object.assign(new Error(config.token+' '+config.passphrase),{code});};
    const error=await request('case/preview',proposal);
    assert.equal(error.status,status,code);
    assert.equal(error.code,code==='unexpected'?'STORAGE':code);
    assert.ok(!error.report);
  }
  assert.equal(row(),undefined);
});

test('Actual hält die Sicherung bei Abbruch des Clients genau bis zum Ende des Workers zurück', {timeout:10000}, async()=>{
  const {revision}=await connect();
  await barrier.withBarrier('Test',async()=>{
    const locked=await request('case/compare',{revision,month:report.month});
    assert.equal(locked.status,503);
    assert.equal(locked.code,'backup_write_barrier');
    assert.equal(calls.length,1);
    assert.equal((await request('case')).connected,true);
  });
  const controller=new AbortController();
  const started=Promise.withResolvers(), cancelled=Promise.withResolvers(), release=Promise.withResolvers();
  hook=async signal=>{
    signal.addEventListener('abort',cancelled.resolve,{once:true});
    started.resolve();
    await release.promise;
    throw new Error('test worker stopped');
  };
  const pending=fetch(origin+'case/compare',{
    method:'POST',headers:{'Content-Type':'application/json',Actor:'2'},
    signal:controller.signal,body:JSON.stringify({revision,month:report.month})
  });
  try {
    await started.promise;
    assert.equal(barrier.status().activeWrites,1);
    controller.abort();
    await assert.rejects(pending,{name:'AbortError'});
    await cancelled.promise;
    assert.equal(barrier.status().activeWrites,1);
  } finally {release.resolve();}
  await barrier.withBarrier('Nach Abbruch',async()=>{
    assert.equal(barrier.status().activeWrites,0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='actual.compare'").get().n,0);
  },{timeoutMs:2000});
  assert.equal(barrier.status().activeWrites,0);
});

test('Actual verlangt dasselbe Fallbudget für die Vertretung mit eigenem Zugang',async()=>{
  const first=await connect();
  const second=await connect('case',proposal,1);
  assert.notEqual(first.revision,second.revision);
  remote=other;
  assert.equal((await request('case/preview',{...proposal,revision:first.revision})).code,'DIFFERENT');
  assert.equal((await request('case',{revision:second.revision,confirm:true},'DELETE',1)).connected,false);
  assert.ok((await request('case')).connected);
  remote={...budget,groupId:other.groupId};
  const mapped=await request('case/categories',{revision:first.revision,mapping},'PUT');
  assert.deepEqual((await connect('case',{...proposal,revision:mapped.revision})).mapping,[]);
});
