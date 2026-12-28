import {parseWork, draft, requireValue, type Work} from './model.ts';
import {parseDocumentWork, documentDraft, type DocumentWork} from './documentation.ts';
import {parseEnvelope, openVault, revise, maxEnvelopeBytes, type Vault} from './crypto.ts';
import {requireOfflineEdit} from './policy.ts';
import type {DocumentationFields} from '@betreuungsbuero/contracts/documentation';
import {requireOffice} from './portable-form.ts';
export {openFormFile,changeFormFile,captureFormFile,formRestriction,parsePortableForm,type PortableForm} from './portable-form.ts';
export type PortableWork = Work | DocumentWork;
export function isDocument(work: PortableWork): work is DocumentWork { return 'kind' in work; }
export function parsePortableWork(value: unknown): PortableWork {
  return value && typeof value === 'object' && 'kind' in value ? parseDocumentWork(value) : parseWork(value);
}
export async function openPortable(text: string, password: string): Promise<Vault<PortableWork>> {
  requireValue(new TextEncoder().encode(text).length <= maxEnvelopeBytes, 'Die Arbeitsdatei ist zu groß.');
  const envelope = parseEnvelope(JSON.parse(text));
  requireValue(envelope.scope.mode === 'poc', 'Diese Datei gehört zu einem anderen Arbeitsablauf.');
  requireOffice(envelope.scope.origin);
  // The envelope's origin is authenticated by AES-GCM. No connection or trust in
  // a remote server is established by opening a file; return runs at that origin.
  return openVault(envelope, password, envelope.scope.origin, parsePortableWork);
}
// Capture only a validated edit during its lease. The later download seals this
// snapshot, never re-reading mutable fields or prolonging the lease.
export function capturePortable(vault: Vault<PortableWork>, value: string | DocumentationFields) {
  requireOfflineEdit(vault.envelope.scope);
  const work = isDocument(vault.work)
    ? documentDraft(vault.work, structuredClone(value as DocumentationFields))
    : draft(vault.work, value as string);
  return () => revise(vault, work, parsePortableWork);
}
export async function changePortable(vault: Vault<PortableWork>, value: string | DocumentationFields) {
  return capturePortable(vault,value)();
}
export function requirePortableReturn(current: Vault<PortableWork>, next: Vault<PortableWork>) {
  const a = current.envelope, b = next.envelope, left = current.work, right = next.work;
  requireValue(a.vaultId === b.vaultId && b.generation > a.generation && a.salt === b.salt
    && JSON.stringify(a.scope) === JSON.stringify(b.scope), 'Die Rückdatei passt nicht zur geöffneten Ausgangskopie.');
  requireValue(['ready', 'confirmed'].includes(left.phase) && right.phase === 'pending', 'Zuerst offene lokale Änderungen oder unklare Übertragungen klären. Die Rückdatei bleibt unverändert.');
  requireValue(isDocument(left) === isDocument(right) && left.caseId === right.caseId && left.title === right.title
    && right.baseRevision === (left.receipt?.revision ?? left.baseRevision), 'Die Ausgangsversion der Rückdatei passt nicht.');
  if (isDocument(left) && isDocument(right)) {
    requireValue(left.entryId === right.entryId && JSON.stringify(right.baseFields) === JSON.stringify(left.receipt ? left.fields : left.baseFields)
      && JSON.stringify(left.history) === JSON.stringify(right.history), 'Eintrag, Ausgangswerte oder Konfliktverlauf passen nicht.');
  } else if (!isDocument(left) && !isDocument(right)) {
    requireValue(right.baseNote === (left.receipt ? left.note : left.baseNote), 'Die Ausgangsnotiz passt nicht.');
  }
}

export function returnChanges(work:PortableWork) {
  const values=(v:unknown)=>Array.isArray(v)?v.join('\n'):typeof v==='boolean'?(v?'Ja':'Nein'):String(v);
  if(!isDocument(work))return work.baseNote===work.note?[]:[{label:'Gesundheitsnotiz',before:work.baseNote,after:work.note}];
  const labels={freeDetail:'Vorgangstext',note:'Interne Notiz',reportRelevant:'Berichtsfreigabe',topicCodes:'Themen',reportTargets:'Berichtszuordnung'};
  return (Object.keys(labels) as Array<keyof typeof labels>).flatMap(key=>{
    const a=work.baseFields[key],b=work.fields[key];
    return JSON.stringify(a)===JSON.stringify(b)?[]:[{label:labels[key],before:values(a),after:values(b)}];
  });
}
