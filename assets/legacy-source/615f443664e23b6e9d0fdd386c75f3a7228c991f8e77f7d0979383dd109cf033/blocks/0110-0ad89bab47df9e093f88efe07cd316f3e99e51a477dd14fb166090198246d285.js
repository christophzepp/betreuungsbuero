
/* Version 1.48 – Archivnamen, Uhrzeit, Notizen und lokaler Notizvorschlag */
(()=>{
  if(window.__archiveEnhancementsV148)return;
  window.__archiveEnhancementsV148=true;

  function reportName(id){return (window.REPORTS||REPORTS||[]).find(r=>r.id===id)?.title||id||'Dokument'}
  function archiveStamp(value){
    const d=new Date(value||Date.now());
    if(Number.isNaN(d.getTime()))return 'Zeitpunkt unbekannt';
    return d.toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  }
  // Nutzerwunsch-Format des Standard-Archivnamens: "YYMMDD HHMM Empfänger Kurzbetreff Dokumentenname".
  function archiveStampFile(value){
    const d=new Date(value||Date.now());
    if(Number.isNaN(d.getTime()))return '';
    const p=n=>String(n).padStart(2,'0');
    return `${String(d.getFullYear()).slice(2)}${p(d.getMonth()+1)}${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}`;
  }
  function archiveRecipientName(a){
    // Empfaenger: aktuell gewaehlter Export-Empfaenger des Berichts, sonst Betreuungsgericht.
    try{
      const eo=state.ui&&state.ui.exportOptions&&state.ui.exportOptions[a&&a.reportId];
      if(eo){
        if(eo.recipientType==='manual'&&eo.manualRecipient)return String(eo.manualRecipient.institution||eo.manualRecipient.person||'').trim();
        if(eo.recipientType==='contact'&&eo.recipientContactKey&&typeof findContact==='function'){const c=findContact(eo.recipientContactKey);if(c)return String(c.institution||[c.firstName,c.lastName].filter(Boolean).join(' ')).trim();}
      }
    }catch(_e){}
    return String(state.caseData&&state.caseData.care&&state.caseData.care.courtName||'').trim();
  }
  function archiveShortSubject(a){
    // Kurzbetreff (max. 3 Woerter) aus der Betreffzeile des Schreibens.
    const f=(a&&a.data&&a.data.fields)||{};
    const s=String((f.free_reference&&f.free_reference.value)||(f.free_subject&&f.free_subject.value)||'').replace(/\s+/g,' ').trim();
    return s?s.split(' ').slice(0,3).join(' '):'';
  }
  function defaultArchiveName(a){
    const parts=[archiveStampFile(a&&a.archivedAt),archiveRecipientName(a),archiveShortSubject(a),reportName(a&&a.reportId)];
    return parts.filter(Boolean).join(' ').replace(/\s+/g,' ').trim()||reportName(a&&a.reportId);
  }
  function archiveName(a){return String(a?.customName||a?.displayName||'').trim()||defaultArchiveName(a)}
  function ensureArchiveMetadata(list){
    let changed=false;
    for(const a of (list||state.archives||[])){
      if(!String(a.customName||'').trim()){a.customName=defaultArchiveName(a);changed=true}
      if(typeof a.notes!=='string'){a.notes='';changed=true}
      // Notiz automatisch mit dem lokalen Regelvorschlag vorbelegen, solange sie leer ist UND der
      // Nutzer sie noch nicht selbst gepflegt hat (notesAutoFilled===false). Ersetzt den frueher
      // noetigen Knopfdruck auf „Lokaler Vorschlag" – der Vorschlag steht sofort im Feld.
      if(!a.notes.trim()&&a.notesAutoFilled!==false){const s=localArchiveSuggestion(a);if(s){a.notes=s;a.notesAutoFilled=true;changed=true}}
    }
    if(changed&&typeof saveState==='function')saveState();
    return changed;
  }
  ensureArchiveMetadata();
  // Fuer die spaetere (v152-)Archivansicht erreichbar machen, damit der Notiz-Autovorschlag auch
  // beim Rendern greift (die aktive renderArchiveView liegt in einem eigenen Skriptblock).
  window.__ensureArchiveMetadata=ensureArchiveMetadata;

  window.archiveDisplayName=archiveName;
  try{archiveDisplayName=window.archiveDisplayName}catch(_e){}

  function updateAttachmentNames(a){
    const sets=state.ui?.documentAttachments||{};
    for(const list of Object.values(sets))for(const m of (Array.isArray(list)?list:[])){
      if(m?.source==='archive'&&String(m.archiveId)===String(a.id))m.name=archiveName(a);
    }
  }
  function valueText(v){
    if(v===null||v===undefined||v==='')return '';
    if(Array.isArray(v))return v.map(x=>valueText(x)).filter(Boolean).slice(0,4).join(', ');
    if(typeof v==='object'){
      const vals=Object.values(v).map(x=>valueText(x)).filter(Boolean);
      return vals.slice(0,4).join(', ');
    }
    return String(v).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  }
  function localArchiveSuggestion(a){
    const chunks=[];
    const person=typeof fullName==='function'?fullName():[state.caseData?.person?.firstName,state.caseData?.person?.lastName].filter(Boolean).join(' ');
    chunks.push(`${reportName(a.reportId)}${person?' für '+person:''}.`);
    const period=[a.periodFrom,a.periodTo].filter(Boolean).join(' bis ');
    if(period)chunks.push(`Zeitraum: ${period}.`);
    let defs=[];
    try{defs=typeof allSchemaFields==='function'?(allSchemaFields(a.reportId)||[]):[]}catch(_e){}
    const entries=[];
    for(const f of defs){
      if(entries.length>=5)break;
      if(/unterschrift|stichpunkte|zusatzinformationen|ort\b|datum\b/i.test(String(f.label||'')))continue;
      const raw=a.data?.fields?.[f.id]?.value;
      const value=valueText(raw);
      if(!value||value==='---'||value.length<2)continue;
      entries.push(`${f.label}: ${value.slice(0,120)}${value.length>120?'…':''}`);
    }
    if(entries.length)chunks.push(`Wesentliche Inhalte: ${entries.join('; ')}.`);
    else chunks.push('Archivfassung des zum genannten Zeitpunkt gespeicherten Bearbeitungsstands.');
    return chunks.join(' ').slice(0,750);
  }

  window.saveArchiveDetailsV148=function(id,reportId){
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a)return;
    const name=document.getElementById(`archiveNameV148-${id}`)?.value?.trim();
    const notes=document.getElementById(`archiveNotesV148-${id}`)?.value||'';
    a.customName=name||defaultArchiveName(a);
    a.notes=notes.trim();
    a.notesAutoFilled=false; // Nutzer hat die Notiz gepflegt -> kein automatisches Ueberschreiben mehr
    a.archiveMetaUpdatedAt=new Date().toISOString();
    updateAttachmentNames(a);
    if(typeof phase3Components!=='undefined'&&Array.isArray(phase3Components))for(const c of phase3Components){if(String(c?.archiveId)===String(a.id)){c.label=archiveName(a);c.meta=`Archivstand vom ${archiveStamp(a.archivedAt)}${a.notes?' · '+a.notes.slice(0,80):''}`}}
    saveState();
    window.renderArchiveView(reportId||a.reportId);
    patchArchiveSelectors();
    toast('Archivname und Notizen wurden gespeichert.');
  };
  window.suggestArchiveNoteV148=function(id){
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a)return;
    const field=document.getElementById(`archiveNotesV148-${id}`);if(!field)return;
    const suggestion=localArchiveSuggestion(a);
    field.value=field.value.trim()?`${field.value.trim()}\n\n${suggestion}`:suggestion;
    field.focus();
    toast('Ein lokaler Notizvorschlag wurde eingefügt. Bitte prüfen und anschließend speichern.');
  };

  window.renderArchiveView=function(reportId){
    ensureArchiveMetadata();
    const body=document.getElementById('archiveViewBody');if(!body)return;
    const list=typeof archivesForReport==='function'?archivesForReport(reportId):(state.archives||[]).filter(a=>a.reportId===reportId).sort((a,b)=>new Date(b.archivedAt||0)-new Date(a.archivedAt||0));
    const fav=typeof favoriteArchiveId==='function'?favoriteArchiveId(reportId):'';
    if(!list.length){body.innerHTML='<div class="archive-empty">Für dieses Dokument sind noch keine archivierten Fassungen vorhanden.</div>';return}
    body.innerHTML=`<div class="archive-list archive-list-v148">${list.map(a=>{
      const isFav=a.id===fav;
      return `<div class="archive-item ${isFav?'favorite':''}">
        <button class="archive-star" type="button" title="${isFav?'Bevorzugte Vorlage':'Als bevorzugte Vorlage festlegen'}" onclick="selectFavoriteArchive('${escAttr(reportId)}','${escAttr(a.id)}')">${isFav?'★':'☆'}</button>
        <div class="archive-editor-v148">
          <label for="archiveNameV148-${escAttr(a.id)}">Archivname</label>
          <input class="archive-name-input-v148" id="archiveNameV148-${escAttr(a.id)}" value="${escAttr(archiveName(a))}">
          <div class="archive-meta-v148">Archiviert: ${esc(archiveStamp(a.archivedAt))}${a.sourceFile?` · Datei: ${esc(a.sourceFile)}`:''}${isFav?' · bevorzugte Vorlage':''}</div>
          <label for="archiveNotesV148-${escAttr(a.id)}">Notizen zu dieser Archivfassung</label>
          <textarea class="archive-notes-input-v148" id="archiveNotesV148-${escAttr(a.id)}" placeholder="z. B. Name des Kindes, Laufzeit, Besonderheiten oder kurze Dokumentzusammenfassung">${esc(a.notes||'')}</textarea>
          <div class="archive-suggestion-hint-v148">Der lokale Vorschlag bleibt vollständig im Browser. Die KI-Zusammenfassung überträgt den Inhalt dieser Archivfassung an den in der KI-Direktverbindung ausgewählten Anbieter.</div>
        </div>
        <div class="archive-actions archive-actions-v148">
          <button type="button" class="btn" onclick="saveArchiveDetailsV148('${escAttr(a.id)}','${escAttr(reportId)}')">Speichern</button>
          <button type="button" onclick="suggestArchiveNoteV148('${escAttr(a.id)}')">Lokaler Vorschlag</button>
          <button type="button" id="archiveAiButtonV151-${escAttr(a.id)}" onclick="generateArchiveNoteWithAIV151('${escAttr(a.id)}')">KI-Zusammenfassung</button>
          <button type="button" onclick="applyArchiveById('${escAttr(a.id)}')">Als Vorlage übernehmen</button>
          <button type="button" onclick="downloadArchive('${escAttr(a.id)}')">JSON</button>
          <button type="button" class="danger" onclick="deleteArchive('${escAttr(a.id)}','${escAttr(reportId)}')">Löschen</button>
        </div>
      </div>`;
    }).join('')}</div><div class="archive-note">Der Stern kennzeichnet die bevorzugte Fassung. Archivname und Notizen können für jede Version individuell gepflegt werden.</div>`;
  };
  try{renderArchiveView=window.renderArchiveView}catch(_e){}

  const oldArchiveCurrent=window.archiveCurrent||archiveCurrent;
  window.archiveCurrent=function(){
    const before=new Set((state.archives||[]).map(a=>String(a.id)));
    const result=oldArchiveCurrent.apply(this,arguments);
    const added=(state.archives||[]).find(a=>!before.has(String(a.id)));
    if(added){added.customName=defaultArchiveName(added);ensureArchiveMetadata([added]);saveState();patchArchiveSelectors()}
    return result;
  };
  try{archiveCurrent=window.archiveCurrent}catch(_e){}

  if(typeof window.importPreviousReport==='function'||typeof importPreviousReport==='function'){
    const oldImport=window.importPreviousReport||importPreviousReport;
    window.importPreviousReport=async function(){
      const before=new Set((state.archives||[]).map(a=>String(a.id)));
      const result=await oldImport.apply(this,arguments);
      let changed=false;
      for(const a of (state.archives||[]))if(!before.has(String(a.id))){a.customName=defaultArchiveName(a);a.notes=typeof a.notes==='string'?a.notes:'';changed=true}
      if(changed)saveState();patchArchiveSelectors();return result;
    };
    try{importPreviousReport=window.importPreviousReport}catch(_e){}
  }

  window.phase3ArchiveOptions=function(){
    ensureArchiveMetadata();
    return (state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(archiveName(a))}</option>`).join('');
  };
  try{phase3ArchiveOptions=window.phase3ArchiveOptions}catch(_e){}

  window.phase3AddArchive=function(){
    phase3CaptureConfig();const id=document.getElementById('phase3ArchiveSelect')?.value;if(!id)return;
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a)return;
    const key='archive:'+id;if(phase3Components.some(x=>x.id===key)){toast('Dieses Archivdokument ist bereits enthalten.');return}
    phase3Components.push({id:key,type:'archive',reportId:a.reportId,archiveId:a.id,data:a.data,label:archiveName(a),meta:`Archivstand vom ${archiveStamp(a.archivedAt)}${a.notes?' · '+a.notes.slice(0,90):''}`,enabled:true});renderExportDialog();
  };
  try{phase3AddArchive=window.phase3AddArchive}catch(_e){}

  window.addArchiveDocumentAttachment=function(){
    const id=document.getElementById('documentArchiveAttachmentSelect')?.value;if(!id){toast('Bitte zunächst eine Archivfassung auswählen.');return}
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));if(!a){toast('Die ausgewählte Archivfassung wurde nicht gefunden.');return}
    state.ui=state.ui||{};state.ui.documentAttachments=state.ui.documentAttachments||{};
    const rid=typeof currentReport!=='undefined'?currentReport:'initial';
    const list=state.ui.documentAttachments[rid]=Array.isArray(state.ui.documentAttachments[rid])?state.ui.documentAttachments[rid]:[];
    if(list.some(m=>m.source==='archive'&&String(m.archiveId)===String(id))){toast('Diese Archivfassung ist bereits als Anlage enthalten.');return}
    const uid=crypto.randomUUID?crypto.randomUUID():`att-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    list.push({id:uid,source:'archive',archiveId:a.id,reportId:a.reportId,archivedAt:a.archivedAt,name:archiveName(a),kind:'archive'});
    saveState();
    if(typeof renderReport==='function')renderReport();
    toast('Archivfassung wurde als Anlage hinzugefügt.');
  };
  try{addArchiveDocumentAttachment=window.addArchiveDocumentAttachment}catch(_e){}

  function patchArchiveSelectors(){
    ensureArchiveMetadata();
    const map=new Map((state.archives||[]).map(a=>[String(a.id),archiveName(a)]));
    let changed=0;
    document.querySelectorAll('select option[value]').forEach(o=>{
      const n=map.get(String(o.value));
      if(n&&o.textContent!==n){o.textContent=n;changed++}
    });
    return changed;
  }
  window.patchArchiveSelectorsV148=patchArchiveSelectors;

  // Keine globale DOM-Beobachtung: Eine MutationObserver-Schleife kann die Navigation
  // blockieren, sobald Archivoptionen umbenannt werden. Stattdessen werden die
  // Bezeichnungen nur nach den tatsächlich relevanten Render-Vorgängen aktualisiert.
  const renderReportBeforeArchivePatch=window.renderReport;
  if(typeof renderReportBeforeArchivePatch==='function'){
    window.renderReport=function(){
      const result=renderReportBeforeArchivePatch.apply(this,arguments);
      queueMicrotask(patchArchiveSelectors);
      return result;
    };
    try{renderReport=window.renderReport}catch(_e){}
  }
  const renderExportBeforeArchivePatch=window.renderExportDialog;
  if(typeof renderExportBeforeArchivePatch==='function'){
    window.renderExportDialog=function(){
      const result=renderExportBeforeArchivePatch.apply(this,arguments);
      queueMicrotask(patchArchiveSelectors);
      return result;
    };
    try{renderExportDialog=window.renderExportDialog}catch(_e){}
  }
  document.addEventListener('change',e=>{if(e.target?.id==='archiveReportSelect')setTimeout(patchArchiveSelectors,0)});
  queueMicrotask(patchArchiveSelectors);
  console.info('Version 1.48: Anlagenlayout sowie Archivnamen und Archivnotizen aktiv.');
})();
