
/* Flache Original-PDFs duerfen niemals durch ein generisches "Ausfuellblatt" ergaenzt werden.
   Der Anfangsbericht wird auf seinen vier Originalseiten befuellt. Weitere flache Vorlagen bleiben
   bis zu einer eigenen, visuell geprueften Koordinatenzuordnung fuer den Originalexport gesperrt. */
(()=>{
  'use strict';
  const ID='initial';
  const EXPECTED_PAGES=4;
  const DIRECT_FIELD_IDS=new Set([
    'registered_address','current_residence','residence_type','planned_housing_changes','housing_notes',
    'treating_doctors','severe_diseases','treatment_care','resources','impairments','care_level','care_allowance','health_notes',
    'relatives','family_situation','social_contacts','relationship','social_notes',
    'employment_status','employer_occupation','daily_life','goals','measures','against_will','special_matters','goal_notes',
    'can_express_wishes','wishes_care','wishes_assets','desired_outcome','prevent_outcome','unfulfillable_wishes',
    'self_managed_assets','first_contact','contact_count','future_contacts','can_initiate_contact','contact_limit_reason','contact_notes'
  ]);
  const PENDING_MESSAGE='Diese flache Original-PDF besitzt keine Formularfelder. Für sie ist noch keine visuell geprüfte Direktzuordnung vorhanden; ein generisches Ausfüllblatt wird bewusst nicht mehr angehängt.';

  function norm(value){
    return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de-DE').replace(/[^a-z0-9]+/g,' ').trim();
  }
  function plain(value){
    if(value===undefined||value===null)return '';
    if(Array.isArray(value))return value.map(plain).filter(Boolean).join(', ');
    if(typeof value==='object'){
      const preferred=['title','name','description','text','value','status','priority','targetDate','decisionDate'];
      const parts=preferred.filter(key=>!isEmpty(value[key])).map(key=>`${key}: ${plain(value[key])}`);
      if(parts.length)return parts.join('; ');
      return Object.entries(value).filter(([,entry])=>!isEmpty(entry)).map(([key,entry])=>`${key}: ${plain(entry)}`).join('; ');
    }
    let text=String(value);
    if(/<[^>]+>/.test(text)){
      const node=document.createElement('div');node.innerHTML=text;text=node.textContent||'';
    }
    return pdfSafeText(text).replace(/\s+/g,' ').trim();
  }
  function dateText(value){return plain(normalizePdfDate(value))}
  function fieldValue(data,id){return data?.fields?.[id]?.value??reportFieldValue(ID,id)}
  function markFilled(log,id){if(id&&!log.filled.includes(id))log.filled.push(id)}
  function splitLine(text,font,size,width){
    const source=String(text||'').trim();
    if(!source)return {line:'',rest:''};
    if(font.widthOfTextAtSize(source,size)<=width)return {line:source,rest:''};
    let low=1,high=source.length,best=0;
    while(low<=high){
      const mid=Math.floor((low+high)/2);
      if(font.widthOfTextAtSize(source.slice(0,mid),size)<=width){best=mid;low=mid+1}else high=mid-1;
    }
    if(best<1)return {line:'',rest:source};
    let cut=source.lastIndexOf(' ',best);
    if(cut<Math.max(1,Math.floor(best*.45)))cut=best;
    return {line:source.slice(0,cut).trim(),rest:source.slice(cut).trim()};
  }
  function fitRegions(text,regions,font,preferred=8,min=5.25){
    const source=plain(text);
    if(!source)return {size:preferred,lines:[],rest:''};
    for(let size=preferred;size>=min-.001;size-=.25){
      let rest=source;const lines=[];
      for(const region of regions){
        const part=splitLine(rest,font,size,region.w);lines.push(part.line);rest=part.rest;
        if(!rest)break;
      }
      if(!rest)return {size,lines,rest:''};
    }
    let rest=source;const lines=[];
    for(const region of regions){const part=splitLine(rest,font,min,region.w);lines.push(part.line);rest=part.rest;if(!rest)break}
    return {size:min,lines,rest};
  }
  function drawRegions(page,font,log,id,text,regions,options={}){
    const source=plain(text);if(!source)return;
    const fitted=fitRegions(source,regions,font,options.size||8,options.minSize||5.25);
    fitted.lines.forEach((line,index)=>{
      if(!line)return;
      const region=regions[index];
      page.drawText(line,{x:region.x,y:region.y+(options.dy??1.7),size:fitted.size,font,color:PDFLib.rgb(0,0,0)});
    });
    markFilled(log,id);
    if(fitted.rest)log.overflow.push({field:id,label:allSchemaFields(ID).find(field=>field.id===id)?.label||id,remaining:fitted.rest});
  }
  function drawCheck(page,x,y){
    const half=2.15,thickness=.75,color=PDFLib.rgb(0,0,0);
    page.drawLine({start:{x:x-half,y:y-half},end:{x:x+half,y:y+half},thickness,color});
    page.drawLine({start:{x:x-half,y:y+half},end:{x:x+half,y:y-half},thickness,color});
  }
  /* Stammdaten fuer die Koordinatenkarten: Vordrucke haben Kopffelder (Absender, Gericht,
     Ort/Datum), die kein Dokumentenfeld haben. Ueber Schluessel mit dem Vorsatz "stamm." koennen
     Karten diese Werte an die Originalposition schreiben. */
  /* toLocaleDateString liefert je nach Umgebung "4.8.2026"; auf Vordrucken sind zweistellige
     Tages- und Monatsangaben ueblich. */
  function heuteDeutsch(){
    const d=new Date();
    return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`;
  }
  window.__stammwertV262=function(schluessel){
    try{
      const person=state.caseData?.person||{}, care=state.caseData?.care||{};
      const b=caregiverDetails();
      const postfach=care.courtPostbox?(/^postfach\b/i.test(care.courtPostbox)?care.courtPostbox:`Postfach ${care.courtPostbox}`):'';
      const werte={
        betreuerName:b.name, betreuerAnschrift:b.address, betreuerTelefon:b.phone,
        betreuerStrasse:b.street||b.address, betreuerPlzOrt:b.postalCity||'',
        betreuerOrt:(window.officeProfile||{}).city||OFFICE.city||'',
        gerichtName:care.courtName||'',
        gerichtOrt:String(care.courtName||'').replace(/^\s*Amtsgericht\s+/i,''),
        gerichtStrasse:care.courtStreet||postfach,
        gerichtPlzOrt:[care.courtPostal,care.courtCity].filter(Boolean).join(' '),
        aktenzeichen:care.fileNumber||'',
        uebernahmeDatum:care.takeoverDate||care.startDate||'',
        personName:person.fullName||[person.firstName,person.lastName].filter(Boolean).join(' '),
        personGeburtsdatum:person.birthDate||'', personAnschrift:person.address||'',
        ortDatum:[(window.officeProfile||{}).city||OFFICE.city||'',heuteDeutsch()].filter(Boolean).join(', '),
        datum:heuteDeutsch()
      };
      /* Nur eigene Schluessel bedienen - sonst liefern geerbte Prototyp-Namen (constructor,
         hasOwnProperty ...) eine Funktion als Wert (relevant fuer stamm.*-Anker eigener Karten). */
      return Object.prototype.hasOwnProperty.call(werte,schluessel)?(werte[schluessel]??''):'';
    }catch(_error){return ''}
  };

  function caregiverDetails(){
    let source={};
    try{source=typeof v159CareApplicationCaregiver==='function'?v159CareApplicationCaregiver():{}}catch(_error){}
    let cached={};
    try{cached=window.__sigStore?.caregiverCached?.()?.caregiver||{}}catch(_error){}
    const profile=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||{};
    const name=String(cached.name||[cached.firstName,cached.lastName].filter(Boolean).join(' ')||source.name||officeNameWithDegree()).trim();
    const street=[profile.street,[profile.houseNumber,profile.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();
    const postalCity=[profile.postalCode||profile.postal,profile.city].filter(Boolean).join(' ').trim();
    const address=String(profile.formattedAddress||[street,postalCity].filter(Boolean).join(', ')||source.address||OFFICE.address||'').trim();
    const phone=String(profile.phone||profile.mobile||cached.phone||OFFICE.phone||'').trim();
    const fax=String(profile.fax||cached.fax||'').trim();
    return {name,address,street,postalCity,phone:fax?`${phone}${phone?' / ':''}Fax ${fax}`:phone};
  }
  function placeDate(){
    try{const value=window.__docPlaceDate?.();if(value?.text)return value.text}catch(_error){}
    const profile=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||{};
    return [profile.city,todayDE()].filter(Boolean).join(', ');
  }
  function rows(...values){return values.map(([x,y,w])=>({x,y,w}))}

  async function createInitialOriginalPdfV253(options={}){
    const cfg=OFFICIAL_PDF_TEMPLATES[ID];
    if(!cfg?.elementId)throw new Error('Die eingebettete Originalvorlage des Anfangsberichts fehlt.');
    const schemaIds=allSchemaFields(ID).map(field=>field.id);
    const notMapped=schemaIds.filter(id=>!DIRECT_FIELD_IDS.has(id));
    if(notMapped.length)throw new Error(`Direktzuordnung des Anfangsberichts unvollständig: ${notMapped.join(', ')}.`);
    const pdf=await PDFLib.PDFDocument.load(await embeddedPdfBytes(cfg.elementId),{ignoreEncryption:true});
    if(pdf.getPageCount()!==EXPECTED_PAGES)throw new Error(`Die Originalvorlage hat ${pdf.getPageCount()} statt ${EXPECTED_PAGES} Seiten.`);
    const regular=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const pages=pdf.getPages(),data=options.reportData||state.reports?.[ID]||{},log={filled:[],missing:[],overflow:[],sourcePages:EXPECTED_PAGES,outputPages:EXPECTED_PAGES};
    const value=id=>fieldValue(data,id);
    const p1=pages[0],p2=pages[1],p3=pages[2],p4=pages[3];

    /* Seite 1 enthaelt in der gelieferten Vorlage eine weisse Ink-Annotation ueber einer alten
       Mainzer Gerichtsanschrift. Sie liegt stets vor neuem Seiteninhalt und wuerde aktuelle Daten
       teilweise verdecken; der kontrollierte Empfaengerblock unten ersetzt sie vollstaendig. */
    p1.node.delete(PDFLib.PDFName.of('Annots'));

    const caregiver=caregiverDetails(),person=state.caseData?.person||{},care=state.caseData?.care||{};
    drawRegions(p1,regular,log,'master.caregiverName',caregiver.name,rows([70.5,808.5,224.25]),{size:8.5,minSize:6});
    drawRegions(p1,regular,log,'master.caregiverAddress',caregiver.address,rows([70.5,782.25,224.25]),{size:8.5,minSize:5.5});
    drawRegions(p1,regular,log,'master.caregiverPhone',caregiver.phone,rows([70.5,745.5,224.25]),{size:8,minSize:5.5});
    const courtPostbox=String(care.courtPostbox||'').trim();
    const courtPostboxLine=courtPostbox?(/^postfach\b/i.test(courtPostbox)?courtPostbox:`Postfach ${courtPostbox}`):'';
    const courtAddressLine=care.courtStreet||courtPostboxLine;
    const courtPostalCity=[care.courtPostal,care.courtCity].filter(Boolean).join(' ');
    /* Die Quelldatei enthaelt in diesem freien Bereich unsichtbare historische Empfaengerdaten.
       Der weisse Hintergrund verhindert, dass sie beim Hinzufuegen des aktuellen Gerichts aufleben. */
    p1.drawRectangle({x:69,y:602,width:227,height:64,color:PDFLib.rgb(1,1,1)});
    drawRegions(p1,regular,log,'master.courtName',care.courtName||'',rows([70.5,651,224.25]),{size:11,minSize:7.5,dy:0});
    drawRegions(p1,regular,log,'master.courtAddressLine',courtAddressLine,rows([70.5,636.75,224.25]),{size:11,minSize:7.5,dy:0});
    drawRegions(p1,regular,log,'master.courtPostalCity',courtPostalCity,rows([70.5,609,224.25]),{size:11,minSize:7.5,dy:0});
    drawRegions(p1,regular,log,'master.fileNumber',care.fileNumber||'',rows([90,564,180]),{size:8.5,minSize:5.5});
    drawRegions(p1,regular,log,'master.personName',fullName(),rows([141,549.75,249]),{size:8.5,minSize:5.5});
    drawRegions(p1,regular,log,'master.birthDate',dateText(person.birthDate),rows([439.5,549.75,84]),{size:8,minSize:5.25});
    drawRegions(p1,regular,log,'master.takeoverDate',dateText(care.takeoverDate||care.startDate),rows([307.5,510,216]),{size:8.5,minSize:5.5});

    drawRegions(p1,regular,log,'registered_address',value('registered_address'),rows([253.5,421.5,270]),{size:8});
    drawRegions(p1,regular,log,'current_residence',value('current_residence'),rows([205.5,382.5,318]),{size:8});
    const residenceOptions=['eigene Häuslichkeit','Krankenhaus','Reha- oder Therapieeinrichtung','sonstige Unterkunft','Heim/Einrichtung','geschlossene Abteilung'];
    const residenceY=[371.5,357.25,343,328.75,314.5,300.25],residenceRaw=value('residence_type');
    const residenceValues=(Array.isArray(residenceRaw)?residenceRaw:[residenceRaw]).map(plain).filter(Boolean);
    for(const selected of residenceValues){
      const index=residenceOptions.findIndex(option=>norm(option)===norm(selected));
      if(index<0)log.overflow.push({field:'residence_type',label:'Art des Aufenthalts',remaining:selected});
      else drawCheck(p1,112.5,residenceY[index]);
    }
    if(residenceValues.length)markFilled(log,'residence_type');
    drawRegions(p1,regular,log,'planned_housing_changes',value('planned_housing_changes'),rows([265.5,268.5,258],[73.5,254.25,450],[73.5,240,450]),{size:8,minSize:5.75});
    drawRegions(p1,regular,log,'housing_notes',value('housing_notes'),rows([241.5,211.5,282],[73.5,197.25,450],[73.5,183,450]),{size:8,minSize:5.75});

    drawRegions(p2,regular,log,'treating_doctors',value('treating_doctors'),rows([199.5,783.75,324],[73.5,769.5,450],[73.5,755.25,450]),{size:8,minSize:5.75});
    drawRegions(p2,regular,log,'severe_diseases',value('severe_diseases'),rows([229.5,726.75,294],[73.5,712.5,450],[73.5,698.25,450]),{size:8,minSize:5.75});
    drawRegions(p2,regular,log,'treatment_care',value('treatment_care'),rows([187.5,669.75,336],[73.5,655.5,450],[73.5,641.25,450]),{size:8,minSize:5.75});
    drawRegions(p2,regular,log,'resources',value('resources'),rows([277.5,612.75,246],[73.5,598.5,450],[73.5,584.25,450]),{size:8,minSize:5.5});
    drawRegions(p2,regular,log,'impairments',value('impairments'),rows([259.5,555.75,264],[73.5,541.5,450],[73.5,527.25,450]),{size:8,minSize:5.5});
    const careLevel=plain(value('care_level')),allowance=plain(value('care_allowance'));
    const shortLevel=careLevel.match(/\b([1-5])\b/)?.[1]||careLevel;
    if(shortLevel){drawCheck(p2,138,502);markFilled(log,'care_level')}
    drawRegions(p2,bold,log,'care_level',shortLevel,rows([303.75,498.75,12]),{size:8,minSize:5.25});
    if(['bewilligt','beantragt'].includes(norm(allowance))){drawCheck(p2,324.75,502)}
    if(allowance)markFilled(log,'care_allowance');
    const careSummary=[careLevel?`Pflegegrad: ${careLevel}`:'',allowance?`Pflegegeld: ${allowance}`:''].filter(Boolean).join(' · ');
    drawRegions(p2,regular,log,'care_level/care_allowance',careSummary,rows([334,484.5,189]),{size:6.5,minSize:5.25});
    drawRegions(p2,regular,log,'health_notes',value('health_notes'),rows([151.5,470.25,372],[73.5,456,450],[73.5,441.75,450]),{size:8,minSize:5.75});
    drawRegions(p2,regular,log,'relatives',value('relatives'),rows([367.5,376.5,156],[73.5,362.25,450],[73.5,348,450],[73.5,333.75,450]),{size:8,minSize:5.5});
    drawRegions(p2,regular,log,'family_situation',value('family_situation'),rows([421.5,305.25,102],[73.5,291,450],[73.5,276.75,450]),{size:8,minSize:5.5});
    drawRegions(p2,regular,log,'social_contacts',value('social_contacts'),rows([427.5,248.25,96],[73.5,234,450],[73.5,219.75,450],[73.5,205.5,450]),{size:8,minSize:5.5});
    drawRegions(p2,regular,log,'relationship',value('relationship'),rows([367.5,177,156],[73.5,162.75,450],[73.5,148.5,450]),{size:8,minSize:5.5});
    drawRegions(p2,regular,log,'social_notes',value('social_notes'),rows([151.5,120,372],[73.5,105.75,450],[73.5,91.5,450]),{size:8,minSize:5.75});

    const employment=plain(value('employment_status')),occupation=plain(value('employer_occupation'));
    if(employment||occupation){
      let employmentText=occupation,region=[331.5,769.5,192];
      if(norm(employment)===norm('Arbeitsverhältnis')){drawCheck(p3,79.5,787);region=[331.5,783.75,192]}
      else if(norm(employment)===norm('Beschäftigungsangebot / Tagesstruktur')){drawCheck(p3,79.5,772.75)}
      else employmentText=[employment?`Status: ${employment}`:'',occupation].filter(Boolean).join(' · ');
      drawRegions(p3,regular,log,'employment_status',employmentText||employment,rows(region),{size:7.5,minSize:5.25});
      if(occupation)markFilled(log,'employer_occupation');
      if(employment)markFilled(log,'employment_status');
    }
    drawRegions(p3,regular,log,'daily_life',value('daily_life'),rows([283.5,741,240],[73.5,726.75,450]),{size:8,minSize:5.5});
    drawRegions(p3,regular,log,'goals',value('goals'),rows([73.5,647.25,450],[73.5,633,450],[73.5,618.75,450],[73.5,604.5,450]),{size:8,minSize:5.25});
    drawRegions(p3,regular,log,'measures',value('measures'),rows([355.5,576,168],[73.5,561.75,450],[73.5,547.5,450],[73.5,533.25,450],[73.5,519,450]),{size:8,minSize:5.25});
    drawRegions(p3,regular,log,'special_matters',value('special_matters'),rows([349.5,490.5,174],[73.5,476.25,450],[73.5,462,450],[73.5,447.75,450],[73.5,433.5,450]),{size:8,minSize:5.25});
    drawRegions(p3,regular,log,'goal_notes',value('goal_notes'),rows([151.5,405,372],[73.5,390.75,450],[73.5,376.5,450]),{size:8,minSize:5.75});
    if(!isEmpty(value('against_will'))){
      p3.drawText('Handeln gegen den Willen der betreuten Person',{x:73.5,y:343,size:8,font:bold,color:PDFLib.rgb(0,0,0)});
      drawRegions(p3,regular,log,'against_will',value('against_will'),rows([73.5,328,450],[73.5,315,450],[73.5,302,450],[73.5,289,450],[73.5,276,450]),{size:7.5,minSize:5.25,dy:0});
    }

    const wishesAbility=plain(value('can_express_wishes')),wishChecks={ja:320.25,nein:349.5,bedingt:390.75};
    if(wishesAbility){const x=wishChecks[norm(wishesAbility)];if(x===undefined)log.overflow.push({field:'can_express_wishes',label:'Wunschfähigkeit',remaining:wishesAbility});else drawCheck(p4,x,787);markFilled(log,'can_express_wishes')}
    drawRegions(p4,regular,log,'wishes_care',value('wishes_care'),rows([73.5,741,450],[73.5,726.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'wishes_assets',value('wishes_assets'),rows([133.5,684,390],[73.5,669.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'desired_outcome',value('desired_outcome'),rows([325.5,641.25,198],[73.5,627,450],[73.5,612.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'prevent_outcome',value('prevent_outcome'),rows([337.5,584.25,186],[73.5,570,450],[73.5,555.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'unfulfillable_wishes',value('unfulfillable_wishes'),rows([73.5,498.75,450],[73.5,484.5,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'self_managed_assets',value('self_managed_assets'),rows([403.5,456,120],[73.5,441.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'first_contact',dateText(value('first_contact')),rows([264,399,78]),{size:7.5,minSize:5.25});
    drawRegions(p4,regular,log,'contact_count',value('contact_count'),rows([296.25,384.75,78]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'future_contacts',value('future_contacts'),rows([391.5,370.5,132],[73.5,356.25,450]),{size:8,minSize:5.25});
    const contactAbility=plain(value('can_initiate_contact')),contactReason=plain(value('contact_limit_reason'));
    /* Die Begründungszeile gehört ausschließlich zu „nein/bedingt“. Ein historisch
       gespeicherter Text darf bei „ja“ weder gedruckt werden noch einen Überlauf auslösen. */
    let reasonText='';
    if(contactAbility){
      if(norm(contactAbility)==='ja')drawCheck(p4,79.5,316.75);
      else if(norm(contactAbility)==='nein'){drawCheck(p4,108.75,316.75);reasonText=contactReason}
      else if(norm(contactAbility)==='bedingt'){drawCheck(p4,108.75,316.75);reasonText=`bedingt${contactReason?` – ${contactReason}`:''}`}
      else log.overflow.push({field:'can_initiate_contact',label:'Kontaktaufnahme',remaining:contactAbility});
      markFilled(log,'can_initiate_contact');
    }
    if(reasonText)drawRegions(p4,regular,log,'contact_limit_reason',reasonText,rows([172.5,313.5,192]),{size:7.5,minSize:5.25});
    drawRegions(p4,regular,log,'contact_notes',value('contact_notes'),rows([151.5,285,372],[73.5,270.75,450]),{size:8,minSize:5.25});
    drawRegions(p4,regular,log,'master.placeDate',placeDate(),rows([70.5,203.25,198]),{size:8,minSize:5.5});

    if(!options.allowMissingSignature){
      try{await window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',false)}catch(_error){}
    }
    const signatureUrl=docSignatureDataUrl(ID),signature=signatureUrl?await phase3EmbedSignature(pdf,signatureUrl):null;
    if(signature){
      const dimensions=signature.scaleToFit(210,34);
      p4.drawImage(signature,{x:297+(228-dimensions.width)/2,y:205,width:dimensions.width,height:dimensions.height});
      markFilled(log,'master.caregiverSignature');
    }else if(!options.allowMissingSignature)throw new Error('Für den zuständigen Betreuer ist keine einbettbare PNG- oder JPEG-Unterschrift hinterlegt.');
    else log.missing.push('master.caregiverSignature');

    if(log.overflow.length){
      const fields=[...new Set(log.overflow.map(item=>item.label))];
      throw new Error(`Diese Angaben sind für die vorgesehenen Felder der Originalvorlage zu lang oder nicht eindeutig abbildbar: ${fields.join(', ')}. Bitte kürzen bzw. die Auswahl prüfen; es wird nichts abgeschnitten.`);
    }
    const bytes=new Uint8Array(await pdf.save({useObjectStreams:false}));
    const verification=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});
    log.outputPages=verification.getPageCount();
    if(log.outputPages!==EXPECTED_PAGES)throw new Error(`Sicherheitsprüfung fehlgeschlagen: Der Anfangsbericht hat ${log.outputPages} statt ${EXPECTED_PAGES} Seiten.`);
    return {bytes,log,unmapped:[]};
  }

  /* Vorhandene, echte Koordinatenmaps bleiben direkt; jeder alte Ausfuellblatt-Pfad wird gesperrt. */
  const pending=[];
  for(const [reportId,cfg] of Object.entries(OFFICIAL_PDF_TEMPLATES||{})){
    /* Auch eine als 'flat' gefuehrte Vorlage ist ohne Koordinatenkarte nicht einsatzbereit: sie
       wuerde sonst mit den Positionen der zuvor eingebetteten Fassung beschrieben. */
    if(!['flat-supplement','flat'].includes(cfg?.mode))continue;
    /* Die handgesetzte Direktzuordnung passt nur zur vierseitigen Mainzer Fassung. Weicht die
       Seitenzahl der eingebetteten Vorlage davon ab, wurde getauscht und sie gilt nicht mehr. */
    if(reportId===ID&&!OFFICIAL_COORDINATE_MAPS?.[ID]&&cfg.pages===EXPECTED_PAGES){Object.assign(cfg,{mode:'flat-overlay',ready:true,status:'visually-tested',mappingVersion:2,tested:true,pages:EXPECTED_PAGES,note:'Alle Editorangaben werden direkt auf die vier Seiten der Originalvorlage geschrieben.'});continue}
    if(OFFICIAL_COORDINATE_MAPS?.[reportId]){Object.assign(cfg,{mode:'flat',ready:true,status:'coordinate-map-restored',note:'Direkte Koordinatenzuordnung aktiv; kein Ausfuellblatt.'});continue}
    Object.assign(cfg,{mode:'flat-direct-pending',ready:false,status:'direct-mapping-required',tested:false,note:PENDING_MESSAGE});
    pending.push(reportId);
  }

  const priorCreateOfficialPdfV253=window.createOfficialPdf||createOfficialPdf;
  createOfficialPdf=async function(reportId){
    if(!window.__reportSwapDepth?.[reportId])window.__housingReportSyncV259?.sync(reportId,{save:false});
    /* Die handgesetzte Direktzuordnung gilt der vierseitigen Mainzer Fassung. Liegt eine
       Koordinatenkarte vor, wurde die Vorlage getauscht und der allgemeine Weg ist zustaendig. */
    if(reportId===ID&&!OFFICIAL_COORDINATE_MAPS?.[ID]&&OFFICIAL_PDF_TEMPLATES?.[ID]?.pages===EXPECTED_PAGES)return createInitialOriginalPdfV253()
    const cfg=OFFICIAL_PDF_TEMPLATES?.[reportId];
    if(['flat-supplement','flat-direct-pending'].includes(cfg?.mode))throw new Error(cfg.note||PENDING_MESSAGE);
    const result=await priorCreateOfficialPdfV253.apply(this,arguments);
    if(cfg?.mode==='flat'&&result?.unmapped?.length)throw new Error(`Nicht alle ausgefüllten Angaben sind der Originalvorlage zugeordnet: ${result.unmapped.join(', ')}.`);
    return result;
  };
  window.createOfficialPdf=createOfficialPdf;

  const priorDiagnosticsV253=window.officialTemplateDiagnostics||officialTemplateDiagnostics;
  officialTemplateDiagnostics=function(reportId){
    const cfg=OFFICIAL_PDF_TEMPLATES?.[reportId];
    if(reportId===ID){
      const fields=allSchemaFields(ID),requiredMissing=fields.filter(field=>field.required&&isEmpty(reportFieldValue(ID,field.id))).map(field=>field.label);
      return {cfg,schemaTotal:fields.length,mappedApp:fields.filter(field=>DIRECT_FIELD_IDS.has(field.id)).length,mappedPdf:fields.length,pdfTotal:fields.length,requiredMissing,filledUnmapped:[],schemaUnmapped:fields.filter(field=>!DIRECT_FIELD_IDS.has(field.id)).map(field=>field.label),invalidPdfNames:[],pdfUnused:[],formatWarnings:[],ready:true};
    }
    if(cfg?.mode==='flat-direct-pending'){
      const fields=allSchemaFields(reportId),filled=fields.filter(field=>!isEmpty(reportFieldValue(reportId,field.id))).map(field=>field.label);
      return {cfg,schemaTotal:fields.length,mappedApp:0,mappedPdf:0,pdfTotal:0,requiredMissing:fields.filter(field=>field.required&&isEmpty(reportFieldValue(reportId,field.id))).map(field=>field.label),filledUnmapped:filled,schemaUnmapped:fields.map(field=>field.label),invalidPdfNames:[],pdfUnused:[],formatWarnings:[PENDING_MESSAGE],ready:false};
    }
    return priorDiagnosticsV253.apply(this,arguments);
  };
  window.officialTemplateDiagnostics=officialTemplateDiagnostics;

  const priorDiagnosticsHtmlV253=window.officialDiagnosticsHTML||officialDiagnosticsHTML;
  officialDiagnosticsHTML=function(reportId){
    if(reportId!==ID)return priorDiagnosticsHtmlV253.apply(this,arguments);
    const diagnostic=officialTemplateDiagnostics(ID),missing=diagnostic.requiredMissing;
    return `<div class="official-template-status"><h4>Originalvorlage · Direktbefüllung</h4><div class="official-status-grid"><div class="official-status-item"><strong>${diagnostic.mappedApp}/${diagnostic.schemaTotal}</strong><span>Editorfelder direkt zugeordnet</span></div><div class="official-status-item"><strong>4/4</strong><span>Originalseiten bleiben erhalten</span></div><div class="official-status-item"><strong>${missing.length}</strong><span>fehlende Pflichtangaben</span></div><div class="official-status-item"><strong>0</strong><span>Zusatz-/Ausfüllblätter</span></div></div><div class="official-status-line ${missing.length?'warn':'ok'}">${missing.length?`Vor dem Versand noch ausfüllen: ${esc(missing.join(', '))}.`:'Alle Editorfelder sind dem Originalformular zugeordnet. Zu langer Text wird nicht abgeschnitten, sondern sicher gemeldet.'}</div></div>`;
  };
  window.officialDiagnosticsHTML=officialDiagnosticsHTML;

  window.createInitialOriginalPdfV253=createInitialOriginalPdfV253;
  window.flatOriginalOverlayDiagnosticsV253=()=>({initial:{mode:OFFICIAL_PDF_TEMPLATES?.[ID]?.mode,pages:EXPECTED_PAGES,mapped:DIRECT_FIELD_IDS.size,tested:!!OFFICIAL_PDF_TEMPLATES?.[ID]?.tested},pending:[...pending],supplementModes:Object.entries(OFFICIAL_PDF_TEMPLATES||{}).filter(([,cfg])=>cfg?.mode==='flat-supplement').map(([id])=>id)});
  window.runInitialOriginalOverlaySelfTestV253=async()=>{
    const sample={fields:{}};
    const values={
      registered_address:'Musterstrasse 12, 12345 Musterstadt',current_residence:'Wohnheim Sonnengarten, Musterstadt',residence_type:['Heim/Einrichtung'],planned_housing_changes:'Ein Umzug in eine ambulant betreute Wohnform wird gemeinsam vorbereitet.',housing_notes:'Die derzeitige Wohnsituation ist bis zum geplanten Wechsel gesichert.',
      treating_doctors:'Dr. Anna Beispiel (Hausarzt); Praxis Dr. B. Muster (Neurologie)',severe_diseases:'Neurologische Grunderkrankung und behandlungsbeduerftige Depression.',treatment_care:'Regelmaessige facharztliche Behandlung; Medikamente werden durch den Pflegedienst gestellt.',resources:'Gute Orientierung im vertrauten Umfeld; eigene Wuensche werden klar benannt.',impairments:'Unterstuetzungsbedarf bei Behoerdenpost, Finanzen und komplexen Entscheidungen.',care_level:'3',care_allowance:'bewilligt',health_notes:'Der Gesundheitszustand ist derzeit stabil.',
      relatives:'Maria Muster, Musterweg 4, 12345 Musterstadt',family_situation:'Regelmaessiger telefonischer Kontakt zur Schwester.',social_contacts:'Kontakte zu Mitbewohnern und zur Tagesstruktur.',relationship:'Die Zusammenarbeit ist vertrauensvoll; Entscheidungen werden gemeinsam besprochen.',social_notes:'Keine weiteren Besonderheiten.',
      employment_status:'Beschäftigungsangebot / Tagesstruktur',employer_occupation:'Tagesförderstätte Beispiel',daily_life:'Teilnahme an der Tagesstruktur; Freizeitaktivitaeten und Termine werden mit Unterstuetzung geplant.',
      goals:'Stabilisierung der Wohn- und Versorgungssituation sowie Sicherung der laufenden Leistungen.',measures:'Antraege wurden gestellt, Arzttermine koordiniert und die weitere Wohnperspektive abgestimmt.',against_will:'Es erfolgten keine Massnahmen gegen den Willen der betreuten Person.',special_matters:'Pruefung einer geeigneten ambulant betreuten Wohnform.',goal_notes:'Die Ziele werden beim naechsten persoenlichen Kontakt ueberprueft.',
      can_express_wishes:'ja',wishes_care:'Die betreute Person wuenscht verlaessliche Absprachen und fruehzeitige Information.',wishes_assets:'Ein frei verfuegbarer monatlicher Betrag soll erhalten bleiben.',desired_outcome:'Mehr Selbststaendigkeit bei stabiler Unterstuetzung im Alltag.',prevent_outcome:'Ein Verlust der Wohnung und Unterbrechungen der Versorgung sollen verhindert werden.',unfulfillable_wishes:'Der sofortige Umzug ist wegen fehlender Plaetze derzeit nicht moeglich.',self_managed_assets:'Ein monatlicher Barbetrag wird selbst verwaltet.',first_contact:'2026-07-01',contact_count:4,future_contacts:'mindestens monatlich und bei Bedarf',can_initiate_contact:'bedingt',contact_limit_reason:'telefonisch mit Unterstuetzung der Einrichtung',contact_notes:'Zusaetzliche Kontakte sind jederzeit nach Bedarf moeglich.'
    };
    Object.entries(values).forEach(([id,value])=>sample.fields[id]={value});
    const result=await createInitialOriginalPdfV253({reportData:sample,allowMissingSignature:true});
    const pdf=await PDFLib.PDFDocument.load(result.bytes,{ignoreEncryption:true});
    window.__initialOriginalTestBytesV253=result.bytes;
    return {ok:pdf.getPageCount()===EXPECTED_PAGES&&result.unmapped.length===0&&result.log.overflow.length===0,pages:pdf.getPageCount(),mapped:DIRECT_FIELD_IDS.size,filled:result.log.filled.length,missing:result.log.missing,bytes:result.bytes.length,supplementModes:window.flatOriginalOverlayDiagnosticsV253().supplementModes,pending:[...pending]};
  };

  /* ======================================================================
     Anfangsbericht – Editor- und Quellenkuratierung V254 (13.08.2026)
     - Aufenthaltsanschrift vollständig und master-synchron
     - belastbare Gesundheitsdaten direkt aus der Gesundheitsübersicht
     - ausgewählte Bedarfe-&-Wille-Einträge feldgenau statt Sammelblöcken
     - Kontaktturnus einseitig aus dem Kontaktmonitor
     - keine erfundenen Ressourcen, Beeinträchtigungen oder Beziehungsdaten
     ====================================================================== */
  const initialFieldV254=id=>allSchemaFields(ID).find(field=>field.id===id);
  const initialHintsV254={
    current_residence:'Stammdaten: Einrichtung und vollständige Anschrift; ohne Einrichtung wird die Meldeanschrift vorgeschlagen.',
    planned_housing_changes:'Automatisch nur aus den für Berichte ausgewählten, aktuellen Einträgen des Lebensbereichs „Wohnen“; sonst manuell oder mit KI.',
    severe_diseases:'Gesundheitsübersicht: dokumentierte Diagnosen. Bitte fachlich prüfen, welche davon für den Anfangsbericht als schwerwiegend relevant sind.',
    treatment_care:'Gesundheitsübersicht: Medikation, Krankenhaus/Pflege, Eingriffe/Behandlungen und konkret dokumentierte Arzttermine.',
    resources:'Keine belastbare strukturierte Quelle vorhanden. Bitte konkret manuell erfassen oder mit KI nur aus belegten Angaben formulieren.',
    impairments:'Keine belastbare strukturierte Funktionsbeurteilung vorhanden. Diagnose, GdB oder Pflegegrad werden nicht als Schwierigkeit umgedeutet.',
    care_level:'Kanonischer Pflegegrad aus den Stammdaten; Änderungen im Gesundheitsmenü werden dorthin zurückgeschrieben.',
    relatives:'Aktive Angehörige aus dem sozialen Netzwerk, einschließlich der dort gepflegten Anschriften und Kontaktdaten.',
    family_situation:'Familienbestand ist vorhanden; Kontaktqualität, Häufigkeit und Konflikte werden ohne Dokumentation nicht automatisch behauptet.',
    social_contacts:'Nur private bzw. soziale Bezugspersonen aus dem sozialen Netzwerk; Ärzte, Dienste, Behörden und Einrichtungen werden ausgeschlossen.',
    relationship:'Keine sichere automatische Quelle. Kontaktzahlen allein sagen nichts über die Qualität der Zusammenarbeit aus.',
    special_matters:'Aus aktuellen, für Berichte ausgewählten Bedarfen, Entscheidungen und Prüfungen – in kompakter Form.',
    goal_notes:'Keine automatische Sammelbefüllung. Nur ergänzende, hier wirklich passende Bemerkungen eintragen.',
    wishes_care:'Aus aktuellen, für Berichte ausgewählten Wünschen außerhalb des Bereichs Finanzen & Vermögen.',
    wishes_assets:'Aus aktuellen, für Berichte ausgewählten Wünschen im Bereich Finanzen & Vermögen.',
    desired_outcome:'Aus aktuellen, für Berichte ausgewählten Zielen und Wünschen – ohne technische Statusblöcke.',
    future_contacts:'Einseitige Vorbelegung aus dem fallbezogenen Turnus des Kontaktmonitors; eine manuelle Änderung hier verändert den Monitor nicht.',
    contact_limit_reason:'Nur die konkrete Einschränkung der selbständigen Kontaktaufnahme angeben. Ziele, Bedarfe oder allgemeine Entscheidungen gehören nicht hierher.'
  };
  Object.entries(initialHintsV254).forEach(([id,hint])=>{const field=initialFieldV254(id);if(field)field.hint=hint});
  const residenceTypeFieldV254=initialFieldV254('residence_type');if(residenceTypeFieldV254)residenceTypeFieldV254.full=true;

  SOURCE_LABELS.health='G';SOURCE_TITLES.health='aus Gesundheitsübersicht';
  SOURCE_LABELS.monitor='KM';SOURCE_TITLES.monitor='aus Kontaktmonitor';
  if(!document.getElementById('initial-editor-optimization-style-v254')){
    const style=document.createElement('style');style.id='initial-editor-optimization-style-v254';
    style.textContent=`
      .source-health{background:#8b5a22}.source-monitor{background:#3d6f96}
      @media screen{
        #field_employment_status,#field_employer_occupation,#field_can_express_wishes{
          height:38px;min-height:38px;box-sizing:border-box;line-height:normal
        }
        [data-wrap="care_level"] > #field_care_level,
        [data-wrap="care_allowance"] > #field_care_allowance,
        [data-wrap="future_contacts"] > #field_future_contacts,
        [data-wrap="can_initiate_contact"] > #field_can_initiate_contact{
          height:32px;min-height:32px;box-sizing:border-box;line-height:normal
        }
        [data-wrap="care_allowance"] > #field_care_allowance,
        [data-wrap="can_initiate_contact"] > #field_can_initiate_contact{
          padding-top:0;padding-bottom:0
        }
        [data-wrap="contact_limit_reason"][hidden]{display:none!important}
      }`;
    (document.head||document.documentElement).appendChild(style);
  }

  function initialRealV254(value){
    const text=String(value??'').trim();
    return text&&!/^(-{1,2}|—|–|k\.?\s*a\.?|n\/?a)$/i.test(text)?text:'';
  }
  function initialSameV254(a,b){try{return JSON.stringify(a)===JSON.stringify(b)}catch(_e){return a===b}}
  function initialSetManagedV254(id,value,source,managedSources=[source]){
    const report=state.reports?.[ID];if(!report)return false;
    report.fields=report.fields||{};
    const entry=report.fields[id];
    if(entry?.cleared)return false;
    const replaceable=!entry||(isEmpty(entry.value)&&!entry.cleared)||managedSources.includes(entry.source);
    if(!replaceable)return false;
    if(isEmpty(value)){
      if(!entry||!managedSources.includes(entry.source)||isEmpty(entry.value))return false;
      setReportValue(ID,id,'',source,true,false,true);return true;
    }
    if(entry&&initialSameV254(entry.value,value)&&entry.source===source)return false;
    setReportValue(ID,id,clone(value),source,true,false,true);return true;
  }
  function initialContactLineV254(entry){
    if(!entry)return '';
    const name=[entry.title,entry.firstName,entry.lastName].filter(initialRealV254).join(' ')||initialRealV254(entry.institution);
    const street=[entry.street,[entry.house,entry.houseLetter].filter(initialRealV254).join('')].filter(initialRealV254).join(' ');
    const place=[entry.postal,entry.city].filter(initialRealV254).join(' ');
    const address=[street,entry.postbox?`Postfach ${String(entry.postbox).replace(/^Postfach\s*/i,'')}`:'',place,entry.foreignAddress].filter(initialRealV254).join(', ');
    return [name,address,entry.phone||entry.mobile,entry.email].filter(initialRealV254).join(' – ');
  }
  function initialNetworkV254(){
    return (state.caseData?.socialNetwork||[]).filter(entry=>entry&&(!entry.status||norm(entry.status)==='aktiv'));
  }
  function initialRoleV254(entry){return norm([entry?.role,entry?.detail].filter(Boolean).join(' '))}
  function initialIsFamilyV254(entry){
    return /famil|angehor|mutter|vater|eltern|sohn|tochter|\bkind\b|ehe|lebenspartner|\bpartner\b|geschwister|bruder|schwester|cousin|cousine|tante|onkel|grossmutter|grossvater|grosseltern|enkel|neffe|nichte|schwieger|stief/.test(initialRoleV254(entry));
  }
  function initialIsPrivateSocialV254(entry){
    const role=initialRoleV254(entry);
    if(initialIsFamilyV254(entry))return false;
    if(/arzt|medizin|therap|klinik|krankenhaus|pflege|heim|einrichtung|sozialdienst|betreuungsdienst|behorde|gericht|jobcenter|sozialamt|versicherung|bank|vermieter|rechtsanw|notar|ambulant|\bamt\b/.test(role))return false;
    return /freund|bekannt|nachbar|bezugsperson|vertrauensperson|kontaktperson|verein|selbsthilfe|peer|mitbewohn|kolleg|pate|patin|begleit/.test(role);
  }
  function initialNetworkTextV254(predicate){
    const lines=initialNetworkV254().filter(predicate).map(entry=>{
      const role=[entry.role,entry.detail].filter(initialRealV254).join(' / '),contact=initialContactLineV254(entry);
      return [role,contact].filter(initialRealV254).join(': ');
    }).filter(Boolean);
    return [...new Map(lines.map(line=>[norm(line),line])).values()].join('\n');
  }
  function initialCurrentResidenceV254(){
    const person=state.caseData?.person||{},institution=initialRealV254(person.institution),address=initialRealV254(person.address);
    if(!institution)return address;
    if(!address)return institution;
    const ni=norm(institution),na=norm(address);
    if(na.includes(ni)||ni.includes(na))return address.length>=institution.length?address:institution;
    return `${institution}, ${address}`;
  }
  function initialEmploymentStatusV254(){
    const data=state.caseData||{},employment=initialRealV254(data.derived?.employment);
    if(employment)return 'Arbeitsverhältnis';
    const income=(data.livelihood?.income||[]).map(item=>norm([item.category,item.description,item.provider].join(' '))).join(' ');
    if(/erwerbsminder/.test(income))return 'erwerbsgemindert';
    if(/rente|pension/.test(income))return 'Rente';
    if(/arbeitslos|alg 1|arbeitslosengeld/.test(income))return 'arbeitslos';
    if(/tagesstruktur|werkstatt|beschaftigungsangebot/.test(income))return 'Beschäftigungsangebot / Tagesstruktur';
    return '';
  }

  const priorMasterAutoValueV254=masterAutoValue;
  masterAutoValue=function(reportId,field){
    if(reportId===ID&&field){
      if(field.id==='current_residence')return initialCurrentResidenceV254();
      if(field.id==='relatives')return initialNetworkTextV254(initialIsFamilyV254);
      if(field.id==='social_contacts')return initialNetworkTextV254(initialIsPrivateSocialV254);
      if(field.id==='employment_status')return initialEmploymentStatusV254();
      if(field.id==='care_level')return initialRealV254(state.caseData?.health?.careLevel||state.caseData?.healthInfo?.careLevel);
    }
    return priorMasterAutoValueV254(reportId,field);
  };
  window.masterAutoValue=masterAutoValue;

  function syncInitialMasterFieldsV254(){
    let changed=false;
    changed=initialSetManagedV254('current_residence',initialCurrentResidenceV254(),'master',['master'])||changed;
    changed=initialSetManagedV254('residence_type',masterResidenceType(),'master',['master'])||changed;
    changed=initialSetManagedV254('relatives',initialNetworkTextV254(initialIsFamilyV254),'master',['master'])||changed;
    changed=initialSetManagedV254('social_contacts',initialNetworkTextV254(initialIsPrivateSocialV254),'master',['master'])||changed;
    changed=initialSetManagedV254('employment_status',initialEmploymentStatusV254(),'master',['master'])||changed;
    changed=initialSetManagedV254('employer_occupation',state.caseData?.derived?.employment||'','master',['master'])||changed;
    return changed;
  }

  function initialDateV254(value){
    const text=initialRealV254(value),iso=text.match(/^(\d{4})-(\d{2})-(\d{2})/),de=text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
    if(iso)return `${iso[3]}.${iso[2]}.${iso[1]}`;
    if(de)return `${de[1].padStart(2,'0')}.${de[2].padStart(2,'0')}.${de[3]}`;
    return text;
  }
  function initialPeriodV254(from,to){
    const a=initialDateV254(from),b=initialDateV254(to);return a&&b&&a!==b?`${a}–${b}`:(a||b);
  }
  function initialUniqueV254(values){
    return [...new Map(values.map(initialRealV254).filter(Boolean).map(value=>[norm(value),value])).values()];
  }
  function initialHealthValuesV254(){
    const data=state.caseData||{},health=data.health||(data.health={}),info=data.healthInfo||(data.healthInfo={});
    const healthCare=initialRealV254(health.careLevel),infoCare=initialRealV254(info.careLevel);
    let canonicalChanged=false;
    if(healthCare&&infoCare!==healthCare){info.careLevel=healthCare;canonicalChanged=true}
    else if(!healthCare&&infoCare){health.careLevel=infoCare;canonicalChanged=true}
    const diagnoses=(Array.isArray(info.diagnoses)?info.diagnoses:[]).map(item=>{
      const core=[initialRealV254(item?.icd),initialRealV254(item?.text)].filter(Boolean).join(' – '),since=initialDateV254(item?.since);
      return core?`${core}${since?` (seit ${since})`:''}`:'';
    }).filter(Boolean);
    const medications=(Array.isArray(info.medications)?info.medications:[]).map(item=>[item?.name,item?.dose,item?.schedule].filter(initialRealV254).join(' · ')).filter(Boolean);
    const hospitals=(Array.isArray(info.hospital)?info.hospital:[]).map(item=>[item?.clinic,item?.reason,initialPeriodV254(item?.from,item?.to),item?.note,item?.recommendation].filter(initialRealV254).join(' · ')).filter(Boolean);
    const procedures=(Array.isArray(info.procedures)?info.procedures:[]).map(item=>[item?.procedure,item?.doctor,initialPeriodV254(item?.from,item?.to),item?.note,item?.recommendation].filter(initialRealV254).join(' · ')).filter(Boolean);
    const appointments=(Array.isArray(info.appointments)?info.appointments:[]).filter(item=>initialRealV254(item?.reason)||initialRealV254(item?.recommendation)).map(item=>[item?.doctor,item?.reason,initialPeriodV254(item?.from,item?.to),item?.note,item?.recommendation].filter(initialRealV254).join(' · ')).filter(Boolean);
    const treatment=[];
    if(medications.length)treatment.push(`Medikation: ${medications.join('; ')}`);
    if(hospitals.length)treatment.push(`Krankenhaus/Pflege: ${hospitals.join('; ')}`);
    if(procedures.length)treatment.push(`Eingriffe/Behandlungen: ${procedures.join('; ')}`);
    if(appointments.length)treatment.push(`Arzttermine: ${appointments.join('; ')}`);
    const healthNotes=[];
    if(initialRealV254(info.allergies))healthNotes.push(`Allergien/Unverträglichkeiten: ${initialRealV254(info.allergies)}`);
    if(initialRealV254(info.diagnosesNotes))healthNotes.push(`Hinweise zu Diagnosen: ${initialRealV254(info.diagnosesNotes)}`);
    if(initialRealV254(info.notes))healthNotes.push(`Weitere Gesundheitshinweise: ${initialRealV254(info.notes)}`);
    const healthDoctors=(Array.isArray(info.doctors)?info.doctors:[]).map(item=>[item?.name,item?.field,item?.phone,item?.email].filter(initialRealV254).join(' · ')).filter(Boolean);
    const derivedDoctors=String(data.derived?.doctors||'').split(/\r?\n/).map(initialRealV254).filter(Boolean);
    return {
      treating_doctors:initialUniqueV254([...healthDoctors,...derivedDoctors]).join('\n'),
      treatingSource:healthDoctors.length?'health':'master',
      severe_diseases:initialUniqueV254(diagnoses).join('; '),
      treatment_care:treatment.join('\n'),health_notes:healthNotes.join('\n'),
      care_level:initialRealV254(health.careLevel),canonicalChanged
    };
  }
  function syncInitialHealthFieldsV254(options={}){
    const values=initialHealthValuesV254();let changed=values.canonicalChanged;
    changed=initialSetManagedV254('treating_doctors',values.treating_doctors,values.treatingSource,['master','health'])||changed;
    changed=initialSetManagedV254('severe_diseases',values.severe_diseases,'health',['health'])||changed;
    changed=initialSetManagedV254('treatment_care',values.treatment_care,'health',['health'])||changed;
    changed=initialSetManagedV254('health_notes',values.health_notes,'health',['health'])||changed;
    changed=initialSetManagedV254('care_level',values.care_level,'master',['master'])||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    if(changed&&options.render)requestInitialRenderV254();
    return changed;
  }
  window.__syncInitialHealthFieldsV254=syncInitialHealthFieldsV254;

  function initialPlanningSelectedV254(records){
    const store=state.caseData?.goalDecisionPlanning||{},selected=new Set(Array.isArray(store.reportSelections)?store.reportSelections:[]);
    const source=Array.isArray(records)?records:(Array.isArray(store.records)?store.records:[]);
    return source.filter(record=>record&&selected.has(record.id));
  }
  function initialPlanningDoneV254(record){return /erreicht|abgeschlossen|verworfen/i.test(String(record?.status||''))}
  function initialPlanningTextV254(record){
    if(!record)return '';
    const smart=record.smart||{},decision=record.decision||{};
    const body=initialRealV254(record.type==='goal'?smart.formulation:'')||initialRealV254(record.type==='decision'?decision.result||decision.will:'')||initialRealV254(record.description||record.statement)||initialRealV254(record.title);
    const title=initialRealV254(record.title);
    return title&&body&&norm(title)!==norm(body)&&!norm(body).includes(norm(title))?`${title}: ${body}`:body;
  }
  function initialPlanningComposeV254(records){return initialUniqueV254(records.map(initialPlanningTextV254)).join('\n')}
  function syncInitialPlanningFieldsV254(options={}){
    const selected=initialPlanningSelectedV254(options.records),current=selected.filter(record=>!initialPlanningDoneV254(record));
    const area=(record,pattern)=>pattern.test(norm(record?.area||'')),type=(record,...types)=>types.includes(record?.type);
    const finance=record=>area(record,/finanz|vermogen/),housing=record=>area(record,/wohn/);
    const rejected=record=>/verworfen|abgelehnt|nicht erfull|unerfull|nicht umsetz|verhind|vermeid|gegen den willen|widerstand/i.test(norm(JSON.stringify(record||{})));
    const mappings={
      planned_housing_changes:initialPlanningComposeV254(current.filter(record=>housing(record)&&type(record,'goal','need','measure','wish','decision','review'))),
      goals:initialPlanningComposeV254(current.filter(record=>type(record,'goal'))),
      measures:initialPlanningComposeV254(current.filter(record=>type(record,'measure'))),
      against_will:initialPlanningComposeV254(current.filter(record=>type(record,'decision','wish')&&rejected(record))),
      special_matters:initialPlanningComposeV254(current.filter(record=>type(record,'need','measure','decision','review'))),
      goal_notes:'',
      wishes_care:initialPlanningComposeV254(current.filter(record=>type(record,'wish')&&!finance(record))),
      wishes_assets:initialPlanningComposeV254(current.filter(record=>type(record,'wish')&&finance(record))),
      desired_outcome:initialPlanningComposeV254(current.filter(record=>type(record,'goal','wish'))),
      prevent_outcome:initialPlanningComposeV254(current.filter(record=>rejected(record))),
      unfulfillable_wishes:initialPlanningComposeV254(selected.filter(record=>type(record,'wish','decision')&&rejected(record)))
    };
    let changed=false;
    Object.entries(mappings).forEach(([id,value])=>{changed=initialSetManagedV254(id,value,'planning',['planning'])||changed});
    /* Zielgenaue Altlasten-Migration: ausschließlich der nachweislich falsche BW-Sammelwert
       wird entfernt. Manuelle, KI- und Vorberichtstexte bleiben erhalten. */
    const reason=state.reports?.[ID]?.fields?.contact_limit_reason;
    if(reason?.source==='planning')changed=initialSetManagedV254('contact_limit_reason','','planning',['planning'])||changed;
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    return {reportId:ID,updated:changed?1:0,skipped:0,fields:Object.keys(mappings)};
  }
  window.__syncInitialPlanningFieldsV254=syncInitialPlanningFieldsV254;
  if(window.__goalDecisionPlanningBridge?.seedReport){
    const priorPlanningSeedV254=window.__goalDecisionPlanningBridge.seedReport;
    window.__goalDecisionPlanningBridge.seedReport=function(reportId,options={}){
      if(reportId===ID)return syncInitialPlanningFieldsV254(options);
      return priorPlanningSeedV254.apply(this,arguments);
    };
  }

  function initialTurnusTextV254(days){
    const value=Number(days),known={30:'monatlich',60:'alle zwei Monate',90:'vierteljährlich',120:'alle vier Monate',180:'halbjährlich',365:'jährlich'};
    return known[value]||(value>0?`alle ${value} Tage`:'');
  }
  let initialContactSyncRunV254=0;
  async function syncInitialContactFieldV254(options={}){
    if(typeof window.__kmDocData!=='function')return false;
    let caseId=String(window.__activeServerCaseId||'');
    try{if(!caseId&&typeof caseIdentityOf==='function')caseId=String(caseIdentityOf(state)||'')}catch(_e){}
    if(!caseId)return false;
    const run=++initialContactSyncRunV254,target=state,targetData=state.caseData,targetReport=state.reports?.[ID];
    let data=null;try{data=await window.__kmDocData(caseId,{})}catch(_e){return false}
    let currentId=String(window.__activeServerCaseId||'');
    try{if(!currentId&&typeof caseIdentityOf==='function')currentId=String(caseIdentityOf(state)||'')}catch(_e){}
    if(run!==initialContactSyncRunV254||currentId!==caseId||state!==target||state.caseData!==targetData||state.reports?.[ID]!==targetReport||!data||String(data.caseId||caseId)!==caseId)return false;
    const value=initialTurnusTextV254(data.turnusTage);if(!value)return false;
    const changed=initialSetManagedV254('future_contacts',value,'monitor',['monitor']);
    if(changed&&options.save!==false)try{saveState()}catch(_e){}
    if(changed&&options.render!==false)requestInitialRenderV254();
    return changed;
  }
  window.__syncInitialContactFieldV254=syncInitialContactFieldV254;
  if(typeof window.__kmSetTurnus==='function'){
    const priorSetTurnusV254=window.__kmSetTurnus;
    window.__kmSetTurnus=async function(){const result=await priorSetTurnusV254.apply(this,arguments);await syncInitialContactFieldV254({render:true});return result};
  }

  const priorAiInstructionV254=aiFieldInstruction;
  aiFieldInstruction=function(field){
    if(currentReport===ID&&field?.id==='contact_limit_reason')return 'Nur bei „nein“ oder „bedingt“: ausschließlich eine konkret belegte Einschränkung der selbständigen Kontaktaufnahme knapp angeben. Keine Ziele, Bedarfe oder allgemeinen Entscheidungen übernehmen; ohne Beleg leer lassen.';
    if(currentReport===ID&&field?.id==='can_initiate_contact')return 'Nur aus einer ausdrücklichen, belegten Angabe ableiten. Nicht aus Telefonnummer, Kontaktzahl oder Kontaktturnus schließen. Zulässige Auswahl: ja | nein | bedingt.';
    if(currentReport===ID&&['resources','impairments','family_situation','relationship'].includes(field?.id))return 'Nur konkrete, belegte Tatsachen verwenden; keine Eigenschaften oder Beziehungsqualität aus Diagnosen, Pflegegrad, Adressdaten oder Kontaktzahlen ableiten.';
    return priorAiInstructionV254(field);
  };
  window.aiFieldInstruction=aiFieldInstruction;
  const priorOpenQuestionsV254=openQuestions;
  openQuestions=function(){
    const fields=priorOpenQuestionsV254();if(currentReport!==ID)return fields;
    const ability=norm(reportFieldValue(ID,'can_initiate_contact'));
    return fields.filter(field=>field.id!=='contact_limit_reason'||ability==='nein'||ability==='bedingt');
  };
  window.openQuestions=openQuestions;

  let initialRenderFrameV254=0;
  function requestInitialRenderV254(){
    if(currentReport!==ID||!document.getElementById('printArea'))return;
    const active=document.activeElement;if(active&&document.getElementById('printArea')?.contains(active))return;
    cancelAnimationFrame(initialRenderFrameV254);
    initialRenderFrameV254=requestAnimationFrame(()=>{if(currentReport===ID)renderReport()});
  }
  function decorateInitialEditorV254(){
    if(currentReport!==ID)return;
    const ability=document.getElementById('field_can_initiate_contact'),wrap=document.querySelector('[data-wrap="contact_limit_reason"]'),reason=document.getElementById('field_contact_limit_reason');
    const toggle=()=>{const show=['nein','bedingt'].includes(norm(ability?.value));if(wrap){wrap.hidden=!show;wrap.setAttribute('aria-hidden',show?'false':'true')}};
    if(reason){reason.maxLength=120;reason.placeholder='Konkrete Einschränkung der Kontaktaufnahme';}
    if(ability&&ability.dataset.initialReasonToggleV254!=='1'){ability.dataset.initialReasonToggleV254='1';ability.addEventListener('input',toggle);ability.addEventListener('change',toggle)}
    toggle();
  }
  const priorRenderReportV254=window.renderReport||renderReport;
  renderReport=function(){const result=priorRenderReportV254.apply(this,arguments);decorateInitialEditorV254();return result};
  window.renderReport=renderReport;

  ['__hiArr','__hiAdd','__hiDel','__hiQuickCreate'].forEach(name=>{
    const prior=window[name];if(typeof prior!=='function')return;
    window[name]=function(){const result=prior.apply(this,arguments);syncInitialHealthFieldsV254({render:true});return result};
  });
  if(typeof window.__hiSet==='function'){
    const priorHiSetV254=window.__hiSet;
    window.__hiSet=function(key,value){
      const result=priorHiSetV254.apply(this,arguments);
      if(key==='careLevel'){state.caseData.health=state.caseData.health||{};state.caseData.health.careLevel=value;try{saveState()}catch(_e){}}
      syncInitialHealthFieldsV254({render:true});return result;
    };
  }
  document.addEventListener('betreuung:remote-change',event=>{
    const paths=event?.detail?.paths||[];
    if(paths.some(path=>/^(healthInfo|health|person|socialNetwork|goalDecisionPlanning)\b/.test(String(path)))){
      const changed=syncInitialMasterFieldsV254()|syncInitialHealthFieldsV254({save:false})|Boolean(syncInitialPlanningFieldsV254({save:false}).updated);
      if(changed){try{saveState()}catch(_e){}requestInitialRenderV254()}
    }
  });

  const priorSeedReportV254=window.seedReport||seedReport;
  seedReport=function(reportId){
    const result=priorSeedReportV254.apply(this,arguments);
    if(reportId===ID){
      const changed=syncInitialMasterFieldsV254()|syncInitialHealthFieldsV254({save:false})|Boolean(syncInitialPlanningFieldsV254({save:false}).updated);
      if(changed)try{saveState()}catch(_e){}
      void syncInitialContactFieldV254({render:true});
    }
    return result;
  };
  window.seedReport=seedReport;

  window.__initialOptimizationV254={
    currentResidence:initialCurrentResidenceV254,healthValues:initialHealthValuesV254,
    planningText:initialPlanningTextV254,turnusText:initialTurnusTextV254,
    syncMaster:syncInitialMasterFieldsV254,syncHealth:syncInitialHealthFieldsV254,
    syncPlanning:syncInitialPlanningFieldsV254,syncContact:syncInitialContactFieldV254
  };
  try{ensureState();seedReport(ID);if(currentReport===ID)requestInitialRenderV254()}catch(_e){}
  /* initial-form-optimization-v254-end */

  if(location.hostname==='127.0.0.1'||location.hostname==='localhost'){
    window.downloadInitialOriginalOverlayTestV253=async()=>{const result=await window.runInitialOriginalOverlaySelfTestV253();downloadPdfBytes(window.__initialOriginalTestBytesV253,'Anfangsbericht Direktbefuellung Test.pdf');return result};
  }
})();
