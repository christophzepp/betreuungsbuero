'use strict';

// Einseitige Sicherungen und getrennte, rein lesende Importvorschau.
// Joplin Data API: https://joplinapp.org/help/api/references/rest_api/
// Nextcloud Notes API >= 1.2: https://github.com/nextcloud/notes/blob/main/docs/api/v1.md
const crypto = require('node:crypto');
const transport = require('./transport');
const { fail, validateConfig } = transport;
const hash = (...values) => crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex');
const hexId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const defaultCategory = 'Betreuungsbuero';

function checkedNote(note) {
  const { key, title, markdown } = note || {};
  if (typeof key !== 'string' || !/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(key) ||
      typeof title !== 'string' || title.length > 500 || !title.isWellFormed() || title.includes('\0')) fail('INVALID_NOTE');
  checkText(markdown);
  return { key:key.replaceAll('-', '').toLowerCase(), title:title.trim() || 'Notiz', markdown };
}

function checkText(markdown) {
  if (typeof markdown !== 'string' || Buffer.byteLength(markdown) > 1024 * 1024 || !markdown.isWellFormed() || markdown.includes('\0')) fail('INVALID_NOTE');
  // Der Clipper lädt eingebettete Bilder und PDFs bei POST selbst nach.
  // Keine Fremdabrufe, keine lokalen Medien und kein stilles Entfernen von Inhalt.
  const media = /!\s*\[|\[\s*embedded_pdf\s*\]|<\s*\/?(?:img|svg|image|object|embed|script|link|video|audio|source|picture|iframe|style|base|meta|applet|input|body)\b/i;
  const localLink = /\bfile\s*:|\]\s*(?:\(|:)\s*<?(?:[a-z]:[\\/]|[\\/]|\.\.?[\\/]|data:)/i;
  if (media.test(markdown) || localLink.test(markdown)) {
    fail('INVALID_NOTE', 'Bitte für die Textsicherung eingebettete Medien und lokale Dateilinks entfernen.');
  }
}

// Die API liefert standardmäßig Seiten, ältere Clients liefern einen Baum.
// Auch Unterordner einer Freigabe und verwaiste Ordner bleiben ausgeschlossen.
async function listFolders(config) {
  const cfg = validateConfig(config);
  if (cfg.provider !== 'joplin') fail('INVALID_CONFIG');
  const folders = new Map();
  function add(item, parent = '', depth = 1) {
    if (depth > 100 || !hexId(item?.id) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 1024 ||
        !item.title.isWellFormed() || item.title.includes('\0') || folders.has(item.id) || folders.size >= 10000 ||
        (parent && item.parent_id && item.parent_id !== parent)) fail('BAD_RESPONSE');
    folders.set(item.id, { ...item, parent_id:item.parent_id || parent });
    if (item.children) {
      if (!Array.isArray(item.children)) fail('BAD_RESPONSE');
      for (const child of item.children) add(child, item.id, depth + 1);
    }
  }
  const fields = 'id,title,parent_id,is_shared,share_id,deleted_time,encryption_applied';
  for (let page = 1; ; page++) {
    if (page > 100) fail('BAD_RESPONSE');
    const data = await transport.request(cfg, { path:'/folders', query:{ fields, limit:100, page } });
    const items = Array.isArray(data) ? data : data.items;
    if (!Array.isArray(items) || (data.has_more != null && typeof data.has_more !== 'boolean')) fail('BAD_RESPONSE');
    for (const item of items) add(item);
    if (!data.has_more) break;
    if (!items.length) fail('BAD_RESPONSE');
  }
  const result = [];
  for (const id of folders.keys()) {
    const names = [];
    let item = folders.get(id);
    while (item && isPrivate(item)) {
      if (names.length >= 100) fail('BAD_RESPONSE');
      names.unshift(item.title);
      if (!item.parent_id) {
        result.push({ id, title:names.join(' / ') });
        break;
      }
      item = folders.get(item.parent_id);
    }
  }
  return result;
}

function isPrivate(item) {
  return (item.is_shared === 0 || item.is_shared === false) && !item.share_id &&
    !item.deleted_time && !item.encryption_applied && !item.is_conflict;
}

async function selectedFolder(cfg) {
  const folders = await listFolders(cfg);
  if (!cfg.folderId && folders.length === 1) return folders[0].id;
  if (!folders.some(item => item.id === cfg.folderId)) fail('INVALID_CONFIG', 'Bitte ein verfügbares privates Joplin-Notizbuch auswählen.');
  return cfg.folderId;
}

async function testConnection(config) {
  const cfg = validateConfig(config);
  if (cfg.provider === 'joplin') await selectedFolder(cfg);
  else {
    const settings = await transport.request(cfg, { path:'/settings' });
    if (typeof settings.notesPath !== 'string' || typeof settings.fileSuffix !== 'string') {
      fail('BAD_RESPONSE', 'Bitte Nextcloud Notes ab Version 4.1 und die Basisadresse prüfen.');
    }
  }
  return true;
}

// Joplin bietet kein bedingtes PUT. Eine eigene, reproduzierbare POST-ID je Fassung
// vermeidet das Überschreiben paralleler Änderungen und Duplikate bei Wiederholung.
async function saveJoplin(cfg, note, previous, beforeWrite) {
  const folderId = await selectedFolder(cfg);
  const digest = hash(folderId, note.title, note.markdown);
  const versionId = sum => hash('joplin', note.key, sum).slice(0, 32);
  const remoteId = versionId(digest);
  const fields = 'id,title,body,parent_id,updated_time,is_shared,share_id,deleted_time,is_conflict,encryption_applied';
  async function read(id, sum) {
    const record = await transport.request(cfg, { path:'/notes/' + id, query:{ fields }, missing:true });
    if (!record) return null;
    if (record.id !== id || record.parent_id !== folderId || !isPrivate(record) ||
        hash(folderId, record.title, record.body) !== sum || !Number.isSafeInteger(record.updated_time)) fail('CONFLICT');
    return { remoteId:id, revision:String(record.updated_time), digest:sum };
  }
  if (previous && !previous.pending) {
    if (previous.remoteId !== versionId(previous.digest)) fail('CONFLICT');
    const last = await read(previous.remoteId, previous.digest);
    if (!last || last.revision !== previous.revision) fail('CONFLICT');
    if (last.digest === digest) return last;
  }
  const current = await read(remoteId, digest);
  if (current) return current;
  if (previous?.pending) fail('UNCERTAIN');
  const body = { id:remoteId, parent_id:folderId, title:note.title, body:note.markdown };
  const saved = await transport.request(cfg, { method:'POST', path:'/notes', body, beforeWrite });
  if (saved.id !== remoteId) fail('UNCERTAIN');
  const verified = await read(remoteId, digest);
  if (!verified) fail('UNCERTAIN');
  return verified;
}

function nextcloudTitle(note) {
  // Dateiname der Notes-App. Die Kennung bleibt auch bei gleichen Titeln eindeutig.
  const safe = note.title.replace(/[\x00-\x1f*|/\\:"<>?]/g, ' ').replace(/\s+/gu, ' ').replace(/^[. ]+/, '').trim();
  return (Array.from(safe).slice(0, 52).join('').trim() || 'Notiz') + ' - BB-' + note.key;
}

function nextcloudId(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

async function saveNextcloud(cfg, note, previous, beforeWrite) {
  const category = cfg.category ?? defaultCategory;
  const title = nextcloudTitle(note);
  const digest = hash(title, note.markdown);
  const marker = 'BB-' + note.key;
  const body = { category, title, content:note.markdown };
  let id;
  if (previous && !previous.pending) {
    id = Number(previous.remoteId);
    if (!nextcloudId(id) || String(id) !== previous.remoteId) fail('CONFLICT');
  } else {
    await testConnection(cfg);
    const list = await transport.request(cfg, { path:'/notes', query:{ category, exclude:'content' } });
    if (!Array.isArray(list) || list.some(item => !nextcloudId(item?.id) || typeof item.title !== 'string' || item.category !== category)) {
      fail('BAD_RESPONSE');
    }
    // Falls der Dienst eine Freigabe am Ziel meldet, dort auch keine erste Kopie anlegen.
    // Für einen leeren Ordner kann die Notes API dessen Freigaben nicht bestätigen.
    if (list.some(cloudBlocked)) fail('CONFLICT');
    const candidates = list.filter(item => item.title.includes(marker));
    if (candidates.length > 1) fail('CONFLICT');
    id = candidates[0]?.id;
    if (!id && previous?.pending) fail('UNCERTAIN');
  }

  async function read() {
    const remote = await transport.request(cfg, { path:'/notes/' + id, missing:true });
    if (!remote || remote.id !== id || remote.category !== category || typeof remote.title !== 'string' ||
        !remote.title.endsWith(' - ' + marker) || cloudBlocked(remote)) fail('CONFLICT');
    if (typeof remote.content !== 'string' || typeof remote.etag !== 'string' ||
        !/^(?:[a-zA-Z0-9_.-]{1,256}|"[a-zA-Z0-9_.-]{1,256}")$/.test(remote.etag)) fail('BAD_RESPONSE');
    return { remoteId:String(id), revision:remote.etag, digest:hash(remote.title, remote.content) };
  }

  if (id) {
    const current = await read();
    // Bei verlorener PUT-Bestätigung kann der Zielstand bereits exakt vorliegen.
    if (current.digest === digest) return current;
    if (previous?.digest !== current.digest || previous.revision !== current.revision || previous.pending) fail('CONFLICT');
    const updated = await transport.request(cfg, {
      method:'PUT', path:'/notes/' + id, body, ifMatch:current.revision, beforeWrite
    });
    if (updated.id !== id) fail('UNCERTAIN');
  } else {
    const created = await transport.request(cfg, { method:'POST', path:'/notes', body, beforeWrite });
    if (!nextcloudId(created.id)) fail('UNCERTAIN');
    id = created.id;
  }
  const verified = await read();
  if (verified.digest !== digest) fail('UNCERTAIN');
  return verified;
}

// Vor dem allerersten POST speichert der Aufrufer synchron {pending:true}. Bei
// ungewisser Bestätigung folgt nur ein Abgleich. Der letzte Beleg bleibt bei Fehlern erhalten.
async function backupNote(config, note, previous = null, { beforeWrite } = {}) {
  const cfg = validateConfig(config);
  const save = cfg.provider === 'joplin' ? saveJoplin : saveNextcloud;
  return save(cfg, checkedNote(note), previous, beforeWrite);
}

function cloudBlocked(item) {
  return item.error || item.readonly || item.isShared || item.shareTypes?.length;
}

// Nextcloud bietet keine eigene Liste der Kategorien. Es genügen Metadaten.
// Werden Freigaben gemeldet, sperren wir auch darunterliegende Pfade.
async function caseFolders(config, requested) {
  const cfg = validateConfig(config);
  if (cfg.provider === 'joplin') {
    const folders = await listFolders(cfg);
    if (requested === undefined) return folders;
    return folders.find(f => f.id === requested) || fail('INVALID_CONFIG');
  }
  if (requested !== undefined && !transport.validCategory(requested)) fail('INVALID_CONFIG');
  const list = await transport.request(cfg, { path:'/notes', query:{ exclude:'content,title' } });
  if (!Array.isArray(list)) fail('BAD_RESPONSE');
  const categories = new Set(), blocked = new Set();
  for (const item of list) {
    if (!nextcloudId(item?.id) || typeof item.category !== 'string') fail('BAD_RESPONSE');
    if (!transport.validCategory(item.category)) continue;
    categories.add(item.category);
    if (cloudBlocked(item)) blocked.add(item.category);
  }
  function available(id) {
    for (let path = id; path; path = path.slice(0, Math.max(0, path.lastIndexOf('/')))) {
      if (blocked.has(path)) return false;
    }
    return true;
  }
  if (requested !== undefined) {
    if (!available(requested)) fail('INVALID_CONFIG');
    // Auch ein neuer, von Hand eingegebener Pfad ist erlaubt. Erst eine
    // ausdrücklich freigegebene Sicherung legt dort die erste Notiz an.
    return { id:requested, title:requested };
  }
  return Array.from(categories).filter(available).sort().map(id => ({ id, title:id }));
}

const joplinFields = 'id,title,parent_id,updated_time,is_shared,share_id,deleted_time,is_conflict,encryption_applied,is_todo,markup_language';
function metadata(cfg, item) {
  const joplin = cfg.provider === 'joplin';
  if (!item || !(joplin ? hexId(item.id) : nextcloudId(item.id))) fail('BAD_RESPONSE');
  if (joplin ? item.parent_id !== cfg.folderId || !isPrivate(item) || item.is_todo || item.is_locked ||
      (item.markup_language != null && item.markup_language !== 1)
    : item.category !== cfg.category || cloudBlocked(item)) return null;
  if (typeof item.title !== 'string' || !item.title.isWellFormed() || item.title.length > 4096 ||
      item.title.includes('\0')) fail('BAD_RESPONSE');
  const time = joplin ? item.updated_time : item.modified;
  const ms = time * (joplin ? 1 : 1000);
  const modified = Number.isSafeInteger(time) && ms > 0 && ms < 8640000000000000 ? new Date(ms).toISOString() : '';
  return { id:String(item.id), title:item.title, modified };
}

async function listNotes(config) {
  const cfg = validateConfig(config);
  const notes = new Map();
  function add(item) {
    const info = metadata(cfg, item);
    if (!info) return;
    if (notes.has(info.id) || notes.size >= 10000) fail('BAD_RESPONSE');
    notes.set(info.id, info);
  }
  if (cfg.provider === 'joplin') {
    if (!cfg.folderId) fail('INVALID_CONFIG');
    await selectedFolder(cfg);
    for (let page = 1; ; page++) {
      if (page > 100) fail('BAD_RESPONSE');
      const data = await transport.request(cfg, { path:'/folders/' + cfg.folderId + '/notes',
        query:{ fields:joplinFields, limit:100, page } });
      const items = Array.isArray(data) ? data : data.items;
      if (!Array.isArray(items) || (data.has_more != null && typeof data.has_more !== 'boolean')) fail('BAD_RESPONSE');
      for (const item of items) add(item);
      if (!data.has_more) break;
      if (!items.length) fail('BAD_RESPONSE');
    }
  } else {
    if (!cfg.category) fail('INVALID_CONFIG');
    const list = await transport.request(cfg, { path:'/notes', query:{ category:cfg.category, exclude:'content' } });
    if (!Array.isArray(list)) fail('BAD_RESPONSE');
    for (const item of list) add(item);
  }
  return Array.from(notes.values()).sort((a,b) => b.modified.localeCompare(a.modified) || a.title.localeCompare(b.title,'de'));
}

// Nur den angeforderten Text laden, erst nach Kontrolle der Ordnerzugehörigkeit.
// Auch die zweite Antwort prüfen, falls die Notiz zwischenzeitlich verschoben wurde.
async function previewNote(config, id) {
  const cfg = validateConfig(config);
  const joplin = cfg.provider === 'joplin';
  if (typeof id !== 'string' || (joplin ? !cfg.folderId || !hexId(id)
    : !cfg.category || !nextcloudId(Number(id)) || String(Number(id)) !== id)) fail('INVALID_CONFIG');
  if (joplin) await selectedFolder(cfg);
  const path = '/notes/' + id;
  async function read(query) {
    const item = await transport.request(cfg, { path, query, missing:true });
    if (!item || String(item.id) !== id || !metadata(cfg, item)) fail('EXTERNAL_NOTE');
    return item;
  }
  await read(joplin ? { fields:joplinFields } : { exclude:'content' });
  const item = await read(joplin ? { fields:joplinFields + ',body' } : {});
  const markdown = joplin ? item.body : item.content;
  // Das Feld is_locked fehlt in älteren Clipper-Versionen. Neuere liefern
  // bei gesperrten Inhalten anstelle des Texts diesen festen Platzhalter.
  if (joplin && markdown === 'The content of this note is locked') fail('EXTERNAL_NOTE');
  checkText(markdown);
  return { ...metadata(cfg, item), markdown };
}

module.exports = { validateConfig, testConnection, listFolders, backupNote, defaultCategory, caseFolders, listNotes, previewNote };
