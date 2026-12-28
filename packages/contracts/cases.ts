import { Fault } from './errors.ts';
import { object, text, boolean, revision, type Value } from './schema.ts';
import { uuidPattern } from './values.ts';
const id = text({ pattern: uuidPattern });
const singleLine = (max: number) => text({ max, check: v => !/[\u0000-\u001f\u007f]/.test(v) });
export const caseFields = object({ title: text({ max: 200, check: v => !!v.trim() && !/[\u0000-\u001f\u007f]/.test(v) }), fileNumber: singleLine(100) });
export const createCase = object({ caseId: id, mutationId: id, fields: caseFields });
export const changeCase = object({ caseId: id, mutationId: id, expectedRevision: revision, fields: caseFields, archived: boolean });
export const caseAssignments = object({owner:singleLine(200),carer:singleLine(200),substitute:singleLine(200)});
export const assignCase=object({caseId:id,mutationId:id,expectedRevision:revision,value:caseAssignments});
export type CaseAssignments=Value<typeof caseAssignments>;
export type AssignCase=Value<typeof assignCase>;
export type CreateCase = Value<typeof createCase>;
export type ChangeCase = Value<typeof changeCase>;
export type CaseRow = { caseId: string; title: string; fileNumber: string; archivedAt: string | null; revision: number; canWrite: boolean };
export type CasePage = { items: CaseRow[]; total: number; next: string | null; canManage: boolean };
export type CaseQuery = { q: string; state: 'active' | 'archived' | 'all'; year: string; cursor: string; limit: number; sort?:'id'|'name'|'updated'|'archived'; master?:'all'|'filled'|'missing';content?:'all'|'filled'|'empty'|'unknown';responsible?:string };
export function caseQuery(params: URLSearchParams): CaseQuery {
  const allowed = ['q', 'state', 'year', 'cursor', 'limit','sort','master','content','responsible'];
  if ([...params.keys()].some(k => !allowed.includes(k) || params.getAll(k).length !== 1)) throw invalid();
  const q = params.get('q') ?? '', state = params.get('state') ?? 'active', year = params.get('year') ?? '', cursor = params.get('cursor') ?? '', limit = params.get('limit') ?? '25',sort=params.get('sort')??'id',master=params.get('master')??'all',content=params.get('content')??'all',responsible=params.get('responsible')??'';
  if (q.length > 200 || /[\u0000-\u001f]/.test(q) || !['active','archived','all'].includes(state) || year && !/^[1-9][0-9]{3}$/.test(year) || cursor.length > 6000 || !['id','name','updated','archived'].includes(sort)|| !/^(?:[1-9]|[1-9][0-9]|100)$/.test(limit)) throw invalid();
  if(!['all','filled','missing'].includes(master)||!['all','filled','empty','unknown'].includes(content)||responsible.length>200||/[\u0000-\u001f\u007f]/.test(responsible))throw invalid();
  return { master:master as CaseQuery['master'],content:content as CaseQuery['content'],responsible,q, state: state as CaseQuery['state'], year, cursor, limit: Number(limit),sort:sort as CaseQuery['sort'] };
}
export function invalid() { return new Fault(422, 'INVALID_INPUT', 'Bitte die Fallangaben oder Suchfilter prüfen.'); }
export function parseCase<T>(contract: { parse(v: unknown): T }, value: unknown) { try { return contract.parse(value); } catch { throw invalid(); } }
