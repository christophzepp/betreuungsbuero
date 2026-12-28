import {useEffect,useRef,useState,type ReactNode} from 'react';
import {DraftController,type DraftWork,type DraftOperations,type WorkPorts,type DraftPorts} from '@betreuungsbuero/offline/draft-controller';
import type {FormDraft} from '@betreuungsbuero/offline/draft-state';
import {DraftRecovery} from '@betreuungsbuero/offline/draft-recovery';
import {draftSession} from '@betreuungsbuero/offline/draft-transport';
import {RecoveryControls} from './recovery.tsx';
type Operate=(action:()=>Promise<void>)=>void;
export function DraftWorkbench<W extends DraftWork>(p:{
 formId:string;identity:{actor:string|null;installationId:string};target:W['target'];
 initial:(values:W['values'])=>W;parse:(value:unknown)=>W;state:DraftOperations<W>;ports:WorkPorts<W>;
 read:(form:HTMLFormElement)=>W['values'];show:(form:HTMLFormElement,values:W['values'])=>void;
 onStart?:()=>void;care?:boolean;savedUrl?:(work:W)=>string;
 compare?:(c:DraftController<W>)=>ReactNode;extra?:(c:DraftController<W>,run:Operate)=>ReactNode;
}){
 const [ready,setReady]=useState(false),[,redraw]=useState(0),[error,setError]=useState(''),[starting,setStarting]=useState(false),[stored,setStored]=useState(false);
 const ref=useRef<DraftController<W>|null>(null),live=useRef(false),cleanup=useRef(()=>{}),form=()=>document.getElementById(p.formId) as HTMLFormElement;
 useEffect(()=>{live.current=true;setReady(true);return()=>{live.current=false;cleanup.current();ref.current?.dispose();};},[]);
 const run:Operate=action=>{setError('');void action().catch(e=>{if(live.current)setError(e instanceof Error?e.message:'Entwurf konnte nicht bearbeitet werden.');});};
 const operate:Operate=action=>run(async()=>{await action();if(live.current&&ref.current)p.show(form(),ref.current.work.values);});
 async function start(){setStarting(true);try{
  const session=await draftSession();if(!live.current)return;
  if(session.actor!==p.identity.actor||session.installationId!==p.identity.installationId)throw Error('Zugang oder Büro hat seit dem Laden gewechselt. Die sichtbaren Eingaben bleiben erhalten; bitte zuerst wieder mit dem ursprünglichen Zugang anmelden.');
  const f=form(),recovery=new DraftRecovery<W>(location.origin,session,p.target,undefined,p.parse);
  const c=new DraftController(p.initial(p.read(f)),session,recovery,()=>{if(!live.current)return;f.dataset.draftDirty=String(!c.clean);window.dispatchEvent(new Event('bb:draft-state'));redraw(v=>v+1);},p.ports as W extends FormDraft?DraftPorts:WorkPorts<W>,p.state);
  const capture=()=>{try{c.edit(p.read(f));}catch(e){setError((e as Error).message);}};
  const submit=(event:SubmitEvent)=>{event.preventDefault();capture();if(['remove','copy','import','need','prefill','link'].includes((event.submitter as HTMLButtonElement|null)?.value??'')){setError('Bitte den Entwurf zuerst speichern oder sichern und den bestätigten Eintrag erneut öffnen, bevor Sie diese Fachaktion ausführen.');return;}operate(async()=>{await c.save();});};
  p.onStart?.();f.dataset.draftControlled='true';f.addEventListener('input',capture);f.addEventListener('change',capture);f.addEventListener('submit',submit);
  cleanup.current=()=>{f.removeEventListener('input',capture);f.removeEventListener('change',capture);f.removeEventListener('submit',submit);};ref.current=c;c.notify();
  if(session.draftRecoveryAllowed)try{if(live.current)setStored(await recovery.exists());}catch{if(live.current)setError('Lokaler Speicher nicht verfügbar. Eine verschlüsselte Rettungsdatei ist weiterhin möglich.');}
 }finally{if(live.current)setStarting(false);}}
 const c=ref.current;
 if(!c)return <aside className="draft-tools" aria-label="Formularentwurf"><p>Der Entwurfsmodus bewahrt Eingaben getrennt vom bestätigten Auftrag. Mit aktivierter verschlüsselter Sicherung können Sie sie nach einem Browserneustart wiederherstellen.</p>{ready&&<button type="button" disabled={starting} onClick={()=>run(start)}>Entwurfsmodus starten</button>}{error&&<p role="alert">{error}</p>}</aside>;
 const pending=p.state.unsettled(c.work);
 return <aside className="draft-tools" aria-label="Formularentwurf">
  {stored&&!c.recovery.vault&&<p>Eine verschlüsselte Kopie dieses Formulars ist vorhanden. Sie wird erst nach Eingabe der Passphrase wiederhergestellt und nicht automatisch überschrieben.</p>}
  <p role="status" aria-label="Entwurfsstatus">{c.busy?'Vorgang wird geprüft. ':''}{c.work.receipt?`${p.care?'Gesendete Angaben auf':'Auf'} dem Server bestätigt · Revision ${c.work.receipt.revision}. `:`Geladener Serverstand · Revision ${c.work.revision}. `}
   {pending?'Eigene Eingaben oder ein offener Auftrag sind noch nicht bestätigt. ':'Keine offenen Eingaben. Der sichtbare Entwurf entspricht dem bestätigten Stand. '}
   {c.local?'Aktueller Entwurf verschlüsselt auf diesem Gerät gespeichert. ':'Aktueller Entwurf nicht lokal gesichert. '}{c.recovery.enabled&&!c.recovery.retained?'Der Browser hat dauerhafte Aufbewahrung nicht zugesichert. Rettungsdatei empfohlen.':''}</p>
  {c.work.pending&&<p>Offener Vorgang: {c.work.pending.id}. Bei Wiederholung wird zuerst seine Quittung geprüft.</p>}
  {(error||c.error||c.localError)&&<p role="alert">{[error,c.error,c.localError].filter(Boolean).join(' ')}</p>}
  {c.outcome==='authenticate'&&<p><a href="/" target="_blank" rel="noreferrer">Erneut anmelden</a>, dann denselben Auftrag prüfen.</p>}
  {c.work.receipt&&p.savedUrl&&<p><a href={p.savedUrl(c.work)} target="_blank" rel="noreferrer">Bestätigten Eintrag mit allen Vorbelegungen öffnen</a></p>}
  {c.conflict&&<details open><summary>Basis, eigenen Entwurf und Serverstand vergleichen</summary>{p.compare?p.compare(c):<><h3>Basis · Revision {c.work.revision}</h3><pre>{JSON.stringify(c.work.base,null,2)}</pre><h3>Eigener Entwurf</h3><pre>{JSON.stringify(c.work.values,null,2)}</pre><h3>Serverstand · Revision {c.conflict.revision}</h3><pre>{JSON.stringify(c.conflict.values,null,2)}</pre></>}
   <button type="button" disabled={c.busy} onClick={()=>operate(()=>c.rebase())}>Eigenen Entwurf auf diesen Serverstand aufsetzen</button><p>Erst erneutes Speichern überträgt die verglichenen Eingaben. Der abgewiesene Auftrag bleibt im Entwurfsverlauf.</p></details>}
  {p.care&&c.outcome==='conflict'&&!c.conflict&&<p>Der bisherige Listeneintrag kann nicht sicher zugeordnet werden. Entwurf als Rettungsdatei sichern und den Bereich erneut öffnen; ein nachgerückter Eintrag wird nicht überschrieben.</p>}
  <p><button type="button" disabled={c.busy||!pending} onClick={()=>operate(async()=>{await c.save();})}>Speichern / offenen Auftrag prüfen</button>{' '}
   {!p.care&&<button type="button" disabled={c.busy} onClick={()=>operate(async()=>{if(pending)await c.save();else await c.persist();if(live.current&&c.clean&&c.work.revision>0){p.show(form(),c.work.values);window.location.assign(`/faelle/${p.target.caseId}/uebersicht`);}else if(live.current)setError('Noch offene Eingaben: Das Formular bleibt geöffnet.');})}>Speichern und zur Fallübersicht</button>}</p>
  {p.extra?.(c,operate)}<RecoveryControls controller={c} run={operate}/>
 </aside>;
}
