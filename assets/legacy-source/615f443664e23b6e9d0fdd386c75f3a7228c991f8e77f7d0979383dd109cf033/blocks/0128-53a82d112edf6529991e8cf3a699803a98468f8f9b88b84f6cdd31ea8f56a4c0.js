
/* Version 1.56.2 – zuverlässiges Löschen und echtes Ersetzen eingelesener Daten */
(function(){
  'use strict';
  if(window.__dataLifecycleRepairV1561)return;
  window.__dataLifecycleRepairV1561=true;

  const APP_STORAGE_KEY_V1561=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
  const ADDRESS_CACHE_KEY_V1561='betreuungsbuero.addressbook.cache.v1';
  const APP_KEY_PATTERN_V1561=/(betreuungsbuero|dokumentenassistent)/i;

  function cloneV1561(value,fallback){
    try{return JSON.parse(JSON.stringify(value))}catch(_e){return fallback}
  }
  function clearFileInputsV1561(){
    ['masterFile','addressFile','bueroFileStart','folderFiles','folderOrZipFiles','projectFileStart','projectFile','credentialsFileStart','calendarTodoFileImport','aiJsonFile','previousReportFile'].forEach(id=>{
      const el=document.getElementById(id);if(el)el.value='';
    });
  }
  function clearAppStorageV1561(){
    try{
      const keys=[];
      for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key)keys.push(key)}
      for(const key of keys){if(key===APP_STORAGE_KEY_V1561||key===ADDRESS_CACHE_KEY_V1561||APP_KEY_PATTERN_V1561.test(key))localStorage.removeItem(key)}
    }catch(error){console.warn('Lokaler Anwendungsspeicher konnte nicht vollständig geleert werden.',error)}
    try{
      const keys=[];
      for(let i=0;i<sessionStorage.length;i++){const key=sessionStorage.key(i);if(key)keys.push(key)}
      for(const key of keys){if(APP_KEY_PATTERN_V1561.test(key))sessionStorage.removeItem(key)}
    }catch(_e){}
  }
  function selectedUiPreferencesV1561(source){
    const out={};
    for(const key of ['aiDirect','navGroups','phase6','addressbookViewV154']){
      if(source&&Object.prototype.hasOwnProperty.call(source,key))out[key]=cloneV1561(source[key],source[key]);
    }
    return out;
  }
  function createFreshStateV1561(){
    const factory=typeof window.newState==='function'?window.newState:(typeof newState==='function'?newState:null);
    if(!factory)throw new Error('Die interne Zustandsverwaltung ist nicht verfügbar.');
    return factory();
  }
  function normalizeFreshStateV1561(){
    if(typeof window.normalizeState==='function')window.normalizeState();
    else if(typeof normalizeState==='function')normalizeState();
    if(typeof window.ensureState==='function')window.ensureState();
    else if(typeof ensureState==='function')ensureState();
  }
  function restoreStateV1561(snapshot,archiveSnapshot){
    state=cloneV1561(snapshot,createFreshStateV1561());
    try{parsedMasterArchive=archiveSnapshot}catch(_e){}
    normalizeFreshStateV1561();
    try{saveState()}catch(_e){}
    try{renderCaseReview()}catch(_e){}
    try{buildStartNav()}catch(_e){}
    try{updateCaseHeader()}catch(_e){}
  }
  function prepareForNewMasterV1561(){
    const previous=state||{};
    const contacts=cloneV1561(previous.caseData?.contacts||[],[]);
    const addressName=String(previous.files?.address||'');
    const ui=selectedUiPreferencesV1561(previous.ui||{});
    const fresh=createFreshStateV1561();
    fresh.caseData=fresh.caseData||{};
    fresh.caseData.contacts=contacts;
    fresh.files=addressName?{address:addressName}:{};
    fresh.ui=ui;
    fresh.ui.caseLoaded=false;
    state=fresh;
    try{parsedMasterArchive=null}catch(_e){}
    try{currentReport='initial'}catch(_e){}
    try{caseChatSession=null}catch(_e){}
    normalizeFreshStateV1561();
  }
  function addressIdentityV1561(){
    const p=state?.caseData?.person||{},c=state?.caseData?.care||{};
    return [p.firstName,p.lastName,p.birthDate,c.fileNumber].map(v=>String(v||'').trim().toLowerCase()).join('|');
  }
  function persistCurrentAddressbookV1561(){
    const contacts=cloneV1561(state?.caseData?.contacts||[],[]);
    try{
      if(!contacts.length){localStorage.removeItem(ADDRESS_CACHE_KEY_V1561);return}
      localStorage.setItem(ADDRESS_CACHE_KEY_V1561,JSON.stringify({
        version:1,caseIdentity:addressIdentityV1561(),sourceName:String(state?.files?.address||''),savedAt:new Date().toISOString(),contacts
      }));
    }catch(error){console.warn('Das neue Adressverzeichnis konnte nicht zwischengespeichert werden.',error)}
  }

  const baseImportMasterV1561=typeof window.importMaster==='function'?window.importMaster:null;
  if(baseImportMasterV1561){
    window.importMaster=async function(file,prebook){
      const snapshot=cloneV1561(state,{}),archiveSnapshot=typeof parsedMasterArchive!=='undefined'?parsedMasterArchive:null;
      try{
        prepareForNewMasterV1561();
        const result=await baseImportMasterV1561.call(this,file,prebook);
        try{state.ui.caseLoaded=true}catch(_e){}
        try{saveState()}catch(_e){}
        try{renderCaseReview()}catch(_e){}
        return result;
      }catch(error){
        restoreStateV1561(snapshot,archiveSnapshot);
        throw error;
      }finally{
        const input=document.getElementById('masterFile');if(input)input.value='';
      }
    };
    try{importMaster=window.importMaster}catch(_e){}
  }

  const baseImportAddressV1561=typeof window.importAddress==='function'?window.importAddress:null;
  if(baseImportAddressV1561){
    window.importAddress=async function(file,prebook){
      const snapshot=cloneV1561(state,{}),oldCache=(()=>{try{return localStorage.getItem(ADDRESS_CACHE_KEY_V1561)}catch(_e){return null}})();
      try{
        try{localStorage.removeItem(ADDRESS_CACHE_KEY_V1561)}catch(_e){}
        const result=await baseImportAddressV1561.call(this,file,prebook);
        persistCurrentAddressbookV1561();
        try{saveState()}catch(_e){}
        try{renderCaseReview()}catch(_e){}
        try{window.phase5UpdateAddressButtons?.()}catch(_e){}
        return result;
      }catch(error){
        restoreStateV1561(snapshot,typeof parsedMasterArchive!=='undefined'?parsedMasterArchive:null);
        try{if(oldCache===null)localStorage.removeItem(ADDRESS_CACHE_KEY_V1561);else localStorage.setItem(ADDRESS_CACHE_KEY_V1561,oldCache)}catch(_e){}
        throw error;
      }finally{
        const input=document.getElementById('addressFile');if(input)input.value='';
      }
    };
    try{importAddress=window.importAddress}catch(_e){}
  }

  function hardDeleteAllV1561(){
    if(!confirm('Möchten Sie wirklich alle lokal gespeicherten Stammdaten, Formulare, Archive, Büroorganisationsdaten (Kalender, Aufgaben, Finanzen, Bürostammdaten u. a.) und Einstellungen löschen?'))return false;
    try{
      state=createFreshStateV1561();
      normalizeFreshStateV1561();
      state.ui=state.ui||{};state.ui.caseLoaded=false;
    }catch(error){console.error('Der interne Zustand konnte nicht vollständig zurückgesetzt werden.',error)}
    try{parsedMasterArchive=null}catch(_e){}
    try{currentReport='initial'}catch(_e){}
    try{caseChatSession=null}catch(_e){}
    clearFileInputsV1561();
    clearAppStorageV1561();
    // Nutzerwunsch Runde 18 (gefundener Bug beim Prüfen): clearAppStorageV1561() räumt zwar bereits
    // per Regex-Muster auch die Büroorganisation-/Kalender-/Aufgaben-localStorage-Schlüssel weg
    // (alle drei enthalten "betreuungsbuero" im Namen), aber der zugehörige IN-MEMORY-Cache
    // window.bueroLocal wurde dabei NIE neu eingelesen - nach dem Löschen zeigte die Anwendung
    // (Büroorganisation-Menü, Prüfhinweise, "Weiter"-Button) weiterhin die alten, längst aus dem
    // Speicher entfernten Werte, bis zum nächsten Neuladen der Seite. Ebenso wurde der neue
    // Reinladeassistent-Zustand (window.__startWizardDone/__startWizardHadCaseAtBoot/
    // __startWizardConfirmed) hier nie zurückgesetzt, wodurch der "Weiter"-Button fälschlich grün/
    // klickbar blieb, obwohl gerade wirklich alles gelöscht wurde.
    try{if(typeof window.loadBueroLocal==='function')window.bueroLocal=window.loadBueroLocal()}catch(_e){}
    try{window.__officeProfile?.refreshCache?.()}catch(_e){}
    try{if(typeof window.scheduleMiniRender==='function')window.scheduleMiniRender()}catch(_e){}
    // applyOfficeBranding() (office-branding-wiring-script-v1) ist rein additiv - sie ÜBERSCHREIBT
    // Titel/Logo nur, wenn ein Profil mit companyName/logoUrl vorliegt, setzt aber nie explizit
    // zurück. Nach dem Löschen bliebe der Briefkopf (Hero-Titel, Logo-Bild) sonst optisch auf dem
    // zuletzt konfigurierten Stand stehen, obwohl die zugrunde liegenden Bürostammdaten bereits
    // leer sind - hier direkt auf den unkonfigurierten Ausgangszustand der statischen Vorlage
    // zurückgesetzt (leeres #heroLogo, Standard-Titeltext).
    try{
      const heroTitle=document.querySelector('.hero-copy h1');
      if(heroTitle)heroTitle.textContent='Betreuungsbüro - Betreuungssoftware';
      const heroLogo=document.getElementById('heroLogo');
      if(heroLogo)heroLogo.innerHTML='';
    }catch(_e){}
    window.__startWizardHadCaseAtBoot=false;window.__startWizardConfirmed=false;window.__startWizardDone={buero:false,backup:false,credentials:false,calendarTodo:false};

    const workspace=document.getElementById('workspace'),startPage=document.getElementById('startPage');
    if(workspace){workspace.classList.add('hidden');workspace.hidden=true}
    if(startPage){startPage.classList.remove('hidden');startPage.hidden=false}
    try{setImportStatus('Alle Inhalte wurden gelöscht. Noch keine Dateien eingelesen. Alle Daten bleiben lokal in diesem Browser.')}catch(_e){}
    try{renderCaseReview()}catch(error){console.warn('Die leere Stammdatenansicht konnte nicht neu aufgebaut werden.',error)}
    try{buildStartNav()}catch(_e){}
    try{updateCaseHeader()}catch(_e){}
    try{window.phase5UpdateAddressButtons?.()}catch(_e){}
    try{if(typeof updateStartImportRowState==='function')updateStartImportRowState()}catch(_e){}
    clearAppStorageV1561();
    try{toast('Alle lokal gespeicherten Inhalte wurden vollständig gelöscht.')}catch(_e){}
    setTimeout(clearAppStorageV1561,0);
    return true;
  }
  window.deleteAllContents=hardDeleteAllV1561;
  try{deleteAllContents=window.deleteAllContents}catch(_e){}

  function installInputResetV1561(){
    ['masterFile','addressFile','bueroFileStart','folderFiles','folderOrZipFiles','projectFileStart','projectFile','credentialsFileStart','calendarTodoFileImport','aiJsonFile','previousReportFile'].forEach(id=>{
      const input=document.getElementById(id);
      if(!input||input.dataset.resetAfterSelectionV1561)return;
      input.dataset.resetAfterSelectionV1561='1';
      input.addEventListener('change',()=>setTimeout(()=>{input.value=''},0));
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installInputResetV1561,{once:true});
  else installInputResetV1561();
  console.info('Version 1.56.2: Stammdatenansicht, Datenwechsel, Dateiauswahl und vollständiges Löschen repariert.');
})();
