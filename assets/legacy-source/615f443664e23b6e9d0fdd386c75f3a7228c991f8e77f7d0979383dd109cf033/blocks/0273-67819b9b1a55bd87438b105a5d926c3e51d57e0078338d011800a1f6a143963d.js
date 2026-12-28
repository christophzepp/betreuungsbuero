
/* Version 1.61 – Mehrfall-Unterstützung, Phase 1 (lokal, ohne Server, siehe Plan
   "Multifall-Unterstützung"). window.caseRegistry hält mehrere Fälle gleichzeitig geladen.
   `state`/`parsedMasterArchive`/`parsedAddressArchive` bleiben unverändert "der gerade sichtbare
   Fall" - der gesamte bestehende Code (Formulare, KI-Chat, Export/Senden) funktioniert dadurch
   UNVERÄNDERT weiter. Ein Fallwechsel friert den ausgehenden Fall in seinem Registry-Eintrag ein
   und lädt den Ziel-Eintrag nach dem etablierten restoreStateV1561-Muster (state=Klon, Archive
   setzen, normalizeState, neu rendern).
   WICHTIG: Die Archive (parsedMasterArchive/parsedAddressArchive) enthalten die rohen
   ZIP-Bytes der Excel-Dateien und werden NICHT in localStorage persistiert (Speicherquote,
   nicht JSON-fähig) - nur der reine State-Klon pro Fall. Nach einem Seiten-Reload sind alle
   Fälle mit ihren Daten wieder da, für einen nicht-aktiven Fall ohne Archiv muss die
   Stammdaten-Datei für den nächsten Excel-Export aber erneut ausgewählt werden. */
(function(){
  'use strict';
  const REGISTRY_STORAGE_KEY_V161='betreuungsbuero.caseRegistry.v1';

  function cloneRegV161(value){try{return JSON.parse(JSON.stringify(value))}catch(_e){return null}}

  window.caseRegistry=window.caseRegistry||[];
  (function loadRegistryV161(){
    try{
      const raw=localStorage.getItem(REGISTRY_STORAGE_KEY_V161);
      if(!raw)return;
      const parsed=JSON.parse(raw);
      if(Array.isArray(parsed))window.caseRegistry=parsed.map(e=>{
        const stateCopy=e&&e.state?e.state:{};
        stateCopy.ui=stateCopy.ui||{};
        if(!stateCopy.ui.localCaseId&&e?.id)stateCopy.ui.localCaseId=e.id;
        return {...e,state:stateCopy,masterArchive:null,addressArchive:null};
      });
    }catch(error){console.warn('Fall-Registry konnte nicht geladen werden.',error)}
  })();
  function saveCaseRegistry(options){
    try{
      const persistable=window.caseRegistry.map(({masterArchive,addressArchive,...rest})=>rest);
      localStorage.setItem(REGISTRY_STORAGE_KEY_V161,JSON.stringify(persistable));
    }catch(error){console.warn('Fall-Registry konnte nicht gespeichert werden.',error);if(options&&options.strict)throw error}
  }
  window.saveCaseRegistry=saveCaseRegistry;

  function caseIdentityOf(s){
    if(s?.ui?.localCaseId)return String(s.ui.localCaseId);
    /* Name zuerst, Aktenzeichen nur als Zusatz: Testdaten/Vorlagen teilen sich gelegentlich
       dasselbe (Platzhalter-)Aktenzeichen, verschiedene Personen dürfen dadurch NIE in
       denselben Registry-Eintrag zusammenfallen. */
    const first=s?.caseData?.person?.firstName||'',last=s?.caseData?.person?.lastName||'';
    const fn=s?.caseData?.care?.fileNumber||'';
    if(first||last)return 'name:'+norm(first+' '+last)+(fn&&String(fn).trim()?'|fn:'+norm(fn):'');
    if(fn&&String(fn).trim())return 'fn:'+norm(fn);
    return null;
  }
  function caseLabelOf(s){
    const p=s?.caseData?.person||{};
    /* Nutzerwunsch 30.08.2026: „Nachname, Vorname" - so sortieren sich Falllisten nach dem
       Nachnamen und lesen sich wie eine Akte. Gilt für ALLE Betriebsarten; die Fall-IDENTITÄT
       hängt weiterhin an caseIdentityOf (Name + Aktenzeichen, normiert), nicht an dieser
       Beschriftung - das Format ist daher gefahrlos änderbar. */
    const nach=String(p.lastName||'').trim(), vor=String(p.firstName||'').trim();
    const name=(nach&&vor)?`${nach}, ${vor}`:(nach||vor||'Unbenannter Fall');
    const fn=s?.caseData?.care?.fileNumber;
    return fn?`${name} (${fn})`:name;
  }
  window.caseIdentityOf=caseIdentityOf;
  window.caseLabelOf=caseLabelOf;

  function findCaseEntry(id){return window.caseRegistry.find(e=>e.id===id)}
  window.findCaseEntry=findCaseEntry;

  /* Schreibt den aktuell sichtbaren Fall (state/parsedMasterArchive/parsedAddressArchive) in
     seinen Registry-Eintrag zurück (legt ihn bei Bedarf neu an). Muss vor jedem Fallwechsel und
     vor jeder fallübergreifenden Sicherung aufgerufen werden, damit die Registry den letzten
     Stand hat. Ohne erkennbare Fall-Identität (weder Aktenzeichen noch Name) wird nichts
     registriert - ein unbenannter, gerade erst gestarteter Fall taucht dann noch nicht in der
     Fallauswahl auf. */
  function updateActiveCaseSnapshot(){
    if(!state?.ui?.caseLoaded)return null;
    if(window.__appMode==='local'&&!window.__demoModus&&!state.ui.localCaseId){
      const first=state?.caseData?.person?.firstName||'',last=state?.caseData?.person?.lastName||'',fn=state?.caseData?.care?.fileNumber||'';
      const legacyId=(first||last)?'name:'+norm(first+' '+last)+(fn&&String(fn).trim()?'|fn:'+norm(fn):''):(fn&&String(fn).trim()?'fn:'+norm(fn):null);
      const migrated=legacyId?findCaseEntry(legacyId):null;
      state.ui.localCaseId=migrated?.state?.ui?.localCaseId||migrated?.id||(globalThis.crypto?.randomUUID?.()||('local-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)));
    }
    const id=caseIdentityOf(state);
    if(!id)return null;
    let entry=findCaseEntry(id);
    if(!entry){entry={id,label:'',fileNumber:'',lastActiveAt:0};window.caseRegistry.push(entry)}
    entry.label=caseLabelOf(state);
    entry.fileNumber=state?.caseData?.care?.fileNumber||'';
    entry.masterFileName=state?.files?.master||'';
    entry.addressFileName=state?.files?.address||'';
    entry.state=cloneRegV161(state);
    entry.masterArchive=typeof parsedMasterArchive!=='undefined'?parsedMasterArchive:null;
    entry.addressArchive=typeof parsedAddressArchive!=='undefined'?parsedAddressArchive:null;
    entry.lastActiveAt=Date.now();
    saveCaseRegistry();
    return entry;
  }
  window.updateActiveCaseSnapshot=updateActiveCaseSnapshot;

  /* Wechselt den sichtbaren Fall: friert zuerst den ausgehenden Fall ein, lädt dann den
     Ziel-Eintrag nach dem restoreStateV1561-Muster (state ersetzen, Archive setzen,
     normalisieren, neu rendern). Fehlt dem Ziel-Eintrag das Archiv (z.B. nach einem
     Seiten-Reload, da Archive nicht persistiert werden), bleibt der Fall trotzdem vollständig
     einsehbar/bearbeitbar - nur der Excel-Export braucht dann ein erneutes Einlesen der Datei. */
  window.switchToCase=function(id){
    const target=findCaseEntry(id);
    if(!target)return false;
    updateActiveCaseSnapshot();
    const entry=findCaseEntry(id);
    if(!entry||!entry.state)return false;
    state=cloneRegV161(entry.state)||(typeof newState==='function'?newState():{});
    try{parsedMasterArchive=entry.masterArchive||null}catch(_e){}
    try{parsedAddressArchive=entry.addressArchive||null}catch(_e){}
    try{(window.normalizeState||normalizeState)()}catch(_e){}
    try{if(window.ensureState)window.ensureState();else if(typeof ensureState==='function')ensureState()}catch(_e){}
    try{caseChatSession=null}catch(_e){}
    try{window.__briefkopfInvalidieren?.()}catch(_e){}   /* Nacharbeit 06.09.2026 P2 (Fund 12): Fallbezug der Briefkopf-Anpassung neu bewerten */
    try{saveState()}catch(_e){}
    try{renderCaseReview()}catch(_e){}
    try{buildStartNav()}catch(_e){}
    try{updateCaseHeader()}catch(_e){}
    /* Ein gerade geöffnetes Dokument zeigt sonst weiter die Werte des vorherigen Falls an -
       dasselbe Dokument mit den Daten des neuen Falls neu aufbauen (nur falls der Arbeitsbereich
       sichtbar ist und ein echtes Dokument offen war, nicht bei "initial"). */
    try{
      if(!document.getElementById('workspace')?.hidden&&currentReport&&typeof openReport==='function')openReport(currentReport);
    }catch(_e){}
    /* Verschiedene Sidebar-Indikatoren werden bisher nur nach einem frischen Import aktualisiert
       (z.B. „Adressbuch (N aktiv)“), nicht aber bei einem reinen Fallwechsel - sie blieben dadurch
       auf dem Stand des zuletzt IMPORTIERTEN statt des jetzt AKTIVEN Falls stehen. Hier explizit
       nachziehen, damit alle vom Fall abhängigen Anzeigen sofort zum neu aktiven Fall passen. */
    try{window.phase5UpdateAddressButtons?.()}catch(_e){}
    try{window.addressbookUpdateSyncIndicators?.()}catch(_e){}
    try{window.updateBackupStatusIndicator?.()}catch(_e){}
    try{window.dokuBuildSuggestions?.()}catch(_e){}
    entry.lastActiveAt=Date.now();
    saveCaseRegistry();
    /* Der Hinweis auf die Stammdaten-Excel gehört zum Datei-Arbeitsfluss des Lokal-Modus.
       In der Vorführung gibt es keine Excel-Datei zum Wiederauswählen - dort meldet der
       Wechsel nur, welcher Fall geöffnet wurde (Nutzerfund 30.08.2026). */
    const embedded=entry.state?.files?.masterOrigin==='embedded'||entry.state?.files?.addressOrigin==='embedded';
    if(embedded&&window.__ensureLocalWorkbookArchives073){
      Promise.resolve(window.__ensureLocalWorkbookArchives073()).then(()=>{
        try{updateStartImportRowState()}catch(_e){}
        try{updateActiveCaseSnapshot()}catch(_e){}
      }).catch(error=>console.warn('Integrierte Fallvorlagen konnten nicht wiederhergestellt werden.',error));
    }
    if(window.__demoModus)toast(`Fall „${entry.label}“ geladen.`);
    else if(embedded)toast(`Fall „${entry.label}“ geladen.`);
    else if(!entry.masterArchive)toast(`Fall „${entry.label}“ geladen. Für den Excel-Export bitte die Stammdaten-Datei erneut auswählen.`);
    return true;
  };

  /* Nach jedem erfolgreichen Stammdaten-/Adressverzeichnis-Import den (nun aktiven) Fall in die
     Registry übernehmen/aktualisieren - später-gewinnt-Wrap, muss NACH allen anderen
     importMaster/importAddress-Erweiterungen laufen, damit state/parsedMasterArchive garantiert
     den fertig eingelesenen Stand tragen. */
  const oldImportMasterRegV161=window.importMaster;
  if(typeof oldImportMasterRegV161==='function'){
    window.importMaster=async function(){
      const r=await oldImportMasterRegV161.apply(this,arguments);
      try{updateActiveCaseSnapshot()}catch(error){console.warn('Fall konnte nicht in die Registry übernommen werden.',error)}
      return r;
    };
    try{importMaster=window.importMaster}catch(_e){}
  }
  const oldImportAddressRegV161=window.importAddress;
  if(typeof oldImportAddressRegV161==='function'){
    window.importAddress=async function(){
      const r=await oldImportAddressRegV161.apply(this,arguments);
      try{updateActiveCaseSnapshot()}catch(error){console.warn('Adressverzeichnis konnte nicht in die Registry übernommen werden.',error)}
      return r;
    };
    try{importAddress=window.importAddress}catch(_e){}
  }

  /* "Alle Inhalte löschen" leert bereits localStorage/sessionStorage (inkl. der
     Registry-Speicherung, da der Schlüssel "betreuungsbuero" enthält) - das In-Memory-Array
     muss zusätzlich manuell geleert werden, sonst blieben gelöschte Fälle bis zum nächsten
     Reload sichtbar. */
  const oldDeleteAllRegV161=window.deleteAllContents;
  if(typeof oldDeleteAllRegV161==='function'){
    window.deleteAllContents=function(){
      const before=window.caseRegistry.length;
      const r=oldDeleteAllRegV161.apply(this,arguments);
      if(window.caseRegistry.length===before)window.caseRegistry=[];
      return r;
    };
    try{deleteAllContents=window.deleteAllContents}catch(_e){}
  }
})();
