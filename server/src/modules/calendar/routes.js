// Kalender (Phase 7, Plan Abschnitt AB/AE) - Termine sind buerobezogen sichtbar (wie Faelle), nicht
// privat je Nutzer. Gleiche granulare Rechte wie Falldokumentation/Kontakte wiederverwendet
// (requireViewCases/requireEditCases), da Termine typischerweise fallbezogen sind (Personenname im
// Titel, siehe Client-seitiges Fall-Filtering) statt eine eigene Rechte-Spalte fuer dieses eine
// Feature einzufuehren. Seit Plan Abschnitt AE koennen MEHRERE Kalenderverbindungen gleichzeitig
// aktiv sein (Nextcloud/iCloud/Google/Microsoft) - die eigentliche Provider-Verzweigung lebt in
// calendar-sync.js, hier nur noch die Datenbank-Ablage und Auswahl DER richtigen Verbindung.

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_ROOT: DEFAULT_DATA_ROOT } = require('../../config/paths');
const db = require('../../database/index');
const { requireAuth, requireViewCases, requireEditCases } = require('../../middleware/authentication');
const sync = require('./sync');
const plan = require('./plan-links');
const privacy = require('./privacy').create(db);
const statusWrite = require('./status-sync').exclusive('event');
const sourcePreferences = require('./source-preferences').create(db);
const syncRunner = require('../sync/runner');
const { createModuleFiles } = require('../documents/module-files');
const {
  nurSichtbareNachLabel,
  fallZuordnung,
  darfBearbeiten,
  darfZuordnungSehen,
  darfZuordnungBearbeiten
} = require('../cases/case-visibility');
const moduleFiles = createModuleFiles({ db, documents: require('../documents/routes').intern });

const router = express.Router();
router.use(requireAuth);
// Echtzeit (2026-07-19): erfolgreiche Schreiboperationen an alle Fenster/Nutzer melden.
router.use(require('../office/events').middleware('calendar', /^(?!\/(?:preview|deadlines)(?:\/|$))/i));

function respond(fn) {
  return (req,res) => {
    try { res.json(fn(req)); }
    catch(error) { res.status(error.status || 500).json({error:error.status ? error.message : 'Kalenderprüfung nicht verfügbar.'}); }
  };
}
router.get('/privacy',requireViewCases,respond(req=>({
  canManage:!!req.session.isAdmin,targets:privacy.list(req.session.userId)
})));
router.put('/privacy',require('../../middleware/authentication').requireAdmin,respond(req=>({
  target:privacy.save(req.session.userId,req.body || {})
})));
router.post('/preview',requireViewCases,respond(req=>{
  const {kind,connectionId,calendarRef,caseId} = req.body || {};
  if (!['event','task'].includes(kind)) require('./privacy').fail('Eintragsart fehlt.');
  plan.member(req.session.userId,caseId || '',false);
  const {target} = sourcePreferences.resolve(req.session.userId,kind,connectionId,calendarRef);
  const input = {...req.body,connectionId:target?.connectionId || '',calendarRef:target?.calendarRef || ''};
  return {target:privacy.describe(target),preview:privacy.preview(input,req.session.userId)};
}));
router.get('/sync-review',requireViewCases,respond(req=>({items:plan.review(req.session.userId)})));
router.post('/sync-review/:kind/:id',requireViewCases,requireEditCases,respond(req=>{
  plan.resolve(req.session.userId,req.params.kind,req.params.id,req.body || {});
  return {ok:true};
}));
const deadlineRoute = '/deadlines/:caseId/:id';
const overview = require('./overview-status');
router.get(deadlineRoute,requireViewCases,respond(req=>overview.readDeadline(req.params.caseId,req.params.id,req.session.userId)));
router.put(deadlineRoute,requireViewCases,requireEditCases,overview.handler(null,true));
router.delete(deadlineRoute,requireViewCases,requireEditCases,overview.handler(null,true));

// Nur lesender Altbestands-Fallback; neue Terminanlagen werden zentral als doc_files gespeichert.
const DATA_ROOT = path.resolve(DEFAULT_DATA_ROOT);
const ATTACHMENTS_DIR = path.join(DATA_ROOT, 'calendar-event-attachments');
function attachmentFilePath(eventId, attId) { return path.join(ATTACHMENTS_DIR, eventId, attId); }

const listStmt = db.prepare('SELECT * FROM live_calendar_events ORDER BY start_at');
// Multi-User-Sichtbarkeit (Nutzerwunsch): jeder sieht öffentliche (büroweite) Termine + die eigenen
// privaten (owner_user_id = ich). Private Termine anderer Nutzer bleiben verborgen.
const listVisibleStmt = db.prepare("SELECT * FROM live_calendar_events WHERE visibility = 'public' OR owner_user_id = ? ORDER BY start_at");
const getStmt = db.prepare('SELECT * FROM live_calendar_events WHERE id = ?');
const insertStmt = db.prepare(`
  INSERT INTO calendar_events (id, title, description, location, online_url, color, start_at, end_at, all_day, recurrence_rule, case_id, case_label, reminder_at, source, connection_id, calendar_ref, external_uid, external_href, external_etag, owner_user_id, visibility, updated_by)
  VALUES (@id, @title, @description, @location, @onlineUrl, @color, @startAt, @endAt, @allDay, @recurrenceRule, @caseId, @caseLabel, @reminderAt, @source, @connectionId, @calendarRef, @externalUid, @externalHref, @externalEtag, @ownerUserId, @visibility, @userId)
`);
const updateStmt = db.prepare(`
  UPDATE calendar_events SET title=@title, description=@description, location=@location, online_url=@onlineUrl, color=@color, start_at=@startAt, end_at=@endAt,
    all_day=@allDay, recurrence_rule=@recurrenceRule, case_id=@caseId, case_label=@caseLabel, reminder_at=@reminderAt, external_uid=@externalUid, external_href=@externalHref, external_etag=@externalEtag, updated_at=datetime('now'), updated_by=@userId
  WHERE id=@id
`);
const deleteStmt = db.prepare('DELETE FROM calendar_events WHERE id = ?');
const getConnectionStmt = db.prepare('SELECT * FROM calendar_connections WHERE id = ?');
const listAttachmentsStmt = db.prepare('SELECT * FROM calendar_event_attachments WHERE event_id = ? ORDER BY created_at');
const getAttachmentStmt = db.prepare('SELECT * FROM calendar_event_attachments WHERE id = ? AND event_id = ?');
const insertAttachmentStmt = db.prepare(`
  INSERT INTO calendar_event_attachments (id, event_id, filename, mime_type, size, created_by)
  VALUES (@id, @eventId, @filename, @mimeType, @size, @userId)
`);
const deleteAttachmentStmt = db.prepare('DELETE FROM calendar_event_attachments WHERE id = ? AND event_id = ?');
const deleteAttachmentsForEventStmt = db.prepare('DELETE FROM calendar_event_attachments WHERE event_id = ?');
const setAttachmentFilenameStmt = db.prepare('UPDATE calendar_event_attachments SET filename = ? WHERE id = ? AND event_id = ?');

function publicEvent(row) {
  const assignment = fallZuordnung(row.case_id, row.case_label);
  return {
    ...plan.fields('event',row,assignment),
    ...require('./series').fields(row), statusVersion:require('./overview-status').version(row,assignment.caseId),
    id: row.id, title: row.title, description: row.description, location: row.location, onlineUrl: row.online_url || '',
    color: row.color || '', startAt: row.start_at, endAt: row.end_at, allDay: !!row.all_day, recurrenceRule: row.recurrence_rule || '',
    caseId: assignment.caseId, caseLabel: assignment.caseLabel,
    reminderAt: row.reminder_at || '', source: row.source, connectionId: row.connection_id || null, calendarRef: row.calendar_ref || '',
    visibility: row.visibility === 'private' ? 'private' : 'public', ownerUserId: row.owner_user_id == null ? null : row.owner_user_id,
    updatedAt: row.updated_at
  };
}
function publicAttachment(row) {
  return { id: row.id, filename: row.filename, mimeType: row.mime_type, size: row.size, createdAt: row.created_at };
}

function itemVisible(row, session) {
  if (!row || !session || !session.userId) return false;
  return row.visibility !== 'private'
    || Number(row.owner_user_id) === Number(session.userId);
}

function connectionVisible(row, session) {
  if (!row || !session || !session.userId) return false;
  return row.visibility !== 'private'
    || Number(row.owner_user_id) === Number(session.userId);
}

function assignmentForUpdate(body, row) {
  const hasId = Object.prototype.hasOwnProperty.call(body, 'caseId');
  const hasLabel = Object.prototype.hasOwnProperty.call(body, 'caseLabel');
  if (hasId) return fallZuordnung(body.caseId, hasLabel ? body.caseLabel : row.case_label);
  if (hasLabel) {
    if (String(body.caseLabel || '').trim() === String(row.case_label || '').trim()) {
      return fallZuordnung(row.case_id, body.caseLabel);
    }
    return fallZuordnung('', body.caseLabel);
  }
  return fallZuordnung(row.case_id, row.case_label);
}

function rejectInvalidAssignment(res, assignment) {
  if (assignment.invalidId) {
    res.status(400).json({ error: 'Die angegebene Fall-ID existiert nicht.' });
    return true;
  }
  if (assignment.ambiguous) {
    res.status(409).json({
      error: 'Die Fallbezeichnung ist mehrfach vorhanden. Bitte den Fall ausdrücklich über seine ID auswählen.'
    });
    return true;
  }
  return false;
}

router.get('/events', requireViewCases, (req, res) => {
  const visible = nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId));
  res.json({ events: visible.map(publicEvent) });
});

// v189: Sammelabruf der Anlagen-Metadaten. Gemessen: 110 Einzelabrufe je Seitenaufbau,
// zusammen über 834 s aufsummierter Wartezeit - siehe /api/todos/attachments-map für den
// Zwilling. Gefiltert auf genau die Termine, die GET /events ohnehin herausgibt.
// MUSS vor '/events/:id/attachments' stehen? Nein - andere Segmentzahl. Die Nähe zur
// Listenroute ist Absicht: beide antworten aus derselben Sichtbarkeitsmenge.
const listAllAttachmentsStmt = db.prepare('SELECT * FROM calendar_event_attachments ORDER BY created_at');
router.get('/events/attachments-map', requireViewCases, (req, res) => {
  const sichtbar = new Set(
    nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId)).map((e) => e.id)
  );
  const map = {};
  for (const row of listAllAttachmentsStmt.all()) {
    if (!sichtbar.has(row.event_id)) continue;
    (map[row.event_id] = map[row.event_id] || []).push(publicAttachment(row));
  }
  res.json({ map });
});

// Aktive Kalenderverbindungen fuer die Speicherort-Auswahl bei Termin-/Aufgabenerstellung
// (Nutzerwunsch). Bewusst NUR die minimalen Anzeigefelder AKTIVER Verbindungen - keine Secrets/
// Konfigdetails (die vollstaendige, admin-geschuetzte Liste liegt unter /api/admin/calendar-
// connections). Ueber requireViewCases erreichbar, da genau diese Nutzer Termine/Aufgaben anlegen.
const listEnabledConnStmt = db.prepare("SELECT id, provider, display_name, owner_user_id, visibility FROM calendar_connections WHERE enabled = 1 ORDER BY display_name");
// Ausgewaehlte Kalender/Aufgabenlisten je Verbindung (mit Farbe) - fuer die Sichtbarkeits-Haekchen +
// Farbpunkte in Kalender-/Aufgaben-Ansicht (Nutzerwunsch mehrere Kalender je Konto).
router.get('/connections', requireViewCases, (req, res) => {
  const uid = req.session.userId;
  // Nur Verbindungen, deren Termine/Aufgaben fuer diesen Nutzer sichtbar sind (public ODER eigene) -
  // deckungsgleich mit listVisibleStmt.
  const conns = listEnabledConnStmt.all().filter((c) => (c.visibility !== 'private') || c.owner_user_id === uid);
  const lists = ['event', 'task'].flatMap(kind => sourcePreferences.targets(uid, kind));
  const otherLists = db.prepare("SELECT id, connection_id AS connectionId, remote_id AS calendarRef, kind, name, color FROM connection_calendars WHERE kind NOT IN ('event', 'task') AND selected = 1").all();
  res.json({ connections: conns.map((c) => ({
    id: c.id, provider: c.provider, displayName: c.display_name || c.provider,
    calendars: lists.concat(otherLists).filter(t => t.connectionId === c.id).map(t => ({ id: t.id, kind: t.kind, remoteId: t.calendarRef, name: t.name, color: t.color }))
  })), sourcePreferences: sourcePreferences.get(uid) });
});

router.put('/source-preferences', requireViewCases, (req, res) => {
  try {
    const prefs = sourcePreferences.save(req.session.userId, req.body?.prefs);
    try { require('../documents/materializations').current()?.markOfficeDirty(); } catch (_) { /* Periodischer Scanner übernimmt. */ }
    const resumed=overview.resumeDeadlines(req.session.userId);
    res.json({ prefs,resumed });
  }
  catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

router.post('/events', requireEditCases, async (req, res) => {
  const {
    title, description, location, onlineUrl, color, startAt, endAt, allDay,
    recurrenceRule, caseId, caseLabel, connectionId, calendarRef, reminderAt
  } = req.body || {};
  if (!title || !startAt) return res.status(400).json({ error: 'Titel und Start erforderlich.' });
  const assignment = fallZuordnung(caseId, caseLabel);
  if (rejectInvalidAssignment(res, assignment)) return;
  if (assignment.caseId && !darfBearbeiten(req.session, assignment.caseId)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const id = crypto.randomUUID();
  const row = {
    id, title: String(title), description: description || '', location: location || '', onlineUrl: onlineUrl || '', color: color || '',
    startAt, endAt: endAt || startAt, allDay: allDay ? 1 : 0, recurrenceRule: recurrenceRule || '',
    caseId: assignment.caseId, caseLabel: assignment.caseLabel, reminderAt: reminderAt || '',
    source: 'local', connectionId: null, calendarRef: '', externalUid: '', externalHref: '', externalEtag: '',
    ownerUserId: null, visibility: 'public', userId: req.session.userId
  };
  try {
    const destination = sourcePreferences.resolve(req.session.userId, 'event', connectionId, calendarRef);
    const saved = await plan.saveNew('event',req.body,row,destination,insertStmt);
    const result = publicEvent(saved);
    res.status(201).json({ event:result, syncPending:result.syncStatus==='pending' });
  } catch (error) {
    res.status(error.status || 500).json({error:error.status ? error.message : 'Speicherung nicht bestätigt. Bitte prüfen.'});
  }
});

router.put('/events/:id', requireEditCases, statusWrite(async (req, res) => {
  const row = getStmt.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(row, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const currentAssignment = fallZuordnung(row.case_id, row.case_label);
  if (!darfZuordnungBearbeiten(req.session, currentAssignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const body = req.body || {};
  const {
    title, description, location, onlineUrl, color, startAt, endAt,
    allDay, recurrenceRule, reminderAt
  } = body;
  const assignment = assignmentForUpdate(body, row);
  if (rejectInvalidAssignment(res, assignment)) return;
  if (assignment.caseId && !darfBearbeiten(req.session, assignment.caseId)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const next = {
    id: row.id, title: title != null ? String(title) : row.title, description: description != null ? description : row.description,
    location: location != null ? location : row.location, onlineUrl: onlineUrl != null ? onlineUrl : (row.online_url || ''),
    color: color != null ? color : (row.color || ''),
    startAt: startAt || row.start_at, endAt: endAt || row.end_at,
    allDay: allDay != null ? (allDay ? 1 : 0) : row.all_day, recurrenceRule: recurrenceRule != null ? recurrenceRule : (row.recurrence_rule || ''),
    caseId: assignment.caseId, caseLabel: assignment.caseLabel,
    reminderAt: reminderAt != null ? reminderAt : (row.reminder_at || ''),
    externalUid: row.external_uid, externalHref: row.external_href, externalEtag: row.external_etag,
    userId: req.session.userId
  };
  try { plan.saveUpdate('event',body,row,next,updateStmt); }
  catch (error) { return res.status(error.status || 500).json({error:error.status ? error.message : 'Aktualisierung nicht bestätigt. Bitte prüfen.'}); }
  try {
    for (const attachment of listAttachmentsStmt.all(row.id)) {
      const moved = moduleFiles.moveTo({
        module: 'calendar-attachment', ownerId: row.id, slot: attachment.id,
        caseId: next.caseId, caseLabel: next.caseLabel, filename: attachment.filename,
        date: next.startAt || row.created_at
      });
      if (moved && moved.row && moved.row.name !== attachment.filename) {
        setAttachmentFilenameStmt.run(moved.row.name, attachment.id, row.id);
      }
    }
  } catch (error) {
    return res.status(409).json({ error: 'Termin wurde aktualisiert, seine Anlagen konnten aber nicht vollständig nachgezogen werden: ' + (error.message || error) });
  }
  res.json({ event: publicEvent(getStmt.get(row.id)) });
}));

router.delete('/events/:id', requireEditCases, statusWrite(async (req, res) => {
  const row = getStmt.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(row, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(row.case_id, row.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  try { plan.allowDelete('event',row,req.body,req.session.userId); }
  catch (error) { return res.status(error.status || 500).json({error:error.status ? error.message : 'Löschung nicht bestätigt. Bitte prüfen.'}); }
  for (const att of listAttachmentsStmt.all(row.id)) {
    moduleFiles.unlink('calendar-attachment', row.id, att.id);
    try { fs.unlinkSync(attachmentFilePath(row.id, att.id)); } catch (_e) { /* Legacy-Fallback */ }
  }
  deleteAttachmentsForEventStmt.run(row.id);
  deleteStmt.run(row.id);
  res.json({ ok: true });
}));

// ===== Anlagen an Termine (Nutzerwunsch) - dasselbe Base64-in-JSON-Muster wie
// routes/cases.js' Dokumenten-Zwischenspeicher (kein zusaetzliches multipart/form-data-Paket noetig).
router.get('/events/:id/attachments', requireViewCases, (req, res) => {
  const event = getStmt.get(req.params.id);
  if (!event) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(event, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(event.case_id, event.case_label);
  if (!darfZuordnungSehen(req.session, assignment)) {
    return res.status(403).json({ error: 'Dieser Fall ist Ihrem Konto nicht zugeordnet.' });
  }
  res.json({ attachments: listAttachmentsStmt.all(req.params.id).map(publicAttachment) });
});
router.post('/events/:id/attachments', requireEditCases, async (req, res) => {
  const { id } = req.params;
  const event = getStmt.get(id);
  if (!event) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(event, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(event.case_id, event.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const { filename, mimeType, dataBase64 } = req.body || {};
  if (!filename || !dataBase64) return res.status(400).json({ error: 'Dateiname und Inhalt erforderlich.' });
  let bytes;
  try { bytes = Buffer.from(dataBase64, 'base64'); } catch (_e) { return res.status(400).json({ error: 'Ungültige Dateidaten.' }); }
  if (bytes.length > 25 * 1024 * 1024) return res.status(413).json({ error: 'Datei ist zu groß (maximal 25 MB).' });
  const attId = crypto.randomUUID();
  try {
    await moduleFiles.storeAsync({
      module: 'calendar-attachment', ownerId: id, slot: attId,
      caseId: assignment.caseId, caseLabel: assignment.caseLabel,
      filename, mimeType: mimeType || 'application/octet-stream', bytes,
      createdBy: req.session.userId, date: event.start_at || event.created_at,
      detail: { eventId: id, attachmentId: attId }
    }, moduleFiles.guard(req, 'editCases', assignment.caseId, session => {
      const current = getStmt.get(id);
      return itemVisible(current, session) && current.case_id === event.case_id && current.case_label === event.case_label &&
        darfZuordnungBearbeiten(session, fallZuordnung(current.case_id, current.case_label));
    }), central => {
      insertAttachmentStmt.run({ id: attId, eventId: id, filename: central.name, mimeType: mimeType || 'application/octet-stream', size: bytes.length, userId: req.session.userId });
    });
  } catch (error) {
    return res.status(500).json({ error: 'Terminanlage konnte nicht sicher im Dokumentenspeicher abgelegt werden: ' + (error.message || error) });
  }
  res.status(201).json({ attachment: publicAttachment(getAttachmentStmt.get(attId, id)) });
});
router.get('/events/:id/attachments/:attId', requireViewCases, async (req, res) => {
  const { id, attId } = req.params;
  const event = getStmt.get(id);
  if (!event) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(event, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(event.case_id, event.case_label);
  if (!darfZuordnungSehen(req.session, assignment)) {
    return res.status(403).json({ error: 'Dieser Fall ist Ihrem Konto nicht zugeordnet.' });
  }
  const row = getAttachmentStmt.get(attId, id);
  if (!row) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  const central = moduleFiles.resolve('calendar-attachment', id, attId, false);
  const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'viewCases', assignment.caseId, session => {
      const current = getStmt.get(id);
      return getAttachmentStmt.get(attId, id) && itemVisible(current, session) && current.case_id === event.case_id && current.case_label === event.case_label &&
        darfZuordnungSehen(session, fallZuordnung(current.case_id, current.case_label));
    }));
  if (remote === false) return;
  const filePath = remote ? null : (central && central.filePath) || attachmentFilePath(id, attId);
  if (!remote && !fs.existsSync(filePath)) return res.status(404).json({ error: 'Datei nicht mehr auf dem Server vorhanden.' });
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(row.filename)}"`);
  if (remote) return res.end(remote);
  fs.createReadStream(filePath).pipe(res);
});
router.delete('/events/:id/attachments/:attId', requireEditCases, (req, res) => {
  const { id, attId } = req.params;
  const event = getStmt.get(id);
  if (!event) return res.status(404).json({ error: 'Termin nicht gefunden.' });
  if (!itemVisible(event, req.session)) {
    return res.status(403).json({ error: 'Dieser private Termin gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(event.case_id, event.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  if (!getAttachmentStmt.get(attId, id)) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  deleteAttachmentStmt.run(attId, id);
  moduleFiles.unlink('calendar-attachment', id, attId);
  try { fs.unlinkSync(attachmentFilePath(id, attId)); } catch (_e) { /* ignore */ }
  res.json({ ok: true });
});

// Zieht Termine von ALLEN aktiven Kalenderverbindungen - die eigentliche Abgleich-Logik lebt seit
// dem automatischen Minutentakt-Sync in sync-runner.js (ein Codepfad fuer Route UND Timer).
router.post('/sync', requireEditCases, async (req, res) => {
  const result = await syncRunner.syncEvents(req.session.userId);
  if (!result.ran) return res.status(400).json({ error: 'Keine aktive Kalenderverbindung vorhanden.' });
  const visible = nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId));
  res.json({ events: visible.map(publicEvent), errors: result.errors });
});

module.exports = router;
module.exports.publicEvent = publicEvent;
