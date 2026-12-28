import { uuidPattern, type Receipt } from '@betreuungsbuero/contracts';
import { documentationOperation, parseDocumentationFields } from '@betreuungsbuero/contracts/documentation';
import { requireValue } from './model.ts';
export type Target = { caseId: string; kind: 'health' | 'documentation'; entryId: string | null };
export type Values = { note: string; freeDetail?: string; reportRelevant?: boolean; topicCodes?: string[]; reportTargets?: string[] };
export type Pending = { id: string; revision: number; values: Values; sequence: number };
export type FormDraft = { version: 3; target: Target; revision: number; base: Values; values: Values; sequence: number;
  pending: Pending | null; receipt: Receipt | null; history: Pending[] };
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function values(value: unknown, kind: Target['kind']): Values {
  const v = value as Values;
  requireValue(v && typeof v === 'object' && Object.keys(v).sort().join(',') === (kind === 'health' ? 'note' : 'freeDetail,note,reportRelevant,reportTargets,topicCodes'));
  for (const text of kind === 'health' ? [v.note] : [v.note, v.freeDetail]) requireValue(typeof text === 'string' && text.length <= 8000 && !text.includes('\0'));
  if (kind === 'documentation') {
    requireValue(typeof v.reportRelevant === 'boolean');
    for (const list of [v.topicCodes, v.reportTargets]) requireValue(Array.isArray(list) && list.length <= 64 && list.every(s => typeof s === 'string' && s.length <= 200) && new Set(list).size === list.length);
    return { note: v.note, freeDetail: v.freeDetail!, reportRelevant: v.reportRelevant!, topicCodes: [...v.topicCodes!].sort(), reportTargets: [...v.reportTargets!].sort() };
  }
  return { note: v.note };
}
export function parseFormDraft(value: unknown): FormDraft {
  const w = value as FormDraft;
  requireValue(w && typeof w === 'object' && Object.keys(w).sort().join(',') === 'base,history,pending,receipt,revision,sequence,target,values,version');
  requireValue(w.version === 3 && w.target && Object.keys(w.target).sort().join(',') === 'caseId,entryId,kind');
  requireValue(uuidPattern.test(w.target.caseId) && (w.target.kind === 'health' ? w.target.entryId === null : w.target.kind === 'documentation' && uuidPattern.test(w.target.entryId!)));
  requireValue(Number.isSafeInteger(w.revision) && w.revision > 0 && Number.isSafeInteger(w.sequence) && w.sequence >= 0);
  values(w.base, w.target.kind); values(w.values, w.target.kind);
  requireValue(Array.isArray(w.history) && w.history.length <= 8);
  requireValue(w.pending === null || typeof w.pending === 'object' && !!w.pending);
  requireValue(w.receipt === null || typeof w.receipt === 'object' && !!w.receipt);
  for (const p of [...w.history, ...(w.pending ? [w.pending] : [])]) {
    requireValue(p && typeof p === 'object' && Object.keys(p).sort().join(',') === 'id,revision,sequence,values' && uuidPattern.test(p.id) && Number.isSafeInteger(p.revision) && p.revision > 0 && Number.isSafeInteger(p.sequence) && p.sequence >= 0 && p.sequence <= w.sequence);
    values(p.values, w.target.kind);
  }
  if (w.pending) requireValue(w.pending.revision === w.revision);
  if (w.receipt) requireValue(w.receipt.status === 'committed' && w.receipt.caseId === w.target.caseId && uuidPattern.test(w.receipt.mutationId) && w.receipt.revision === w.revision && typeof w.receipt.committedAt === 'string' && Number.isFinite(Date.parse(w.receipt.committedAt)));
  if (w.receipt && w.target.kind === 'documentation') {
    const r = w.receipt as Receipt & { operation?: string; entryId?: string };
    requireValue(r.operation === documentationOperation && r.entryId === w.target.entryId);
  }
  return structuredClone({ ...w, base: values(w.base, w.target.kind), values: values(w.values, w.target.kind) });
}
export function initialDraft(target: Target, revision: number, base: Values, current = base): FormDraft {
  return parseFormDraft({ version: 3, target, revision, base: values(base, target.kind), values: values(current, target.kind), sequence: 0, pending: null, receipt: null, history: [] });
}
export function editDraft(w: FormDraft, current: Values): FormDraft {
  return { ...w, values: values(current, w.target.kind), sequence: w.sequence + 1 };
}
export function freezeDraft(w: FormDraft): FormDraft {
  if (w.pending) return w;
  // Validate semantic rules only at transmission; invalid unfinished form text remains rescuable.
  const canonical = w.target.kind === 'documentation' ? values(parseDocumentationFields(w.values), w.target.kind) : w.values;
  return { ...w, pending: { id: crypto.randomUUID(), revision: w.revision, values: canonical, sequence: w.sequence } };
}
export function acceptReceipt(w: FormDraft, receipt: unknown): FormDraft {
  const p = w.pending!, r = receipt as Receipt & { operation?: string; entryId?: string };
  requireValue(p && r && r.status === 'committed' && r.caseId === w.target.caseId && r.mutationId === p.id && r.revision === p.revision + 1 && typeof r.committedAt === 'string' && Number.isFinite(Date.parse(r.committedAt)), 'Die Quittung passt nicht zum gesendeten Auftrag.');
  if (w.target.kind === 'documentation') requireValue(r.operation === documentationOperation && r.entryId === w.target.entryId);
  // Keep even whitespace/newer typing in the visible draft; only an unchanged sent generation can be canonicalized.
  return { ...w, revision: r.revision, base: p.values, values: w.sequence === p.sequence ? p.values : w.values, pending: null, receipt: r };
}
export const unsettled = (w: FormDraft) => !!w.pending || !same(w.values, w.base);
export function rebaseDraft(w: FormDraft, revision: number, base: Values) {
  requireValue(w.pending && w.history.length < 8, 'Zuerst den offenen Auftrag prüfen; die bisherigen Fassungen bleiben erhalten.');
  return parseFormDraft({ ...w, revision, base: values(base, w.target.kind), receipt: null, pending: null, history: [...w.history, w.pending] });
}
