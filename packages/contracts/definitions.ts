import { array, boolean, choice, literal, object, refine, revision, text, type Value } from './schema.ts';
import { uuidPattern, validDay, validInstant, validZone } from './values.ts';
export const topicOptions = [
  ['social_situation', 'Soziale Situation'], ['family', 'Familiäre Situation'], ['social_contact', 'Soziale Kontakte'],
  ['contact', 'Persönliche Kontakte'], ['cooperation', 'Zusammenarbeit'],
] as const;
export const targetOptions = [
  ['initial.social_notes', 'Anfangsbericht: soziale Bemerkungen'], ['initial.contact_notes', 'Anfangsbericht: Kontaktbemerkungen'],
  ['annual.contact_description', 'Jahresbericht: Gestaltung der Kontakte'], ['annual.other_report', 'Jahresbericht: Sonstige Entwicklungen'],
  ['closing.changes_since_last', 'Schlussbericht: Änderungen der Verhältnisse'],
] as const;
export const uuid = text({ max: 36, pattern: uuidPattern, format: 'uuid' });
// JSON Schema patterns have no flags; spell out case-insensitive hexadecimal characters.
uuid.schema.pattern = uuidPattern.source.replaceAll('a-f', 'a-fA-F').replace('[89ab]', '[89abAB]');
export const day = text({ pattern: /^\d{4}-\d{2}-\d{2}$/, format: 'date', check: validDay });
export const instant = text({ format: 'date-time', check: validInstant });
instant.schema.pattern = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$';
export const zonedInstant = object({ utc: instant, originZone: text({ format: 'iana-time-zone', check: validZone }) });
export const money = object({ currency: literal('EUR'), amount: text({ pattern: /^-?(?:0|[1-9]\d{0,14})\.\d{2}$(?![\s\S])/ }) });
export type Money = Value<typeof money>;
export function minorUnits(value: unknown): bigint { return BigInt(money.parse(value).amount.replace('.', '')); }
const note = text({ max: 8000, pattern: /^[^\u0000]*$/ });
const code = text({ max: 120, pattern: /^(?=[\s\S]*\S)[^\u0000]*$/ });
const base = { schemaVersion: literal(1), caseId: uuid, mutationId: uuid, expectedRevision: revision };
export const documentationFields = refine(object({ freeDetail: note, note, reportRelevant: boolean, topicCodes: array(code, 32, true), reportTargets: array(code, 32, true) }),
  { allOf: [{ if: { properties: { reportRelevant: { const: true } } }, then: { properties: { freeDetail: { pattern: '\\S' } } } }] },
  value => !value.reportRelevant || !!value.freeDetail.trim());
export const changeNote = object({ ...base, note });
export const changeDocumentation = object({ ...base, entryId: uuid, changes: documentationFields });
export const notePatch = object({ schemaVersion: literal(1), changes: object({ note }) });
export const documentationPatch = object({ schemaVersion: literal(1), changes: documentationFields });
export const reportRequest = refine(object({ exportId: uuid, caseId: uuid, target: choice(targetOptions.map(([key]) => key)), from: day, to: day }),
  { 'x-invariant': 'from <= to' }, value => value.from <= value.to);
export const schemas = { Uuid: uuid.schema, Revision: revision.schema, Day: day.schema, Instant: instant.schema, ZonedInstant: zonedInstant.schema,
  Money: money.schema, ChangeNote: changeNote.schema, DocumentationFields: documentationFields.schema, ChangeDocumentation: changeDocumentation.schema,
  NotePatch: notePatch.schema, DocumentationPatch: documentationPatch.schema, ReportRequest: reportRequest.schema };
