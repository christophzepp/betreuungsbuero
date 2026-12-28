import type { MutationStatus } from '@betreuungsbuero/contracts/mutation-status';
import { actorId, resourceId as id } from './access.ts';
import { Fault } from '@betreuungsbuero/contracts';
import { parseDocumentationChange, type DocumentationChange, type DocumentationView, type DocumentationReceipt } from '@betreuungsbuero/contracts/documentation';
export interface DocumentationRepository {
  read(actor: string, caseId: string, entryId: string): Promise<DocumentationView>;
  change(actor: string, command: DocumentationChange): Promise<DocumentationReceipt>;
  status(actor: string, caseId: string, entryId: string, mutationId: string): Promise<MutationStatus<DocumentationReceipt>>;
  receipt(actor: string, caseId: string, entryId: string, mutationId: string): Promise<DocumentationReceipt>;
}
export function documentationEntries(repository: DocumentationRepository) {
  return {
    read: async (actor: string | null, caseId: string, entryId: string) => repository.read(actorId(actor), id(caseId), id(entryId)),
    change: async (actor: string | null, input: unknown) => repository.change(actorId(actor), parseDocumentationChange(input)),
    status: async (actor: string | null, caseId: string, entryId: string, mutationId: string) => repository.status(actorId(actor), id(caseId), id(entryId), id(mutationId)),
    receipt: async (actor: string | null, caseId: string, entryId: string, mutationId: string) => repository.receipt(actorId(actor), id(caseId), id(entryId), id(mutationId)),
  };
}
export type Documentation = ReturnType<typeof documentationEntries>;
