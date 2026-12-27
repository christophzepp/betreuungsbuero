'use strict';
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual:same} = require('node:util');
const db = require('../../database/index');
const {encrypt,decryptStrict} = require('../../security/crypto');
const {identity,hash,create:privacyApi} = require('./privacy');
const {inspect,auth,local,table,day,fail,stale,indexCases,checks} = require('./cleanup-plan');
const files = require('./cleanup-backup');
const status = require('./status-sync');
const links = require('./plan-links');
const privacy = privacyApi(db);
const provider = require('./cleanup-provider');
const byId = db.prepare('SELECT * FROM calendar_cleanup_runs WHERE actor=? AND id=?');
const running = new Set();
const trim = item => ({
  key:item.view.key,kind:item.kind,id:item.row.id,row:item.row,link:item.link,caseId:item.caseId,
  identity:identity(item.conn),state:item.state,policy:item.policy,original:item.original,
  target:hash([item.target.id,item.target.name]),source:item.source,date:item.date,deadline:item.fr
});
function encryptRun(run) { return encrypt(JSON.stringify(run)); }
function open(actor, id) {
  auth(actor);
  const row = byId.get(actor,id);
  if (!row) fail('Lauf nicht verfügbar.',404);
  const run = JSON.parse(decryptStrict(row.encrypted));
  if (run.actor!==actor || run.id!==id || run.preview!==row.preview || run.backup!==row.backup_sha256 || run.phase!==row.phase) stale();
  return run;
}
function persist(run) {
  const stamp = new Date().toISOString();
  db.prepare('UPDATE calendar_cleanup_runs SET encrypted=?,phase=?,updated_at=? WHERE id=? AND actor=?')
    .run(encryptRun(run),run.phase,stamp,run.id,run.actor);
}
function report(run) {
  return {id:run.id,version:run.preview,phase:run.phase,created:run.created,backup:run.backup,
    selected:run.selected,verification:run.verification,
    items:run.jobs.map(job=>({key:job.key,action:job.action,status:job.status,reason:job.reason||''}))};
}
function runs(actor) {
  auth(actor);
  return db.prepare('SELECT id FROM calendar_cleanup_runs WHERE actor=? ORDER BY created_at DESC').all(actor)
    .map(r=>report(open(actor,r.id)));
}
function approved(body) {
  if (!Array.isArray(body.selected) || !body.selected.length || body.selected.some(x=>typeof x!=='string') ||
      new Set(body.selected).size!==body.selected.length) fail('Bitte eindeutige Änderungen auswählen.',400);
  return [...body.selected].sort();
}
function refresh(actor, job, expected, index) {
  const item = local(actor,job.kind,job.id,index);
  if (!item || !item.writable || item.state!==expected || item.caseId!==job.caseId) stale();
  const target = privacy.target(actor,job.kind,job.row.connection_id,job.row.calendar_ref);
  if (!target || hash([target.id,target.name])!==job.target || identity(target.connection)!==job.identity ||
      !same(job.policy, privacy.policy(job.row.connection_id,job.row.calendar_ref,job.kind))) stale();
  if (job.action==='convert' && !require('../cases/routes').canEditDeadline(job.caseId,actor,null)) fail('Fall ist zur Bearbeitung geöffnet. Bitte später prüfen.');
  if (item.kind==='task' && job.action==='remove' && db.prepare('SELECT 1 FROM todo_attachments WHERE todo_id=?').get(item.row.id)) stale();
  return {...item,conn:target.connection,row:job.row};
}
async function prepare(actor,body,adapter=provider) {
  const selected = approved(body);
  const {plan,items}=await inspect(actor,adapter);
  if (plan.version!==body.version) stale();
  const eligible = items.filter(item=>item.view.selectable && selected.includes(item.view.key));
  if (eligible.length!==selected.length) stale();
  const existing = db.prepare('SELECT id FROM calendar_cleanup_runs WHERE actor=? AND preview=? AND selection=?').get(actor,plan.version,hash(selected));
  if (existing) {
    const run = open(actor,existing.id);
    if (!same(run.selected,selected)) fail('Für diese Vorschau liegt bereits eine andere Auswahl vor. Bitte die Sicherung im Laufverlauf prüfen.');
    await files.verify(run);
    return report(run);
  }
  const id = randomUUID();
  const jobs = eligible.map(item=>({...trim(item), action:item.view.action,after:item.view.after,
    keeper:item.keeper ? trim(item.keeper) : null, status:'ready'}));
  const created = new Date().toISOString();
  // Rohdaten aller einbezogenen, erreichbaren Originale samt Alarmen und Ausnahmen.
  const evidence = {id,created,actor,selected,plan,originals:items.filter(i=>i.original).map(trim)};
  const backup = await files.backup(db,id,encrypt(JSON.stringify(evidence)));
  const run = {actor,id,created,day:plan.today,preview:plan.version,selected,jobs,
    phase:'prepared',backup:backup.hash,manifest:backup.manifest,verification:{before:plan.verification}};
  await files.verify(run);
  db.transaction(()=>{
    const index=indexCases();
    for (const job of jobs) {
      refresh(actor,job,job.state,index);
      if (job.keeper) refresh(actor,job.keeper,job.keeper.state,index);
    }
    db.prepare('INSERT INTO calendar_cleanup_runs(id,actor,preview,created_at,updated_at,phase,backup_sha256,encrypted,selection) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id,actor,plan.version,created,created,run.phase,run.backup,encryptRun(run),hash(selected));
  }).immediate();
  return report(run);
}
function equivalent(original,current) {
  return original===null ? current===null : current && current.etag===original.etag &&
    current.raw===original.raw && same(current.value,original.value) && current.writable;
}
function preserved(base,changed,converted) {
  if (!base || !changed) return false;
  return converted ? !!base.unchangedExceptTime && base.unchangedExceptTime===changed.unchangedExceptTime : base.preserved===changed.preserved;
}
function inventory(skip) {
  const rows=[];
  for (const kind of ['event','task']) {
    const sql='SELECT id,external_uid,connection_id,calendar_ref FROM '+table(kind)+' ORDER BY id';
    for (const row of db.prepare(sql).iterate()) {
      if (skip.kind===kind && skip.id===row.id) continue;
      rows.push([kind,row]);
    }
  }
  return hash(rows);
}
function updateLocal(actor,job,after,reverse) {
  const {row,kind,id}=job;
  if (job.action==='convert') {
    const list=JSON.parse(db.prepare("SELECT json_extract(stammdaten_json,'$.fristen') fr FROM live_cases WHERE id=?").get(job.caseId).fr);
    const pos=list.findIndex(fr=>fr?.id===job.source);
    if (pos<0 || list[pos].calEventId!==job.id) stale();
    list[pos]=reverse ? job.deadline : {...job.deadline,calendarPlan:1,occurrenceDate:job.deadline.dueDate,
      warningDays:job.deadline.warningDays || [0],warningTime:job.deadline.warningTime || '08:00'};
    db.prepare("UPDATE cases SET stammdaten_json=json_set(stammdaten_json,'$.fristen',json(?)),stammdaten_updated_by=?,stammdaten_updated_at=datetime('now') WHERE id=?")
      .run(JSON.stringify(list),actor,job.caseId);
    db.prepare("UPDATE calendar_events SET start_at=?,end_at=?,all_day=?,updated_by=?,updated_at=datetime('now') WHERE id=?")
      .run(reverse?row.start_at:after.value.startAt,reverse?row.end_at:after.value.endAt,reverse?row.all_day:1,actor,id);
  }
  if (job.action==='remove') {
    // Interne Aufgabe, Fälligkeit, Warnungen und Anhänge bleiben unangetastet.
    db.prepare('UPDATE todos SET source=?,connection_id=?,calendar_ref=?,external_uid=?,external_href=?,external_etag=? WHERE id=?')
      .run(reverse?row.source:'local',reverse?row.connection_id:null,reverse?row.calendar_ref:'',
        reverse?row.external_uid:'',reverse?row.external_href:'',after?.etag||'',id);
    if (!reverse) {
      if (!job.link) links.create(kind,links.local(kind,id),actor,{}, {sourceType:'deadline',sourceId:job.source,occurrence:job.date,status:'local'});
      else db.prepare("UPDATE calendar_plan_links SET status='local',connection_id='',calendar_ref='',external_uid='',external_href='',external_etag='',confirmed_json='',identity='',local_digest='',revision=revision+1 WHERE kind=? AND local_id=?").run(kind,id);
    }
  } else {
    db.prepare('UPDATE '+table(kind)+' SET external_etag=? WHERE id=?').run(after.etag,id);
    if (!reverse && !job.link) links.create(kind,links.local(kind,id),actor,{},
      {sourceType:'deadline',sourceId:job.source,occurrence:job.date,confirmed:after.value,status:'synced'});
    else if (!reverse) links.confirm(kind,id,{uid:row.external_uid,href:row.external_href,etag:after.etag},after.value);
  }
  if (reverse) {
    if (!job.link) db.prepare('DELETE FROM calendar_plan_links WHERE kind=? AND local_id=?').run(kind,id);
    else db.prepare('UPDATE calendar_plan_links SET status=?,connection_id=?,calendar_ref=?,external_uid=?,external_href=?,external_etag=?,confirmed_json=?,identity=?,local_digest=?,revision=revision+1 WHERE kind=? AND local_id=?')
      .run(job.link.status,job.link.connection_id,job.link.calendar_ref,job.link.external_uid,job.link.external_href,after.etag,
        job.link.confirmed_json,job.link.identity,job.link.local_digest,kind,id);
  }
}
async function perform(run,job,reverse,adapter) {
  const release = [], actor=run.actor, base=reverse?job.appliedState:job.state;
  const before=reverse?job.applied:job.original;
  const want=reverse?job.original.value:job.action==='remove'?null:{...job.original.value,...job.after};
  let writing=false;
  try {
    for (const entry of [job,job.keeper].filter(Boolean)) release.push(status.lock(entry.kind,entry.id));
    const item = refresh(actor,job,base);
    const current=await adapter.read(item);
    if (!equivalent(before,current)) stale();
    if (job.keeper) {
      const k=job.keeper;
      if (!equivalent(k.original,await adapter.read(refresh(actor,k,k.state)))) stale();
      refresh(actor,k,k.state);
    }
    const prior=checks(actor);
    if (!reverse && !same(run.verification.before,prior)) stale();
    const identifiers=inventory(job);
    const latest=refresh(actor,job,base);
    if (reverse && job.action==='remove' && db.prepare('SELECT 1 FROM todos WHERE connection_id=? AND calendar_ref=? AND external_uid=?')
        .get(job.row.connection_id,job.row.calendar_ref,job.row.external_uid)) stale();
    job.status=reverse?'restoring':'writing';
    persist(run);
    status.bumpEpoch(latest.conn.id);
    writing=true;
    await adapter.write(latest,current,want,reverse?job.original:null);
    const changed = await adapter.read(refresh(actor,job,base));
    if (want===null ? changed!==null : !changed?.writable || !same(changed.value,want) || !preserved(job.original,changed,!reverse && job.action==='convert')) stale();
    if (job.keeper) {
      const k=job.keeper;
      if (!equivalent(k.original,await adapter.read(refresh(actor,k,k.state)))) stale();
    }
    db.transaction(()=>{
      refresh(actor,job,base);
      if (job.keeper) refresh(actor,job.keeper,job.keeper.state);
      updateLocal(actor,job,changed,reverse);
      const after=checks(actor);
      const saved=links.local(job.kind,job.id);
      if (!same(prior,after) || identifiers!==inventory(job) || !saved ||
          saved.external_uid!==(want===null?'':job.row.external_uid) ||
          saved.connection_id!==(want===null?null:job.row.connection_id) ||
          saved.calendar_ref!==(want===null?'':job.row.calendar_ref)) stale();
      run.verification[reverse?'restored':'applied']=after;
      if (!reverse) {
        job.applied=changed;
        job.appliedState=local(actor,job.kind,job.id).state;
      }
      job.status=reverse?'restored':'applied';
      job.reason='';
      persist(run);
    }).immediate();
    if (job.action==='convert') {
      try {
        const row=db.prepare("SELECT json_extract(stammdaten_json,'$.fristen') fr FROM live_cases WHERE id=?").get(job.caseId);
        require('../cases/routes').broadcastCase(job.caseId,{type:'patch',scope:'stammdaten',patches:[{path:'fristen',value:JSON.parse(row.fr)}]});
        require('../documents/materializations').current()?.markCaseDirty(job.caseId);
      } catch (_) { /* Die Transaktion ist bestätigt. Weitere Fenster laden den Stand beim nächsten Öffnen. */ }
    }
    return true;
  } catch (error) {
    job.status=writing?'uncertain':reverse?'restoreConflict':'conflict';
    job.reason=writing?'Übertragung nicht eindeutig bestätigt. Ziel prüfen. Keine automatische Wiederholung.':
      error.cleanup?error.message:'Original oder Zuordnung konnte nicht sicher geprüft werden.';
    persist(run);
    return !writing;
  } finally {
    if (writing) status.bumpEpoch(job.row.connection_id);
    for(const unlock of release) unlock();
  }
}
async function execute(actor,body,reverse=false,adapter=provider) {
  if (!body || typeof body.id!=='string' || body.confirm!==(reverse?'rollback':'apply')) fail('Ausdrückliche Freigabe erforderlich.',400);
  const run = open(actor,body.id);
  if (run.preview!==body.version || run.backup!==body.backup || !same(approved(body),run.selected)) stale();
  if (running.has(run.id)) fail('Dieser Lauf ist bereits aktiv.');
  if (reverse ? run.phase==='restored' : ['complete','partial','stopped'].includes(run.phase)) return report(run);
  if (!reverse && (run.phase!=='prepared'||day()!==run.day)) stale();
  if (reverse && !['complete','partial','stopped','restoring','applying'].includes(run.phase)) stale();
  running.add(run.id);
  try {
    await files.verify(run);
    auth(actor);
    if (open(actor,run.id).phase!==run.phase) stale();
    run.phase=reverse?'restoring':'applying';
    persist(run);
    const entries = reverse ? [...run.jobs].reverse() : run.jobs;
    for (const job of entries) {
      if (reverse ? !['applied','restoreConflict'].includes(job.status) : job.status!=='ready') continue;
      if (!await perform(run,job,reverse,adapter)) break;
    }
    const uncertain=entries.some(j=>['uncertain','writing','restoring'].includes(j.status));
    const conflicts=entries.some(j=>j.status==='restoreConflict' || !reverse && j.status==='conflict');
    run.phase=uncertain?'stopped':conflicts?'partial':reverse?'restored':'complete';
    persist(run);
    for(const area of ['calendar','todos']) require('../office/events').emit(area,{method:'PATCH'});
    auth(actor);
    return report(run);
  } finally { running.delete(run.id); }
}
module.exports = { prepare,execute,runs,open };
