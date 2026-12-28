
(()=>{
'use strict';

const ACCOUNTING_ID='accounting';

function isStandardExportOpen(){
  const body=document.getElementById('modalBody');
  const title=document.getElementById('modalTitle')?.textContent||'';
  return currentReport!==ACCOUNTING_ID &&
    /^Export:/i.test(title) &&
    body &&
    body.dataset.accountingUnified!=='1';
}

function previewButton(){
  const body=document.getElementById('modalBody');
  if(!body)return null;
  return [...body.querySelectorAll('button')]
    .find(button=>button.textContent.trim()==='PDF-Vorschau')||null;
}

function updatePreviewButton(){
  if(!isStandardExportOpen())return;
  const button=previewButton();
  if(!button)return;

  const enabled=['print','letterhead','combined'].includes(activeExportMode);
  button.disabled=!enabled;
  button.title=enabled
    ? `PDF-Vorschau der Ausgabeart „${
        activeExportMode==='print'?'Druckansicht':
        activeExportMode==='letterhead'?'Briefkopfversion':
        'Anschreiben + Formular'
      }“`
    : 'Für diese Ausgabeart ist keine Standardvorschau verfügbar.';
}

function capturePackageFields(){
  const filename=document.getElementById('phase3Filename');
  if(!filename)return;

  try{
    if(typeof window.savePhase3ConfigFromDialog==='function'){
      window.savePhase3ConfigFromDialog();
    }else if(typeof savePhase3ConfigFromDialog==='function'){
      savePhase3ConfigFromDialog();
    }
  }catch(error){
    console.warn('Vorschau: Dialogfelder konnten nicht vollständig gesichert werden.',error);
  }
}

async function previewBytesForMode(mode){
  capturePackageFields();

  if(mode==='combined'){
    const result=await createCombinedPhase3Pdf();
    return {
      bytes:result.bytes,
      pages:result.pages||null,
      label:'Anschreiben + Formular'
    };
  }

  if(mode==='letterhead'){
    const cfg=phase3Config();
    const bytes=(currentReport==='free_document'&&typeof window.freeDocumentCreateRichPdf==='function')?await window.freeDocumentCreateRichPdf(true):await createLetterheadPdf(cfg);
    return {
      bytes,
      pages:1,
      label:'Briefkopfversion'
    };
  }

  if(mode==='print'){
    const cfg=phase3Config();
    const component={
      id:'current',
      type:'current',
      reportId:currentReport,
      label:REPORTS.find(item=>item.id===currentReport)?.title||'Dokument',
      enabled:true
    };
    let bytes=await phase3ComponentBytes(component,cfg);
    let pages=null;

    try{
      const pdf=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});
      pages=pdf.getPageCount();
    }catch(_error){}

    return {
      bytes,
      pages,
      label:'Druckansicht'
    };
  }

  throw new Error('Für die gewählte Ausgabeart ist keine PDF-Vorschau verfügbar.');
}

async function mergePreviewAttachments(result){
  if(typeof window.__docAttMaterializeAll!=='function' ||
     typeof window.__docAttMerge!=='function'){
    return result;
  }

  const entries=await window.__docAttMaterializeAll(currentReport);
  if(!entries?.length)return result;

  const merged=await window.__docAttMerge(result.bytes,entries);
  return {
    ...result,
    bytes:merged.bytes,
    pages:merged.pages||result.pages
  };
}

async function openStandardPreview(){
  if(!isStandardExportOpen())return;

  const mode=activeExportMode||'print';
  if(!['print','letterhead','combined'].includes(mode)){
    toast('Für diese Ausgabeart ist keine Standardvorschau verfügbar.');
    return;
  }

  let popup=null;
  // Bei mehreren angehakten Bulk-Empfängern spiegelt die Vorschau sonst nicht den tatsächlichen
  // Empfänger des Exports wider (leeres Adressfeld statt Platzhalter/erstem Empfänger).
  const bulkSnapshot=typeof window.bulkPreviewApply==='function'?window.bulkPreviewApply():null;
  try{
    popup=window.open('about:blank','_blank');
    if(popup){
      popup.document.write(
        '<!doctype html><html><head><meta charset="utf-8">'+
        '<title>PDF-Vorschau wird erstellt …</title></head>'+
        '<body style="font-family:Arial,sans-serif;padding:30px;color:#244f6d">'+
        'PDF-Vorschau wird erstellt …</body></html>'
      );
      popup.document.close();
    }

    toast('PDF-Vorschau wird erzeugt …');

    let result=await previewBytesForMode(mode);
    result=await mergePreviewAttachments(result);

    const blob=new Blob([result.bytes],{type:'application/pdf'});
    const url=URL.createObjectURL(blob);

    if(popup&&!popup.closed){
      popup.location.replace(url);
    }else{
      const link=document.createElement('a');
      link.href=url;
      link.target='_blank';
      link.rel='noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    setTimeout(()=>URL.revokeObjectURL(url),300000);

    toast(
      result.pages
        ? `${result.label}-Vorschau mit ${result.pages} Seite(n) geöffnet.`
        : `${result.label}-Vorschau geöffnet.`
    );
  }catch(error){
    console.error(error);
    if(popup&&!popup.closed)popup.close();
    toast('PDF-Vorschau fehlgeschlagen: '+(error?.message||error));
  }finally{
    if(bulkSnapshot&&typeof window.bulkPreviewRestore==='function')window.bulkPreviewRestore(bulkSnapshot);
  }
}

window.previewStandardExportV15765=openStandardPreview;

/* Den vorhandenen Inline-Aufruf zentral auf die aktive Ausgabeart umleiten. */
const previousPreview=window.previewCombinedPhase3;
window.previewCombinedPhase3=async function(){
  if(isStandardExportOpen()){
    return openStandardPreview();
  }
  return previousPreview.apply(this,arguments);
};
try{previewCombinedPhase3=window.previewCombinedPhase3}catch(_error){}

/* Moduswechsel: Vorschauzustand unmittelbar aktualisieren. */
const previousSelect=window.selectExportMode;
window.selectExportMode=function(mode){
  const result=previousSelect.apply(this,arguments);
  queueMicrotask(updatePreviewButton);
  requestAnimationFrame(updatePreviewButton);
  setTimeout(updatePreviewButton,80);
  return result;
};
try{selectExportMode=window.selectExportMode}catch(_error){}

/* Öffnen und Neurendern des Standarddialogs ebenfalls abdecken. */
for(const name of ['openExportDialog','renderExportDialog']){
  const previous=window[name];
  if(typeof previous!=='function'||previous.__v15765Wrapped)continue;

  const wrapped=function(){
    const result=previous.apply(this,arguments);
    queueMicrotask(updatePreviewButton);
    requestAnimationFrame(updatePreviewButton);
    setTimeout(updatePreviewButton,80);
    return result;
  };
  wrapped.__v15765Wrapped=true;
  window[name]=wrapped;
  try{eval(name+'=window[name]')}catch(_error){}
}

/* Falls spätere Renderer den Footer ersetzen, erneut synchronisieren. */
const modal=document.getElementById('modal');
if(modal){
  // updatePreviewButton() schreibt selbst "disabled" auf den PDF-Vorschau-Button.
  // Ohne Abschalten während des eigenen Schreibvorgangs beobachtet dieser
  // MutationObserver seine eigene Änderung erneut und ruft sich damit
  // unbegrenzt selbst wieder auf (Ursache für den Einfriere-Fehler beim
  // Export von PDF-Vorlagen). Daher: kurz trennen, schreiben, wieder verbinden.
  const previewButtonObserver=new MutationObserver(()=>{
    previewButtonObserver.disconnect();
    try{updatePreviewButton()}finally{
      previewButtonObserver.observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class','disabled']});
    }
  });
  previewButtonObserver.observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class','disabled']});
}

document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.70');
console.info('Version 1.57.65: Standard-PDF-Vorschau für Druckansicht, Briefkopf und Paket aktiviert.');
})();
