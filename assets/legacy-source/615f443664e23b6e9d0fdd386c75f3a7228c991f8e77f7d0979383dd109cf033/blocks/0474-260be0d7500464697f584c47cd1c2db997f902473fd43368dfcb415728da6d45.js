
(function(){
  'use strict';
  const ID='care_application_zepp';
  /* Versionierte Korrektur auch für lokale Stände, welche die ältere Migration bereits
     durchlaufen haben: Briefkopfversion und Fallbetreuer-Unterschrift sind die Vorgaben. */
  try{
    ensureExportOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    ensureDocumentOptions();
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    if(!state.ui.__careApplicationCaregiverDefaultsV224){
      exp.letterhead=true;
      exp.original=false;
      exp.defaultMode='letterhead';
      doc.signatureId='caregiver';
      doc.ownSignature=true;
      state.ui.__careApplicationCaregiverDefaultsV224=true;
      saveState();
    }
  }catch(_e){}

  /* Historische Katalogwerte dürfen die kuratierte Vorgabe nicht wieder auf
     „Originalvorlage" zurücksetzen. Die Briefkopfversion wird deshalb auch beim Lesen
     der Exportoptionen für dieses Dokument verbindlich zurückgegeben. */
  const previousGetExportOptions=window.getExportOptions||getExportOptions;
  const caregiverLetterheadGetExportOptions=function(id){
    const options=previousGetExportOptions(id);
    if(id===ID){
      options.print=true;
      options.letterhead=true;
      options.original=false;
      options.defaultMode='letterhead';
      options.originalTemplateReady=false;
    }
    return options;
  };
  window.getExportOptions=caregiverLetterheadGetExportOptions;
  getExportOptions=caregiverLetterheadGetExportOptions;
})();
