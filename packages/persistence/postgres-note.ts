import {carePermission} from './care-permissions.ts';
import { mutationStatus } from './mutation-status.ts';
import { requireCaseGrant } from '@betreuungsbuero/application/access';
import type { Pool, PoolClient } from 'pg';
import { Fault, parseChange } from '@betreuungsbuero/contracts';
import type { ChangeNote, NoteView, Receipt } from '@betreuungsbuero/contracts';
import { commitMutation, readReceipt } from './mutation.ts';
import type { NoteRepository } from '@betreuungsbuero/application/health-note';
const columns = `c.id AS "caseId", c.title, c.data #>> '{healthInfo,notes}' AS note,
  c.revision, a.can_write AS "canWrite"`;
async function access(db: Pool | PoolClient, actor: string, caseId: string): Promise<NoteView> {
  const writable=await carePermission(db,actor,'health');
  const { rows } = await db.query(`SELECT ${columns} FROM poc_cases c
    JOIN poc_access a ON a.case_id=c.id WHERE c.id=$1 AND a.actor=$2`, [caseId, actor]);
  requireCaseGrant(rows[0]);
  return {...rows[0],canWrite:rows[0].canWrite&&writable};
}
export function postgresNotes(pool: Pool): NoteRepository {
  return {
    read: (actor, caseId) => access(pool, actor, caseId),
    status: (actor, caseId, mutationId) => mutationStatus<Receipt>(pool, actor, caseId, mutationId, 'health.note.v1'),
    receipt: (actor, caseId, mutationId) => readReceipt(pool, actor, caseId, mutationId, 'health.note.v1'),
    async change(actor: string, command: ChangeNote): Promise<Receipt> {
      const { caseId, mutationId, expectedRevision, note } = parseChange(command);
      return commitMutation(pool, { actor, caseId, mutationId, operation: 'health.note.v1', payload: [expectedRevision, note] }, async db => {
        const updated = await db.query('SELECT public.poc_apply_note($1,$2,$3,$4) AS revision', [actor, caseId, expectedRevision, note]);
        if (updated.rows[0].revision === null) {
          const current = await access(db, actor, caseId);
          throw new Fault(412, 'REVISION_CONFLICT', 'Der Serverstand wurde inzwischen geändert. Ihr Entwurf bleibt erhalten.', current,
            { schemaVersion: 1, expectedRevision, resource: { operation: 'health.note.v1', caseId }, current });
        }
        const clock = await db.query('SELECT clock_timestamp() AS now');
        const receipt: Receipt = { mutationId, caseId, status: 'committed', revision: updated.rows[0].revision, committedAt: clock.rows[0].now.toISOString() };
        return { receipt, eventType: 'health.note.changed', event: { caseId, revision: receipt.revision } };
      });
    },
  };
}
