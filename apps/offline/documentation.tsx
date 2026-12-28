import {ReturnFile} from './return-file.tsx';
import {offlineLease,requireOfflineEdit,leaseCurrent} from '@betreuungsbuero/offline/policy';
import { MutationTransferError } from '@betreuungsbuero/offline/mutation-client';
import { useEffect, useState } from 'react';
import { maxEnvelopeBytes, createVault, openVault, revise, type Vault } from '@betreuungsbuero/offline/crypto';
import { readVault, commitVault } from '@betreuungsbuero/offline/store';
import { OfflineError, requireValue } from '@betreuungsbuero/offline/model';
import { onlineSession } from '@betreuungsbuero/offline/session';
import { prepareShell } from '@betreuungsbuero/offline/shell';
import { documentInitial, documentDraft, documentServer, parseDocumentWork, storeDocument, syncDocument, type DocumentWork } from '@betreuungsbuero/offline/documentation';
import { targetOptions, topicOptions, type DocumentationFields, type DocumentationView } from '@betreuungsbuero/contracts/documentation';
const caseId = '11111111-1111-4111-8111-111111111111', entryId = '33333333-3333-4333-8333-333333333333';
export function DocumentationOffline() {
  const [vault, setVault] = useState<Vault<DocumentWork> | null>(null), [fields, setFields] = useState<DocumentationFields | null>(null);
  const [password, setPassword] = useState(''), [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [server, setServer] = useState<DocumentationView | null>(null), [merged, setMerged] = useState('');
  const unsaved = !!vault && JSON.stringify(fields) !== JSON.stringify(vault.work.fields);
  const mergeDirty = !!server && merged !== vault?.work.fields.freeDetail;
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (unsaved || mergeDirty || busy) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', guard); return () => removeEventListener('beforeunload', guard);
  }, [unsaved, mergeDirty, busy]);
  function adopt(v: Vault<DocumentWork>) { setVault(v); setFields(v.work.fields); setServer(null); }
  async function run(action: () => Promise<void>) {
    if (busy) return; setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { setError(e instanceof OfflineError || e instanceof MutationTransferError ? e.message + (e instanceof MutationTransferError && e.retryAfterMs ? ` Bitte mindestens ${Math.ceil(e.retryAfterMs / 1000)} Sekunden warten.` : '') : 'Aktion nicht bestätigt. Die Arbeitskopie und sichtbare Eingabe bleiben erhalten.'); }
    finally { setBusy(false); setPassword(''); }
  }
  async function prepare() {
    requireValue(!(await readVault()), 'Eine Arbeitskopie ist vorhanden. Bitte zuerst entsperren; sie wird nicht überschrieben.');
    const session = await onlineSession(), response = await fetch(`/api/v2/cases/${caseId}/documentation/${entryId}`, { cache: 'no-store' });
    requireValue(response.status === 200, 'Dokumentation nicht freigegeben.');
    const work = documentInitial(await response.json());
    requireValue(work.caseId === caseId && work.entryId === entryId, 'Die Serverantwort gehört zu einem anderen Eintrag. Es wurde keine Arbeitskopie angelegt.');
    const persistent = await prepareShell();
    const v = await createVault(work, { origin: location.origin, installationId: session.installationId, actor: session.actor,...offlineLease(session), deviceId: crypto.randomUUID(), mode: 'poc' }, password, parseDocumentWork);
    await commitVault(v.envelope, null); adopt(v); setMessage(persistent ? 'Programm und Arbeitskopie geprüft.' : 'Speicherpersistenz nicht zugesagt. Bitte zusätzlich eine verschlüsselte Sicherung erstellen.');
  }
  async function rescue() {
    requireValue(vault && fields);
    const copy = mergeDirty && server ? await revise(vault, documentDraft(vault.work, { ...fields, freeDetail: merged }, server), parseDocumentWork) : unsaved ? await revise(vault, documentDraft(vault.work, fields), parseDocumentWork) : vault;
    const url = URL.createObjectURL(new Blob([JSON.stringify(copy.envelope)], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = 'dokumentation.bbdata'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    setMessage('Verschlüsselte Arbeitskopie zum Download angeboten. Speicherung auf getrenntem Speicher bitte prüfen.');
  }
  const locked = busy || ['sending', 'conflict'].includes(vault?.work.phase ?? '');
  function options(kind: 'topicCodes' | 'reportTargets', known: readonly (readonly [string, string])[]) {
    if (!fields) return null;
    const choices = [...known, ...fields[kind].filter(id => !known.some(([key]) => key === id)).map(id => [id, `Bisherige Zuordnung: ${id}`] as const)];
    return choices.map(([id, label]) => <label className="choice" key={id}><input type="checkbox" checked={fields[kind].includes(id)} disabled={locked}
      onChange={e => setFields({ ...fields, [kind]: e.target.checked ? [...fields[kind], id] : fields[kind].filter(x => x !== id) })} />{label}</label>);
  }
  return <main><section><h1>Dokumentation im Außendienst</h1><p><a href="/aussendienst/app.html" download="app.html">Portables Programm herunterladen</a></p><p>Verschlüsselte Arbeitskopie ohne App-Installation. Passphrase und getrennte Sicherung aufbewahren. Browserdaten können gelöscht werden.</p>
    {vault?.envelope.scope.lease&&<p>Offlinefrist: {vault.envelope.scope.lease[0]} · {leaseCurrent(vault.envelope.scope)?'freigegeben':'abgelaufen; Übertragung und Rettung bleiben verfügbar'}</p>}{error && <aside role="alert">{error}</aside>}{message && <p>{message}</p>}
    {!vault ? <><label>Offline-Passphrase<input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button disabled={busy || !password} onClick={() => void run(prepare)}>Dokumentation vorbereiten</button>
      <button disabled={busy || !password} onClick={() => void run(async () => { adopt(await openVault(await readVault(), password, location.origin, parseDocumentWork)); })}>Dokumentation entsperren</button>
      <label>Dokumentationssicherung öffnen<input type="file" accept=".bbdata" disabled={busy || !password} onChange={e => { const file = e.target.files?.[0]; if (!file) return;
        void run(async () => { requireValue(file.size <= maxEnvelopeBytes && !(await readVault()), 'Vorhandene Kopien werden nicht ersetzt.');
          const copy = await openVault(JSON.parse(await file.text()), password, location.origin, parseDocumentWork); await prepareShell(); await commitVault(copy.envelope, null); adopt(copy); }); e.target.value = ''; }} /></label>
    </> : fields && <>
      <p role="status">{unsaved ? 'Ungesicherte Eingabe' : vault.work.phase === 'confirmed' ? 'Auf dem Server bestätigt' : vault.work.phase === 'conflict' ? 'Konflikt – eigener Entwurf bleibt erhalten' : vault.work.phase === 'sending' ? 'Serverergebnis noch zu klären' : 'Arbeitskopie lokal gespeichert'}</p>
      {vault.work.phase === 'confirmed' && vault.work.receipt?.followUp && <p>Die Ordnernachführung wird getrennt ausgeführt. <a href={`/faelle/${vault.work.caseId}/vorgaenge/${vault.work.receipt.mutationId}?entry=${vault.work.entryId}`} target="_blank" rel="noreferrer">Folgeauftrag am Server prüfen</a></p>}
      <fieldset disabled={locked}><label>Offline-Vorgangstext<textarea value={fields.freeDetail} maxLength={8000} onChange={e => setFields({ ...fields, freeDetail: e.target.value })} /></label>
        <label>Offline-interne Notiz<textarea value={fields.note} maxLength={8000} onChange={e => setFields({ ...fields, note: e.target.value })} /></label>
        <label className="choice"><input type="checkbox" checked={fields.reportRelevant} onChange={e => setFields({ ...fields, reportRelevant: e.target.checked })} />In Berichten verwenden</label>
        {options('topicCodes', topicOptions)}{options('reportTargets', targetOptions)}</fieldset>
      <button disabled={locked || !unsaved} onClick={() => void run(async () => {requireOfflineEdit(vault.envelope.scope);adopt(await storeDocument(vault, documentDraft(vault.work, fields)));})}>Dokumentation verschlüsselt speichern</button>
      <button disabled={busy || unsaved || !['pending', 'sending'].includes(vault.work.phase)} onClick={() => void run(async () => { await syncDocument(vault, adopt); })}>Dokumentation übertragen</button>
      <button disabled={busy} onClick={() => void run(rescue)}>Dokumentationssicherung herunterladen</button>
      <button disabled={busy || unsaved || mergeDirty} onClick={() => { setVault(null); setFields(null); }}>Dokumentation sperren</button>
      {vault.work.phase === 'conflict' && <aside><h2>Konflikt abgleichen</h2><p>Basistext:</p><pre>{vault.work.baseFields.freeDetail}</pre>
        <button disabled={busy} onClick={() => void run(async () => { const current = await documentServer(vault); setServer(current.view); if (!server) setMerged(vault.work.fields.freeDetail); })}>Serverstand zum Abgleich laden</button>
        {server && <><p>Serverstand, Revision {server.revision}:</p><pre>{JSON.stringify(server.fields, null, 2)}</pre><label>Abgeglichener Vorgangstext<textarea value={merged} onChange={e => setMerged(e.target.value)} maxLength={8000} /></label>
          <p>Interne Notiz und Zuordnungen bleiben wie in Ihrer Arbeitskopie. Der ursprüngliche Auftrag bleibt verschlüsselt im Konfliktverlauf erhalten.</p>
          <button disabled={busy} onClick={() => void run(async () => adopt(await storeDocument(vault, documentDraft(vault.work, { ...fields, freeDetail: merged }, server))))}>Abgleich auf neuer Basis speichern</button></>}
      </aside>}
      <ReturnFile onBusy={setBusy} vault={vault} disabled={busy||unsaved||mergeDirty} adopt={adopt}/><p>Aufbewahrte Konfliktentwürfe: {vault.work.history.length}. <a href={`/faelle/${caseId}/auszuege`} target="_blank" rel="noreferrer">Bestätigte Dokumentation als PDF ausgeben</a></p>
    </>}<p><a href="/aussendienst/">Zum Gesundheitsnotiz-Versuch</a> · <a href="/" target="_blank" rel="noreferrer">Testanmeldung</a></p>
  </section></main>;
}
