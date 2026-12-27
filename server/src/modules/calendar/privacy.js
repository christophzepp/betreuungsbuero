'use strict';

// Die Bestandsdatenbank enthält genau ein Büro. Die Rechte für einen Kalender
// und für eine Liste desselben Kontos werden ausdrücklich getrennt behandelt.
const { createHash } = require('node:crypto');
const cache = new WeakMap();
function hash(value) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function identity(c) {
  return hash([c.id, c.provider, c.username, c.account_label, c.client_id, c.owner_user_id, c.visibility,
    c.calendar_url, c.todo_url]);
}
function initialize(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS calendar_privacy (
      connection_id TEXT NOT NULL,calendar_ref TEXT NOT NULL,kind TEXT NOT NULL,
      identity TEXT NOT NULL,audience TEXT NOT NULL,display TEXT NOT NULL,updated_by INTEGER NOT NULL,
      PRIMARY KEY (connection_id, calendar_ref, kind)
    );
    CREATE TABLE IF NOT EXISTS calendar_case_codes (
      case_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS calendar_plan_links (
      kind TEXT NOT NULL,local_id TEXT NOT NULL,case_id TEXT NOT NULL DEFAULT '',
      source_type TEXT NOT NULL,source_id TEXT NOT NULL,occurrence TEXT NOT NULL DEFAULT '',
      connection_id TEXT NOT NULL DEFAULT '',calendar_ref TEXT NOT NULL DEFAULT '',actor INTEGER,
      external_uid TEXT NOT NULL DEFAULT '',external_href TEXT NOT NULL DEFAULT '',external_etag TEXT NOT NULL DEFAULT '',
      local_digest TEXT NOT NULL DEFAULT '',confirmed_json TEXT NOT NULL DEFAULT '',remote_json TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'local',reason TEXT NOT NULL DEFAULT '',
      block_type TEXT NOT NULL DEFAULT '',block_id TEXT NOT NULL DEFAULT '',
      allow_location INTEGER NOT NULL DEFAULT 0,has_guests INTEGER NOT NULL DEFAULT 0,include_link INTEGER NOT NULL DEFAULT 0,
      identity TEXT NOT NULL DEFAULT '',request_id TEXT NOT NULL DEFAULT '',request_hash TEXT NOT NULL DEFAULT '',
      revision INTEGER NOT NULL DEFAULT 1,managed INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(kind,local_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS calendar_plan_request ON calendar_plan_links(actor,kind,request_id) WHERE request_id<>'';
    CREATE UNIQUE INDEX IF NOT EXISTS calendar_plan_occurrence ON calendar_plan_links(case_id,source_id,occurrence)
      WHERE kind='event' AND source_type='deadline' AND status<>'removed' AND managed=1;
    CREATE INDEX IF NOT EXISTS calendar_plan_target ON calendar_plan_links(connection_id,calendar_ref,kind,external_uid);
  `);
  if (!db.pragma('table_info(calendar_plan_links)').some(r=>r.name==='local_digest')) {
    db.exec("ALTER TABLE calendar_plan_links ADD COLUMN local_digest TEXT NOT NULL DEFAULT ''");
  }
}
function capabilities(connection, kind) {
  const { provider } = connection;
  const event = kind === 'event';
  const supported = ['google','microsoft','nextcloud','icloud','caldav'].includes(provider) ||
    !event && ['vikunja','vikunja-api','openproject','opentodo'].includes(provider);
  return { read: supported, create: supported, update: supported && provider!=='vikunja-api', delete: supported && !['openproject','vikunja-api'].includes(provider),
    free: supported && event, series: supported && event, reminders: supported && event, exceptions: false, verified: false };
}
function create(db) {
  if (cache.has(db)) return cache.get(db);
  initialize(db);
  const preferences = require('./source-preferences').create(db);
  const get = db.prepare('SELECT * FROM calendar_privacy WHERE connection_id=? AND calendar_ref=? AND kind=?');
  const account = db.prepare('SELECT * FROM calendar_connections WHERE id=?');
  const lookup = db.prepare('SELECT code FROM calendar_case_codes WHERE case_id=?');
  const lookupCase = db.prepare('SELECT label FROM live_cases WHERE id=?');
  function caseCode(caseId) {
    if (!caseId) return '';
    // Lesen und Vorschau erzeugen keine Datensätze. Bei bereits vergebenem Kurzcode
    // bleiben frühere Zuweisungen stabil und nur der neue Code wird verlängert.
    const known = lookup.get(caseId);
    if (known) return known.code;
    const digest = hash(['case',caseId]).toUpperCase();
    for (let length = 8; length <= digest.length; length += 2) {
      const code = 'B-' + digest.slice(0, length);
      if (!db.prepare('SELECT 1 FROM calendar_case_codes WHERE code=?').get(code)) return code;
    }
    fail('Kein eindeutiges Kürzel verfügbar.', 409);
  }
  function reserve(caseId) {
    if (caseId) db.prepare('INSERT OR IGNORE INTO calendar_case_codes(case_id,code) VALUES (?,?)').run(caseId,caseCode(caseId));
  }
  function policy(connectionId, calendarRef, kind) {
    const current = account.get(connectionId || ''), stored = get.get(connectionId || '',calendarRef || '',kind);
    if (!current || !stored || identity(current) !== stored.identity) return { audience:'unknown', display:'neutral' };
    return { audience:stored.audience, display:stored.audience === 'trusted' ? stored.display : 'neutral' };
  }
  function target(userId, kind, connectionId, calendarRef) {
    return preferences.targets(userId,kind).find(t => t.connectionId === connectionId && t.calendarRef === calendarRef);
  }
  function describe(t) {
    if (!t) return null;
    return { connectionId:t.connectionId,calendarRef:t.calendarRef,kind:t.kind,name:t.name,
      displayName:t.connection.display_name || t.connection.provider,provider:t.connection.provider,
      capabilities:capabilities(t.connection,t.kind),...policy(t.connectionId,t.calendarRef,t.kind) };
  }
  function list(userId) { return ['event','task'].flatMap(kind=>preferences.targets(userId,kind)).map(describe); }
  function save(userId, input) {
    const {connectionId,calendarRef,kind,audience} = input;
    if (!db.prepare('SELECT 1 FROM live_users WHERE id=? AND active=1 AND allow_online=1 AND is_admin=1').get(userId)) fail('Administrationsrecht erforderlich.',403);
    if (!['event','task'].includes(kind) || !['unknown','shared','trusted'].includes(audience)) fail('Unbekannter Empfängerkreis oder Zieltyp.');
    const t = target(userId,kind,connectionId,calendarRef);
    if (!t) fail('Keine aktive freigegebene Liste.',403);
    const display = audience === 'trusted' ? input.display || 'code' : 'neutral';
    if (!['neutral','code','name'].includes(display)) fail('Ungültige Darstellung.');
    const previous = policy(connectionId,calendarRef,kind);
    db.transaction(()=>{
      db.prepare('INSERT OR REPLACE INTO calendar_privacy(connection_id,calendar_ref,kind,identity,audience,display,updated_by) VALUES(?,?,?,?,?,?,?)')
        .run(connectionId,calendarRef,kind,identity(t.connection),audience,display,userId);
      if (previous.display !== display || previous.audience !== audience) {
        db.prepare("UPDATE calendar_plan_links SET status='review',reason='Freigabe geändert. Bereits übertragene Angaben prüfen.',revision=revision+1 WHERE connection_id=? AND calendar_ref=? AND kind=? AND external_uid<>'' AND status<>'removed'")
          .run(connectionId,calendarRef,kind);
        require('./status-sync').bumpEpoch(connectionId);
      }
    }).immediate();
    return describe(t);
  }
  function preview(input,userId) {
    const {kind,connectionId,calendarRef,caseId} = input;
    const audience = policy(connectionId,calendarRef,kind);
    const display = input.hasGuests || input.guests?.length || input.attendees?.length ? 'neutral' : audience.display;
    const c = caseId && lookupCase.get(caseId);
    const user = caseId && db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1').get(userId);
    if (caseId && (!c || !user || !require('../../middleware/authorization').hasPermission(user,'online','viewCases') ||
        !require('../cases/case-visibility').darfSehen({userId,isAdmin:!!user.is_admin,
          canViewAllCases:require('../../middleware/authorization').hasPermission(user,'online','viewAllCases')},caseId))) {
      fail('Kein aktuelles Leserecht für den Fall.',403);
    }
    const label = String(c?.label || '').replace(/[\r\n]/g,' ').trim();
    const code = caseCode(caseId);
    const prefix = display === 'name' && label ? label : display !== 'neutral' ? code : '';
    const frist = !!input.isFrist, task = kind === 'task';
    const safeTitle = frist ? 'Frist prüfen' : task ? (input.itemType === 'followup' ? 'Wiedervorlage' : 'Aufgabe')
      : input.blockType ? 'Bearbeitungszeit' : /\bHausbesuch\b/i.test(input.title || '') ? 'Hausbesuch'
        : /\bBesprechung\b/i.test(input.title || '') ? 'Besprechung' : 'Bürotermin';
    const date = String(input.dueDate || input.startAt || '').slice(0,10);
    const neutral = frist ? 'Frist' : task ? 'Aufgabe' : 'Bürotermin';
    const title = prefix ? '[' + prefix + '] ' + safeTitle : neutral;
    const detail = frist && /^\d{4}-\d\d-\d\d$/.test(date) ? 'fällig am ' + date.split('-').reverse().join('.') : safeTitle;
    let description = prefix ? 'Fall ' + prefix + ' · ' + detail : task ? 'Aufgabe im Betreuungsbüro' : frist ? 'Frist im Betreuungsbüro' : 'Termin im Betreuungsbüro';
    let linkAvailable = false;
    try {
      const base = new URL(process.env.PUBLIC_BASE_URL);
      if (base.protocol === 'https:' && !base.username && !base.password && !base.search && !base.hash) {
        linkAvailable = display !== 'neutral';
        if (linkAvailable && input.includeLink === true) description += '\n' + base.origin + '/#calendar';
      }
    } catch (_) { /* Ohne freigegebene HTTPS-Adresse kein Link. */ }
    return { title,description,location:display !== 'neutral' && input.allowLocation === true && !task && !frist ? String(input.location || '') : '',
      display,caseCode:display === 'neutral' ? '' : code,linkAvailable };
  }
  const api = { policy,list,preview,save,target,describe,caseCode,reserve };
  cache.set(db,api);
  return api;
}
module.exports = { create,identity,capabilities,hash,fail };
