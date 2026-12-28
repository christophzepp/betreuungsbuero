
(function(){
  const ID='free_document';
  function metas(){
    state.ui=state.ui||{};
    state.ui.freeDocumentAttachments=Array.isArray(state.ui.freeDocumentAttachments)?state.ui.freeDocumentAttachments:[];
    return state.ui.freeDocumentAttachments;
  }
  function currentStyle(){
    state.ui=state.ui||{};
    return state.ui.freeDocumentAttachmentExportStyle==='separate'?'separate':'combined';
  }
  function availableMap(){return window.freeDocumentAttachmentFiles instanceof Map?window.freeDocumentAttachmentFiles:new Map()}
  function html(){
    const all=metas();
    if(!all.length)return '';
    const map=availableMap();
    const available=all.filter(m=>map.has(m.id));
    const mergeable=available.filter(m=>m.kind==='pdf'||m.kind==='image').length;
    const originals=available.length-mergeable;
    const style=currentStyle();
    return `<div class="free-attachment-export-panel" id="freeAttachmentExportPanelV143">
      <h4>Ausgabe der Anhänge</h4>
      <p>Lege fest, ob kompatible Anhänge an die erzeugte PDF angefügt oder alle Dateien getrennt ausgegeben werden.</p>
      <div class="free-attachment-export-options">
        <label class="free-attachment-export-option ${style==='combined'?'selected':''}"><input type="radio" name="freeAttachmentExportStyle" value="combined" ${style==='combined'?'checked':''}><span><strong>Gemeinsame PDF</strong><small>PDFs und Bilder werden an das Freidokument angefügt. Office- und sonstige Dateien werden zusätzlich in einem ZIP-Paket ausgegeben.</small></span></label>
        <label class="free-attachment-export-option ${style==='separate'?'selected':''}"><input type="radio" name="freeAttachmentExportStyle" value="separate" ${style==='separate'?'checked':''}><span><strong>Getrennte Dateien</strong><small>Freidokument-PDF und alle Anhänge werden zuverlässig in einem ZIP-Paket ausgegeben; die Anhänge bleiben im Originalformat.</small></span></label>
      </div>
      <div class="free-attachment-export-summary">${available.length} von ${all.length} Anhang/Anhängen verfügbar · ${mergeable} direkt PDF-kompatibel${originals?` · ${originals} separate Originalanlage(n)`:''}</div>
    </div>`;
  }
  function inject(){
    if(window.currentReport!==ID && typeof currentReport!=='undefined' && currentReport!==ID)return;
    const body=document.getElementById('modalBody');
    if(!body || body.querySelector('#freeAttachmentExportPanelV143'))return;
    const modal=document.getElementById('modal');
    if(!modal || modal.classList.contains('hidden'))return;
    const title=(document.getElementById('modalTitle')?.textContent||'');
    if(!/Freidokument/i.test(title))return;
    const markup=html(); if(!markup)return;
    const summary=body.querySelector('.export-summary');
    if(summary)summary.insertAdjacentHTML('afterend',markup); else body.insertAdjacentHTML('afterbegin',markup);
    const panel=body.querySelector('#freeAttachmentExportPanelV143');
    panel?.addEventListener('change',e=>{
      const radio=e.target.closest('input[name="freeAttachmentExportStyle"]'); if(!radio)return;
      if(typeof window.setFreeDocumentAttachmentExportStyle==='function')window.setFreeDocumentAttachmentExportStyle(radio.value);
      else {state.ui=state.ui||{};state.ui.freeDocumentAttachmentExportStyle=radio.value==='separate'?'separate':'combined';saveState?.()}
      panel.querySelectorAll('.free-attachment-export-option').forEach(l=>l.classList.toggle('selected',!!l.querySelector('input:checked')));
    });
  }
  const previous=window.renderExportDialog;
  if(typeof previous==='function'){
    window.renderExportDialog=function(){const r=previous.apply(this,arguments);inject();requestAnimationFrame(inject);setTimeout(inject,40);return r};
    try{renderExportDialog=window.renderExportDialog}catch(_e){}
  }
  const previousSelect=window.selectExportMode;
  if(typeof previousSelect==='function'){
    window.selectExportMode=function(mode){const r=previousSelect.apply(this,arguments);inject();requestAnimationFrame(inject);return r};
    try{selectExportMode=window.selectExportMode}catch(_e){}
  }
  const root=document.getElementById('modal');
  if(root)new MutationObserver(()=>inject()).observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(!b)return;if(b.textContent.trim()==='Export'||b.textContent.trim()==='Export starten'||b.closest('.export-choice'))setTimeout(inject,20)},true);
})();
