import {createAudio,appendAudio,finishAudio,recoverAudio,readAudio,removeAudio,type AudioWork} from '@betreuungsbuero/offline/audio-vault';
import {draftSlot} from '@betreuungsbuero/offline/draft-store';
import type {Vault} from '@betreuungsbuero/offline/vault-crypto';
import {offlineLease} from '@betreuungsbuero/offline/policy';
// No speech service is contacted. The recorded File uses the normal, receipt-checked upload.
const host=document.querySelector<HTMLElement>('#voice-recorder'),upload=document.querySelector<HTMLElement>('#file-upload');
if(host&&upload){
 const panel=host,area=upload,input=area.querySelector<HTMLInputElement>('input[type=file]')!,send=area.querySelector<HTMLButtonElement>('button')!;
 const start=panel.querySelector<HTMLButtonElement>('[data-record]')!,stop=panel.querySelector<HTMLButtonElement>('[data-stop]')!,discard=panel.querySelector<HTMLButtonElement>('[data-discard]')!,save=panel.querySelector<HTMLAnchorElement>('[data-save]')!,player=panel.querySelector<HTMLAudioElement>('audio')!,status=panel.querySelector<HTMLElement>('[role=status]')!;
 const protect=panel.querySelector<HTMLInputElement>('[data-protect]')!,password=panel.querySelector<HTMLInputElement>('[data-password]')!,restore=panel.querySelector<HTMLButtonElement>('[data-restore]')!,localStatus=panel.querySelector<HTMLElement>('[data-local-status]')!;
 const target=JSON.stringify([area.dataset.scope,area.dataset.id]),address=draftSlot(['audio-v1',location.origin,area.dataset.installation,area.dataset.actor,target]);
 let vault:Vault<AudioWork>|undefined,queue=Promise.resolve(),localError=false,finishing=false;
 async function session(){const r=await fetch('/api/v2/offline-session',{cache:'no-store'});if(!r.ok)throw Error('Für die lokale Sicherung bitte erneut anmelden.');const s=await r.json();if(s.actor!==area.dataset.actor||s.installationId!==area.dataset.installation||s.draftRecoveryAllowed!==true)throw Error('Lokale Aufnahmesicherung ist für diesen Zugang und dieses Gerät nicht freigegeben.');return s;}
 panel.hidden=false;let recorder:MediaRecorder|undefined,stream:MediaStream|undefined,chunks:Blob[]=[],url='',size=0,timer:ReturnType<typeof setInterval>|undefined,epoch=0,opening=false,recorded:File|undefined,ended='',started=0;
 const pause=document.createElement('button');pause.type='button';pause.hidden=true;stop.before(pause);
 pause.onclick=()=>{
  if(!recorder||recorder.state==='inactive')return;
  const resume=recorder.state==='paused';
  try{
   if(resume)recorder.resume();else recorder.pause();
   pause.textContent=resume?'Aufnahme pausieren':'Aufnahme fortsetzen';
   status.textContent=resume?'Aufnahme läuft.':'Pause · Mikrofon bleibt geöffnet. Die Zeitbegrenzung läuft weiter.';
  }catch{status.textContent='Pause nicht möglich. Aufnahme prüfen.';}
 };
 const tracks=()=>{stream?.getTracks().forEach(t=>t.stop());stream=undefined;};
 function finishTimer(){pause.hidden=true;clearInterval(timer);timer=undefined;}
 function release(){epoch++;finishTimer();if(recorder){recorder.ondataavailable=null;recorder.onstop=null;recorder.onerror=null;if(recorder.state!=='inactive')recorder.stop();recorder=undefined;}tracks();opening=false;chunks=[];size=0;}
 function ready(){stop.disabled=true;start.disabled=!!recorded;discard.disabled=!recorded;input.disabled=false;send.disabled=false;area.dataset.recording='';protect.disabled=false;restore.disabled=!!recorded;}
 function bindUpload(){if(vault&&recorded)area.dataset.audioUpload=JSON.stringify({versionId:vault.envelope.vaultId,baseVersionId:vault.work.baseVersionId,name:recorded.name,bytes:recorded.size,lastModified:recorded.lastModified});else delete area.dataset.audioUpload;}
 function offer(file:File){
  recorded=file;bindUpload();if(url)URL.revokeObjectURL(url);
  url=URL.createObjectURL(file);player.src=url;player.hidden=false;save.href=url;save.download=file.name;save.hidden=false;
  try{const selection=new DataTransfer();selection.items.add(file);input.files=selection.files;return '';}
  catch{return ' Aufnahme auf dem Gerät sichern und anschließend als Datei auswählen.';}
 }
 function isRecordingFile(file:File|undefined){return !!file&&!!recorded&&file.name===recorded.name&&file.size===recorded.size&&file.lastModified===recorded.lastModified;}
 async function reset(){await queue;if(vault){await removeAudio(await address,vault.envelope);vault=undefined;}release();if(url)URL.revokeObjectURL(url);url='';player.removeAttribute('src');player.hidden=true;save.hidden=true;if(isRecordingFile(input.files?.[0]))input.value='';recorded=undefined;bindUpload();ready();localStatus.textContent='';status.textContent='Aufnahme verworfen. Das Mikrofon ist ausgeschaltet.';}
 function stopRecording(){if(recorder&&recorder.state!=='inactive'){pause.hidden=true;stop.disabled=true;recorder.stop();}else if(opening){release();ready();status.textContent='Mikrofonanfrage abgebrochen. Eine später erteilte Freigabe startet keine Aufnahme.';}}
 start.onclick=()=>void(async()=>{
  if(opening||recorder||recorded||send.disabled||finishing)return;
  if(input.files?.length){status.textContent='Bereits ausgewählte Datei zuerst übertragen oder die Dateiauswahl leeren.';return;}
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){status.textContent='Dieser Browser unterstützt hier keine Mikrofonaufnahme. Eine vorhandene Audiodatei kann weiterhin ausgewählt werden.';return;}
  if(protect.checked&&(password.value.length<12||password.value.length>256)){status.textContent='Für die verschlüsselte Aufnahme eine Passphrase mit 12 bis 256 Zeichen eingeben.';return;}
  const generation=++epoch;opening=true;ended='';localError=false;protect.disabled=true;restore.disabled=true;start.disabled=true;stop.disabled=false;send.disabled=true;input.disabled=true;area.dataset.recording='1';status.textContent='Mikrofonfreigabe abwarten.';
  try{
   let granted:MediaStream;try{granted=await navigator.mediaDevices.getUserMedia({audio:true});}catch{throw Error('Das Mikrofon konnte nicht geöffnet werden. Berechtigung und Mikrofon prüfen; vorhandene Dateien bleiben erhalten.');}if(generation!==epoch){granted.getTracks().forEach(t=>t.stop());return;}stream=granted;
   const mime=['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t));
   const current=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000});const type=current.mimeType||mime||'application/octet-stream',extension=/mp4|m4a/.test(type)?'m4a':/ogg/.test(type)?'ogg':/webm/.test(type)?'webm':'audio';
   const meta={target,baseVersionId:area.dataset.base??'',name:'Sprachmemo-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+extension,type,lastModified:Date.now()};
   if(protect.checked){const s=await session();if(generation!==epoch)return;const created=await createAudio(await address,{origin:location.origin,actor:s.actor,installationId:s.installationId,deviceId:crypto.randomUUID(),mode:'form-draft',...offlineLease(s)},password.value,meta);
    if(generation!==epoch){await removeAudio(await address,created.envelope);return;}vault=created;password.value='';localStatus.textContent='Verschlüsselte lokale Aufnahme vorbereitet. Noch keine Audiodaten bestätigt.';
   }else{vault=undefined;localStatus.textContent='Ohne lokale Sicherung: Bei einem Browserabbruch kann die Aufnahme verloren gehen.';}
   recorder=current;chunks=[];size=0;queue=Promise.resolve();
   current.ondataavailable=e=>{if(generation!==epoch||!e.data.size)return;if(size+e.data.size>20*1024*1024){ended='Die Größenbegrenzung wurde erreicht. Die Teilaufnahme vor dem Übertragen auf Vollständigkeit prüfen.';stopRecording();return;}chunks.push(e.data);size+=e.data.size;
    if(vault)queue=queue.then(async()=>{if(localError)return;try{vault=await appendAudio(await address,vault!,e.data);localStatus.textContent='Verschlüsselt auf diesem Gerät bestätigt: '+vault.work.bytes+' Byte.';}catch(error){localError=true;localStatus.textContent=(error instanceof Error?error.message:'Lokale Sicherung fehlgeschlagen.')+' Aufnahme auf dem Gerät sichern oder übertragen.';ended='Die lokale Sicherung wurde unterbrochen. Vorhandene Aufnahme prüfen.';stopRecording();}});
   };
   current.onerror=()=>{ended='Die Aufnahme wurde unterbrochen. Vorhandene Audiodaten vor dem Übertragen prüfen.';tracks();if(current.state!=='inactive')stopRecording();};
   current.onstop=()=>void(async()=>{
    if(generation!==epoch)return;finishing=true;finishTimer();tracks();opening=false;stop.disabled=true;await queue;
    if(generation!==epoch){finishing=false;return;}
    if(vault&&!localError)try{vault=await finishAudio(await address,vault);}catch(e){localError=true;localStatus.textContent=e instanceof Error?e.message:'Lokale Bestätigung fehlt.';}
    recorder=undefined;finishing=false;
    if(!size){chunks=[];if(vault)try{await removeAudio(await address,vault.envelope);vault=undefined;}catch{}ready();status.textContent='Keine Audiodaten aufgenommen. Bitte Mikrofon und Berechtigung prüfen.';return;}
    const type=current.mimeType||chunks[0].type||'application/octet-stream';
    ended+=offer(new File(chunks,meta.name,{type,lastModified:meta.lastModified}));chunks=[];
    ready();status.textContent=(ended?ended+' ':'')+'Aufnahme bereit; noch nicht auf dem Server gespeichert. Jetzt anhören, auf dem Gerät sichern oder mit „Datei dauerhaft übertragen“ hochladen.';
   })();
   current.start(1000);pause.hidden=typeof current.pause!=='function'||typeof current.resume!=='function';pause.textContent='Aufnahme pausieren';opening=false;started=Date.now();status.textContent='Aufnahme läuft. Mikrofon ist eingeschaltet.';
   timer=setInterval(()=>{const seconds=Math.floor((Date.now()-started)/1000);if(seconds>=1800){ended='Die Höchstdauer von 30 Minuten wurde erreicht.';stopRecording();}else if(current.state==='recording')status.textContent='Aufnahme läuft · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · noch nicht gespeichert.';},1000);
  }catch(e){if(generation!==epoch)return;if(vault&&vault.work.bytes===0)try{await removeAudio(await address,vault.envelope);vault=undefined;}catch{}release();ready();status.textContent=e instanceof Error?e.message:'Aufnahme konnte nicht gestartet werden.';}
 })();
 stop.onclick=stopRecording;discard.onclick=()=>{if(send.disabled||opening||recorder||finishing)return;if(recorded&&confirm('Die noch nicht bestätigte Aufnahme einschließlich ihrer lokalen Sicherung verwerfen?'))void reset().catch(e=>{status.textContent=e.message;});};
 restore.onclick=()=>void(async()=>{if(recorded||recorder||opening||input.files?.length||finishing)return;restore.disabled=true;start.disabled=true;
  try{const s=await session(),permission=await fetch('/api/v2/files?'+new URLSearchParams({scope:area.dataset.scope!,entry:area.dataset.id!}),{cache:'no-store'});if(!permission.ok)throw Error('Aktueller Zugriff auf dieses Dokument fehlt. Die lokale Aufnahme bleibt erhalten.');const r=await recoverAudio(await address,password.value,{origin:location.origin,actor:s.actor,installationId:s.installationId},target);password.value='';vault=r.vault;
   if(!r.file.size){await removeAudio(await address,vault.envelope);vault=undefined;ready();localStatus.textContent='Leere Aufnahmevorbereitung entfernt. Sie können neu aufnehmen.';return;}
   const hint=offer(r.file);
   ready();localStatus.textContent='Verschlüsselte lokale Aufnahme wiederhergestellt.';status.textContent=(vault.work.finished?'Aufnahme wiederhergestellt.':'Unterbrochene Teilaufnahme wiederhergestellt. Vollständigkeit und Abspielbarkeit prüfen.')+' Noch nicht auf dem Server gespeichert.'+hint;
  }catch(e){ready();status.textContent=e instanceof Error?e.message:'Wiederherstellung fehlgeschlagen.';}
 })();
 void address.then(readAudio).then(local=>{if(local)localStatus.textContent='Eine verschlüsselte lokale Aufnahme ist vorhanden. Mit ihrer Passphrase wiederherstellen.';}).catch(()=>{localStatus.textContent='Lokaler Aufnahmespeicher ist nicht erreichbar.';});
 input.addEventListener('change' ,()=>{if(recorded&&!isRecordingFile(input.files?.[0]))status.textContent='Eine andere Datei ist ausgewählt. Die Aufnahme bleibt über „Aufnahme auf Gerät sichern“ verfügbar.';});
 addEventListener('beforeunload',e=>{if(opening||recorder||recorded){e.preventDefault();e.returnValue='';}});
 area.addEventListener('upload-confirmed',event=>{if(isRecordingFile(input.files?.[0])){const cleanup=queue.then(async()=>{if(vault){await removeAudio(await address,vault.envelope);vault=undefined;}recorded=undefined;release();});(event as CustomEvent<{waitUntil:(p:Promise<unknown>)=>void}>).detail?.waitUntil(cleanup);}});
 addEventListener('pagehide',()=>{release();if(url)URL.revokeObjectURL(url);});
}
