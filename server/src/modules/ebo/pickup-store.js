'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomBytes,createHmac} = require('node:crypto');
const Database = require('better-sqlite3');
const {sealDocument,openDocument} = require('../../security/crypto');
const {DATABASE_PATH,configuredPath} = require('../../config/paths');
const {hash,safeId} = require('./exchange');
const {pollDue} = require('./safe-directory');

const APP_ID = 0x45424f31;
const namespace = 'ebo:pickup:v1';
const invalid = 'Der lokale Abrufspeicher ist nicht verfügbar oder konnte nicht geprüft werden.';
const parts = ['original','payload','evidence'];
function verify(ok) {
  if (!ok) throw new Error(invalid);
}

// Kein impliziter Standardpfad. Fremde Bestände werden vor SQLite-Öffnung
// anhand der Anwendungskennung im Dateikopf ausgesondert.
function prepareFile(filename) {
  verify(typeof filename === 'string' && path.isAbsolute(filename) && filename.endsWith('.sqlite3'));
  const directory = fs.realpathSync(path.dirname(filename));
  const file = path.join(directory,path.basename(filename));
  const main = configuredPath(process.env.DB_PATH,DATABASE_PATH);
  verify(file !== main && path.resolve(filename) !== main);
  const stat = fs.statSync(directory);
  verify(stat.isDirectory() && (stat.mode & 0o077) === 0 && stat.uid === process.getuid());
  try {
    fs.closeSync(fs.openSync(file,'wx',0o600));
    return {file,fresh:true};
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  const info = fs.lstatSync(file);
  verify(info.isFile() && info.nlink === 1 && info.uid === stat.uid && (info.mode & 0o077) === 0);
  const fd = fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
  try {
    const header = Buffer.alloc(4);
    verify(fs.readSync(fd,header,0,4,68) === 4 && header.readUInt32BE(0) === APP_ID);
  } finally { fs.closeSync(fd); }
  return {file,fresh:false};
}

function openPickupStore({filename,userId,now=Date.now}={}) {
  let db;
  try {
    verify(Number.isSafeInteger(userId) && userId > 0 && typeof now === 'function');
    verify(/^[a-f0-9]{64}$/i.test(process.env.ENCRYPTION_KEY ?? ''));
    const {file,fresh} = prepareFile(filename);
    db = new Database(file,{fileMustExist:true,timeout:3000});
    db.pragma('trusted_schema = OFF');
    db.pragma('temp_store = MEMORY');
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = EXTRA');
    if (fresh) {
      db.transaction(()=>{
        db.exec('PRAGMA application_id = '+APP_ID);
        db.exec('PRAGMA user_version = 1');
        db.exec(
          'CREATE TABLE vault(id INTEGER PRIMARY KEY CHECK(id=1), seed BLOB NOT NULL);'+
          'CREATE TABLE leases(box TEXT PRIMARY KEY, body BLOB NOT NULL) WITHOUT ROWID;'+
          'CREATE TABLE deliveries(box TEXT REFERENCES leases(box), ref TEXT, head BLOB NOT NULL,'+
          ' original BLOB NOT NULL, payload BLOB NOT NULL, evidence BLOB NOT NULL,'+
          ' PRIMARY KEY(box,ref)) WITHOUT ROWID;'
        );
        db.prepare('INSERT INTO vault VALUES(1,?)').run(sealDocument(randomBytes(32),namespace+':seed'));
      }).immediate();
    }
    verify(db.pragma('application_id',{simple:true}) === APP_ID && db.pragma('user_version',{simple:true}) === 1);
    const seedRow = db.prepare('SELECT seed FROM vault WHERE id=1');
    const seed = openDocument(seedRow.get().seed,namespace+':seed');
    verify(seed.length === 32);
    // Zufälliger Indexschlüssel je Datei. Keine lesbaren Kennungen in
    // SQLite-Indizes und keine dateiübergreifend vergleichbaren Indexwerte.
    function index(...key) {
      return createHmac('sha256',seed).update(JSON.stringify(key)).digest('hex');
    }
    function aad(...key) { return JSON.stringify([namespace,userId,...key]); }
    const seal = (value,binding)=>sealDocument(Buffer.from(JSON.stringify(value)),binding);
    const open = (bytes,binding)=>JSON.parse(openDocument(bytes,binding).toString('utf8'));
    const guard = fn=>(...args)=>{
      try {
        verify(db.open && openDocument(seedRow.get().seed,namespace+':seed').equals(seed));
        return fn(...args);
      } catch { throw new Error(invalid); }
    };
    const write = fn=>guard(db.transaction(fn).immediate);
    function address(mailbox) {
      verify(typeof mailbox === 'string' && mailbox && mailbox === safeId(mailbox).toLowerCase());
      return index('mailbox',mailbox);
    }
    function reference(box,id) {
      verify(typeof id === 'string' && id.length && id.length <= 1024);
      return index('message',box,id);
    }
    function lease(mailbox) {
      const box = address(mailbox);
      const row = db.prepare('SELECT body FROM leases WHERE box=?').get(box);
      if (!row) return null;
      const value = open(row.body,aad('lease',box));
      verify(value.mailbox === mailbox && typeof value.token === 'string' && value.token &&
        Number.isSafeInteger(value.at) && value.at >= 0);
      return {token:value.token,at:value.at};
    }
    function owns(mailbox,token) {
      const current = lease(mailbox);
      const time = now();
      return current && current.token === token && Number.isSafeInteger(time) &&
        time >= current.at && !pollDue(current.at,time);
    }
    const compareLease = write((mailbox,expected,next)=>{
      const box = address(mailbox);
      const old = lease(mailbox);
      if ((old?.token ?? null) !== expected || !pollDue(old?.at ?? null,next.at) ||
          old?.token === next.token) return false;
      const time = now();
      verify(Number.isSafeInteger(time) && time >= next.at && !pollDue(next.at,time) &&
        typeof next.token === 'string' && next.token);
      const bytes = seal({mailbox,token:next.token,at:next.at},aad('lease',box));
      db.prepare('INSERT INTO leases VALUES(?,?) ON CONFLICT(box) DO UPDATE SET body=excluded.body').run(box,bytes);
      return true;
    });

    function readHead(row,mailbox) {
      const head = open(row.head,aad('head',row.box,row.ref));
      verify(head.mailbox === mailbox && reference(row.box,head.id) === row.ref &&
        typeof head.acknowledged === 'boolean' && /^[a-f0-9]{64}$/.test(head.digest));
      return head;
    }
    function read(mailbox,id) {
      const box = address(mailbox);
      const ref = reference(box,id);
      if (!lease(mailbox)) return null;
      const row = db.prepare('SELECT * FROM deliveries WHERE box=? AND ref=?').get(box,ref);
      if (!row) return null;
      const result = readHead(row,mailbox);
      verify(result.id === id);
      for (const part of parts) {
        result[part] = openDocument(row[part],aad(part,box,ref,result.digest));
      }
      return result;
    }
    const pending = guard(mailbox=>{
      const box = address(mailbox);
      if (!lease(mailbox)) return [];
      const list = [];
      for (const row of db.prepare('SELECT box,ref,head FROM deliveries WHERE box=?').iterate(box)) {
        const {id,digest,acknowledged} = readHead(row,mailbox);
        if (!acknowledged) list.push({id,digest});
      }
      return list;
    });
    const save = write((record,token)=>{
      const {mailbox,id,digest} = record;
      if (!owns(mailbox,token)) return false;
      const box = address(mailbox);
      const ref = reference(box,id);
      verify(record.acknowledged === false && record.recipientId.toLowerCase() === mailbox &&
        /^[a-f0-9]{64}$/.test(digest) && record.original.length === record.size);
      const head = {...record};
      const columns = parts.map(part=>{
        const bytes = record[part];
        verify(Buffer.isBuffer(bytes) && bytes.length &&
          hash(bytes) === record[part === 'original' ? 'sha256' : part+'Hash']);
        delete head[part];
        return sealDocument(bytes,aad(part,box,ref,digest));
      });
      return db.prepare('INSERT INTO deliveries VALUES(?,?,?,?,?,?) ON CONFLICT(box,ref) DO NOTHING')
        .run(box,ref,seal(head,aad('head',box,ref)),...columns).changes === 1;
    });
    const confirm = write(({mailbox,id,key,sha256},token)=>{
      if (!owns(mailbox,token)) return false;
      const box = address(mailbox);
      const ref = reference(box,id);
      const row = db.prepare('SELECT box,ref,head FROM deliveries WHERE box=? AND ref=?').get(box,ref);
      if (!row) return false;
      const head = readHead(row,mailbox);
      if (head.id !== id || head.digest !== key || head.sha256 !== sha256) return false;
      if (head.acknowledged) return true;
      head.acknowledged = true;
      return db.prepare('UPDATE deliveries SET head=? WHERE box=? AND ref=?')
        .run(seal(head,aad('head',box,ref)),box,ref).changes === 1;
    });

    return Object.freeze({readLease:guard(lease),compareLease,pending,get:guard(read),save,confirm,
      close(){if (db.open) db.close();seed.fill(0);}});
  } catch {
    if (db?.open) db.close();
    throw new Error(invalid);
  }
}
module.exports = {openPickupStore};
