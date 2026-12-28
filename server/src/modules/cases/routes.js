// Fall-Endpunkte fuer den Online-Modus (Phase 2.1.1): die Datenbank ist die massgebliche Quelle
// (Stammdaten/Berichte/Falldokumentation als JSON je Fall/Bericht/Eintrag), keine Excel-/JSON-
// Dateien mehr auf dem Server. Aenderungen werden nach jedem erfolgreichen Schreiben per
// WebSocket an alle anderen Betrachter desselben Falls verteilt (siehe ws.js).

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const portraitPath = '/:id/portrait';
const { DATA_ROOT } = require('../../config/paths');
const db = require('../../database/index');
const {
  requireAuth, requireCaseManagement, requireAdmin,
  requireViewCases, requireEditCases, requireViewDocuments, requireEditDocuments,
  hasPermission
} = require('../../middleware/authentication');
const { logAction } = require('../../middleware/audit');
const { sichtbareFaelle, darfSehen, darfBearbeiten } = require('./case-visibility');
const { isDemoCaseId } = require('../demo/data-identities');
const pfadSicher = require('../../shared/safe-path');
const mail = require('../mail/service');
const { schuetzePdfAnlagen, kennwortMailInhalt } = require('../mail/pdf-kennwort');
const dokuAttachments = require('../documents/case-note-attachments');
const { createDocumentStorage } = require('../documents/storage');
const documentTaxonomy = require('../documents/taxonomy');
const { createModuleFiles } = require('../documents/module-files');
const documentIntern = require('../documents/routes').intern;
const moduleFiles = createModuleFiles({ db, documents: documentIntern });

const caseDocumentStorage = createDocumentStorage({
  db,
  dataRoot: DATA_ROOT,
  readConfig: () => {
    try {
      const row = db.prepare("SELECT data_json FROM office_json WHERE key='documents_config'").get();
      const cfg = row ? JSON.parse(row.data_json || '{}') : {};
      const neuesLayout = cfg.storageLayout === 'real-folders-v1' || cfg.storageRoot !== undefined;
      return {
        storageRoot: String(cfg.storageRoot || ''),
        legacyBaseDir: String(cfg.legacyBaseDir || (!neuesLayout ? cfg.baseDir : '') || ''),
        caseDirs: cfg.caseDirs && typeof cfg.caseDirs === 'object' ? cfg.caseDirs : {}
      };
    } catch (_error) { return {}; }
  }
});

const { createCaseDeletion, deletionOptions } = require('./delete-case');
const caseDeletion = createCaseDeletion({ db, dataRoot: DATA_ROOT, storage: caseDocumentStorage });
try { caseDeletion.recover(); }
catch (error) { console.error('[case.delete] Ausstehende Dateibereinigung:', error.message); }

// Nur lesender Rückfall für den früheren Dokumenten-Zwischenspeicher des Mail-Editors.
// Neue Berichte/Anlagen werden als doc_files im zentralen Dokumentenspeicher abgelegt.
const DOCUMENTS_DIR = path.join(DATA_ROOT, 'case-documents');
function documentFilePath(caseId, docId) {
  return path.join(DOCUMENTS_DIR, caseId, docId);
}

// Nur lesender Rückfall für Altbestände. Neue Falldokumentationsanlagen werden ausschließlich
// über moduleFiles als doc_files gespeichert; dieser Altpfad darf nicht mehr angelegt werden.
const DOKU_PHOTOS_DIR = path.join(DATA_ROOT, 'case-doku-photos');
const DOKU_PHOTO_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const DOKU_ATTACHMENT_MIME = new Set([
  ...DOKU_PHOTO_MIME,
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/ogg',
  'video/mp4', 'video/quicktime', 'video/webm'
]);
function isAllowedDokuAttachmentMime(type) {
  return DOKU_ATTACHMENT_MIME.has(type) || type.startsWith('image/') || type.startsWith('audio/') || type.startsWith('video/');
}
function dokuPhotoDir(caseId, entryId) {
  return path.join(DOKU_PHOTOS_DIR, caseId, entryId);
}
function safePhotoMeta(photo) {
  const previewDataUrl = String(photo.previewDataUrl || '');
  const safePreview = /^data:image\/(jpeg|png|webp|gif);base64,/i.test(previewDataUrl) && previewDataUrl.length <= 450000
    ? previewDataUrl
    : '';
  const mimeType = String(photo.mimeType || 'application/octet-stream').toLowerCase();
  return {
    id: String(photo.id || ''),
    filename: String(photo.filename || '').slice(0, 255),
    mimeType,
    size: Number(photo.size) || 0,
    uploadedAt: photo.uploadedAt || new Date().toISOString(),
    photoTakenAt: String(photo.photoTakenAt || '').slice(0, 32),
    photoPlace: String(photo.photoPlace || '').slice(0, 160),
    kind: String(photo.kind || (mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('audio/') ? 'audio' : mimeType.startsWith('video/') ? 'video' : 'document')).slice(0, 24),
    ...(safePreview ? { previewDataUrl: safePreview } : {})
  };
}
function dokuPhotoCentral(caseId, entryId, photoId) {
  return moduleFiles.resolve('doku-photo', entryId, photoId, true, caseId);
}
function linkSharedDokuPhoto(rows, photoId, fileId, caseId) {
  for (const candidate of rows || []) {
    if (!dokuAttachments.photoIdsFromRow(candidate).includes(String(photoId))) continue;
    try {
      moduleFiles.linkExisting('doku-photo', candidate.id, photoId, fileId, { caseId: String(caseId || '') });
    } catch (_error) { /* der Integritaetslauf meldet einen unvollstaendigen Verweis */ }
  }
}
function publicDokuEntry(row) {
  const data = JSON.parse(row.data_json);
  if (Array.isArray(data.photos)) data.photos = data.photos.map(safePhotoMeta).filter((p) => p.id);
  return { id: row.id, data };
}

const router = express.Router();
let realtime = null;
function setRealtime(rt) { realtime = rt; require('../contacts/addressbook').setRealtime(rt); }
// v175: req mitgeben, damit die Fensterkennung (X-Window-Id) des Ausloesers durchgereicht
// werden kann - siehe broadcastToCase in ws.js. Ohne req oder ohne Kopfzeile: wie bisher.
function broadcast(caseId, message, req) {
  const vonFenster = (req && typeof req.get === 'function') ? (req.get('X-Window-Id') || null) : null;
  realtime && realtime.broadcastToCase(caseId, message, vonFenster);
}

// contacts lebt NICHT mehr hier - eigene Tabelle case_contacts (Phase 2.2), zeilenweise
// synchronisiert wie case_doku_entries, damit gleichzeitige Bearbeitung VERSCHIEDENER Kontakte
// durch mehrere Nutzer nicht mehr kollidiert (siehe Plan "Phase 2.2", Abschnitt D).
// Plan Abschnitt AL, Phase 2: drei neue Stammdaten-Felder fuer die Betreuungsuebersicht - homePlacement
// (Heimunterbringung/betreutes Wohnen, bisher nur report-lokal in Jahresbericht-Schemata vorhanden),
// takeoverDate (Uebernahme der Betreuung, z.B. bei Betreuerwechsel - unterscheidet sich von
// officeHandoverDate "Uebergabe an Geschaeftsstelle"), nextAccountingDue (naechste Abrechnung faellig
// am). Bestehende Faelle haben diese Felder schlicht nicht gesetzt (leerer String beim Lesen, ueber
// die uebliche "|| ''"-Fallback-Konvention dieser App) - kein Migrationsschritt fuer bereits
// bestehende cases.stammdaten_json noetig.
const EMPTY_STAMMDATEN = JSON.stringify({
  person: {}, care: { taskAreas: [], taskAreaDetails: [], homePlacement: '', takeoverDate: '', nextAccountingDue: '' }, health: {}, benefits: [], identifiers: [],
  insurances: [], banks: [], budget: {}, accommodation: {}, provisions: {}, socialNetwork: [],
  assets: { begin: [], end: [], debtsBegin: [], debtsEnd: [] }, livelihood: { income: [], expenses: [] }, history: [],
  // Handkasse/Kassenbuch (Barbetrag der betreuten Person, Modul 5) + Gesundheitsübersicht (Modul 11).
  // Beide leben unter caseData und werden dadurch automatisch über den Stammdaten-Blob synchronisiert
  // (combinedStammdatenView spreadet ...caseData) - kein eigener Endpunkt/keine eigene Tabelle nötig.
  handkasse: [], healthInfo: {}, approvals: [],
  // exportHistory ("Export- und Versandhistorie") gehoert eigentlich zu state.ui, wird aber im
  // selben JSON-Blob mitgefuehrt (siehe online-realtime-sync-script-v1, combinedStammdatenView()).
  // archives (Dokument-Versionsarchiv, client state.archives) reist seit Runde 13 genauso mit.
  exportHistory: [],
  archives: []
});

const listCasesStmt = db.prepare(`
  SELECT c.id, c.label, c.file_number, c.created_at, c.created_by,
         c.stammdaten_updated_at, c.stammdaten_updated_by, u.display_name AS updated_by_name,
         c.archived, c.archived_at, uo.id AS owner_user_id, uo.display_name AS owner_name,
         json_extract(c.stammdaten_json, '$.person.lastName') AS sd_last_name,
         json_extract(c.stammdaten_json, '$.person.firstName') AS sd_first_name,
         json_extract(c.stammdaten_json, '$.person.birthDate') AS sd_birth_date,
         json_type(c.stammdaten_json, '$.person.photo') = 'text' AND
           substr(json_extract(c.stammdaten_json, '$.person.photo'),1,11) = 'data:image/' AS has_portrait,
         COALESCE(json_array_length(c.stammdaten_json, '$.exportHistory'), 0) AS export_history_count,
         (SELECT COUNT(*) FROM live_case_contacts cc WHERE cc.case_id = c.id) AS contacts_count,
         (SELECT COUNT(*) FROM live_case_reports cr WHERE cr.case_id = c.id) AS reports_count,
         (SELECT COUNT(*) FROM live_case_doku_entries cd WHERE cd.case_id = c.id) AS doku_count
  FROM live_cases c
  LEFT JOIN live_users u ON u.id = c.stammdaten_updated_by
  LEFT JOIN live_users uo ON uo.id = c.owner_user_id
  ORDER BY c.label COLLATE NOCASE
`);
const getCaseStmt = db.prepare('SELECT * FROM live_cases WHERE id = ?');
const insertCaseStmt = db.prepare(`
  INSERT INTO cases (id, label, file_number, created_by, stammdaten_json, stammdaten_updated_by)
  VALUES (@id, @label, @fileNumber, @userId, @stammdatenJson, @userId)
`);
const deleteCaseReportsStmt = db.prepare('DELETE FROM case_reports WHERE case_id = ?');
const deleteCaseDokuStmt = db.prepare('DELETE FROM case_doku_entries WHERE case_id = ?');
const updateStammdatenStmt = db.prepare(`
  UPDATE cases SET stammdaten_json = ?, stammdaten_updated_at = datetime('now'), stammdaten_updated_by = ? WHERE id = ?
`);

const listReportsStmt = db.prepare('SELECT report_id, data_json FROM live_case_reports WHERE case_id = ?');
const getReportStmt = db.prepare('SELECT * FROM live_case_reports WHERE case_id = ? AND report_id = ?');
const deleteReportStmt = db.prepare('DELETE FROM case_reports WHERE case_id = ? AND report_id = ?');
const insertReportStmt = db.prepare(`
  INSERT INTO case_reports (case_id, report_id, data_json, updated_by) VALUES (@caseId, @reportId, @dataJson, @userId)
`);
const updateReportStmt = db.prepare(`
  UPDATE case_reports SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE case_id = ? AND report_id = ?
`);

const listDokuStmt = db.prepare('SELECT id, data_json FROM live_case_doku_entries WHERE case_id = ? ORDER BY created_at');
const insertDokuStmt = db.prepare(`
  INSERT INTO case_doku_entries (id, case_id, data_json, updated_by) VALUES (@id, @caseId, @dataJson, @userId)
`);
// Prüfung und Einfügen im selben SQLite-Statement, auch bei zwei offenen Fenstern.
// Die Quellfassung dient nur der Duplikaterkennung, nie als Berechtigungsnachweis.
const importDokuStmt = db.prepare(`
  INSERT INTO case_doku_entries (id, case_id, data_json, updated_by)
  SELECT @id, @caseId, @dataJson, @userId
  WHERE NOT EXISTS (
    SELECT 1 FROM case_doku_entries WHERE case_id=@caseId
      AND CASE WHEN json_valid(data_json) THEN json_extract(data_json,'$.noteImport.sourceRevision') END=@revision
  )
`);
const updateDokuStmt = db.prepare(`
  UPDATE case_doku_entries SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND case_id = ?
`);
const deleteDokuStmt = db.prepare('DELETE FROM case_doku_entries WHERE id = ? AND case_id = ?');
const getDokuStmt = db.prepare('SELECT * FROM live_case_doku_entries WHERE id = ? AND case_id = ?');

const deleteCaseContactsStmt = db.prepare('DELETE FROM case_contacts WHERE case_id = ?');
const listContactsStmt = db.prepare('SELECT id, data_json, created_at, updated_at FROM live_case_contacts WHERE case_id = ? ORDER BY created_at');
const insertContactStmt = db.prepare(`
  INSERT INTO case_contacts (id, case_id, data_json, updated_by) VALUES (@id, @caseId, @dataJson, @userId)
`);
const updateContactStmt = db.prepare(`
  UPDATE case_contacts SET data_json = ?, updated_at = datetime('now'), updated_by = ? WHERE id = ? AND case_id = ?
`);
const getContactStmt = db.prepare('SELECT * FROM live_case_contacts WHERE id = ? AND case_id = ?');
const deleteContactStmt = db.prepare('DELETE FROM case_contacts WHERE id = ? AND case_id = ?');

const listDocumentsStmt = db.prepare('SELECT * FROM live_case_documents WHERE case_id = ? ORDER BY created_at DESC');
const getDocumentStmt = db.prepare('SELECT * FROM live_case_documents WHERE id = ? AND case_id = ?');
const insertDocumentStmt = db.prepare(`
  INSERT INTO case_documents (id, case_id, filename, mime_type, size, report_id, created_by)
  VALUES (@id, @caseId, @filename, @mimeType, @size, @reportId, @userId)
`);
const deleteDocumentStmt = db.prepare('DELETE FROM case_documents WHERE id = ? AND case_id = ?');
const getFieldAttachmentImportStmt = db.prepare(`
  SELECT i.file_id,f.sha256,f.name,f.mime_type,f.size,f.area,f.case_id,f.cloud_mount_id
    FROM doc_module_import i
    LEFT JOIN live_doc_files f ON f.id=i.file_id AND f.deleted_at=''
   WHERE i.quelle='aussendienst-anlage' AND i.quell_id=?
`);
const rememberFieldAttachmentImportStmt = db.prepare(`
  INSERT INTO doc_module_import(quelle,quell_id,file_id)
  VALUES ('aussendienst-anlage',?,?)
  ON CONFLICT(quelle,quell_id) DO UPDATE SET file_id=excluded.file_id
`);

function caseStammdatenBody(caseId) {
  const row = getCaseStmt.get(caseId);
  return row ? { data: JSON.parse(row.stammdaten_json) } : null;
}

function caseReportsBody(caseId) {
  return {
    reports: listReportsStmt.all(caseId)
      .map((row) => ({ reportId: row.report_id, data: JSON.parse(row.data_json) }))
  };
}

function caseDokuEntriesBody(caseId) {
  return { entries: listDokuStmt.all(caseId).map(publicDokuEntry) };
}

function publicContact(row) {
  const data = JSON.parse(row.data_json);
  return {
    id: row.id,
    data: {
      ...data,
      createdAt: data.createdAt || data.created_at || row.created_at,
      updatedAt: data.updatedAt || data.updated_at || row.updated_at
    }
  };
}

function caseContactsBody(caseId) {
  return { contacts: listContactsStmt.all(caseId).map(publicContact) };
}

function publicDocument(row) {
  return {
    id: row.id, filename: row.filename, mimeType: row.mime_type, size: row.size,
    reportId: row.report_id, createdAt: row.created_at
  };
}

function publicCase(row) {
  return {
    id: row.id,
    label: row.label,
    fileNumber: row.file_number,
    createdAt: row.created_at,
    stammdatenUpdatedAt: row.stammdaten_updated_at,
    stammdatenUpdatedBy: row.stammdaten_updated_by || null,
    stammdatenUpdatedByName: row.updated_by_name || null,
    archived: !!row.archived,
    archivedAt: row.archived_at || null,
    ownerUserId: row.owner_user_id == null ? null : Number(row.owner_user_id),
    ownerName: row.owner_name || null,
    // Für Auswahllisten bei Namensgleichheit: Die Fall-ID bleibt der technische Schlüssel,
    // das Geburtsdatum macht die beiden sichtbaren Optionen unterscheidbar.
    ...(row.sd_birth_date !== undefined ? { birthDate: row.sd_birth_date || '' } : {}),
    // Datenadministration: Bestandsauskunft je Fall (Stammdaten befuellt? Adressbuch-Kontakte?
    // Sicherungsinhalte = Dokumente/Verlauf/Versandhistorie?). Nur listCasesStmt liefert diese
    // Spalten - bei Einzelfall-Antworten (getCaseStmt, SELECT *) bleiben die Felder weg.
    ...(row.contacts_count !== undefined ? {
      hasPortrait: !row.archived && !!row.has_portrait,
      hasStammdaten: !!(String(row.sd_last_name || '').trim() || String(row.sd_first_name || '').trim()),
      contactsCount: row.contacts_count,
      reportsCount: row.reports_count,
      dokuCount: row.doku_count,
      exportHistoryCount: row.export_history_count
    } : {})
  };
}

// Wendet eine Liste von {path, value}-Patches auf ein flaches ODER einfach verschachteltes Objekt
// an (Pfad z.B. "person" fuer Stammdaten-Abschnitte, oder "fields.vorname.value" fuer ein
// einzelnes Berichtsfeld). Erzeugt fehlende Zwischenobjekte, ueberschreibt sonst nur den
// referenzierten Zweig - alle anderen Pfade im Objekt bleiben unberuehrt (siehe Plan,
// Entscheidung "echte gleichzeitige Bearbeitung ohne Umbau der Editor-Oberflaeche").
//
// SICHERHEIT (Audit 2026-07-26, Befund B1): Der frueher hier stehende Walk betrat jedes Segment,
// auch "__proto__". Ein einziger PATCH eines ganz normalen Fall-Bearbeiters -
//   PATCH /api/cases/<id>/stammdaten {"patches":[{"path":"__proto__.label","value":"GEKAPERT"}]}
// - schrieb damit auf Object.prototype und veraenderte das Verhalten ALLER Routen im Prozess
// (am laufenden Server nachgewiesen: der naechste POST /api/cases lieferte label "GEKAPERT").
// Zusammen mit "key in branch" in permissions.js war das eine prozessweite Rechteausweitung.
// Das Schreiben laeuft deshalb jetzt ueber pfad-sicher.js - denselben Helfer, den auch der
// KI-Fernzugriff (mcp-tools.js, KINDS.stammdaten) benutzt, damit die Absicherung nicht zweimal
// implementiert und beim naechsten Umbau an einer Stelle vergessen wird.
// Der Helfer behebt zugleich drei stille Datenverluste dieses Pfades (Listen-Loecher,
// Listenpfad-wird-Objekt, ueberschriebener skalarer Zwischenknoten) - Begruendung dort.
function applyPatches(target, patches) {
  for (const { path, value } of patches || []) {
    if (!path || typeof path !== 'string') continue;
    pfadSicher.setzen(target, path, value);
  }
  return target;
}

router.use(requireAuth);
// Echtzeit (2026-07-19): erfolgreiche Schreiboperationen an alle Fenster/Nutzer melden.
router.use(require('../office/events').middleware('cases', /^(?!.*\/(stammdaten|doku-entries|reports|contacts)(\/|$))/));
// Automatische Stammdatenabbilder werden nicht mehr pauschal alle zehn Sekunden
// erzeugt. Jeder erfolgreiche Fall-Schreibweg markiert stattdessen genau diese
// Akte; der billige Revisionsscanner bleibt das Netz für ältere Nebenmodule.
router.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const first = String(req.path || '').split('/').filter(Boolean)[0] || '';
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    try {
      const service = require('../documents/materializations').current();
      if (!service) return;
      const target = res.locals.importedCaseId || (first && decodeURIComponent(first));
      if (target && getCaseStmt.get(target) && typeof service.markCaseDirty === 'function') {
        service.markCaseDirty(target);
      }
      if (typeof service.markOfficeDirty === 'function') service.markOfficeDirty();
    } catch (_error) { /* Der Revisionsscanner zieht den Stand notfalls nach. */ }
  });
  next();
});

/* Fallbezogene Sichtbarkeit (2026-07-26): eine einzige Wache fuer ALLE Routen mit :id.
   Bewusst als router.param und nicht je Route - so kann keine Route (auch keine kuenftige)
   den Schutz versehentlich auslassen. Lesen verlangt Sichtbarkeit, Schreiben Schreibrecht. */
router.param('id', (req, res, next, id) => {
  const lesend = req.method === 'GET' || req.method === 'HEAD';
  const portrait = lesend && req.route?.path === portraitPath;
  if (portrait) res.set({'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'});
  if (lesend ? darfSehen(req.session, id) : darfBearbeiten(req.session, id)) return next();
  if (portrait) return res.status(404).end();
  return res.status(403).json({
    error: lesend
      ? 'Dieser Fall ist Ihrem Konto nicht zugeordnet.'
      : 'Sie haben für diesen Fall kein Bearbeitungsrecht.'
  });
});

/* requireViewCases ergaenzt (Audit 2026-07-26): die Fallliste enthaelt die Klarnamen aller
   Betreuten und war bisher nur durch requireAuth geschuetzt - ein Nutzer mit entzogenem
   Fall-Sichtrecht bekam sie trotzdem vollstaendig. */
router.get('/', requireViewCases, (req, res) => {
  const erlaubt = sichtbareFaelle(req.session);
  const alle = listCasesStmt.all().filter((c) => !isDemoCaseId(c.id));
  const sichtbar = erlaubt === null ? alle : alle.filter((c) => erlaubt.has(String(c.id)));
  res.json({ cases: sichtbar.map(publicCase) });
});

router.get('/cross-case', requireViewCases, require('./cross-case').handler(publicContact, publicDokuEntry));

router.post('/', requireCaseManagement, (req, res) => {
  const { label, fileNumber } = req.body || {};
  if (!label || !String(label).trim()) {
    return res.status(400).json({ error: 'Fallbezeichnung erforderlich.' });
  }
  const id = crypto.randomUUID();
  insertCaseStmt.run({
    id, label: String(label).trim(), fileNumber: String(fileNumber || '').trim(),
    userId: req.session.userId, stammdatenJson: EMPTY_STAMMDATEN
  });
  let storageInfo;
  try {
    // Auch bereits vorhandene gleichnamige Faelle erhalten jetzt die verbindliche
    // Geburtsdatum-Ergaenzung. Unterordner unterhalb der Register entstehen weiterhin lazy.
    caseDocumentStorage.syncAllCaseRoots();
    storageInfo = caseDocumentStorage.ensureCaseLayout(id, req.session.userId);
  } catch (error) {
    return res.status(500).json({
      error: 'Der Fall wurde angelegt, sein lesbarer Aktenordner konnte aber nicht vollständig erzeugt werden: ' + (error.message || error),
      case: publicCase(getCaseWithName(id))
    });
  }
  logAction(req, 'case.create', 'case', id, { label: String(label).trim() });
  res.status(201).json({ case: publicCase(getCaseWithName(id)), storage: storageInfo });
});

router.patch('/:id', requireCaseManagement, (req, res) => {
  const { id } = req.params;
  const row = getCaseStmt.get(id);
  if (!row) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { label, fileNumber, archived } = req.body || {};
  // Plan Abschnitt AL, Phase 1: Archivieren ist eine reine Flag-Umschaltung (kein Loeschen) - der
  // Fall bleibt inklusive aller Berichte/Falldokumentation/Kontakte vollstaendig erhalten und kann
  // jederzeit zurueckgeholt werden. Eigener Audit-Log-Eintrag statt "case.rename", damit
  // Archivierungsvorgaenge im Log klar von reinen Umbenennungen unterscheidbar sind.
  const nextArchived = archived != null ? (archived ? 1 : 0) : row.archived;
  // archived_at nutzt SQLite's datetime('now') statt eines JS-Zeitstempels, damit das Format
  // konsistent mit den uebrigen *_at-Spalten dieser Tabelle bleibt (created_at/stammdaten_updated_at
  // nutzen ebenfalls datetime('now')).
  db.prepare(`
    UPDATE cases SET label = ?, file_number = ?, archived = ?,
      archived_at = CASE WHEN ? = 1 AND archived = 0 THEN datetime('now') WHEN ? = 0 THEN '' ELSE archived_at END,
      archived_by = CASE WHEN ? = 1 AND archived = 0 THEN ? WHEN ? = 0 THEN NULL ELSE archived_by END
    WHERE id = ?
  `).run(
    label != null ? String(label).trim() : row.label,
    fileNumber != null ? String(fileNumber).trim() : row.file_number,
    nextArchived,
    nextArchived, nextArchived,
    nextArchived, req.session.userId, nextArchived,
    id
  );
  if (label != null || fileNumber != null) {
    logAction(req, 'case.rename', 'case', id, { from: row.label, to: label != null ? String(label).trim() : row.label });
  }
  if (archived != null && !!archived !== !!row.archived) {
    logAction(req, archived ? 'case.archive' : 'case.unarchive', 'case', id, { label: row.label });
  }
  let storageInfo;
  try {
    caseDocumentStorage.syncAllCaseRoots();
    storageInfo = caseDocumentStorage.ensureCaseLayout(id, req.session.userId);
  } catch (error) {
    return res.status(500).json({ error: 'Falldaten wurden gespeichert, der Aktenordner konnte aber nicht nachgezogen werden: ' + (error.message || error) });
  }
  res.json({ case: publicCase(getCaseWithName(id)), storage: storageInfo });
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const row = getCaseStmt.get(id);
  if (!row) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  let options, result;
  try {
    options = deletionOptions(req.body);
    result = caseDeletion.remove(row, options);
  } catch (error) {
    console.error('[case.delete]', error.message);
    return res.status(error.status || 409).json({ error: error.message || 'Der Fall konnte nicht vollständig gelöscht werden.' });
  }
  logAction(req, 'case.delete', 'case', id, { label: row.label, deleteRelated: options });
  const events = require('../office/events');
  for (const area of ['calendar', 'todos', 'documents', 'inbox', 'officeContacts', 'officeJson']) {
    events.emit(area, { method: 'DELETE', caseId: id });
  }
  const warnings = [];
  if (result.cleanupPending) warnings.push('Der Fall ist gelöscht. Die endgültige Dateibereinigung steht noch aus und wird beim nächsten Serverstart wiederholt.');
  // Use the same provider deletion as the individual calendar/task routes.
  const sync = require('../calendar/sync');
  for (const [rows, removeRemote] of [[result.removedEvents, sync.deleteRemoteEvent], [result.removedTodos, sync.deleteRemoteTodo]]) {
    for (const item of rows) {
      if (!item.connection_id) continue;
      const connection = db.prepare('SELECT * FROM calendar_connections WHERE id=?').get(item.connection_id);
      if (!connection || !connection.enabled) {
        warnings.push('Ein externer Kalender- oder Aufgabeneintrag konnte nicht mitgelöscht werden, weil die Verbindung nicht aktiv ist.');
        continue;
      }
      try { await removeRemote(connection, item); }
      catch (error) {
        console.warn('[case.delete] Externe Löschung fehlgeschlagen:', error.message);
        warnings.push('Ein externer Kalender- oder Aufgabeneintrag konnte nicht mitgelöscht werden. Bitte die Verbindung prüfen und den Eintrag beim Anbieter löschen.');
      }
    }
  }
  res.json({ ok: true, warnings: [...new Set(warnings)] });
});

function getCaseWithName(id) {
  return db.prepare(`
    SELECT c.*, u.display_name AS updated_by_name FROM live_cases c
    LEFT JOIN live_users u ON u.id = c.stammdaten_updated_by
    WHERE c.id = ?
  `).get(id);
}

/*
 * Ein Fall-Ladevorgang war bisher auf vier HTTP-Verbindungen verteilt. Safari
 * stellte diese hinter zahlreichen anderen Startabfragen an. Die Sammelroute
 * liest dieselben vier Quellen direkt; ihre nicht-null Teilobjekte stammen aus
 * exakt denselben Funktionen wie die Einzelrouten darunter.
 *
 * Fall- und Dokumentrecht bleiben unabhängig. Ein fehlendes Teilrecht nullt
 * nur den betroffenen Teil. Die router.param-Wache oberhalb prüft weiterhin
 * vor jeder Abfrage die konkrete Fallzuordnung.
 */
router.get('/:id/load', (req, res) => {
  const mayViewCases = hasPermission(req, 'canViewCases');
  const mayViewDocuments = hasPermission(req, 'canViewDocuments');
  if (!mayViewCases && !mayViewDocuments) {
    return res.status(403).json({ error: 'Keine Berechtigung, diesen Fall anzusehen.' });
  }
  const record = mayViewCases ? caseStammdatenBody(req.params.id)
    : db.prepare('SELECT id FROM live_cases WHERE id=?').get(req.params.id);
  if (!record) {
    return res.status(404).json({ error: 'Fall nicht gefunden.' });
  }
  res.set('Cache-Control', 'private, no-store').json({
    stammdaten: mayViewCases ? record : null,
    reports: mayViewDocuments ? caseReportsBody(req.params.id) : null,
    dokuEntries: mayViewCases ? caseDokuEntriesBody(req.params.id) : null,
    contacts: mayViewCases ? caseContactsBody(req.params.id) : null
  });
});

router.get(portraitPath, requireViewCases, require('./portrait'));

router.get('/:id/stammdaten', requireViewCases, (req, res) => {
  const body = caseStammdatenBody(req.params.id);
  if (!body) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.json(body);
});

router.get('/:id/remuneration-prefill', requireViewCases, (req, res) => {
  const row = getCaseStmt.get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.set('Cache-Control', 'no-store');
  try {
    res.json(require('./remuneration-prefill').stageForCase(db, JSON.parse(row.stammdaten_json || '{}')));
  } catch (error) {
    res.status(503).json({ error: 'Die Vergütungsstufe konnte nicht geladen werden.' });
  }
});

function canEditFromOverview(caseId, userId, windowId) {
  return realtime?.canEditOverviewDeadline?.(caseId, userId, windowId) !== false;
}

const excelCompare = require('./excel-compare').create({
  canEdit:canEditFromOverview, broadcast, storage:documentIntern.documentStorage, publicDokuEntry
});
router.get('/:id/excel-compare', requireViewCases, requireCaseManagement, excelCompare.preview);
router.post('/:id/excel-compare', requireViewCases, requireEditCases, requireCaseManagement, excelCompare.apply);

router.post('/:id/stammdaten/quick-entries', requireViewCases, requireEditCases,
  require('./quick-entries').handler(canEditFromOverview, broadcast));

router.patch('/:id/stammdaten/fristen/:deadlineId/status', requireViewCases, requireEditCases,
  (req, res, next) => {
    if (!canEditFromOverview(req.params.id, req.session.userId, req.get('X-Window-Id'))) {
      return res.status(409).json({ error: 'Dieser Fall ist in einem anderen Fenster zur Bearbeitung geöffnet.' });
    }
    next();
  },
  require('../calendar/overview-status').handler());

router.patch('/:id/stammdaten', requireEditCases, (req, res) => {
  const { id } = req.params;
  const row = getCaseStmt.get(id);
  if (!row) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { patches } = req.body || {};
  if (!Array.isArray(patches) || !patches.length) {
    return res.status(400).json({ error: 'Keine Aenderungen uebermittelt.' });
  }
  /* applyPatches weist unzulaessige Pfade jetzt ab (siehe pfad-sicher.js). Der Fehler wird als
     schlichtes 400 beantwortet - ohne ihn liefe er in den Express-Standardhandler und der
     antwortete mit einer HTML-Seite samt Serverpfaden (gleiche Klasse wie Befund B9). */
  let data;
  try {
    const stored = JSON.parse(row.stammdaten_json);
    if (Object.hasOwn(req.body, 'baseFristen') && patches.some(p => p.path === 'fristen') &&
        !require('node:util').isDeepStrictEqual(req.body.baseFristen, stored.fristen || [])) {
      return res.status(409).json({ error: 'Fristen wurden zwischenzeitlich geändert. Bitte den Fall aktualisieren.' });
    }
    data = applyPatches(stored, patches);
  }
  catch (e) { return res.status(400).json({ error: String(e.message || e) }); }
  updateStammdatenStmt.run(JSON.stringify(data), req.session.userId, id);
  const pfadRelevant = patches.some((patch) => /^(?:person\.)?(?:firstName|lastName|birthDate|geburtsdatum)$/.test(String(patch && patch.path || '')));
  if (pfadRelevant) {
    try {
      caseDocumentStorage.syncAllCaseRoots();
      caseDocumentStorage.ensureCaseLayout(id, req.session.userId);
    } catch (error) {
      return res.status(500).json({ error: 'Stammdaten wurden gespeichert, der Aktenordner konnte aber nicht nachgezogen werden: ' + (error.message || error) });
    }
  }
  broadcast(id, { type: 'patch', scope: 'stammdaten', patches, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

router.get('/:id/reports', requireViewDocuments, (req, res) => {
  if (!getCaseStmt.get(req.params.id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.json(caseReportsBody(req.params.id));
});

router.patch('/:id/reports/:reportId', requireEditDocuments, (req, res) => {
  const { id, reportId } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { patches } = req.body || {};
  if (!Array.isArray(patches) || !patches.length) {
    return res.status(400).json({ error: 'Keine Aenderungen uebermittelt.' });
  }
  const existing = getReportStmt.get(id, reportId);
  let data;
  try { data = applyPatches(existing ? JSON.parse(existing.data_json) : { fields: {}, meta: {} }, patches); }
  catch (e) { return res.status(400).json({ error: String(e.message || e) }); }
  if (existing) {
    updateReportStmt.run(JSON.stringify(data), req.session.userId, id, reportId);
  } else {
    insertReportStmt.run({ caseId: id, reportId, dataJson: JSON.stringify(data), userId: req.session.userId });
  }
  broadcast(id, { type: 'patch', scope: 'report', reportId, patches, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

// Einzelnen Bericht aus einem Fall entfernen (u. a. um versehentlich fallbezogen abgelegte
// buero_*-Dokumente zu bereinigen – diese werden fallunabhaengig im Browser-Speicher gefuehrt).
router.delete('/:id/reports/:reportId', requireEditDocuments, (req, res) => {
  const { id, reportId } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  deleteReportStmt.run(id, reportId);
  broadcast(id, { type: 'report-delete', scope: 'report', reportId, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

router.get('/:id/doku-entries', requireViewCases, (req, res) => {
  if (!getCaseStmt.get(req.params.id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.json(caseDokuEntriesBody(req.params.id));
});

router.post('/:id/doku-entries', requireEditCases, (req, res) => {
  const { id } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const entryId = crypto.randomUUID();
  const data = req.body?.data || {};
  const params = { id: entryId, caseId: id, dataJson: JSON.stringify(data), userId: req.session.userId };
  const revision = data.noteImport?.sourceRevision;
  if (typeof revision === 'string' && /^[a-f0-9]{64}$/.test(revision)) {
    if (!importDokuStmt.run({ ...params, revision }).changes) return res.status(409).json({
      code: 'duplicate_note_import',
      error: 'Diese Fassung wurde bereits in diesem Fall gespeichert. Bitte die Falldokumentation aktualisieren.'
    });
  } else insertDokuStmt.run(params);
  broadcast(id, { type: 'doku-entry', action: 'create', entry: { id: entryId, data }, updatedBy: req.session.displayName }, req);
  res.status(201).json({ id: entryId });
});

router.put('/:id/doku-entries/:entryId', requireEditCases, (req, res) => {
  const { id, entryId } = req.params;
  const old = getDokuStmt.get(entryId, id);
  if (!old) return res.status(404).json({ error: 'Eintrag nicht gefunden.' });
  const data = req.body?.data || {};
  // Auch eine manuelle Überarbeitung im älteren Editor behält die Herkunft.
  if (typeof data === 'object' && old.data_json.includes('"noteImport"')) {
    const origin = JSON.parse(old.data_json)?.noteImport;
    if (origin) data.noteImport = origin;
  }
  updateDokuStmt.run(JSON.stringify(data), req.session.userId, entryId, id);
  broadcast(id, { type: 'doku-entry', action: 'update', entry: { id: entryId, data }, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

router.delete('/:id/doku-entries/:entryId', requireEditCases, (req, res) => {
  const { id, entryId } = req.params;
  const row = getDokuStmt.get(entryId, id);
  if (!row) return res.status(404).json({ error: 'Eintrag nicht gefunden.' });
  const photoIds = dokuAttachments.photoIdsFromRow(row);
  const rowsBefore = listDokuStmt.all(id);
  // Geteilte Anlagen zuerst aus dem eintragsgebundenen Altspeicher an den stabilen Ort
  // uebernehmen. Danach kann der Eintrag verschwinden, ohne fremde Verweise zu brechen.
  for (const photoId of photoIds) {
    if (dokuAttachments.referenceCount(rowsBefore, photoId, entryId) > 0) {
      try { dokuAttachments.adopt(DOKU_PHOTOS_DIR, id, photoId, entryId); }
      catch (error) { return res.status(500).json({ error: 'Geteilte Anlage konnte vor dem Löschen nicht gesichert werden: ' + (error.message || error) }); }
    }
  }
  deleteDokuStmt.run(entryId, id);
  const rowsAfter = listDokuStmt.all(id);
  for (const photoId of photoIds) {
    const central = dokuPhotoCentral(id, entryId, photoId);
    if (central && central.row) linkSharedDokuPhoto(rowsAfter, photoId, central.row.id, id);
    moduleFiles.unlink('doku-photo', entryId, photoId);
    try { dokuAttachments.removeUnreferenced(DOKU_PHOTOS_DIR, id, photoId, rowsAfter); }
    catch (_e) { /* Metadaten sind geloescht; Integritaetslauf meldet eine etwaige Altdatei */ }
  }
  dokuAttachments.removeDirIfEmpty(dokuPhotoDir(id, entryId));
  broadcast(id, { type: 'doku-entry', action: 'delete', entry: { id: entryId }, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

router.post('/:id/doku-entries/:entryId/photos', requireEditCases, async (req, res) => {
  const { id, entryId } = req.params;
  const row = getDokuStmt.get(entryId, id);
  if (!row) return res.status(404).json({ error: 'Eintrag nicht gefunden.' });
  const {
    filename, mimeType, dataBase64, previewDataUrl, photoTakenAt, photoPlace, kind,
    snapshotId, changeId, attachmentId, sha256
  } = req.body || {};
  const type = String(mimeType || '').toLowerCase();
  if (!filename || !dataBase64) return res.status(400).json({ error: 'Dateiname und Inhalt erforderlich.' });
  if (!isAllowedDokuAttachmentMime(type)) return res.status(400).json({ error: 'Dieser Dateityp ist für die Falldokumentation nicht erlaubt.' });
  let bytes;
  try { bytes = Buffer.from(dataBase64, 'base64'); } catch (_e) { return res.status(400).json({ error: 'Ungültige Dateidaten.' }); }
  if (!bytes.length) return res.status(400).json({ error: 'Datei ist leer.' });
  if (bytes.length > 250 * 1024 * 1024) return res.status(413).json({ error: 'Datei ist zu groß (maximal 250 MB).' });
  const actualSha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (sha256 && String(sha256).toLowerCase() !== actualSha256) {
    return res.status(409).json({ error: 'Die Prüfsumme der Außendienstanlage stimmt nicht.' });
  }
  const importParts = [snapshotId, changeId, attachmentId].map((value) => String(value || '').trim());
  const fieldImport = importParts.some(Boolean);
  if (fieldImport && importParts.some((value) => !value)) {
    return res.status(400).json({
      error: 'Außendienstanlagen benötigen Snapshot-, Änderungs- und Anlagenkennung vollständig.'
    });
  }
  let importKey = fieldImport ? JSON.stringify([id, ...importParts]) : '';
  let remembered = fieldImport ? getFieldAttachmentImportStmt.get(importKey) : null;
  if (fieldImport && !remembered) {
    const legacyKey = JSON.stringify(importParts);
    const legacy = getFieldAttachmentImportStmt.get(legacyKey);
    // Alte Kennungen nur mit nachgewiesener Fallzuordnung weiterverwenden.
    if (legacy && (legacy.area !== 'case' || !legacy.case_id)) {
      return res.status(409).json({ error: 'Die frühere Außendienstanlage kann keinem aktiven Fallbestand zugeordnet werden.' });
    }
    if (legacy && legacy.case_id === id) {
      importKey = legacyKey;
      remembered = legacy;
    }
  }
  if (remembered && (remembered.area !== 'case' || remembered.case_id !== id)) {
    return res.status(409).json({ error: 'Die Außendienst-Anlagenkennung gehört nicht zu diesem Fallbestand.' });
  }
  const deterministic = fieldImport
    ? crypto.createHash('sha256').update(importKey).digest('hex').slice(0, 32)
    : '';
  const photoId = fieldImport
    ? `ad-${deterministic.slice(0, 8)}-${deterministic.slice(8, 16)}-${deterministic.slice(16, 24)}-${deterministic.slice(24)}`
    : crypto.randomUUID();
  const data = JSON.parse(row.data_json);
  data.photos = Array.isArray(data.photos) ? data.photos.map(safePhotoMeta).filter((p) => p.id) : [];
  if (fieldImport) {
    if (remembered) {
      if (!remembered.file_id || String(remembered.sha256 || '').toLowerCase() !== actualSha256) {
        return res.status(409).json({
          error: 'Diese Außendienst-Anlagenkennung wurde bereits mit einem anderen Dateiinhalt verwendet.'
        });
      }
      let photo = data.photos.find((item) => item.id === photoId);
      if (!photo) {
        photo = safePhotoMeta({
          id: photoId,
          filename: remembered.name || filename,
          mimeType: remembered.mime_type || type,
          size: remembered.size || bytes.length,
          uploadedAt: new Date().toISOString(),
          previewDataUrl: remembered.cloud_mount_id ? '' : previewDataUrl, photoTakenAt, photoPlace, kind
        });
        data.photos.push(photo);
        db.transaction(() => {
          moduleFiles.linkExisting('doku-photo', entryId, photoId, remembered.file_id, {
            caseId: id, entryId, photoId, snapshotId: importParts[0],
            changeId: importParts[1], attachmentId: importParts[2], sha256: actualSha256
          });
          updateDokuStmt.run(JSON.stringify(data), req.session.userId, entryId, id);
        })();
      }
      return res.status(200).json({ photo, entry: { id: entryId, data }, duplicate: true });
    }
  }
  let photo;
  try {
    await moduleFiles.storeAsync({
      module: 'doku-photo',
      ownerId: entryId,
      slot: photoId,
      area: 'case',
      caseId: id,
      folders: documentTaxonomy.dokuPfad(data, row.created_at || new Date().toISOString()),
      filename,
      mimeType: type,
      bytes,
      createdBy: req.session.userId,
      date: photoTakenAt || data.eventDate || data.ereignisdatum || data.date || data.datum || row.created_at,
      detail: {
        caseId: id, entryId, photoId,
        ...(fieldImport ? {
          snapshotId: importParts[0], changeId: importParts[1],
          attachmentId: importParts[2], sha256: actualSha256
        } : {})
      }
    }, moduleFiles.guard(req, 'editCases', id, () =>
      getDokuStmt.get(entryId, id)?.data_json === row.data_json &&
      (!fieldImport || !getFieldAttachmentImportStmt.get(importKey))), central => {
      photo = safePhotoMeta({ id: photoId, filename: central.name, mimeType: type, size: bytes.length,
        uploadedAt: new Date().toISOString(), previewDataUrl: central.cloud_mount_id ? '' : previewDataUrl,
        photoTakenAt, photoPlace, kind });
      data.photos.push(photo);
      updateDokuStmt.run(JSON.stringify(data), req.session.userId, entryId, id);
      if (fieldImport) rememberFieldAttachmentImportStmt.run(importKey, central.id);
    });
  } catch (error) {
    return res.status(500).json({ error: 'Anlage konnte nicht sicher im Dokumentenspeicher abgelegt werden: ' + (error.message || error) });
  }
  broadcast(id, { type: 'doku-entry', action: 'update', entry: { id: entryId, data }, updatedBy: req.session.displayName }, req);
  res.status(201).json({ photo, entry: { id: entryId, data } });
});

router.get('/:id/doku-entries/:entryId/photos/:photoId', requireViewCases, async (req, res) => {
  const { id, entryId, photoId } = req.params;
  const row = getDokuStmt.get(entryId, id);
  if (!row) return res.status(404).json({ error: 'Eintrag nicht gefunden.' });
  const data = JSON.parse(row.data_json);
  const photo = (Array.isArray(data.photos) ? data.photos : []).map(safePhotoMeta).find((p) => p.id === photoId);
  if (!photo) return res.status(404).json({ error: 'Anlage nicht gefunden.' });
  const central = dokuPhotoCentral(id, entryId, photoId);
  const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'viewCases', id, () => getDokuStmt.get(entryId, id)?.data_json === row.data_json));
  if (remote === false) return;
  const filePath = remote ? null : (central && central.filePath) || dokuAttachments.resolve(DOKU_PHOTOS_DIR, id, photoId, entryId);
  if (!remote && !filePath) return res.status(404).json({ error: 'Datei nicht mehr auf dem Server vorhanden.' });
  const stat = remote ? { size: remote.length } : fs.statSync(filePath);
  res.setHeader('Content-Type', photo.mimeType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', req.query.variant === 'preview' ? 'private, max-age=3600' : 'no-cache');
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disposition}; filename="${encodeURIComponent(photo.filename || 'foto')}"`);
  const range = req.headers.range;
  if (range && req.query.download !== '1') {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range));
    if (m) {
      let start = m[1] ? parseInt(m[1], 10) : 0;
      let end = m[2] ? parseInt(m[2], 10) : stat.size - 1;
      if (!m[1] && m[2]) {
        const suffix = parseInt(m[2], 10);
        start = Math.max(0, stat.size - suffix);
        end = stat.size - 1;
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < stat.size) {
        const safeEnd = Math.min(end, stat.size - 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${safeEnd}/${stat.size}`);
        res.setHeader('Content-Length', safeEnd - start + 1);
        if (remote) return res.end(remote.subarray(start, safeEnd + 1));
        return fs.createReadStream(filePath, { start, end: safeEnd }).pipe(res);
      }
    }
    res.setHeader('Content-Range', `bytes */${stat.size}`);
    return res.sendStatus(416);
  }
  res.setHeader('Content-Length', stat.size);
  if (remote) return res.end(remote);
  fs.createReadStream(filePath).pipe(res);
});

router.delete('/:id/doku-entries/:entryId/photos/:photoId', requireEditCases, (req, res) => {
  const { id, entryId, photoId } = req.params;
  const row = getDokuStmt.get(entryId, id);
  if (!row) return res.status(404).json({ error: 'Eintrag nicht gefunden.' });
  const data = JSON.parse(row.data_json);
  const before = Array.isArray(data.photos) ? data.photos.map(safePhotoMeta).filter((p) => p.id) : [];
  if (!before.some((p) => p.id === photoId)) return res.status(404).json({ error: 'Foto nicht gefunden.' });
  const rowsBefore = listDokuStmt.all(id);
  const central = dokuPhotoCentral(id, entryId, photoId);
  if (dokuAttachments.referenceCount(rowsBefore, photoId, entryId) > 0) {
    try { dokuAttachments.adopt(DOKU_PHOTOS_DIR, id, photoId, entryId); }
    catch (error) { return res.status(500).json({ error: 'Geteilte Anlage konnte nicht gesichert werden: ' + (error.message || error) }); }
  }
  data.photos = before.filter((p) => p.id !== photoId);
  updateDokuStmt.run(JSON.stringify(data), req.session.userId, entryId, id);
  const rowsAfter = listDokuStmt.all(id);
  if (central && central.row) linkSharedDokuPhoto(rowsAfter, photoId, central.row.id, id);
  moduleFiles.unlink('doku-photo', entryId, photoId);
  try { dokuAttachments.removeUnreferenced(DOKU_PHOTOS_DIR, id, photoId, rowsAfter); }
  catch (_e) { /* Integritaetslauf meldet eine etwaige Altdatei */ }
  broadcast(id, { type: 'doku-entry', action: 'update', entry: { id: entryId, data }, updatedBy: req.session.displayName }, req);
  res.json({ ok: true, entry: { id: entryId, data } });
});

router.get('/:id/contacts', requireViewCases, (req, res) => {
  if (!getCaseStmt.get(req.params.id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.json(caseContactsBody(req.params.id));
});

router.post('/:id/contacts', requireEditCases, (req, res) => {
  const { id } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  // Beim umkehrbaren Zusammenführen bleibt die ursprüngliche Kontakt-ID erhalten,
  // damit vorhandene Dokumentationsverknüpfungen auch nach dem Trennen wieder passen.
  const contactId = req.body?.id || crypto.randomUUID();
  if (typeof contactId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(contactId)) return res.status(400).json({ error: 'Ungültige Kontakt-ID.' });
  if (db.prepare('SELECT id FROM live_case_contacts WHERE id=?').get(contactId)) return res.status(409).json({ error: 'Die Kontakt-ID ist bereits vergeben.' });
  const data = req.body?.data || {};
  insertContactStmt.run({ id: contactId, caseId: id, dataJson: JSON.stringify(data), userId: req.session.userId });
  require('../contacts/addressbook').record('case', id, contactId, null, data, req.session);
  broadcast(id, { type: 'contact', action: 'create', contact: { id: contactId, data }, updatedBy: req.session.displayName }, req);
  res.status(201).json({ id: contactId });
});

router.put('/:id/contacts/:contactId', requireEditCases, (req, res) => {
  const { id, contactId } = req.params;
  if (!getContactStmt.get(contactId, id)) return res.status(404).json({ error: 'Kontakt nicht gefunden.' });
  const data = req.body?.data || {};
  let saved;
  try { const addressbook = require('../contacts/addressbook'); saved = addressbook.data(addressbook.replace('case', id, contactId, data, req.session)); }
  catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
  broadcast(id, { type: 'contact', action: 'update', contact: { id: contactId, data: saved }, updatedBy: req.session.displayName }, req);
  res.json({ ok: true });
});

router.delete('/:id/contacts/:contactId', requireEditCases, (req, res) => {
  const { id, contactId } = req.params;
  if (!getContactStmt.get(contactId, id)) return res.status(404).json({ error: 'Kontakt nicht gefunden.' });
  try { res.json(require('../contacts/addressbook-trash').remove({scope:'case',caseId:id,id:contactId},req.session)); }
  catch(e) { res.status(e.status||500).json({error:e.message}); }
});

/* Zustaendigkeit und Freigaben eines Falls (2026-07-26).
   Lesen darf, wer den Fall ohnehin sieht; Aendern nur die Fallverwaltung bzw. Admin - sonst
   koennte sich ein Nutzer selbst Faelle zuschanzen. */
router.get('/:id/access', requireViewCases, (req, res) => {
  const fall = db.prepare('SELECT u.id AS owner_user_id FROM live_cases c LEFT JOIN live_users u ON c.owner_user_id=u.id WHERE c.id = ?').get(String(req.params.id));
  if (!fall) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const freigaben = db.prepare(`SELECT ca.user_id AS userId, ca.level, u.display_name AS name, u.username
    FROM live_case_access ca JOIN live_users u ON u.id = ca.user_id WHERE ca.case_id = ? ORDER BY u.display_name`).all(String(req.params.id));
  res.json({ ownerUserId: fall.owner_user_id == null ? null : Number(fall.owner_user_id), freigaben });
});

router.put('/:id/access', requireCaseManagement, (req, res) => {
  const id = String(req.params.id);
  if (!db.prepare('SELECT id FROM live_cases WHERE id = ?').get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const roh = req.body || {};
  let owner = roh.ownerUserId;
  owner = (owner === null || owner === '' || owner === undefined) ? null : Number(owner);
  if (owner != null && !db.prepare('SELECT id FROM live_users WHERE id = ?').get(owner)) {
    return res.status(400).json({ error: 'Unbekanntes Benutzerkonto als Zuständige/r.' });
  }
  const liste = Array.isArray(roh.freigaben) ? roh.freigaben : [];
  const sauber = [];
  for (const f of liste.slice(0, 200)) {
    const uid = Number(f && f.userId);
    if (!uid || !db.prepare('SELECT id FROM live_users WHERE id = ?').get(uid)) {
      return res.status(400).json({ error: 'Unbekanntes Benutzerkonto für die Freigabe.' });
    }
    if (owner != null && uid === owner) continue;            /* Eigentuemer braucht keine Freigabe */
    const level = String(f.level) === 'write' ? 'write' : 'read';
    if (!sauber.some((x) => x.userId === uid)) sauber.push({ userId: uid, level });
  }
  const schreiben = db.transaction(() => {
    db.prepare('UPDATE cases SET owner_user_id = ? WHERE id = ?').run(owner, id);
    db.prepare('DELETE FROM case_access WHERE case_id = ?').run(id);
    const ins = db.prepare('INSERT INTO case_access (case_id, user_id, level, created_by) VALUES (?, ?, ?, ?)');
    for (const f of sauber) ins.run(id, f.userId, f.level, req.session.userId);
  });
  schreiben();
  logAction(req, 'case.access', 'case', id, { ownerUserId: owner, freigaben: sauber.length });
  res.json({ ownerUserId: owner, freigaben: sauber });
});

// Ein Neuimport trifft ausschließlich neu erzeugte IDs. Insbesondere gibt es
// hier keinen Abgleich über Namen/Aktenzeichen und keine DELETE-Anweisungen.
const importUserStmt = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1');
// Kennungen, frühere Zellpositionen und ausstehende Client-Schreibvorgänge
// gehören nicht in die neue Akte. Fachliche Felder bleiben unverändert.
function importContentJson({id, caseId, case_id, _row, _pendingWrite, ...content}) {
  return JSON.stringify(content);
}
const importNewCase = db.transaction((userId, input, reservation) => {
  const { label, fileNumber, stammdaten, reports, dokuEntries, contacts, archiveOnImport } = input;
  const id = crypto.randomUUID();
  insertCaseStmt.run({ id, label, fileNumber, userId, stammdatenJson:importContentJson(stammdaten) });
  if (archiveOnImport) {
    db.prepare("UPDATE cases SET archived=1, archived_at=datetime('now'), archived_by=? WHERE id=?").run(userId, id);
  }
  for (const {reportId, data} of reports) {
    insertReportStmt.run({ caseId:id, reportId, userId, dataJson:JSON.stringify(data) });
  }
  for (const [entries, statement] of [[dokuEntries, insertDokuStmt], [contacts, insertContactStmt]]) {
    for (const entry of entries) {
      const data = {...entry};
      if (statement === insertDokuStmt) delete data.row;
      statement.run({ id:crypto.randomUUID(), caseId:id, userId, dataJson:importContentJson(data) });
    }
  }
  // Erst nach allen fachlichen INSERTs auf den Dateispeicher zugreifen.
  // Im Cloud-Modus entstehen ausschließlich die Register im Index.
  reservation.undo = documentIntern.documentStorage.reserveNewCaseRoot(id);
  const storage = documentIntern.ensureCaseLayout(id, userId);
  return { case:publicCase(getCaseWithName(id)), storage };
});

router.post('/import-new', requireCaseManagement, (req, res) => {
  const user = importUserStmt.get(req.session.userId);
  if (req.session.mode !== 'online' || !user ||
      !require('../../middleware/authorization').hasPermission(user, 'online', 'caseManagement')) {
    return res.status(403).json({ error:'Keine Berechtigung zum Import in die Fallverwaltung.' });
  }
  const { label, fileNumber = '', stammdaten, reports = [], dokuEntries = [], contacts = [],
    archiveOnImport = false } = req.body || {};
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' && !/[\u0000-\u001f]/.test(value);
  if (!text(label) || !label.trim() || !text(fileNumber) || !record(stammdaten) || typeof archiveOnImport !== 'boolean' ||
      (Object.hasOwn(stammdaten, 'person') && !record(stammdaten.person)) ||
      (Object.hasOwn(stammdaten, 'care') && !record(stammdaten.care)) ||
      ![reports, dokuEntries, contacts].every(rows => Array.isArray(rows) && rows.every(record)) ||
      reports.some(r => !text(r.reportId) || !r.reportId.trim() || pfadSicher.segmentVerboten(r.reportId) || !record(r.data)) ||
      new Set(reports.map(r => r.reportId)).size !== reports.length) {
    return res.status(400).json({ error:'Ungültige Fallbezeichnung, Stammdaten, Berichte, Dokumentationen oder Kontakte.' });
  }
  const reservation = {};
  let result;
  try {
    result = importNewCase(req.session.userId, {
      label:label.trim(), fileNumber:fileNumber.trim(), stammdaten, reports, dokuEntries, contacts, archiveOnImport
    }, reservation);
  } catch (error) {
    try { reservation.undo?.(); }
    catch {
      return res.status(500).json({ error:'Import zurückgesetzt. Bitte den neuen Aktenordner auf Rückstände prüfen.' });
    }
    if (error.code === 'EEXIST') {
      return res.status(409).json({ error:'Der Zielordner ist bereits belegt. Es wurde kein Fall importiert.' });
    }
    return res.status(500).json({ error:'Import fehlgeschlagen. Es wurde kein Fall angelegt.' });
  }
  res.locals.importedCaseId = result.case.id;
  logAction(req, 'case.import-new', 'case', result.case.id, {
    reportsCount:reports.length, dokuEntriesCount:dokuEntries.length, contactsCount:contacts.length, archiveOnImport
  }, { caseId:result.case.id, kategorie:'aenderung', zweck:'betreuungsfuehrung' });
  res.status(201).json(result);
});

router.post('/:id/migrate', requireCaseManagement, (req, res) => {
  const { id } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { stammdaten, reports, dokuEntries, contacts } = req.body || {};
  if (!stammdaten || typeof stammdaten !== 'object') {
    return res.status(400).json({ error: 'Stammdaten fehlen.' });
  }
  const tx = db.transaction(() => {
    updateStammdatenStmt.run(JSON.stringify(stammdaten), req.session.userId, id);
    deleteCaseReportsStmt.run(id);
    for (const r of reports || []) {
      if (!r || !r.reportId) continue;
      insertReportStmt.run({ caseId: id, reportId: r.reportId, dataJson: JSON.stringify(r.data || {}), userId: req.session.userId });
    }
    deleteCaseDokuStmt.run(id);
    for (const entryData of dokuEntries || []) {
      insertDokuStmt.run({ id: crypto.randomUUID(), caseId: id, dataJson: JSON.stringify(entryData || {}), userId: req.session.userId });
    }
    deleteCaseContactsStmt.run(id);
    for (const contactData of contacts || []) {
      insertContactStmt.run({ id: crypto.randomUUID(), caseId: id, dataJson: JSON.stringify(contactData || {}), userId: req.session.userId });
    }
  });
  tx();
  let storageInfo;
  try {
    caseDocumentStorage.syncAllCaseRoots();
    storageInfo = caseDocumentStorage.ensureCaseLayout(id, req.session.userId);
  } catch (error) {
    return res.status(500).json({ error: 'Falldaten wurden importiert, der Aktenordner konnte aber nicht nachgezogen werden: ' + (error.message || error) });
  }
  logAction(req, 'case.migrate', 'case', id, { reportsCount: (reports || []).length, dokuEntriesCount: (dokuEntries || []).length, contactsCount: (contacts || []).length });
  res.json({ case: publicCase(getCaseWithName(id)), storage: storageInfo });
});

// ===== Dokumenten-Zwischenspeicher fuer den Mail-Editor (Phase 6, Plan Abschnitt Z) =====
// Nur im Online-Modus relevant - der Mail-Editor bietet hier zwischengespeicherte generierte
// Berichte/Anlagen automatisch zum Versand an, ohne dass der Nutzer sie in einer spaeteren Sitzung
// erneut hochladen muss (im Lokal-Modus gibt es diesen Endpunkt naturgemaess nicht, dort haengt
// alles vom Browser-Arbeitsspeicher der aktuellen Sitzung ab).
router.get('/:id/documents', requireViewDocuments, (req, res) => {
  if (!getCaseStmt.get(req.params.id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  res.json({ documents: listDocumentsStmt.all(req.params.id).map(publicDocument) });
});

router.post('/:id/documents', requireEditDocuments, async (req, res) => {
  const { id } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { filename, mimeType, dataBase64, reportId } = req.body || {};
  if (!filename || !dataBase64) return res.status(400).json({ error: 'Dateiname und Inhalt erforderlich.' });
  let bytes;
  try { bytes = Buffer.from(dataBase64, 'base64'); } catch (_e) { return res.status(400).json({ error: 'Ungültige Dateidaten.' }); }
  if (bytes.length > 25 * 1024 * 1024) return res.status(413).json({ error: 'Datei ist zu groß (maximal 25 MB).' });
  const docId = crypto.randomUUID();
  try {
    await moduleFiles.storeAsync({
      module: 'case-document',
      ownerId: docId,
      slot: '',
      caseId: id,
      filename,
      mimeType: mimeType || 'application/octet-stream',
      bytes,
      createdBy: req.session.userId,
      date: new Date().toISOString(),
      detail: { caseId: id, reportId: reportId || '' }
    }, moduleFiles.guard(req, 'editDocuments', id), central => {
      insertDocumentStmt.run({
        id: docId, caseId: id, filename: central.name, mimeType: mimeType || 'application/octet-stream',
        size: bytes.length, reportId: reportId || '', userId: req.session.userId
      });
    });
  } catch (error) {
    return res.status(500).json({ error: 'Dokument konnte nicht sicher im Dokumentenspeicher abgelegt werden: ' + (error.message || error) });
  }
  res.status(201).json({ document: publicDocument(getDocumentStmt.get(docId, id)) });
});

router.get('/:id/documents/:docId', requireViewDocuments, async (req, res) => {
  const { id, docId } = req.params;
  const row = getDocumentStmt.get(docId, id);
  if (!row) return res.status(404).json({ error: 'Dokument nicht gefunden.' });
  const central = moduleFiles.resolve('case-document', docId, '', false, id);
  const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'viewDocuments', id, () => getDocumentStmt.get(docId, id)));
  if (remote === false) return;
  const filePath = remote ? null : (central && central.filePath) || documentFilePath(id, docId);
  if (!remote && !fs.existsSync(filePath)) return res.status(404).json({ error: 'Datei nicht mehr auf dem Server vorhanden.' });
  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(row.filename)}"`);
  if (remote) return res.end(remote);
  fs.createReadStream(filePath).pipe(res);
});

router.delete('/:id/documents/:docId', requireEditDocuments, (req, res) => {
  const { id, docId } = req.params;
  if (!getDocumentStmt.get(docId, id)) return res.status(404).json({ error: 'Dokument nicht gefunden.' });
  deleteDocumentStmt.run(docId, id);
  moduleFiles.unlink('case-document', docId, '');
  try { fs.unlinkSync(documentFilePath(id, docId)); } catch (_e) { /* ignore */ }
  res.json({ ok: true });
});

// ===== Direkter Mail-Versand aus dem Mail-Editor (Phase 6, Plan Abschnitt Z) =====
// Nutzt die buerobezogene SMTP-Konfiguration (server/mail.js, smtp_config) - dieselbe wie fuer
// die "Passwort vergessen"-Benachrichtigung. Anlagen kommen entweder aus dem Dokumenten-
// Zwischenspeicher oben (attachmentIds) oder werden frisch mitgeschickt (extraAttachments, z.B.
// Anlagen aus dem Lokal-Modus bzw. Dateien, die noch nicht zwischengespeichert wurden).
router.post('/:id/send-mail', requireEditDocuments, async (req, res) => {
  const { id } = req.params;
  if (!getCaseStmt.get(id)) return res.status(404).json({ error: 'Fall nicht gefunden.' });
  const { to, cc, bcc, subject, body, html, attachmentIds, extraAttachments, pdfKennwort, pdfKennwortMail } = req.body || {};
  if (!to) return res.status(400).json({ error: 'Empfänger-E-Mail-Adresse erforderlich.' });
  const attachments = [];
  for (const docId of attachmentIds || []) {
    const row = getDocumentStmt.get(docId, id);
    if (!row) continue;
    const central = moduleFiles.resolve('case-document', docId, '', false, id);
    const remote = await moduleFiles.readCloud(res, central, moduleFiles.guard(req, 'editDocuments', id, () => getDocumentStmt.get(docId, id)));
    if (remote === false) return;
    const filePath = remote ? null : (central && central.filePath) || documentFilePath(id, docId);
    if (!remote && !fs.existsSync(filePath)) {
      return res.status(409).json({ error: `Die angeforderte Anlage „${row.filename}“ fehlt im Dokumentenspeicher.` });
    }
    attachments.push({ filename: row.filename, mimeType: row.mime_type, content: remote || fs.readFileSync(filePath) });
  }
  for (const extra of extraAttachments || []) {
    if (!extra || !extra.filename || !extra.dataBase64) continue;
    try {
      attachments.push({ filename: extra.filename, mimeType: extra.mimeType, content: Buffer.from(extra.dataBase64, 'base64') });
    } catch (_e) { /* ungueltige Anlage einfach ueberspringen */ }
  }
  try {
    await schuetzePdfAnlagen(attachments, pdfKennwort);
    await mail.sendDocumentMail({ to, cc, bcc, subject, body, html, attachments }, mail.resolveUserSmtpCfg(req.session.userId, req.session.mode));
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Mail konnte nicht gesendet werden.' });
  }
  logAction(req, 'case.mail_sent', 'case', id, { to, subject, attachmentCount: attachments.length });
  let kennwortMailFehler = null;
  if (pdfKennwortMail && String(pdfKennwort || '').trim()) {
    try {
      const inhalt = kennwortMailInhalt(subject, String(pdfKennwort).trim());
      await mail.sendDocumentMail({ to, cc, bcc, subject: inhalt.subject, body: inhalt.body, html: '', attachments: [] }, mail.resolveUserSmtpCfg(req.session.userId, req.session.mode));
      logAction(req, 'case.mail_sent', 'case', id, { to, subject: inhalt.subject, attachmentCount: 0 });
    } catch (fehler) {
      kennwortMailFehler = 'Die Dokument-E-Mail wurde gesendet, aber die Kennwort-E-Mail schlug fehl: ' + (fehler.message || fehler);
    }
  }
  res.json(kennwortMailFehler ? { ok: true, kennwortMailFehler } : { ok: true });
});

module.exports = router;
module.exports.setRealtime = setRealtime;
module.exports.canEditDeadline = canEditFromOverview;
// Fuer serverseitige Blob-Schreibungen ausserhalb dieser Routen (MCP-Fernzugriff): offene
// Betrachter des Falls sofort benachrichtigen. Message-Format siehe Client-handleMessage.
module.exports.broadcastCase = broadcast;
