'use strict';
// Reale SQLite- und Paketlogik. Einzige Gegenstelle ist eine Testfunktion im Prozess.
const {test,before,beforeEach,afterEach,after,mock}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomUUID,randomBytes,createHmac}=require('node:crypto');
const {Readable,Writable}=require('node:stream');
const {EventEmitter}=require('node:events');
const http=require('node:http');
const secret=()=>randomBytes(32).toString('hex');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-lab-'));
const token=path.join(root,'token'),directory=path.join(root,'directory.json');
const settings={EBO_LAB:'isolated-test',EBO_LAB_HOST:'127.0.0.1',DEMO_PACKAGE_BUILD:'0',
  EBO_LAB_TOKEN_FILE:token,EBO_LAB_DIRECTORY:directory};
Object.assign(process.env,settings,{RUNTIME_ROOT:root,DB_PATH:path.join(root,'qa.sqlite3'),
  DATA_DIR:path.join(root,'data'),DOCUMENTS_DATA_ROOT:path.join(root,'documents'),
  RUNTIME_SECRETS_DIR:path.join(root,'secrets'),DOCUMENT_RECOVERY_KEY_FILE:path.join(root,'secrets','recovery'),
  TOTAL_BACKUP_DESTINATION:path.join(root,'backups'),ENCRYPTION_KEY:secret(),SESSION_SECRET:secret()});
const db=require('../src/database');
const barrier=require('../src/middleware/application-write-barrier');
const store=require('../src/modules/ebo/store');
const safe=require('../src/modules/ebo/safe');
const control=require('../src/modules/ebo/control');
const {draft,prepare,hash}=require('../src/modules/ebo/exchange');
const {pack}=require('../src/modules/ebo/bundle');
const client=require('../src/modules/ebo/lab-client');
const runOverHttp=client.run;
const capacity=require('../src/modules/ebo/capacity');
const lab=require('../src/modules/ebo/lab');
const sid='DE.Test.Buero',tid='DE.Test.Gericht',court='Amtsgericht Bonn';
const url='https://manager.labor.invalid/inbox';
const card={name:'Laborbüro',street:'Musterweg',houseNumber:'3',postalCode:'53111',city:'Bonn'};
const minute=60_000;
// Öffentliches DER-Testzertifikat CN=TEST-EBOLAB-ONLY ohne privaten Schlüssel.
// Die Belegbytes dienen ausschließlich zum Test des internen Übergabeformats.
const manager='MIIBJTCBzAIJAIxIzV15mjIFMAoGCCqGSM49BAMCMBsxGTAXBgNVBAMMEFRFU1QtRUJPTEFCLU9OTFkwHhcNMjYxMjI4MTA0NDM3WhcNNDYxMjI4MTA0NDM3WjAbMRkwFwYDVQQDDBBURVNULUVCT0xBQi1PTkxZMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEr2Idp5FJlLsTaL7rNTaRLEl2c15N1kPS6UVAWjj/0rLb/mDmIj+bY/N3zgYjM3tnYXkpNtzQ42IKLAhiTNMspjAKBggqhkjOPQQDAgNIADBFAiEAnXh0YdnAPuOjJ1bSa0ihaLltMKHwc1IBMREi3Jjtj4kCIGDSRFDL8Jx2LYBbfosPhmBfYrArxtIj6E9J1RuriHMR';
function fakeProof(e) {
  const roleKeys=['originator','author','reader','addressee','manager','vhnSigner'];
  const roles=Object.fromEntries(roleKeys.map(k=>[k,hash(k==='manager'?Buffer.from(manager,'base64'):k)]));
  const evidence={manager};
  for(const name of ['store','pickup']) {
    const bytes=Buffer.from(('LAB '+name+' '+e.messageId+'\n').repeat(4));
    evidence[name]=bytes.toString('base64');
    evidence[name+'Sha256']=hash(bytes);
  }
  return {demo:true,sent:false,xjustizId:e.messageId,messageId:'OSCI-DEMO-'+randomUUID(),
    creation:'2026-12-01T10:00:00Z',reception:'2026-12-01T10:00:01Z',roles,evidence,
    files:e.files.filter(f=>!f.receipt).map(f=>({sha256:f.sha256,bytes:f.size}))};
}
function writeDirectory(overrides={}) {
  const cert=()=>({trusted:true,revoked:false,validFrom:Date.now()-minute,validUntil:Date.now()+86_400_000,fingerprint:secret()});
  const intermediary={url,certificate:cert()};
  const base={registered:true,active:true,identified:true,revoked:false,intermediary};
  const sender={...base,safeId:sid,card,roles:['egvp_ebo'],certificate:cert()};
  const receiver={...base,safeId:tid,card:{...card,name:court},courtCode:'R3201',roles:['egvp_justiz'],certificate:cert(),...overrides};
  fs.writeFileSync(directory,JSON.stringify({senderId:sid,intermediaries:[url],records:[sender,receiver]}));
}
function rights(extra={}) {
  const online={menuEmail:true,sendMail:true,viewCases:true,editCases:true,...extra};
  db.prepare('UPDATE users SET permissions_json=? WHERE id=2').run(JSON.stringify({online}));
}
let profile,pdf,entry,request,stub,transport,simulated;
const actor=()=>store.authorizedUser(2);
const atomic=fn=>db.transaction(fn).immediate();
const get=()=>lab.get(2,entry.id);
const queue=(time,more={})=>atomic(()=>lab.queue(actor(),entry.id,{...request,...more},time));
const cancel=(revision,time)=>atomic(()=>lab.cancel(actor(),entry.id,{...request,jobRevision:revision},time));
const inboxCount=()=>db.prepare("SELECT count(*) n FROM ebo_messages WHERE kind='inbox'").get().n;
const full=()=>capacity.acquire(320_000_000)();
const temporary=()=>{throw Object.assign(new Error('interner Fehler'),{temporary:true});};
function makePrepared(owner=actor(),sender=profile,caseId='mine') {
  const packet=draft({subject:'Nur Labor',otherRef:'neu',to:court,toCourtCode:'R3201',toSafeId:tid,
    files:[{name:'Probe.pdf',bytes:pdf}]});
  const prepared=prepare({...packet.fields,files:packet.files},sender);
  return store.save(owner,null,{...packet.fields,...prepared.fields},
    [...packet.files,prepared.file,{name:'Altbeleg.xml',bytes:Buffer.from('<test/>'),receipt:true}],'prepared',caseId);
}
function queueOtherUser(time) {
  const owner=store.authorizedUser(1);
  const sender=store.setProfile(1,{revision:''},{from:profile.from,fromSafeId:sid,safe:profile.safe});
  const message=makePrepared(owner,sender,'');
  atomic(()=>lab.queue(owner,message.id,{revision:message.revision,profileRevision:sender.revision,confirmTest:true},time));
  return message;
}
before(async()=>{
  fs.writeFileSync(token,secret(),{mode:0o600});
  db.exec("INSERT INTO users(id,username,password_hash,is_admin,allow_online,active) VALUES(1,'qa-admin','x',1,1,1),(2,'qa','x',0,1,1);"+
    "INSERT INTO cases(id,label,owner_user_id) VALUES('mine','Testakte',2)");
  const doc=await require('pdf-lib').PDFDocument.create();
  doc.addPage().drawText('Synthetische Testdatei');
  pdf=Buffer.from(await doc.save());
});
beforeEach(()=>{
  Object.assign(process.env,settings);
  db.exec("DELETE FROM ebo_jobs;DELETE FROM ebo_messages;DELETE FROM ebo_profiles;DELETE FROM ebo_control;"+
    "UPDATE users SET active=1 WHERE id=2;UPDATE cases SET owner_user_id=2,archived=0 WHERE id='mine'");
  rights();writeDirectory();
  const saved=safe.registration(null,{action:'save',...card});
  profile=store.setProfile(2,{revision:''},{from:card.name,fromSafeId:sid,
    safe:safe.registration(saved,{action:'consent',version:safe.CONSENT_VERSION,confirm:true})});
  entry=makePrepared();
  request={revision:entry.revision,profileRevision:profile.revision,confirmTest:true};
  simulated=[];
  transport=mock.method(http,'request',()=>{throw Error('Kein Netzwerk im Test.');});
  stub=mock.method(client,'run',async e=>fakeProof(e));
});
afterEach(()=>{
  lab.stop();
  const count=transport.mock.callCount();
  mock.restoreAll();
  assert.equal(count,simulated.length);
  full();
});
after(()=>{
  db.close();
  fs.rmSync(root,{recursive:true,force:true});
});

test('Nur isolierter Testbetrieb mit ausdrücklicher Bestätigung, aktuellem Profil und eigener Nachricht',async()=>{
  for(const change of [{EBO_LAB:'live'},{DEMO_PACKAGE_BUILD:'1'},{EBO_LAB_HOST:'example.invalid'},{EBO_LAB_TOKEN_FILE:''},{EBO_LAB_DIRECTORY:''}]) {
    Object.assign(process.env,settings,change);
    assert.equal(client.enabled(),false);
    assert.equal(await client.health(),'off');
    assert.throws(()=>queue(),{status:change.DEMO_PACKAGE_BUILD==='1'?403:409});
    await lab.tick();
  }
  Object.assign(process.env,settings);
  assert.throws(()=>queue(Date.now(),{confirmTest:false}),{status:400});
  assert.throws(()=>queue(Date.now(),{profileRevision:'alt'}),{status:409});
  assert.throws(()=>queue(Date.now(),{revision:'alt'}),{status:409});
  assert.throws(()=>atomic(()=>lab.queue(store.authorizedUser(1),entry.id,request)),{status:404});
  writeDirectory({safeId:'DE.Fremd.Test'});
  assert.throws(()=>queue());
  assert.equal(get(),null);
  assert.equal(stub.mock.callCount(),0);
});
test('Testkopie entsteht einmal, verschlüsselt, ohne Altbeleg und ohne Status eines realen Versands',async()=>{
  const now=Date.now();
  const started=queue(now);
  assert.equal(started.state,'queued');
  assert.equal(started.sent,false);
  assert.deepEqual(lab.list(store.authorizedUser(1)),[]);
  assert.equal(lab.get(1,entry.id),null);
  await lab.sendNext(now);
  const ready=get();
  assert.equal(ready.state,'ready');
  assert.equal(stub.mock.callCount(),1);
  const [e,read]=stub.mock.calls[0].arguments;
  const files=e.files.filter(f=>!f.receipt).map(read);
  assert.equal(client.length(files),pack(files).length);
  assert.equal(files.length,2);
  assert.equal(ready.proof.files.length,2);
  assert.equal(lab.summary(ready).simulation,true);
  assert.equal(lab.summary(ready).sent,false);
  assert.equal(lab.summary(ready).proof,undefined);
  assert.equal(db.prepare('SELECT payload FROM ebo_jobs').get().payload.includes(ready.proof.messageId),false);
  assert.throws(()=>queue(now,{jobRevision:ready.revision}),{status:409});
  assert.deepEqual(lab.poll(2,false,now),{waiting:true,count:0});
  assert.deepEqual(lab.poll(2,true,now),{waiting:false,count:1,errors:0});
  const job=get(),copy=store.get(actor(),job.inboxId);
  assert.equal(job.state,'collected');
  assert.equal(copy.kind,'inbox');
  assert.equal(copy.simulation,true);
  assert.equal(copy.labSourceId,entry.id);
  assert.equal(copy.caseId,entry.caseId);
  assert.equal(copy.files.length,2);
  for(const [i,f] of copy.files.entries()) {
    assert.notEqual(f.id,files[i].id);
    assert.ok(store.file(actor(),copy,f.id).bytes.equals(files[i].bytes));
  }
  assert.equal(lab.poll(2,true,now+15*minute-1).waiting,true);
  assert.deepEqual(lab.poll(2,true,now+15*minute),{waiting:false,count:0,errors:0});
  assert.equal(inboxCount(),1);
  assert.deepEqual(get().history.map(item=>item.state),['queued','working','ready','collected']);
});
test('Automatischer Abruf hält das persönliche Intervall ein und lässt sich abschalten',async()=>{
  const now=Date.now();
  const set=(auto,minutes)=>control.edit(2,{action:'schedule',revision:control.get(2).revision,auto,minutes},true);
  assert.throws(()=>set(true,14));
  assert.throws(()=>set(true,1441));
  set(true,30);
  assert.equal(lab.poll(2,false,now).count,0);
  queue(now);await lab.sendNext(now);
  assert.equal(lab.poll(2,false,now+30*minute-1).waiting,true);
  assert.equal(inboxCount(),0);
  assert.equal(lab.poll(2,false,now+30*minute).count,1);
  assert.equal(control.get(2).lastState,'complete');
  assert.equal(control.get(2).lastCount,1);
  assert.equal(control.get(1).last,null);
  set(false,15);
  assert.equal(lab.poll(2,false,now+60*minute).waiting,true);
});
test('Erneute Versuche nach 1, 5 und 15 Minuten, dann Stopp ohne Fehlermeldungsinhalte',async()=>{
  let now=Date.now()+100;
  mock.method(Date,'now',()=>now);
  stub.mock.mockImplementation(temporary);
  queue(now);
  for(const [index,minutes] of [1,5,15].entries()) {
    await lab.sendNext(now);
    const job=get();
    assert.equal(job.state,'retry');
    assert.equal(job.attempts,index+1);
    assert.equal(job.due,now+minutes*minute);
    assert.doesNotMatch(JSON.stringify(lab.summary(job)),/interner Fehler/);
    await lab.sendNext(job.due-1);
    assert.equal(stub.mock.callCount(),index+1);
    now=job.due;
  }
  await lab.sendNext(now);
  assert.equal(get().state,'error');
  assert.equal(get().attempts,4);
  await lab.sendNext(now+60*minute);
  assert.equal(stub.mock.callCount(),4);
});
test('Wartezeit läuft erst ab der Fehlermeldung, auch bei einer langsamen Antwort',async()=>{
  let time=Date.now()+100;
  mock.method(Date,'now',()=>time);
  stub.mock.mockImplementationOnce(()=>{time+=75_000;temporary();});
  queue(time);
  await lab.sendNext(time);
  const retry=get();
  assert.equal(retry.state,'retry');
  assert.equal(retry.history.at(-1).at,time);
  assert.equal(retry.due,time+minute);
  time=retry.due-1;
  await lab.sendNext(time);
  assert.equal(stub.mock.callCount(),1);
  await lab.sendNext(++time);
  assert.equal(get().state,'ready');
});
for(const success of [true,false])test('Abgelaufene Bearbeitungszeit ohne zweiten Worker sperrt '+(success?'Erfolg':'Wiederholung'),async()=>{
  let time=Date.now()+100;
  mock.method(Date,'now',()=>time);
  stub.mock.mockImplementationOnce(e=>{time+=6*minute;return success?fakeProof(e):temporary();});
  queue(time);
  await lab.sendNext(time);
  assert.equal(get().state,'uncertain');
  assert.equal(get().proof,undefined);
  await lab.sendNext(time+60*minute);
  assert.equal(stub.mock.callCount(),1);
  assert.equal(lab.poll(2,true,time).count,0);
});
test('Ein beschädigter erster Auftrag blockiert weder das eigene noch ein fremdes Postfach',async()=>{
  const now=Date.now();
  queue(now-20);
  const next=makePrepared();
  atomic(()=>lab.queue(actor(),next.id,{...request,revision:next.revision},now-10));
  const other=queueOtherUser(now);
  const snapshot=()=>db.prepare('SELECT * FROM ebo_jobs WHERE message_id=?').get(entry.id);
  const damaged=snapshot();
  damaged.payload[damaged.payload.length-1]^=1;
  db.prepare('UPDATE ebo_jobs SET payload=? WHERE message_id=?').run(damaged.payload,entry.id);
  assert.throws(()=>queue(now));
  assert.throws(()=>get());
  const list=lab.list(actor());
  assert.equal(list.length,2);
  assert.deepEqual(list.find(job=>job.id===entry.id),{id:entry.id,state:'blocked',history:[],simulation:true,sent:false});
  assert.deepEqual(lab.list(store.authorizedUser(1)).map(job=>job.id),[other.id]);
  await lab.sendNext(now);
  await lab.sendNext(now);
  await lab.sendNext(now+minute);
  assert.deepEqual(stub.mock.calls.map(c=>c.arguments[0].id),[next.id,other.id]);
  assert.equal(lab.get(2,next.id).state,'ready');
  assert.equal(lab.get(1,other.id).state,'ready');
  assert.equal(lab.poll(1,true,now).count,1);
  const copy=lab.get(1,other.id).inboxId;
  assert.equal(store.get(store.authorizedUser(1),copy).labSourceId,other.id);
  assert.throws(()=>store.get(actor(),copy),{status:404});
  assert.deepEqual(snapshot(),damaged);
});
test('Beschädigte abgelaufene Sperre lässt gültige Bearbeitungen auslaufen und neue Aufträge weiterlaufen',async()=>{
  const now=Date.now(),first=Promise.withResolvers(),second=Promise.withResolvers();
  stub.mock.mockImplementationOnce(()=>first.promise);
  queue(now);
  const earlier=lab.sendNext(now);
  const working=db.prepare('SELECT * FROM ebo_jobs WHERE message_id=?').get(entry.id);
  first.resolve(fakeProof(entry));await earlier;
  // Abbild aus dem abgestürzten Lauf, dessen verschlüsselte Daten beschädigt sind.
  working.payload[0]^=1;
  db.prepare("UPDATE ebo_jobs SET state='working',revision=?,due=?,payload=? WHERE message_id=?")
    .run(working.revision,working.due,working.payload,entry.id);
  const next=makePrepared();
  atomic(()=>lab.queue(actor(),next.id,{...request,revision:next.revision},now+1));
  stub.mock.mockImplementationOnce(()=>second.promise);
  const pending=lab.sendNext(now+1);
  const other=queueOtherUser(now+2);
  try {await lab.sendNext(working.due+1);}
  finally {second.resolve(fakeProof(next));await pending;}
  assert.equal(lab.get(2,next.id).state,'uncertain');
  assert.equal(lab.get(1,other.id).state,'ready');
  assert.deepEqual(db.prepare('SELECT * FROM ebo_jobs WHERE message_id=?').get(entry.id),working);
  assert.equal(stub.mock.callCount(),3);
});
test('Fremde Eigentümerkennung wird weder sichtbar noch überschrieben oder irrtümlich bestätigt',async()=>{
  const now=Date.now();
  queue(now);
  db.prepare('UPDATE ebo_jobs SET user_id=1 WHERE message_id=?').run(entry.id);
  const snapshot=()=>db.prepare('SELECT * FROM ebo_jobs WHERE message_id=?').get(entry.id);
  const before=snapshot();
  assert.deepEqual(lab.list(actor()),[]);
  assert.deepEqual(lab.list(store.authorizedUser(1)),[]);
  assert.throws(()=>queue(now),{status:409});
  await lab.sendNext(now);
  assert.equal(stub.mock.callCount(),0);
  assert.deepEqual(snapshot(),before);
  db.prepare("UPDATE ebo_jobs SET state='ready' WHERE message_id=?").run(entry.id);
  assert.deepEqual(lab.poll(1,true,now),{count:0,errors:0,waiting:false});
  assert.equal(inboxCount(),0);
});
test('Belegte Kapazität führt zur Wartezeit. Abbruch und Wiederanlauf benötigen den aktuellen Stand.',async()=>{
  const occupied=capacity.acquire(320_000_000);
  try {assert.throws(()=>queue(),{status:429});} finally {occupied();}
  assert.equal(get(),null);
  const now=Date.now(),first=queue(now);
  assert.throws(()=>queue(now,{jobRevision:first.revision}),{status:409});
  const release=capacity.acquire(320_000_000);
  try {await lab.sendNext(now);} finally {release();release();}
  const retry=get();
  assert.equal(retry.state,'retry');
  assert.equal(stub.mock.callCount(),0);
  assert.throws(()=>cancel(first.revision,now),{status:409});
  const cancelled=cancel(retry.revision,now);
  assert.equal(cancelled.state,'cancelled');
  await lab.sendNext(retry.due);
  assert.equal(stub.mock.callCount(),0);
  assert.throws(()=>queue(now,{jobRevision:retry.revision}),{status:409});
  const fresh=queue(now,{jobRevision:cancelled.revision});
  assert.equal(fresh.attempts,0);
  await lab.sendNext(now);
  assert.equal(get().state,'ready');
});
test('Überlappende Hintergrundläufe und die Sicherungssperre starten keine parallele Testübertragung',async()=>{
  const gate=Promise.withResolvers(),now=Date.now();
  stub.mock.mockImplementationOnce(()=>gate.promise);
  queue(now-100);
  const other=makePrepared();
  atomic(()=>lab.queue(actor(),other.id,{...request,revision:other.revision},now));
  await barrier.withBarrier('ebotest',async()=>{
    await lab.tick();
    assert.equal(get().state,'queued');
    assert.equal(stub.mock.callCount(),0);
  });
  const running=lab.tick();
  try {
    assert.equal(barrier.status().activeWrites,1);
    await lab.tick();
    assert.equal(get().state,'working');
    assert.equal(lab.get(2,other.id).state,'queued');
    assert.equal(stub.mock.callCount(),1);
  } finally {gate.resolve(fakeProof(entry));await running;}
  assert.equal(barrier.status().activeWrites,0);
  await lab.tick();
  assert.equal(get().state,'ready');
  assert.equal(lab.get(2,other.id).state,'ready');
  assert.equal(stub.mock.callCount(),2);
  assert.equal(lab.poll(2,true,now+minute).count,2);
  assert.equal(inboxCount(),2);
});
test('Abgelaufene Bearbeitung endet unklar. Eine verspätete Antwort überschreibt keinen Folgeauftrag.',async()=>{
  const now=Date.now(),gate=Promise.withResolvers();
  stub.mock.mockImplementationOnce(()=>gate.promise);
  queue(now);
  const old=lab.sendNext(now);
  const working=get();
  assert.equal(working.state,'working');
  assert.equal(working.due,now+6*minute);
  assert.throws(()=>cancel(working.revision,now),{status:409});
  await lab.sendNext(working.due-1);
  assert.equal(get().state,'working');
  await lab.sendNext(working.due);
  const unclear=get();
  assert.equal(unclear.state,'uncertain');
  await lab.sendNext(working.due+minute);
  assert.equal(stub.mock.callCount(),1);
  const next=queue(working.due+minute,{jobRevision:unclear.revision});
  gate.resolve(fakeProof(entry));await old;
  assert.equal(get().revision,next.revision);
  assert.equal(get().proof,undefined);
  await lab.sendNext(next.due);
  assert.equal(get().state,'ready');
  assert.equal(stub.mock.callCount(),2);
});
test('Unklare Antwort der Gegenstelle wird nicht selbsttätig wiederholt',async()=>{
  const now=Date.now();
  stub.mock.mockImplementation(()=>{throw Object.assign(new Error('Antwort unterbrochen'),{uncertain:true});});
  queue(now);await lab.sendNext(now);
  assert.equal(get().state,'uncertain');
  assert.equal(lab.summary(get()).sent,false);
  await lab.sendNext(now+60*minute);
  assert.equal(stub.mock.callCount(),1);
  assert.equal(inboxCount(),0);
});
for(const [title,change] of [
  ['Entzug des Versandrechts',()=>rights({sendMail:false})],
  ['Entzug der Fallberechtigung',()=>db.exec("UPDATE cases SET owner_user_id=1 WHERE id='mine'")],
  ['Archivierung',()=>db.exec("UPDATE cases SET archived=1 WHERE id='mine'")],
  ['deaktiviertes Konto',()=>db.exec('UPDATE users SET active=0 WHERE id=2')],
  ['geändertes Profil',()=>store.setProfile(2,profile,{...profile,from:'Geändert'})],
  ['widerrufene Adresse',()=>writeDirectory({revoked:true})],
  ['nicht mehr aktive Gegenstelle',()=>writeDirectory({active:false})]
])test('Erneute Kontrolle vor Übergabe bei Änderung – '+title,async()=>{
  const now=Date.now();
  queue(now);change();await lab.sendNext(now);
  assert.equal(stub.mock.callCount(),0);
  assert.equal(get().state,'error');
  assert.equal(inboxCount(),0);
});
test('Während des Versuchs entzogenes Recht verhindert weitere Dateifreigabe und Erfolgsmeldung',async()=>{
  const gate=Promise.withResolvers(),now=Date.now();
  stub.mock.mockImplementationOnce(()=>gate.promise);
  queue(now);
  const pending=lab.sendNext(now);
  const [e,read]=stub.mock.calls[0].arguments;
  rights({sendMail:false});
  assert.throws(()=>read(e.files[0]),{status:403});
  gate.resolve(fakeProof(e));await pending;
  assert.equal(get().state,'uncertain');
  assert.equal(get().proof,undefined);
  assert.equal(inboxCount(),0);
});
test('Fehlendes Schreibrecht bei Abholung sperrt die Testkopie ohne den abrufbereiten Auftrag zu verlieren',async()=>{
  const now=Date.now();
  queue(now);await lab.sendNext(now);
  rights({editCases:false});
  assert.deepEqual(lab.poll(2,true,now),{waiting:false,count:0,errors:1});
  assert.equal(get().state,'ready');
  assert.equal(inboxCount(),0);
  rights();
  assert.equal(lab.poll(2,true,now+15*minute).count,1);
});
test('Veränderte Datei beim Abruf führt zum vollständigen Rollback und lässt die spätere Abholung zu',async()=>{
  const now=Date.now();
  queue(now);await lab.sendNext(now);
  const id=entry.files[0].id;
  const saved=db.prepare('SELECT payload FROM ebo_files WHERE id=?').get(id).payload;
  const put=payload=>db.prepare('UPDATE ebo_files SET payload=? WHERE id=?').run(payload,id);
  const damaged=Buffer.from(saved);damaged[damaged.length-1]^=1;put(damaged);
  assert.equal(lab.poll(2,true,now).errors,1);
  assert.equal(inboxCount(),0);
  assert.equal(get().state,'ready');
  assert.equal(control.get(2).lastState,'error');
  put(saved);
  assert.equal(lab.poll(2,true,now+15*minute).count,1);
});
test('Fehler unmittelbar vor dem Festschreiben rollt nur die betroffene Testkopie zurück',async()=>{
  const now=Date.now();
  queue(now);await lab.sendNext(now);
  const other=makePrepared();
  atomic(()=>lab.queue(actor(),other.id,{...request,revision:other.revision},now));
  await lab.sendNext(now);
  db.exec('CREATE TEMP TABLE blocked_lab_jobs(id TEXT PRIMARY KEY)');
  db.prepare('INSERT INTO blocked_lab_jobs(id) VALUES(?)').run(entry.id);
  db.exec("CREATE TEMP TRIGGER stop_lab BEFORE UPDATE ON ebo_jobs WHEN NEW.state='collected' "+
    "AND NEW.message_id IN (SELECT id FROM blocked_lab_jobs) BEGIN SELECT RAISE(FAIL,'Testfehler'); END");
  try {
    assert.deepEqual(lab.poll(2,true,now),{waiting:false,count:1,errors:1});
  } finally {db.exec('DROP TRIGGER stop_lab; DROP TABLE blocked_lab_jobs');}
  const existing=lab.get(2,other.id).inboxId;
  assert.equal(get().state,'ready');
  assert.equal(get().inboxId,undefined);
  assert.equal(store.get(actor(),existing).labSourceId,other.id);
  assert.equal(inboxCount(),1);
  assert.equal(control.get(2).lastCount,1);
  assert.equal(control.get(2).lastState,'error');
  assert.deepEqual(lab.poll(2,true,now+15*minute),{waiting:false,count:1,errors:0});
  assert.equal(inboxCount(),2);
  assert.equal(lab.get(2,other.id).inboxId,existing);
  assert.equal(store.get(actor(),get().inboxId).labSourceId,entry.id);
});
test('Ein Neustart des Koordinators vergisst weder die Wartezeit noch die letzte Abholung',async()=>{
  const now=Date.now();
  stub.mock.mockImplementationOnce(temporary);
  queue(now);await lab.sendNext(now);
  const next=get().due;
  assert.equal(get().state,'retry');
  assert.equal(lab.poll(2,true,now).count,0);
  const key=require.resolve('../src/modules/ebo/lab'),previous=require.cache[key];
  try {
    delete require.cache[key];
    const restarted=require(key);
    await restarted.sendNext(next-1);
    assert.equal(stub.mock.callCount(),1);
    await restarted.sendNext(next);
    assert.equal(restarted.get(2,entry.id).state,'ready');
    assert.equal(restarted.poll(2,true,now+15*minute-1).waiting,true);
    assert.equal(restarted.poll(2,true,now+15*minute).count,1);
    assert.equal(stub.mock.callCount(),2);
  } finally {require.cache[key]=previous;}
});
test('Manipulierte Zeit, Zustände oder verschlüsselte Belegbytes verhindern den Zugriff',async()=>{
  const now=Date.now();
  queue(now);await lab.sendNext(now);
  const row=db.prepare('SELECT * FROM ebo_jobs WHERE message_id=?').get(entry.id);
  const payload=Buffer.from(row.payload);payload[payload.length-1]^=1;
  for(const changes of [{state:'collected'},{due:1},{user_id:1},{message_id:randomUUID()},{revision:randomUUID()},{payload}])
    assert.throws(()=>lab.read({...row,...changes}));
  db.prepare('UPDATE ebo_jobs SET payload=? WHERE message_id=?').run(payload,entry.id);
  assert.equal(lab.poll(2,true,now).errors,1);
  assert.equal(inboxCount(),0);
});
test('Manipulierte Rückgabe erhält keine Freigabe und löst keine Wiederholung aus',async()=>{
  const now=Date.now();
  stub.mock.mockImplementation(e=>{
    const proof=fakeProof(e);proof.files[0].sha256=secret();return proof;
  });
  queue(now);await lab.sendNext(now);
  assert.equal(get().state,'uncertain');
  await lab.sendNext(now+60*minute);
  assert.equal(stub.mock.callCount(),1);
  assert.equal(get().proof,undefined);
  assert.equal(inboxCount(),0);
});
test('Belege brauchen die richtige Nachricht, Dateiinhalte, Zeitfolge, Rollen und vollständige Nachweise',()=>{
  const original=fakeProof(entry);
  assert.equal(client.verify(entry,original),original);
  for(const bad of [
    p=>p.sent=true,p=>p.demo=false,p=>p.xjustizId=randomUUID(),p=>p.messageId='live',
    p=>p.creation='2026-02-31T12:00:00Z',p=>p.reception='2026-01-01T12:00:00Z',
    p=>p.roles.author=p.roles.reader,p=>p.roles.manager=secret(),p=>delete p.roles.addressee,
    p=>p.files.pop(),p=>p.files[0].bytes++,p=>p.files[1].sha256=secret(),
    p=>delete p.evidence.store,p=>p.evidence.pickup='ungültig',p=>p.evidence.manager=secret(),
    p=>p.evidence.manager=Buffer.concat([Buffer.from(manager,'base64'),Buffer.from('Anhang')]).toString('base64'),
    p=>{p.evidence.pickup=p.evidence.store;p.evidence.pickupSha256=p.evidence.storeSha256;}
  ]) {
    const proof=structuredClone(original);bad(proof);
    assert.throws(()=>client.verify(entry,proof));
  }
});
test('Auch formal gültiges Base64 mit veränderten Eingangsdaten wird abgewiesen',()=>{
  for(const name of ['store','pickup']) {
    const proof=fakeProof(entry);
    const data=Buffer.from(proof.evidence[name],'base64');data[42]^=1;
    proof.evidence[name]=data.toString('base64');
    assert.throws(()=>client.verify(entry,proof),name);
    const absent=fakeProof(entry);
    delete absent.evidence[name+'Sha256'];
    assert.throws(()=>client.verify(entry,absent),name);
  }
});
test('Gemeinsames Budget begrenzt Reservierungen, doppelte Freigabe und Prüfaufwand je Datei',()=>{
  const release=capacity.acquire(200_000_000);
  try {
    assert.throws(()=>capacity.acquire(120_000_001),{status:429});
    const second=capacity.acquire(120_000_000);
    try {assert.throws(()=>capacity.acquire(0),{status:429});}finally{second();}
  } finally {release();release();}
  const small=capacity.acquire(1);
  try {assert.throws(()=>capacity.acquire(319_000_001),{status:429});}finally{small();}
  assert.equal(capacity.cost({files:[{size:25},{size:30},{receipt:true,size:40},{original:true,size:100}]}),30);
});

// Für diese Prüfungen läuft der originale Client. Sein einziges HTTP-Ziel ist
// ein lokaler Writable ohne DNS, Socket oder Zugriff auf eine Gegenstelle.
function simulate(options={}) {
  transport.mock.mockImplementation(config=>{
    const log={config,chunks:[]};
    simulated.push(log);
    let first=true;
    const req=new Writable({
      write(bytes,encoding,done) {
        if(first){
          first=false;
          const socket=new EventEmitter();
          req.emit('socket',socket);
          if(!options.offline)socket.emit('connect');
        }
        if(options.code) return done(Object.assign(new Error('Netzwerkprobe'),{code:options.code}));
        log.chunks.push(bytes);
        done();
      }
    });
    req.once('finish',()=>{
      const reply=options.body||fakeProof(entry);
      const raw=options.raw||Buffer.from(JSON.stringify(reply,null,2));
      const key='Bearer '+fs.readFileSync(token,'utf8').trim();
      const challenge=options.challenge||config.headers['X-Ebo-Nonce'];
      const mac=createHmac('sha256',key).update(challenge+'\n').update(raw).digest('hex');
      const data=options.changed?Buffer.concat([raw,Buffer.from('\n')]):raw;
      const res=Readable.from([data.subarray(0,12),data.subarray(12)]);
      res.headers=options.missing?{}:{'x-ebo-mac':options.mac||mac};
      res.statusCode=options.status||200;
      req.emit('response',res);
    });
    return req;
  });
}
const file=f=>store.file(actor(),entry,f.id);

test('HTTP-Testadapter prüft die Antwortbindung an die frische Anfrage und die unveränderten Antwortbytes',async()=>{
  const body=fakeProof(entry);
  simulate({body});
  assert.deepEqual(await runOverHttp(entry,file),body);
  const {config,chunks}=simulated[0];
  const nonce=config.headers['X-Ebo-Nonce'];
  assert.match(nonce,/^[a-f0-9]{64}$/);
  assert.equal(config.headers.Authorization,'Bearer '+fs.readFileSync(token,'utf8'));
  assert.equal(config.hostname,'127.0.0.1');
  assert.equal(config.port,8091);
  assert.equal(config.path,'/roundtrip');
  assert.equal(config.method,'POST');
  assert.equal(config.agent,false);
  const packet=Buffer.concat(chunks);
  assert.equal(config.headers['Content-Length'],packet.length);
  assert.ok(packet.equals(pack(entry.files.filter(f=>!f.receipt).map(file))));
  for(const options of [{challenge:nonce},{mac:secret()},{missing:true},{changed:true},
    {raw:Buffer.from('{"unvollständig":')},{raw:Buffer.alloc(4*1024*1024+1)},
    {body:{...body,sent:true}},{body:{...body,xjustizId:randomUUID()}}]) {
    simulate({body,...options});
    await assert.rejects(runOverHttp(entry,file),{uncertain:true});
  }
  assert.equal(new Set(simulated.map(x=>x.config.headers['X-Ebo-Nonce'])).size,simulated.length);
});

test('Nur eindeutig vorübergehende Netzwerkfehler führen zu automatischen Wiederholungen',async()=>{
  for(const options of [{code:'ECONNREFUSED',offline:true},{code:'EAI_AGAIN',offline:true},
    {code:'ENOTFOUND',offline:true},{status:429},{status:503}]) {
    simulate(options);
    await assert.rejects(runOverHttp(entry,file),{temporary:true});
  }
  for(const options of [{code:'ECONNRESET'},{code:'ECONNREFUSED'},{code:'ETIMEDOUT'},{status:502},{status:504}]) {
    simulate(options);
    await assert.rejects(runOverHttp(entry,file),{uncertain:true});
  }
  const count=simulated.length;
  simulate({status:302});
  await assert.rejects(runOverHttp(entry,file),e=>!e.temporary);
  assert.equal(simulated.length,count+1);
  simulate();
  const local=Object.assign(new Error('Berechtigung fehlt'),{status:403});
  await assert.rejects(runOverHttp(entry,()=>{throw local;}),e=>e===local);
});
test('Testdienst meldet Bereitschaft nur ausdrücklich als Simulation ohne Versand',async()=>{
  for(const [sent,state] of [[true,'error'],[false,'ready']]) {
    simulate({body:{ok:true,demo:true,sent}});
    assert.equal(await client.health(),state);
    const {config}=simulated.at(-1);
    assert.equal(config.method,'GET');
    assert.equal(config.path,'/health');
    assert.equal(config.headers.Authorization,undefined);
    assert.equal(Buffer.concat(simulated.at(-1).chunks).length,0);
  }
});
test('Vom lokalen HTTP-Adapter bis zur DB werden Wartesignal, unklare Antwort und manuell bestätigter Neustart getrennt',async()=>{
  const now=Date.now();
  stub.mock.mockImplementation(runOverHttp);
  simulate({status:503});
  queue(now);await lab.sendNext(now);
  const retry=get();
  assert.equal(retry.state,'retry');
  assert.equal(simulated.length,1);
  simulate({missing:true});
  await lab.sendNext(retry.due);
  const unclear=get();
  assert.equal(unclear.state,'uncertain');
  simulate();
  const later=retry.due+60*minute;
  await lab.sendNext(later);
  assert.equal(simulated.length,2);
  assert.throws(()=>queue(later,{jobRevision:unclear.revision,confirmTest:false}),{status:400});
  queue(later,{jobRevision:unclear.revision});
  await lab.sendNext(later);
  assert.equal(simulated.length,3);
  assert.equal(get().state,'ready');
  assert.equal(lab.poll(2,true,later).count,1);
  assert.equal(lab.summary(get()).sent,false);
  assert.equal(inboxCount(),1);
});
