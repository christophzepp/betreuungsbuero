
(function(){
  let cleaning=false, pending=false;
  function isExportBody(body){
    const title=document.getElementById('modalTitle');
    return !!body && /^Export:/i.test(title?.textContent||'');
  }
  function removeNode(n){if(n&&n.parentNode)n.parentNode.removeChild(n)}
  function canonical(body,role){return body.querySelector(`:scope > [data-role="${role}"]`)}
  function hardClean(){
    const body=document.getElementById('modalBody');
    if(cleaning||!isExportBody(body))return;
    cleaning=true;
    try{
      /* Falls eine alte Schicht den Dialog kurz vor uns aufgebaut hat, zunächst
         den kanonischen V1.57.21-Aufbau anfordern. */
      if(body.dataset.v15721Export!=='1' || !canonical(body,'attachments') || !canonical(body,'attachment-output')){
        if(typeof window.renderExportDialog==='function'){
          const current=body.dataset.v15722Rebuilding;
          if(!current){body.dataset.v15722Rebuilding='1';setTimeout(()=>{delete body.dataset.v15722Rebuilding;try{window.renderExportDialog()}catch(_){ }},0)}
        }
        return;
      }
      const keepAtt=canonical(body,'attachments');
      const keepOut=canonical(body,'attachment-output');
      const keepRecipient=canonical(body,'recipient');
      const keepAddress=canonical(body,'addressbook');
      const keepPackage=canonical(body,'package');
      const keepFooter=body.querySelector(':scope > .v15721-footer');

      /* Alle alten Anlagen-/Ausgabebereiche entfernen, auch wenn sie später
         durch einen früheren MutationObserver erneut angehängt wurden. */
      const legacySelectors=[
        '#exportAttachmentManager','#unifiedExportAttachments','#v15720Attachments',
        '#documentAttachmentExportPanel','#v15720AttachmentOutput',
        '.export-attachment-manager','.unified-export-footer','.v15720-export-footer',
        '.button-row','.phase3-footer-actions'
      ];
      for(const sel of legacySelectors){
        body.querySelectorAll(sel).forEach(n=>{
          if(n===keepAtt||n===keepOut||n===keepFooter)return;
          if(n.closest('[data-role="attachments"]')===keepAtt||n.closest('[data-role="attachment-output"]')===keepOut)return;
          removeNode(n);
        });
      }
      /* Je Rolle exakt einen direkten Bereich zulassen. */
      for(const role of ['recipient','addressbook','package','attachments','attachment-output']){
        const nodes=[...body.querySelectorAll(`:scope > [data-role="${role}"]`)];
        nodes.slice(1).forEach(removeNode);
      }
      [...body.querySelectorAll(':scope > .v15721-footer')].slice(1).forEach(removeNode);

      /* Feste Reihenfolge herstellen: Einleitung, Ausgabearten, Dateiinfos,
         Empfänger, Adressbuch, Anschreiben/Paket, Anlagen, Anlagenausgabe,
         Diagnostik, Aktionsleiste. */
      const intro=[...body.children].find(n=>n.tagName==='P');
      const modes=body.querySelector(':scope > .export-dialog-modes');
      const summary=body.querySelector(':scope > .export-summary');
      const diagnostics=[...body.children].filter(n=>n.matches?.('.official-diagnostics,.official-template-diagnostics'));
      const ordered=[intro,modes,summary,keepRecipient,keepAddress,keepPackage,keepAtt,keepOut,...diagnostics,keepFooter].filter(Boolean);
      ordered.forEach(n=>body.appendChild(n));
      body.dataset.v15722Clean='1';
    }finally{cleaning=false}
  }
  function schedule(){if(pending)return;pending=true;queueMicrotask(()=>{pending=false;hardClean()})}
  const modal=document.getElementById('modal');
  /* V1.57.23: kein MutationObserver; hardClean wird gezielt nach dem Öffnen ausgeführt. */
  const oldOpen=window.openExportDialog;
  if(typeof oldOpen==='function')window.openExportDialog=function(){const r=oldOpen.apply(this,arguments);setTimeout(hardClean,0);setTimeout(hardClean,80);setTimeout(hardClean,250);return r};
  /* V1.57.23: wiederkehrende 500-ms-Bereinigung entfernt. */
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.23');
  console.info('Version 1.57.23: Exportdialog ohne rekursive DOM-Beobachtung stabilisiert.');
})();
