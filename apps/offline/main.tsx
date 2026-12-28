import {ReturnFile} from './return-file.tsx';
import {offlineLease,requireOfflineEdit,leaseCurrent} from '@betreuungsbuero/offline/policy';
import { MutationTransferError } from '@betreuungsbuero/offline/mutation-client';
import { DocumentationOffline } from './documentation.tsx';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { maxEnvelopeBytes, createVault, openVault, revise } from '@betreuungsbuero/offline/crypto';
import type { Vault } from '@betreuungsbuero/offline/crypto';
import { commitVault, readVault } from '@betreuungsbuero/offline/store';
import { draft, initialWork, OfflineError, requireValue } from '@betreuungsbuero/offline/model';
import { onlineSession } from '@betreuungsbuero/offline/session';
import { synchronize } from '@betreuungsbuero/offline/sync';
import { prepareShell } from '@betreuungsbuero/offline/shell';
import { uuidPattern } from '@betreuungsbuero/contracts';
import '@betreuungsbuero/ui/style.css';
import './style.css';
function App() {
  const [vault, setVault] = useState<Vault | null>(null), [note, setNote] = useState('');
  const [password, setPassword] = useState(''), [caseId, setCaseId] = useState('11111111-1111-4111-8111-111111111111');
  const [exists, setExists] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [error, setError] = useState(''), [persistent, setPersistent] = useState<boolean | null>(null);
  useEffect(() => { readVault().then(value => setExists(!!value)).catch(() => setError('Der Browserspeicher ist nicht verfügbar. Es wurde nichts lokal gesichert.')); }, []);
  const unsaved = !!vault && note !== vault.work.note;
  useEffect(() => {
    if (!unsaved && !busy) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [unsaved, busy]);
  const pending = vault?.work.phase === 'pending' || vault?.work.phase === 'sending';
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage(''); setError('');
    try { await action(); }
    catch (e) { setError(e instanceof OfflineError || e instanceof MutationTransferError ? e.message + (e instanceof MutationTransferError && e.retryAfterMs ? ` Bitte mindestens ${Math.ceil(e.retryAfterMs / 1000)} Sekunden warten.` : '') : 'Aktion nicht bestätigt. Der sichtbare Entwurf bleibt erhalten. Bitte Verbindung/Speicher prüfen oder einen verschlüsselten Rettungsexport erstellen.'); }
    finally { setBusy(false); setPassword(''); }
  }
  function adopt(next: Vault) { setVault(next); setNote(next.work.note); setExists(true); }
  async function storeInitial(next: Vault) {
    await commitVault(next.envelope, null);
    const stored = await readVault();
    requireValue(stored?.ciphertext === next.envelope.ciphertext, 'Die lokale Leseprüfung ist fehlgeschlagen. Bitte die vorhandene Kopie erneut öffnen.');
    adopt(next);
  }
  async function prepare() {
    requireValue(uuidPattern.test(caseId), 'Bitte eine gültige Fall-ID wählen.');
    requireValue(!(await readVault()), 'Eine Arbeitskopie ist bereits vorhanden. Bitte diese entsperren.');
    const session = await onlineSession();
    const response = await fetch(`/api/v2/cases/${caseId}/health/note`, { cache: 'no-store' });
    requireValue(response.status === 200 && response.headers.get('content-type')?.includes('application/json'), 'Der Fall konnte nicht freigegeben werden.');
    const work = initialWork(await response.json());
    requireValue(work.caseId === caseId, 'Die Serverantwort gehört zu einem anderen Fall. Es wurde keine Arbeitskopie angelegt.');
    setPersistent(await prepareShell());
    const next = await createVault(work, { origin: location.origin, installationId: session.installationId, actor: session.actor,...offlineLease(session), deviceId: crypto.randomUUID(), mode: 'poc' }, password);
    await storeInitial(next); setMessage('Offlineprogramm geprüft und ausgewählte Notiz verschlüsselt abgelegt.');
  }
  async function unlock() {
    const stored = await readVault(); requireValue(stored, 'Keine Arbeitskopie gefunden. Eine Sicherungsdatei kann wieder geöffnet werden.');
    adopt(await openVault(stored, password, location.origin));
  }
  async function save() {
    requireValue(vault); requireOfflineEdit(vault.envelope.scope);
    const next = await revise(vault, draft(vault.work, note));
    await commitVault(next.envelope, vault.envelope); adopt(next);
    setMessage('Lokale Speichertransaktion abgeschlossen.');
  }
  async function exportRecovery() {
    requireValue(vault);
    const work = unsaved ? draft(vault.work, note) : vault.work;
    const copy = unsaved ? await revise(vault, work) : vault;
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy.envelope)], { type: 'application/octet-stream' }));
    const link = document.createElement('a'); link.href = url; link.download = 'aussendienst-poc.bbdata'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    setMessage('Verschlüsselte Datei zum Download angeboten. Bitte die Speicherung prüfen; eine Kopie auf diesem Gerät schützt nicht vor Geräteverlust.');
  }
  async function importRecovery(file: File) {
    requireValue(file.size <= maxEnvelopeBytes, 'Die Datei ist für diesen Versuch zu groß.');
    requireValue(!(await readVault()), 'Eine vorhandene Arbeitskopie wird nicht überschrieben.');
    const next = await openVault(JSON.parse(await file.text()), password, location.origin);
    setPersistent(await prepareShell()); await storeInitial(next);
    setMessage('Verschlüsselte Sicherungsdatei geprüft und lokal übernommen.');
  }
  function lock() { setVault(null); setNote(''); setPassword(''); setMessage('Arbeitskopie gesperrt.'); setError(''); }
  return <><header><a href="/" target="_blank" rel="noreferrer">Betreuungsbüro · 0.8</a><span>Außendienstversuch · künstliche Daten</span></header><main><section>
    <h1>Verschlüsselte Arbeitskopie</h1><p><a href="/aussendienst/app.html" download="app.html">Portables Programm herunterladen</a> · Programm und Arbeitsdatei bleiben getrennt.</p>
    <p>Einzelne Gesundheitsnotiz für den Browser vorbereiten. Eine App-Installation ist nicht erforderlich.</p>
    <p className="storage-hint">Browserdaten können gelöscht werden. Die Passphrase wird nicht gespeichert und ist im Versuch nicht wiederherstellbar. Bitte eine verschlüsselte Sicherungsdatei aufbewahren.</p>
    {persistent !== null && <p>Speicherpersistenz: {persistent ? 'vom Browser zugesagt; manuelles Löschen bleibt möglich' : 'nicht zugesagt – eine zusätzliche Sicherungsdatei ist besonders wichtig'}.</p>}
    {vault?.envelope.scope.lease&&<p>Offlinefrist: {vault.envelope.scope.lease[0]} · {leaseCurrent(vault.envelope.scope)?'freigegeben':'abgelaufen; Übertragung und Rettung bleiben verfügbar'}</p>}{error && <aside role="alert">{error}</aside>}
    {message && <p>{message}</p>}
    {!vault ? <>
      <label htmlFor="password">Offline-Passphrase (mindestens 12 Zeichen)</label><input id="password" type="password" autoComplete="off" minLength={12} maxLength={256} value={password} onChange={e => setPassword(e.target.value)} disabled={busy} />
      <div className="actions"><button disabled={busy || !password} onClick={() => void run(unlock)}>Arbeitskopie entsperren</button></div>
      {!exists && <><label htmlFor="case-id">Fall-ID des Referenzfalls</label><input id="case-id" value={caseId} onChange={e => setCaseId(e.target.value)} disabled={busy} />
        <div className="actions"><button disabled={busy || !password} onClick={() => void run(prepare)}>Für Offlinearbeit vorbereiten</button></div>
        <label htmlFor="backup">Verschlüsselte Sicherungsdatei öffnen</label><input id="backup" type="file" accept=".bbdata,application/octet-stream" disabled={busy || !password} onChange={e => { const file = e.target.files?.[0]; if (file) void run(() => importRecovery(file)); e.target.value = ''; }} /></>}
      <p><a href="/" target="_blank" rel="noreferrer">Serveranmeldung in neuem Tab öffnen</a></p>
    </> : <>
      <p>{vault.work.title} · Testnutzer {vault.envelope.scope.actor}</p>
      <p role="status">{unsaved ? 'Ungesicherte Eingabe – noch nicht lokal abgelegt' : vault.work.phase === 'confirmed' ? `Auf dem Server bestätigt · Revision ${vault.work.receipt!.revision} · Quittung lokal gespeichert` : vault.work.phase === 'sending' ? 'Auf diesem Gerät gespeichert – Serverergebnis noch zu klären' : vault.work.phase === 'pending' ? 'Auf diesem Gerät gespeichert – noch nicht auf dem Server' : 'Arbeitskopie lokal gespeichert – bereit für Offlinearbeit'}</p>
      {vault.work.phase === 'confirmed' && vault.work.receipt?.followUp && <p>Die Ordnernachführung wird getrennt ausgeführt. <a href={`/faelle/${vault.work.caseId}/vorgaenge/${vault.work.receipt.mutationId}`} target="_blank" rel="noreferrer">Folgeauftrag am Server prüfen</a></p>}
      <label htmlFor="offline-note">Offline-Notiz</label><textarea id="offline-note" rows={8} maxLength={8000} value={note} disabled={busy || vault.work.phase === 'sending'} onChange={e => { setNote(e.target.value); setMessage(''); }} />
      <p>Ausgangsversion: {vault.work.baseRevision} · lokale Fassung: {vault.envelope.generation}</p>
      <div className="actions"><button disabled={busy || !unsaved || vault.work.phase === 'sending'} onClick={() => void run(save)}>Verschlüsselt auf diesem Gerät speichern</button>
        <button disabled={busy || unsaved || !pending} onClick={() => void run(async () => { requireValue(vault); await synchronize(vault, adopt); })}>Jetzt an den Server übertragen</button>
        <button disabled={busy} onClick={() => void run(exportRecovery)}>Verschlüsselte Rettungsdatei herunterladen</button>
        <button disabled={busy || unsaved} onClick={lock}>Arbeitskopie sperren</button></div>
      <ReturnFile onBusy={setBusy} vault={vault} disabled={busy||unsaved} adopt={adopt}/><details><summary>Gespeicherte Ausgangsnotiz zum Vergleichen</summary><pre>{vault.work.baseNote}</pre></details>
      <p><a href={`/faelle/${vault.work.caseId}/gesundheit`} target="_blank" rel="noreferrer">Aktuellen Serverstand in neuem Tab öffnen</a></p>
    </>}
  </section></main></>;
}
document.getElementById('startup-notice')?.remove();
createRoot(document.getElementById('offline-root')!).render(location.hash === '#dokumentation' ? <DocumentationOffline /> : <App />);
