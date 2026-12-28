
(function(){
  'use strict';
  const ID='care_application_person';
  /* Erneute, eindeutig versionierte Migration für vorhandene lokale Stände: Der
     Betreuungsantrag der betreuten Person startet mit der Druckansicht. */
  try{
    ensureExportOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    if(!state.ui.__careApplicationPersonPrintDefaultV223){
      exp.print=true;
      exp.defaultMode='print';
      state.ui.__careApplicationPersonPrintDefaultV223=true;
      saveState();
    }
  }catch(_e){}

  /* Nicht nur migrieren, sondern die dokumentfachliche Vorgabe auch beim Lesen erzwingen.
     So kann kein historischer Local-Storage-Wert „Originalvorlage" erneut in den Dialog gelangen. */
  const previousGetExportOptions=window.getExportOptions||getExportOptions;
  const personPrintGetExportOptions=function(id){
    const options=previousGetExportOptions(id);
    if(id===ID){
      options.print=true;
      options.letterhead=false;
      options.original=false;
      options.defaultMode='print';
      options.originalTemplateReady=false;
    }
    return options;
  };
  window.getExportOptions=personPrintGetExportOptions;
  getExportOptions=personPrintGetExportOptions;
})();
