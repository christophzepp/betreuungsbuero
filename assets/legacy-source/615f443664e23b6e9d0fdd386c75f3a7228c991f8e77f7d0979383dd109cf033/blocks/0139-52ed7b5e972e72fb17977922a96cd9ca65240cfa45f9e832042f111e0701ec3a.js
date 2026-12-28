
(function(){
    window.addTaskArea=function(){
    const care=state.caseData.care;care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];
    care.taskAreaDetails.push({name:'\u200B',consentReservation:false,_draft:true,_draftId:'draft_'+Date.now()+'_'+Math.random().toString(36).slice(2)});
    renderCaseReview();saveState();
    /* Kein automatischer Fokus mehr (Nutzerwunsch): nur noch ins Sichtfeld scrollen, ohne das
       letzte Feld zu markieren/fokussieren - das war beim mehrfachen Hinzuf\u00FCgen st\u00F6rend. */
    requestAnimationFrame(()=>requestAnimationFrame(()=>{const inputs=[...document.querySelectorAll('.task-area-row input[type="text"]')].filter(x=>x.offsetParent!==null);const t=inputs[inputs.length-1];if(t){t.value='';t.scrollIntoView({block:'center',behavior:'smooth'})}}));
  };
  const oldUpdate=window.updateTaskArea;
  window.updateTaskArea=function(i,p,v){return oldUpdate(i,p,p==='name'?String(v||'').replace(/\u200B/g,''):v)};

  function archiveOptions(){return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${esc(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`}
  function attachmentManager(){const list=state.ui?.documentAttachments?.[currentReport]||[];return `<div class="export-attachment-manager" id="exportAttachmentManager"><h4>Anlagen</h4><div class="export-attachment-toolbar"><label class="btn light" style="display:inline-flex;align-items:center">Externe Dateien auswählen<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv" multiple hidden onchange="addDocumentAttachments(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button><select id="documentArchiveAttachmentSelect">${archiveOptions()}</select><button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Archivfassung hinzufügen</button><button type="button" class="btn light" onclick="window.__attachCaseFoto()">Passfoto beifügen</button></div>${list.length?`<div class="export-attachment-list">${list.map(m=>`<span class="export-attachment-chip">${esc(m.name||'Anlage')} <button type="button" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></span>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}</div>`}
  function simplifyExport(){
    const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');if(!body||!/^Export:/i.test(title?.textContent||''))return;

    /* Exakt einen Anlagenmanager zulassen. Der MutationObserver darf sich nicht
       durch seine eigene Einfügung immer wieder selbst auslösen. */
    const managers=[...body.querySelectorAll('#exportAttachmentManager,.export-attachment-manager')];
    if(managers.length>1)managers.slice(1).forEach(n=>n.remove());
    if(!managers.length){
      const summary=body.querySelector('.export-summary');
      if(summary)summary.insertAdjacentHTML('afterend',attachmentManager());
    }

    body.querySelectorAll('.bulk-export-note').forEach(n=>n.textContent='Wähle einen oder mehrere Empfänger. Bei einem Empfänger wird eine einzelne Ausgabe erzeugt; bei mehreren Empfängern gilt die gewählte Sammelstrategie.');
    const cancel=[...body.querySelectorAll('button')].find(b=>(b.textContent||'').trim()==='Abbrechen');cancel?.remove();
  }
  const oldRender=window.renderExportDialog;
  window.renderExportDialog=function(){const r=oldRender.apply(this,arguments);setTimeout(simplifyExport,0);return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}
  for(const name of ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment']){const old=window[name];if(typeof old==='function')window[name]=async function(){const r=await old.apply(this,arguments);if(!document.getElementById('modal')?.classList.contains('hidden'))renderExportDialog();return r}}
  const oldOpen=window.openExportDialog;
  window.openExportDialog=function(){const eo=getExportOptions(currentReport);eo.recipientType='export';state.ui.exportOptions[currentReport]=eo;return oldOpen.apply(this,arguments)};
  try{openExportDialog=window.openExportDialog}catch(_e){}
  /* V1.57.23: kein permanenter Beobachter – Exportdialog wird nur beim Öffnen/Neuzeichnen aktualisiert. */
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.17');
  console.info('Version 1.57.17: rekursiv erzeugte Anlagenfelder im Exportdialog verhindert.');
})();
