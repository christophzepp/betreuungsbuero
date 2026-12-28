import {VaultRecovery} from '@betreuungsbuero/offline/vault-recovery';
import {draftSession} from '@betreuungsbuero/offline/draft-transport';
import {maxEnvelopeBytes} from '@betreuungsbuero/offline/vault-crypto';
import {parseAnnotationDraft,type AnnotationDraft,type AnnotationTarget} from './file-annotation-draft.ts';
type Hooks={read:()=>AnnotationDraft|null;restore:(d:AnnotationDraft)=>void;pristine:()=>boolean;busy:()=>boolean;lock:(v:boolean)=>void};
export function annotationRecovery(area:HTMLElement,target:AnnotationTarget,hooks:Hooks){
 const panel=area.querySelector<HTMLElement>('[data-mark-recovery]')!,message=panel.querySelector<HTMLElement>('[role=status]')!,password=panel.querySelector<HTMLInputElement>('input[type=password]')!,approved=panel.querySelector<HTMLInputElement>('input[type=checkbox]')!,file=panel.querySelector<HTMLInputElement>('input[type=file]')!;
 const session={actor:area.dataset.actor!,installationId:area.dataset.installation!,csrf:'',draftRecoveryAllowed:false};
 const recovery=new VaultRecovery(location.origin,session,target,undefined,parseAnnotationDraft);
 let rescued:AnnotationDraft|null=null,working=false,timer:ReturnType<typeof setTimeout>|undefined,queue=Promise.resolve(true);
 const read=()=>hooks.read()??rescued;
 const say=(s:string)=>{message.textContent=s;};
 function controls(){for(const b of panel.querySelectorAll<HTMLButtonElement>('button')){b.disabled=working||hooks.busy();if(['protect','restore','import'].includes(b.dataset.recovery!))b.disabled||=!!recovery.vault;if(b.dataset.recovery==='protect')b.disabled||=!hooks.read();}}
 async function flush(){clearTimeout(timer);if(!recovery.enabled)return true;const snapshot=read();if(!snapshot)return false;say('Lokale Markierung wird verschlüsselt gesichert.');queue=queue.catch(()=>false).then(async()=>{try{await recovery.save(snapshot);const current=read();if(JSON.stringify(current)===recovery.saved){say('Markierung verschlüsselt auf diesem Gerät bestätigt. Noch keine Serverbestätigung.'+(recovery.retained?'':' Browserdaten können gelöscht werden; Rettungsdatei separat aufbewahren.'));return true;}return false;}catch(e){say('Lokale Sicherung nicht bestätigt: '+(e as Error).message+' Eingaben bleiben geöffnet; Rettungsdatei herunterladen.');return false;}});return queue;}
 function changed(){if(recovery.enabled){clearTimeout(timer);say('Markierung geändert; lokale Sicherung noch nicht bestätigt.');timer=setTimeout(()=>void flush(),200);}controls();}
 async function authorize(){
   const fresh=await draftSession();if(fresh.actor!==session.actor||fresh.installationId!==session.installationId)throw Error('Zugang oder Büro gewechselt. Markierung bleibt erhalten.');Object.assign(session,fresh);
 }
 async function run(action:string){if(working||hooks.busy())return;working=true;hooks.lock(true);controls();const secret=password.value;password.value='';try{
  if(action==='protect'){
   if(!approved.checked)throw Error('Dieses Gerät zuerst ausdrücklich für vertrauliche Markierungen freigeben.');
   await authorize();
   const work=read();if(!work)throw Error('Keine bearbeitbare Markierung geöffnet.');await recovery.create(work,secret);await flush();
  }else if(action==='restore'||action==='import'){
   if(!hooks.pristine())throw Error('Eigene Eingaben sind geöffnet. Diese zuerst übertragen oder als Rettungsdatei sichern.');
   const before=JSON.stringify(read());let imported:unknown;
   if(action==='import'){const f=file.files?.[0];if(!f||f.size>maxEnvelopeBytes)throw Error('Passende Rettungsdatei auswählen (höchstens 4 MiB).');imported=JSON.parse(await f.text());if(!imported||typeof imported!=='object'||Array.isArray(imported))throw Error('Ungültige Rettungsdatei.');await authorize();}
   // Existing work remains rescuable after the device policy changes; no server mutation or retargeting occurs.
   const work=await recovery.restore(secret,imported,()=>hooks.pristine()&&JSON.stringify(read())===before);rescued=work;hooks.restore(work);if(imported&&!await flush())return;
   say(hooks.read()?'Markierung entsperrt. Dateiversion, Seite und Serverstand vor dem Speichern prüfen.':'Markierung entsperrt. Diese Version ist schreibgeschützt; die verschlüsselte Rettungsdatei kann heruntergeladen werden.');
  }else if(action==='export'){
   const work=read();if(!work)throw Error('Zuerst eine Markierung entsperren.');await queue;const envelope=await recovery.export(work,secret),url=URL.createObjectURL(new Blob([JSON.stringify(envelope)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='markierung-'+target.versionId+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);say('Verschlüsselte Rettungsdatei zum Herunterladen bereit. Passphrase getrennt aufbewahren.');
  }else if(action==='retry')await flush();
 }catch(e){say((e as Error).message);}finally{working=false;hooks.lock(false);controls();}}
 panel.querySelectorAll<HTMLButtonElement>('button').forEach(b=>{b.onclick=()=>void run(b.dataset.recovery!);});
 void recovery.exists().then(exists=>{if(exists&&!message.textContent&&!working)say('Eine verschlüsselte Markierung für diese Dateiversion ist vorhanden. Zuerst entsperren; sie wird nicht überschrieben.');}).catch(()=>say('Lokale Sicherung derzeit nicht lesbar. Verschlüsselter Rettungsexport bleibt möglich.'));
 controls();return {changed,flush};
}
