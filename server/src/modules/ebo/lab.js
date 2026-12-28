'use strict';
// Lokaler Testlauf. Kein Sendekanal und keine Fremdpostfächer.
const {randomUUID}=require('node:crypto');
const db=require('../../database');
const {sealDocument,openDocument}=require('../../security/crypto');
const barrier=require('../../middleware/application-write-barrier');
const store=require('./store');
const control=require('./control');
const client=require('./lab-client');
const {validate}=require('./handover');
const {parseXJustiz}=require('./xjustiz');
const {check,hash}=require('./exchange');
const {acquire,cost}=require('./capacity');

const RETRY=[60_000,300_000,900_000];
const enabled=()=>check(client.enabled(),'Testbetrieb ist ausgeschaltet.',409);
const actor=uid=>store.authorizedUser(uid);
const atomic=fn=>db.transaction(fn).immediate();
const revisionCheck=(a,b)=>check(a===b,store.changes,409);
const aad=r=>JSON.stringify(['ebo:lab',r.user_id,r.message_id,r.state,r.due,r.revision]);
function read(row) {
  if(!row)return null;
  const job=JSON.parse(openDocument(row.payload,aad(row)).toString());
  check(Array.isArray(job?.history)&&job.history.at(-1)?.state===row.state&&
    Number.isSafeInteger(job.attempts)&&job.attempts>=0&&job.attempts<=RETRY.length+1&&
    Number.isSafeInteger(row.due)&&row.due>=0&&
    (row.state!=='queued'||job.attempts===0)&&
    (row.state!=='retry'||job.attempts>0&&job.attempts<=RETRY.length)&&
    (row.state!=='working'||job.attempts>0)&&
    Boolean(job.proof)===['ready','collected'].includes(row.state)&&
    Boolean(job.inboxId)===(row.state==='collected'),'Testauftrag nicht prüfbar.',409);
  return {...job,id:row.message_id,uid:row.user_id,state:row.state,due:row.due,revision:row.revision};
}
// Nur beim Durchlaufen mehrerer Aufträge isolieren. Direkte Zugriffe müssen
// fehlschlagen, damit defekte Datensätze nie als neue Aufträge behandelt werden.
function readable(row) {
  try {return read(row);} catch {return null;}
}
function get(uid,id) {
  return read(db.prepare('SELECT * FROM ebo_jobs WHERE user_id=? AND message_id=?').get(uid,id));
}
function change(job,state,now,reason='',due=0) {
  const {uid,id,revision,state:before,due:oldDue,...value}=job;
  revisionCheck(get(uid,id)?.revision,revision);
  value.history=[...value.history||[],{at:now,state,reason}].slice(-60);
  const r={user_id:uid,message_id:id,state,due,revision:randomUUID()};
  const payload=sealDocument(Buffer.from(JSON.stringify(value)),aad(r));
  const result=db.prepare(`INSERT INTO ebo_jobs(user_id,message_id,state,due,revision,payload)
    VALUES(@user_id,@message_id,@state,@due,@revision,@payload)
    ON CONFLICT(message_id) DO UPDATE SET state=@state,due=@due,revision=@revision,payload=@payload
    WHERE user_id=@user_id`).run({...r,payload});
  check(result.changes===1,store.changes,409);
  return read({...r,payload});
}
function summary(job) {
  if(!job)return null;
  const {id,state,due,revision,attempts,history,inboxId,proof}=job;
  return {id,state,due,revision,attempts,history,inboxId,simulation:true,sent:false,
    ...(proof&&{messageId:proof.messageId,creation:proof.creation,reception:proof.reception})};
}
function list(a) {
  const rows=db.prepare(`SELECT j.* FROM ebo_jobs j JOIN ebo_messages m ON m.id=j.message_id
    AND m.user_id=j.user_id WHERE j.user_id=? ORDER BY m.updated DESC`);
  const result=[];
  for(const row of rows.iterate(a.uid)){
    try{store.get(a,row.message_id);}catch(e){if(e.status===404)continue;throw e;}
    const job=readable(row);
    result.push(job?summary(job):{id:row.message_id,state:'blocked',history:[],simulation:true,sent:false});
  }
  return result;
}
function authorize(uid,job){
  const a=actor(uid);
  a.rights('sendMail');
  const e=store.get(a,job.id,{revision:job.messageRevision});
  a.caseCheck(e.caseId,true);
  revisionCheck(store.profile(uid).revision,job.profileRevision);
  return {a,e};
}
function precheck(job){
  const {uid,id,messageRevision:revision,profileRevision}=job;
  validate(()=>actor(uid),{id,revision,profileRevision},client.directory());
}
function queue(a,id,body,now=Date.now()) {
  enabled();
  const old=get(a.uid,id);
  check(body.confirmTest===true,'Bitte die ausschließliche Verwendung von Testdaten bestätigen.');
  if(old) {
    revisionCheck(old.revision,body.jobRevision);
    check(['error','retry','cancelled','uncertain'].includes(old.state),'Dieser Testauftrag wurde bereits übernommen.',409);
  }
  const job={...old,id,uid:a.uid,attempts:0,messageRevision:body.revision,profileRevision:body.profileRevision};
  const {e}=authorize(a.uid,job);
  const release=acquire(cost(e));
  try {precheck(job);}finally{release();}
  return summary(change(job,'queued',now,'',now));
}
function cancel(a,id,body,now=Date.now()){
  const entry=store.get(a,id,body);
  a.rights('sendMail');a.caseCheck(entry.caseId,true);
  const job=get(a.uid,id);
  check(job&&job.revision===body.jobRevision&&['queued','retry'].includes(job.state),store.changes,409);
  return summary(change(job,'cancelled',now));
}
// Ein beschädigter Eintrag bleibt zur Prüfung erhalten. Die nächste intakte
// Nachricht darf aus derselben oder einer anderen berechtigten Warteschlange kommen.
function firstDue(now,working) {
  const states=working?"j.state='working'":"j.state IN ('queued','retry')";
  const rows=db.prepare(`SELECT j.* FROM ebo_jobs j JOIN ebo_messages m
    ON m.id=j.message_id AND m.user_id=j.user_id AND m.kind='prepared'
    WHERE ${states} AND j.due<=? ORDER BY j.due,j.message_id`);
  for(const row of rows.iterate(now)) {
    const job=readable(row);
    if(job)return job;
  }
  return null;
}
function claim(now) {
  return atomic(()=>{
    // Nach Abbruch ist der Ausgang unklar. Nie blind erneut anstoßen.
    const stale=firstDue(now,true);
    if(stale)change(stale,'uncertain',now,'Vorgang unterbrochen. Vor Wiederholung prüfen.');
    const job=firstDue(now,false);
    if(!job)return null;
    job.attempts++;
    return change(job,'working',now,'',now+360_000);
  });
}
async function sendNext(now=Date.now()) {
  enabled();
  const job=claim(now);
  if(!job)return;
  let release,received=false;
  try {
    const {e}=authorize(job.uid,job);
    release=acquire(cost(e));
    precheck(job);
    const proof=await client.run(e,f=>{
      const a=actor(job.uid);a.rights('sendMail');a.caseCheck(e.caseId,true);
      return store.file(a,e,f.id);
    });
    received=true;
    client.verify(e,proof);
    atomic(()=>{
      authorize(job.uid,job);
      const completed=Math.max(now,Date.now());
      if(completed>=job.due)return change(job,'uncertain',completed,'Zeitfenster abgelaufen. Vor Wiederholung prüfen.');
      change({...job,proof},'ready',completed);
    });
  } catch(err) {
    atomic(()=>{
      if(get(job.uid,job.id)?.revision!==job.revision)return;
      const completed=Math.max(now,Date.now());
      if(completed>=job.due||received||err.uncertain)return change(job,'uncertain',completed,'Ergebnis nicht eindeutig. Vor Wiederholung prüfen.');
      const delay=(err.temporary||err.status===429)&&RETRY[job.attempts-1];
      change(job,delay?'retry':'error',completed,delay?'Testdienst belegt oder nicht erreichbar.':
        'Testauftrag gestoppt. Berechtigung, Paket, Testverzeichnis und Dienst prüfen.',delay?completed+delay:0);
    });
  } finally {release?.();}
}
function retrieve(uid,job,now){
  const a=actor(uid);
  const e=store.get(a,job.id);
  a.caseCheck(e.caseId,true);
  check(e.kind==='prepared','Unerwarteter Ausgang.',409);
  client.verify(e,job.proof);
  const release=acquire(cost(e));
  try{
    const files=e.files.filter(f=>!f.receipt);
    const xml=files.find(f=>f.name==='xjustiz_nachricht.xml');
    const meta=parseXJustiz(store.file(a,e,xml.id).bytes);
    revisionCheck(meta.messageId,e.messageId);
    const fingerprint=hash(JSON.stringify(files.map(f=>[f.name,f.sha256])));
    const dedup=hash('lab-inbox:'+e.id);
    let received=store.existing(a,dedup,fingerprint);
    if(!received) {
      const fields={...meta,orderedNames:meta.files,fingerprint,unread:true,labSourceId:e.id,simulation:true,
        subject:meta.subject||e.subject,importedAt:new Date(now).toISOString()};
      // Ein Prüfexemplar der eigenen Nachricht. Es bleibt an dieselbe Akte gebunden.
      received=store.save(a,null,fields,files,'inbox',e.caseId,dedup,e);
    }
    check(received.labSourceId===e.id && received.files.length===files.length,'Testeingang unvollständig.',409);
    for(const [i,f] of received.files.entries()) {
      check(files[i].name===f.name&&files[i].sha256===f.sha256,'Testeingang abweichend.',409);
      store.file(a,received,f.id);
    }
    change({...job,inboxId:received.id},'collected',now);
  } finally {release();}
}
function poll(uid,manual=false,now=Date.now()) {
  enabled();
  const reserved=atomic(()=>{
    actor(uid);
    const row=control.get(uid);
    if(!manual&&!row.auto)return false;
    const interval=(manual?15:row.minutes)*60000;
    if(row.last!==null && (now-row.last<interval))return false;
    control.save(uid,{...row,last:now,lastState:'running'});
    return true;
  });
  if(!reserved)return {waiting:true,count:0};
  let count=0,errors=0;
  try {
    const ids=db.prepare("SELECT j.message_id FROM ebo_jobs j JOIN ebo_messages m ON m.id=j.message_id "+
      "AND m.user_id=j.user_id AND m.kind='prepared' WHERE j.user_id=? AND j.state='ready'").all(uid);
    for(const {message_id:id} of ids) {
      try {
        const collected=atomic(()=>{
          const job=get(uid,id);
          if(job?.state!=='ready')return false;
          retrieve(uid,job,now);
          return true;
        });
        if(collected)count++;
      } catch {errors++;}
    }
  } finally {
    atomic(()=>{
      const latest=control.get(uid);
      if(latest.last===now)control.save(uid,{...latest,lastState:errors?'error':'complete',lastCount:count});
    });
  }
  return {count,errors,waiting:false};
}
let running=false,timer;
async function tick() {
  if(!client.enabled()||running)return;
  running=true;
  try{
    await barrier.withWrite('ebo-lab',async()=>{
      await sendNext();
      for(const row of db.prepare('SELECT user_id FROM ebo_control').all()){
        try{poll(row.user_id);}catch{console.warn('[eBO] Testabruf gesperrt. Berechtigungen und Schlüssel prüfen.');}
      }
    });
  }finally{running=false;}
}
function start() {
  if(!client.enabled()||timer)return;
  const run=()=>tick().catch(()=>console.warn('[eBO] Testdienst pausiert. Konfiguration prüfen.'));
  timer=setInterval(run,5000);timer.unref();run();
}
function stop(){clearInterval(timer);timer=null;}
module.exports={start,stop,tick,sendNext,poll,queue,cancel,summary,read,get,list};
