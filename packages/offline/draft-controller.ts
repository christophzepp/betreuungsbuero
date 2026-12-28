import { DraftRecovery } from './draft-recovery.ts';
import { acceptReceipt, editDraft, freezeDraft, rebaseDraft, same, unsettled, type FormDraft } from './draft-state.ts';
import { currentDraft, draftSession, sendDraft, type DraftSession } from './draft-transport.ts';
import { MutationTransferError } from './mutation-client.ts';
import type { Receipt } from '@betreuungsbuero/contracts';
import { requireValue } from './model.ts';
export type DraftWork = { target: { caseId: string }; revision: number; values: unknown; base: unknown; sequence: number; pending: { id: string } | null; receipt: Receipt | null };
export type DraftCurrent<W extends DraftWork> = { revision: number; values: W['values'] };
export type DraftPorts = { session: typeof draftSession; current: typeof currentDraft; send: typeof sendDraft };
export type WorkPorts<W extends DraftWork> = { session: typeof draftSession; current: (work: W) => Promise<DraftCurrent<W>>; authorize?: (work: W) => Promise<void>; send: (work: W, csrf: string, signal: AbortSignal) => Promise<unknown> };
export type DraftOperations<W extends DraftWork> = { edit: (work: W, values: W['values']) => W; freeze: (work: W) => W; accept: (work: W, receipt: unknown) => W; rebase: (work: W, current: DraftCurrent<W>) => W; unsettled: (work: W) => boolean };
const browserPorts: DraftPorts = { session: draftSession, current: currentDraft, send: sendDraft };
const defaultOperations: DraftOperations<FormDraft> = { edit: editDraft, freeze: freezeDraft, accept: acceptReceipt, rebase: (w, c) => rebaseDraft(w, c.revision, c.values), unsettled };
export class DraftController<W extends DraftWork = FormDraft> {
  error = ''; localError = ''; busy = false; saving = false; disposed = false;
  outcome: 'idle' | 'sending' | 'confirmed' | 'unknown' | 'authenticate' | 'blocked' | 'conflict' | 'edit' | 'wait' = 'idle';
  conflict?: DraftCurrent<W>;
  retryAt = 0;
  private recovering = false;
  private queue: Promise<void> = Promise.resolve();
  private abort?: AbortController;
  private ports: WorkPorts<W>;
  private state: DraftOperations<W>;
  constructor(public work: W, readonly session: DraftSession, readonly recovery: DraftRecovery<W>, private changed: () => void, ports: W extends FormDraft ? DraftPorts : WorkPorts<W> = browserPorts as W extends FormDraft ? DraftPorts : WorkPorts<W>, state?: DraftOperations<W>) {
    this.ports = state ? ports as unknown as WorkPorts<W> : { ...ports, current: (w: FormDraft) => (ports as DraftPorts).current(w.target) } as unknown as WorkPorts<W>;
    this.state = state ?? defaultOperations as unknown as DraftOperations<W>;
  }
  notify() { if (!this.disposed) this.changed(); }
  get local() { return this.recovery.enabled && this.recovery.saved === JSON.stringify(this.work); }
  get clean() { return !this.state.unsettled(this.work) && !this.busy && !this.saving && (!this.recovery.enabled || this.local); }
  edit(value: W['values']) {
    if (same(value, this.work.values)) return;
    this.work = this.state.edit(this.work, value); this.notify(); if (!this.recovering) void this.persist();
  }
  async persist() {
    if (!this.recovery.enabled) return true;
    const snapshot = structuredClone(this.work); this.saving = true; this.notify();
    this.queue = this.queue.catch(() => {}).then(async () => {
      try { await this.recovery.save(snapshot); this.localError = ''; }
      catch (e) { this.localError = e instanceof Error ? e.message : 'Lokale Sicherung fehlgeschlagen.'; }
    });
    const operation = this.queue; await operation;
    if (operation === this.queue) this.saving = false;
    this.notify(); return this.local;
  }
  async verifiedSession() {
    const session = await this.ports.session();
    requireValue(session.actor === this.session.actor && session.installationId === this.session.installationId, 'Zugang oder Büro gewechselt. Der Entwurf bleibt an seinen ursprünglichen Zugang gebunden.');
    this.recovery.session.draftRecoveryAllowed = session.draftRecoveryAllowed;
    this.recovery.session.offlinePolicy = session.offlinePolicy;
    return session;
  }
  async protect(password: string) {
    requireValue(!this.busy); this.busy = true; this.recovering = true; this.notify();
    try { await this.verifiedSession(); await this.recovery.create(structuredClone(this.work), password); await this.persist(); }
    catch (e) { this.localError = e instanceof Error ? e.message : 'Sicherung fehlgeschlagen.'; }
    finally { this.recovering = false; if (this.recovery.enabled) await this.persist(); this.busy = false; this.notify(); }
  }
  async restore(password: string, imported?: unknown) {
    requireValue(!this.busy && !this.state.unsettled(this.work), 'Im Formular stehen eigene Änderungen. Bitte diese zuerst übertragen oder als Rettungsdatei sichern.');
    this.busy = true; this.recovering = true; this.notify(); const sequence = this.work.sequence;
    try {
      await this.verifiedSession(); if (this.ports.authorize) await this.ports.authorize(this.work); else await this.ports.current(this.work); const restored = await this.recovery.restore(password, imported, () => !this.disposed && sequence === this.work.sequence);
      // A late unlock must not replace input typed while decryption was pending.
      requireValue(sequence === this.work.sequence, 'Während des Entsperrens wurde weitergeschrieben. Der sichtbare Entwurf bleibt erhalten.');
      this.work = restored; this.outcome = restored.pending ? 'unknown' : 'idle'; this.error = ''; await this.persist();
    } catch (e) { this.error = e instanceof Error ? e.message : 'Entsperren fehlgeschlagen.'; }
    finally { this.recovering = false; this.busy = false; this.notify(); }
  }
  async save(): Promise<boolean> {
    if (this.busy || this.disposed || Date.now() < this.retryAt) return false;
    if (!this.state.unsettled(this.work)) { await this.persist(); return this.clean; }
    this.busy = true; this.error = ''; this.notify();
    try {
      const session = await this.verifiedSession(); if (this.disposed) return false;
      this.work = this.state.freeze(this.work); this.outcome = 'sending'; this.notify();
      if (!await this.persist()) { this.outcome = 'unknown'; throw new Error('Übertragung angehalten: Der offene Auftrag ist noch nicht lokal bestätigt. Bitte lokale Sicherung erneut versuchen oder eine Rettungsdatei exportieren.'); }
      if (this.disposed) return false;
      this.abort = new AbortController(); const timer = setTimeout(() => this.abort?.abort(), 20000);
      try { const receipt = await this.ports.send(structuredClone(this.work), session.csrf, this.abort.signal);
        if (this.disposed) return false;
        this.work = this.state.accept(this.work, receipt); this.outcome = 'confirmed'; await this.persist();
      } finally { clearTimeout(timer); }
    } catch (e) {
      this.error = e instanceof Error ? e.message : 'Kein bestätigter Abschluss.';
      if (e instanceof MutationTransferError) {
        this.outcome = e.action === 'resolve' ? 'unknown' : e.action;
        this.retryAt = Date.now() + e.retryAfterMs;
        if (e.action === 'conflict' || e.action === 'edit') {
          try { this.conflict = await this.ports.current(this.work); }
          catch { this.conflict = undefined; }
        }
      } else if (this.outcome === 'sending') this.outcome = 'unknown';
    } finally { this.busy = false; this.notify(); }
    return this.clean;
  }
  async rebase() {
    requireValue(!this.busy && ['conflict', 'edit'].includes(this.outcome) && this.conflict, 'Nur einen endgültig abgewiesenen Auftrag nach Vergleich neu aufsetzen.');
    this.busy = true; this.notify();
    try { await this.verifiedSession();
      if (this.disposed) return;
      this.work = this.state.rebase(this.work, this.conflict!); this.conflict = undefined; this.error = ''; this.outcome = 'idle'; await this.persist();
    } finally { this.busy = false; this.notify(); }
  }
  dispose() { this.disposed = true; this.abort?.abort(); }
}
