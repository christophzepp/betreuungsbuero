'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes,createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');
const Database = require('better-sqlite3');
const {openPickupStore} = require('../src/modules/ebo/pickup-store');
const {createPickup} = require('../src/modules/ebo/pickup');

const inbox='de.test.postfach-vertraulich';
const other='de.test.postfach-alternativ';
const message='urn:id:Testnachricht-254';
const wait=900000;
const sha=b=>createHash('sha256').update(b).digest('hex');
const original=Buffer.from('Original-privat\u0000\u0011\u0003');
const payload=Buffer.from('NEU-Payload-Geschützt');
const evidence=Buffer.from('Evidence-privat');
function makeRecord(box=inbox) {
  const meta={mailbox:box,id:message,recipientId:box,readerId:'Privater-Leser',
    authorId:'Privater-Autor',senderId:'Privater-Sender',size:original.length,sha256:sha(original)};
  const payloadHash=sha(payload),evidenceHash=sha(evidence);
  return {...meta,original,payload,evidence,payloadHash,evidenceHash,acknowledged:false,
    digest:sha(JSON.stringify([meta,payloadHash,evidenceHash]))};
}
function receipt(r) {return {mailbox:r.mailbox,id:r.id,key:r.digest,sha256:r.sha256};}

function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bb-ebo-abruf-'));
  const filename=path.join(dir,'pickup.sqlite3');
  const stores=[];
  const old=process.env.ENCRYPTION_KEY;
  const key=randomBytes(32).toString('hex');
  process.env.ENCRYPTION_KEY=key;
  let time=100;
  const now=()=>time;
  function open(userId=13,file=filename) {
    const store=openPickupStore({filename:file,userId,now});
    stores.push(store);
    return store;
  }
  t.after(()=>{
    stores.forEach(s=>s.close());
    if (old===undefined) delete process.env.ENCRYPTION_KEY;
    else process.env.ENCRYPTION_KEY=old;
    fs.rmSync(dir,{recursive:true,force:true});
  });
  return {dir,filename,key,now,open,advance:ms=>time+=ms};
}
const initial={token:'Erster-Versuch',at:100};

test('Nur isolierte SQLite-Dateien im privaten Ordner, kein fremdes Schema und kein produktiver Pfad',t=>{
  const {dir,filename,open}=fixture(t);
  const old=process.env.DB_PATH;
  try {
    process.env.DB_PATH=filename;
    assert.throws(()=>open());
    assert.equal(fs.existsSync(filename),false);
  } finally {
    if(old===undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH=old;
  }
  assert.throws(()=>open(13,':memory:'));
  assert.throws(()=>open(13,'./anderes.sqlite3'));
  assert.throws(()=>open(0));
  const db=new Database(filename);
  db.exec('CREATE TABLE other(id INTEGER)');
  db.close();
  fs.chmodSync(filename,0o600);
  const before=fs.readFileSync(filename);
  assert.throws(()=>open());
  assert.deepEqual(fs.readFileSync(filename),before);
  const link=path.join(dir,'link.sqlite3');
  fs.symlinkSync(filename,link);
  assert.throws(()=>open(13,link));
});

test('Verschlüsselte Daten einschließlich Kennungen, Wiederöffnung und falscher oder gewechselter Schlüssel',t=>{
  const {dir,filename,key,open}=fixture(t);
  const store=open();
  const record=makeRecord();
  assert.equal(store.compareLease(inbox,null,initial),true);
  assert.equal(store.save(record,initial.token),true);
  assert.equal(store.save(record,initial.token),false);
  for (const name of fs.readdirSync(dir)) {
    const bytes=fs.readFileSync(path.join(dir,name));
    for (const marker of [inbox,message,initial.token,record.digest,record.sha256,record.readerId,
      record.senderId,record.authorId,original,payload,evidence]) {
      assert.equal(bytes.includes(marker),false);
    }
  }
  assert.equal(fs.statSync(filename).mode & 0o777,0o600);
  process.env.ENCRYPTION_KEY=randomBytes(32).toString('hex');
  assert.throws(()=>open());
  assert.throws(()=>store.get(inbox,message));
  assert.throws(()=>store.compareLease(other,null,initial));
  process.env.ENCRYPTION_KEY=key;
  store.close();
  assert.throws(()=>store.pending(inbox));
  const next=open();
  assert.deepEqual(next.readLease(inbox),initial);
  assert.deepEqual(next.get(inbox,message),record);
  assert.deepEqual(next.pending(inbox),[{id:message,digest:record.digest}]);
  assert.equal(next.readLease(other),null);
});

test('Benutzerwechsel kann weder Postfach lesen noch Sperre umgehen oder Quittungen manipulieren',t=>{
  const {open,advance,now}=fixture(t);
  const a=open(),b=open(14);
  assert.equal(a.compareLease(inbox,null,initial),true);
  const r=makeRecord();
  assert.equal(a.save(r,initial.token),true);
  for(const fn of [()=>b.readLease(inbox),()=>b.pending(inbox),()=>b.get(inbox,message),
    ()=>b.compareLease(inbox,null,initial),()=>b.confirm(receipt(r),initial.token),()=>b.save(r,initial.token)]) {
    assert.throws(fn);
  }
  assert.equal(b.compareLease(other,null,initial),true);
  const second=makeRecord(other);
  assert.equal(b.save(second,initial.token),true);
  assert.equal(b.confirm({...receipt(r),mailbox:other},initial.token),false);
  assert.equal(b.confirm(receipt(second),initial.token),true);
  assert.equal(a.get(inbox,message).acknowledged,false);
  assert.equal(b.get(other,message).acknowledged,true);
  advance(wait);
  assert.throws(()=>b.compareLease(inbox,initial.token,{at:now(),token:'neu'}));
});

test('Zwei Verbindungen konkurrieren atomar, abgelaufene und ersetzte Reservierungen verlieren Schreibrecht',t=>{
  const {now,open,advance}=fixture(t);
  const a=open(),b=open();
  assert.equal(a.compareLease(inbox,null,initial),true);
  assert.equal(b.compareLease(inbox,null,{...initial,token:'anders'}),false);
  advance(wait-1);
  assert.equal(b.compareLease(inbox,initial.token,{at:now(),token:'anders'}),false);
  advance(1);
  const record=makeRecord();
  assert.equal(a.save(record,initial.token),false);
  assert.equal(b.compareLease(inbox,initial.token,{at:now(),token:'anders'}),true);
  assert.equal(a.compareLease(inbox,initial.token,{at:now(),token:'dritter'}),false);
  assert.equal(a.save(record,initial.token),false);
  assert.equal(b.save(record,'anders'),true);
  const signed=receipt(record);
  assert.equal(a.confirm(signed,initial.token),false);
  assert.equal(b.confirm({...signed,key:'f'.repeat(64)},'anders'),false);
  assert.equal(a.get(inbox,message).acknowledged,false);
  assert.equal(b.confirm(signed,'anders'),true);
  assert.equal(a.confirm(signed,'anders'),true);
  assert.deepEqual(a.pending(inbox),[]);
  assert.equal(open().get(inbox,message).acknowledged,true);
});

test('Getrennte AAD verhindert Austausch zwischen Inhaltsarten und Postfächern',t=>{
  const {open,filename}=fixture(t);
  const a=open();
  for(const box of [inbox,other]) {
    assert.equal(a.compareLease(box,null,initial),true);
    assert.equal(a.save(makeRecord(box),initial.token),true);
  }
  const db=new Database(filename);
  try {
    db.exec('UPDATE deliveries SET payload=evidence, evidence=payload');
    assert.throws(()=>a.get(inbox,message));
    db.exec('UPDATE deliveries SET payload=evidence, evidence=payload');
    assert.deepEqual(a.get(inbox,message),makeRecord());
    const [x,y]=db.prepare('SELECT box,head FROM deliveries').all();
    db.prepare('UPDATE deliveries SET head=? WHERE box=?').run(y.head,x.box);
    const rejected=[inbox,other].filter(box=>{try {a.pending(box);return false;}catch{return true;}});
    assert.equal(rejected.length,1);
  } finally {db.close();}
});

test('Abbruch innerhalb der Schreibtransaktion lässt weder halbe Einträge noch falsche Quittungen zurück',t=>{
  const {open,filename}=fixture(t);
  const a=open(),b=open();
  const r=makeRecord();
  assert.equal(a.compareLease(inbox,null,initial),true);
  const db=new Database(filename);
  try {
    db.exec("CREATE TRIGGER stop_save AFTER INSERT ON deliveries BEGIN SELECT RAISE(ABORT,'Test'); END");
    assert.throws(()=>a.save(r,initial.token));
    assert.equal(b.get(inbox,message),null);
    db.exec('DROP TRIGGER stop_save');
    assert.equal(a.save(r,initial.token),true);
    db.exec("CREATE TRIGGER stop_ack AFTER UPDATE ON deliveries BEGIN SELECT RAISE(ABORT,'Test'); END");
    assert.throws(()=>a.confirm(receipt(r),initial.token));
    assert.deepEqual(b.get(inbox,message),r);
    assert.deepEqual(b.pending(inbox),[{id:message,digest:r.digest}]);
    db.exec('DROP TRIGGER stop_ack');
    assert.equal(b.confirm(receipt(r),initial.token),true);
    assert.deepEqual(a.pending(inbox),[]);
  } finally {db.close();}
});

test('Prozess endet nach Speicherung vor Quittung, zweiter Prozess übernimmt offene Nachricht genau einmal',async t=>{
  const {open,now,advance,filename,key}=fixture(t);
  // Eigener isolierter Kindprozess ohne Zugriff auf die Laufzeitkonfiguration.
  const worker=`
    const {openPickupStore}=require(${JSON.stringify(require.resolve('../src/modules/ebo/pickup-store'))});
    const {createPickup}=require(${JSON.stringify(require.resolve('../src/modules/ebo/pickup'))});
    const now=()=>100;
    const storage=openPickupStore({filename:process.env.FILE,userId:13,now});
    const data=JSON.parse(${JSON.stringify(JSON.stringify(makeRecord()))},(k,v)=>
      v?.type==='Buffer'?Buffer.from(v.data):v);
    const provider={
      list:mailbox=>({mailbox,items:[data],complete:true}),
      download:()=>data.original,
      decrypt:()=>({...data,verified:true,complete:true}),
      acknowledge:()=>process.exit(42)
    };
    createPickup({storage,provider,now,authorize:()=>true}).poll({mailbox:process.env.BOX,actor:13})
      .catch(()=>process.exit(9));
  `;
  const child=spawnSync(process.execPath,['-e',worker],{
    env:{ENCRYPTION_KEY:key,FILE:filename,BOX:inbox},timeout:8000,encoding:'utf8'
  });
  assert.equal(child.status,42,child.stderr);
  const storage=open();
  const saved=storage.get(inbox,message);
  assert.deepEqual(saved,makeRecord());
  let count=0;
  const provider={
    async list(mailbox){return {mailbox,complete:true,items:[]};},
    async download(){throw new Error('Zweiter Download');},
    async decrypt(){throw new Error('Zweite Entschlüsselung');},
    async acknowledge(value){
      assert.deepEqual(value,receipt(saved));
      count++;
      return {...value,confirmed:true};
    }
  };
  const poll=createPickup({now,provider,storage,authorize:({actor})=>actor===13}).poll;
  const request={mailbox:inbox,actor:13};
  assert.deepEqual(await poll(request),{state:'waiting'});
  advance(wait);
  assert.equal((await poll(request)).acknowledged,1);
  advance(wait);
  assert.equal((await poll(request)).acknowledged,0);
  assert.equal(count,1);
  assert.equal(open().get(inbox,message).acknowledged,true);
});
