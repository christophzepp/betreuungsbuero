import {useState} from 'react';
import {openPortable,requirePortableReturn,returnChanges,type PortableWork} from '@betreuungsbuero/offline/portable';
import {maxEnvelopeBytes,type Vault} from '@betreuungsbuero/offline/crypto';
import {commitVault} from '@betreuungsbuero/offline/store';
import {OfflineError,requireValue} from '@betreuungsbuero/offline/model';
export function ReturnFile<T extends PortableWork>({vault,disabled,adopt,onBusy}:{vault:Vault<T>;disabled:boolean;adopt:(value:Vault<T>)=>void;onBusy:(value:boolean)=>void}) {
  const [password,setPassword]=useState(''),[candidate,setCandidate]=useState<Vault<PortableWork>|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function read(file:File) {
    if(busy||disabled)return;setBusy(true);onBusy(true);setCandidate(null);setMessage('');
    try{requireValue(file.size<=maxEnvelopeBytes,'Die Datei ist zu groß.');const next=await openPortable(await file.text(),password);requirePortableReturn(vault,next);setCandidate(next);}
    catch(error){setMessage(error instanceof OfflineError?error.message:'Die Datei konnte nicht geprüft werden. Die Ausgangskopie bleibt erhalten.');}
    finally{setPassword('');setBusy(false);onBusy(false);}
  }
  async function accept(){
    if(!candidate||busy||disabled)return;setBusy(true);onBusy(true);
    try{requirePortableReturn(vault,candidate);await commitVault(candidate.envelope,vault.envelope,true);adopt(candidate as Vault<T>);setCandidate(null);setMessage('Rückdatei lokal übernommen; vorherige verschlüsselte Kopie aufbewahrt. Noch keine Serverübertragung.');}
    catch(error){setMessage(error instanceof OfflineError?error.message:'Übernahme nicht bestätigt. Keine Kopie wurde absichtlich gelöscht.');}
    finally{setBusy(false);onBusy(false);}
  }
  const changes=candidate?returnChanges(candidate.work):[];
  return <details><summary>Portable Rückdatei prüfen und übernehmen</summary><p>Nur zur geöffneten Ausgangskopie passende Änderungen werden angeboten. Ungesicherte lokale Eingaben und offene Übertragungen zuerst klären. Bei Übernahme bleibt die vorherige verschlüsselte Kopie zusätzlich im Browserspeicher erhalten; die ursprüngliche Datei weiterhin aufbewahren.</p>
    <label>Passphrase der Rückdatei<input type="password" autoComplete="off" minLength={12} maxLength={256} value={password} disabled={disabled||busy} onChange={e=>setPassword(e.target.value)}/></label>
    <label>Portable Rückdatei<input type="file" accept=".bbdata" disabled={disabled||busy||!password} onChange={e=>{const file=e.target.files?.[0];if(file)void read(file);e.target.value='';}}/></label>
    {message&&<p>{message}</p>}{candidate&&<><h3>Vorschau der Rückdatei</h3><p>Fall {candidate.work.caseId} · Ausgangsversion {candidate.work.baseRevision} · Dateifassung {candidate.envelope.generation}</p>
      {changes.length===0&&<p>Die Fassung enthält keine inhaltlichen Änderungen.</p>}
      {changes.map(({label,before,after})=><div key={label}><h4>{label}</h4>
        <p>Ausgangskopie</p><pre>{before||'Keine Angabe'}</pre>
        <p>Rückdatei</p><pre>{after||'Keine Angabe'}</pre>
      </div>)}
      <button disabled={disabled||busy} onClick={()=>void accept()}>Geprüfte Rückdatei lokal übernehmen</button><button disabled={busy} onClick={()=>setCandidate(null)}>Auswahl verwerfen</button></>}
  </details>;
}
