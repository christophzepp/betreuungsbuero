
/* Anfangsbericht: verbindliche Dokumentinformationen und Exportvorgaben.
   Die kombinierte Ausgabe verwendet als Formularbestandteil wirklich die ausgefuellte
   eingebettete Originalvorlage und nicht nur eine entsprechend beschriftete Druckfassung. */
(()=>{
  'use strict';
  const ID='initial';

  function applyInitialReportMetadataV252(){
    /* Vorlagenrunde 24.08.2026 (Nutzerentscheid): der Anfangsbericht laeuft jetzt auf dem Vordruck
       F 4389 der ordentlichen Gerichtsbarkeit Brandenburg, Stand 02/2026 - dieselbe Formularreihe,
       ohne festen Briefkopf und mit sechs Fragen mehr als die vorherige Mainzer Fassung. */
    const values={
      title:'Anfangsbericht',
      template:'F 4389 Anfangsbericht.pdf',
      templateDate:'02/2026',
      pages:'5 Seite(n)',
      author:'Ordentliche Gerichtsbarkeit Brandenburg (Vordruckreihe F)',
      authority:'Betreuungsgericht',
      sourceUrl:'https://ordentliche-gerichtsbarkeit.brandenburg.de/sixcms/media.php/9/F_4389_Anfangsbericht_Stand_02_26.pdf',
      sourceLabel:'Formularsammlung der ordentlichen Gerichtsbarkeit Brandenburg'
    };
    const definition=REPORTS.find(item=>item.id===ID);
    if(definition)Object.assign(definition,values);
    try{
      const catalogDefinition=V159?.catalog?.find(item=>item.id===ID);
      if(catalogDefinition)Object.assign(catalogDefinition,values);
    }catch(_error){}
    try{
      const template=OFFICIAL_PDF_TEMPLATES?.[ID];
      /* Die Freigabe entscheidet sich weiter unten daran, ob eine Koordinatenkarte vorliegt -
         hier wird sie nicht mehr pauschal gesetzt. */
      if(template)Object.assign(template,{title:'Anfangsbericht',version:'Stand 02/2026',pages:5,authority:'Betreuungsgericht'});
    }catch(_error){}
  }

  function applyInitialReportOptionsV252(){
    applyInitialReportMetadataV252();
    state.ui=state.ui||{};
    state.ui.exportOptions=state.ui.exportOptions||{};
    state.ui.documentOptions=state.ui.documentOptions||{};
    state.ui.phase3=state.ui.phase3||{};
    const exportOptions=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    Object.assign(exportOptions,{
      print:true,
      letterhead:false,
      original:true,
      combined:true,
      defaultMode:'original'
    });
    const documentOptions=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    Object.assign(documentOptions,{
      signatureId:'caregiver',
      ownSignature:true,
      combinedLetterStyle:'letterhead',
      combinedFormStyle:'original'
    });
    const packageOptions=state.ui.phase3[ID]||(state.ui.phase3[ID]={});
    Object.assign(packageOptions,{
      letterStyle:'letterhead',
      formStyle:'original',
      /* Die Betreuer-Unterschrift gehoert in das Dokument. Kein zusaetzliches,
         fachlich nicht angefordertes Unterschriftenblatt ans Paket anhaengen. */
      formSignature:'none'
    });
  }

  applyInitialReportOptionsV252();
  try{saveState()}catch(_error){}

  const priorGetExportOptionsV252=window.getExportOptions||getExportOptions;
  const initialGetExportOptionsV252=function(id){
    if(id===ID)applyInitialReportOptionsV252();
    const options=priorGetExportOptionsV252.apply(this,arguments);
    if(id===ID)Object.assign(options,{
      print:true,
      letterhead:false,
      original:true,
      combined:true,
      defaultMode:'original',
      originalTemplateReady:true
    });
    return options;
  };
  window.getExportOptions=initialGetExportOptionsV252;
  try{getExportOptions=initialGetExportOptionsV252}catch(_error){}

  const priorGetDocumentOptionsV252=window.getDocumentOptions||getDocumentOptions;
  const initialGetDocumentOptionsV252=function(id){
    if(id===ID)applyInitialReportOptionsV252();
    const options=priorGetDocumentOptionsV252.apply(this,arguments);
    if(id===ID)Object.assign(options,{
      signatureId:'caregiver',
      signatureBlank:false,
      ownSignature:true,
      combinedLetterStyle:'letterhead',
      combinedFormStyle:'original'
    });
    return options;
  };
  window.getDocumentOptions=initialGetDocumentOptionsV252;
  try{getDocumentOptions=initialGetDocumentOptionsV252}catch(_error){}

  const priorPhase3ConfigV252=window.phase3Config||phase3Config;
  const initialPhase3ConfigV252=function(id=currentReport){
    const config=priorPhase3ConfigV252.apply(this,arguments);
    if(id===ID)Object.assign(config,{letterStyle:'letterhead',formStyle:'original',formSignature:'none'});
    return config;
  };
  window.phase3Config=initialPhase3ConfigV252;
  try{phase3Config=initialPhase3ConfigV252}catch(_error){}

  const priorSavePhase3ConfigV252=window.savePhase3ConfigFromDialog||savePhase3ConfigFromDialog;
  const initialSavePhase3ConfigV252=function(){
    const config=priorSavePhase3ConfigV252.apply(this,arguments);
    if(currentReport===ID){
      const saved=state.ui.phase3[ID]||(state.ui.phase3[ID]={});
      saved.letterStyle='letterhead';
      saved.formStyle='original';
      saved.formSignature='none';
      config.letterStyle='letterhead';
      config.formStyle='original';
      config.formSignature='none';
      try{saveState()}catch(_error){}
    }
    return config;
  };
  window.savePhase3ConfigFromDialog=initialSavePhase3ConfigV252;
  try{savePhase3ConfigFromDialog=initialSavePhase3ConfigV252}catch(_error){}

  let initialExportObserverV252=null;

  function installOriginalFormStyleOptionV252(){
    if(currentReport!==ID)return;
    document.querySelectorAll('#phase3FormStyle').forEach(select=>{
      if(!select.querySelector('option[value="original"]'))select.add(new Option('Originalvorlage','original'));
      select.value='original';
    });
    const enforceDocumentSignatureOnly=()=>{
      if(currentReport!==ID)return;
      document.querySelectorAll('#phase3FormSignature').forEach(packageSignature=>{
        packageSignature.value='none';
        packageSignature.disabled=true;
        packageSignature.title='Die Betreuer-Unterschrift wird im Dokument eingefuegt; es wird keine zusaetzliche Signaturseite erzeugt.';
      });
    };
    enforceDocumentSignatureOnly();
    queueMicrotask(enforceDocumentSignatureOnly);
    requestAnimationFrame(enforceDocumentSignatureOnly);
    setTimeout(enforceDocumentSignatureOnly,0);
    setTimeout(enforceDocumentSignatureOnly,150);
    setTimeout(enforceDocumentSignatureOnly,300);
    setTimeout(enforceDocumentSignatureOnly,550);
  }

  function watchInitialExportDialogV252(){
    if(initialExportObserverV252)initialExportObserverV252.disconnect();
    initialExportObserverV252=null;
    if(currentReport!==ID)return;
    const body=document.getElementById('modalBody');
    if(!body)return;
    initialExportObserverV252=new MutationObserver(()=>installOriginalFormStyleOptionV252());
    initialExportObserverV252.observe(body,{childList:true,subtree:true});
    installOriginalFormStyleOptionV252();
  }

  const priorCombinedBoxV252=window.phase3CombinedBoxHTML||phase3CombinedBoxHTML;
  const initialCombinedBoxV252=function(){
    const html=priorCombinedBoxV252.apply(this,arguments);
    if(currentReport!==ID)return html;
    return html
      .replace(/(<select id="phase3FormStyle"[^>]*>)[\s\S]*?(<\/select>)/,
        '$1<option value="print">Druckversion</option><option value="letterhead">Briefkopf</option><option value="original" selected>Originalvorlage</option>$2')
      .replace(/(<select id="phase3FormSignature"[^>]*>)[\s\S]*?(<\/select>)/,
        '$1<option value="none" selected>keine zusätzliche Unterschrift</option><option value="additional">digitale Unterschrift als zusätzlicher Signaturblock</option><option value="placeholder">leerer Platzhalter zur späteren Signatur</option>$2');
  };
  window.phase3CombinedBoxHTML=initialCombinedBoxV252;
  try{phase3CombinedBoxHTML=initialCombinedBoxV252}catch(_error){}

  const priorShowDocumentInfoV252=window.showDocumentInfo||showDocumentInfo;
  const initialShowDocumentInfoV252=function(id){
    if(id===ID)applyInitialReportOptionsV252();
    const result=priorShowDocumentInfoV252.apply(this,arguments);
    if(id!==ID)return result;
    /* Warum die Briefkopfversion hier gesperrt ist (nachgetragen 24.08.2026, weil die Begruendung
       nirgends festgehalten war): Der Block setzt zusammen mit der Sperre auch die Standardausgabe
       und den Formularbestandteil der kombinierten Ausgabe auf 'original'. Die Absicht ist also,
       dass der Anfangsbericht das Gericht immer auf dem amtlichen Vordruck erreicht und nie als
       nachgebauter Geschaeftsbrief. Das haengt NICHT am eingedruckten Briefkopf der frueheren
       Mainzer Fassung und gilt darum auch fuer den Brandenburger Vordruck mit leerem Briefkopf. */
    const letterhead=document.getElementById('docExport_letterhead');
    if(letterhead){
      letterhead.checked=false;
      letterhead.disabled=true;
      const note=letterhead.closest('.export-mode-check')?.querySelector('small');
      if(note)note.textContent='Für dieses Dokument nicht verfügbar.';
    }
    const formStyle=document.getElementById('docCombinedFormStyle');
    if(formStyle){
      formStyle.innerHTML='<option value="print">Druckversion</option><option value="letterhead">Briefkopf</option><option value="original">Originalvorlage</option>';
      formStyle.value='original';
    }
    const defaultMode=document.getElementById('docExportDefault');
    if(defaultMode)defaultMode.value='original';
    const signature=document.getElementById('docSignaturePick');
    if(signature)signature.value='caregiver';
    window.__refreshDocumentSignatureExplanation?.('caregiver');
    return result;
  };
  window.showDocumentInfo=initialShowDocumentInfoV252;
  try{showDocumentInfo=initialShowDocumentInfoV252}catch(_error){}

  const priorSaveDocumentInfoV252=window.saveDocumentInfoOptions||saveDocumentInfoOptions;
  const initialSaveDocumentInfoV252=function(id){
    const result=priorSaveDocumentInfoV252.apply(this,arguments);
    if(id===ID){
      applyInitialReportOptionsV252();
      try{saveState()}catch(_error){}
    }
    return result;
  };
  window.saveDocumentInfoOptions=initialSaveDocumentInfoV252;
  try{saveDocumentInfoOptions=initialSaveDocumentInfoV252}catch(_error){}

  const priorComponentBytesV252=window.phase3ComponentBytes||phase3ComponentBytes;
  const initialComponentBytesV252=async function(component,config){
    if(['current','archive'].includes(component?.type)&&component?.reportId===ID&&component?.formStyle==='original'){
      if(component.type==='archive')return phase3WithReportData(ID,component.data,async()=>(await createOfficialPdf(ID)).bytes);
      return (await createOfficialPdf(ID)).bytes;
    }
    return priorComponentBytesV252.apply(this,arguments);
  };
  window.phase3ComponentBytes=initialComponentBytesV252;
  try{phase3ComponentBytes=initialComponentBytesV252}catch(_error){}

  const priorRenderExportDialogV252=window.renderExportDialog||renderExportDialog;
  const initialRenderExportDialogV252=function(){
    const result=priorRenderExportDialogV252.apply(this,arguments);
    watchInitialExportDialogV252();
    return result;
  };
  window.renderExportDialog=initialRenderExportDialogV252;
  try{renderExportDialog=initialRenderExportDialogV252}catch(_error){}
})();
