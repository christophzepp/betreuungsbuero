
(function(){
  const modeMap=window.__unifiedExportRecipientMode||(window.__unifiedExportRecipientMode={});
  const transient=window.__exportTransientRecipients||(window.__exportTransientRecipients={});

  function exportBody(){
    const body=document.getElementById('modalBody');
    const title=document.getElementById('modalTitle');
    return body && /^Export:/i.test(title?.textContent||'') ? body : null;
  }
  function modalScroller(){return document.querySelector('#modal .modal-box')}
  function preserveScroll(fn){
    const box=modalScroller();
    const top=box?.scrollTop||0;
    const left=box?.scrollLeft||0;
    const result=fn();
    const restore=()=>{const current=modalScroller();if(current){current.scrollTop=top;current.scrollLeft=left}};
    restore();
    requestAnimationFrame(restore);
    setTimeout(restore,0);
    setTimeout(restore,90);
    setTimeout(restore,240);
    return result;
  }
  function updateSummary(){
    const body=exportBody();
    const summary=body?.querySelector(':scope > .export-summary');
    if(!summary)return;
    try{
      const eo=getExportOptions(currentReport);
      const cfg=typeof phase3Config==='function'?phase3Config():{};
      const filename=activeExportMode==='combined'?(cfg.filename||exportBaseName(currentReport)):withSignatureSuffix(exportBaseName(currentReport),exportModeHasOwnSignature(currentReport,activeExportMode,cfg));
      const subject=activeExportMode==='combined'?(cfg.subject||eo.subject):eo.subject;
      /* Briefkopf-Zeile (P4) auch hier, weil diese Fassung die Zusammenfassung komplett neu schreibt. */
      summary.innerHTML=`<strong>Dateiname:</strong> ${esc(filename)}.pdf<br><strong>Empfänger:</strong> ${esc(resolveExportRecipientLabel(eo))}<br><strong>Betreff:</strong> ${esc(subject||'')}${typeof exportBriefkopfZeile==='function'?exportBriefkopfZeile():''}`;
    }catch(_e){}
  }
  function updateModeUI(){
    const body=exportBody();if(!body)return;
    body.querySelectorAll('.export-choice').forEach(btn=>{
      const onclick=btn.getAttribute('onclick')||'';
      const match=onclick.match(/selectExportMode\(['\"]([^'\"]+)/);
      btn.classList.toggle('active',match?.[1]===activeExportMode);
    });
    const packageBox=body.querySelector('[data-role="package"]');
    if(packageBox)packageBox.classList.toggle('is-disabled',!['combined','letterhead'].includes(activeExportMode));
    const preview=body.querySelector('.v15721-footer .btn.light');
    if(preview)preview.disabled=activeExportMode!=='combined';
    updateSummary();
  }
  function updateRecipientUI(mode){
    const body=exportBody();if(!body)return;
    body.querySelectorAll('[data-role="recipient"] .unified-recipient-choice label').forEach(label=>{
      const input=label.querySelector('input[type="radio"]');
      const onclick=input?.getAttribute('onchange')||'';
      const match=onclick.match(/setUnifiedExportRecipientMode\(['\"]([^'\"]+)/);
      const active=match?.[1]===mode;
      if(input)input.checked=active;
      label.classList.toggle('active',active);
    });
    body.querySelector('[data-role="addressbook"]')?.classList.toggle('is-disabled',mode!=='addressbook');
    updateSummary();
  }

  /* Moduswechsel ohne vollständiges Neuzeichnen: kein Zittern, kein Scrollsprung. */
  window.selectExportMode=function(mode){
    preserveScroll(()=>{
      activeExportMode=mode;
      if(mode==='combined'&&typeof phase3InitComponents==='function')phase3InitComponents();
      updateModeUI();
    });
  };
  try{selectExportMode=window.selectExportMode}catch(_e){}

  window.setUnifiedExportRecipientMode=function(mode){
    preserveScroll(()=>{
      modeMap[currentReport]=mode;
      if(mode==='court')transient[currentReport]={kind:'court'};
      else if(mode==='blank')transient[currentReport]={kind:'blank'};
      else if(['court','blank'].includes(transient[currentReport]?.kind))delete transient[currentReport];
      updateRecipientUI(mode);
    });
  };

  /* Auch notwendige Neuzeichnungen behalten die aktuelle Scrollposition. */
  const previousRender=window.renderExportDialog;
  if(typeof previousRender==='function'){
    window.renderExportDialog=function(){return preserveScroll(()=>previousRender.apply(this,arguments))};
    try{renderExportDialog=window.renderExportDialog}catch(_e){}
  }

  function enhance(){
    const body=exportBody();if(!body)return;
    updateModeUI();
    updateRecipientUI(modeMap[currentReport]||'addressbook');
  }
  const previousOpen=window.openExportDialog;
  if(typeof previousOpen==='function'){
    window.openExportDialog=function(){const r=previousOpen.apply(this,arguments);setTimeout(enhance,0);setTimeout(enhance,120);return r};
    try{openExportDialog=window.openExportDialog}catch(_e){}
  }
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.24');
  console.info('Version 1.57.24: Exportdialog scrollstabil und visuell harmonisiert.');
})();
