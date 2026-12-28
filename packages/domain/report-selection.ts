import {reportDay} from './report-day.ts';
import { Fault } from '@betreuungsbuero/contracts';
import { type ReportRequest, type ReportEntry } from '@betreuungsbuero/contracts/report';
type Source = { id: string; revision: number; data: Record<string, unknown> };
export function selectReportEntries(rows: Source[], request: ReportRequest): ReportEntry[] {
  if (rows.length > 1000) throw new Fault(422, 'REPORT_LIMIT', 'Dieser Technikversuch unterstützt höchstens 1.000 Dokumentationseinträge je Auswahl.');
  const result: ReportEntry[] = [];
  for (const row of rows) {
    const d = row.data;
    const invalid = () => new Fault(422, 'REPORT_SOURCE_INVALID', 'Eine Berichtsfreigabe, Zuordnung, Datierung oder Zusammenfassung ist nicht eindeutig. Bitte die Dokumentation prüfen.');
    if (d.reportRelevant === false || d.reportRelevant === undefined) continue;
    if (d.reportRelevant !== true) throw invalid();
    const list = (value: unknown): string[] => {
      if (value === undefined) return [];
      if (!Array.isArray(value) || value.some(x => typeof x !== 'string' || !x.trim())) throw invalid();
      return value;
    };
    const explicit = list(d.reportTargets);
    const fallback = request.target === 'initial.social_notes' ? ['social_situation', 'family', 'social_contact']
      : ['initial.contact_notes', 'annual.contact_description'].includes(request.target) ? ['contact', 'cooperation'] : [];
    if (!(explicit.length ? explicit.includes(request.target) : list(d.topicCodes).some(topic => fallback.includes(topic)))) continue;
    // Legacy precedence: occurredAt before date. Undated/ambiguous entries are deliberately blocked, not silently included.
    const date = reportDay(d);
    if (!date) throw invalid();
    if (date < request.from || date > request.to) continue;
    if (typeof d.reportSummary !== 'string' || !d.reportSummary.trim() || d.reportSummary.length > 8000 || d.reportSummary.includes('\0')) throw invalid();
    result.push({ entryId: row.id, revision: row.revision, date, text: d.reportSummary });
  }
  if (!result.length) throw new Fault(422, 'REPORT_EMPTY', 'Im gewählten Zeitraum gibt es keine freigegebenen Texte für dieses Berichtsziel.');
  if (result.length > 100 || result.reduce((n, e) => n + e.text.length, 0) > 80000) throw new Fault(422, 'REPORT_LIMIT', 'Der Auszug ist für diesen Technikversuch zu groß. Bitte den Zeitraum eingrenzen.');
  return result.sort((a, b) => a.date.localeCompare(b.date) || a.entryId.localeCompare(b.entryId));
}
