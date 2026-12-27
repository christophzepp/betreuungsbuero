// Aufgabenverwaltung (Phase 7, Plan Abschnitt AB/AE) - analog zu routes/calendar.js aufgebaut
// (buerobezogen sichtbar, gleiche Rechte-Middleware, gleiche Mehrfach-Verbindungs-Dispatch-Schicht
// ueber calendar-sync.js). Siehe dortige Kommentare fuer die grundlegenden Entscheidungen.

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DATA_ROOT: DEFAULT_DATA_ROOT } = require('../../config/paths');
const db = require('../../database/index');
const { requireAuth, requireViewCases, requireEditCases } = require('../../middleware/authentication');
const sync = require('./sync');
const plan = require('./plan-links');
const overview = require('./overview-status');
const statusWrite = require('./status-sync').exclusive('task');
const sourcePreferences = require('./source-preferences').create(db);
const syncRunner = require('../sync/runner');
const officeEvents = require('../office/events');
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
router.use(officeEvents.middleware('todos', /^(?!\/[^/]+\/status\/?$)/i));

// Nur lesender Altbestands-Fallback; neue Aufgabenanlagen werden zentral als doc_files gespeichert.
const DATA_ROOT = path.resolve(DEFAULT_DATA_ROOT);
const ATTACHMENTS_DIR = path.join(DATA_ROOT, 'todo-attachments');
function attachmentFilePath(todoId, attId) { return path.join(ATTACHMENTS_DIR, todoId, attId); }

const listStmt = db.prepare('SELECT * FROM live_todos ORDER BY (due_at = \'\'), due_at');
// Multi-User-Sichtbarkeit (Nutzerwunsch): öffentliche (büroweite) Aufgaben + eigene private.
const listVisibleStmt = db.prepare("SELECT * FROM live_todos WHERE visibility = 'public' OR owner_user_id = ? ORDER BY (due_at = ''), due_at");
const getStmt = db.prepare('SELECT * FROM live_todos WHERE id = ?');
const insertStmt = db.prepare(`
  INSERT INTO todos
    (id, title, description, due_at, start_at, done, priority, recurrence_rule, case_label,
     item_type, case_id, source_type, source_id, source_module, source_ref,
     source, connection_id, calendar_ref, external_uid, external_href, external_etag,
     owner_user_id, visibility, updated_by)
  VALUES
    (@id, @title, @description, @dueAt, @startAt, @done, @priority, @recurrenceRule, @caseLabel,
     @itemType, @caseId, @sourceType, @sourceId, @sourceModule, @sourceRef,
     @source, @connectionId, @calendarRef, @externalUid, @externalHref, @externalEtag,
     @ownerUserId, @visibility, @userId)
`);
const updateStmt = db.prepare(`
  UPDATE todos SET title=@title, description=@description, due_at=@dueAt, start_at=@startAt, done=@done, priority=@priority, recurrence_rule=@recurrenceRule,
    case_label=@caseLabel, item_type=@itemType, case_id=@caseId, source_type=@sourceType, source_id=@sourceId,
    source_module=@sourceModule, source_ref=@sourceRef, external_uid=@externalUid, external_href=@externalHref,
    external_etag=@externalEtag, updated_at=datetime('now'), updated_by=@userId
  WHERE id=@id
`);
const deleteStmt = db.prepare('DELETE FROM todos WHERE id = ?');
const getConnectionStmt = db.prepare('SELECT * FROM calendar_connections WHERE id = ?');
const listAttachmentsStmt = db.prepare('SELECT * FROM todo_attachments WHERE todo_id = ? ORDER BY created_at');
const getAttachmentStmt = db.prepare('SELECT * FROM todo_attachments WHERE id = ? AND todo_id = ?');
const insertAttachmentStmt = db.prepare(`
  INSERT INTO todo_attachments (id, todo_id, filename, mime_type, size, created_by)
  VALUES (@id, @todoId, @filename, @mimeType, @size, @userId)
`);
const deleteAttachmentStmt = db.prepare('DELETE FROM todo_attachments WHERE id = ? AND todo_id = ?');
const deleteAttachmentsForTodoStmt = db.prepare('DELETE FROM todo_attachments WHERE todo_id = ?');
const setAttachmentFilenameStmt = db.prepare('UPDATE todo_attachments SET filename = ? WHERE id = ? AND todo_id = ?');
const syncDocumentFollowupStmt = db.prepare(`
  UPDATE doc_files SET resubmit_at = @dueAt, resubmit_note = @description, updated_at = datetime('now')
   WHERE id = @sourceId AND deleted_at = ''
`);
const clearDocumentFollowupStmt = db.prepare(`
  UPDATE doc_files SET resubmit_at = '', resubmit_note = '', updated_at = datetime('now')
   WHERE id = ?
`);

function normalizeItemType(value, title, description) {
  const explicit = String(value || '').trim().toLowerCase();
  if (explicit === 'task' || explicit === 'followup' || explicit === 'deadline') return explicit;
  if (/^\s*wiedervorlage\s*:/i.test(String(title || '')) || /\[wiedervorlage\]/i.test(String(description || ''))) return 'followup';
  if (/^\s*frist\s*:/i.test(String(title || ''))) return 'deadline';
  return 'task';
}

const documentSource=db.prepare("SELECT area,case_id,visibility,resubmit_at,resubmit_note FROM live_doc_files WHERE id=? AND deleted_at=''");
function checkDocument(todo,actor,previous) {
  const {writer,fail}=require('./status-sync');
  if (previous?.source_type==='document' && (todo.sourceType!=='document' || todo.sourceId!==previous.source_id)) {
    fail('Dokumentbezug im Ursprungsmodul ändern.');
  }
  if (todo.sourceType!=='document' || !todo.sourceId) return;
  const file=documentSource.get(todo.sourceId);
  // Ältere Module hinterlegen externe Dokumentkennungen ausschließlich als
  // Referenz. Diese lösen keine Änderung in der internen Ablage aus.
  if (!file) return;
  const auth=writer(actor,todo.caseId);
  if (!auth.documents || file.visibility==='admin' && !auth.isAdmin ||
      !require('../documents/routes').intern.scopePruefen(auth,file.area,file.case_id).ok ||
      todo.caseId!==(file.area==='case'?file.case_id:'')) fail('Keine Berechtigung für das verknüpfte Dokument.',403);
  if (todo.itemType!=='followup' || previous && previous.source_type!=='document') fail('Dokumentbezug im Ursprungsmodul ändern.');
  if (db.prepare("SELECT 1 FROM live_todos WHERE source_type='document' AND source_id=? AND id<>? AND done=0").get(todo.sourceId,todo.id) ||
      (!previous || previous.done ? !!file.resubmit_at : file.resubmit_at!==previous.due_at.slice(0,10) ||
        file.resubmit_note!==previous.description.slice(0,500))) fail('Wiedervorlage am Dokument wurde geändert. Bitte aktualisieren.');
}
function syncDocumentFollowup(todo, remove) {
  if (!todo || todo.sourceType !== 'document' || !todo.sourceId || !documentSource.get(todo.sourceId)) return;
  if (remove || todo.done) {
    const result = clearDocumentFollowupStmt.run(todo.sourceId);
    if (result.changes) officeEvents.emit('documents', { method: remove ? 'DELETE' : 'PUT', sourceId: todo.sourceId });
    return;
  }
  const dueAt = String(todo.dueAt || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
    clearDocumentFollowupStmt.run(todo.sourceId);
    return;
  }
  const result = syncDocumentFollowupStmt.run({
    sourceId: todo.sourceId,
    dueAt,
    description: String(todo.description || '').slice(0, 500)
  });
  if (result.changes) officeEvents.emit('documents', { method: 'PUT', sourceId: todo.sourceId });
}

function publicTodo(row) {
  const assignment = fallZuordnung(row.case_id, row.case_label);
  return {
    ...plan.fields('task',row,assignment),
    id: row.id, title: row.title, description: row.description, dueAt: row.due_at, startAt: row.start_at || '',
    done: !!row.done, priority: row.priority, recurrenceRule: row.recurrence_rule || '',
    caseLabel: assignment.caseLabel,
    itemType: normalizeItemType(row.item_type, row.title, row.description), caseId: assignment.caseId,
    sourceType: row.source_type || '', sourceId: row.source_id || '',
    sourceModule: row.source_module || '', sourceRef: row.source_ref || '',
    source: row.source, connectionId: row.connection_id || null, calendarRef: row.calendar_ref || '',
    visibility: row.visibility === 'private' ? 'private' : 'public', ownerUserId: row.owner_user_id == null ? null : row.owner_user_id,
    updatedAt: row.updated_at, statusVersion: overview.version(row, assignment.caseId)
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

router.get('/', requireViewCases, (req, res) => {
  const visible = nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId));
  res.json({ todos: visible.map(publicTodo) });
});

// v189: Zwilling zu /api/calendar/events/attachments-map. Gemessen: 55 Einzelabrufe je
// Seitenaufbau. Gefiltert auf genau die Aufgaben, die GET / ohnehin herausgibt.
const listAllAttachmentsStmt = db.prepare('SELECT * FROM todo_attachments ORDER BY created_at');
router.get('/attachments-map', requireViewCases, (req, res) => {
  const sichtbar = new Set(
    nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId)).map((t) => t.id)
  );
  const map = {};
  for (const row of listAllAttachmentsStmt.all()) {
    if (!sichtbar.has(row.todo_id)) continue;
    (map[row.todo_id] = map[row.todo_id] || []).push(publicAttachment(row));
  }
  res.json({ map });
});

router.post('/', requireEditCases, async (req, res) => {
  const {
    title, description, dueAt, startAt, priority, recurrenceRule, caseLabel, caseId,
    itemType, sourceType, sourceId, sourceModule, sourceRef, connectionId, calendarRef
  } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Titel erforderlich.' });
  // Eine ausdrücklich neu angelegte Wiedervorlage muss auf den Vorgang zeigen, der später erneut
  // geprüft werden soll. Titelpräfixe alter Sicherungen werden weiterhin als Altbestand importiert;
  // moderne Clients senden itemType='followup' und müssen deshalb die Quellenfelder mitliefern.
  if (
    String(itemType || '').trim().toLowerCase() === 'followup'
    && (
      !String(sourceType || '').trim()
      || (!String(sourceId || '').trim() && !String(sourceRef || '').trim())
    )
  ) {
    return res.status(400).json({
      error: 'Für eine Wiedervorlage muss ein verknüpftes Element ausgewählt werden.'
    });
  }
  const assignment = fallZuordnung(caseId, caseLabel);
  if (rejectInvalidAssignment(res, assignment)) return;
  if (assignment.caseId && !darfBearbeiten(req.session, assignment.caseId)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const id = crypto.randomUUID();
  const row = {
    id, title: String(title), description: description || '', dueAt: dueAt || '', startAt: startAt || '', done: 0,
    priority: priority || 'normal', recurrenceRule: recurrenceRule || '',
    caseLabel: assignment.caseLabel,
    itemType: normalizeItemType(itemType, title, description), caseId: assignment.caseId,
    sourceType: sourceType || '', sourceId: sourceId || '', sourceModule: sourceModule || '', sourceRef: sourceRef || '',
    source: 'local', connectionId: null, calendarRef: '', externalUid: '', externalHref: '', externalEtag: '',
    ownerUserId: null, visibility: 'public', userId: req.session.userId
  };
  try {
    const destination = sourcePreferences.resolve(req.session.userId, 'task', connectionId, calendarRef);
    const saved = await plan.saveNew('task',req.body,row,destination,insertStmt,()=>{
      checkDocument(row,req.session.userId);
    },()=>syncDocumentFollowup(row,false));
    const result = publicTodo(saved);
    res.status(201).json({ todo:result, syncPending:result.syncStatus==='pending' });
  } catch (error) {
    res.status(error.status || 500).json({error:error.status ? error.message : 'Speicherung nicht bestätigt. Bitte prüfen.'});
  }
});

router.patch('/:id/status', requireViewCases, requireEditCases, overview.handler(publicTodo));

router.put('/:id', requireEditCases, statusWrite(async (req, res) => {
  const row = getStmt.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(row, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const currentAssignment = fallZuordnung(row.case_id, row.case_label);
  if (!darfZuordnungBearbeiten(req.session, currentAssignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const body = req.body || {};
  const {
    title, description, dueAt, startAt, done, priority, recurrenceRule, caseLabel, caseId,
    itemType, sourceType, sourceId, sourceModule, sourceRef
  } = body;
  const assignment = row.source_type === 'document'
    ? currentAssignment
    : assignmentForUpdate(body, row);
  if (rejectInvalidAssignment(res, assignment)) return;
  if (assignment.caseId && !darfBearbeiten(req.session, assignment.caseId)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const next = {
    id: row.id, title: title != null ? String(title) : row.title, description: description != null ? description : row.description,
    dueAt: dueAt != null ? dueAt : row.due_at, startAt: startAt != null ? startAt : (row.start_at || ''), done: done != null ? (done ? 1 : 0) : row.done,
    priority: priority != null ? priority : row.priority, recurrenceRule: recurrenceRule != null ? recurrenceRule : (row.recurrence_rule || ''),
    caseLabel: assignment.caseLabel,
    itemType: normalizeItemType(itemType != null ? itemType : row.item_type, title != null ? title : row.title, description != null ? description : row.description),
    caseId: assignment.caseId,
    sourceType: sourceType != null ? sourceType : (row.source_type || ''),
    sourceId: sourceId != null ? sourceId : (row.source_id || ''),
    sourceModule: sourceModule != null ? sourceModule : (row.source_module || ''),
    sourceRef: sourceRef != null ? sourceRef : (row.source_ref || ''),
    externalUid: row.external_uid, externalHref: row.external_href, externalEtag: row.external_etag,
    userId: req.session.userId
  };
  try {
    checkDocument(next,req.session.userId,row);
    plan.saveUpdate('task',body,row,next,updateStmt,()=>syncDocumentFollowup(next,false));
  }
  catch (error) { return res.status(error.status || 500).json({error:error.status ? error.message : 'Aktualisierung nicht bestätigt. Bitte prüfen.'}); }
  try {
    for (const attachment of listAttachmentsStmt.all(row.id)) {
      const moved = moduleFiles.moveTo({
        module: 'todo-attachment', ownerId: row.id, slot: attachment.id,
        caseId: next.caseId, caseLabel: next.caseLabel,
        filename: attachment.filename, date: next.dueAt || next.startAt || row.created_at
      });
      if (moved && moved.row && moved.row.name !== attachment.filename) {
        setAttachmentFilenameStmt.run(moved.row.name, attachment.id, row.id);
      }
    }
  } catch (error) {
    return res.status(409).json({ error: 'Aufgabe wurde aktualisiert, ihre Anlagen konnten aber nicht vollständig nachgezogen werden: ' + (error.message || error) });
  }
  res.json({ todo: publicTodo(getStmt.get(row.id)) });
}));

router.delete('/:id', requireEditCases, statusWrite(async (req, res) => {
  const row = getStmt.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(row, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(row.case_id, row.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  try {
    checkDocument(publicTodo(row),req.session.userId,row);
    plan.allowDelete('task',row,req.body,req.session.userId);
  }
  catch (error) { return res.status(error.status || 500).json({error:error.status ? error.message : 'Löschung nicht bestätigt. Bitte prüfen.'}); }
  for (const att of listAttachmentsStmt.all(row.id)) {
    moduleFiles.unlink('todo-attachment', row.id, att.id);
    try { fs.unlinkSync(attachmentFilePath(row.id, att.id)); } catch (_e) { /* Legacy-Fallback */ }
  }
  deleteAttachmentsForTodoStmt.run(row.id);
  deleteStmt.run(row.id);
  syncDocumentFollowup({
    sourceType: row.source_type || '',
    sourceId: row.source_id || ''
  }, true);
  res.json({ ok: true });
}));

// ===== Anlagen an Aufgaben (Nutzerwunsch) =====
router.get('/:id/attachments', requireViewCases, (req, res) => {
  const todo = getStmt.get(req.params.id);
  if (!todo) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(todo, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(todo.case_id, todo.case_label);
  if (!darfZuordnungSehen(req.session, assignment)) {
    return res.status(403).json({ error: 'Dieser Fall ist Ihrem Konto nicht zugeordnet.' });
  }
  res.json({ attachments: listAttachmentsStmt.all(req.params.id).map(publicAttachment) });
});
router.post('/:id/attachments', requireEditCases, async (req, res) => {
  const { id } = req.params;
  const todo = getStmt.get(id);
  if (!todo) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(todo, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(todo.case_id, todo.case_label);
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
      module: 'todo-attachment', ownerId: id, slot: attId,
      caseId: assignment.caseId, caseLabel: assignment.caseLabel,
      filename, mimeType: mimeType || 'application/octet-stream', bytes,
      createdBy: req.session.userId, date: todo.due_at || todo.start_at || todo.created_at,
      detail: { todoId: id, attachmentId: attId }
    }, moduleFiles.guard(req, 'editCases', assignment.caseId, session => {
      const current = getStmt.get(id);
      return itemVisible(current, session) && current.case_id === todo.case_id && current.case_label === todo.case_label &&
        darfZuordnungBearbeiten(session, fallZuordnung(current.case_id, current.case_label));
    }), central => {
      insertAttachmentStmt.run({ id: attId, todoId: id, filename: central.name, mimeType: mimeType || 'application/octet-stream', size: bytes.length, userId: req.session.userId });
    });
  } catch (error) {
    return res.status(500).json({ error: 'Aufgabenanlage konnte nicht sicher im Dokumentenspeicher abgelegt werden: ' + (error.message || error) });
  }
  res.status(201).json({ attachment: publicAttachment(getAttachmentStmt.get(attId, id)) });
});
router.get('/:id/attachments/:attId', requireViewCases, async (req, res) => {
  const { id, attId } = req.params;
  const todo = getStmt.get(id);
  if (!todo) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(todo, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(todo.case_id, todo.case_label);
  if (!darfZuordnungSehen(req.session, assignment)) {
    return res.status(403).json({ error: 'Dieser Fall ist Ihrem Konto nicht zugeordnet.' });
  }
  const row = getAttachmentStmt.get(attId, id);
  if (!row) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  const central = moduleFiles.resolve('todo-attachment', id, attId, false);
  const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'viewCases', assignment.caseId, session => {
      const current = getStmt.get(id);
      return getAttachmentStmt.get(attId, id) && itemVisible(current, session) && current.case_id === todo.case_id && current.case_label === todo.case_label &&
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
router.delete('/:id/attachments/:attId', requireEditCases, (req, res) => {
  const { id, attId } = req.params;
  const todo = getStmt.get(id);
  if (!todo) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(todo, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(todo.case_id, todo.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  if (!getAttachmentStmt.get(attId, id)) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  deleteAttachmentStmt.run(attId, id);
  moduleFiles.unlink('todo-attachment', id, attId);
  try { fs.unlinkSync(attachmentFilePath(id, attId)); } catch (_e) { /* ignore */ }
  res.json({ ok: true });
});

// Anlage an die verknuepfte Vikunja-/OpenProject-Aufgabe senden (PLAN-AUFGABEN-SYNC, Etappe 5):
// bewusste Einzelaktion ("verknuepfen statt spiegeln") - Dokumente wandern nur auf Knopfdruck in
// ein Zielsystem, nie im Hintergrund.
router.post('/:id/attachments/:attId/send-remote', requireEditCases, async (req, res) => {
  const { id, attId } = req.params;
  const todo = getStmt.get(id);
  if (!todo) return res.status(404).json({ error: 'Aufgabe nicht gefunden.' });
  if (!itemVisible(todo, req.session)) {
    return res.status(403).json({ error: 'Diese private Aufgabe gehört einem anderen Konto.' });
  }
  const assignment = fallZuordnung(todo.case_id, todo.case_label);
  if (!darfZuordnungBearbeiten(req.session, assignment)) {
    return res.status(403).json({ error: 'Sie haben für diesen Fall kein Bearbeitungsrecht.' });
  }
  const att = getAttachmentStmt.get(attId, id);
  if (!att) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  if (!todo.connection_id || !todo.external_uid) {
    return res.status(400).json({ error: 'Diese Aufgabe ist mit keiner Verbindung verknüpft.' });
  }
  const conn = getConnectionStmt.get(todo.connection_id);
  if (!connectionVisible(conn, req.session) || !conn.enabled || !sync.isTaskApiProvider(conn.provider)) {
    return res.status(400).json({ error: 'Anhänge lassen sich nur zu Vikunja-(API)- oder OpenProject-Aufgaben übertragen.' });
  }
  const central = moduleFiles.resolve('todo-attachment', id, attId, false);
  const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'editCases', assignment.caseId, session => {
    const current = getStmt.get(id);
    const destination = getConnectionStmt.get(todo.connection_id);
    return getAttachmentStmt.get(attId, id) && current?.external_uid === todo.external_uid &&
      current?.connection_id === todo.connection_id && connectionVisible(destination, session) &&
      destination.enabled && Object.keys(conn).every(key => conn[key] === destination[key]) &&
      itemVisible(current, session) && current.case_id === todo.case_id && current.case_label === todo.case_label &&
      darfZuordnungBearbeiten(session, fallZuordnung(current.case_id, current.case_label));
  }));
  if (remote === false) return;
  const filePath = remote ? null : (central && central.filePath) || attachmentFilePath(id, attId);
  if (!remote && !fs.existsSync(filePath)) return res.status(404).json({ error: 'Datei nicht mehr auf dem Server vorhanden.' });
  try {
    await sync.taskApiAdapter(conn.provider).uploadAttachment(conn, todo.external_uid, {
      filename: att.filename, mimeType: att.mime_type, bytes: remote || fs.readFileSync(filePath)
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(502).json({ error: error.message || 'Übertragung fehlgeschlagen.' });
  }
});

// Abgleich-Logik lebt seit dem automatischen Minutentakt-Sync in sync-runner.js (ein Codepfad fuer
// Route UND Timer) - dort auch der Fix, dass startAt/recurrenceRule gespiegelter Aufgaben als
// LOKALE Zusatzfelder erhalten bleiben statt bei jedem Pull geleert zu werden.
router.post('/sync', requireEditCases, async (req, res) => {
  const result = await syncRunner.syncTodos(req.session.userId);
  if (!result.ran) return res.status(400).json({ error: 'Keine aktive Kalenderverbindung vorhanden.' });
  const visible = nurSichtbareNachLabel(req.session, listVisibleStmt.all(req.session.userId));
  res.json({ todos: visible.map(publicTodo), errors: result.errors });
});

module.exports = router;
module.exports.publicTodo = publicTodo;
