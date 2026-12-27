#!/usr/bin/env node
'use strict';

// Isolierter Leser. Keine Serverinitialisierung, Migration, .env oder Tokenrotation.
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const cloud = require('../src/modules/documents/cloud-storage');
const secrets = require('../src/security/crypto');

function check(ok) { if (!ok) throw new Error('Cloud-Prüfung fehlgeschlagen.'); }
function secureUrl(value) {
  const url = new URL(value);
  check(url.protocol === 'https:' && !url.username && !url.password && !url.hash);
  return url;
}

async function download(kind, cfg, segments, limit, request) {
  const signal = AbortSignal.timeout(120000);
  async function get(url, authorization, max, oneDrive = false) {
    const response = await request(secureUrl(url), {
      headers: authorization ? {Authorization: authorization} : {}, redirect: 'manual', signal
    });
    if (oneDrive && response.status === 302) {
      // Graph liefert einen vorautorisierten Link. Niemals den Bearer weiterreichen.
      await response.body?.cancel();
      const next = secureUrl(response.headers.get('location'));
      check(/\.(sharepoint\.com|1drv\.com|onedrive\.com|storage\.live\.com)$/.test(next.hostname));
      return get(next, null, max);
    }
    if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > max) {
      await response.body?.cancel();
      throw new Error('Cloud-Abruf fehlgeschlagen.');
    }
    let size = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      size += chunk.length;
      check(size <= max);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, size);
  }
  const suffix = segments.map(encodeURIComponent).join('/');
  if (kind === 'webdav') {
    const url = secureUrl(cfg.url);
    check(!url.search);
    url.pathname = url.pathname.replace(/\/?$/, '/') + suffix;
    const credentials = String(cfg.username || '') + ':' + secrets.decryptStrict(cfg.passEnc || '');
    return get(url, 'Basic ' + Buffer.from(credentials).toString('base64'), limit);
  }
  // Ein Refresh könnte den vom laufenden Server benötigten Refresh-Token ersetzen.
  // Nur im Snapshot bereits autorisierte GETs sind hier zulässig.
  const access = secrets.decryptStrict(cfg.accessEnc);
  check(access && Number(cfg.accessBis) > Date.now());
  const bearer = 'Bearer ' + access;
  if (kind === 'onedrive') {
    return get('https://graph.microsoft.com/v1.0/me/drive/root:/' + suffix + ':/content', bearer, limit, true);
  }
  check(kind === 'gdrive');
  const files = 'https://www.googleapis.com/drive/v3/files';
  let parent = 'root';
  for (const [i, name] of segments.entries()) {
    const q = "'" + parent + "' in parents and name='" + name + "' and trashed=false and mimeType" +
      (i === 0 ? '=' : '!=') + "'application/vnd.google-apps.folder'";
    const params = new URLSearchParams({q, fields:'files(id),nextPageToken,incompleteSearch', pageSize:'2'});
    const found = JSON.parse((await get(files + '?' + params, bearer, 65536)).toString());
    check(!found.incompleteSearch && !found.nextPageToken && Array.isArray(found.files) && found.files.length === 1);
    parent = found.files[0].id;
    check(typeof parent === 'string' && /^[a-zA-Z0-9_-]+$/.test(parent));
  }
  return get(files + '/' + parent + '?alt=media', bearer, limit);
}

async function backup(snapshot, directory, expected, request = globalThis.fetch, offline = false) {
  check(fs.lstatSync(snapshot).isFile() && Number.isSafeInteger(expected) && expected > 0);
  check(/^[0-9a-f]{64}$/i.test(process.env.ENCRYPTION_KEY || ''));
  const db = new Database(snapshot, {readonly:true, fileMustExist:true});
  let created = false;
  try {
    db.pragma('query_only = ON');
    const mounts = db.prepare('SELECT kind,config_json FROM doc_mounts WHERE id=? AND enabled=1');
    const files = db.prepare("SELECT id,cloud_mount_id,size,sha256 FROM doc_files WHERE cloud_mount_id IS NOT '' ORDER BY id");
    if (!offline) {
      fs.mkdirSync(directory, {mode:0o700});
      created = true;
    }
    check(fs.lstatSync(directory).isDirectory());
    let count = 0, current, encrypted, target;
    const storage = cloud.create(db, {
      info: id => mounts.get(id),
      async read(id, segments) {
        target = path.join(directory, segments[1]);
        const limit = current.size + 28;
        if (offline) {
          const stat = fs.lstatSync(target);
          check(stat.isFile() && stat.size === limit);
          encrypted = fs.readFileSync(target);
        } else {
          const mount = mounts.get(id);
          encrypted = await download(mount.kind, JSON.parse(mount.config_json), segments, limit, request);
        }
        check(encrypted.length === limit);
        return {bytes:encrypted};
      }
    });
    for (const row of files.iterate()) {
      check(typeof row.id === 'string' && Number.isSafeInteger(row.size) && row.size > 0 && row.size <= cloud.MAX_BYTES);
      current = row;
      // Originaler Dokumentenleser prüft ID-Bindung, GCM, Klartextgröße und SHA-256 im RAM.
      const plain = await storage.read(row);
      plain.fill(0);
      if (!offline) {
        fs.writeFileSync(target, encrypted, {flag:'wx',mode:0o600});
        check(fs.readFileSync(target).equals(encrypted));
      }
      encrypted = null;
      count++;
    }
    check(count === expected && fs.readdirSync(directory).length === expected);
    return count;
  } catch (error) {
    if (created) fs.rmSync(directory, {recursive:true,force:true});
    throw error;
  } finally { db.close(); }
}

if (require.main === module) {
  const [mode, snapshot, directory, number] = process.argv.slice(2);
  if (!['save','verify'].includes(mode)) process.exitCode = 64;
  else backup(snapshot, directory, Number(number), globalThis.fetch, mode === 'verify')
    .then(n => console.log('CLOUD_VERIFIED=' + n))
    .catch(() => { console.error('Cloud-Dateien unvollständig oder nicht prüfbar.'); process.exitCode = 64; });
}
module.exports = {backup};
