
(function(){
  'use strict';
  const ID='care_application_zepp';

  /* Aus dem bisherigen personenbezogenen Arbeitstitel wird die allgemein verständliche
     Dokumentbezeichnung. Die Reihenfolge in REPORTS ist zugleich die Reihenfolge aller
     Navigations- und Auswahllisten. */
  const report=REPORTS.find(item=>item.id===ID);
  if(report)Object.assign(report,{
    title:'Betreuungsantrag Betreuer',
    template:'--',
    templateDate:'--',
    pages:'1 Seite(n)',
    author:'Betreuungsbüro',
    authority:'Betreuungsgericht'
  });
  const oldIndex=REPORTS.findIndex(item=>item.id===ID);
  if(oldIndex>=0){
    const [caregiverApplication]=REPORTS.splice(oldIndex,1);
    const personIndex=REPORTS.findIndex(item=>item.id==='care_application_person');
    REPORTS.splice(personIndex>=0?personIndex+1:REPORTS.length,0,caregiverApplication);
  }

  /* Die alte amtliche PDF ist für diese kuratierte Arbeitsfassung kein Exportziel mehr. */
  try{
    if(OFFICIAL_PDF_TEMPLATES[ID]){OFFICIAL_PDF_TEMPLATES[ID].ready=false;OFFICIAL_PDF_TEMPLATES[ID].note='Bewusst abgelöst: Eine kuratierte Arbeitsfassung ersetzt diesen Vordruck; die Altvorlage wird nicht mehr als Exportziel angeboten.';}
    document.getElementById('tpl_v159_care_application_zepp')?.remove();
  }catch(_e){}

  /* Einmalige Migration der Dokumentstandards; spätere bewusste Änderungen bleiben erhalten. */
  try{
    ensureExportOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    if(!state.ui.__careApplicationCaregiverExportDefaultsV222){
      exp.letterhead=true;
      exp.original=false;
      exp.defaultMode='letterhead';
      state.ui.__careApplicationCaregiverExportDefaultsV222=true;
    }
    ensureDocumentOptions();
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    if(!state.ui.__careApplicationCaregiverSignatureDefaultV222){
      doc.signatureId='caregiver';
      doc.ownSignature=true;
      state.ui.__careApplicationCaregiverSignatureDefaultV222=true;
    }
    saveState();
  }catch(_e){}
})();
