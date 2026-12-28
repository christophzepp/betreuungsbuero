import { documentMaintenance } from '@betreuungsbuero/application/document-maintenance';
import type { DocumentRepository,DocumentStore } from '@betreuungsbuero/application/document-ports';
// Await before serving documents after restart; schedule another pass in the operator's job runner.
// The caller writes these events to its protected operations log, never a public client endpoint.
export async function auditDocuments(repository: DocumentRepository,store: DocumentStore,report: (event: unknown)=>Promise<void>) {
  for await (const event of documentMaintenance(repository,store).reconcile()) await report(event);
}
