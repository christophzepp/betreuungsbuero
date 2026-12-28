
(function(){
  'use strict';
  const ID='care_application_zepp';
  let coverLetterDepth=0;

  function fieldValue(data,id,fallback=''){
    const value=data?.fields?.[id]?.value;
    return isEmpty(value)?fallback:value;
  }
  function cleanCourtAddress(value,courtName){
    const lines=String(value||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    const normalize=value=>String(value||'').toLocaleLowerCase('de-DE').replace(/[^a-z0-9äöüß]+/g,' ').trim();
    if(lines.length&&normalize(lines[0])===normalize(courtName))lines.shift();
    return lines.join('\n');
  }
  function officePlace(){
    const profile=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||{};
    const direct=String(profile.city||profile.place||profile.town||'').trim();
    if(direct)return direct;
    const match=String(OFFICE.address||'').match(/(?:^|,)\s*\d{5}\s+([^,]+)(?:,|$)/);
    return String(match?.[1]||'').trim();
  }
  function caregiverName(){
    try{
      const cached=window.__sigStore?.caregiverCached?.();
      const caregiver=cached?.caregiver||{};
      const name=String(caregiver.name||[caregiver.firstName,caregiver.lastName].filter(Boolean).join(' ')||'').trim();
      if(name)return name;
    }catch(_e){}
    return officeNameWithDegree();
  }

  function applicationValues(data){
    const caseData=state.caseData||{},person=caseData.person||{},care=caseData.care||{};
    const court=fieldValue(data,'caz_court',care.courtName||'');
    const rawCourtAddress=fieldValue(data,'caz_court_address',care.courtPostalAddress||'');
    return {
      court,
      courtAddress:cleanCourtAddress(rawCourtAddress,court),
      fileNumber:fieldValue(data,'caz_file_number',care.fileNumber||''),
      personName:fieldValue(data,'caz_person_name',fullName()),
      birthDate:fieldValue(data,'caz_birth_date',person.birthDate||''),
      personAddress:fieldValue(data,'caz_person_address',person.address||[person.street,person.houseNumber,[person.postalCode||person.postal,person.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')),
      known:fieldValue(data,'caz_known',''),
      consent:fieldValue(data,'caz_consent',''),
      additional:fieldValue(data,'caz_additional','')
    };
  }
  function answerSentence(value,yesText,noText,label){
    const normalized=String(value||'').trim().toLocaleLowerCase('de-DE');
    if(['ja','j','yes','true','1'].includes(normalized))return yesText;
    if(['nein','n','no','false','0'].includes(normalized))return noText;
    return normalized?`${label}: ${String(value).trim()}.`:'';
  }
  async function caregiverSignature(pdf){
    const options=getDocumentOptions(ID);
    if(options.signatureId==='caregiver')await window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',false);
    const signatureUrl=options.ownSignature?docSignatureDataUrl(ID):'';
    if(options.signatureId==='caregiver'&&!signatureUrl)throw new Error('Für den zuständigen Betreuer ist keine Unterschrift hinterlegt.');
    return {options,signature:signatureUrl?await phase3EmbedSignature(pdf,signatureUrl):null};
  }

  async function createCaregiverApplicationLetterPdf(data){
    data=data||state.reports?.[ID]||{};
    const values=applicationValues(data);
    const pdf=await PDFLib.PDFDocument.create();
    const __fonts=await window.__unifiedDocumentFonts(pdf);
    const pdfSafeText=__fonts.unicode?window.__unifiedText:window.__pdfSafeTextOriginal;
    const page=pdf.addPage([595.28,841.89]);
    const regular=__fonts.regular;
    const bold=__fonts.bold;
    const blue=PDFLib.rgb(31/255,78/255,120/255);
    const ink=PDFLib.rgb(.08,.11,.14);
    const muted=PDFLib.rgb(.34,.40,.45);
    const {options,signature}=await caregiverSignature(pdf);

    /* Exakt dieselbe Geschäftsbrief-Geometrie wie beim Freidokument. */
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
    y=pdfDrawWrapped(page,'Übernahmebereitschaft zur rechtlichen Betreuung',{font:bold,size:11,x:80,y,width:438,lineHeight:15,color:ink,maxLines:2});
    y-=28;

    const personReference=values.birthDate?`${values.personName}, geboren am ${values.birthDate}`:values.personName;
    const consentNormalized=String(values.consent||'').trim().toLocaleLowerCase('de-DE');
    const consentGranted=['ja','j','yes','true','1'].includes(consentNormalized);
    const consentDenied=['nein','n','no','false','0'].includes(consentNormalized);
    const opening=consentGranted
      ?`hiermit erkläre ich mich bereit und damit einverstanden, die rechtliche Betreuung für ${personReference} zu übernehmen.`
      :consentDenied
        ?`bezüglich einer möglichen Übernahme der rechtlichen Betreuung für ${personReference} teile ich mit, dass mein Einverständnis derzeit nicht vorliegt.`
        :`bezüglich einer möglichen Übernahme der rechtlichen Betreuung für ${personReference} nehme ich wie folgt Stellung.`;
    const paragraphs=[
      'Sehr geehrte Damen und Herren,',
      opening,
      answerSentence(values.known,'Die betroffene Person ist mir bekannt.','Die betroffene Person ist mir bislang nicht persönlich bekannt.','Zur persönlichen Bekanntheit wurde angegeben'),
      !consentGranted&&!consentDenied&&consentNormalized?`Zum Einverständnis mit der Übernahme wurde angegeben: ${String(values.consent).trim()}.`:'',
      values.additional?`Ergänzende Hinweise: ${String(values.additional).trim()}`:'',
      'Für Rückfragen stehe ich Ihnen gerne zur Verfügung.',
      'Mit freundlichen Grüßen'
    ].filter(Boolean);
    for(const paragraph of paragraphs){
      y=pdfDrawWrapped(page,paragraph,{font:regular,size:10.5,x:80,y,width:438,lineHeight:16,color:ink,maxLines:14});
      y-=paragraph==='Sehr geehrte Damen und Herren,'?18:15;
    }
    if(signature&&options.signatureId!=='none'){
      const dims=signature.scaleToFit(145,50);
      page.drawImage(signature,{x:78,y:y-42,width:dims.width,height:dims.height});
      y-=50;
    }else if(options.signatureId!=='none'){
      y-=30;
    }
    page.drawText(pdfSafeText(documentSignatureLabel(caregiverName())),{x:80,y,size:10.5,font:regular,color:ink});
    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }

  async function createCaregiverApplicationPdf(data,{letterhead=false}={}){
    data=data||state.reports?.[ID]||{};
    const values=applicationValues(data);
    const pdf=await PDFLib.PDFDocument.create();
    const regular=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
    const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const blue=PDFLib.rgb(31/255,78/255,120/255);
    const ink=PDFLib.rgb(.08,.11,.14);
    const muted=PDFLib.rgb(.34,.40,.45);
    const fieldFill=PDFLib.rgb(247/255,249/255,251/255);
    const fieldBorder=PDFLib.rgb(205/255,216/255,225/255);
    let page=null,y=0,pageNumber=0;
    const bottom=44;
    function newPage(){
      page=pdf.addPage([595.28,841.89]);
      pageNumber+=1;
      y=792;
      const title='Betreuungsantrag Betreuer';
      page.drawText(title,{x:50,y,size:19,font:bold,color:blue});
      y-=30;
      const caseLine=`Betreuung: ${fullName()}${state.caseData?.care?.fileNumber?` · Az. ${state.caseData.care.fileNumber}`:''}`;
      page.drawText(pdfSafeText(caseLine),{x:50,y,size:10,font:regular,color:muted});
      y-=30;
      if(pageNumber===1){
        page.drawRectangle({x:46,y:y-5,width:503,height:28,color:blue});
        page.drawText('Betreuungssache und Übernahmebereitschaft',{x:55,y:y+4,size:11,font:bold,color:PDFLib.rgb(1,1,1)});
        y-=24;
      }else{
        page.drawText('Fortsetzung',{x:50,y,size:9,font:bold,color:muted});
        y-=22;
      }
    }
    function ensureSpace(height){if(y-height<bottom)newPage()}
    function wrappedLines(value,width,size=11.2){
      return String(value??'').split(/\r?\n/).flatMap(line=>pdfWrap(line,regular,size,width));
    }
    function drawField(label,value,x,top,width,height){
      const text=phase3FormatValue(value);
      const lines=wrappedLines(text,width-24);
      page.drawRectangle({x,y:top-height,width,height,color:fieldFill,borderColor:fieldBorder,borderWidth:.65});
      page.drawText(pdfSafeText(label),{x:x+11,y:top-17,size:9.3,font:bold,color:muted});
      let yy=top-36;
      if(lines.length){
        for(const line of lines){page.drawText(line,{x:x+11,y:yy,size:11.2,font:regular,color:ink});yy-=15;}
      }else{
        page.drawText('—',{x:x+11,y:yy,size:11.2,font:regular,color:muted});
      }
    }
    function drawPair(left,right){
      const gap=12,width=(499-gap)/2;
      const leftLines=wrappedLines(phase3FormatValue(left.value),width-24);
      const rightLines=wrappedLines(phase3FormatValue(right.value),width-24);
      const height=Math.max(58,45+Math.max(leftLines.length,rightLines.length)*15);
      ensureSpace(height+9);
      drawField(left.label,left.value,48,y,width,height);
      drawField(right.label,right.value,48+width+gap,y,width,height);
      y-=height+9;
    }
    function drawWide(label,value){
      const lines=wrappedLines(phase3FormatValue(value),475);
      const height=Math.max(62,45+lines.length*15);
      ensureSpace(height+9);
      drawField(label,value,48,y,499,height);
      y-=height+9;
    }

    newPage();
    drawPair(
      {label:'Betreuungsgericht',value:values.court},
      {label:'Aktenzeichen',value:values.fileNumber}
    );
    drawWide('Anschrift des Betreuungsgerichts',values.courtAddress);
    drawPair(
      {label:'Betreute Person',value:values.personName},
      {label:'Geburtsdatum',value:values.birthDate}
    );
    drawWide('Anschrift der betreuten Person',values.personAddress);
    drawPair(
      {label:'Die Person ist mir bekannt',value:values.known},
      {label:'Einverständnis mit der Übernahme durch Betreuer',value:values.consent}
    );
    if(!isEmpty(values.additional))drawWide('Ergänzende Hinweise',values.additional);

    const {options,signature}=await caregiverSignature(pdf);
    ensureSpace(128);
    y-=20;
    const lineY=y-62;
    const placeDate=(window.__docPlaceDate?window.__docPlaceDate().text:'')||[officePlace(),todayDE()].filter(Boolean).join(', ');
    page.drawText(pdfSafeText(placeDate),{x:48,y:lineY+15,size:9.5,font:bold,color:ink});
    page.drawLine({start:{x:48,y:lineY},end:{x:252,y:lineY},thickness:.7,color:muted});
    page.drawText('Ort, Datum',{x:48,y:lineY-14,size:8,font:regular,color:muted});
    if(options.signatureId!=='none'){
      if(signature){
        const dims=signature.scaleToFit(145,48);
        page.drawImage(signature,{x:308,y:lineY+4,width:dims.width,height:dims.height});
      }
      page.drawLine({start:{x:300,y:lineY},end:{x:547,y:lineY},thickness:.7,color:muted});
      page.drawText(pdfSafeText(documentSignatureLabel(caregiverName())),{x:300,y:lineY-14,size:8,font:regular,color:muted});
    }

    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }
  window.createCaregiverApplicationPdf=createCaregiverApplicationPdf;
  window.createCaregiverApplicationLetterPdf=createCaregiverApplicationLetterPdf;

  /* Die Druckansicht bleibt ein strukturiertes Formular. Die Briefkopfversion ist dagegen
     ein aus denselben Angaben formuliertes Schreiben. */
  const previousComponentBytes=window.phase3ComponentBytes||phase3ComponentBytes;
  const caregiverComponentBytes=async function(component,cfg){
    if(component?.type==='letter'){
      coverLetterDepth+=1;
      try{return await previousComponentBytes(component,cfg)}finally{coverLetterDepth-=1}
    }
    if(['current','archive'].includes(component?.type)&&component?.reportId===ID){
      const data=component.type==='archive'?component.data:state.reports?.[ID];
      return component.formStyle==='letterhead'?createCaregiverApplicationLetterPdf(data):createCaregiverApplicationPdf(data);
    }
    return previousComponentBytes(component,cfg);
  };
  window.phase3ComponentBytes=caregiverComponentBytes;
  try{phase3ComponentBytes=caregiverComponentBytes}catch(_e){}

  /* Die eigenständige Ausgabe „Briefkopfversion" ist ein fachlich formulierter Betreuerantrag.
     Der separate Anschreiben-Bestandteil von „Anschreiben + Formular" bleibt davon unabhängig. */
  const previousLetterheadPdf=window.createLetterheadPdf||createLetterheadPdf;
  const caregiverLetterheadPdf=async function(cfg){
    if(currentReport===ID&&coverLetterDepth===0){
      return createCaregiverApplicationLetterPdf(state.reports?.[ID]);
    }
    return previousLetterheadPdf(cfg);
  };
  window.createLetterheadPdf=caregiverLetterheadPdf;
  try{createLetterheadPdf=caregiverLetterheadPdf}catch(_e){}
})();
