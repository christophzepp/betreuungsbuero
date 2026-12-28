import {parsePortableSettings,portableSettingsChoices,portableLogoBytes} from '@betreuungsbuero/contracts/portable-settings';
import {effectiveTheme,defaultTheme,type Theme} from '@betreuungsbuero/contracts/settings';
export function settingsImport(){
 const input=document.getElementById('settings-file') as HTMLInputElement,info=document.getElementById('settings-status')!,values=document.getElementById('settings-values')!,clear=document.getElementById('settings-clear') as HTMLButtonElement;
 let logoURL='',timer:ReturnType<typeof setInterval>|undefined;
 function reset(){if(timer)clearInterval(timer);timer=undefined;if(logoURL)URL.revokeObjectURL(logoURL);logoURL='';values.replaceChildren();delete document.documentElement.dataset.theme;clear.disabled=true;}
 input.addEventListener('change',()=>{const file=input.files?.[0];input.value='';if(!file)return;input.disabled=true;clear.disabled=true;
  void (async()=>{let preparedURL='';try{
   if(file.size>2*1024*1024)throw new Error('Die Einstellungsdatei ist zu groß.');const settings=parsePortableSettings(JSON.parse(await file.text()));
   const fragment=document.createDocumentFragment(),logo=settings.values.logo as {mime:string;sha256:string;data:string}|null|undefined;
   if(logo){const bytes=portableLogoBytes(logo);const sha=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');if(sha!==logo.sha256)throw new Error('Die Logoprüfsumme stimmt nicht.');
    preparedURL=URL.createObjectURL(new Blob([bytes],{type:logo.mime}));const img=document.createElement('img');img.src=preparedURL;img.alt='Ausgewähltes Bürologo';await img.decode();if(img.naturalWidth<1||img.naturalHeight<1||img.naturalWidth>4096||img.naturalHeight>4096)throw new Error('Die Logogröße ist nicht freigegeben.');img.className='settings-logo';fragment.append(img);
   }
   for(const field of settings.fields){const label=document.createElement('dt'),value=document.createElement('dd');label.textContent=portableSettingsChoices.find(([key])=>key===field)![1];const item=settings.values[field];value.textContent=field==='logo'?(logo?'Bild geprüft': 'Kein Logo'):field==='theme.preference'?({dark:'Dunkel',light:'Hell',system:'Geräteeinstellung'}[String(item)]??String(item)):typeof item==='boolean'?(item?'Ja':'Nein'):String(item);fragment.append(label,value);}
   const selected=settings.fields,theme:Theme={...defaultTheme};for(const key of ['preference','scheduleEnabled','lightFrom','darkFrom'] as const)if(selected.includes('theme.'+key))Object.assign(theme,{[key]:settings.values['theme.'+key]});
   // Time-based switching only runs when all four choices and the zone were
   // explicitly supplied. A partial export must not silently inherit a schedule.
   const schedule=selected.includes('timeZone')&&['preference','scheduleEnabled','lightFrom','darkFrom'].every(key=>selected.includes('theme.'+key));if(!schedule)theme.scheduleEnabled=false;
   reset();logoURL=preparedURL;preparedURL='';values.append(fragment);clear.disabled=false;
   if(selected.includes('theme.preference')){const apply=()=>{document.documentElement.dataset.theme=effectiveTheme(theme,String(settings.values.timeZone??'UTC'));};apply();if(theme.scheduleEnabled)timer=setInterval(apply,60000);}
   info.textContent=settings.fields.length?`${settings.fields.length} ausdrücklich gewählte Felder geöffnet. Büro-/Briefkopfangaben stehen zur Ansicht bereit; das Farbschema ist angewendet, soweit ausgewählt. Eine Zeitsteuerung benötigt sämtliche Darstellungsfelder und die Zeitzone. Keine Servervorgabe geändert.`:'Blanko-Datei geprüft. Keine Einstellungen übernommen.';
  }catch(error){if(preparedURL)URL.revokeObjectURL(preparedURL);info.textContent=error instanceof Error?error.message:'Einstellungsdatei nicht bestätigt. Vorherige Auswahl bleibt erhalten.';}finally{input.disabled=false;clear.disabled=values.childNodes.length===0;}})();
 });
 clear.addEventListener('click',()=>{reset();info.textContent='Einstellungen geleert. Blankes Programm.';});
}
