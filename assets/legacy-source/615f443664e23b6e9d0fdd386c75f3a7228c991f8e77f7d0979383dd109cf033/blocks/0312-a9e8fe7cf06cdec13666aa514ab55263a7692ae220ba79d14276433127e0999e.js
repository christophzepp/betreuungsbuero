
(function(){
'use strict';
/* Nutzerwunsch Runde G: "Zugangsdaten (JSON)" als eigener Sicherungspunkt im Sicherungsmenue mit
   derselben Rot/Gruen/Neutral-Logik wie die uebrigen Sicherungspunkte (Vorbild: addressbookSetButtonState/
   addressbookUpdateSyncIndicators, Zeile ~10809), Import ueber die Startseite (analog "Datensicherung"),
   und Einbindung in den lokalen Schliessen-Schutzmechanismus (window.v15772ClosingStatus-Kette).
   Zusaetzlich bekommt "Büroverwaltung (Excel)" (nur LOKAL-Modus) dieselbe Indikator-Integration - der
   Online-Modus hat dafuer bereits ein eigenes, unabhaengiges System (updateBuerverwaltungIndicator,
   Zeile ~29863), das hier bewusst unangetastet bleibt. */

function stableHashCredV1(data){
  const json=JSON.stringify(data);
  let h=0;
  for(let i=0;i<json.length;i++)h=(h*31+json.charCodeAt(i))|0;
  return String(h);
}

// ===== Zugangsdaten (JSON) =====
function credentialsHasAny(){
  try{
    const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
    // Nicht aiProviderCredentialPresentRaw() verwenden: Ollama hat immer einen vorausgefuellten
    // Standard-Endpunkt (http://localhost:11434), der als "vorhanden" durchginge, obwohl der Nutzer
    // ihn nie angefasst hat - das haette den Indikator dauerhaft rot gefaerbt. aiProviderKeyConfigured()
    // verlangt zusaetzlich einen bereits geprueften Status UND ein ausgewaehltes Modell, ist also ein
    // verlaesslicheres Signal fuer "wirklich konfiguriert".
    const anyAi=!!(c&&AI_PROVIDERS.some(p=>typeof aiProviderKeyConfigured==='function'&&aiProviderKeyConfigured(p)));
    const g=(typeof getExportGlobal==='function')?getExportGlobal():{};
    const anySend=!!(g.simpleFaxUsername||g.simpleFaxPassword||g.eboUsername||g.eboPassword);
    const map=(window.bueroLocal&&window.bueroLocal.mapSettings)||{};
    const anyMap=!!(map.googleMapsApiKey||map.hereApiKey);
    return anyAi||anySend||anyMap;
  }catch(_e){return false}
}
// Baut die Zugangsdaten-Struktur IMMER (auch wenn leer) - fuer den einzelnen Download bleibt der
// null-Fall ueber credentialsJsonPayload() erhalten (der Button meldet dann "nichts gespeichert").
function buildCredentialsPayload(){
  const aiCfg=(typeof configuredAIConfigForEmbedding==='function')?configuredAIConfigForEmbedding():{};
  const g=(typeof getExportGlobal==='function')?getExportGlobal():{};
  const map=(window.bueroLocal&&window.bueroLocal.mapSettings)?window.bueroLocal.mapSettings:{activeProvider:'osm',googleMapsApiKey:'',hereApiKey:''};
  return {
    ai:aiCfg,
    simpleFax:{username:g.simpleFaxUsername||'',password:g.simpleFaxPassword||'',loginUrl:g.simpleFaxLoginUrl||'',inboxUrl:g.simpleFaxInboxUrl||'',composeUrl:g.simpleFaxComposeUrl||''},
    ebo:{username:g.eboUsername||'',password:g.eboPassword||'',loginUrl:g.eboLoginUrl||'',inboxUrl:g.eboInboxUrl||''},
    map:{activeProvider:map.activeProvider||'osm',googleMapsApiKey:map.googleMapsApiKey||'',hereApiKey:map.hereApiKey||''}
  };
}
function credentialsJsonPayload(){
  if(!credentialsHasAny())return null;
  return buildCredentialsPayload();
}
window.__credentialsJsonPayload=credentialsJsonPayload;
// Nutzerwunsch "immer alles runterladen, auch wenn leer": die Gesamtsicherung nutzt diese Fassung,
// die auch bei fehlenden Zugangsdaten eine (leere) Struktur liefert.
window.__credentialsJsonPayloadAlways=buildCredentialsPayload;

const CREDENTIALS_JSON_HASH_KEY='betreuungsbuero.credentialsJsonHash.v1';
function updateCredentialsSyncIndicators(){
  // Nutzerwunsch: leer = grün (nichts zu sichern = sicher), nicht neutral. Nur bei vorhandenen,
  // aber nicht gesicherten Zugangsdaten rot.
  const stateName=(!credentialsHasAny()||window.credentialsIsCurrent())?'green':'red';
  document.querySelectorAll('[data-credentials-json-sync]').forEach(b=>credentialsSetButtonState(b,stateName,'Zugangsdaten (JSON)'));
}
window.updateCredentialsSyncIndicators=updateCredentialsSyncIndicators;
window.__markCredentialsSynced=function(){
  const payload=credentialsJsonPayload();
  if(!payload)return;
  try{localStorage.setItem(CREDENTIALS_JSON_HASH_KEY,stableHashCredV1(payload))}catch(_e){}
  updateCredentialsSyncIndicators();
};
window.credentialsIsCurrent=function(){
  if(!credentialsHasAny())return true;
  try{return localStorage.getItem(CREDENTIALS_JSON_HASH_KEY)===stableHashCredV1(credentialsJsonPayload())}catch(_e){return false}
};

/* Nutzerwunsch 2026-07-21: die Zugangsdaten-JSON soll NEBEN den persoenlichen KI-Schluesseln
   (die stecken bereits via configuredAIConfigForEmbedding in payload.ai) auch die SERVERSEITIGEN
   Standard-Schluessel enthalten (office_ai_config). Die stehen im Online-Modus NICHT im Client-
   State - sie leben nur in der Sitzung (__officeCredentials) und muessen server-autoritativ
   nachgezogen werden. Dieselbe Mechanik nutzt die Admin-Gesamtsicherung bereits; hier als
   wiederverwendbare Fassung, damit beide Wege identische Daten liefern.
   Gate: /api/admin/* ist Admin-only - ohne Recht antwortet der Server 403 und der Abschnitt
   bleibt einfach leer (kein Fehler, kein Abbruch). Das Ergebnis wird unter `aiOffice` abgelegt,
   damit die persoenlichen Werte in `ai` NICHT ueberschrieben werden. */
window.__credentialsAddOfficeAiKeys=async function(payload){
  try{
    if(!payload||window.__appMode!=='online')return payload;
    const lr=await fetch('/api/admin/ai-config',{credentials:'same-origin'});
    if(!lr.ok)return payload;                       /* 403 = kein Admin -> still auslassen */
    const ld=await lr.json(),provs=(ld&&ld.providers)||[];
    const office={};
    for(const p of provs){
      if(!p||!p.provider)continue;
      let apiKey='';
      try{
        const rr=await fetch(`/api/admin/ai-config/${encodeURIComponent(p.provider)}/reveal`,{credentials:'same-origin'});
        if(rr.ok){const rd=await rr.json();apiKey=(rd&&rd.apiKey)||'';}
      }catch(_e){}
      if(apiKey||p.model||p.endpoint){
        office[p.provider]={...(apiKey?{apiKey}:{}),...(p.model?{model:p.model}:{}),...(p.endpoint?{endpoint:p.endpoint}:{})};
      }
    }
    if(Object.keys(office).length)payload.aiOffice=office;
  }catch(_e){}
  return payload;
};
window.downloadCredentialsJSON=async function(){
  const payload=credentialsJsonPayload();
  if(!payload){toast('Es sind aktuell keine Zugangsdaten gespeichert.');return}
  await window.__credentialsAddOfficeAiKeys(payload);
  downloadText(`Zugangsdaten_${yymmdd()}.json`,JSON.stringify(payload,null,2),'application/json');
  window.__markCredentialsSynced();
  const mitBuero=payload.aiOffice&&Object.keys(payload.aiOffice).length;
  toast('Zugangsdaten (JSON) wurden heruntergeladen'+(mitBuero?' – inklusive der büroweiten KI-Schlüssel.':'.'));
};

window.importCredentialsJSON=async function(file){
  try{
    const text=await file.text();
    const data=JSON.parse(text);
    if(data.ai&&typeof data.ai==='object'&&typeof ensureAIConfig==='function'){
      const c=ensureAIConfig();
      AI_PROVIDERS.forEach(p=>{
        if(data.ai[p]&&typeof data.ai[p]==='object')c[p]={...c[p],...data.ai[p]};
      });
      if(data.ai.status)c.status={...c.status,...data.ai.status};
    }
    state.ui.exportGlobal=state.ui.exportGlobal||{};
    if(data.simpleFax){
      state.ui.exportGlobal.simpleFaxUsername=data.simpleFax.username||'';
      state.ui.exportGlobal.simpleFaxPassword=data.simpleFax.password||'';
      state.ui.exportGlobal.simpleFaxLoginUrl=data.simpleFax.loginUrl||'';
      state.ui.exportGlobal.simpleFaxInboxUrl=data.simpleFax.inboxUrl||'';
      state.ui.exportGlobal.simpleFaxComposeUrl=data.simpleFax.composeUrl||'';
    }
    if(data.ebo){
      state.ui.exportGlobal.eboUsername=data.ebo.username||'';
      state.ui.exportGlobal.eboPassword=data.ebo.password||'';
      state.ui.exportGlobal.eboLoginUrl=data.ebo.loginUrl||'';
      state.ui.exportGlobal.eboInboxUrl=data.ebo.inboxUrl||'';
    }
    if(data.map&&window.bueroLocal){
      window.bueroLocal.mapSettings={...window.bueroLocal.mapSettings,...data.map};
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
    }
    saveState();
    // Multi-User (Nutzerwunsch): eigene Zugangsdaten-Übersteuerungen wiederherstellen (nur online,
    // Server prüft die Berechtigung je Bereich; ohne Recht wird der PUT still mit 403 abgelehnt).
    if(data.userOverrides&&typeof data.userOverrides==='object'&&window.__appMode==='online'){
      for(const area of ['ai','send','mail','maps']){
        const val=data.userOverrides[area];if(!val||typeof val!=='object')continue;
        try{await fetch('/api/my-settings/'+area,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:val})});}catch(_e){}
      }
    }
    /* Gegenstueck zum Export (__credentialsAddOfficeAiKeys): die buerowieten Standard-Schluessel
       zurueckschreiben. Nur Admin - ohne Recht antwortet /api/admin/* mit 403 und der Abschnitt
       wird still uebersprungen. Bewusst NUR bei vorhandenem apiKey, damit ein Import ohne
       Schluessel nicht einen funktionierenden Server-Eintrag leert. */
    if(data.aiOffice&&typeof data.aiOffice==='object'&&window.__appMode==='online'){
      for(const prov of Object.keys(data.aiOffice)){
        const cfg=data.aiOffice[prov];
        if(!cfg||typeof cfg!=='object'||!cfg.apiKey)continue;
        try{
          await fetch('/api/admin/ai-config/'+encodeURIComponent(prov),{method:'PUT',credentials:'same-origin',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({apiKey:cfg.apiKey,model:cfg.model||'',endpoint:cfg.endpoint||''})});
        }catch(_e){}
      }
    }
    window.__startWizardDone=window.__startWizardDone||{};
    window.__startWizardDone.credentials=true;
    window.__markCredentialsSynced();
    if(typeof window.updateStartImportRowState==='function')window.updateStartImportRowState();
    toast('Zugangsdaten wurden importiert.');
  }catch(e){console.error(e);toast('Zugangsdaten-Import fehlgeschlagen: '+(e.message||e))}
};

function credentialsSetButtonState(button,stateName,label){
  if(!button)return;
  button.classList.remove('sync-status-red','sync-status-green','sync-status-neutral');
  button.classList.add('sync-status-'+stateName);
  const mark=stateName==='red'?'!':stateName==='green'?'✓':'•';
  button.innerHTML=`<span>${label}</span><span class="sync-mark">${mark}</span>`;
}

function installCredentialsJsonButton(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const body=box.querySelector('.backup-status-body');
    if(!body)return;
    let b=body.querySelector('[data-credentials-json-sync]');
    if(!b){
      b=document.createElement('button');
      b.type='button';b.dataset.credentialsJsonSync='1';b.onclick=()=>window.downloadCredentialsJSON();
    }
    // "unter Büroverwaltung" einsortieren - lokal hinter dem Büroverwaltung-Excel-Button, online
    // (kein lokaler Büroverwaltung-Button vorhanden) hinter dem letzten der beiden dortigen
    // Büroverwaltung-Sync-Buttons, sonst ans Ende des Sicherungsmenüs.
    const anchor=body.querySelector('[data-buero-local-export]')||body.querySelector('[data-buerverwaltung-ods-sync]')||body.querySelector('[data-buerverwaltung-excel-sync]');
    if(anchor)anchor.insertAdjacentElement('afterend',b);
    else if(!b.isConnected)body.appendChild(b);
  });
  updateCredentialsSyncIndicators();
}
window.addEventListener('appLoginReady',()=>{installCredentialsJsonButton()});

const credentialsFileStartInput=document.getElementById('credentialsFileStart');
if(credentialsFileStartInput){
  credentialsFileStartInput.addEventListener('change',e=>{
    const file=e.target.files&&e.target.files[0];
    if(file)window.importCredentialsJSON(file);
    e.target.value='';
  });
}

// ===== Büroverwaltung (Excel) - LOKAL-Modus Indikator (Online-Modus hat sein eigenes System) =====
const BUERO_LOCAL_EXCEL_HASH_KEY='betreuungsbuero.bueroLocalExcelHash.v1';
function bueroLocalHashPayload(){
  if(!window.bueroLocal)return null;
  const {mapSettings,...rest}=window.bueroLocal;
  return rest;
}
function bueroLocalHasAny(){
  if(!window.bueroLocal)return false;
  const d=window.bueroLocal;
  return !!((d.financeEntries&&d.financeEntries.length)||(d.invoiceEntries&&d.invoiceEntries.length)||(d.mileageVehicles&&d.mileageVehicles.length)||(d.mileageTrips&&d.mileageTrips.length)||(d.buOverviewEntries&&d.buOverviewEntries.length)||(d.officeProfile&&d.officeProfile.companyName)||(d.officeBankAccounts&&d.officeBankAccounts.length)||(d.officeEmployees&&d.officeEmployees.length));
}
window.bueroLocalIsCurrent=function(){
  if(!bueroLocalHasAny())return true;
  try{return localStorage.getItem(BUERO_LOCAL_EXCEL_HASH_KEY)===stableHashCredV1(bueroLocalHashPayload())}catch(_e){return false}
};
window.__markBueroLocalSynced=function(){
  if(!bueroLocalHasAny())return;
  try{localStorage.setItem(BUERO_LOCAL_EXCEL_HASH_KEY,stableHashCredV1(bueroLocalHashPayload()))}catch(_e){}
  bueroLocalUpdateSyncIndicators();
};
function bueroLocalUpdateSyncIndicators(){
  if(!window.isBueroLocalMode||!window.isBueroLocalMode())return;
  const stateName=!bueroLocalHasAny()?'neutral':(window.bueroLocalIsCurrent()?'green':'red');
  document.querySelectorAll('[data-buero-local-export]').forEach(b=>credentialsSetButtonState(b,stateName,'Büroorganisation (Excel)'));
}
window.bueroLocalUpdateSyncIndicators=bueroLocalUpdateSyncIndicators;

const oldBueroLocalExportDownloadV1=window.__bueroLocalExportDownload;
if(typeof oldBueroLocalExportDownloadV1==='function'){
  window.__bueroLocalExportDownload=async function(){
    const r=await oldBueroLocalExportDownloadV1.apply(this,arguments);
    window.__markBueroLocalSynced();
    return r;
  };
}

const oldSaveStateCredV1=window.saveState;
if(typeof oldSaveStateCredV1==='function'){
  window.saveState=function(){const r=oldSaveStateCredV1.apply(this,arguments);queueMicrotask(updateCredentialsSyncIndicators);return r};
  try{saveState=window.saveState}catch(_e){}
}
const oldSaveBueroLocalCredV1=window.saveBueroLocal;
if(typeof oldSaveBueroLocalCredV1==='function'){
  window.saveBueroLocal=function(){const r=oldSaveBueroLocalCredV1.apply(this,arguments);queueMicrotask(updateCredentialsSyncIndicators);queueMicrotask(bueroLocalUpdateSyncIndicators);return r};
}
})();
