import {chronicleQuery,type ChronicleQuery,type ChroniclePage} from '@betreuungsbuero/contracts/case-chronicle';
import type { MutationStatus } from '@betreuungsbuero/contracts/mutation-status';
import { actorId, resourceId } from './access.ts';
import { createCase, changeCase, assignCase, type AssignCase, type CaseAssignments, parseCase, type CaseQuery, type CasePage, type CaseRow, type CreateCase, type ChangeCase } from '@betreuungsbuero/contracts/cases';
import type { Receipt } from '@betreuungsbuero/contracts';
export type DocumentationPage = { items: { entryId: string; date: string; actor: string; summary: string }[]; next: string | null };
export interface CaseRepository {
  chronicleOriginal(actor:string,id:string,source:string,entry:string,revision:string):Promise<{fields:Record<string,string>;additional:number}>;
  chronicle(actor:string,id:string,query:ChronicleQuery):Promise<ChroniclePage>;
  assignments(actor:string,id:string,q:string):Promise<{value:CaseAssignments;revision:number;people:{id:string;name:string;active:boolean}[]}>;
  assign(actor:string,command:AssignCase):Promise<Receipt>;
  list(actor: string, query: CaseQuery): Promise<CasePage>;
  read(actor: string, id: string): Promise<CaseRow & { canManage: boolean }>;
  create(actor: string, command: CreateCase): Promise<Receipt>;
  change(actor: string, command: ChangeCase): Promise<Receipt>;
  status(actor: string, id: string, mutation: string): Promise<MutationStatus<Receipt>>;
  receipt(actor: string, id: string, mutation: string): Promise<Receipt>;
  documentation(actor: string, id: string, cursor: string): Promise<DocumentationPage>;
}
export function cases(repo: CaseRepository) {
  return {
    chronicleOriginal:(actor:string|null,id:string,source:string,entry:string,revision:string)=>repo.chronicleOriginal(actorId(actor),resourceId(id),source,entry,revision),
    chronicle:(actor:string|null,id:string,q:ChronicleQuery)=>repo.chronicle(actorId(actor),resourceId(id),chronicleQuery(new URLSearchParams(q))),
    assignments:(actor:string|null,id:string,q='')=>repo.assignments(actorId(actor),resourceId(id),q),
    assign:(actor:string|null,value:unknown)=>repo.assign(actorId(actor),parseCase(assignCase,value)),
    list: async (actor: string | null, query: CaseQuery) => repo.list(actorId(actor), query),
    read: async (actor: string | null, id: string) => repo.read(actorId(actor), resourceId(id)),
    create: async (actor: string | null, value: unknown) => repo.create(actorId(actor), parseCase(createCase, value)),
    change: async (actor: string | null, value: unknown) => repo.change(actorId(actor), parseCase(changeCase, value)),
    status: async (actor: string | null, id: string, mutation: string) => repo.status(actorId(actor), resourceId(id), resourceId(mutation)),
    receipt: async (actor: string | null, id: string, mutation: string) => repo.receipt(actorId(actor), resourceId(id), resourceId(mutation)),
    documentation: async (actor: string | null, id: string, cursor: string) => repo.documentation(actorId(actor), resourceId(id), cursor ? resourceId(cursor) : ''),
  };
}
export type Cases = ReturnType<typeof cases>;
