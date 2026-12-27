'use strict';

// Bei der Synchronisation bleibt die Identität eines Vorkommens einschließlich
// Konto, Liste und Quellkennung stabil. Freitexte sind keine Schlüssel.
const db = require('../../database/index');
const { identity, hash, fail } = require('./privacy');
const privacy = require('./privacy').create(db);
const { darfSehen, darfBearbeiten, fallZuordnung } = require('../cases/case-visibility');
const { hasPermission } = require('../../middleware/authorization');
const find = db.prepare('SELECT * FROM calendar_plan_links WHERE kind=? AND local_id=?');
const connection = db.prepare('SELECT * FROM calendar_connections WHERE id=?');
const caseCount = db.prepare('SELECT count(*) n FROM live_cases WHERE label=?');
const table = kind => kind === 'event' ? 'calendar_events' : 'todos';
function local(kind,id) { return db.prepare('SELECT * FROM live_' + table(kind) + ' WHERE id=?').get(id); }
function get(kind,id) { return find.get(kind,id); }
function member(actor,caseId,write = true) {
  const user = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1').get(actor);
  const auth = { userId:actor, isAdmin:!!user?.is_admin, canViewAllCases:hasPermission(user,'online','viewAllCases') };
  if (!hasPermission(user,'online','viewCases') || !darfSehen(auth,caseId) ||
      write && (!hasPermission(user,'online','editCases') || !darfBearbeiten(auth,caseId))) fail('Aktuelles Fallrecht fehlt.',403);
  if (caseId && !db.prepare('SELECT 1 FROM live_cases WHERE id=? AND archived=0').get(caseId)) fail('Fall nicht aktiv.',409);
  return auth;
}
function canSee(row,actor) { return row && (row.visibility !== 'private' || Number(row.owner_user_id) === Number(actor)); }
function fields(kind,row,assignment) {
  const code = privacy.caseCode(assignment.caseId), link = get(kind,row.id);
  const isFrist = link?.source_type === 'deadline';
  const display = assignment.caseId && caseCount.get(assignment.caseLabel).n > 1 ? assignment.caseLabel + ' · ' + code : assignment.caseLabel;
  return { caseCode:code, caseDisplay:display, isFrist, deadlineId:isFrist ? link.source_id : '',
    blockId:link?.block_id || '',blockType:link?.block_type || '',free:isFrist,
    allowLocation:!!link?.allow_location,includeLink:!!link?.include_link,hasGuests:!!link?.has_guests,
    syncStatus:link?.status || (row.connection_id ? 'linked' : 'local'),syncReason:link?.reason || '',
    calendarPlan:link?.managed ? 1 : 0 };
}
function inspectBlock(body,caseId,actor) {
  if (!body.blockType && !body.blockId) return;
  if (!['deadline','todo'].includes(body.blockType) || typeof body.blockId !== 'string' || !body.blockId) fail('Ungültiger Zeitblock.');
  member(actor,caseId);
  if (body.blockType === 'todo') {
    const row = local('task',body.blockId);
    if (!canSee(row,actor) || fallZuordnung(row.case_id,row.case_label).caseId !== caseId) fail('Aufgabenbezug fehlt.',403);
  } else {
    const result = db.prepare("SELECT json_extract(stammdaten_json,'$.fristen') fr FROM live_cases WHERE id=?").get(caseId);
    if (JSON.parse(result?.fr || '[]').filter(x=>x?.id === body.blockId).length !== 1) fail('Fristbezug fehlt.',409);
  }
  if (body.recurrenceRule || body.allDay || !body.startAt || !body.endAt || !(Date.parse(body.endAt) > Date.parse(body.startAt))) fail('Beginn und Dauer des Zeitblocks prüfen.');
}
function requestKey(body) {
  if (!body.clientRequestId) return '';
  if (typeof body.clientRequestId !== 'string' || !/^[\w.:-]{1,160}$/.test(body.clientRequestId)) fail('Ungültige Auftragskennung.');
  return body.clientRequestId;
}
function replay(kind,body,actor) {
  const key = requestKey(body);
  if (!key) return;
  const link = db.prepare('SELECT * FROM calendar_plan_links WHERE kind=? AND actor=? AND request_id=?').get(kind,actor,key);
  if (!link) return;
  const row = local(kind,link.local_id);
  if (hash(body) !== link.request_hash || !row) fail('Der Auftrag wurde bereits verwendet. Bitte den Bestand prüfen.',409);
  member(actor,link.case_id);
  if (!canSee(row,actor)) fail('Kein Zugriff auf den Eintrag.',403);
  return row;
}
function localDigest(row) {
  if (!row) return '';
  const {updated_at,updated_by,external_etag,...stable}=row;
  return hash(stable);
}
function create(kind,row,actor,body = {},opts = {}) {
  const {id,case_id:caseId,connection_id:connId,calendar_ref:ref} = row;
  const c = connId && connection.get(connId);
  const type = opts.sourceType || (body.blockType ? 'block' : kind === 'event' ? 'event' : row.item_type || 'task');
  privacy.reserve(caseId);
  const status = opts.status || (connId ? row.external_uid ? 'synced' : 'pending' : 'local');
  db.prepare('INSERT INTO calendar_plan_links (kind,local_id,case_id,source_type,source_id,occurrence,connection_id,calendar_ref,actor,external_uid,external_href,external_etag,confirmed_json,status,reason,block_type,block_id,allow_location,include_link,has_guests,identity,request_id,request_hash,managed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(kind,id,caseId || '',type,opts.sourceId || id,opts.occurrence || '',connId || '',ref || '',actor,
      row.external_uid || '',row.external_href || '',row.external_etag || '',opts.confirmed ? JSON.stringify(snapshot(kind,opts.confirmed)) : '',
      status,opts.reason || '',body.blockType || '',body.blockId || '',Number(body.allowLocation === true),Number(body.includeLink === true),
      Number(!!(body.hasGuests || body.guests?.length || body.attendees?.length)),c ? identity(c) : '',requestKey(body),hash(body),opts.legacy ? 0 : 1);
  if (opts.confirmed) db.prepare('UPDATE calendar_plan_links SET local_digest=? WHERE kind=? AND local_id=?').run(localDigest(row),kind,id);
  return get(kind,id);
}
function options(kind,row,body,actor) {
  let link = get(kind,row.id);
  if (!link) link = create(kind,row,actor,{}, {legacy:true});
  if (link.source_type === 'deadline') fail('Frist ausschließlich in der Fristenverwaltung bearbeiten.',409);
  if (link.status === 'review') fail('Bitte zunächst die Abweichung im Abgleich prüfen.',409);
  if (link.block_type && (body.blockType && body.blockType !== link.block_type || body.blockId && body.blockId !== link.block_id || body.caseId != null && body.caseId !== link.case_id)) fail('Verknüpfung des Zeitblocks kann nicht geändert werden.',409);
  if (link.block_type && (body.allDay || body.recurrenceRule || !(Date.parse(body.endAt || row.end_at)>Date.parse(body.startAt || row.start_at)))) {
    fail('Zeitblock erfordert einen Beginn und eine positive Dauer.',400);
  }
  if (link.block_type && ((body.startAt && body.startAt !== row.start_at) || (body.endAt && body.endAt !== row.end_at)) && body.confirmBlock !== true) fail('Verschiebung des Zeitblocks bitte separat bestätigen.',409);
  const guests = !!(link.has_guests || body.hasGuests || body.guests?.length || body.attendees?.length);
  db.prepare('UPDATE calendar_plan_links SET allow_location=?,include_link=?,has_guests=?,revision=revision+1 WHERE kind=? AND local_id=?')
    .run(Number(body.allowLocation ?? !!link.allow_location),Number(body.includeLink ?? !!link.include_link),Number(guests),kind,row.id);
  if (guests && !link.has_guests && row.external_uid) markReview(link,'Neue Gäste. Bereits übertragene Angaben prüfen.');
}
function markReview(link,reason,remote,etag) {
  const serialized = remote ? JSON.stringify(snapshot(link.kind,remote)) : '';
  if (['review','held'].includes(link.status) && link.remote_json===serialized && (!etag || etag===link.external_etag) && (link.reason===reason || link.status==='held')) return;
  require('../sync/journal').write({connectionId:link.connection_id,localType:link.kind,localId:link.local_id,direction:'pull',action:'prüfen',detail:reason});
  db.prepare("UPDATE calendar_plan_links SET status='review',reason=?,remote_json=?,external_etag=?,revision=revision+1 WHERE kind=? AND local_id=?")
    .run(reason,serialized,etag || link.external_etag,link.kind,link.local_id);
}
function normalizeTime(time,allDay) {
  if (!time) return '';
  const value = String(time);
  if (allDay) return value.slice(0,10)+'T00:00:00';
  if (/(?:Z|[+-]\d\d:\d\d)$/i.test(value) && Number.isFinite(Date.parse(value))) {
    // Fremde UTC-Angaben in der konfigurierten Bürozeitzone vergleichen.
    const options = {timeZone:require('../settings/system-time').get(db).timeZone,year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'};
    return new Intl.DateTimeFormat('sv-SE',options).format(new Date(value)).replace(' ','T');
  }
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return value+':00';
  return value.replace(/\.0+$/,'');
}
function snapshot(kind,data) {
  const base = {title:data.title || '',description:data.description || '',hasGuests:!!data.hasGuests};
  return kind === 'event' ? {...base,location:data.location || '',startAt:normalizeTime(data.startAt,data.allDay),endAt:normalizeTime(data.endAt || data.startAt,data.allDay),
    allDay:!!data.allDay,free:!!data.free,recurrenceRule:data.recurrenceRule || ''} : {...base,dueAt:String(data.dueAt || '').slice(0,10),done:!!data.done};
}
function external(kind,row,actor,link = get(kind,row.id)) {
  const request = {kind,connectionId:row.connection_id,calendarRef:row.calendar_ref,caseId:row.case_id,
    title:row.title,location:row.location,allowLocation:!!link?.allow_location,includeLink:!!link?.include_link,
    hasGuests:!!link?.has_guests,isFrist:link?.source_type === 'deadline',startAt:row.start_at,
    itemType:row.item_type,blockType:link?.block_type};
  const text = privacy.preview(request,actor);
  const data = {title:text.title,description:text.description,uid:row.external_uid || '',href:row.external_href || '',
    etag:row.external_etag || '',calendarRef:row.calendar_ref,requestId:row.id};
  if (kind === 'event') return {...data,location:text.location,startAt:row.start_at,endAt:row.end_at,allDay:!!row.all_day,
    timeZone:require('../settings/system-time').get(db).timeZone,free:request.isFrist,recurrenceRule:row.recurrence_rule || '',reminderAt:row.reminder_at || ''};
  return {...data,caseId:'',dueAt:row.due_at,priority:row.priority,done:!!row.done};
}
function confirm(kind,id,pushed,data) {
  const link = get(kind,id);
  if (!link) return;
  const json = JSON.stringify(snapshot(kind,data));
  db.prepare("UPDATE calendar_plan_links SET status=CASE WHEN status='review' THEN status ELSE 'synced' END,reason=CASE WHEN status='review' THEN reason ELSE '' END,external_uid=?,external_href=?,external_etag=?,confirmed_json=?,local_digest=?,revision=revision+1 WHERE kind=? AND local_id=?")
    .run(pushed.uid,pushed.href || '',pushed.etag || '',json,localDigest(local(kind,id)),kind,id);
}
function markPending(kind,id) {
  db.prepare("UPDATE calendar_plan_links SET status='pending',reason='Intern gespeichert · Abgleich offen',revision=revision+1 WHERE kind=? AND local_id=? AND status<>'review'").run(kind,id);
}
function revision(link,row) { return hash([link.kind,link.local_id,link.revision,link.remote_json,row]); }
function canTakeTime(link,row,value) {
  return !!(row && link.kind==='event' && link.source_type==='event' && !link.has_guests &&
    link.managed && value && !value.hasGuests && !row.recurrence_rule && !value.recurrenceRule &&
    Number.isFinite(Date.parse(value.startAt)) && Date.parse(value.endAt)>=Date.parse(value.startAt) &&
    Number.isFinite(Date.parse(value.endAt)));
}
function review(userId) {
  const items = [];
  for (const link of db.prepare("SELECT * FROM calendar_plan_links WHERE status IN ('review','uncertain','pending','missing-target')").all()) {
    const row = local(link.kind,link.local_id);
    const c = link.connection_id && connection.get(link.connection_id);
    if ((row && !canSee(row,userId)) || (link.connection_id && !canSee(c,userId)) || (!row && link.actor !== userId)) continue;
    try { member(userId,link.case_id,false); } catch (_) { continue; }
    const remote=link.remote_json ? JSON.parse(link.remote_json) : null;
    items.push({kind:link.kind,id:link.local_id,isFrist:link.source_type==='deadline' || row?.source_type==='frist' || row?.item_type==='deadline',
      canTakeTime:canTakeTime(link,row,remote),caseId:link.case_id,title:row?.title || 'Abgleich offen',status:link.status,reason:link.reason,
      connectionId:link.connection_id,calendarRef:link.calendar_ref,version:revision(link,row),
      local:row ? {title:row.title,description:row.description,startAt:row.start_at,endAt:row.end_at,location:row.location,dueAt:row.due_at,done:!!row.done} : null,
      remote});
  }
  return items;
}
function resolve(userId,kind,id,body) {
  const link = get(kind,id), row = local(kind,id);
  const outbox=require('./status-sync');
  if (link?.status==='uncertain' && body.choice==='checked-missing') {
    member(userId,link.case_id);
    if (link.actor!==userId || !canSee(connection.get(link.connection_id),userId) ||
        body.version!==revision(link,row) || inFlight.has(id) || !privacy.target(userId,kind,link.connection_id,link.calendar_ref)) fail('Aktualisierte Prüfung erforderlich.',409);
    if (!row && link.source_type==='reservation') {
      db.prepare("DELETE FROM calendar_plan_links WHERE kind=? AND local_id=? AND status='uncertain'").run(kind,id);
    } else {
      if (!row || row.external_uid || !canSee(row,userId)) fail('Externe Kennung prüfen.',409);
      outbox.retryMissing(kind,id,userId);
    }
    outbox.bumpEpoch(link.connection_id);
    return;
  }
  if (link?.status==='review' && !row && link.actor===userId && !link.remote_json && body.choice==='keep') {
    member(userId,link.case_id);
    if (!canSee(connection.get(link.connection_id),userId) || body.version!==revision(link,row) || !outbox.available(kind,id)) fail('Aktualisierte Prüfung erforderlich.',409);
    db.prepare("UPDATE calendar_plan_links SET status='removed',revision=revision+1 WHERE kind=? AND local_id=?").run(kind,id);
    outbox.bumpEpoch(link.connection_id);
    return;
  }
  if (!link || link.status !== 'review' || !row || !canSee(row,userId) ||
      (link.connection_id && !canSee(connection.get(link.connection_id),userId))) fail('Prüffall nicht verfügbar.',404);
  member(userId,link.case_id);
  if (body.version !== revision(link,row)) fail('Aktualisierte Prüfung erforderlich.',409);
  if (!outbox.available(kind,id)) fail('Abgleich läuft noch.',409);
  const value = link.remote_json && JSON.parse(link.remote_json);
  if (body.choice === 'time') {
    if (!canTakeTime(link,row,value)) {
      fail('Nur Zeit eines eindeutig zugeordneten Einzeltermins kann übernommen werden.',409);
    }
    db.prepare("UPDATE calendar_events SET start_at=?,end_at=?,all_day=?,updated_by=?,updated_at=datetime('now') WHERE id=?")
      .run(value.startAt,value.endAt,Number(value.allDay),userId,id);
  } else if (body.choice !== 'keep') fail('Bitte eine Entscheidung auswählen.');
  require('./status-sync').bumpEpoch(link.connection_id);
  // Die Entscheidung gilt nur für die hier gezeigte Fassung. Kein automatischer
  // Gegenschreibvorgang und keine Freigabe einer abweichenden Sichtbarkeit.
  db.prepare("UPDATE calendar_plan_links SET status='held',reason='Interne Fassung bestätigt, externe Fassung unverändert.',revision=revision+1 WHERE kind=? AND local_id=?").run(kind,id);
}
module.exports = { localDigest,create,get,local,fields,member,inspectBlock,options,replay,markReview,markPending,snapshot,confirm,external,review,resolve };

// Für ein rein externes Ziel erst nach Bestätigung fachlich speichern.
// Bei erlaubtem internem Speicher bleibt die Zielbindung auch offline erhalten.
const requests = new Set();
// Bei ausgeschaltetem internem Speicher bleibt nur ein technischer
// Wiederholungsschutz. Er enthält weder Entwurf noch Erinnerung, Fallnotiz
// oder Namen. Die Fachzeile entsteht erst nach Anbieterbestätigung.
const inFlight=new Set();
async function requiredCreate(kind,actor,caseId,target,data,request) {
  const c=target.connection, id=data.requestId;
  const source=hash([kind,caseId,request]);
  const prior=db.prepare("SELECT 1 FROM calendar_plan_links WHERE kind=? AND source_type='reservation' AND source_id=?").get(kind,source);
  if (prior) fail('Frühere Anlage noch unbestätigt. Bitte den Zielbestand im Abgleich prüfen.',409);
  create(kind,{id,case_id:caseId,connection_id:c.id,calendar_ref:target.calendarRef},actor,{},
    {sourceType:'reservation',sourceId:source,status:'uncertain',reason:'Anlage nicht bestätigt. Entwurf erhalten und Zielbestand vor Wiederholung prüfen.'});
  const outbox=require('./status-sync');
  const digest=hash(snapshot(kind,data));
  db.prepare('UPDATE calendar_plan_links SET request_hash=? WHERE kind=? AND local_id=?').run(digest,kind,id);
  outbox.bumpEpoch(c.id);
  inFlight.add(id);
  try {
    let pushed;
    const sync=require('./sync');
    try {
      pushed=await(kind==='event'?sync.pushEvent(c,data):sync.pushTodo(c,data));
      if (!pushed?.uid || pushed.calendarRef && pushed.calendarRef!==target.calendarRef) fail('Keine eindeutige Antwort.',502);
    } catch (error) {
      if ([400,401,403,404,405,413,415,422,429].includes(error.status)) releaseReservation(kind,id);
      fail('Externe Speicherung nicht bestätigt. Entwurf erhalten und Zielbestand vor Wiederholung prüfen.',502);
    }
    member(actor,caseId);
    const current=privacy.target(actor,kind,c.id,target.calendarRef);
    if (!current || identity(current.connection)!==identity(c)) fail('Ziel geändert. Bitte externe Anlage prüfen.',409);
    return {pushed,id,data,identity:identity(c)};
  } finally { outbox.bumpEpoch(c.id); inFlight.delete(id); }
}
function releaseReservation(kind,id) {
  if (!db.prepare("DELETE FROM calendar_plan_links WHERE kind=? AND local_id=? AND source_type='reservation'").run(kind,id).changes) fail('Abweichender Auftrag. Bitte externen Stand prüfen.',409);
}
module.exports.requiredCreate=requiredCreate;
module.exports.releaseReservation=releaseReservation;
async function saveNew(kind,body,row,destination,insert,validate,related) {
  const prior = replay(kind,body,row.userId);
  if (prior) return prior;
  validate?.();
  const {target,required} = destination, c = target?.connection, event = kind === 'event';
  if (!event && row.recurrenceRule && required) fail('Wiederkehrende Aufgaben brauchen den internen Speicher.',422);
  if (event) inspectBlock(body,row.caseId,row.userId);
  const remote = c && (event || !row.recurrenceRule);
  const key = requestKey(body) && hash([row.userId,kind,body.clientRequestId]);
  if (key && requests.has(key)) fail('Dieser Auftrag läuft noch.',409);
  if (key) requests.add(key);
  try {
    let exported;
    if (remote) {
      member(row.userId,row.caseId);
      Object.assign(row,{ connectionId:c.id,calendarRef:target.calendarRef,source:c.provider,ownerUserId:c.owner_user_id,visibility:c.visibility });
      if (required) {
        const data = external(kind,{ id:row.id,case_id:row.caseId,connection_id:c.id,calendar_ref:target.calendarRef,
          title:row.title,location:row.location,start_at:row.startAt,end_at:row.endAt,all_day:row.allDay,recurrence_rule:row.recurrenceRule,
          reminder_at:row.reminderAt,item_type:row.itemType,due_at:row.dueAt,priority:row.priority,done:row.done },row.userId,
          {allow_location:body.allowLocation===true,include_link:body.includeLink===true,has_guests:!!(body.hasGuests || body.guests?.length || body.attendees?.length),block_type:body.blockType});
        const {pushed}=await requiredCreate(kind,row.userId,row.caseId,target,data,body.clientRequestId || [row.userId,body]);
        Object.assign(row,{externalUid:pushed.uid,externalHref:pushed.href || '',externalEtag:pushed.etag || ''});
        exported = data;
      }
    }
    const result = db.transaction(()=>{
      if (exported) {
        releaseReservation(kind,row.id);
        if (event) inspectBlock(body,row.caseId,row.userId);
      }
      validate?.();
      insert.run(row);
      const saved = local(kind,row.id);
      create(kind,saved,row.userId,body,{confirmed:exported});
      if (remote && !required) require('./status-sync').enqueue(kind,'create',saved,row.caseId,row.userId);
      related?.();
      return saved;
    }).immediate();
    if (remote && !required) require('./status-sync').schedule();
    return result;
  } finally { if (key) requests.delete(key); }
}
function saveUpdate(kind,body,row,next,update,related) {
  const outbox = require('./status-sync');
  if (kind === 'event' && row.recurrence_rule && (body.seriesScope !== 'all' || require('./series').has(row.id))) {
    fail('Bitte ein Vorkommen auswählen oder die ganze Serie ausdrücklich und ohne Einzelabweichungen bearbeiten.',409);
  }
  if (body.statusVersion && body.statusVersion !== require('./overview-status').version(row,fallZuordnung(row.case_id,row.case_label).caseId)) {
    fail('Geänderter Stand. Bitte aktualisieren.',409);
  }
  if (kind==='task' && row.recurrence_rule && body.seriesScope!=='all' && next.recurrenceRule!==row.recurrence_rule) fail('Serienänderung ausdrücklich bestätigen.',409);
  if (row.connection_id) {
    if (body.connectionId && body.connectionId!==row.connection_id || body.calendarRef && body.calendarRef!==row.calendar_ref) fail('Zielwechsel separat prüfen.',409);
    member(next.userId,next.caseId);
    if (row.case_id !== next.caseId) fail('Externe Fallzuordnung bitte gesondert prüfen.',409);
    if (!canSee(connection.get(row.connection_id),next.userId)) fail('Kalenderkonto nicht verfügbar.',403);
  }
  db.transaction(()=>{
    options(kind,row,body,next.userId);
    const link=get(kind,row.id);
    if (kind==='task' && row.recurrence_rule && next.dueAt!==row.due_at && body.seriesScope!=='all' && !link.occurrence) {
      db.prepare("UPDATE calendar_plan_links SET occurrence=? WHERE kind='task' AND local_id=?").run(row.due_at,row.id);
    }
    if (kind==='task' && body.seriesScope==='all') db.prepare("UPDATE calendar_plan_links SET occurrence='' WHERE kind='task' AND local_id=?").run(row.id);
    update.run(next);
    db.prepare('UPDATE calendar_plan_links SET case_id=? WHERE kind=? AND local_id=?').run(next.caseId,kind,row.id);
    privacy.reserve(next.caseId);
    if (row.connection_id && !['review','held'].includes(link.status)) outbox.enqueue(kind,'update',local(kind,row.id),next.caseId,next.userId,true);
    related?.();
  }).immediate();
  if (row.connection_id) outbox.schedule();
}
function allowDelete(kind,row,body,actor) {
  const link=get(kind,row.id);
  if (link?.source_type === 'deadline') fail('Frist in der Fristenverwaltung bearbeiten.',409);
  if (kind==='event' && row.recurrence_rule && (body?.seriesScope!=='all' || require('./series').has(row.id))) fail('Serienlöschung muss ausdrücklich für die Serie ohne Ausnahmen gewählt werden.',409);
  if (link?.block_type && body?.confirmBlock!==true) fail('Freigabe des Zeitblocks bitte separat bestätigen.',409);
  if (body?.statusVersion && body.statusVersion!==require('./overview-status').version(row,fallZuordnung(row.case_id,row.case_label).caseId)) fail('Geänderter Stand. Bitte aktualisieren.',409);
  if (row.connection_id && link?.status!=='held') {
    member(actor,row.case_id);
    if (link?.has_guests || !link?.managed || link.status!=='synced') fail('Verknüpfung oder Gastfreigabe bitte zuerst prüfen.',409);
    require('./status-sync').enqueue(kind,'delete',row,row.case_id,actor,true);
    require('./status-sync').schedule();
  } else db.prepare("UPDATE calendar_plan_links SET status='removed' WHERE kind=? AND local_id=?").run(kind,row.id);
}
module.exports.saveNew = saveNew;
module.exports.saveUpdate = saveUpdate;
module.exports.allowDelete = allowDelete;
