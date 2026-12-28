import {carePermission} from './care-permissions.ts';
import { assertOccRole, databaseFault } from './occ.ts';
import { requireCaseGrant } from '@betreuungsbuero/application/access';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { Fault, type Receipt } from '@betreuungsbuero/contracts';
export async function checkAccess(db: Pool | PoolClient, actor: string, caseId: string, write = false) {
  const { rows } = await db.query(write ? 'SELECT * FROM public.poc_lock_grant($1,$2)' : 'SELECT can_write FROM poc_access WHERE actor=$1 AND case_id=$2', [actor, caseId]);
  requireCaseGrant(rows[0], write);
}
export async function readReceipt<R extends Receipt>(pool: Pool, actor: string, caseId: string, mutationId: string, operation: string, entryId?: string): Promise<R> {
  await checkAccess(pool, actor, caseId);
  if(operation.startsWith('finance.')&&!(await pool.query("SELECT public.poc_case_capability($1,'viewFinance') allowed",[actor])).rows[0].allowed)throw new Fault(403,'WRITE_FORBIDDEN','Finanzzugriff nicht freigegeben.');
  if(operation.startsWith('document.')||operation==='care.attachment.v1')await carePermission(pool,actor,'report-initial');
  const { rows } = await pool.query(`SELECT r.receipt FROM poc_receipts r JOIN poc_access a ON a.actor=r.actor AND a.case_id=r.case_id WHERE r.actor=$1 AND r.case_id=$2 AND r.mutation_id=$3 AND r.operation=$4
    AND ($5::text IS NULL OR receipt->>'entryId'=$5)`, [actor, caseId, mutationId, operation, entryId ?? null]);
  if (!rows[0]) throw new Fault(404, 'RECEIPT_NOT_FOUND', 'Für diesen Vorgang liegt keine passende Quittung vor.');
  const section=operation==='health.note.v1'?'health':operation==='documentation.edit.v1'?'documentation':operation.startsWith('care.')?rows[0].receipt.section:null;
  if(section)await carePermission(pool,actor,section);
  return rows[0].receipt;
}
type Identity = { actor: string; caseId: string; mutationId: string; operation: string; payload: unknown[] };
export async function commitMutation<R extends Receipt>(pool: Pool, identity: Identity,
  apply: (db: PoolClient) => Promise<{ receipt: R; eventType: string; event: unknown }>): Promise<R> {
  const { actor, caseId, mutationId, operation } = identity;
  const fingerprint = createHash('sha256').update(JSON.stringify([operation, caseId, ...identity.payload])).digest('hex');
  const db = await pool.connect();
  try {
    await db.query('BEGIN'); await db.query('SET LOCAL synchronous_commit = on'); await db.query("SET LOCAL lock_timeout = '5s'");
    await assertOccRole(db);
    await checkAccess(db, actor, caseId, true);
    if(operation.startsWith('finance.')&&!(await db.query("SELECT public.poc_case_capability($1,'viewFinance') AND public.poc_case_capability($1,'editFinance') allowed",[actor])).rows[0].allowed)throw new Fault(403,'WRITE_FORBIDDEN','Finanzänderungen nicht freigegeben.');
    if(operation.startsWith('document.')||operation==='care.attachment.v1')await carePermission(db,actor,'report-initial',true);
    if(operation==='case.change.v1'||operation==='case.assignment.v1')await db.query('SELECT public.poc_lock_case_manager($1)',[actor]);
    const section=operation==='health.note.v1'?'health':operation==='documentation.edit.v1'?'documentation':operation.startsWith('care.')?String(identity.payload[1]):null;
    if(section)await carePermission(db,actor,section,true);
    // PostgreSQL UUID keys are case-insensitive; the serialization key must use the same identity.
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify([actor, mutationId.toLowerCase()])]);
    const previous = await db.query('SELECT fingerprint, receipt FROM poc_receipts WHERE actor=$1 AND mutation_id=$2', [actor, mutationId]);
    if (previous.rows[0]) {
      if (previous.rows[0].fingerprint !== fingerprint) throw new Fault(409, 'KEY_REUSED', 'Diese Vorgangskennung gehört zu einer anderen Änderung.');
      await db.query('COMMIT'); return previous.rows[0].receipt;
    }
    const applied = await apply(db), jobId = randomUUID();
    const { eventType, event } = applied;
    const receipt = { ...applied.receipt, followUp: { jobId, status: 'pending' as const } };
    await db.query('INSERT INTO poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation) VALUES ($1,$2,$3,$4,$5,$6)', [actor, mutationId, caseId, fingerprint, receipt, operation]);
    await db.query('INSERT INTO poc_audit VALUES ($1,$2,$3,$4)', [actor, mutationId, caseId, receipt.revision]);
    await db.query('INSERT INTO poc_outbox(actor,mutation_id,event_type,payload,job_id) VALUES ($1,$2,$3,$4,$5)', [actor, mutationId, eventType, event, jobId]);
    await db.query('COMMIT'); return receipt;
  } catch (error) {
    try { await db.query('ROLLBACK'); } catch { /* An interrupted commit remains unconfirmed. */ }
    throw databaseFault(error);
  } finally { db.release(); }
}
