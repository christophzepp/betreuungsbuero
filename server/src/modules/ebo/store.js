'use strict';
const {randomUUID} = require('node:crypto');
const db = require('../../database');
const {sealDocument, openDocument} = require('../../security/crypto');
const {hasPermission} = require('../../middleware/authorization');
const {darfSehen,darfBearbeiten} = require('../cases/case-visibility');
const {check,hash,field} = require('./exchange');

const user = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND is_demo=0 AND allow_online=1');
const active = db.prepare('SELECT 1 FROM live_cases WHERE id=? AND archived=0');
const message = db.prepare('SELECT * FROM ebo_messages WHERE user_id=? AND id=?');
const attachment = db.prepare('SELECT payload FROM ebo_files WHERE message_id=? AND id=?');
const changes='Der Stand hat sich geändert. Bitte das Postfach erneut laden.';
const noAccess='Kein Zugriff auf dieses Postfach oder diese Akte.';

function actor(req) {
  const uid=Number(req.session.userId);
  check(req.get('X-Ebo-User')===String(uid),noAccess,403);
  return authorizedUser(uid);
}
function authorizedUser(uid) {
  const u=user.get(uid);
  const can=key=>hasPermission(u,'online',key);
  check(u && process.env.DEMO_PACKAGE_BUILD!=='1' && can('menuEmail'),noAccess,403);
  const session={userId:uid,isAdmin:!!u.is_admin,canViewAllCases:can('viewAllCases')};
  function permitted(caseId,edit=false) {
    if (!caseId) return true;
    return !!(can('viewCases') && active.get(caseId) && darfSehen(session,caseId) &&
      (!edit || (can('editCases') && darfBearbeiten(session,caseId))));
  }
  function caseCheck(id,edit=false) {
    const caseId=field(id);
    check(permitted(caseId,edit),noAccess,403);
    return caseId;
  }
  function rights(...keys) {check(keys.every(can),noAccess,403);}
  return {uid,can,caseCheck,permitted,rights};
}
function encode(data,key) {return sealDocument(Buffer.from(JSON.stringify(data)),key);}
function decode(row,key) {return JSON.parse(openDocument(row.payload,key).toString('utf8'));}
function profile(uid) {
  const r=db.prepare('SELECT * FROM ebo_profiles WHERE user_id=?').get(uid);
  if (!r) return {revision:'',from:'',fromSafeId:''};
  return {...decode(r,'ebo:profile:'+uid+':'+r.revision),revision:r.revision};
}
function setProfile(uid,body,next) {
  check(profile(uid).revision===body.revision,changes,409);
  const rev=randomUUID();
  db.prepare(`INSERT INTO ebo_profiles(user_id,revision,payload) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload`)
    .run(uid,rev,encode(next,'ebo:profile:'+uid+':'+rev));
  return profile(uid);
}
function key(r) {
  return JSON.stringify(['ebo:message',r.user_id,r.id,r.kind,r.case_id,r.revision,r.updated,r.dedup]);
}
function view(r) {
  return {...decode(r,key(r)),id:r.id,revision:r.revision,kind:r.kind,caseId:r.case_id,updated:r.updated};
}
function get(a,id,body) {
  const r=message.get(a.uid,id);
  check(r && a.permitted(r.case_id),'Die Nachricht ist nicht verfügbar.',404);
  if(body) check(body.revision===r.revision,changes,409);
  return view(r);
}
function list(a) {
  const rows=db.prepare('SELECT * FROM ebo_messages WHERE user_id=? ORDER BY updated DESC');
  const results=[];
  for(const row of rows.iterate(a.uid)) {
    if(!a.permitted(row.case_id)) continue;
    const {id,revision,kind,caseId,updated,subject,to,from,ownRef,otherRef,unread,eebRequested,files,importedAt,priority,confidentialReason,simulation}=view(row);
    results.push({id,revision,kind,caseId,updated,subject,to,from,ownRef,otherRef,unread,eebRequested,simulation,
      priority,confidential:!!confidentialReason,count:files.length,importedAt,receipts:files.filter(f=>f.receipt).length});
  }
  return results;
}
function existing(a,dedup,fingerprint) {
  const row=db.prepare('SELECT * FROM ebo_messages WHERE user_id=? AND dedup=?').get(a.uid,dedup);
  if (!row) return null;
  check(a.permitted(row.case_id),noAccess,403);
  const previous=view(row);
  check(previous.fingerprint===fingerprint,
    'Gleiche Nachrichtenkennung mit abweichenden Dateien. Das gespeicherte Original bleibt unverändert.',409);
  return previous;
}
function file(a,entry,fid) {
  const f=entry.files.find(it=>it.id===fid);
  check(f,'Anlage nicht gefunden.',404);
  const row=attachment.get(entry.id,f.id);
  const bytes=openDocument(row.payload,'ebo:file:'+a.uid+':'+entry.id+':'+f.id);
  check(hash(bytes)===f.sha256,'Anlage konnte nicht geprüft werden.',500);
  return {...f,bytes};
}
// Only draft saves can replace files. Incoming originals and prepared
// payloads are immutable. Receipt uploads are a separate append-only action.
function save(a,prior,fields,files,kind,caseId,dedup=null,copyFrom=null) {
  const id=prior?.id||randomUUID();
  const r={id,user_id:a.uid,case_id:caseId,kind,revision:randomUUID(),updated:new Date().toISOString(),dedup};
  if(prior) {
    get(a,id,prior);
    if(prior.kind==='prepared')check(!db.prepare(
      "SELECT 1 FROM ebo_jobs WHERE user_id=? AND message_id=? AND state IN ('queued','retry','working')"
    ).get(a.uid,id),'Laufender Testauftrag. Änderungen erst nach Abschluss oder Abbruch möglich.',409);
    r.dedup=message.get(a.uid,id).dedup;
  }
  const known=new Map(prior?.files.map(f=>[f.id,f]));
  const descriptors=files.map(f=>{
    const descriptor=copyFrom?{id:randomUUID(),name:f.name,size:f.size,sha256:f.sha256,original:false,receipt:false}:f.id ? known.get(f.id) : {
      id:randomUUID(),name:f.name,size:f.bytes.length,sha256:hash(f.bytes),original:!!f.original,receipt:!!f.receipt
    };
    return kind==='draft'?{...descriptor,name:f.name,sourceName:f.sourceName}:descriptor;
  });
  const payload=encode({...fields,files:descriptors},key(r));
  if(prior) {
    db.prepare(`UPDATE ebo_messages SET kind=@kind,case_id=@case_id,updated=@updated,
      revision=@revision,payload=@payload WHERE id=@id AND user_id=@user_id`).run({...r,payload});
    for(const f of prior.files) if(!descriptors.some(d=>d.id===f.id)) {
      check(prior.kind==='draft','Originale dürfen nicht entfernt werden.',409);
      db.prepare('DELETE FROM ebo_files WHERE message_id=? AND id=?').run(id,f.id);
    }
  } else {
    db.prepare(`INSERT INTO ebo_messages(id,user_id,case_id,kind,revision,updated,dedup,payload)
      VALUES(@id,@user_id,@case_id,@kind,@revision,@updated,@dedup,@payload)`).run({...r,payload});
  }
  files.forEach((f,i)=>{
    if (f.id && !copyFrom) return;
    const fid=descriptors[i].id;
    const bytes=copyFrom?file(a,copyFrom,f.id).bytes:f.bytes;
    db.prepare('INSERT INTO ebo_files(id,message_id,payload) VALUES(?,?,?)')
      .run(fid,id,sealDocument(bytes,'ebo:file:'+a.uid+':'+id+':'+fid));
  });
  return get(a,id);
}
function removeDraft(a,e) {
  check(e.kind==='draft','Nur Entwürfe können verworfen werden.',409);
  db.prepare("DELETE FROM ebo_messages WHERE user_id=? AND id=? AND kind='draft'").run(a.uid,e.id);
}
module.exports={actor,authorizedUser,profile,setProfile,list,get,existing,file,save,removeDraft,changes,key};
