
(function(){
  'use strict';
  const ID='care_application_zepp';
  const PDF_IDS=new Set(Array.from({length:8},(_value,index)=>`pdf_${String(index+1).padStart(4,'0')}`));

  /* Nur die fachlich verständliche Ebene bleibt im Arbeitsbereich. Die technischen AcroForm-
     Ziele existieren weiterhin in V159_PDF_FIELDS und werden beim Export über v159FieldValue
     direkt aus den sichtbaren Feldern befüllt. */
  const schema=SCHEMAS[ID];
  if(schema?.sections){
    schema.sections=schema.sections.map(section=>({
      ...section,
      fields:(section.fields||[]).filter(field=>!PDF_IDS.has(field.id))
    })).filter(section=>section.fields.length&&!/^Originalformularfelder\b/.test(section.title||''));
  }

  /* Bereits gespeicherte technische Werte werden nur dann übernommen, wenn das entsprechende
     verständliche Feld noch leer ist. Unvollständige Altwerte (nur Vorname, Hausnummer oder PLZ)
     werden nicht auf vollständigere Stammdaten zurückgeschrieben. Anschließend wird die alte
     zweite Ebene aus dem Dokumentstand entfernt. */
  try{
    const report=state.reports?.[ID];
    if(report&&!state.ui.__careApplicationCaregiverCuratedFieldsV226){
      report.fields=report.fields||{};
      const migrations={pdf_0003:'caz_court',pdf_0004:'caz_file_number',pdf_0005:'caz_birth_date'};
      for(const [sourceId,targetId] of Object.entries(migrations)){
        const source=report.fields[sourceId],target=report.fields[targetId];
        if(!isEmpty(source?.value)&&isEmpty(target?.value))report.fields[targetId]={...source};
      }
      for(const fieldId of PDF_IDS)delete report.fields[fieldId];
      state.ui.__careApplicationCaregiverCuratedFieldsV226=true;
      saveState();
    }
  }catch(_e){}

  /* Die früher sichtbaren oberen Ort-/Datums- und Unterschriftsfelder sowie eine eventuell
     gespeicherte Notiz an der Gerichtsanschrift werden einmalig aus lokalen Altständen entfernt. */
  try{
    const report=state.reports?.[ID];
    if(report&&!state.ui.__careApplicationCaregiverSingleSignatureSystemV227){
      report.fields=report.fields||{};
      delete report.fields.caz_place_date;
      delete report.fields.caz_intermediate_signature;
      if(report.fields.caz_court_address)report.fields.caz_court_address.promptNotes='';
      state.ui.__careApplicationCaregiverSingleSignatureSystemV227=true;
      saveState();
    }
  }catch(_e){}
})();
