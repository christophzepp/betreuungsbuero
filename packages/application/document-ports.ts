import type { Readable } from 'node:stream';
import type { BlobManifest, DocumentKey, DocumentRecord, DocumentReceipt, UploadSpec } from '@betreuungsbuero/contracts/documents';
export type DocumentStore = {
  stage(versionId: string, spec: UploadSpec, chunks: AsyncIterable<Uint8Array>): Promise<BlobManifest>;
  inspect(versionId: string, spec: UploadSpec): Promise<BlobManifest>;
  open(versionId: string, spec: UploadSpec): Promise<Readable>;
  inventory(): AsyncIterable<{ key: string; bytes: number; modifiedAt: string }>;
};
export type DocumentRepository = {
  reserve(actor: string, key: DocumentKey, spec: UploadSpec): Promise<void>;
  upload(actor: string, key: DocumentKey, write: (spec: UploadSpec) => Promise<BlobManifest>): Promise<void>;
  finalize(actor: string, key: DocumentKey, verify: (spec: UploadSpec) => Promise<BlobManifest>): Promise<DocumentReceipt>;
  read(actor: string, key: DocumentKey): Promise<DocumentRecord>;
  block(versionId: string, reason: string): Promise<void>;
  recover(versionId: string, manifest: BlobManifest): Promise<void>;
  catalog(): AsyncIterable<DocumentRecord>;
  knownVersion(versionId: string): Promise<boolean>;
};
