
/* Der Betreuerwechsel der betreuten Person verwendet nur noch eine fachlich benannte
   Eingabeebene. Die vier AcroForm-Felder bleiben unsichtbare Exportziele der amtlichen
   Vorlage und werden unmittelbar aus dieser Ebene befüllt. */
(()=>{
  'use strict';
  const ID='care_change_person';
  const PDF_IDS=['pdf_0001','pdf_0002','pdf_0003','pdf_0004'];
  /* Alt-Erkennung ohne Echtdaten im Quelltext (Name variabel, historischer Sitz als Anker). */
  const LEGACY_STATEMENT_PATTERN=/^Hiermit erkläre ich, dass ich mit der Übernahme meiner Betreuung durch Herrn .+, Marktplatz 8, 56346 St\. Goarshausen, einverstanden bin\.$/;

  const definition=REPORTS.find(item=>item.id===ID);
  if(definition){
    const caregiverApplication=REPORTS.find(item=>item.id==='care_application_zepp');
    Object.assign(definition,{
      title:'Betreuerwechsel Betreuter',
      icon:'BW-B',
      template:'--',
      templateDate:'--',
      author:'Betreuungsbüro',
      authority:'Betreuungsgericht'
    });
    /* Der 1.59-Katalog verwendet dynamische Gruppenkennungen wie "cat_01".
       Deshalb die Gruppe vom unmittelbar benachbarten Betreuerantrag übernehmen,
       statt die frühere Kennung "appointment" fest einzutragen. */
    definition.group=caregiverApplication?.group||definition.group||'cat_01';
    const oldIndex=REPORTS.findIndex(item=>item.id===ID);
    if(oldIndex>=0){
      const [careChangePerson]=REPORTS.splice(oldIndex,1);
      const caregiverApplicationIndex=REPORTS.findIndex(item=>item.id==='care_application_zepp');
      REPORTS.splice(caregiverApplicationIndex>=0?caregiverApplicationIndex+1:REPORTS.length,0,careChangePerson);
    }
  }
  try{REPORT_FILE_SHORT_NAMES[ID]='Betreuerwechsel Betreuter'}catch(_error){}

  /* Die eingebettete Altvorlage ist kein auswählbares Exportziel der kuratierten
     Arbeitsfassung. Sie bleibt technisch im Paket, wird aber als nicht verfügbar geführt. */
  try{
    if(OFFICIAL_PDF_TEMPLATES[ID]){OFFICIAL_PDF_TEMPLATES[ID].ready=false;OFFICIAL_PDF_TEMPLATES[ID].note='Bewusst abgelöst: Eine kuratierte Arbeitsfassung ersetzt diesen Vordruck; die Altvorlage wird nicht mehr als Exportziel angeboten.';}
  }catch(_error){}

  /* Versionierte Migration: Auch bereits vorhandene lokale Dokumentstände erhalten
     Druckansicht und Anschreiben + Formular als verfügbare Wege. Die allgemeinen
     zusätzlichen Unterschriftsbereiche bleiben ausgeschaltet; das fachliche Feld für
     die Unterschrift der erklärenden Person innerhalb des Formulars bleibt bestehen. */
  try{
    ensureExportOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    ensureDocumentOptions();
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    if(!state.ui.__careChangePersonDocumentDefaultsV234){
      exp.print=true;
      exp.letterhead=false;
      exp.original=false;
      exp.combined=true;
      exp.defaultMode='print';
      doc.signatureId='none';
      doc.ownSignature=false;
      doc.foreignSignatures=0;
      doc.combinedFormStyle='print';
      state.ui.__careChangePersonDocumentDefaultsV234=true;
      saveState();
    }
  }catch(_error){}

  /* V235 ist absichtlich ein neuer Migrationsschlüssel: V234 konnte in vorhandenen
     Browserständen bereits durch die Exportvorgaben gesetzt sein, bevor der gewünschte
     Unterschriftsstandard hinzukam. Deshalb wird der frühere Wert „Freilassen" einmalig
     zuverlässig auf „Kein Unterschriftsbereich" korrigiert. */
  try{
    ensureDocumentOptions();
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    if(!state.ui.__careChangePersonNoDocumentSignatureV235){
      doc.signatureId='none';
      doc.ownSignature=false;
      doc.foreignSignatures=0;
      state.ui.__careChangePersonNoDocumentSignatureV235=true;
      saveState();
    }
  }catch(_error){}

  /* Historische Local-Storage-Werte oder Kompatibilitätsschichten dürfen die beiden
     nicht verfügbaren Exportarten nicht erneut aktivieren. */
  const previousGetExportOptions=window.getExportOptions||getExportOptions;
  const careChangePersonGetExportOptions=function(id){
    const options=previousGetExportOptions(id);
    if(id===ID){
      options.print=true;
      options.letterhead=false;
      options.original=false;
      options.combined=true;
      options.defaultMode='print';
      options.originalTemplateReady=false;
    }
    return options;
  };
  window.getExportOptions=careChangePersonGetExportOptions;
  getExportOptions=careChangePersonGetExportOptions;

  SCHEMAS[ID]={sections:[{
    title:'Einverständniserklärung zum Betreuerwechsel',
    fields:[
      {id:'ccp_person_name',label:'Name der erklärenden Person',type:'text',required:true,sourcePath:'person.fullName'},
      {id:'ccp_birth_date',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},
      {id:'ccp_address',label:'Anschrift der erklärenden Person',type:'text',required:true,sourcePath:'person.address',full:true},
      {id:'ccp_statement',label:'Erklärung',type:'textarea',required:true,full:true,min:80,deriveKey:'careChangeConsentStatement'},
      {id:'ccp_place',label:'Ort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
      {id:'ccp_date',label:'Datum',type:'date',deriveKey:'todayIso'},
      {id:'ccp_signature_note',label:'Unterschrift der erklärenden Person',type:'signatureExternal',full:true,defaultValue:true,signer:'Erklärende Person',signatureRole:'external'}
    ]
  }]};

  function consentStatement(){
    const caregiver=typeof v159CareApplicationCaregiver==='function'?v159CareApplicationCaregiver():{};
    const responsible=String(caregiver?.description||'').trim()||'die für diesen Fall zuständige Betreuungsperson';
    return `Hiermit erkläre ich, dass ich mit der Übernahme meiner Betreuung durch ${responsible} einverstanden bin.`;
  }

  const previousMasterAutoValue=window.masterAutoValue||masterAutoValue;
  const careChangeMasterAutoValue=function(reportId,field){
    if(reportId===ID&&field?.deriveKey==='careChangeConsentStatement')return consentStatement();
    return previousMasterAutoValue(reportId,field);
  };
  window.masterAutoValue=careChangeMasterAutoValue;
  masterAutoValue=careChangeMasterAutoValue;

  function syncCuratedFields(){
    const report=state.reports?.[ID];
    if(!report)return false;
    state.ui=state.ui||{};
    report.fields=report.fields||{};
    let changed=false;
    const write=(fieldId,value,source='master')=>{
      if(isEmpty(value))return;
      const entry=report.fields[fieldId];
      if(entry?.value===value&&entry?.source===source)return;
      setReportValue(ID,fieldId,value,source,true,false);
      changed=true;
    };

    const oldStatement=report.fields.pdf_0004;
    if(isEmpty(report.fields.ccp_statement?.value)&&!isEmpty(oldStatement?.value)){
      report.fields.ccp_statement={...oldStatement};
      changed=true;
    }
    const fullAddress=sourcePathValue('person.address');
    const addressEntry=report.fields.ccp_address;
    if(!isEmpty(fullAddress)&&addressEntry?.value!==fullAddress&&(isEmpty(addressEntry?.value)||addressEntry?.source==='master'))write('ccp_address',fullAddress);
    const birthDate=sourcePathValue('person.birthDate');
    const birthEntry=report.fields.ccp_birth_date;
    if(!isEmpty(birthDate)&&birthEntry?.value!==birthDate&&(isEmpty(birthEntry?.value)||birthEntry?.source==='master'))write('ccp_birth_date',birthDate);
    const city=sourcePathValue('person.city');
    const placeEntry=report.fields.ccp_place;
    if(!isEmpty(city)&&placeEntry?.value!==city&&(isEmpty(placeEntry?.value)||placeEntry?.source==='master'||String(placeEntry?.value||'').trim()==='St. Goarshausen'))write('ccp_place',city);
    const today=new Date().toISOString().slice(0,10);
    const dateEntry=report.fields.ccp_date;
    if(dateEntry?.value!==today&&(isEmpty(dateEntry?.value)||dateEntry?.source==='master'))write('ccp_date',today);
    const desired=consentStatement(),statementEntry=report.fields.ccp_statement;
    if(desired&&statementEntry?.value!==desired&&(isEmpty(statementEntry?.value)||statementEntry?.source==='master'||LEGACY_STATEMENT_PATTERN.test(String(statementEntry?.value||'').trim())))write('ccp_statement',desired);

    if(!state.ui.__careChangePersonCuratedFieldsV232||PDF_IDS.some(fieldId=>fieldId in report.fields)){
      for(const fieldId of PDF_IDS)if(fieldId in report.fields){delete report.fields[fieldId];changed=true}
      state.ui.__careChangePersonCuratedFieldsV232=true;
      changed=true;
    }
    if(changed)saveState();
    return changed;
  }

  const previousSeedReport=window.seedReport||seedReport;
  const careChangeSeedReport=function(reportId){
    previousSeedReport(reportId);
    if(reportId===ID){
      syncCuratedFields();
      try{window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',false).then(()=>{
        if(syncCuratedFields()&&currentReport===ID)renderReport();
      }).catch(()=>{})}catch(_error){}
    }
  };
  window.seedReport=careChangeSeedReport;
  seedReport=careChangeSeedReport;

  /* v159FieldValue wird in einem späteren Skriptblock deklariert. Die Exportabbildung
     wird deshalb erst nach dem vollständigen Parsen der Single-File-App eingehängt;
     andernfalls bricht die gesamte nachfolgende Initialisierung vorzeitig ab. */
  const installCareChangeFieldValue=()=>{
    const previousFieldValue=window.v159FieldValue;
    if(typeof previousFieldValue!=='function'||previousFieldValue.__careChangePersonWrapper)return;
  const careChangeFieldValue=function(reportId,field){
    if(reportId===ID){
      if(field.id==='pdf_0001')return [reportFieldValue(ID,'ccp_person_name'),reportFieldValue(ID,'ccp_address')].filter(value=>!isEmpty(value)).join(', ');
      if(field.id==='pdf_0002')return [reportFieldValue(ID,'ccp_place'),v159GermanDate(reportFieldValue(ID,'ccp_date'))].filter(value=>!isEmpty(value)).join(', ');
      if(field.id==='pdf_0004')return reportFieldValue(ID,'ccp_statement');
    }
    return previousFieldValue(reportId,field);
  };
    careChangeFieldValue.__careChangePersonWrapper=true;
  window.v159FieldValue=careChangeFieldValue;
    try{v159FieldValue=careChangeFieldValue}catch(_error){}
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installCareChangeFieldValue,{once:true});
  else queueMicrotask(installCareChangeFieldValue);

  /* In diesem kurzen Erklaerungsdokument gibt es keinen Berichtszeitraum. */
  const previousRenderReportHeader=window.renderReportHeader||renderReportHeader;
  const careChangeRenderReportHeader=function(definition,report){
    const html=previousRenderReportHeader(definition,report);
    return definition?.id===ID?html.replace(/<div class="report-subtitle">[\s\S]*?<\/div>/,''):html;
  };
  window.renderReportHeader=careChangeRenderReportHeader;
  renderReportHeader=careChangeRenderReportHeader;

  /* Der Kopf wird an mehreren Stellen der Anwendung nachgerendert. Als letzte Sicherung
     entfernen wir den unmittelbar auf den Titel folgenden Zeitraum auch aus dem fertigen
     DOM. So bleibt er selbst bei späteren Empfänger-/Kopfzeilen-Wrappern verschwunden. */
  const previousRenderReport=window.renderReport||renderReport;
  const careChangeRenderReport=function(){
    const result=previousRenderReport.apply(this,arguments);
    if(currentReport===ID)document.querySelector('#printArea .report-title + .report-subtitle')?.remove();
    return result;
  };
  window.renderReport=careChangeRenderReport;
  renderReport=careChangeRenderReport;

  window.addEventListener('officeProfileReady',()=>{
    if(syncCuratedFields()&&currentReport===ID)renderReport();
  });
  window.addEventListener('caseCaregiverReady',()=>{
    if(syncCuratedFields()&&currentReport===ID)renderReport();
  });

  try{
    careChangeSeedReport(ID);
    const navRoot=document.querySelector('.nav-groups-root');
    if(navRoot)navRoot.innerHTML=navGroupsHTML(currentReport||'',false);
    if(currentReport===ID)renderReport();
  }catch(_error){}
})();
