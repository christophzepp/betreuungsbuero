
/* Version 1.31 – Freidokument mit PDF-Anlagen und Anschreiben + Formular */
(()=>{
  const ID='free_document';
  // Lokale PDF-Hilfsfunktionen: Safari löst globale Funktionsdeklarationen in
  // nachträglich eingefügten Script-Blöcken nicht immer zuverlässig auf.
  const pdfSafeTextLocal = (typeof window.pdfSafeText==='function' ? window.pdfSafeText : function(v){
    return String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[–—]/g,'-').replace(/[„“”]/g,'"').replace(/[’]/g,"'").replace(/[^\x20-\x7E\xA0-\xFF\n]/g,'?');
  });
  const pdfWrapLocal = (typeof window.pdfWrap==='function' ? window.pdfWrap : function(text,font,size,width){
    const out=[];for(const para of pdfSafeTextLocal(text).split(/\n/)){if(!para){out.push('');continue}let line='';for(const word of para.split(/\s+/)){const test=line?line+' '+word:word;if(font.widthOfTextAtSize(test,size)<=width)line=test;else{if(line)out.push(line);line=word}}if(line)out.push(line)}return out;
  });
  const pdfDrawWrappedLocal = (typeof window.pdfDrawWrapped==='function' ? window.pdfDrawWrapped : function(page,text,opt){
    const {font,size=10,x,y,width,lineHeight=size*1.3,color=PDFLib.rgb(0.12,0.17,0.21),maxLines=999}=opt;let yy=y;const lines=pdfWrapLocal(text,font,size,width).slice(0,maxLines);for(const line of lines){page.drawText(line,{x,y:yy,size,font,color});yy-=lineHeight}return yy;
  });
  function richHtml(){var _t=String(state.reports?.[ID]?.fields?.free_text?.value||'');if(typeof window!=='undefined'&&window.__kmFillPlaceholders)_t=window.__kmFillPlaceholders(_t);return sanitizeRichHtml(_t)}
  function plainText(){return richPlainText(richHtml())}
  function richRuns(html){
    const doc=new DOMParser().parseFromString('<div>'+sanitizeRichHtml(html)+'</div>','text/html'),out=[];
    const BLOCK_TAGS=['P','DIV','H1','H2','H3','LI','BLOCKQUOTE','UL','OL','TABLE'];
    const walk=(node,style={})=>{if(node.nodeType===3){const text=node.nodeValue.replace(/\s+/g,' ');if(text)out.push({type:'text',text,style});return}if(node.nodeType!==1)return;const tag=node.tagName,st={...style,bold:style.bold||['B','STRONG','H1','H2','H3','TH'].includes(tag),italic:style.italic||['I','EM'].includes(tag),underline:style.underline||tag==='U',size:['H1'].includes(tag)?16:['H2'].includes(tag)?14:['H3'].includes(tag)?12:(style.size||10.5),align:node.getAttribute('data-align')||style.align||'left',indent:Number(node.getAttribute('data-indent')||style.indent||0)};if(node.getAttribute('data-page-break')==='true'){out.push({type:'pagebreak'});return}if(tag==='BR'){out.push({type:'break'});return}if(tag==='IMG'){const src=node.getAttribute('src')||'';if(src)out.push({type:'image',src,alt:node.getAttribute('alt')||''});out.push({type:'break'});return}if(tag==='TABLE'){const rows=[...node.querySelectorAll(':scope > tbody > tr,:scope > thead > tr,:scope > tr')].map(tr=>[...tr.children].map(td=>richPlainText(td.innerHTML)));out.push({type:'table',rows});out.push({type:'break'});return}if(tag==='LI')out.push({type:'text',text:(node.parentElement?.tagName==='OL'?(Array.from(node.parentElement.children).indexOf(node)+1)+'. ':'• '),style:st});for(const c of [...node.childNodes])walk(c,st);if(['P','DIV','H1','H2','H3','LI','BLOCKQUOTE'].includes(tag))out.push({type:'break'})};
    // Der erste Zeileninhalt bleibt im contentEditable oft als reiner Text- bzw. Inline-Knoten
    // außerhalb jedes Block-Elements stehen (erst ab der zweiten Zeile umschließt der Browser den
    // Inhalt mit <div>/<p>). Ohne diesen Zwischenschritt fehlt der Zeilenumbruch vor dem ersten
    // Block-Element, wodurch die zweite Zeile über der ersten gezeichnet wird.
    let pendingInlineLine=false;
    for(const c of [...doc.body.firstElementChild.childNodes]){
      const isBlock=c.nodeType===1&&BLOCK_TAGS.includes(c.tagName);
      if(isBlock&&pendingInlineLine){out.push({type:'break'});pendingInlineLine=false}
      walk(c,{});
      if(!isBlock&&!(c.nodeType===3&&!c.nodeValue.trim()))pendingInlineLine=true;
    }
    return out;
  }
  // Der Standardbetreff (free_subject) ist ausschließlich für E-Mail und Versand bestimmt und
  // wird deshalb nicht im PDF ausgegeben. Im Dokument steht genau eine fachliche Betreffzeile;
  // fehlt sie, dient der sichtbare Dokumenttitel als verständlicher Rückfall.
  function referenceValue(){return String(state.reports?.[ID]?.fields?.free_reference?.value||'').trim()}
  function documentSubjectValue(){return referenceValue()||String(REPORTS.find(report=>report.id===ID)?.title||'Dokument').trim()}
  // Leitet aus der im Adressbuch/Excel-Adressverzeichnis hinterlegten Anrede (z. B. "Sehr geehrte
  // Frau", "Sehr geehrter Herr", "Sehr geehrte Damen und Herren") eine vollständige Grußzeile ab.
  // Wird auch für andere Anschreiben wiederverwendet (window.computeSalutationLine).
  function computeSalutationLine(contact){
    const base=String(contact?.salutation||'').trim();
    if(!base)return 'Sehr geehrte Damen und Herren,';
    if(/,\s*$/.test(base))return base;
    if(/^sehr geehrte damen und herren$/i.test(base))return base+',';
    if(/^(sehr geehrte frau|sehr geehrter herr)$/i.test(base)){
      const name=[contact.title,contact.lastName].filter(Boolean).join(' ').trim();
      return name?`${base} ${name},`:`${base},`;
    }
    return base+',';
  }
  window.computeSalutationLine=computeSalutationLine;
  // Für die PDF-Vorschau (previewBytesForMode) zugänglich machen, damit sie für das Freidokument
  // dieselbe Ausgabe wie der eigentliche Export erzeugt, statt des allgemeinen Anschreiben-Textes.
  window.freeDocumentCreateRichPdf=(...args)=>createRichPdf(...args);

  async function createRichPdf(letterhead=false){
    const pdf=await PDFLib.PDFDocument.create();
    const kopfFonts=await window.__unifiedDocumentFonts(pdf);
    const fonts={
      reg:await pdf.embedFont(PDFLib.StandardFonts.Helvetica),
      bold:await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),
      italic:await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique),
      boldItalic:await pdf.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique)
    };
    const blue=PDFLib.rgb(31/255,78/255,120/255),ink=PDFLib.rgb(.05,.07,.09),muted=PDFLib.rgb(.20,.24,.27);
    const pageSize=[595.28,841.89],x0=letterhead?80:50,maxW=letterhead?438:495;
    let page,y,x=x0,pageNo=0;

    /* Briefkopf-Editor P3 (06.09.2026): Fußzeile und Absenderzeile aus der Briefkopf-Karte - wie
       heute in Helvetica (fonts.reg) mit ASCII-Absicherung (unicode:false); der Kopf selbst läuft
       über kopfFonts (DejaVu). */
    const bkFonts={regular:fonts.reg,bold:fonts.bold,italic:fonts.italic,boldItalic:fonts.boldItalic,unicode:false,italicUnicode:false};
    function drawFooter(pg){
      if(!letterhead)return;
      window.__unifiedLetterFooter(pg,bkFonts,{palette:{ci:blue}});
    }

    function drawFirstLetterhead(pg){
      const kopfY=window.__unifiedLetterHead(pg,kopfFonts);
      window.__unifiedLetterSenderLine(pg,bkFonts,kopfY,{tinte:ink});

      const eo=getExportOptions(ID);let ry=704;
      for(const line of phase3RecipientLines(eo).filter(Boolean).slice(0,6)){
        pg.drawText(pdfSafeTextLocal(line),{x:80,y:ry,size:10.5,font:fonts.reg,color:ink});
        ry-=16;
      }

      pg.drawText((window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text,{x:80,y:565,size:10.5,font:fonts.bold,color:ink});
      const p=state.caseData?.person||{},c=state.caseData?.care||{};
      const personAddress=p.address||[p.street,p.houseNumber,[p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(' ');
      const caseLines=[`Betreuungssache ${fullName()}`];
      if(p.birthDate)caseLines.push(`geboren am ${p.birthDate}`);
      if(personAddress)caseLines.push(`wohnhaft in ${personAddress}`);
      if(c.courtName||c.fileNumber)caseLines.push(`${c.courtName?'Betreuungsgericht '+c.courtName:''}${c.fileNumber?`${c.courtName?'; ':''}Az.: ${c.fileNumber}`:''}`);
      let yy=538;
      for(const line of caseLines)yy=pdfDrawWrappedLocal(pg,line,{font:fonts.bold,size:10.5,x:80,y:yy,width:438,lineHeight:15,color:ink,maxLines:2});
      yy-=18;
      const documentSubject=documentSubjectValue();
      if(documentSubject)yy=pdfDrawWrappedLocal(pg,documentSubject,{font:fonts.bold,size:11,x:80,y:yy,width:438,lineHeight:15,color:ink,maxLines:3});
      return yy-28;
    }

    function drawContinuationHeader(pg){
      return window.__unifiedLetterHead(pg,kopfFonts,{folgeseite:true});
    }

    function drawPrintHeader(pg,first){
      pg.drawText('Freidokument',{x:48,y:804,size:17,font:fonts.bold,color:blue});
      pg.drawText(pdfSafeTextLocal(`Betreuung: ${fullName()}${state.caseData?.care?.fileNumber?' · Az. '+state.caseData.care.fileNumber:''}`),{x:48,y:780,size:9,font:fonts.reg,color:muted});
      if(!first)return 750;
      const eo=getExportOptions(ID);let ry=750;
      const recipientLines=phase3RecipientLines(eo).filter(Boolean).slice(0,6);
      for(const line of recipientLines){pg.drawText(pdfSafeTextLocal(line),{x:48,y:ry,size:10.5,font:fonts.reg,color:ink});ry-=15}
      if(recipientLines.length)ry-=12;
      pg.drawText(pdfSafeTextLocal((window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text),{x:48,y:ry,size:10.5,font:fonts.reg,color:ink});
      ry-=26;
      const documentSubject=documentSubjectValue();
      if(documentSubject)ry=pdfDrawWrappedLocal(pg,documentSubject,{font:fonts.bold,size:11,x:48,y:ry,width:495,lineHeight:15,color:ink,maxLines:3});
      return ry-24;
    }

    const addPage=(first=false)=>{
      page=pdf.addPage(pageSize);pageNo+=1;x=x0;
      if(letterhead)y=first?drawFirstLetterhead(page):drawContinuationHeader(page);
      else y=drawPrintHeader(page,first);
    };
    addPage(true);

    // Anrede: Bei ausgewähltem Adressbuchkontakt wird die dort hinterlegte Anrede aus der
    // Excel-Datei verwendet (siehe computeSalutationLine), sonst die allgemeine Grußformel.
    const eoForGreeting=getExportOptions(ID);
    const greeting=computeSalutationLine(eoForGreeting._effectiveContact);
    y=pdfDrawWrappedLocal(page,greeting,{font:fonts.reg,size:10.5,x:x0,y,width:maxW,lineHeight:15,color:ink,maxLines:2});
    y-=8;

    const nextLine=(h=14)=>{x=x0;y-=h;if(y<88){addPage(false)}};
    const runs=richRuns(richHtml());
    for(const r of runs){
      if(r.type==='pagebreak'){addPage(false);continue}
      if(r.type==='break'){nextLine(14);continue}
      if(r.type==='image'){
        try{
          const m=String(r.src||'').match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
          if(m){
            const raw=atob(m[2]),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
            const img=/png/i.test(m[1])?await pdf.embedPng(bytes):await pdf.embedJpg(bytes),d=img.scale(1);
            const scale=Math.min(1,maxW/d.width,280/d.height),iw=d.width*scale,ih=d.height*scale;
            if(y-ih<88)addPage(false);
            page.drawImage(img,{x:x0+(maxW-iw)/2,y:y-ih,width:iw,height:ih});y-=ih+10;x=x0;
          }
        }catch(_e){}
        continue;
      }
      if(r.type==='table'){
        const rows=r.rows||[],cols=Math.max(1,...rows.map(a=>a.length)),cw=maxW/cols,rh=26;
        for(const row of rows){
          if(y-rh<88)addPage(false);
          for(let i=0;i<cols;i++){
            page.drawRectangle({x:x0+i*cw,y:y-rh+4,width:cw,height:rh,borderWidth:.6,borderColor:muted,color:row===rows[0]?PDFLib.rgb(.92,.96,.98):undefined});
            pdfDrawWrappedLocal(page,row[i]||'',{font:row===rows[0]?fonts.bold:fonts.reg,size:8.5,x:x0+i*cw+4,y:y-10,width:cw-8,lineHeight:10,maxLines:2});
          }
          y-=rh;
        }
        x=x0;y-=5;continue;
      }
      const st=r.style||{},font=st.bold&&st.italic?fonts.boldItalic:st.bold?fonts.bold:st.italic?fonts.italic:fonts.reg;
      const size=st.size||10.5,indent=Math.max(0,Math.min(6,Number(st.indent)||0))*18,baseX=x0+indent,available=maxW-indent;
      let firstWord=true;
      for(const word of r.text.split(/(\s+)/)){
        if(!word)continue;
        const safeWord=pdfSafeTextLocal(word),w=font.widthOfTextAtSize(safeWord,size);
        if(x<baseX||firstWord){
          x=baseX;
          if(st.align==='center'){
            const tw=font.widthOfTextAtSize(pdfSafeTextLocal(r.text.trim()),size);x=baseX+Math.max(0,(available-tw)/2);
          }else if(st.align==='right'){
            const tw=font.widthOfTextAtSize(pdfSafeTextLocal(r.text.trim()),size);x=baseX+Math.max(0,available-tw);
          }
        }
        if(x+w>x0+maxW&&word.trim()){nextLine(size+4);x=baseX}
        page.drawText(safeWord,{x,y,size,font,color:ink});
        if(st.underline&&word.trim())page.drawLine({start:{x,y:y-1},end:{x:x+w,y:y-1},thickness:.5,color:ink});
        x+=w;firstWord=false;
      }
    }

    // Grußformel und Unterschriften (gesteuert über das i-Menü des Dokuments) nach dem Inhalt.
    // Ein voller Leerzeilenabstand zum Haupttext, nicht nur ein normaler Zeilenumbruch.
    const docOpts=getDocumentOptions(ID);
    if(y<200)addPage(false);
    y-=28;
    page.drawText('Mit freundlichen Grüßen',{x:x0,y,size:10.5,font:fonts.reg,color:ink});
    y-=18;
    if(docOpts.ownSignature){
      try{
        const sig=await phase3EmbedSignature(pdf);
        if(sig){
          const dim=sig.scaleToFit(150,50);
          if(y-dim.height<88)addPage(false);
          page.drawImage(sig,{x:x0,y:y-dim.height,width:dim.width,height:dim.height});
          y-=dim.height+6;
        }
      }catch(_e){}
    }else if(docOpts.signatureBlank){
      // „Freilassen": denselben Platz wie eine eingesetzte Unterschrift aussparen, damit nach dem Druck
      // eigenhändig unterschrieben werden kann (sonst klebte der Name direkt an der Grußformel).
      if(y-50<88)addPage(false);
      y-=50;
    }
    page.drawText(pdfSafeTextLocal(documentSignatureLabel()),{x:x0,y,size:10.5,font:fonts.reg,color:ink});
    y-=30;
    for(let i=1;i<=docOpts.foreignSignatures;i++){
      if(y<130)addPage(false);
      page.drawLine({start:{x:x0,y:y-32},end:{x:x0+220,y:y-32},thickness:.7,color:muted});
      page.drawText('Ort, Datum',{x:x0,y:y-44,size:8,font:fonts.reg,color:muted});
      page.drawLine({start:{x:x0+maxW-220,y:y-32},end:{x:x0+maxW,y:y-32},thickness:.7,color:muted});
      page.drawText(pdfSafeTextLocal(`Unterschrift ${i}${docOpts.foreignSignatures>1?' von '+docOpts.foreignSignatures:''}`),{x:x0+maxW-220,y:y-44,size:8,font:fonts.reg,color:muted});
      y-=72;
    }

    for(const pg of pdf.getPages())drawFooter(pg);
    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }
  const attachmentFiles=new Map();
  window.freeDocumentAttachmentFiles=attachmentFiles;

  function ensureMeta(){
    state.ui=state.ui||{};
    state.ui.freeDocumentAttachments=Array.isArray(state.ui.freeDocumentAttachments)?state.ui.freeDocumentAttachments:[];
    return state.ui.freeDocumentAttachments;
  }
  function formatBytes(n){
    n=Number(n)||0; const u=['B','KB','MB','GB']; let i=0;
    while(n>=1024&&i<u.length-1){n/=1024;i++}
    return `${n.toFixed(i?1:0)} ${u[i]}`;
  }
  function uid(){return crypto.randomUUID?crypto.randomUUID():`free-${Date.now()}-${Math.random().toString(16).slice(2)}`}
  function listHtml(){
    const meta=ensureMeta();
    if(!meta.length)return '<div class="free-document-attachment-empty">Noch keine Anhänge ausgewählt.</div>';
    return meta.map(m=>{
      const available=attachmentFiles.has(m.id);
      const kindLabel=m.kind==='pdf'?'PDF':m.kind==='image'?'Bild':'Originaldatei'; return `<div class="free-document-attachment-item"><div><strong>${esc(m.name||'Anhang')}</strong><small>${kindLabel} · ${formatBytes(m.size)}${available?'':' · nach Neustart erneut auswählen'}</small></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${available?`<button type="button" style="color:#244f6d;border-color:#b8cbd8" onclick="freeDocumentDownloadAttachment('${escAttr(m.id)}')">Herunterladen</button>`:''}<button type="button" onclick="freeDocumentRemoveAttachment('${escAttr(m.id)}')">Entfernen</button></div></div>`;
    }).join('');
  }
  function cardHtml(){
    return `<section class="free-document-attachments no-print" id="freeDocumentAttachments"><h3>Anhänge</h3><p>Unterstützt werden PDF, Bilder, Office-Dateien, OpenDocument, RTF, TXT und CSV. PDF-Dateien und gängige Bilder werden bei der PDF-Ausgabe direkt angefügt. Office- und sonstige Originaldateien bleiben separate Anlagen und können gesammelt heruntergeladen und anschließend beim Versand ergänzt werden.</p><div class="button-row"><label class="btn light" style="display:inline-flex;align-items:center;gap:7px">Anhänge auswählen<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,application/pdf,image/png,image/jpeg,image/webp,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/plain,text/csv" multiple hidden onchange="freeDocumentAddAttachments(this)"></label><button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,'Als Anlage übernehmen')">Aus Datei-Explorer</button><button type="button" class="btn light" onclick="freeDocumentDownloadAllAttachments()">Alle Originalanhänge herunterladen</button></div><div class="free-document-attachment-list" id="freeDocumentAttachmentList">${listHtml()}</div><div class="free-document-attachment-note">Die Dateiinhalte bleiben aus Datenschutzgründen nur in der aktuellen Browsersitzung verfügbar. Nach einem Neustart müssen die Anhänge erneut ausgewählt werden.</div></section>`;
  }
  window.freeDocumentAddAttachments=async function(input){
    const files=[...(input?.files||[])]; if(!files.length)return;
    const meta=ensureMeta();
    const supported=/\.(pdf|png|jpe?g|webp|docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|csv)$/i;
    for(const file of files){
      if(!supported.test(file.name||'')){toast(`„${file.name}“ wird als Anlage nicht unterstützt.`);continue}
      const id=uid(),bytes=new Uint8Array(await file.arrayBuffer()),ext=(file.name.split('.').pop()||'').toLowerCase();
      const kind=ext==='pdf'?'pdf':/^(png|jpg|jpeg|webp)$/.test(ext)?'image':'file';
      let pages=null;
      if(kind==='pdf'){
        try{const pdf=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});pages=pdf.getPageCount()}
        catch(_e){toast(`„${file.name}“ konnte nicht als PDF gelesen werden.`);continue}
      }
      attachmentFiles.set(id,{name:file.name,size:file.size,bytes,pages,type:file.type||'',kind,ext});
      meta.push({id,name:file.name,size:file.size,type:file.type||'',pages,kind,ext});
    }
    saveState();
    const list=document.getElementById('freeDocumentAttachmentList'); if(list)list.innerHTML=listHtml();
    input.value='';
    toast(`${files.length} Anhang/Anhänge übernommen.`);
  };
  window.freeDocumentRemoveAttachment=function(id){
    state.ui.freeDocumentAttachments=ensureMeta().filter(x=>x.id!==id); attachmentFiles.delete(id); saveState();
    const list=document.getElementById('freeDocumentAttachmentList'); if(list)list.innerHTML=listHtml();
  };
  window.freeDocumentDownloadAttachment=function(id){
    const f=attachmentFiles.get(id); if(!f?.bytes){toast('Die Datei ist in dieser Browsersitzung nicht verfügbar.');return}
    const blob=new Blob([f.bytes],{type:f.type||'application/octet-stream'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=f.name||'Anhang';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  window.freeDocumentDownloadAllAttachments=function(){
    const available=ensureMeta().filter(m=>attachmentFiles.has(m.id));
    if(!available.length){toast('Keine Originalanhänge in dieser Browsersitzung verfügbar.');return}
    available.forEach((m,i)=>setTimeout(()=>window.freeDocumentDownloadAttachment(m.id),i*220));
    toast(`${available.length} Originalanhang/Originalanhänge werden heruntergeladen.`);
  };


  // In der kombinierten Ausgabe werden die im Freidokument ausgewählten Anhänge
  // automatisch als eigene PDF-Bestandteile hinter dem Freidokument angeboten.
  const oldPhase3InitComponents=window.phase3InitComponents;
  if(typeof oldPhase3InitComponents==='function'){
    window.phase3InitComponents=function(force=false){
      oldPhase3InitComponents(force);
      if(currentReport!==ID)return;
      for(const m of ensureMeta()){
        const file=attachmentFiles.get(m.id);
        if(!file?.bytes||file.kind!=='pdf')continue;
        const componentId=`free-document-attachment:${m.id}`;
        phase3ExternalFiles.set(componentId,{bytes:file.bytes,file:{name:m.name}});
        if(!phase3Components.some(c=>c.id===componentId)){
          phase3Components.push({
            id:componentId,
            type:'external',
            label:m.name||'Anhang',
            meta:'Anhang des Freidokuments',
            enabled:true,
            pages:Number(m.pages||file.pages)||'?'
          });
        }
      }
    };
    try{phase3InitComponents=window.phase3InitComponents}catch(_e){}
  }
  async function imageToPngBytes(f){
    if(f.ext==='png')return f.bytes;
    if(/^(jpg|jpeg)$/.test(f.ext))return null;
    const blob=new Blob([f.bytes],{type:f.type||'image/webp'}),url=URL.createObjectURL(blob);
    try{
      const img=await new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=url});
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);
      const out=await new Promise(res=>canvas.toBlob(res,'image/png',.92));return new Uint8Array(await out.arrayBuffer());
    }finally{URL.revokeObjectURL(url)}
  }
  async function mergePdf(baseBytes,exportStyle='combined'){
    const pdf=await PDFLib.PDFDocument.load(baseBytes);let added=0,separate=0;
    if(exportStyle==='separate'){
      separate=ensureMeta().filter(m=>attachmentFiles.has(m.id)).length;
      return {bytes:new Uint8Array(await pdf.save({useObjectStreams:false})),pages:pdf.getPageCount(),added,separate};
    }
    for(const m of ensureMeta()){
      const f=attachmentFiles.get(m.id); if(!f?.bytes)continue;
      try{
        const effectiveKind=f.kind||((f.ext||'').toLowerCase()==='pdf'?'pdf':/^(png|jpg|jpeg|webp)$/.test((f.ext||'').toLowerCase())?'image':'file');
        if(effectiveKind==='pdf'){
          const src=await PDFLib.PDFDocument.load(f.bytes);const pages=await pdf.copyPages(src,src.getPageIndices());pages.forEach(p=>pdf.addPage(p));added+=pages.length;
        }else if(effectiveKind==='image'){
          let img;
          if(/^(jpg|jpeg)$/.test(f.ext))img=await pdf.embedJpg(f.bytes);
          else img=await pdf.embedPng(await imageToPngBytes(f));
          const page=pdf.addPage([595.28,841.89]),margin=36,maxW=595.28-margin*2,maxH=841.89-margin*2,d=img.scale(1),scale=Math.min(maxW/d.width,maxH/d.height,1);
          const w=d.width*scale,h=d.height*scale;page.drawImage(img,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h});added++;
        }else separate++;
      }catch(e){console.error(e);toast(`Anhang „${m.name}“ konnte nicht in die PDF-Ausgabe eingefügt werden.`);separate++}
    }
    return {bytes:new Uint8Array(await pdf.save({useObjectStreams:false})),pages:pdf.getPageCount(),added,separate};
  }
  function attachmentExportStyle(){
    state.ui=state.ui||{};
    return state.ui.freeDocumentAttachmentExportStyle==='separate'?'separate':'combined';
  }
  window.setFreeDocumentAttachmentExportStyle=function(value){
    state.ui=state.ui||{};
    state.ui.freeDocumentAttachmentExportStyle=value==='separate'?'separate':'combined';
    saveState();
  };
  function attachmentExportPanelHtml(){
    const all=ensureMeta(),available=all.filter(m=>attachmentFiles.has(m.id)),mergeable=available.filter(m=>m.kind==='pdf'||m.kind==='image').length,originals=available.length-mergeable,style=attachmentExportStyle();
    if(!all.length)return '';
    return `<div class="free-attachment-export-panel"><h4>Ausgabe der Anhänge</h4><p>Lege fest, ob kompatible Anhänge an die erzeugte PDF angefügt oder alle Dateien getrennt ausgegeben werden.</p><div class="free-attachment-export-options"><label class="free-attachment-export-option"><input type="radio" name="freeAttachmentExportStyle" value="combined" ${style==='combined'?'checked':''} onchange="setFreeDocumentAttachmentExportStyle(this.value)"><span><strong>Gemeinsame PDF</strong><small>PDFs und Bilder werden an das Freidokument angefügt. Office- und sonstige Dateien werden als Originalanlagen in einem ZIP-Paket ausgegeben.</small></span></label><label class="free-attachment-export-option"><input type="radio" name="freeAttachmentExportStyle" value="separate" ${style==='separate'?'checked':''} onchange="setFreeDocumentAttachmentExportStyle(this.value)"><span><strong>Getrennte Dateien</strong><small>Das Freidokument wird als eigene PDF ausgegeben; alle Anhänge werden zusätzlich einzeln im Originalformat heruntergeladen.</small></span></label></div><div class="free-attachment-export-summary">${available.length} von ${all.length} Anhang/Anhängen verfügbar · ${mergeable} direkt PDF-kompatibel${originals?` · ${originals} separate Originalanlage(n)`:''}</div></div>`;
  }
  function crc32(bytes){
    let c=0xffffffff;
    for(let i=0;i<bytes.length;i++){c^=bytes[i];for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}
    return (c^0xffffffff)>>>0;
  }
  function u16(n){return new Uint8Array([n&255,(n>>>8)&255])}
  function u32(n){return new Uint8Array([n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255])}
  function concatBytes(parts){const total=parts.reduce((n,p)=>n+p.length,0),out=new Uint8Array(total);let o=0;for(const p of parts){out.set(p,o);o+=p.length}return out}
  function safeZipName(name){return String(name||'Anhang').replace(/[\/:*?"<>|]/g,'_')}
  function createStoreZip(entries){
    const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;
    for(const entry of entries){
      const name=enc.encode(safeZipName(entry.name)),data=entry.bytes instanceof Uint8Array?entry.bytes:new Uint8Array(entry.bytes),crc=crc32(data);
      const local=concatBytes([u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),name,data]);
      locals.push(local);
      const central=concatBytes([u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(crc),u32(data.length),u32(data.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]);
      centrals.push(central);offset+=local.length;
    }
    const centralBytes=concatBytes(centrals);
    const end=concatBytes([u32(0x06054b50),u16(0),u16(0),u16(entries.length),u16(entries.length),u32(centralBytes.length),u32(offset),u16(0)]);
    return concatBytes([...locals,centralBytes,end]);
  }
  function triggerByteDownload(bytes,name,type='application/octet-stream'){
    const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  function availableAttachmentEntries(filterFn){
    const rows=[];
    for(const m of ensureMeta()){const f=attachmentFiles.get(m.id);if(!f?.bytes)continue;const kind=f.kind||m.kind||((f.ext||m.ext||'').toLowerCase()==='pdf'?'pdf':/^(png|jpg|jpeg|webp)$/.test((f.ext||m.ext||'').toLowerCase())?'image':'file');if(!filterFn||filterFn(kind,m,f))rows.push({name:m.name||f.name||'Anhang',bytes:f.bytes,kind,meta:m,file:f})}
    return rows;
  }
  
  async function makeBase(letterhead){
    const eo=getExportOptions(ID);
    if(!plainText())throw new Error('Der Dokumenttext ist leer.');
    return createRichPdf(letterhead);
  }
  function freeDocumentRecipientLabel(c){
    const person=[c?.title,c?.firstName,c?.lastName].filter(Boolean).join(' ').trim();
    return c?.institution||person||c?.role||'';
  }
  async function exportFree(mode){
    const eo=getExportOptions(ID),d=REPORTS.find(r=>r.id===ID),style=attachmentExportStyle();
    const recipientLabel=eo._effectiveContact?freeDocumentRecipientLabel(eo._effectiveContact):'';
    const preview=(mode==='print'&&style==='combined')?window.open('about:blank','_blank'):null;
    let combinedResult=null;
    try{
      if(preview){preview.document.write('<p style="font:16px Arial;padding:30px">Druckvorschau wird erstellt …</p>');preview.document.close()}
      let base,filename;
      if(mode==='combined'){
        const previousComponents=phase3Components;
        try{
          phase3Components=phase3Components.filter(c=>!String(c?.id||'').startsWith('free-document-attachment:'));
          combinedResult=await createCombinedPhase3Pdf();
          base=combinedResult.bytes;
          filename=((combinedResult.cfg?.filename||withSignatureSuffix(`${exportBaseName(ID,recipientLabel)} – Anschreiben und Freidokument`,exportHasOwnSignature(ID,combinedResult.cfg))).replace(/\.pdf$/i,''))+'.pdf';
        }finally{phase3Components=previousComponents}
      }else{
        base=await makeBase(mode==='letterhead');
        filename=`${withSignatureSuffix(`${exportBaseName(ID,recipientLabel)}${mode==='letterhead'?' – Briefkopf':''}`,exportHasOwnSignature(ID,null))}.pdf`;
      }
      const result=await mergePdf(base,style);
      const allEntries=availableAttachmentEntries();
      if(ensureMeta().length && !allEntries.length)throw new Error('Die Anhänge sind nach dem Browserneustart nicht mehr im Arbeitsspeicher verfügbar. Bitte wähle sie erneut aus.');
      const baseNameNoExt=filename.replace(/\.pdf$/i,'');
      // Alle Bestandteile (Hauptdokument + Anlagen, die nicht in die PDF eingebettet werden) kommen
      // gemeinsam in EIN ZIP. Mehrere automatisch ausgelöste Einzel-Downloads werden von Browsern
      // teils stillschweigend blockiert – dann fehlte zuvor das Hauptdokument.
      const zipEntries=style==='separate'?allEntries:allEntries.filter(e=>e.kind!=='pdf'&&e.kind!=='image');
      let outputName=filename,usedZip=false;
      if(zipEntries.length){
        const packageEntries=[{name:filename,bytes:result.bytes},...zipEntries];
        const zip=createStoreZip(packageEntries.map(e=>({name:e.name,bytes:e.bytes})));
        outputName=`${baseNameNoExt} – gesamte Ausgabe.zip`;
        triggerByteDownload(zip,outputName,'application/zip');
        usedZip=true;
        if(preview&&!preview.closed)preview.close();
      }else if(mode==='print'){
        const url=URL.createObjectURL(new Blob([result.bytes],{type:'application/pdf'}));
        if(preview)preview.location.href=url; else window.open(url,'_blank','noopener');
        setTimeout(()=>URL.revokeObjectURL(url),300000);
      }else downloadPdfBytes(result.bytes,filename);
      const separatelyDownloaded=zipEntries.length;
      const parts=combinedResult?.parts?combinedResult.parts.slice():[{label:mode==='letterhead'?'Freidokument im Briefkopf':'Freidokument',pages:result.pages-result.added}];
      for(const m of ensureMeta().filter(m=>attachmentFiles.has(m.id)))parts.push({label:m.name,pages:style==='combined'&&(m.kind==='pdf'||m.kind==='image')?'in gemeinsamer PDF':'separate Datei'});
      /* exportMode: der Modus, mit dem DIESER Export wirklich gelaufen ist (Parameter von
         exportFree) - mode==='print' ist genau der Zweig, der die PDF nur im Fenster oeffnet. */
      const exportResult={pages:result.pages,exportMode:mode,parts,cfg:{filename:outputName.replace(/\.(pdf|zip)$/i,''),fileExtension:usedZip?'zip':'pdf',subject:eo.subject,body:textValue()}};
      closeModal();
      setTimeout(()=>showPostExportDialog(eo,d,exportResult),350);
      if(usedZip)toast(`ZIP-Paket erstellt: Hauptdokument und ${separatelyDownloaded} Anlage(n) gemeinsam enthalten.`);
      else toast(result.added?`Freidokument mit ${result.added} Anhangseite(n) erstellt.`:'Freidokument erstellt.');
    }catch(e){if(preview&&!preview.closed)preview.close();toast('Freidokument konnte nicht exportiert werden: '+(e.message||e));throw e}
  }
  window.__exportFreeDocument=exportFree;
  function textValue(){return plainText()}

  const oldGet=window.getExportOptions;
  window.getExportOptions=function(id){
    const eo=oldGet(id);
    if(id===ID){
      eo.print=true;
      eo.letterhead=true;
      eo.original=false;
      eo.combined=true;
      // Frischer Standard (solange nichts explizit gespeichert wurde): Briefkopfversion /
      // Empfänger beim Export auswählen. Ein bereits gespeicherter Wert bleibt erhalten.
      const savedRaw=state.ui?.exportOptions?.[id]||{};
      eo.defaultMode=['print','letterhead','combined'].includes(savedRaw.defaultMode)?savedRaw.defaultMode:'letterhead';
      eo.recipientType=savedRaw.recipientType||'export';
    }
    return eo;
  };
  try{getExportOptions=window.getExportOptions}catch(_e){}

  const oldComponentBytes=window.phase3ComponentBytes||phase3ComponentBytes;
  window.phase3ComponentBytes=async function(c,cfg){if(c?.type==='current'&&c.reportId===ID)return createRichPdf(c?.formStyle==='letterhead');if(c?.type==='archive'&&c.reportId===ID){const previous=state.reports[ID];/* V1.59.5 (Befund 4): derselbe Tausch wie in phase3WithReportData - derselbe Riegel. */try{state.reports[ID]=(function(d){try{return d&&typeof d==='object'?JSON.parse(JSON.stringify(d)):d}catch(_e){return d}})(c.data);if(window.__reportSwapAn)window.__reportSwapAn(ID);   /* v171: KOPIE, siehe oben - dieser Weg traegt ALLE 16 Bestandseintraege (free_document) */return await createRichPdf(c?.formStyle==='letterhead')}finally{if(window.__reportSwapZurueck)window.__reportSwapZurueck(ID,previous);else state.reports[ID]=previous;if(window.__reportSwapAus)window.__reportSwapAus(ID);if(window.__reportSwapNachtragen)window.__reportSwapNachtragen(ID);if(window.__reportSwapSenden)window.__reportSwapSenden(ID)}}return oldComponentBytes(c,cfg)};
  try{phase3ComponentBytes=window.phase3ComponentBytes}catch(_e){}

  const oldRender=window.renderReport;
  window.renderReport=function(){
    const r=oldRender.apply(this,arguments);
    if(currentReport===ID){
      document.querySelector('[data-wrap="free_text"]')?.classList.add('free-document-editor');
      const article=document.getElementById('printArea'); if(article&&!document.getElementById('freeDocumentAttachments'))article.insertAdjacentHTML('beforeend',cardHtml());
    }
    return r;
  };
  try{renderReport=window.renderReport}catch(_e){}

  const oldShowInfo=window.showDocumentInfo;
  window.showDocumentInfo=function(id){
    oldShowInfo(id);
    if(id!==ID)return;
    // Originalvorlage bleibt sichtbar, wird aber ausgegraut: Für das Freidokument gibt es
    // keine amtliche PDF-Vorlage. saveDocumentInfoOptions() erzwingt beim Speichern ohnehin
    // weiterhin original=false, ein Aktivieren ist also auch ohne "disabled" nicht möglich.
    const original=document.getElementById('docExport_original');
    if(original){original.checked=false;original.disabled=true}
    const combined=document.getElementById('docExport_combined');
    if(combined){combined.checked=true;combined.disabled=false}
    // In der Standardausgabe-Liste ebenfalls ausgrauen statt entfernen, damit erkennbar bleibt,
    // dass es die Option grundsätzlich gibt, sie für das Freidokument aber nicht wählbar ist.
    const sel=document.getElementById('docExportDefault');
    if(sel){
      const originalOption=[...sel.options].find(o=>o.value==='original');
      if(originalOption)originalOption.disabled=true;
      if(sel.value==='original')sel.value='letterhead';
    }
  };
  try{showDocumentInfo=window.showDocumentInfo}catch(_e){}

  const oldSave=window.saveDocumentInfoOptions;
  window.saveDocumentInfoOptions=function(id){
    if(id!==ID)return oldSave(id);
    const original=document.getElementById('docExport_original');
    const combined=document.getElementById('docExport_combined');
    if(original)original.checked=false;
    if(combined)combined.checked=true;
    oldSave(id);
    ensureExportOptions();
    const eo=state.ui.exportOptions[id]||{};
    eo.print=true;
    eo.letterhead=true;
    eo.original=false;
    eo.combined=true;
    if(!['print','letterhead','combined'].includes(eo.defaultMode))eo.defaultMode='letterhead';
    state.ui.exportOptions[id]=eo;
    saveState();
  };
  try{saveDocumentInfoOptions=window.saveDocumentInfoOptions}catch(_e){}

  function ensureFreeAttachmentExportPanel(){
    if(currentReport!==ID)return;
    const body=document.getElementById('modalBody');
    if(!body)return;
    const title=(document.querySelector('#modal .modal-box h2')?.textContent||'').trim();
    if(!/^Export:\s*Freidokument/i.test(title))return;
    if(body.querySelector('.free-attachment-export-panel'))return;
    const html=attachmentExportPanelHtml();
    if(!html)return;
    const bulkBox=[...body.querySelectorAll('div,section')].find(el=>/Ein Empfänger/.test(el.textContent||'')&&/Mehrere Empfänger/.test(el.textContent||'')&&el.querySelector('input[type="radio"]'));
    const actions=body.querySelector(':scope > .button-row:last-child, :scope > .phase3-footer-actions:last-child');
    const anchor=bulkBox||actions;
    if(anchor)anchor.insertAdjacentHTML('beforebegin',html);else body.insertAdjacentHTML('beforeend',html);
  }

  const oldRenderExportDialogFree=window.renderExportDialog||renderExportDialog;
  window.renderExportDialog=function(){
    const result=oldRenderExportDialogFree.apply(this,arguments);
    ensureFreeAttachmentExportPanel();
    requestAnimationFrame(ensureFreeAttachmentExportPanel);
    setTimeout(ensureFreeAttachmentExportPanel,0);
    setTimeout(ensureFreeAttachmentExportPanel,80);
    return result;
  };
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  const modalRoot=document.getElementById('modal');
  if(modalRoot){
    new MutationObserver(()=>ensureFreeAttachmentExportPanel()).observe(modalRoot,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest?.('button');
    if(!target)return;
    if(target.textContent.trim()==='Export' || target.textContent.trim()==='Export starten'){
      setTimeout(ensureFreeAttachmentExportPanel,0);
      setTimeout(ensureFreeAttachmentExportPanel,100);
    }
  },true);

  const oldRun=window.runSelectedExport;
  window.runSelectedExport=async function(){
    if(currentReport===ID){
      // Mehrere angehakte Empfänger: den generischen Bulk-Export (Sammelversand/Einzelausgaben
      // je Empfänger inkl. ZIP) übernehmen lassen statt immer nur ein einzelnes Freidokument-PDF
      // zu erzeugen.
      const bulkState=window.__bulkExportState;
      if(bulkState && bulkState.keys && bulkState.keys.size>1)return oldRun.apply(this,arguments);
      if(['print','letterhead','combined'].includes(activeExportMode))return exportFree(activeExportMode);
      toast('Für das Freidokument sind Druck, Briefkopf und Anschreiben + Formular vorgesehen.');
      return;
    }
    return oldRun.apply(this,arguments);
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  ensureExportOptions();
  const saved=state.ui.exportOptions[ID]||{};
  // Einmalige Migration: Vor dieser Version wurden Standardbetreff/-text mit dem Titel
  // "Freidokument" sowie defaultMode "print" und recipientType "court" fest gespeichert, sobald
  // der Dialog einmal geöffnet wurde. Ohne diese Migration blieben bereits geöffnete Dokumente
  // dauerhaft auf den alten Werten, obwohl die neuen Standardwerte eingeführt wurden. Nach dieser
  // einmaligen Bereinigung werden eigene, bewusst gesetzte Werte wie gewohnt nicht mehr angetastet.
  if(!saved.__v2DefaultsMigrated){
    if(/–\s*Freidokument(\s|$)/.test(String(saved.subject||'')))delete saved.subject;
    if(/das Dokument „Freidokument“/.test(String(saved.body||'')))delete saved.body;
    if(saved.defaultMode==='print')delete saved.defaultMode;
    if(saved.recipientType==='court')delete saved.recipientType;
    saved.__v2DefaultsMigrated=true;
  }
  state.ui.exportOptions[ID]={...saved,print:true,letterhead:true,original:false,combined:true,defaultMode:['print','letterhead','combined'].includes(saved.defaultMode)?saved.defaultMode:'letterhead',recipientType:saved.recipientType||'export'};
  saveState();
  if(typeof buildNav==='function')buildNav();
  console.info('Freidokument v1.46 aktiv: funktionaler PDF-Anhangsexport und zuverlässige ZIP-Ausgabe.');
})();
