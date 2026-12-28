import { Pool, type PoolClient, type PoolConfig } from 'pg';
import { lstat, realpath, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { uuidPattern } from '@betreuungsbuero/contracts/values';
import { localDatabase } from './postgres.ts';
import { proof, safePath } from './files.ts';
import { documentReferences } from './document-references.ts';
import { assertRestoreReleased } from '../restore/gate.ts';

const minimumAgeHours = 24;
const changed = () => Error('BACKUP_DOCUMENT_SCAN_CHANGED');
type Entry = { key: string; bytes: number; mtime: number; nlink: number; ino: number; dev: number };
const absent = (e: unknown) => (e as NodeJS.ErrnoException).code === 'ENOENT';

async function list(directory: string) {
  try {
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('BACKUP_DIRECTORY_INVALID');
    return await readdir(directory);
  } catch (e) {
    if (absent(e)) return [];
    throw e;
  }
}

async function entry(root: string, key: string): Promise<Entry> {
  const stat = await lstat(safePath(root,key));
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error('BACKUP_NOT_REGULAR');
  return {key,bytes:stat.size,mtime:stat.mtimeMs,nlink:stat.nlink,ino:stat.ino,dev:stat.dev};
}

async function inventory(root: string) {
  const objects = new Map<string,Entry>(), staging = new Set<string>();
  let parts = 0;
  for (const prefix of ['', 'office/']) {
    const base = join(root,prefix);
    const dirs = await list(base);
    if (dirs.some(d => d!=='objects' && d!=='staging' && (prefix || d!=='office'))) throw Error('BACKUP_UNEXPECTED_DOCUMENT_FILE');
    for (const dir of ['staging','objects']) {
      for (const name of (await list(join(base,dir))).sort()) {
        const key = prefix + dir + '/' + name, id = name.slice(0,36);
        if (!uuidPattern.test(id) || id !== id.toLowerCase()) throw Error('BACKUP_UNEXPECTED_DOCUMENT_FILE');
        const target = prefix + 'objects/' + id + '.blob';
        if (dir==='staging') {
          const attempt = name.slice(42,78);
          if (!uuidPattern.test(attempt) || name!==id+'.blob.'+attempt+'.part') throw Error('BACKUP_UNEXPECTED_DOCUMENT_FILE');
          // A successful writer may already have removed its own temporary hard link.
          try { await entry(root,key); } catch (e) { if (!absent(e)) throw e; }
          staging.add(target);
          parts++;
        } else {
          if (key!==target) throw Error('BACKUP_UNEXPECTED_DOCUMENT_FILE');
          objects.set(key,await entry(root,key));
        }
      }
    }
  }
  return {objects,staging,parts};
}

async function snapshot(db: PoolClient) {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    await db.query("SET LOCAL search_path=pg_catalog; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='15min'");
    // Writer and reader accounts have no right to inventory unrelated cases.
    const {rows} = await db.query(`SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner
      WHERE c.oid IN ('public.poc_document_versions'::regclass,'public.poc_file_uploads'::regclass,
        'public.poc_comm_attachments'::regclass) AND c.relkind='r' AND r.rolname=current_user`);
    if (rows[0].n!==3) throw Error('BACKUP_DOCUMENT_OWNER_REQUIRED');
    return await documentReferences(db);
  } finally { await db.query('ROLLBACK'); }
}

// A preview is not a deletion plan. In particular a chat transfer can publish
// bytes before its transaction starts, and can be retried under the same ID.
export async function inspectDocuments(database: PoolConfig, directory: string) {
  if (!database || typeof database!=='object' || Array.isArray(database)) throw Error('BACKUP_CONFIG_INVALID');
  localDatabase(database);
  const {host,port,user,password,database:name} = database;
  const pool = new Pool({host,port,user,password,database:name,ssl:false,max:1,connectionTimeoutMillis:10000});
  try {
    const db = await pool.connect();
    try {
      const first = await snapshot(db);
      if ((await lstat(directory)).isSymbolicLink()) throw Error('BACKUP_DIRECTORY_INVALID');
      const root = await realpath(directory), start = Date.now();
      await assertRestoreReleased(root);
      const {objects,staging,parts} = await inventory(root);
      const verified = new Set<string>();
      let reservedWithoutBytes = 0;
      for (const [key,ref] of first.objects) {
        if (!objects.has(key)) {
          if (ref.required) throw Error('BACKUP_DOCUMENT_MISSING');
          reservedWithoutBytes++;
          continue;
        }
        const file = await proof(safePath(root,key),key);
        if (file.bytes!==ref.bytes || file.sha256!==ref.sha256) throw Error('BACKUP_REFERENCE_INTEGRITY');
        verified.add(key);
      }
      const suspects: {key:string;bytes:number;modifiedAt:string}[] = [];
      let inProgress = 0, unreferenced = 0, unreferencedBytes = 0;
      for (const [key,file] of objects) {
        if (verified.has(key)) continue;
        if (staging.has(key) || file.nlink!==1 || start-file.mtime<minimumAgeHours*3600000) {
          inProgress++;
          continue;
        }
        const again = await entry(root,key);
        if (again.dev!==file.dev || again.ino!==file.ino || again.bytes!==file.bytes ||
            again.mtime!==file.mtime || again.nlink!==1) throw changed();
        unreferenced++;
        unreferencedBytes+=file.bytes;
        if (suspects.length<100) suspects.push({key,bytes:file.bytes,modifiedAt:new Date(file.mtime).toISOString()});
      }
      // Re-read after checking the inventory. A commit between snapshots, even
      // one sharing an existing object's ID, must not produce a stale report.
      const last = await snapshot(db);
      if (first.objects.size!==last.objects.size || JSON.stringify(first.counts)!==JSON.stringify(last.counts)) throw changed();
      for (const [key,ref] of first.objects) {
        const current = last.objects.get(key);
        if (!current || current.required!==ref.required || current.staged!==ref.staged ||
            current.bytes!==ref.bytes || current.sha256!==ref.sha256) throw changed();
      }
      await assertRestoreReleased(root);
      return {
        schemaVersion:1, readOnly:true, deletionAuthorized:false, inspectedAt:new Date(start).toISOString(),
        minimumAgeHours, references:first.counts, verified:verified.size, reservedWithoutBytes,
        parts, inProgress, unreferenced, unreferencedBytes, suspects, truncated:suspects.length<unreferenced
      };
    } finally { db.release(); }
  } finally { await pool.end(); }
}
