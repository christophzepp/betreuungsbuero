import { Fault } from '@betreuungsbuero/contracts';
import { parseUpload, type DocumentKey } from '@betreuungsbuero/contracts/documents';
import { actorId, resourceId } from './access.ts';
import type { DocumentRepository, DocumentStore } from './document-ports.ts';
function identity(key: DocumentKey): DocumentKey { return { caseId: resourceId(key.caseId).toLowerCase(), documentId: resourceId(key.documentId).toLowerCase(), versionId: resourceId(key.versionId).toLowerCase() }; }
export function documents(repository: DocumentRepository, store: DocumentStore) {
  async function read(actor: string | null, input: DocumentKey) {
    const key = identity(input), record = await repository.read(actorId(actor), key);
    if (record.state === 'available') {
      try { await store.inspect(key.versionId, record.spec); }
      catch (error) {
        if (!(error instanceof Fault) || error.code !== 'DOCUMENT_INTEGRITY') throw error;
        await repository.block(key.versionId, 'DOCUMENT_INTEGRITY');
        return { ...record, state: 'blocked' as const, errorCode: 'DOCUMENT_INTEGRITY' };
      }
    }
    return record;
  }
  return {
    async reserve(actor: string | null, input: DocumentKey, value: unknown) { const key = identity(input); await repository.reserve(actorId(actor), key, parseUpload(value)); return read(actor, key); },
    async upload(actor: string | null, input: DocumentKey, chunks: AsyncIterable<Uint8Array>) {
      const key = identity(input); await repository.upload(actorId(actor), key, spec => store.stage(key.versionId, spec, chunks)); return read(actor, key);
    },
    async finalize(actor: string | null, input: DocumentKey) {
      const key = identity(input);
      return repository.finalize(actorId(actor), key, spec => store.inspect(key.versionId, spec));
    },
    read,
    async download(actor: string | null, input: DocumentKey) {
      const key = identity(input), record = await read(actor, key);
      if (record.state !== 'available') throw new Fault(409, 'DOCUMENT_NOT_READY', 'Diese Dokumentversion ist noch nicht verfügbar oder wegen eines Speicherfehlers gesperrt.');
      try { return { record, stream: await store.open(key.versionId, record.spec) }; }
      catch (error) { if (error instanceof Fault && error.code === 'DOCUMENT_INTEGRITY') await repository.block(key.versionId, 'DOCUMENT_INTEGRITY'); throw error; }
    },
  };
}
export type Documents = ReturnType<typeof documents>;
