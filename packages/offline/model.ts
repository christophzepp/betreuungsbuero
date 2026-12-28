import { parseChange, uuidPattern } from '@betreuungsbuero/contracts';
import type { ChangeNote, NoteView, Receipt } from '@betreuungsbuero/contracts';
export {OfflineError,parseScope,requireValue} from './vault-model.ts';
export type {Scope,Envelope} from './vault-model.ts';
import {OfflineError,requireValue} from './vault-model.ts';
export type Work = { version: 1; caseId: string; title: string; baseNote: string; baseRevision: number;
  note: string; phase: 'ready' | 'pending' | 'sending' | 'confirmed'; command: ChangeNote | null; receipt: Receipt | null };
export function parseWork(value: unknown): Work {
  const w = value as Work;
  requireValue(w && typeof w === 'object' && Object.keys(w).sort().join(',') === 'baseNote,baseRevision,caseId,command,note,phase,receipt,title,version');
  requireValue(w.version === 1 && uuidPattern.test(w.caseId) && typeof w.title === 'string' && w.title.length <= 200);
  requireValue(Number.isSafeInteger(w.baseRevision) && w.baseRevision > 0 && typeof w.baseNote === 'string' && w.baseNote.length <= 8000);
  requireValue(typeof w.note === 'string' && w.note.length <= 8000 && !w.note.includes('\0'));
  requireValue(['ready', 'pending', 'sending', 'confirmed'].includes(w.phase));
  if (w.phase === 'ready') requireValue(w.command === null && w.receipt === null && w.note === w.baseNote);
  else {
    const c = parseChange(w.command);
    requireValue(c.caseId === w.caseId && c.note === w.note && c.expectedRevision === w.baseRevision);
    if (w.phase === 'confirmed') checkReceipt(w.receipt, c);
    else requireValue(w.receipt === null);
  }
  return w;
}
export function checkReceipt(value: unknown, command: ChangeNote): asserts value is Receipt {
  const r = value as Receipt;
  requireValue(r && r.status === 'committed' && r.caseId === command.caseId && r.mutationId === command.mutationId
    && r.revision === command.expectedRevision + 1 && typeof r.committedAt === 'string' && Number.isFinite(Date.parse(r.committedAt)), 'Die Serverquittung passt nicht zur gesendeten Änderung. Der Vorgang bleibt unbestätigt.');
}
export function initialWork(view: NoteView): Work {
  requireValue(view.canWrite === true, 'Für diesen Fall fehlt das Schreibrecht.');
  return parseWork({ version: 1, caseId: view.caseId, title: view.title, baseNote: view.note, baseRevision: view.revision, note: view.note, phase: 'ready', command: null, receipt: null });
}
export function draft(work: Work, note: string): Work {
  if (work.phase === 'sending') throw new OfflineError('UNCONFIRMED', 'Zuerst die bereits gesendete Änderung klären.');
  if (work.note === note) return work;
  const baseRevision = work.receipt?.revision ?? work.baseRevision, baseNote = work.receipt ? work.note : work.baseNote;
  const command = parseChange({ schemaVersion: 1, caseId: work.caseId, mutationId: crypto.randomUUID(), expectedRevision: baseRevision, note });
  return parseWork({ ...work, note, baseRevision, baseNote, phase: 'pending', command, receipt: null });
}
