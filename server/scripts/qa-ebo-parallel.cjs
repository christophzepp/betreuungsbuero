'use strict';
// node server/scripts/qa-ebo-parallel.cjs
// Eigener Büroserver auf Loopback. Keine externe Verbindung, ausschließlich Testnachrichten.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes,randomUUID}=require('node:crypto');
const http=require('node:http');
const {setTimeout:pause}=require('node:timers/promises');
const express=require('express');

const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-parallel-'));
const token=randomBytes(32).toString('hex');
Object.assign(process.env,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'only-tests.sqlite3'),DEMO_PACKAGE_BUILD:'0',
  DATA_DIR:path.join(root,'data'),DOCUMENTS_DATA_ROOT:path.join(root,'documents'),
  RUNTIME_SECRETS_DIR:path.join(root,'secrets'),TOTAL_BACKUP_DESTINATION:path.join(root,'backups'),
  DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets','recovery'),ENCRYPTION_KEY:randomBytes(32).toString('hex'),
  SESSION_SECRET:randomBytes(32).toString('hex')});

let server,db,origin,held;
const size=320_000_000,concurrency=6,amount=24;
const peak=()=>Math.ceil(process.resourceUsage().maxRSS/1024);
const baseHeaders=uid=>({'X-Ebo-User':String(uid),'X-Test-Token':token});
function frame(fields,files) {
  const json=Buffer.from(JSON.stringify({...fields,files:files.map(f=>({name:f.name,size:f.bytes.length}))}));
  const prefix=Buffer.alloc(4);
  prefix.writeUInt32BE(json.length);
  return Buffer.concat([prefix,json,...files.map(f=>f.bytes)]);
}

async function start() {
  db=require('../src/database');
  const app=express(),auth=require('../src/middleware/authentication');
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'qa1','x',1,1,1),(2,'qa2','x',0,1,1)");
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online:{menuEmail:true,sendMail:true}}));
  app.use((req,res,next)=>{
    const userId=Number(req.get('X-Ebo-User'));
    if(req.get('X-Test-Token')!==token || ![1,2].includes(userId))return res.sendStatus(403);
    req.session={userId,mode:'online',isAdmin:userId===1,displayName:'Testkonto'};
    next();
  });
  app.use('/api',express.json(),auth.requireOnlineMode,require('../src/middleware/audit').verarbeitungsLog());
  app.use('/api/ebo',require('../src/modules/ebo/routes'));
  await new Promise((ok,fail)=>{server=app.listen(0,'127.0.0.1',ok).once('error',fail);});
  origin='http://127.0.0.1:'+server.address().port+'/api/ebo';
}

async function exercise() {
  const capacity=require('../src/modules/ebo/capacity');
  const {TYPE}=require('../src/modules/ebo/upload');
  const {pack}=require('../src/modules/ebo/bundle');
  const {buildXJustiz}=require('../src/modules/ebo/xjustiz');
  const {PDFDocument}=require('pdf-lib');
  const doc=await PDFDocument.create();
  doc.addPage().drawText('Nur synthetische Testdaten');
  const pdf={name:'Schreiben.pdf',bytes:Buffer.from(await doc.save())};
  const proof={name:'Testprotokoll.html',bytes:Buffer.from('<p>Test</p>'.padEnd(512*1024))};
  function sample() {
    const xml=buildXJustiz({messageId:randomUUID(),createdAt:'2026-12-01T10:00:00Z',from:'Testgericht',
      to:'Testbüro',subject:'Prüfung',otherRef:'neu',files:[pdf.name]});
    const zip=pack([{name:'xjustiz_nachricht.xml',bytes:Buffer.from(xml)},pdf,proof]);
    return {payload:frame({},[{name:'Eingang.zip',bytes:zip}]),zip};
  }
  async function httpCall(uid,route,body,method=body?'POST':'GET',binary=false) {
    const headers=baseHeaders(uid);
    if(body)headers['Content-Type']=Buffer.isBuffer(body)?TYPE:'application/json';
    const response=await fetch(origin+route,{method,headers,redirect:'error',signal:AbortSignal.timeout(15000),
      body:body && (Buffer.isBuffer(body)?body:JSON.stringify(body))});
    const data=binary && response.ok?Buffer.from(await response.arrayBuffer()):await response.json();
    return {code:response.status,data};
  }
  function status(response,expected=200) {
    assert.equal(response.code,expected,'HTTP '+response.code+' '+(response.data.error||''));
    return response.data;
  }
  function available(n) {
    try {const release=capacity.acquire(n);release();return true;}
    catch(error){assert.equal(error.status,429);return false;}
  }
  async function waitFor(test,why) {
    const until=performance.now()+5000;
    while(!test()){
      assert.ok(performance.now()<until,why);
      await pause(5);
    }
  }
  const free=()=>waitFor(()=>available(size),'Reservierung wurde nicht vollständig freigegeben');
  const reservation=capacity.acquire(200_000_000);
  assert.equal(available(120_000_000),true);
  assert.equal(available(120_000_001),false);
  reservation();reservation();
  const tiny=capacity.acquire(1);
  assert.equal(available(319_000_001),false);
  tiny();
  assert.equal(capacity.cost({files:[{size:11},{size:7},{size:50,receipt:true},{size:60,original:true}]}),11);
  await free();

  // Nur das Präfix senden. Die serverseitige Reservierung wird über einen
  // echten zweiten Erwerb geprüft, ohne das Modul zu ersetzen oder auszulesen.
  async function begin(payload) {
    let finish;
    const complete=new Promise(resolve=>{finish=resolve;});
    held=http.request(origin+'/import',{method:'POST',headers:{...baseHeaders(1),'Content-Type':TYPE,
      'Content-Length':String(payload.length)},agent:false},res=>{
      const chunks=[];
      res.on('data',chunk=>chunks.push(chunk));
      res.on('end',()=>finish({code:res.statusCode,data:JSON.parse(Buffer.concat(chunks).toString())}));
    });
    held.on('error',()=>finish({code:0,data:{}}));
    held.setTimeout(15000,()=>held.destroy());
    held.write(payload.subarray(0,4));
    await waitFor(()=>!available(120_000_001),'Upload hat keine Reservierung belegt');
    assert.ok(available(120_000_000));
    return {complete,end:()=>held.end(payload.subarray(4))};
  }

  const first=sample(),gate=await begin(first.payload);
  const clients=Array.from({length:8},(_,i)=>i%2+1);
  const draft=frame({subject:'Paralleltest',to:'Teststelle',otherRef:'neu'},[pdf]);
  const [refused,drafts,listed]=await Promise.all([
    Promise.all(clients.map(uid=>httpCall(uid,'/import',first.payload))),
    Promise.all(clients.map(uid=>httpCall(uid,'/drafts',draft))),
    Promise.all(clients.map(uid=>httpCall(uid,'/')))
  ]);
  refused.forEach(r=>status(r,429));
  drafts.forEach(r=>assert.equal(status(r).message.kind,'draft'));
  listed.forEach(r=>assert.ok(status(r).messages.every(m=>m.kind==='draft')));
  assert.equal(db.prepare("SELECT count(*) n FROM ebo_messages WHERE kind='inbox'").get().n,0);
  assert.equal(available(120_000_001),false);
  gate.end();
  const original=status(await gate.complete).message;
  await free();
  assert.equal(status(await httpCall(1,'/import',first.payload)).duplicate,true);
  const parallelCopy=status(await httpCall(2,'/import',first.payload));
  assert.equal(parallelCopy.duplicate,false);
  assert.notEqual(parallelCopy.message.id,original.id);
  status(await httpCall(2,'/messages/'+original.id),404);
  const id=original.id;
  const path='/messages/'+id;
  const changes=await Promise.all(clients.map(()=>httpCall(1,path,{revision:original.revision,unread:false},'PATCH')));
  assert.equal(changes.filter(r=>r.code===200).length,1);
  assert.equal(changes.filter(r=>r.code===409).length,7);
  const current=status(await httpCall(1,path)).message;
  assert.equal(current.unread,false);
  const file=path+'/files/'+current.files.find(f=>f.original).id;
  const busy=capacity.acquire(size);
  try {
    status(await httpCall(1,path));
    status(await httpCall(1,file),429);
  } finally {busy();}
  const downloads=await Promise.all(clients.map(()=>httpCall(1,file,undefined,'GET',true)));
  downloads.forEach(r=>assert.ok(status(r).equals(first.zip)));
  await free();
  console.log('PASS 8 × HTTP 429 bei belegtem Import, 8 Entwürfe und 8 Listen parallel, 2 Postfächer getrennt');
  console.log('PASS 1 von 8 konkurrierenden Änderungen übernommen, 7 × HTTP 409, 8 Originaldownloads bytegleich');

  const aborted=sample();
  const cancelled=await begin(aborted.payload);
  held.destroy();
  await free();
  assert.equal((await cancelled.complete).code,0);
  const count=()=>db.prepare("SELECT count(*) n FROM ebo_messages WHERE kind='inbox'").get().n;
  assert.equal(count(),2);
  status(await httpCall(1,'/import',frame({},[pdf])),400);
  await free();
  assert.equal(status(await httpCall(1,'/import',aborted.payload)).duplicate,false);
  assert.equal(count(),3);
  await free();
  console.log('PASS vollständige Freigabe nach Erfolg, abgebrochenem Upload und ungültigem Import');

  const attempts=[],successes=new Set();
  const startTime=performance.now();
  let bytes=0;
  let retries=0;
  async function send(uid,message) {
    for(let i=0;i<100;i++){
      const result=await httpCall(uid,'/import',message.payload);
      if(result.code!==429)return status(result);
      retries++;
      // Testclient wiederholt nur abgewiesene Importe, unverändert.
      await pause(Math.min(100,5*(i+1)));
    }
    throw Error('Kapazität wurde nicht rechtzeitig frei.');
  }
  for(let base=0;base<amount;base+=concurrency) {
    await Promise.all(Array.from({length:concurrency},async(_,index)=>{
      const uid=index%2+1;
      const message=sample(),start=performance.now();
      const inserted=await send(uid,message);
      assert.equal(inserted.duplicate,false);
      successes.add(inserted.message.id);
      bytes+=message.payload.length;
      const repeated=await send(uid,message);
      assert.equal(repeated.duplicate,true);
      assert.equal(repeated.message.id,inserted.message.id);
      attempts.push(performance.now()-start);
    }));
    await free();
  }
  const elapsed=performance.now()-startTime;
  assert.equal(successes.size,amount);
  assert.equal(count(),3+amount);
  assert.equal(db.prepare("SELECT count(*) n FROM ebo_files f JOIN ebo_messages m ON m.id=f.message_id WHERE m.kind='inbox'").get().n,4*(amount+3));
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  attempts.sort((a,b)=>a-b);
  console.log('PASS '+amount+' ZIP-Importe mit je einer identischen Wiederholung, '+concurrency+' gleichzeitige Clients');
  console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,bytesEinfach:bytes,
    weitere429:retries,dauerMs:Math.round(elapsed),p95PaarMs:Math.ceil(attempts[Math.ceil(attempts.length*0.95)-1]),
    peakRSSMiB:peak()}));
}

(async()=>{
  try {await start();await exercise();}
  finally{
    held?.destroy();
    if(server) {
      server.closeAllConnections();
      await new Promise(done=>server.close(done));
    }
    db?.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
