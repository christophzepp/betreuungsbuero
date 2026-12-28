
(function(){
  'use strict';
  const ID='care_application_person';

  /* Dokumentbezogene Stammdaten: Die bearbeitete Arbeitsfassung hat bewusst keine
     auswählbare Original-PDF. Der eingebettete Altbestand wird deshalb auch aus dem
     laufenden Dokument entfernt und nicht länger als verfügbare Vorlage ausgewiesen. */
  const report=REPORTS.find(item=>item.id===ID);
  if(report)Object.assign(report,{
    title:'Betreuungsantrag Betreuter',
    template:'--',
    templateDate:'--',
    pages:'1 Seite(n)',
    author:'Betreuungsbüro',
    authority:'Betreuungsgericht'
  });
  try{
    if(OFFICIAL_PDF_TEMPLATES[ID]){OFFICIAL_PDF_TEMPLATES[ID].ready=false;OFFICIAL_PDF_TEMPLATES[ID].note='Bewusst abgelöst: Eine kuratierte Arbeitsfassung ersetzt diesen Vordruck; die Altvorlage wird nicht mehr als Exportziel angeboten.';}
    document.getElementById('tpl_v159_care_application_person')?.remove();
  }catch(_e){}

  /* Die gewünschten Vorgaben einmalig auch für bereits vorhandene lokale Daten setzen.
     Eine später bewusst ausgewählte konkrete Unterschrift wird dabei nicht überschrieben. */
  try{
    ensureExportOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    if(!state.ui.__careApplicationPersonPrintOnlyV221){
      exp.print=true;
      exp.letterhead=false;
      exp.original=false;
      exp.combined=true;
      exp.defaultMode='print';
      exp.recipientType='court';
      state.ui.__careApplicationPersonPrintOnlyV221=true;
    }
    ensureDocumentOptions();
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    if(!state.ui.__careApplicationPersonNoEndSignatureV221){
      doc.signatureId='none';
      doc.ownSignature=false;
      doc.foreignSignatures=0;
      doc.combinedFormStyle='print';
      state.ui.__careApplicationPersonNoEndSignatureV221=true;
    }
    state.ui.phase3=state.ui.phase3||{};
    const packageOptions=state.ui.phase3[ID]||(state.ui.phase3[ID]={});
    if(!state.ui.__careApplicationPersonLetterSignatureV221){
      packageOptions.letterSignatureId='caregiver';
      packageOptions.letterSignature=true;
      state.ui.__careApplicationPersonLetterSignatureV221=true;
    }
    saveState();
  }catch(_e){}

  // Auch innerhalb des kombinierten Pakets bleibt das Formular eine Druckfassung. Der Briefkopf
  // gehört ausschließlich zum vorgeschalteten Anschreiben.
  const previousCombinedBox=window.phase3CombinedBoxHTML;
  if(typeof previousCombinedBox==='function'){
    window.phase3CombinedBoxHTML=function(){
      let html=previousCombinedBox.apply(this,arguments);
      if(currentReport===ID)html=html.replace(/(<select id="phase3FormStyle"[^>]*>[\s\S]*?<option value="letterhead")([^>]*>)/,'$1 disabled$2');
      return html;
    };
    try{phase3CombinedBoxHTML=window.phase3CombinedBoxHTML}catch(_e){}
  }

})();
