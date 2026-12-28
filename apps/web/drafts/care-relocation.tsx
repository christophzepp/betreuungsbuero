import {useState} from 'react';
import {careSection,type CarePage} from '@betreuungsbuero/contracts/care';
import type {CareDraft} from '@betreuungsbuero/offline/care-draft';
import type {DraftController} from '@betreuungsbuero/offline/draft-controller';
import {positionalCareDraft,relocationList,relocationCandidate,confirmCareRelocation,type CareCandidate} from '@betreuungsbuero/offline/care-draft-relocation';
export function CareDraftRelocation({controller:c,run}:{controller:DraftController<CareDraft>;run:(f:()=>Promise<void>)=>void}){
 const [list,setList]=useState<CarePage>(),[selected,setSelected]=useState<CareCandidate>(),[loading,setLoading]=useState(false),[confirmed,setConfirmed]=useState(false);
 if(c.outcome!=='conflict'||!positionalCareDraft(c.work))return null;
 const load=(cursor='0')=>run(async()=>{setLoading(true);setSelected(undefined);setConfirmed(false);try{setList(await relocationList(c,cursor));}finally{setLoading(false);}});
 const select=(entry:string)=>run(async()=>{setLoading(true);setSelected(undefined);setConfirmed(false);try{setSelected(await relocationCandidate(c,entry));}finally{setLoading(false);}});
 return <details><summary>Alten Entwurf nach Vergleich manuell zuordnen</summary>
  <p>Die damalige Listenposition ist nicht mehr eindeutig. Wählen Sie den ursprünglichen Eintrag bewusst aus und vergleichen Sie die Angaben. Ohne Ihre Bestätigung wird nichts zugeordnet oder gespeichert.</p>
  <button type="button" disabled={c.busy||loading} onClick={()=>load()}>Aktuelle Einträge zur Zuordnung laden</button>
  {list&&<><ul>{list.items.map(item=><li key={item.entry}><button type="button" disabled={c.busy||loading} onClick={()=>select(item.entry)}>Vergleichen: {item.label}</button></li>)}</ul>
   {!list.total&&<p>Keine Einträge vorhanden. Die Rettungsdatei bleibt verfügbar.</p>}
   {list.next&&<button type="button" disabled={c.busy||loading} onClick={()=>load(list.next!)}>Weitere Einträge zur Zuordnung</button>}</>}
  {selected&&<section aria-label="Zuordnungsvergleich"><h3>Ausgewählter Serverstand · Revision {selected.revision}</h3>
   {careSection(c.work.target.section).fields.filter(f=>c.work.base[f.key]||c.work.values[f.key]||selected.values[f.key]).map(f=><div key={f.key}><h4>{f.label}</h4><p>Ursprüngliche Basis</p><pre>{c.work.base[f.key]}</pre><p>Eigener Entwurf</p><pre>{c.work.values[f.key]}</pre><p>Ausgewählter Eintrag</p><pre>{selected.values[f.key]}</pre></div>)}
   <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Ich habe verglichen: Das ist der ursprüngliche Eintrag dieses Entwurfs.</label>
   <button type="button" disabled={c.busy||loading||!confirmed} onClick={()=>run(()=>confirmCareRelocation(c,selected))}>Zuordnung übernehmen, noch nicht speichern</button>
   <p>Nur selbst geänderte Felder werden übernommen. Ein erneutes Speichern sendet einen neuen Auftrag; der abgewiesene Auftrag bleibt im Entwurfsverlauf.</p>
  </section>}
 </details>;
}
