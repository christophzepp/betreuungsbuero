import {carePermission} from './care-permissions.ts';
import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { Fault } from '@betreuungsbuero/contracts';
import type { BlobManifest, DocumentKey, DocumentRecord, DocumentReceipt } from '@betreuungsbuero/contracts/documents';
import type { DocumentRepository } from '@betreuungsbuero/application/document-ports';
import { checkAccess, commitMutation } from './mutation.ts';
import { assertOccRole, databaseFault } from './occ.ts';
import { storageFailure } from './document-files.ts';
const columns = `v.case_id AS "caseId",v.document_id AS "documentId",v.id AS "versionId",v.spec,v.state,v.manifest,v.error_code AS "errorCode",r.receipt`;
const records = `FROM poc_document_versions v LEFT JOIN poc_receipts r ON r.actor=v.actor AND r.mutation_id=v.id AND r.operation='document.finalize.v1'`;
function failure(error: unknown): never {
  if ((error as { code?: string }).code === 'P0412') throw new Fault(412, 'DOCUMENT_CONFLICT', 'Eine andere Dokumentversion wurde bereits bestätigt. Aktuellen Stand laden und eine neue Version vormerken.');
  if ((error as { code?: string }).code === 'P0490') throw new Fault(409, 'DOCUMENT_NOT_READY', 'Die Dokumentversion ist nicht zur Bestätigung freigegeben.');
  return storageFailure(databaseFault(error));
}
export function postgresDocuments(pool: Pool): DocumentRepository {
  async function transaction<T>(work: (db: PoolClient) => Promise<T>) {
    const db = await pool.connect();
    try { await db.query('BEGIN'); await db.query('SET LOCAL synchronous_commit=on'); await db.query("SET LOCAL lock_timeout='5s'"); await assertOccRole(db); const result = await work(db); await db.query('COMMIT'); return result; }
    catch (error) { await db.query('ROLLBACK').catch(() => {}); return failure(error); } finally { db.release(); }
  }
  async function locked(db: PoolClient, actor: string, key: DocumentKey) {
    await checkAccess(db, actor, key.caseId, true);await carePermission(db,actor,'report-initial',true);
    const { rows } = await db.query('SELECT * FROM poc_lock_document($1) WHERE case_id=$2 AND document_id=$3 AND actor=$4', [key.versionId,key.caseId,key.documentId,actor]);
    if (!rows[0]) throw new Fault(404, 'NOT_FOUND', 'Upload nicht gefunden oder nicht freigegeben.'); return rows[0];
  }
  async function stage(db: Pool | PoolClient, id: string, manifest: BlobManifest) { await db.query('SELECT poc_stage_document($1,$2)', [id,manifest]); }
  return {
    async reserve(actor, key, spec) {
      await transaction(async db => {
        await checkAccess(db,actor,key.caseId,true);await carePermission(db,actor,'report-initial',true);
        const fingerprint = createHash('sha256').update(JSON.stringify([actor,key.caseId,key.documentId,spec])).digest('hex');
        await db.query('INSERT INTO poc_documents(case_id,id) VALUES($1,$2) ON CONFLICT DO NOTHING', [key.caseId,key.documentId]);
        await db.query('INSERT INTO poc_document_versions(id,case_id,document_id,actor,spec,fingerprint) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING', [key.versionId,key.caseId,key.documentId,actor,spec,fingerprint]);
        const { rows } = await db.query('SELECT fingerprint FROM poc_document_versions WHERE id=$1', [key.versionId]);
        if (rows[0]?.fingerprint !== fingerprint) throw new Fault(409,'KEY_REUSED','Diese Versionskennung gehört zu einem anderen Upload.');
      });
    },
    async upload(actor,key,write) { await transaction(async db => { const row = await locked(db,actor,key); if (row.state === 'blocked') throw new Fault(409,'DOCUMENT_NOT_READY','Diese Version ist gesperrt.'); await stage(db,key.versionId,await write(row.spec)); }); },
    async finalize(actor,key,verify) {
      try {
        return await commitMutation<DocumentReceipt>(pool, { actor,caseId:key.caseId,mutationId:key.versionId,operation:'document.finalize.v1',payload:[key.documentId,key.versionId] }, async db => {
          const row = await locked(db,actor,key); await stage(db,key.versionId,await verify(row.spec));
          const applied = await db.query('SELECT poc_apply_document($1,$2,$3,$4) AS revision', [actor,key.caseId,key.documentId,key.versionId]);
          const revision = applied.rows[0].revision;
          return { receipt: { mutationId:key.versionId,caseId:key.caseId,documentId:key.documentId,versionId:key.versionId,operation:'document.finalize.v1',status:'committed',revision,committedAt:new Date().toISOString(),sha256:row.spec.sha256 },
            eventType:'document.changed',event:{ caseId:key.caseId,documentId:key.documentId,versionId:key.versionId,revision } };
        });
      } catch (error) { return failure(error); }
    },
    async read(actor,key) {
      await carePermission(pool,actor,'report-initial');
      const { rows } = await pool.query(`SELECT ${columns} ${records} JOIN poc_access a ON a.case_id=v.case_id AND a.actor=$4 WHERE v.id=$1 AND v.case_id=$2 AND v.document_id=$3`, [key.versionId,key.caseId,key.documentId,actor]);
      if (!rows[0]) throw new Fault(404,'NOT_FOUND','Dokumentversion nicht gefunden oder nicht freigegeben.'); return rows[0] as DocumentRecord;
    },
    async block(id) { await pool.query('SELECT poc_block_document($1)', [id]); },
    // AP09 and communication share objects/. Office files live in office/objects/,
    // so an equal UUID there must not hide an unrelated object in this store.
    async knownVersion(id) {
      return (await pool.query(`SELECT EXISTS(
        SELECT FROM public.poc_document_versions WHERE id=$1
        UNION ALL SELECT FROM public.poc_comm_attachments WHERE id=$1
        UNION ALL SELECT FROM public.poc_file_uploads WHERE scope<>'office' AND version_id=$1
      ) AS known`,[id])).rows[0].known;
    },
    async recover(id,manifest) { await transaction(async db => { const { rows } = await db.query('SELECT state FROM poc_lock_document($1)',[id]); if (rows[0]?.state==='staged') await stage(db,id,manifest); }); },
    async *catalog() {
      // Stable snapshot, bounded page size; retain all old versions and receipts.
      const db = await pool.connect();
      try {
        await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY'); let after = '00000000-0000-0000-0000-000000000000';
        for (;;) { const { rows } = await db.query(`SELECT ${columns} ${records} WHERE v.id>$1 ORDER BY v.id LIMIT 100`,[after]); if (!rows.length) break; for (const row of rows) yield row as DocumentRecord; after=rows.at(-1).versionId; }
        await db.query('COMMIT');
      } finally { await db.query('ROLLBACK').catch(() => {}); db.release(); }
    },
  };
}
