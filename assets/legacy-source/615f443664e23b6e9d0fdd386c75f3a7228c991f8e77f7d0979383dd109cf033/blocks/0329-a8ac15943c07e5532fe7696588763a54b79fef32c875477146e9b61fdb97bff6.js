
(function(){
'use strict';
/* Plan Abschnitt AV, Phase 5: Praezedenzlogik der Lokal-Modus-Vorgaben (window.__localDefaults,
   beim Lokal-Login vom Server mitgeliefert - siehe onLoggedIn/routes/auth.js):
   (1) EIGENER Nutzer-Wert gilt NUR, wenn der Nutzer das zugehoerige Veraendern-Recht hat
       (Zugangsdaten/API-Keys: canManageCredentials; Karten: canManageMapSettings;
       Buerostammdaten: canManageOfficeProfile; Admins immer) UND bereits eigene Werte existieren -
       diese leben wie bisher in state.ui/bueroLocal und werden ueber die Zugangsdaten-Sicherung
       mitgesichert/wieder eingeladen (keine neue Persistenz).
   (2) Sonst gilt die Admin-Vorgabe (wird beim Login in die lokalen Strukturen uebernommen).
   (3) Ohne Vorgabe bleibt alles beim heutigen Verhalten (freie Nutzer-Eingabe).
   Nutzer OHNE Veraendern-Recht bekommen bei existierender Vorgabe zusaetzlich einen Schreibschutz:
   Speichern in den betroffenen Dialogen wird blockiert (Toast) + Hinweis-Banner/deaktivierte
   Felder im Dialog. Der Schreibschutz ist eine reine UX-Absicherung im eigenen Browser - im
   Lokal-Modus gibt es prinzipbedingt keine serverseitige Durchsetzung (alle Daten liegen lokal). */
function mayManage(right){
  const u=window.__currentUser;
  return !!(u&&(u.isAdmin||u[right]));
}
function applyLocalDefaults(){
  if(window.__appMode==='online')return;
  const d=window.__localDefaults;
  if(!d||typeof d!=='object')return;
  window.__adminLockedAreas={};
  let stateChanged=false,bueroChanged=false;
  const mayCred=mayManage('canManageCredentials');
  if(d.ai&&typeof ensureAIConfig==='function'){
    const c=ensureAIConfig();
    for(const p of AI_PROVIDERS){
      const dv=d.ai[p];
      if(!dv)continue;
      const own=c[p]||{};
      const ownHasKey=!!(own.apiKey&&String(own.apiKey).trim());
      // Vorgabe anwenden, wenn der Nutzer nicht ueberschreiben darf ODER (noch) keinen eigenen
      // Key hat - ein berechtigter Nutzer MIT eigenem Key behaelt seinen Wert (Praezedenz 1).
      if(!mayCred||!ownHasKey){
        c[p]={...own,apiKey:dv.apiKey||'',model:dv.model||own.model||'',endpoint:dv.endpoint||own.endpoint||''};
        // models-Liste auf das vorgegebene Modell setzen, damit aiProviderKeyConfigured() (verlangt
        // Modell + geprueften Status) die Vorgabe als einsatzbereit erkennt, ohne dass der (ggf.
        // schreibgeschuetzte) Nutzer selbst "Verbindung pruefen" ausfuehren muss.
        if(dv.model){c[p].models=[dv.model];if(c.status)c.status[p]='verified'}
        /* Ohne festes Modell, aber MIT Freigabeliste: dieselbe Logik wie oben - sonst muesste der
           (ggf. schreibgeschuetzte) Nutzer erst selbst "Verbindung testen", bevor die
           Buerofreigabe ueberhaupt waehlbar waere. */
        else if(Array.isArray(dv.allowedModels)&&dv.allowedModels.length){
          c[p].models=dv.allowedModels.slice();if(c.status)c.status[p]='verified';
        }
        stateChanged=true;
      }
    }
    if(!mayCred)window.__adminLockedAreas.ai=true;
  }
  if(d.send&&typeof getExportGlobal==='function'){
    const g=getExportGlobal();
    const FIELD_MAP={simplefax:['simpleFaxUsername','simpleFaxPassword','simpleFaxLoginUrl','simpleFaxInboxUrl','simpleFaxComposeUrl'],ebo:['eboUsername','eboPassword','eboLoginUrl','eboInboxUrl',null]};
    for(const s of ['simplefax','ebo']){
      const dv=d.send[s];
      if(!dv)continue;
      const [uK,pK,lK,iK,cK]=FIELD_MAP[s];
      const ownHas=!!(g[uK]||g[pK]);
      if(!mayCred||!ownHas){
        g[uK]=dv.username||'';g[pK]=dv.password||'';g[lK]=dv.loginUrl||g[lK]||'';g[iK]=dv.inboxUrl||g[iK]||'';
        if(cK)g[cK]=dv.composeUrl||g[cK]||'';
        stateChanged=true;
      }
    }
    if(!mayCred)window.__adminLockedAreas.send=true;
  }
  if(d.maps&&window.bueroLocal){
    const mayMaps=mayManage('canManageMapSettings');
    const ms=window.bueroLocal.mapSettings||{};
    const ownHas=!!(ms.googleMapsApiKey||ms.hereApiKey||(ms.activeProvider&&ms.activeProvider!=='osm'));
    if(!mayMaps||!ownHas){
      window.bueroLocal.mapSettings={...ms,activeProvider:d.maps.activeProvider||'osm',googleMapsApiKey:d.maps.googleMapsApiKey||'',hereApiKey:d.maps.hereApiKey||''};
      bueroChanged=true;
    }
    if(!mayMaps)window.__adminLockedAreas.maps=true;
  }
  if(d.office&&window.bueroLocal){
    const mayOffice=mayManage('canManageOfficeProfile');
    const op=window.bueroLocal.officeProfile||{};
    // Eigene Werte umfassen neben dem Profil auch bereits gepflegte Banken/Mitarbeitende - sonst
    // wuerde eine reine Profil-Vorgabe die selbst gepflegten Listen eines berechtigten Nutzers
    // faelschlich als "keine eigenen Werte" einstufen und ueberschreiben.
    const ownHas=!!(op.companyName
      ||(window.bueroLocal.officeBankAccounts||[]).length
      ||(window.bueroLocal.officeEmployees||[]).length);
    if(!mayOffice||!ownHas){
      // banks/employees sind Teil des Vorgaben-Blobs, leben lokal aber in eigenen Listen
      // (bueroLocal.officeBankAccounts/officeEmployees) - daher vor dem Profil-Merge abtrennen.
      const {banks,employees,...profileFields}=d.office;
      window.bueroLocal.officeProfile={...op,...profileFields};
      const withId=x=>({id:(typeof window.newBueroLocalId==='function'?window.newBueroLocalId():'ld-'+Math.random().toString(36).slice(2)),...x});
      if(Array.isArray(banks))window.bueroLocal.officeBankAccounts=banks.map(withId);
      if(Array.isArray(employees))window.bueroLocal.officeEmployees=employees.map(withId);
      bueroChanged=true;
    }
    if(!mayOffice)window.__adminLockedAreas.office=true;
  }
  try{if(stateChanged&&typeof saveState==='function')saveState()}catch(_e){}
  try{if(bueroChanged&&typeof window.saveBueroLocal==='function')window.saveBueroLocal()}catch(_e){}
  try{if(typeof updateAIMenuUI==='function')updateAIMenuUI()}catch(_e){}
  try{if(typeof window.updateServiceAccountsIndicator==='function')window.updateServiceAccountsIndicator()}catch(_e){}
  try{if(window.__mapSettings&&typeof window.__mapSettings.refreshCache==='function')window.__mapSettings.refreshCache()}catch(_e){}
  try{if(window.__officeProfile&&typeof window.__officeProfile.refreshCache==='function')window.__officeProfile.refreshCache()}catch(_e){}
}
window.__applyLocalDefaults=applyLocalDefaults;
window.addEventListener('appLoginReady',(e)=>{
  if(e.detail&&e.detail.mode==='online')return;
  // setTimeout(0): NACH den appLoginReady-Listenern von buero-local-mode-script-v1 & Co. laufen,
  // damit window.bueroLocal bereits aus localStorage geladen ist (Listener feuern in
  // Registrierungsreihenfolge, dieser Block steht weiter unten - der Timeout ist ein zusaetzliches
  // Sicherheitsnetz gegen kuenftige Umsortierungen).
  setTimeout(applyLocalDefaults,0);
});

/* Schreibschutz fuer gesperrte Bereiche (Vorgabe vorhanden + kein Veraendern-Recht). */
/* Frueher eine Konstante mit fest eingebautem "Admin-Panel → Nutzer & Rechte". Das ist erstens
   modusabhaengig und stand zweitens schon beim Parsen fest, als der Modus noch gar nicht bekannt
   war - jetzt zur Laufzeit gebildet (30.08.2026). */
function LOCK_HINT(){
  var o=(typeof window.__rechteVergabeOrt==='function')?window.__rechteVergabeOrt():'';
  return 'Diese Zugangsdaten werden zentral vom Admin vorgegeben. Eigene Werte erfordern das Recht „Zugangsdaten/API-Keys verändern“'+(o?' ('+o+')':'')+'.';
}
const prevSaveAISettings=window.saveAISettings;
if(typeof prevSaveAISettings==='function'){
  window.saveAISettings=function(silent){
    if(window.__adminLockedAreas&&window.__adminLockedAreas.ai){if(!silent)toast(LOCK_HINT());return silent?ensureAIConfig():null}
    return prevSaveAISettings.apply(this,arguments);
  };
  try{saveAISettings=window.saveAISettings}catch(_e){}
}
const prevSaveGlobalServiceSettings=window.saveGlobalServiceSettings;
if(typeof prevSaveGlobalServiceSettings==='function'){
  window.saveGlobalServiceSettings=function(){
    if(window.__adminLockedAreas&&window.__adminLockedAreas.send){toast(LOCK_HINT());return}
    return prevSaveGlobalServiceSettings.apply(this,arguments);
  };
  try{saveGlobalServiceSettings=window.saveGlobalServiceSettings}catch(_e){}
}
function injectLockBanner(area){
  const body=document.getElementById('modalBody');
  if(!body||!(window.__adminLockedAreas&&window.__adminLockedAreas[area]))return;
  /* Der Banner gehoert in den ALTEN Einzeldialog und deaktiviert ALLE Felder in #modalBody -
     im Einstellungsmenue laege damit das ganze Menue lahm. Heute unerreichbar, weil
     applyLocalDefaults() online sofort aussteigt und __adminLockedAreas leer bleibt; die
     Kopplung ist aber zu fein, um sie unausgesprochen zu lassen. */
  if(body.querySelector('.set-app'))return;
  if(body.querySelector('[data-admin-lock-banner]'))return;
  const div=document.createElement('div');
  div.dataset.adminLockBanner='1';
  div.className='status-line warn';
  div.style.marginBottom='10px';
  div.textContent=LOCK_HINT();
  body.prepend(div);
  body.querySelectorAll('input,select,textarea').forEach(el=>{el.disabled=true});
}
const prevShowGlobalServiceSettings=window.showGlobalServiceSettings;
if(typeof prevShowGlobalServiceSettings==='function'){
  window.showGlobalServiceSettings=function(){
    const r=prevShowGlobalServiceSettings.apply(this,arguments);
    injectLockBanner('send');
    return r;
  };
  try{showGlobalServiceSettings=window.showGlobalServiceSettings}catch(_e){}
}
const prevShowAISettings=window.showAISettings;
if(typeof prevShowAISettings==='function'){
  window.showAISettings=function(){
    const r=prevShowAISettings.apply(this,arguments);
    injectLockBanner('ai');
    return r;
  };
  try{showAISettings=window.showAISettings}catch(_e){}
}
})();
