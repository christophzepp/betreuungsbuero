'use strict';
// Vollständige SQLite-Sicherung neben dem Laufzeitverzeichnis für Datenbanken.
// Die Verbindungsdaten und die Originale dürfen den Server nie im Klartext verlassen.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const {pipeline} = require('node:stream/promises');
const Database = require('better-sqlite3');
const {RUNTIME_ROOT} = require('../../config/paths');
const {fail} = require('./cleanup-plan');
const root = path.join(RUNTIME_ROOT,'calendar-cleanup');
const key = () => {
  const value = process.env.ENCRYPTION_KEY;
  if (!/^[a-f0-9]{64}$/i.test(value || '')) fail('Der Sicherungsschlüssel ist nicht eingerichtet.',503);
  return Buffer.from(value,'hex');
};
function folder(id) {
  if (!/^[\da-f-]{36}$/.test(id)) fail('Ungültiger Lauf.',400);
  return path.join(root,id);
}
async function digest(file) {
  const h = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}
async function backup(db,id,originals) {
  key();
  const dir = folder(id), file = path.join(dir,'database.gcm'), clear = path.join(dir,'source.sqlite3');
  await fsp.mkdir(root,{recursive:true,mode:0o700});
  await fsp.mkdir(dir,{mode:0o700});
  try {
    await db.backup(clear);
    const copy = new Database(clear,{readonly:true,fileMustExist:true});
    try {
      if (copy.pragma('quick_check',{simple:true})!=='ok') fail('Datenbankprüfung der Sicherung fehlgeschlagen.',503);
    } finally { copy.close(); }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm',key(),iv);
    cipher.setAAD(Buffer.from(id));
    await pipeline(fs.createReadStream(clear),cipher,fs.createWriteStream(file,{flags:'wx',mode:0o600}));
    const dat = await fsp.open(file,'r');
    try { await dat.sync(); } finally { await dat.close(); }
    const hash = await digest(file);
    const info = {version:1,id,sha256:hash,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),originals};
    const manifest = await fsp.open(path.join(dir,'manifest.json'),'wx',0o600);
    try { await manifest.writeFile(JSON.stringify(info));await manifest.sync(); } finally { await manifest.close(); }
    return {hash,manifest:await digest(path.join(dir,'manifest.json'))};
  } catch (error) {
    await fsp.rm(dir,{recursive:true,force:true});
    throw error;
  } finally {
    for (const suffix of ['','-wal','-shm','-journal']) await fsp.rm(clear+suffix,{force:true});
  }
}
async function verify(run) {
  const dir = folder(run.id);
  if (await digest(path.join(dir,'manifest.json'))!==run.manifest ||
      await digest(path.join(dir,'database.gcm'))!==run.backup) fail('Die Sicherung wurde verändert. Keine weiteren Änderungen.');
}
// Separater Wiederherstellungstest. Kein HTTP-Endpunkt und kein Überschreiben
// einer bestehenden Datenbank. Das Ziel muss ein neuer Dateiname sein.
async function restoreCopy(run, destination) {
  await verify(run);
  const dir = folder(run.id);
  const info = JSON.parse(await fsp.readFile(path.join(dir,'manifest.json'),'utf8'));
  const d = crypto.createDecipheriv('aes-256-gcm',key(), Buffer.from(info.iv,'hex'));
  d.setAAD(Buffer.from(run.id));
  d.setAuthTag(Buffer.from(info.tag,'hex'));
  const handle = await fsp.open(destination,'wx',0o600);
  try {
    await pipeline(fs.createReadStream(path.join(dir,'database.gcm')),d,handle.createWriteStream());
  } catch (error) {
    await fsp.rm(destination,{force:true});
    throw error;
  } finally { await handle.close(); }
}
module.exports = {backup, verify, restoreCopy};
