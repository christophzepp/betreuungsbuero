import type { MutationStatus } from '@betreuungsbuero/contracts/mutation-status';
import { actorId, resourceId as id } from './access.ts';
import { parseChange } from '@betreuungsbuero/contracts';
import type { ChangeNote, NoteView, Receipt } from '@betreuungsbuero/contracts';
export interface NoteRepository {
  read(actor: string, caseId: string): Promise<NoteView>;
  change(actor: string, command: ChangeNote): Promise<Receipt>;
  status(actor: string, caseId: string, mutationId: string): Promise<MutationStatus<Receipt>>;
  receipt(actor: string, caseId: string, mutationId: string): Promise<Receipt>;
}
export function healthNotes(repository: NoteRepository) {
  return {
    read: async (actor: string | null, caseId: string) => repository.read(actorId(actor), id(caseId)),
    change: async (actor: string | null, input: unknown) => repository.change(actorId(actor), parseChange(input)),
    status: async (actor: string | null, caseId: string, mutationId: string) => repository.status(actorId(actor), id(caseId), id(mutationId)),
    receipt: async (actor: string | null, caseId: string, mutationId: string) => repository.receipt(actorId(actor), id(caseId), id(mutationId)),
  };
}
export type HealthNotes = ReturnType<typeof healthNotes>;
