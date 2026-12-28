import { Fault } from './health-note.ts';
import { reportRequest, targetOptions } from './definitions.ts';
import type { Value } from './schema.ts';
export { validDay } from './values.ts';
export { targetOptions };
export type ReportTarget = typeof targetOptions[number][0];
export type ReportRequest = Value<typeof reportRequest>;
export type ReportEntry = { entryId: string; revision: number; date: string; text: string };
export type ReportSnapshot = { schemaVersion: 1; exportId: string; caseId: string; title: string; caseRevision: number;
  targetLabel: string; author: string; capturedAt: string; target: ReportTarget; from: string; to: string; entries: ReportEntry[];
  selectionVersion: 'documentation-selection.v1'|'documentation-selection.v2'; considered: { entryId: string; revision: number }[] };
export type ReportRecord = { snapshot: ReportSnapshot; status: 'pending' | 'ready' | 'failed'; manifest: Record<string, unknown> | null; failure: string | null };
export function parseReportRequest(value: unknown): ReportRequest {
  try { const request = reportRequest.parse(value); if (request.from > request.to) throw new Error(); return request; }
  catch { throw new Fault(422, 'INVALID_REPORT_REQUEST', 'Bitte ein gültiges Berichtsziel und einen vollständigen Zeitraum wählen.'); }
}
