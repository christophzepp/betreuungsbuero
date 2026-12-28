import {offlineLease} from './policy.ts';
import { createVault, openVault, revise, type Vault } from './vault-crypto.ts';
import { requireValue, type Envelope } from './vault-model.ts';
import { draftSlot, readDraft, writeDraft } from './draft-store.ts';
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
import type { DraftSession } from './draft-transport.ts';
export type RecoveryPorts = { read: typeof readDraft; write: typeof writeDraft; persist: () => Promise<boolean> };
const browserPorts: RecoveryPorts = { read: readDraft, write: writeDraft, persist: async () => navigator.storage?.persist ? navigator.storage.persist() : false };
export class VaultRecovery<W extends { target: object }> {
  vault?: Vault<W>;
  expected: Envelope | null = null;
  saved = '';
  retained = false;
  enabled = false;
  private slot = '';
  constructor(readonly origin: string, readonly session: DraftSession, readonly target: W['target'], private ports = browserPorts, private parse: (value: unknown) => W) {}
  private async address() { return this.slot ||= await draftSlot([this.origin, this.session.installationId, this.session.actor, this.target]); }
  async exists() { return !!await this.ports.read(await this.address()); }
  private scope() { return { origin: this.origin, installationId: this.session.installationId, actor: this.session.actor,...(this.session.draftRecoveryAllowed?offlineLease(this.session):{}), deviceId: crypto.randomUUID(), mode: 'form-draft' as const }; }
  private allowed() { requireValue(this.session.draftRecoveryAllowed, 'Lokale Sicherung nicht freigegeben. Verschlüsselter Rettungsexport bleibt möglich.'); }
  async create(work: W, password: string) {
    this.allowed();
    requireValue(same(work.target, this.target));
    requireValue(!this.vault, 'Eine Sicherung ist bereits geöffnet.');
    requireValue(!await this.exists(), 'Vorhandene Kopie zuerst entsperren; sie wird nicht überschrieben.');
    this.vault = await createVault(work, this.scope(), password, this.parse); this.enabled = true;
    try { this.retained = await this.ports.persist(); } catch { this.retained = false; }
    await this.save(work);
  }
  async restore(password: string, imported?: unknown, accept = () => true) {
    requireValue(!this.vault, 'Eine Sicherung ist bereits geöffnet.');
    const existing = await this.ports.read(await this.address());
    if(imported)this.allowed();
    requireValue(!imported || !existing, 'Eine lokale Kopie ist vorhanden. Import würde sie verdrängen; bitte zunächst entsperren und sichern.');
    const vault = await openVault(imported ?? existing, password, this.origin, this.parse);
    const scope = vault.envelope.scope;
    requireValue(scope.mode === 'form-draft' && scope.actor === this.session.actor && scope.installationId === this.session.installationId && same(vault.work.target, this.target), 'Diese Rettungskopie gehört zu einem anderen Zugang, Büro oder Formular.');
    requireValue(accept(), 'Während des Entsperrens wurde weitergeschrieben. Der sichtbare Entwurf bleibt erhalten.');
    this.vault = vault; this.expected = existing; this.enabled = true;
    try { this.retained = await this.ports.persist(); } catch { this.retained = false; }
    // Import is not acknowledged until a real transaction has completed. The caller can still rescue vault.work on failure.
    return vault.work;
  }
  async save(work: W) {
    this.saved = ''; // A failed refresh/readback must revoke an earlier local acknowledgement.
    // Existing work stays recoverable and synchronizable after a policy change.
    requireValue(same(work.target, this.target));
    requireValue(this.vault && this.enabled);
    const next = await revise(this.vault!, structuredClone(work), this.parse);
    // Keep the encrypted current draft available for export even when the disk write fails.
    this.vault = next;
    await this.ports.write(await this.address(), next.envelope, this.expected);
    this.expected = next.envelope;
    requireValue(same(await this.ports.read(await this.address()), next.envelope), 'Lokale Kopie nach dem Schreiben nicht bestätigt.');
    this.saved = JSON.stringify(work);
  }
  async export(work: W, password: string) {
    requireValue(same(work.target, this.target));
    const vault = this.vault ? await revise(this.vault, work, this.parse) : await createVault(work, this.scope(), password, this.parse);
    return vault.envelope;
  }
}
