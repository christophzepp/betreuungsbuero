'use strict';
const db = require('../../database/index');
const {isDeepStrictEqual: same} = require('node:util');
const {hasPermission} = require('../../middleware/authorization');
const {darfZuordnungSehen, darfBearbeiten, fallZuordnung} = require('../cases/case-visibility');
const {hash, identity, create} = require('./privacy');
const {parseModel} = require('./recurrence');
const {snapshot,localDigest} = require('./plan-links');
const preferences = require('./source-preferences').create(db);
const reminders = require('./reminder-service');
const {isDay,shift}=require('./reminder-model');
const provider = require('./cleanup-provider');
const privacy = create(db);
const day = () => new Intl.DateTimeFormat('sv-SE', {timeZone:require('../settings/system-time').get(db).timeZone}).format(new Date());
const visible = (row,actor) => row?.visibility !== 'private' || Number(row.owner_user_id) === actor;
const table = kind => kind === 'event' ? 'calendar_events' : 'todos';
const account = db.prepare('SELECT * FROM calendar_connections WHERE id=?');
const linkById = db.prepare('SELECT * FROM calendar_plan_links WHERE kind=? AND local_id=?');
const caseById = db.prepare('SELECT id,label,archived,stammdaten_json FROM live_cases WHERE id=?');
const exceptions = db.prepare('SELECT original_day,state,start_at,end_at,revision FROM calendar_occurrences WHERE event_id=? ORDER BY original_day');
const queued = db.prepare('SELECT 1 FROM calendar_status_sync WHERE kind=? AND local_id=?');
const rows = new Map(['event','task'].map(k => [k,db.prepare('SELECT * FROM live_' + table(k) + ' WHERE id=?')]));
const counts = new Map(['event','task'].map(k => [k,db.prepare('SELECT COUNT(*) AS n FROM ' + table(k) + ' WHERE connection_id=? AND calendar_ref=? AND external_uid=?')]));
const titles = {keep:'Unverändert', rename:'Fallbezug ergänzen', convert:'Frist ganztägig und frei darstellen', remove:'Überflüssige Kopie entfernen', review:'Manuell prüfen'};
const stale = () => fail('Bestand, Version oder Ziel hat sich geändert. Bitte eine neue Vorschau erstellen.');
function fail(message, code=409) { throw Object.assign(new Error(message), {cleanup: true, code}); }
function auth(actor) {
  const u = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1').get(actor);
  if (!u || !['viewCases','editCases','manageCalendarConnections'].every(k => hasPermission(u,'online',k))) {
    fail('Für die Bereinigung sind Fallbearbeitung und Kalenderverwaltung erforderlich.',403);
  }
  return {userId:actor, isAdmin:!!u.is_admin, canViewAllCases:hasPermission(u,'online','viewAllCases')};
}
function deadlines(c) {
  if (!c) return [];
  try {
    const list = JSON.parse(c.stammdaten_json).fristen;
    return Array.isArray(list) ? list.filter(x=>x && typeof x==='object') : [];
  } catch (_) { return []; }
}
function liveSeries(rule, start, today, changes) {
  if (changes.some(x=>x.state==='moved' && x.start_at.slice(0,10)>=today)) return true;
  const r = parseModel(rule);
  if (!r) return true;
  if (r.until && r.until < today) return false;
  if (!r.count || r.count > 36600) return true;
  const date = new Date(start + 'T12:00Z');
  for (let i=1; i<r.count && Number.isFinite(+date); i++) {
    if (r.freq === 'monthly') date.setUTCMonth(date.getUTCMonth()+r.interval);
    else if (r.freq === 'yearly') date.setUTCFullYear(date.getUTCFullYear()+r.interval);
    else date.setUTCDate(date.getUTCDate()+r.interval*(r.freq==='weekly'?7:1));
    if (date.toISOString().slice(0,10) >= today) return true;
  }
  return false;
}
function indexCases() {
  const index = new Map();
  for (const c of db.prepare('SELECT id,stammdaten_json FROM live_cases').iterate()) {
    for (const fr of deadlines(c)) for (const [kind,id] of [['task',fr.todoId],['event',fr.calEventId]]) {
      if (!id) continue;
      const key = kind+':'+id;
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push({caseId:c.id, fr});
    }
  }
  return index;
}
function local(actor, kind, id, index=indexCases()) {
  const user = auth(actor), row = rows.get(kind).get(id);
  if (!row || !visible(row,actor)) return null;
  const a = fallZuordnung(row.case_id, row.case_label);
  if (!darfZuordnungSehen(user,a)) return null;
  const link = linkById.get(kind, id) || null;
  const associated = index.get(kind+':'+id) || [];
  if (associated.some(x=>x.caseId!==a.caseId) || link && link.case_id!==a.caseId) return null;
  const c = a.caseId ? caseById.get(a.caseId) : null;
  const candidates = associated.length ? associated.map(x=>x.fr) : link?.source_type === 'deadline'
    ? deadlines(c).filter(fr => fr.id === link.source_id) : [];
  const fr = candidates.length === 1 ? candidates[0] : null;
  const conn = row.connection_id && account.get(row.connection_id) || null;
  if (conn && !visible(conn,actor)) return null;
  const target = conn && privacy.target(actor,kind,conn.id,row.calendar_ref);
  const policy = conn ? privacy.policy(conn.id,row.calendar_ref,kind) : null;
  const occurrence = kind==='event' ? exceptions.all(id) : [];
  const writable = !!c && !c.archived && darfBearbeiten(user,c.id) && !a.invalidId && !a.ambiguous;
  const dirty = queued.get(kind,id) || null;
  const source = fr?.id || link?.source_id || row.source_id || '';
  const externalCount = conn && row.external_uid ? counts.get(kind).get(conn.id,row.calendar_ref,row.external_uid).n : 0;
  const warningState = fr && db.prepare('SELECT * FROM calendar_reminder_ack WHERE case_id=? AND deadline_id=? ORDER BY id').all(c.id,fr.id);
  const code=a.caseId ? privacy.caseCode(a.caseId) : '';
  const localTasks=kind==='task' && preferences.get(actor).localTasks;
  const binding = conn && hash([identity(conn), conn.enabled, conn.created_at, conn.calendar_id, conn.task_list_id,
    conn.refresh_token_encrypted, conn.password_encrypted, target?.id, target?.name, policy]);
  // Der normale Pull kann Zeitstempel neu schreiben, auch wenn fachlich alles gleich ist.
  const {updated_at,updated_by,...stable} = row;
  const attachments=kind==='event' ? db.prepare('SELECT 1 FROM calendar_event_attachments WHERE event_id=?').get(id) :
    db.prepare('SELECT 1 FROM todo_attachments WHERE todo_id=?').get(id);
  const conflict=kind==='event' && fr && db.prepare("SELECT 1 FROM calendar_plan_links WHERE kind='event' AND source_type='deadline' AND case_id=? AND source_id=? AND local_id<>? AND status<>'removed' AND managed=1").get(c.id,fr.id,id);
  const duplicate=fr && deadlines(c).filter(x=>x.id===fr.id).length!==1;
  const state = hash([kind,stable,link,binding,writable,c?.label,code,localTasks,candidates,occurrence,dirty,externalCount,warningState,attachments,conflict,duplicate]);
  const date = String(fr?.dueDate || row.start_at && kind==='event' && row.start_at || row.due_at || '').slice(0,10);
  return { actor,kind,row,link,fr,candidates,conn,target,policy,occurrence,writable,dirty,externalCount,
    state,date,source,caseId:a.caseId,code,localTasks,attachments,conflict,duplicate};
}
function linked(item) {
  const {kind,row,conn,link,fr} = item;
  if (!link || link.status!=='synced' || !link.managed || link.remote_json || link.has_guests ||
      !link.source_id || !link.identity || link.identity!==identity(conn) || link.local_digest!==localDigest(row) ||
      ['connection_id','calendar_ref','external_uid','external_href'].some(k=>row[k]!==link[k])) return false;
  if (link.source_type==='deadline') return !!fr && link.source_id===fr.id && (!link.occurrence || link.occurrence===fr.dueDate);
  return !fr && (link.source_id===row.id || kind==='task' && link.source_id===row.source_id);
}
function stored(item) {
  const {kind,row} = item;
  const model = {title:row.title,description:row.description,location:row.location,startAt:row.start_at,endAt:row.end_at,
    allDay:!!row.all_day,recurrenceRule:row.recurrence_rule,dueAt:row.due_at,done:!!row.done};
  return snapshot(kind, model);
}
function expected(item) {
  const {row,fr,kind,conn,caseId,link} = item;
  const result = privacy.preview({kind,caseId,connectionId:conn.id,calendarRef:row.calendar_ref,
    itemType:row.item_type,title:row.title,description:row.description,location:row.location,
    allowLocation:!!link?.allow_location,includeLink:!!link?.include_link,blockType:link?.block_type,startAt:row.start_at,
    isFrist:!!fr,dueDate:fr?.dueDate},item.actor);
  return {title:result.title,description:result.description};
}
// Exakte 0.7-Altvorlage ohne Serie und ohne Vorab-Erinnerung. Abweichende
// Freitexte, auch bereits per Pull übernommene, gelten als manuelle Änderung.
function originalDeadline(fr,row) {
  const categories = {
    widerspruch:'Widerspruch / Rechtsmittel', antrag:'Antrag / Klage', anfangsbericht:'Anfangs-/Erstbericht',
    vermoegensverzeichnis:'Vermögensverzeichnis', jahresbericht:'Jahresbericht', rechnungslegung:'Rechnungslegung',
    verguetung:'Vergütung / Abrechnung', ueberpruefung:'Überprüfung / Verlängerung', genehmigung:'Betreuungsgerichtliche Genehmigung',
    behoerde:'Behörde / Sozialleistung', gesundheit:'Gesundheit / Reha / Pflege', steuer:'Steuer / Finanzamt',
    wiedervorlage:'Wiedervorlage / interne Prüfung', sonstige:'Sonstige Frist'
  };
  const category = Object.hasOwn(categories,fr.category) ? categories[fr.category] : fr.category || categories.sonstige;
  const description = [fr.formName && 'Formular/Verfahren: '+fr.formName, fr.institution && 'Institution/Gegenüber: '+fr.institution,
    'Kategorie: '+category,fr.note].filter(Boolean).join('\n');
  return row.title==='Frist: '+(fr.title || category) && row.description===description;
}
function validOrigin(item, remote) {
  const {link,row,fr,kind} = item;
  if (!remote.etag || remote.etag!==(link?.external_etag || row.external_etag) ||
      (row.external_etag && remote.etag!==row.external_etag)) return false;
  if (linked(item)) {
    try { return same(JSON.parse(link.confirmed_json), remote.value); } catch (_) { return false; }
  }
  // Alte Spiegelungen nur bei gemeinsamem Herkunftsnachweis aus Original,
  // Softwarekennung, Fristverknüpfung, exakter Fälligkeit, Version und Inhalt.
  if (link || !remote.generated || !fr?.id || !same(stored(item),remote.value) ||
      !row.case_id || !originalDeadline(fr,row) || fr.status==='erledigt') return false;
  if (kind==='event') return fr.calEventId===row.id && row.start_at.slice(0,10)===fr.dueDate && !row.location && !row.online_url;
  return fr.todoId===row.id && row.item_type==='deadline' && !row.done && !Number(fr.remindDays) &&
    row.due_at.slice(0,10)===fr.dueDate && (!row.source_id || row.source_id===fr.id);
}
function canRead(item) {
  const {conn,row,target,kind,fr,link} = item;
  return conn && target && provider.supported(conn.provider) && row.external_uid && row.source===conn.provider &&
    (fr || link?.managed) && item.writable && item.externalCount===1 && row.visibility===conn.visibility &&
    (!link?.identity || identity(conn)===link.identity);
}
function classify(item, original, today) {
  const {kind,row,conn,link,fr,target,occurrence,policy,date,source} = item;
  const localModel = stored(item), old = original?.value || localModel;
  const series = !!(row.recurrence_rule || fr?.interval || fr?.previousId || original?.series || occurrence.length);
  const group = series ? 'series' : 'single';
  const base = { key:hash([kind,row.id]), kind, date, group, code:item.code,
    targetId:hash([kind,row.connection_id,row.calendar_ref]).slice(0,16),
    target:conn ? (conn.display_name || conn.provider)+' · '+(target?.name || 'Ziel prüfen') : row.connection_id?'Ziel unbekannt':'Intern',
    provider:conn?.provider || (row.connection_id?'unknown':'local'),
    before:{title:old.title,description:old.description}, originalRead:!!original,
    series:series ? {rule:row.recurrence_rule || fr?.interval || 'Anbieterserie', exceptions:occurrence,
      remoteExceptions:original?.exceptions || 0} : null };
  function outcome(action,reason,after=base.before) {
    return {...base,action,label:titles[action],reason,after,selectable:['rename','remove','convert'].includes(action)};
  }
  const manual = reason => outcome('review',reason);
  if (series) return manual('Serie und Ausnahmen gemeinsam prüfen. Abgeschlossene Vorkommen dienen nur der Zuordnung.');
  if (!row.connection_id) return outcome('keep','Nur intern gespeichert.');
  if (!conn || !target) return manual('Ziel nicht freigegeben oder nicht mehr aktiv.');
  if (!item.writable) return manual('Kein eindeutiger, bearbeitbarer Fall.');
  if (!row.external_uid || item.externalCount!==1 || item.candidates.length>1 || !source || item.duplicate || item.conflict) return manual('Kennung oder Herkunft nicht eindeutig.');
  if (row.source!==conn.provider || row.visibility!==conn.visibility || link?.identity && link.identity!==identity(conn)) return manual('Abweichende Zielbindung.');
  if (item.dirty) return manual('Andere Änderung noch nicht abgeglichen.');
  if (link?.has_guests || original?.value.hasGuests) return manual('Eingeladene Gäste. Keine automatische Änderung.');
  if (policy.audience!=='trusted' || policy.display==='neutral') return manual('Sichtbarkeit oder Empfängerkreis prüfen.');
  if (!provider.supported(conn.provider)) return manual('Anbieter unterstützt hier keine bedingte Änderung des Originals.');
  if (!original) return manual('Kein bestätigtes Original verfügbar.');
  if (!validOrigin(item,original)) return manual('Herkunft, Version oder letzter bestätigter Inhalt weicht ab.');
  if (!original.writable) return manual('Keine sichere Versionsprüfung oder zusätzliche Inhalte.');
  if (item.attachments) return manual('Anlagen am lokalen Eintrag prüfen.');
  if (fr && (!fr.id || !fr.dueDate || (kind==='event' ? old.startAt : old.dueAt).slice(0,10)!==fr.dueDate)) return manual('Abweichung zur Frist.');
  if (kind==='event' && (old.startAt!==localModel.startAt || old.endAt!==localModel.endAt || old.location && !link?.allow_location)) return manual('Zeit oder Ort weicht ab.');
  if (kind==='task' && (old.done!==localModel.done || old.dueAt!==localModel.dueAt)) return manual('Status oder Datum weicht ab.');
  const after = expected(item);
  if (fr && kind==='event' && (!old.free || (fr.dueTime ? old.allDay || old.startAt.slice(11,16)!==fr.dueTime : !old.allDay))) {
    if (!original.convertible || !original.restorable || !original.generated || !isDay(fr.dueDate) ||
        fr.calendarPlan===1 || fr.dueTime || fr.status && fr.status!=='offen' || fr.critical || fr.pendingCompletion ||
        fr.linkSyncError || fr.sourceType==='retained-deadline' || fr.source==='schuldenregulierung' ||
        fr.remindDays && Number(fr.remindDays)!==0 || fr.warningTime && fr.warningTime!=='08:00' ||
        fr.occurrenceDate && fr.occurrenceDate!==fr.dueDate || fr.calEventId!==row.id || !originalDeadline(fr,row) ||
        row.all_day || row.location || row.online_url || row.reminder_at ||
        old.startAt!==fr.dueDate+'T09:00:00' || old.endAt!==fr.dueDate+'T09:30:00' || old.allDay || old.free) {
      return manual('Ganztagsdarstellung, Uhrzeit, Erinnerungen und Belegung der alten Frist prüfen.');
    }
    return {...outcome('convert','Alte 09:00-Vorlage auf ganztägig und frei umstellen, Fallbezug ergänzen und in die Fristenverwaltung übernehmen. Eine zusätzliche Aufgabe bleibt bestehen.',
      {...after,startAt:fr.dueDate+'T00:00:00',endAt:shift(fr.dueDate,1)+'T00:00:00',allDay:true,free:true}),
      before:{...base.before,startAt:old.startAt,endAt:old.endAt,allDay:false,free:false}};
  }
  if (same(base.before,after)) return outcome('keep','Fallbezug und Darstellung stimmen überein.');
  return outcome('rename','Freigegebene Darstellung in Titel und erster Beschreibungszeile ergänzen.',after);
}
function eligible(item,today) {
  const {fr,kind,row,date,occurrence} = item;
  if (fr && fr.status!=='erledigt' || !fr && kind==='task' && !row.done) return true;
  if (date>=today || !date && kind==='event' || kind==='event' && row.end_at.slice(0,10)>=today) return true;
  return !!row.recurrence_rule && liveSeries(row.recurrence_rule,date,today,occurrence);
}
async function inspect(actor, adapter=provider) {
  auth(actor);
  const today = day(), index = indexCases(), items=[];
  for (const kind of ['event','task']) {
    const ids = db.prepare('SELECT id FROM live_'+table(kind)+' ORDER BY id').all();
    for (const {id} of ids) {
      const row = local(actor,kind,id,index);
      if (row && eligible(row,today)) items.push(row);
    }
  }
  // Limitiert parallele Einzelabrufe. Keine schreibenden Refresh- oder Sync-Wege.
  let cursor = 0;
  async function load() {
    while (cursor<items.length) {
      const item = items[cursor++];
      if (canRead(item)) {
        try { item.original = await adapter.read(item); } catch (_) { item.original = null; }
      }
      item.view = classify(item,item.original,today);
    }
  }
  await Promise.all(Array.from({length:4},load));
  const now = indexCases(), byId = new Map(items.map(item=>[item.kind+':'+item.row.id,item]));
  for (const item of items) {
    const {row,kind,fr,view,original} = item;
    if (local(actor,kind,row.id,now)?.state!==item.state) stale();
    if (kind!=='task'|| !fr || !['keep','rename'].includes(view.action) || !original || !fr.calEventId ||
        row.item_type!=='deadline' || row.done || fr.todoId!==row.id || Number(fr.remindDays)>0 || fr.status==='erledigt') continue;
    const keeper = byId.get('event:'+fr.calEventId);
    if (keeper?.view.action==='convert') {
      Object.assign(view,{action:'review',label:titles.review,after:view.before,selectable:false,reason:'Zuerst die Umstellung des Fristtermins prüfen. Zusätzliche Aufgabe getrennt vorlegen.'});
      continue;
    }
    if (!keeper || keeper.caseId!==item.caseId || keeper.fr?.id!==fr.id || keeper.date!==item.date ||
        !keeper.original || !keeper.original.value.free || keeper.view.action!=='keep' || !keeper.original.writable ||
        db.prepare('SELECT 1 FROM todo_attachments WHERE todo_id=?').get(row.id)) continue;
    if (!item.localTasks) {
      Object.assign(view,{action:'review',label:titles.review,after:view.before,selectable:false,reason:'Interne Aufgabenspeicherung ist ausgeschaltet.'});
      continue;
    }
    if (!original.restorable || /^BEGIN:VALARM/im.test(original.raw)) {
      Object.assign(view,{action:'review',label:titles.review,after:view.before,selectable:false,reason:'Keine sichere Wiederherstellung derselben Kennung oder zusätzliche Warnung.'});
      continue;
    }
    item.keeper=keeper;
    Object.assign(view,{action:'remove',label:titles.remove,selectable:true,after:null,
      reason:'Der bestätigte Fristtermin bleibt. Nur die zusätzliche externe Aufgabe entfällt. Interne Aufgabe und Warnungen bleiben.'});
  }
  const targets = new Map();
  for (const {view} of items) {
    if (!targets.has(view.targetId)) targets.set(view.targetId,{id:view.targetId,name:view.target,kind:view.kind,total:0,keep:0,rename:0,convert:0,remove:0,review:0});
    const group=targets.get(view.targetId); group.total++;group[view.action]++;
  }
  const verification=checks(actor);
  const version = hash([actor,today,verification,items.map(i=>[i.state,i.view,i.original?.etag,hash(i.original?.raw || '')])]);
  const plan = {version,today,verification,targets:[...targets.values()],rows:items.map(i=>i.view)};
  return {plan,items};
}
// Kennungen und offene Warnungen der sichtbaren Fälle vergleichen, keine Namen
// oder externen Kennungen in das Prüfprotokoll übernehmen.
function checks(actor) {
  const state=reminders.summary(actor);
  const warnings=[...state.notices,...state.upcoming].filter(w=>!w.confirmations.length);
  return {deadlines:state.deadlines.length,openWarnings:warnings.length,incomplete:state.incomplete,
    digest:hash([state.settings,state.deadlines.map(({revision,...d})=>d),warnings.map(({ready,revision,...w})=>w)])};
}
module.exports = { inspect, auth, local, table, day, fail, stale, indexCases, checks };
