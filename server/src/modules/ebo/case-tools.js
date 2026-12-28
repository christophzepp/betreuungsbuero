'use strict';

const {randomUUID} = require('node:crypto');
const db = require('../../database');
const store = require('./store');
const {InputError,check,field,courts} = require('./exchange');
const {isDay} = require('../calendar/reminder-model');
const preferences = require('../calendar/source-preferences').create(db);
const privacy = require('../calendar/privacy').create(db);

// Nur strukturierte Felder. Für die Eindeutigkeit auch gleichlautende,
// archivierte oder nicht freigegebene Akten mitprüfen. Keine Trefferlisten,
// Namen oder Gründe für eine fehlende Zuordnung an den Client geben.
const references = db.prepare(
  "SELECT id,archived,file_number, "+
  "CASE WHEN json_valid(stammdaten_json) THEN json_extract(stammdaten_json,'$.care.fileNumber') END AS number, "+
  "CASE WHEN json_valid(stammdaten_json) THEN json_extract(stammdaten_json,'$.care.courtName') END AS court FROM live_cases");
const ownPackages = db.prepare("SELECT id,case_id FROM ebo_messages WHERE user_id=? AND kind='prepared'");
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const none = Object.freeze({caseId:'',assignment:null});

function normalize(text) {
  return typeof text === 'string' ? text.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase() : '';
}

function reference(value) {
  const ref = normalize(value).replace(/ *\/ */g,'/');
  // Keine Platzhalter, Jahreszahlen, Mehrfachzeichen oder extrahierten Teilstrings.
  if (!/^[\p{L}\d][\p{L}\d ._/-]{3,159}$/u.test(ref) || !/\d/.test(ref) ||
      /^(?:0+|(?:19|20)\d{2})$/.test(ref)) return '';
  return ref;
}

function replyCase(a,fields) {
  if (!uuid.test(fields.replyTo || '')) return '';
  let match;
  for (const row of ownPackages.iterate(a.uid)) {
    if (!row.case_id || !a.permitted(row.case_id,true)) continue;
    const outgoing = store.get(a,row.id);
    if (normalize(outgoing.messageId) !== normalize(fields.replyTo)) continue;
    if (match) return null;
    const pairs = [[outgoing.toSafeId,fields.fromSafeId],[outgoing.fromSafeId,fields.toSafeId],
      [outgoing.toCourtCode,fields.fromCourtCode]];
    if (pairs.some(([left,right])=>left && right && normalize(left)!==normalize(right))) return null;
    if (!((outgoing.toSafeId && fields.fromSafeId) || (outgoing.toCourtCode && fields.fromCourtCode) ||
      (outgoing.to && normalize(outgoing.to)===normalize(fields.from)))) return null;
    match = row.case_id;
  }
  return match || '';
}

function matchImport(a,fields) {
  if (fields.simulation || fields.toCourtCode || fields.missing?.length || !a.can('viewCases') || !a.can('editCases')) return none;
  const myRef = reference(fields.otherRef); // Im Eingang ist das Büro Empfänger.
  const theirRef = reference(fields.ownRef);
  if (!myRef && !theirRef && !fields.replyTo) return none;
  if (fields.toSafeId) {
    const mine=store.profile(a.uid).fromSafeId;
    if (mine && normalize(mine)!==normalize(fields.toSafeId)) return none;
  }
  const reply = replyCase(a,fields);
  if (reply === null) return none;
  if (!myRef && !theirRef && !reply) return none;
  const senderCourt = fields.fromCourtCode ? courts().items[fields.fromCourtCode] : fields.from;
  if (fields.fromCourtCode && !senderCourt) return none;
  const namedCourt = /^(?:amtsgericht|landgericht|oberlandesgericht|betreuungsgericht|ag|lg|olg)\s/.test(normalize(senderCourt));
  const candidates = new Set();
  const related = new Set((fields.relatedCases || []).map(item=>reference(item.reference)).filter(Boolean));
  if (reply) candidates.add(reply);
  let reason = reply ? 'reply' : '';
  for (const row of references.iterate()) {
    const values = [reference(row.file_number),reference(row.number)].filter(Boolean);
    const recipient = myRef && values.includes(myRef);
    const sender = theirRef && values.includes(theirRef);
    if (!recipient && !sender) {
      if (values.some(value=>related.has(value))) candidates.add(row.id);
      continue;
    }
    candidates.add(row.id);
    if (candidates.size > 1 || row.archived || !a.permitted(row.id,true)) return none;
    const court = normalize(row.court);
    const sameCourt = court && normalize(senderCourt) === court;
    if ((fields.fromCourtCode || namedCourt) && court && !sameCourt) return none;
    // Das eigene Zeichen eines fremden Absenders genügt nur in Verbindung
    // mit dem in der Akte hinterlegten Gericht.
    if (!reason) reason = recipient ? 'reference' : sameCourt && sender ? 'court' : '';
  }
  if (!reason || candidates.size!==1) return none;
  return {caseId:[...candidates][0],assignment:reason};
}

const casePlan = db.prepare("SELECT label,file_number, CASE WHEN json_valid(stammdaten_json) THEN "+
  "CASE WHEN json_type(stammdaten_json)='object' AND coalesce(json_type(stammdaten_json,'$.fristen'),'array')='array' "+
  "THEN coalesce(json_extract(stammdaten_json,'$.fristen'),'[]') END END AS dates FROM live_cases WHERE id=? AND archived=0");
const followups = db.prepare("SELECT id,title,due_at,done,visibility,owner_user_id,case_id FROM live_todos "+
  "WHERE source_module='ebo' AND source_type='ebo' AND source_id=? AND item_type='followup'");

function linked(entry) {
  const row = casePlan.get(entry.caseId);
  let dates;
  try { dates = JSON.parse(row?.dates); } catch { /* Unvollständige Akten niemals überschreiben. */ }
  check(row && Array.isArray(dates),'Die Fristen der Akte sind nicht verfügbar. Bitte den Fall prüfen.',409);
  return {label:row.label,fileNumber:row.file_number,deadlines:dates.filter(fr=>fr?.sourceModule==='ebo' && fr.sourceId===entry.id),
    tasks:followups.all(entry.id)};
}

function beforeReassign(a,entry) {
  if (!entry.caseId) return;
  a.caseCheck(entry.caseId,true);
  const items = linked(entry);
  check(!items.tasks.length && !items.deadlines.length,
    'Mit dieser Nachricht sind Einträge in der Fristen- oder Aufgabenverwaltung verbunden. Bitte dort zuerst die Zuordnung prüfen.',409);
}

function plan(a,entry) {
  check(!entry.simulation,'Aus einer Simulation können keine Fristen oder Wiedervorlagen entstehen.',409);
  check(['inbox','prepared'].includes(entry.kind) && entry.caseId,'Bitte zuerst die Nachricht einer Akte zuordnen.',409);
  a.caseCheck(entry.caseId);
  const canEdit = a.permitted(entry.caseId,true);
  const allowed = {deadline:a.can('menuDeadlines') && a.can('menuCalendar'),followup:a.can('menuTasks')};
  check(allowed.deadline || allowed.followup,'Keine Berechtigung für Fristen oder Wiedervorlagen.',403);
  const {label,fileNumber,deadlines,tasks} = linked(entry);
  const settings = preferences.get(a.uid);
  const items = [];
  if (allowed.deadline) for(const fr of deadlines) {
    items.push({kind:'deadline',id:fr.id,title:fr.title,dueDate:fr.dueDate,dueTime:fr.dueTime || '',
      done:fr.status==='erledigt'});
  }
  if (allowed.followup) for(const todo of tasks) {
    if (todo.case_id!==entry.caseId || (todo.visibility==='private' && todo.owner_user_id!==a.uid)) continue;
    items.push({kind:'followup',id:todo.id,title:todo.title.replace(/^Wiedervorlage:\s*/i,''),
      dueDate:todo.due_at.slice(0,10),dueTime:todo.due_at.slice(11,16),done:!!todo.done});
  }
  items.sort((x,y)=>Number(x.done)-Number(y.done) || String(x.dueDate).localeCompare(String(y.dueDate)));
  return {caseId:entry.caseId,label,caseDisplay:label+' · '+(fileNumber || privacy.caseCode(entry.caseId)),
    revision:entry.revision,items,allowed,canEdit,
    local:{deadline:settings.localCalendar,followup:settings.localTasks}};
}

function createFollowup(a,entry,label,{title,dueDate,dueTime}) {
  preferences.assertLocalAllowed(a.uid,'task');
  const id = randomUUID();
  db.prepare("INSERT INTO todos(id,title,due_at,item_type,case_id,case_label,source_type,source_id,source_module,"+
    "source_ref,source,updated_by) VALUES(?,?,?,'followup',?,?,'ebo',?,'ebo',?,'local',?)")
    .run(id,'Wiedervorlage: '+title,dueDate+(dueTime?'T'+dueTime+':00':''),entry.caseId,label,entry.id,'ebo:'+entry.id,a.uid);
  const planning = require('../calendar/plan-links');
  const task = planning.local('task',id);
  planning.create('task',task,a.uid);
  return {links:{event:{},task:{saved:require('../calendar/todo-routes').publicTodo(task)}}};
}

function create(a,entry,body,windowId) {
  check(db.inTransaction,'Eintrag kann nicht sicher gespeichert werden.',409);
  check(body.caseId && entry.caseId===body.caseId && entry.revision===body.revision,store.changes,409);
  a.caseCheck(entry.caseId,true);
  const {kind,dueDate,dueTime='',warningDays,warningTime='08:00'} = body;
  check((kind==='deadline'||kind==='followup') && body.confirm===true,
    'Bitte Art und Datum des Eintrags ausdrücklich bestätigen.');
  const current = plan(a,entry);
  check(current.allowed[kind],'Keine Berechtigung für diesen Eintrag.',403);
  const title = field(body.title,160).normalize('NFC');
  check(title && !/[\p{C}\p{Zl}\p{Zp}<>]/u.test(title),'Bitte einen aussagekräftigen Titel eingeben.');
  check(isDay(dueDate) && dueDate!=='9999-12-31' && typeof dueTime==='string' &&
    (!dueTime || /^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime)),'Bitte Datum und Uhrzeit prüfen.');
  check(kind==='deadline' || (warningDays===undefined && body.warningTime===undefined),'Die Vorwarnung gehört zur Frist.');
  if(kind==='deadline') {
    check(typeof warningTime==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(warningTime),'Bitte die Erinnerungszeit prüfen.');
    check(!dueTime || warningTime<=dueTime || (Array.isArray(warningDays) && !warningDays.includes(0)),
      'Die Erinnerung am Fristtag darf nicht nach der Frist liegen.');
  }
  // Auch eine bereits erledigte Aufgabe kann aus einem erneuten Klick oder
  // einer wiederholten Übertragung stammen. Niemals still wieder öffnen.
  const duplicate=current.items.some(item=>item.kind===kind && item.dueDate===dueDate &&
    item.dueTime===dueTime && normalize(item.title)===normalize(title));
  if (duplicate) return {caseId:entry.caseId,plan:current,duplicate:true};
  check(current.local[kind],'Das lokale Speicherziel ist ausgeschaltet. Bitte zuerst die Kalendereinstellungen prüfen.',409);
  let result;
  try {
    if (kind==='deadline') {
      const deadline={id:randomUUID(),title,dueDate,dueTime,category:'sonstige',status:'offen',source:'ebo',
        sourceType:'ebo',sourceModule:'ebo',sourceId:entry.id,sourceRef:'ebo:'+entry.id,
        responsibleUserId:a.uid,warningTime,...(warningDays!==undefined && {warningDays})};
      result=require('../calendar/overview-status').saveLocalDeadline(a.uid,entry.caseId,deadline,windowId);
    } else result=createFollowup(a,entry,current.label,{title,dueDate,dueTime});
  } catch (error) {
    if ([400,403,404,409,422].includes(error.status)) throw new InputError(error.message,error.status);
    throw error;
  }
  return {caseId:entry.caseId,plan:plan(a,entry),duplicate:false,links:result.links,
    fristen:result.fristen,entries:result.entries};
}

module.exports={matchImport,beforeReassign,plan,create};
