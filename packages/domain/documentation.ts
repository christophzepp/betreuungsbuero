import type { DocumentationFields } from '@betreuungsbuero/contracts/documentation';
// Existing editor rule: only approved freeDetail becomes reportSummary; internal note never does.
export function documentationPatch(fields: DocumentationFields) {
  return { ...fields, reportSummary: fields.reportRelevant ? fields.freeDetail : '' };
}
