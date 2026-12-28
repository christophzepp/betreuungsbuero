
(()=>{
  const VERSION='1.57.37';
  const oldOpen=window.__openAccountingExportV15730 || window.accOpenExportDialog;
  const oldRun=window.accstdRun;

  function syncBulkCount(){
    const S=window.Sacc;
    if(!S) return;
    const checked=[...document.querySelectorAll('#modalBody .accstd-contact-list input[type="checkbox"]:checked')];
    if(checked.length && (!S.selected || S.selected.size!==checked.length)){
      // Nur vorhandene Auswahl ergänzen; vorhandene interne Schlüssel bleiben maßgeblich.
      const labels=checked.map(x=>x.closest('label'));
      if(S.selected && labels.length===1 && S.selected.size===0){
        const onchange=checked[0].getAttribute('onchange')||'';
        const m=onchange.match(/accstdToggle\('([^']+)'/);
        if(m) S.selected.add(m[1]);
      }
    }
    const c=document.querySelector('#modalBody .accstd-bulk-count');
    if(c) c.textContent=((S.selected&&S.selected.size)||checked.length)+' Empfänger ausgewählt';
  }

  function polish(){
    const body=document.getElementById('modalBody');
    if(!body || !body.querySelector('.accstd-address-layout')) return;
    const main=body.querySelector('.accstd-address-main');
    if(main){
      const first=main.firstElementChild;
      if(first && !first.classList.contains('accstd-search-row')) first.classList.add('accstd-search-row');
    }
    syncBulkCount();
  }

  if(typeof oldOpen==='function'){
    const wrappedOpen=function(){
      const r=oldOpen.apply(this,arguments);
      requestAnimationFrame(()=>{polish();requestAnimationFrame(polish)});
      return r;
    };
    window.__openAccountingExportV15730=wrappedOpen;
    window.accOpenExportDialog=wrappedOpen;
    try{accOpenExportDialog=wrappedOpen}catch(_e){}
  }

  async function mergePdfs(items){
    const valid=items.filter(Boolean);
    const out=await PDFLib.PDFDocument.create();
    for(const bytes of valid){
      const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});
      const pages=await out.copyPages(src,src.getPageIndices());
      pages.forEach(p=>out.addPage(p));
    }
    return await out.save();
  }

  async function buildCompleteCore(){
    const rep=accReport();
    const summary=await accBuildSummaryPdf();
    const combined=[summary];
    const files=[{name:`${yymmdd()} ${accSafeName(accFullName())} Vermögensübersicht.pdf`,bytes:summary}];
    const partLabels=['Vermögensübersicht'];
    let receiptCount=0;
    for(const account of rep.accounts||[]){
      const list=await accBuildAccountPdf(account);
      combined.push(list);
      files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Buchungsliste Konto ${accLast4(account.iban)}.pdf`,bytes:list});
      partLabels.push(`Buchungsliste Konto ${accLast4(account.iban)}`);
      const receipts=await accBuildReceiptsPdf(account);
      if(receipts){
        combined.push(receipts);
        files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Belege Konto ${accLast4(account.iban)}.pdf`,bytes:receipts});
        partLabels.push(`Gestempelte Belege Konto ${accLast4(account.iban)}`);
        receiptCount++;
      }
    }
    if(!rep.accounts?.length) throw new Error('Keine Konten für die Rechnungslegung vorhanden.');
    const total=await mergePdfs(combined);
    const totalName=`${yymmdd()} ${accSafeName(accFullName())} Vollständige Rechnungslegung.pdf`;
    files.unshift({name:totalName,bytes:total});
    return {files,total,totalName,partLabels,receiptCount};
  }

  window.accstdRun=async function(){
    const S=window.Sacc;
    if(!S || S.mode!=='full') return oldRun.apply(this,arguments);
    const originalSelected=new Set(S.selected||[]);
    const originalRecipient=S.recipient;
    try{
      if(S.recipient==='addressbook' && !S.selected.size){
        toast('Bitte mindestens einen Empfänger auswählen oder eine andere Empfängerart verwenden.');
        return;
      }
      try{window.__workToast&&window.__workToast.start('acc-export-full',{title:'Export: Rechnungslegung',message:'Vollständige Rechnungslegung wird erstellt …',progress:.12});}catch(_e){}
      const result=await buildCompleteCore();
      if(!result.receiptCount){
        throw new Error('Es konnten keine gestempelten Belege erzeugt werden. Bitte die Originalbelege in Schritt 4 erneut auswählen und die Zuordnungen prüfen.');
      }
      const zipName=`${yymmdd()} ${accSafeName(accFullName())} Vollständige Rechnungslegung.zip`;
      if(typeof downloadZip==='function') downloadZip(result.files,zipName);
      else result.files.forEach(f=>accDownload(f.bytes,f.name));
      closeModal();
      const contacts=(typeof getActiveAddressContacts==='function'?getActiveAddressContacts():[]);
      const chosen=contacts.find(c=>S.selected?.has?.(String(c.id||c.key||c.contactKey||'')));
      const eo=getExportOptions('accounting');
      eo.recipientType=originalRecipient==='court'?'court':originalRecipient==='blank'?'manual':'contact';
      eo.recipientEmail=chosen?.email||'';
      eo.recipientFax=chosen?.fax||'';
      eo.subject=S.subject||'Rechnungslegung';
      state.ui.exportOptions.accounting=eo;
      try{window.__workToast&&window.__workToast.success('acc-export-full','Vollständige Rechnungslegung erstellt.',{title:'Export: Rechnungslegung'});}catch(_e){}
      setTimeout(()=>showPostExportDialog(eo,{id:'accounting',title:'Rechnungslegung'},{pages:0,parts:result.partLabels.map(label=>({label,pages:'—'})),cfg:{filename:zipName.replace(/\.zip$/i,''),subject:eo.subject}}),250);
    }catch(err){
      S.recipient=originalRecipient;
      S.selected=originalSelected;
      console.error(err);
      try{window.__workToast&&window.__workToast.error('acc-export-full','Export konnte nicht erstellt werden: '+(err.message||err),{title:'Export: Rechnungslegung'});}catch(_e){}
      toast('Export konnte nicht erstellt werden: '+(err.message||err),{type:'error'});
      if(typeof oldOpen==='function') oldOpen();
    }
  };

  setTimeout(()=>{
    try{
      document.title=document.title.replace(/v1\.57\.\d+\b/,`v${VERSION}`);
      /* Stand aus dem Katalog */
    }catch(_e){}
  },0);
})();
