import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, open, mkdir, link, unlink, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Fault } from '@betreuungsbuero/contracts';
import type { ReportSnapshot } from '@betreuungsbuero/contracts/report';
export const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const canonical = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b, 'en'))) : item);
export async function renderReport(snapshot: ReportSnapshot, signal?:AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = execFile(process.execPath, ['--max-old-space-size=192', fileURLToPath(new URL('./worker.mjs', import.meta.url))],
      { timeout: 20000, maxBuffer: 8000000, encoding: 'buffer',signal,killSignal:'SIGKILL' }, (error, stdout) => {
        if (error) { reject(new Fault(error.code === 2 ? 422 : 503, error.code === 2 ? 'PDF_UNSUPPORTED_TEXT' : 'PDF_RENDER_FAILED',
          error.code === 2 ? 'Die Versuchsschrift kann diesen Text nicht vollständig darstellen. Der Text bleibt unverändert; es wurde kein PDF freigegeben.' : 'Die PDF-Erstellung ist fehlgeschlagen. Es wurde kein PDF freigegeben.')); return; }
        if (stdout.length > 5000000 || !stdout.subarray(0, 5).equals(Buffer.from('%PDF-'))) { reject(new Error('Invalid PDF result')); return; }
        resolve(stdout);
      });
    child.stdin!.on('error', () => {}); child.stdin!.end(JSON.stringify(snapshot));
  });
}
export function reportArtifacts(directory: string) {
  const path = (id: string) => join(directory, `${id}.pdf`); // Only application-validated UUIDs reach this adapter.
  async function recipe() {
    const files = ['./render.mjs', './worker.mjs', '../../assets/fonts/DejaVuSans.ttf', '../../package-lock.json'];
    const hashes = await Promise.all(files.map(async p => hash(await readFile(new URL(p, import.meta.url)))));
    return hash(canonical([process.version, ...hashes]));
  }
  return { recipe,
    async write(snapshot: ReportSnapshot, bytes: Buffer) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temporary = join(directory, `${snapshot.exportId}.${randomUUID()}.tmp`);
      const file = await open(temporary, 'wx', 0o600);
      try {
        try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
        try { await link(temporary, path(snapshot.exportId)); }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || hash(await readFile(path(snapshot.exportId))) !== hash(bytes)) throw error;
        }
      } finally { await unlink(temporary).catch(() => {}); }
      if (process.platform === 'win32') {
        const name = path(snapshot.exportId);
        if (!(await lstat(name)).isFile() || hash(await readFile(name)) !== hash(bytes)) throw new Error('Artifact integrity mismatch');
      } else {
        const dir = await open(directory, 'r'); try { await dir.sync(); } finally { await dir.close(); }
      }
      const digest = async (relative: string) => hash(await readFile(new URL(relative, import.meta.url)));
      return { schemaVersion: 1, sha256: hash(bytes), bytes: bytes.length, snapshotSha256: hash(canonical(snapshot)),
        template: 'documentation-extract.v1', templateSha256: await digest('./render.mjs'), workerSha256: await digest('./worker.mjs'),
        renderer: 'pdf-lib@1.17.1; @pdf-lib/fontkit@1.1.1', node: process.version, lockSha256: await digest('../../package-lock.json'),
        font: 'DejaVu Sans', fontSha256: await digest('../../assets/fonts/DejaVuSans.ttf'), options: { format: 'A4', embeddedFont: true, maxPages: 200 } };
    },
    async open(id: string, manifest: Record<string, unknown>) {
      if (!(await lstat(path(id))).isFile()) throw new Error('Artifact integrity mismatch');
      const file = await open(path(id), 'r');
      try {
        const stat = await file.stat();
        if (stat.size !== manifest.bytes || stat.size > 5000000 || hash(await file.readFile()) !== manifest.sha256) throw new Error('Artifact integrity mismatch');
        return file.createReadStream({ start: 0, autoClose: true });
      } catch (error) { await file.close(); throw error; }
    },
  };
}
