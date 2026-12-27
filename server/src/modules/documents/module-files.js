'use strict';

// Gemeinsame Verweisschicht fuer Dateianlagen der Fachmodule. Ein Fachobjekt behaelt seine
// Metadaten-Tabelle; der Dateiinhalt liegt genau einmal als normales Dokument im zentralen
// Dokumentenspeicher. Beim Entfernen eines Fachverweises wird die Datei bewusst nicht geloescht.

const path = require('path');

function isoDate(value) {
  const raw = String(value || '').trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(raw);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  return new Date().toISOString().slice(0, 10);
}

function datedName(value, date) {
  const raw = String(value || '').trim() || 'Unbenannt';
  if (/^\d{6}(?:\s|$)/.test(raw)) return raw;
  const day = isoDate(date);
  return `${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)} ${raw}`;
}

function createModuleFiles(options) {
  const opt = options || {};
  if (!opt.db) throw new Error('module-files benoetigt eine Datenbank.');
  if (!opt.documents) throw new Error('module-files benoetigt die Dokument-Helfer.');
  const db = opt.db;
  const documents = opt.documents;
  const { isLiveCaseId } = require('../demo/data-identities');

  const linkGet = db.prepare(`
    SELECT l.module, l.owner_id, l.slot, l.detail_json, f.*
      FROM doc_links l
      JOIN doc_files f ON f.id = l.file_id
     WHERE l.module = ? AND l.owner_id = ? AND l.slot = ?
  `);
  const linkAnySlotForCase = db.prepare(`
    SELECT l.module, l.owner_id, l.slot, l.detail_json, f.*
      FROM doc_links l
      JOIN doc_files f ON f.id = l.file_id
     WHERE l.module = ? AND l.slot = ?
       AND f.area = 'case' AND f.case_id = ?
     ORDER BY l.created_at LIMIT 1
  `);
  const linkInsert = db.prepare(`
    INSERT INTO doc_links (module, owner_id, slot, file_id, detail_json)
    VALUES (@module, @ownerId, @slot, @fileId, @detailJson)
  `);
  const linkInsertIgnore = db.prepare(`
    INSERT OR IGNORE INTO doc_links (module, owner_id, slot, file_id, detail_json)
    VALUES (@module, @ownerId, @slot, @fileId, @detailJson)
  `);
  const linkDelete = db.prepare('DELETE FROM doc_links WHERE module = ? AND owner_id = ? AND slot = ?');
  const linksForOwnerDelete = db.prepare('DELETE FROM doc_links WHERE module = ? AND owner_id = ?');
  const createdBySet = db.prepare('UPDATE doc_files SET created_by = COALESCE(created_by, ?) WHERE id = ?');
  const importRemember = db.prepare(`
    INSERT OR IGNORE INTO doc_module_import (quelle, quell_id, file_id) VALUES (?, ?, ?)
  `);
  const caseById = db.prepare('SELECT id FROM cases WHERE id = ?');
  const casesByLabel = db.prepare('SELECT id FROM cases WHERE label = ? ORDER BY id');

  function caseIdFor(caseId, caseLabel) {
    const explicit = String(caseId || '').trim();
    // Eine gesendete ID darf nie durch ein gleichnamiges Aktenlabel auf einen
    // anderen Fall "repariert" oder still zur Büroablage herabgestuft werden.
    if (explicit) {
      if (isLiveCaseId(explicit) && caseById.get(explicit)) return explicit;
      throw new Error('Die angegebene Fall-ID existiert nicht.');
    }
    const label = String(caseLabel || '').trim();
    const rows = label ? casesByLabel.all(label).filter(r=>isLiveCaseId(r.id)) : [];
    return rows.length === 1 ? String(rows[0].id) : '';
  }

  function target(spec) {
    const date = isoDate(spec.date);
    const year = date.slice(0, 4);
    const month = date.slice(5, 7);
    const caseId = caseIdFor(spec.caseId, spec.caseLabel);
    const module = String(spec.module || '');
    if (Array.isArray(spec.folders) && spec.folders.length) {
      const area = spec.area === 'case' ? 'case' : 'office';
      if (area === 'case' && !caseId) throw new Error('Fallbezug fuer die Dokumentablage fehlt.');
      return { area, caseId: area === 'case' ? caseId : '', folders: spec.folders, date };
    }
    if (module === 'case-document') {
      if (!caseId) throw new Error('Fallbezug fuer den Dokumentenausgang fehlt.');
      return { area: 'case', caseId, folders: ['11 - Betreuungsführung', 'Dokumentenausgang', year, month], date };
    }
    if (module === 'inbox') {
      return caseId
        ? { area: 'case', caseId, folders: ['00 - Eingang'], date }
        : { area: 'office', caseId: '', folders: ['Posteingang', year, month], date };
    }
    if (module === 'finance-statement') {
      return { area: 'office', caseId: '', folders: ['Finanzen', 'Kontoauszüge', year, month], date };
    }
    if (module === 'finance-receipt') {
      return { area: 'office', caseId: '', folders: ['Finanzen', 'Belege', year, month], date };
    }
    if (module === 'office-logo') {
      return { area: 'office', caseId: '', folders: ['Stammdaten'], date };
    }
    if (module === 'todo-attachment' || module === 'calendar-attachment') {
      return caseId
        ? { area: 'case', caseId, folders: ['11 - Betreuungsführung', 'Schriftverkehr', year, month], date }
        : { area: 'office', caseId: '', folders: ['Termine & Aufgaben', year, month], date };
    }
    throw new Error('Unbekannte Modulablage: ' + module);
  }

  function resolve(module, ownerId, slot, allowSharedSlot, caseId) {
    const expectedCaseId = String(caseId || '');
    let exact = linkGet.get(String(module), String(ownerId), String(slot || ''));
    if (exact && expectedCaseId
      && (exact.area !== 'case' || String(exact.case_id || '') !== expectedCaseId)) {
      exact = null;
    }
    /*
     * Geteilte Fotokennungen sind nur innerhalb EINER Fallakte gemeinsam.
     * Ein globaler module+slot-Fallback könnte bei historisch wiederverwendeten
     * Kennungen sonst Dokumente zwischen zwei Fällen ausliefern.
     */
    const shared = allowSharedSlot && expectedCaseId
      ? linkAnySlotForCase.get(String(module), String(slot || ''), expectedCaseId)
      : null;
    const row = exact || shared;
    if (!row || row.deleted_at || !isLiveCaseId(row.case_id)) return null;
    const filePath = row.cloud_mount_id ? null : documents.findBlobPath(row);
    return filePath ? { row, filePath } : { row, filePath: null };
  }

  // Während eines Cloud-Aufrufs können Rechte, Zuordnung und Token wechseln.
  // Die ursprünglichen Routengates bleiben bestehen. Diese zusätzliche Wache
  // prüft vor der Übertragung und erneut unmittelbar vor Freigabe/Commit.
  function guard(req, permission, caseId, stillValid) {
    const ext = req.extUser;
    const userId = ext ? ext.id : req.session.userId;
    const expected = String(caseId || '');
    const write = permission.startsWith('edit');
    return row => {
      const user = db.prepare('SELECT * FROM live_users WHERE id=? AND active=1 AND allow_online=1').get(userId);
      if (!user || user.is_demo) return false;
      const { hasPermission } = require('../../middleware/authorization');
      const can = key => hasPermission(user, 'online', key);
      if (!can(permission)) return false;
      if (ext && (!can('useExtension') || (!write && !can('viewCases')) ||
        !db.prepare('SELECT 1 FROM api_tokens WHERE id=? AND user_id=? AND revoked=0').get(ext.tokenId, userId))) return false;
      if (row && (row.area !== (expected ? 'case' : 'office') || String(row.case_id || '') !== expected ||
        (row.visibility === 'admin' && !user.is_admin))) return false;
      const session = { userId, isAdmin: !!user.is_admin, canViewAllCases: can('viewAllCases') };
      if (expected) {
        const { darfSehen, darfBearbeiten } = require('../cases/case-visibility');
        if (!(write ? darfBearbeiten : darfSehen)(session, expected)) return false;
      }
      return !stillValid || !!stillValid(session);
    };
  }

  // null = lokaler Bestand, false = Fehlerantwort bereits gesendet.
  // Ein nicht lesbares Cloud-Original darf nie auf einen Altpfad ausweichen.
  async function readCloud(res, central, authorized) {
    const row = central?.row;
    if (!row?.cloud_mount_id) return null;
    const denied = () => {
      res.status(403).json({ error: 'Kein Zugriff auf diese Anlage.' });
      return false;
    };
    const unchanged = () => {
      const current = row.module ? linkGet.get(row.module, row.owner_id, row.slot) : documents.dateiZeile(row.id);
      return current && !current.deleted_at && current.id === row.id &&
        current.cloud_mount_id === row.cloud_mount_id && current.sha256 === row.sha256 && authorized(current);
    };
    try {
      if (!unchanged()) return denied();
      const bytes = await documents.cloudStorage.read(row);
      if (!unchanged()) return denied();
      return bytes;
    } catch (_) {
      res.status(502).json({ error: 'Die Cloud-Anlage konnte nicht abgerufen oder geprüft werden.' });
      return false;
    }
  }

  function store(spec) {
    if (documents.cloudOnly?.()) throw new Error('Das Cloud-Ziel benötigt die asynchrone Dokumentablage.');
    return place(spec, false);
  }

  async function storeAsync(spec, authorized, attach) {
    return place(spec, !!documents.cloudOnly?.(), authorized, attach);
  }

  function place(spec, cloud, authorized, attach) {
    const module = String(spec.module || '');
    const ownerId = String(spec.ownerId || '');
    const slot = String(spec.slot || '');
    if (!module || !ownerId) throw new Error('Modul und Fachobjekt-Kennung sind erforderlich.');
    const existing = linkGet.get(module, ownerId, slot);
    if (!isLiveCaseId(spec.caseId) || !isLiveCaseId(existing?.case_id)) throw new Error('Die angegebene Fall-ID existiert nicht.');
    if (existing && !existing.deleted_at) {
      if (attach) throw new Error('Diese Fachanlage ist bereits verknüpft.');
      const filePath = documents.findBlobPath(existing);
      if (filePath) return { id: existing.id, name: existing.name, row: existing, filePath, reused: true, adjustments: [] };
      throw new Error('Der vorhandene Modulverweis zeigt auf einen fehlenden Dateiinhalt.');
    }
    const destination = target(spec);
    const destinationRow = { area: destination.area, case_id: destination.caseId };
    if (cloud && (db.inTransaction || !authorized(destinationRow))) {
      throw new Error('Das Ziel der Cloud-Anlage ist nicht verfügbar.');
    }
    const folderId = documents.ordnerSicherstellen(destination.area, destination.caseId, destination.folders);
    const fileName = spec.keepName ? String(spec.filename || 'Unbenannt') : datedName(spec.filename, destination.date);
    function link(id) {
      linkInsert.run({ module, ownerId, slot, fileId: id, detailJson: JSON.stringify(spec.detail || {}) });
      createdBySet.run(spec.createdBy == null ? null : spec.createdBy, id);
      const source = legacyImportKey(spec);
      if (source) importRemember.run(source.quelle, source.quellId, id);
      if (attach) attach(documents.dateiZeile(id));
    }
    if (cloud) {
      return documents.cloudPlace({
        area: destination.area, caseId: destination.caseId, folderId, fileName,
        mimeType: spec.mimeType, bytes: spec.bytes, createdBy: spec.createdBy,
        authorized: () => authorized(destinationRow), link
      }).then(placed => ({ ...placed, row: documents.dateiZeile(placed.id), filePath: null, reused: false, target: destination }));
    }
    const placed = documents.dateiAblegen(
      destination.area,
      destination.caseId,
      folderId,
      fileName,
      String(spec.mimeType || 'application/octet-stream'),
      spec.bytes,
      spec.createdBy
    );
    try {
      db.transaction(link)(placed.id);
    } catch (error) {
      // Kein stilles Loeschen bei einem Verknuepfungsfehler: die bereits sicher geschriebene
      // Datei wandert wiederherstellbar in den Papierkorb.
      const row = documents.dateiZeile(placed.id);
      if (row) {
        try { documents.dateiPapierkorb(row, spec.createdBy || null); } catch (_ignore) { /* Abgleich meldet sie */ }
      }
      throw error;
    }
    const row = documents.dateiZeile(placed.id);
    return {
      id: placed.id,
      name: placed.name,
      row,
      filePath: row && documents.findBlobPath(row),
      reused: false,
      adjustments: placed.adjustments || [],
      target: destination
    };
  }

  function legacyImportKey(spec) {
    const module = String(spec.module || '');
    const ownerId = String(spec.ownerId || '');
    const slot = String(spec.slot || '');
    if (module === 'doku-photo') {
      const caseId = String(spec.caseId || (spec.detail && spec.detail.caseId) || '');
      return caseId && slot ? { quelle: 'dokuanlagen', quellId: `${caseId}/${slot}` } : null;
    }
    if (module === 'inbox') return { quelle: 'posteingang', quellId: ownerId };
    if (module === 'finance-receipt') return { quelle: 'belege', quellId: ownerId };
    if (module === 'finance-statement') return { quelle: 'auszuege', quellId: ownerId };
    if (module === 'todo-attachment') return { quelle: 'todo-anlagen', quellId: `${ownerId}/${slot}` };
    if (module === 'calendar-attachment') return { quelle: 'kalender-anlagen', quellId: `${ownerId}/${slot}` };
    if (module === 'office-logo') return { quelle: 'buero-logo', quellId: ownerId };
    if (module === 'case-document') return { quelle: 'falldokumente', quellId: ownerId };
    return null;
  }

  function replace(spec) {
    const found = resolve(spec.module, spec.ownerId, spec.slot, false);
    if (!found) return store(spec);
    if (!found.filePath) throw new Error('Der vorhandene Modulverweis zeigt auf einen fehlenden Dateiinhalt.');
    documents.dateiErsetzen(found.row, String(spec.mimeType || found.row.mime_type || 'application/octet-stream'), spec.bytes);
    let row = documents.dateiZeile(found.row.id);
    const wanted = spec.keepName
      ? String(spec.filename || row.name)
      : datedName(spec.filename || row.name, spec.date);
    if (wanted && wanted !== row.name) {
      documents.dateiVerschieben(row, row.folder_id, wanted);
      row = documents.dateiZeile(row.id);
    }
    return {
      id: row.id,
      name: row.name,
      row,
      filePath: documents.findBlobPath(row),
      reused: true,
      adjustments: []
    };
  }

  function unlink(module, ownerId, slot) {
    return linkDelete.run(String(module), String(ownerId), String(slot || '')).changes;
  }

  function linkExisting(module, ownerId, slot, fileId, detail) {
    const file = documents.dateiZeile(String(fileId || ''));
    if (!file) throw new Error('Zentrale Datei fuer den Verweis wurde nicht gefunden.');
    linkInsertIgnore.run({
      module: String(module),
      ownerId: String(ownerId),
      slot: String(slot || ''),
      fileId: file.id,
      detailJson: JSON.stringify(detail || {})
    });
    return resolve(module, ownerId, slot, false);
  }

  function unlinkOwner(module, ownerId) {
    return linksForOwnerDelete.run(String(module), String(ownerId)).changes;
  }

  function rename(module, ownerId, slot, wantedName) {
    const found = resolve(module, ownerId, slot, false);
    if (!found || (!found.filePath && !found.row.cloud_mount_id)) return null;
    const moved = documents.dateiVerschieben(found.row, found.row.folder_id, wantedName);
    return { row: documents.dateiZeile(found.row.id), moved };
  }

  function moveTo(spec) {
    const found = resolve(spec.module, spec.ownerId, spec.slot, !!spec.allowSharedSlot);
    if (!found || (!found.filePath && !found.row.cloud_mount_id)) return null;
    const destination = target(spec);
    const folderId = documents.ordnerSicherstellen(destination.area, destination.caseId, destination.folders);
    let sourceName = String(spec.filename || found.row.name);
    if (spec.redate) sourceName = sourceName.replace(/^\d{6}\s+/, '');
    const wantedName = spec.keepName ? sourceName : datedName(sourceName, destination.date);
    const moved = documents.dateiUmhaengen(
      found.row,
      destination.area,
      destination.caseId,
      folderId,
      wantedName
    );
    return { row: documents.dateiZeile(found.row.id), moved, target: destination };
  }

  function legacyPath(parts) {
    return path.join(...parts.map((part) => String(part)));
  }

  return {
    isoDate,
    datedName,
    caseIdFor,
    target,
    resolve,
    guard,
    readCloud,
    storeAsync,
    store,
    replace,
    linkExisting,
    unlink,
    unlinkOwner,
    rename,
    moveTo,
    legacyPath
  };
}

module.exports = { createModuleFiles, isoDate, datedName };
