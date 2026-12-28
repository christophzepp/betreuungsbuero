
(function(){
  const modeMap=window.__unifiedExportRecipientMode||(window.__unifiedExportRecipientMode={});
  const transient=window.__exportTransientRecipients||(window.__exportTransientRecipients={});

  function isExportOpen(){
    return !document.getElementById('modal')?.classList.contains('hidden') && /^Export:/i.test(document.getElementById('modalTitle')?.textContent||'');
  }
  function scroller(){return document.querySelector('#modal .modal-box')}
  function restoreScroll(top,left){
    const apply=()=>{const box=scroller();if(box){box.scrollTop=top;box.scrollLeft=left}};
    apply();requestAnimationFrame(apply);setTimeout(apply,0);setTimeout(apply,60);setTimeout(apply,140);setTimeout(apply,280);
  }
  function wrapAttachmentAction(name){
    const old=window[name];
    if(typeof old!=='function'||old.__v15725Wrapped)return;
    const wrapped=async function(){
      const box=scroller(),top=box?.scrollTop||0,left=box?.scrollLeft||0;
      try{return await old.apply(this,arguments)}
      finally{if(isExportOpen())restoreScroll(top,left)}
    };
    wrapped.__v15725Wrapped=true;
    window[name]=wrapped;
    try{eval(name+'=window[name]')}catch(_e){}
  }
  ['addDocumentAttachments','addArchiveDocumentAttachment','removeDocumentAttachment','moveExportAttachment'].forEach(wrapAttachmentAction);

  const previousRun=window.runSelectedExport;
  window.runSelectedExport=async function(){
    const mode=modeMap[currentReport]||'addressbook';
    if(mode!=='court'&&mode!=='blank')return previousRun.apply(this,arguments);

    const bulk=window.__bulkExportState;
    const oldEnabled=bulk?.enabled;
    const oldOptions=JSON.parse(JSON.stringify(state.ui?.exportOptions?.[currentReport]||{}));
    try{
      if(bulk)bulk.enabled=false;
      state.ui=state.ui||{};state.ui.exportOptions=state.ui.exportOptions||{};
      const eo=getExportOptions(currentReport);
      if(mode==='court'){
        eo.recipientType='court';
        eo.recipientContactKey='';
        eo.recipientEmail='';
        eo.recipientFax='';
        transient[currentReport]={kind:'court'};
      }else{
        eo.recipientType='manual';
        eo.recipientContactKey='';
        eo.recipientEmail='';
        eo.recipientFax='';
        eo.manualRecipient={institution:'',person:'',street:'',postal:'',city:'',email:'',fax:'',reference:''};
        transient[currentReport]={kind:'blank'};
      }
      state.ui.exportOptions[currentReport]=eo;
      return await previousRun.apply(this,arguments);
    }finally{
      if(bulk)bulk.enabled=oldEnabled;
      /* Auswahlmodus erhalten, aber dauerhafte Dokumenteinstellungen nicht überschreiben. */
      state.ui.exportOptions[currentReport]=oldOptions;
      saveState();
    }
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.25');
  console.info('Version 1.57.25: Anlagenänderungen scrollstabil; leerer Empfänger exportierbar.');
})();
