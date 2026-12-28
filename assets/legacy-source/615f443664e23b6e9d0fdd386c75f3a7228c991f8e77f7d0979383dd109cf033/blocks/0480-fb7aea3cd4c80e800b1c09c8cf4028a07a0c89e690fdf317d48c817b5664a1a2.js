
/* caregiver-document-labels-v233: Einheitliche Kürzel für die beiden Dokumente des Betreuers. */
(()=>{
  const labels={
    care_application_zepp:{icon:'BA-BT',title:'Betreuungsantrag Betreuer'},
    care_change_zepp:{icon:'BW-BT',title:'Betreuerwechsel Betreuer'}
  };
  for(const [id,values] of Object.entries(labels)){
    const definition=REPORTS.find(item=>item.id===id);
    if(definition)Object.assign(definition,values);
    try{REPORT_FILE_SHORT_NAMES[id]=values.title}catch(_error){}
  }
  try{
    const navRoot=document.querySelector('.nav-groups-root');
    if(navRoot)navRoot.innerHTML=navGroupsHTML(currentReport||'',false);
    if(['care_application_zepp','care_change_zepp'].includes(currentReport))renderReport();
  }catch(_error){}
})();
/* Der „Betreuerwechsel Betreuer" folgt derselben klaren Formularsprache wie der
   „Betreuungsantrag Betreuter": eine sichtbare, fachlich benannte Eingabeebene,
   dynamische Stammdaten sowie Druck- und Briefkopffassung ohne Originalexport. */
(()=>{
  'use strict';
  const ID='care_change_zepp';
  const TECHNICAL_IDS=new Set(Array.from({length:8},(_value,index)=>`pdf_${String(index+1).padStart(4,'0')}`));
  let coverLetterDepth=0;

  const definition=REPORTS.find(item=>item.id===ID);
  const personChange=REPORTS.find(item=>item.id==='care_change_person');
  if(definition){
    Object.assign(definition,{
      title:'Betreuerwechsel Betreuer',
      icon:'BW-BT',
      template:'--',
      templateDate:'--',
      pages:'1 Seite(n)',
      author:'Betreuungsbüro',
      authority:'Betreuungsgericht',
      group:personChange?.group||definition.group||'cat_01'
    });
    const oldIndex=REPORTS.findIndex(item=>item.id===ID);
    if(oldIndex>=0){
      const [caregiverChange]=REPORTS.splice(oldIndex,1);
      const personChangeIndex=REPORTS.findIndex(item=>item.id==='care_change_person');
      const noticeIndex=REPORTS.findIndex(item=>item.id==='letter_care_notice');
      const insertionIndex=personChangeIndex>=0?personChangeIndex+1:(noticeIndex>=0?noticeIndex:REPORTS.length);
      REPORTS.splice(insertionIndex,0,caregiverChange);
    }
  }
  try{REPORT_FILE_SHORT_NAMES[ID]='Betreuerwechsel Betreuer'}catch(_error){}
  try{if(OFFICIAL_PDF_TEMPLATES[ID]){OFFICIAL_PDF_TEMPLATES[ID].ready=false;OFFICIAL_PDF_TEMPLATES[ID].note='Bewusst abgelöst: Eine kuratierte Arbeitsfassung ersetzt diesen Vordruck; die Altvorlage wird nicht mehr als Exportziel angeboten.';}}catch(_error){}

  /* Die Reihenfolge bildet jeweils zusammengehörige Daten in einer Zeile ab. Vollständige
     Anschriften stammen direkt aus den Stammdaten; die Gerichtsanschrift enthält die bereits
     separat genannte Institution nicht ein zweites Mal. */
  SCHEMAS[ID]={sections:[{
    title:'Betreuungssache und Übernahmebereitschaft beim Betreuerwechsel',
    fields:[
      {id:'ccz_court',label:'Betreuungsgericht',type:'text',required:true,sourcePath:'care.court'},
      {id:'ccz_file_number',label:'Aktenzeichen',type:'text',required:true,sourcePath:'care.fileNumber'},
      {id:'ccz_court_address',label:'Anschrift des Betreuungsgerichts',type:'textarea',sourcePath:'care.courtPostalAddress',full:true},
      {id:'ccz_person_name',label:'Betreute Person',type:'text',required:true,sourcePath:'person.fullName'},
      {id:'ccz_birth_date',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},
      {id:'ccz_person_address',label:'Anschrift der betreuten Person',type:'text',required:true,sourcePath:'person.address',full:true},
      {id:'ccz_known',label:'Die Person ist mir bekannt',type:'select',options:['','ja','nein'],required:true,deriveKey:'documentedPersonalContact'},
      {id:'ccz_consent',label:'Ich bin zur Übernahme der Betreuung bereit',type:'select',options:['','ja','nein','noch nicht geklärt'],required:true},
      {id:'ccz_previous_caregiver',label:'Bisherige Betreuerin / bisheriger Betreuer',type:'text',full:true},
      {id:'ccz_change_reason',label:'Anlass oder Begründung des Betreuerwechsels',type:'textarea',required:true,full:true,min:40},
      {id:'ccz_additional',label:'Ergänzende Hinweise',type:'textarea',ai:true,full:true,min:20}
    ]
  }]};

  /* Ein eigener Migrationsschlüssel erreicht auch Browserstände, in denen ältere
     Korrekturen schon als erledigt markiert waren. Danach bleiben Nutzeränderungen möglich. */
  try{
    ensureExportOptions();
    ensureDocumentOptions();
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    state.ui.phase3=state.ui.phase3||{};
    if(!state.ui.__careChangeCaregiverDefaultsV240){
      Object.assign(exp,{print:true,letterhead:true,original:false,combined:true,defaultMode:'print',recipientType:'court'});
      Object.assign(doc,{signatureId:'caregiver',ownSignature:true,foreignSignatures:0,combinedLetterStyle:'letterhead',combinedFormStyle:'print'});
      state.ui.phase3[ID]={...(state.ui.phase3[ID]||{}),letterSignatureId:'caregiver',letterSignature:true};
      state.ui.__careChangeCaregiverDefaultsV240=true;
      saveState();
    }
    /* Bereits bestehende Browserstände haben die V240-Initialisierung mit deaktiviertem
       Briefkopf gespeichert. Diese einmalige Nachmigration aktiviert ihn, ohne die weiterhin
       gewünschte Standardausgabe „Druckansicht" zu verändern. Danach bleibt die Auswahl frei. */
    if(!state.ui.__careChangeCaregiverLetterheadV243){
      exp.letterhead=true;
      state.ui.__careChangeCaregiverLetterheadV243=true;
      saveState();
    }
    /* Die frühere Kuratierung setzte die Dokumentunterschrift auf „Kein
       Unterschriftsbereich". Diese Nachmigration stellt auch bestehende Browserstände
       einmalig auf die dynamische Unterschrift des für den Fall zuständigen Betreuers um. */
    if(!state.ui.__careChangeCaregiverSignatureV244){
      Object.assign(doc,{signatureId:'caregiver',ownSignature:true,foreignSignatures:0});
      state.ui.__careChangeCaregiverSignatureV244=true;
      saveState();
    }
  }catch(_error){}

  /* Die Originalvorlage bleibt nicht verfügbar. Druck-, Briefkopf- und kombinierte Ausgabe
     folgen danach den gespeicherten Einstellungen des Dokuments. */
  const previousGetExportOptions=window.getExportOptions||getExportOptions;
  const careChangeCaregiverGetExportOptions=function(id){
    const options=previousGetExportOptions(id);
    if(id===ID)Object.assign(options,{
      print:true,
      original:false,
      combined:true,
      defaultMode:'print',
      originalTemplateReady:false
    });
    return options;
  };
  window.getExportOptions=careChangeCaregiverGetExportOptions;
  getExportOptions=careChangeCaregiverGetExportOptions;

  /* Die eigenständige Briefkopfversion ist kein Begleitschreiben, sondern die in eine
     fachliche Briefform überführte Erklärung zum Betreuerwechsel. Das allgemeine
     Standardanschreiben bleibt ausschließlich dem ersten Bestandteil des Pakets
     „Anschreiben + Formular" vorbehalten. */
  function reportFieldValue(data,fieldId,fallback=''){
    const value=data?.fields?.[fieldId]?.value;
    return isEmpty(value)?fallback:value;
  }
  function courtAddressWithoutName(value,courtName){
    const lines=String(value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const normalize=text=>String(text||'').toLocaleLowerCase('de-DE').replace(/[^a-z0-9äöüß]+/g,' ').trim();
    if(lines.length&&normalize(lines[0])===normalize(courtName))lines.shift();
    return lines.join('\n');
  }
  function caregiverChangeValues(data){
    const caseData=state.caseData||{},person=caseData.person||{},care=caseData.care||{};
    const court=reportFieldValue(data,'ccz_court',care.courtName||care.court||'');
    const rawCourtAddress=reportFieldValue(data,'ccz_court_address',care.courtPostalAddress||'');
    return {
      court,
      courtAddress:courtAddressWithoutName(rawCourtAddress,court),
      fileNumber:reportFieldValue(data,'ccz_file_number',care.fileNumber||''),
      personName:reportFieldValue(data,'ccz_person_name',fullName()),
      birthDate:reportFieldValue(data,'ccz_birth_date',person.birthDate||''),
      personAddress:reportFieldValue(data,'ccz_person_address',person.address||[person.street,person.houseNumber,[person.postalCode||person.postal,person.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')),
      known:reportFieldValue(data,'ccz_known',''),
      ready:reportFieldValue(data,'ccz_consent',''),
      previousCaregiver:reportFieldValue(data,'ccz_previous_caregiver',''),
      changeReason:reportFieldValue(data,'ccz_change_reason',''),
      additional:reportFieldValue(data,'ccz_additional','')
    };
  }
  function normalizedAnswer(value){
    return String(value||'').trim().toLocaleLowerCase('de-DE');
  }
  function answerText(value,yesText,noText,openText){
    const normalized=normalizedAnswer(value);
    if(['ja','j','yes','true','1'].includes(normalized))return yesText;
    if(['nein','n','no','false','0'].includes(normalized))return noText;
    if(['noch nicht geklärt','noch nicht geklaert','ungeklärt','ungeklaert'].includes(normalized))return openText;
    return normalized?`${openText} Angegeben wurde: ${String(value).trim()}.`:'';
  }
  function changeCaregiverName(){
    try{
      const cached=window.__sigStore?.caregiverCached?.();
      const caregiver=cached?.caregiver||{};
      const name=String(caregiver.name||[caregiver.firstName,caregiver.lastName].filter(Boolean).join(' ')||'').trim();
      if(name)return name;
    }catch(_error){}
    return officeNameWithDegree();
  }
  async function changeCaregiverSignature(pdf){
    const options=getDocumentOptions(ID);
    if(options.signatureId==='caregiver')await window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',false);
    const signatureUrl=options.ownSignature?docSignatureDataUrl(ID):'';
    if(options.signatureId==='caregiver'&&!signatureUrl)throw new Error('Für den zuständigen Betreuer ist keine Unterschrift hinterlegt.');
    return {options,signature:signatureUrl?await phase3EmbedSignature(pdf,signatureUrl):null};
  }
  async function createCaregiverChangeLetterPdf(data){
    data=data||state.reports?.[ID]||{};
    const values=caregiverChangeValues(data);
    const pdf=await PDFLib.PDFDocument.create();
    const __fonts=await window.__unifiedDocumentFonts(pdf);
    const pdfSafeText=__fonts.unicode?window.__unifiedText:window.__pdfSafeTextOriginal;
    const page=pdf.addPage([595.28,841.89]);
    const regular=__fonts.regular;
    const bold=__fonts.bold;
    const blue=PDFLib.rgb(31/255,78/255,120/255);
    const ink=PDFLib.rgb(.08,.11,.14);
    const muted=PDFLib.rgb(.34,.40,.45);
    const {options,signature}=await changeCaregiverSignature(pdf);

    /* Geschäftsbrief-Raster des Freidokuments und des Betreuungsantrags Betreuer. */
    const __kopfY=window.__unifiedLetterHead(page,__fonts);
    /* Absenderzeile und Fußzeile aus der Briefkopf-Karte (P3), Tinte dieses Briefs bleibt. */
    window.__unifiedLetterSenderLine(page,__fonts,__kopfY,{tinte:ink});
    phase3DrawLetterFooter(page,regular,blue,muted,__fonts);

    let y=704;
    const recipient=[values.court,...String(values.courtAddress||'').split(/\r?\n/)].map(line=>line.trim()).filter(Boolean);
    for(const line of recipient.slice(0,6)){page.drawText(pdfSafeText(line),{x:80,y,size:10.5,font:regular,color:ink});y-=16;}
    window.__unifiedLetterInfoBlock(page,__fonts,{ortDatum:(window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text});

    y=538;
    const personAddress=String(values.personAddress||'').replace(/\s*\n\s*/g,', ');
    const caseLines=[
      `Betreuungssache ${values.personName}`,
      values.birthDate?`geboren am ${values.birthDate}`:'',
      personAddress?`wohnhaft in ${personAddress}`:'',
      values.court||values.fileNumber?`${values.court?'Betreuungsgericht '+values.court:''}${values.fileNumber?`${values.court?'; ':''}Az.: ${values.fileNumber}`:''}`:''
    ].filter(Boolean);
    for(const line of caseLines)y=pdfDrawWrapped(page,line,{font:bold,size:10.5,x:80,y,width:438,lineHeight:15,color:ink,maxLines:2});
    y-=18;
    y=pdfDrawWrapped(page,'Betreuerwechsel und Übernahmebereitschaft',{font:bold,size:11,x:80,y,width:438,lineHeight:15,color:ink,maxLines:2});
    y-=28;

    const personReference=values.birthDate?`${values.personName}, geboren am ${values.birthDate}`:values.personName;
    const ready=normalizedAnswer(values.ready);
    const readyYes=['ja','j','yes','true','1'].includes(ready);
    const readyNo=['nein','n','no','false','0'].includes(ready);
    const opening=readyYes
      ?`hiermit erkläre ich mich bereit, im Rahmen des vorgesehenen Betreuerwechsels die rechtliche Betreuung für ${personReference} zu übernehmen.`
      :readyNo
        ?`im Rahmen des vorgesehenen Betreuerwechsels für ${personReference} teile ich mit, dass ich zur Übernahme der Betreuung derzeit nicht bereit bin.`
        :`zum vorgesehenen Betreuerwechsel für ${personReference} nehme ich wie folgt Stellung.`;
    const paragraphs=[
      'Sehr geehrte Damen und Herren,',
      opening,
      answerText(values.known,'Die betroffene Person ist mir bekannt.','Die betroffene Person ist mir bislang nicht persönlich bekannt.','Ob mir die betroffene Person bekannt ist, ist noch nicht abschließend geklärt.'),
      values.previousCaregiver?`Die Betreuung wurde bislang von ${String(values.previousCaregiver).trim()} geführt.`:'',
      values.changeReason?`Anlass beziehungsweise Begründung des Betreuerwechsels:\n${String(values.changeReason).trim()}`:'',
      !readyYes&&!readyNo&&ready?answerText(values.ready,'Ich bin zur Übernahme der Betreuung bereit.','Ich bin zur Übernahme der Betreuung derzeit nicht bereit.','Meine Bereitschaft zur Übernahme der Betreuung ist noch nicht abschließend geklärt.'):'',
      values.additional?`Ergänzende Hinweise:\n${String(values.additional).trim()}`:'',
      'Für Rückfragen stehe ich Ihnen gerne zur Verfügung.',
      'Mit freundlichen Grüßen'
    ].filter(Boolean);
    for(const paragraph of paragraphs){
      y=pdfDrawWrapped(page,paragraph,{font:regular,size:10.5,x:80,y,width:438,lineHeight:16,color:ink,maxLines:16});
      y-=paragraph==='Sehr geehrte Damen und Herren,'?18:15;
    }
    if(signature&&options.signatureId!=='none'){
      const dims=signature.scaleToFit(145,50);
      page.drawImage(signature,{x:78,y:Math.max(92,y-42),width:dims.width,height:dims.height});
      y=Math.max(92,y-50);
    }else if(options.signatureId!=='none'){
      y=Math.max(92,y-30);
    }
    page.drawText(pdfSafeText(documentSignatureLabel(changeCaregiverName())),{x:80,y,size:10.5,font:regular,color:ink});
    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }
  window.createCaregiverChangeLetterPdf=createCaregiverChangeLetterPdf;

  const previousComponentBytes=window.phase3ComponentBytes||phase3ComponentBytes;
  const caregiverChangeComponentBytes=async function(component,cfg){
    if(component?.type==='letter'){
      coverLetterDepth+=1;
      try{return await previousComponentBytes(component,cfg)}finally{coverLetterDepth-=1;}
    }
    if(['current','archive'].includes(component?.type)&&component?.reportId===ID&&component?.formStyle==='letterhead'){
      const data=component.type==='archive'?component.data:state.reports?.[ID];
      return createCaregiverChangeLetterPdf(data);
    }
    return previousComponentBytes(component,cfg);
  };
  window.phase3ComponentBytes=caregiverChangeComponentBytes;
  try{phase3ComponentBytes=caregiverChangeComponentBytes}catch(_error){}

  const previousLetterheadPdf=window.createLetterheadPdf||createLetterheadPdf;
  const caregiverChangeLetterheadPdf=async function(cfg){
    if(currentReport===ID&&coverLetterDepth===0)return createCaregiverChangeLetterPdf(state.reports?.[ID]);
    return previousLetterheadPdf(cfg);
  };
  window.createLetterheadPdf=caregiverChangeLetterheadPdf;
  try{createLetterheadPdf=caregiverChangeLetterheadPdf}catch(_error){}

  function syncCuratedFields(){
    const report=state.reports?.[ID];
    if(!report)return false;
    state.ui=state.ui||{};
    report.fields=report.fields||{};
    let changed=false;
    const syncMaster=(fieldId,path)=>{
      const value=sourcePathValue(path);
      const entry=report.fields[fieldId];
      if(isEmpty(value)||entry?.value===value)return;
      if(isEmpty(entry?.value)||entry?.source==='master'){
        setReportValue(ID,fieldId,value,'master',true,false);
        changed=true;
      }
    };
    syncMaster('ccz_court','care.court');
    syncMaster('ccz_file_number','care.fileNumber');
    syncMaster('ccz_court_address','care.courtPostalAddress');
    syncMaster('ccz_person_name','person.fullName');
    syncMaster('ccz_birth_date','person.birthDate');
    syncMaster('ccz_person_address','person.address');

    const obsolete=['ccz_place_date','ccz_intermediate_signature'];
    if(!state.ui.__careChangeCaregiverCuratedFieldsV240||[...TECHNICAL_IDS,...obsolete].some(fieldId=>fieldId in report.fields)){
      for(const fieldId of [...TECHNICAL_IDS,...obsolete]){
        if(fieldId in report.fields){delete report.fields[fieldId];changed=true}
      }
      if(report.fields.ccz_court_address)report.fields.ccz_court_address.promptNotes='';
      state.ui.__careChangeCaregiverCuratedFieldsV240=true;
      changed=true;
    }
    if(changed)saveState();
    return changed;
  }

  const previousSeedReport=window.seedReport||seedReport;
  const careChangeCaregiverSeedReport=function(reportId){
    previousSeedReport(reportId);
    if(reportId===ID)syncCuratedFields();
  };
  window.seedReport=careChangeCaregiverSeedReport;
  seedReport=careChangeCaregiverSeedReport;

  /* Schutz gegen ältere Kopfzeilen-Wrapper: Der Zeitraum wird zusätzlich im fertigen
     DOM entfernt, falls eine Erweiterung ihn nachträglich wieder eingesetzt hat. */
  const previousRenderReport=window.renderReport||renderReport;
  const careChangeCaregiverRenderReport=function(){
    const result=previousRenderReport.apply(this,arguments);
    if(currentReport===ID)document.querySelector('#printArea .report-title + .report-subtitle')?.remove();
    return result;
  };
  window.renderReport=careChangeCaregiverRenderReport;
  renderReport=careChangeCaregiverRenderReport;

  window.addEventListener('officeProfileReady',()=>{
    if(syncCuratedFields()&&currentReport===ID)renderReport();
  });
  window.addEventListener('caseCaregiverReady',()=>{
    if(syncCuratedFields()&&currentReport===ID)renderReport();
  });

  try{
    careChangeCaregiverSeedReport(ID);
    const navRoot=document.querySelector('.nav-groups-root');
    if(navRoot)navRoot.innerHTML=navGroupsHTML(currentReport||'',false);
    if(currentReport===ID)renderReport();
  }catch(_error){}
})();
/* care-change-caregiver-curated-fields-v240-end */
/* ======================================================================
   Version 2.41 - Dokumenten-Kuratierung in der Breite (12.08.2026).
   Ergaenzt die Katalog-Korrekturen derselben Runde (V159-Zeile: Teilwert-
   Fehlmappings, Berichtszeitraum-Ableitungen, Metadaten, Brieftexte):
   (1) periodFrom/periodTo als ableitbare Werte fuer die pdf-Ebenen,
   (2) Stammdaten-Aenderungen aktualisieren jetzt in ALLEN Dokumenten
       bereits vorbefuellte 'master'-Felder (bisher blieben veraltete
       Werte stehen; manuelle Eingaben und geleerte Felder bleiben tabu),
   (3) Vorsorgevollmacht: die 69 kontextlosen AcroForm-Felder (46 Kontroll-
       kaesten ohne Beschriftung) verschwinden aus dem Formular und der
       Originalvorlagen-Export wird stillgelegt - Druck-/Briefkopfausgabe
       der 34 fachlichen Felder bleibt.
   Kein neuer <script>-Block (Pruefstaende zaehlen die Blockzahl).
   ====================================================================== */
(()=>{
  'use strict';

  /* (1) Berichtszeitraum ableitbar machen: masterAutoValue-Wrapper (Ketten-Muster). */
  const priorMasterAutoV241=masterAutoValue;
  masterAutoValue=function(reportId,field){
    if(field&&field.deriveKey==='periodFrom')return state.reports?.[reportId]?.meta?.periodFrom||'';
    if(field&&field.deriveKey==='periodTo')return state.reports?.[reportId]?.meta?.periodTo||'';
    return priorMasterAutoV241(reportId,field);
  };
  try{window.masterAutoValue=masterAutoValue}catch(_error){}

  /* (2) Master-Refresh in der Breite: deklarative sourcePath/MASTER_FIELD_PATHS-Werte
     werden bei Stammdaten-Aenderungen nachgezogen, solange das Feld dem Stammdaten-Seed
     gehoert (source==='master') und nie manuell geleert wurde (cleared). Nur primitive
     Werte - Tabellen-Seeds behalten ihr bisheriges Verhalten. Kein Rerender hier:
     seedAllReports feuert bei jedem Stammdaten-Tastendruck. */
  function refreshMasterValuesV241(reportId){
    const report=state.reports?.[reportId],schema=SCHEMAS[reportId];
    if(!report||!report.fields||!schema)return;
    let changed=false;
    for(const section of schema.sections||[])for(const field of section.fields||[]){
      const path=field.sourcePath||(typeof MASTER_FIELD_PATHS!=='undefined'?MASTER_FIELD_PATHS[reportId]?.[field.id]:null);
      if(!path)continue;
      const entry=report.fields[field.id];
      if(!entry||entry.source!=='master'||entry.cleared)continue;
      let value;
      /* Immer den zentralen Resolver verwenden. Einzelne Felder (z. B. der derzeitige
         Aufenthalt im Anfangsbericht) bestehen aus mehreren Stammdatenbestandteilen und
         dürfen beim Refresh nicht auf den nackten sourcePath zurückgestutzt werden. */
      try{value=masterAutoValue(reportId,field)}catch(_error){continue}
      if(isEmpty(value)||(typeof value!=='string'&&typeof value!=='number'))continue;
      if(entry.value===value)continue;
      setReportValue(reportId,field.id,value,'master',true,false,true);
      changed=true;
    }
    if(changed){try{saveState()}catch(_error){}}
  }
  const priorSeedReportV241=seedReport;
  seedReport=function(reportId){
    priorSeedReportV241(reportId);
    try{refreshMasterValuesV241(reportId)}catch(_error){}
  };
  try{window.seedReport=seedReport}catch(_error){}

  /* (3) Vorsorgevollmacht: unbrauchbare pdf-Ebene entfernen und Originalexport stilllegen. */
  const POA_ID='power_of_attorney';
  const poaSchema=SCHEMAS[POA_ID];
  if(poaSchema&&Array.isArray(poaSchema.sections)){
    poaSchema.sections=poaSchema.sections.filter(section=>!/^Originalformularfelder\b/.test(String(section.title||'')));
  }
  try{
    if(typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[POA_ID]){
      OFFICIAL_PDF_TEMPLATES[POA_ID].ready=false;
      OFFICIAL_PDF_TEMPLATES[POA_ID].note='AcroForm-Felder der Quellvorlage sind unbeschriftet (46 kontextlose Kontrollkästchen) – Originalexport deaktiviert, Druckfassung verwenden.';
    }
  }catch(_error){}
  const priorGetExportOptionsV241=window.getExportOptions||getExportOptions;
  const curatedGetExportOptionsV241=function(id){
    const options=priorGetExportOptionsV241(id);
    if(id===POA_ID){options.original=false;options.originalTemplateReady=false;if(options.defaultMode==='original')options.defaultMode='print'}
    return options;
  };
  window.getExportOptions=curatedGetExportOptionsV241;
  try{getExportOptions=curatedGetExportOptionsV241}catch(_error){}
  /* Bestandsdaten: einmalig verwaiste pdf-Feldwerte der Vorsorgevollmacht entfernen
     (Werte waren mangels Beschriftung nicht sinnvoll erfassbar; Migration analog v226). */
  if(!state.ui.__poaPdfLayerRemovedV241){
    const report=state.reports?.[POA_ID];
    if(report&&report.fields){
      for(const fieldId of Object.keys(report.fields)){
        if(/^pdf_\d{4}$/.test(fieldId))delete report.fields[fieldId];
      }
    }
    state.ui.__poaPdfLayerRemovedV241=true;
    try{saveState()}catch(_error){}
  }

  try{if(currentReport===POA_ID)renderReport()}catch(_error){}
})();
/* formfrei-eigenes-layout-v260-start */
/* PDF-Umbauplan Phase 1 (13.08.2026): Sieben formfreie Dokumente (Berichte ans Gericht,
   Verguetung, Rechnungslegung, Verfuegungen) fuehren ab jetzt das eigene Layout
   (Druck/Briefkopf); ihre feldlose flache Originalvorlage ist stillgelegt (stand seit v2.53
   auf 'flat-direct-pending' und WARF beim Original-Export). Vordruck-Overlays koennen spaeter
   je Dokument nachgeruestet werden (Umbauplan Phase 3). Zusaetzlich generisch fuer alle
   uebrigen Pending-Vorlagen: defaultMode darf nie auf einer nicht bereiten Original-Kachel
   landen (der v159-Wrapper setzt fuer pdf-Vorlagen ohne gespeicherte Werte defaultMode=
   'original', auch wenn keine Befuellmechanik existiert). 'initial' bleibt bewusst
   unberuehrt (v252/v253-Baustelle). */
(()=>{
  'use strict';
  const FORMFREI=['annual_assets','annual_noassets','closing','remuneration_pdf','accounting','funeral_directive','advance_directive'];
  const HINWEIS='Eigenes Druck-/Briefkopf-Layout ist die führende Ausgabe; die flache Originalvorlage hat keine Formularfelder und ist stillgelegt. Ein Vordruck-Overlay kann später ergänzt werden.';
  for(const id of FORMFREI){
    try{
      const cfg=typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[id];
      if(cfg){cfg.ready=false;cfg.note=HINWEIS}
    }catch(_error){}
  }

  const priorGetExportOptionsV260=window.getExportOptions||getExportOptions;
  const formfreiGetExportOptionsV260=function(id){
    const options=priorGetExportOptionsV260(id);
    if(FORMFREI.includes(id)){
      options.original=false;
      options.originalTemplateReady=false;
      if(options.defaultMode==='original')options.defaultMode=options.print!==false?'print':'letterhead';
    }else if(options&&options.original&&!options.originalTemplateReady&&options.defaultMode==='original'){
      options.defaultMode=options.print!==false?'print':(options.letterhead?'letterhead':'combined');
    }
    return options;
  };
  window.getExportOptions=formfreiGetExportOptionsV260;
  try{getExportOptions=formfreiGetExportOptionsV260}catch(_error){}

  /* Dialog-Nachbehandlung nach v247-Konvention: Kachel bleibt sichtbar, aber eindeutig aus. */
  const priorShowDocumentInfoV260=window.showDocumentInfo||showDocumentInfo;
  const formfreiShowDocumentInfoV260=function(id){
    const result=priorShowDocumentInfoV260.apply(this,arguments);
    if(!FORMFREI.includes(id))return result;
    const original=document.getElementById('docExport_original');
    if(original){
      original.checked=false;original.disabled=true;
      const note=original.closest('.export-mode-check')?.querySelector('small');
      if(note)note.textContent=HINWEIS;
    }
    const defaultMode=document.getElementById('docExportDefault');
    if(defaultMode){
      const opt=defaultMode.querySelector('option[value="original"]');
      if(opt)opt.disabled=true;
      if(defaultMode.value==='original')defaultMode.value='print';
    }
    return result;
  };
  window.showDocumentInfo=formfreiShowDocumentInfoV260;
  try{showDocumentInfo=formfreiShowDocumentInfoV260}catch(_error){}

  /* Speicher-Nachbehandlung: Altwerte koennen die Stilllegung nicht reaktivieren. */
  const priorSaveDocumentInfoOptionsV260=window.saveDocumentInfoOptions||saveDocumentInfoOptions;
  const formfreiSaveDocumentInfoOptionsV260=function(id){
    const result=priorSaveDocumentInfoOptionsV260.apply(this,arguments);
    if(FORMFREI.includes(id)){
      try{
        const exp=state.ui&&state.ui.exportOptions&&state.ui.exportOptions[id];
        if(exp){exp.original=false;if(exp.defaultMode==='original')exp.defaultMode='print'}
      }catch(_error){}
    }
    return result;
  };
  window.saveDocumentInfoOptions=formfreiSaveDocumentInfoOptionsV260;
  try{saveDocumentInfoOptions=formfreiSaveDocumentInfoOptionsV260}catch(_error){}

  /* ---- Phase 5.1: PDF-Metadaten zentral (PDF-Umbauplan, 13.08.2026) ----
     EIN save-Wrapper statt 36 Einzelstellen: jedes ueber pdf-lib erzeugte Dokument erhaelt
     beim ersten save() Titel/Autor/Betreff/Creator. Bewusst OHNE Personennamen im Betreff
     (nur Aktenzeichen) - Metadaten reisen in jeder Kopie mit. */
  try{
    if(window.PDFLib&&PDFLib.PDFDocument&&!PDFLib.PDFDocument.prototype.__metaWrapperV260){
      const origSave=PDFLib.PDFDocument.prototype.save;
      PDFLib.PDFDocument.prototype.save=function(){
        try{
          if(!this.__metaGesetztV260){
            this.__metaGesetztV260=true;
            const titel=(typeof REPORTS!=='undefined'&&typeof currentReport!=='undefined'&&(REPORTS.find(r=>r.id===currentReport)||{}).title)||'Dokument';
            const buero=(typeof OFFICE!=='undefined'&&(OFFICE.name||OFFICE.company))||'Betreuungsbüro';
            const az=(typeof state!=='undefined'&&state.caseData&&state.caseData.care&&state.caseData.care.fileNumber)||'';
            this.setTitle(String(titel).slice(0,120));
            this.setAuthor(String(buero).slice(0,120));
            if(az)this.setSubject('Betreuung '+String(az).slice(0,60));
            this.setCreator('Betreuungsbüro Dokumentenassistent');
          }
        }catch(_e){}
        return origSave.apply(this,arguments);
      };
      PDFLib.PDFDocument.prototype.__metaWrapperV260=true;
    }
  }catch(_error){}

  /* ---- Phase 5.4: Export-Fehlerbericht im Nach-Export-Dialog ----
     Der Original-Export merkt sein Fuellprotokoll; der Dialog haengt eine einklappbare
     Zusammenfassung an (befuellt / leer geblieben / unscharfe Options-Treffer / Diagnostik). */
  const priorCreateOfficialV260=window.createOfficialPdf||createOfficialPdf;
  const merkOfficialV260=async function(reportId){
    const r=await priorCreateOfficialV260.apply(this,arguments);
    try{window.__letzterOriginalExport={reportId,zeit:Date.now(),log:(r&&r.log)||{},unmapped:(r&&r.unmapped)||[]}}catch(_e){}
    return r;
  };
  window.createOfficialPdf=merkOfficialV260;
  try{createOfficialPdf=merkOfficialV260}catch(_error){}

  const priorPostExportV260=window.showPostExportDialog||showPostExportDialog;
  const postExportMitBerichtV260=function(eo,d,extra){
    const ergebnis=priorPostExportV260.apply(this,arguments);
    try{
      const merk=window.__letzterOriginalExport;
      const modus=(extra&&extra.exportMode)||(typeof activeExportMode!=='undefined'?activeExportMode:'');
      if(modus==='original'&&merk&&(Date.now()-merk.zeit)<30000){
        const body=document.getElementById('modalBody');
        if(body&&!body.querySelector('.export-fuellbericht')){
          const log=merk.log||{};
          const liste=(arr,max)=>((arr||[]).slice(0,max||20).map(esc).join('</li><li>'));
          let diagText='';
          try{const diag=officialTemplateDiagnostics(merk.reportId);const dm=(diag.requiredMissing||[]).length,dw=(diag.formatWarnings||[]).length;if(dm||dw)diagText='<div>Diagnostik: '+dm+' Pflichtangabe(n) leer, '+dw+' Formathinweis(e)</div>'}catch(_e){}
          const teil=document.createElement('details');
          teil.className='export-fuellbericht';
          teil.style.cssText='margin-top:10px;font-size:12px;color:#44515c;background:#f5f8fb;border:1px solid #d4dfe8;border-radius:8px;padding:8px 10px';
          teil.innerHTML='<summary style="cursor:pointer;font-weight:700;color:#1f4e78">Füllbericht: '
            +((log.filled||[]).length)+' befüllt · '+((log.missing||[]).length)+' nicht zugeordnet · '+((log.unscharf||[]).length)+' unscharf</summary>'
            +(((log.missing||[]).length)?'<div style="margin-top:6px"><strong>Nicht zugeordnet/leer:</strong><ul style="margin:4px 0 0 18px"><li>'+liste(log.missing)+'</li></ul></div>':'')
            +(((log.unscharf||[]).length)?'<div style="margin-top:6px"><strong>Unscharfe Options-Treffer:</strong><ul style="margin:4px 0 0 18px"><li>'+liste(log.unscharf)+'</li></ul></div>':'')
            +diagText;
          body.appendChild(teil);
        }
      }
    }catch(_error){}
    return ergebnis;
  };
  window.showPostExportDialog=postExportMitBerichtV260;
  try{showPostExportDialog=postExportMitBerichtV260}catch(_error){}
})();
/* formfrei-eigenes-layout-v260-ende */
/* care-notice-document-defaults-v247-start */
/* Betreuungsanzeige: Dokumentinformationen und fachliche Exportstandards.
   Ein eigener Migrationsschluessel aktualisiert auch bereits gespeicherte lokale
   Dokumentstaende genau einmal; anschliessend bleiben die aenderbaren Optionen
   weiterhin normale Nutzereinstellungen. */
(()=>{
  'use strict';
  const ID='letter_care_notice';
  const definition=REPORTS.find(item=>item.id===ID);
  if(definition)Object.assign(definition,{
    template:'--',
    templateDate:'--',
    pages:'dynamisch',
    author:'Betreuungsbüro',
    authority:'Empfänger laut Anschreiben'
  });

  /* Die aktive Fallakte kann nach dem Start dieser Datei noch vom Server geladen
     und dabei als neues state-Objekt eingesetzt werden. Deshalb darf die
     Bestandsmigration nicht nur hier beim Skriptstart laufen: Sie wird ebenso
     unmittelbar vor jedem Lesen/Oeffnen der Dokumenteigenschaften aufgerufen. */
  function applyCareNoticeDocumentDefaultsV247(){
    state.ui=state.ui||{};
    ensureExportOptions();
    ensureDocumentOptions();
    state.ui.phase3=state.ui.phase3||{};
    if(Number(state.ui.careNoticeDocumentDefaultsVersion||0)>=247)return false;
    const exp=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    Object.assign(exp,{
      print:true,
      letterhead:true,
      original:false,
      combined:true,
      defaultMode:'letterhead',
      recipientType:'export',
      recipientContactKey:'',
      manualRecipient:null,
      recipientEmail:'',
      recipientFax:''
    });
    const doc=state.ui.documentOptions[ID]||(state.ui.documentOptions[ID]={});
    Object.assign(doc,{
      signatureId:'caregiver',
      ownSignature:true,
      foreignSignatures:0,
      combinedLetterStyle:'letterhead',
      combinedFormStyle:'letterhead'
    });
    const combined=state.ui.phase3[ID]||(state.ui.phase3[ID]={});
    Object.assign(combined,{letterStyle:'letterhead',formStyle:'letterhead'});
    state.ui.careNoticeDocumentDefaultsVersion=247;
    try{saveState()}catch(_error){}
    return true;
  }
  applyCareNoticeDocumentDefaultsV247();

  /* Der Briefkopf ist fuer die Betreuungsanzeige eine Dokumentausgabe; die
     Originalvorlage bleibt dagegen entsprechend der einheitlichen UI-Konvention
     sichtbar, ausgegraut und kann auch ueber Altwerte nicht aktiviert werden. */
  const priorGetExportOptionsV247=window.getExportOptions||getExportOptions;
  const careNoticeGetExportOptionsV247=function(id){
    if(id===ID)applyCareNoticeDocumentDefaultsV247();
    const options=priorGetExportOptionsV247(id);
    if(id===ID){
      options.original=false;
      options.originalTemplateReady=false;
      if(options.defaultMode==='original')options.defaultMode='letterhead';
    }
    return options;
  };
  window.getExportOptions=careNoticeGetExportOptionsV247;
  try{getExportOptions=careNoticeGetExportOptionsV247}catch(_error){}

  /* Nur in diesem Dokument wird die Originalvorlage nach dem Aufbau des Dialogs
     deaktiviert. So bleibt die allgemeine Darstellung anderer Dokumentarten
     unveraendert, waehrend die nicht verfuegbare Option sichtbar erklaert wird. */
  const priorShowDocumentInfoV247=window.showDocumentInfo||showDocumentInfo;
  const careNoticeShowDocumentInfoV247=function(id){
    if(id===ID)applyCareNoticeDocumentDefaultsV247();
    const result=priorShowDocumentInfoV247(id);
    if(id===ID){
      const originalInput=document.getElementById('docExport_original');
      if(originalInput){
        originalInput.checked=false;
        originalInput.disabled=true;
        const note=originalInput.closest('.export-mode-check')?.querySelector('small');
        if(note)note.textContent='Für dieses Dokument nicht verfügbar.';
      }
      const originalOption=document.querySelector('#docExportDefault option[value="original"]');
      if(originalOption)originalOption.disabled=true;
    }
    return result;
  };
  window.showDocumentInfo=careNoticeShowDocumentInfoV247;
  try{showDocumentInfo=careNoticeShowDocumentInfoV247}catch(_error){}

  /* Beim Speichern der Eigenschaften muessen die beiden kombinierten Stile auch
     den bereits vorhandenen Paketstand erreichen; phase3Config priorisiert diesen. */
  const priorSaveDocumentInfoV247=window.saveDocumentInfoOptions||saveDocumentInfoOptions;
  const careNoticeSaveDocumentInfoV247=function(id){
    const result=priorSaveDocumentInfoV247(id);
    if(id===ID){
      const doc=state.ui.documentOptions?.[ID]||{};
      const combined=state.ui.phase3[ID]||(state.ui.phase3[ID]={});
      combined.letterStyle=doc.combinedLetterStyle==='print'?'print':'letterhead';
      combined.formStyle=doc.combinedFormStyle==='letterhead'?'letterhead':'print';
      const exp=state.ui.exportOptions?.[ID];
      if(exp)exp.original=false;
      try{saveState()}catch(_error){}
    }
    return result;
  };
  window.saveDocumentInfoOptions=careNoticeSaveDocumentInfoV247;
  try{saveDocumentInfoOptions=careNoticeSaveDocumentInfoV247}catch(_error){}

  try{buildNav();wireNav();}catch(_error){}
  try{if(currentReport===ID)renderReport()}catch(_error){}
})();
/* care-notice-document-defaults-v247-end */
/* care-notice-fields-and-editors-v248-start */
/* Betreuungsanzeige: Empfänger und Dokumentinhalt sind fachlich getrennt.
   Der Empfänger wird im Export als vollständiger Datensatz gewählt; im
   Dokument selbst bleibt ausschließlich der optionale Fremdbezug. */
(()=>{
  'use strict';
  const ID='letter_care_notice';
  const RECIPIENT_FIELDS=new Set([
    'letter_recipient_institution','letter_recipient_name','letter_recipient_street',
    'letter_recipient_postal_city','letter_recipient_email'
  ]);

  function configureCareNoticeSchemaV248(){
    const schema=SCHEMAS?.[ID];
    if(!schema?.sections)return;
    const fields=schema.sections.flatMap(section=>section.fields||[]);
    const reference=fields.find(field=>field.id==='letter_reference')||{id:'letter_reference',type:'text'};
    const documentFields=fields.filter(field=>!RECIPIENT_FIELDS.has(field.id)&&field.id!=='letter_reference');
    const additions=documentFields.find(field=>field.id==='letter_additions');
    if(additions)Object.assign(additions,{type:'richtext',full:true,label:'Optionale Ergänzungen / konkrete Angaben'});
    schema.sections=[
      {title:'Bezug (optional)',fields:[Object.assign(reference,{label:'Ihr Zeichen / Vertrags- oder Kundennummer (optional)',required:false,full:true})]},
      {title:'Originaltext und Ergänzungen',fields:documentFields}
    ];
  }

  function removeMixedRecipientFieldsV248(){
    const fields=state?.reports?.[ID]?.fields;
    if(!fields)return false;
    let changed=false;
    RECIPIENT_FIELDS.forEach(fieldId=>{if(Object.prototype.hasOwnProperty.call(fields,fieldId)){delete fields[fieldId];changed=true}});
    return changed;
  }

  function applyCareNoticeV248(){
    configureCareNoticeSchemaV248();
    state.ui=state.ui||{};
    ensureExportOptions();
    const options=state.ui.exportOptions[ID]||(state.ui.exportOptions[ID]={});
    let changed=removeMixedRecipientFieldsV248();
    if(Number(state.ui.careNoticeFieldsVersion||0)<248){
      Object.assign(options,{recipientType:'export',recipientContactKey:'',manualRecipient:null});
      state.ui.careNoticeFieldsVersion=248;
      changed=true;
    }
    if(changed)try{saveState()}catch(_error){}
  }

  const style=document.createElement('style');
  style.id='care-notice-editors-v248-style';
  style.textContent=`
    #printArea.care-notice-v248 [data-wrap="letter_body"] .free-rich-editor,
    #printArea.care-notice-v248 [data-wrap="letter_additions"] .free-rich-editor{
      background:#fff!important;
    }
    #printArea.care-notice-v248 [data-wrap="letter_body"] .free-rich-toolbar,
    #printArea.care-notice-v248 [data-wrap="letter_additions"] .free-rich-toolbar{
      background:#f7fafc!important;
    }
    #printArea.care-notice-v248 [data-richfield="letter_body"],
    #printArea.care-notice-v248 [data-richfield="letter_additions"]{
      min-height:96px!important;
      height:96px;
      max-height:none!important;
      overflow:auto!important;
      resize:vertical!important;
      box-sizing:border-box!important;
      background:#fff!important;
      color:#1f2933!important;
    }
  `;
  document.head.appendChild(style);

  function growCareNoticeEditorV248(editor,initial=false){
    if(!editor)return;
    const prior=initial?0:editor.getBoundingClientRect().height;
    editor.style.height='auto';
    editor.style.height=`${Math.ceil(Math.max(96,editor.scrollHeight+2,prior))}px`;
  }

  function setupCareNoticeEditorsV248(){
    const area=document.getElementById('printArea');
    if(!area)return;
    area.classList.toggle('care-notice-v248',currentReport===ID);
    if(currentReport!==ID)return;
    area.querySelectorAll('[data-richfield="letter_body"],[data-richfield="letter_additions"]').forEach(editor=>{
      /* Die Ausgangshöhe wird nur einmal gesetzt. Eine vom Benutzer per
         Ziehgriff vergrößerte Höhe bleibt bei späteren Render-/Eingabezyklen
         erhalten. */
      const initial=editor.dataset.careNoticeAutogrowBound!=='1';
      growCareNoticeEditorV248(editor,initial);
      if(editor.dataset.careNoticeAutogrowBound==='1')return;
      editor.dataset.careNoticeAutogrowBound='1';
      editor.addEventListener('input',()=>growCareNoticeEditorV248(editor,false));
    });
  }

  /* Die Formatierungsleiste bearbeitet den zuletzt fokussierten Editor. Das ist
     bei zwei Rich-Text-Feldern entscheidend und behebt zugleich die alte feste
     Bindung an das Freidokument-Feld. */
  document.addEventListener('focusin',event=>{
    const editor=event.target?.closest?.('#printArea [data-richfield]');
    if(editor)window.__activeRichEditorV248=editor;
  },true);
  const contextualRichFocusV248=function(){
    const focused=document.activeElement?.closest?.('#printArea [data-richfield]');
    const remembered=window.__activeRichEditorV248;
    const editor=focused||(remembered?.isConnected?remembered:null)||document.querySelector('#printArea [data-richfield]');
    editor?.focus();
    return editor;
  };
  window.richFocus=contextualRichFocusV248;
  try{richFocus=contextualRichFocusV248}catch(_error){}

  applyCareNoticeV248();

  const priorRenderReportV248=window.renderReport||renderReport;
  const careNoticeRenderReportV248=function(){
    if(currentReport===ID)applyCareNoticeV248();
    const result=priorRenderReportV248.apply(this,arguments);
    requestAnimationFrame(setupCareNoticeEditorsV248);
    return result;
  };
  window.renderReport=careNoticeRenderReportV248;
  try{renderReport=careNoticeRenderReportV248}catch(_error){}

  const priorShowDocumentInfoV248=window.showDocumentInfo||showDocumentInfo;
  const careNoticeShowDocumentInfoV248=function(id){
    if(id===ID)applyCareNoticeV248();
    return priorShowDocumentInfoV248.apply(this,arguments);
  };
  window.showDocumentInfo=careNoticeShowDocumentInfoV248;
  try{showDocumentInfo=careNoticeShowDocumentInfoV248}catch(_error){}

  try{if(currentReport===ID)renderReport()}catch(_error){}
})();
/* care-notice-fields-and-editors-v248-end */

/* care-notice-recipient-reference-v249-start */
(()=>{
  'use strict';
  const ID='letter_care_notice';
  const clean=value=>String(value??'').trim();

  function contactReferenceV249(contact){
    if(!contact)return '';
    const values=[
      contact.fileNumber,
      contact.orderNumber,
      contact.processNumber,
      contact.customerNumber,
      contact.contractNumber,
      contact.clientNumber,
      contact.accountNumber,
      contact.bgNumber,
      contact.memberNumber,
      contact.insuranceNumber,
      contact.reference
    ];
    return clean(values.find(value=>clean(value))||'');
  }

  function findRecipientContactV249(options){
    if(options?._effectiveContact)return options._effectiveContact;
    const key=clean(options?.recipientContactKey);
    if(!key)return null;
    try{
      const contact=window.phase5FindContact?.(key);
      if(contact)return contact;
    }catch(_error){}
    const contacts=Array.isArray(state.caseData?.contacts)?state.caseData.contacts:[];
    return contacts.find(contact=>{
      const contactKey=clean(contact?.key||contact?.id);
      if(contactKey===key)return true;
      try{return clean(window.phase5ContactKey?.(contact))===key}catch(_error){return false}
    })||null;
  }

  function resolvedRecipientReferenceV249(options){
    const contact=findRecipientContactV249(options);
    if(contact)return contactReferenceV249(contact);

    const kind=clean(options?._resolvedRecipientType||options?.recipientType).toLowerCase();
    if(kind==='manual')return clean(options?.manualRecipient?.reference);
    if(kind==='authority')return clean(state.caseData?.care?.authorityFileNumber);
    if(kind==='court')return clean(state.caseData?.care?.fileNumber);
    return '';
  }

  function effectiveReferenceV249(data,options){
    const entry=data?.fields?.letter_reference||{};
    const manualValue=clean(entry.value);
    if(entry.source==='manual'&&manualValue)return manualValue;
    return resolvedRecipientReferenceV249(options);
  }

  const previousGetExportOptionsV249=typeof window.getExportOptions==='function'
    ?window.getExportOptions
    :(typeof getExportOptions==='function'?getExportOptions:null);
  if(!previousGetExportOptionsV249)return;

  function syncReferenceV249(options){
    const data=state.reports?.[ID];
    if(!data?.fields)return false;
    const current=data.fields.letter_reference||{};
    if(current.source==='manual'&&clean(current.value))return false;

    const next=resolvedRecipientReferenceV249(options||{});
    if(clean(current.value)===next&&current._recipientReferenceAutoV249===true)return false;
    data.fields.letter_reference={
      ...current,
      value:next,
      source:next?'master':'empty',
      reviewed:!!next,
      updatedAt:new Date().toISOString(),
      _recipientReferenceAutoV249:true
    };
    try{saveState()}catch(_error){}
    return true;
  }

  const getExportOptionsV249=function(id){
    const options=previousGetExportOptionsV249.apply(this,arguments)||{};
    if(id===ID){
      options.recipientReference=effectiveReferenceV249(state.reports?.[ID],options);
      syncReferenceV249(options);
    }
    return options;
  };
  window.getExportOptions=getExportOptionsV249;
  try{getExportOptions=getExportOptionsV249}catch(_error){}

  window.resolveRecipientReferenceV249=resolvedRecipientReferenceV249;
  window.effectiveCareNoticeReferenceV249=effectiveReferenceV249;

  const previousRenderReportV249=typeof window.renderReport==='function'
    ?window.renderReport
    :(typeof renderReport==='function'?renderReport:null);
  const renderReportV249=function(){
    if(currentReport===ID)getExportOptionsV249(ID);
    return previousRenderReportV249?.apply(this,arguments);
  };
  window.renderReport=renderReportV249;
  try{renderReport=renderReportV249}catch(_error){}

  try{if(currentReport===ID)getExportOptionsV249(ID)}catch(_error){}
})();
/* care-notice-recipient-reference-v249-end */
