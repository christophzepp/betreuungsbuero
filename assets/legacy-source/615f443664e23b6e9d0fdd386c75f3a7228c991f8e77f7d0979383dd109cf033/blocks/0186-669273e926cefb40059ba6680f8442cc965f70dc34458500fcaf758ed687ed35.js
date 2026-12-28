
/* Version 1.57.72 – sicherer Sitzungsabschluss nach aktueller JSON- und Excel-Sicherung */
(function(){
  'use strict';
  if(window.__secureSessionCleanupV15772)return;
  window.__secureSessionCleanupV15772=true;

  const APP_STORAGE_KEY_V15772=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
  const SNAPSHOT_HASH_KEYS_V15772=[
    APP_STORAGE_KEY_V15772+':last-json-backup-hash',
    APP_STORAGE_KEY_V15772+':last-json-backup-hash-v15713'
  ];
  const ADDRESS_CACHE_KEYS_V15772=['betreuungsbuero.addressbook.cache.v1'];
  // Defense-in-depth, dieselben drei Schlüssel wie im später registrierten
  // v15801-cross-platform-close-cleanup - falls dessen Handler aus irgendeinem Grund nicht greift,
  // räumt dieser ältere, parallel laufende Block die Büroorganisation trotzdem mit auf.
  const OFFICE_KEYS_V15772=['betreuungsbuero.bueroLocal.v1','betreuungsbuero.calendarEvents.v1','betreuungsbuero.todos.v1'];
  let cleanupApprovedV15772=false;
  let cleanupCompletedV15772=false;

  function stableHashV15772(){
    let text='';
    try{
      text=JSON.stringify(state,(key,value)=>
        ['updatedAt','exportedAt','snapshotMeta'].includes(key)||key==='ui'?undefined:value
      );
    }catch(_e){return ''}
    let hash=2166136261;
    for(let i=0;i<text.length;i++){
      hash^=text.charCodeAt(i);
      hash=Math.imul(hash,16777619);
    }
    return (hash>>>0).toString(16)+'-'+text.length;
  }

  function hasMeaningfulCaseV15772(){
    try{
      return !!(
        state?.ui?.caseLoaded||
        (typeof fullName==='function'&&fullName())||
        state?.caseData?.care?.fileNumber||
        state?.files?.master||
        Object.keys(state?.reports||{}).some(id=>id!=='initial')||
        (state?.archives||[]).length||
        (state?.ui?.exportHistory||[]).length
      );
    }catch(_e){return false}
  }

  function pendingExcelCountV15772(){
    let count=0;
    try{
      const history=typeof phase4History==='function'?phase4History():(state?.ui?.exportHistory||[]);
      for(const entry of history||[]){
        const channels=typeof phase4Channels==='function'?phase4Channels(entry):(entry?.confirmedChannels||[]);
        if(entry?.excelPending===false&&entry?.excelExportedAt)continue;
        const exported=entry?.excelExportedChannels||{};
        for(const channel of channels||[])if(!exported[channel])count++;
      }
    }catch(_e){return Number.POSITIVE_INFINITY}
    return count;
  }

  function backupIsCurrentV15772(){
    const current=stableHashV15772();
    if(!current)return false;
    try{
      return SNAPSHOT_HASH_KEYS_V15772.some(key=>localStorage.getItem(key)===current);
    }catch(_e){return false}
  }

  function masterWorkbookIsCurrentV15772(){
    try{return !!parsedMasterArchive?.archive&&pendingExcelCountV15772()===0}catch(_e){return false}
  }

  function preserveInstallationSettingsV15772(){
    const ui=state?.ui||{},saved={};
    for(const key of ['aiDirect','exportGlobal']){
      if(Object.prototype.hasOwnProperty.call(ui,key)){
        try{saved[key]=JSON.parse(JSON.stringify(ui[key]))}catch(_e){saved[key]=ui[key]}
      }
    }
    return saved;
  }

  function createCleanInstallationStateV15772(settings){
    let clean;
    try{clean=typeof newState==='function'?newState():{version:(typeof APP_VERSION==='string'?APP_VERSION:'0.7.12'),caseData:{},reports:{},archives:[],files:{},ui:{}}}
    catch(_e){clean={version:(typeof APP_VERSION==='string'?APP_VERSION:'0.7.12'),caseData:{},reports:{},archives:[],files:{},ui:{}}}
    clean.ui=clean.ui||{};
    for(const [key,value] of Object.entries(settings||{}))clean.ui[key]=value;
    clean.ui.caseLoaded=false;
    clean.updatedAt=new Date().toISOString();
    return clean;
  }

  function clearFinishedSessionV15772(){
    if(cleanupCompletedV15772)return;
    cleanupCompletedV15772=true;
    try{
      const installationSettings=preserveInstallationSettingsV15772();
      const clean=createCleanInstallationStateV15772(installationSettings);
      localStorage.setItem(APP_STORAGE_KEY_V15772,JSON.stringify(clean));
      for(const key of SNAPSHOT_HASH_KEYS_V15772)localStorage.removeItem(key);
      for(const key of ADDRESS_CACHE_KEYS_V15772)localStorage.removeItem(key);
      for(const key of OFFICE_KEYS_V15772)localStorage.removeItem(key);
    }catch(error){
      cleanupCompletedV15772=false;
      console.error('Der abgeschlossene Fall konnte beim Schließen nicht aus dem lokalen Speicher entfernt werden.',error);
    }
  }

  function closingStatusV15772(){
    if(!hasMeaningfulCaseV15772())return {meaningful:false,backup:true,excel:true,safe:true};
    const backup=backupIsCurrentV15772();
    const excel=masterWorkbookIsCurrentV15772();
    return {meaningful:true,backup,excel,safe:backup&&excel};
  }

  window.v15772ClosingStatus=closingStatusV15772;

  window.addEventListener('beforeunload',event=>{
    if(window.__manualCaseDeletionCompletedV15779)return;
    const status=closingStatusV15772();
    cleanupApprovedV15772=status.meaningful&&status.safe;
    if(!status.meaningful||status.safe)return;
    event.preventDefault();
    event.returnValue='';
  });

  window.addEventListener('pagehide',()=>{
    if(cleanupApprovedV15772)clearFinishedSessionV15772();
    cleanupApprovedV15772=false;
  });

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.74');
  console.info('Version 1.57.74: Excel-Synchronstatus nach erfolgreichem Download vereinheitlicht.');
})();
