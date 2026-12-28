
/* Version 1.39 – sichtbarer Anhangsbereich im Freidokument */
(()=>{
  const FREE_ID='free_document';
  function meta(){
    state.ui=state.ui||{};
    state.ui.freeDocumentAttachments=Array.isArray(state.ui.freeDocumentAttachments)?state.ui.freeDocumentAttachments:[];
    return state.ui.freeDocumentAttachments;
  }
  function sizeLabel(n){
    n=Number(n)||0; const units=['B','KB','MB','GB']; let i=0;
    while(n>=1024&&i<units.length-1){n/=1024;i++}
    return `${n.toFixed(i?1:0)} ${units[i]}`;
  }
  function listMarkup(){
    const files=window.freeDocumentAttachmentFiles;
    const items=meta();
    if(!items.length)return '<div class="free-document-attachment-empty">Noch keine Anhänge ausgewählt.</div>';
    return items.map(item=>{
      const available=files?.has?.(item.id);
      const kindLabel=item.kind==='pdf'?'PDF':item.kind==='image'?'Bild':'Originaldatei';return `<div class="free-document-attachment-item"><div><strong>${esc(item.name||'Anhang')}</strong><small>${kindLabel} · ${sizeLabel(item.size)}${available?'':' · nach Neustart erneut auswählen'}</small></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${available?`<button type="button" style="color:#244f6d;border-color:#b8cbd8" onclick="freeDocumentDownloadAttachment('${escAttr(item.id)}')">Herunterladen</button>`:''}<button type="button" onclick="freeDocumentRemoveAttachment('${escAttr(item.id)}')">Entfernen</button></div></div>`;
    }).join('');
  }
  function cardMarkup(){
    return `<section class="free-document-attachments no-print" id="freeDocumentAttachments"><h3>Anhänge</h3><p>Unterstützt werden PDF, Bilder, Office-Dateien, OpenDocument, RTF, TXT und CSV. PDF-Dateien und gängige Bilder werden bei der PDF-Ausgabe direkt angefügt. Office- und sonstige Originaldateien bleiben separate Anlagen.</p><div class="button-row"><label class="btn light" style="display:inline-flex;align-items:center;gap:7px">Anhänge auswählen<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,application/pdf,image/png,image/jpeg,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv" multiple hidden onchange="freeDocumentAddAttachments(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button><button type="button" class="btn light" onclick="freeDocumentDownloadAllAttachments()">Alle Originalanhänge herunterladen</button></div><div class="free-document-attachment-list" id="freeDocumentAttachmentList">${listMarkup()}</div><div class="free-document-attachment-note">Die Dateiinhalte bleiben aus Datenschutzgründen nur in der aktuellen Browsersitzung verfügbar. Nach einem Neustart müssen die Anhänge erneut ausgewählt werden.</div></section>`;
  }
  function ensureAttachmentCard(){
    if(currentReport!==FREE_ID)return;
    const article=document.getElementById('printArea');
    if(!article||document.getElementById('freeDocumentAttachments'))return;
    const signature=article.querySelector('.signature-row,.foreign-signature-row');
    if(signature)signature.insertAdjacentHTML('beforebegin',cardMarkup());
    else article.insertAdjacentHTML('beforeend',cardMarkup());
  }
  const previousRender=window.renderReport;
  window.renderReport=function(){
    const result=previousRender.apply(this,arguments);
    ensureAttachmentCard();
    return result;
  };
  try{renderReport=window.renderReport}catch(_e){}
  queueMicrotask(ensureAttachmentCard);
})();
