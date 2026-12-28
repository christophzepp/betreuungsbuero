import { Fault } from '@betreuungsbuero/contracts';
import { uuidPattern } from '@betreuungsbuero/contracts/values';
import { documentRetention } from '@betreuungsbuero/contracts/documents';
import type { DocumentRepository, DocumentStore } from './document-ports.ts';
// Administrator-only composition port, deliberately absent from the public HTTP API.
// A catalog is a restore aid, not a replacement for a coordinated database + object backup.
export function documentMaintenance(repository: DocumentRepository, store: DocumentStore) {
  return {
    async *reconcile() {
      for await (const row of repository.catalog()) {
        try {
          const manifest = await store.inspect(row.versionId, row.spec);
          if (row.state === 'staged') await repository.recover(row.versionId, manifest);
          yield { versionId: row.versionId, result: row.state === 'blocked' ? 'blocked-retained' : row.state === 'staged' ? 'staged-recovered' : 'verified' };
        } catch (error) {
          if (!(error instanceof Fault) || error.code !== 'DOCUMENT_INTEGRITY') throw error;
          if (row.state !== 'staged') await repository.block(row.versionId, 'DOCUMENT_INTEGRITY');
          yield { versionId: row.versionId, result: row.state === 'staged' ? 'incomplete-retained' : 'blocked' };
        }
      }
      // Inventory includes unknown objects and interrupted .part files. Nothing is removed.
      for await (const file of store.inventory()) {
        const id = file.key.slice('objects/'.length, -'.blob'.length);
        const result = file.key.startsWith('staging/') ? 'temporary-retained'
          : file.key !== `objects/${id}.blob` || !uuidPattern.test(id) || id !== id.toLowerCase() ? 'unknown-retained'
          : await repository.knownVersion(id) ? 'referenced-retained' : 'orphan-retained';
        yield { result, ...file };
      }
    },
    async *restoreManifest() {
      yield { kind: 'header', schemaVersion: 1, generatedAt: new Date().toISOString(), retention: documentRetention, requiresCoordinatedDatabaseBackup: true };
      for await (const record of repository.catalog()) yield { kind: 'version', record };
      for await (const file of store.inventory()) yield { kind: 'file', ...file };
    },
  };
}
