
/* Version 1.56.3 – echte Fall-Snapshots ohne automatische Weiterspeicherung und ohne Zugangsdaten */
(function(){
  'use strict';
  if(window.__snapshotBackupRepairV1563)return;
  window.__snapshotBackupRepairV1563=true;

  const SNAPSHOT_HASH_KEY_V1563=(typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02')+':last-json-backup-hash';
  const GLOBAL_UI_KEYS_V1563=['aiDirect','exportGlobal'];

  function deepCloneV1563(value,fallback=null){
    try{return JSON.parse(JSON.stringify(value))}catch(_e){return fallback}
  }

  function removeCredentialsV1563(target){
    if(!target||typeof target!=='object')return target;
    if(target.ui&&typeof target.ui==='object'){
      /* Diese Konfigurationen gehören zur HTML-/Browser-Installation, nicht zum Fall. */
      delete target.ui.aiDirect;
      delete target.ui.exportGlobal;
    }
    delete target.backupMeta;
    return target;
  }

  function compactLocalDokuAttachmentsV159(target){
    if(!target||window.__appMode==='online'||window.__adSnapshotId)return target;
    function kind(p){
      const mt=String(p&&p.mimeType||'').toLowerCase(),fn=String(p&&p.filename||'').toLowerCase();
      return /^image\//.test(mt)||/\.(jpe?g|png|webp|gif|heic)$/i.test(fn)?'image':'other';
    }
    function compactCaseData(caseData){
      (Array.isArray(caseData&&caseData.documentationEntries)?caseData.documentationEntries:[]).forEach(e=>{
        e.photos=(Array.isArray(e.photos)?e.photos:[]).filter(p=>kind(p)==='image').map(p=>{
          const q=deepCloneV1563(p,{});
          if(q.previewDataUrl)q.dataUrl=q.previewDataUrl;
          q.kind='image';
          return q;
        });
      });
    }
    compactCaseData(target.caseData||{});
    (Array.isArray(target.caseRegistry)?target.caseRegistry:[]).forEach(entry=>compactCaseData(entry&&entry.state&&entry.state.caseData||{}));
    return target;
  }

  function createCaseSnapshotV1563(){
    const snapshot=compactLocalDokuAttachmentsV159(removeCredentialsV1563(deepCloneV1563(state,{})));
    /* Sicherungs-Audit 30.08.2026: rechtlicherBetreuer/vertretung sind Personen-IDs des
       HIESIGEN Registers. Reist die Fall-JSON in eine andere Installation (Fallabgabe,
       Neuaufbau), waere die ID dort unaufloesbar und der Name unwiederbringlich. Der
       Klarname reist deshalb als Begleitfeld mit - die ID bleibt der Datenwert. */
    try{
      const cd=snapshot.caseData||{};
      for(const feld of ['rechtlicherBetreuer','vertretung']){
        const name=cd[feld]&&window.__personAnzeigename?window.__personAnzeigename(cd[feld]):'';
        if(name&&name!==cd[feld])cd[feld+'Name']=name;
      }
    }catch(_e){}
    const now=new Date().toISOString();
    snapshot.exportedAt=now;
    snapshot.snapshotMeta={
      type:'case-snapshot',
      schemaVersion:1,
      createdAt:now,
      appVersion:'1.57.9',
      internalAppVersion:typeof APP_VERSION==='string'?APP_VERSION:'',
      excluded:['ui.aiDirect','ui.exportGlobal']
    };
    return snapshot;
  }

  function captureInstallationSettingsV1563(){
    const ui=state?.ui||{},saved={};
    for(const key of GLOBAL_UI_KEYS_V1563){
      if(Object.prototype.hasOwnProperty.call(ui,key))saved[key]=deepCloneV1563(ui[key],ui[key]);
    }
    return saved;
  }

  function restoreInstallationSettingsV1563(saved){
    state.ui=state.ui||{};
    for(const key of GLOBAL_UI_KEYS_V1563){
      if(Object.prototype.hasOwnProperty.call(saved,key))state.ui[key]=saved[key];
      else delete state.ui[key];
    }
  }

  function stableHashV1563(){
    let text='';
    try{text=JSON.stringify(state,(key,value)=>key==='updatedAt'||key==='ui'?undefined:value)}catch(_e){return ''}
    let hash=2166136261;
    for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619)}
    return (hash>>>0).toString(16)+'-'+text.length;
  }

  function updateSnapshotButtonV1563(stateName){
    document.querySelectorAll('.sidebar-bottom button').forEach(button=>{
      const label=button.textContent.replace(/[✓!•]/g,'').trim();
      if(!label.startsWith('Datensicherung (JSON)'))return;
      button.classList.remove('sync-status-red','sync-status-green','sync-status-neutral');
      button.classList.add('sync-status-'+stateName);
      const mark=stateName==='green'?'✓':stateName==='red'?'!':'•';
      button.innerHTML=`<span>Datensicherung (JSON)</span><span class="sync-mark">${mark}</span>`;
      button.title='Speichert einmalig einen Fall-Snapshot. Die Datei wird danach nicht automatisch weiter verändert.';
    });
  }

  function markCurrentStateAsSnapshottedV1563(){
    try{localStorage.setItem(SNAPSHOT_HASH_KEY_V1563,stableHashV1563())}catch(_e){}
    updateSnapshotButtonV1563('green');
  }

  async function saveCaseSnapshotV1563(){
    const suggested=`${projectBaseName()}.json`;
    const text=JSON.stringify(createCaseSnapshotV1563(),null,2);

    /* Der Dateihandle wird nur für diesen einen Schreibvorgang benutzt und niemals gespeichert. */
    if('showSaveFilePicker' in window){
      try{
        const handle=await window.showSaveFilePicker({
          suggestedName:suggested,
          types:[{description:'Fall-Snapshot als JSON',accept:{'application/json':['.json']}}]
        });
        const writable=await handle.createWritable();
        await writable.write(text);
        await writable.close();
        markCurrentStateAsSnapshottedV1563();
        toast(`Fall-Snapshot gespeichert: ${handle.name}`);
        return true;
      }catch(error){
        if(error?.name==='AbortError')return false;
        console.warn('Der direkte Speicherpfad konnte nicht verwendet werden.',error);
      }
    }

    downloadText(suggested,text,'application/json');
    markCurrentStateAsSnapshottedV1563();
    toast('Fall-Snapshot als JSON gespeichert. Die Datei wird nicht automatisch weitergeschrieben.');
    return true;
  }

  async function importCaseSnapshotV1563(file){
    if(!file)return false;
    const installationSettings=captureInstallationSettingsV1563();
    const previousState=deepCloneV1563(state,{});
    const previousArchive=typeof parsedMasterArchive!=='undefined'?parsedMasterArchive:null;
    const previousReport=typeof currentReport!=='undefined'?currentReport:'initial';
    try{
      const parsed=JSON.parse(await file.text());
      if(!parsed||typeof parsed!=='object'||!parsed.caseData||!parsed.reports)throw new Error('Keine gültige Fall-Datensicherung.');

      const incoming=removeCredentialsV1563(deepCloneV1563(parsed,{}));
      /* Export-Metadaten gehören nicht zum laufenden Zustand. */
      delete incoming.exportedAt;
      delete incoming.snapshotMeta;
      delete incoming.backupMeta;

      /* Wenn bereits derselbe Fall geladen ist (typischerweise über die Stammdaten-Excel),
         darf das Backup die Stammdaten und die Excel-Anbindung (state.files, parsedMasterArchive)
         nicht überschreiben. Stattdessen werden nur Archivversionen und Versandprotokoll aus dem
         Backup übernommen. Das löst den Konflikt, dass Excel-Import und JSON-Backup sich bisher
         je nach Reihenfolge gegenseitig überschrieben haben. */
      const samePersonAlreadyLoaded=!!(caseHasData()&&caseIdentityFromData()&&caseIdentityFromData(incoming.caseData)&&caseIdentityFromData()===caseIdentityFromData(incoming.caseData));
      if(samePersonAlreadyLoaded){
        state.archives=Array.isArray(state.archives)?state.archives:[];
        const existingArchiveIds=new Set(state.archives.map(a=>a?.id));
        (Array.isArray(incoming.archives)?incoming.archives:[]).forEach(a=>{if(a&&!existingArchiveIds.has(a.id))state.archives.push(a)});
        state.ui=state.ui||{};
        state.ui.exportHistory=Array.isArray(state.ui.exportHistory)?state.ui.exportHistory:[];
        const existingHistoryIds=new Set(state.ui.exportHistory.map(h=>h?.id));
        (Array.isArray(incoming.ui?.exportHistory)?incoming.ui.exportHistory:[]).forEach(h=>{if(h&&!existingHistoryIds.has(h.id))state.ui.exportHistory.push(h)});
        // Nutzerwunsch Runde 17: Falldokumentation (Betreuungsverlauf) beim Zusammenführen
        // ebenfalls übernehmen, nicht nur Archiv/Versandprotokoll - vorher ging der komplette
        // Dokumentationsverlauf eines eingelesenen Backups hier stillschweigend verloren, sobald
        // derselbe Fall bereits (z.B. über die Excel-Anbindung) geöffnet war. Einträge aus dem
        // Online-Modus tragen eine stabile Server-id (Dedup darüber); rein lokal angelegte
        // Einträge haben keine id (siehe saveDokuEntry) - dafür zusätzlich per Inhaltsvergleich
        // dedupliziert, damit ein wiederholtes Einlesen desselben Backups keine Duplikate erzeugt.
        state.caseData.documentationEntries=Array.isArray(state.caseData.documentationEntries)?state.caseData.documentationEntries:[];
        const existingDokuIds=new Set(state.caseData.documentationEntries.filter(x=>x?.id).map(x=>x.id));
        const existingDokuSignatures=new Set(state.caseData.documentationEntries.map(x=>JSON.stringify(x)));
        (Array.isArray(incoming.caseData?.documentationEntries)?incoming.caseData.documentationEntries:[]).forEach(x=>{
          if(!x)return;
          if(x.id&&existingDokuIds.has(x.id))return;
          if(existingDokuSignatures.has(JSON.stringify(x)))return;
          state.caseData.documentationEntries.push(x);
        });
        normalizeState();
        ensureState();
        state.ui.caseLoaded=!!(fullName()||state.caseData?.care?.fileNumber);
        saveState();
        try{renderCaseReview()}catch(error){console.warn('Stammdatenansicht konnte nach dem Backup-Abgleich nicht aktualisiert werden.',error)}
        try{buildStartNav()}catch(_e){}
        try{updateCaseHeader()}catch(_e){}
        markCurrentStateAsSnapshottedV1563();
        setImportStatus(`Dokumentation, Archiv, und Versandprotokoll aus „${file.name}“ übernommen. Die aktuell geladenen Stammdaten aus der Excel-Anbindung bleiben erhalten.`,'ok');
        toast('Dokumentation, Archiv und Versandprotokoll aus dem Backup übernommen.');
        return true;
      }

      state=incoming;
      normalizeState();
      ensureState();
      restoreInstallationSettingsV1563(installationSettings);
      state.ui=state.ui||{};
      state.ui.caseLoaded=!!(fullName()||state.caseData?.care?.fileNumber);
      try{parsedMasterArchive=null}catch(_e){}
      if(typeof currentReport!=='undefined'&&!state.reports?.[currentReport])currentReport='initial';

      saveState();
      try{renderCaseReview()}catch(error){console.warn('Stammdatenansicht konnte nach dem Snapshot-Import nicht aktualisiert werden.',error)}
      try{buildStartNav()}catch(_e){}
      try{updateCaseHeader()}catch(_e){}
      try{window.phase5UpdateAddressButtons?.()}catch(_e){}
      try{updateAIMenuUI?.()}catch(_e){}
      try{
        const workspace=document.getElementById('workspace');
        if(workspace&&!workspace.classList.contains('hidden')&&typeof renderReport==='function')renderReport();
      }catch(_e){}

      markCurrentStateAsSnapshottedV1563();
      setImportStatus(`Fall-Snapshot „${file.name}“ vollständig geladen. Zugangsdaten und API-Schlüssel der aktuellen HTML-Datei wurden beibehalten.`,'ok');
      toast('Fall-Snapshot geladen. Der vorherige Fall wurde vollständig ersetzt.');
      return true;
    }catch(error){
      state=previousState;
      try{parsedMasterArchive=previousArchive}catch(_e){}
      try{currentReport=previousReport}catch(_e){}
      normalizeState();
      ensureState();
      try{saveState()}catch(_e){}
      try{renderCaseReview()}catch(_e){}
      try{buildStartNav()}catch(_e){}
      try{updateCaseHeader()}catch(_e){}
      setImportStatus('Fall-Snapshot konnte nicht geladen werden: '+(error?.message||error),'bad');
      return false;
    }finally{
      ['projectFileStart','projectFile'].forEach(id=>{const input=document.getElementById(id);if(input)input.value=''});
    }
  }

  async function clearLegacyBackupHandleV1563(){
    try{
      if(!('indexedDB' in window)||typeof openBackupDB!=='function')return;
      const db=await openBackupDB();
      if(!db)return;
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(BACKUP_STORE,'readwrite');
        tx.objectStore(BACKUP_STORE).delete(BACKUP_KEY);
        tx.oncomplete=resolve;
        tx.onerror=()=>reject(tx.error);
      });
      db.close();
    }catch(error){console.warn('Der frühere automatische Backup-Dateihandle konnte nicht entfernt werden.',error)}
  }

  /* Die frühere automatische Backup-Verbindung vollständig stilllegen. */
  try{
    const oldInitializer=initializeBackupSystem;
    document.removeEventListener('DOMContentLoaded',oldInitializer,false);
  }catch(_e){}
  try{clearTimeout(backupTimer)}catch(_e){}
  try{backupTimer=null;backupFileHandle=null;backupDirty=false;backupWriting=false;backupInitialized=false}catch(_e){}
  try{scheduleAutomaticBackup=function(){backupDirty=false}}catch(_e){}
  try{writeBackupToHandle=async function(){backupDirty=false;return false}}catch(_e){}
  try{initializeBackupSystem=async function(){backupFileHandle=null;backupDirty=false;backupInitialized=false}}catch(_e){}
  try{storeBackupHandle=async function(){return undefined}}catch(_e){}
  try{loadBackupHandle=async function(){return null}}catch(_e){}
  clearLegacyBackupHandleV1563();

  window.createCaseSnapshotV1563=createCaseSnapshotV1563;
  window.exportProject=saveCaseSnapshotV1563;
  window.importProject=importCaseSnapshotV1563;
  try{exportProject=window.exportProject}catch(_e){}
  try{importProject=window.importProject}catch(_e){}
  try{chooseAndSaveBackup=window.exportProject}catch(_e){}

  function installSnapshotHintsV1563(){
    document.querySelectorAll('button').forEach(button=>{
      const text=button.textContent.trim();
      if(text.includes('Datensicherung (JSON)'))button.title='Einmaliger Fall-Snapshot ohne API-Schlüssel sowie Simple-Fax-/eBO-Zugangsdaten. Keine automatische Weiterspeicherung.';
      if(text.includes('Datensicherung öffnen (JSON)')||text==='Datensicherung öffnen'||text==='Datensicherung')button.title='Ersetzt den aktuellen Fall vollständig durch den ausgewählten Snapshot. Zugangsdaten der HTML-Datei bleiben erhalten.';
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installSnapshotHintsV1563,{once:true});
  else installSnapshotHintsV1563();

  document.title=document.title.replace(/v1\.56(?:\.2)?\b/,'v1.56.3');
  console.info('Version 1.56.3: JSON-Datensicherung arbeitet als einmaliger Fall-Snapshot ohne Zugangsdaten.');
})();
