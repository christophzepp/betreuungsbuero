import {carePermission} from './care-permissions.ts';
import type { Pool } from 'pg';
import { Fault, type Receipt } from '@betreuungsbuero/contracts';
import type { MutationStatus } from '@betreuungsbuero/contracts/mutation-status';
export async function mutationStatus<R extends Receipt>(pool: Pool, actor: string, caseId: string, mutationId: string, operation: string, entryId?: string): Promise<MutationStatus<R>> {
  // One statement binds receipt, current rights and job state; no authorization/read gap.
  const { rows } = await pool.query(`SELECT r.receipt,o.job_id,o.state,o.attempts,o.failure,o.available_at
    FROM poc_receipts r JOIN poc_access a ON a.actor=r.actor AND a.case_id=r.case_id
    JOIN poc_outbox o ON o.actor=r.actor AND o.mutation_id=r.mutation_id
    WHERE r.actor=$1 AND r.case_id=$2 AND r.mutation_id=$3 AND r.operation=$4
      AND ($5::text IS NULL OR r.receipt->>'entryId'=$5)`, [actor, caseId, mutationId, operation, entryId ?? null]);
  if (!rows[0]) throw new Fault(404, 'RECEIPT_NOT_FOUND', 'Für diesen Vorgang liegt keine passende freigegebene Quittung vor. Ein noch laufender Auftrag ist damit nicht ausgeschlossen.');
  const r = rows[0];
  if(operation==='health.note.v1'||operation==='documentation.edit.v1')await carePermission(pool,actor,operation==='health.note.v1'?'health':'documentation');
  return { schemaVersion: 1, receipt: r.receipt, followUp: { jobId: r.job_id, kind: 'case-folder',
    status: r.state === 'pending' && r.attempts > 0 ? 'retrying' : r.state, attempts: r.attempts,
    errorCode: r.failure, nextAttemptAt: r.state === 'pending' ? r.available_at.toISOString() : null } };
}
