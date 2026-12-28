
/* Version 1.46 – Freidokument-Export wird vor allen älteren Export-Handlern abgefangen. */
(()=>{
  if(window.__freeExportHardFixV145)return;
  window.__freeExportHardFixV145=true;

  function isFreeDocumentExportOpen(){
    if(window.currentReport!=='free_document' && typeof currentReport!=='undefined' && currentReport!=='free_document')return false;
    const modal=document.getElementById('modal');
    if(!modal || modal.classList.contains('hidden'))return false;
    return /Export:\s*Freidokument/i.test(document.getElementById('modalTitle')?.textContent||'');
  }

  function selectedAttachmentStyle(){
    return document.querySelector('#modalBody input[name="freeAttachmentExportStyle"]:checked')?.value==='separate'?'separate':'combined';
  }

  async function startFreeExport(){
    const deferredPicker=document.getElementById('deferredExportSignature');
    if(deferredPicker){
      const selected=String(deferredPicker.value||'');
      const available=window.__sigStore?.cached?.()||[];
      if(!selected||!available.some(item=>String(item.id)===selected)){
        toast('Bitte wähle für diese Ausgabe eine hinterlegte Unterschrift aus.');
        /* Nutzerwunsch 30.08.2026: rote Umrandung + in Sicht scrollen. Dieser Freidokument-Weg
           laeuft ueber einen dokumentweiten Klick-Faenger VOR allen Knopf-Waechtern - er
           braucht die Markierung selbst. */
        if(window.__exportFehltZeigen)window.__exportFehltZeigen(deferredPicker);else deferredPicker.focus();
        return;
      }
      window.__deferredSignatureChoices=window.__deferredSignatureChoices||{};
      window.__deferredSignatureChoices.free_document=selected;
    }
    if(typeof window.__exportFreeDocument!=='function'){
      toast('Der spezielle Export des Freidokuments ist nicht verfügbar.');
      return;
    }
    const style=selectedAttachmentStyle();
    if(typeof window.setFreeDocumentAttachmentExportStyle==='function')window.setFreeDocumentAttachmentExportStyle(style);
    const mode=(typeof activeExportMode!=='undefined'&&activeExportMode)||'print';
    await window.__exportFreeDocument(mode);
  }

  // Capture phase is intentional: it prevents the legacy inline onclick from invoking window.print().
  document.addEventListener('click',event=>{
    if(!isFreeDocumentExportOpen())return;
    const button=event.target.closest?.('button');
    if(!button)return;
    const label=(button.textContent||'').trim();
    if(label!=='Export starten' && label!=='PDF-Paket exportieren')return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if(button.dataset.freeExportBusy==='1')return;
    button.dataset.freeExportBusy='1';
    button.disabled=true;
    Promise.resolve(startFreeExport()).catch(err=>{
      console.error(err);
      toast('Export fehlgeschlagen: '+(err?.message||err));
    }).finally(()=>{
      button.dataset.freeExportBusy='0';
      if(document.body.contains(button))button.disabled=false;
    });
  },true);

  console.info('Freidokument v1.46: Legacy-Druckhandler wird zuverlässig umgangen.');
})();
