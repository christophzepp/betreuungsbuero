import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, mkdir, lstat, realpath, link, unlink, opendir, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { Fault, uuidPattern } from '@betreuungsbuero/contracts';
import { documentLimit, type UploadSpec, type BlobManifest } from '@betreuungsbuero/contracts/documents';
import type { DocumentStore } from '@betreuungsbuero/application/document-ports';
export type StorageCheckpoint = 'chunk-written' | 'file-written' | 'file-synced' | 'object-linked' | 'directory-synced' | 'staging-cleaned';
function integrity(): never { throw new Fault(503, 'DOCUMENT_INTEGRITY', 'Die gespeicherten Dokumentbytes fehlen oder passen nicht zur Prüfsumme. Die Version bleibt gesperrt.'); }
export function storageFailure(error: unknown): never {
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'ENOSPC' || code === 'EDQUOT' || code === '53100') throw new Fault(507, 'STORAGE_FULL', 'Der Speicher ist voll. Der Vorgang ist nicht bestätigt; Speicher freigeben und denselben Vorgang prüfen.');
  if (['ENOENT', 'ELOOP', 'EISDIR'].includes(code ?? '')) integrity();
  throw error;
}
function mediaType(prefix: Buffer) {
  if (prefix.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (prefix.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (prefix[0] === 255 && prefix[1] === 216 && prefix[2] === 255) return 'image/jpeg';
  if (/^GIF8[79]a/.test(prefix.toString('ascii', 0, 6))) return 'image/gif';
  // Conservative text sniffing only; text is always escaped, never interpreted as markup.
  try { const text = new TextDecoder('utf-8', { fatal: true }).decode(prefix, { stream: true }); if (!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text)) return 'text/plain'; } catch { /* Binary. */ }
  return 'application/octet-stream';
}
export async function documentFiles(directory: string, options: { maxBytes?: number; concurrency?: number; checkpoint?: (point: StorageCheckpoint) => Promise<void> } = {}): Promise<DocumentStore> {
  const root = await realpath(directory), maxBytes = options.maxBytes ?? documentLimit, concurrency = options.concurrency ?? 4;
  try { await lstat(join(root,'.restore-quarantine')); throw new Error('RESTORE_QUARANTINED'); }
  catch(error) { if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error; }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > documentLimit || !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 32) throw new Error('Invalid document storage limits');
  for (const name of ['objects', 'staging']) {
    const path = join(root, name); await mkdir(path, { mode: 0o700 }).catch(error => { if (error.code !== 'EEXIST') throw error; });
    const info = await lstat(path); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Document directory must not be a symlink');
  }
  async function syncDir(name: string) {
    if (process.platform === 'win32') {
      const current = await lstat(join(root, name));
      if (!current.isDirectory() || current.isSymbolicLink()) integrity();
      return;
    }
    const handle = await open(join(root, name), constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW); try { await handle.sync(); } finally { await handle.close(); } }
  await syncDir('.');
  function key(id: string) { if (!uuidPattern.test(id) || id.length !== 36) throw new Error('Invalid storage identity'); return `${id.toLowerCase()}.blob`; }
  async function verified(id: string, spec: UploadSpec, flush = false) {
    const path = join(root, 'objects', key(id));
    const before = await lstat(path);
    if (!before.isFile() || before.isSymbolicLink()) integrity();
    // FlushFileBuffers requires a writable handle. Read requests stay read-only.
    const flags = process.platform === 'win32' && flush ? constants.O_RDWR : constants.O_RDONLY;
    const handle = await open(path, flags | constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat(); if (stat.dev !== before.dev || stat.ino !== before.ino || !stat.isFile() || stat.size !== spec.bytes || stat.size > documentLimit) integrity();
      const hash = createHash('sha256'); let prefix = Buffer.alloc(0);
      for await (const chunk of handle.createReadStream({ autoClose: false, start: 0, highWaterMark: 65536 })) {
        hash.update(chunk); if (prefix.length < 4096) prefix = Buffer.concat([prefix, chunk.subarray(0, 4096 - prefix.length)]);
      }
      if (hash.digest('hex') !== spec.sha256) integrity();
      const manifest: BlobManifest = { schemaVersion: 1, storageKey: `objects/${key(id)}`, bytes: stat.size, sha256: spec.sha256, mediaType: mediaType(prefix) };
      return { handle, manifest };
    } catch (error) { await handle.close(); throw error; }
  }
  let active = 0;
  return {
    async stage(id, spec, chunks) {
      if (spec.bytes > maxBytes) throw new Fault(413, 'BODY_TOO_LARGE', `Die Datei ist ${spec.bytes} Byte groß; erlaubt sind ${maxBytes} Byte.`);
      if (active >= concurrency) throw new Fault(429, 'RATE_LIMITED', 'Alle Uploadplätze sind belegt. Bitte später denselben Upload fortsetzen.');
      active++;
      try {
        const capacity = await statfs(root);
        if (capacity.bavail * capacity.bsize < spec.bytes + 200 * 1024 * 1024) throw new Fault(507, 'STORAGE_FULL', 'Für Upload und Datenbankreserve reicht der freie Speicher nicht. Der Upload bleibt unbestätigt.');
        const target = key(id), temporary = join(root, 'staging', `${target}.${randomUUID()}.part`);
        const file = await open(temporary, 'wx', 0o600); let size = 0, prefix = Buffer.alloc(0); const hash = createHash('sha256');
        try {
          // Same raw-body + incremental SHA-256 + backpressure pattern as shared/streamed-file.js.
          for await (const chunk of chunks) {
            size += chunk.byteLength;
            if (size > spec.bytes || size > maxBytes) throw new Fault(413, 'BODY_TOO_LARGE', `Die Datei überschreitet die vorgemerkten ${spec.bytes} Byte (Speicherlimit ${maxBytes} Byte).`);
            hash.update(chunk); if (prefix.length < 4096) prefix = Buffer.concat([prefix, chunk.subarray(0, 4096 - prefix.length)]);
            // writeFile handles short writes; each chunk is awaited before pulling the next one.
            await file.writeFile(chunk);
            await options.checkpoint?.('chunk-written');
          }
          if (size !== spec.bytes || hash.digest('hex') !== spec.sha256) throw new Fault(422, 'UPLOAD_MISMATCH', 'Größe oder Prüfsumme stimmt nicht. Derselbe Upload kann erneut übertragen werden.');
          await options.checkpoint?.('file-written'); await file.sync(); await options.checkpoint?.('file-synced');
        } finally { await file.close(); }
        await syncDir('staging');
        try { await link(temporary, join(root, 'objects', target)); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; const previous = await verified(id, spec); await previous.handle.close(); }
        await options.checkpoint?.('object-linked'); await syncDir('objects');
        // The checkpoint denotes directory verification on Windows. The file
        // itself has been flushed. Verify the published name before unlinking.
        if (process.platform === 'win32') {
          const published = await verified(id, spec, true);
          try { await published.handle.sync(); } finally { await published.handle.close(); }
        }
        await options.checkpoint?.('directory-synced');
        await unlink(temporary); await syncDir('staging'); await options.checkpoint?.('staging-cleaned');
        return { schemaVersion: 1, storageKey: `objects/${target}`, sha256: spec.sha256, bytes: size, mediaType: mediaType(prefix) };
      } catch (error) { return storageFailure(error); } finally { active--; }
    },
    async inspect(id, spec) { try { const { handle, manifest } = await verified(id, spec, true); try { await handle.sync(); } finally { await handle.close(); } await syncDir('objects'); return manifest; } catch (error) { return storageFailure(error); } },
    async open(id, spec) { try { const { handle } = await verified(id, spec); return handle.createReadStream({ autoClose: true, start: 0, highWaterMark: 65536 }); } catch (error) { return storageFailure(error); } },
    async *inventory() {
      for (const name of ['objects', 'staging']) {
        const entries = await opendir(join(root, name));
        for await (const entry of entries) {
          const stat = await lstat(join(root, name, entry.name));
          if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Unexpected entry in document storage');
          yield { key: `${name}/${entry.name}`, bytes: stat.size, modifiedAt: stat.mtime.toISOString() };
        }
      }
    },
  };
}
