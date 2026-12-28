
(function(){
'use strict';
if(window.__v15738AccountingExportStandard)return;
window.__v15738AccountingExportStandard=true;
const VERSION='1.57.38';

/* ---------------------------------------------------------------
   1) Global funktionsfähige ZIP-Ausgabe.
      Bisher war downloadZip nur innerhalb eines älteren Moduls
      sichtbar. Alle neueren Exportpfade prüften
      "typeof downloadZip==='function'", erhielten false und
      lösten stattdessen viele Einzeldownloads aus - der Browser
      blockiert davon die meisten. Dadurch kamen z.B. nur die
      Belege, aber nicht die Buchungslisten an.
   --------------------------------------------------------------- */
if(typeof window.downloadZip!=='function'){
  window.downloadZip=function(entries,name){
    if(typeof phase4ZipStore!=='function')throw new Error('ZIP-Funktion ist nicht verfügbar.');
    const cleanPart=v=>String(v??'Datei').replace(/[\\:*?"<>|]+/g,'-').trim()||'Datei';
    const zip=phase4ZipStore((entries||[]).map(e=>({
      name:String(e.name||'Datei').split('/').map(cleanPart).join('/'),
      data:e.bytes||e.data
    })));
    const url=URL.createObjectURL(new Blob([zip],{type:'application/zip'}));
    const a=document.createElement('a');
    a.href=url;a.download=cleanPart(name)||'Paket.zip';
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  };
}

/* ---------------------------------------------------------------
   2) Zugriff auf den Dialogzustand (Sacc aus v1.57.34) sowie
      eigene Ablage für extern hinzugefügte Anlagen, damit die
      Gesamt-PDF sie einbinden kann.
   --------------------------------------------------------------- */
const S=()=>window.Sacc||null;
const EXT_FILES=new Map();

(function wrapAddFiles(){
  const prev=window.accstdAddFiles;
  if(typeof prev!=='function')return;
  window.accstdAddFiles=async function(input){
    const files=[...((input&&input.files)||[])];
    const before=new Set(((S()||{}).attachments||[]).map(a=>a.id));
    const buffers=[];
    for(const f of files){
      try{buffers.push({name:f.name,bytes:new Uint8Array(await f.arrayBuffer()),used:false})}catch(_e){}
    }
    await prev({files,value:''});
    if(input)try{input.value=''}catch(_e){}
    const added=(((S()||{}).attachments)||[]).filter(a=>a.type==='external'&&!before.has(a.id));
    for(const a of added){
      const b=buffers.find(x=>!x.used&&x.name===a.name);
      if(b){b.used=true;EXT_FILES.set(a.id,b.bytes)}
    }
  };
})();

/* --------------------------- Hilfen --------------------------- */
function activeContacts(){return ((state.caseData&&state.caseData.contacts)||[]).filter(c=>String(c.status||'').trim().toLowerCase()==='aktiv')}
function contactKey(c){return c.key||[c.role,c.institution,c.firstName,c.lastName,c.postal,c.city,c.email].join('|')}
function contactName(c){return c.institution||[c.title,c.firstName,c.lastName].filter(Boolean).join(' ')||c.role||'Kontakt'}
function selectedContacts(){const st=S();if(!st)return[];const sel=st.selected;return activeContacts().filter(c=>sel&&sel.has&&sel.has(contactKey(c)))}
function baseName(){return `${yymmdd()} ${accSafeName(accFullName())}`}
function modeBaseName(mode){
  return mode==='summary'?`${baseName()} Rechnungslegung Übersicht`
    :mode==='full'?`${baseName()} Rechnungslegung Gesamt`
    :mode==='lists'?`${baseName()} Buchungslisten`
    :`${baseName()} Belege`;
}
function recipientLines(contact){
  const st=S();if(!st||st.recipient==='blank')return[];
  if(st.recipient==='court'){
    const c=(state.caseData&&state.caseData.care)||{};
    return [c.courtName,c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean);
  }
  const c=contact||selectedContacts()[0];
  if(!c)return[];
  return [c.institution,[c.title,c.firstName,c.lastName].filter(Boolean).join(' '),
    [c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),
    [c.postal,c.city].filter(Boolean).join(' ')].filter(Boolean);
}
async function buildCover(contact){
  const st=S();if(!st||!st.includeLetter)return null;
  const oldReport=currentReport;
  const eo=getExportOptions('accounting');
  const snapshot={recipientType:eo.recipientType,recipientContactKey:eo.recipientContactKey,manualRecipient:eo.manualRecipient,subject:eo.subject,body:eo.body};
  try{
    currentReport='accounting';
    if(st.recipient==='court'){eo.recipientType='court';eo.recipientContactKey='';}
    else if(st.recipient==='blank'){eo.recipientType='manual';eo.recipientContactKey='';eo.manualRecipient={institution:'',person:'',street:'',postal:'',city:'',email:'',fax:''};}
    else{eo.recipientType='contact';eo.recipientContactKey=contact?contactKey(contact):'';}
    eo.subject=st.subject||'Rechnungslegung';eo.body=st.body||'';
    return await createLetterheadPdf({subject:eo.subject,body:eo.body,letterSignature:st.ownSignature!==false});
  }finally{Object.assign(eo,snapshot);currentReport=oldReport;}
}
async function attachmentBytes(a){
  if(a.type==='external')return EXT_FILES.get(a.id)||null;
  if(a.type==='archive'&&typeof createGenericReportPdf==='function')return await createGenericReportPdf(a.archive.reportId,a.archive.data,a.name);
  return null;
}
async function materializeAttachments(){
  const st=S();const out=[];
  for(const a of ((st&&st.attachments)||[])){
    try{const b=await attachmentBytes(a);if(b)out.push({name:a.name,bytes:b})}
    catch(err){console.warn('Anlage konnte nicht erzeugt werden:',a&&a.name,err)}
  }
  return out;
}
/* Kernbestandteile: Vermögensübersicht + je Konto Buchungsliste und gestempelte Belege */
async function buildCoreParts(){
  const rep=accReport();
  if(!rep.accounts||!rep.accounts.length)throw new Error('Keine Konten für die Rechnungslegung vorhanden.');
  const parts=[],labels=[],warnings=[];let receiptCount=0;
  parts.push(await accBuildSummaryPdf());labels.push('Vermögensübersicht');
  for(const account of rep.accounts){
    parts.push(await accBuildAccountPdf(account));
    labels.push(`Buchungsliste Konto ${accLast4(account.iban)}`);
    try{
      const receipts=await accBuildReceiptsPdf(account);
      if(receipts){parts.push(receipts);labels.push(`Gestempelte Belege Konto ${accLast4(account.iban)}`);receiptCount++}
    }catch(err){warnings.push(`Konto ${accLast4(account.iban)}: ${err.message||err}`)}
  }
  return {parts,labels,warnings,receiptCount};
}
/* Eine einzelne PDF für den jeweils gewählten Modus (Export und Vorschau) */
async function buildModePdf(contact){
  const st=S();const mode=(st&&st.mode)||'summary';
  const cover=await buildCover(contact);
  if(mode==='summary'){
    const bytes=await accMergePdfs([cover,await accBuildSummaryPdf()].filter(Boolean));
    return {bytes,labels:[...(cover?['Anschreiben']:[]),'Gesamtübersicht'],warnings:[]};
  }
  if(mode==='lists'){
    const rep=accReport();const x=[],labels=[];
    for(const a of rep.accounts||[]){x.push(await accBuildAccountPdf(a));labels.push(`Buchungsliste Konto ${accLast4(a.iban)}`)}
    if(!x.length)throw new Error('Keine Konten für die Rechnungslegung vorhanden.');
    return {bytes:await accMergePdfs([cover,...x].filter(Boolean)),labels:[...(cover?['Anschreiben']:[]),...labels],warnings:[]};
  }
  if(mode==='receipts'){
    const rep=accReport();const x=[],labels=[],warnings=[];
    for(const a of rep.accounts||[]){
      try{const b=await accBuildReceiptsPdf(a);if(b){x.push(b);labels.push(`Gestempelte Belege Konto ${accLast4(a.iban)}`)}}
      catch(err){warnings.push(`Konto ${accLast4(a.iban)}: ${err.message||err}`)}
    }
    if(!x.length)throw new Error(warnings[0]||'Keine verfügbaren gestempelten Belege.');
    return {bytes:await accMergePdfs([cover,...x].filter(Boolean)),labels:[...(cover?['Anschreiben']:[]),...labels],warnings};
  }
  /* full: alles in EINER PDF - Anschreiben, Vermögensübersicht, Buchungslisten, gestempelte Belege, kompatible Anlagen */
  const core=await buildCoreParts();
  const at=st.attachmentOutput==='combined'?await materializeAttachments():[];
  const bytes=await accMergePdfs([cover,...core.parts,...at.map(x=>x.bytes)].filter(Boolean));
  const labels=[...(cover?['Anschreiben']:[]),...core.labels,...at.map(x=>`Anlage: ${x.name}`)];
  return {bytes,labels,warnings:core.warnings,receiptCount:core.receiptCount};
}

/* ---------------------------------------------------------------
   3) Export "Vollständige Rechnungslegung" korrigieren:
      Ergebnis ist EINE PDF-Datei mit allen Dokumenten in der
      richtigen Reihenfolge. Nur bei "Getrennte Dateien" bzw. bei
      Einzelausgabe an mehrere Empfänger entsteht ein ZIP-Paket.
      Alle übrigen Modi laufen unverändert über den bisherigen
      Pfad (dessen ZIP-Ausgabe jetzt ebenfalls funktioniert).
   --------------------------------------------------------------- */
const prevRun=window.accstdRun;
window.accstdRun=async function(){
  const st=S();
  if(!st||st.mode!=='full')return prevRun.apply(this,arguments);
  const originalRecipient=st.recipient,originalSelected=new Set(st.selected||[]);
  try{
    if(st.recipient==='addressbook'&&!(st.selected&&st.selected.size)){
      toast('Bitte mindestens einen Empfänger auswählen oder eine andere Empfängerart verwenden.');
      return;
    }
    const body=document.getElementById('modalBody');
    try{window.__workToast&&window.__workToast.start('acc-export-full',{title:'Export: Rechnungslegung',message:'Vollständige Rechnungslegung wird erstellt …',progress:.12});}catch(_e){}
    const recipients=st.recipient==='addressbook'?selectedContacts():[];
    // Dateinamens-Kennzeichnung "s": eigene Unterschrift entweder im Anschreiben (ownSignature)
    // oder als digitale Signatur am Formular-/Paketende (signatureMode==='digital').
    const stHasOwnSignature=st.ownSignature===true||st.signatureMode==='digital';
    const mainName=`${withSignatureSuffix(modeBaseName('full'),stHasOwnSignature)}.pdf`;
    let outName=mainName,parts=[],warnings=[],bccRecipients=[];
    if(recipients.length>1&&st.bulkStrategy==='bcc'){bccRecipients=recipients;st.recipient='blank'}
    if(recipients.length>1&&st.bulkStrategy!=='bcc'){
      /* Einzelne Ausgabe je Empfänger: je Empfänger eine Gesamt-PDF in einem eigenen Ordner */
      const core=await buildCoreParts();warnings=[...core.warnings];
      if(!core.receiptCount)warnings.push('Es konnten keine gestempelten Belege eingebunden werden. Bitte die Originalbelege in Schritt 4 erneut auswählen.');
      const combinedAt=st.attachmentOutput==='combined'?await materializeAttachments():[];
      const separateAt=st.attachmentOutput==='separate'?await materializeAttachments():[];
      const entries=[];
      for(const contact of recipients){
        const cover=await buildCover(contact);
        const bytes=await accMergePdfs([cover,...core.parts,...combinedAt.map(x=>x.bytes)].filter(Boolean));
        const folder=String(contactName(contact)).replace(/[\/:*?"<>|]+/g,'-').replace(/\s+/g,' ').trim().slice(0,80)||'Empfänger';
        entries.push({name:`${folder}/${mainName}`,bytes});
        for(const x of separateAt)entries.push({name:`${folder}/${x.name}`,bytes:x.bytes});
      }
      outName=`${withSignatureSuffix(`${modeBaseName('full')} – ${recipients.length} Empfänger`,stHasOwnSignature)}.zip`;
      downloadZip(entries,outName);
      parts=recipients.map(c=>`Gesamt-PDF für ${contactName(c)}`);
    }else{
      const chosen=recipients[0]||null;
      const r=await buildModePdf(chosen);
      warnings=[...(r.warnings||[])];
      if(!r.receiptCount)warnings.push('Es konnten keine gestempelten Belege eingebunden werden. Bitte die Originalbelege in Schritt 4 erneut auswählen.');
      const separateAt=st.attachmentOutput==='separate'?await materializeAttachments():[];
      if(separateAt.length){
        outName=mainName.replace(/\.pdf$/i,'.zip');
        downloadZip([{name:mainName,bytes:r.bytes},...separateAt],outName);
      }else{
        accDownload(r.bytes,mainName);
      }
      parts=r.labels;
    }
    st.recipient=originalRecipient;st.selected=originalSelected;
    closeModal();
    if(warnings.length)accToast('Hinweis: '+warnings[0]);
    const chosen=recipients[0]||null;
    const eo=getExportOptions('accounting');
    eo.recipientType=originalRecipient==='court'?'court':originalRecipient==='blank'?'manual':'contact';
    eo.recipientContactKey=chosen?contactKey(chosen):'';
    eo.recipientEmail=(chosen&&chosen.email)||'';
    eo.recipientFax=(chosen&&chosen.fax)||'';
    eo.subject=st.subject||'Rechnungslegung';
    if(bccRecipients.length)eo.bcc=bccRecipients.map(c=>c.email).filter(Boolean).join(', ');
    state.ui=state.ui||{};state.ui.exportOptions=state.ui.exportOptions||{};
    state.ui.exportOptions.accounting=eo;
    if(typeof showPostExportDialog==='function'){
      try{window.__workToast&&window.__workToast.success('acc-export-full','Vollständige Rechnungslegung erstellt.',{title:'Export: Rechnungslegung'});}catch(_e){}
      setTimeout(()=>showPostExportDialog(eo,{id:'accounting',title:'Rechnungslegung'},{pages:0,parts:parts.map(label=>({label,pages:'—'})),cfg:{filename:outName.replace(/\.(pdf|zip)$/i,''),subject:eo.subject}}),250);
    }
  }catch(err){
    st.recipient=originalRecipient;st.selected=originalSelected;
    console.error(err);
    try{window.__workToast&&window.__workToast.error('acc-export-full','Export konnte nicht erstellt werden: '+(err.message||err),{title:'Export: Rechnungslegung'});}catch(_e){}
    toast('Export konnte nicht erstellt werden: '+(err.message||err),{type:'error'});
    if(typeof window.__openAccountingExportV15730==='function')window.__openAccountingExportV15730();
  }
};

/* PDF-Vorschau wie im Standard-Exportdialog */
window.accstdPreviewV15738=async function(){
  const st=S();if(!st)return;
  const btn=document.getElementById('accstdPreviewBtn');
  if(btn){btn.disabled=true;btn.textContent='Vorschau wird erstellt …'}
  try{
    const r=await buildModePdf(selectedContacts()[0]||null);
    const url=URL.createObjectURL(new Blob([r.bytes],{type:'application/pdf'}));
    const w=window.open(url,'_blank');
    if(!w)accDownload(r.bytes,`${modeBaseName(st.mode)} Vorschau.pdf`);
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(err){
    console.error(err);
    toast('Vorschau konnte nicht erstellt werden: '+(err.message||err));
  }finally{
    const b=document.getElementById('accstdPreviewBtn');
    if(b){b.disabled=false;b.textContent='PDF-Vorschau'}
  }
};

/* ---------------------------------------------------------------
   4) Dialog optisch exakt an das Standard-Exportmenü angleichen
      (Einleitung, Modusbeschreibung, Dateiendung im Überblick,
      Abschnitt "Ausgabe der Anlagen", Fußzeile mit PDF-Vorschau).
   --------------------------------------------------------------- */
function polish(){
  const body=document.getElementById('modalBody');
  const title=document.getElementById('modalTitle');
  if(!body||!/^Export: Rechnungslegung$/i.test((title&&title.textContent)||''))return;
  if(!body.querySelector('.accstd-modes'))return;
  const st=S();

  const intro=[...body.children].find(x=>x.tagName==='P');
  const introText='Wähle die gewünschte Ausgabeart. Die Einstellungen können für jedes Dokument gespeichert werden.';
  if(intro&&intro.textContent!==introText)intro.textContent=introText;

  body.querySelectorAll('.accstd-modes .export-choice').forEach(btn=>{
    if(/accstdMode\('full'/.test(btn.getAttribute('onclick')||'')){
      const small=btn.querySelector('small');
      const t='Anschreiben, Vermögensübersicht, Buchungslisten und gestempelte Belege in einer PDF-Datei.';
      if(small&&small.textContent!==t)small.textContent=t;
    }
  });

  if(st){
    const summary=body.querySelector('.export-summary');
    if(summary){
      const many=st.recipient==='addressbook'&&((st.selected&&st.selected.size)||0)>1&&st.bulkStrategy!=='bcc';
      const zip=many||(st.attachmentOutput==='separate'&&(st.attachments||[]).length>0);
      const desired=zip?'zip':'pdf';
      const fixed=summary.innerHTML.replace(/(Dateiname:<\/strong>[^<]*)\.(pdf|zip)/,(m,a)=>`${a}.${desired}`);
      if(fixed!==summary.innerHTML)summary.innerHTML=fixed;
    }
  }

  const outputSec=[...body.querySelectorAll('.accstd-section')].find(s=>/Ausgabe der Anlagen/i.test((s.querySelector('h4')&&s.querySelector('h4').textContent)||''));
  if(outputSec){
    if(!outputSec.querySelector('.accstd-output-intro')){
      const p=document.createElement('p');
      p.className='accstd-output-intro';
      p.textContent='Lege fest, ob kompatible Anlagen an die erzeugte PDF angefügt oder Hauptdokument und Anlagen getrennt in einem ZIP-Paket ausgegeben werden.';
      const h=outputSec.querySelector('h4');
      if(h)h.after(p);else outputSec.prepend(p);
    }
    const smalls=outputSec.querySelectorAll('.accstd-output-options small');
    const t0='PDFs, Bilder und Archivfassungen werden in der festgelegten Reihenfolge angefügt.';
    const t1='Hauptdokument und Anlagen werden gemeinsam als ZIP ausgegeben und bleiben eigenständige Dateien.';
    if(smalls[0]&&smalls[0].textContent!==t0)smalls[0].textContent=t0;
    if(smalls[1]&&smalls[1].textContent!==t1)smalls[1].textContent=t1;
    let sum=outputSec.querySelector('.accstd-attachment-summary');
    if(!sum){sum=document.createElement('div');sum.className='accstd-attachment-summary';outputSec.appendChild(sum)}
    const list=(st&&st.attachments)||[];
    const archives=list.filter(a=>a.type==='archive').length;
    const txt=`${list.length} Anlage(n) · ${archives} Archivfassung(en) · ${list.length} PDF-kompatibel`;
    if(sum.textContent!==txt)sum.textContent=txt;
  }

  const footer=body.querySelector('.accstd-footer');
  if(footer&&footer.dataset.v15738!=='1'){
    footer.dataset.v15738='1';
    footer.innerHTML='<button type="button" id="accstdPreviewBtn" class="btn light" onclick="accstdPreviewV15738()">PDF-Vorschau</button><button type="button" class="btn" onclick="accstdRun()">Export erstellen</button><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button>';
  }
}

const prevOpen=window.__openAccountingExportV15730;
if(typeof prevOpen==='function'){
  const wrapped=function(){
    const r=prevOpen.apply(this,arguments);
    requestAnimationFrame(()=>{try{polish()}catch(_e){} requestAnimationFrame(()=>{try{polish()}catch(_e){}})});
    return r;
  };
  window.__openAccountingExportV15730=wrapped;
  window.accOpenExportDialog=wrapped;
  try{accOpenExportDialog=wrapped}catch(_e){}
}
(function startObserver(){
  const attach=()=>{
    const body=document.getElementById('modalBody');
    if(!body)return;
    new MutationObserver(()=>{try{polish()}catch(_e){}}).observe(body,{childList:true,subtree:true});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach,{once:true});
  else attach();
})();

setTimeout(()=>{
  try{
    document.title=document.title.replace(/v1\.57\.\d+\b/,`v${VERSION}`);
    /* Stand der Rechnungslegung kommt aus dem Katalog (Kuratierung 23.08.2026). */
  }catch(_e){}
  console.info('Version '+VERSION+': Rechnungslegungs-Exportmenü an das Standardmenü angeglichen; „Vollständige Rechnungslegung“ erzeugt eine einzelne Gesamt-PDF inkl. Buchungslisten und gestempelter Belege; ZIP-Ausgabe repariert.');
},0);
})();
