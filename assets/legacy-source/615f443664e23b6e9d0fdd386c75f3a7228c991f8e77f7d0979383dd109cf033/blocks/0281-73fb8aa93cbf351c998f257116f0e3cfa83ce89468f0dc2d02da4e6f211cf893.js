
(function(){
  /* Phase 2.1.1: Online-Modus Fallsynchronisation ueber die Datenbank (ersetzt die dateibasierte,
     sperrende Version aus Phase 2.1 - siehe Plan "Phase 2.1.1"). Kein Datei-Speicher, keine
     Sperre mehr: GET liefert das gespeicherte JSON direkt in der Form, die state.caseData /
     state.reports / state.caseData.documentationEntries ohnehin erwarten, sodass state hier
     direkt befuellt werden kann - ohne Excel/JSON-Parsing (das passiert nur noch beim Migrieren,
     mit den BESTEHENDEN, unveraenderten Funktionen importMaster/importAddress/importProject).
     Laufendes Speichern uebernimmt online-realtime-sync-script-v1 automatisch+granular. */
  let serverCases=[];

  // Nutzerwunsch (Runde 8): "Reinladen/Rausladen/Archivieren"-Logik statt des bisherigen reinen
  // "Öffnen" (immer ein frischer Server-Fetch mit Wartezeit) - importierte/aktuelle (nicht
  // archivierte) Fälle sollen "immer mitsamt Adressverzeichnis, Stammdaten, Backup-JSON geladen
  // halten". Umgesetzt als Client-seitiger Cache (Map, caseId -> {label,fileNumber,data,loadedAt}),
  // beim Login einmalig fuer ALLE nicht-archivierten Faelle parallel befuellt - "Reinladen" liest
  // danach aus dem Cache (quasi verzoegerungsfrei, behebt nebenbei jede Klasse von
  // "Daten-hinken-hinterher"-Bugs wie den zuvor gefundenen Adressbuch-Bug), waehrend ein echter
  // Server-Fetch nur noch beim allerersten Cache-Aufbau, nach "Reinladen" eines noch nicht
  // gecachten (z.B. gerade erst migrierten) Falls, oder bei explizitem Refresh noetig ist. Bewusst
  // KEIN Realtime-Join fuer inaktive, nur gecachte Faelle (siehe joinCase() weiterhin nur fuer den
  // AKTIVEN Fall) - das haette WebSocket-Ressourcenverbrauch proportional zur Fallzahl bedeutet,
  // fuer inaktive Faelle nicht noetig (Realtime-Aktualitaet ist ohnehin nur relevant, waehrend man
  // aktiv in einem Fall arbeitet).
  window.__onlineCaseCache=window.__onlineCaseCache||new Map();
  let cachePreloadInProgress=false;
  let serverCasesFetchedAt=0,serverCasesFetchInFlight=null;
  // Online-Refresh priorisieren: waehrend der zuletzt/erste Fall automatisch geoeffnet wird,
  // duerfen spaet replayte appLoginReady-Listener keine GET-/api-Requests vor den Fall schieben.
  // Safari haelt ueber HTTP/1.1 nur wenige parallele Verbindungen; ohne diese kurze Schranke landet
  // /api/cases/:id/load hinter Badge-, Indikator- und Modul-Startabfragen.
  const nativeFetchForInitialCaseBoot=window.__onlineInitialCaseNativeFetch||(window.__onlineInitialCaseNativeFetch=window.fetch.bind(window));
  window.__onlineInitialCaseReady=window.__onlineInitialCaseReady||Promise.resolve();
  // Eine bereits vom sehr fruehen Replay-Skript gestartete Schranke uebernehmen. Das bisherige
  // Zuruecksetzen auf false erzeugte beim schnellen /api/me-Start zwei verschiedene Ready-Promises
  // und damit einen zusaetzlichen, sichtbaren Ladezyklus.
  window.__onlineInitialCaseBootActive=!!window.__onlineInitialCaseBootActive;
  window.__onlineInitialCasePriorityDepth=Number(window.__onlineInitialCasePriorityDepth)||0;
  let initialCaseBootResolve=null,initialCaseBootTimer=null;
  function apiPathOf(input){
    try{return new URL(typeof input==='string'?input:(input&&input.url)||'',location.href).pathname}catch(_e){return ''}
  }
  function fetchMethodOf(input,init){
    return String((init&&init.method)||(input&&input.method)||'GET').toUpperCase();
  }
  function beginInitialCaseBoot(){
    if(window.__onlineInitialCaseBootActive){
      if(!initialCaseBootResolve&&typeof window.__onlineInitialCaseReadyResolve==='function')initialCaseBootResolve=window.__onlineInitialCaseReadyResolve;
      return;
    }
    window.__onlineInitialCaseBootActive=true;
    window.__onlineInitialCaseReady=new Promise(resolve=>{initialCaseBootResolve=resolve;window.__onlineInitialCaseReadyResolve=resolve});
    clearTimeout(initialCaseBootTimer);
    clearTimeout(window.__onlineInitialCaseTimer);
    // Sicherheitsventil: selbst wenn der Fallserver haengt, duerfen optionale Startmodule nicht
    // dauerhaft verhungern.
    initialCaseBootTimer=setTimeout(finishInitialCaseBoot,4500);
    window.__onlineInitialCaseTimer=initialCaseBootTimer;
  }
  function finishInitialCaseBoot(){
    if(!window.__onlineInitialCaseBootActive)return;
    window.__onlineInitialCaseBootActive=false;
    clearTimeout(initialCaseBootTimer);
    clearTimeout(window.__onlineInitialCaseTimer);
    const resolve=initialCaseBootResolve||window.__onlineInitialCaseReadyResolve;
    initialCaseBootResolve=null;window.__onlineInitialCaseReadyResolve=null;
    if(resolve)resolve();
  }
  function shouldDeferInitialCaseFetch(input,init){
    if(!window.__onlineInitialCaseBootActive||window.__onlineInitialCasePriorityDepth>0)return false;
    if(fetchMethodOf(input,init)!=='GET')return false;
    const p=apiPathOf(input);
    return p.startsWith('/api/')&&p!=='/api/me';
  }
  if(!window.__onlineInitialCaseFetchWrapped){
    window.fetch=function(input,init){
      if(shouldDeferInitialCaseFetch(input,init)){
        return window.__onlineInitialCaseReady.catch(()=>{}).then(()=>nativeFetchForInitialCaseBoot(input,init));
      }
      return nativeFetchForInitialCaseBoot(input,init);
    };
    window.__onlineInitialCaseFetchWrapped=true;
  }
  function priorityFetch(input,init){
    window.__onlineInitialCasePriorityDepth++;
    const done=()=>{window.__onlineInitialCasePriorityDepth=Math.max(0,(window.__onlineInitialCasePriorityDepth||0)-1)};
    try{return Promise.resolve(nativeFetchForInitialCaseBoot(input,init)).finally(done)}catch(error){done();throw error}
  }
  // Bulk-Auswahl in der Falladministration (Nutzerwunsch Runde 8) - analog zum bereits bestehenden
  // Muster im Admin-Panel-Fälle-Tab (casesSelected dort, siehe admin-panel-script-v1).
  const caseAdminSelected=new Set();
  /* Zweiter, getrennter Auswahlspeicher fuer die Archiv-Tabelle (Nutzerwunsch 29.08.2026:
     "auch die Archivliste braucht die Mehrfachauswahl"). Bewusst NICHT derselbe Satz wie oben:
     Die beiden Tabellen zeigen disjunkte Faelle und haben verschiedene Sammelaktionen
     (archivieren vs. zurueckholen/loeschen) - ein gemeinsamer Satz haette bei jedem
     Archivieren/Zurueckholen die jeweils andere Tabelle mit fremden Kennungen belastet. */
  const caseArchivSelected=new Set();
  /* Suche der Datenadministration (29.08.2026): der letzte Vorsprung des Bereichs „Fälle" vor
     seinem Abbau - und bei den geplanten ~1000 Betreuungen ist eine Fallliste ohne Suche ohnehin
     nicht benutzbar. EIN Feld filtert BEIDE Tabellen (Falldaten und Archiv), damit man nicht
     wissen muss, wo der Fall gerade liegt. */
  let caseAdminSuche='';
  function caseSucheTrifft(c){
    const q=caseAdminSuche.trim().toLowerCase();
    return !q||((c.label||'')+' '+(c.fileNumber||'')).toLowerCase().includes(q);
  }

  /* Demo: die Fallverwaltung ist nur zum Ansehen - Sperre VOR jedem Schreibweg (und vor den
   confirm()-Dialogen, damit niemand erst bestätigt und dann einen Fehler sieht). */
function demoSperre(){if(window.__demoModus){toast('In der Vorführung nicht möglich – die Fallverwaltung ist hier nur zum Ansehen.');return true}return false}
/* NUR für die Anzeige: In der Vorführung bleibt __activeServerCaseId bewusst leer (daran
   hängen die Server-Schreibwege). Welcher Vorführfall offen ist, sagt die Registry-Kennung.
   Die caseLoaded-Schranke ist Pflicht - dieselbe, die updateActiveCaseSnapshot verwendet;
   ohne sie gälte ein halb gefüllter Zustand als offener Fall. */
function demoOffenerFallId(){
  if(!window.__demoModus)return '';
  try{
    if(!(typeof state!=='undefined'&&state&&state.ui&&state.ui.caseLoaded))return '';
    return String(window.caseIdentityOf(state)||'');
  }catch(_e){return ''}
}
function canManageCases(){
    const u=window.__currentUser;
    return !!u&&(u.isAdmin||u.allowCaseManagement);
  }

  function relativeTime(iso){
    if(!iso)return '';
    const then=new Date(iso.replace(' ','T')+'Z').getTime();
    if(Number.isNaN(then))return '';
    const diffMin=Math.round((Date.now()-then)/60000);
    if(diffMin<1)return 'gerade eben';
    if(diffMin<60)return `vor ${diffMin} Min.`;
    const diffH=Math.round(diffMin/60);
    if(diffH<24)return `vor ${diffH} Std.`;
    return `vor ${Math.round(diffH/24)} Tg.`;
  }

  async function fetchServerCases(force,strict=false){
    /* Demo (Online-Grundlage, 6. Runde): die Fallliste kommt aus der RAM-Registry, in der
       /api/cases-Antwortform - damit sind die Datenadministrations-Karten, beide list()-
       Konsumenten und der Cache-Abgleich mit EINEM Schnitt versorgt (kein 403-Rauschen). */
    if(window.__demoModus){
      serverCases=(window.caseRegistry||[]).map(function(r){
        const st=r.state||{},cd=st.caseData||{},pe=cd.person||{};
        return {id:r.id,label:r.label,fileNumber:r.fileNumber||'',createdAt:'',archived:false,archivedAt:null,
          ownerUserId:null,ownerName:'',birthDate:(pe.birthDate||''),
          hasStammdaten:!!(String(pe.lastName||'').trim()||String(pe.firstName||'').trim()),
          contactsCount:(cd.contacts||[]).length,
          reportsCount:(Array.isArray(st.reports)?st.reports.length:Object.keys(st.reports||{}).length),
          dokuCount:(cd.documentationEntries||[]).length,
          exportHistoryCount:((st.ui&&st.ui.exportHistory)||[]).length,
          stammdatenUpdatedAt:'',stammdatenUpdatedBy:null,stammdatenUpdatedByName:''};
      });
      serverCasesFetchedAt=Date.now();
      return serverCases.slice();
    }
    if(!force&&serverCasesFetchInFlight)return serverCasesFetchInFlight;
    if(!force&&serverCasesFetchedAt&&Date.now()-serverCasesFetchedAt<10000)return serverCases.slice();
    serverCasesFetchInFlight=(async()=>{
      try{
        const res=await priorityFetch('/api/cases',{credentials:'same-origin'});
        if(!res.ok){if(strict)throw new Error('Fälle konnten nicht geladen werden (Status '+res.status+').');return [];}
        const data=await res.json();
        if(!Array.isArray(data.cases)){if(strict)throw new Error('Ungültige Fallliste vom Server.');return [];}
        serverCases=data.cases||[];
        serverCasesFetchedAt=Date.now();
        return serverCases.slice();
      }catch(_e){if(strict)throw _e;return []}
      finally{serverCasesFetchInFlight=null}
    })();
    return serverCasesFetchInFlight;
  }

  async function fetchCaseState(caseId,strict=false){
    // Der gezielte Sammelabruf ersetzt vier konkurrierende HTTP/1.1-Anfragen. Er
    // bleibt abwärtskompatibel: Nur wenn die neue Route technisch fehlt oder
    // vorübergehend fehlschlägt, werden die bewährten Einzelrouten benutzt.
    // 401/403 werden niemals durch weitere Abrufe umgangen.
    const u=window.__currentUser||{};
    const canCases=!!u.isAdmin||u.canViewCases!==false;
    const canDocs=!!u.isAdmin||u.canViewDocuments!==false;
    if(!canCases&&!canDocs)throw new Error('Keine Berechtigung, diesen Fall anzusehen.');
    const encodedCaseId=encodeURIComponent(caseId);
    let bundle=null;
    try{
      const response=await priorityFetch(`/api/cases/${encodedCaseId}/load`,{credentials:'same-origin'});
      if(response.status===401||response.status===403){
        const authError=new Error('Keine Berechtigung, diesen Fall anzusehen.');
        authError.noBundleFallback=true;
        throw authError;
      }
      if(response.ok){
        const candidate=await response.json();
        const required=['stammdaten','reports','dokuEntries','contacts'];
        if(candidate&&typeof candidate==='object'
          &&required.every(key=>Object.prototype.hasOwnProperty.call(candidate,key))){
          bundle=candidate;
        }
      }
    }catch(error){
      if(error&&error.noBundleFallback)throw error;
      bundle=null;
    }
    if(!bundle){
      const [stammRes,reportsRes,dokuRes,contactsRes]=await Promise.all([
        canCases?priorityFetch(`/api/cases/${encodedCaseId}/stammdaten`,{credentials:'same-origin'}):Promise.resolve(null),
        canDocs?priorityFetch(`/api/cases/${encodedCaseId}/reports`,{credentials:'same-origin'}):Promise.resolve(null),
        canCases?priorityFetch(`/api/cases/${encodedCaseId}/doku-entries`,{credentials:'same-origin'}):Promise.resolve(null),
        canCases?priorityFetch(`/api/cases/${encodedCaseId}/contacts`,{credentials:'same-origin'}):Promise.resolve(null)
      ]);
      for(const response of [stammRes,reportsRes,dokuRes,contactsRes]){
        if(response&&(response.status===401||response.status===403)){
          throw new Error('Keine Berechtigung, diesen Fall anzusehen.');
        }
        if(response&&!response.ok)throw new Error('Fall konnte nicht geladen werden.');
      }
      bundle={
        stammdaten:stammRes?await stammRes.json():null,
        reports:reportsRes?await reportsRes.json():null,
        dokuEntries:dokuRes?await dokuRes.json():null,
        contacts:contactsRes?await contactsRes.json():null
      };
    }
    if(strict&&canCases&&(!bundle.stammdaten||!bundle.stammdaten.data||typeof bundle.stammdaten.data!=='object'
        ||Array.isArray(bundle.stammdaten.data)||!bundle.dokuEntries||!Array.isArray(bundle.dokuEntries.entries))){
      throw new Error('Unvollständige Falldaten vom Server.');
    }
    const stammdaten=(bundle.stammdaten&&bundle.stammdaten.data)||{};
    const reportsList=(bundle.reports&&bundle.reports.reports)||[];
    const dokuList=(bundle.dokuEntries&&bundle.dokuEntries.entries)||[];
    const contactsList=(bundle.contacts&&bundle.contacts.contacts)||[];
    const reports={};
    for(const report of reportsList)reports[report.reportId]=report.data;
    const documentationEntries=dokuList.map(entry=>({...entry.data,id:entry.id}));
    const contacts=contactsList.map(contact=>({...contact.data,id:contact.id}));
    return {stammdaten,reports,documentationEntries,contacts};
  }

  // "Reinladen/Rausladen/Archivieren"-Logik (Nutzerwunsch Runde 8): alle nicht-archivierten Faelle
  // parallel in den Cache holen. Wird beim Login einmalig angestossen (siehe appLoginReady weiter
  // unten) UND erneut nach dem Anlegen/Migrieren eines neuen Falls sowie nach "Zurückholen" aus dem
  // Archiv - jeweils per addCaseToCache()/preloadAllCasesIntoCache() statt eines kompletten Neuaufbaus,
  // um bereits gecachte Faelle nicht unnoetig erneut vom Server zu laden.
  async function addCaseToCache(caseInfo,strict=false){
    try{
      const data=await fetchCaseState(caseInfo.id,strict);
      /* V1.59.1 (Pruefbefund F2): Dieser Cache haelt ALLE nicht archivierten Faelle die ganze
         Sitzung im Speicher. Seit V1.59.0 enthaelt der Blob auch den Rechnungslegungs-
         Arbeitsbereich - gemessen 0,72 MB je Jahr bzw. 1,43 MB bei zwei Jahren; bei 40 Faellen
         waeren das rund 57 MB Dauerlast im Browser fuer Daten, die 39 dieser Faelle in diesem
         Moment gar nicht brauchen. Deshalb hier wieder herausnehmen und nur MERKEN, dass es sie
         gibt; openServerCase holt den Fall beim Oeffnen frisch (siehe dort).
         Zweiter, wichtigerer Gewinn: der Cache kann fuer die Rechnungslegung nicht mehr
         veralten. Sonst laedt ein Wiederoeffnen den Stand vom Login, und die erste Aenderung
         schriebe diesen alten Stand komplett ueber den neueren Serverstand. */
      let accAusgelagert=false;
      try{
        const sd=data&&data.stammdaten;
        if(sd&&sd.accounting&&typeof sd.accounting==='object'){delete sd.accounting;accAusgelagert=true;}
      }catch(_e){}
      window.__onlineCaseCache.set(caseInfo.id,{label:caseInfo.label,fileNumber:caseInfo.fileNumber,data,loadedAt:Date.now(),accDropped:accAusgelagert});
      return true;
    }catch(error){
      console.error(`Fall "${caseInfo.label}" konnte nicht in den Cache geladen werden`,error);
      return false;
    }
  }

  async function preloadAllCasesIntoCache(strict=false){
    if(cachePreloadInProgress){
      if(strict)throw new Error('Fälle werden noch geladen. Bitte erneut versuchen.');
      return;
    }
    cachePreloadInProgress=true;
    try{
      const list=await fetchServerCases(strict,strict);
      const toLoad=list.filter(c=>!c.archived&&!window.__onlineCaseCache.has(c.id));
      // Bereits nicht mehr existierende/archivierte Faelle aus einem alten Cache-Stand entfernen.
      const currentIds=new Set(list.filter(c=>!c.archived).map(c=>c.id));
      for(const id of [...window.__onlineCaseCache.keys()])if(!currentIds.has(id))window.__onlineCaseCache.delete(id);
      if(!toLoad.length)return;
      let loaded=0;
      /* v195: NACHEINANDER statt `Promise.all`. Vorher belegten alle Fälle gleichzeitig die
         sechs Verbindungen, die Safari über HTTP/1.1 zulässt - alles andere musste warten.
         So belegt der Vorlader nie mehr als eine. Bei den geplanten 1000 Betreuungen wäre
         `Promise.all` ohnehin nicht tragbar gewesen. */
      for(const c of toLoad){
        const ok=await addCaseToCache(c,strict);
        if(ok)loaded++;
        // Progressiv nachziehen, damit die Datenadministration (falls gerade offen) den Ladefortschritt
        // zeigt, statt erst nach dem letzten Fall komplett zu aktualisieren.
        if(document.getElementById('modalTitle')?.textContent==='Datenadministration'&&!document.getElementById('modal')?.classList.contains('hidden')){
          document.getElementById('modalBody').innerHTML=caseAdminModalHTML();
        }
      }
      if(strict&&loaded!==toLoad.length)throw new Error('Fälle konnten nicht vollständig geladen werden.');
      if(loaded)toast(`${loaded} von ${toLoad.length} Fällen im Hintergrund geladen.`);
    }finally{
      cachePreloadInProgress=false;
    }
  }
  window.__onlinePreloadCases=preloadAllCasesIntoCache;
  /* Cross-Case-Zugriff fürs Dashboard (Nutzerwunsch: Gesundheit/Genehmigungen/Fristen fallübergreifend).
     Online: alle Fälle aus dem Preload-Cache (data.stammdaten = caseData); aktiver Fall mit Live-Stand.
     Lokal/Fallback: nur der aktive Fall (büroweite Aggregation hängt wie Betreuungsübersicht am Server). */
  window.__dashAllCases=async function(options){
    const strict=!!(options&&options.strict);
    var out=[];
    /* Demo: alle Vorführfälle aus der RAM-Registry, der offene Fall aus dem Live-State
       (Kennung via caseIdentityOf - __activeServerCaseId bleibt in der Demo bewusst leer). */
    if(window.__demoModus){
      try{
        var offenK='';try{offenK=String(window.caseIdentityOf(state)||'');}catch(error){if(strict)throw error}
        (window.caseRegistry||[]).forEach(function(r){
          var lebt=(offenK&&String(r.id)===offenK&&state&&state.caseData);
          var cd=lebt?state.caseData:((r.state&&r.state.caseData)||null);
          if(cd)out.push({caseId:r.id,label:r.label||'Fall',caseData:cd,documentationEntries:cd.documentationEntries||[]});
        });
      }catch(error){if(strict)throw error}
      return out;
    }
    try{
      if(window.__appMode==='online'){
        try{if(typeof preloadAllCasesIntoCache==='function')await preloadAllCasesIntoCache(strict);}catch(error){if(strict)throw error}
        window.__onlineCaseCache.forEach(function(v,id){var cd=v&&v.data&&v.data.stammdaten;if(strict&&!cd)throw new Error('Unvollständige Falldaten im Cache.');if(cd)out.push({caseId:id,label:v.label||'Fall',caseData:cd,documentationEntries:(v.data&&v.data.documentationEntries)||[]});});
        var actId=window.__activeServerCaseId;
        if(actId&&state&&state.caseData&&(!strict||out.some(c=>String(c.caseId)===String(actId)))){var lab=(typeof fullName==='function'&&fullName())||'Aktueller Fall';var cur={caseId:actId,label:lab,caseData:state.caseData,documentationEntries:state.caseData.documentationEntries||[]};var i=out.findIndex(function(x){return String(x.caseId)===String(actId);});if(i>=0)out[i]=cur;else out.unshift(cur);}
        return out;
      }
    }catch(error){if(strict)throw error}
    try{var localId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;if(localId&&state&&state.caseData)out=[{caseId:localId,label:(typeof fullName==='function'&&fullName())||'Aktueller Fall',caseData:state.caseData,documentationEntries:state.caseData.documentationEntries||[]}];}catch(error){if(strict)throw error}
    return out;
  };

  /* ECHTER BUG (Nutzerreport: nach jedem Reload sind alle KI-Verbindungen weg).
     state.ui.aiDirect (KI-Zugangsdaten) und state.ui.exportGlobal gehoeren zur BROWSER-Installation,
     nicht zum Fall. Alle anderen Reset-Pfade der Datei retten sie ausdruecklich
     (selectedUiPreferencesV1561, preserveInstallationSettingsV15772, installationSettings) - nur die
     Online-Fall-Pfade hier bauen state komplett neu (ui:{}) und schreiben das per saveState() sofort
     in den localStorage zurueck. Damit war die EINZIGE Kopie der Schluessel geloescht.
     Diese beiden Helfer werden an jeder state=newState()-Stelle dieses Blocks benutzt. */
  function keepInstallUiV159(){
    const ui=(typeof state!=='undefined'&&state&&state.ui)||{},out={};
    for(const k of ['aiDirect','exportGlobal']){
      if(Object.prototype.hasOwnProperty.call(ui,k)){
        try{out[k]=JSON.parse(JSON.stringify(ui[k]))}catch(_e){out[k]=ui[k]}
      }
    }
    return out;
  }
  function restoreInstallUiV159(saved){
    try{
      if(!saved)return;
      state.ui=state.ui||{};
      for(const k of Object.keys(saved))if(state.ui[k]===undefined)state.ui[k]=saved[k];
    }catch(_e){}
  }
  const ONLINE_LAST_CASE_STORAGE_PREFIX='betreuungsbuero.onlineLastCase.v1:';
  function onlineUserStorageId(){
    const u=window.__currentUser||{};
    if(u.id!==undefined&&u.id!==null)return `id:${u.id}`;
    if(u.username)return `user:${u.username}`;
    return 'anonymous';
  }
  function onlineLastCaseStorageKey(){
    return ONLINE_LAST_CASE_STORAGE_PREFIX+onlineUserStorageId();
  }
  function rememberLastOnlineCase(caseId){
    if(!caseId)return;
    try{sessionStorage.setItem('betreuungsbuero.lastOpenCaseId',caseId)}catch(_e){}
    if(window.__appMode==='online'){
      try{localStorage.setItem(onlineLastCaseStorageKey(),caseId)}catch(_e){}
    }
  }
  function readLastOnlineCase(){
    try{return localStorage.getItem(onlineLastCaseStorageKey())||''}catch(_e){return ''}
  }
  function activeOnlineCasesSorted(list){
    return (Array.isArray(list)?list:[])
      .filter(c=>c&&!c.archived)
      .sort((a,b)=>{
        const al=String(a.label||a.fileNumber||a.id||'');
        const bl=String(b.label||b.fileNumber||b.id||'');
        return al.localeCompare(bl,'de',{sensitivity:'base',numeric:true});
      });
  }
  function applyServerCaseToState(caseId,{stammdaten,reports,documentationEntries,contacts}){
    const _installUi=keepInstallUiV159();
    state=(typeof newState==='function'?newState():{caseData:{},reports:{},archives:[],files:{},ui:{}});
    // exportHistory ("Export- und Versandhistorie") reist im stammdaten_json-Blob des Servers mit
    // (siehe flushStammdatenSync/handleMessage unten), gehört aber inhaltlich zu state.ui, nicht zu
    // state.caseData - hier beim Zusammensetzen des lokalen state wieder herausziehen. contacts
    // kommt seit Phase 2.2 aus einer eigenen, zeilenweise synchronisierten Tabelle (siehe unten).
    // archives (Dokument-Versionsarchiv) reist seit Runde 13 ebenfalls im Blob mit - vorher
    // gingen archivierte Dokumentfassungen im Online-Modus beim Fall-Schliessen verloren.
    const {exportHistory,archives,accounting,...caseDataOnly}=stammdaten||{};
    Object.assign(state.caseData,caseDataOnly,{documentationEntries,contacts:contacts||[],derived:{}});
    state.reports=reports;
    state.archives=Array.isArray(archives)?archives:[];
    state.ui=state.ui||{};
    restoreInstallUiV159(_installUi);   /* KI-Zugangsdaten zurueck, BEVOR saveState() unten schreibt */
    state.ui.caseLoaded=true;
    state.ui.exportHistory=Array.isArray(exportHistory)?exportHistory:[];
    /* V1.59.0: Rechnungslegungs-Arbeitsstand (vierter virtueller Blob-Schluessel). MUSS vor
       normalizeState()/saveState() UND vor joinCase() laufen - joinCase zieht seine Sende-Baseline
       aus window.__accBaselineJson, das accUnpack hier stempelt. Ein fehlender/leerer Wert loescht
       state.accounting bewusst: sonst zeigte Fall B die Rechnungslegung von Fall A. */
    try{if(typeof window.__accUnpack==='function')window.__accUnpack(accounting)}catch(_e){}
    parsedMasterArchive=null;
    parsedAddressArchive=null;
    normalizeState();ensureState();deriveCaseData();
    saveState();renderCaseReview();buildStartNav();updateCaseHeader();
    window.__activeServerCaseId=caseId;
    // Nutzerwunsch Runde 12 (echter Bug): ohne dies faellt window.__activeServerCaseId bei jedem
    // Reload auf null zurueck (reiner In-Memory-Wert), waehrend state/localStorage unveraendert
    // restauriert werden - der appLoginReady-Listener unten erkannte das bisher als "Rest aus einer
    // frueheren Sitzung" und leerte die Ansicht komplett, OBWOHL der Fall serverseitig weiterhin
    // offen war/haette bleiben sollen. sessionStorage ueberlebt Reloads im Tab; localStorage merkt
    // den zuletzt geoeffneten Online-Fall zusaetzlich pro angemeldetem User fuer den naechsten Login.
    rememberLastOnlineCase(caseId);
    window.__onlineRealtime?.joinCase(caseId);
  }

  // Leere Vorlagen wie eine echte hochgeladene Datei in parsedMasterArchive/parsedAddressArchive
  // einspeisen. Im Online-Modus wird daraus NICHT geschrieben (Persistenz laeuft ueber die
  // Datenbank-Endpunkte), aber mehrere bestehende UI-Funktionen - allen voran der
  // Adressbuch-Kontakt-Editor (openAddressbookContactEditor, Zeile ~9730: "Bitte das
  // Adressverzeichnis zunächst einlesen") - pruefen schlicht, OB ein Archiv geladen ist, um
  // Kategorie-/Zeilenstruktur nachzuschlagen. Ohne diesen Schritt waere die Kontaktbearbeitung im
  // Online-Modus blockiert. Wird sowohl beim Fall-Oeffnen als auch beim Backup-Ziehen aufgerufen.
  async function loadBlankTemplatesIntoArchives(){
    const [masterTplRes,addressTplRes]=await Promise.all([
      priorityFetch('/api/templates/stammdaten',{credentials:'same-origin'}),
      priorityFetch('/api/templates/adressverzeichnis',{credentials:'same-origin'})
    ]);
    if(!masterTplRes.ok||!addressTplRes.ok)throw new Error('Leere Vorlagen konnten nicht geladen werden.');
    const serverMasterBuf=await masterTplRes.arrayBuffer();
    let addressBuf=await addressTplRes.arrayBuffer();
    // #29 Basis-Kopplung (Nutzerwunsch): den befüllten Stammdaten-Export auf die eingebettete, kuratierte
    // 10-Blatt-Vorlage stützen (x14-Dropdowns/Rahmen/Formeln + Fach-Blätter Fristen/Genehmigung/Kassenbuch/
    // Gesundheit), statt auf die alte 6-Blatt-Server-Vorlage. Die Fach-Injektoren füllen ihre Daten IN diese
    // kuratierte Struktur (Ansatz B, __fillCuratedSheet). Fällt auf die Server-Vorlage zurück, falls das Embed fehlt.
    let masterBuf=serverMasterBuf;
    try{if(typeof window.__curatedTemplateBytesAsync==='function'){const cb=await window.__curatedTemplateBytesAsync('stammdaten');if(cb&&cb.length)masterBuf=cb;}else if(typeof window.__curatedTemplateBytes==='function'){const cb=window.__curatedTemplateBytes('stammdaten');if(cb&&cb.length)masterBuf=cb;}}catch(_e){/* Fallback: Server-Vorlage */}
    try{if(typeof window.__curatedTemplateBytesAsync==='function'){const cb=await window.__curatedTemplateBytesAsync('adressverzeichnis');if(cb&&cb.length)addressBuf=cb;}else if(typeof window.__curatedTemplateBytes==='function'){const cb=window.__curatedTemplateBytes('adressverzeichnis');if(cb&&cb.length)addressBuf=cb;}}catch(_e){/* Fallback: Server-Vorlage */}
    const masterFileForClassify=new File([masterBuf],'Stammdaten.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const addressFileForClassify=new File([addressBuf],'Adressverzeichnis.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const masterClassified=await classifyWorkbook(masterFileForClassify);
    const addressClassified=await classifyWorkbook(addressFileForClassify);
    parsedMasterArchive=masterClassified.book;
    parsedAddressArchive=addressClassified.book;
    // Falldokumentations-Vorschlagslisten (Akteursgruppe/Vorgangsart/... aus dem "Daten"-Blatt)
    // auch im Online-Modus aufbauen: dokuBuildSuggestions() liest aus parsedMasterArchive und wurde
    // bisher NUR nach importMaster() (Lokal-Import) aufgerufen - online blieben die Eingabefelder
    // der Falldokumentation dadurch ohne die Excel-Wertelisten (gemeldete Pruefanfrage). Die
    // Blanko-Vorlage enthaelt das "Daten"-Blatt mit allen Listen (verifiziert).
    try{await window.dokuBuildSuggestions?.()}catch(_e){/* Vorschlaege sind optional */}
    // Stammdaten-Feldvorschläge (Ort/PLZ/Nationalität/Anrede/Titel/Religion/… aus den Excel-Wertelisten)
    // ebenfalls im Online-Modus aufbauen - wurden bisher NUR nach importMaster() (Lokal-Import) gebaut,
    // wodurch online fast alle Stammdaten-Felder ohne Vorschläge blieben (nur die statische Kategorie).
    try{await window.__buildStammdatenSuggestions?.()}catch(_e){/* Vorschlaege sind optional */}
    return {masterBuf,addressBuf};
  }

  // "Reinladen" (ersetzt das bisherige reine "Öffnen"): liest, wenn vorhanden, aus dem beim Login
  // vorab befuellten Cache (window.__onlineCaseCache) - dadurch kein Server-Wartefetch mehr im
  // Normalfall, sondern eine quasi verzoegerungsfreie Uebernahme. Nur wenn der Fall (noch) nicht
  // gecacht ist (z.B. gerade erst angelegt/migriert, oder der Cache-Aufbau laeuft noch), wird
  // einmalig frisch vom Server nachgeladen und dabei gleich in den Cache uebernommen.
  async function openServerCase(caseId,label){
    const fallLadeStart=(window.performance&&typeof performance.now==='function')?performance.now():0;
    try{
      // Vor dem Umschalten die noch anstehenden (debounced) Änderungen des AKTUELL geladenen Falls
      // garantiert sichern - sonst gehen Edits, die < 600 ms vor dem Wechsel erfolgten, verloren bzw.
      // würden gegen den falschen Fall diffen. Schützt jeden Fallwechsler (Genehmigungen, Adressbuch,
      // Fristen). Beim Erstladen (currentCaseId=null) ist der Flush ein No-op.
      if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();
      let cached=window.__onlineCaseCache.get(caseId);
      /* V1.59.1 (F2): Der Vorlade-Cache traegt den Rechnungslegungs-Arbeitsbereich bewusst nicht
         mit (siehe addCaseToCache). Ist er dort vermerkt, wird der Fall hier einmal frisch geholt -
         derselbe, bewaehrte Weg wie bei einem Cache-Fehltreffer, nur eben genau dann, wenn die
         Daten wirklich gebraucht werden. Faelle ohne Rechnungslegung laufen unveraendert aus dem
         Cache. */
      const accNachzuladen=!!(cached&&cached.accDropped);
      if(!cached||accNachzuladen){
        const data=await fetchCaseState(caseId);
        /* Aktenzeichen mitnehmen (Nutzerfund 30.08.2026): Ohne Vor-Eintrag im Cache stand hier
           fileNumber:undefined - genau beim Fall, den der Login sofort öffnet, und der Vorlader
           füllt ihn danach nicht mehr nach. Erst aus der Fallliste, sonst aus den Stammdaten. */
        let azNeu=String((cached&&cached.fileNumber)||'').trim();
        if(!azNeu)try{azNeu=String(((serverCases||[]).find(c=>String(c&&c.id)===String(caseId))||{}).fileNumber||'').trim();}catch(_e){}
        if(!azNeu)try{azNeu=String((((data&&data.stammdaten&&data.stammdaten.care)||{}).fileNumber)||'').trim();}catch(_e){}
        cached={label:(cached&&cached.label)||label,fileNumber:azNeu,data,loadedAt:Date.now(),accDropped:false};
        window.__onlineCaseCache.set(caseId,cached);
      }
      applyServerCaseToState(caseId,cached.data);
      /* Nacharbeit 06.09.2026 P2 (Fund 12): Betreuer:in des Falls sofort nachladen und den Briefkopf-Cache
         leeren, damit die persönliche Anpassung schon beim ersten Export nur im eigenen Fall wirkt
         (der Cache wurde bisher nur bei der Unterschriftsoption „caregiver“ gewärmt). */
      try{window.__briefkopfInvalidieren?.();}catch(_e){}
      /* Befund 10 (Nacharbeit 06.09.2026, bewusst nicht umgebaut): ohne Bearbeitungsrecht antwortet
         /api/signatures/case/:id still mit 403 (Cache caregiver:null) - die Schranke läuft dann über Fallfeld+Register. */
      try{
        const bkWarm=window.__sigStore?.ensureCaregiver?.(caseId,true);
        if(bkWarm&&typeof bkWarm.then==='function')bkWarm.then(()=>{try{window.__briefkopfInvalidieren?.();}catch(_e){}}).catch(()=>{});
      }catch(_e){}
      // Nutzerwunsch: "Öffne ich einen Fall, wird das Adressbuch nicht mitgeöffnet" - echter Bug.
      // applyServerCaseToState() befuellt state.caseData.contacts korrekt, aber nichts in dieser
      // Kette rief bisher phase5UpdateAddressButtons() erneut auf, wodurch der Sidebar-Button auf
      // seinem Vor-Öffnen-Zustand ("nicht geladen") stehen blieb. Gleiches Muster wie switchToCase()
      // im Lokal-Modus (dort bereits korrekt behoben, siehe dortiger Kommentar).
      window.phase5UpdateAddressButtons?.();
      try{await loadBlankTemplatesIntoArchives()}catch(archiveError){console.error(archiveError)}
      /* Nutzerbefund 2026-07-21: Meldung „Fall ‚undefined‘ geladen." Mehrere Aufrufer uebergeben
         nur die id und KEIN Label (z. B. der Adressbuch-Fallwechsler __abSwitchCase ruft
         open(id)). Statt jeden Aufrufer einzeln zu flicken, den Namen hier zentral aus dem soeben
         geladenen Fall ableiten - und ihn gleich im Cache nachtragen, damit auch andere Anzeigen
         (Fallliste, Gesamtsicherung) nicht auf einem leeren Label sitzen bleiben. */
      let anzeigeName=String(label||cached.label||'').trim();
      if(!anzeigeName){
        try{
          const p=(state&&state.caseData&&state.caseData.person)||{};
          anzeigeName=[p.lastName,p.firstName].filter(Boolean).join(', ')
                      ||String((typeof fullName==='function'&&fullName())||'').trim();
        }catch(_e){}
      }
      try{if(anzeigeName&&!cached.label)cached.label=anzeigeName;}catch(_e){}
      toast(anzeigeName?`Fall „${anzeigeName}“ geladen.`:'Fall geladen.');
      try{
        const fallAnfragen=performance.getEntriesByType('resource').filter(entry=>entry.startTime>=fallLadeStart&&String(entry.name||'').includes('/api/')).length;
        console.info('[Fall-Laden] '+fallAnfragen+' API-Anfragen (Ziel: rund 10 statt 44).');
      }catch(_messfehler){}
    }catch(error){
      console.error(error);
      toast('Fall konnte nicht geladen werden: '+error.message);
      throw error;
    }
    await renderServerCasesPanel();
  }

  // Nutzerwunsch: "Neuen Fall anlegen" fragte bisher nur eine einzelne, freie Bezeichnung per
  // prompt() ab - das Minimum, um einen Fall sinnvoll zu eroeffnen, sind Nachname/Vorname/
  // Geburtsdatum/Aktenzeichen, direkt in die Stammdaten uebernommen (sonst startet jeder neue Fall
  // mit komplett leerer Stammdatenansicht, was beim "Öffnen" verwirrend wirkt). Das Formular nutzt
  // das gemeinsame #modal und merkt sich den vorherigen Inhalt, da "Neuen Fall anlegen" sowohl aus
  // der Falladministration als auch aus dem Admin-Panel-Tab "Fälle" heraus aufrufbar ist.
  let newCaseReturnState=null,editCaseId=null;
  function newCaseFormHTML(prefill){
    const p=prefill||{};
    const edit=!!p.editId;
    let startIso='';{const _s=String(p.startDate||'');const _m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(_s);if(_m)startIso=_m[3]+'-'+_m[2]+'-'+_m[1];else if(/^\d{4}-\d{2}-\d{2}$/.test(_s))startIso=_s;}
    return `<div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
      <div class="review-field"><label>Nachname *</label><input id="newCaseLastName" value="${escAttr(p.lastName||'')}"></div>
      <div class="review-field"><label>Vorname *</label><input id="newCaseFirstName" value="${escAttr(p.firstName||'')}"></div>
      <div class="review-field"><label>Geburtsdatum</label><input id="newCaseBirthDate" placeholder="TT.MM.JJJJ" value="${escAttr(p.birthDate||'')}"></div>
      <div class="review-field"><label>Aktenzeichen</label><input id="newCaseFileNumber" value="${escAttr(p.fileNumber||'')}"></div>
      <div class="review-field"><label>Betreuung seit</label><input type="date" id="newCaseStartDate" value="${startIso}"><div class="sug-hint" style="margin:3px 0 0">Basis für gesetzliche Fristvorschläge.</div></div>
      ${edit?'':`<div class="review-field"><label>Gesetzliche Fristen</label><select id="newCaseLegalDeadlineMode"><option value="suggest" selected>nur vorschlagen</option><option value="create">direkt übernehmen</option></select><div class="sug-hint" style="margin:4px 0 0;line-height:1.25">Vorschläge erscheinen im Fristenmenü. Bei Übernahme werden Kalender/Aufgaben und Wiederholungen mit angelegt.</div></div>`}
    </div>
    <div class="button-row" style="margin-top:10px">
      <button type="button" class="btn" onclick="window.__onlineCaseSync.${edit?'submitEditCase':'submitNewCase'}()">${edit?'Speichern':'Anlegen'}</button>
      <button type="button" class="btn secondary" onclick="window.__onlineCaseSync.cancelNewCase()">Abbrechen</button>
    </div>`;
  }

  /* Ein Formular ueber die Falladministration legen - aber NICHT ueber die ganze Schale.
     Eingebettet (Einstellungsmenue, Admin-Panel) ist #modalBody die komplette Einstellungs-
     Oberflaeche. Sie liess sich zwar als Zeichenkette sichern und zuruecklegen, doch der
     zurueckgelegte Baum hat keine der per addEventListener gesetzten Bindungen mehr: Am
     Pruefstand sah die Schale nach "Neuen Fall anlegen" -> "Abbrechen" unversehrt aus, die
     linke Navigation reagierte aber auf keinen Klick mehr (Klick auf "Bürostammdaten" liess
     den Titel auf "Datenadministration" stehen; frisch geoeffnet wechselt derselbe Klick).
     Deshalb ersetzt das Formular nur den eingebetteten Baustein #adminDataAdminBody - der
     traegt ausschliesslich inline-Handler und uebersteht das Zuruecklegen unbeschadet.
     Gleiches Muster fuer das Importformular (askMigrationCaseInfo/closeMigForm). */
  function caseFormOeffnen(titel,inhalt){
    /* Nur wenn der eingebettete Baustein WIRKLICH auf dem Bildschirm liegt. Ueber die
       Befehlsliste ("Neuen Fall anlegen") laesst sich das Formular auch aufrufen, waehrend
       ein frueher geoeffnetes, inzwischen verstecktes Einstellungsmenue den Knoten noch im
       Baum haelt - das Formular liefe dann ins Unsichtbare. getClientRects() ist leer,
       sobald der Knoten oder ein Vorfahr nicht dargestellt wird. */
    const kandidat=document.getElementById('adminDataAdminBody');
    const eingebettet=(kandidat&&kandidat.getClientRects().length)?kandidat:null;
    const wirt=eingebettet||document.getElementById('modalBody');
    const modalTitle=document.getElementById('modalTitle');
    const stand={title:modalTitle.textContent,body:wirt.innerHTML,eingebettet:!!eingebettet};
    if(!eingebettet&&cmActive()&&cmVisible())stand.mobile={archive:CM.archive,screen:CM.screen,id:CM.id};
    /* Eingebettet bleibt der Dialogtitel "Einstellungen" - der Name des Formulars gehoert
       dann als Ueberschrift an den Baustein, sonst stuende das Formular ohne Bezeichnung da. */
    if(!eingebettet)modalTitle.textContent=titel;
    wirt.innerHTML=(eingebettet?`<h4 class="set-abschnitt2" style="margin-top:0">${titel}</h4>`:'')+inhalt;
    document.getElementById('modal').classList.remove('hidden');
    if(eingebettet)try{wirt.scrollIntoView({block:'start'})}catch(_e){}
    if(stand.mobile)cmAdoptForm(titel,wirt,stand);
    return stand;
  }
  function caseFormZurueck(stand){
    if(!stand)return;
    if(stand.mobile)return cmReturn(stand);
    document.getElementById('modalTitle').textContent=stand.title;
    const wirt=stand.eingebettet?document.getElementById('adminDataAdminBody'):document.getElementById('modalBody');
    if(!wirt)return;
    wirt.innerHTML=stand.body;
    /* Ein gesetzter Haken ist eine DOM-Eigenschaft, kein Attribut - er steht nicht im
       gesicherten Markup. Ohne diese Zeilen kaeme die Tabelle ohne Haken zurueck, waehrend
       der Sammelknopf sie weiter mitzaehlt ("Ausgewählte archivieren (1)" ueber lauter leeren
       Kaestchen). Wahrheit ist der Auswahlsatz, nicht das Markup. */
    wirt.querySelectorAll('[data-wahl-fall]').forEach(k=>{k.checked=caseAdminSelected.has(k.getAttribute('data-wahl-fall'))});
    wirt.querySelectorAll('[data-wahl-archiv]').forEach(k=>{k.checked=caseArchivSelected.has(k.getAttribute('data-wahl-archiv'))});
  }
  function openCaseForm(prefill){
    editCaseId=prefill&&prefill.editId||null;
    newCaseReturnState=caseFormOeffnen(editCaseId?'Fall umbenennen':'Neuen Fall anlegen',newCaseFormHTML(prefill));
    requestAnimationFrame(()=>{try{
      const sel=document.getElementById('newCaseLegalDeadlineMode');
      const ref=document.getElementById('newCaseFileNumber')||document.getElementById('newCaseFirstName');
      if(sel&&ref){
        const h=ref.getBoundingClientRect().height;
        sel.style.height=h+'px';sel.style.minHeight=h+'px';sel.style.boxSizing='border-box';
        sel.style.padding='7px';sel.style.lineHeight='normal';
      }
    }catch(_e){}});
    document.getElementById('newCaseLastName')?.focus();
  }

  function createServerCase(){
  if(demoSperre())return;
    if(!canManageCases()){toast('Keine Berechtigung, neue Fälle anzulegen.');return}
    openCaseForm(null);
  }

  function restoreCaseFormReturn(){
    editCaseId=null;
    if(!newCaseReturnState)return;
    caseFormZurueck(newCaseReturnState);
    newCaseReturnState=null;
  }
  // Nach einer Fall-Aenderung (Umbenennen) die aufrufende Oberflaeche frisch nachladen: das
  // Falladministration-Modal (renderServerCasesPanel) UND - falls das Admin-Panel offen ist - dessen
  // Fälle-Tab. Der zuvor per restoreCaseFormReturn() eingesetzte Snapshot zeigt sonst den alten Namen.
  async function refreshAfterCaseChange(){
    await renderServerCasesPanel();
    if(document.querySelector('.admin-shell')&&window.__adminPanel&&window.__adminPanel.switchTab){
      try{await window.__adminPanel.switchTab('cases');}catch(_e){/* Admin-Panel evtl. geschlossen */}
    }
  }
  function cancelNewCase(){
    restoreCaseFormReturn();
  }

  // Nutzerwunsch: "Umbenennen" soll dasselbe Formular wie "Fall anlegen" oeffnen, nur mit den
  // vorbefuellten Daten - statt zweier nackter prompt()-Dialoge. Speichert Bezeichnung/Aktenzeichen
  // (PATCH /api/cases/:id) UND die Stammdaten-Person (Nachname/Vorname/Geburtsdatum), damit sich
  // Kopfzeile und Adressfeld konsistent mitaendern.
  async function submitEditCase(){
  if(demoSperre())return;
    const caseId=editCaseId;
    if(!caseId){toast('Kein Fall zum Bearbeiten ausgewählt.');return}
    const lastName=document.getElementById('newCaseLastName').value.trim();
    const firstName=document.getElementById('newCaseFirstName').value.trim();
    const birthDate=document.getElementById('newCaseBirthDate').value.trim();
    const fileNumber=document.getElementById('newCaseFileNumber').value.trim();
    const _sRaw=(document.getElementById('newCaseStartDate')||{}).value||'';
    let startDE='';{const _m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(_sRaw);if(_m)startDE=_m[3]+'.'+_m[2]+'.'+_m[1];else if(/^\d{2}\.\d{2}\.\d{4}$/.test(_sRaw))startDE=_sRaw;}
    if(!lastName||!firstName){toast('Bitte Vor- und Nachname angeben.');return}
    const label=`${lastName}, ${firstName}`;
    try{
      const res=await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,fileNumber})});
      if(!res.ok){const data=await res.json().catch(()=>({}));toast(data.error||'Fall konnte nicht gespeichert werden.');return}
    }catch(_e){toast('Server nicht erreichbar.');return}
    // Stammdaten-Person mitpflegen (gleiche Feldnamen wie beim Anlegen/Excel-Import).
    const patches=[{path:'person.lastName',value:lastName},{path:'person.firstName',value:firstName},{path:'person.birthDate',value:birthDate},{path:'care.fileNumber',value:fileNumber}];
    patches.push({path:'care.startDate',value:startDE});
    try{
      const result=await fetch(`/api/cases/${caseId}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});
      if(!result.ok){toast('Die Fallbezeichnung wurde gespeichert, die Stammdaten jedoch nicht. Bitte erneut speichern.');return;}
    }catch(_e){toast('Die Fallbezeichnung wurde gespeichert, die Stammdaten jedoch nicht. Bitte erneut speichern.');return;}
    toast(`Fall „${label}“ gespeichert.`);
    restoreCaseFormReturn();
    await refreshAfterCaseChange();
    // Wenn der bearbeitete Fall gerade geoeffnet ist, ihn neu laden, damit Kopfzeile/Adressfeld die
    // geaenderten Namensdaten sofort zeigen.
    if(window.__activeServerCaseId===caseId){
      try{await openServerCase(caseId,label);}catch(_e){/* optional */}
    }
  }

  async function submitNewCase(){
  if(demoSperre())return;
    const legalDeadlineMode=(document.getElementById('newCaseLegalDeadlineMode')||{}).value||'suggest';

    const lastName=document.getElementById('newCaseLastName').value.trim();
    const firstName=document.getElementById('newCaseFirstName').value.trim();
    const birthDate=document.getElementById('newCaseBirthDate').value.trim();
    const fileNumber=document.getElementById('newCaseFileNumber').value.trim();
    const _sRaw=(document.getElementById('newCaseStartDate')||{}).value||'';
    let startDE='';{const _m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(_sRaw);if(_m)startDE=_m[3]+'.'+_m[2]+'.'+_m[1];else if(/^\d{2}\.\d{2}\.\d{4}$/.test(_sRaw))startDE=_sRaw;}
    if(!lastName||!firstName){toast('Bitte Vor- und Nachname angeben.');return}
    const label=`${lastName}, ${firstName}`;
    let res,data;
    try{
      res=await fetch('/api/cases',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,fileNumber})});
      data=await res.json().catch(()=>({}));
    }catch(_e){toast('Server nicht erreichbar.');return}
    if(!res.ok){toast(data.error||'Fall konnte nicht angelegt werden.');return}
    const caseId=data.case.id;
    // Minimaldaten direkt in die Stammdaten uebernehmen (person.lastName/firstName/birthDate,
    // dieselben Feldnamen wie beim Excel-Import, siehe extractMaster). Ein Fehlschlag hier soll die
    // Fallanlage selbst nicht rueckgaengig machen - Stammdaten koennen notfalls manuell ergaenzt
    // werden, der Fall existiert bereits serverseitig.
    const patches=[{path:'person.lastName',value:lastName},{path:'person.firstName',value:firstName},{path:'care.fileNumber',value:fileNumber}];
    if(birthDate)patches.push({path:'person.birthDate',value:birthDate});
    if(startDE)patches.push({path:'care.startDate',value:startDE});
    let stammdatenSaved=true;
    try{
      const result=await fetch(`/api/cases/${caseId}/stammdaten`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({patches})});
      stammdatenSaved=result.ok;
    }catch(_e){stammdatenSaved=false;}
    newCaseReturnState?.mobileGuard?.release();
    newCaseReturnState=null;
    if(window.__adminPanel?.close)window.__adminPanel.close();
    toast(stammdatenSaved?`Fall „${label}“ angelegt.`:`Fall „${label}“ angelegt. Die Stammdaten konnten nicht vollständig gespeichert werden; bitte im Fall ergänzen.`);
    await openServerCase(caseId,label);
    if(startDE&&legalDeadlineMode==='create'){try{
      if(typeof state!=='undefined'&&state&&state.caseData){state.caseData.care=state.caseData.care||{};if(!state.caseData.care.startDate)state.caseData.care.startDate=startDE;}
      if(typeof window.__remGenDeadlines==='function')window.__remGenDeadlines();
      if(typeof window.__startGenDeadlines==='function')window.__startGenDeadlines();
    }catch(_e){}}
  }

  function ensureMigrateInputs(){
    if(document.getElementById('onlineMigrateMasterInput'))return;
    document.body.insertAdjacentHTML('beforeend',
      '<input id="onlineMigrateMasterInput" type="file" data-mobile-source-direct="1" accept=".xlsx,.xlsm" hidden>'+
      '<input id="onlineMigrateAddressInput" type="file" data-mobile-source-direct="1" accept=".xlsx,.xlsm" hidden>'+
      '<input id="onlineMigrateJsonInput" type="file" data-mobile-source-direct="1" accept=".json" hidden>'+
      '<input id="onlineMigrateZipInput" type="file" data-mobile-source-direct="1" accept=".zip" hidden>'+
      '<input id="onlineMigrateFolderInput" type="file" data-mobile-source-direct="1" webkitdirectory directory multiple hidden>'
    );
  }

  function pickFile(input){
    return new Promise((resolve)=>{
      input.onchange=()=>resolve(input.files[0]||null);
      input.click();
    });
  }

  // Gemeinsamer Abschluss fuer alle Migrationswege (einzelne Dateien, Einzelfall-ZIP,
  // Komplettsicherung-ZIP): state.caseData/state.reports sind zu diesem Zeitpunkt bereits ueber die
  // unveraenderten importMaster/importAddress/importProject-Funktionen befuellt - hier nur noch der
  // Server-seitige Fall anlegen + migrieren. Gibt bei Erfolg die neue caseId zurueck, sonst null.
  async function migrateCurrentStateAsServerCase(label,opts){
  if(demoSperre())return null;
    opts=opts||{};
    const fileNumber=state.caseData?.care?.fileNumber||'';
    let caseId=null;
    // Nutzerwunsch Runde 13: Dopplungs-Abgleich vor dem Anlegen - Name/Aktenzeichen gegen bereits
    // vorhandene Faelle pruefen, dem Nutzer mit Empfehlung die Wahl lassen (Datenbank behalten vs.
    // Import uebernehmen). "Import uebernehmen" migriert in den BESTEHENDEN Fall hinein (kein
    // Duplikat), "Datenbank behalten" ueberspringt den Import fuer diesen Fall vollstaendig.
    if(!opts.skipDuplicateCheck){
      const existing=await findDuplicateCase(label,fileNumber);
      if(existing){
        const choice=await resolveDuplicateChoice(existing,label,fileNumber,opts.sourceLastModified);
        if(!choice||choice==='cancel'){toast(`„${label}“: Import übersprungen.`);return null}
        if(choice==='keepExisting'){toast(`„${label}“: Datenbankversion beibehalten.`);return existing.id}
        caseId=existing.id;
      }
    }
    if(!caseId){
      let res,data;
      try{
        res=await fetch('/api/cases',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label:label.trim(),fileNumber})});
        data=await res.json().catch(()=>({}));
      }catch(_e){toast('Server nicht erreichbar.');return null}
      if(!res.ok){toast(data.error||`Fall „${label}“ konnte nicht angelegt werden.`);return null}
      caseId=data.case.id;
    }

    const {documentationEntries,contacts,derived,...stammdatenOnly}=state.caseData||{};
    // exportHistory kommt (falls eine JSON-Sicherung mit eingelesen wurde) aus state.ui, nicht aus
    // state.caseData - siehe applyServerCaseToState oben fuer die Gegenrichtung beim Laden.
    stammdatenOnly.exportHistory=Array.isArray(state.ui?.exportHistory)?state.ui.exportHistory:[];
    // archives (Dokument-Versionsarchiv) reist ebenfalls im Blob mit (Runde 13).
    stammdatenOnly.archives=Array.isArray(state.archives)?state.archives:[];
    /* V1.59.0: state.accounting liegt AUSSERHALB von state.caseData und fiel bei der Migration
       lokal->online bisher still heraus - wer einen lokal bearbeiteten Fall migrierte, verlor
       seine komplette Rechnungslegung. */
    try{if(typeof window.__accPack==='function'){const accPacked=window.__accPack();if(accPacked)stammdatenOnly.accounting=accPacked;}}catch(_e){}
    const reports=Object.entries(state.reports||{}).map(([reportId,d])=>({reportId,data:d}));
    const dokuEntries=(documentationEntries||[]).map(({id,...rest})=>rest);
    const contactsPayload=(contacts||[]).map(({id,...rest})=>rest);
    try{
      const migRes=await fetch(`/api/cases/${caseId}/migrate`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({stammdaten:stammdatenOnly,reports,dokuEntries,contacts:contactsPayload})});
      if(!migRes.ok){const errData=await migRes.json().catch(()=>({}));toast(errData.error||`Migration von „${label}“ fehlgeschlagen.`);return null}
    }catch(_e){toast('Server nicht erreichbar.');return null}
    return caseId;
  }

  function freshMigrationState(){
    // Frischer Start-Zustand fuer die Migration, unabhaengig von einem evtl. zuletzt lokal
    // geladenen Fall - importMaster/importAddress/importProject sind dieselben, unveraenderten
    // Funktionen wie im Lokal-Modus.
    const _installUiMig=keepInstallUiV159();
    state=(typeof newState==='function'?newState():{caseData:{},reports:{},archives:[],files:{},ui:{}});
    restoreInstallUiV159(_installUiMig);   /* KI-Zugangsdaten ueberleben auch die Migration */
    parsedMasterArchive=null;parsedAddressArchive=null;
  }

  // Nutzerwunsch: der Einzelfallimport soll dasselbe Formular wie "Neuen Fall anlegen" nutzen
  // (Nachname/Vorname/Geburtsdatum/Aktenzeichen) statt eines nackten prompt()-Dialogs. Nach dem
  // Einlesen der Datei sind diese Felder aus den Stammdaten bereits bekannt und werden vorbefuellt.
  let migResolver=null,migReturnState=null;
  function migrationCaseFormHTML(p){
    return `<p class="status-line" style="margin-bottom:10px">Bitte die Stammdaten des zu importierenden Falls prüfen. Vor- und Nachname wurden aus der eingelesenen Datei übernommen.</p>
    <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
      <div class="review-field"><label>Nachname *</label><input id="migCaseLastName" value="${escAttr(p.lastName||'')}"></div>
      <div class="review-field"><label>Vorname *</label><input id="migCaseFirstName" value="${escAttr(p.firstName||'')}"></div>
      <div class="review-field"><label>Geburtsdatum</label><input id="migCaseBirthDate" placeholder="TT.MM.JJJJ" value="${escAttr(p.birthDate||'')}"></div>
      <div class="review-field"><label>Aktenzeichen</label><input id="migCaseFileNumber" value="${escAttr(p.fileNumber||'')}"></div>
    </div>
    <div class="button-row" style="margin-top:10px">
      <button type="button" class="btn" onclick="window.__onlineCaseSync.__migConfirm()">Fall importieren</button>
      <button type="button" class="btn secondary" onclick="window.__onlineCaseSync.__migCancel()">Abbrechen</button>
    </div>`;
  }
  function askMigrationCaseInfo(defaults){
    return new Promise(resolve=>{
      migResolver=resolve;
      migReturnState=caseFormOeffnen('Fall importieren',migrationCaseFormHTML(defaults||{}));
      document.getElementById('migCaseLastName')?.focus();
    });
  }
  function closeMigForm(){
    if(!migReturnState)return;
    caseFormZurueck(migReturnState);
    migReturnState=null;
  }
  function migConfirm(){
    const lastName=document.getElementById('migCaseLastName').value.trim();
    const firstName=document.getElementById('migCaseFirstName').value.trim();
    const birthDate=document.getElementById('migCaseBirthDate').value.trim();
    const fileNumber=document.getElementById('migCaseFileNumber').value.trim();
    if(!lastName||!firstName){toast('Bitte Vor- und Nachname angeben.');return}
    closeMigForm();
    const r=migResolver;migResolver=null;
    r&&r({label:`${lastName}, ${firstName}`,lastName,firstName,birthDate,fileNumber});
  }
  function migCancel(){closeMigForm();const r=migResolver;migResolver=null;r&&r(null);}
  // Uebernimmt die (ggf. korrigierten) Formularwerte in den geparsten Zustand, damit der angelegte
  // Fall und die migrierten Stammdaten zur eingegebenen Bezeichnung passen.
  function applyMigrationInfoToState(info){
    if(!state.caseData)return;
    state.caseData.person=state.caseData.person||{};
    state.caseData.person.lastName=info.lastName;
    state.caseData.person.firstName=info.firstName;
    if(info.birthDate)state.caseData.person.birthDate=info.birthDate;
    state.caseData.care=state.caseData.care||{};
    state.caseData.care.fileNumber=info.fileNumber;
  }
  function migrationDefaultsFromState(){
    const p=state.caseData?.person||{},c=state.caseData?.care||{};
    return {lastName:p.lastName||'',firstName:p.firstName||'',birthDate:p.birthDate||'',fileNumber:c.fileNumber||''};
  }

  // Liest genau EINEN Fall (kein Unterordner-Fallwechsel) aus einer flachen ZIP-Dateiliste ein -
  // wiederverwendet dieselbe Klassifizierung wie importBackupZip()/importMultiCaseBackupZip() im
  // Lokal-Modus, statt eine eigene Parsing-Logik zu bauen. "archive" muss nur read(name) anbieten -
  // dieselbe Funktion liest daher sowohl echte ZIP-Archive (XLSX.open) als auch die neue, per Ordner-
  // Auswahl (webkitdirectory) zusammengestellte archiveReaderFromFileList()-Huelle (Nutzerwunsch
  // Runde 13, Einzelfall-/Mehrfall-/Gesamtimport auch per Ordner statt nur ZIP). Optionales
  // archive.fileFor(name) liefert das echte File-Objekt zurueck (nur beim Ordner-Weg vorhanden) -
  // daraus wird das juengste lastModified-Datum ermittelt, als Naeherung fuer "Bearbeitungsdatum"
  // der Importquelle (fuer den Dopplungs-Abgleich in migrateCurrentStateAsServerCase()).
  async function importSingleCaseFromZipNames(archive,names){
    const jsonName=names.find(n=>/\.json$/i.test(n));
    const xlsxNames=names.filter(n=>/\.xls(x|m)$/i.test(n));
    let master=null,address=null,latestModified=0;
    for(const name of xlsxNames){
      const bytes=await archive.read(name);if(!bytes)continue;
      const asFile=new File([bytes],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      if(archive.fileFor){const rf=archive.fileFor(name);if(rf&&rf.lastModified>latestModified)latestModified=rf.lastModified}
      try{const c=await classifyWorkbook(asFile);if(c.isMaster&&!master)master={file:asFile,book:c.book};else if(c.isAddress&&!address)address={file:asFile,book:c.book}}catch(e){console.warn(name,e)}
    }
    let jsonImported=false;
    if(jsonName){
      const bytes=await archive.read(jsonName);
      if(bytes){const asFile=new File([bytes],jsonName,{type:'application/json'});try{jsonImported=(await importProject(asFile))!==false}catch(e){console.warn(e)}}
    }
    if(master)await importMaster(master.file,master.book);
    if(address)await importAddress(address.file,address.book);
    return {hasMaster:!!master,hasAddress:!!address,jsonImported,latestModified:latestModified||null};
  }

  /* Nutzerwunsch 26.08.2026: Eine JSON-Datensicherung reicht ALLEIN zum Einlesen eines Falls.
     Sie traegt mehr als das Excel-Paar - Stammdaten, Kontakte, Falldokumentation, Berichte UND
     Archivstaende. Dass ausgerechnet sie bisher nur als Zugabe zu Stammdaten- UND Adress-
     verzeichnis-Excel zaehlte, war eine willkuerliche Huerde: Wer eine Fallsicherung hatte,
     musste sie erst durch den Lokalmodus schleusen, um sie auf den Server zu bekommen.
     Seither gilt fuer ALLE Importwege dieselbe Regel. */
  function fallQuelleReicht(erg){
    return !!(erg && (erg.jsonImported || (erg.hasMaster && erg.hasAddress)));
  }
  const FALL_QUELLE_FEHLT='Keine lesbare Quelle gefunden: Es braucht entweder eine JSON-Datensicherung ODER Stammdaten und Adressverzeichnis als Excel.';

  // Baut aus einer webkitdirectory-FileList (Ordnerauswahl) eine archive-artige Huelle mit
  // relativen Pfaden als "Namen" (analog zu Object.keys(zipArchive.entries)) - ermoeglicht denselben
  // Code (importSingleCaseFromZipNames/migrateCaseFolders) fuer ZIP- UND Ordner-Import (Nutzerwunsch
  // Runde 13: alle drei Importarten sollen sowohl "Import Ordner" als auch "Import ZIP" anbieten).
  function archiveReaderFromFileList(files){
    const map=new Map();
    [...files].forEach(f=>{map.set(f.webkitRelativePath||f.name,f)});
    return {
      names:[...map.keys()],
      read:async(name)=>{const f=map.get(name);return f?new Uint8Array(await f.arrayBuffer()):null},
      fileFor:(name)=>map.get(name)
    };
  }
  function pickFolderFiles(input){
    return new Promise((resolve)=>{
      input.onchange=()=>resolve(input.files&&input.files.length?[...input.files]:null);
      input.click();
    });
  }

  // Gemeinsame Schleife fuer Mehrfall-/Gesamtimport (ZIP UND Ordner) - migriert je Eintrag in
  // folderEntries ({prefix,label}) genau einen Fall ueber migrateCurrentStateAsServerCase(), optional
  // anschliessend als archiviert markiert (fuer den Archiv/-Zweig des Gesamtimports).
  async function migrateCaseFolders(reader,folderEntries,opts){
    opts=opts||{};
    let migratedCount=0,skippedCount=0;
    const notes=[];
    for(const {prefix,label} of folderEntries){
      const p=prefix.endsWith('/')?prefix:prefix+'/';
      const names=reader.names.filter(n=>n.startsWith(p)&&!n.slice(p.length).includes('/'));
      const prefixedReader={read:(name)=>reader.read(p+name),fileFor:reader.fileFor?(name)=>reader.fileFor(p+name):undefined};
      const bareNames=names.map(n=>n.slice(p.length));
      freshMigrationState();
      try{
        const quelle=await importSingleCaseFromZipNames(prefixedReader,bareNames);
        const latestModified=quelle.latestModified;
        if(!fallQuelleReicht(quelle)){notes.push(`„${label}“: weder JSON-Datensicherung noch Stammdaten+Adressverzeichnis`);skippedCount++;continue}
        const caseId=await migrateCurrentStateAsServerCase(label,{sourceLastModified:latestModified});
        if(caseId){
          migratedCount++;
          if(opts.archived){
            try{await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})})}catch(_e){}
          }
        }else skippedCount++;
      }catch(error){console.warn(error);notes.push(`„${label}“ konnte nicht gelesen werden`);skippedCount++}
    }
    freshMigrationState();
    return {migratedCount,skippedCount,total:folderEntries.length,notes};
  }

  // Dopplungs-Erkennung (Nutzerwunsch Runde 13): vor dem Anlegen eines neuen Server-Falls per
  // Name/Aktenzeichen gegen die bereits vorhandenen (nicht-archivierten) Faelle abgleichen. Die
  // Empfehlung orientiert sich am Bearbeitungsdatum: stammdatenUpdatedAt des DB-Falls vs. das
  // lastModified-Datum der Importquelle (Datei/ZIP) - je juenger, desto eher die empfohlene Wahl.
  async function findDuplicateCase(label,fileNumber){
    try{
      const res=await fetch('/api/cases',{credentials:'same-origin'});
      if(!res.ok)return null;
      const data=await res.json();
      const norm=s=>(s||'').trim().toLowerCase();
      const nLabel=norm(label),nFile=norm(fileNumber);
      return (data.cases||[]).find(c=>!c.archived&&((nLabel&&norm(c.label)===nLabel)||(nFile&&norm(c.fileNumber)===nFile)))||null;
    }catch(_e){return null}
  }
  function duplicateChoiceRecommendation(existing,sourceLastModified){
    const dbTime=existing.stammdatenUpdatedAt?new Date(existing.stammdatenUpdatedAt.replace(' ','T')):null;
    const srcTime=sourceLastModified?new Date(sourceLastModified):null;
    if(dbTime&&srcTime)return srcTime>dbTime?'useImport':'keepExisting';
    if(srcTime&&!dbTime)return'useImport';
    return'keepExisting';
  }
  function resolveDuplicateChoice(existing,label,fileNumber,sourceLastModified){
    return new Promise((resolve)=>{
      const rec=duplicateChoiceRecommendation(existing,sourceLastModified);
      const recText=rec==='useImport'?'Import übernehmen (Importquelle wirkt aktueller)':'Datenbankversion behalten (Datenbank wirkt aktueller oder gleich aktuell)';
      const dbInfo=`${existing.label||'(ohne Bezeichnung)'} · Aktenzeichen: ${existing.fileNumber||'—'} · zuletzt bearbeitet: ${existing.stammdatenUpdatedAt?new Date(existing.stammdatenUpdatedAt.replace(' ','T')).toLocaleString('de-DE'):'unbekannt'}`;
      const impInfo=`${label} · Aktenzeichen: ${fileNumber||'—'} · Quelle bearbeitet: ${sourceLastModified?new Date(sourceLastModified).toLocaleString('de-DE'):'unbekannt'}`;
      const overlay=document.createElement('div');
      overlay.className='dup-resolve-overlay';
      overlay.innerHTML=`<div class="dup-resolve-box">
        <h3>Mögliche Dopplung erkannt</h3>
        <p>Ein nicht-archivierter Fall mit übereinstimmendem Namen oder Aktenzeichen existiert bereits:</p>
        <div class="dup-resolve-row"><strong>Datenbank:</strong> ${esc(dbInfo)}</div>
        <div class="dup-resolve-row"><strong>Import:</strong> ${esc(impInfo)}</div>
        <p class="dup-resolve-rec">Empfehlung: ${esc(recText)}</p>
        <div class="button-row" style="margin-top:10px;flex-wrap:wrap">
          <button type="button" class="btn" data-choice="keepExisting">Datenbank behalten</button>
          <button type="button" class="btn" data-choice="useImport">Import übernehmen</button>
          <button type="button" class="btn secondary" data-choice="cancel">Diesen Fall überspringen</button>
        </div>
      </div>`;
      overlay.addEventListener('click',(e)=>{
        const btn=e.target.closest('button[data-choice]');
        const choice=btn?btn.getAttribute('data-choice'):(e.target===overlay?'cancel':null);
        if(!choice)return;
        overlay.remove();
        resolve(choice);
      });
      document.body.appendChild(overlay);
    });
  }

  // Der frühere migrateServerCase()-Dispatcher fragte ZIP-vs-Einzeldateien über einen
  // window.confirm()-Dialog ab (OK/Abbrechen fuer zwei benannte Optionen zweckentfremdet) - jetzt
  // stattdessen zwei direkt aufrufbare Einstiege, angesteuert über dieselbe Ordner/ZIP-Menü-Optik
  // wie im Lokal-Modus (<details class="folder-zip-menu">, siehe caseAdminMenuHTML()). Die
  // Berechtigungs-/Zustandspruefungen wandern von dort in beide Funktionen.
  function canStartMigration(){
    if(!canManageCases()){toast('Keine Berechtigung zum Migrieren.');return false}
    if(window.__activeServerCaseId){toast('Bitte zuerst den aktuell geöffneten Fall schließen.');return false}
    ensureMigrateInputs();
    return true;
  }

  async function migrateServerCaseFromFiles(){
  if(demoSperre())return;
    if(!canStartMigration())return;
    const masterInput=document.getElementById('onlineMigrateMasterInput');
    const addressInput=document.getElementById('onlineMigrateAddressInput');
    const jsonInput=document.getElementById('onlineMigrateJsonInput');
    masterInput.value='';addressInput.value='';jsonInput.value='';

    /* Nutzerwunsch 26.08.2026: Die JSON-Datensicherung steht jetzt als EIGENER, vollwertiger
       Weg ganz vorn - sie enthaelt den kompletten Fall. Der Excel-Weg bleibt unveraendert
       daneben bestehen (fuer Bestaende, die nur als Arbeitsmappe vorliegen). */
    let masterFile=null,addressFile=null,jsonFile=null;
    if(confirm('Eine JSON-Datensicherung einlesen?\n\nOK = nur die JSON-Datei wählen (enthält den vollständigen Fall).\nAbbrechen = stattdessen Stammdaten- und Adressverzeichnis-Excel wählen.')){
      toast('Bitte die JSON-Datensicherung auswählen.');
      jsonFile=await pickFile(jsonInput);
      if(!jsonFile){toast('Import abgebrochen (keine JSON-Datei).');return}
    }else{
      toast('Bitte die Stammdaten-Excel auswählen.');
      masterFile=await pickFile(masterInput);
      if(!masterFile){toast('Migration abgebrochen (keine Stammdaten-Datei).');return}
      toast('Bitte das Adressverzeichnis auswählen.');
      addressFile=await pickFile(addressInput);
      if(!addressFile){toast('Migration abgebrochen (kein Adressverzeichnis).');return}
      if(confirm('Zusätzlich eine JSON-Sicherung einlesen? (Abbrechen = ohne JSON fortfahren)')){
        jsonFile=await pickFile(jsonInput);
      }
    }

    freshMigrationState();
    try{
      if(jsonFile){
        const gelesen=await importProject(jsonFile);
        /* importProject meldet mit false, dass die Datei keine Fallsicherung war - ohne
           Excel-Paar gaebe es dann gar keine Daten, und ein leerer Fall entstuende still. */
        if(gelesen===false&&!masterFile){toast('Die gewählte Datei ist keine lesbare Fall-Datensicherung.');return}
      }
      if(masterFile)await importMaster(masterFile);
      if(addressFile)await importAddress(addressFile);
    }catch(error){
      console.error(error);
      toast('Datei(en) konnten nicht gelesen werden: '+error.message);
      return;
    }

    const info=await askMigrationCaseInfo(migrationDefaultsFromState());
    if(!info)return;
    applyMigrationInfoToState(info);
    const sourceLastModified=Math.max(masterFile?.lastModified||0,addressFile?.lastModified||0,jsonFile?.lastModified||0)||null;
    const caseId=await migrateCurrentStateAsServerCase(info.label,{sourceLastModified});
    if(!caseId)return;
    toast(`Fall „${info.label}“ erfolgreich migriert.`);
    await openServerCase(caseId,info.label);
    renderServerCasesPanel();
  }

  async function migrateServerCaseFromZip(){
  if(demoSperre())return;
    if(!canStartMigration())return;
    const zipInput=document.getElementById('onlineMigrateZipInput');
    zipInput.value='';
    const zipFile=await pickFile(zipInput);
    if(!zipFile){toast('Migration abgebrochen (keine ZIP-Datei ausgewählt).');return}
    let archive;
    try{archive=XLSX.open(await zipFile.arrayBuffer())}
    catch(e){toast('Die ausgewählte Datei ist kein lesbares ZIP-Archiv.');return}

    const allNames=Object.keys(archive.entries);
    const folders=[...new Set(allNames.filter(n=>n.includes('/')).map(n=>n.slice(0,n.indexOf('/'))))].filter(f=>f!=='Büroorganisation'&&f!=='csv');
    const reader={names:allNames,read:(name)=>archive.read(name)};

    if(!folders.length){
      // Einzelfall-ZIP (z.B. "... Online-Sicherung.zip"/"... Sicherung.zip") - Bezeichnung wie beim
      // Datei-Weg erfragen, danach identisch weiter ueber migrateCurrentStateAsServerCase().
      freshMigrationState();
      const names=allNames.filter(n=>!n.includes('/'));
      if(!fallQuelleReicht(await importSingleCaseFromZipNames(archive,names))){toast(FALL_QUELLE_FEHLT);return}
      const info=await askMigrationCaseInfo(migrationDefaultsFromState());
      if(!info)return;
      applyMigrationInfoToState(info);
      const caseId=await migrateCurrentStateAsServerCase(info.label,{sourceLastModified:zipFile.lastModified||null});
      if(!caseId)return;
      toast(`Fall „${info.label}“ erfolgreich migriert.`);
      await openServerCase(caseId,info.label);
      renderServerCasesPanel();
      return;
    }

    // Komplettsicherung-ZIP: ein Unterordner pro Fall, Ordnername = Fallbezeichnung (identisches
    // Muster wie importMultiCaseBackupZip() im Lokal-Modus) - jeder Ordner wird als eigener neuer
    // Online-Fall migriert.
    if(!confirm(`In der ZIP-Datei wurden ${folders.length} Fälle erkannt (je ein Unterordner). Sollen alle als neue Online-Fälle migriert werden?`))return;
    const {migratedCount,total,notes}=await migrateCaseFolders(reader,folders.map(f=>({prefix:f,label:f})));
    toast(`${migratedCount} von ${total} Fällen erfolgreich migriert.${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`);
    renderServerCasesPanel();
  }

  // Nutzerwunsch Runde 13: drei klar benannte, eigenstaendige Importarten statt der bisherigen
  // zwei generischen Migrationswege - jede mit "Import Ordner"/"Import ZIP"-Untermenue.
  // Einzelfallimport: GENAU ein Fall (Ordner mit den Dateien direkt darin, bzw. eine flache
  // Einzelfall-ZIP ohne Unterordner). Eine mehrfall-faehige ZIP/Ordner wird hier bewusst
  // ABGELEHNT (Hinweis auf Mehrfallimport), statt sie stillschweigend nur teilweise zu lesen.
  async function migrateSingleCaseFromFolder(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const folderInput=document.getElementById('onlineMigrateFolderInput');
    folderInput.value='';
    const files=await pickFolderFiles(folderInput);
    if(!files){toast('Import abgebrochen (kein Ordner ausgewählt oder leer).');return}
    const reader=archiveReaderFromFileList(files);
    const nested=reader.names.some(n=>n.split('/').length>2);
    if(nested){toast('Der gewählte Ordner enthält Unterordner - bitte für mehrere Fälle den Mehrfallimport verwenden.');return}
    freshMigrationState();
    const topNames=reader.names.filter(n=>n.split('/').length===2);
    const quelleOrdner=await importSingleCaseFromZipNames(reader,topNames);
    const latestModified=quelleOrdner.latestModified;
    if(!fallQuelleReicht(quelleOrdner)){toast(FALL_QUELLE_FEHLT);return}
    const info=await askMigrationCaseInfo(migrationDefaultsFromState());
    if(!info)return;
    applyMigrationInfoToState(info);
    const caseId=await migrateCurrentStateAsServerCase(info.label,{sourceLastModified:latestModified});
    if(!caseId)return;
    toast(`Fall „${info.label}“ erfolgreich importiert.`);
    await openServerCase(caseId,info.label);
    renderServerCasesPanel();
  }
  async function migrateSingleCaseFromZip(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const zipInput=document.getElementById('onlineMigrateZipInput');
    zipInput.value='';
    const zipFile=await pickFile(zipInput);
    if(!zipFile){toast('Import abgebrochen (keine ZIP-Datei ausgewählt).');return}
    let archive;
    try{archive=XLSX.open(await zipFile.arrayBuffer())}catch(e){toast('Die ausgewählte Datei ist kein lesbares ZIP-Archiv.');return}
    const allNames=Object.keys(archive.entries);
    if(allNames.some(n=>n.includes('/'))){toast('Diese ZIP-Datei enthält Fall-Unterordner - bitte für mehrere Fälle den Mehrfallimport verwenden.');return}
    freshMigrationState();
    const quelleZip=await importSingleCaseFromZipNames(archive,allNames);
    const latestModified=quelleZip.latestModified;
    if(!fallQuelleReicht(quelleZip)){toast(FALL_QUELLE_FEHLT);return}
    const info=await askMigrationCaseInfo(migrationDefaultsFromState());
    if(!info)return;
    applyMigrationInfoToState(info);
    const caseId=await migrateCurrentStateAsServerCase(info.label,{sourceLastModified:latestModified||zipFile.lastModified||null});
    if(!caseId)return;
    toast(`Fall „${info.label}“ erfolgreich importiert.`);
    await openServerCase(caseId,info.label);
    renderServerCasesPanel();
  }

  // Mehrfallimport: offen gehalten - jede ZIP/jeder Ordner mit mehreren Fall-Unterordnern, auch nur
  // eine Teilmenge (kein Abgleich gegen eine bestimmte Struktur wie beim Gesamtimport unten).
  /* Liest mehrere JSON-Datensicherungen als je einen Fall ein (Nutzerwunsch 26.08.2026).
     Bewusst OHNE Rueckfrage je Fall: die Bezeichnung entsteht aus den eingelesenen Stammdaten
     ("Nachname, Vorname"), sonst aus dem Dateinamen. Die Dopplungspruefung in
     migrateCurrentStateAsServerCase bleibt aktiv - ein bereits vorhandener Fall wird also
     aktualisiert statt verdoppelt, mit derselben Rueckfrage wie bei den anderen Wegen. */
  async function migrateJsonDateien(reader,namen){
    let fertig=0; const hinweise=[];
    for(const name of namen){
      const kurz=name.split('/').pop();
      freshMigrationState();
      try{
        const bytes=await reader.read(name);
        if(!bytes){hinweise.push(`„${kurz}“ konnte nicht gelesen werden`);continue}
        const datei=new File([bytes],kurz,{type:'application/json'});
        if((await importProject(datei))===false){hinweise.push(`„${kurz}“ ist keine Fall-Datensicherung`);continue}
        const d=migrationDefaultsFromState();
        const label=[d.lastName,d.firstName].filter(Boolean).join(', ')||kurz.replace(/\.json$/i,'');
        const rf=reader.fileFor?reader.fileFor(name):null;
        const caseId=await migrateCurrentStateAsServerCase(label,{sourceLastModified:(rf&&rf.lastModified)||null});
        if(caseId)fertig++; else hinweise.push(`„${label}“ wurde übersprungen`);
      }catch(fehler){console.warn(fehler);hinweise.push(`„${kurz}“ konnte nicht eingelesen werden`)}
    }
    freshMigrationState();
    toast(`${fertig} von ${namen.length} Fällen aus JSON-Dateien eingelesen.${hinweise.length?' Hinweis: '+hinweise.join('; ')+'.':''}`);
    return {fertig,gesamt:namen.length,hinweise};
  }

  async function migrateMultiCaseFromFolder(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const folderInput=document.getElementById('onlineMigrateFolderInput');
    folderInput.value='';
    const files=await pickFolderFiles(folderInput);
    if(!files){toast('Import abgebrochen (kein Ordner ausgewählt oder leer).');return}
    const reader=archiveReaderFromFileList(files);
    const caseFolderPaths=[...new Set(reader.names.filter(n=>n.split('/').length>2).map(n=>n.split('/').slice(0,2).join('/')))];
    if(!caseFolderPaths.length){
      /* Nutzerwunsch 26.08.2026: Ein Ordner mit mehreren JSON-Datensicherungen NEBENEINANDER ist
         der natuerliche Fall (so gibt der Fall-Export sie aus) - er wurde bisher mit
         "keine Fall-Unterordner gefunden" abgewiesen. Je JSON ein Fall. */
      const jsonNamen=reader.names.filter(n=>n.split('/').length===2&&/\.json$/i.test(n));
      if(!jsonNamen.length){toast('Im gewählten Ordner wurden weder Fall-Unterordner noch JSON-Datensicherungen gefunden.');return}
      if(!confirm(`Im gewählten Ordner wurden ${jsonNamen.length} JSON-Datensicherungen gefunden. Sollen alle als Fälle eingelesen werden?`))return;
      await migrateJsonDateien(reader,jsonNamen);
      renderServerCasesPanel();
      return;
    }
    if(!confirm(`Im gewählten Ordner wurden ${caseFolderPaths.length} Fälle erkannt (je ein Unterordner). Sollen alle importiert werden?`))return;
    const entries=caseFolderPaths.map(p=>({prefix:p,label:p.split('/')[1]}));
    const {migratedCount,total,notes}=await migrateCaseFolders(reader,entries);
    toast(`${migratedCount} von ${total} Fällen erfolgreich importiert.${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`);
    renderServerCasesPanel();
  }
  async function migrateMultiCaseFromZip(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const zipInput=document.getElementById('onlineMigrateZipInput');
    zipInput.value='';
    const zipFile=await pickFile(zipInput);
    if(!zipFile){toast('Import abgebrochen (keine ZIP-Datei ausgewählt).');return}
    let archive;
    try{archive=XLSX.open(await zipFile.arrayBuffer())}catch(e){toast('Die ausgewählte Datei ist kein lesbares ZIP-Archiv.');return}
    const allNames=Object.keys(archive.entries);
    const folders=[...new Set(allNames.filter(n=>n.includes('/')).map(n=>n.slice(0,n.indexOf('/'))))].filter(f=>f!=='Büroorganisation'&&f!=='csv');
    if(!folders.length){toast('Diese ZIP-Datei enthält keine Fall-Unterordner - bitte für einen einzelnen Fall den Einzelfallimport verwenden.');return}
    if(!confirm(`In der ZIP-Datei wurden ${folders.length} Fälle erkannt (je ein Unterordner). Sollen alle importiert werden?`))return;
    const reader={names:allNames,read:(name)=>archive.read(name)};
    const {migratedCount,total,notes}=await migrateCaseFolders(reader,folders.map(f=>({prefix:f,label:f})));
    toast(`${migratedCount} von ${total} Fällen erfolgreich importiert.${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`);
    renderServerCasesPanel();
  }

  // Gesamtimport: erwartet gezielt die Struktur einer Gesamtsicherung (downloadAllCasesZip) - aktive
  // Fälle als Unterordner auf oberster Ebene, archivierte Fälle zusaetzlich eine Ebene tiefer unter
  // "Archiv/<Fallname>/...". Behebt die dokumentierte Luecke der aelteren migrateServerCaseFromZip():
  // dort wurde "Archiv" selbst faelschlich als EIN Fallordner behandelt (Ordnername = erstes
  // Pfadsegment), die eigentlichen Fallnamen darunter wurden nie erreicht.
  function splitGesamtsicherungFolders(names){
    const topFolders=[...new Set(names.filter(n=>n.includes('/')).map(n=>n.slice(0,n.indexOf('/'))))];
    // "Archiv" (archivierte Fälle) und "csv" (büroweiter CSV-Satz der Gesamtsicherung, siehe
    // downloadAllCasesZip: csv/Betreuungsorganisation/<Blatt>.csv) sind KEINE Fallordner.
    const activeFolders=topFolders.filter(f=>f!=='Archiv'&&f!=='csv'&&f!=='Büroorganisation');
    const archivPrefix='Archiv/';
    const archivFolders=topFolders.includes('Archiv')
      ?[...new Set(names.filter(n=>n.startsWith(archivPrefix)&&n.slice(archivPrefix.length).includes('/')).map(n=>n.slice(archivPrefix.length,n.indexOf('/',archivPrefix.length))))]
      :[];
    return {activeFolders,archivFolders};
  }
  async function runGesamtimport(reader){
    const {activeFolders,archivFolders}=splitGesamtsicherungFolders(reader.names);
    // Nutzerwunsch: der Gesamtimport soll ALLES aus einer Gesamtsicherung wiederherstellen, nicht nur
    // die Fälle - also auch die büroweiten Dateien auf oberster ZIP-/Ordner-Ebene: die
    // Betreuungsorganisations-Mappe (Excel, ersatzweise ODS), die Zugangsdaten (JSON) und - im
    // Lokal-Modus - Kalender & Aufgaben (JSON). Die CSV-Unterordner werden bewusst ignoriert (die
    // xlsx/ods deckt dieselben Daten formattreu ab).
    // Büroweite Dateien: oberste Ebene (ältere Sicherungen) ODER im Ordner „Büroorganisation/" (neue Struktur).
    const boBase=n=>{const i=n.lastIndexOf('/');return i<0?n:n.slice(i+1);};
    const topNames=reader.names.filter(n=>!n.includes('/')||/^Büroorganisation\/[^/]+$/.test(n));
    const bueroName=topNames.find(n=>/(Betreuungsorganisation|Buerverwaltung).*\.(xlsx|xlsm)$/i.test(boBase(n)))
      ||topNames.find(n=>/(Betreuungsorganisation|Buerverwaltung).*\.ods$/i.test(boBase(n)));
    const credName=topNames.find(n=>/zugangsdaten.*\.json$/i.test(boBase(n)));
    const calName=topNames.find(n=>/kalender.*aufgaben.*\.json$/i.test(boBase(n)));
    // Sicherheitsdaten werden ausschließlich als vollständiges, portables
    // Schema-3-Abbild übernommen. Ein altes Klartext-Sicherheit.json wird weder
    // erkannt noch still als wiederherstellbar angeboten.
    const secName=topNames.find(n=>/sicherheit.*\.json\.enc$/i.test(boBase(n)));
    const extras=[bueroName&&'Büroorganisation',credName&&'Zugangsdaten',calName&&'Kalender & Aufgaben',secName&&'Sicherheitsdaten'].filter(Boolean);
    if(!activeFolders.length&&!archivFolders.length&&!extras.length){toast('Es wurde keine Gesamtsicherungs-Struktur erkannt (Fallordner bzw. büroweite Dateien).');return}
    const confParts=[];
    if(activeFolders.length)confParts.push(`${activeFolders.length} aktive Fälle`);
    if(archivFolders.length)confParts.push(`${archivFolders.length} archivierte Fälle`);
    if(extras.length)confParts.push(extras.join(', '));
    if(!confirm(`Gesamtimport: ${confParts.join(' + ')} erkannt. Alles importieren?`))return;
    const activeResult=await migrateCaseFolders(reader,activeFolders.map(f=>({prefix:f,label:f})),{archived:false});
    const archivResult=archivFolders.length?await migrateCaseFolders(reader,archivFolders.map(f=>({prefix:'Archiv/'+f,label:f})),{archived:true}):{migratedCount:0,total:0,notes:[]};
    // Büroweite Dateien einlesen (über die bereits bestehenden, beide Modi bedienenden Importer).
    const extraNotes=[],extraDone=[];
    /* Sicherungs-Audit 30.08.2026: die ZIP traegt neben der Mappe auch die
       Betreuungsorganisation.json - und NUR sie enthaelt Moduldaten (inkl. Personenregister,
       Vertretungsplan, Qualifikationen) und Unterschriften. Der Gesamtimport las sie nie ein;
       das dokumentierte Restore-Gegenstueck stellte das Register nicht wieder her. Die JSON
       ist die reichere Quelle und laeuft intern ueber denselben Mappen-Import - liegt sie
       vor, ersetzt sie den reinen Excel-Weg. */
    const boJsonName=topNames.find(n=>/(Betreuungsorganisation|Buerverwaltung).*\.json$/i.test(boBase(n))&&!/zugangsdaten|kalender|sicherheit/i.test(boBase(n)));
    if(boJsonName&&window.__dataAdmin&&typeof window.__dataAdmin.importBueroJsonText==='function'){
      try{
        const raw=await reader.read(boJsonName);
        await window.__dataAdmin.importBueroJsonText(new TextDecoder().decode(raw instanceof Uint8Array?raw:new Uint8Array(raw)));
        extraDone.push('Büroorganisation (JSON, inkl. Moduldaten)');
      }catch(e){console.warn(e);extraNotes.push('Betreuungsorganisation.json konnte nicht importiert werden'+(e&&e.message?' ('+e.message+')':''))}
    }else if(bueroName){
      try{
        const raw=await reader.read(bueroName);
        if(/\.ods$/i.test(bueroName))await window.__bueroorgImportOds(raw instanceof Uint8Array?raw:new Uint8Array(raw));
        else await window.__importBueroverwaltungWorkbook(new File([raw],bueroName,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
        extraDone.push('Büroorganisation');
      }catch(e){console.warn(e);extraNotes.push('Büroorganisations-Mappe konnte nicht importiert werden')}
    }
    if(credName){
      try{await window.importCredentialsJSON(new File([await reader.read(credName)],credName,{type:'application/json'}));extraDone.push('Zugangsdaten')}
      catch(e){console.warn(e);extraNotes.push('Zugangsdaten konnten nicht importiert werden')}
    }
    if(calName&&typeof window.importCalendarTodoJSON==='function'){
      try{await window.importCalendarTodoJSON(new File([await reader.read(calName)],calName,{type:'application/json'}));extraDone.push('Kalender & Aufgaben')}
      catch(e){console.warn(e);extraNotes.push('Kalender & Aufgaben konnten nicht importiert werden')}
    }
    if(secName){
      try{
        if(!window.__dataAdmin||typeof window.__dataAdmin.restoreSecurityFile!=='function'){
          throw new Error('Die verschlüsselte Sicherheitswiederherstellung ist nicht verfügbar.');
        }
        const secRaw=await reader.read(secName);
        const secFile=new File([secRaw],boBase(secName),{type:'application/json'});
        const rd=await window.__dataAdmin.restoreSecurityFile(secFile);
        const s=rd&&rd.summary||{};
        const n=Number(s.restored)||0;
        const e=Number(s.expected);
        const k=Number(s.skipped)||0;
        const a=Number(s.rejected)||0;
        extraDone.push(`Sicherheitsdaten (${n}${Number.isFinite(e)?' von '+e:''} übernommen${k?', '+k+' übersprungen':''}${a?', '+a+' abgelehnt':''})`);
      }catch(e){
        console.warn(e);
        extraNotes.push('Verschlüsselte Sicherheitsdaten konnten nicht wiederhergestellt werden'+(e&&e.message?' ('+e.message+')':''));
      }
    }
    const migratedCount=activeResult.migratedCount+archivResult.migratedCount;
    const total=activeResult.total+archivResult.total;
    const notes=[...activeResult.notes,...archivResult.notes,...extraNotes];
    toast(`${migratedCount} von ${total} Fällen importiert.${extraDone.length?` Büroweite Daten: ${extraDone.join(', ')}.`:''}${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`);
    renderServerCasesPanel();
  }
  async function migrateGesamtimportFromFolder(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const folderInput=document.getElementById('onlineMigrateFolderInput');
    folderInput.value='';
    const files=await pickFolderFiles(folderInput);
    if(!files){toast('Import abgebrochen (kein Ordner ausgewählt oder leer).');return}
    await runGesamtimport(archiveReaderFromFileList(files));
  }
  async function migrateGesamtimportFromZip(){
    if(!canStartMigration())return;
    ensureMigrateInputs();
    const zipInput=document.getElementById('onlineMigrateZipInput');
    zipInput.value='';
    const zipFile=await pickFile(zipInput);
    if(!zipFile){toast('Import abgebrochen (keine ZIP-Datei ausgewählt).');return}
    let archive;
    try{archive=XLSX.open(await zipFile.arrayBuffer())}catch(e){toast('Die ausgewählte Datei ist kein lesbares ZIP-Archiv.');return}
    await runGesamtimport({names:Object.keys(archive.entries),read:(name)=>archive.read(name)});
  }

  async function backupServerCase(){
    if(!window.__activeServerCaseId){toast('Kein Fall auf dem Server geöffnet.');return}
    try{
      // Vorlagen erneut laden (nicht die evtl. schon beim Fall-Oeffnen geladenen wiederverwenden) -
      // stellt sicher, dass parsedMasterArchive/parsedAddressArchive garantiert frisch/unveraendert
      // sind, unabhaengig davon, ob zwischenzeitlich schon einmal geschrieben wurde.
      const {masterBuf,addressBuf}=await loadBlankTemplatesIntoArchives();

      // phase4DownloadUpdatedWorkbook() schreibt NUR, wenn stammdatenPendingExcelChanges()/
      // dokuPendingExcelChanges() eine Änderung seit dem letzten lokalen Excel-Sync erkennen (diese
      // Funktionen vergleichen Hashes in localStorage) - beim Backup aus einer leeren Vorlage muss
      // IMMER alles geschrieben werden, unabhängig vom Zufall des zuletzt gespeicherten Hash-Werts.
      // Beide Hash-Schlüssel daher gezielt löschen, damit beide Prüfungen sicher "geändert" melden.
      try{
        const storageKey=typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02';
        localStorage.removeItem(storageKey+':last-stammdaten-excel-hash');
        localStorage.removeItem(storageKey+':last-doku-excel-hash');
      }catch(_e){}

      const entries=[],stamp=fileTimestamp(),person=fileNamePerson();
      let masterBytesForOds=null,addressBytesForOds=null;
      const originalPicker=window.showSaveFilePicker;
      try{
        window.showSaveFilePicker=undefined;
        const jsonBytes=await captureDownloadDuring(()=>exportProject());
        if(jsonBytes)entries.push({name:`${stamp} ${person} Datensicherung.json`,data:jsonBytes});
        masterBytesForOds=await captureDownloadDuring(()=>phase4DownloadUpdatedWorkbook())||new Uint8Array(masterBuf);
        entries.push({name:`${stamp} ${person} Stammdaten.xlsx`,data:masterBytesForOds});
        // Fuer den Adressbuch-Export muessen alle Kontakte als "zu schreiben" markiert und mit
        // einer zur leeren Vorlage passenden, kollisionsfreien Zeile versehen werden, da
        // addressbookDownloadUpdated() sonst nur tatsaechlich bearbeitete Zeilen (_pendingWrite)
        // schreibt und stehengebliebene _row-Werte aus dem urspruenglichen Import sich sonst
        // gegenseitig ueberschreiben wuerden (siehe addressbookReflowAllForBlankTemplate).
        window.addressbookReflowAllForBlankTemplate();
        addressBytesForOds=await captureDownloadDuring(()=>addressbookDownloadUpdated())||new Uint8Array(addressBuf);
        entries.push({name:`${stamp} ${person} Adressverzeichnis.xlsx`,data:addressBytesForOds});
        try{const _fb=(typeof window.__caseFotoBytes==='function')?window.__caseFotoBytes():null;if(_fb)entries.push({name:`${stamp} ${person} Passfoto.jpg`,data:_fb});}catch(_e){}
      }finally{window.showSaveFilePicker=originalPicker}

      // Phase 3: .csv/.ods zusaetzlich zu Excel, siehe downloadAllBackupsZip fuer dieselbe Logik.
      try{
        const enc=new TextEncoder();
        const stammdatenRows=flattenStammdatenToRows(state.caseData||{});
        entries.push({name:`csv/${stamp} ${person} Stammdaten.csv`,data:enc.encode(rowsToCsv(stammdatenRows))});
        entries.push({name:`ods/${stamp} ${person} Stammdaten.ods`,data:await stammdatenToOdsBytes(state.caseData||{},masterBytesForOds)});
        const contactRows=contactsToRows(state.caseData?.contacts||[]);
        entries.push({name:`csv/${stamp} ${person} Adressverzeichnis.csv`,data:enc.encode(rowsToCsv(contactRows))});
        entries.push({name:`ods/${stamp} ${person} Adressverzeichnis.ods`,data:await adressverzeichnisToOdsBytes(state.caseData?.contacts||[],addressBytesForOds)});
      for(const e of curatedFachCsvEntries(state.caseData||{},n=>`csv/${stamp} ${person} ${n}.csv`))entries.push(e);
      }catch(e){console.error('CSV/ODS-Ausgabe im Online-Backup fehlgeschlagen',e)}

      if(!entries.length){toast('Es gibt aktuell nichts zu sichern.');return}
      const zip=phase4ZipStore(entries),filename=`${stamp} ${person} Online-Sicherung.zip`;
      const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'})),a=document.createElement('a');
      a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),3000);
      toast(`Backup heruntergeladen: ${entries.length} Datei(en) im ZIP „${filename}“.`);
    }catch(error){
      console.error(error);
      toast('Backup konnte nicht erstellt werden: '+error.message);
    }
  }

  // Nutzerwunsch (Runde 6): "Fall öffnen" führte bisher zu einer scheinbar "haengenden" Stammdaten-
  // Seite ohne erkennbaren Ausweg. Root Cause (per Recherche bestaetigt): closeServerCase() setzte
  // bisher NUR window.__activeServerCaseId zurueck, liess aber state.caseData (und die davon per
  // saveState() bereits mitgeschriebene localStorage-Kopie) unangetastet - die Stammdaten-Ansicht
  // zeigte dadurch weiter die Daten des zuletzt geoeffneten Falls, obwohl der Fall laut App-Zustand
  // bereits geschlossen war, UND der Falladministration-"Fall schließen"-Button verschwand exakt
  // dann (er wird nur bei gesetztem __activeServerCaseId gerendert, siehe caseAdminModalHTML) -
  // ein echter Sackgassen-Zustand. Fix: denselben Reset wie beim bereits bestehenden "Alle Inhalte
  // löschen" (deleteAllContents(), siehe dort) durchfuehren, nur ohne den confirm()-Dialog.
  async function closeServerCase(discard=false){
  /* Tiefenverteidigung: In der Vorführung gibt es keinen Server-Fall zu schließen, und der
     Weg setzte den ganzen Arbeitsstand zurück, ohne die Arbeitsfläche wieder einzublenden. */
  if(demoSperre())return;
    if(!discard){
      try{await window.__onlineRealtime?.flush()}catch(error){toast('Fall bleibt geöffnet: '+error.message);return false}
    }
    window.__onlineRealtime?.leaveCase();
    window.__activeServerCaseId=null;
    try{sessionStorage.removeItem('betreuungsbuero.lastOpenCaseId')}catch(_e){}
    /* „Fall schliessen" leert bewusst den Fall-Speicher - die KI-Zugangsdaten/Export-Ziele haengen
       aber an der Browser-Installation und muessen das ueberleben (sonst sind sie nach dem
       Schliessen genauso weg wie beim Reload). Deshalb retten, neu schreiben, persistieren. */
    const _installUi=keepInstallUiV159();
    try{localStorage.removeItem(STORAGE_KEY)}catch(e){console.warn(e)}
    state=newState();
    normalizeState();
    ensureState();
    /* V1.59.0: Aufraeumgarantie - newState() kennt 'accounting' nicht, ein Rest aus dem eben
       geschlossenen Fall duerfte sonst im naechsten Fall auftauchen. */
    try{if(typeof window.__accUnpack==='function')window.__accUnpack(null)}catch(_e){}
    restoreInstallUiV159(_installUi);
    try{saveState()}catch(_e){}
    state.ui.caseLoaded=false;
    try{window.__briefkopfInvalidieren?.();}catch(_e){}   /* Nacharbeit 06.09.2026 P2 (Fund 12): Fallbezug der Briefkopf-Anpassung neu bewerten */
    document.getElementById('workspace')?.classList.add('hidden');
    document.getElementById('startPage')?.classList.remove('hidden');
    if(typeof setImportStatus==='function')setImportStatus('Fall geschlossen. Kein Fall geöffnet.');
    renderCaseReview();
    buildStartNav();
    updateCaseHeader();
    // Gleicher Bug/Fix wie in openServerCase(): ohne diesen Aufruf blieb der Adressbuch-Button auf
    // dem Stand des zuletzt geoeffneten Falls stehen, obwohl state.caseData.contacts bereits geleert ist.
    window.phase5UpdateAddressButtons?.();
    toast('Fall geschlossen.');
    renderServerCasesPanel();
  }

  function caseDeletionDialog(namen){
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog');
      dialog.id='caseDeletionDialog';
      dialog.setAttribute('aria-labelledby','caseDeletionTitle');
      dialog.style.cssText='width:min(540px,calc(100vw - 32px));max-height:85vh;overflow:auto;border:1px solid #cbd5e1;border-radius:12px;padding:24px;box-sizing:border-box;box-shadow:0 18px 60px #0004';
      dialog.innerHTML=`<form><h3 id="caseDeletionTitle" style="margin-top:0">Fall endgültig löschen</h3>
        <p data-case-delete-names style="white-space:pre-wrap;max-height:130px;overflow:auto"></p>
        <p>Die Fallakte mit Stammdaten, Berichten, Falldokumentation, Fallkontakten und Dokumenten wird unwiderruflich gelöscht.</p>
        <fieldset style="border:1px solid #cbd5e1;border-radius:8px;padding:12px"><legend>Ebenfalls löschen</legend>
          <label style="display:block;margin:10px 0"><input type="checkbox" name="calendar"> Kalendertermine</label>
          <label style="display:block;margin:10px 0"><input type="checkbox" name="tasks"> Aufgaben</label>
          <label style="display:block;margin:10px 0"><input type="checkbox" name="deadlines"> Fristen</label>
          <label style="display:block;margin:10px 0"><input type="checkbox" name="followups"> Wiedervorlagen</label>
        </fieldset>
        <p>Nicht angehakte Einträge bleiben einschließlich ihrer Anlagen erhalten. Ihre Fallzuordnung wird aufgehoben; der bisherige Fallname bleibt als Hinweis in der Beschreibung.</p>
        <p style="font-size:.9em">Büro-Buchhaltung und vorhandene Sicherungen bleiben erhalten. Bei mehreren Fällen gilt diese Auswahl für alle genannten Fälle.</p>
        <div class="button-row" style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap">
          <button type="button" class="btn secondary" data-cancel autofocus>Abbrechen</button>
          <button type="submit" class="btn danger">Endgültig löschen</button>
        </div></form>`;
      dialog.querySelector('[data-case-delete-names]').textContent=namen.join('\n');
      dialog.querySelector('#caseDeletionTitle').textContent=namen.length===1?'Fall endgültig löschen':`${namen.length} Fälle endgültig löschen`;
      let settled=false;
      function finish(value){if(settled)return;settled=true;dialog.close();dialog.remove();resolve(value);}
      dialog.querySelector('[data-cancel]').onclick=()=>finish(null);
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null)});
      dialog.addEventListener('close',()=>finish(null));
      dialog.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const selection={};
        for(const key of ['calendar','tasks','deadlines','followups'])selection[key]=dialog.querySelector(`[name="${key}"]`).checked;
        finish(selection);
      };
      document.body.appendChild(dialog);dialog.showModal();
    });
  }

  async function deleteServerCase(caseId,label){
  if(demoSperre())return;
    if(!window.__currentUser?.isAdmin){toast('Nur Administratoren können Fälle endgültig löschen.');return}
    const deleteRelated=await caseDeletionDialog([label]);
    if(!deleteRelated)return;
    try{
      const res=await fetch(`/api/cases/${caseId}`,{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({deleteRelated})});
      if(!res.ok){const data=await res.json().catch(()=>({}));toast(data.error||'Fall konnte nicht gelöscht werden.');return}
      if(window.__activeServerCaseId===caseId)await closeServerCase(true);
      window.__onlineCaseCache.delete(caseId);
      const data=await res.json().catch(()=>({}));
      toast(`Fall „${label}“ gelöscht.`+(data.warnings?.length?' '+data.warnings.join(' '):''));
    }catch(_e){toast('Server nicht erreichbar.');}
    await renderServerCasesPanel();
  }

  // Nutzerwunsch: Umbenennen ruft dasselbe Formular wie "Fall anlegen" auf, nur vorbefuellt. Die
  // Person (Nachname/Vorname/Geburtsdatum) wird aus den Stammdaten geladen, damit alle vier Felder
  // dem aktuellen Stand entsprechen; faellt bei fehlenden Stammdaten auf die "Nachname, Vorname"-
  // Bezeichnung zurueck.
  async function renameServerCase(caseId,currentLabel,currentFileNumber){
  if(demoSperre())return;
    if(!canManageCases()){toast('Keine Berechtigung, Fälle zu bearbeiten.');return}
    let lastName='',firstName='',birthDate='',startDate='';
    try{
      const res=await fetch(`/api/cases/${caseId}/stammdaten`,{credentials:'same-origin'});
      if(res.ok){const data=await res.json().catch(()=>({}));const p=(data.data&&data.data.person)||{};lastName=p.lastName||'';firstName=p.firstName||'';birthDate=p.birthDate||'';startDate=((data.data&&data.data.care)||{}).startDate||'';}
    }catch(_e){/* Stammdaten optional - Fallback unten */}
    if(!lastName&&!firstName&&currentLabel){
      const parts=String(currentLabel).split(',');
      lastName=(parts[0]||'').trim();firstName=(parts[1]||'').trim();
    }
    openCaseForm({editId:caseId,lastName,firstName,birthDate,startDate,fileNumber:currentFileNumber||''});
  }

  // Plan Abschnitt AL, Phase 1: Fallarchivierung - reine Flag-Umschaltung ueber PATCH (kein
  // Loeschen), gleiches Muster wie renameServerCase. Ein geoeffneter Fall darf nicht gleichzeitig
  // archiviert werden (sonst zeigt die Arbeitsflaeche einen Fall, der in keiner normalen Liste mehr
  // auftaucht) - schliesst ihn vorher automatisch.
  async function archiveServerCase(caseId,label){
  if(demoSperre())return;
    if(!confirm(`Fall „${label}“ archivieren? Er verschwindet danach aus der normalen Fallauswahl, bleibt aber vollständig erhalten und ist über „Fallarchiv” erreichbar.`))return;
    if(window.__activeServerCaseId===caseId&&await closeServerCase()===false)return;
    try{
      const res=await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})});
      if(!res.ok){const data=await res.json().catch(()=>({}));toast(data.error||'Fall konnte nicht archiviert werden.');return}
      // Archivierte Faelle gehoeren nicht mehr zu "immer geladen halten" (das gilt nur fuer
      // nicht-archivierte Faelle, siehe preloadAllCasesIntoCache) - aus dem Cache entfernen.
      window.__onlineCaseCache.delete(caseId);
      toast(`Fall „${label}“ archiviert.`);
    }catch(_e){toast('Server nicht erreichbar.');}
    await renderServerCasesPanel();
  }
  // Bulk-Auswahl (Nutzerwunsch Runde 8): mehrere Faelle auf einmal archivieren, statt einzeln pro
  // Zeile. Sequentiell statt Promise.all, damit Fehlermeldungen einzelner Faelle nicht durcheinander
  // im Toast landen und ein evtl. gerade aktiver Fall (siehe archiveServerCase) sauber vorher
  // geschlossen wird.
  /* Sammelaktionen duerfen den Grund einer Ablehnung nicht verschlucken (29.08.2026 am
     Pruefstand aufgefallen): Der Server lehnte das Loeschen dreier Faelle mit einem sachlichen
     Grund ab - "Dieser Fall enthält Unterlagen und darf deshalb nicht gelöscht werden" - die
     Meldung sagte aber nur "0 von 3 Fällen gelöscht". Die Einzelaktionen zeigen den Servertext
     seit jeher; die Sammelaktionen jetzt auch. */
  async function bulkGrund(res){
    try{const d=await res.json();return d.error||('Fehler '+res.status)}catch(_e){return 'Fehler '+res.status}
  }
  function bulkMeldung(verb,ok,gesamt,gruende){
    let m=`${ok} von ${gesamt} Fällen ${verb}.`;
    if(gruende.length){
      const eindeutig=[...new Set(gruende)];
      m+=` ${gruende.length} nicht: ${eindeutig[0]}`+(eindeutig.length>1?` (und ${eindeutig.length-1} weitere Gründe)`:'');
    }
    toast(m);
  }
  /* Erledigte Faelle aus der Auswahl nehmen, die abgelehnten ABSICHTLICH stehen lassen: Wer drei
     Faelle anhakt und zwei davon gehen nicht, soll die zwei noch angehakt vorfinden - ein
     pauschales Leeren haette die Arbeit weggeworfen. Kennungen, die es nicht mehr gibt, raeumt
     der Abgleich in caseAdminModalHTML weg. */
  function bulkWahlAufraeumen(satz,erledigt){erledigt.forEach(id=>satz.delete(id))}
  async function bulkArchiveServerCases(caseIds){
  if(demoSperre())return;
    if(!caseIds.length)return;
    if(!confirm(`${caseIds.length} ausgewählte Fälle archivieren?`))return;
    let ok=0;const gruende=[],erledigt=[];
    for(const caseId of caseIds){
      const c=serverCases.find(x=>x.id===caseId);
      if(!c)continue;
      if(window.__activeServerCaseId===caseId&&await closeServerCase()===false){gruende.push('Ungespeicherte Falldaten');continue}
      try{
        const res=await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:true})});
        if(res.ok){window.__onlineCaseCache.delete(caseId);ok++;erledigt.push(caseId)}
        else gruende.push(await bulkGrund(res));
      }catch(_e){gruende.push('Server nicht erreichbar.')}
    }
    bulkMeldung('archiviert',ok,caseIds.length,gruende);
    bulkWahlAufraeumen(caseAdminSelected,erledigt);
    await renderServerCasesPanel();
  }
  async function unarchiveServerCase(caseId,label){
  if(demoSperre())return;
    try{
      const res=await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:false})});
      if(!res.ok){const data=await res.json().catch(()=>({}));toast(data.error||'Fall konnte nicht zurückgeholt werden.');return}
      toast(`Fall „${label}“ aus dem Archiv zurückgeholt.`);
      // Zurueckgeholter Fall gehoert wieder zu "immer geladen halten" - sofort nachladen statt bis
      // zum naechsten Login zu warten.
      addCaseToCache({id:caseId,label});
    }catch(_e){toast('Server nicht erreichbar.');}
    await renderServerCasesPanel();
  }

  /* Sammelaktionen der Archiv-Tabelle (Nutzerwunsch 29.08.2026). Gleiches Muster wie
     bulkArchiveServerCases: nacheinander statt Promise.all, damit ein Fehler bei einem Fall die
     uebrigen nicht mitreisst und die Meldungen nicht durcheinanderlaufen. */
  async function bulkUnarchiveServerCases(caseIds){
  if(demoSperre())return;
    if(!caseIds.length)return;
    if(!confirm(`${caseIds.length} ausgewählte Fälle zurückholen? Sie erscheinen danach wieder in der normalen Fallauswahl.`))return;
    let ok=0;const gruende=[],erledigt=[];
    for(const caseId of caseIds){
      const c=serverCases.find(x=>x.id===caseId);
      if(!c)continue;
      try{
        const res=await fetch(`/api/cases/${caseId}`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({archived:false})});
        /* Wie beim einzelnen Zurückholen: der Fall gehört wieder zu "immer geladen halten" -
           sofort nachladen statt bis zum nächsten Login zu warten. */
        if(res.ok){ok++;erledigt.push(caseId);addCaseToCache({id:caseId,label:c.label||''});}
        else gruende.push(await bulkGrund(res));
      }catch(_e){gruende.push('Server nicht erreichbar.')}
    }
    bulkMeldung('zurückgeholt',ok,caseIds.length,gruende);
    bulkWahlAufraeumen(caseArchivSelected,erledigt);
    await renderServerCasesPanel();
  }
  /* Dieselbe Funktion fuer BEIDE Tabellen (der Auswahlsatz kommt als Parameter): Loeschen ist
     in der Fallliste und im Archiv dasselbe - unwiderruflich, Admin-Sache, mit derselben
     Rueckfrage. Eine zweite Fassung waere eine Kopie, die irgendwann auseinanderlaeuft. */
  async function bulkDeleteServerCases(caseIds,satz){
  if(demoSperre())return;
    if(!window.__currentUser?.isAdmin){toast('Nur Administratoren können Fälle endgültig löschen.');return}
    if(!caseIds.length)return;
    /* Derselbe Auswahldialog für Einzel- und Sammellöschung; alle Namen sind scrollbar. */
    const namen=caseIds.map(id=>{const c=serverCases.find(x=>x.id===id);return c?(c.label||'(ohne Bezeichnung)'):null}).filter(Boolean);
    if(!namen.length)return;
    const deleteRelated=await caseDeletionDialog(namen);
    if(!deleteRelated)return;
    let ok=0;const gruende=[],erledigt=[],warnungen=[];
    for(const caseId of caseIds){
      if(!serverCases.some(x=>x.id===caseId))continue;
      try{
        const res=await fetch(`/api/cases/${caseId}`,{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({deleteRelated})});
        if(res.ok){
          /* Bei fehlgeschlagener Löschung bleibt der geöffnete Fall benutzbar. */
          if(window.__activeServerCaseId===caseId)await closeServerCase(true);
          window.__onlineCaseCache.delete(caseId);ok++;erledigt.push(caseId);
          const data=await res.json().catch(()=>({}));
          if(data.warnings?.length)warnungen.push(...data.warnings);
        }
        else gruende.push(await bulkGrund(res));
      }catch(_e){gruende.push('Server nicht erreichbar.')}
    }
    bulkMeldung('gelöscht',ok,caseIds.length,gruende);
    if(warnungen.length)toast([...new Set(warnungen)].join(' '));
    bulkWahlAufraeumen(satz||caseArchivSelected,erledigt);
    await renderServerCasesPanel();
  }

  // Phase 5: "Fälle auf dem Server" zog aus dem Hauptbereich in ein eigenes Sidebar-Untermenü
  // "Falladministration" um (Nutzerwunsch: dediziertes Untermenü statt einer immer sichtbaren
  // Karte im Hauptbereich, siehe Plan). Ursprünglich als <details>-Aufklappmenü umgesetzt - das
  // verschachtelte "Fall migrieren"-Untermenü (<details class="folder-zip-menu">, position:absolute)
  // INNERHALB eines weiteren scrollenden <details> in der schmalen Sidebar rendert nachweislich
  // kaputt (abgeschnittene/verschobene Box). Stattdessen jetzt ein normaler Sidebar-Button, der wie
  // das Admin-Panel das gemeinsame zentrale #modal öffnet - kein Platzproblem, keine verschachtelten
  // Popover mehr nötig (die ZIP/Einzeldateien-Wahl ist im Modal einfach ein zweiter Button).
  /* Mehrfachauswahl, 29.08.2026 neu verdrahtet (Nutzerfund: "wenn ich die Mehrauswahl nutzen
     will, wird das Menue auf einmal kleiner").
     Die drei Handler schrieben stur nach #modalBody. Solange die Falladministration ein
     EIGENES Modal war, stimmte das. Seit sie im Einstellungsmenue nur noch EIN eingebetteter
     Baustein ist (einAdminEinbetten -> #adminDataAdminBody), warf jeder Haken die komplette
     Einstellungs-Schale samt linker Navigation weg und liess die nackte Fallliste im Dialog
     zurueck - genau das "auf einmal kleiner".
     Statt den Griff nur auf den richtigen Wirt umzubiegen, zeichnet das Anhaken jetzt GAR NICHT
     mehr neu: ein Neuzeichnen setzt den Scrollstand der Tabelle zurueck (die Liste steckt in
     einem eigenen Scrollfeld) und warf die asynchron nachgefuellten Betreuer-/Vertretungs-
     Auswahlen zurueck auf "— lädt …" (im Screenshot des Nutzers zu sehen). Das Kaestchen
     schaltet der Browser selbst um; nachzuziehen sind nur die Sammelknoepfe. */
  function caseWahlKnoepfeNachziehen(){
    document.querySelectorAll('[data-wahl-zaehler]').forEach(b=>{
      const n=(b.dataset.wahlZaehler==='archiv'?caseArchivSelected:caseAdminSelected).size;
      b.disabled=!n;
      b.textContent=b.dataset.wahlText+' ('+n+')';
    });
  }
  function caseWahlUmschalten(satz,caseId){
    if(satz.has(caseId))satz.delete(caseId);else satz.add(caseId);
    caseWahlKnoepfeNachziehen();
  }
  function caseWahlAlle(satz,attribut,faelle,an){
    if(an)faelle.forEach(c=>satz.add(c.id));else satz.clear();
    /* Aus dem SATZ statt pauschal an/aus: „Alle auswählen" waehlt bei aktiver Suche nur die
       Treffer (siehe Aufrufer) - die uebrigen Kaestchen muessen dann leer bleiben. Mit einem
       pauschalen k.checked=an waeren auch verborgene Zeilen optisch angehakt gewesen, die im
       Satz gar nicht stehen. */
    document.querySelectorAll('['+attribut+']').forEach(k=>{k.checked=satz.has(k.getAttribute(attribut))});
    caseWahlKnoepfeNachziehen();
  }
  /* Getippt wird OHNE Neuzeichnen - Zeilen werden nur ein-/ausgeblendet. Ein Neuzeichnen
     wuerfe Fokus, Scrollstand und die asynchron gefuellten Betreuer-/Vertretungsspalten weg;
     dieselbe Lektion wie bei den Auswahlkaestchen weiter unten. Der Suchtext steht als
     data-da-suche (kleingeschrieben) an jeder Zeile, die Karte rendert ihn beim Neuzeichnen
     nach Aktionen gleich mit (value + hidden je Zeile), damit der Filter Aktionen uebersteht. */
  window.__caseAdminSuche=function(wert){
    caseAdminSuche=String(wert||'');
    const q=caseAdminSuche.trim().toLowerCase();
    ['fall','archiv'].forEach(art=>{
      let treffer=0,gesamt=0;
      document.querySelectorAll('tr[data-da-tabelle="'+art+'"]').forEach(tr=>{
        gesamt++;
        const hit=!q||(tr.getAttribute('data-da-suche')||'').includes(q);
        tr.hidden=!hit;if(hit)treffer++;
      });
      const leer=document.querySelector('tr[data-da-suchleer="'+art+'"]');
      if(leer)leer.hidden=!(q&&gesamt&&!treffer);
    });
  };
  window.__caseAdminToggleSelect=function(caseId){caseWahlUmschalten(caseAdminSelected,caseId)};
  /* „Alle auswählen" nimmt nur die TREFFER der Suche - alles andere waere mit den
     Sammelaktionen (Archivieren, Löschen!) gefaehrlich: Wer nach „Meier" filtert und alle
     auswaehlt, meint die Meiers, nicht das ganze Buero. „Alle abwählen" leert dagegen den
     GANZEN Satz - ein Reset soll keinen versteckten Rest uebriglassen. */
  window.__caseAdminSelectAll=function(){caseWahlAlle(caseAdminSelected,'data-wahl-fall',serverCases.filter(c=>!c.archived&&caseSucheTrifft(c)),true)};
  window.__caseAdminSelectNone=function(){caseWahlAlle(caseAdminSelected,'data-wahl-fall',[],false)};
  window.__caseAdminBulkArchive=function(){
    bulkArchiveServerCases([...caseAdminSelected]);
  };
  window.__caseArchivToggleSelect=function(caseId){caseWahlUmschalten(caseArchivSelected,caseId)};
  window.__caseArchivSelectAll=function(){caseWahlAlle(caseArchivSelected,'data-wahl-archiv',serverCases.filter(c=>c.archived&&caseSucheTrifft(c)),true)};
  window.__caseArchivSelectNone=function(){caseWahlAlle(caseArchivSelected,'data-wahl-archiv',[],false)};
  window.__caseArchivBulkUnarchive=function(){bulkUnarchiveServerCases([...caseArchivSelected])};
  window.__caseArchivBulkDelete=function(){bulkDeleteServerCases([...caseArchivSelected],caseArchivSelected)};
  /* Nutzerwunsch 29.08.2026 ("Ausgewählte löschen fehlt noch"): auch die Fallliste bekommt die
     Sammel-Löschung. Sie stand bisher nur im "···"-Menü der einzelnen Zeile - wer zehn Fälle
     wegräumen wollte, musste zehnmal durchs Menü. Bleibt Admin-Sache wie dort. */
  window.__caseAdminBulkDelete=function(){bulkDeleteServerCases([...caseAdminSelected],caseAdminSelected)};

  /* „Zuletzt bearbeitet" (29.08.2026): Person und Zeitpunkt der letzten Stammdaten-Aenderung
     (stammdatenUpdatedByName/At aus /api/cases), kompakt formatiert. Von beiden Karten genutzt. */
  const daZuletzt=c=>{
    const t=String(c.stammdatenUpdatedAt||'');
    if(!t)return '—';
    const wann=t.slice(8,10)+'.'+t.slice(5,7)+'.'+t.slice(2,4)+(t.length>15?(' '+t.slice(11,16)):'');
    return (c.stammdatenUpdatedByName?esc(c.stammdatenUpdatedByName)+' · ':'')+esc(wann);
  };
  function caseSucheZeileHTML(hinweis){
    return `<div class="da-row da-suchzeile"><span class="da-row-label">Suche</span>
        <input type="search" class="da-suche" value="${escAttr(caseAdminSuche)}" placeholder="Name oder Aktenzeichen …" aria-label="Fälle durchsuchen" oninput="window.__caseAdminSuche(this.value)">
        ${hinweis?`<span class="da-suche-hinweis">${hinweis}</span>`:''}
      </div>`;
  }
  /* Die Falldaten-Karte, geteilt (Nutzerwunsch 29.08.2026, Schritt 2b): Die Sidebar-Menues
     „Fälle" und „Fallarchiv" bleiben als Schnellzugriffe bestehen, zeigen aber DIESELBEN
     Karten wie die Datenadministration - vorher waren es drei verschieden maechtige
     Falllisten. einzeln=true heisst: die Karte steht allein in ihrem Dialog (der Suchhinweis
     „filtert auch das Archiv" entfaellt dann, weil kein Archiv daneben steht). */
  function caseFallKarteHTML(einzeln){
    // Layout-Optimierung: der frueher fast leere, volle-Breite gruene "Aktiver Fall geöffnet"-Balken
    // ist jetzt ein kompakter Chip oben rechts in der Kopfzeile der Falldaten-Karte; die Aktionen
    // (Backup/Schließen) stehen in einer eigenen, mit "Aktiver Fall" beschrifteten Zeile.
    const activePill=(window.__activeServerCaseId||demoOffenerFallId())?`<span class="da-chip ok" title="Es ist gerade ein Fall geöffnet.">● Aktiver Fall geöffnet<span id="activeCasePresenceChips"></span></span>`:'';
    const activeCaseObj=window.__activeServerCaseId?serverCases.find(c=>c.id===window.__activeServerCaseId):null;
    const activeIdEsc=escAttr(window.__activeServerCaseId||'');
    const activeLabelEsc=escAttr(activeCaseObj?(activeCaseObj.label||''):'');
    const activeButtons=window.__activeServerCaseId?`
        <button type="button" class="btn light" onclick="window.__onlineCaseSync.backup()">Backup</button>
        <button type="button" class="btn secondary" onclick="window.__onlineCaseSync.close()">Aktiven Fall schließen</button>
        ${canManageCases()?`<button type="button" class="btn light" onclick="window.__onlineCaseSync.archive('${activeIdEsc}','${activeLabelEsc}')">Aktiven Fall archivieren</button>`:''}
        ${window.__currentUser?.isAdmin?`<button type="button" class="btn danger" onclick="window.__onlineCaseSync.remove('${activeIdEsc}','${activeLabelEsc}')">Aktiven Fall löschen</button>`:''}`:'';
    // Nutzerwunsch Runde 9: Gesamtsicherung (ZIP aller Fälle herunterladen) UND ein Gesamtbackup
    // wieder einladen sollen direkt aus der Falladministration heraus erreichbar sein, nicht nur
    // ueber das separate Sicherung-Menue. "Gesamtbackup einladen" nutzt bewusst dieselbe, bereits
    // bestehende migrateServerCaseFromZip() - die erkennt eine Komplettsicherung.zip (mehrere
    // Fall-Unterordner) bereits automatisch und migriert alle enthaltenen Faelle in einem Rutsch
    // (siehe Kommentar dort); hier nur ein zweiter, klarer benannter Einstiegspunkt fuer denselben
    // Ablauf, damit der Zweck nicht hinter "Fall aus ZIP-Datei migrieren" verborgen bleibt.
    // Nutzerwunsch Runde 13: drei klar benannte Importarten (statt der bisherigen zwei generischen
    // Migrationswege) - jede mit einem Ordner/ZIP-Untermenue (gleiche .folder-zip-menu-Optik wie
    // "Fall migrieren" im Admin-Panel-Fälle-Tab). Einzelfallimport = genau ein Fall; Mehrfallimport =
    // offen, jede ZIP/jeder Ordner mit mehreren Fall-Unterordnern (auch eine Teilmenge); Gesamtimport
    // = erwartet gezielt die Struktur einer Gesamtsicherung (Fallordner + "Archiv/<Fall>/..."). Jeder
    // migrierte Fall durchläuft dabei automatisch den Dopplungs-Abgleich in
    // migrateCurrentStateAsServerCase() (siehe dort).
    const importMenuHTML=(title,folderFn,zipFn)=>`<details class="folder-zip-menu">
        <summary class="btn light">${title}</summary>
        <div class="folder-zip-menu-body">
          <button type="button" onclick="event.preventDefault();this.closest('details').removeAttribute('open');window.__onlineCaseSync.${folderFn}()">Import Ordner</button>
          <button type="button" onclick="event.preventDefault();this.closest('details').removeAttribute('open');window.__onlineCaseSync.${zipFn}()">Import ZIP</button>
        </div>
      </details>`;
    // Sinnvolle Reihenfolge (Nutzerwunsch): erst die Fall-Verwaltung (Neuen Fall anlegen + die drei
    // Importarten), dann die Aktionen zum aktiven Fall (Backup/Rausladen), zuletzt die büroweite
    // Gesamtsicherung. So sind gleichartige Aktionen gruppiert statt Backup/Rausladen vorangestellt.
    const createImportButtons=canManageCases()?`
        <button type="button" class="btn" onclick="window.__onlineCaseSync.create()">Neuen Fall anlegen</button>
        ${importMenuHTML('Einzelfallimport','importSingleFolder','importSingleZip')}
        ${importMenuHTML('Mehrfallimport','importMultiFolder','importMultiZip')}`:'';
    // Gesamtimport (Nutzerwunsch): er importiert ALLE Fälle (aktive + archivierte) aus einer
    // Gesamtsicherung - also das direkte Gegenstück zu "Gesamtsicherung (ZIP) herunterladen" und
    // gehört daher in die Sicherung-Zeile, nicht zu den Einzel-/Mehrfall-Importen.
    // Nutzerwunsch: Import (Gesamtimport) vor Export (Herunterladen) - konsistent zur Import-über-
    // Export-Reihenfolge der Datensektionen.
    const gesamtButton=canManageCases()?`${importMenuHTML('Gesamtimport','importGesamtFolder','importGesamtZip')}`:'';
    // Gesamtexport (Nutzerwunsch 15.08.2026): das Gegenstück direkt daneben — im lokalen Modus
    // lädt er die komplette Gesamtsicherung (alle Fälle samt Büroorganisation, Adressbuch,
    // Zugangsdaten, Kalender & Aufgaben) als ein ZIP herunter; im reinen Online-Modus erklärt
    // downloadAllCasesZip() den serverseitigen Sicherungsweg.
    const gesamtExportButton=canManageCases()?`<button type="button" class="btn light" title="Alle Fälle (aktive + archivierte) samt Büroorganisation, Adressbuch und Zugangsdaten als ein ZIP herunterladen – das direkte Gegenstück zum Gesamtimport" onclick="window.downloadAllCasesZip?window.downloadAllCasesZip():downloadAllBackupsZip()">Gesamtexport (ZIP)</button>`:'';
    // Layout-Optimierung: statt einer einzigen, unuebersichtlich umbrechenden Button-Reihe drei
    // beschriftete Zeilen (Fälle / Aktiver Fall / Sicherung) im selben da-row-Muster wie die
    // Büroorganisation-/Zugangsdaten-Sektionen - gleichartige Aktionen gruppiert, Buttons aller
    // Zeilen an derselben Kante.
    const manageRow=createImportButtons?`<div class="da-row"><span class="da-row-label">Fälle</span>${createImportButtons}</div>`:'';
    const activeRow=activeButtons?`<div class="da-row"><span class="da-row-label">Aktiver Fall</span>${activeButtons}</div>`:'';
    const sicherRow=(gesamtButton||gesamtExportButton)?`<div class="da-row"><span class="da-row-label">Sicherung</span>${gesamtButton}${gesamtExportButton}</div>`:'';
    // Plan Abschnitt AL, Phase 1: archivierte Faelle tauchen hier nicht mehr auf (eigenes
    // "Fallarchiv"-Untermenue, siehe caseArchiveModalHTML unten).
    const activeCases=serverCases.filter(c=>!c.archived);
    /* Auswahl gegen die aktuelle Liste abgleichen. Wird ein angehakter Fall einzeln archiviert,
       gehoert seine Kennung nicht mehr in den Satz - sonst zaehlte "Ausgewählte archivieren (1)"
       einen Fall mit, den die Tabelle gar nicht mehr zeigt, und die Sammelaktion liefe ins
       Leere. Hier im Karten-Bauer statt in den Einzelaktionen: das ist die eine Stelle, durch
       die JEDER Stand geht (Datenadministration UND Sidebar-Menue). */
    [...caseAdminSelected].forEach(id=>{if(!activeCases.some(c=>c.id===id))caseAdminSelected.delete(id)});
    const darfLoeschen=!!window.__currentUser?.isAdmin;
    // Bulk-Auswahl (Nutzerwunsch Runde 8): Kopfzeile mit Alle-auswaehlen/-abwaehlen + der einzigen
    // sinnvollen Bulk-Aktion "Archivieren" (Reinladen/Rausladen betreffen immer nur GENAU einen
    // aktiven Fall gleichzeitig, daher bewusst kein Bulk-Reinladen/-Rausladen).
    // data-wahl-zaehler/-text: Beschriftung und Sperre zieht caseWahlKnoepfeNachziehen() beim
    // Anhaken punktuell nach, ohne die Karte neu zu zeichnen.
    const bulkRow=canManageCases()&&activeCases.length?`<div class="da-row"><span class="da-row-label">Auswahl</span>
        <button type="button" class="btn light" onclick="window.__caseAdminSelectAll()">Alle auswählen</button>
        <button type="button" class="btn light" onclick="window.__caseAdminSelectNone()">Alle abwählen</button>
        <button type="button" class="btn" data-wahl-zaehler="fall" data-wahl-text="Ausgewählte archivieren" ${caseAdminSelected.size?'':'disabled'} onclick="window.__caseAdminBulkArchive()">Ausgewählte archivieren (${caseAdminSelected.size})</button>
        ${darfLoeschen?`<button type="button" class="btn danger" data-wahl-zaehler="fall" data-wahl-text="Ausgewählte löschen" ${caseAdminSelected.size?'':'disabled'} onclick="window.__caseAdminBulkDelete()">Ausgewählte löschen (${caseAdminSelected.size})</button>`:''}
      </div>`:'';
    const sucheRow=(einzeln?activeCases.length:serverCases.length)?caseSucheZeileHTML(einzeln?'':'filtert Falldaten und Fallarchiv'):'';
    // Nutzerwunsch Runde 13 ("wieder das vorhergegangene Listendesign"): auf die klaren AskUser-
    // Question-Antworten hin ("Einfache Tabelle statt Karten") auf die drei wesentlichen Spalten
    // reduziert - Name/Aktenzeichen/Aktionen, ohne den Status-Punkt (Cache-Indikator) und die
    // "Zuletzt bearbeitet"-Spalte aus Runde 9. Bulk-Auswahl (Archivieren) bleibt erhalten, das ist
    // eine unabhaengige, bereits vorher bestehende Funktion, keine Karten-vs-Tabelle-Frage.
    const canManage=canManageCases();
    // Datenadministration (Nutzerwunsch): Bestandsauskunft je Fall - WIE VIEL ist erfasst?
    // Stammdaten (Name gesetzt), Kontakte (case_contacts) und Inhalte (Dokumente/Verlauf/
    // Versandhistorie). Das ist KEINE Aussage ueber exportierte Dateien - ein frisch angelegter
    // Fall hat schlicht 0, das ist kein Fehler und wird deshalb neutral (grau) gezeigt.
    // Die Zaehler liefert GET /api/cases (listCasesStmt); fehlen die Felder (Server noch auf altem
    // Stand), zeigen die Chips neutral "–" statt falscher Aussagen.
    const daChip=(state,text,title)=>`<span class="da-chip ${state}" title="${escAttr(title||'')}">${text}</span>`;
    const caseChips=c=>{
      if(c.contactsCount===undefined){
        const u=daChip('unknown','–','Status unbekannt – Fallliste wurde ohne Statusfelder geladen (Server neu starten).');
        return `<td>${u}</td><td>${u}</td><td>${u}</td>`;
      }
      /* Nutzerwunsch 2026-07-21 (Mock-up abgenommen): Die Spalten beschreiben FALLINHALTE, nicht
         Dateien. Frueher las sich „Adressbuch: fehlt" wie ein Fehler, obwohl ein frisch angelegter
         Fall schlicht noch keine Kontakte hat. Daher: neutrale 0 statt der orangen „fehlt"-Warnung,
         Zahl statt blossem Haken bei den Inhalten, und Erklaertexte ohne Import-Bezug. Die orange
         Warnfarbe bleibt damit fuer echte Probleme reserviert. */
      const stamm=c.hasStammdaten
        ?daChip('ok','✓','Stammdaten vorhanden (Name der betreuten Person ist befüllt).')
        :daChip('miss','fehlt','Kein Name der betreuten Person hinterlegt – die Stammdaten sind noch leer.');
      const kontakte=Number(c.contactsCount||0);
      const addr=kontakte>0
        ?daChip('ok',`✓ ${kontakte}`,`${kontakte} Kontakt(e) im Adressbuch dieses Falls.`)
        :daChip('unknown','0','Noch keine Kontakte erfasst.');
      const sichN=Number(c.reportsCount||0)+Number(c.dokuCount||0)+Number(c.exportHistoryCount||0);
      const sich=sichN>0
        ?daChip('ok',`✓ ${sichN}`,`Dokumente: ${c.reportsCount||0} · Verlaufseinträge: ${c.dokuCount||0} · Versandhistorie: ${c.exportHistoryCount||0}`)
        :daChip('unknown','0','Noch keine Dokumente, Verlaufseinträge oder Versandhistorie.');
      return `<td>${stamm}</td><td>${addr}</td><td>${sich}</td>`;
    };
    const headerCells=[
      canManage?'<th class="da-wahl"></th>':'',
      '<th class="da-name">Name</th>','<th>Aktenzeichen</th>',
      '<th>Stammdaten</th>','<th title="Anzahl der Kontakte im Adressbuch dieses Falls.">Kontakte</th>','<th title="Dokumente, Verlaufseinträge und Versandhistorie dieses Falls.">Inhalte</th>',
      '<th title="Welcher rechtliche Betreuer bearbeitet diesen Fall (zählt im Qualifikationsmanager)">Rechtl. Betreuer</th>',
      '<th title="Wer vertritt bei Abwesenheit des rechtlichen Betreuers (reine Angabe - vergibt keine Zugriffsrechte)">Vertretung</th>',
      '<th title="Person und Zeitpunkt der letzten Stammdaten-Änderung">Zuletzt bearbeitet</th>',
      '<th class="da-akt" style="width:1%;white-space:nowrap">Aktionen</th>'
    ].join('');
    const bodyRows=activeCases.length?activeCases.map(c=>{
      const isActive=c.id===window.__activeServerCaseId;
    /* istOffen ist die ANZEIGE-Wahrheit (Demo eingeschlossen); isActive bleibt die
       Server-Wahrheit und schaltet weiterhin allein den „Schließen"-Weg. */
    const istOffen=isActive||(String(c.id)===demoOffenerFallId());
      return `<tr${istOffen?' class="da-fall-aktiv"':''} data-da-tabelle="fall" data-da-suche="${escAttr(((c.label||'')+' '+(c.fileNumber||'')).toLowerCase())}"${caseSucheTrifft(c)?'':' hidden'}>
        ${canManage?`<td class="da-wahl"><input type="checkbox" data-wahl-fall="${escAttr(c.id)}" aria-label="${escAttr(c.label||'Fall')} auswählen" ${caseAdminSelected.has(c.id)?'checked':''} onchange="window.__caseAdminToggleSelect('${escAttr(c.id)}')"></td>`:''}
        <td class="da-name">${esc(c.label||'(ohne Bezeichnung)')}${istOffen?' <strong>· aktiv</strong>':''}</td>
        <td>${esc(c.fileNumber||'—')}</td>
        ${caseChips(c)}
        <td><select class="da-rb" data-rb-case="${escAttr(c.id)}"${canManage?'':' disabled'} onchange="window.__caseSetBetreuer&&window.__caseSetBetreuer('${escAttr(c.id)}',this.value)" style="max-width:170px;min-width:118px;font-size:11px;padding:3px 5px"><option value="">— lädt …</option></select></td>
        <td><select class="da-vt" data-vt-case="${escAttr(c.id)}"${canManage?'':' disabled'} onchange="window.__caseSetVertretung&&window.__caseSetVertretung('${escAttr(c.id)}',this.value,this)" style="max-width:170px;min-width:118px;font-size:11px;padding:3px 5px"><option value="">— lädt …</option></select></td>
        <td style="white-space:nowrap;color:var(--muted)">${daZuletzt(c)}</td>
        <!-- 29.08.2026 (Nutzerfund „die Tabelle muss horizontal gescrollt werden"): Die
             Aktionsspalte war mit 377px EIN DRITTEL der Tabelle - vier Textknoepfe fuer vier sehr
             verschiedene Haeufigkeiten. Schlimmer noch: weil sie rechts klebt, lag sie im
             ungescrollten Zustand ueber 105px der Spalte „Zuletzt bearbeitet" (gemessen), deren
             Text damit abgeschnitten war. Jetzt bleibt nur die taegliche Aktion sichtbar; die
             drei Ausnahmen stehen im Menue. Nebeneffekt, der zaehlt: „Löschen" ist kein
             Fehlklick mehr direkt neben „Archivieren".
             Die Werte gehen als data-Attribute mit - das Menue baut seine Knoepfe daraus per DOM
             und braucht keine Zeichenkette in einem inline-Handler. -->
        <td class="da-akt">
          <div class="da-akt-row da-akt-kurz">
            ${isActive?`<button type="button" class="btn light da-akt-haupt" title="Diesen Fall schließen" onclick="window.__onlineCaseSync.close()">Schließen</button>`:istOffen?`<button type="button" class="btn light da-akt-haupt" disabled title="Dieser Vorführfall ist gerade geöffnet.">Geöffnet</button>`:`<button type="button" class="btn light da-akt-haupt" title="Diesen Fall öffnen" onclick="window.__onlineCaseSync.open('${escAttr(c.id)}','${escAttr(c.label||'')}').then(()=>closeModal())">Öffnen</button>`}
            <button type="button" class="btn light da-akt-mehr" title="Weitere Aktionen" aria-label="Weitere Aktionen für ${escAttr(c.label||'diesen Fall')}" aria-haspopup="menu"
              data-fall="${escAttr(c.id)}" data-label="${escAttr(c.label||'')}" data-az="${escAttr(c.fileNumber||'')}"
              data-darf-verwalten="${canManage?'1':''}" data-darf-loeschen="${window.__currentUser?.isAdmin?'1':''}"
              onclick="window.__caseAktionsmenue(this)">···</button>
          </div>
        </td>
      </tr>`;
    }).join('')+`<tr data-da-suchleer="fall"${(caseAdminSuche.trim()&&!activeCases.some(caseSucheTrifft))?'':' hidden'}><td colspan="${canManage?10:9}" class="calmini-agenda-empty">Kein Fall passt zur Suche.</td></tr>`:`<tr><td colspan="${canManage?10:9}" class="calmini-agenda-empty">Noch keine Fälle angelegt.</td></tr>`;
    const table=`<div class="bu-table-wrap"><table class="bu-table"><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
    // Kartensymbol: die Person aus dem Sidebar-Menue „Fälle" statt des frueheren Aktenordners
    // (Nutzerwunsch 29.08.2026: "das Icon von Fälle (der Mensch) ist besser") - Faelle SIND
    // Menschen, der Ordner passte eher zu den Datensektionen darunter.
    const fallSection=`<div class="da-section">
      <div class="da-head">${FALL_ICON}<div class="da-head-main"><div class="da-title">Falldaten</div><div class="da-sub">Fälle auf dem Server – anlegen, importieren, öffnen, archivieren und sichern. Die Spalten zeigen je Fall, welche Inhalte erfasst sind – nicht, ob Dateien exportiert wurden.</div></div>${activePill}</div>
      ${manageRow}${activeRow}${sicherRow}${bulkRow}${sucheRow}
      <div class="da-table-wrap">${table}</div>
    </div>`;
    return fallSection;
  }

  /* Die Fallarchiv-Karte, ebenso geteilt (Datenadministration + Sidebar-Menue „Fallarchiv").
     Sie uebernimmt die bewusste Entscheidung des alten Fallarchivs: KEIN Oeffnen aus dem
     Archiv heraus - „Zurückholen" ist der einzige Weg, mit einem archivierten Fall
     weiterzuarbeiten; Loeschen bleibt Admin-Sache wie in der Fallliste. Die Karte steht auch
     mit leerem Archiv da, damit der Ort auffindbar ist, BEVOR man ihn braucht - dann nur mit
     einem Satz statt einer leeren Tabelle. */
  function caseArchivKarteHTML(einzeln){
    const canManage=canManageCases();
    const darfLoeschen=!!window.__currentUser?.isAdmin;
    const archivierte=serverCases.filter(c=>c.archived);
    // Gleicher Abgleich wie im Fall-Bauer: zurueckgeholte/geloeschte Kennungen aus dem Satz.
    [...caseArchivSelected].forEach(id=>{if(!archivierte.some(c=>c.id===id))caseArchivSelected.delete(id)});
    /* Allein im Dialog braucht die Karte eine EIGENE Suchzeile - in der Datenadministration
       filtert das eine Feld der Falldaten-Karte beide Tabellen mit. */
    const sucheZeile=(einzeln&&archivierte.length)?caseSucheZeileHTML(''):'';
    const archivIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8"></path><rect x="1" y="3" width="22" height="5" rx="1"></rect><path d="M10 12h4"></path></svg>';
    /* Mehrfachauswahl auch im Archiv (Nutzerwunsch 29.08.2026). Andere Sammelaktionen als oben:
       zurueckholen (wer Faelle verwalten darf) und loeschen (nur Admins) - dieselbe
       Rechteverteilung wie bei den Einzelknoepfen der Zeile, damit die Sammelaktion nichts
       erlaubt, was einzeln verboten waere. Die Wahlspalte kommt nur, wenn ueberhaupt eine der
       beiden Aktionen offensteht; sonst waere sie eine Auswahl ohne Zweck. */
    const archivWahl=canManage||darfLoeschen;
    const archivRows=archivierte.map(c=>`<tr data-da-tabelle="archiv" data-da-suche="${escAttr(((c.label||'')+' '+(c.fileNumber||'')).toLowerCase())}"${caseSucheTrifft(c)?'':' hidden'}>
        ${archivWahl?`<td class="da-wahl"><input type="checkbox" data-wahl-archiv="${escAttr(c.id)}" aria-label="${escAttr(c.label||'Fall')} auswählen" ${caseArchivSelected.has(c.id)?'checked':''} onchange="window.__caseArchivToggleSelect('${escAttr(c.id)}')"></td>`:''}
        <td class="da-name">${esc(c.label||'(ohne Bezeichnung)')}</td>
        <td>${esc(c.fileNumber||'—')}</td>
        <td style="white-space:nowrap;color:var(--muted)">${c.archivedAt?esc(relativeTime(c.archivedAt)):'—'}</td>
        <td style="white-space:nowrap;color:var(--muted)">${daZuletzt(c)}</td>
        <td class="da-akt"><div class="da-akt-row">
          ${canManage?`<button type="button" class="btn light" title="Der Fall erscheint wieder in der normalen Fallauswahl" onclick="window.__onlineCaseSync.unarchive('${escAttr(c.id)}','${escAttr(c.label||'')}')">Zurückholen</button>`:''}
          ${darfLoeschen?`<button type="button" class="btn danger" onclick="window.__onlineCaseSync.remove('${escAttr(c.id)}','${escAttr(c.label||'')}')">Löschen</button>`:''}
        </div></td>
      </tr>`).join('');
    const archivSuchleer=`<tr data-da-suchleer="archiv"${(caseAdminSuche.trim()&&archivierte.length&&!archivierte.some(caseSucheTrifft))?'':' hidden'}><td colspan="${archivWahl?6:5}" class="calmini-agenda-empty">Kein archivierter Fall passt zur Suche.</td></tr>`;
    const archivBulk=(archivierte.length&&archivWahl)?`<div class="da-row"><span class="da-row-label">Auswahl</span>
        <button type="button" class="btn light" onclick="window.__caseArchivSelectAll()">Alle auswählen</button>
        <button type="button" class="btn light" onclick="window.__caseArchivSelectNone()">Alle abwählen</button>
        ${canManage?`<button type="button" class="btn" data-wahl-zaehler="archiv" data-wahl-text="Ausgewählte zurückholen" ${caseArchivSelected.size?'':'disabled'} onclick="window.__caseArchivBulkUnarchive()">Ausgewählte zurückholen (${caseArchivSelected.size})</button>`:''}
        ${darfLoeschen?`<button type="button" class="btn danger" data-wahl-zaehler="archiv" data-wahl-text="Ausgewählte löschen" ${caseArchivSelected.size?'':'disabled'} onclick="window.__caseArchivBulkDelete()">Ausgewählte löschen (${caseArchivSelected.size})</button>`:''}
      </div>`:'';
    const archivSection=`<div class="da-section">
      <div class="da-head">${archivIcon}<div class="da-head-main"><div class="da-title">Fallarchiv</div><div class="da-sub">Archivierte Fälle sind vollständig erhalten, erscheinen aber nicht in der normalen Fallauswahl. „Zurückholen" macht das rückgängig – erst danach lässt sich der Fall wieder öffnen.</div></div></div>
      ${archivBulk}${sucheZeile}
      ${archivierte.length?`<div class="da-table-wrap"><div class="bu-table-wrap"><table class="bu-table"><thead><tr>
        ${archivWahl?'<th class="da-wahl"></th>':''}<th class="da-name">Name</th><th>Aktenzeichen</th><th>Archiviert</th><th title="Person und Zeitpunkt der letzten Stammdaten-Änderung">Zuletzt bearbeitet</th><th class="da-akt" style="width:1%;white-space:nowrap">Aktionen</th>
      </tr></thead><tbody>${archivRows}${archivSuchleer}</tbody></table></div></div>`
      :'<p class="da-note-inline" style="margin:10px 0 2px">Kein Fall archiviert.</p>'}
    </div>`;
    return archivSection;
  }

  // Datenadministration: beide Fall-Karten plus die buerouebergreifenden Datensektionen
  // (Bueroorganisation Excel/ODS/CSV, Zugangsdaten-JSON, Kalender & Aufgaben) aus
  // data-admin-script-v1.
  function caseAdminModalHTML(){
    const dataSections=typeof window.__dataAdminSectionsHTML==='function'?window.__dataAdminSectionsHTML():'';
    return `<div class="data-admin-view">${caseFallKarteHTML(false)}${caseArchivKarteHTML(false)}${dataSections}</div>`;
  }

  /* Aktionsmenue der Fallliste (29.08.2026). Bewusst KEIN <details> mit absolut positioniertem
     Koerper: die Tabelle steckt in einem Scroll-Container (.bu-table-wrap, overflow:auto,
     max-height 340px). Ein Menue darin wuerde an der Containerkante abgeschnitten - bei der
     letzten Zeile waere es unbenutzbar. Es haengt deshalb mit position:fixed am <body> und wird
     beim Oeffnen ausgerechnet. Folgerichtig muss es sich schliessen, sobald irgendetwas scrollt -
     sonst schwebt es neben der Zeile, zu der es gehoert.
     Die Handler werden per addEventListener gesetzt, nicht als Zeichenkette: Fallname und
     Aktenzeichen kommen aus Nutzereingaben und muessten sonst durch zwei Maskierungsebenen. */
  window.__caseAktionsmenue=function(knopf){
    const offen=document.querySelector('.da-akt-menue');
    if(offen){const w=offen.dataset.fuer;offen.remove();if(w===knopf.dataset.fall)return}
    const d=knopf.dataset;
    const menue=document.createElement('div');
    menue.className='da-akt-menue';
    menue.setAttribute('role','menu');
    menue.dataset.fuer=d.fall;
    const eintrag=(text,art,fn)=>{
      const b=document.createElement('button');
      b.type='button';b.setAttribute('role','menuitem');
      if(art)b.className=art;
      b.textContent=text;
      b.addEventListener('click',()=>{zu();fn()});
      menue.appendChild(b);
    };
    if(d.darfVerwalten){
      eintrag('Umbenennen','',()=>window.__onlineCaseSync.rename(d.fall,d.label,d.az));
      eintrag('Archivieren','',()=>window.__onlineCaseSync.archive(d.fall,d.label));
    }
    if(d.darfLoeschen)eintrag('Löschen','gefahr',()=>window.__onlineCaseSync.remove(d.fall,d.label));
    if(!menue.children.length)return;
    /* Verankert im Dialog, nicht am <body>: Ein am body haengendes Overlay ueberlebt das
       Schliessen des Dialogs und schwebt dann allein auf der Seite (am Pruefstand gesehen).
       position:fixed verhaelt sich hier trotzdem wie am Viewport - nachgemessen: kein Vorfahr
       mit transform/filter/perspective/will-change, ein fixed-Kind bei top/left 100 landet
       exakt bei 100/100. */
    (document.getElementById('modal')||document.body).appendChild(menue);
    /* Rechtsbuendig zum Knopf; nach oben klappen, wenn unten kein Platz mehr ist. */
    const r=knopf.getBoundingClientRect(),m=menue.getBoundingClientRect();
    const platzUnten=window.innerHeight-r.bottom;
    menue.style.left=Math.max(8,Math.min(r.right-m.width,window.innerWidth-m.width-8))+'px';
    menue.style.top=(platzUnten>m.height+10?r.bottom+4:Math.max(8,r.top-m.height-4))+'px';
    (menue.querySelector('button')||menue).focus?.();
    function zu(){
      menue.remove();
      document.removeEventListener('mousedown',aussen,true);
      document.removeEventListener('keydown',taste,true);
      window.removeEventListener('scroll',zu,true);
      window.removeEventListener('resize',zu,true);
    }
    function aussen(ev){if(!menue.contains(ev.target)&&ev.target!==knopf)zu()}
    function taste(ev){if(ev.key==='Escape'){zu();knopf.focus()}}
    /* Erst im naechsten Zyklus horchen, sonst schliesst der Klick, der gerade geoeffnet hat. */
    setTimeout(()=>{
      document.addEventListener('mousedown',aussen,true);
      document.addEventListener('keydown',taste,true);
      window.addEventListener('scroll',zu,true);
      window.addEventListener('resize',zu,true);
    },0);
  };

  function openCaseAdminModal(){
    /* Online abgeloest: aufgegangen im Bereich „Datenadministration" (das Menue bettet
       den Verwaltungs-Reiter ein, es ruft NICHT diese Funktion). */
    if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('datenadmin');
    document.getElementById('modalTitle').textContent='Datenadministration';
    document.getElementById('modalBody').innerHTML=caseAdminModalHTML();
    document.getElementById('modal').classList.remove('hidden');
    try{if(window.__caseAdminFillBetreuer)window.__caseAdminFillBetreuer();}catch(_e){}
  }
  // Fuer den Admin-Panel-Tab "Datenadministration" (admin-panel-script-v1): dasselbe Markup,
  // dort in die Admin-Shell eingebettet statt als eigenstaendiges Modal.
  window.__caseAdminContentHTML=caseAdminModalHTML;

  /* Tooltips der Zaehlpunkte (Nutzerfund 29.08.2026 "Die Tooltips fehlen!"): JEDER andere
     Zaehlpunkt der Seitenleiste erklaert sich beim Ueberfahren (Falldokumentation, Aufgaben,
     Fristen, Fallbeginn, Betreuungsuebersicht, ... - alle setzen el.title). Nur die drei
     Fall-Zaehler hier taten es nicht. Gleiches Muster: Zahl + Einheit, Leertext bei 0. */
  const fallZaehlTitel=n=>n?(n===1?'1 Fall auf dem Server':n+' Fälle auf dem Server'):'Noch kein Fall auf dem Server';
  const archivZaehlTitel=n=>n?(n===1?'1 archivierter Fall':n+' archivierte Fälle'):'Kein Fall archiviert';
  function caseAdminTriggerHTML(){
    const activeCount=serverCases.filter(c=>!c.archived).length;
    return `<button type="button" class="service-accounts-btn no-print" data-case-admin-menu onclick="window.__onlineCaseSync.openAdmin()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg></span><span>Datenadministration</span></span> <span class="ai-status-indicator" data-case-admin-count title="${escAttr(fallZaehlTitel(activeCount))}">${activeCount}</span></button>`;
  }

  // Sidebar-Menue "Fälle" (Nutzerwunsch 29.08.2026, Schritt 2b): bleibt als Schnellzugriff fuer
  // ALLE Online-Nutzer bestehen, zeigt aber DIESELBE Falldaten-Karte wie die Datenadministration -
  // die fruehere "Fallverwaltung light" (eigene 3-Spalten-Tabelle ohne Statuschips/Suche/Auswahl)
  // war die letzte dritte Fallliste mit eigenem Funktionsumfang. Die Rechte regeln die Karte
  // selbst: ohne Verwaltungsrecht keine Anlege-/Import-/Auswahlzeilen, ohne Admin kein Loeschen.
  const FALL_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6"></path></svg>';
  function caseListModalHTML(){
    return `<div class="data-admin-view">${caseFallKarteHTML(true)}</div>`;
  }
/* Mobile case lists retain the existing case store, permissions and mutation functions. */
const CM={archive:false,screen:'list',id:'',view:null,guard:null,busy:false,loading:false,error:'',request:0,states:{}};
const cmActive=()=>!!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active');
const cmVisible=()=>!!document.querySelector('#modal:not(.hidden) .mobile-case-management');
const cmNode=(tag,cls,text)=>window.__mobileUI.node(tag,cls,text);
const cmButton=(label,run,extra={})=>window.__mobileUI.button({label,onClick:run,...extra});
const cmState=()=>CM.states[CM.archive?'archive':'active']||(CM.states[CM.archive?'archive':'active']={query:'',search:false,status:'all',content:'all',year:'all',sort:'name',select:false,selected:new Set(),scroll:0});
const cmManage=()=>canManageCases()&&!window.__mwReadOnly;
const cmDelete=()=>!!window.__currentUser?.isAdmin&&!window.__mwReadOnly;
function cmDate(value){if(!value)return '—';const d=new Date(String(value).replace(' ','T'));return Number.isNaN(d.getTime())?String(value):d.toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'})}
function cmRows(){const s=cmState(),q=s.query.trim().toLocaleLowerCase('de');return serverCases.filter(c=>!!c.archived===CM.archive).filter(c=>!q||[c.label,c.fileNumber,c.ownerName].filter(Boolean).join(' ').toLocaleLowerCase('de').includes(q)).filter(c=>{
 const opened=String(c.id)===String(window.__activeServerCaseId||demoOffenerFallId());
 if(s.status==='opened'&&!opened||s.status==='closed'&&opened||s.status==='missing'&&c.hasStammdaten!==false)return false;
 if(s.year!=='all'&&String(c.archivedAt||'').slice(0,4)!==s.year)return false;
 const known=c.reportsCount!==undefined||c.dokuCount!==undefined||c.exportHistoryCount!==undefined,n=Number(c.reportsCount||0)+Number(c.dokuCount||0)+Number(c.exportHistoryCount||0);
 return s.content==='all'||s.content==='unknown'&&!known||s.content==='filled'&&known&&n>0||s.content==='empty'&&known&&!n;
 }).sort((a,b)=>s.sort==='name'?String(a.label||'').localeCompare(String(b.label||''),'de'):String(s.sort==='archived'?b.archivedAt||'':b.stammdatenUpdatedAt||'').localeCompare(String(s.sort==='archived'?a.archivedAt||'':a.stammdatenUpdatedAt||'')));}
window.addEventListener('mobileBeforeNavigate',event=>{if(CM.busy&&cmVisible()){event.preventDefault();window.toast?.('Bitte den laufenden Vorgang abwarten.')}});
function cmMount(config){const v=window.__mobileUI.createView(config);CM.view=window.__mobileUI.mount(CM.archive?'case-archive-management':'cases',v,'mobile-case-management '+(CM.archive?'mobile-case-archive-view':'mobile-cases-view'));return v;}
function cmGo(screen,id){if(CM.screen==='list'&&CM.view?.root.isConnected)cmState().scroll=CM.view.content.scrollTop;CM.screen=screen;CM.id=id||'';cmRender();}
async function cmOpen(archive){CM.archive=!!archive;CM.screen='list';CM.id='';CM.error='';cmRender();await cmRefresh();}
async function cmRefresh(){if(CM.loading)return;const request=++CM.request,root=CM.view?.root;CM.loading=true;CM.error='';if(cmVisible()&&!['form','assignment'].includes(CM.screen))cmRender();try{await fetchServerCases(true,true)}catch(e){CM.error=e.message||'Fälle konnten nicht geladen werden.'}finally{if(request!==CM.request)return;CM.loading=false;if(cmVisible()&&!['form','assignment'].includes(CM.screen))cmRender()}}
async function cmRun(fn){if(CM.busy||CM.loading)return;CM.busy=true;const root=CM.view?.root,guard=CM.guard;root?.querySelectorAll('button').forEach(b=>b.disabled=true);try{await fn()}catch(e){toast(e.message||'Aktion fehlgeschlagen.')}finally{CM.busy=false;if(cmVisible()&&!['form','assignment'].includes(CM.screen))cmRender()}}
function cmRender(){
 if(!cmActive())return;
 if(['form','assignment'].includes(CM.screen)&&CM.guard?.active())return;
 const ui=window.__mobileUI,s=cmState(),body=cmNode('div','morg-content'),title=CM.archive?'Fallarchiv':'Fälle';
 for(const id of [...s.selected])if(!serverCases.some(c=>c.id===id&&!!c.archived===CM.archive))s.selected.delete(id);
 let c=serverCases.find(c=>c.id===CM.id&&!!c.archived===CM.archive);if(CM.screen==='detail'&&!c){CM.screen='list';CM.id=''}
 if(CM.screen==='detail'){
  const opened=c.id===window.__activeServerCaseId||c.id===demoOffenerFallId();
  body.append(cmNode('h3','morg-title',c.label||'Ohne Bezeichnung'),cmNode('p','morg-context',[c.fileNumber,CM.archive?'Archivierter Fall':opened?'Aktuell geöffnet':'Aktiver Fall'].filter(Boolean).join(' · ')));
  body.append(ui.section('Falldaten',[['Aktenzeichen',c.fileNumber],['Geburtsdatum',c.birthDate],['Angelegt',cmDate(c.createdAt)],...(CM.archive?[['Archiviert',cmDate(c.archivedAt)]]:[]),['Zuletzt bearbeitet',cmDate(c.stammdatenUpdatedAt)],['Bearbeitet von',c.stammdatenUpdatedByName],['Eigentümer',c.ownerName]]));
  body.append(ui.section('Erfasste Inhalte',[['Stammdaten',c.hasStammdaten===undefined?'Unbekannt':c.hasStammdaten?'Vorhanden':'Name noch nicht erfasst'],['Kontakte',c.contactsCount??'Unbekannt'],['Dokumente',c.reportsCount??'Unbekannt'],['Verlaufseinträge',c.dokuCount??'Unbekannt'],['Versandhistorie',c.exportHistoryCount??'Unbekannt']]));
  if(CM.archive)body.append(cmNode('p','morg-notice','Zum Weiterarbeiten den Fall zuerst zurückholen. Danach ist er unter „Fälle“ wieder verfügbar.'));
  else{const group=cmNode('section','mobile-module-section');group.append(cmNode('h3','','Betreuung & Vertretung'));for(const [cls,attr,label] of [['da-rb','rbCase','Rechtlicher Betreuer'],['da-vt','vtCase','Vertretung']]){const field=cmNode('label','mobile-module-field',label),select=cmNode('select',cls);select.dataset[attr]=c.id;select.setAttribute('aria-label',label);select.disabled=true;select.innerHTML='<option>Wird geladen …</option>';field.append(select);group.append(field)}body.append(group);if(cmManage())body.append(cmButton('Zuordnung bearbeiten',()=>cmAssignment(c.id),{icon:'edit'}));}
  const actions=[];if(CM.archive){if(cmManage())actions.push({label:'Zurückholen',icon:'back',onClick:()=>cmRun(()=>unarchiveServerCase(c.id,c.label))});if(cmDelete())actions.push({label:'Löschen',icon:'trash',onClick:()=>cmRun(()=>deleteServerCase(c.id,c.label))});}else{actions.push({label:opened?(window.__demoModus?'Geöffnet':'Schließen'):'Öffnen',disabled:opened&&!!window.__demoModus,icon:'folder',onClick:()=>cmRun(async()=>{if(opened){closeServerCase();cmRender()}else{await window.__onlineCaseSync.open(c.id,c.label);if(window.__activeServerCaseId===c.id||demoOffenerFallId()===c.id)window.closeModal()}})});if(cmManage())actions.push({label:'Bearbeiten',icon:'edit',onClick:()=>cmRun(()=>renameServerCase(c.id,c.label,c.fileNumber))});actions.push({label:'Mehr',icon:'more',onClick:()=>cmItemMenu(c.id)});}
  cmMount({kind:'detail',title:CM.archive?'Archivierter Fall':'Fall',subtitle:c.label||'',onBack:()=>cmGo('list'),body,footer:actions});if(!CM.archive)window.__caseAdminFillBetreuer?.();return;
 }
 CM.screen='list';const view=cmMount({title,subtitle:CM.archive?'Archivierte Fälle des Büros':'Aktive Fälle des Büros',body,actions:[{label:title+' suchen',icon:'search',iconOnly:true,onClick:()=>{s.search=!s.search;cmRender();CM.view.root.querySelector('input[type=search]')?.focus()}},{label:title+' filtern',icon:'filter',iconOnly:true,onClick:cmFilter},{label:title+' Aktionen',icon:'more',iconOnly:true,onClick:cmMenu}],footer:!CM.archive&&cmManage()?[{label:'Neuen Fall anlegen',icon:'plus',onClick:()=>createServerCase()}]:[]});
 if(s.search||s.query){const input=cmNode('input');input.type='search';input.placeholder='Name, Aktenzeichen oder Eigentümer';input.value=s.query;input.setAttribute('aria-label',title+' durchsuchen');input.oninput=()=>{s.query=input.value;s.scroll=0;fill()};body.append(input)}
 if(CM.archive)body.append(cmNode('p','morg-notice','Archivierte Fälle bleiben vollständig erhalten. Zum Öffnen zuerst zurückholen.'));
 if(window.__demoModus)body.append(cmNode('p','morg-notice','Vorführung: Fälle können angesehen werden. Verwaltungsänderungen sind gesperrt.'));
 if(CM.loading)body.append(cmNode('p','morg-notice','Fälle werden geladen …'));
 if(CM.error){const error=cmNode('div','morg-error');error.setAttribute('role','alert');error.append(cmNode('p','',CM.error),cmButton('Erneut laden',cmRefresh));body.append(error)}
 const count=cmNode('div','morg-count'),rows=cmNode('div','morg-rows');body.append(count,rows);
 function fill(){const items=cmRows();rows.replaceChildren();count.textContent=items.length+' von '+serverCases.filter(c=>!!c.archived===CM.archive).length+' Fällen'+(s.select?' · '+s.selected.size+' ausgewählt':'');if(!items.length&&!CM.loading&&!CM.error)rows.append(cmNode('p','morg-empty',s.query||s.status!=='all'||s.content!=='all'||s.year!=='all'?'Keine Fälle in dieser Auswahl.':CM.archive?'Noch keine Fälle archiviert.':'Noch keine Fälle angelegt.'));
  for(const c of items){const row=cmNode('div','morg-row');if(s.select){const cb=cmNode('input');cb.type='checkbox';cb.checked=s.selected.has(c.id);cb.setAttribute('aria-label',c.label+' auswählen');cb.onchange=()=>{cb.checked?s.selected.add(c.id):s.selected.delete(c.id);count.textContent=items.length+' Fälle · '+s.selected.size+' ausgewählt';selectionFooter()};row.append(cb)}const b=cmNode('button','morg-row-main');b.type='button';b.dataset.mobileCase=c.id;b.setAttribute('aria-label','Details: '+(c.label||'Fall'));b.append(cmNode('strong','',c.label||'Ohne Bezeichnung'),cmNode('small','',[c.fileNumber||'Kein Aktenzeichen',c.id===window.__activeServerCaseId||c.id===demoOffenerFallId()?'Geöffnet':CM.archive?'Archiviert':''].filter(Boolean).join(' · ')),cmNode('span','',CM.archive?'Archiviert: '+cmDate(c.archivedAt):c.contactsCount===undefined?'Inhaltsstand unbekannt':c.contactsCount+' Kontakte · '+(Number(c.reportsCount||0)+Number(c.dokuCount||0)+Number(c.exportHistoryCount||0))+' Inhalte'));b.onclick=()=>cmGo('detail',c.id);row.append(b,cmNode('span','morg-chevron','›'));rows.append(row)}selectionFooter();}
 function selectionFooter(){if(!s.select)return;view.root.classList.remove('mobile-list-create');view.actionBar.hidden=false;view.actionBar.replaceChildren(cmButton('Fertig',()=>{s.select=false;s.selected.clear();cmRender()},{icon:'check'}));if(cmManage()){const b=cmButton(CM.archive?'Zurückholen':'Archivieren',()=>cmBulk(false),{icon:CM.archive?'back':'folder'});b.disabled=!s.selected.size||CM.busy||CM.loading;view.actionBar.append(b)}if(cmDelete()){const b=cmButton('Löschen',()=>cmBulk(true),{icon:'trash'});b.disabled=!s.selected.size||CM.busy||CM.loading;view.actionBar.append(b)}}
 fill();view.content.scrollTop=s.scroll;view.content.onscroll=()=>s.scroll=view.content.scrollTop;
}
function cmFilter(){const ui=window.__mobileUI,s=cmState(),d={status:s.status,content:s.content,year:s.year,sort:s.sort},body=cmNode('div');function draw(){body.replaceChildren();if(CM.archive){const years=[...new Set(serverCases.filter(c=>c.archived&&c.archivedAt).map(c=>String(c.archivedAt).slice(0,4)))].sort().reverse();ui.field(body,'Archivierungsjahr',[['all','Alle Jahre'],...years.map(y=>[y,y])],d.year,v=>d.year=v)}else ui.field(body,'Fallstatus',[['all','Alle aktiven Fälle'],['opened','Aktuell geöffneter Fall'],['closed','Nicht geöffnet'],['missing','Stammdaten noch leer']],d.status,v=>d.status=v);ui.field(body,'Inhaltsstand',[['all','Alle Inhalte'],['filled','Mit Dokumenten oder Verlauf'],['empty','Ohne Dokumente und Verlauf'],['unknown','Inhaltsstand unbekannt']],d.content,v=>d.content=v);ui.field(body,'Sortierung',[['name','Name A–Z'],['updated','Zuletzt bearbeitet'],...(CM.archive?[['archived','Zuletzt archiviert']]:[])],d.sort,v=>d.sort=v)}draw();ui.openFilter({title:(CM.archive?'Fallarchiv':'Fälle')+' filtern',content:body,onReset:()=>{Object.assign(d,{status:'all',content:'all',year:'all',sort:'name'});draw()},onApply:()=>{Object.assign(s,d,{scroll:0});cmRender()}});}
function cmBulk(remove){const s=cmState(),ids=[...s.selected].filter(id=>serverCases.some(c=>c.id===id&&!!c.archived===CM.archive));if(remove?!cmDelete():!cmManage())return;const target=CM.archive?caseArchivSelected:caseAdminSelected;target.clear();ids.forEach(id=>target.add(id));cmRun(async()=>{if(remove)await bulkDeleteServerCases(ids,target);else if(CM.archive)await bulkUnarchiveServerCases(ids);else await bulkArchiveServerCases(ids);s.selected=new Set(target);});}
function cmMenu(){window.__mobileUI.openSheet((CM.archive?'Fallarchiv':'Fälle')+' Aktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(cmButton(label,()=>{window.__mobileUI.closeSheet();fn()}));add('Aktualisieren',cmRefresh);add(CM.archive?'Aktive Fälle öffnen':'Fallarchiv öffnen',()=>cmOpen(!CM.archive));if(cmManage()||cmDelete()){add('Fälle auswählen',()=>{cmState().select=true;cmRender()});add('Alle Treffer auswählen',()=>{const s=cmState();s.select=true;cmRows().forEach(c=>s.selected.add(c.id));cmRender()});add('Auswahl aufheben',()=>{cmState().selected.clear();cmRender()})}if(!CM.archive){if(cmManage()){add('Neuen Fall anlegen',createServerCase);add('Fälle importieren',cmImports);add('Gesamtexport (ZIP)',()=>cmRun(()=>window.downloadAllCasesZip?window.downloadAllCasesZip():downloadAllBackupsZip()))}if(window.__activeServerCaseId){add('Aktiven Fall sichern',()=>cmRun(backupServerCase));add('Aktiven Fall schließen',()=>cmRun(closeServerCase));if(cmManage())add('Aktiven Fall archivieren',()=>cmRun(()=>archiveServerCase(window.__activeServerCaseId,serverCases.find(c=>c.id===window.__activeServerCaseId)?.label||'')));if(cmDelete())add('Aktiven Fall löschen',()=>cmRun(()=>deleteServerCase(window.__activeServerCaseId,serverCases.find(c=>c.id===window.__activeServerCaseId)?.label||'')));}}});}
function cmImports(){window.__mobileUI.openSheet('Fälle importieren',body=>{body.classList.add('mobile-module-menu');for(const [title,folder,zip] of [['Einzelfallimport','importSingleFolder','importSingleZip'],['Mehrfallimport','importMultiFolder','importMultiZip'],['Gesamtimport','importGesamtFolder','importGesamtZip']]){body.append(cmNode('h3','',title));for(const [label,fn] of [['Ordner auswählen',folder],['ZIP auswählen',zip]])body.append(cmButton(title+' · '+label,()=>{window.__mobileUI.closeSheet();if(cmManage()&&!demoSperre())window.__onlineCaseSync[fn]()}));}body.append(cmNode('p','morg-notice','Auf Smartphones ist ZIP meist der einfachste Importweg. Ein Gesamtimport umfasst auch die büroweiten Daten der Sicherung.'));});}
function cmItemMenu(id){const c=serverCases.find(c=>c.id===id);if(!c)return;window.__mobileUI.openSheet('Fallaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(cmButton(label,()=>{window.__mobileUI.closeSheet();cmRun(fn)}));if(c.id===window.__activeServerCaseId)add('Fall sichern',backupServerCase);if(cmManage())add('Archivieren',()=>archiveServerCase(c.id,c.label));if(cmDelete())add('Löschen',()=>deleteServerCase(c.id,c.label));if(!body.children.length)body.append(cmNode('p','morg-notice','Keine weiteren Aktionen für diesen Fall verfügbar.'));});}
function cmAssignment(id){if(!cmManage())return;const c=serverCases.find(c=>c.id===id);if(!c)return;const ui=window.__mobileUI,body=cmNode('div','morg-form');body.append(cmNode('p','morg-notice','Änderungen der Zuordnung werden sofort gespeichert. Eine Vertretungsangabe vergibt keine Zugriffsrechte.'));CM.screen='assignment';for(const [cls,attr,label,fn] of [['da-rb','rbCase','Rechtlicher Betreuer','__caseSetBetreuer'],['da-vt','vtCase','Vertretung','__caseSetVertretung']]){const field=cmNode('label','mobile-module-field',label),select=cmNode('select',cls);select.dataset[attr]=id;select.setAttribute('aria-label',label);select.disabled=true;select.innerHTML='<option>Wird geladen …</option>';select.onchange=async()=>{if(!cmManage())return;const g=CM.guard;g.busy=true;select.disabled=true;try{await window[fn](id,select.value,select)}finally{select.disabled=!cmManage();g.busy=false;g.accept()}};field.append(select);body.append(field)}const v=cmMount({kind:'form',title:'Zuordnung bearbeiten',subtitle:c.label,body,onBack:()=>CM.guard.leave(()=>cmGo('detail',id)),footer:[{label:'Fertig',icon:'check',onClick:()=>CM.guard.leave(()=>cmGo('detail',id))}]});const guard=CM.guard=ui.guardForm({root:v.root});guard.busy=true;Promise.resolve(window.__caseAdminFillBetreuer?.()).finally(()=>{if(!v.root.isConnected)return;body.querySelectorAll('select').forEach(s=>s.disabled=!cmManage());guard.busy=false;guard.accept()});}
function cmAdoptForm(title,host,stand){const nodes=[...host.childNodes],body=cmNode('div','morg-form');body.append(...nodes);const bar=body.querySelector('.button-row:last-child');if(!bar){host.append(...body.childNodes);return}const buttons=[...bar.querySelectorAll('button')];bar.remove();const previous=stand.mobile;CM.screen='form';let guard;const cancel=()=>guard.leave(()=>{if(document.getElementById('newCaseLastName'))cancelNewCase();else window.__onlineCaseSync.__migCancel()});
 for(const b of buttons){if(/Abbrechen/.test(b.textContent)){b.removeAttribute('onclick');b.onclick=cancel;continue}const action=b.getAttribute('onclick')||'',fn=/__onlineCaseSync\.(\w+)/.exec(action)?.[1];if(fn){b.removeAttribute('onclick');b.onclick=async()=>{if(guard.busy)return;guard.busy=true;b.disabled=true;try{await window.__onlineCaseSync[fn]()}finally{guard.busy=false;b.disabled=false}}}}
 body.querySelectorAll('label').forEach(l=>{const i=l.parentElement.querySelector('input,select,textarea');if(i?.id)l.htmlFor=i.id});const v=cmMount({kind:'form',title,subtitle:'Noch nicht gespeichert',onBack:cancel,body,footer:buttons.reverse()});guard=CM.guard=window.__mobileUI.guardForm({root:v.root,discard:()=>{CM.screen=previous.screen;CM.id=previous.id}});stand.mobileGuard=guard;
}
function cmReturn(stand){stand.mobileGuard?.release();Object.assign(CM,stand.mobile);if(cmActive())cmRender();else(CM.archive?openCaseArchiveModal:openCaseListModal)();}

let cmLastMobile=false;
new MutationObserver(()=>{const active=cmActive();if(active===cmLastMobile)return;cmLastMobile=active;requestAnimationFrame(()=>{const modal=document.getElementById('modal');if(!modal||modal.classList.contains('hidden')||CM.guard?.active())return;if(cmVisible()&&!active){delete modal.dataset.mobileView;delete modal.dataset.mobileViewProfile;(CM.archive?openCaseArchiveModal:openCaseListModal)()}else if(active&&['Fälle','Fallarchiv'].includes(document.getElementById('modalTitle').textContent))cmOpen(document.getElementById('modalTitle').textContent==='Fallarchiv')})}).observe(document.documentElement,{attributes:true,attributeFilter:['class']});

  function openCaseListModal(){
    if(cmActive())return cmOpen(false);
    document.getElementById('modalTitle').textContent='Fälle';
    document.getElementById('modalBody').innerHTML=caseListModalHTML();
    document.getElementById('modal').classList.remove('hidden');
    /* Die Karte traegt Betreuer-/Vertretungsspalten - ohne den Anstoss blieben sie auf „— lädt …". */
    try{if(window.__caseAdminFillBetreuer)window.__caseAdminFillBetreuer();}catch(_e){}
  }
  function caseListTriggerHTML(){
    const activeCount=serverCases.filter(c=>!c.archived).length;
    return `<button type="button" class="service-accounts-btn no-print" data-case-list-menu onclick="window.__onlineCaseSync.openList()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg">${FALL_ICON}</span><span>Fälle</span></span> <span class="ai-status-indicator" data-case-list-count title="${escAttr(fallZaehlTitel(activeCount))}">${activeCount}</span></button>`;
  }

  // Sidebar-Menue "Fallarchiv" (29.08.2026, Schritt 2b): gleicher Schnellzugriff-Gedanke wie
  // "Fälle" oben - der Dialog zeigt die Fallarchiv-Karte der Datenadministration (mit eigener
  // Suchzeile, weil die Falldaten-Suche hier nicht daneben steht). Die fruehere status-line-Liste
  // ohne Auswahl und Zeitstempel ist damit abgeloest.
  function caseArchiveModalHTML(){
    return `<div class="data-admin-view">${caseArchivKarteHTML(true)}</div>`;
  }
  function openCaseArchiveModal(){
    if(cmActive())return cmOpen(true);
    document.getElementById('modalTitle').textContent='Fallarchiv';
    document.getElementById('modalBody').innerHTML=caseArchiveModalHTML();
    document.getElementById('modal').classList.remove('hidden');
  }
  function caseArchiveTriggerHTML(){
    const archivedCount=serverCases.filter(c=>c.archived).length;
    return `<button type="button" class="service-accounts-btn no-print" data-case-archive-menu onclick="window.__onlineCaseSync.openArchive()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="21 8 21 21 3 21 3 8"></polygon><rect x="1" y="3" width="22" height="5"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg></span><span>Fallarchiv</span></span> <span class="ai-status-indicator" data-case-archive-count title="${escAttr(archivZaehlTitel(archivedCount))}">${archivedCount}</span></button>`;
  }

  async function renderServerCasesPanel(){
    /* MIT force. fetchServerCases() haelt die Liste sonst 10 Sekunden lang aus dem Zwischen-
       speicher fest - und diese Funktion wird fast ausschliesslich aufgerufen, WEIL sich gerade
       etwas geaendert hat (anlegen, umbenennen, archivieren, zurueckholen, loeschen, importieren).
       Ohne force stand die frisch geaenderte Zeile bis zu 10 Sekunden unveraendert da; bei einer
       Sammelaktion sah es aus, als sei nichts passiert, obwohl der Server laengst umgestellt hatte
       (am Pruefstand nachgestellt: Meldung "2 von 2 archiviert", Tabelle unveraendert).
       Kosten: eine zusaetzliche Abfrage von /api/cases pro Aenderung - der Zwischenspeicher bleibt
       fuer alle uebrigen Aufrufer (Vorlader, Dashboard) unveraendert erhalten. */
    if(cmVisible()){try{await fetchServerCases(true,true);CM.error=''}catch(e){CM.error=e.message}}else serverCases=await fetchServerCases(true);
    // Einfuegeposition ist bewusst egal (nur "beforeend") - der bestehende Sidebar-Sortierer
    // (siehe "v15770-sidebar-order", ORDER-Eintrag "caseAdmin") schiebt den Button verlaesslich an
    // die gewuenschte Stelle, unabhaengig davon, wann/wo er eingefuegt wird.
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      const existing=box.querySelector('[data-case-admin-menu]');
      if(existing){existing.outerHTML=caseAdminTriggerHTML();}
      else box.insertAdjacentHTML('beforeend',caseAdminTriggerHTML());
      // "Fälle" (Fallverwaltung light) - Sidebar-Gruppe Fallverwaltung, über Fallarchiv (Sortierung
      // uebernimmt v15770-sidebar-order, hier reicht "irgendwo einfuegen").
      const existingList=box.querySelector('[data-case-list-menu]');
      if(existingList){existingList.outerHTML=caseListTriggerHTML();}
      else box.insertAdjacentHTML('beforeend',caseListTriggerHTML());
      const existingArchive=box.querySelector('[data-case-archive-menu]');
      if(existingArchive){existingArchive.outerHTML=caseArchiveTriggerHTML();return}
      box.insertAdjacentHTML('beforeend',caseArchiveTriggerHTML());
    });
    /* Fallzahl SOFORT auf den Fallorganisation-Gruppenkopf spiegeln (statt erst beim 1500ms-Intervall von refreshGroupIndicators) */
    try{var _clc=document.querySelector('[data-case-list-count]');if(_clc)document.querySelectorAll('[data-group-fallverwaltung-count]').forEach(function(_g){_g.textContent=_clc.textContent;_g.title='Anzahl der Fälle auf dem Server';});}catch(_e){}
    // Falls das Modal gerade die Datenadministration zeigt (z.B. nach "Neuen Fall anlegen" oder
    // "Fall öffnen" innerhalb des Modals selbst aufgerufen), Inhalt live nachziehen statt veraltete
    // Fallliste/Status stehen zu lassen.
    let daNeu=false;
    if(document.getElementById('modalTitle')?.textContent==='Datenadministration'&&!document.getElementById('modal')?.classList.contains('hidden')){
      document.getElementById('modalBody').innerHTML=caseAdminModalHTML();daNeu=true;
    }
    // Dieselbe Live-Aktualisierung fuer die im Admin-Panel bzw. im Einstellungsmenue eingebettete
    // Datenadministration (renderDataAdminTab legt dafuer den Host #adminDataAdminBody an).
    const adminDaBody=document.getElementById('adminDataAdminBody');
    if(adminDaBody){adminDaBody.innerHTML=caseAdminModalHTML();daNeu=true;}
    if(cmVisible())cmRender();
    if(!cmVisible()&&document.getElementById('modalTitle')?.textContent==='Fallarchiv'&&!document.getElementById('modal')?.classList.contains('hidden')){
      document.getElementById('modalBody').innerHTML=caseArchiveModalHTML();
    }
    if(!cmVisible()&&document.getElementById('modalTitle')?.textContent==='Fälle'&&!document.getElementById('modal')?.classList.contains('hidden')){
      document.getElementById('modalBody').innerHTML=caseListModalHTML();daNeu=true;
    }
    /* Die Betreuer-/Vertretungsspalten werden asynchron nachgefuellt und starten im Markup bei
       "— lädt …". Wer sie nach einem Neuzeichnen nicht wieder anstoesst, laesst die beiden
       Spalten dauerhaft auf diesem Platzhalter stehen - z.B. nach jedem Archivieren oder
       Umbenennen aus der Liste heraus. NACH allen Zeichen-Zweigen (auch dem Fälle-Dialog,
       der die Spalten seit Schritt 2b ebenfalls traegt) - vorher stand der Anstoss ueber dem
       Fälle-Zweig und haette dessen Neuzeichnen verpasst. */
    if(daNeu){try{if(window.__caseAdminFillBetreuer)window.__caseAdminFillBetreuer();}catch(_e){}}
    // "1. Dateien einlesen" wird im Online-Modus nicht gebraucht (Fallauswahl laeuft komplett ueber
    // die neue Falladministration in der Sidebar) - ausblenden statt entfernen, damit ein Wechsel
    // zurueck in den Lokal-Modus (neue Sitzung/neuer Tab) unveraendert funktioniert.
    const importCard=document.querySelector('#startPage .step-grid');
    if(importCard)importCard.style.display='none';
  }
  window.__renderOnlineCasesPanel=renderServerCasesPanel;

  window.__onlineCaseSync={
    open:openServerCase,create:createServerCase,openAdmin:openCaseAdminModal,openList:openCaseListModal,
    submitNewCase,cancelNewCase,submitEditCase,
    __migConfirm:migConfirm,__migCancel:migCancel,
    loadBlankTemplates:loadBlankTemplatesIntoArchives,
    migrateFromZip:migrateServerCaseFromZip,migrateFromFiles:migrateServerCaseFromFiles,
    importSingleFolder:migrateSingleCaseFromFolder,importSingleZip:migrateSingleCaseFromZip,
    importMultiFolder:migrateMultiCaseFromFolder,importMultiZip:migrateMultiCaseFromZip,
    importGesamtFolder:migrateGesamtimportFromFolder,importGesamtZip:migrateGesamtimportFromZip,
    backup:backupServerCase,close:closeServerCase,remove:deleteServerCase,
    rename:renameServerCase,list:fetchServerCases,
    /* Gesamtsicherung (case-backup-all-v161): frischer Einzelfall-Abruf statt Cache-Stand - der
       Cache verwirft die Rechnungslegung bewusst (addCaseToCache/accDropped), eine Sicherung
       daraus waere still unvollstaendig. */
    fetchState:fetchCaseState,
    archive:archiveServerCase,unarchive:unarchiveServerCase,openArchive:openCaseArchiveModal,
    bulkArchive:bulkArchiveServerCases,preloadCache:preloadAllCasesIntoCache,
    // Block 2 (Intake): frischen Arbeits-Zustand herstellen bzw. den aktuellen Zustand als NEUEN
    // Server-Fall anlegen (inkl. Dublettenprüfung). Rückgabe der neuen caseId oder null.
    freshState:freshMigrationState,migrateCurrentState:migrateCurrentStateAsServerCase
  };

  let onlineAutoOpenAfterLoginStarted=false;
  async function openRememberedOrFirstOnlineCase(){
    if(onlineAutoOpenAfterLoginStarted)return;
    onlineAutoOpenAfterLoginStarted=true;
    if(window.__appMode!=='online'||window.__activeServerCaseId)return;
    let cases=[];
    try{cases=activeOnlineCasesSorted(await fetchServerCases())}catch(_e){cases=[]}
    if(!cases.length)return;
    const remembered=readLastOnlineCase();
    const target=(remembered&&cases.find(c=>String(c.id)===String(remembered)))||cases[0];
    if(!target||!target.id||window.__activeServerCaseId)return;
    try{
      await openServerCase(target.id,target.label||'');
    }catch(_e){
      if(remembered&&String(target.id)===String(remembered)){
        try{localStorage.removeItem(onlineLastCaseStorageKey())}catch(_ignore){}
        const fallback=cases.find(c=>String(c.id)!==String(remembered));
        if(fallback&&!window.__activeServerCaseId)await openServerCase(fallback.id,fallback.label||'');
      }
    }
  }

  // Root Cause (siehe closeServerCase()-Kommentar oben): state/localStorage werden unveraendert
  // vom Lokal-Modus-Bootpfad restauriert, UNABHAENGIG vom Modus - window.__activeServerCaseId ist
  // dagegen ein reiner In-Memory-Wert, der bei jedem Reload auf null zurueckfaellt. Im Online-Modus
  // ist __activeServerCaseId aber die einzige massgebliche Quelle dafuer, ob wirklich ein Fall
  // offen ist - taucht nach einem Reload Stammdaten-Inhalt auf, OHNE dass diese Sitzung den Fall
  // gerade selbst per openServerCase() geoeffnet hat, ist das zwangslaeufig ein staender Rest aus
  // einer frueheren Sitzung/dem Lokal-Modus. Einmalig beim ersten appLoginReady bereinigen, bevor
  // der Nutzer eine scheinbar "haengende" Seite zu sehen bekommt.
  window.addEventListener('appLoginReady',async(e)=>{
    if(e.detail.mode!=='online')return;
    beginInitialCaseBoot();
    try{
      if(!window.__activeServerCaseId&&typeof caseHasData==='function'&&caseHasData()){
        // Nutzerwunsch Runde 12 (echter Bug): vor dem Leeren erst versuchen, den zuletzt in DIESEM Tab
        // offenen Fall wiederherzustellen (sessionStorage-Marker aus applyServerCaseToState) - nur wenn
        // dieser Fall serverseitig gar nicht mehr existiert (geloescht/archiviert/kein Zugriff mehr),
        // faellt es auf das bisherige Verhalten (Ansicht leeren) zurueck.
        let restored=false;
        let lastOpenId=null;
        try{lastOpenId=sessionStorage.getItem('betreuungsbuero.lastOpenCaseId')}catch(_e){}
        if(lastOpenId){
          const list=await fetchServerCases();
          const match=list.find(c=>c.id===lastOpenId);
          if(match){
            await openServerCase(match.id,match.label);
            restored=true;
          }else{
            try{sessionStorage.removeItem('betreuungsbuero.lastOpenCaseId')}catch(_e){}
          }
        }
        if(!restored){
          const _installUiFresh=keepInstallUiV159();
          state=newState();
          normalizeState();
          ensureState();
          restoreInstallUiV159(_installUiFresh);   /* kein Fall wiederherstellbar - Zugangsdaten bleiben trotzdem */
          state.ui.caseLoaded=false;
          document.getElementById('workspace')?.classList.add('hidden');
          document.getElementById('startPage')?.classList.remove('hidden');
          if(typeof setImportStatus==='function')setImportStatus('Kein Fall geöffnet. Bitte einen Fall über die Datenadministration öffnen.');
          renderCaseReview();
          buildStartNav();
          updateCaseHeader();
          // phase5-addressbook-script registriert seinen eigenen appLoginReady-Listener VOR diesem hier
          // (frueher im Dokument) und rendert daher mit den noch-nicht-bereinigten, ggf. veralteten
          // Kontakten aus dem localStorage-Rest. Erneuter Aufruf HIER (nach dem Zuruecksetzen) stellt
          // sicher, dass der Adressbuch-Button den korrekten "nicht geladen"-Zustand zeigt.
          window.phase5UpdateAddressButtons?.();
        }
      }
      await openRememberedOrFirstOnlineCase();
    }catch(_bootError){
      console.error(_bootError);
    }finally{
      finishInitialCaseBoot();
    }
    renderServerCasesPanel();
    // Nutzerwunsch (Runde 8): "Importierte und aktuelle (nicht archivierte) Fälle sollen immer
    // mitsamt Adressverzeichnis, Stammdaten, Backup-JSON geladen halten" - jetzt strikt NACH dem
    // aktiven Fall und nach Freigabe der Startschranke. Das Dashboard bekommt den Komfort weiter,
    // aber die Arbeitsakte gewinnt die ersten Verbindungsslots.
    setTimeout(function(){ try{preloadAllCasesIntoCache();}catch(_e){} },1200);
  });

  const originalDeleteAllForServerSync=window.deleteAllContents;
  if(typeof originalDeleteAllForServerSync==='function'){
    window.deleteAllContents=function(){
      const result=originalDeleteAllForServerSync.apply(this,arguments);
      if(window.__activeServerCaseId)closeServerCase(true);
      return result;
    };
  }
})();
