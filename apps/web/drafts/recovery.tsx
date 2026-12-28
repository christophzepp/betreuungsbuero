import { useState } from 'react';
import { maxEnvelopeBytes } from '@betreuungsbuero/offline/crypto';
import type { DraftController, DraftWork } from '@betreuungsbuero/offline/draft-controller';
export function RecoveryControls<W extends DraftWork>({ controller, run }: { controller: DraftController<W>; run: (action: () => Promise<void>) => void }) {
  const [password, setPassword] = useState(''), [approved, setApproved] = useState(false), [file, setFile] = useState<File | null>(null);
  const c = controller;
  const protect = !approved || !password || c.busy || !!c.recovery.vault;
  const consumePassword = () => { const value = password; setPassword(''); return value; };
  return <details><summary>Verschlüsselte Entwurfssicherung und Rettung</summary>
    <p>Die Passphrase wird nicht gespeichert. Ohne sie lässt sich eine Kopie nicht wiederherstellen. Browserdaten können gelöscht werden; eine Rettungsdatei separat aufbewahren.</p>
    <label htmlFor="draft-passphrase">Entwurfs-Passphrase (mindestens 12 Zeichen)</label><input id="draft-passphrase" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
    <label className="choice"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} /> Dieses Gerät ist für meine vertraulichen Entwürfe freigegeben.</label>
    {!c.session.draftRecoveryAllowed && <p>Das Büro hat lokale Entwurfskopien nicht freigegeben. Sie können eine verschlüsselte Rettungsdatei exportieren.</p>}
    <p><button type="button" disabled={protect || !c.session.draftRecoveryAllowed} onClick={() => run(async () => c.protect(consumePassword()))}>Lokale Sicherung aktivieren</button>{' '}
      <button type="button" disabled={protect || !c.session.draftRecoveryAllowed} onClick={() => run(async () => c.restore(consumePassword()))}>Lokalen Entwurf entsperren</button></p>
    <label htmlFor="draft-import">Verschlüsselte Rettungsdatei</label><input id="draft-import" type="file" accept=".json,application/json" onChange={e => setFile(e.target.files?.[0] ?? null)} />
    <p><button type="button" disabled={protect || !file || !c.session.draftRecoveryAllowed} onClick={() => run(async () => {
      if (file!.size > maxEnvelopeBytes) throw new Error('Diese Rettungsdatei ist zu groß.');
      await c.restore(consumePassword(), JSON.parse(await file!.text()));
    })}>Rettungsdatei importieren</button>{' '}
      <button type="button" disabled={c.busy || (!c.recovery.vault && !password)} onClick={() => run(async () => {
        const envelope = await c.recovery.export(structuredClone(c.work), consumePassword());
        const url = URL.createObjectURL(new Blob([JSON.stringify(envelope)], { type: 'application/json' })), link = document.createElement('a');
        link.href = url; link.download = 'verschluesselter-formularentwurf.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 30000);
      })}>Rettungsdatei herunterladen</button></p>
    {c.recovery.enabled && <p><button type="button" disabled={c.busy || c.saving} onClick={() => run(async () => { await c.persist(); })}>Lokale Sicherung erneut versuchen</button></p>}
  </details>;
}
