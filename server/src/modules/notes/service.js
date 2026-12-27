'use strict';

const {createHash, randomUUID} = require('node:crypto');
const secrets = require('../../security/crypto');
const db = require('../../database');
const {hasPermission} = require('../../middleware/authorization');
const {logAction} = require('../../middleware/audit');
const barrier = require('../../middleware/application-write-barrier');
const settings = require('../settings/user-settings');
const {darfBearbeiten} = require('../cases/case-visibility');
const providers = require('../../integrations/notes');
const {validMarkup, literal} = require('./markdown');

const names = ['nextcloud','joplin'];
const safe = {
  INVALID_CONFIG:'Bitte Adresse, Zugang und privates Ziel prüfen.',
  INVALID_NOTE:'Die Notiz muss reiner Markdown-Text ohne Medien oder lokale Dateilinks und höchstens 1 MiB groß sein.',
  EXTERNAL_NOTE:'Diese Notiz ist im gewählten privaten Ordner nicht mehr verfügbar. Bitte die Liste neu laden.',
  NO_FOLDER:'Bitte zuerst ein privates Notizbuch oder eine Kategorie für diesen Fall auswählen.',
  USED_FOLDER:'Dieser Ordner ist bereits einem anderen Fall zugeordnet. Bitte einen eigenen Ordner wählen.',
  SHARED_DEFAULT:'Andere Fälle sichern bereits in diesen Standardordner. Bitte einen eigenen Ordner wählen.',
  UNAUTHORIZED:'Der Notizdienst hat den Zugriff abgelehnt. Bitte den Zugang prüfen.',
  CONNECTION:'Notizdienst nicht erreichbar. Adresse, Zertifikat und Netzwerkfreigabe prüfen.',
  BAD_RESPONSE:'Der Notizdienst hat keine vollständige Antwort geliefert.',
  CONFLICT:'Die externe Kopie wurde verändert oder entfernt. Bitte beide Stände vergleichen.',
  UNCERTAIN:'Der Schreibvorgang ist unbestätigt. Bitte den Stand beim Anbieter prüfen.',
  REVIEW:'Eine andere Person hat den Eintrag geändert. Die automatische Sicherung pausiert.',
  STALE:'Einstellungen oder Notiz wurden geändert. Bitte neu öffnen und prüfen.',
  ACCESS:'Derzeit fehlen die erforderlichen Rechte für diese Notizsicherung.',
  BUSY:'Die Sicherung läuft bereits. Bitte kurz warten.',
  FAILED:'Die Notizsicherung konnte nicht abgeschlossen werden.'
};
function fail(code, status=400) { throw Object.assign(new Error(safe[code]), {code, status}); }
function errorCode(error) { return Object.hasOwn(safe,error?.code) ? error.code : 'FAILED'; }
function area(name) {
  if (!names.includes(name)) fail('INVALID_CONFIG');
  return 'notes.'+name;
}
const userRow = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND is_demo=0 AND allow_online=1');
const caseRow = db.prepare('SELECT id FROM live_cases WHERE id=? AND archived=0');
const entryRow = db.prepare(`SELECT d.data_json, d.case_id FROM live_case_doku_entries d
 JOIN live_cases c ON c.id=d.case_id WHERE d.id=? AND c.archived=0`);
const getLink = db.prepare('SELECT * FROM note_backup_links WHERE user_id=? AND entry_id=? AND provider=?');
const getFolder = db.prepare('SELECT * FROM note_case_folders WHERE user_id=? AND case_id=? AND provider=?');
const folderLinks = 'FROM note_backup_links WHERE user_id=? AND provider=? AND entry_id IN (SELECT id FROM case_doku_entries WHERE case_id=?)';
const linkCount = db.prepare('SELECT COUNT(*) AS n '+folderLinks);
const clearLinks = db.prepare('DELETE '+folderLinks);
const otherMapping = db.prepare(`SELECT 1 FROM note_case_folders
  WHERE user_id=? AND provider=? AND folder_key=? AND case_id<>?`);
const otherDefaultLink = db.prepare(`SELECT 1 FROM note_backup_links l JOIN case_doku_entries e ON e.id=l.entry_id
  LEFT JOIN note_case_folders f ON f.case_id=e.case_id AND f.provider=l.provider AND f.user_id=l.user_id
  WHERE l.user_id=? AND l.provider=? AND e.case_id<>? AND f.folder_key IS NULL LIMIT 1`);
const locks = new Set();
const providerKey = (uid, name) => uid+'/'+name;
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
function access(uid) {
  const account = userRow.get(uid);
  if (!account || process.env.DEMO_PACKAGE_BUILD==='1' ||
      !['viewCases','editCases','manageCredentials'].every(k => hasPermission(account,'online',k))) fail('ACCESS',403);
  return account;
}
function source(uid,id) {
  const actor = access(uid);
  const row = typeof id==='string' && entryRow.get(id);
  if (!row || !darfBearbeiten({userId:uid,isAdmin:!!actor.is_admin},row.case_id)) fail('ACCESS',403);
  const e = JSON.parse(row.data_json);
  if (typeof e.freeDetail!=='string' || !e.freeDetail.trim() || Buffer.byteLength(e.freeDetail)>1048576) fail('INVALID_NOTE');
  // Keine Rohnotizen, Namen aus Stammdaten, Aktenzeichen, Anhänge oder Kontaktfelder ergänzen.
  const day = String(e.date||'');
  const title = 'Aktennotiz'+(/^\d{2}\.\d{2}\.\d{4}$|^\d{4}-\d{2}-\d{2}$/.test(day) ? ' '+day : '');
  const markdown = validMarkup(e,'freeDetail') ?? literal(e.freeDetail);
  if (Buffer.byteLength(markdown)>1048576) fail('INVALID_NOTE');
  return {title,markdown,revision:hash([row.case_id,id,title,markdown]),caseId:row.case_id,actor};
}
function load(uid,name) {
  const key = area(name);
  if (!settings.hasOverride(uid,key)) return null;
  const data = settings.getOverrideRaw(uid,key);
  if (!data?.revision || !data.destination || data.cfg?.provider!==name) fail('INVALID_CONFIG',409);
  return data;
}
function brief(record) {
  if (!record) return {revision:'',configured:false};
  const {revision,cfg,folderTitle}=record;
  return {configured:true,revision,url:cfg.url,username:cfg.username,folderId:cfg.folderId,folderTitle};
}
function connections(uid) {
  access(uid);
  return Object.fromEntries(names.map(name=>[name,brief(load(uid,name))]));
}
function clearTargets(uid,name) {
  db.prepare('DELETE FROM note_backup_links WHERE user_id=? AND provider=?').run(uid,name);
  db.prepare('DELETE FROM note_case_folders WHERE user_id=? AND provider=?').run(uid,name);
}
function checkRevision(uid,name,revision) {
  access(uid);
  const old=load(uid,name);
  if ((old?.revision||'')!==revision) fail('STALE',409);
  return old;
}
function proposed(uid,name,body) {
  const old=checkRevision(uid,name,body.revision);
  const field=name==='joplin'?'token':'password';
  const cfg=providers.validateConfig({provider:name,url:body.url,username:body.username,
    folderId:body.folderId,[field]:body.secret||old?.cfg[field]});
  // Nie das gespeicherte Geheimnis an eine geänderte Adresse oder Identität senden.
  if (!body.secret && (cfg.url!==old?.cfg.url || cfg.username!==old?.cfg.username)) fail('INVALID_CONFIG');
  return cfg;
}
async function configure(uid,name,body,operation) {
  const cfg=proposed(uid,name,body);
  let folderTitle;
  if (name==='joplin') {
    const folders=await providers.listFolders(cfg);
    checkRevision(uid,name,body.revision);
    if (operation==='folders') return {folders};
    const selected=folders.find(f=>f.id===cfg.folderId) || (!cfg.folderId && folders.length===1 && folders[0]);
    if (!selected) fail('INVALID_CONFIG');
    cfg.folderId=selected.id;
    folderTitle=selected.title;
  } else {
    if (operation==='folders') fail('INVALID_CONFIG');
    await providers.testConnection(cfg);
  }
  if (operation==='test') return {ok:true};
  const previous=checkRevision(uid,name,body.revision);
  if (locks.has(providerKey(uid,name))) fail('BUSY',409);
  const same=previous && previous.cfg.url===cfg.url && previous.cfg.username===cfg.username && previous.cfg.folderId===cfg.folderId;
  // Nur eine bestätigte Erneuerung am selben Ziel behält Automatik und Quittungen.
  if (previous && !same && body.replace!==true) fail('STALE',409);
  const record={cfg,folderTitle,revision:randomUUID(),destination:same?previous.destination:randomUUID()};
  db.transaction(()=>{
    if (!same) clearTargets(uid,name);
    settings.setOverride(uid,area(name),record);
  }).immediate();
  return brief(record);
}
function disconnect(uid,name,revision) {
  checkRevision(uid,name,revision);
  if (locks.has(providerKey(uid,name))) fail('BUSY',409);
  db.transaction(()=>{
    settings.clearOverride(uid,area(name));
    clearTargets(uid,name);
  }).immediate();
  return {ok:true};
}

// Eine bestätigte Fallwahl erhält eine eigene Zielkennung. Auch beim Lösen
// wechselt die Kennung, damit frühere offene Vorschauen nicht wieder gültig werden.
function folderKey(account,id=account.cfg.folderId||providers.defaultCategory) {
  return hash([account.destination,id.normalize('NFC').toLowerCase()]);
}
function target(uid,caseId,name) {
  const account=load(uid,name);
  if (!account) return null;
  const row=getFolder.get(uid,caseId,name);
  if (!row || row.folder_encrypted===null) {
    // Nach einer Teilwiederherstellung der Zugangsdaten darf eine frühere
    // Standardfreigabe niemals auf ein anderes Konto übergehen.
    const fallback=row?{...account,destination:hash([account.destination,row.destination]),
      revision:hash([account.revision,row.destination])}:account;
    if (otherMapping.get(uid,name,folderKey(account),caseId)) return {...fallback,blocked:true};
    return fallback;
  }
  const destination=row.destination;
  const revision=hash([account.revision,destination]);
  const folder=JSON.parse(secrets.decryptStrict(row.folder_encrypted));
  if (folder.uid!==uid || folder.caseId!==caseId || folder.name!==name || folder.account!==account.destination ||
      folder.destination!==destination || !folder.id || !folder.title ||
      row.folder_key!==folderKey(account,folder.id)) fail('STALE',409);
  const cfg={...account.cfg,[name==='joplin'?'folderId':'category']:folder.id};
  return {cfg,destination,revision,folderId:folder.id,folderTitle:folder.title,mapped:true};
}
function caseStatus(uid,caseId,name) {
  const actor=access(uid);
  if (!caseId || !caseRow.get(caseId) || !darfBearbeiten({userId:uid,isAdmin:!!actor.is_admin},caseId)) fail('ACCESS',403);
  const record=target(uid,caseId,name);
  const count=linkCount.get(uid,name,caseId).n;
  return {
    configured:!!record, mapped:!!record?.mapped, blocked:!!record?.blocked, linkCount:count,
    folderId:record?.folderId||'',
    folderTitle:record?.folderTitle||(record && name==='nextcloud'?providers.defaultCategory:''),
    revision:record?hash([uid,caseId,name,record.revision,count]):''
  };
}
function checkCase(uid,caseId,name,revision) {
  const status=caseStatus(uid,caseId,name);
  if (!status.configured || status.revision!==revision) fail('STALE',409);
  return status;
}
function logFolder(req,caseId,name,action) {
  logAction(req,'notes.'+action,'case',caseId,{provider:name},
    {caseId,kategorie:'Falldokumentation',zweck:action==='preview'?'Notizvorschau':'Notizbuchzuordnung',kanal:'API'});
}
async function setFolder(uid,caseId,name,body,req) {
  const before=checkCase(uid,caseId,name,body.revision);
  if (body.confirm!==true || typeof body.folderId!=='string') fail('INVALID_CONFIG');
  if (!body.folderId && !before.mapped) return before;
  const account=load(uid,name);
  const folder=body.folderId ? await providers.caseFolders(account.cfg,body.folderId) : null;
  return db.transaction(()=>{
    checkCase(uid,caseId,name,body.revision);
    if (locks.has(providerKey(uid,name))) fail('BUSY',409);
    const same=folder && before.mapped && before.folderId===folder.id;
    if (same && before.folderTitle===folder.title) return before;
    const destination=same?getFolder.get(uid,caseId,name).destination:randomUUID();
    const key=folder && folderKey(account,folder.id);
    if (key && otherMapping.get(uid,name,key,caseId)) fail('USED_FOLDER',409);
    if (key===folderKey(account) && otherDefaultLink.get(uid,name,caseId)) fail('SHARED_DEFAULT',409);
    const encrypted=folder && secrets.encrypt(JSON.stringify({
      uid,caseId,name,destination,account:account.destination,id:folder.id,title:folder.title
    }));
    // Ein Zielwechsel braucht eine neue Freigabe je Notiz. Keine Änderung der
    // externen Kopien oder der Freigaben anderer Benutzer, Dienste oder Fälle.
    if (!same) clearLinks.run(uid,name,caseId);
    db.prepare(`INSERT INTO note_case_folders(user_id,case_id,provider,destination,folder_key,folder_encrypted)
      VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,case_id,provider) DO UPDATE SET destination=excluded.destination,
      folder_key=excluded.folder_key,folder_encrypted=excluded.folder_encrypted`)
      .run(uid,caseId,name,destination,key,encrypted);
    logFolder(req,caseId,name,folder?'assign':'unassign');
    return caseStatus(uid,caseId,name);
  }).immediate();
}
async function browse(uid,caseId,name,body,action,req) {
  const status=checkCase(uid,caseId,name,body.revision);
  const record=target(uid,caseId,name);
  let result;
  if (action==='folders') {
    result={folders:await providers.caseFolders(record.cfg)};
  } else {
    if (!status.mapped) fail('NO_FOLDER',409);
    if (action==='notes') result={notes:await providers.listNotes(record.cfg)};
    else if (action==='preview') {
      const accountDestination=load(uid,name).destination;
      const note=await providers.previewNote(record.cfg,body.id);
      const sourceKey=hash([accountDestination,note.id]);
      result={...note,sourceKey,sourceRevision:hash([sourceKey,note.title,note.markdown])};
    } else fail('INVALID_CONFIG');
  }
  checkCase(uid,caseId,name,body.revision);
  logFolder(req,caseId,name,action);
  return result;
}

function recoveryRevision(link) {
  return link?.receipt && ['CONFLICT','UNCERTAIN'].includes(link.error_code)
    ? hash([link.binding,link.receipt,link.error_code,link.last_ok,link.attempts]) : null;
}
function unlink(uid,id,name,body) {
  if (locks.has(providerKey(uid,name))) fail('BUSY',409);
  const note=source(uid,id);
  const record=target(uid,note.caseId,name);
  const link=getLink.get(uid,id,name);
  if (!record || record.revision!==body.destinationRevision || record.destination!==link?.destination || !body.linkRevision ||
      body.linkRevision!==recoveryRevision(link) || note.revision!==body.revision || body.confirm!==true) fail('STALE',409);
  db.prepare('DELETE FROM note_backup_links WHERE binding=?').run(link.binding);
  return {ok:true};
}
function preview(uid,id) {
  const {title,markdown,revision,caseId}=source(uid,id);
  const destinations={};
  for (const name of names) {
    const record=target(uid,caseId,name);
    destinations[name]=brief(record);
    const link=getLink.get(uid,id,name);
    if (record?.blocked) {
      Object.assign(destinations[name],{blocked:true,message:safe.USED_FOLDER});
    } else if (link && link.destination===record?.destination) {
      Object.assign(destinations[name],{automatic:!!link.auto,lastOk:link.last_ok,
        message:safe[link.error_code]||'',queued:link.due!=null,linkRevision:recoveryRevision(link)});
    }
  }
  return {title,markdown,revision,destinations};
}
function pause(uid,id,name,revision) {
  const {caseId}=source(uid,id);
  if (target(uid,caseId,name)?.revision!==revision) fail('STALE',409);
  if (locks.has(providerKey(uid,name))) fail('BUSY',409);
  db.prepare('UPDATE note_backup_links SET auto=0,due=NULL WHERE user_id=? AND entry_id=? AND provider=?').run(uid,id,name);
  return {ok:true};
}
const due = db.prepare(`SELECT * FROM note_backup_links WHERE auto=1 AND due<=unixepoch() ORDER BY due LIMIT 20`);
const updateFailure = db.prepare(`UPDATE note_backup_links SET error_code=?,attempts=attempts+1,
  auto=CASE WHEN ? THEN auto ELSE 0 END,due=CASE WHEN auto=1 AND ? THEN unixepoch()+? END WHERE binding=?`);
async function send(uid,id,name,body,job=null,request=null) {
  const key=providerKey(uid,name);
  if (locks.has(key)) fail('BUSY',409);
  locks.add(key);
  let link;
  try {
    if (job) {
      link=getLink.get(uid,id,name);
      if (!link?.auto || link.binding!==job.binding || link.due==null || link.due>Date.now()/1000) return;
    }
    const note=source(uid,id);
    const record=target(uid,note.caseId,name);
    if (record?.blocked) fail('USED_FOLDER',409);
    if (!record || (job ? record.destination!==link.destination :
        record.revision!==body.destinationRevision || note.revision!==body.revision ||
        body.confirm!==true || typeof body.automatic!=='boolean')) fail('STALE',409);
    if (!job) {
      db.prepare(`INSERT INTO note_backup_links(user_id,entry_id,provider,destination,binding,auto)
        VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,entry_id,provider) DO UPDATE SET
          auto=excluded.auto,attempts=0,due=NULL,error_code=NULL WHERE note_backup_links.destination=excluded.destination`)
        .run(uid,id,name,record.destination,randomUUID(),Number(body.automatic));
      link=getLink.get(uid,id,name);
      if (link.destination!==record.destination) fail('STALE',409);
    }
    const guard=()=>{
      const current=getLink.get(uid,id,name);
      const latest=source(uid,id);
      const currentTarget=target(uid,note.caseId,name);
      if (current?.binding!==link.binding || current.auto!==link.auto || latest.revision!==note.revision || job && !current.auto
          || currentTarget?.blocked || currentTarget?.revision!==record.revision) fail('STALE',409);
    };
    const previous=link.receipt?JSON.parse(link.receipt):null;
    const receipt=await providers.backupNote(record.cfg,{key:link.binding,title:note.title,markdown:note.markdown},previous,{
      beforeWrite(){
        guard();
        if (!previous && !db.prepare('UPDATE note_backup_links SET receipt=? WHERE binding=? AND receipt IS NULL')
          .run('{"pending":true}',link.binding).changes) fail('UNCERTAIN',409);
      }
    });
    if (!receipt?.remoteId || !receipt.revision || !receipt.digest) fail('UNCERTAIN',409);
    const time=new Date().toISOString();
    db.prepare('UPDATE note_backup_links SET receipt=?,last_ok=? WHERE binding=?')
      .run(JSON.stringify(receipt),time,link.binding);
    logAction(request||{session:{userId:uid,displayName:note.actor.display_name||note.actor.username}},
      'notes.backup','case',note.caseId,{provider:name,automatic:!!job},
      {caseId:note.caseId,kategorie:'Falldokumentation',zweck:'Notizsicherung',empfaenger:name,kanal:'API'});
    guard();
    db.prepare('UPDATE note_backup_links SET attempts=0,due=NULL,error_code=NULL WHERE binding=?').run(link.binding);
    return {ok:true,lastOk:time};
  } catch(error) {
    if (link) {
      const code=errorCode(error);
      const retry=code==='CONNECTION' && link.attempts<5;
      const current=getLink.get(uid,id,name);
      if (current?.error_code!=='REVIEW' && !(code==='STALE' && current?.auto && current.due!==link.due)) {
        updateFailure.run(code,+retry,+retry,Math.min(3600,60*2**link.attempts),link.binding);
      }
    }
    throw error;
  } finally { locks.delete(key); }
}
async function tick() {
  for (const link of due.all()) {
    await barrier.withWrite('note-backup',async()=>{
      try { await send(link.user_id,link.entry_id,link.provider,null,link); }
      catch { /* Fehler und Wiederholungszeitpunkt stehen beim jeweiligen Eintrag. */ }
    });
  }
}
let timer,running=false;
function start() {
  if (timer || process.env.DEMO_PACKAGE_BUILD==='1') return;
  timer=setInterval(async()=>{
    if (running) return;
    running=true;
    try { await tick(); } catch { console.warn('Notizsicherung ist momentan nicht verfügbar.'); }
    finally { running=false; }
  },30000);
  timer.unref();
}
module.exports={configure,connections,disconnect,caseStatus,setFolder,browse,preview,send,pause,unlink,start,tick,errorCode,safe};
