'use strict';
// Vorkommen bleiben an den ursprünglichen Kalendertag der Serie gebunden.
// Ohne explizite Unterstützung für Ausnahmen die externe Serie nie umschreiben.
const db = require('../../database/index');
const { requireAuth, requireEditCases } = require('../../middleware/authentication');
const { fallZuordnung, darfZuordnungBearbeiten } = require('../cases/case-visibility');
const { parseModel } = require('./recurrence');
const { writer, visible, fail, exclusive } = require('./status-sync');
const router = require('express').Router();
const byParent = db.prepare('SELECT * FROM calendar_occurrences WHERE event_id=? ORDER BY original_day');
const dateKey = d => d.toISOString().slice(0,10);
function contains(row, day) {
  const rule = parseModel(row.recurrence_rule);
  if (!rule || !Number.isSafeInteger(rule.interval) || !Number.isSafeInteger(rule.count) ||
      !/^\d{4}-\d\d-\d\d$/.test(day) || (rule.until && day > rule.until)) return false;
  const cursor = new Date(row.start_at.slice(0,10)+'T00:00Z');
  for (let i=0; i<36600 && (!rule.count || i<rule.count) && Number.isFinite(+cursor); i++) {
    const key = dateKey(cursor);
    if (key >= day) return key === day;
    if (rule.freq==='monthly') cursor.setUTCMonth(cursor.getUTCMonth()+rule.interval);
    else if (rule.freq==='yearly') cursor.setUTCFullYear(cursor.getUTCFullYear()+rule.interval);
    else cursor.setUTCDate(cursor.getUTCDate()+rule.interval*(rule.freq==='weekly'?7:1));
  }
  return false;
}
function fields(row) {
  if (!row?.recurrence_rule) return {};
  const exceptions = byParent.all(row.id).map(x => ({
    day:x.original_day, state:x.state, revision:x.revision, startAt:x.start_at, endAt:x.end_at
  }));
  return { exceptions, exceptionReview: !!(exceptions.some(x=>x.state!=='reset') && (row.connection_id || row.external_uid)) };
}
function has(id) { return !!db.prepare("SELECT 1 FROM calendar_occurrences WHERE event_id=? AND state <> 'reset' LIMIT 1").get(id); }
const change = db.transaction((userId, id, day, body) => {
  const row = db.prepare('SELECT * FROM live_calendar_events WHERE id=?').get(id);
  visible(row,userId);
  const assignment = fallZuordnung(row.case_id,row.case_label);
  const auth = writer(userId,assignment.caseId);
  if (!darfZuordnungBearbeiten(auth,assignment)) fail('Kein Zugriff auf die Serie.',403);
  const prior = byParent.all(id).find(x => x.original_day===day);
  if (body.revision!==(prior?.revision||0) || body.rule!==row.recurrence_rule ||
      body.origin!==row.start_at || body.until!==row.end_at || !contains(row,day))
    fail('Diese Serie oder das Vorkommen wurde geändert. Bitte neu öffnen.');
  const valid = value => typeof value==='string' && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value) &&
    Number.isFinite(Date.parse(value+'Z')) && dateKey(new Date(value+'Z'))===value.slice(0,10);
  const {state} = body;
  if (!['moved','done','cancelled','reset'].includes(state)) fail('Ungültige Serienaktion.',400);
  let start=prior?.start_at||'', end=prior?.end_at||'';
  if (state==='moved') {
    start=body.startAt; end=body.endAt;
    if (!valid(start)||!valid(end)||Date.parse(end+'Z')<Date.parse(start+'Z') ||
        (row.all_day && [start,end].some(v=>v.slice(11,16)!=='00:00'))) fail('Ungültiger Zeitraum.',400);
  }
  if (state==='reset') { start='';end=''; }
  db.prepare('INSERT INTO calendar_occurrences(event_id,original_day,state,start_at,end_at,revision,updated_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(event_id,original_day) DO UPDATE SET state=excluded.state,start_at=excluded.start_at,end_at=excluded.end_at,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP,updated_by=excluded.updated_by')
    .run(id,day,state,start,end,body.revision+1,userId);
  return fields(row);
});
router.use(requireAuth,require('../office/events').middleware('calendar'));
router.put('/:id/:day', requireEditCases, exclusive('event')(async(req,res)=>{
  try { res.json(change.immediate(req.session.userId,req.params.id,req.params.day,req.body||{})); }
  catch (error) { res.status(error.status||500).json({error:error.status?error.message:'Das Vorkommen konnte nicht gespeichert werden.'}); }
}));
module.exports={ fields, has, router, contains };
