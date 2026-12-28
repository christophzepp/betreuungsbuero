import {carePermission} from './care-permissions.ts';
import { mutationStatus } from './mutation-status.ts';
import { documentationPatch } from '@betreuungsbuero/domain/documentation';
import { requireCaseGrant } from '@betreuungsbuero/application/access';
import type { Pool, PoolClient } from 'pg';
import { Fault } from '@betreuungsbuero/contracts';
import { documentationOperation, parseDocumentationChange, parseDocumentationFields, type DocumentationReceipt, type DocumentationView } from '@betreuungsbuero/contracts/documentation';
import type { DocumentationRepository } from '@betreuungsbuero/application/documentation';
import { commitMutation, readReceipt } from './mutation.ts';
async function read(db: Pool | PoolClient, actor: string, caseId: string, entryId: string): Promise<DocumentationView> {
  const writable=await carePermission(db,actor,'documentation');
  const { rows } = await db.query(`SELECT d.data, d.revision, c.title, a.can_write FROM poc_documentation d
    JOIN poc_cases c ON c.id=d.case_id JOIN poc_access a ON a.case_id=d.case_id
    WHERE d.case_id=$1 AND d.id=$2 AND a.actor=$3 AND d.care_removed_at IS NULL`, [caseId, entryId, actor]);
  requireCaseGrant(rows[0]);
  const { data, revision, title, can_write } = rows[0];
  try {
    const string = (key: string) => { if (data[key] === undefined) return ''; if (typeof data[key] !== 'string') throw new Error('Invalid stored text'); return data[key]; };
    const fields = parseDocumentationFields({ freeDetail: string('freeDetail'), note: string('note'), reportRelevant: data.reportRelevant === undefined ? false : data.reportRelevant,
      topicCodes: data.topicCodes === undefined ? [] : data.topicCodes, reportTargets: data.reportTargets === undefined ? [] : data.reportTargets });
    fields.freeDetail = string('freeDetail'); fields.note = string('note'); // Reading must not trim existing text.
    if (data.photos !== undefined && !Array.isArray(data.photos)) throw new Error('Invalid stored attachments');
    return { caseId, entryId, title, revision, canWrite: can_write&&writable, fields, reportSummary: string('reportSummary'),
      date: string('date'), actor: string('actor'), attachmentCount: data.photos?.length ?? 0 };
  } catch { throw new Fault(503, 'INVALID_STORED_DOCUMENTATION', 'Der gespeicherte Eintrag passt nicht zum geprüften Formular. Er wurde nicht verändert.'); }
}
export function postgresDocumentation(pool: Pool): DocumentationRepository {
  return {
    read: (actor, caseId, entryId) => read(pool, actor, caseId, entryId),
    status: (actor, caseId, entryId, mutationId) => mutationStatus<DocumentationReceipt>(pool, actor, caseId, mutationId, documentationOperation, entryId),
    receipt: (actor, caseId, entryId, mutationId) => readReceipt(pool, actor, caseId, mutationId, documentationOperation, entryId),
    async change(actor, command) {
      const { caseId, entryId, mutationId, expectedRevision, changes } = parseDocumentationChange(command);
      return commitMutation(pool, { actor, caseId, mutationId, operation: documentationOperation, payload: [entryId, expectedRevision, changes] }, async db => {
        await read(db, actor, caseId, entryId); // Reject damaged/unsupported records instead of replacing them with defaults.
        const patch = documentationPatch(changes);
        const result = await db.query('SELECT public.poc_apply_documentation($1,$2,$3,$4,$5) AS revision', [actor, caseId, entryId, expectedRevision, patch]);
        if (result.rows[0].revision === null) throw new Fault(412, 'REVISION_CONFLICT', 'Der Eintrag wurde inzwischen geändert. Ihr Entwurf bleibt erhalten.', undefined,
          { schemaVersion: 1, expectedRevision, resource: { operation: documentationOperation, caseId, entryId }, current: await read(db, actor, caseId, entryId) });
        const clock = await db.query('SELECT clock_timestamp() AS now');
        const receipt: DocumentationReceipt = { caseId, entryId, mutationId, operation: documentationOperation, status: 'committed', revision: result.rows[0].revision, committedAt: clock.rows[0].now.toISOString() };
        return { receipt, eventType: 'documentation.changed', event: { caseId, entryId, revision: receipt.revision } };
      });
    },
  };
}
