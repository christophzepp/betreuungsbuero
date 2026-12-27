'use strict';

const { randomUUID, createHash } = require('node:crypto');
const db = require('../../database/index');
const { hasPermission } = require('../../middleware/authorization');
const { sichtbareFaelle, darfSehen, darfBearbeiten } = require('../cases/case-visibility');
const privacy = require('./privacy').create(db);
const systemTime = require('../settings/system-time');
const { isDay, fail, DEFAULTS, normalizeOffice, localNow, officeCalendar, schedule } = require('./reminder-model');

const readAccount = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1');
const allAccounts = db.prepare('SELECT * FROM live_users WHERE active=1 AND allow_online=1 ORDER BY display_name,username');
const loadSettings = db.prepare('SELECT * FROM calendar_reminder_settings WHERE id=1');
const frColumns = "id,label,owner_user_id,CASE WHEN json_valid(stammdaten_json) THEN json_extract(stammdaten_json,'$.fristen') END AS fristen";
const listCases = db.prepare('SELECT id,label FROM live_cases WHERE archived=0');
const oneCase = db.prepare('SELECT ' + frColumns + ' FROM live_cases WHERE archived=0 AND id=?');
const readPlan = db.prepare("SELECT data_json FROM office_json WHERE key='vertretungsplan'");
const activePeople = db.prepare("SELECT id,user_id FROM live_persons WHERE user_id IS NOT NULL AND aktiv=1 AND art='intern'");
const acknowledgements = db.prepare('SELECT * FROM calendar_reminder_ack WHERE case_id=? AND deadline_id=? AND due_date=? AND warning_day=? AND warning_time=? ORDER BY acknowledged_at');
const addAck = db.prepare('INSERT INTO calendar_reminder_ack(id,user_id,case_id,deadline_id,due_date,warning_day,warning_time,acknowledged_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING');

function identity(row) {
  if (!row || !hasPermission(row,'online','viewCases')) return null;
  return { userId:row.id, name:row.display_name || row.username, isAdmin:!!row.is_admin,
    canViewAllCases:hasPermission(row,'online','viewAllCases'),
    canEdit:hasPermission(row,'online','editCases'), canConfigure:hasPermission(row,'online','manageOfficeProfile') };
}
function actor(userId) {
  const who = identity(readAccount.get(userId));
  if (!who) fail('Keine aktuelle Berechtigung für Fälle.',403);
  return who;
}
function validateResponsible(fr, caseId) {
  if (fr.responsibleUserId == null) return;
  const who = Number.isSafeInteger(fr.responsibleUserId) && identity(readAccount.get(fr.responsibleUserId));
  if (!who || !caseId || !darfSehen(who,caseId)) fail('Die zuständige Person benötigt ein aktives Konto mit Zugriff auf diesen Fall.');
}
function settings() {
  const row = loadSettings.get();
  const data = row ? normalizeOffice(JSON.parse(row.data_json)) : DEFAULTS;
  return { ...data, revision:row?.revision || 0, timeZone:systemTime.get(db).timeZone };
}
const setSettings = db.transaction((userId,input) => {
  if (!actor(userId).canConfigure) fail('Zum Ändern der Büroarbeitstage ist das Recht „Bürostammdaten verwalten“ erforderlich.',403);
  const data = normalizeOffice(input);
  const previous = loadSettings.get()?.revision || 0;
  if (previous !== input.revision) fail('Die Büroarbeitstage wurden inzwischen geändert. Bitte neu laden.',409);
  db.prepare('INSERT INTO calendar_reminder_settings(id,data_json,revision,updated_by,updated_at) VALUES(1,?,?,?,?) ' +
    'ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=excluded.updated_at')
    .run(JSON.stringify(data),previous+1,userId,new Date().toISOString());
  return settings();
}).immediate;
function current(time = new Date()) {
  const office = settings(), now = localNow(time,office.timeZone);
  const people = new Map(activePeople.all().map(row=>[row.id,row.user_id]));
  const deputies = new Map();
  let entries = [];
  try { entries = JSON.parse(readPlan.get()?.data_json || '{}').eintraege || []; } catch { /* Keine Zuordnung auf Verdacht. */ }
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || (entry.von && (!isDay(entry.von) || entry.von > now.day)) ||
        (entry.bis && (!isDay(entry.bis) || entry.bis < now.day))) continue;
    const owner=people.get(entry.person), deputy=people.get(entry.vertretung);
    if (!owner || !deputy || owner===deputy) continue;
    if (!deputies.has(owner)) deputies.set(owner,new Set());
    deputies.get(owner).add(deputy);
  }
  return { ...now, office, working:officeCalendar(office), deputies,
    users:new Map(allAccounts.all().map(identity).filter(Boolean).map(u=>[u.userId,u])) };
}
function recipients(ctx,row,fr) {
  const owner = fr.responsibleUserId ?? row.owner_user_id;
  if (!Number.isSafeInteger(owner)) return [];
  return [owner,...(ctx.deputies.get(owner) || [])].map(id=>ctx.users.get(id)).filter(who=>who && darfSehen(who,row.id));
}
function entries(row) {
  const list = JSON.parse(row.fristen || '[]');
  if (!Array.isArray(list)) fail('Fristenbestand unvollständig.',409);
  return list;
}
function revision(fr) { return createHash('sha256').update(JSON.stringify(fr)).digest('hex'); }
function target(who, ref) {
  if (!ref || typeof ref.caseId !== 'string' || typeof ref.deadlineId !== 'string' || !ref.caseId || !ref.deadlineId ||
      !darfSehen(who,ref.caseId)) fail('Frist nicht verfügbar.',403);
  const row = oneCase.get(ref.caseId);
  if (!row) fail('Frist nicht verfügbar.',404);
  const list = entries(row), matches = list.filter(fr=>fr?.id===ref.deadlineId);
  if (matches.length!==1 || (matches[0].dueDate||'')!==ref.dueDate || matches[0].status==='erledigt') {
    fail('Geänderte, erledigte oder mehrdeutige Frist. Bitte neu laden.',409);
  }
  return { row, list, fr:matches[0] };
}
function resolveWarning(userId, ref, now = new Date()) {
  const who = actor(userId), { row, fr } = target(who,ref), ctx = current(now);
  if (!recipients(ctx,row,fr).some(p=>p.userId===userId)) fail('Keine aktuelle Zuständigkeit oder Vertretung.',403);
  if (!isDay(ref.day) || ref.day>ctx.day) fail('Die Warnung ist noch nicht fällig.',409);
  const matches = schedule(fr,ctx.working,ref.day).filter(w=>w.day===ref.day && (ref.time==null || w.time===ref.time));
  if (matches.length!==1 || (ctx.day===ref.day && ctx.time<matches[0].time)) fail('Warnung nicht fällig oder inzwischen geändert.',409);
  return { fr, day:ctx.day, time:matches[0].time };
}
const acknowledge = db.transaction((userId,ref,now = new Date()) => {
  const { time } = resolveWarning(userId,ref,now);
  const changes = addAck.run(randomUUID(), userId, ref.caseId, ref.deadlineId, ref.dueDate, ref.day, time, now.toISOString()).changes;
  return { confirmed:true, repeated:changes===0 };
}).immediate;
const markOffice = db.transaction((userId,ref) => {
  const who=actor(userId), { row,list,fr } = target(who,ref);
  if (!who.canEdit || !darfBearbeiten(who,row.id)) fail('Die Fallbearbeitung ist nicht erlaubt.',403);
  if (typeof ref.officeDeadline!=='boolean') fail('Büromarkierung fehlt.');
  if (revision(fr)!==ref.revision) fail('Die Frist hat sich geändert. Bitte neu laden.',409);
  if ((fr.officeDeadline===true) === ref.officeDeadline) return { changed:false };
  fr.officeDeadline=ref.officeDeadline;
  db.prepare("UPDATE cases SET stammdaten_json=json_set(stammdaten_json,'$.fristen',json(?)),stammdaten_updated_by=?,stammdaten_updated_at=datetime('now') WHERE id=?")
    .run(JSON.stringify(list),userId,row.id);
  return { changed:true, caseId:row.id, fristen:list };
}).immediate;
function summary(userId, now = new Date(), pushOnly = false) {
  const who=actor(userId), allowed=sichtbareFaelle(who), ctx=current(now);
  const result={ day:ctx.day, time:ctx.time, settings:ctx.office, canConfigure:who.canConfigure, userId,
    users:[...ctx.users.values()].map(({userId,name})=>({id:userId,name})), office:[], deadlines:[], due:[], overdue:[],
    notices:[], upcoming:[], incomplete:0 };
  const visible=listCases.all().filter(row=>!allowed || allowed.has(row.id));
  const labels=new Map();
  for (const {label} of visible) labels.set(label,(labels.get(label)||0)+1);
  for (const candidate of visible) {
    const row=oneCase.get(candidate.id);
    if (!row) continue;
    const caseLabel=labels.get(row.label)>1?row.label+' · '+privacy.caseCode(row.id):row.label;
    let list;
    try { list=entries(row); } catch { result.incomplete++; continue; }
    const ids=new Set(), ambiguous=new Set();
    for (const fr of list) {
      if (ids.has(fr?.id)) ambiguous.add(fr?.id);
      ids.add(fr?.id);
    }
    const canEdit=who.canEdit && darfBearbeiten(who,row.id);
    for (const fr of list) {
      if (fr?.status==='erledigt' || pushOnly && (fr?.critical!==true || fr?.calendarPlan!==1)) continue;
      if (!fr || typeof fr.id!=='string' || !fr.id || ambiguous.has(fr.id)) { result.incomplete++; continue; }
      const dated=isDay(fr.dueDate);
      if (!dated && fr.dueDate) { result.incomplete++; continue; }
      if (pushOnly && !dated) continue;
      const people=recipients(ctx,row,fr), owner=fr.responsibleUserId ?? row.owner_user_id;
      const mine=people.some(p=>p.userId===userId);
      if (pushOnly && !mine) continue;
      const info={ caseId:row.id, deadlineId:fr.id, dueDate:fr.dueDate||'', dueTime:typeof fr.dueTime==='string'?fr.dueTime:'',
        caseLabel, title:String(fr.title || fr.formName || fr.category || 'Frist'), revision:revision(fr),
        officeDeadline:fr.officeDeadline===true, critical:fr.critical===true && fr.calendarPlan===1,
        responsible:people.find(u=>u.userId===owner)?.name || '',
        deputies:people.filter(p=>p.userId!==owner).map(p=>p.name), mine, canEdit };
      if (!pushOnly) {
        result.deadlines.push(info);
        if (info.officeDeadline) result.office.push(info);
        if (fr.dueDate===ctx.day) result.due.push(info);
        if (dated && fr.dueDate<ctx.day) result.overdue.push(info);
      }
      if (!mine || !dated) continue;
      let warnings;
      try { warnings=schedule(fr,ctx.working,ctx.day); } catch { result.incomplete++; continue; }
      for (const w of warnings) {
        if (w.day<ctx.day) continue;
        const ready=w.day===ctx.day && w.time<=ctx.time;
        if (pushOnly && !ready) continue;
        const confirmations = w.day!==ctx.day ? [] : acknowledgements.all(row.id,fr.id,fr.dueDate,w.day,w.time)
          .map(ack=>({ by:ctx.users.get(ack.user_id)?.name || 'Ehemaliges Konto',
            own:ack.user_id===userId, at:ack.acknowledged_at }));
        const notice = { ...info, ...w, ready, confirmations };
        if (w.day===ctx.day) result.notices.push(notice);
        else result.upcoming.push(notice);
      }
    }
  }
  const byDate=(a,b)=>(a.dueDate||'~').localeCompare(b.dueDate||'~') || a.dueTime.localeCompare(b.dueTime);
  for (const items of [result.due,result.overdue,result.office,result.deadlines]) items.sort(byDate);
  for (const items of [result.notices,result.upcoming]) items.sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||byDate(a,b));
  return result;
}
module.exports = { actor, settings, setSettings, summary, markOffice, acknowledge, resolveWarning, validateResponsible };
