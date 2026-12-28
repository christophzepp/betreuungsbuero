
(function(){
  /* Phase 2.1.1: Echtzeit-Sync fuer den Online-Modus. Haengt sich an die BESTEHENDE, app-weite
     saveState()-Funktion (wird bereits von jedem Editor aufgerufen) sowie an
     saveDokuEntry()/removeDokuEntry() an - keine Aenderung an einzelnen Editor-Codepfaden noetig.
     Bildet einen generischen Diff zwischen dem zuletzt synchronisierten und dem aktuellen
     state.caseData bzw. state.reports[id].fields und schickt NUR die geaenderten Top-Level-
     Abschnitte/Felder als Patches an den Server, der sie per WebSocket an alle anderen Betrachter
     desselben Falls weiterreicht (siehe server/ws.js, server/routes/cases.js). */
  // contacts (Phase 2.2) hat eine eigene, zeilenweise Synchronisation wie documentationEntries -
  // siehe openAddressbookContactEditor/saveAddressbookContact-Wraps weiter unten.
  /* 'accounting' (V1.59.0) hat einen EIGENEN Sendeweg (s. flushAccSync unten) und MUSS hier stehen:
     sonst schriebe applyPatchesToObject(lastSyncedCaseData,…) den Schluessel in die Diff-Baseline,
     diffTopLevel faende ihn in combinedStammdatenView() nicht und erzeugte {path:'accounting',
     value:null} - der naechste beliebige saveState() der App wuerde die Rechnungslegung auf dem
     Server loeschen. */
  const STAMMDATEN_EXCLUDE=['documentationEntries','derived','contacts','accounting'];
  let ws=null;
  let wsReconnectTimer=null;
  let currentCaseId=null;
  const mwWindowId=(function(){try{return crypto.randomUUID()}catch(_e){return 'w'+Math.random().toString(36).slice(2)+Date.now()}})();/* v175: Fensterkennung an den Server mitschicken, damit das Echtzeit-Echo NICHT an das ausloesende Fenster zurueckgeht (sonst legt es einen neu angelegten Eintrag ein zweites Mal an - "doppelt, nach Neuladen weg"). Nur eigene /api/-Adressen, nur wenn die Kopfzeile fehlt, Form der Kopfzeilen des Aufrufers bleibt erhalten. */try{if(typeof window!=='undefined'&&window.fetch&&!window.__wsFensterKopf){window.__wsFensterKopf=true;window.__wsFensterId=mwWindowId;const __ofetch=window.fetch.bind(window);window.fetch=function(ziel,opt){try{const u=(typeof ziel==='string')?ziel:((ziel&&ziel.url)||'');if(typeof u==='string'&&u.indexOf('/api/')===0){opt=Object.assign({},opt||{});const h=opt.headers;if(typeof Headers!=='undefined'&&h instanceof Headers){if(!h.has('X-Window-Id'))h.set('X-Window-Id',window.__wsFensterId)}else if(Array.isArray(h)){if(!h.some(function(x){return String(x&&x[0]).toLowerCase()==='x-window-id'}))h.push(['X-Window-Id',window.__wsFensterId])}else{opt.headers=Object.assign({},h||{});if(!Object.keys(opt.headers).some(function(k){return k.toLowerCase()==='x-window-id'}))opt.headers['X-Window-Id']=window.__wsFensterId}}}catch(_e){}return __ofetch(ziel,opt)}}}catch(_e){}
  let lastSyncedCaseData=null;
  let lastSyncedReportFields={};
  /* ===== Verbindungs-Gesundheit (Befund 30.08.2026: Vorfuehrung mit 5 Personen im selben
     Freidokument - "nach kurzer Zeit setzte der Live-Sync aus"). Drei Ursachen, drei Mittel:
     1. Hinter Tunnel/Proxy stirbt eine stille Verbindung OHNE close-Ereignis -> Totmann-Uhr.
     2. 'join' nach Wiederaufbau spielt nichts nach -> Berichts-Nachladen (repWsGap), wie es
        die Rechnungslegung laengst hat (accWsGap).
     3. Fremde Aenderungen wurden bei Fokus im Editor bis focusout NICHT angezeigt (und bei
        einer Vorfuehrung steht der Cursor bei allen im Text) -> feldDomNachziehen. ===== */
  let repWsGap=false,repReloadBusy=false,wsLetzterEmpfang=0;
  setInterval(function(){
    /* Demo: der Chat nutzt dieselbe WebSocket-Verbindung - Totmann-Uhr gilt dort genauso. */
    if(!window.__wieOnline()||!ws)return;
    if(ws.readyState!==WebSocket.OPEN)return;
    try{ws.send(JSON.stringify({type:'ping'}))}catch(_e){}
    if(wsLetzterEmpfang&&Date.now()-wsLetzterEmpfang>70000){
      /* 70 s ohne ein einziges Byte trotz eigener Pings: der Socket ist tot, auch wenn
         readyState noch OPEN behauptet. Ersetzen - close() allein feuert auf toter
         TCP-Verbindung u. U. minutenlang nichts. */
      const tot=ws;ws=null;
      try{tot.close()}catch(_e){}
      scheduleReconnect();
    }
  },25000);
  function feldDomNachziehen(reportId,patches){
    /* Fremde Feldwerte SOFORT sichtbar machen: renderReport() bleibt bis focusout
       aufgeschoben (es zerstoert den Fokus), aber ein Feld, in dem NICHT getippt wird,
       kann gefahrlos direkt aktualisiert werden. Tabellenfelder uebernimmt weiterhin
       der aufgeschobene renderReport. */
    if(typeof currentReport==='undefined'||currentReport!==reportId)return;
    const ae=document.activeElement;
    for(const p of patches||[]){
      const m=/^fields\.([^.]+)$/.exec(p.path||'');if(!m)continue;
      const id=m[1];
      const wert=(p.value&&typeof p.value==='object')?p.value.value:undefined;
      let el=document.querySelector('[data-richfield="'+CSS.escape(id)+'"]');
      if(el){
        if(ae&&(el===ae||el.contains(ae)))continue;
        const roh=String(wert==null?'':wert);
        const html=(typeof sanitizeRichHtml==='function')?sanitizeRichHtml(roh):roh;
        if(el.innerHTML!==html)el.innerHTML=html;
        continue;
      }
      el=document.getElementById('field_'+id);
      if(el&&('value' in el)&&/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)){
        if(el===ae)continue;
        const neu=wert==null?'':String(wert);
        if(el.value!==neu)el.value=neu;
        continue;
      }
      const ck=document.querySelector('[data-checkfield="'+CSS.escape(id)+'"]');
      if(ck&&!(ae&&ck.contains(ae))){
        const vals=Array.isArray(wert)?wert.map(String):[];
        ck.querySelectorAll('input[type=checkbox]').forEach(function(x){x.checked=vals.indexOf(String(x.value))>=0});
      }
    }
  }
  async function repReloadNachLuecke(){
    /* Serverstand der Berichte holen und JE FELD zusammenfuehren: Serverwert uebernehmen,
       wo dieses Fenster seit dem letzten Abgleich nichts geaendert hat; eigene ungesendete
       Aenderungen behalten (ihr Versand steht ohnehin an). Fehlt die Abgleich-Basis eines
       Berichts, wird NICHTS uebernommen - lieber einmal zu wenig als fremde Arbeit weg. */
    if(repReloadBusy)return false;
    if(window.__appMode!=='online'||!currentCaseId)return false;
    repReloadBusy=true;
    const target=currentCaseId;
    try{
      const r=await fetch('/api/cases/'+encodeURIComponent(target)+'/reports',{credentials:'same-origin'});
      if(!r.ok)return false;
      let body=null;try{body=await r.json()}catch(_e){body=null}
      if(currentCaseId!==target)return false;
      repWsGap=false;
      state.reports=state.reports||{};
      let angefasst=false;
      for(const row of (body&&body.reports)||[]){
        const rid=row&&row.reportId;if(!rid||/^buero_/.test(rid))continue;
        const sf=(row.data&&row.data.fields)||{};
        const lokal=state.reports[rid]=state.reports[rid]||{fields:{},meta:{}};
        lokal.fields=lokal.fields||{};
        const basis=lastSyncedReportFields[rid];
        if(!basis)continue;
        const geaendert=[];
        for(const fid of new Set([...Object.keys(sf),...Object.keys(basis)])){
          const server=sf[fid],alt=basis[fid],mein=lokal.fields[fid];
          if(JSON.stringify(server)===JSON.stringify(alt))continue;
          if(JSON.stringify(mein)!==JSON.stringify(alt))continue;
          if(server===undefined){delete lokal.fields[fid];delete basis[fid];}
          else{lokal.fields[fid]=JSON.parse(JSON.stringify(server));basis[fid]=JSON.parse(JSON.stringify(server));}
          geaendert.push({path:'fields.'+fid,value:server===undefined?null:server});
          angefasst=true;
        }
        if(geaendert.length){
          try{feldDomNachziehen(rid,geaendert)}catch(_e){}
          uiSyncWhenIdle('report:'+rid,function(){return document.getElementById('reportContainer')},function(){if(typeof currentReport!=='undefined'&&currentReport===rid&&typeof renderReport==='function')renderReport()});
        }
      }
      if(angefasst){try{saveState()}catch(_e){}}
      return true;
    }catch(_e){return false}
    finally{repReloadBusy=false}
  }
  let stammdatenTimer=null;
  let stammdatenFlight=null,stammdatenEpoch=0,stammdatenPendingSince=0;
  let stammdatenRetryTimer=null,stammdatenRetryDelay=2000,stammdatenStatusTimer=null;
  let stammdatenSaveStatus={state:'idle',message:''};
  const reportTimers=new Map();
  // Phase 4: Serverseitige Content-Rechte (can_edit_cases/can_edit_documents) lassen PATCH-Aufrufe
  // jetzt mit 403 scheitern, wenn ein Nutzer nachtraeglich eingeschraenkt wurde. flushStammdatenSync/
  // flushReportSync haben nicht-OK-Antworten bisher stillschweigend ignoriert (naechster saveState()-
  // Aufruf versucht denselben Diff erneut) - das waere bei einer dauerhaften 403 ein stiller
  // Datenverlust (Nutzer denkt, es wurde gespeichert). Einmaliger, deutlicher Hinweis pro Sitzung.
  const permissionWarned=new Set();
  function warnPermissionDeniedOnce(kind){
    if(permissionWarned.has(kind))return;
    permissionWarned.add(kind);
    const msg=kind==='cases'
      ?'Keine Berechtigung zum Bearbeiten von Fällen – Änderungen werden NICHT gespeichert.'
      :'Keine Berechtigung zum Bearbeiten von Dokumenten – Änderungen werden NICHT gespeichert.';
    toast(msg);
  }

  function wsUrl(){
    const proto=location.protocol==='https:'?'wss:':'ws:';
    return `${proto}//${location.host}/ws`;
  }

  function connect(){
    if(window.__appMode!=='online'&&!window.__demoModus){
      /* Frueher endete hier die Reconnect-Kette ENDGUELTIG, wenn der Wecker in einem
         Moment ohne Online-Modus feuerte - danach verband sich das Fenster nie wieder
         (Befund 30.08.2026). Weiter langsam nachschauen kostet nichts. */
      clearTimeout(wsReconnectTimer);wsReconnectTimer=setTimeout(connect,10000);return;
    }
    if(ws&&(ws.readyState===WebSocket.OPEN||ws.readyState===WebSocket.CONNECTING))return;
    try{ws=new WebSocket(wsUrl())}catch(_e){scheduleReconnect();return}
    ws.addEventListener('open',()=>{
      /* Nutzerchat (Nutzerwunsch 2026-08-12): Fensterkennung sofort melden, damit der Server
         das Chat-Echo ans ausloesende Fenster unterdruecken kann (X-Window-Id-Muster v175);
         danach den Chat nachladen lassen - der Server spielt versaeumte Nachrichten nicht nach. */
      try{ws.send(JSON.stringify({type:'hello',windowId:mwWindowId}))}catch(_e){}
      if(currentCaseId)ws.send(JSON.stringify({type:'join',caseId:currentCaseId,windowId:mwWindowId}));
      /* V1.59.1 (Befund Nr. 3, Szenario B): 'join' allein holt nichts nach. Ein Fenster mit
         Aussetzer haette beim naechsten Speichern seinen kompletten veralteten Arbeitsbereich
         hochgeschrieben und damit die Arbeit der anderen geloescht. */
      wsLetzterEmpfang=Date.now();
      try{if(currentCaseId&&accWsGap)accReloadFromServerV1591()}catch(_e){}
      try{if(currentCaseId&&repWsGap)repReloadNachLuecke()}catch(_e){}
      try{if(window.__userChat)window.__userChat.refresh()}catch(_e){}
    });
    ws.addEventListener('message',(e)=>{
      wsLetzterEmpfang=Date.now();
      let msg;try{msg=JSON.parse(e.data)}catch(_e){return}
      if(msg&&msg.type==='pong')return;
      handleMessage(msg);
    });
    ws.addEventListener('close',scheduleReconnect);
    ws.addEventListener('error',()=>{});
  }
  function scheduleReconnect(){
    /* V1.59.1 (Befund Nr. 3): Verbindungsabriss merken. Der Wiederaufbau sendet nur 'join', der
       Server spielt versaeumte Patches NICHT nach - solange die Luecke offen ist, darf der
       Rechnungslegungs-Arbeitsbereich nicht blind ueberschrieben werden. */
    try{accWsGap=true}catch(_e){}
    try{repWsGap=true}catch(_e){}
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer=setTimeout(connect,2000);
  }

  function diffTopLevel(oldObj,newObj,excludeKeys){
    const patches=[];
    const keys=new Set([...Object.keys(oldObj||{}),...Object.keys(newObj||{})]);
    for(const key of keys){
      if(excludeKeys.includes(key))continue;
      const oldVal=oldObj?oldObj[key]:undefined;
      const newVal=newObj?newObj[key]:undefined;
      if(JSON.stringify(oldVal)!==JSON.stringify(newVal))patches.push({path:key,value:newVal===undefined?null:clone(newVal)});
    }
    return patches;
  }

  function applyPatchesToObject(target,patches){
    for(const {path,value} of patches||[]){
      if(!path)continue;
      const keys=path.split('.');
      let node=target;
      for(let i=0;i<keys.length-1;i++){
        const key=keys[i];
        if(typeof node[key]!=='object'||node[key]===null)node[key]={};
        node=node[key];
      }
      node[keys[keys.length-1]]=value;
    }
  }

  function highlightPaths(paths){
    for(const path of paths||[]){
      const field=String(path).split('.').pop();
      document.querySelectorAll(`[data-casebind="${CSS.escape(field)}"],[data-casebind$=".${CSS.escape(field)}"]`).forEach(el=>{
        el.classList.remove('online-realtime-flash');
        void el.offsetWidth;
        el.classList.add('online-realtime-flash');
      });
    }
  }

  // exportHistory ("Export- und Versandhistorie") wird bewusst als zusaetzlicher virtueller
  // Schluessel in denselben Stammdaten-Diff/Patch-Mechanismus eingespeist statt ueber einen
  // eigenen Endpunkt: sie gehoert zu state.ui, verhaelt sich aber beim Speichern (haeufige
  // In-Place-Aenderungen an bestehenden Eintraegen ueber saveState()) und beim Fall-Lebenszyklus
  // (Reset/Fallwechsel/JSON-Merge) genau wie ein Stammdaten-Abschnitt - siehe applyServerCaseToState/
  // migrateServerCase fuer die Gegenrichtung.
  function combinedStammdatenView(){
    // archives (Dokument-Versionsarchiv, state.archives) reist seit Runde 13 als weiterer
    // virtueller Schluessel mit - gleiche Begruendung wie exportHistory.
    return {...state.caseData,
      exportHistory:Array.isArray(state.ui?.exportHistory)?state.ui.exportHistory:[],
      archives:Array.isArray(state.archives)?state.archives:[]};
  }

  // Ein gemeinsamer, bestätigter Schreibweg für alle Fachmodule. Ein HTTP-Fehler darf
  // weder als Erfolg gelten noch die Vergleichsbasis vorziehen. Pro Fall nur ein PATCH
  // gleichzeitig; Änderungen während der Anfrage folgen nach deren Bestätigung.
  function stammdatenDirty(){
    return !!currentCaseId&&window.__appMode==='online'&&diffTopLevel(lastSyncedCaseData,combinedStammdatenView(),STAMMDATEN_EXCLUDE).length>0;
  }
  function caseSaveStatus(kind,message){
    stammdatenSaveStatus={state:kind,message:message||''};
    clearTimeout(stammdatenStatusTimer);
    let bar=document.getElementById('caseSaveStatus');
    if(!bar&&kind!=='idle'){
      bar=document.createElement('div');bar.id='caseSaveStatus';bar.className='no-print';
      bar.style.cssText='position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:calc(100vw - 24px);width:max-content;box-sizing:border-box;padding:9px 14px;border:1px solid currentColor;border-radius:9px;background:var(--surface,#fff);color:var(--text,#233b4a);box-shadow:0 3px 16px #0002;font:13px/1.4 system-ui;display:flex;align-items:center;gap:12px';
      bar.setAttribute('aria-live','polite');bar.appendChild(document.createElement('span'));
      const retry=document.createElement('button');retry.type='button';retry.className='btn light';retry.textContent='Erneut speichern';
      retry.onclick=()=>{void flushStammdatenSync()};bar.appendChild(retry);
      document.body.appendChild(bar);
    }
    if(bar){
      bar.hidden=kind==='idle';bar.style.display=kind==='idle'?'none':'flex';bar.dataset.state=kind;
      bar.firstChild.textContent=message||'';bar.lastChild.hidden=kind!=='error';bar.lastChild.style.display=kind==='error'?'':'none';
      bar.setAttribute('role',kind==='error'?'alert':'status');
    }
    if(kind==='saved')stammdatenStatusTimer=setTimeout(()=>caseSaveStatus('idle'),4000);
  }
  function retryStammdaten(){
    if(stammdatenRetryTimer||!currentCaseId)return;
    const epoch=stammdatenEpoch;
    stammdatenRetryTimer=setTimeout(()=>{stammdatenRetryTimer=null;if(epoch===stammdatenEpoch)void flushStammdatenSync()},stammdatenRetryDelay);
    stammdatenRetryDelay=Math.min(stammdatenRetryDelay*2,30000);
  }
  async function flushStammdatenSync(options={}){
    if(window.__appMode!=='online')return;
    const target=currentCaseId,epoch=stammdatenEpoch;
    if(options.strict&&(!target||(options.caseId&&options.caseId!==target)))throw new Error('Der Zielfall ist nicht für die Speicherung geöffnet.');
    if(!target)return;
    clearTimeout(stammdatenTimer);stammdatenTimer=null;stammdatenPendingSince=0;
    try{
      for(;;){
        if(target!==currentCaseId||epoch!==stammdatenEpoch)throw new Error('Der Fall hat während der Speicherung gewechselt.');
        if(stammdatenFlight){await stammdatenFlight.promise;continue;}
        const patches=diffTopLevel(lastSyncedCaseData,combinedStammdatenView(),STAMMDATEN_EXCLUDE);
        if(!patches.length){
          clearTimeout(stammdatenRetryTimer);stammdatenRetryTimer=null;stammdatenRetryDelay=2000;
          if(stammdatenSaveStatus.state!=='idle')caseSaveStatus('saved','Falldaten auf dem Server gespeichert.');
          return true;
        }
        if(window.__mwReadOnly)throw new Error('Dieser Fall ist schreibgeschützt.');
        caseSaveStatus('saving','Falldaten werden gespeichert …');
        const flight={caseId:target,epoch,promise:null};
        flight.promise=(async()=>{
          rememberSent('stammdaten','',patches);
          const body=JSON.stringify({patches});
          const res=await fetch(`/api/cases/${encodeURIComponent(target)}/stammdaten`,{
            method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body,
            // Kleine Änderungen dürfen beim Verlassen der Seite zu Ende übertragen werden.
            // Größere Nutzlasten schützt der beforeunload-Wächter, nicht ein unzuverlässiger Beacon.
            keepalive:new Blob([body]).size<=60000
          });
          if(!res.ok){
            const reason=res.status===401?'Die Anmeldung ist abgelaufen.':res.status===403?'Keine Schreibberechtigung für diesen Fall.':`Serverfehler (HTTP ${res.status}).`;
            throw new Error(reason);
          }
          let result;try{result=await res.json()}catch(_e){throw new Error('Ungültige Serverantwort. Bitte Verbindung und Anmeldung prüfen.')}
          if(result?.ok!==true)throw new Error('Der Server hat die Speicherung nicht bestätigt.');
          if(target!==currentCaseId||epoch!==stammdatenEpoch)return;
          applyPatchesToObject(lastSyncedCaseData,clone(patches));
          const cached=window.__onlineCaseCache?.get(target)?.data?.stammdaten;
          if(cached)applyPatchesToObject(cached,clone(patches));
        })();
        stammdatenFlight=flight;
        try{await flight.promise}finally{if(stammdatenFlight===flight)stammdatenFlight=null}
      }
    }catch(error){
      if(epoch===stammdatenEpoch&&target===currentCaseId){
        caseSaveStatus('error','Nicht gespeichert: '+(error.message||'Verbindung unterbrochen.')+' Bitte diese Seite geöffnet lassen. Ein erneuter Versuch folgt automatisch.');
        retryStammdaten();
      }
      if(options.strict)throw error;
      return false;
    }
  }

  function diffReportFields(oldFields,newFields){
    const patches=[];
    const keys=new Set([...Object.keys(oldFields||{}),...Object.keys(newFields||{})]);
    for(const key of keys){
      const oldVal=oldFields?oldFields[key]:undefined;
      const newVal=newFields?newFields[key]:undefined;
      if(JSON.stringify(oldVal)!==JSON.stringify(newVal))patches.push({path:`fields.${key}`,value:newVal===undefined?null:clone(newVal)});
    }
    return patches;
  }

  async function flushReportSync(reportId){
    if(!currentCaseId||window.__appMode!=='online')return;
    if(window.__mwReadOnly)return;
    /* Nach einem Verbindungsabriss zuerst den Serverstand je Feld zusammenfuehren -
       dasselbe Muster wie flushAccSync (V1.59.1 Befund Nr. 3), seit 30.08.2026 auch
       fuer Berichte. Schlaegt es fehl, wird trotzdem gesendet: die feldweisen Patches
       ueberschreiben nur selbst geaenderte Felder. */
    if(repWsGap&&!repReloadBusy){
      try{await repReloadNachLuecke()}catch(_e){}
      if(!currentCaseId||window.__appMode!=='online'||window.__mwReadOnly)return;
    } // schreibgeschuetzt
    // Büro-Dokumente sind FALLUNABHÄNGIG (eigener Büro-Speicher, siehe buerodocs-script-v1) und dürfen
    // NICHT in die fallbezogene Server-Ablage synchronisiert werden.
    if(reportId&&/^buero_/.test(reportId))return;/* V1.59.5 (Befund 4): Solange die Felder dieses Berichts gegen einen Schnappschuss GETAUSCHT sind, steht in state.reports NICHT der Arbeitsstand - ein PATCH wuerde den Arbeitsstand am Server mit einem alten Stand ueberschreiben. Nicht verwerfen, sondern neu planen: nach dem Tausch greift derselbe Diff wieder. */if(reportId&&window.__reportSwapDepth&&window.__reportSwapDepth[reportId]>0){try{scheduleReportSync(reportId)}catch(_e){}return 'getauscht'}   /* v178: der Rueckgabewert sagt flushNow, dass hier etwas offen BLEIBT - sonst wuerde der Fallwechsel den neu gestellten Wecker gleich wieder abraeumen. */
    const report=state.reports?.[reportId];if(!report)return;
    const baseline=lastSyncedReportFields[reportId]||{};
    const patches=diffReportFields(baseline,report.fields||{});
    if(!patches.length)return;
    rememberSent('report',reportId,patches); /* Echo-Erkennung, s. handleMessage */
    const snapshotAfter=clone(report.fields||{});
    try{
      const res=await fetch(`/api/cases/${currentCaseId}/reports/${encodeURIComponent(reportId)}`,{
        method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({patches})
      });
      if(res.ok)lastSyncedReportFields[reportId]=snapshotAfter;
      else if(res.status===403)warnPermissionDeniedOnce('documents');
    }catch(_e){/* naechster saveState()-Aufruf versucht es erneut */}
  }

  function scheduleStammdatenSync(){
    if(!stammdatenDirty())return;
    if(stammdatenSaveStatus.state!=='error')caseSaveStatus('pending','Falldaten noch nicht gespeichert …');
    if(!stammdatenPendingSince)stammdatenPendingSince=Date.now();
    clearTimeout(stammdatenTimer);
    // Auch bei fortlaufenden Eingaben spätestens nach zwei Sekunden schreiben.
    stammdatenTimer=setTimeout(()=>{void flushStammdatenSync()},Math.min(600,Math.max(0,2000-(Date.now()-stammdatenPendingSince))));
  }
  function scheduleReportSync(reportId){
    clearTimeout(reportTimers.get(reportId));
    reportTimers.set(reportId,setTimeout(()=>flushReportSync(reportId),600));
  }

  /* Echtzeit-Kollaboration (Nutzerwunsch 2026-07-19): eingehende Patches anderer Fenster/Nutzer
     sollen OFFENE Modul-Modale (Schuldenregulierung, Vermögen, Lebensunterhalt, Handkasse,
     Gesundheit, Genehmigungen, Fristen …) sofort neu zeichnen - nicht nur die Startseite.
     Zentraler DOM-Event; jedes Modul hängt sich mit eigenem Marker + Pfad-Filter an. */
  /* Büroweite Echtzeit-Ereignisse (Nutzerwunsch 2026-07-19): Kalender, Aufgaben, Büro-Adressbuch,
     Büro-Finanzen, Fall-Liste, Posteingang, Vorlagen … kommen ohne Fall-Raum an ALLE Fenster.
     Je Bereich entprellt (Sync-Läufe schreiben viele Zeilen nacheinander); offene Ansichten werden
     über die Fenster-Globals neu gezeichnet, Modul-Blöcke hängen sich zusätzlich per DOM-Event an.
     Tipp-Schutz wie bei den Fall-Patches: während im Modal getippt wird, kein Neuzeichnen. */
  const officeEventTimers=new Map();
  function handleOfficeEvent(area,payload){
    clearTimeout(officeEventTimers.get(area));
    officeEventTimers.set(area,setTimeout(()=>{officeEventTimers.delete(area);applyOfficeEvent(area,payload)},450));
  }
  function officeModalTyping(){
    const b=document.getElementById('modalBody');
    const ae=document.activeElement;
    return !!(b&&ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  }
  function officeModalTitle(){
    const t=document.getElementById('modalTitle');
    return t?String(t.textContent||''):'';
  }
  function applyOfficeEvent(area,payload){
    try{document.dispatchEvent(new CustomEvent('betreuung:office-event',{detail:{area:area,payload:payload||{}}}))}catch(_e){}
    /* Sidebar-Zähler + Mini-Dropdowns immer auffrischen (billig, entprellt). */
    try{if(typeof window.__refreshNavCounts==='function')window.__refreshNavCounts()}catch(_e){}
    try{if((area==='calendar'||area==='todos')&&typeof window.scheduleMiniRender==='function')window.scheduleMiniRender()}catch(_e){}
    /* Tippt der Nutzer gerade im Modal: Neuzeichnen aufschieben und beim Verlassen des Feldes
       nachholen statt es zu verwerfen (Fokus-Schutz, Nutzerfund 2026-07-19). */
    uiSyncWhenIdle('officeEvent:'+area,function(){return document.getElementById('modalBody')},function(){applyOfficeEventUi(area)});
  }
  function applyOfficeEventUi(area){
    const title=officeModalTitle();
    try{
      if(area==='calendar'&&document.getElementById('calFullCaseFilter')&&typeof window.openCalendarFullView==='function')window.openCalendarFullView();
      else if(area==='todos'&&title==='Aufgaben'&&typeof window.openTodoFullView==='function')window.openTodoFullView();
      else if(area==='officeContacts'){
        const p=(typeof window.__baLoadServerBuero==='function')?window.__baLoadServerBuero():Promise.resolve();
        Promise.resolve(p).then(()=>{
          try{
            if((document.getElementById('phase5AddressSearchV154')||document.getElementById('phase5AddressSearch'))&&typeof window.showImportedAddressbook==='function'&&!officeModalTyping()){if(window.__abModern?.active())window.__abModern.refresh();else window.showImportedAddressbook();}
          }catch(_e){}
        }).catch(()=>{});
      }
      else if(area==='finance'&&title==='Finanzen'&&typeof renderFinanceModal==='function')renderFinanceModal();
      else if(area==='invoices'&&title==='Ausgangsrechnungen'&&typeof renderInvoiceModal==='function')renderInvoiceModal();
      else if(area==='mileage'&&title==='Fahrtkostennachweis'&&typeof renderMileageModal==='function')renderMileageModal();
    }catch(_e){}
  }
  function broadcastRemoteChange(scope,paths){
    try{document.dispatchEvent(new CustomEvent('betreuung:remote-change',{detail:{scope:scope,paths:paths||[]}}))}catch(_e){}
  }
  /* ---- Fokus-Schutz bei Echtzeit-Sync (Nutzerfund 2026-07-19) ----
     Der Server broadcastet Fall-Patches an ALLE Fenster des Fall-Raums - auch an den Absender.
     Dieses Echo des eigenen 600ms-Debounce-PATCH löste renderReport() & Co. aus und zerstörte
     ~1s nach dem letzten Tastendruck den Feld-Fokus (z. B. Freidokument-Text).
     1) Eigene Rückläufer erkennen und komplett ignorieren (auch nicht anwenden - schützt vor dem
        Race, dass ein spätes Echo frisch getippte Zeichen überschreibt).
     2) Echte Fremd-Änderungen nie mitten ins Tippen rendern: aufschieben, bei focusout nachholen. */
  function readPatchPath(target,path){
    try{
      let node=target;
      for(const key of String(path||'').split('.')){
        if(node==null)return undefined;
        node=node[key];
      }
      return node;
    }catch(_e){return undefined;}
  }
  /* Kanonisches JSON (Schlüssel rekursiv sortiert): {id,note} und {note,id} sind inhaltsgleich,
     JSON.stringify unterscheidet sie aber - Echos kämen sonst als "Änderung" durch. */
  function stableJson(x){
    if(x===undefined)return 'null';
    if(x===null||typeof x!=='object')return JSON.stringify(x);
    if(Array.isArray(x))return '['+x.map(stableJson).join(',')+']';
    return '{'+Object.keys(x).sort().map(function(k){return JSON.stringify(k)+':'+stableJson(x[k])}).join(',')+'}';
  }
  function patchValEq(a,b){
    try{return stableJson(a)===stableJson(b)}catch(_e){return false}
  }
  /* Inhaltsschluessel eines Kontakts - fuer das Wiedererkennen des eigenen create-Echos (siehe
     ausfuehrliche Begruendung am contact-Zweig weiter unten). Bevorzugt die bereits global
     bereitgestellte Adressbuch-Funktion, damit es genau EINE Schluesseldefinition gibt; die
     Feldliste hier ist nur der Notnagel, falls der Adressbuch-Block (noch) nicht geladen ist. */
  /* Dasselbe fuer Doku-Eintraege: der POST sendet den Eintrag OHNE id und OHNE __pendingEcho,
     die Echo-Daten sind also genau die uebrigen Felder. Ein stabiler Vergleich ueber alle
     Nutzdatenfelder ist damit exakt - und er greift nur bei markierten, also selbst angelegten
     und noch unbestaetigten Eintraegen. */
  function dokuEchoKeyV162(e){
    if(!e)return '';
    try{
      const o={};
      Object.keys(e).sort().forEach(function(k){ if(k!=='id'&&k!=='__pendingEcho')o[k]=e[k]; });
      return stableJson(o);
    }catch(_err){return '';}
  }
  const CONTACT_ECHO_FIELDS=['status','role','institution','title','firstName','lastName','street','house','postal','city','email','fax','fileNumber'];
  function contactEchoKeyV162(c){
    if(!c)return '';
    try{if(typeof window.phase5ContactKey==='function')return window.phase5ContactKey(c)||'';}catch(_e){}
    return CONTACT_ECHO_FIELDS.map(function(k){return String(c[k]||'').trim().toLowerCase()}).join('|');
  }
  /* true, wenn JEDER Patch in mindestens einem der Vergleichsstände bereits genau so steht -
     Anwenden wäre wirkungslos (typisch: Echo der eigenen Änderung). */
  function patchesAreNoop(patches,targets){
    return (patches||[]).every(function(p){
      return (targets||[]).some(function(t){return !!t&&patchValEq(readPatchPath(t,p.path),p.value)});
    });
  }
  const sentEchoLog=[];
  function rememberSent(kind,refId,patches){
    try{sentEchoLog.push({kind:kind,refId:String(refId||''),json:JSON.stringify(patches),ts:Date.now()});while(sentEchoLog.length>12)sentEchoLog.shift();}catch(_e){}
  }
  function consumeSentEcho(kind,refId,patches){
    try{
      const json=JSON.stringify(patches),now=Date.now();
      for(let i=sentEchoLog.length-1;i>=0;i--){
        const e=sentEchoLog[i];
        if(now-e.ts>15000){sentEchoLog.splice(i,1);continue;}
        if(e.kind===kind&&e.refId===String(refId||'')&&e.json===json){sentEchoLog.splice(i,1);return true;}
      }
    }catch(_e){}
    return false;
  }
  function typingInside(el){
    const ae=document.activeElement;
    return !!(el&&ae&&el.contains(ae)&&(/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)||ae.isContentEditable));
  }
  const deferredUiSync=new Map();
  let uiSyncFlushArmed=false;
  function flushDeferredUiSync(){
    for(const entry of Array.from(deferredUiSync.entries())){
      const key=entry[0],d=entry[1];
      let el=null;try{el=d.getEl()}catch(_e){}
      if(typingInside(el))continue;
      deferredUiSync.delete(key);
      try{d.fn()}catch(_e){}
    }
    if(!deferredUiSync.size&&uiSyncFlushArmed){
      document.removeEventListener('focusout',onUiSyncFocusOut,true);
      uiSyncFlushArmed=false;
    }
  }
  function onUiSyncFocusOut(){setTimeout(flushDeferredUiSync,80);}
  /* Neuzeichnen sofort ausführen ODER (wenn im Zielbereich getippt wird) bis focusout aufschieben.
     Gleicher key = nur der letzte Auftrag wird nachgeholt (Zustand ist ohnehin schon gepatcht). */
  function uiSyncWhenIdle(key,getEl,fn){
    let el=null;try{el=getEl()}catch(_e){}
    if(!typingInside(el)){try{fn()}catch(_e){}return;}
    deferredUiSync.set(key,{getEl:getEl,fn:fn});
    if(!uiSyncFlushArmed){uiSyncFlushArmed=true;document.addEventListener('focusout',onUiSyncFocusOut,true);}
  }
  window.__uiSyncWhenIdle=uiSyncWhenIdle;
  function handleMessage(msg){
    if(!msg)return;
    let mutated=false;
    if(msg.type==='patch'&&msg.scope==='stammdaten'){
      /* Eigenes Sync-Echo: nichts anwenden, nichts neu zeichnen (Fokus-Schutz, s. oben). */
      if(consumeSentEcho('stammdaten','',msg.patches)||patchesAreNoop(msg.patches,[lastSyncedCaseData,combinedStammdatenView()])){
        /* V1.59.1 (F6): 'accounting' steht in STAMMDATEN_EXCLUDE und darf deshalb auch nicht in
           die Diff-Baseline geraten - ein dort eingefrorener Stand kann die Noop-Abkuerzung
           darueber fehlleiten und einen echten Fremdpatch verschlucken. */
        if(lastSyncedCaseData)applyPatchesToObject(lastSyncedCaseData,(msg.patches||[]).filter(function(p){return p&&p.path!=='accounting'}));
        return;
      }
      // exportHistory-Patches gehoeren zu state.ui, archives-Patches zu state.archives -
      // beides nicht zu state.caseData; siehe combinedStammdatenView() fuer die Sende-Richtung.
      /* V1.59.0: 'accounting' ist ein weiterer virtueller Blob-Schluessel und gehoert NICHT nach
         state.caseData - sonst landete der Arbeitsstand still in state.caseData.accounting,
         waehrend der echte Arbeitsbereich leer bliebe. */
      const accPatches=msg.patches.filter(p=>p.path==='accounting');
      const restPatches=msg.patches.filter(p=>p.path!=='accounting');
      const caseDataPatches=restPatches.filter(p=>p.path!=='exportHistory'&&p.path!=='archives');
      const uiPatches=restPatches.filter(p=>p.path==='exportHistory');
      const archivePatches=restPatches.filter(p=>p.path==='archives');
      if(accPatches.length)accApplyRemote(accPatches[accPatches.length-1].value);
      applyPatchesToObject(state.caseData,caseDataPatches);
      if(uiPatches.length){state.ui=state.ui||{};applyPatchesToObject(state.ui,uiPatches)}
      if(archivePatches.length){const last=archivePatches[archivePatches.length-1];state.archives=Array.isArray(last.value)?last.value:[]}
      if(lastSyncedCaseData)applyPatchesToObject(lastSyncedCaseData,restPatches);
      highlightPaths(restPatches.map(p=>p.path));
      uiSyncWhenIdle('caseReview',function(){return document.getElementById('caseReview')},function(){if(document.getElementById('startPage')&&!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview()});
      if(uiPatches.length&&document.getElementById('phase4HistoryList')&&typeof phase4RefreshHistory==='function')phase4RefreshHistory();
      updateCaseHeader();
      broadcastRemoteChange('stammdaten',msg.patches.map(p=>p.path));
      mutated=true;
    }else if(msg.type==='blob-reload'){
      /* Server hat den GANZEN Fall-Blob ersetzt (KI-Fernzugriff schreibt ohne Pfad-Patches).
         Frisch laden statt patchen; Raum-Zustellung garantiert: die Nachricht erreicht nur
         Betrachter DIESES Falls, currentCaseId ist also der betroffene Fall. Neuzeichnen
         fokus-sicher (bkBlobReloadV1). */
      (async function(){
        try{
          if(!currentCaseId)return;
          const r=await fetch('/api/cases/'+encodeURIComponent(currentCaseId)+'/stammdaten',{credentials:'same-origin'});
          if(!r.ok)return;
          const sd=await r.json();const voll=(sd&&sd.data)||null;if(!voll)return;
          const {exportHistory,archives,accounting,...cdOnly}=voll;
          state.caseData=Object.assign(state.caseData||{},cdOnly);
          if(Array.isArray(exportHistory)){state.ui=state.ui||{};state.ui.exportHistory=exportHistory}
          if(Array.isArray(archives))state.archives=archives;
          /* V1.59.0: ohne das ersetzt ein KI-Fernzugriff den Blob und die Rechnungslegung des
             offenen Fensters driftet auseinander. */
          try{if(typeof window.__accUnpack==='function'){window.__accUnpack(accounting);accBaselineJson=window.__accBaselineJson||null;accRedrawWhenIdle();}}catch(_e){}
          /* V1.59.1 (F6): siehe oben - 'accounting' bleibt aus der Diff-Baseline heraus. */
          if(lastSyncedCaseData){const _vollOhneAcc=Object.assign({},voll);delete _vollOhneAcc.accounting;lastSyncedCaseData=JSON.parse(JSON.stringify(_vollOhneAcc));}
          saveState();
          uiSyncWhenIdle('caseReview',function(){return document.getElementById('caseReview')},function(){if(document.getElementById('startPage')&&!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview()});
          updateCaseHeader();
          try{if(typeof toast==='function')toast('Fall durch '+(msg.updatedBy||'Fernzugriff')+' aktualisiert.')}catch(_e){}
        }catch(_e){}
      })();
      return;
    }else if(msg.type==='patch'&&msg.scope==='report'){
      state.reports=state.reports||{};
      state.reports[msg.reportId]=state.reports[msg.reportId]||{fields:{},meta:{}};
      /* Eigenes Sync-Echo: nichts anwenden (schützt frisch getippte Zeichen), nichts neu zeichnen -
         renderReport() zerstörte sonst ~1s nach dem letzten Tastendruck den Feld-Fokus. */
      const repEcho=consumeSentEcho('report',msg.reportId,msg.patches)
        ||patchesAreNoop(msg.patches,[{fields:lastSyncedReportFields[msg.reportId]||{}},state.reports[msg.reportId]]);
      if(repEcho){
        if(lastSyncedReportFields[msg.reportId])applyPatchesToObject({fields:lastSyncedReportFields[msg.reportId]},msg.patches);
      }else{
        applyPatchesToObject(state.reports[msg.reportId],msg.patches);try{if(window.__reportSwapMerken){const pp=msg.patches;window.__reportSwapMerken(msg.reportId,function(z){applyPatchesToObject(z,pp)})}}catch(_e){}   /* v173: Aenderung eines Kollegen waehrend einer Rekonstruktion - siehe Zettelkasten */
        if(lastSyncedReportFields[msg.reportId])applyPatchesToObject({fields:lastSyncedReportFields[msg.reportId]},msg.patches);
        highlightPaths(msg.patches.map(p=>p.path));
        const remoteRid=msg.reportId;
        /* Sichtbarkeit haengt nicht mehr am aufgeschobenen renderReport: bei einer
           Vorfuehrung steht der Cursor bei ALLEN im Dokument, focusout kam nie, und
           fremder Text erschien nirgends (Befund 30.08.2026). */
        try{feldDomNachziehen(remoteRid,msg.patches)}catch(_e){}
        /* Echte Fremd-Änderung: neu zeichnen - aber nie mitten ins Tippen (dann bei focusout). */
        uiSyncWhenIdle('report:'+remoteRid,function(){return document.getElementById('reportContainer')},function(){if(typeof currentReport!=='undefined'&&currentReport===remoteRid&&typeof renderReport==='function')renderReport()});
        mutated=true;
      }
    }else if(msg.type==='doku-entry'){
      const list=state.caseData.documentationEntries=state.caseData.documentationEntries||[];
      const idx=list.findIndex(e=>e.id===msg.entry.id);
      /* Eigene Echos mit bestätigter Server-id sind bereits im Cache. Ältere Spiegelwege
         (z. B. Gesundheit) verwenden zunächst eine Client-id und markieren sie mit
         `__pendingEcho`; dafür bleibt die inhaltliche Wiedererkennung erhalten.
         Der Kontaktmonitor übernimmt inzwischen erst die bestätigte Server-id. */
      let dokuChanged=false;
      if(msg.action==='create'&&idx<0){
        const incomingKey=dokuEchoKeyV162(msg.entry.data);
        const eigen=list.find(e=>e&&e.__pendingEcho&&dokuEchoKeyV162(e)===incomingKey);
        if(eigen){ delete eigen.__pendingEcho; eigen.id=msg.entry.id; dokuChanged=true; }
        else {
          const same=list.find(e=>e&&dokuEchoKeyV162(e)===incomingKey);
          if(same){Object.assign(same,{...msg.entry.data,id:msg.entry.id});delete same.__pendingEcho;dokuChanged=true;}
          else { list.push({...msg.entry.data,id:msg.entry.id}); dokuChanged=true; }
        }
      }
      else if(msg.action==='update'&&idx>=0){const neu={...msg.entry.data,id:msg.entry.id};if(stableJson(list[idx])!==stableJson(neu)){list[idx]=neu;dokuChanged=true;}}
      else if(msg.action==='delete'&&idx>=0){list.splice(idx,1);dokuChanged=true;}
      if(dokuChanged){
        uiSyncWhenIdle('dokuList',function(){return document.getElementById('modalBody')},function(){
          if(document.getElementById('dokuListBody')&&typeof window.renderDokuList==='function'){
            const sel=document.getElementById('dokuListCaseSelect');
            window.renderDokuList(sel?sel.value:(typeof caseIdentityOf==='function'?caseIdentityOf(state):undefined));
          }
        });
        broadcastRemoteChange('doku',['documentationEntries']);
        mutated=true;
      }
    }else if(msg.type==='contact'){
      const list=state.caseData.contacts=state.caseData.contacts||[];
      const idx=list.findIndex(c=>c.id===msg.contact.id);
      let contactChanged=false;
      if(msg.action==='create'&&idx<0){
        /* Nutzerbefund 2026-07-21: neu angelegte Kontakte erschienen DOPPELT - in der Liste und in
           der exportierten Adressverzeichnis-Excel; erst ein Neuladen raeumte auf.
           Grund ist das EIGENE Echo: `routes/cases.js` broadcastet den create VOR der HTTP-Antwort,
           und `ws.js` nimmt den Absender nicht aus (`broadcast(caseId,message,null)`). Das Echo
           trifft hier also ein, waehrend der gerade lokal gepushte Datensatz noch KEINE id hat -
           die Suche per id ging zwangslaeufig ins Leere und legte eine zweite Kopie an.
           Deshalb zuerst den eigenen, noch id-losen Eintrag inhaltlich wiedererkennen und ihm nur
           die id nachtragen. Die Echo-Daten SIND dieser Eintrag (POST sendet `entry` ohne id),
           der Inhaltsschluessel trifft also zuverlaessig. Fremde Fenster liefern keinen id-losen
           Kandidaten und laufen weiter in den normalen push-Zweig. */
        const echoKey=contactEchoKeyV162(msg.contact.data);
        const own=echoKey?list.find(c=>c&&!c.id&&contactEchoKeyV162(c)===echoKey):null;
        if(own){own.id=msg.contact.id;contactChanged=true;}
        else{list.push({...msg.contact.data,id:msg.contact.id});contactChanged=true;}
      }
      // Moderne Anlage und Trennen senden ebenfalls update. Fehlende IDs deshalb ergänzen;
      // gelöschte Dubletten in allen verbundenen Fenstern entfernen.
      else if(msg.action==='update'){const neu={...msg.contact.data,id:msg.contact.id};if(idx<0){list.push(neu);contactChanged=true;}else if(stableJson(list[idx])!==stableJson(neu)){list[idx]=neu;contactChanged=true;}}
      else if(msg.action==='delete'&&idx>=0){try{if(window.__abModernLegacy)window.__abCsvToggle(window.__abModernLegacy.key(list[idx]),false)}catch(_e){}list.splice(idx,1);contactChanged=true;}
      if(contactChanged){
        uiSyncWhenIdle('caseContacts',function(){return document.getElementById('modalBody')},function(){if(document.getElementById('phase5AddressSearchV154')&&typeof window.showImportedAddressbook==='function')window.showImportedAddressbook()});
        broadcastRemoteChange('contact',['contacts']);
        mutated=true;
      }
    }else if(msg.type==='office-event'){
      handleOfficeEvent(msg.area||'',msg.payload||{});
    }else if(msg.type==='presence'){
      updatePresenceUI(msg.users||[]);
    }else if(msg.type==='editlock'){
      if(typeof window.__mwSetOnlineLock==='function')window.__mwSetOnlineLock(msg.holder||null,mwWindowId);
    }else if(msg.type==='chat-message'||msg.type==='chat-presence'||msg.type==='chat-read'){
      /* Nutzerchat (Nutzerwunsch 2026-08-12): defensiv an das Chat-Dock delegieren - ohne
         initialisierten Chat (Lokalmodus, Recovery) laufen diese Ereignisse ins Leere. */
      try{if(window.__userChat)window.__userChat.onWs(msg)}catch(_e){}
    }
    // saveState() nach eingehenden Patches erneut aufrufen, damit der lokale localStorage-Stand
    // konsistent bleibt (z.B. bei Reload). lastSyncedCaseData/lastSyncedReportFields wurden bereits
    // oben auf denselben Stand gebracht, daher findet der eigene saveState()-Wrap hierbei KEINEN
    // Diff mehr und schickt nichts zurueck an den Server (keine Endlosschleife).
    if(mutated)saveState();
  }

  function updatePresenceUI(users){
    const others=(users||[]).filter(u=>!window.__currentUser||u.id!==window.__currentUser.id);
    // Live-Badge (Kollaborationsmodus) IMMER versorgen - die Chips unten existieren nur in der
    // Datenadministration, das Badge dagegen in jeder Ansicht.
    try{if(typeof window.__mwPresenceBadge==='function')window.__mwPresenceBadge(others)}catch(_e){}
    const box=document.getElementById('activeCasePresenceChips');
    if(!box)return;
    box.innerHTML=others.length?others.map(u=>`<span class="online-presence-chip">${esc(u.displayName)}</span>`).join(''):'<span class="online-presence-chip">nur du</span>';
  }

  /* ===== V1.59.0: Sendeweg fuer den Rechnungslegungs-Arbeitsstand (state.accounting) =====
     Gespeichert wird am selben Ort wie exportHistory/archives (derselbe stammdaten_json-Blob,
     dieselbe Route, dieselbe Rechte- und Echtzeitmechanik), aber ueber einen EIGENEN, traegen
     Debounce - NICHT ueber diffTopLevel/combinedStammdatenView. Grund: combinedStammdatenView()
     wird in flushStammdatenSync zweimal aufgebaut und einmal geklont und diffTopLevel vergleicht
     jeden Schluessel per JSON.stringify. Laege 'accounting' dort, zahlte JEDER saveState()-Aufruf
     der GESAMTEN Anwendung (Fristen, Adressbuch, Gesundheit, Kalender) bei 1.800 Buchungen rund
     2 MB Serialisierung alle 600 ms.
     'accounting' steht deshalb ZWINGEND in STAMMDATEN_EXCLUDE: ohne das schriebe
     applyPatchesToObject(lastSyncedCaseData, …) den Schluessel in die Diff-Baseline, diffTopLevel
     faende ihn in combinedStammdatenView() nicht und erzeugte {path:'accounting',value:null} -
     der naechste beliebige Speichervorgang irgendwo in der App wuerde die Rechnungslegung auf dem
     Server LOESCHEN. Serveraenderung ist keine noetig: applyPatches (routes/cases.js) nimmt
     beliebige Top-Level-Pfade an, es gibt dort weder Whitelist noch Groessenpruefung. */
  const ACC_SYNC_DEBOUNCE_MS=1500;   /* klick-, nicht tippgetrieben - 600 ms waeren zu haeufig */
  const ACC_SYNC_MAXWAIT_MS=15000;   /* Verhungern verhindern, wenn ununterbrochen gearbeitet wird */
  const ACC_SIZE_WARN_MB=3;
  const ACC_SIZE_ALERT_MB=12;
  let accTimer=null;
  let accBaselineJson=null;
  let accEchoHash='';
  let accEchoTs=0;
  let accPendingSince=0;
  let accInFlight=false;
  let accSizeWarnLevel=0;
  let accFailWarned=false;
  let accFailAlerted=false;
  /* ===== V1.59.1: Konfliktschutz (Pruefbefunde F1 und Nr. 3) ================================
     accInFlightP    Promise des laufenden PATCH. Bisher stieg flushAccSync bei laufendem Flug
                     mit "scheduleAccSync(); return" aus - flushNow/leaveCase loeschten den
                     soeben gesetzten Timer eine Zeile spaeter und danach passte die Baseline
                     wieder: die Aenderung war still weg (reproduzierter Befund F1).
     accWsGap        Die WebSocket-Verbindung ist seit dem letzten Abgleich mindestens einmal
                     abgerissen. Der Wiederaufbau sendet nur 'join', der Server spielt versaeumte
                     Patches NICHT nach - dieses Fenster kann also veraltet sein und darf den
                     kompletten Arbeitsbereich nicht blind ueberschreiben (Befund Nr. 3).
     accReloadBusy   Ein Nachladen laeuft gerade (Rekursions-/Doppelladeschutz).
     accConflictAlerted  Der laute Hinweis auf eine echte Kollision kommt einmal je Fall. */
  let accInFlightP=null;
  let accWsGap=false;
  let accReloadBusy=false;
  let accConflictAlerted=false;
  /* Zuletzt ERFOLGREICH gesendetes Paket je Fall - verhindert, dass eine beim Fallwechsel
     eingefrorene Arbeit denselben Inhalt ein zweites Mal hochlaedt. */
  let accLastSent=null;
  /* Echo-Wache: der Server spiegelt jeden Patch an alle Fenster des Fallraums zurueck, den
     Absender eingeschlossen. Bleibt das eigene Echo aus, ist der WebSocket-Weg tot, OHNE dass ein
     close-Ereignis kam (Proxy, Ruhezustand) - dann gilt dieselbe Vorsicht wie bei einem Abriss.
     Bewusst selbstkalibrierend: die Wache wird erst scharf, nachdem in dieser Sitzung mindestens
     ein Echo tatsaechlich angekommen ist. Antwortet ein Server grundsaetzlich ohne Echo, passiert
     also nichts. */
  let accEchoAwait='';
  let accEchoWatchTimer=null;
  let accEchoEverSeen=false;
  function accJsonNow(){
    try{
      if(typeof window.__accPack!=='function')return null;
      const packed=window.__accPack();
      if(packed==null)return null;
      return JSON.stringify(packed);
    }catch(_e){return null}
  }
  function accCounts(){
    let txn=0,inv=0;
    try{
      const a=(typeof state!=='undefined'&&state&&state.accounting)||{};
      for(const x of (a.accounts||[]))txn+=((x&&x.transactions)||[]).length;
      inv=((a.invoices)||[]).length;
    }catch(_e){}
    return {txn:txn,inv:inv};
  }
  /* NIEMALS stille Kuerzung: es wird immer VOLLSTAENDIG gespeichert, nur sichtbar gemeldet. */
  function accSizeWatch(json){
    const mb=json.length/1048576;
    const level=mb>=ACC_SIZE_ALERT_MB?2:(mb>=ACC_SIZE_WARN_MB?1:0);
    if(level<=accSizeWarnLevel)return;
    accSizeWarnLevel=level;
    const c=accCounts();
    const msg='Rechnungslegung: '+c.txn+' Buchungen, '+c.inv+' Belege, '+mb.toFixed(1)+' MB. '
      +'Der Arbeitsstand wird vollständig gespeichert, die Übertragung zum Server dauert bei dieser '
      +'Menge aber spürbar länger. Erwägen Sie, den Rechnungslegungszeitraum aufzuteilen.';
    try{if(typeof toast==='function')toast(msg)}catch(_e){}
    if(level===2){try{alert(msg)}catch(_e){}}
  }
  /* flushStammdatenSync schluckt Fehler still (naechster saveState() versucht denselben Diff
     erneut). Fuer die Rechnungslegung waere genau das wieder "Arbeit unbemerkt weg" - deshalb
     sichtbar nach dem Muster von Vorfall #220. */
  function accWarnFail(detail){
    const msg='ACHTUNG: Der Arbeitsstand der Rechnungslegung konnte NICHT auf dem Server gesichert werden. '
      +detail+' Bitte die Verbindung prüfen; bis dahin bitte keine weiteren Belege einlesen.';
    if(accFailWarned)return;
    accFailWarned=true;
    try{if(typeof toast==='function')toast(msg)}catch(_e){}
    if(!accFailAlerted){accFailAlerted=true;try{alert(msg)}catch(_e){}}
  }
  /* ===== V1.59.1: Drei-Wege-Zusammenfuehrung statt blindem Ersetzen (Pruefbefund Nr. 3) =====
     base   = Stand, auf den sich dieses Fenster und der Server zuletzt geeinigt haben
              (accBaselineJson - genau das ist unsere "Serverversion", eine eigene Revisionsnummer
              braucht es dafuer nicht, also auch keine Serveraenderung)
     mine   = aktueller lokaler Stand (einschliesslich noch nicht gesendeter Arbeit)
     theirs = eingetroffener Serverstand (Fremdpatch oder Nachladen nach WS-Aussetzer)
     Verglichen wird je Top-Level-Schluessel des GEPACKTEN Arbeitsbereichs (periodFrom, periodTo,
     accounts, invoices, review, settings, ...). Nur wenn BEIDE Seiten denselben Schluessel
     geaendert haben, ist es eine echte Kollision - dann behaelt die eigene, noch nicht gesicherte
     Arbeit Vorrang und der Nutzer wird SICHTBAR gewarnt. Bisher wurde in JEDEM Fall der komplette
     Arbeitsbereich ersetzt und die eigene Arbeit verschwand kommentarlos. */
  function accMergeSigV1591(v){try{return JSON.stringify(v===undefined?null:v)}catch(_e){return '\u0000'}}
  /* Listen mit stabilen ids (accounts, invoices, transactions) EINTRAGSWEISE zusammenfuehren.
     Erst damit koennen zwei Fenster gleichzeitig an DERSELBEN Liste arbeiten, solange sie nicht
     denselben Eintrag anfassen - der Regelfall bei zwei Bearbeitern eines Falls. */
  function accIstIdListeV1591(){
    for(let i=0;i<arguments.length;i++){
      const l=arguments[i];
      if(l===undefined||l===null)continue;
      if(!Array.isArray(l))return false;
      for(const x of l){if(!x||typeof x!=='object'||x.id===undefined||x.id===null||x.id==='')return false}
    }
    return true;
  }
  function accMergeByIdV1591(base,mine,theirs,konflikte,pfad,tiefer){
    const S=accMergeSigV1591;
    const idx=function(l){const m=new Map();(Array.isArray(l)?l:[]).forEach(function(x){if(x&&x.id!=null)m.set(String(x.id),x)});return m};
    const B=idx(base),M=idx(mine),T=idx(theirs);
    const out=[],gesehen=new Set();
    const nimm=function(id){
      if(gesehen.has(id))return;
      gesehen.add(id);
      const b=B.get(id),m=M.get(id),t=T.get(id);
      const sb=S(b),sm=S(m),st=S(t);
      if(m===undefined&&t===undefined)return;                        /* beide haben geloescht */
      if(m===undefined){
        if(b===undefined){out.push(t);return}                        /* fremder Neuzugang */
        if(st!==sb)konflikte.push(pfad);return;                      /* ich geloescht: bleibt geloescht */
      }
      if(t===undefined){
        if(b===undefined){out.push(m);return}                        /* eigener Neuzugang */
        if(sm!==sb){konflikte.push(pfad);out.push(m)}return;          /* sie geloescht, ich geaendert */
      }
      if(sm===sb){out.push(t);return}                                 /* nur sie haben geaendert */
      if(st===sb||sm===st){out.push(m);return}                        /* nur ich, oder beide gleich */
      if(tiefer){out.push(tiefer(b,m,t,konflikte));return}            /* beide: eine Ebene tiefer */
      konflikte.push(pfad);out.push(m);
    };
    (Array.isArray(mine)?mine:[]).forEach(function(x){if(x&&x.id!=null)nimm(String(x.id))});
    (Array.isArray(theirs)?theirs:[]).forEach(function(x){if(x&&x.id!=null)nimm(String(x.id))});
    (Array.isArray(base)?base:[]).forEach(function(x){if(x&&x.id!=null)nimm(String(x.id))});
    return out;
  }
  /* Ein Konto: Kopf-Felder schluesselweise, die Buchungen wieder eintragsweise ueber die id. */
  function accMergeAccountV1591(b,m,t,konflikte){
    const S=accMergeSigV1591,out={};
    const keys=new Set([].concat(Object.keys(b||{}),Object.keys(m||{}),Object.keys(t||{})));
    keys.forEach(function(k){
      if(k==='transactions')return;
      const sb=S(b&&b[k]),sm=S(m&&m[k]),st=S(t&&t[k]);
      let pick;
      if(sm===sb&&st!==sb)pick=(t||{})[k];
      else{if(sm!==sb&&st!==sb&&sm!==st)konflikte.push('accounts');pick=(m||{})[k]}
      if(pick!==undefined)out[k]=pick;
    });
    const bt=(b||{}).transactions,mt=(m||{}).transactions,tt=(t||{}).transactions;
    out.transactions=accIstIdListeV1591(bt,mt,tt)
      ?accMergeByIdV1591(bt,mt,tt,konflikte,'accounts.transactions',null)
      :(Array.isArray(mt)?mt:[]);
    return out;
  }
  function accMerge3V1591(base,mine,theirs){
    const S=accMergeSigV1591;
    const keys=new Set([].concat(Object.keys(base||{}),Object.keys(mine||{}),Object.keys(theirs||{})));
    const out={},conflicts=[],fromRemote=[];
    keys.forEach(function(k){
      const b=S(base&&base[k]),m=S(mine&&mine[k]),t=S(theirs&&theirs[k]);
      const mineChanged=(m!==b),theirsChanged=(t!==b);
      let pick;
      if(mineChanged&&theirsChanged&&m!==t){
        const bl=(base||{})[k],ml=(mine||{})[k],tl=(theirs||{})[k];
        if((k==='accounts'||k==='invoices'||k==='sources')&&accIstIdListeV1591(bl,ml,tl)){
          pick=accMergeByIdV1591(bl,ml,tl,conflicts,k,k==='accounts'?accMergeAccountV1591:null);
        }else{conflicts.push(k);pick=ml}
      }
      else if(theirsChanged&&!mineChanged){fromRemote.push(k);pick=(theirs||{})[k];}
      else pick=(mine||{})[k];
      if(pick!==undefined)out[k]=pick;
    });
    const einmalig=[];
    conflicts.forEach(function(k){if(einmalig.indexOf(k)<0)einmalig.push(k)});
    return {merged:out,conflicts:einmalig,fromRemote:fromRemote};
  }
  const ACC_MERGE_LABEL_V1591={accounts:'Konten und Buchungen',invoices:'Belege',review:'Prüfung',
    sources:'Importquellen',assets:'Vermögen',liabilities:'Verbindlichkeiten',gifts:'Schenkungen',
    settings:'Einstellungen',ui:'Ansicht',periodFrom:'Zeitraum-Beginn',periodTo:'Zeitraum-Ende',
    activeStep:'Arbeitsschritt',version:'Datenstand','accounts.transactions':'einzelne Buchungen'};
  function accWarnConflictV1591(keys){
    const namen=(keys||[]).map(function(k){return ACC_MERGE_LABEL_V1591[k]||k}).join(', ');
    const msg='Rechnungslegung: Der Fall wurde gleichzeitig an anderer Stelle geändert ('+namen+'). '
      +'Ihre eigenen, noch nicht gesicherten Änderungen wurden BEHALTEN und werden erneut zum Server '
      +'geschickt; die konkurrierende Änderung an derselben Stelle wurde nicht übernommen. '
      +'Bitte den betroffenen Bereich kurz prüfen.';
    try{if(typeof toast==='function')toast(msg)}catch(_e){}
    if(!accConflictAlerted){accConflictAlerted=true;try{alert(msg)}catch(_e){}}
  }
  /* Ein bereits GEPACKTES Paket an einen FESTEN Fall senden. Wartet einen laufenden Flug ab statt
     nur neu zu terminieren (F1). targetCase und json bestimmt der Aufrufer SYNCHRON - nur so
     uebersteht anstehende Arbeit einen Fallwechsel oder ein "Fall schliessen". */
  async function accSendPackedV1591(targetCase,json){
    if(!targetCase||json==null)return false;
    let guard=0;
    while(accInFlight&&accInFlightP&&guard++<50){try{await accInFlightP}catch(_e){}}
    if(json===accBaselineJson)return true;   /* zwischenzeitlich schon identisch gesichert */
    /* Beim Fallwechsel eingefrorene Arbeit kann inhaltsgleich mit dem gerade gesendeten Paket
       sein (die Baseline wird dann nicht mehr gestempelt, weil der Fall schon gewechselt hat) -
       dieselbe Nutzlast ein zweites Mal hochzuladen waere reine Verschwendung. */
    if(accLastSent&&accLastSent.caseId===targetCase&&accLastSent.json===json)return true;
    let packed=null;try{packed=JSON.parse(json)}catch(_e){return false}
    /* Eigenes WS-Echo: NICHT rememberSent() benutzen - das haelt den kompletten Patch-JSON bis zu
       zwoelffach im Speicher (bei 2-MB-Patches waeren das 24 MB). Hier reicht der FNV-1a-Hash. */
    try{accEchoHash=(typeof window.accHash==='function')?window.accHash(json):String(json.length)}catch(_e){accEchoHash=String(json.length)}
    accEchoTs=Date.now();
    accInFlight=true;
    let freigeben=null;accInFlightP=new Promise(function(r){freigeben=r});
    let erfolg=false;
    try{
      const res=await fetch('/api/cases/'+encodeURIComponent(targetCase)+'/stammdaten',{
        method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({patches:[{path:'accounting',value:packed}]})
      });
      if(res.ok){
        erfolg=true;accFailWarned=false;
        accLastSent={caseId:targetCase,json:json};
        if(currentCaseId===targetCase){accBaselineJson=json;window.__accBaselineJson=json;}
        /* Echo-Wache scharf stellen (nur wenn Echos in dieser Sitzung nachweislich ankommen). */
        if(accEchoEverSeen){
          accEchoAwait=accEchoHash;
          clearTimeout(accEchoWatchTimer);
          accEchoWatchTimer=setTimeout(function(){
            if(accEchoAwait){accWsGap=true;accEchoAwait='';}
          },12000);
        }
      }else if(res.status===403){
        warnPermissionDeniedOnce('cases');
        accWarnFail('Der Server hat die Änderung mit „keine Berechtigung“ (403) abgelehnt.');
      }else{
        accWarnFail('Der Server hat die Änderung mit Status '+res.status+' abgelehnt.');
      }
    }catch(_e){
      accWarnFail('Der Server war nicht erreichbar.');
    }finally{accInFlight=false;accInFlightP=null;try{if(freigeben)freigeben()}catch(_e2){}}
    return erfolg;
  }
  /* Anstehende Arbeit SYNCHRON einfrieren (Paket + Ziel-Fall) und danach unabhaengig senden.
     leaveCase raeumt unmittelbar danach Timer, Baseline und state ab; ein spaeter feuernder Timer
     faende nichts mehr vor - genau das war der stille Verlust beim "Fall schliessen" (F1). */
  function accFreezeAndSendV1591(){
    try{
      if(window.__appMode!=='online'||!currentCaseId)return null;
      if(window.__mwReadOnly||window.__accSyncSuspended)return null;
      const json=accJsonNow();
      if(json===null||json===accBaselineJson)return null;
      const targetCase=currentCaseId;
      accPendingSince=0;
      try{accSizeWatch(json)}catch(_e){}
      return accSendPackedV1591(targetCase,json);
    }catch(_e){return null}
  }
  /* Serverstand nachladen und zusammenfuehren. Laeuft nach jedem WebSocket-Wiederaufbau und
     ausserdem einmalig vor dem naechsten Senden, solange ein Aussetzer bekannt ist. Ohne das
     schickt ein Fenster, das Nachrichten verpasst hat, seinen kompletten VERALTETEN Stand und
     loescht damit die Arbeit aller anderen (Befund Nr. 3, Szenario B). */
  async function accReloadFromServerV1591(){
    if(accReloadBusy)return false;
    if(window.__appMode!=='online'||!currentCaseId)return false;
    accReloadBusy=true;
    const target=currentCaseId;
    try{
      const r=await fetch('/api/cases/'+encodeURIComponent(target)+'/stammdaten',{credentials:'same-origin'});
      if(!r.ok)return false;
      let sd=null;try{sd=await r.json()}catch(_e){sd=null}
      if(currentCaseId!==target)return false;
      const voll=(sd&&sd.data)||null;
      if(!voll)return false;
      accWsGap=false;
      const fremd=voll.accounting;
      if(fremd&&typeof fremd==='object'&&!Array.isArray(fremd)){accApplyRemote(fremd);return true}
      /* Der Server hat (noch) keinen Arbeitsbereich: auf keinen Fall loeschen - hoechstens den
         eigenen hochschieben. */
      try{if(accJsonNow()!==accBaselineJson)scheduleAccSync()}catch(_e){}
      return true;
    }catch(_e){return false}
    finally{accReloadBusy=false}
  }
  async function flushAccSync(){
    if(window.__appMode!=='online'||!currentCaseId)return;
    if(window.__mwReadOnly)return;                 /* schreibgeschuetzt (anderes Fenster haelt die Sperre) */
    if(window.__accSyncSuspended)return;           /* laeuft gerade ein Auspacken/Fallwechsel */
    /* V1.59.1 (Befund Nr. 3): nach einem Verbindungsabriss zuerst den Serverstand nachladen und
       zusammenfuehren - sonst ueberschreibt dieses Fenster die Arbeit aller anderen. Schlaegt das
       Nachladen fehl, wird trotzdem gesendet: die eigene Arbeit zu verlieren waere schlimmer. */
    if(accWsGap&&!accReloadBusy){
      try{await accReloadFromServerV1591()}catch(_e){}
      if(window.__appMode!=='online'||!currentCaseId)return;
      if(window.__mwReadOnly||window.__accSyncSuspended)return;
    }
    /* V1.59.1 (F1): Paket und Ziel-Fall SYNCHRON festhalten - erst danach darf gewartet werden. */
    const json=accJsonNow();
    if(json===null)return;
    if(json===accBaselineJson){accPendingSince=0;return}
    const targetCase=currentCaseId;                /* Fallwechsel waehrend des Fluges abfangen */
    accPendingSince=0;
    accSizeWatch(json);
    await accSendPackedV1591(targetCase,json);
  }
  function scheduleAccSync(){
    if(window.__appMode!=='online'||!currentCaseId)return;
    if(!accPendingSince)accPendingSince=Date.now();
    clearTimeout(accTimer);
    const wait=(Date.now()-accPendingSince>=ACC_SYNC_MAXWAIT_MS)?0:ACC_SYNC_DEBOUNCE_MS;
    accTimer=setTimeout(flushAccSync,wait);
  }
  /* Eingehender accounting-Patch eines anderen Fensters/Nutzers. Eigenes Echo wird nur zum
     Nachziehen der Baseline benutzt; fremde Aenderungen werden eingespielt und AUSSCHLIESSLICH
     ueber uiSyncWhenIdle neu gezeichnet - accRender() ruft renderReport() und baut
     #reportContainer komplett neu, das darf laufende Eingaben nicht zerstoeren. */
  function accApplyRemote(value){
    let json=null;try{json=JSON.stringify(value)}catch(_e){json=null}
    if(json!==null){
      let h='';try{h=(typeof window.accHash==='function')?window.accHash(json):String(json.length)}catch(_e){h=String(json.length)}
      if(h===accEchoHash&&(Date.now()-accEchoTs)<15000){
        /* V1.59.1: Das eigene Echo ist zugleich der Nachweis, dass der WebSocket-Weg lebt. */
        accEchoEverSeen=true;accEchoAwait='';clearTimeout(accEchoWatchTimer);
        accBaselineJson=json;window.__accBaselineJson=json;return}
    }
    if(typeof window.__accUnpack!=='function')return;
    /* V1.59.1 (Befund Nr. 3): frueher wurde hier der GESAMTE Arbeitsbereich blind ersetzt. Noch
       nicht gesendete eigene Arbeit war damit still weg - im Fenster UND dauerhaft, weil danach
       json===accBaselineJson galt und flushAccSync nichts mehr nachsandte. Jetzt: nur wenn eigene
       Arbeit offen ist, wird gegen die Baseline zusammengefuehrt. */
    let eigenJson=null;try{eigenJson=accJsonNow()}catch(_e){eigenJson=null}
    const eigenOffen=(eigenJson!==null&&accBaselineJson!==null&&eigenJson!==accBaselineJson);
    if(eigenOffen&&json!==null&&value&&typeof value==='object'&&!Array.isArray(value)){
      let basis=null,eigen=null;
      try{basis=JSON.parse(accBaselineJson)}catch(_e){basis=null}
      try{eigen=JSON.parse(eigenJson)}catch(_e){eigen=null}
      if(basis&&eigen){
        const z=accMerge3V1591(basis,eigen,value);
        try{window.__accUnpack(z.merged)}catch(_e){return}
        /* Baseline = Stand des SERVERS (nicht das Zusammengefuehrte): nur so erkennt der naechste
           Lauf die Differenz und schiebt das Ergebnis wieder hoch. */
        accBaselineJson=json;window.__accBaselineJson=json;
        if(z.conflicts.length)accWarnConflictV1591(z.conflicts);
        try{scheduleAccSync()}catch(_e){}
        accRedrawWhenIdle();
        return;
      }
    }
    try{window.__accUnpack(value)}catch(_e){return}
    accBaselineJson=window.__accBaselineJson||null;
    accRedrawWhenIdle();
  }
  function accRedrawWhenIdle(){
    uiSyncWhenIdle('accounting',
      function(){return document.getElementById('reportContainer')},
      function(){try{if(typeof currentReport!=='undefined'&&currentReport==='accounting'&&typeof window.accRender==='function')window.accRender()}catch(_e){}});
  }
  window.__accScheduleSync=scheduleAccSync;
  window.__accFlushNow=flushAccSync;

  function joinCase(caseId){
    stammdatenEpoch++;
    clearTimeout(stammdatenTimer);clearTimeout(stammdatenRetryTimer);
    stammdatenTimer=null;stammdatenRetryTimer=null;stammdatenPendingSince=0;stammdatenRetryDelay=2000;
    caseSaveStatus('idle');
    currentCaseId=caseId;
    lastSyncedCaseData=clone(combinedStammdatenView());
    accBaselineJson=window.__accBaselineJson||null;   /* von accUnpack gestempelt (V1.59.0) */
    /* V1.59.1 (F4): Groessen- und Fehlerwarnungen gelten je FALL. Bisher blieben die Merker ueber
       den Fallwechsel stehen - wer in Fall A die 3-MB-Warnung gesehen hatte, bekam sie in einem
       groesseren Fall B nie wieder. joinCase folgt immer auf ein frisches Laden vom Server,
       deshalb ist hier auch die Verbindungsluecke geschlossen. */
    accSizeWarnLevel=0;accFailWarned=false;accFailAlerted=false;accConflictAlerted=false;accWsGap=false;
    accLastSent=null;accEchoAwait='';clearTimeout(accEchoWatchTimer);
    lastSyncedReportFields={};
    for(const [id,r] of Object.entries(state.reports||{}))lastSyncedReportFields[id]=clone(r.fields||{});
    connect();
    if(typeof window.__mwActiveCase==='function')window.__mwActiveCase(caseId,'online');
    if(ws&&ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:'join',caseId,windowId:mwWindowId}));
  }
  function leaveCase(){
    /* V1.59.0: anstehende Rechnungslegungs-Aenderung noch in den NOCH aktiven Fall schreiben.
       flushAccSync merkt sich currentCaseId synchron vor dem fetch, das Aufraeumen darunter
       darf also sofort weiterlaufen. */
    /* V1.59.1 (F1): NICHT mehr flushAccSync() - das kann inzwischen (Nachladen/laufender Flug)
       vor dem Packen warten, und bis dahin haette leaveCase state, Timer und Baseline bereits
       abgeraeumt. accFreezeAndSendV1591 packt SYNCHRON und sendet danach an den gemerkten Fall. */
    try{accFreezeAndSendV1591()}catch(_e){}
    if(typeof window.__mwActiveCase==='function')window.__mwActiveCase(null);
    if(ws&&ws.readyState===WebSocket.OPEN&&currentCaseId)ws.send(JSON.stringify({type:'leave'}));
    stammdatenEpoch++;
    clearTimeout(stammdatenRetryTimer);stammdatenRetryTimer=null;stammdatenPendingSince=0;
    caseSaveStatus('idle');
    currentCaseId=null;
    lastSyncedCaseData=null;
    lastSyncedReportFields={};
    clearTimeout(stammdatenTimer);
    clearTimeout(accTimer);
    accBaselineJson=null;accPendingSince=0;
    try{window.__accBaselineJson=null}catch(_e){}
    for(const t of reportTimers.values())clearTimeout(t);
    reportTimers.clear();
  }

  // Sofortiges, awaitbares Leeren ALLER anstehenden (debounced) Syncs des GERADE aktiven Falls.
  // Muss vor jedem Fallwechsel laufen (siehe openServerCase): saveState() schreibt über einen
  // gemeinsamen 600ms-Debounce-Timer an currentCaseId. Wird der Fall vor Ablauf des Timers
  // gewechselt (z.B. der programmatische Cross-Case-Fristen-Save, der nach ~160ms zurückwechselt),
  // feuerte der Timer erst, wenn currentCaseId längst ein ANDERER Fall ist - die Änderung diffte dann
  // gegen den falschen Fall und ging verloren. flushNow() erzwingt das Schreiben in den NOCH aktiven
  // Fall, solange currentCaseId/state/baseline noch zusammenpassen.
  async function flushNow(){
    if(window.__appMode!=='online'||!currentCaseId)return;
    clearTimeout(stammdatenTimer);
    const reportIds=[...reportTimers.keys()];
    for(const t of reportTimers.values())clearTimeout(t);
    reportTimers.clear();
    clearTimeout(accTimer);
    await flushStammdatenSync({strict:true,caseId:currentCaseId});
    try{await flushAccSync();}catch(_e){}   /* V1.59.0 */
    /* V1.59.1 (F1): ein zu diesem Zeitpunkt noch laufender PATCH gehoert zum NOCH aktiven Fall -
       der Fallwechsel darf erst danach weitergehen. */
    try{if(accInFlightP)await accInFlightP}catch(_e){}
    for(const id of reportIds){try{if(await flushReportSync(id)==='getauscht')__reportNachsendeMerken(id);}catch(_e){}}
  }

  window.__saveCaseNow=async function(){
    if(window.__appMode!=='online')return;
    await flushStammdatenSync({strict:true,caseId:window.__activeServerCaseId||currentCaseId});
  };
  window.__onlineRealtime={joinCase,leaveCase,flush:flushNow,
  saveStatus:()=>({...stammdatenSaveStatus,pending:stammdatenDirty()||!!stammdatenFlight}),
  flushFristen:async function(caseId){clearTimeout(stammdatenTimer);await flushStammdatenSync({strict:true,caseId});},
  /* Zustandsfenster fuer die Systemdiagnose (31.08.2026): Ob die Echtzeit-Verbindung steht, war
     bisher nur an den Bewegungen anderer Fenster zu erkennen. Genau diese Frage stellt sich aber,
     wenn eine Kollegin eine Aenderung nicht sieht - die Diagnose muss sie beantworten koennen. */
  zustand:function(){
    var stufe='aus';
    try{
      if(ws)stufe=(ws.readyState===WebSocket.OPEN)?'verbunden'
        :(ws.readyState===WebSocket.CONNECTING?'verbindet'
        :(ws.readyState===WebSocket.CLOSING?'trennt':'getrennt'));
    }catch(_e){stufe='unbekannt'}
    return {verbindung:stufe,fall:String(currentCaseId||''),fenster:String(mwWindowId||'')};
  }};
  /* v178 NACHSENDEN - siehe Kopf des Patches p178_client.cjs.
     Merken passiert VOR dem Fallwechsel (hier ist currentCaseId noch der richtige und
     lastSyncedReportFields noch gefuellt - leaveCase leert beides gleich danach).
     Gesendet wird erst, wenn der Tausch endet: __reportSwapSenden ruft __reportNachsendeLauf. */
  function __reportNachsendeMerken(reportId){
    try{
      const id=String(reportId||'');
      if(!id||!currentCaseId||/^buero_/.test(id))return;
      const m=window.__reportNachsendeAuftrag=window.__reportNachsendeAuftrag||{};
      m[id]={fall:String(currentCaseId),basis:clone(lastSyncedReportFields[id]||{})};
    }catch(_e){}
  }
  window.__reportNachsendeLauf=function(reportId,felder){
    try{
      const id=String(reportId||'');
      const m=window.__reportNachsendeAuftrag||{};
      const auftrag=m[id];delete m[id];
      /* Ohne Auftrag war beim Fallwechsel nichts offen - dann gibt es nichts nachzuschicken.
         Der ZIELFALL steht IM AUFTRAG: gemerkt vor dem Wechsel, als currentCaseId noch stimmte.
         Genau darum geht es hier - der gerade offene Fall wird bewusst NICHT benutzt. */
      if(!id||!auftrag||!auftrag.fall||/^buero_/.test(id))return false;
      const ziel=String(auftrag.fall);
      if(window.__appMode!=='online'||window.__mwReadOnly)return false;
      const felderJetzt=clone(felder||{});
      const patches=diffReportFields(auftrag.basis||{},felderJetzt);
      if(!patches.length)return false;
      __reportNachsendePatch(id,ziel,patches,felderJetzt);
      return true;
    }catch(_e){return false}
  };
  /* Der eigentliche Versand laeuft asynchron weiter - der Ruecktausch soll nicht darauf warten. */
  async function __reportNachsendePatch(id,ziel,patches,felderJetzt){
    try{
      const res=await fetch(`/api/cases/${ziel}/reports/${encodeURIComponent(id)}`,{
        method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({patches})
      });
      if(!res.ok){
        console.warn('[Nachsenden] Bericht '+id+' konnte nicht in den Fall '+ziel+' nachgetragen werden (HTTP '+res.status+').');
        return;
      }
      /* Nur wenn wir noch/wieder im selben Fall stehen, darf die Vergleichsgrundlage mitwandern -
         sonst gehoert sie einem anderen Fall und wuerde dort falsch diffen. Sie zu setzen
         verhindert zugleich, dass ein noch laufender 600-ms-Wecker dasselbe ein zweites Mal schickt. */
      if(String(currentCaseId||'')===ziel)lastSyncedReportFields[id]=felderJetzt;
    }catch(_e){/* der naechste saveState versucht es erneut */}
  }
  /* V1.59.2 (Nachtrags-Audit N1): Der saveState-Wrapper weiter unten plant den Server-Sync NUR
     fuer den gerade GEOEFFNETEN Bericht (currentReport, Voreinstellung 'initial'). Schreibt eine
     andere Stelle ueber setReportValue in einen Bericht, der nicht offen ist - die Schnellmaske
     "Dokument" in die Freidokument-Felder, das Stammdaten-Seeding (seedIfEmpty), der Ziel- und
     Entscheidungsplan -, wurde nie ein PATCH geplant. Gemessen: Toast "gespeichert", Timer-Map
     ['initial'], KEIN einziger PATCH, nach dem Neuladen war der Text weg (online schreibt
     stateForBrowserStorage die Berichte auch nicht in den localStorage). Der Sendeweg selbst war
     in Ordnung - flushReportSync('free_document') schickte sofort korrekt -, er wurde nur nie
     ausgeloest. setReportValue meldet den geschriebenen Bericht jetzt hier an; flushNow() leert
     die Marken vor jedem Fallwechsel mit, joinCase/leaveCase setzen sie zurueck. */
  window.__reportSyncTouch=function(reportId){
    try{
      if(window.__appMode!=='online'||!currentCaseId)return;
      if(window.__mwReadOnly)return;
      const id=String(reportId||'');
      if(!id||/^buero_/.test(id))return;            /* Buero-Dokumente sind fallunabhaengig */
      if(typeof state==='undefined'||!state||!state.reports||!state.reports[id])return;
      scheduleReportSync(id);
    }catch(_e){}
  };
  try{window.__onlineRealtime.touchReport=window.__reportSyncTouch}catch(_e){}
  /* Büroweite Ereignisse brauchen die WS-Verbindung UNABHÄNGIG vom Fall (z. B. Kalender offen,
     kein Fall geladen). connect() prüft selbst auf Online-Modus und Doppelverbindung. */
  window.addEventListener('appLoginReady',()=>{try{connect()}catch(_e){}});
  setTimeout(()=>{try{connect()}catch(_e){}},2500);
  window.__mwSendClaim=function(){try{if(ws&&ws.readyState===WebSocket.OPEN&&currentCaseId)ws.send(JSON.stringify({type:'claim-edit',caseId:currentCaseId,windowId:mwWindowId}))}catch(_e){}};

  const originalSaveStateForRealtime=window.saveState||saveState;
  window.saveState=function(){
    const result=originalSaveStateForRealtime.apply(this,arguments);
    if(window.__appMode==='online'&&currentCaseId){
      scheduleStammdatenSync();
      if(typeof currentReport!=='undefined'&&currentReport)scheduleReportSync(currentReport);
    }
    return result;
  };
  try{saveState=window.saveState}catch(_e){}

  // saveDokuEntry persistiert selbst und wartet auf die Serverantwort. Kein zweiter Schreibpfad:
  // Der frühere Wrapper schrieb vor dem await den alten Eintrag zurück (oder legte ein Duplikat an).

  const originalRemoveDokuEntryForRealtime=window.removeDokuEntry;
  if(typeof originalRemoveDokuEntryForRealtime==='function'){
    /* Der Dokumentationsschreiber bestätigt die Löschung selbst; kein zweiter Serveraufruf. */
    window.removeDokuEntry=function(){return originalRemoveDokuEntryForRealtime.apply(this,arguments)};
  }

  // Kontakte (Phase 2.2): analoges Muster wie Falldokumentation, aber ueber den Schluessel statt
  // den Index adressiert (Adressbuch-Eintraege kennen keinen Index-basierten Editor-Aufruf). Der
  // urspruengliche Array-Index bleibt beim Bearbeiten stabil (saveAddressbookContact ersetzt per
  // splice(idx,1,rec) an derselben Stelle), daher reicht es, ihn beim Oeffnen des Formulars
  // einmalig festzuhalten.
  let pendingContactEdit=null;
  const originalOpenAddressbookContactEditorForRealtime=window.openAddressbookContactEditor;
  if(typeof originalOpenAddressbookContactEditorForRealtime==='function'){
    window.openAddressbookContactEditor=function(key){
      if(key){
        const list=state.caseData?.contacts||[];
        const idx=list.findIndex(c=>(c.key||window.phase5ContactKey?.(c))===key);
        pendingContactEdit={key,index:idx};
      }else{
        pendingContactEdit={key:'',index:-1};
      }
      return originalOpenAddressbookContactEditorForRealtime.apply(this,arguments);
    };
  }

  const originalSaveAddressbookContactForRealtime=window.saveAddressbookContact;
  if(typeof originalSaveAddressbookContactForRealtime==='function'){
    window.saveAddressbookContact=function(){
      const edit=pendingContactEdit;pendingContactEdit=null;
      const isOnlineActiveCase=window.__appMode==='online'&&currentCaseId&&!window.__mwReadOnly;
      const lengthBefore=(state.caseData?.contacts||[]).length;
      const result=originalSaveAddressbookContactForRealtime.apply(this,arguments);
      if(isOnlineActiveCase){
        const list=state.caseData?.contacts||[];
        let entry=null;
        if(edit&&edit.index>=0)entry=list[edit.index];
        else if(list.length>lengthBefore)entry=list[list.length-1];
        if(entry){
          const payload=JSON.stringify({data:(({id,...rest})=>rest)(entry)});
          if(entry.id){
            fetch(`/api/cases/${currentCaseId}/contacts/${encodeURIComponent(entry.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload}).then(r=>{if(r.status===403)warnPermissionDeniedOnce('cases')}).catch(()=>{});
          }else{
            fetch(`/api/cases/${currentCaseId}/contacts`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:payload})
              .then(r=>{if(r.status===403)warnPermissionDeniedOnce('cases');return r.json()}).then(d=>{if(d.id)entry.id=d.id}).catch(()=>{});
          }
        }
      }
      return result;
    };
  }

  window.addEventListener('beforeunload',event=>{
    if(!stammdatenDirty()&&!stammdatenFlight)return;
    event.preventDefault();event.returnValue='';
    void flushStammdatenSync();
  });
  // pagehide darf keine ausstehenden Schreibaufträge löschen. Auch beim Wechsel in
  // den Hintergrund sofort senden; bei Rückkehr bzw. neuem Netz erneut versuchen.
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')void flushStammdatenSync()});
  window.addEventListener('pagehide',()=>{void flushStammdatenSync()});
  window.addEventListener('online',()=>{void flushStammdatenSync()});
})();
/* ======================================================================
   NUTZERCHAT (Nutzerwunsch 2026-08-12): Chat-Dock unten rechts.
   Eigene IIFE am Ende des Realtime-Blocks (KEIN neuer Script-Block - die
   Pruefstaende zaehlen die Blockzahl). Design nach mockups/nutzerchat-
   mockup-v1.html (Entwurf 2, Liste links), CSS im zugehoerigen Style-
   Block (uchat-Praefix). Architektur: Schreibwege ueber REST /api/chat,
   Zustellung ueber die bestehende WS-Verbindung (handleMessage delegiert
   chat-message/chat-presence/chat-read an window.__userChat.onWs);
   der Server spielt nichts nach, deshalb laedt refresh() bei jedem
   WS-open den Stand neu. @KI laeuft im Browser des Ausloesers ueber
   window.providerCall und wird als kind:'ki' gepostet - so sehen alle
   Teilnehmer dasselbe Ergebnis (Vertrag mit server/src/modules/chat/).
   ====================================================================== */
(function(){
  'use strict';
  const ICO={
    bubble:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 01-9 8.4 8.9 8.9 0 01-3.8-.8L3 20l1-4.1a8.3 8.3 0 01-1-4.4 8.4 8.4 0 019-8.4 8.4 8.4 0 019 8.4z"/></svg>',
    plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    minus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 12h14"/></svg>',
    search:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-3.8-3.8"/></svg>',
    send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l14-7-6 14-2.5-5.5z"/><path d="M10.5 13.5L19 5"/></svg>',
    clip:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21.2 11.1l-8.3 8.3a5.3 5.3 0 01-7.5-7.5l8.5-8.5a3.5 3.5 0 015 5l-8.5 8.4a1.8 1.8 0 01-2.5-2.5l7.8-7.8"/></svg>',
    folder:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
    doc:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/></svg>',
    down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>',
    back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'
  };
  const PALETTE=['#2f6f91','#8a6d3b','#4e6e5a','#7a5a8a','#5c7089','#24506f','#8a4f5f','#3b6d8a'];
  const ST_WORT={online:'Online',away:'Abwesend',busy:'Nicht stören',offline:'Offline'};
  let ME=null,users=[],convs=[],activeConvId=null,msgs=[],caseCache=null;
  let built=false,panelOpen=false,myStatus='online',kiBusy=false,docSearchTimer=null,vollScrollY=0;
  const seenIds=new Set(),compRefs=[],compFiles=[];
  const $=id=>document.getElementById(id);

  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  async function api(method,path,body){
    const opts={method,credentials:'same-origin'};
    if(body!==undefined){opts.headers={'Content-Type':'application/json'};opts.body=JSON.stringify(body)}
    const r=await fetch('/api/chat'+path,opts);
    let d=null;try{d=await r.json()}catch(_e){}
    if(r.status===401){teardown();const e=new Error('Sitzung abgelaufen.');e.status=401;throw e}
    if(!r.ok){const e=new Error((d&&d.error)||('Fehler '+r.status));e.status=r.status;e.code=d&&d.code;throw e}
    return d;
  }
  function parseTs(s){if(!s)return null;const t=String(s).includes('T')?String(s):String(s).replace(' ','T')+'Z';const d=new Date(t);return isNaN(d)?null:d}
  function dayKey(s){const d=parseTs(s);return d?d.toLocaleDateString('de-DE'):''}
  function dayLabel(s){const d=parseTs(s);if(!d)return'';const heute=new Date(),gestern=new Date(Date.now()-864e5);
    if(d.toDateString()===heute.toDateString())return'Heute';
    if(d.toDateString()===gestern.toDateString())return'Gestern';
    return d.toLocaleDateString('de-DE')}
  function fmtTime(s){const d=parseTs(s);if(!d)return'';const heute=new Date(),gestern=new Date(Date.now()-864e5);
    if(d.toDateString()===heute.toDateString())return d.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
    if(d.toDateString()===gestern.toDateString())return'Gestern';
    return d.toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})}
  function fmtSize(n){n=Number(n)||0;return n>1048576?(n/1048576).toFixed(1).replace('.',',')+' MB':n>1024?Math.round(n/1024)+' KB':n+' B'}
  function initialsOf(name){const t=String(name||'').trim().split(/\s+/);return((t[0]||'?')[0]+((t[1]||'')[0]||'')).toUpperCase()}
  function userById(id){return users.find(u=>u.id===id)||null}
  function stCls(s){return s==='offline'?'off':(s||'off')}
  function avaHtml(u,size,fs,dot){
    const col=(u&&u.color)||PALETTE[(Number(u&&u.id)||0)%PALETTE.length];
    const ini=esc((u&&u.initials)||initialsOf(u&&u.displayName));
    const a='<span class="uchat-avatar" style="width:'+size+'px;height:'+size+'px;font-size:'+fs+'px;background:'+esc(col)+'">'+ini+'</span>';
    return dot?'<span class="uchat-conv-ava">'+a+'<span class="uchat-status-dot '+stCls(u&&u.status)+'"></span></span>':a;
  }
  function kiAva(size,fs){return '<span class="uchat-avatar" style="width:'+size+'px;height:'+size+'px;font-size:'+fs+'px;background:linear-gradient(135deg,#8a4fb3,#5e3580)">✦</span>'}
  function markMentions(t){return esc(t).replace(/@KI\b/gi,'<span class="uchat-mention ki">@KI</span>')}
  function convTitle(c){
    if(c.type==='group')return c.title||c.participants.filter(p=>p.id!==ME.id).map(p=>p.displayName).join(', ');
    const o=c.participants.find(p=>p.id!==ME.id);return o?o.displayName:'Unterhaltung';
  }
  function convPartner(c){if(c.type==='group')return null;const o=c.participants.find(p=>p.id!==ME.id);return o?(userById(o.id)||o):null}
  function unreadTotal(){return convs.reduce((n,c)=>n+Math.max(0,Number(c.unread)||0),0)}
  function getState(){return {available:built&&!!ME,unread:unreadTotal(),unreadConversations:convs.filter(c=>c.unread>0).length,open:panelOpen}}
  function publishState(){window.dispatchEvent(new CustomEvent('userChatStateChanged',{detail:getState()}))}
  function conversationVisible(id){return !!id&&panelOpen&&!document.hidden&&id===activeConvId&&(!document.documentElement.classList.contains('mobile-online-active')||!!$('uchatPanel')?.classList.contains('uchat-thread-v262'))}
  let unreadOnly=false,chatInertNodes=[],chatReturnFocus=null;
  const conversationDrafts=new Map();
  function rememberDraft(){if(!activeConvId||!$('uchatInput'))return;conversationDrafts.set(activeConvId,{text:$('uchatInput').value,refs:compRefs.slice(),files:compFiles.slice()})}
  function restoreDraft(id){const draft=conversationDrafts.get(id);$('uchatInput').value=draft?.text||'';compRefs.splice(0,compRefs.length,...(draft?.refs||[]));compFiles.splice(0,compFiles.length,...(draft?.files||[]));renderCompChips()}

  /* ---------- Aufbau ---------- */
  function buildDock(){
    if(built)return;built=true;
    const dock=document.createElement('div');dock.className='uchat-dock';dock.id='uchatDock';
    dock.innerHTML=
      '<button type="button" class="uchat-pill" id="uchatPill" title="Nachrichten – Klick öffnet, Ziehen verschiebt">'+ICO.bubble+'<span class="uchat-pill-dot" id="uchatPillDot"></span><span class="uchat-badge" id="uchatPillBadge">0</span></button>'+
      '<section class="uchat-panel" id="uchatPanel" hidden aria-label="Nachrichten">'+
        '<header class="uchat-head">'+
          '<span class="uchat-head-ic">'+ICO.bubble+'</span><strong>Nachrichten</strong><span class="uchat-badge" id="uchatHeadBadge" hidden>0</span>'+
          '<div class="uchat-head-actions">'+
            '<button type="button" class="uchat-iconbtn" id="uchatNeuBtn" title="Neue Unterhaltung">'+ICO.plus+'</button>'+
            '<button type="button" class="uchat-iconbtn" id="uchatMinBtn" title="Einklappen">'+ICO.minus+'</button>'+
          '</div>'+
          '<div class="uchat-pop" id="uchat-pop-neu" hidden>'+
            '<div class="uchat-pop-label">Neue Unterhaltung</div>'+
            '<div class="uchat-gform"><input type="text" id="uchatGrpTitel" placeholder="Gruppenname (leer = Direktnachricht)"><div class="uchat-pop-scroll" id="uchatGrpListe"></div><button type="button" class="uchat-btn" id="uchatGrpStart">Unterhaltung starten</button></div>'+
          '</div>'+
        '</header>'+
        '<div class="uchat-body">'+
          '<aside class="uchat-side">'+
            '<div class="uchat-side-top">'+
              '<div class="uchat-side-search">'+ICO.search+'<input id="uchatSuche" placeholder="Suchen …"></div>'+
              '<div class="uchat-side-tabs"><button type="button" id="uchatTabV" class="active">Verlauf</button><button type="button" id="uchatTabK">Kontakte</button></div>'+
            '</div>'+
            '<div class="uchat-side-list" id="uchatListeV"></div>'+
            '<div class="uchat-side-list" id="uchatListeK" style="display:none"></div>'+
            '<div class="uchat-side-me" id="uchatMe"></div>'+
          '</aside>'+
          '<div class="uchat-main">'+
            '<div class="uchat-convo-head" id="uchatConvoHead"></div>'+
            '<div class="uchat-log" id="uchatLog"><div class="uchat-empty">Wählen Sie links eine Unterhaltung<br>oder starten Sie über ＋ eine neue.</div></div>'+
            '<div class="uchat-composer" id="uchatComposer" style="display:none">'+
              '<div class="uchat-comp-chips" id="uchatCompChips"></div>'+
              '<div class="uchat-inputrow">'+
                '<button type="button" class="uchat-cbtn txt" id="uchatAtBtn" title="Nutzer oder KI erwähnen">@</button>'+
                '<button type="button" class="uchat-cbtn txt" id="uchatRefBtn" title="Fall oder Dokument verknüpfen">#</button>'+
                '<button type="button" class="uchat-cbtn" id="uchatFileBtn" title="Datei anhängen (max. 5 Dateien à 5 MB)">'+ICO.clip+'</button>'+
                '<textarea id="uchatInput" rows="1" placeholder="Nachricht … (@KI bezieht die KI ein)"></textarea>'+
                '<button type="button" class="uchat-cbtn ki-btn" id="uchatKiBtn" title="@KI einfügen – die Antwort sehen alle im Chat">✦</button>'+
                '<button type="button" class="uchat-cbtn send" id="uchatSendBtn" title="Senden (Enter)">'+ICO.send+'</button>'+
              '</div>'+
              '<div class="uchat-comp-hint">Enter = senden · <b>@KI</b>-Antworten sehen alle Teilnehmer · # verknüpft Fälle &amp; Dokumente</div>'+
              '<input type="file" id="uchatFileInput" multiple hidden>'+
              '<div class="uchat-pop" id="uchat-pop-mention" hidden></div>'+
              '<div class="uchat-pop" id="uchat-pop-objekt" hidden></div>'+
              '<div class="uchat-pop" id="uchat-pop-attach" hidden></div>'+
            '</div>'+
          '</div>'+
        '</div>'+
      '</section>';
    document.body.appendChild(dock);
    /* Marker fuer Bestandsregeln, die dem Dock ausweichen muessen (App-Toasts). */
    document.body.classList.add('uchat-active');
    const back=document.createElement('button');back.type='button';back.className='uchat-iconbtn uchat-mobile-return';back.innerHTML=ICO.back;back.title='Zurück zur geöffneten Ansicht';back.setAttribute('aria-label',back.title);back.addEventListener('click',closePanel);
    dock.querySelector('.uchat-head').prepend(back);
    const unread=document.createElement('button');unread.type='button';unread.id='uchatTabU';unread.textContent='Ungelesen';unread.addEventListener('click',()=>showTab('u'));$('uchatTabK').before(unread);
    const toolRow=document.createElement('div');toolRow.className='uchat-mobile-tools';
    [['uchatAtBtn','@ Erwähnen'],['uchatRefBtn','# Verknüpfen'],['uchatKiBtn','✦ KI einbeziehen']].forEach(([id,label])=>{const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',event=>{event.stopPropagation();$(id).click()});toolRow.append(button)});
    dock.querySelector('.uchat-inputrow').after(toolRow);
    dock.querySelector('.uchat-head').classList.add('mobile-ui-header');
    dock.querySelector('.uchat-composer').classList.add('mobile-ui-actions');
    dock.querySelector('.uchat-log').classList.add('mobile-ui-body');
    dock.querySelector('.uchat-head>strong').innerHTML='<span class="uchat-desktop-title">Nachrichten</span><span class="uchat-mobile-title">Mitarbeiterchat</span>';
    dock.querySelectorAll('button[title]').forEach(button=>button.setAttribute('aria-label',button.title));
    $('uchatSuche').setAttribute('aria-label','Gespräche und Kontakte suchen');
    $('uchatInput').setAttribute('aria-label','Nachricht schreiben');
    initPillDrag();applyPillPos();
    $('uchatMinBtn').addEventListener('click',()=>{closePanel()});
    $('uchatNeuBtn').addEventListener('click',ev=>{ev.stopPropagation();renderGrpPop();togglePop('uchat-pop-neu')});
    $('uchatTabV').addEventListener('click',()=>{showTab('v')});
    $('uchatTabK').addEventListener('click',()=>{showTab('k')});
    $('uchatSuche').addEventListener('input',()=>{renderConvList();renderContacts()});
    $('uchatAtBtn').addEventListener('click',ev=>{ev.stopPropagation();renderMentionPop();togglePop('uchat-pop-mention')});
    $('uchatRefBtn').addEventListener('click',ev=>{ev.stopPropagation();renderObjektPop();togglePop('uchat-pop-objekt')});
    $('uchatKiBtn').addEventListener('click',()=>{insertText('@KI ')});
    $('uchatFileBtn').addEventListener('click',ev=>{ev.stopPropagation();renderAttachPop();togglePop('uchat-pop-attach')});
    $('uchatFileInput').addEventListener('change',onFilesChosen);
    $('uchatSendBtn').addEventListener('click',()=>{send()});
    const ta=$('uchatInput');
    ta.addEventListener('input',()=>{ta.style.height='auto';ta.style.height=Math.min(ta.scrollHeight,130)+'px'});
    ta.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();send()}});
    document.addEventListener('click',ev=>{if(!ev.target.closest('.uchat-pop'))closePops()});
  }
  function togglePop(id){const p=$(id),was=p.hidden;closePops();p.hidden=!was}
  function closePops(){document.querySelectorAll('.uchat-pop').forEach(p=>{p.hidden=true})}
  /* Frei verschiebbarer Knopf (Nutzerwunsch 12.08.): Position je Geraet in localStorage,
     Bewegung >6px = Ziehen (unterdrueckt den Klick), sonst Klick = oeffnen. Auf dem Telefon
     bleibt die feste CSS-Position (Bottom-Bar-Ausweiche), Ziehen wird dort nicht angewendet. */
  const POS_KEY='uchatPillPos';
  function readPos(){try{const p=JSON.parse(localStorage.getItem(POS_KEY)||'null');if(p&&isFinite(p.r)&&isFinite(p.b))return p}catch(_e){}return null}
  function clampPos(r,b,w,h){const vw=window.innerWidth,vh=window.innerHeight;
    return{r:Math.min(Math.max(8,r),Math.max(8,vw-w-8)),b:Math.min(Math.max(8,b),Math.max(8,vh-h-8))}}
  function applyPillPos(){
    const dock=$('uchatDock');if(!dock)return;
    if(document.documentElement.classList.contains('mobile-online-active')){dock.style.right='';dock.style.bottom='';updateToastAvoidance();return}
    const p=readPos();
    if(p){const c=clampPos(p.r,p.b,48,48);dock.style.right=c.r+'px';dock.style.bottom=c.b+'px'}
    updateToastAvoidance();
  }
  /* Seit der Knopf frei verschiebbar ist, darf das Toast-Ausweichen nicht mehr statisch sein:
     Die App-Toasts (unten rechts) heben nur an, wenn der Knopf ihre Ecke wirklich belegt -
     sonst bleiben sie auf Standardhoehe. Bei offenem Panel regelt allein der z-index. */
  function updateToastAvoidance(){
    let bottom=20;
    const dock=$('uchatDock');
    if(dock&&!panelOpen){
      const r=dock.getBoundingClientRect();
      if(r.right>window.innerWidth-380&&r.bottom>window.innerHeight-220){
        bottom=Math.max(20,Math.round(window.innerHeight-r.top)+8);
      }
    }
    try{document.body.style.setProperty('--uchat-toast-bottom',bottom+'px')}catch(_e){}
  }
  function initPillDrag(){
    const pill=$('uchatPill'),dock=$('uchatDock');
    let startX=0,startY=0,startR=0,startB=0,moved=false,dragging=false;
    pill.addEventListener('pointerdown',ev=>{
      if(ev.button)return;
      dragging=true;moved=false;startX=ev.clientX;startY=ev.clientY;
      const rect=dock.getBoundingClientRect();
      startR=window.innerWidth-rect.right;startB=window.innerHeight-rect.bottom;
      try{pill.setPointerCapture(ev.pointerId)}catch(_e){}
    });
    pill.addEventListener('pointermove',ev=>{
      if(!dragging)return;
      const dx=ev.clientX-startX,dy=ev.clientY-startY;
      if(!moved&&Math.hypot(dx,dy)<6)return;
      moved=true;pill.classList.add('dragging');
      const c=clampPos(startR-dx,startB-dy,48,48);
      dock.style.right=c.r+'px';dock.style.bottom=c.b+'px';
    });
    pill.addEventListener('pointerup',()=>{
      if(!dragging)return;dragging=false;pill.classList.remove('dragging');
      if(moved){
        const rect=dock.getBoundingClientRect();
        try{localStorage.setItem(POS_KEY,JSON.stringify({r:Math.round(window.innerWidth-rect.right),b:Math.round(window.innerHeight-rect.bottom)}))}catch(_e){}
        updateToastAvoidance();
      }else{openPanel()}
    });
    pill.addEventListener('pointercancel',()=>{dragging=false;pill.classList.remove('dragging')});
    window.addEventListener('resize',()=>{if(!panelOpen)applyPillPos()});
  }
  function openPanel(options={}){if(panelOpen){if(options.list){$('uchatPanel').classList.remove('uchat-thread-v262');showTab('v')}return}buildDock();panelOpen=true;
    chatReturnFocus=document.activeElement;
    if(options.list){$('uchatPanel').classList.remove('uchat-thread-v262');showTab('v')}
    if(document.documentElement.classList.contains('mobile-online-active')){chatInertNodes=[...document.body.children].filter(node=>!['uchatDock','mobileOnlineShell','mobileOnlineSheet'].includes(node.id)&&!['SCRIPT','STYLE','LINK'].includes(node.tagName)).map(node=>[node,node.inert]);chatInertNodes.forEach(([node])=>{node.inert=true})}
    /* Das Panel braucht mehr Platz als der Knopf - den Anker fuer die Dauer der Oeffnung in
       den Viewport klemmen; die gemerkte Knopfposition bleibt unveraendert erhalten. */
    const dock=$('uchatDock');
    if(dock&&!document.documentElement.classList.contains('mobile-online-active')){
      const rect=dock.getBoundingClientRect();
      const pw=Math.min(940,window.innerWidth-44),ph=Math.min(640,window.innerHeight-60);
      const c=clampPos(window.innerWidth-rect.right,window.innerHeight-rect.bottom,pw,ph);
      dock.style.right=c.r+'px';dock.style.bottom=c.b+'px';
    }
    /* Telefon: Chat über der festen Navigation, Seite dahinter festgestellt.
       Die Rollposition wird beim Zurückkehren wiederhergestellt. */
    const wurzel=(document.documentElement&&document.documentElement.classList)?document.documentElement:null;
    if(wurzel&&wurzel.classList.contains('mobile-online-active')){
      vollScrollY=window.scrollY||wurzel.scrollTop||0;
      wurzel.classList.add('uchat-voll-v262');
    }
    $('uchatPanel').hidden=false;$('uchatPill').hidden=true;hideToast();updateToastAvoidance();refresh();if(conversationVisible(activeConvId))markRead(activeConvId);publishState();
    if(document.documentElement.classList.contains('mobile-online-active'))$('uchatPanel').querySelector('.uchat-mobile-return')?.focus({preventScroll:true})}
  function closePanel(){if(!panelOpen)return;panelOpen=false;$('uchatPanel').hidden=true;$('uchatPill').hidden=false;closePops();
    vollbildAus();
    const dock=$('uchatDock');if(dock){dock.style.right='';dock.style.bottom=''}
    applyPillPos();chatInertNodes.forEach(([node,inert])=>{node.inert=inert});chatInertNodes=[];
    if(chatReturnFocus?.isConnected&&!chatReturnFocus.closest('[inert]'))chatReturnFocus.focus({preventScroll:true});publishState()}
  /* Gemeinsamer Rueckweg aus dem Telefon-Vollbild (Einklappen wie Abmelden/Teardown): Leiste
     zurueck, Seite wieder beweglich, alte Rollposition wiederherstellen. */
  function vollbildAus(){
    const wurzel=(document.documentElement&&document.documentElement.classList)?document.documentElement:null;
    if(!wurzel||!wurzel.classList.contains('uchat-voll-v262'))return;
    wurzel.classList.remove('uchat-voll-v262');
    const y=vollScrollY;vollScrollY=0;
    if(y)try{window.scrollTo(0,y)}catch(_e){}
  }
  function showTab(t){unreadOnly=t==='u';$('uchatListeV').style.display=t!=='k'?'flex':'none';$('uchatListeK').style.display=t==='k'?'flex':'none';
    [['uchatTabV','v'],['uchatTabU','u'],['uchatTabK','k']].forEach(([id,tab])=>{const button=$(id);button.classList.toggle('active',t===tab);button.setAttribute('aria-pressed',String(t===tab))});renderConvList()}
  function teardown(){vollbildAus();chatInertNodes.forEach(([node,inert])=>{node.inert=inert});chatInertNodes=[];const d=$('uchatDock');if(d)d.remove();built=false;panelOpen=false;ME=null;convs=[];users=[];activeConvId=null;conversationDrafts.clear();compRefs.length=0;compFiles.length=0;window.__userChat=null;publishState()}

  /* ---------- Rendering ---------- */
  function updateBadges(){const n=unreadTotal();
    /* Badge bleibt sichtbar: gruen bei 0 (alles gelesen), rot sobald Nachrichten offen sind
       (Nutzerwunsch 12.08.). Der Pillen-Punkt spiegelt den eigenen Praesenz-Status. */
    ['uchatPillBadge','uchatHeadBadge'].forEach(id=>{const b=$(id);if(b){b.textContent=n>99?'99+':n;b.hidden=false;b.classList.toggle('zero',n===0)}});
    const d=$('uchatPillDot');if(d)d.className='uchat-pill-dot'+(myStatus==='away'?' away':myStatus==='busy'?' busy':myStatus==='offline'?' off':'');publishState()}
  function renderMe(){
    const me=$('uchatMe');if(!me)return;
    const u=userById(ME.id)||{id:ME.id,displayName:ME.displayName,initials:ME.initials,color:ME.calendarColor,status:myStatus};
    u.status=myStatus;
    me.innerHTML=avaHtml(u,28,10,true)+
      '<span style="min-width:0"><b>'+esc(ME.displayName)+'</b>'+
      '<button type="button" class="uchat-me-status-btn" id="uchatStatusBtn"><span class="uchat-me-dotico" style="background:'+({online:'#2f8a4c',away:'#d99a06',busy:'#c0392b',offline:'#a9b6c0'})[myStatus]+'"></span>'+ST_WORT[myStatus]+'<span class="uchat-chev">▼</span></button></span>'+
      '<div class="uchat-pop" id="uchat-pop-status" hidden><div class="uchat-pop-label">Mein Status</div>'+
      ['online','away','busy','offline'].map(s=>'<button type="button" class="uchat-pop-mi" data-st="'+s+'"><span class="uchat-dotmi" style="background:'+({online:'#2f8a4c',away:'#d99a06',busy:'#c0392b',offline:'#a9b6c0'})[s]+'"></span>'+(s==='offline'?'Als offline anzeigen':ST_WORT[s])+'</button>').join('')+'</div>';
    $('uchatStatusBtn').addEventListener('click',ev=>{ev.stopPropagation();togglePop('uchat-pop-status')});
    me.querySelectorAll('[data-st]').forEach(b=>b.addEventListener('click',async ()=>{closePops();try{await api('POST','/status',{status:b.getAttribute('data-st')});myStatus=b.getAttribute('data-st');renderMe()}catch(e){sysline(e.message)}}));
    updateBadges();
  }
  function renderConvList(){
    const box=$('uchatListeV');if(!box)return;
    const f=($('uchatSuche').value||'').toLowerCase();
    const list=convs.filter(c=>convTitle(c).toLowerCase().includes(f)&&(!unreadOnly||c.unread>0));
    box.innerHTML=list.length?'':'<div class="uchat-pop-empty">'+(f?'Keine passenden Gespräche.':unreadOnly?'Alle Nachrichten gelesen.':'Noch keine Unterhaltungen – starten Sie über ＋ oben.')+'</div>';
    list.forEach(c=>{
      const row=document.createElement('button');row.type='button';row.className='uchat-conv-item'+(c.id===activeConvId?' active':'');
      const lm=c.lastMessage;
      let ava;
      if(c.type==='group'){const o=c.participants.filter(p=>p.id!==ME.id).slice(0,2);
        ava='<span class="uchat-group-ava">'+o.map(p=>avaHtml(userById(p.id)||p,19,7.5,false)).join('')+'</span>';
      }else{ava=avaHtml(convPartner(c)||{},30,10.5,true)}
      const sub=lm?((lm.kind==='ki'?'<span class="uchat-ki-mark">✦ KI:</span> ':(lm.senderUserId===ME.id?'Sie: ':''))+esc(lm.body||'📎 Anhang')):'Noch keine Nachrichten';
      row.innerHTML=ava+'<span class="uchat-conv-main"><span class="uchat-conv-t"><b>'+esc(convTitle(c))+'</b><time>'+fmtTime((lm&&lm.createdAt)||c.updatedAt)+'</time></span><span class="uchat-conv-sub">'+sub+'</span></span>'+(c.unread?'<span class="uchat-badge">'+(c.unread>99?'99+':c.unread)+'</span>':'');
      row.addEventListener('click',()=>{selectConv(c.id)});
      box.appendChild(row);
    });
    updateBadges();
  }
  function renderContacts(){
    const box=$('uchatListeK');if(!box)return;
    const f=($('uchatSuche').value||'').toLowerCase();
    const andere=users.filter(u=>u.id!==ME.id&&u.displayName.toLowerCase().includes(f));
    const gruppen=[['Erreichbar',andere.filter(u=>u.status==='online')],['Abwesend / Beschäftigt',andere.filter(u=>u.status==='away'||u.status==='busy')],['Offline',andere.filter(u=>u.status==='offline')]];
    box.innerHTML='';
    gruppen.forEach(([label,liste])=>{
      if(!liste.length)return;
      const h=document.createElement('div');h.className='uchat-microlabel uchat-side-group';h.textContent=label;box.appendChild(h);
      liste.forEach(u=>{
        const row=document.createElement('button');row.type='button';row.className='uchat-contact-item';
        row.innerHTML=avaHtml(u,28,10,true)+'<span style="min-width:0"><b>'+esc(u.displayName)+'</b><small>'+ST_WORT[u.status]+'</small></span><span class="uchat-c-hint">Chat ›</span>';
        row.addEventListener('click',()=>{openDirect(u.id)});
        box.appendChild(row);
      });
    });
    if(!box.children.length)box.innerHTML='<div class="uchat-pop-empty">Keine weiteren Nutzerkonten.</div>';
  }
  function renderConvoHead(){
    const head=$('uchatConvoHead');if(!head)return;
    const c=convs.find(x=>x.id===activeConvId);
    /* Telefon-Vollansicht: ohne offene Unterhaltung gehört der Bildschirm der Übersicht. */
    if(!c){head.innerHTML='';$('uchatComposer').style.display='none';const leer=$('uchatPanel');if(leer)leer.classList.remove('uchat-thread-v262');return}
    let ava,sub;
    if(c.type==='group'){
      const o=c.participants.filter(p=>p.id!==ME.id);
      ava='<span class="uchat-group-ava" style="width:34px;height:34px">'+o.slice(0,2).map(p=>avaHtml(userById(p.id)||p,21,8,false)).join('')+'</span>';
      sub=(o.length+1)+' Teilnehmer · '+esc(o.map(p=>p.displayName).join(', '));
    }else{
      const p=convPartner(c)||{};ava=avaHtml(p,34,12,true);
      sub='<span class="uchat-st-'+stCls(p.status)+'">● '+ST_WORT[p.status||'offline']+'</span>';
    }
    head.innerHTML='<button type="button" class="uchat-back-v262" id="uchatBackV262" title="Zurück zur Übersicht" aria-label="Zurück zur Übersicht">'+ICO.back+'</button>'
      +ava+'<div style="min-width:0"><div class="uchat-c-name">'+esc(convTitle(c))+'</div><div class="uchat-c-sub">'+sub+'</div></div>';
    /* Am Schreibtisch ist der Pfeil per CSS ausgeblendet - dort stehen Liste und Unterhaltung
       nebeneinander und es gibt nichts, wohin man zurückgehen müsste. */
    const zurueck=$('uchatBackV262');
    if(zurueck)zurueck.addEventListener('click',()=>{const pnl=$('uchatPanel');if(pnl)pnl.classList.remove('uchat-thread-v262')});
    $('uchatComposer').style.display='';
    $('uchatInput').placeholder=document.documentElement.classList.contains('mobile-online-active')?'Nachricht schreiben …':'Nachricht an '+convTitle(c)+' … (@KI bezieht die KI ein)';
  }
  function readByAll(c,m){
    if(!c)return false;
    return c.participants.filter(p=>p.id!==ME.id).every(p=>p.lastReadAt&&p.lastReadAt>=m.createdAt);
  }
  function msgRowHtml(m){
    const c=convs.find(x=>x.id===activeConvId);
    const own=m.kind==='user'&&m.senderUserId===ME.id;
    const refs=(m.refs&&m.refs.length)?'<div class="uchat-objs">'+m.refs.map(r=>'<span class="uchat-obj-chip static">'+(r.type==='case'?ICO.folder:ICO.doc)+'<span class="lbl">'+esc(r.label)+'</span></span>').join('')+'</div>':'';
    const atts=(m.attachments&&m.attachments.length)?m.attachments.map(a=>'<a class="uchat-file-card" href="/api/chat/attachments/'+encodeURIComponent(a.id)+'" download="'+esc(a.name)+'" style="text-decoration:none"><span class="uchat-f-ic">'+ICO.doc+'</span><span style="min-width:0"><span class="uchat-f-name" style="display:block">'+esc(a.name)+'</span><span class="uchat-f-meta">'+fmtSize(a.size)+'</span></span><span class="uchat-iconbtn" title="Herunterladen">'+ICO.down+'</span></a>').join(''):'';
    if(m.kind==='ki'){
      const wer=m.aiRequestedByName?' · angefordert von '+esc(m.aiRequestedByName):'';
      return '<div class="uchat-msg-row ki" data-mid="'+esc(m.id)+'">'+kiAva(24,10)+'<div style="min-width:0"><div class="uchat-msg-meta"><b>KI-Assistent</b> '+fmtTime(m.createdAt)+'</div><div class="uchat-bubble"><div class="uchat-ki-label">✦ KI-Beitrag <span class="uchat-ki-vis">· für alle sichtbar'+wer+'</span></div>'+markMentions(m.body)+refs+atts+'</div></div></div>';
    }
    if(own){
      const haken=readByAll(c,m)?'<span class="uchat-read">✓✓</span>':'<span class="uchat-sent">✓</span>';
      return '<div class="uchat-msg-row own" data-mid="'+esc(m.id)+'"><div style="min-width:0"><div class="uchat-bubble">'+markMentions(m.body)+refs+atts+'</div><div class="uchat-msg-foot">'+fmtTime(m.createdAt)+' '+haken+'</div></div></div>';
    }
    const u=userById(m.senderUserId)||{id:m.senderUserId,displayName:m.senderName};
    return '<div class="uchat-msg-row peer" data-mid="'+esc(m.id)+'">'+avaHtml(u,24,9.5,false)+'<div style="min-width:0"><div class="uchat-msg-meta"><b>'+esc(m.senderName)+'</b> '+fmtTime(m.createdAt)+'</div><div class="uchat-bubble">'+markMentions(m.body)+refs+atts+'</div></div></div>';
  }
  function renderLog(){
    const log=$('uchatLog');if(!log)return;
    if(!activeConvId){log.innerHTML='<div class="uchat-empty">Wählen Sie links eine Unterhaltung<br>oder starten Sie über ＋ eine neue.</div>';return}
    let html='',tag='';
    if(msgs.length===50)html+='<button type="button" class="uchat-older" id="uchatOlder">Ältere Nachrichten laden</button>';
    msgs.forEach(m=>{const k=dayKey(m.createdAt);if(k!==tag){tag=k;html+='<div class="uchat-day-sep">'+dayLabel(m.createdAt)+'</div>'}html+=msgRowHtml(m)});
    if(!msgs.length)html='<div class="uchat-empty">Noch keine Nachrichten – schreiben Sie die erste!</div>';
    log.innerHTML=html;
    const older=$('uchatOlder');if(older)older.addEventListener('click',loadOlder);
    log.scrollTop=log.scrollHeight;
  }
  function sysline(text){const log=$('uchatLog');if(!log)return;const d=document.createElement('div');d.className='uchat-sysline';d.textContent=text;log.appendChild(d);log.scrollTop=log.scrollHeight}
  function showKiTyping(){hideKiTyping();const log=$('uchatLog');if(!log)return;const d=document.createElement('div');d.className='uchat-typing-row';d.id='uchatKiTyping';d.innerHTML=kiAva(24,10)+'<span class="uchat-typing-bubble"><i></i><i></i><i></i></span><span class="uchat-typing-name">KI-Assistent schreibt …</span>';log.appendChild(d);log.scrollTop=log.scrollHeight}
  function hideKiTyping(){const d=$('uchatKiTyping');if(d)d.remove()}

  /* ---------- Composer-Chips (Verknüpfungen + Anhänge) ---------- */
  function renderCompChips(){
    const box=$('uchatCompChips');if(!box)return;box.innerHTML='';
    compRefs.forEach((r,i)=>{const c=document.createElement('span');c.className='uchat-comp-chip';
      c.innerHTML=(r.type==='case'?ICO.folder:ICO.doc)+'<span>'+esc(r.label)+'</span><button type="button" title="Entfernen">✕</button>';
      c.querySelector('button').addEventListener('click',()=>{compRefs.splice(i,1);renderCompChips()});box.appendChild(c)});
    compFiles.forEach((f,i)=>{const c=document.createElement('span');c.className='uchat-comp-chip';
      c.innerHTML=ICO.clip+'<span>'+esc(f.name)+' · '+fmtSize(f.size)+'</span><button type="button" title="Entfernen">✕</button>';
      c.querySelector('button').addEventListener('click',()=>{compFiles.splice(i,1);renderCompChips()});box.appendChild(c)});
  }
  function onFilesChosen(){
    const input=$('uchatFileInput');
    Array.from(input.files||[]).forEach(f=>{
      if(compFiles.length>=5){sysline('Höchstens 5 Anhänge je Nachricht.');return}
      if(f.size>5*1048576){sysline('„'+f.name+'“ ist größer als 5 MB und wurde nicht angehängt.');return}
      const rd=new FileReader();
      rd.onload=()=>{compFiles.push({name:f.name,mime:f.type||'application/octet-stream',size:f.size,dataBase64:String(rd.result).split(',')[1]||''});renderCompChips()};
      rd.readAsDataURL(f);
    });
    input.value='';
  }
  function insertText(t){const ta=$('uchatInput');if(!ta)return;ta.value+=(ta.value&&!/\s$/.test(ta.value)?' ':'')+t;ta.focus();closePops()}

  /* ---------- Popover: Erwähnen / Verknüpfen / Neue Unterhaltung ---------- */
  function renderMentionPop(){
    const p=$('uchat-pop-mention');
    p.innerHTML='<div class="uchat-pop-label">Erwähnen</div>'+
      '<button type="button" class="uchat-pop-mi ki-mi" data-t="@KI "><span class="uchat-pm-ic">✦</span><span><b style="color:var(--ai)">KI-Assistent</b><small>generiert eine Antwort, die alle sehen</small></span></button><hr>'+
      users.filter(u=>u.id!==ME.id).map(u=>'<button type="button" class="uchat-pop-mi" data-t="@'+esc(u.displayName.split(' ')[0])+' "><span class="uchat-pm-wrap">'+avaHtml(u,24,9.5,true)+'</span><span>'+esc(u.displayName)+'<small>'+ST_WORT[u.status]+'</small></span></button>').join('');
    p.querySelectorAll('[data-t]').forEach(b=>b.addEventListener('click',()=>{insertText(b.getAttribute('data-t'))}));
  }
  async function renderObjektPop(){
    const p=$('uchat-pop-objekt');
    p.innerHTML='<div class="uchat-pop-search">'+ICO.search+'<input id="uchatObjSuche" placeholder="Fall oder Dokument suchen …"></div><div id="uchatObjErg"><div class="uchat-pop-empty">Tippen zum Suchen – Fälle sofort, Dokumente ab 2 Zeichen.</div></div>';
    const inp=$('uchatObjSuche');
    inp.addEventListener('click',ev=>ev.stopPropagation());
    inp.addEventListener('input',()=>{clearTimeout(docSearchTimer);docSearchTimer=setTimeout(()=>{renderObjErg(inp.value.trim())},300)});
    if(!caseCache){try{const r=await fetch('/api/cases',{credentials:'same-origin'});caseCache=r.ok?(((await r.json()).cases)||[]):[]}catch(_e){caseCache=[]}}
    renderObjErg('');
    inp.focus();
  }
  async function renderObjErg(q){
    const box=$('uchatObjErg');if(!box)return;
    const ql=q.toLowerCase();
    const faelle=(caseCache||[]).filter(c=>!ql||String(c.label||'').toLowerCase().includes(ql)||String(c.fileNumber||'').toLowerCase().includes(ql)).slice(0,5);
    let html='';
    if(faelle.length)html+='<div class="uchat-pop-label">Fälle</div>'+faelle.map(c=>'<button type="button" class="uchat-pop-mi" data-reftype="case" data-refid="'+esc(c.id)+'" data-reflabel="Fall: '+esc(c.label)+'"><span class="uchat-pm-ic">'+ICO.folder+'</span><span>'+esc(c.label)+'<small>'+esc(c.fileNumber||'')+'</small></span></button>').join('');
    box.innerHTML=html||'<div class="uchat-pop-empty">Keine Treffer.</div>';
    bindRefButtons(box);
    if(q.length>=2){
      try{
        const r=await fetch('/api/documents/search?area=office&q='+encodeURIComponent(q),{credentials:'same-origin'});
        if(r.ok){
          const d=await r.json(),seen=new Set(),docs=[];
          [].concat(d.hits||[],d.nameHits||[]).forEach(h=>{const f=h&&h.file;if(f&&f.id&&f.name&&!seen.has(f.id)){seen.add(f.id);docs.push(f)}});
          if(docs.length&&$('uchatObjSuche')&&$('uchatObjSuche').value.trim()===q){
            box.insertAdjacentHTML('beforeend','<div class="uchat-pop-label">Dokumente</div>'+docs.slice(0,6).map(f=>'<button type="button" class="uchat-pop-mi" data-reftype="document" data-refid="'+esc(f.id)+'" data-reflabel="Dokument: '+esc(f.name)+'"><span class="uchat-pm-ic">'+ICO.doc+'</span><span>'+esc(f.name)+'</span></button>').join(''));
            bindRefButtons(box);
          }
        }
      }catch(_e){}
    }
  }
  function bindRefButtons(box){
    box.querySelectorAll('[data-reftype]:not([data-bound])').forEach(b=>{b.setAttribute('data-bound','1');
      b.addEventListener('click',()=>{
        if(compRefs.length>=20){sysline('Höchstens 20 Verknüpfungen je Nachricht.');return}
        compRefs.push({type:b.getAttribute('data-reftype'),id:b.getAttribute('data-refid'),label:b.getAttribute('data-reflabel')});
        renderCompChips();closePops();$('uchatInput').focus();
      })});
  }
  /* Buerklammer-Menue (Nutzerwunsch 12.08.): Anhang wahlweise vom Geraet ODER aus der
     internen Dateiablage. Ablage-Treffer werden als Byte-Kopie angehaengt (GET /api/
     documents/files/:id) - der Empfaenger braucht so keinen Ablage-Zugriff. */
  function renderAttachPop(){
    const p=$('uchat-pop-attach');
    p.innerHTML='<div class="uchat-pop-label">Datei anhängen</div>'+
      '<button type="button" class="uchat-pop-mi" id="uchatAttDevice"><span class="uchat-pm-ic">'+ICO.clip+'</span><span>Vom Gerät hochladen<small>Dateien vom Computer, max. 5 MB je Datei</small></span></button>'+
      '<button type="button" class="uchat-pop-mi" id="uchatAttStore"><span class="uchat-pm-ic">'+ICO.doc+'</span><span>Aus der Dateiablage<small>Büro- und Fallablage durchsuchen</small></span></button>';
    $('uchatAttDevice').addEventListener('click',()=>{closePops();$('uchatFileInput').click()});
    $('uchatAttStore').addEventListener('click',ev=>{ev.stopPropagation();renderStorePicker()});
  }
  function renderStorePicker(){
    const p=$('uchat-pop-attach');
    p.innerHTML='<div class="uchat-pop-search">'+ICO.search+'<input id="uchatStoreSuche" placeholder="Dateiablage durchsuchen …"></div><div id="uchatStoreErg" class="uchat-pop-scroll"><div class="uchat-pop-empty">Ab 2 Zeichen wird gesucht (Büro- und Fallablage).</div></div>';
    const inp=$('uchatStoreSuche');
    inp.addEventListener('click',ev=>ev.stopPropagation());
    inp.addEventListener('input',()=>{clearTimeout(docSearchTimer);docSearchTimer=setTimeout(()=>{renderStoreErg(inp.value.trim())},300)});
    inp.focus();
  }
  async function renderStoreErg(q){
    const box=$('uchatStoreErg');if(!box||q.length<2)return;
    const bereiche=[['office',null]];
    try{if(window.__activeServerCaseId)bereiche.push(['case',String(window.__activeServerCaseId)])}catch(_e){}
    const seen=new Set(),docs=[];
    for(const eintrag of bereiche){
      try{
        const r=await fetch('/api/documents/search?area='+eintrag[0]+(eintrag[1]?'&caseId='+encodeURIComponent(eintrag[1]):'')+'&q='+encodeURIComponent(q),{credentials:'same-origin'});
        if(!r.ok)continue;
        const d=await r.json();
        [].concat(d.hits||[],d.nameHits||[]).forEach(h=>{const f=h&&h.file;if(f&&f.id&&f.name&&!seen.has(f.id)){seen.add(f.id);docs.push(f)}});
      }catch(_e){}
    }
    if(!$('uchatStoreSuche')||$('uchatStoreSuche').value.trim()!==q)return;
    box.innerHTML=docs.length?docs.slice(0,8).map(f=>'<button type="button" class="uchat-pop-mi" data-fid="'+esc(f.id)+'" data-fname="'+esc(f.name)+'"><span class="uchat-pm-ic">'+ICO.doc+'</span><span>'+esc(f.name)+'</span></button>').join(''):'<div class="uchat-pop-empty">Keine Treffer.</div>';
    box.querySelectorAll('[data-fid]').forEach(b=>b.addEventListener('click',()=>{attachFromStore(b.getAttribute('data-fid'),b.getAttribute('data-fname'))}));
  }
  async function attachFromStore(fileId,name){
    closePops();
    if(compFiles.length>=5){sysline('Höchstens 5 Anhänge je Nachricht.');return}
    try{
      const r=await fetch('/api/documents/files/'+encodeURIComponent(fileId),{credentials:'same-origin'});
      if(!r.ok)throw new Error('Datei konnte nicht aus der Ablage geladen werden.');
      const blob=await r.blob();
      if(blob.size>5*1048576){sysline('„'+name+'“ ist größer als 5 MB und kann nicht angehängt werden.');return}
      const rd=new FileReader();
      rd.onload=()=>{compFiles.push({name:name,mime:blob.type||'application/octet-stream',size:blob.size,dataBase64:String(rd.result).split(',')[1]||''});renderCompChips()};
      rd.readAsDataURL(blob);
    }catch(e){sysline(e.message)}
  }
  function renderGrpPop(){
    const box=$('uchatGrpListe');if(!box)return;
    box.innerHTML=users.filter(u=>u.id!==ME.id).map(u=>'<label class="uchat-gcheck"><input type="checkbox" value="'+u.id+'"> '+esc(u.displayName)+'</label>').join('')||'<div class="uchat-pop-empty">Keine weiteren Nutzerkonten.</div>';
    const btn=$('uchatGrpStart');
    btn.onclick=async ev=>{
      ev.stopPropagation();
      const ids=Array.from(box.querySelectorAll('input:checked')).map(i=>Number(i.value));
      if(!ids.length){return}
      const titel=($('uchatGrpTitel').value||'').trim();
      try{
        const d=await api('POST','/conversations',{participantIds:ids,title:titel});
        closePops();$('uchatGrpTitel').value='';
        await loadConvs();selectConv(d.conversation.id);
      }catch(e){sysline(e.message)}
    };
  }

  /* ---------- Datenfluss ---------- */
  async function loadUsers(){try{users=((await api('GET','/users')).users)||[];const mich=users.find(u=>u.id===ME.id);if(mich&&mich.status)myStatus=mich.status}catch(_e){}}
  async function loadConvs(){try{convs=((await api('GET','/conversations')).conversations)||[]}catch(_e){}renderConvList()}
  async function refresh(){if(!ME)return;await loadUsers();if(!ME)return;await loadConvs();if(!ME)return;renderContacts();renderMe();renderConvoHead();if(conversationVisible(activeConvId))await loadMsgs(activeConvId)}
  async function loadMsgs(id){try{const d=await api('GET','/conversations/'+encodeURIComponent(id)+'/messages?limit=50');msgs=d.messages||[];msgs.forEach(m=>seenIds.add(m.id));renderLog()}catch(e){msgs=[];renderLog();sysline(e.message)}}
  async function loadOlder(){
    if(!msgs.length)return;
    try{const d=await api('GET','/conversations/'+encodeURIComponent(activeConvId)+'/messages?limit=50&before='+encodeURIComponent(msgs[0].id));
      const alte=(d.messages||[]).filter(m=>!seenIds.has(m.id));alte.forEach(m=>seenIds.add(m.id));
      msgs=alte.concat(msgs);renderLog();
    }catch(e){sysline(e.message)}
  }
  async function selectConv(id){if(id!==activeConvId){rememberDraft();restoreDraft(id)}activeConvId=id;
    /* Telefon: die Vollansicht zeigt genau eine Ebene - ab hier die Unterhaltung. Gilt für
       JEDEN Weg in eine Unterhaltung (Liste, Kontakt, neue Gruppe, Hinweisfenster), weil
       alle vier über diese Funktion laufen. */
    const pnl=$('uchatPanel');if(pnl)pnl.classList.add('uchat-thread-v262');
    renderConvList();renderConvoHead();await loadMsgs(id);markRead(id)}
  async function markRead(id){
    const c=convs.find(x=>x.id===id);if(c&&c.unread){c.unread=0;renderConvList()}
    try{await api('POST','/conversations/'+encodeURIComponent(id)+'/read',{})}catch(_e){}
  }
  async function openDirect(userId){
    const c=convs.find(x=>x.type==='direct'&&x.participants.some(p=>p.id===userId));
    if(c){showTab('v');selectConv(c.id);return}
    try{const d=await api('POST','/conversations',{participantIds:[userId]});await loadConvs();showTab('v');selectConv(d.conversation.id)}catch(e){sysline(e.message)}
  }
  async function send(){
    const ta=$('uchatInput'),body=(ta.value||'').trim();
    if(!activeConvId||(!body&&!compFiles.length))return;
    const payload={body,refs:compRefs.slice(),attachments:compFiles.slice()};
    try{
      const d=await api('POST','/conversations/'+encodeURIComponent(activeConvId)+'/messages',payload);
      ta.value='';ta.style.height='38px';compRefs.length=0;compFiles.length=0;renderCompChips();
      appendIncoming(activeConvId,d.message,true);
      if(/@ki\b/i.test(body))runKi();
    }catch(e){
      if(e.code==='backup_write_barrier')sysline('Eine Sicherung läuft gerade – bitte in einem Moment erneut senden.');
      else sysline(e.message);
    }
  }
  function appendIncoming(convId,m,own,skipUnread){
    if(seenIds.has(m.id))return;seenIds.add(m.id);
    const c=convs.find(x=>x.id===convId);
    if(c){c.lastMessage=m;c.updatedAt=m.createdAt;convs.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)))}
    if(convId===activeConvId){msgs.push(m);renderLog();if(!own&&conversationVisible(convId))markRead(convId)}
    /* skipUnread: kommt die Unterhaltung frisch per loadConvs, steckt die Nachricht bereits im
       Server-unread - ein zusaetzliches Inkrement wuerde doppelt zaehlen. */
    if(!own&&!conversationVisible(convId)){if(c&&!skipUnread)c.unread=(c.unread||0)+1;showToast(convId,m)}
    renderConvList();
  }
  async function runKi(){
    if(kiBusy)return;kiBusy=true;showKiTyping();
    try{
      const pc=window.providerCall,cfgFn=window.__uchatAiConfig;
      if(typeof pc!=='function'||typeof cfgFn!=='function')throw new Error('Die KI-Direktverbindung ist nicht eingerichtet (KI-Einstellungen prüfen).');
      const cfg=cfgFn();if(!cfg)throw new Error('Keine KI-Konfiguration gefunden.');
      const c=convs.find(x=>x.id===activeConvId);
      const teilnehmer=c?c.participants.map(p=>p.displayName).join(', '):'';
      const verlauf=msgs.slice(-16).map(m=>(m.kind==='ki'?'KI-ASSISTENT':m.senderName)+': '+String(m.body||'').slice(0,2000)).join('\n');
      const refsTxt=msgs.slice(-4).flatMap(m=>m.refs||[]).map(r=>r.label).join('; ');
      const prompt='Du bist der KI-Assistent im internen Team-Chat eines Betreuungsbüros (rechtliche Betreuung). Antworte hilfreich, knapp und professionell auf Deutsch. Deine Antwort ist für alle Chat-Teilnehmer sichtbar.\n\nTEILNEHMER: '+teilnehmer+(refsTxt?'\nVERKNÜPFTE OBJEKTE: '+refsTxt:'')+'\n\nGESPRÄCHSVERLAUF:\n'+verlauf+'\n\nAntworte jetzt auf die letzte an @KI gerichtete Bitte.';
      const schema={type:'object',additionalProperties:false,required:['reply'],properties:{reply:{type:'string',description:'Die Chat-Antwort des KI-Assistenten.'}}};
      window.__aiModuleKey='userChat';
      const obj=await pc(prompt,schema,cfg,[],'chat');
      const reply=String((obj&&obj.reply)||'').trim();
      if(!reply)throw new Error('Die KI hat keine verwertbare Antwort geliefert.');
      hideKiTyping();
      const d=await api('POST','/conversations/'+encodeURIComponent(activeConvId)+'/messages',{body:reply,kind:'ki'});
      appendIncoming(activeConvId,d.message,true);
    }catch(e){
      hideKiTyping();sysline('KI-Antwort nicht möglich: '+e.message);
    }finally{kiBusy=false}
  }

  /* ---------- Benachrichtigung ---------- */
  function showToast(convId,m){
    hideToast();
    const t=document.createElement('div');t.className='uchat-toast';t.id='uchatToast';
    const u=m.kind==='ki'?null:userById(m.senderUserId);
    t.innerHTML=(m.kind==='ki'?kiAva(30,10.5):avaHtml(u||{displayName:m.senderName},30,10.5,true))+
      '<div style="min-width:0"><div class="uchat-toast-t">'+esc(m.kind==='ki'?'KI-Assistent':m.senderName)+'</div><div class="uchat-toast-x">'+esc(m.body||'📎 Anhang')+'</div><button type="button" class="uchat-toast-open">Antworten</button></div>'+
      '<button type="button" class="uchat-toast-close" title="Schließen">✕</button>';
    t.querySelector('.uchat-toast-close').addEventListener('click',ev=>{ev.stopPropagation();hideToast()});
    const open=()=>{hideToast();openPanel();selectConv(convId)};
    t.querySelector('.uchat-toast-open').addEventListener('click',ev=>{ev.stopPropagation();open()});
    t.addEventListener('click',open);
    /* Der Hinweis erscheint AM Knopf bzw. an der Panel-Ecke (Knopf ist frei verschiebbar,
       12.08.) - in den Viewport geklemmt. Auf dem Telefon gilt die feste CSS-Position. */
    const dock=$('uchatDock');
    if(dock&&!document.documentElement.classList.contains('mobile-online-active')){
      const r=dock.getBoundingClientRect();
      const rechts=Math.min(Math.max(8,window.innerWidth-r.right),Math.max(8,window.innerWidth-326-8));
      const unten=Math.min(Math.max(8,window.innerHeight-r.top+8),Math.max(8,window.innerHeight-130));
      t.style.right=rechts+'px';t.style.bottom=unten+'px';
    }
    document.body.appendChild(t);
    setTimeout(()=>{const el=$('uchatToast');if(el===t)el.remove()},8000);
    updateBadges();
  }
  function hideToast(){const t=$('uchatToast');if(t)t.remove()}

  /* ---------- Eingehende WS-Ereignisse (Delegation aus handleMessage) ---------- */
  function onWs(msg){
    if(!ME)return;
    if(msg.type==='chat-message'&&msg.message){
      const convId=msg.conversationId;
      if(!convs.some(c=>c.id===convId)){loadConvs().then(()=>{appendIncoming(convId,msg.message,false,true)});return}
      appendIncoming(convId,msg.message,msg.message.kind==='user'&&msg.message.senderUserId===ME.id);
    }else if(msg.type==='chat-presence'){
      (msg.users||[]).forEach(pu=>{const u=userById(pu.id);if(u)u.status=pu.status;else users.push(pu);
        /* Der Server mischt Live-Verbindung und manuellen Status bereits - fuer die eigene
           Anzeige gilt seine Aussage unveraendert (sonst bleibt ein Init-'offline' haengen). */
        if(pu.id===ME.id)myStatus=pu.status});
      renderContacts();renderConvoHead();renderConvList();renderMe();
    }else if(msg.type==='chat-read'){
      const c=convs.find(x=>x.id===msg.conversationId);
      if(c){const p=c.participants.find(x=>x.id===msg.userId);if(p)p.lastReadAt=msg.lastReadAt;
        if(msg.userId===ME.id){c.unread=0;renderConvList()}
        if(msg.conversationId===activeConvId)renderLog()}
    }
  }

  /* ---------- Start ---------- */
  function init(detail){
    /* Demo-Modus (30.08.2026): Der Nutzerchat ist DAS Mehrbenutzer-Erlebnis der Vorfuehrung -
       er laeuft echt ueber den Server (eigener Demo-Kreis, serverseitig getrennt). */
    if(built||!detail||(detail.mode!=='online'&&!window.__demoModus))return;
    /* __recoveryState ist beim normalen Online-Login ein Statusobjekt mit active:false -
       nur ein AKTIVER Recovery-Modus (ohne WebSocket-Dienst) soll den Chat verhindern. */
    if(window.__adSnapshotId||(window.__recoveryState&&window.__recoveryState.active))return;
    ME=window.__currentUser||detail.user;
    if(!ME||!ME.id)return;
    buildDock();
    window.__userChat={onWs,refresh,open:openPanel,close:closePanel,getState};
    publishState();
    refresh();
  }
  window.addEventListener('appLoginReady',ev=>{try{init(ev.detail||{})}catch(_e){}});
  if(window.__appMode==='online'&&window.__currentUser){try{init({mode:'online',user:window.__currentUser})}catch(_e){}}
})();
