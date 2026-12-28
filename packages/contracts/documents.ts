import { uuid } from './definitions.ts';
import { object, literal, text, refine, type Contract, type Value } from './schema.ts';
import { Fault, type Receipt } from './health-note.ts';
export const documentLimit = 1024 * 1024 * 1024; // Preserve the existing 1 GiB raw-file import envelope.
const bytes: Contract<number> = { schema: { type: 'integer', minimum: 1, maximum: documentLimit }, parse(value) {
  if (!Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > documentLimit) throw new Error('Invalid size'); return Number(value);
} };
const predecessor: Contract<string | null> = { schema: { anyOf: [uuid.schema, { type: 'null' }] }, parse: value => value === null ? null : uuid.parse(value).toLowerCase() };
export const uploadSpec = refine(object({ schemaVersion: literal(1), filename: text({ max: 240, pattern: /^[^/\\\u0000-\u001f\u007f]+$(?![\s\S])/ }), bytes,
  sha256: text({ max: 64, pattern: /^[a-f0-9]{64}$/ }), baseVersionId: predecessor }), {}, value => value.filename.trim().length > 0);
export type UploadSpec = Value<typeof uploadSpec>;
export function parseUpload(value: unknown): UploadSpec {
  try { return uploadSpec.parse(value); } catch { throw new Fault(422, 'INVALID_UPLOAD', 'Dateiname, Größe, Prüfsumme oder Vorgängerversion ist ungültig.'); }
}
export type DocumentKey = { caseId: string; documentId: string; versionId: string };
export type BlobManifest = { schemaVersion: 1; storageKey: string; sha256: string; bytes: number; mediaType: string };
export type DocumentReceipt = Receipt & { operation: 'document.finalize.v1'; documentId: string; versionId: string; sha256: string };
export type DocumentRecord = DocumentKey & { spec: UploadSpec; state: 'staged' | 'available' | 'blocked'; manifest: BlobManifest | null; receipt: DocumentReceipt | null; errorCode: string | null };
export const documentRetention = { automaticDeletion: false, reason: 'AP-24/AP-28 migration and rollback windows must be closed before any garbage collection.' } as const;
