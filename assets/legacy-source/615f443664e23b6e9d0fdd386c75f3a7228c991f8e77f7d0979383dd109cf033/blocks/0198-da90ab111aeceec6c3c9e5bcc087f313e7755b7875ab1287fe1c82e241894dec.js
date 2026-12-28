
/* Version 1.58.01 – robuster Sitzungsabschluss unter Windows, macOS und Linux */
(function(){
  'use strict';
  if(window.__crossPlatformCloseCleanupV15801)return;
  window.__crossPlatformCloseCleanupV15801=true;

  const APP_KEY=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
  const HASH_KEYS=[APP_KEY+':last-json-backup-hash',APP_KEY+':last-json-backup-hash-v15713'];
  const CASE_CACHE_KEYS=['betreuungsbuero.addressbook.cache.v1'];
  // Nutzerwunsch: das automatische Schließen-Löschen soll auch die vom Fall unabhängige
  // Büroorganisation (Kalender/Aufgaben/Bürostammdaten) mitlöschen, sobald es überhaupt auslöst -
  // exakt dieselben drei Schlüssel, die schon "Alle Inhalte löschen" (hardDeleteAllV1561) manuell
  // räumt. Bewusst OHNE eigene Sicherungs-Prüfung für die Büroorganisation selbst (es gibt dafür
  // keinen etablierten Dirty-Hash wie bei den Falldaten) - sie wird einfach mitgenommen, wenn die
  // Fall-Sicherheitsbedingung (status().safe) ohnehin bereits erfüllt ist.
  // Literal statt window.BUERO_LOCAL_KEY/CAL_STORAGE_KEY/TODO_STORAGE_KEY referenziert - dieses
  // Skript läuft an früherer Stelle in der Datei als die Skripte, die diese window-Variablen setzen,
  // ein `window.X||'...'`-Fallback würde hier beim Erstellen der Konstante ohnehin nur den
  // Literal-Fallback verwenden. Werte 1:1 aus buero-local-mode-script-v1/calendar-todo-script-v1
  // übernommen.
  const OFFICE_KEYS=['betreuungsbuero.bueroLocal.v1','betreuungsbuero.calendarEvents.v1','betreuungsbuero.todos.v1'];
  let cleaned=false;
  let approved=false;

  function cloneValue(value){
    try{return JSON.parse(JSON.stringify(value))}catch(_e){return value}
  }

  function installationSettings(){
    const ui=state?.ui||{},result={};
    for(const key of ['aiDirect','exportGlobal']){
      if(Object.prototype.hasOwnProperty.call(ui,key))result[key]=cloneValue(ui[key]);
    }
    return result;
  }

  function freshState(settings){
    let clean;
    try{clean=typeof newState==='function'?newState():{version:(typeof APP_VERSION==='string'?APP_VERSION:'0.7.12'),caseData:{},reports:{},archives:[],files:{},ui:{}}}
    catch(_e){clean={version:(typeof APP_VERSION==='string'?APP_VERSION:'0.7.12'),caseData:{},reports:{},archives:[],files:{},ui:{}}}
    clean.ui=clean.ui||{};
    for(const [key,value] of Object.entries(settings||{}))clean.ui[key]=value;
    clean.ui.caseLoaded=false;
    clean.updatedAt=new Date().toISOString();
    return clean;
  }

  function clearCaseSynchronously(){
    if(cleaned)return true;
    try{
      const clean=freshState(installationSettings());
      localStorage.setItem(APP_KEY,JSON.stringify(clean));
      for(const key of HASH_KEYS)localStorage.removeItem(key);
      for(const key of CASE_CACHE_KEYS)localStorage.removeItem(key);
      for(const key of OFFICE_KEYS)localStorage.removeItem(key);
      try{
        const sessionKeys=[];
        for(let i=0;i<sessionStorage.length;i++){
          const key=sessionStorage.key(i);
          if(key&&/(betreuungsbuero|dokumentenassistent)/i.test(key))sessionKeys.push(key);
        }
        for(const key of sessionKeys)sessionStorage.removeItem(key);
      }catch(_e){}
      cleaned=true;
      return true;
    }catch(error){
      console.error('Die personenbezogenen Sitzungsdaten konnten beim Schließen nicht gelöscht werden.',error);
      return false;
    }
  }

  function status(){
    try{
      if(typeof window.v15772ClosingStatus==='function')return window.v15772ClosingStatus();
    }catch(_e){}
    return {meaningful:false,safe:false};
  }

  function approveAndClean(){
    if(window.__manualCaseDeletionCompletedV15779)return false;
    const current=status();
    approved=!!(current?.meaningful&&current?.safe);
    if(approved){
      // Bereits registrierte Warn-Handler erkennen dies als bewusst abgeschlossenen Fall.
      window.__manualCaseDeletionCompletedV15779=true;
      try{window.__caseSnapshotDirtyV15713=false}catch(_e){}
      try{backupDirty=false}catch(_e){}
      clearCaseSynchronously();
    }
    return approved;
  }

  // Capture sorgt dafür, dass die Bereinigung vor später registrierten Handlern läuft.
  window.addEventListener('beforeunload',()=>{approveAndClean()},{capture:true});
  window.addEventListener('pagehide',()=>{if(approved)clearCaseSynchronously()},{capture:true});
  window.addEventListener('unload',()=>{if(approved)clearCaseSynchronously()},{capture:true});

  // Nutzerfund: beforeunload/pagehide/unload feuern browserübergreifend nicht immer zuverlässig
  // (v.a. in Safari real beobachtet - Daten blieben nach dem Schließen/Neuladen erhalten, obwohl die
  // Sicherung aktuell war). Die Page-Visibility-API gilt (u.a. laut MDN/web.dev) als robusteres
  // Signal, gerade weil sie NICHT von der teils unzuverlässigen Unload-Ereignisfamilie abhängt.
  // Bewusst NICHT über approveAndClean()/die gemeinsamen cleaned-/approved-/
  // __manualCaseDeletionCompletedV15779-Flags gelöst: visibilitychange feuert auch bei einem reinen
  // Tab-Wechsel (die Seite bleibt dabei im Hintergrund vollständig aktiv, state im Speicher bleibt
  // unverändert) - ein dauerhaft gesetztes "erledigt"-Flag hätte dort fälschlich auch später, nach
  // dem Tab-Wechsel vorgenommene Änderungen von der Schließen-Warnung ausgenommen. Stattdessen wird
  // bei jedem Sichtbarkeitswechsel neu geprüft und, falls sicher, NUR der lokale Speicher geräumt -
  // die laufende Sitzung selbst bleibt unberührt (kommt der Nutzer zum Tab zurück, sieht er
  // weiterhin denselben, unveränderten Fall; erst ein tatsächliches Schließen/Neuladen zeigt dann
  // den bereits geleerten Zustand). Da hier keine sticky Flags gesetzt werden, greift bei danach
  // neu vorgenommenen, noch ungesicherten Änderungen weiterhin die normale Schließen-Warnung.
  function wipeIfSafeNow(){
    try{
      const current=status();
      if(!(current?.meaningful&&current?.safe))return;
      const clean=freshState(installationSettings());
      localStorage.setItem(APP_KEY,JSON.stringify(clean));
      for(const key of HASH_KEYS)localStorage.removeItem(key);
      for(const key of CASE_CACHE_KEYS)localStorage.removeItem(key);
      for(const key of OFFICE_KEYS)localStorage.removeItem(key);
    }catch(_e){}
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='hidden')wipeIfSafeNow();
  });

  document.title=document.title.replace(/v1\.\d+(?:\.\d+)+\b/,'v1.59.01');
  console.info('Version 1.59.01: Schließen-Bereinigung um Page-Visibility-Absicherung (Safari) und Büroorganisation erweitert.');
})();
