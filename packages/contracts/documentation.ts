import { Fault, type Receipt } from './health-note.ts';
import { changeDocumentation, documentationFields } from './definitions.ts';
import type { Value } from './schema.ts';
export { topicOptions, targetOptions } from './definitions.ts';
export const documentationOperation = 'documentation.edit.v1';
export type DocumentationFields = Value<typeof documentationFields>;
export type DocumentationChange = Value<typeof changeDocumentation>;
export type DocumentationReceipt = Receipt & { operation: typeof documentationOperation; entryId: string };
export type { DocumentationView } from './documentation-view.ts';
function invalid() { return new Fault(422, 'INVALID_DOCUMENTATION', 'Bitte die Dokumentation prüfen: Texte höchstens 8.000 Zeichen; Berichtsfreigabe benötigt einen Vorgangstext.'); }
export function parseDocumentationFields(value: unknown): DocumentationFields {
  let v: DocumentationFields;
  try { v = documentationFields.parse(value); } catch { throw invalid(); }
  if (v.reportRelevant && !v.freeDetail.trim()) throw invalid();
  // Match the existing editor's trimming; keep historical topic/target values explicitly.
  return { freeDetail: v.freeDetail.trim(), note: v.note.trim(), reportRelevant: v.reportRelevant,
    topicCodes: [...v.topicCodes], reportTargets: [...v.reportTargets] };
}
export function parseDocumentationChange(value: unknown): DocumentationChange {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const v = value as DocumentationChange;
  if (v.expectedRevision === undefined || v.expectedRevision === null) throw new Fault(428, 'REVISION_REQUIRED', 'Die Ausgangsversion fehlt.');
  if (Object.keys(v).sort().join(',') !== 'caseId,changes,entryId,expectedRevision,mutationId,schemaVersion') throw invalid();
  try { const parsed = changeDocumentation.parse(value); return { ...parsed, changes: parseDocumentationFields(parsed.changes) }; } catch { throw invalid(); }
}
