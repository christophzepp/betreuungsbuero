
/* Version 1.57.13 – Rechnungslegungsversand, Gesamtbelege, Stammdaten-Akkordeons, Snapshot-Warnung und Akteursklassifikation */
(function(){
  'use strict';
  if(window.__v15713Repair)return;window.__v15713Repair=true;

  function v15713PdfPages(bytes){
    return PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true}).then(pdf=>pdf.getPageCount()).catch(()=>0);
  }
  function v15713SendDialog(filename,pages,parts,title){
    try{
      const eo=getExportOptions('accounting');
      const d={id:'accounting',title:title||'Rechnungslegung'};
      const cfg={filename:String(filename||'').replace(/\.pdf$/i,''),subject:eo.subject||`Rechnungslegung ${fullName()}`};
      setTimeout(()=>showPostExportDialog(eo,d,{pages:pages||0,parts:parts||[],cfg}),350);
    }catch(error){console.warn('Versanddialog der Rechnungslegung konnte nicht geöffnet werden.',error)}
  }

  window.accExportSummary=async function(){
    try{
      accRunPlausibility(false);
      const bytes=await accBuildSummaryPdf(),filename=`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung.pdf`;
      accDownload(bytes,filename);closeModal();
      const pages=await v15713PdfPages(bytes);accToast('Gesamtübersicht erstellt.');
      v15713SendDialog(filename,pages,[{label:'Gesamtübersicht',pages}],'Rechnungslegung');
    }catch(e){console.error(e);accToast('PDF konnte nicht erstellt werden: '+e.message)}
  };
  window.accExportAccount=async function(accountId){
    try{
      const account=accFindAccount(accountId);if(!account)return;
      const bytes=await accBuildAccountPdf(account),filename=`${yymmdd()} ${accSafeName(accFullName())} Buchungsliste Konto ${accLast4(account.iban)}.pdf`;
      accDownload(bytes,filename);closeModal();const pages=await v15713PdfPages(bytes);accToast('Buchungsliste erstellt.');
      v15713SendDialog(filename,pages,[{label:`Buchungsliste Konto ${accLast4(account.iban)}`,pages}],'Rechnungslegung – Buchungsliste');
    }catch(e){console.error(e);accToast(e.message)}
  };
  window.accExportReceipts=async function(accountId){
    try{
      const account=accFindAccount(accountId);if(!account)return;
      const bytes=await accBuildReceiptsPdf(account);if(!bytes){accToast('Keine verfügbaren Originalbelege für dieses Konto.');return}
      const filename=`${yymmdd()} ${accSafeName(accFullName())} Belege Konto ${accLast4(account.iban)}.pdf`;
      accDownload(bytes,filename);closeModal();const pages=await v15713PdfPages(bytes);accToast('Gestempelte Beleg-PDF erstellt.');
      v15713SendDialog(filename,pages,[{label:`Buchungsbelege Konto ${accLast4(account.iban)}`,pages}],'Rechnungslegung – Belege');
    }catch(e){console.error(e);accToast('Beleg-PDF konnte nicht erstellt werden: '+e.message)}
  };
  window.accExportPackage=async function(){
    try{
      accRunPlausibility(false);
      try{window.__workToast&&window.__workToast.start('acc-export',{title:'Export: Rechnungslegung',message:'Rechnungslegungspaket wird erstellt …',progress:.12});}catch(_e){}
      const files=[],summary=await accBuildSummaryPdf(),allForTotal=[summary],parts=[];
      const summaryPages=await v15713PdfPages(summary);parts.push({label:'Gesamtübersicht',pages:summaryPages});
      files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung Übersicht.pdf`,bytes:summary});
      for(const account of accReport().accounts){
        const accountPdf=await accBuildAccountPdf(account),accountPages=await v15713PdfPages(accountPdf);
        allForTotal.push(accountPdf);parts.push({label:`Buchungsliste Konto ${accLast4(account.iban)}`,pages:accountPages});
        files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Buchungsliste Konto ${accLast4(account.iban)}.pdf`,bytes:accountPdf});
        const receipts=await accBuildReceiptsPdf(account);
        if(receipts){
          const receiptPages=await v15713PdfPages(receipts);allForTotal.push(receipts);parts.push({label:`Buchungsbelege Konto ${accLast4(account.iban)}`,pages:receiptPages});
          files.push({name:`${yymmdd()} ${accSafeName(accFullName())} Belege Konto ${accLast4(account.iban)}.pdf`,bytes:receipts});
        }
      }
      /* Die Gesamt-PDF enthält jetzt Übersicht, kontenweise Buchungslisten UND gestempelte Buchungsbelege. */
      const total=await accMergePdfs(allForTotal),totalName=`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegung Gesamt.pdf`;
      files.unshift({name:totalName,bytes:total});
      const zipName=`${yymmdd()} ${accSafeName(accFullName())} Rechnungslegungspaket.zip`;
      if(typeof downloadZip==='function')downloadZip(files,zipName);else files.forEach(f=>accDownload(f.bytes,f.name));
      closeModal();const totalPages=await v15713PdfPages(total);try{window.__workToast&&window.__workToast.success('acc-export',`${files.length} Ausgabedateien erstellt.`,{title:'Export: Rechnungslegung'});}catch(_e){}accToast(`${files.length} Ausgabedateien erstellt.`);
      v15713SendDialog(totalName,totalPages,parts,'Rechnungslegung Gesamt');
    }catch(e){console.error(e);try{window.__workToast&&window.__workToast.error('acc-export','Paket konnte nicht erstellt werden: '+(e&&e.message||e),{title:'Export: Rechnungslegung'});}catch(_e){}accToast('Paket konnte nicht erstellt werden: '+e.message);accOpenExportDialog()}
  };
  try{accExportSummary=window.accExportSummary;accExportAccount=window.accExportAccount;accExportReceipts=window.accExportReceipts;accExportPackage=window.accExportPackage}catch(_e){}

  /* Geöffnete Stammdatenbereiche bleiben nach Hinzufügen, Entfernen und Neurendern geöffnet. */
  function v15713OpenMasterSections(){
    return [...document.querySelectorAll('#caseReview details.master-cluster-v156[open]')].map(x=>x.querySelector('summary h4')?.textContent.trim()).filter(Boolean);
  }
  function v15713RestoreMasterSections(names){
    if(!names?.length)return;
    document.querySelectorAll('#caseReview details.master-cluster-v156').forEach(box=>{
      const name=box.querySelector('summary h4')?.textContent.trim();if(names.includes(name))box.open=true;
    });
  }
  try{
    const previousRender=window.renderCaseReview||renderCaseReview;
    window.renderCaseReview=function(){const open=v15713OpenMasterSections();const result=previousRender.apply(this,arguments);v15713RestoreMasterSections(open);return result};
    renderCaseReview=window.renderCaseReview;
  }catch(error){console.warn('Stammdaten-Akkordeons konnten nicht erweitert werden.',error)}

  /* Snapshot-Status: Jede Änderung nach der letzten JSON-Sicherung löst beim Schließen wieder eine Browserwarnung aus. */
  const HASH_KEY=(typeof STORAGE_KEY==='string'?STORAGE_KEY:'betreuungsbuero_dokumentenassistent_v02')+':last-json-backup-hash-v15713';
  function v15713SnapshotHash(){
    let text='';
    try{text=JSON.stringify(state,(key,value)=>['updatedAt','exportedAt','snapshotMeta'].includes(key)?undefined:(key==='ui'?undefined:value))}catch(_e){return ''}
    let hash=2166136261;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(16)+'-'+text.length;
  }
  function v15713MeaningfulCase(){return !!(state?.ui?.caseLoaded||fullName()||state?.caseData?.care?.fileNumber||Object.keys(state?.reports||{}).some(id=>id!=='initial'))}
  function v15713RefreshDirty(){
    let saved='';try{saved=localStorage.getItem(HASH_KEY)||''}catch(_e){}
    window.__caseSnapshotDirtyV15713=v15713MeaningfulCase()&&(!saved||saved!==v15713SnapshotHash());
    try{backupDirty=!!window.__caseSnapshotDirtyV15713}catch(_e){}
    return window.__caseSnapshotDirtyV15713;
  }
  try{
    const priorSave=window.saveState||saveState;
    window.saveState=function(){const result=priorSave.apply(this,arguments);v15713RefreshDirty();return result};saveState=window.saveState;
  }catch(_e){}
  try{
    const priorExport=window.exportProject;
    window.exportProject=async function(){const ok=await priorExport.apply(this,arguments);if(ok!==false){try{localStorage.setItem(HASH_KEY,v15713SnapshotHash())}catch(_e){}window.__caseSnapshotDirtyV15713=false;try{backupDirty=false}catch(_e){}}return ok};exportProject=window.exportProject;chooseAndSaveBackup=window.exportProject;
  }catch(_e){}
  window.addEventListener('beforeunload',event=>{if(window.__manualCaseDeletionCompletedV15779)return;if(!v15713RefreshDirty())return;event.preventDefault();event.returnValue=''});
  setTimeout(v15713RefreshDirty,0);

  /* Empfänger anhand Adressbuchrolle, Name, Institution und Kontaktdaten robuster klassifizieren. */
  function v15713Norm(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim()}
  function v15713RecipientContact(entry){
    const hay=v15713Norm([entry?.recipient,entry?.recipientEmail,entry?.recipientFax,entry?.subject].join(' '));let best=null,bestScore=0;
    for(const c of state?.caseData?.contacts||[]){
      const person=[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),fields=[person,c.institution,c.email,c.fax,c.fileNumber].filter(Boolean).map(v15713Norm);let score=0;
      for(const f of fields){if(f&&hay.includes(f))score+=f.includes('@')?80:Math.min(60,15+f.length)}
      if(score>bestScore){best=c;bestScore=score}
    }
    return bestScore>=20?best:null;
  }
  const previousClassification=window.phase4ExcelClassification||phase4ExcelClassification;
  window.phase4ExcelClassification=function(entry){
    const base=previousClassification(entry),contact=v15713RecipientContact(entry),hay=v15713Norm([entry?.recipient,entry?.subject,contact?.role,contact?.title,contact?.institution,contact?.email].join(' '));
    if(/rechtsanwalt|rechtsanwaltin|anwalt|anwaltskanzlei|kanzlei|notar|\bra\b/.test(hay))return {...base,actorGroup:'Sonstige Akteure',actor:'Rechtsanwält:in / Notar:in'};
    if(/inkasso|glaubiger|glaeubiger|glabuiger/.test(hay))return {...base,actorGroup:'Finanzen, Vermögen & Schulden',actor:'Inkassounternehmen / Gläubiger'};
    return base;
  };
  try{phase4ExcelClassification=window.phase4ExcelClassification}catch(_e){}

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.13');
  console.info('Version 1.57.13: Versanddialog, Gesamtbelege, Stammdaten-Akkordeons, Snapshot-Warnung und robuste Akteursklassifikation aktiviert.');
})();
