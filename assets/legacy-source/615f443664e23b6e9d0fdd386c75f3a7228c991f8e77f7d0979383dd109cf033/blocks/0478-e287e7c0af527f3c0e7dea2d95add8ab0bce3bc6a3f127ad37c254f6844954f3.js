
/* Das zusätzliche Unterschriftenblatt verwendet dieselbe Layoutsprache wie die intern
   erzeugten Druckformulare: gemeinsamer Dokumentkopf, Fallbezug, Abschnittsleiste,
   dezente Feldkarten und eine verlässliche Mehrseitengeometrie. */
(()=>{
  const PAGE_WIDTH=595.28,PAGE_HEIGHT=841.89;
  const LEFT=48,RIGHT=48,CONTENT_WIDTH=PAGE_WIDTH-LEFT-RIGHT;
  const BLUE=PDFLib.rgb(31/255,78/255,120/255);
  const INK=PDFLib.rgb(25/255,31/255,36/255);
  const MUTED=PDFLib.rgb(86/255,101/255,113/255);
  const FILL=PDFLib.rgb(247/255,249/255,251/255);
  const BORDER=PDFLib.rgb(205/255,216/255,225/255);
  const WHITE=PDFLib.rgb(1,1,1);

  function signatureSheetOfficeLocation(){
    const address=String(OFFICE?.address||'').trim();
    const match=address.match(/(?:^|,|\s)\d{5}\s+([^,]+)\s*$/);
    return match?match[1].trim():'St. Goarshausen';
  }
  /* 13.08.2026 (Nutzerwunsch): Das Unterschriftenblatt uebernimmt die im Dokument editierte
     Ort/Datum-Angabe (report.meta.signaturePlace/signatureDate); ohne Eingabe gilt wie bisher
     Buero-Ort + heutiges Datum. */
  function signatureSheetPlaceDate(){
    try{
      const meta=state.reports?.[currentReport]?.meta||{};
      const platz=(meta.signaturePlace!=null&&String(meta.signaturePlace).trim()!=='')?String(meta.signaturePlace).trim():((OFFICE.city||'').trim()||signatureSheetOfficeLocation());
      const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(meta.signatureDate||''));
      return `${platz}, ${m?`${m[3]}.${m[2]}.${m[1]}`:todayDE()}`;
    }catch(_error){return `${signatureSheetOfficeLocation()}, ${todayDE()}`}
  }
  function signatureSheetPackageLabel(){
    const labels=(Array.isArray(phase3Components)?phase3Components:[])
      .filter(component=>component?.enabled)
      .map(component=>String(component.label||'').trim())
      .filter(Boolean);
    return labels.length?labels.join(' | '):'Zusammengestelltes Dokumentenpaket';
  }

  async function appendUnifiedSignatureSheet(out,cfg){
    if(cfg.formSignature==='none'&&!cfg.foreignSignatures)return;
    const regular=await out.embedFont(PDFLib.StandardFonts.Helvetica);
    const bold=await out.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const pages=[];
    let page=null,y=0;

    function drawHeader(continued=false){
      page=out.addPage([PAGE_WIDTH,PAGE_HEIGHT]);
      pages.push(page);
      page.drawText('Unterschriftenblatt',{x:LEFT,y:790,size:19,font:bold,color:BLUE});
      const fileNumber=state.caseData?.care?.fileNumber;
      page.drawText(pdfSafeText(`Betreuung: ${fullName()}${fileNumber?` · Az. ${fileNumber}`:''}`),{
        x:LEFT,y:761,size:9.5,font:regular,color:MUTED
      });
      page.drawRectangle({x:LEFT-2,y:716,width:CONTENT_WIDTH+4,height:28,color:BLUE});
      page.drawText(continued?'Unterschriften zum Dokumentenpaket - Fortsetzung':'Unterschriften zum Dokumentenpaket',{
        x:LEFT+7,y:724,size:10.5,font:bold,color:WHITE
      });
      y=697;
      if(!continued){
        const lines=pdfWrap(signatureSheetPackageLabel(),regular,9.4,CONTENT_WIDTH-24).slice(0,4);
        const height=34+Math.max(1,lines.length)*12;
        page.drawRectangle({x:LEFT,y:y-height,width:CONTENT_WIDTH,height,color:FILL,borderColor:BORDER,borderWidth:.65});
        page.drawText('Enthaltene Dokumente',{x:LEFT+11,y:y-16,size:8.7,font:bold,color:MUTED});
        let textY=y-34;
        for(const line of lines.length?lines:['Zusammengestelltes Dokumentenpaket']){
          page.drawText(pdfSafeText(line),{x:LEFT+11,y:textY,size:9.4,font:regular,color:INK});
          textY-=12;
        }
        y-=height+14;
      }
    }
    function ensureCardSpace(){
      if(y-126>=52)return;
      drawHeader(true);
    }
    function drawSignatureCard({title,placeDate='',signature=null,signatureLabel}){
      ensureCardSpace();
      const height=126,bottom=y-height,splitX=LEFT+CONTENT_WIDTH/2;
      const lineY=bottom+30;
      page.drawRectangle({x:LEFT,y:bottom,width:CONTENT_WIDTH,height,color:FILL,borderColor:BORDER,borderWidth:.65});
      page.drawText(pdfSafeText(title),{x:LEFT+12,y:y-20,size:9.4,font:bold,color:BLUE});
      page.drawLine({start:{x:splitX,y:bottom+17},end:{x:splitX,y:y-38},thickness:.55,color:BORDER});
      page.drawText('Ort und Datum',{x:LEFT+12,y:y-43,size:8.4,font:bold,color:MUTED});
      page.drawText('Unterschrift',{x:splitX+14,y:y-43,size:8.4,font:bold,color:MUTED});
      if(placeDate)page.drawText(pdfSafeText(placeDate),{x:LEFT+12,y:lineY+14,size:9.3,font:regular,color:INK});
      if(signature){
        const dimensions=signature.scaleToFit(142,45);
        page.drawImage(signature,{x:splitX+16,y:lineY+4,width:dimensions.width,height:dimensions.height});
      }
      page.drawLine({start:{x:LEFT+12,y:lineY},end:{x:splitX-14,y:lineY},thickness:.7,color:MUTED});
      page.drawLine({start:{x:splitX+14,y:lineY},end:{x:LEFT+CONTENT_WIDTH-12,y:lineY},thickness:.7,color:MUTED});
      page.drawText('Ort, Datum',{x:LEFT+12,y:lineY-14,size:8,font:regular,color:MUTED});
      page.drawText(pdfSafeText(signatureLabel),{x:splitX+14,y:lineY-14,size:8,font:regular,color:MUTED});
      y=bottom-13;
    }

    drawHeader(false);
    if(cfg.formSignature==='additional'){
      const signature=await phase3EmbedSignature(out);
      drawSignatureCard({
        title:'Eigene Unterschrift am Paketende',
        placeDate:signatureSheetPlaceDate(),
        signature,
        signatureLabel:documentSignatureLabel()
      });
    }else if(cfg.formSignature==='placeholder'){
      drawSignatureCard({
        title:'Eigene Unterschrift am Paketende',
        signatureLabel:documentSignatureLabel()
      });
    }
    const foreignCount=Math.max(0,Math.min(10,Number(cfg.foreignSignatures)||0));
    for(let index=1;index<=foreignCount;index+=1){
      drawSignatureCard({
        title:`Fremde Unterschrift ${index}${foreignCount>1?` von ${foreignCount}`:''}`,
        signatureLabel:'Name / Funktion der unterschreibenden Person'
      });
    }
    pages.forEach((signaturePage,index)=>{
      const footer=`Unterschriftenblatt · Seite ${index+1} von ${pages.length}`;
      const width=regular.widthOfTextAtSize(pdfSafeText(footer),7.3);
      signaturePage.drawText(pdfSafeText(footer),{x:PAGE_WIDTH-RIGHT-width,y:22,size:7.3,font:regular,color:MUTED});
    });
  }

  window.appendPhase3SignaturePage=appendUnifiedSignatureSheet;
  try{appendPhase3SignaturePage=appendUnifiedSignatureSheet}catch(_error){}
})();
