
(function(){
  let specialRecipient='';
  const accept='.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv';
  function archiveOptions(){return `<option value="">Archivierte Fassung auswählen …</option>${(state.archives||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(REPORTS.find(r=>r.id===a.reportId)?.title||'Dokument')} · ${esc(fmtDEDate(a.archivedAt||''))}</option>`).join('')}`}
  function attachmentType(m){return m.archiveId?'Archivfassung':m.kind==='image'?'Bild':m.kind==='pdf'?'PDF':'Datei'}
  function attachmentManager(){
    const list=state.ui?.documentAttachments?.[currentReport]||[];
    return `<div class="export-attachment-manager" id="exportAttachmentManager"><h4>Anlagen</h4><div class="export-attachment-source-grid"><div class="export-attachment-source-row"><span class="source-label">Externe Dateien</span><label class="btn light">Dateien auswählen<input type="file" accept="${accept}" multiple hidden onchange="addDocumentAttachments(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button><span></span></div><div class="export-attachment-source-row"><span class="source-label">Archivierte Dokumentfassung</span><select id="documentArchiveAttachmentSelect">${archiveOptions()}</select><button type="button" class="btn light" onclick="addArchiveDocumentAttachment()">Hinzufügen</button></div><div class="export-attachment-source-row"><span class="source-label">Passfoto der betreuten Person</span><button type="button" class="btn light" onclick="window.__attachCaseFoto()">Passfoto beifügen</button><span></span></div></div>${list.length?`<div class="export-attachment-order-list">${list.map((m,i)=>`<div class="export-attachment-order-item"><div class="meta"><strong>${esc(m.name||'Anlage')}</strong><small>${i+1}. Anlage · ${esc(attachmentType(m))}</small></div><div class="export-attachment-order-actions"><button type="button" title="Nach oben" ${i===0?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',-1)">↑</button><button type="button" title="Nach unten" ${i===list.length-1?'disabled':''} onclick="moveExportAttachment('${escAttr(m.id)}',1)">↓</button><button type="button" class="danger" title="Entfernen" onclick="removeDocumentAttachment('${escAttr(m.id)}')">×</button></div></div>`).join('')}</div>`:'<div class="export-attachment-empty">Noch keine Anlagen ausgewählt.</div>'}</div>`;
  }
  window.moveExportAttachment=function(id,dir){
    state.ui=state.ui||{};state.ui.documentAttachments=state.ui.documentAttachments||{};
    const list=state.ui.documentAttachments[currentReport]||[],i=list.findIndex(x=>x.id===id),j=i+Number(dir||0);
    if(i<0||j<0||j>=list.length)return;[list[i],list[j]]=[list[j],list[i]];saveState();renderExportDialog();
  };
  function specialsHTML(){
    return `<div class="export-recipient-specials"><div class="special-title">Alternative Empfängerauswahl</div><label class="${specialRecipient==='court'?'active':''}"><input type="radio" name="specialExportRecipient" value="court" ${specialRecipient==='court'?'checked':''} onchange="selectSpecialExportRecipient('court')">Betreuungsgericht (Stammdaten)</label><label class="${specialRecipient==='blank'?'active':''}"><input type="radio" name="specialExportRecipient" value="blank" ${specialRecipient==='blank'?'checked':''} onchange="selectSpecialExportRecipient('blank')">Kein Empfänger (leeres Adressfeld)</label><label class="${!specialRecipient?'active':''}"><input type="radio" name="specialExportRecipient" value="" ${!specialRecipient?'checked':''} onchange="selectSpecialExportRecipient('')">Adressbuch verwenden</label></div>`;
  }
  window.selectSpecialExportRecipient=function(mode){
    specialRecipient=mode||'';
    if(specialRecipient&&typeof window.bulkExportClear==='function')window.bulkExportClear();
    renderExportDialog();
  };
  function improveDialog(){
    const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');if(!body||!/^Export:/i.test(title?.textContent||''))return;
    const managers=[...body.querySelectorAll('#exportAttachmentManager,.export-attachment-manager')];managers.slice(1).forEach(n=>n.remove());
    if(!managers.length){const summary=body.querySelector('.export-summary');if(summary)summary.insertAdjacentHTML('afterend',attachmentManager())}
    else managers[0].outerHTML=attachmentManager();
    const panel=body.querySelector('.bulk-export-panel');if(panel&&!panel.querySelector('.export-recipient-specials'))panel.insertAdjacentHTML('afterbegin',specialsHTML());
    body.querySelectorAll('.bulk-recipient-item input[type="checkbox"]').forEach(cb=>cb.addEventListener('change',()=>{if(cb.checked&&specialRecipient){specialRecipient='';const s=body.querySelector('.export-recipient-specials');if(s)s.outerHTML=specialsHTML()}}));
  }
  async function directSpecialExport(){
    const eo=getExportOptions(currentReport),d=REPORTS.find(x=>x.id===currentReport),ridD176=currentReport,modeD176=activeExportMode;/* v176: wie in runSelectedExport - Bericht und Ausgabeart einfangen, damit der 500 ms spaeter geoeffnete Versanddialog dasselbe Dokument beschreibt, das gebaut wurde. */
    if(specialRecipient==='court'){
      eo.recipientType='court';eo.recipientContactKey='';eo.recipientEmail='';eo.recipientFax='';
    }else{
      eo.recipientType='manual';eo.recipientContactKey='';eo.recipientEmail='';eo.recipientFax='';eo.manualRecipient={institution:'',person:'',street:'',postal:'',city:'',email:'',fax:'',reference:''};
    }
    state.ui.exportOptions[currentReport]=eo;saveState();closeModal();
    try{
      const result=await makePdfForCurrent(modeD176),filename=`${withSignatureSuffix(exportBaseName(ridD176),exportModeHasOwnSignature(ridD176,modeD176,result.cfg))}.pdf`;
      downloadPdfBytes(result.bytes,filename);
      /* V1.59.4 - frueher entstanden hier ZWEI Eintraege: einer sofort (mit Ergebnis) und
         500 ms spaeter ein zweiter durch showPostExportDialog, das OHNE Ergebnis gerufen
         wurde. Geblieben ist der spaetere - an ihm haengt der Dialog (phase4CurrentHistoryId),
         und damit auch "Als versendet markieren", die Mail-Anbindung und die Betreuungs-
         verlauf-Vorschau. Er bekommt jetzt das Ergebnis mit und traegt dadurch Dateiname,
         Seitenzahl, Bestandteile und Betreff, die ihm bisher fehlten. */
      try{result.cfg=result.cfg||{};result.cfg.filename=filename.replace(/\.pdf$/i,'');}catch(_e){}
      setTimeout(()=>showPostExportDialog(eo,d,result),500);
    }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e))}
  }
  const priorRun=window.runSelectedExport;
  window.runSelectedExport=async function(){if(specialRecipient)return directSpecialExport();return priorRun.apply(this,arguments)};
  try{runSelectedExport=window.runSelectedExport}catch(_e){}
  const priorRender=window.renderExportDialog;
  window.renderExportDialog=function(){const r=priorRender.apply(this,arguments);setTimeout(improveDialog,0);return r};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}
  for(const name of ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment']){
    const old=window[name];if(typeof old==='function')window[name]=async function(){const r=await old.apply(this,arguments);if(!document.getElementById('modal')?.classList.contains('hidden'))renderExportDialog();return r};
  }
  const priorOpen=window.openExportDialog;window.openExportDialog=function(){specialRecipient='';return priorOpen.apply(this,arguments)};try{openExportDialog=window.openExportDialog}catch(_e){}
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.18');
  console.info('Version 1.57.18: Anlagen sortierbar und Sonderempfänger wiederhergestellt.');
})();
