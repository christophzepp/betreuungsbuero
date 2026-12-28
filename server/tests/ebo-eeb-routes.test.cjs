'use strict';

const {test,before,after,beforeEach} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const express = require('express');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-ebo-eeb-'));
Object.assign(process.env,{
  DB_PATH:path.join(root,'test.sqlite3'), RUNTIME_ROOT:root, DATA_DIR:path.join(root,'data'),
  DOCUMENTS_DATA_ROOT:path.join(root,'documents'), DEMO_PACKAGE_BUILD:'0', ENCRYPTION_KEY:randomBytes(32).toString('hex')
});
const db = require('../src/database');
const {fixtures} = require('../scripts/qa-ebo-eeb.cjs');
const {parseXJustiz} = require('../src/modules/ebo/xjustiz');
const {pack,unpack} = require('../src/modules/ebo/bundle');
const store = require('../src/modules/ebo/store');
const auth = require('../src/middleware/authentication');
const audit = require('../src/middleware/audit');
let origin, server, complete, partial, profile;
const rights = changes => db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({
  online:{menuEmail:true, sendMail:true,viewCases:true,editCases:true,...changes}
}));

before(async () => {
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'admin','x',1,1,1),(2,'fachkraft','x',0,1,1)");
  db.exec("INSERT INTO cases(id,label,owner_user_id) VALUES('mine','Testakte',2)");
  [complete,partial] = await fixtures();
  const app = express();
  app.use(express.json(),(req,res,next)=>{
    const userId = Number(req.get('test-user'));
    req.session={userId,isAdmin:userId===1,mode:'online',canSendMail:true,canViewCases:true,canEditCases:true};
    next();
  });
  app.use('/api',auth.requireOnlineMode,audit.verarbeitungsLog());
  app.use('/api/ebo',require('../src/modules/ebo/routes'));
  await new Promise((resolve,reject) => {server=app.listen(0,'127.0.0.1',resolve).once('error',reject);});
  origin='http://127.0.0.1:'+server.address().port+'/api/ebo';
});
beforeEach(async () => {
  db.exec('DELETE FROM ebo_messages; DELETE FROM ebo_profiles; DELETE FROM audit_log;');
  rights();
  ({profile}=await api('/profile',{revision:'',from:'Betreuungsbüro Beispiel'},200,'PUT'));
});
after(async () => {
  if(server) await new Promise(resolve=>server.close(resolve));
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});

async function api(url,body,status=200,method=body?'POST':'GET',uid=2) {
  const res=await fetch(origin+url,{method,headers:{
    'Content-Type':'application/json','test-user':String(uid),'X-Ebo-User':String(uid)
  },body:JSON.stringify(body)});
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.equal(res.status,status,method+' '+url+' HTTP '+res.status+' '+(res.ok?'':bytes.toString().slice(0,200)));
  return url.endsWith('/package')?bytes:JSON.parse(bytes);
}
async function ingest(sample,status=200) {
  const body={files:[{name:sample.name,base64:sample.bytes.toString('base64')}]};
  return (await api('/import',body,status)).message;
}
const pathOf = entry => '/messages/'+entry.id;
const responsePath = source => pathOf(source)+'/eeb';
const submit = (source,choices={}) => ({
  revision:source.revision,profileRevision:profile.revision,confirm:true,receivedOn:complete.date,...choices
});
const negative = source => ({revision:source.revision,profileRevision:profile.revision,confirm:true,reasonCode:'2',reason:'Anlage fehlt'});

test('Bestätigung ist an Profil, Revision und Eingang gebunden. Original bleibt erhalten. Kein Versand',async()=>{
  const entry=await ingest(complete);
  const target=responsePath(entry);
  assert.deepEqual((await api(target)).eebFiles,['Testbeschluss.pdf']);
  assert.deepEqual((await api('/')).messages.map(m=>m.kind),['inbox']);
  for (const change of [{confirm:false},{confirm:'true'},{to:'Fremdes Ziel'}, {eeb:{}}, {caseId:'mine'},
    {replyTo:entry.id},{files:[]}]) await api(target,submit(entry,change),400);
  for (const change of [{revision:'alt'},{profileRevision:'alt'}]) await api(target,submit(entry,change),409);
  for (const change of [{receivedOn:'2026-02-29'},{receivedOn:'2026-04-29'}, {receivedOn:'9999-12-31'},
    {representative:'true'},{reasonCode:'2'},{receivedOn:'',reasonCode:'3'}]) await api(target,submit(entry,change),422);
  assert.equal((await api('/')).messages.length,1);
  const {message,source}=await api(target,submit(entry));
  assert.equal(message.kind,'prepared');
  assert.equal(message.replyId,entry.id);
  assert.equal(source.eebReplyId,message.id);
  assert.equal(source.unread,entry.unread);
  assert.deepEqual(source.files,entry.files);
  assert.notEqual(source.revision,entry.revision);
  assert.equal(message.to,'Amtsgericht Bonn');
  assert.equal(message.otherRef,entry.ownRef);
  assert.equal(message.ownRef,entry.otherRef);
  assert.equal(message.replyTo,complete.messageId);
  assert.notEqual(message.messageId,message.replyTo);
  assert.equal(message.files.length,1);
  assert.equal(message.eebSource.sha256,source.files.find(f=>f.name==='xjustiz_nachricht.xml').sha256);
  const checked=await api(pathOf(message)+'/preflight',{revision:message.revision});
  assert.equal(checked.pdfs,0);
  assert.equal(checked.transport,'offline');
  assert.equal((await api(pathOf(message)+'/report',{revision:message.revision})).count,1);
  const bytes=await api(pathOf(message)+'/package');
  const files=await unpack([{name:'Antwort.zip',bytes}]);
  assert.deepEqual(files.map(f=>f.name),['xjustiz_nachricht.xml','Antwort.zip']);
  const parsed=parseXJustiz(files[0].bytes);
  assert.equal(parsed.messageType,'2200007');
  assert.equal(parsed.replyTo,entry.messageId);
  assert.equal(parsed.eeb.receivedOn,complete.date);
  const imported=await ingest({name:'eEB.zip',bytes});
  assert.deepEqual(imported.eeb,parsed.eeb);
  assert.equal(imported.eebRequested,false);
  await api(responsePath(imported),submit(imported),409);
  await api(target,negative(source),409);
  await api(pathOf(source),{revision:source.revision,caseId:'mine'},409,'PATCH');
  assert.equal((await ingest(complete)).eebReplyId,message.id);
  assert.equal((await api('/')).messages.filter(m=>m.kind==='prepared').length,1);
});

test('Unvollständiger Import erlaubt nur eine Störung und blockiert die vollständige Nachlieferung nicht',async()=>{
  const entry=await ingest(partial);
  assert.deepEqual(entry.missing,['Testbeschluss.pdf']);
  await api(responsePath(entry),submit(entry),422);
  const {message}=await api(responsePath(entry),negative(entry));
  assert.deepEqual(message.eeb,{reasonCode:'2',reason:'Anlage fehlt',representative:false});
  assert.equal(message.replyTo,entry.messageId);
  const [xml]=await unpack([partial]);
  const doc=(await unpack([complete])).find(f=>f.name==='Testbeschluss.pdf');
  const later=await ingest({name:'Vollstaendig.zip',bytes:pack([doc,xml])});
  assert.notEqual(later.id,entry.id);
  assert.equal(later.messageId,entry.messageId);
  assert.deepEqual(later.missing,[]);
  await api(responsePath(later),submit(later),409);
  assert.equal((await api('/')).messages.filter(m=>m.kind==='prepared').length,1);
});

test('Zwei gleichzeitige Entscheidungen erzeugen genau eine unveränderliche Antwort',async()=>{
  const source=await ingest(complete);
  const responses=await Promise.all([negative(source),submit(source)].map(body=>fetch(origin+responsePath(source),{
    method:'POST',headers:{'test-user':'2','X-Ebo-User':'2','Content-Type':'application/json'},body:JSON.stringify(body)
  })));
  assert.deepEqual(responses.map(res=>res.status).sort(),[200,409]);
  await Promise.all(responses.map(res=>res.arrayBuffer()));
  assert.equal((await api('/')).messages.filter(m=>m.kind==='prepared').length,1);
});

test('Kein Zugriff aus anderem Postfach, ohne Senderecht, ohne Fallrechte oder aus einer Simulation',async()=>{
  const incoming=await ingest(complete);
  const {message:entry}=await api(pathOf(incoming),{revision:incoming.revision,caseId:'mine'},200,'PATCH');
  const path=responsePath(entry);
  await api(path,undefined,404,'GET',1);
  await api(path,submit(entry),404,'POST',1);
  for(const flags of [{sendMail:false},{editCases:false},{viewCases:false}]) {
    rights(flags);
    const status=flags.viewCases===false?404:403;
    await api(path,undefined,status);
    await api(path,submit(entry),status);
  }
  rights();
  const actor={uid:2,permitted:()=>true};
  const simulated=store.save(actor,entry,{...entry,simulation:true},entry.files,'inbox','mine');
  await api(path,undefined,409);
  await api(path,submit(simulated),409);
  assert.equal((await api('/')).messages.length,1);
});

test('Nach beschädigter Anlage keine Bestätigung und kein teilweise gespeichertes Paket',async()=>{
  const entry=await ingest(complete);
  const file=entry.files.find(it=>it.name==='Testbeschluss.pdf');
  db.prepare('UPDATE ebo_files SET payload=? WHERE id=?').run(Buffer.from('test'),file.id);
  await api(responsePath(entry),submit(entry),500);
  assert.equal((await api('/')).messages.length,1);
  assert.equal((await api(pathOf(entry))).message.revision,entry.revision);
});
