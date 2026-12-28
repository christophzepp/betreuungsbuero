import type {OfflinePolicy} from './policy.ts';
import { MutationTransferError, transmitMutation } from './mutation-client.ts';
import { requireValue } from './model.ts';
import { acceptReceipt, values, type FormDraft, type Target } from './draft-state.ts';
import { uuidPattern } from '@betreuungsbuero/contracts';
export type DraftSession = { offlinePolicy?:OfflinePolicy; actor: string; installationId: string; csrf: string; draftRecoveryAllowed: boolean };
export async function draftSession(): Promise<DraftSession> {
  const r = await fetch('/api/v2/offline-session', { credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (r.status !== 200) throw new MutationTransferError(r.status);
  requireValue(r.headers.get('content-type')?.includes('application/json')); const s = await r.json();
  requireValue(typeof s.actor === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(s.actor) && uuidPattern.test(s.installationId) && typeof s.csrf === 'string' && s.csrf.length > 0);
  return { ...s, draftRecoveryAllowed: s.draftRecoveryAllowed === true };
}
export const targetUrl = (t: Target) => `/api/v2/cases/${t.caseId}/${t.kind === 'health' ? 'health/note' : `documentation/${t.entryId}`}`;
export async function currentDraft(t: Target) {
  const r = await fetch(targetUrl(t), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (r.status !== 200) throw new MutationTransferError(r.status);
  requireValue(r.headers.get('content-type')?.includes('application/json')); const v = await r.json();
  requireValue(v.caseId === t.caseId && (t.kind === 'health' || v.entryId === t.entryId) && v.canWrite === true && Number.isSafeInteger(v.revision) && v.revision > 0, 'Dieser Bereich ist nicht zur Bearbeitung freigegeben.');
  return { revision: v.revision as number, values: values(t.kind === 'health' ? { note: v.note } : v.fields, t.kind) };
}
export async function sendDraft(w: FormDraft, csrf: string, signal: AbortSignal) {
  const p = w.pending!, t = w.target;
  return transmitMutation({ url: targetUrl(t), receiptUrl: t.kind === 'health' ? `/api/v2/cases/${t.caseId}/mutations/${p.id}` : `${targetUrl(t)}/mutations/${p.id}`,
    mutationId: p.id, expectedRevision: p.revision, csrf, signal, resolveFirst: true,
    body: { schemaVersion: 1, changes: p.values }, accept: value => { acceptReceipt(w, value); return value; } });
}
