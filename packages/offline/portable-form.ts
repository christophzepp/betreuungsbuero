import {parseCaseDraft, type CaseDraft} from './case-draft.ts';
import {parseCareDraft, type CareDraft} from './care-draft.ts';
import {parseFormDraft, type FormDraft} from './draft-state.ts';
import {requireValue} from './vault-model.ts';
import {parseEnvelope, openVault, revise, maxEnvelopeBytes, type Vault} from './vault-crypto.ts';
import {leaseCurrent} from './policy.ts';

export type PortableForm = FormDraft | CareDraft | CaseDraft;
export function requireOffice(origin:string) {
  const url = new URL(origin);
  requireValue(url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)), 'Die Arbeitskopie benötigt eine sichere Büroadresse.');
}

export function parsePortableForm(value:unknown):PortableForm {
  const version = (value as {version?:unknown})?.version;
  if (version === 3) return parseFormDraft(value);
  if (version === 4) return parseCareDraft(value);
  requireValue(version === 5, 'Diese Formularfassung benötigt ein anderes Programm. Die Datei bleibt unverändert.');
  return parseCaseDraft(value);
}

export async function openFormFile(text:string, password:string) {
  requireValue(new TextEncoder().encode(text).length <= maxEnvelopeBytes, 'Die Formulardatei ist zu groß.');
  const envelope = parseEnvelope(JSON.parse(text));
  requireValue(envelope.scope.mode === 'form-draft', 'Diese Datei ist kein Formularentwurf.');
  requireOffice(envelope.scope.origin);
  return openVault(envelope, password, envelope.scope.origin, parsePortableForm);
}

export function formRestriction({envelope, work}:Vault<PortableForm>) {
  if (envelope.scope.mode !== 'form-draft' || !envelope.scope.lease) return 'Keine befristete Offlinefreigabe. Nur Lesen und Sichern möglich.';
  if (!leaseCurrent(envelope.scope)) return 'Offlinefrist abgelaufen. Nur Lesen und Sichern möglich.';
  if (work.pending) return 'Unbestätigten Auftrag zuerst im Büro klären. Nur Lesen und Sichern möglich.';
  if (work.version === 5 && (work.values.archived || work.base.archived !== work.values.archived))
    return 'Archivierung im Büro klären. Nur Lesen und Sichern möglich.';
  return '';
}

// Preserve the exact target and the original base for conflict handling at the office.
// No command, receipt, field name, archive flag or history entry comes from a form control.
// Capture edits while a lease is valid. Encryption of this exact snapshot may finish
// later, even after expiry. No later input can change what has been captured.
export function captureFormFile(vault:Vault<PortableForm>, changes:Record<string,unknown>) {
  const reason = formRestriction(vault);
  requireValue(!reason, reason);
  const old = vault.work;
  requireValue(Object.keys(changes).length > 0 && Object.keys(changes).every(key =>
    Object.hasOwn(old.values, key) && !(old.version === 5 && key === 'archived')), 'Unzulässige Feldauswahl.');
  const next = parsePortableForm({...old, values:{...old.values, ...changes}, sequence:old.sequence+1});
  return ()=>revise(vault, next, parsePortableForm);
}
export async function changeFormFile(vault:Vault<PortableForm>, changes:Record<string,unknown>) {
  return captureFormFile(vault,changes)();
}
