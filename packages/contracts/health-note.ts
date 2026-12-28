import { Fault } from './errors.ts';
import { changeNote } from './definitions.ts';
import type { Value } from './schema.ts';
export { Fault } from './errors.ts';
export { uuidPattern } from './values.ts';
// AP-03: only healthInfo.notes; this is not a schema for the full legacy case.
export type { NoteView } from './note-view.ts';
export type ChangeNote = Value<typeof changeNote>;
export type Receipt = { mutationId: string; caseId: string; status: 'committed'; revision: number; committedAt: string;
  followUp?: { jobId: string; status: 'pending' } };
export function parseChange(value: unknown): ChangeNote {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const v = value as Record<string, unknown>;
  if (v.expectedRevision === undefined || v.expectedRevision === null || v.expectedRevision === '') {
    throw new Fault(428, 'REVISION_REQUIRED', 'Die Ausgangsversion fehlt.');
  }
  if (Object.keys(v).sort().join(',') !== 'caseId,expectedRevision,mutationId,note,schemaVersion') throw invalid();
  try { return changeNote.parse(value); } catch { throw invalid(); }
}
function invalid() { return new Fault(422, 'INVALID_INPUT', 'Die Eingaben sind ungültig (Notiz: höchstens 8.000 Zeichen).'); }
