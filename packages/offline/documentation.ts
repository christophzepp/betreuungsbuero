import { uuidPattern } from '@betreuungsbuero/contracts';
import { documentationOperation, parseDocumentationChange, parseDocumentationFields, type DocumentationFields, type DocumentationChange, type DocumentationReceipt, type DocumentationView } from '@betreuungsbuero/contracts/documentation';
import { OfflineError, requireValue } from './model.ts';
import { revise, type Vault } from './crypto.ts';
import { commitVault } from './store.ts';
import { onlineSession } from './session.ts';
import { transmitMutation, MutationTransferError } from './mutation-client.ts';
export type DocumentWork = { version: 2; kind: 'documentation'; caseId: string; entryId: string; title: string; baseRevision: number;
  baseFields: DocumentationFields; fields: DocumentationFields; phase: 'ready' | 'pending' | 'sending' | 'conflict' | 'confirmed';
  command: DocumentationChange | null; receipt: DocumentationReceipt | null; history: DocumentationChange[] };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function receipt(value: unknown, command: DocumentationChange): asserts value is DocumentationReceipt {
  const r = value as DocumentationReceipt;
  requireValue(r && r.status === 'committed' && r.operation === documentationOperation && r.entryId === command.entryId && r.caseId === command.caseId
    && r.mutationId === command.mutationId && r.revision === command.expectedRevision + 1 && Number.isFinite(Date.parse(r.committedAt)), 'Die Dokumentationsquittung passt nicht zum Auftrag.');
}
export function parseDocumentWork(value: unknown): DocumentWork {
  const w = value as DocumentWork;
  requireValue(w && typeof w === 'object' && Object.keys(w).sort().join(',') === 'baseFields,baseRevision,caseId,command,entryId,fields,history,kind,phase,receipt,title,version');
  requireValue(w.version === 2 && w.kind === 'documentation' && uuidPattern.test(w.caseId) && uuidPattern.test(w.entryId) && typeof w.title === 'string' && w.title.length <= 200);
  requireValue(Number.isSafeInteger(w.baseRevision) && w.baseRevision > 0);
  parseDocumentationFields(w.baseFields); parseDocumentationFields(w.fields);
  requireValue(Array.isArray(w.history) && w.history.length <= 8);
  w.history.forEach(c => { parseDocumentationChange(c); requireValue(c.caseId === w.caseId && c.entryId === w.entryId); });
  if (w.phase === 'ready') requireValue(w.command === null && w.receipt === null && same(w.fields, w.baseFields));
  else {
    requireValue(['pending', 'sending', 'conflict', 'confirmed'].includes(w.phase));
    const c = parseDocumentationChange(w.command);
    requireValue(c.caseId === w.caseId && c.entryId === w.entryId && c.expectedRevision === w.baseRevision && same(c.changes, parseDocumentationFields(w.fields)));
    if (w.phase === 'confirmed') receipt(w.receipt, c); else requireValue(w.receipt === null);
  }
  return w;
}
export function documentInitial(view: DocumentationView): DocumentWork {
  requireValue(view.canWrite === true, 'Für diesen Eintrag fehlt das Schreibrecht.');
  return parseDocumentWork({ version: 2, kind: 'documentation', caseId: view.caseId, entryId: view.entryId, title: view.title,
    baseRevision: view.revision, baseFields: view.fields, fields: view.fields, phase: 'ready', command: null, receipt: null, history: [] });
}
export function documentDraft(work: DocumentWork, fields: DocumentationFields, resolved?: DocumentationView): DocumentWork {
  if (resolved) {
    requireValue(work.phase === 'conflict' && resolved.caseId === work.caseId && resolved.entryId === work.entryId && resolved.canWrite === true && work.history.length < 8,
      'Der Konflikt kann mit diesem Serverstand nicht übernommen werden. Die gespeicherten Entwürfe bleiben erhalten.');
  } else requireValue(!['sending', 'conflict'].includes(work.phase), 'Zuerst den gesendeten Auftrag klären.');
  const baseRevision = resolved?.revision ?? work.receipt?.revision ?? work.baseRevision;
  const baseFields = resolved?.fields ?? (work.receipt ? work.fields : work.baseFields);
  const command = parseDocumentationChange({ schemaVersion: 1, caseId: work.caseId, entryId: work.entryId, mutationId: crypto.randomUUID(), expectedRevision: baseRevision, changes: fields });
  return parseDocumentWork({ ...work, baseRevision, baseFields, fields: command.changes, command, receipt: null, phase: 'pending', history: resolved ? [...work.history, work.command!] : work.history });
}
export async function storeDocument(vault: Vault<DocumentWork>, work: DocumentWork) {
  const next = await revise(vault, work, parseDocumentWork); await commitVault(next.envelope, vault.envelope); return next;
}
export async function documentServer(vault: Vault<DocumentWork>) {
  const session = await onlineSession();
  requireValue(session.actor === vault.envelope.scope.actor && session.installationId === vault.envelope.scope.installationId, 'Nutzer oder Installation passt nicht zur Arbeitskopie.');
  const url = `/api/v2/cases/${vault.work.caseId}/documentation/${vault.work.entryId}`;
  const response = await fetch(url, { cache: 'no-store' });
  requireValue(response.status === 200 && response.headers.get('content-type')?.includes('application/json'), 'Der aktuelle Eintrag ist nicht freigegeben.');
  const view = await response.json() as DocumentationView; documentInitial(view);
  requireValue(view.caseId === vault.work.caseId && view.entryId === vault.work.entryId);
  return { session, view, url };
}
export async function syncDocument(vault: Vault<DocumentWork>, stored: (v: Vault<DocumentWork>) => void) {
  requireValue(['pending', 'sending'].includes(vault.work.phase), 'Es liegt kein übertragbarer Auftrag vor.');
  const { session, url } = await documentServer(vault);
  const resolveFirst = vault.work.phase === 'sending';
  if (vault.work.phase === 'pending') { vault = await storeDocument(vault, { ...vault.work, phase: 'sending' }); stored(vault); }
  const c = vault.work.command!;
  let result: DocumentationReceipt;
  try { result = await transmitMutation({ url, receiptUrl: `${url}/mutations/${c.mutationId}`, mutationId: c.mutationId, expectedRevision: c.expectedRevision,
    csrf: session.csrf, resolveFirst, body: { schemaVersion: 1, changes: c.changes }, accept: value => { receipt(value, c); return value; } }); }
  catch (error) {
    if (error instanceof MutationTransferError && error.status === 412) {
      vault = await storeDocument(vault, { ...vault.work, phase: 'conflict' }); stored(vault);
      throw new OfflineError('CONFLICT', 'Der Serverstand ist neuer. Bitte Basis, eigenen Text und Serverstand vergleichen.');
    }
    throw error;
  }
  vault = await storeDocument(vault, { ...vault.work, phase: 'confirmed', receipt: result }); stored(vault); return vault;
}
