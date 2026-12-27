'use strict';

const crypto = require('node:crypto');
const secrets = require('../../security/crypto');

const KEY = 'documents_storage_target';
const ROOT = 'Betreuungsbuero-Ablage-v1';
const CLOUD_KINDS = new Set(['webdav', 'onedrive', 'gdrive']);
const MAX_BYTES = 64 * 1024 * 1024;
const localDisabled = 'Der lokale Dateispeicher ist ausgeschaltet. Bitte die Datei über den Datei-Explorer als neues Dokument in der Cloud ablegen.';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const remoteName = id => {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Ungültige Dokumentkennung.');
  return id + '.bb';
};
function create(db, mount) {
  const target = db.prepare('SELECT data_json FROM office_json WHERE key=?');
  const used = db.prepare('SELECT 1 FROM doc_files WHERE cloud_mount_id=? LIMIT 1');
  const active = new Set();
  function current() {
    const row = target.get(KEY);
    if (!row) return { localFiles: true, mountId: '' };
    let value;
    try { value = JSON.parse(row.data_json); } catch (_) { /* Kein lokaler Rückfall. */ }
    if (value?.localFiles === true) return { localFiles: true, mountId: '' };
    return { localFiles: false, mountId: typeof value?.mountId === 'string' ? value.mountId : '' };
  }
  function check(id) {
    if (!id || !CLOUD_KINDS.has(mount.info(id)?.kind)) throw new Error('Bitte eine aktive Cloud-Verbindung auswählen.');
  }
  function locked(id) {
    return !!id && (id === current().mountId || !!used.get(id) || [...active].some(op => op.id === id));
  }
  async function read(row, options) {
    check(row.cloud_mount_id);
    if (!Number.isSafeInteger(row.size) || row.size < 1 || row.size > MAX_BYTES) throw new Error('Ungültige Dokumentgröße.');
    const object = await mount.read(row.cloud_mount_id, [ROOT, remoteName(row.id)], {...options, limit:row.size+28});
    const bytes = secrets.openDocument(object.bytes, row.id);
    if (bytes.length !== row.size || sha(bytes) !== row.sha256) throw new Error('Inhalt der Cloud-Datei stimmt nicht mit dem Dokument überein.');
    return bytes;
  }
  async function verify(id) {
    check(id);
    // Testet mit einem eigenen Zufallsobjekt auch Schreiben, Lesen und Entfernen.
    // Eine erfolgreiche Auflistung allein beweist kein Schreibrecht.
    const key = crypto.randomUUID();
    const bytes = crypto.randomBytes(32);
    const name = remoteName(key);
    const payload = secrets.sealDocument(bytes, key);
    await mount.mkdir(id, [ROOT]);
    await mount.write(id, [ROOT], name, payload);
    try {
      await read({ id: key, cloud_mount_id: id, size: bytes.length, sha256: sha(bytes) });
    } finally { await mount.remove(id, [ROOT, name]); }
  }
  async function set(value, userId, authorized) {
    if (typeof value?.localFiles !== 'boolean') throw new Error('Ungültiges Speicherziel.');
    const next = { localFiles: value.localFiles, mountId: value.localFiles ? '' : String(value.mountId || '') };
    if (active.size) throw new Error('Ein Cloud-Vorgang läuft. Bitte kurz warten.');
    const op = { id: next.mountId };
    active.add(op);
    try {
      if (!next.localFiles) {
        check(next.mountId);
        try { await verify(next.mountId); }
        catch (_) { throw new Error('Cloud-Test fehlgeschlagen. Verbindung, Schreib- und Löschrechte sowie Serververschlüsselung prüfen. Das bisherige Ziel bleibt erhalten.'); }
      }
      if (!authorized() || active.size !== 1) throw new Error('Die Einstellung konnte nicht übernommen werden. Bitte erneut prüfen.');
      db.prepare(`INSERT INTO office_json(key,data_json,updated_by) VALUES(?,?,?)
        ON CONFLICT(key) DO UPDATE SET data_json=excluded.data_json,updated_by=excluded.updated_by,updated_at=datetime('now')`)
        .run(KEY, JSON.stringify(next), userId);
      return next;
    } finally { active.delete(op); }
  }
  async function store(id, bytes, commit) {
    const { mountId, localFiles } = current();
    if (localFiles) throw new Error('Das Speicherziel hat sich geändert. Bitte erneut öffnen.');
    check(mountId);
    if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('Cloud-Dateien müssen zwischen 1 Byte und 64 MiB groß sein.');
    const op = {id: mountId};
    active.add(op);
    let uploaded = false;
    const row = { id, cloud_mount_id: mountId, size: bytes.length, sha256: sha(bytes) };
    const name = remoteName(id);
    try {
      await mount.write(mountId, [ROOT], name, secrets.sealDocument(bytes, id));
      uploaded = true;
      await read(row);
      if (current().mountId !== mountId) throw new Error('Das Ziel wurde während der Übertragung geändert.');
      return db.transaction(commit)(row);
    } catch (error) {
      // Nur das für diesen fehlgeschlagenen Upload neu erzeugte Objekt zurücknehmen.
      if (uploaded) {
        try { await mount.remove(mountId, [ROOT, name]); }
        catch (_) { throw new Error('Cloud-Ablage abgebrochen. Ein verschlüsseltes Restobjekt konnte nicht entfernt werden. Bitte die Verbindung prüfen.'); }
      }
      throw new Error('Die Cloud-Ablage konnte nicht bestätigt werden. Es wurde keine lokale Ersatzdatei angelegt.');
    } finally { active.delete(op); }
  }
  async function remove(row) {
    check(row.cloud_mount_id);
    await mount.remove(row.cloud_mount_id, [ROOT, remoteName(row.id)]);
  }
  return { current, set, store, read, remove, locked };
}

module.exports = { create, ROOT, MAX_BYTES, localDisabled };
