
/* Einheitliche Layoutsprache für intern erzeugte Druckformulare.
   Amtliche Original-PDFs und das als Fließtext angelegte Freidokument behalten ihre eigene
   Dokumentlogik. Alle übrigen Druckansichten laufen über dasselbe A4-Raster: Titel, Fallbezug,
   blaue Abschnittsleiste, dynamisch hohe Feldkarten und ein einheitlicher Signaturabschluss. */
(()=>{
  const FREE_DOCUMENT_ID='free_document';
  const PAGE_WIDTH=595.28,PAGE_HEIGHT=841.89;
  const LEFT=48,RIGHT=48,CONTENT_WIDTH=PAGE_WIDTH-LEFT-RIGHT;
  const COLUMN_GAP=12,COLUMN_WIDTH=(CONTENT_WIDTH-COLUMN_GAP)/2;
  const TOP=796,BOTTOM=42;

  function reportLabel(reportId,fallback){
    return fallback||REPORTS.find(item=>item.id===reportId)?.title||'Dokument';
  }
  function printableValue(value){
    if(value===undefined||value===null)return '';
    if(Array.isArray(value)){
      return value.map(item=>{
        if(item&&typeof item==='object')return Object.values(item).filter(v=>!isEmpty(v)).map(normalizePdfDate).join(' · ');
        return normalizePdfDate(item);
      }).filter(Boolean).join('\n');
    }
    if(value&&typeof value==='object'){
      return Object.entries(value).filter(([,v])=>!isEmpty(v)).map(([key,v])=>`${key}: ${normalizePdfDate(v)}`).join('\n');
    }
    return normalizePdfDate(value);
  }
  function externalSignatureEnabled(data,field){
    const raw=phase3Value(data,field.id);
    return typeof raw==='boolean'?raw:(isEmpty(raw)?field.defaultValue===true:Boolean(raw));
  }
  function isWideField(field,value){
    return field.full===true||field.type==='textarea'||field.type==='table'||Array.isArray(value)||
      (value&&typeof value==='object')||String(value??'').includes('\n')||String(value??'').length>145;
  }
  function officeLocation(){
    const address=String(OFFICE?.address||'').trim();
    const postalCity=address.match(/(?:^|,|\s)\d{5}\s+([^,]+)\s*$/);
    return postalCity?postalCity[1].trim():'';
  }
  async function signatureImage(pdf,reportId,options){
    if(options.signatureId==='caregiver'&&window.__sigStore?.ensureCaregiver){
      try{await window.__sigStore.ensureCaregiver(window.__activeServerCaseId||'',false)}catch(_error){}
    }
    return phase3EmbedSignature(pdf,docSignatureDataUrl(reportId));
  }

  /* ====== v230-Typografie-Upgrade (Phase 5.3, Abnahme 13.08.2026: Variante A) ======
     CI-Kopf mit Band, schlanke Folgeseiten-Kopfzeile, nummerierte Abschnitte,
     Feldkarten mit Akzentkante, echte Tabellen (Zebra/Übertrag/Summenschutz),
     Umbruchregeln, Bürozeilen-Fußzeile. Schrift: eingebettete DejaVu Sans
     (Phase 5.2, tpl_font_dejavu_*-Blöcke) mit Helvetica-Fallback. */
  function unifiedText(value){return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ')}
  /* Breiten-Memo je Font-Objekt (WeakMap raeumt mit dem PDFDocument ab).
     fontkit-Shaping ist der Zeitfresser (~0,6 ms je Messung) — der Umbruch rechnet
     deshalb mit kumulierten Wortbreiten statt die anwachsende Zeile neu zu vermessen. */
  const __wrapBreiten=new WeakMap();
  function unifiedTextBreite(font,size,text){
    let proFont=__wrapBreiten.get(font);
    if(!proFont){proFont=new Map();__wrapBreiten.set(font,proFont)}
    const k=size+'\u0000'+text;
    let w=proFont.get(k);
    if(w===undefined){w=font.widthOfTextAtSize(text,size);proFont.set(k,w)}
    return w;
  }
  function unifiedWrap(text,font,size,width){
    const out=[];
    const space=unifiedTextBreite(font,size,' ');
    for(const para of String(text??'').split(/\n/)){
      if(!para.trim()){out.push('');continue}
      let line='',lineW=0;
      for(const word of para.split(/\s+/).filter(Boolean)){
        const wordW=unifiedTextBreite(font,size,word);
        const neuW=line?lineW+space+wordW:wordW;
        if(neuW<=width){line=line?line+' '+word:word;lineW=neuW}
        else{
          if(line)out.push(line);
          if(wordW<=width){line=word;lineW=wordW}
          else{
            let rest=word;
            while(unifiedTextBreite(font,size,rest)>width&&rest.length>1){
              let n=rest.length-1;
              while(n>1&&unifiedTextBreite(font,size,rest.slice(0,n))>width)n--;
              out.push(rest.slice(0,n));rest=rest.slice(n);
            }
            line=rest;lineW=unifiedTextBreite(font,size,rest);
          }
        }
      }
      out.push(line);
    }
    while(out.length&&out[out.length-1]==='')out.pop();
    return out.length?out:[''];
  }
  /* Briefkopf-Editor P3 (06.09.2026): Schriftsatz {regular,bold,italic,boldItalic,unicode,italicUnicode}.
     Die Kursivschnitte (Blöcke tpl_font_dejavu_oblique / tpl_font_dejavu_bold_oblique) werden NUR
     eingebettet, wenn die wirksame Briefkopf-Karte Kursiv benutzt (oder optionen.kursiv gesetzt ist) -
     ohne Kursiv bleiben die PDF-Bytes wie heute (zwei Schriften). Fehlen die Oblique-Blöcke (etwa in
     einer älteren Außendienst-Datei von vor dem 06.09.2026 - seit Nacharbeit P1/Fund 14 sind
     die Kursivschnitte Pflichtblöcke des Außendienst-Exports), fällt NUR Kursiv auf
     Helvetica-Oblique/-BoldOblique zurück (italicUnicode:false; kursive Runs werden dann über
     __pdfSafeTextOriginal abgesichert). Regular/Bold verhalten sich unverändert. */
  async function bkFontBlock(id){try{return await embeddedPdfBytes(id)}catch(_e){return null}}
  async function unifiedDocumentFonts(pdf,optionen){
    const o=optionen||{};
    let kursiv=!!o.kursiv;
    if(!kursiv){try{kursiv=bkKarteBrauchtKursiv(briefkopfEffektiv())}catch(_e){kursiv=false}}
    try{
      if(!window.fontkit)throw new Error('fontkit fehlt');
      const [reg,bld]=await Promise.all([embeddedPdfBytes('tpl_font_dejavu_regular'),embeddedPdfBytes('tpl_font_dejavu_bold')]);
      if(!reg?.length||!bld?.length)throw new Error('Font-Block leer');
      pdf.registerFontkit(window.fontkit);
      const regular=await pdf.embedFont(reg,{subset:true});
      const bold=await pdf.embedFont(bld,{subset:true});
      const satz={regular,bold,italic:undefined,boldItalic:undefined,unicode:true,italicUnicode:false};
      if(kursiv){
        try{
          const [obl,bobl]=await Promise.all([bkFontBlock('tpl_font_dejavu_oblique'),bkFontBlock('tpl_font_dejavu_bold_oblique')]);
          if(obl?.length&&bobl?.length){
            satz.italic=await pdf.embedFont(obl,{subset:true});
            satz.boldItalic=await pdf.embedFont(bobl,{subset:true});
            satz.italicUnicode=true;
          }
        }catch(fehler){
          try{console.warn('Kursivschnitt nicht verfügbar – Helvetica-Oblique:',fehler?.message||fehler)}catch(_e){}
        }
        if(!satz.italic)satz.italic=await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique);
        if(!satz.boldItalic)satz.boldItalic=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique);
      }
      return satz;
    }catch(fehler){
      try{console.warn('Eigene Schrift nicht verfügbar – Helvetica-Fallback:',fehler?.message||fehler)}catch(_e){}
      const satz={
        regular:await pdf.embedFont(PDFLib.StandardFonts.Helvetica),
        bold:await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold),
        italic:undefined,boldItalic:undefined,
        unicode:false,italicUnicode:false
      };
      if(kursiv){
        satz.italic=await pdf.embedFont(PDFLib.StandardFonts.HelveticaOblique);
        satz.boldItalic=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique);
      }
      return satz;
    }
  }
  /* Auch der koordinatenbasierte Export braucht diese Schrift: Helvetica kann nur WinAnsi und
     bricht bei Namen mit z. B. ş, ł oder ć ab. */
  try{window.unifiedDocumentFonts=unifiedDocumentFonts}catch(_error){}
  window.__unifiedDocumentFonts=unifiedDocumentFonts;
  async function unifiedAppearanceFont(pdf){
    /* DejaVu-Regular fuer Appearance-Streams der AcroForm-Befuellung (Phase 5.2):
       schwache Empfaenger-Viewer und Fax-Dienste rendern die Werte damit sicher. */
    try{
      if(!window.fontkit)return null;
      const reg=await embeddedPdfBytes('tpl_font_dejavu_regular');
      if(!reg?.length)return null;
      pdf.registerFontkit(window.fontkit);
      return await pdf.embedFont(reg,{subset:true});
    }catch(_e){return null}
  }
  window.__unifiedAppearanceFont=unifiedAppearanceFont;
  /* ═══ BRIEFKOPF-ZEICHNER (P3, 06.09.2026): ANFANG ═══
     Einheitlicher Briefkopf, DATENGETRIEBEN aus der Briefkopf-Karte: __briefkopfEffektiv() liefert
     Bürovorgabe + erlaubte persönliche Abweichung, sonst die Standardkarte (= heutige Literale).
     Zeichner: unifiedLetterHead (Kopf links/rechts, Band/Linie, Falz-/Lochmarken, Folgeseiten-Kopf
     mit Seitenzahl), unifiedLetterInfoBlock, unifiedLetterSenderLine, unifiedLetterFooter sowie
     die HTML-Köpfe (buildLetterheadHTML, renderReportHeader) aus derselben Karte.
     Raster 78..517 (Brief) bzw. 48..547,28 (Berichtsdruck, optionen.bericht).

     Vertrag „Standard = heute“: mit der Standardkarte entstehen EXAKT die heutigen drawText-/
     drawRectangle-/drawLine-Aufrufe (Prüfstand scratchpad/harness-briefkopf-standard.cjs und
     tests/briefkopf-zeichner.test.cjs). Dafür gelten drei Regeln:
       1. Grundlinien fest wie heute: Kopf links ab 800, Kopf rechts ab 802, Absenderzeile auf der
          Rückgabe-Grundlinie des Kopfs (724), Infoblock von unten ab 565 (Abstand 13), Fußzeile
          58/45/32/19, Folgeseiten-Band 819..806. Weitere Kopfzeilen folgen im Abstand
          1,44 × Schriftgröße (auf 0,5 pt gerundet: 8,5 → 12, 7,3 → 10,5).
       2. Palette des Aufrufers: die heutigen rgb-Literale je Zeichner (Brief-Tinte rgb(.05,.07,.09),
          Berichtsdruck-Grau rgb(86,101,113), Betreuerbrief-Tinte …) ersetzen die STANDARD-Farben
          der Karte; eine im Editor geänderte CI-/Graufarbe gewinnt immer.
       3. Kompatibilität des linken Kopfs (nur Standardkarte, gepflegt=false): fällt die Namenszeile
          weg (kein Name) oder gleicht sie dem Bandtext (Büroname = Person), entfällt sie und die
          Funktionszeile rückt als betonte Kopfzeile nach (fett, CI, +1 pt, Grundlinie 798) - genau
          das heutige Verhalten. Eine gepflegte Karte zeichnet, was der Editor zeigt.
     Optionen aller Zeichner: karte (statt der Effektiv-Karte, z. B. Editor-Vorschau), kontext
     (Resolver-Kontext: reportId, fremdesZeichen, ort, datum, seite, seiten, rueckfall, eigen),
     seite/seiten (Bausteine SEITE/SEITEN), palette {ci,grau,weiss,schwarz}, tinte (= schwarz). */
  const BK_STANDARD_HEX={ci:'#1f4e78',grau:'#59636b',schwarz:'#1f2933',weiss:'#ffffff'};
  const BK_MM=2.8346;          // pt je mm (Falz-/Lochmarken nach DIN 5008)
  const BK_SEITE_HOEHE=841.89;
  function bkPdfRgb(hex){const c=briefkopfRgb(hex);return PDFLib.rgb(c.r,c.g,c.b)}
  function bkPalette(o){
    const p=Object.assign({
      ci:PDFLib.rgb(31/255,78/255,120/255),grau:PDFLib.rgb(89/255,99/255,107/255),
      weiss:PDFLib.rgb(1,1,1),schwarz:PDFLib.rgb(.05,.07,.09)
    },(o&&o.palette&&typeof o.palette==='object')?o.palette:{});
    if(o&&o.tinte)p.schwarz=o.tinte;
    return p;
  }
  function bkPdfFarbe(karte,code,pal){
    const hex=briefkopfFarbe(karte,code);
    if(pal[code]&&hex===BK_STANDARD_HEX[code])return pal[code];
    return bkPdfRgb(hex);
  }
  /* Karte des Aufrufs: übergebene Karte (Editor-Vorschau, Musterbrief) oder die Effektiv-Karte.
     Eine übergebene Karte gilt als gepflegt (WYSIWYG), außer der Aufrufer sagt es anders. */
  function bkKarteAus(o){
    if(o&&o.karte&&typeof o.karte==='object'){
      const k=briefkopfNormalisieren(o.karte);
      k.gepflegt=o.karte.gepflegt!==undefined?!!o.karte.gepflegt:true;
      k.eigen=o.karte.eigen||null;
      return k;
    }
    return briefkopfEffektiv();
  }
  function bkKontextAus(o){
    const k=Object.assign({},(o&&o.kontext&&typeof o.kontext==='object')?o.kontext:{});
    if(o){
      if(o.seite!=null)k.seite=o.seite;
      if(o.seiten!=null)k.seiten=o.seiten;
      if(o.fremdesZeichen!==undefined)k.fremdesZeichen=o.fremdesZeichen;
      if(o.reportId!=null)k.reportId=o.reportId;
      if(k.karte==null&&o.karte)k.karte=o.karte;   // Kontowahl (BANK/IBAN/BIC) folgt der gezeichneten Karte
    }
    return k;
  }
  function bkSafe(fonts){
    if(fonts&&fonts.unicode)return unifiedText;
    return (typeof window.__pdfSafeTextOriginal==='function')?window.__pdfSafeTextOriginal:(v=>String(v==null?'':v));
  }
  function bkRunFont(fonts,run){
    if(run.bold&&run.italic)return fonts.boldItalic||fonts.bold;
    if(run.bold)return fonts.bold;
    if(run.italic)return fonts.italic||fonts.regular;
    return fonts.regular;
  }
  /* Kursiv ohne DejaVu-Oblique läuft über Helvetica-Oblique (nur WinAnsi): den Text dafür absichern. */
  function bkRunText(fonts,run,safe){
    const t=safe(run.text);
    if(run.italic&&fonts.unicode&&fonts.italicUnicode===false&&typeof window.__pdfSafeTextOriginal==='function')return window.__pdfSafeTextOriginal(t);
    return t;
  }
  /* Zeichnet die Runs einer Zeile: o.align 'left' ab o.x, 'right' bis o.rechts, 'center' um o.mitte.
     Unterstreichung = drawLine 1,5 pt unter der Grundlinie, Stärke 0,5 pt. Rückgabe: Gesamtbreite. */
  function bkRunsZeichnen(page,fonts,runs,o){
    const safe=o.safe||bkSafe(fonts);
    const teile=runs.map(r=>{const t=bkRunText(fonts,r,safe);const f=bkRunFont(fonts,r);return {t,f,w:f.widthOfTextAtSize(t,o.size),u:!!r.underline}});
    const gesamt=teile.reduce((a,b)=>a+b.w,0);
    let x=o.x;
    if(o.align==='right')x=o.rechts-gesamt;
    else if(o.align==='center')x=o.mitte-gesamt/2;
    for(const p of teile){
      if(p.t)page.drawText(p.t,{x,y:o.y,size:o.size,font:p.f,color:o.color});
      if(p.u&&p.w>0)page.drawLine({start:{x,y:o.y-1.5},end:{x:x+p.w,y:o.y-1.5},thickness:.5,color:o.color});
      x+=p.w;
    }
    return gesamt;
  }
  function bkAbstand(size){return Math.round(size*1.44*2)/2}
  /* Zeilenblock: erste Grundlinie o.y, weitere im Abstand bkAbstand(Größe der Folgezeile).
     Rückgabe: Grundlinie der tiefsten Zeile. */
  function bkKopfZeilenZeichnen(page,fonts,zeilen,o){
    let y=o.y,tiefste=o.y;
    zeilen.forEach((z,i)=>{
      if(i>0)y-=bkAbstand(z.size);
      bkRunsZeichnen(page,fonts,z.runs,{x:o.x,rechts:o.rechts,mitte:o.mitte,align:o.align||'left',y,size:z.size,color:o.farbe(z.color),safe:o.safe});
      tiefste=y;
    });
    return tiefste;
  }
  /* Zeilen des linken Kopfs samt Kompatibilitätsregel 3 (siehe Kopfkommentar). betont=true heißt:
     die erste gelieferte Zeile ist die nachgerückte Funktionszeile (Grundlinie 798 statt 800). */
  function bkKopfLinksZeilen(karte,kontext,bandKlar){
    const kl=karte.kopfLinks||{};
    let zeilen=kl.an!==false?briefkopfZeilen(kl.zeilen,kontext):[];
    let betont=false;
    if(zeilen.length&&!karte.gepflegt&&Array.isArray(kl.zeilen)&&kl.zeilen.length){
      const z0=kl.zeilen[0];
      const erste=(z0&&z0.an!==false)?briefkopfKlartext(z0.t,kontext):'';
      if(!erste||erste===bandKlar){
        if(erste)zeilen=zeilen.slice(1);
        if(zeilen.length){
          const f=zeilen[0];
          zeilen=[{text:f.text,runs:f.runs.map(r=>Object.assign({},r,{bold:true})),size:f.size+1,color:'ci',klartext:f.klartext}].concat(zeilen.slice(1));
          betont=true;
        }
      }
    }
    return {zeilen,betont};
  }
  function bkFalzmarken(page,karte,farbe){
    const col=farbe('grau');
    [105,210].forEach(mm=>{const y=BK_SEITE_HOEHE-mm*BK_MM;page.drawLine({start:{x:0,y},end:{x:14,y},thickness:.6,color:col})});
    if(karte.falz.loch){const y=BK_SEITE_HOEHE-148.5*BK_MM;page.drawLine({start:{x:0,y},end:{x:10,y},thickness:.6,color:col})}
  }
  /* Folgeseiten-Kopf: Zone ab 819 (Brief wie Berichtsdruck). Band 13 pt mit Text 7,5 pt fett weiß
     (heute), Linie oder nur Text (Grauton); Seitenzahl-Zeile links, wenn SEITE/SEITEN vorliegen.
     Rückgabe = tiefste Kante minus 24 (Standardkarte: 782). */
  function bkFolgeKopf(page,fonts,karte,kontext,g){
    const f=karte.folge||{};
    const oben=819,farbe=g.farbe,safe=g.safe,links=g.links,rechts=g.rechts;
    if(f.an===false)return 782;
    let unterkante=oben;
    const textRuns=briefkopfZeileRuns(f.text,kontext);
    const textKlar=briefkopfKlartext(f.text,kontext);
    const size=Number(f.textSize)||7.5;
    const hoehe=Number(f.hoehe)||0;
    if(f.stil==='band'){
      page.drawRectangle({x:links,y:oben-hoehe,width:rechts-links,height:hoehe,color:farbe('ci')});
      if(textKlar)bkRunsZeichnen(page,fonts,textRuns.map(r=>Object.assign({},r,{bold:true})),{rechts:rechts-8,align:'right',y:oben-hoehe+(hoehe-size)/2+.75,size,color:farbe('weiss'),safe});
      unterkante=oben-hoehe;
    }else if(f.stil==='linie'){
      const staerke=Math.max(.6,hoehe);
      const ly=oben-12-staerke/2;
      page.drawLine({start:{x:links,y:ly},end:{x:rechts,y:ly},thickness:staerke,color:farbe('ci')});
      if(textKlar)bkRunsZeichnen(page,fonts,textRuns,{rechts,align:'right',y:oben-size*.8,size,color:farbe('grau'),safe});
      unterkante=ly-staerke/2;
    }else{
      if(textKlar){bkRunsZeichnen(page,fonts,textRuns,{rechts,align:'right',y:oben-size*.8,size,color:farbe('grau'),safe});unterkante=oben-size*.8-2;}
    }
    if(f.seitenzahl!==false){
      const stKlar=briefkopfKlartext(f.seitenText,kontext);
      if(stKlar){
        const y=oben-(Math.max(hoehe,10)+4)-6;
        bkRunsZeichnen(page,fonts,briefkopfZeileRuns(f.seitenText,kontext),{x:links,align:'left',y,size:7.5,color:farbe('grau'),safe});
        unterkante=Math.min(unterkante,y-2);
      }
    }
    return unterkante-24;
  }
  /* Erstseiten-Kopf. Rückgabe = Inhaltsstart: tiefste Kopfkante minus 19 (Brief: Grundlinie der
     Absenderzeile, Standardkarte 724) bzw. minus 27 (Berichtsdruck: Grundlinie des Titels, 722).
     Berichtsdruck (optionen.bericht): Raster 48..547,28, Band 2 pt höher, Bandtext 1 pt größer mit
     12 pt Einzug - die heutigen Werte des Berichtsdrucks (Band 24 pt, Text 12,5 pt). */
  function unifiedLetterHead(page,fonts,optionen){
    const o=optionen||{};
    const karte=bkKarteAus(o);
    const kontext=bkKontextAus(o);
    const bericht=!!o.bericht;
    const links=bericht?48:78,rechts=bericht?595.28-48:517;
    const pal=bkPalette(o);
    const safe=bkSafe(fonts);
    const farbe=code=>bkPdfFarbe(karte,code,pal);
    if(o.folgeseite)return bkFolgeKopf(page,fonts,karte,kontext,{links,rechts,safe,farbe});
    if(karte.falz&&karte.falz.an)bkFalzmarken(page,karte,farbe);
    const band=karte.band||{};
    const bandAn=band.an!==false&&band.stil!=='keins';
    const bandOben=bericht?773:765;
    const bandHoehe=(bandAn&&band.stil==='band')?((Number(band.hoehe)||0)+(bericht?2:0)):22;
    const bandUnten=bandOben-bandHoehe;
    const bandKlar=bandAn?briefkopfKlartext(band.text,kontext):'';
    let tiefste=Infinity;
    /* Kopf links */
    const kopfLinks=bkKopfLinksZeilen(karte,kontext,bandKlar);
    if(kopfLinks.zeilen.length)tiefste=Math.min(tiefste,bkKopfZeilenZeichnen(page,fonts,kopfLinks.zeilen,{x:links,align:'left',y:kopfLinks.betont?798:800,farbe,safe}));
    /* Kopf rechts */
    const kr=karte.kopfRechts||{};
    const krZeilen=kr.an!==false?briefkopfZeilen(kr.zeilen,kontext):[];
    if(krZeilen.length){
      const breite=Math.round((rechts-links)*.42);
      const align=kr.align==='left'?'left':kr.align==='center'?'center':'right';
      tiefste=Math.min(tiefste,bkKopfZeilenZeichnen(page,fonts,krZeilen,{x:rechts-breite,rechts,mitte:rechts-breite/2,align,y:802,farbe,safe}));
    }
    /* Band / Linie */
    if(bandAn&&band.stil==='band'){
      page.drawRectangle({x:links,y:bandUnten,width:rechts-links,height:bandHoehe,color:farbe('ci')});
      if(bandKlar){
        const runs=briefkopfZeileRuns(band.text,kontext).map(r=>Object.assign({},r,{bold:true}));
        const size=(Number(band.textSize)||11.5)+(bericht?1:0);
        const einzug=bericht?12:11;
        const y=bandUnten+(bandHoehe-size)/2+1.75;
        const color=band.textFarbe==='ci'?farbe('ci'):farbe('weiss');
        if(band.align==='left')bkRunsZeichnen(page,fonts,runs,{x:links+einzug,align:'left',y,size,color,safe});
        else bkRunsZeichnen(page,fonts,runs,{rechts:rechts-einzug,align:'right',y,size,color,safe});
      }
    }else if(bandAn&&band.stil==='linie'){
      const staerke=Math.max(.6,Number(band.hoehe)||0);
      const ly=bandOben-11;
      page.drawLine({start:{x:links,y:ly},end:{x:rechts,y:ly},thickness:staerke,color:farbe('ci')});
      if(bandKlar){
        const runs=briefkopfZeileRuns(band.text,kontext).map(r=>Object.assign({},r,{bold:true}));
        const size=Number(band.textSize)||11.5;
        if(band.align==='left')bkRunsZeichnen(page,fonts,runs,{x:links,align:'left',y:bandOben+4,size,color:farbe('ci'),safe});
        else bkRunsZeichnen(page,fonts,runs,{rechts,align:'right',y:bandOben+4,size,color:farbe('ci'),safe});
      }
    }
    const unterkante=Math.min(bandUnten,tiefste===Infinity?bandUnten:tiefste-3);
    return unterkante-(bericht?27:19);
  }
  /* Informationsblock: Zeilen der Karte (Ihr Zeichen, Unser Zeichen, Bearbeitung, Durchwahl, Ort/Datum)
     rechtsbündig, von unten ab 565 (Abstand 13; mit „Ihr Zeichen“ also 578/565 wie heute).
     optionen.ortDatum bleibt die Quelle der Ort/Datum-Zeile: entspricht der Text __docPlaceDate().text,
     werden ORT und DATUM getrennt aufgelöst, sonst gilt der Text als DATUM (z. B. cover(): nur Datum).
     Ohne ortDatum entfällt die Zeile - wie heute. optionen.y = Grundlinie der obersten Zeile (top-down). */
  function unifiedLetterInfoBlock(page,fonts,optionen){
    const o=optionen||{};
    const karte=bkKarteAus(o);
    const kontext=bkKontextAus(o);
    const rechts=517;
    const pal=bkPalette(o);
    const safe=bkSafe(fonts);
    const farbe=code=>bkPdfFarbe(karte,code,pal);
    if(kontext.ort==null&&kontext.datum==null){
      const s=o.ortDatum==null?'':String(o.ortDatum);
      let pd=null;
      try{if(s&&typeof window.__docPlaceDate==='function')pd=window.__docPlaceDate(kontext.reportId)}catch(_e){pd=null}
      if(pd&&pd.text===s){kontext.ort=String(pd.place||'');kontext.datum=String(pd.dateDE||'')}
      else{kontext.ort='';kontext.datum=s}
    }
    const zeilen=karte.info&&karte.info.an!==false?briefkopfZeilen(karte.info.zeilen,kontext):[];
    const abstand=13;
    const basis=o.y!=null?Number(o.y):565;
    /* Standard = heute: stand früher NUR „Ihr Zeichen“ ohne Ort/Datum, lag es bei 578 (Rückgabe 565) - für die
       nicht gepflegte Karte bleibt das so. Im Produkt tritt der Fall nicht auf (ortDatum trägt immer das Datum). */
    const nurZeichen=!karte.gepflegt&&zeilen.length===1&&/^Ihr Zeichen/.test(String(zeilen[0].klartext||''));
    let y=o.y!=null?basis:(nurZeichen?578:basis+abstand*(zeilen.length-1));
    if(!zeilen.length)return basis;
    for(const z of zeilen){
      bkRunsZeichnen(page,fonts,z.runs,{rechts,align:'right',y,size:z.size,color:farbe(z.color),safe});
      y-=abstand;
    }
    return y;
  }
  /* Absenderzeile über dem Anschriftfeld (x=80) auf der Grundlinie y (Rückgabe des Kopfs, Standard 724)
     mit optionaler Linie 3 pt darunter bis max. x=517 (heute: 7,6 pt, Linie 0,45 pt). */
  function unifiedLetterSenderLine(page,fonts,y,optionen){
    const o=optionen||{};
    const karte=bkKarteAus(o);
    if(!karte.absender||karte.absender.an===false)return;
    const kontext=bkKontextAus(o);
    const pal=bkPalette(o);
    const safe=bkSafe(fonts);
    const farbe=code=>bkPdfFarbe(karte,code,pal);
    const z=briefkopfZeilen(karte.absender.zeilen,kontext)[0];
    if(!z)return;
    const yy=(typeof y==='number'&&Number.isFinite(y))?y:724;
    const w=bkRunsZeichnen(page,fonts,z.runs,{x:80,align:'left',y:yy,size:z.size,color:farbe(z.color),safe});
    if(karte.absender.linie!==false){
      const ende=Math.min(517,80+w+3);
      page.drawLine({start:{x:80,y:yy-3},end:{x:ende,y:yy-3},thickness:.45,color:farbe('schwarz')});
    }
  }
  /* Fußzeile: bis vier Zeilen der Karte bei y = 58/45/32/19 (x=78), 7,2 pt CI wie heute.
     EINE Funktion für phase3DrawLetterFooter, createRichPdf.drawFooter und den v159-Footer. */
  function unifiedLetterFooter(page,fonts,optionen){
    const o=optionen||{};
    const karte=bkKarteAus(o);
    if(!karte.fuss||karte.fuss.an===false)return;
    const kontext=bkKontextAus(o);
    const pal=bkPalette(o);
    const safe=bkSafe(fonts);
    const farbe=code=>bkPdfFarbe(karte,code,pal);
    const zeilen=briefkopfZeilen(karte.fuss.zeilen,kontext).slice(0,4);
    const ys=[58,45,32,19];
    const links=o.links!=null?Number(o.links):78;
    zeilen.forEach((z,i)=>bkRunsZeichnen(page,fonts,z.runs,{x:links,align:'left',y:ys[i],size:z.size,color:farbe(z.color),safe}));
  }
  /* Braucht die Karte Kursivschnitte? Entscheidet, ob unifiedDocumentFonts die Oblique-Blöcke
     einbettet - ohne Kursiv bleiben die PDF-Bytes wie heute (zwei Schriften). */
  function bkKarteBrauchtKursiv(karte){
    const texte=[];
    ['kopfLinks','kopfRechts','absender','info','fuss'].forEach(k=>{
      const zl=(karte&&karte[k]&&Array.isArray(karte[k].zeilen))?karte[k].zeilen:[];
      zl.forEach(z=>{if(z&&z.an!==false)texte.push(z.t)});
    });
    if(karte&&karte.band)texte.push(karte.band.text);
    if(karte&&karte.folge){texte.push(karte.folge.text);texte.push(karte.folge.seitenText)}
    return texte.some(t=>briefkopfRuns(t).some(r=>r.italic));
  }

  /* ── HTML-Köpfe aus derselben Karte (Bildschirmkopf renderReportHeader, Druckansicht
     buildLetterheadHTML). Farben laufen über --bkf/--bkb, damit die Dunkelregeln [style*=color]
     der App nicht greifen. Runs → <b>/<i>/<u>. ── */
  function bkHtmlEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function bkRunsHTML(runs){
    return runs.map(r=>{let t=bkHtmlEsc(r.text);if(r.underline)t='<u>'+t+'</u>';if(r.italic)t='<i>'+t+'</i>';if(r.bold)t='<b>'+t+'</b>';return t}).join('');
  }
  /* o.klasse: CSS-Klasse je Zeile; o.px: Bildschirm-Faktor (pt → px, mind. 9 px), sonst pt; o.align. */
  function bkZeilenHTML(zeilen,kontext,karte,o){
    const opt=o||{};
    return zeilen.map(z=>{
      const size=opt.px?(Math.max(9,Math.round(z.size*opt.px))+'px'):(z.size+'pt');
      return '<div class="'+(opt.klasse||'export-bk-zl')+'" style="--bkf:'+briefkopfFarbe(karte,z.color)+';font-size:'+size+(opt.align?';text-align:'+opt.align:'')+'">'+bkRunsHTML(z.runs)+'</div>';
    }).join('');
  }
  function bkHtmlKopfTeile(karte,kontext){
    const b=karte.band||{};
    const bandAn=b.an!==false&&b.stil!=='keins';
    const bandKlar=bandAn?briefkopfKlartext(b.text,kontext):'';
    return {
      links:bkKopfLinksZeilen(karte,kontext,bandKlar).zeilen,
      rechts:(karte.kopfRechts&&karte.kopfRechts.an!==false)?briefkopfZeilen(karte.kopfRechts.zeilen,kontext):[],
      bandAn,bandRuns:bandAn?briefkopfZeileRuns(b.text,kontext):[],band:b
    };
  }
  /* Druckansicht (buildLetterheadHTML): Kopfzeilen links/rechts, darunter Band, Linie oder nichts. */
  function briefkopfKopfHTML(kontext){
    const karte=briefkopfEffektiv();
    const k=kontext||{};
    const t=bkHtmlKopfTeile(karte,k);
    let h='<div class="export-bk-kopf"><div class="export-bk-links">'+bkZeilenHTML(t.links,k,karte,{klasse:'export-bk-zl'})+'</div>'
      +'<div class="export-bk-rechts">'+bkZeilenHTML(t.rechts,k,karte,{klasse:'export-bk-zl',align:karte.kopfRechts&&karte.kopfRechts.align||'right'})+'</div></div>';
    const b=t.band;
    if(t.bandAn&&b.stil==='band'){
      h+='<div class="export-bk-band" style="--bkb:'+karte.farbe+';--bkf:'+(b.textFarbe==='ci'?karte.farbe:'#ffffff')+';height:'+b.hoehe+'pt;font-size:'+b.textSize+'pt;justify-content:'+(b.align==='left'?'flex-start':'flex-end')+'">'+bkRunsHTML(t.bandRuns)+'</div>';
    }else if(t.bandAn&&b.stil==='linie'){
      h+=(t.bandRuns.length?'<div class="export-bk-zl" style="--bkf:'+karte.farbe+';font-size:'+b.textSize+'pt;font-weight:700;text-align:'+(b.align==='left'?'left':'right')+'">'+bkRunsHTML(t.bandRuns)+'</div>':'')
        +'<div class="export-bk-linie" style="--bkb:'+karte.farbe+';border-top-width:'+Math.max(.6,Number(b.hoehe)||0)+'pt"></div>';
    }else h+='<div class="export-bk-leer"></div>';
    return h;
  }
  function briefkopfSenderLineHTML(kontext){
    const karte=briefkopfEffektiv();
    if(!karte.absender||karte.absender.an===false)return '';
    const z=briefkopfZeilen(karte.absender.zeilen,kontext||{})[0];
    return z?bkRunsHTML(z.runs):'';
  }
  function briefkopfInfoHTML(kontext){
    const karte=briefkopfEffektiv();
    if(!karte.info||karte.info.an===false)return '';
    return bkZeilenHTML(briefkopfZeilen(karte.info.zeilen,kontext||{}),kontext||{},karte,{klasse:'export-bk-zl',align:'right'});
  }
  function briefkopfFussHTML(kontext,klasse){
    const karte=briefkopfEffektiv();
    if(!karte.fuss||karte.fuss.an===false)return '';
    return bkZeilenHTML(briefkopfZeilen(karte.fuss.zeilen,kontext||{}).slice(0,4),kontext||{},karte,{klasse:klasse||'export-bk-zl'});
  }
  /* Bildschirmkopf (renderReportHeader): Bürokasten rechts mit Kopfzeilen, Band und Fallbezug. */
  function briefkopfReportBoxHTML(care,person){
    const karte=briefkopfEffektiv();
    const k={};
    const t=bkHtmlKopfTeile(karte,k);
    let h='<div class="office-box"><div class="box bk-kopf-box"><div class="bk-kopf-zeilen"><div class="bk-kopf-l">'
      +bkZeilenHTML(t.links,k,karte,{klasse:'bk-kopf-zl',px:1.25})+'</div><div class="bk-kopf-r">'
      +bkZeilenHTML(t.rechts,k,karte,{klasse:'bk-kopf-zl',px:1.25,align:karte.kopfRechts&&karte.kopfRechts.align||'right'})+'</div></div>';
    const b=t.band;
    if(t.bandAn&&b.stil==='band')h+='<div class="bk-kopf-band" style="--bkb:'+karte.farbe+';--bkf:'+(b.textFarbe==='ci'?karte.farbe:'#ffffff')+';text-align:'+(b.align==='left'?'left':'right')+'">'+bkRunsHTML(t.bandRuns)+'</div>';
    else if(t.bandAn&&b.stil==='linie')h+='<div class="bk-kopf-linie" style="--bkb:'+karte.farbe+'"></div>';
    const c=care||{},p=person||{};
    let name='';
    try{name=(typeof fullName==='function')?fullName():''}catch(_e){name=''}
    h+='<div class="bk-kopf-fall"><strong>Az.:</strong> '+bkHtmlEsc(c.fileNumber||'')+'<br><strong>Betreuung:</strong> '+bkHtmlEsc(name)+'<br><strong>geb.:</strong> '+bkHtmlEsc(p.birthDate||'')+'</div></div></div>';
    return h;
  }
  window.__unifiedLetterHead=unifiedLetterHead;
  window.__unifiedLetterInfoBlock=unifiedLetterInfoBlock;
  window.__unifiedLetterSenderLine=unifiedLetterSenderLine;
  window.__unifiedLetterFooter=unifiedLetterFooter;
  window.__briefkopfKopfHTML=briefkopfKopfHTML;
  window.__briefkopfSenderLineHTML=briefkopfSenderLineHTML;
  window.__briefkopfInfoHTML=briefkopfInfoHTML;
  window.__briefkopfFussHTML=briefkopfFussHTML;
  window.__briefkopfReportBoxHTML=briefkopfReportBoxHTML;
  window.__briefkopfKopfLinksZeilen=bkKopfLinksZeilen;
  window.__briefkopfBrauchtKursiv=bkKarteBrauchtKursiv;
  /* ═══ BRIEFKOPF-ZEICHNER (P3): ENDE ═══ */
  function unifiedCaregiverName(){
    try{
      const cached=window.__sigStore?.caregiverCached?.();
      const caregiver=cached?.caregiver||{};
      const name=String(caregiver.name||[caregiver.firstName,caregiver.lastName].filter(Boolean).join(' ')||'').trim();
      if(name)return name;
    }catch(_e){}
    return officeNameWithDegree();
  }
  /* Spaltenkarten der Editor-Tabellentypen (Konvention aus renderAssetTable & Co.) */
  const UNIFIED_TABLE_COLUMNS={
    assetTable:[{key:'type',label:'Art'},{key:'category',label:'Kategorie / Details'},{key:'institution',label:'Institut'},{key:'amount',label:'Betrag EUR',num:true}],
    incomeTable:[{key:'type',label:'Art der Einkünfte'},{key:'provider',label:'Auszahlende Stelle'},{key:'amount',label:'monatlich EUR',num:true}],
    assetComparison:[{key:'category',label:'Vermögensart'},{key:'begin',label:'zu Beginn EUR',num:true},{key:'end',label:'am Ende EUR',num:true}],
    transactionTable:[{key:'number',label:'Beleg-Nr.'},{key:'date',label:'Datum'},{key:'description',label:'Bezeichnung / Einzahler / Empfänger'},{key:'income',label:'Einnahme EUR',num:true},{key:'expense',label:'Ausgabe EUR',num:true}]
  };
  function unifiedTableColumns(field,rows){
    if(field?.type==='officialTable'&&field.tableKey&&typeof OFFICIAL_STRUCTURED_TABLES!=='undefined'&&OFFICIAL_STRUCTURED_TABLES[field.tableKey]?.columns)
      return OFFICIAL_STRUCTURED_TABLES[field.tableKey].columns.map(c=>({key:c.key,label:c.label||c.key,num:false}));
    if(UNIFIED_TABLE_COLUMNS[field?.type])return UNIFIED_TABLE_COLUMNS[field.type];
    const keys=[...new Set(rows.flatMap(r=>Object.keys(r||{})))];
    return keys.map(k=>({key:k,label:k.charAt(0).toUpperCase()+k.slice(1)}));
  }
  function unifiedGeld(raw){
    let s=String(raw??'').replace(/€/g,'').trim();
    if(!s||!/\d/.test(s)||!/^-?[\d.,\s]+$/.test(s))return null;
    s=s.replace(/\s/g,'');
    if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
    else if(!/^-?\d+\.\d{1,2}$/.test(s))s=s.replace(/\./g,'');
    const n=Number(s);
    return Number.isFinite(n)?n:null;
  }
  function unifiedGeldFormat(n){
    return n.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  }
  window.__unifiedText=unifiedText;
  window.__unifiedGeld=unifiedGeld;
  async function createUnifiedDocumentPrintPdf(reportId,data,label){
    data=data||state.reports?.[reportId]||{};
    const pdf=await PDFLib.PDFDocument.create();
    const fonts=await unifiedDocumentFonts(pdf);
    const regular=fonts.regular,bold=fonts.bold;
    const safe=fonts.unicode?unifiedText:pdfSafeText;
    const blue=PDFLib.rgb(31/255,78/255,120/255);
    const ink=PDFLib.rgb(25/255,31/255,36/255);
    const muted=PDFLib.rgb(86/255,101/255,113/255);
    const cardFill=PDFLib.rgb(248/255,250/255,252/255);
    const cardAccent=PDFLib.rgb(185/255,205/255,221/255);
    const labelInk=PDFLib.rgb(93/255,113/255,131/255);
    const caseFill=PDFLib.rgb(238/255,244/255,249/255);
    const caseBorder=PDFLib.rgb(211/255,224/255,234/255);
    const caseLabel=PDFLib.rgb(107/255,126/255,141/255);
    const zebra=PDFLib.rgb(244/255,248/255,251/255);
    const tableLine=PDFLib.rgb(219/255,228/255,236/255);
    const headInk=PDFLib.rgb(68/255,87/255,106/255);
    const footLine=PDFLib.rgb(198/255,210/255,220/255);
    const white=PDFLib.rgb(1,1,1);
    const CONTENT_BOTTOM=54,MIN_SEG=3,LINE_H=13.5;
    let page=null,y=TOP,currentSection='',currentSectionNr=0;
    const docTitle=reportLabel(reportId,label);
    const careNoticeReference=reportId==='letter_care_notice'
      ?printableValue(data?.fields?.letter_reference?.value)
      :'';
    const wrap=(text,font,size,width)=>unifiedWrap(safe(printableValue(text)),font,size,width);
    function drawRight(text,font,size,xRight,yPos,color){
      const t=safe(text);
      page.drawText(t,{x:xRight-font.widthOfTextAtSize(t,size),y:yPos,size,font,color});
    }
    function drawFirstHeader(){
      page=pdf.addPage([PAGE_WIDTH,PAGE_HEIGHT]);
      /* Briefkopf-Editor P3 (06.09.2026): Kopf aus der Briefkopf-Karte - dieselben Elemente wie der
         Brief im Raster 48..547,28 (Kopf links/rechts, Band 24 pt mit 12,5-pt-Text, Falzmarken);
         Rückgabe = Grundlinie des Titels (Standardkarte: 722 wie heute). Die Palette hält die
         heutigen Farbliterale des Berichtsdrucks (muted statt Karten-Grau). Titel, Fallkasten und
         Seitenzahl bleiben Sache des Berichtsdrucks. */
      y=unifiedLetterHead(page,fonts,{bericht:true,reportId,palette:{ci:blue,grau:muted,weiss:white,schwarz:ink}});
      page.drawText(safe(docTitle),{x:LEFT,y,size:17,font:bold,color:blue});
      y-=14;
      const p=state.caseData?.person||{},c=state.caseData?.care||{};
      const caseEntries=[
        ['Betreute Person',fullName()],
        ['Geburtsdatum',fmtDEDate(p.birthDate)],
        ['Aktenzeichen',c.fileNumber],
        ['Gericht',c.courtName],
        ['Erstellt am',todayDE()]
      ].filter(e=>String(e[1]||'').trim());
      if(caseEntries.length){
        y-=8;
        const cols=3,colW=(CONTENT_WIDTH-2*12)/cols;
        const rows=[];for(let i=0;i<caseEntries.length;i+=cols)rows.push(caseEntries.slice(i,i+cols));
        const boxH=10+rows.length*24;
        page.drawRectangle({x:LEFT,y:y-boxH,width:CONTENT_WIDTH,height:boxH,color:caseFill,borderColor:caseBorder,borderWidth:.65});
        rows.forEach((row,ri)=>{
          row.forEach((entry,ci)=>{
            const ex=LEFT+12+ci*colW,eyTop=y-8-ri*24;
            page.drawText(safe(entry[0]).toLocaleUpperCase('de-DE'),{x:ex,y:eyTop-6.8,size:6.8,font:bold,color:caseLabel});
            const val=wrap(entry[1],regular,9.3,colW-10)[0]||'';
            page.drawText(val,{x:ex,y:eyTop-17.5,size:9.3,font:regular,color:ink});
          });
        });
        y-=boxH;
      }
      if(careNoticeReference){
        y-=14;
        for(const line of wrap('Ihr Zeichen: '+careNoticeReference,regular,9,CONTENT_WIDTH).slice(0,2)){
          page.drawText(line,{x:LEFT,y,size:9,font:regular,color:muted});y-=11;
        }
      }
      y-=18;
    }
    function drawContinuationHeader(sectionTitle='',continued=false){
      page=pdf.addPage([PAGE_WIDTH,PAGE_HEIGHT]);
      y=802;
      page.drawText(safe(docTitle),{x:LEFT,y,size:8.5,font:bold,color:headInk});
      const titelBreite=bold.widthOfTextAtSize(safe(docTitle),8.5);
      page.drawText(' · '+safe(fullName()),{x:LEFT+titelBreite,y,size:8.5,font:regular,color:muted});
      const az=state.caseData?.care?.fileNumber?'Az. '+state.caseData.care.fileNumber:'';
      if(az)drawRight(az,regular,8.5,PAGE_WIDTH-RIGHT,y,muted);
      page.drawLine({start:{x:LEFT,y:y-6},end:{x:PAGE_WIDTH-RIGHT,y:y-6},thickness:.6,color:footLine});
      y-=28;
      if(sectionTitle)drawSectionBar(sectionTitle,continued,currentSectionNr);
    }
    function drawSectionBar(title,continued=false,nr=0){
      currentSection=title;
      if(nr)currentSectionNr=nr;
      const text=continued?`${title} – Fortsetzung`:title;
      page.drawRectangle({x:LEFT,y:y-14,width:CONTENT_WIDTH,height:20,color:blue});
      let tx=LEFT+8;
      if(currentSectionNr){
        const nrText=String(currentSectionNr);
        page.drawText(nrText,{x:tx,y:y-8.5,size:9.5,font:regular,color:PDFLib.rgb(.62,.72,.82)});
        tx+=regular.widthOfTextAtSize(nrText,9.5)+7;
      }
      page.drawText(safe(text),{x:tx,y:y-8.5,size:10,font:bold,color:white});
      y-=14+9+6;
    }
    function sectionStart(title,nr){
      if(y-(29+70)<CONTENT_BOTTOM){
        if(page)drawContinuationHeader();
        else drawFirstHeader();
      }
      drawSectionBar(title,false,nr);
    }
    function ensureSpace(height,repeatSection=true){
      if(y-height>=CONTENT_BOTTOM)return;
      drawContinuationHeader(repeatSection?currentSection:'',repeatSection&&Boolean(currentSection));
    }
    function fieldMetrics(field,value,width){
      const labelLines=wrap(String(field.label||'').toLocaleUpperCase('de-DE'),bold,7.8,width-20);
      const valueLines=wrap(value,regular,10.5,width-20);
      const height=Math.max(48,12+labelLines.length*10+4+Math.max(1,valueLines.length)*LINE_H+10);
      return {labelLines,valueLines,height};
    }
    function drawField(field,value,x,top,width,height,metrics){
      page.drawRectangle({x,y:top-height,width,height,color:cardFill});
      page.drawRectangle({x,y:top-height,width:2,height,color:cardAccent});
      let labelY=top-13;
      for(const line of metrics.labelLines){
        page.drawText(line,{x:x+10,y:labelY,size:7.8,font:bold,color:labelInk});
        labelY-=10;
      }
      let valueY=labelY-6;
      const lines=metrics.valueLines.length&&metrics.valueLines.some(l=>l!=='')?metrics.valueLines:['—'];
      const leer=lines.length===1&&lines[0]==='—';
      for(const line of lines){
        page.drawText(line,{x:x+10,y:valueY,size:10.5,font:regular,color:leer?muted:ink});
        valueY-=LINE_H;
      }
    }
    function drawPair(left,right){
      const leftValue=printableValue(left.value),rightValue=printableValue(right.value);
      const lm=fieldMetrics(left.field,leftValue,COLUMN_WIDTH);
      const rm=fieldMetrics(right.field,rightValue,COLUMN_WIDTH);
      const height=Math.max(lm.height,rm.height);
      if(height>330){drawWide(left.field,leftValue);drawWide(right.field,rightValue);return}
      ensureSpace(height+9);
      drawField(left.field,leftValue,LEFT,y,COLUMN_WIDTH,height,lm);
      drawField(right.field,rightValue,LEFT+COLUMN_WIDTH+COLUMN_GAP,y,COLUMN_WIDTH,height,rm);
      y-=height+9;
    }
    function drawWide(field,value){
      value=printableValue(value);
      const label=field.label||'';
      let remaining=wrap(value,regular,10.5,CONTENT_WIDTH-20);
      if(!remaining.length)remaining=['—'];
      let first=true;
      while(remaining.length){
        const displayLabel=first?label:`${label} – Fortsetzung`;
        const labelLines=wrap(String(displayLabel).toLocaleUpperCase('de-DE'),bold,7.8,CONTENT_WIDTH-20);
        const base=12+labelLines.length*10+4+10;
        const fullHeight=Math.max(48,base+remaining.length*LINE_H);
        if(fullHeight<=y-CONTENT_BOTTOM){
          drawField({...field,label:displayLabel},value,LEFT,y,CONTENT_WIDTH,fullHeight,{labelLines,valueLines:remaining,height:fullHeight});
          y-=fullHeight+9;
          return;
        }
        const capacity=Math.floor((y-CONTENT_BOTTOM-base)/LINE_H);
        if(capacity<MIN_SEG||remaining.length<2*MIN_SEG){
          drawContinuationHeader(currentSection,true);
          first=false;
          continue;
        }
        let chunkLen=Math.min(capacity,remaining.length-MIN_SEG);
        if(remaining.length-chunkLen<MIN_SEG)chunkLen=remaining.length-MIN_SEG;
        const chunk=remaining.splice(0,chunkLen);
        const height=Math.max(48,base+chunk.length*LINE_H);
        drawField({...field,label:displayLabel},chunk.join('\n'),LEFT,y,CONTENT_WIDTH,height,{labelLines,valueLines:chunk,height});
        y-=height+9;
        first=false;
        if(remaining.length)drawContinuationHeader(currentSection,true);
      }
    }
    function drawTable(field,rows){
      const cols=unifiedTableColumns(field,rows);
      if(!cols.length){drawWide(field,rows);return}
      const cells=rows.map(r=>cols.map(c=>{
        const roh=safe(printableValue(r?.[c.key]));
        if(c.num){const n=unifiedGeld(roh);if(n!==null)return unifiedGeldFormat(n).replace(' €','')}
        return roh;
      }));
      const sums=cols.map(c=>({num:!!c.num,summe:0,zaehler:0,kaputt:false}));
      cells.forEach(row=>row.forEach((val,ci)=>{
        if(!sums[ci].num||!String(val).trim())return;
        const n=unifiedGeld(val);
        if(n===null)sums[ci].kaputt=true;else{sums[ci].summe+=n;sums[ci].zaehler++}
      }));
      const summenSinnvoll=rows.length>=2&&sums.some(s=>s.num&&s.zaehler>0&&!s.kaputt);
      const wunsch=cols.map((c,ci)=>{
        let w=bold.widthOfTextAtSize(safe(c.label),8.2);
        for(const row of cells)w=Math.max(w,regular.widthOfTextAtSize(row[ci],8.5));
        return Math.min(w+14,CONTENT_WIDTH*.55);
      });
      const gesamt=wunsch.reduce((a,b)=>a+b,0);
      const faktor=gesamt>CONTENT_WIDTH?CONTENT_WIDTH/gesamt:1;
      const widths=wunsch.map(w=>Math.max(34,w*faktor));
      const wSumme=widths.reduce((a,b)=>a+b,0);
      if(wSumme>CONTENT_WIDTH){const k=CONTENT_WIDTH/wSumme;for(let i=0;i<widths.length;i++)widths[i]*=k}
      const colX=[];let ax=LEFT;
      for(const w of widths){colX.push(ax);ax+=w}
      const zeilenWraps=cells.map(row=>row.map((val,ci)=>unifiedWrap(val,regular,8.5,widths[ci]-10)));
      const zeilenH=zeilenWraps.map(zw=>Math.max(15,Math.max(...zw.map(l=>l.length))*10.5+5.5));
      const kopfH=16,uebertragH=14,summenH=summenSinnvoll?19:0;
      const summenZeilen=summenSinnvoll?(field?.type==='assetTable'&&[...new Set(rows.map(r=>String(r?.type||'').trim()).filter(Boolean))].length>1?3:1):0;
      const summenBlockH=summenH*summenZeilen;
      function drawKopf(){
        page.drawRectangle({x:LEFT,y:y-kopfH,width:CONTENT_WIDTH,height:kopfH,color:blue});
        cols.forEach((c,ci)=>{
          const t=safe(c.label);
          if(c.num)drawRight(t,bold,8.2,colX[ci]+widths[ci]-5,y-11,white);
          else page.drawText(t,{x:colX[ci]+5,y:y-11,size:8.2,font:bold,color:white});
        });
        y-=kopfH;
      }
      function drawUebertrag(seite){
        page.drawText('Übertrag von Seite '+seite,{x:colX[0]+5,y:y-10,size:8,font:regular,color:muted});
        sums.forEach((s,ci)=>{
          if(s.num&&s.zaehlerBisher>0&&!s.kaputt)drawRight(unifiedGeldFormat(s.summeBisher),regular,8,colX[ci]+widths[ci]-5,y-10,muted);
        });
        page.drawLine({start:{x:LEFT,y:y-uebertragH},end:{x:LEFT+CONTENT_WIDTH,y:y-uebertragH},thickness:.55,color:tableLine});
        y-=uebertragH;
      }
      const labelText=String(field.label||'').trim();
      const brauchtLabel=labelText&&labelText.toLocaleLowerCase('de-DE')!==String(currentSection||'').toLocaleLowerCase('de-DE');
      const startBedarf=(brauchtLabel?18:0)+kopfH+zeilenH.slice(0,Math.min(2,zeilenH.length)).reduce((a,b)=>a+b,0)+(rows.length<=2?summenBlockH:0);
      if(y-startBedarf<CONTENT_BOTTOM)drawContinuationHeader(currentSection,true);
      if(brauchtLabel){
        page.drawText(wrap(labelText,bold,8.5,CONTENT_WIDTH)[0],{x:LEFT,y:y-9,size:8.5,font:bold,color:headInk});
        y-=18;
      }
      sums.forEach(s=>{s.summeBisher=0;s.zaehlerBisher=0});
      drawKopf();
      for(let ri=0;ri<rows.length;ri++){
        const istLetzte=ri===rows.length-1;
        const bedarf=zeilenH[ri]+(istLetzte?summenBlockH:0);
        if(y-bedarf<CONTENT_BOTTOM){
          const seiteVorher=pdf.getPages().length;
          drawContinuationHeader(currentSection,true);
          drawKopf();
          if(sums.some(s=>s.num&&s.zaehlerBisher>0))drawUebertrag(seiteVorher);
        }
        const rh=zeilenH[ri];
        if(ri%2===1)page.drawRectangle({x:LEFT,y:y-rh,width:CONTENT_WIDTH,height:rh,color:zebra});
        zeilenWraps[ri].forEach((lines,ci)=>{
          let ly=y-10.5;
          for(const line of lines){
            if(cols[ci].num)drawRight(line,regular,8.5,colX[ci]+widths[ci]-5,ly,ink);
            else page.drawText(line,{x:colX[ci]+5,y:ly,size:8.5,font:regular,color:ink});
            ly-=10.5;
          }
        });
        page.drawLine({start:{x:LEFT,y:y-rh},end:{x:LEFT+CONTENT_WIDTH,y:y-rh},thickness:.55,color:tableLine});
        cells[ri].forEach((val,ci)=>{
          if(!sums[ci].num||!String(val).trim())return;
          const n=unifiedGeld(val);
          if(n!==null){sums[ci].summeBisher+=n;sums[ci].zaehlerBisher++}
        });
        y-=rh;
      }
      if(summenSinnvoll){
        page.drawLine({start:{x:LEFT,y},end:{x:LEFT+CONTENT_WIDTH,y},thickness:1.4,color:blue});
        const summenZeile=(bezeichnung,werte,schrift)=>{
          page.drawText(bezeichnung,{x:colX[0]+5,y:y-13,size:8.5,font:schrift,color:ink});
          werte.forEach((wert,ci)=>{
            if(wert!==null)drawRight(unifiedGeldFormat(wert),schrift,8.5,colX[ci]+widths[ci]-5,y-13,ink);
          });
          y-=summenH;
        };
        const typSpalte=field?.type==='assetTable'?cols.findIndex(c=>c.key==='type'):-1;
        const arten=typSpalte>=0?[...new Set(rows.map(r=>String(r?.type||'').trim()).filter(Boolean))]:[];
        if(typSpalte>=0&&arten.length>1){
          const artSumme=art=>sums.map((s,ci)=>{
            if(!s.num||s.kaputt)return null;
            let summe=0,zaehler=0;
            rows.forEach((r,ri)=>{
              if(String(r?.type||'').trim()!==art)return;
              const n=unifiedGeld(cells[ri][ci]);
              if(n!==null){summe+=n;zaehler++}
            });
            return zaehler>0?summe:null;
          });
          for(const art of arten)summenZeile('Summe '+art,artSumme(art),regular);
          const plus=artSumme('Vermögen'),minus=artSumme('Schulden');
          if(arten.includes('Vermögen')&&arten.includes('Schulden')){
            summenZeile('Reinvermögen',sums.map((s,ci)=>s.num&&!s.kaputt&&(plus[ci]!==null||minus[ci]!==null)?(plus[ci]||0)-(minus[ci]||0):null),bold);
          }
        }else{
          summenZeile('Summe',sums.map(s=>s.num&&s.zaehler>0&&!s.kaputt?s.summe:null),bold);
        }
      }
      y-=10;
    }
    function drawSignatureRow({placeDate='',signature=null,label='Unterschrift'}){
      ensureSpace(112,false);
      const lineY=y-61,leftWidth=210,rightX=LEFT+CONTENT_WIDTH/2+8,rightWidth=CONTENT_WIDTH/2-8;
      if(placeDate)page.drawText(safe(placeDate),{x:LEFT,y:lineY+15,size:9.3,font:bold,color:ink});
      page.drawLine({start:{x:LEFT,y:lineY},end:{x:LEFT+leftWidth,y:lineY},thickness:.7,color:muted});
      page.drawText('Ort, Datum',{x:LEFT,y:lineY-14,size:8,font:regular,color:muted});
      if(signature){
        const dims=signature.scaleToFit(142,47);
        page.drawImage(signature,{x:rightX+6,y:lineY+4,width:dims.width,height:dims.height});
      }
      page.drawLine({start:{x:rightX,y:lineY},end:{x:rightX+rightWidth,y:lineY},thickness:.7,color:muted});
      page.drawText(safe(label),{x:rightX,y:lineY-14,size:8,font:regular,color:muted});
      y=lineY-34;
    }
    function istTabellenWert(value){
      return Array.isArray(value)&&value.length>0&&value.every(r=>r&&typeof r==='object'&&!Array.isArray(r));
    }
    drawFirstHeader();
    const sections=SCHEMAS[reportId]?.sections||[];
    let sektionNummer=0;
    for(const section of sections){
      const fields=section.fields||[];
      if(reportId==='letter_care_notice'&&fields.length===1&&fields[0]?.id==='letter_reference')continue;
      const externalFields=fields.filter(field=>field.type==='signatureExternal'&&externalSignatureEnabled(data,field));
      const placeField=externalFields.length?fields.find(field=>String(field.label||'').trim().toLocaleLowerCase('de-DE')==='ort'):null;
      const dateField=externalFields.length?fields.find(field=>String(field.label||'').trim().toLocaleLowerCase('de-DE')==='datum'):null;
      const foldedIds=new Set([placeField?.id,dateField?.id].filter(Boolean));
      const items=fields.filter(field=>field.type!=='signatureOwn'&&field.type!=='signatureExternal'&&!foldedIds.has(field.id)).map(field=>({
        field,
        value:phase3Value(data,field.id)
      })).filter(item=>!isEmpty(item.value));
      if(!items.length&&!externalFields.length)continue;
      sektionNummer+=1;
      sectionStart(section.title||'Angaben',sektionNummer);
      for(let index=0;index<items.length;index+=1){
        const item=items[index];
        if(istTabellenWert(item.value)){drawTable(item.field,item.value);continue}
        if(isWideField(item.field,item.value)){drawWide(item.field,item.value);continue}
        const next=items[index+1];
        if(next&&!istTabellenWert(next.value)&&!isWideField(next.field,next.value)){
          drawPair(item,next);index+=1;
        }else drawWide(item.field,item.value);
      }
      for(const external of externalFields){
        const place=printableValue(placeField?phase3Value(data,placeField.id):'');
        const date=printableValue(dateField?phase3Value(data,dateField.id):'');
        drawSignatureRow({
          placeDate:[place,date].filter(Boolean).join(', '),
          label:`${external.signer||'Unterzeichnende Person'} – Unterschrift`
        });
      }
      y-=5;
    }
    const options=getDocumentOptions(reportId);
    if(options.signatureId!=='none'){
      const image=options.ownSignature?await signatureImage(pdf,reportId,options):null;
      const signer=reportId==='care_application_zepp'
        ?`${OFFICE.name} – Unterschrift des Betreuers`
        :`${officeNameWithDegree()} – Unterschrift`;
      drawSignatureRow({placeDate:(window.__docPlaceDate?window.__docPlaceDate().text:'')||[officeLocation(),todayDE()].filter(Boolean).join(', '),signature:image,label:documentSignatureLabel(signer)});
    }
    for(let index=1;index<=options.foreignSignatures;index+=1){
      drawSignatureRow({label:`Unterschrift ${index}${options.foreignSignatures>1?` von ${options.foreignSignatures}`:''}`});
    }
    const pages=pdf.getPages();
    const fussTeile=[officeNameWithDegree(),(window.__briefkopfAdresse?window.__briefkopfAdresse():String(OFFICE?.address||'').trim()),OFFICE?.phone?'Tel. '+OFFICE.phone:'',String(OFFICE?.email||'').trim()].filter(Boolean);
    pages.forEach((current,index)=>{
      current.drawLine({start:{x:LEFT,y:36},end:{x:PAGE_WIDTH-RIGHT,y:36},thickness:.6,color:footLine});
      const seite=`Seite ${index+1} von ${pages.length}`;
      const seiteW=bold.widthOfTextAtSize(seite,6.8);
      let teile=fussTeile.slice();
      let fuss=safe(teile.join(' · '));
      while(teile.length>1&&regular.widthOfTextAtSize(fuss,6.8)>CONTENT_WIDTH-seiteW-14){
        teile.pop();fuss=safe(teile.join(' · '));
      }
      current.drawText(fuss,{x:LEFT,y:27,size:6.8,font:regular,color:labelInk});
      current.drawText(seite,{x:PAGE_WIDTH-RIGHT-seiteW,y:27,size:6.8,font:bold,color:labelInk});
    });
    return new Uint8Array(await pdf.save({useObjectStreams:false}));
  }
  window.createUnifiedDocumentPrintPdf=createUnifiedDocumentPrintPdf;

  const previousComponentBytes=window.phase3ComponentBytes||phase3ComponentBytes;
  const unifiedComponentBytes=async function(component,cfg){
    const reportId=component?.reportId;
    const isGeneratedForm=['current','archive'].includes(component?.type)&&reportId&&
      reportId!==FREE_DOCUMENT_ID&&!OFFICIAL_PDF_TEMPLATES[reportId]?.ready;
    if(isGeneratedForm&&component.formStyle!=='letterhead'){
      const data=component.type==='archive'?component.data:state.reports?.[reportId];
      return createUnifiedDocumentPrintPdf(reportId,data,component.label);
    }
    return previousComponentBytes(component,cfg);
  };
  window.phase3ComponentBytes=unifiedComponentBytes;
  try{phase3ComponentBytes=unifiedComponentBytes}catch(_error){}

  /* ═══ BRIEFKOPF-KARTE: ANFANG ═══
     Briefkopf-Editor, Paket P1 (06.09.2026): Datenmodell, Standardkarte, Ausgangspunkte,
     Baustein-Resolver, Formatierungs-Runs, Effektiv-Karte mit Cache und Persistenz.

     Grundsatz „Standard = heute“: Ohne gepflegte Karte liefert briefkopfEffektiv() die
     Standardkarte (Ausgangspunkt „Klassisch“), die exakt die heutigen Literale von
     unifiedLetterHead/unifiedLetterInfoBlock/phase3DrawLetterFooter abbildet (Größen,
     Farben, Bandhöhen). Die Zeichner (P3, Abschnitt BRIEFKOPF-ZEICHNER weiter unten) lesen
     diese Karte über briefkopfEffektiv(); dieser Abschnitt zeichnet selbst nichts.

     Speicherorte:
       online  Büro-Vorgabe office_json['briefkopf'] (Schreiben Admin/Bürostammdaten-Recht),
               persönliche Abweichung /api/user-prefs/briefkopf-eigen (je Konto);
       lokal   bueroLocal.briefkopf bzw. bueroLocal.briefkopfEigen (Whitelist in loadBueroLocal).
     Der Sperrschalter briefkopf.eigeneErlaubt (EIN_KATALOG) und das Kartenfeld eigeneErlaubt
     entscheiden gemeinsam, ob die persönliche Abweichung (Name, Titel, Funktionszeile) wirkt.

     Zeilen-Text = Freitext + Bausteine in GROSSBUCHSTABEN + Auszeichnung **fett**, *kursiv*,
     __unterstrichen__ - dieselbe Vorlagensprache wie Dateinamen und Betreff. */
  const BRIEFKOPF_BAUSTEINE=['BÜRO','INHABER','TITEL','ANREDE','BETREUER','ANSCHRIFT','STRASSE','PLZ ORT','LAND',
    'TELEFON','MOBIL','FAX','E-MAIL','WEB','BANK','IBAN','BIC','STEUERNR','UST-ID','AZ','GERICHT','IHR ZEICHEN',
    'ORT','DATUM','SEITE','SEITEN'];
  /* Längste Bausteine zuerst, damit „PLZ ORT“ vor „ORT“ und „IHR ZEICHEN“ vor allem anderen greift.
     EIN Durchlauf mit einer Alternation: ein eingesetzter Wert (etwa eine IBAN in Großbuchstaben)
     wird nie ein zweites Mal als Baustein gelesen. Wortgrenze = kein Großbuchstabe/keine Ziffer
     davor und dahinter, also bleibt „BETREUERIN“ Fließtext. Normalisierung begrenzt Größen auf
     6–16 pt (0,1-Schritte); Bandhöhen 0–40 pt, Folgeseite 0–30 pt. */
  const BRIEFKOPF_TOKENS=BRIEFKOPF_BAUSTEINE.slice().sort((a,b)=>b.length-a.length);
  /* Ein Baustein direkt vor einem Doppelpunkt ist eine Beschriftung („IBAN: IBAN“ → „IBAN: DE12 …“). */
  const BRIEFKOPF_TOKEN_RE=new RegExp('(^|[^A-ZÄÖÜ0-9])('+BRIEFKOPF_TOKENS.map(t=>t.replace(/[-\/\\^$*+?.()|[\]{}]/g,'\\$&')).join('|')+')(?![A-ZÄÖÜ0-9:])','g');
  const BRIEFKOPF_TRENNER_RE=/(\s\|\s|\s·\s|,\s)/;
  const BRIEFKOPF_FARBCODES=['ci','grau','schwarz','weiss'];
  const BRIEFKOPF_MAX_ZEILEN={kopfLinks:3,kopfRechts:6,absender:1,info:5,fuss:4};
  /* Vorschau-Karte des Editors (P2): solange gesetzt, liefert briefkopfEffektiv() GENAU diese Karte
     und der Resolver ergänzt den Kontext um die Musterdaten (rueckfall) - so zeichnen die
     datengetriebenen Zeichner den Musterbrief mit dem ungespeicherten Editorstand. */
  let briefkopfVorschau=null;   // {karte, kontext} oder null
  /* Musterdaten (erfunden, aus dem Mockup): Rückfall des Editors für leere Bürofelder und
     Datenquelle des Musterbriefs „Vorschau als PDF“ (P2). Im Druck werden sie NIE benutzt. */
  const BRIEFKOPF_MUSTER={
    'BÜRO':'Betreuungsbüro Mustermensch','INHABER':'Max Mustermensch','TITEL':'B.A. Soziale Arbeit','ANREDE':'Herr',
    'BETREUER':'Sabine Kraft','ANSCHRIFT':'Musterstraße 1, 12345 Musterstadt','STRASSE':'Musterstraße 1','PLZ ORT':'12345 Musterstadt','LAND':'Deutschland',
    'TELEFON':'01234/567890','MOBIL':'0171/9810190','FAX':'01234/567891','E-MAIL':'post@betreuungsbuero-mustermensch.de','WEB':'www.betreuungsbuero-mustermensch.de',
    'BANK':'Sparkasse Musterstadt','IBAN':'DE12 3456 7890 1234 5678 90','BIC':'MUSTDE12XXX','STEUERNR':'12/345/67890','UST-ID':'DE123456789',
    'AZ':'12 XVII 305/21','GERICHT':'Amtsgericht Musterstadt','IHR ZEICHEN':'7 XVII 214/19','ORT':'Musterstadt','DATUM':'05.09.2026','SEITE':'2','SEITEN':'3'
  };

  /* ── Standardkarte = heutige Literale ──
     Kopf links: Name 11.5 pt fett CI (y=800), Funktionszeile 8.5 pt grau (y=788).
     Kopf rechts: Kontaktblock 7.3 pt grau rechtsbündig (ab y=802, Abstand 10.5).
     Band: 22 pt hoch (x=78 y=743 w=439), Büroname 11.5 pt weiß rechtsbündig (y=750).
     Absenderzeile: 7.6 pt (y=724, x=80) mit Linie (y=721).
     Infoblock: „Ihr Zeichen“ 9.3 pt, Ort/Datum 10 pt fett (ab y=578/565, Abstand 13).
     Fußzeile: vier Zeilen 7.2 pt CI (y=58/45/32/19). Folgeseite: Band 13 pt, Text 7.5 pt.
     Farben: CI rgb(31,78,120) = #1f4e78, Grau rgb(89,99,107) = #59636b. */
  function briefkopfKlassisch(){return {
    version:1,ausgangspunkt:'klassisch',eigeneErlaubt:true,landAnzeigen:false,
    signatur:{an:true,text:'BETREUER'},
    farbe:'#1f4e78',grau:'#59636b',
    kopfLinks:{an:true,zeilen:[{t:'**BETREUER**',size:11.5,color:'ci',an:true},{t:'Rechtliche Betreuungen',size:8.5,color:'grau',an:true}]},
    kopfRechts:{an:true,align:'right',zeilen:[{t:'ANSCHRIFT',size:7.3,color:'grau',an:true},{t:'Tel. TELEFON',size:7.3,color:'grau',an:true},{t:'E-MAIL',size:7.3,color:'grau',an:true}]},
    band:{an:true,stil:'band',hoehe:22,text:'BÜRO',textSize:11.5,textFarbe:'weiss',align:'right'},
    absender:{an:true,zeilen:[{t:'BÜRO, ANSCHRIFT',size:7.6,color:'schwarz',an:true}],linie:true},
    anschrift:{an:true},
    info:{an:true,zeilen:[{t:'Ihr Zeichen: IHR ZEICHEN',size:9.3,color:'schwarz',an:true},{t:'Unser Zeichen: AZ',size:9.3,color:'schwarz',an:false},{t:'Bearbeitung: BETREUER',size:9.3,color:'schwarz',an:false},{t:'Durchwahl: TELEFON',size:9.3,color:'schwarz',an:false},{t:'**ORT, DATUM**',size:10,color:'schwarz',an:true}]},
    falz:{an:false,loch:false},
    /* Zeile 1 „INHABER (TITEL)“ = officeNameWithDegree(): Name mit Grad in Klammern; leere
       Klammern fallen bei der Auflösung weg. Ohne Fett: heute zeichnet die Fußzeile alle vier
       Zeilen in der Regular-Schrift (P3, Standard = heute; das Mockup zeigte Zeile 1 fett). */
    fuss:{an:true,konto:0,zeilen:[{t:'INHABER (TITEL)',size:7.2,color:'ci',an:true},{t:'ANSCHRIFT | TELEFON | E-MAIL',size:7.2,color:'ci',an:true},{t:'BANK | IBAN: IBAN | BIC: BIC',size:7.2,color:'ci',an:true},{t:'USt.-Nr.: STEUERNR',size:7.2,color:'ci',an:true}]},
    folge:{an:true,stil:'band',hoehe:13,text:'BÜRO',textSize:7.5,seitenzahl:true,seitenText:'Seite SEITE von SEITEN'}
  }}
  function briefkopfLinie(){
    const p=briefkopfKlassisch();p.ausgangspunkt='linie';
    p.band={an:true,stil:'linie',hoehe:1.2,text:'',textSize:11.5,textFarbe:'ci',align:'right'};
    p.kopfRechts.zeilen=[{t:'ANSCHRIFT',size:7.3,color:'grau',an:true},{t:'Tel. TELEFON · Fax FAX',size:7.3,color:'grau',an:true},{t:'E-MAIL',size:7.3,color:'grau',an:true},{t:'WEB',size:7.3,color:'grau',an:true}];
    p.kopfLinks.zeilen=[{t:'**BÜRO**',size:12,color:'ci',an:true},{t:'BETREUER · Rechtliche Betreuungen',size:8.5,color:'grau',an:true}];
    p.folge={an:true,stil:'linie',hoehe:1,text:'BÜRO',textSize:7.5,seitenzahl:true,seitenText:'Seite SEITE von SEITEN'};
    return p;
  }
  function briefkopfSchlicht(){
    const p=briefkopfKlassisch();p.ausgangspunkt='schlicht';
    p.band={an:false,stil:'keins',hoehe:0,text:'',textSize:11.5,textFarbe:'ci',align:'right'};
    p.kopfLinks.zeilen=[{t:'**BÜRO**',size:11,color:'schwarz',an:true},{t:'BETREUER',size:9,color:'grau',an:true}];
    p.kopfRechts.zeilen=[{t:'ANSCHRIFT',size:7.3,color:'grau',an:true},{t:'TELEFON · E-MAIL',size:7.3,color:'grau',an:true}];
    p.fuss.zeilen=[{t:'BÜRO · ANSCHRIFT · TELEFON · E-MAIL',size:7.2,color:'grau',an:true},{t:'BANK · IBAN: IBAN · BIC: BIC · USt.-Nr.: STEUERNR',size:7.2,color:'grau',an:true}];
    p.falz={an:true,loch:true};
    p.folge={an:true,stil:'keins',hoehe:0,text:'',textSize:7.5,seitenzahl:true,seitenText:'SEITE / SEITEN'};
    return p;
  }
  const BRIEFKOPF_AUSGANGSPUNKTE={klassisch:briefkopfKlassisch,linie:briefkopfLinie,schlicht:briefkopfSchlicht};

  /* ── Normalisierung: jede Karte (auch eine fremde oder alte) wird auf das Schema gezogen,
     fehlende Teile kommen aus der Standardkarte, Werte werden auf den erlaubten Bereich
     begrenzt (Größen 6–16 pt in 0,5-Schritten, Farbcodes, Hex-Farben). Auch FEHLENDE Texte
     (band.text, folge.text, folge.seitenText) kommen aus der Standardkarte - sonst zeichnete die
     Effektiv-Karte ohne Vorgabe ein leeres Band (P3-Fund 06.09.); ein bewusst leerer Text ('')
     bleibt leer. ── */
  function bkHex(v,std){const s=String(v==null?'':v).trim();return /^#[0-9a-fA-F]{6}$/.test(s)?s.toLowerCase():std}
  /* Begrenzen, nicht rastern: die heutigen Literale (7.3/7.6/9.3/7.2 pt) liegen zwischen den
     0,5-Schritten des Editors; die Schritte gelten für die ±-Knöpfe (P2), nicht fürs Speichern. */
  function bkGroesse(v,std,min,max){const n=Number(v);if(!Number.isFinite(n))return std;return Math.min(max==null?16:max,Math.max(min==null?6:min,Math.round(n*10)/10))}
  function bkFarbcode(v,std){return BRIEFKOPF_FARBCODES.indexOf(v)>=0?v:std}
  function bkWahl(v,liste,std){return liste.indexOf(v)>=0?v:std}
  /* Steuerzeichen (auch U+000B, das die Excel-Mappe sprengt) haben in Kopfzeilen nichts verloren. */
  function bkText(v,max){return String(v==null?'':v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,max||300)}
  function bkZeile(z,std){
    if(!z||typeof z!=='object')return null;
    return {t:bkText(z.t),size:bkGroesse(z.size,std.size),color:bkFarbcode(z.color,std.color),an:z.an!==false};
  }
  function bkZeilen(liste,stdListe,max){
    if(!Array.isArray(liste))return stdListe.map(z=>Object.assign({},z));
    const std=stdListe[0]||{size:9,color:'schwarz'};
    return liste.slice(0,max).map(z=>bkZeile(z,std)).filter(Boolean);
  }
  function briefkopfNormalisieren(roh){
    const std=briefkopfKlassisch();
    const r=(roh&&typeof roh==='object'&&!Array.isArray(roh))?roh:{};
    const o=k=>(r[k]&&typeof r[k]==='object')?r[k]:{};
    const kl=o('kopfLinks'),kr=o('kopfRechts'),b=o('band'),ab=o('absender'),inf=o('info'),fz=o('falz'),fu=o('fuss'),fo=o('folge');
    return {
      version:1,
      ausgangspunkt:bkWahl(r.ausgangspunkt,['klassisch','linie','schlicht','eigen'],'klassisch'),
      eigeneErlaubt:r.eigeneErlaubt!==false,
      landAnzeigen:r.landAnzeigen===true,
      signatur:{an:o('signatur').an!==false,text:o('signatur').text===undefined?std.signatur.text:bkText(o('signatur').text,240).replace(/[\r\n]+/g,' ')},
      farbe:bkHex(r.farbe,std.farbe),
      grau:bkHex(r.grau,std.grau),
      kopfLinks:{an:kl.an!==false,zeilen:bkZeilen(kl.zeilen,std.kopfLinks.zeilen,BRIEFKOPF_MAX_ZEILEN.kopfLinks)},
      kopfRechts:{an:kr.an!==false,align:bkWahl(kr.align,['left','center','right'],'right'),zeilen:bkZeilen(kr.zeilen,std.kopfRechts.zeilen,BRIEFKOPF_MAX_ZEILEN.kopfRechts)},
      band:{an:b.an!==false&&b.stil!=='keins',stil:bkWahl(b.stil,['band','linie','keins'],std.band.stil),
        hoehe:bkGroesse(b.hoehe,std.band.hoehe,0,40),text:b.text===undefined?std.band.text:bkText(b.text,120),textSize:bkGroesse(b.textSize,std.band.textSize),
        textFarbe:bkWahl(b.textFarbe,['weiss','ci'],'weiss'),align:bkWahl(b.align,['left','right'],'right')},
      absender:{an:ab.an!==false,zeilen:bkZeilen(ab.zeilen,std.absender.zeilen,BRIEFKOPF_MAX_ZEILEN.absender),linie:ab.linie!==false},
      anschrift:{an:true},
      info:{an:inf.an!==false,zeilen:bkZeilen(inf.zeilen,std.info.zeilen,BRIEFKOPF_MAX_ZEILEN.info)},
      falz:{an:!!fz.an,loch:!!fz.loch},
      fuss:{an:fu.an!==false,konto:Math.max(0,Math.min(50,Number(fu.konto)||0)|0),zeilen:bkZeilen(fu.zeilen,std.fuss.zeilen,BRIEFKOPF_MAX_ZEILEN.fuss)},
      folge:{an:fo.an!==false,stil:bkWahl(fo.stil,['band','linie','keins'],std.folge.stil),hoehe:bkGroesse(fo.hoehe,std.folge.hoehe,0,30),
        text:fo.text===undefined?std.folge.text:bkText(fo.text,120),textSize:bkGroesse(fo.textSize,std.folge.textSize),seitenzahl:fo.seitenzahl!==false,
        seitenText:fo.seitenText===undefined?std.folge.seitenText:bkText(fo.seitenText,120)}
    };
  }
  /* Ist eine gespeicherte Karte inhaltlich die Standardkarte? (Status „Standard-Briefkopf gilt“) */
  function briefkopfIstStandard(karte){
    try{
      const a=briefkopfNormalisieren(karte),b=briefkopfKlassisch();
      a.ausgangspunkt=b.ausgangspunkt;a.eigeneErlaubt=b.eigeneErlaubt;
      return JSON.stringify(a)===JSON.stringify(b);
    }catch(_e){return false}
  }

  /* ── Datenquellen ── */
  function bkProfil(){
    try{
      if(window.officeProfile&&typeof window.officeProfile==='object')return window.officeProfile;
      if(window.bueroLocal&&window.bueroLocal.officeProfile&&typeof window.bueroLocal.officeProfile==='object')return window.bueroLocal.officeProfile;
    }catch(_e){}
    return {};
  }
  function bkOffice(){try{return (typeof OFFICE!=='undefined'&&OFFICE)?OFFICE:{}}catch(_e){return {}}}
  function bkTrim(v){return String(v==null?'':v).trim()}
  let briefkopfBanken=[];   // online: Bankkonten des Büros (Kontowahl fuss.konto), lokal aus bueroLocal
  function briefkopfBankenListe(){
    try{if(window.isBueroLocalMode&&window.isBueroLocalMode())return (window.bueroLocal&&window.bueroLocal.officeBankAccounts)||[];}catch(_e){}
    return briefkopfBanken||[];
  }
  function bkKonto(kontext){
    const karte=(kontext&&kontext.karte)||briefkopfEffektiv();
    const idx=Math.max(0,Number(karte&&karte.fuss&&karte.fuss.konto)||0);
    const liste=briefkopfBankenListe();
    const k=liste[idx]||liste[0]||null;
    const off=bkOffice();
    if(k)return {bank:bkTrim(k.bankName),iban:bkTrim(k.iban),bic:bkTrim(k.bic)};
    return {bank:bkTrim(off.bank),iban:bkTrim(off.iban),bic:bkTrim(off.bic)};
  }
  function bkFall(kontext){
    if(kontext&&kontext.fall&&typeof kontext.fall==='object')return kontext.fall;
    try{if(typeof state!=='undefined'&&state&&state.caseData)return state.caseData}catch(_e){}
    return null;
  }
  function bkOrtDatum(kontext){
    const k=kontext||{};
    if(k.ort!=null||k.datum!=null)return {ort:bkTrim(k.ort),datum:bkTrim(k.datum)};
    try{
      if(typeof window.__docPlaceDate==='function'){const pd=window.__docPlaceDate(k.reportId);return {ort:bkTrim(pd&&pd.place),datum:bkTrim(pd&&pd.dateDE)}}
    }catch(_e){}
    let datum='';
    try{datum=(typeof todayDE==='function')?todayDE():''}catch(_e){}
    if(!datum){const d=new Date();const p=n=>String(n).padStart(2,'0');datum=p(d.getDate())+'.'+p(d.getMonth()+1)+'.'+d.getFullYear();}
    return {ort:bkTrim(bkOffice().city),datum};
  }
  function bkPlzOrt(profil,off){
    const s=[bkTrim(profil.postalCode),bkTrim(profil.city)].filter(Boolean).join(' ');
    if(s)return s;
    const m=String(off.address||'').match(/(\d{5}\s+[^,]+)\s*$/);
    return m?m[1].trim():'';
  }
  function briefkopfAdresse(kontext){
    const k=kontext||{},profil=bkProfil(),off=bkOffice();
    const land=bkTrim(profil.country);
    let adresse=bkTrim(profil.formattedAddress)||bkTrim(off.address)||[bkTrim(profil.street),bkPlzOrt(profil,off)].filter(Boolean).join(', ');
    // Remove only the separately stored country at the end; never guess from a city/name.
    if(land){
      const teile=adresse.split(/\s*[,\n]\s*/);
      if(teile.length>1&&teile[teile.length-1].toLocaleLowerCase('de')===land.toLocaleLowerCase('de'))teile.pop();
      adresse=teile.filter(Boolean).join(', ');
      if((k.karte||briefkopfEffektiv()).landAnzeigen)adresse=[adresse,land].filter(Boolean).join(', ');
    }
    return adresse;
  }
  function briefkopfSignaturText(kontext){
    const k=kontext||{},karte=k.karte||briefkopfEffektiv();
    const signatur=karte.signatur||{an:true,text:'BETREUER'};
    if(signatur.an===false)return '';
    return briefkopfKlartext(signatur.text,Object.assign({},k,{karte}));
  }
  function bkBetreuer(kontext){
    const k=kontext||{};
    const eigen=k.eigen!==undefined?k.eigen:(briefkopfEffektiv().eigen||null);
    if(eigen&&bkTrim(eigen.name))return bkTrim(eigen.name);
    if(k.betreuer!=null)return bkTrim(k.betreuer);
    /* Nacharbeit 06.09.2026 (Befunde 1/3): im fremden Fall steht der Name der Betreuer:in aus dem Befund
       (Fallfeld/Register/Cache, bkEigenBefund) - der Unterschriftenspeicher liefert lokal, im Demo und im
       Außendienst immer die angemeldete Person und online bei kaltem Cache den Büronamen; so sagen
       Statuszeile („ruht, Betreuung: …“) und Druck in allen Betriebsarten dasselbe. */
    try{const b=bkEigenBefund(k);if(b.grund==='fremder-fall'&&bkTrim(b.betreuer))return bkTrim(b.betreuer);}catch(_e){}
    try{if(typeof unifiedCaregiverName==='function')return bkTrim(unifiedCaregiverName())}catch(_e){}
    try{return bkTrim(typeof officeNameWithDegree==='function'?officeNameWithDegree():bkOffice().name)}catch(_e){return ''}
  }
  /* EIN Resolver für alle Bausteine. kontext (optional):
       reportId, fremdesZeichen, ort, datum, seite, seiten, betreuer, fall {care:{fileNumber,courtName}},
       eigen {name,titel,funktion} (persönliche Abweichung - wirkt hier nur über BETREUER auf den Namen;
         undefined = aus der Effektiv-Karte; dort gilt sie nur im eigenen Fall, bkEigenGiltFuer),
       karte (für die Kontowahl), rueckfall {BAUSTEIN:Wert} (Musterdaten des Editors für leere Felder). */
  function bkVorschauKontext(kontext){
    const k=Object.assign({},kontext||{});
    const m=(briefkopfVorschau&&briefkopfVorschau.kontext)||{};
    Object.keys(m).forEach(key=>{if(key==='rueckfall')return;if(k[key]==null||k[key]==='')k[key]=m[key];});
    k.rueckfall=Object.assign({},m.rueckfall||{},(k.rueckfall&&typeof k.rueckfall==='object')?k.rueckfall:{});
    if(k.karte==null)k.karte=briefkopfVorschau.karte;
    return k;
  }
  function briefkopfWert(token,kontext){
    const k=briefkopfVorschau?bkVorschauKontext(kontext):(kontext||{});
    const tok=String(token||'').toUpperCase();
    const profil=bkProfil(),off=bkOffice();
    let wert='';
    switch(tok){
      case 'BÜRO':{
        /* Standard = heute (Vertrag 8): ohne gepflegte Karte steht in Band, Absenderzeile und Folgeseite wie
           bisher OFFICE.name (online = Ansprechpartner:in aus applyOfficeBranding). Erst eine gepflegte Karte,
           die Editor-Seite ab der ersten Änderung und die PDF-Vorschau lösen BÜRO wie im Mockup als Firmenname
           auf (sonst Vor-/Nachname). Übergebene Karte ohne Flag = gepflegt (WYSIWYG, wie bkKarteAus). */
        const kk=(k.karte&&typeof k.karte==='object')?k.karte:briefkopfEffektiv();
        const gepflegt=kk.gepflegt!==undefined?!!kk.gepflegt:true;
        wert=(gepflegt?(bkTrim(profil.companyName)||bkTrim(off.name)):(bkTrim(off.name)||bkTrim(profil.companyName)))||'Betreuungsbüro';break;}
      case 'INHABER':wert=bkTrim(profil.contactName)||[bkTrim(profil.firstName),bkTrim(profil.lastName)].filter(Boolean).join(' ')||bkTrim(off.name);break;
      case 'TITEL':wert=bkTrim(profil.academicDegree)||bkTrim(off.degree);break;   /* Grad des Büros (INHABER (TITEL) in Fußzeile/Infoblock); der Titel der Person steht literal im linken Kopf, siehe briefkopfEigenAnwenden */
      case 'ANREDE':wert=bkTrim(profil.salutation);break;
      case 'BETREUER':wert=bkBetreuer(k);break;
      case 'ANSCHRIFT':wert=briefkopfAdresse(k);break;
      case 'STRASSE':wert=bkTrim(profil.street)||bkTrim(String(off.address||'').split(',')[0]);break;
      case 'PLZ ORT':wert=bkPlzOrt(profil,off);break;
      case 'LAND':if(!((k.karte||briefkopfEffektiv()).landAnzeigen))return '';wert=bkTrim(profil.country);break;
      case 'TELEFON':wert=bkTrim(profil.phone)||bkTrim(off.phone);break;
      case 'MOBIL':wert=bkTrim(profil.mobile);break;
      case 'FAX':wert=bkTrim(profil.fax);break;
      case 'E-MAIL':wert=bkTrim(profil.email)||bkTrim(off.email);break;
      case 'WEB':wert=bkTrim(profil.website);break;
      case 'BANK':wert=bkKonto(k).bank;break;
      case 'IBAN':wert=bkKonto(k).iban;break;
      case 'BIC':wert=bkKonto(k).bic;break;
      case 'STEUERNR':wert=bkTrim(profil.taxNumber)||bkTrim(off.tax);break;
      case 'UST-ID':wert=bkTrim(profil.vatId);break;
      case 'AZ':{const f=bkFall(k);wert=bkTrim(f&&f.care&&f.care.fileNumber);break;}
      case 'GERICHT':{const f=bkFall(k);wert=bkTrim(f&&f.care&&f.care.courtName);break;}
      case 'IHR ZEICHEN':wert=bkTrim(k.fremdesZeichen);break;
      case 'ORT':wert=bkOrtDatum(k).ort;break;
      case 'DATUM':wert=bkOrtDatum(k).datum;break;
      case 'SEITE':wert=k.seite==null?'':bkTrim(k.seite);break;
      case 'SEITEN':wert=k.seiten==null?'':bkTrim(k.seiten);break;
      default:return null;   // kein Baustein
    }
    if(!wert&&k.rueckfall&&typeof k.rueckfall==='object'&&k.rueckfall[tok]!=null)wert=bkTrim(k.rueckfall[tok]);
    return wert;
  }

  /* ── Zeilenauflösung mit Wegfall ──
     Trenner „ | “, „ · “, „, “ teilen die Zeile in Abschnitte. Ein Abschnitt, dessen Bausteine
     ALLE leer sind, fällt samt Beiwörtern weg („IBAN: IBAN“ verschwindet ohne IBAN). Führende/
     abschließende Auszeichnung eines weggefallenen Abschnitts wandert zum Nachbarn, damit
     „**ORT, DATUM**“ ohne Ort als „**DATUM**“ übrig bleibt. Leere Klammern „()“ verschwinden.
     Eine Zeile ohne verbleibenden Inhalt liefert ''. */
  function bkAbschnittAufloesen(seg,kontext){
    let hatte=false,voll=false;
    const out=seg.replace(BRIEFKOPF_TOKEN_RE,(m,vor,tok)=>{
      hatte=true;
      const w=briefkopfWert(tok,kontext);
      if(w)voll=true;
      /* kontext.marke (Editor): eingesetzte Werte mit \u0001…\u0002 einfassen - daraus werden die Marken. */
      /* Eingesetzte Werte sind nie Auszeichnung: * und _ (E-Mail, Namen) werden zur Laufzeit maskiert
         (\u0003/\u0004) und erst in briefkopfRuns zurückverwandelt. */
      const wm=String(w==null?'':w).replace(/\*/g,'\u0003').replace(/_/g,'\u0004');
      return vor+(w?((kontext&&kontext.marke)?'\u0001'+wm+'\u0002':wm):'');
    });
    return {text:out,leer:hatte&&!voll};
  }
  function bkSaeubern(s){
    return String(s||'').replace(/\(\s*\)/g,'').replace(/\[\s*\]/g,'').replace(/[ \t]+/g,' ').replace(/\s+([,;:])/g,'$1').trim();
  }
  function briefkopfZeile(text,kontext){
    const roh=String(text==null?'':text);
    if(!roh.trim())return '';
    const teile=roh.split(BRIEFKOPF_TRENNER_RE);   // [seg, sep, seg, sep, ...]
    const segmente=[],trenner=[];
    for(let i=0;i<teile.length;i++){if(i%2===0)segmente.push(teile[i]);else trenner.push(teile[i]);}
    const behalten=[];   // {text, sepDavor}
    let vorlauf='';      // Auszeichnung eines weggefallenen Abschnitts, die dem nächsten gehört
    segmente.forEach((seg,i)=>{
      const r=bkAbschnittAufloesen(seg,kontext);
      if(r.leer){
        const lead=(seg.match(/^\s*([*_]+)/)||[])[1]||'';
        const tail=(seg.match(/([*_]+)\s*$/)||[])[1]||'';
        if(lead)vorlauf+=lead;
        if(tail){if(behalten.length)behalten[behalten.length-1].text+=tail;else vorlauf+=tail;}
        return;
      }
      behalten.push({text:vorlauf+r.text,sepDavor:i>0?trenner[i-1]:''});
      vorlauf='';
    });
    if(vorlauf&&behalten.length)behalten[behalten.length-1].text+=vorlauf;
    let out='';
    behalten.forEach((b,i)=>{out+=(i>0?(b.sepDavor||' '):'')+b.text;});
    out=bkSaeubern(out);
    /* Nur noch Auszeichnungszeichen übrig (z. B. „****“)? Dann ist die Zeile leer. */
    if(!out.replace(/[*_\s]/g,''))return '';
    return out;
  }

  /* ── Formatierungs-Runs: Zustandsautomat statt Regex (Behebung 06.09., Sichtprobe), damit auch
     ***fett kursiv***, __***alles***__ und *kursiv mit **fett** darin* stimmen. Eine Marke (**, __, *)
     schaltet ihren Zustand um; eine öffnende Marke ohne Gegenstück später in der Zeile bleibt Text
     („5 * 3“, „Tel. **0151“). Eingesetzte Werte sind maskiert (\u0003/\u0004) und werden hier
     zurückverwandelt. Run = {text,bold,italic,underline}. ── */
  function briefkopfRuns(text,basis){
    const b=basis||{};
    const st={bold:!!b.bold,italic:!!b.italic,underline:!!b.underline};
    const s=String(text==null?'':text);
    const runs=[];let buf='';
    const flush=()=>{if(buf)runs.push({text:buf.replace(/\u0003/g,'*').replace(/\u0004/g,'_'),bold:st.bold,italic:st.italic,underline:st.underline});buf='';};
    const schliesstSpaeter=(z,ab)=>{
      let j=s.indexOf(z,ab);
      if(z==='*'){while(j>=0&&s.startsWith('**',j))j=s.indexOf('*',j+2);}   /* „**“ ist keine Kursiv-Marke */
      return j>=0;
    };
    for(let i=0;i<s.length;){
      let m=null;
      if(s.startsWith('**',i))m={k:'bold',z:'**'};
      else if(s.startsWith('__',i))m={k:'underline',z:'__'};
      else if(s[i]==='*')m={k:'italic',z:'*'};
      if(m){
        const offen=st[m.k];
        if(offen||schliesstSpaeter(m.z,i+m.z.length)){flush();st[m.k]=!offen;}
        else buf+=m.z;
        i+=m.z.length;continue;
      }
      buf+=s[i];i++;
    }
    flush();
    return runs.filter(r=>r.text);
  }
  function briefkopfKlartext(text,kontext){return briefkopfRuns(kontext===undefined?text:briefkopfZeile(text,kontext)).map(r=>r.text).join('').replace(/\s+/g,' ').trim()}
  function briefkopfZeileRuns(text,kontext){return briefkopfRuns(briefkopfZeile(text,kontext))}
  /* Zeilenliste eines Bausteins → [{text,runs,size,color,klartext}] ohne ausgeblendete und leere Zeilen. */
  function briefkopfZeilen(zeilen,kontext){
    const out=[];
    (Array.isArray(zeilen)?zeilen:[]).forEach(z=>{
      if(!z||z.an===false)return;
      const text=briefkopfZeile(z.t,kontext);
      if(!text)return;
      const runs=briefkopfRuns(text);
      out.push({text,runs,size:bkGroesse(z.size,9),color:bkFarbcode(z.color,'schwarz'),klartext:runs.map(r=>r.text).join('')});
    });
    return out;
  }

  /* ── Farben ── */
  function briefkopfFarbe(karte,code){
    const k=karte||briefkopfEffektiv();
    if(code==='ci')return k.farbe;
    if(code==='grau')return k.grau;
    if(code==='weiss')return '#ffffff';
    return '#1f2933';
  }
  function briefkopfRgb(hex){
    const m=/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex||'').trim());
    if(!m)return {r:0,g:0,b:0};
    return {r:parseInt(m[1],16)/255,g:parseInt(m[2],16)/255,b:parseInt(m[3],16)/255};
  }

  /* ── Persönliche Abweichung: nur Name, Titel, Funktionszeile (Nutzerentscheidung 06.09.). ── */
  function briefkopfEigenBereinigt(o){
    if(!o||typeof o!=='object')return null;
    const e={version:1,name:bkText(o.name,120).trim(),titel:bkText(o.titel,120).trim(),funktion:bkText(o.funktion,160).trim()};
    return (e.name||e.titel||e.funktion)?e:null;
  }
  /* Abweichung auf eine normalisierte Karte anwenden - EINE Stelle für die Effektiv-Karte der
     Zeichner und die Vorschau „Meine Anpassung“ im Editor (P4). name wirkt über den Baustein
     BETREUER des Resolvers (kontext.eigen bzw. karte.eigen); titel wird LITERAL in den linken Kopf
     gesetzt (Fußzeile/Infoblock behalten mit INHABER (TITEL) den Grad des Büros); die Funktionszeile
     ersetzt die erste Zeile des linken Kopfs ohne Namensbaustein (Klassisch: Zeile 2
     „Rechtliche Betreuungen“) - gibt es keine, kommt sie als weitere Zeile (8,5 pt, Grau) dazu,
     solange das Zeilenmaximum (3) es zulässt. Steht TITEL nirgends im linken Kopf, wird er hinter
     den ersten BETREUER gestellt. */
  const BK_NAMEN_RE=/(^|[^A-ZÄÖÜ0-9])(BETREUER|BÜRO|INHABER)(?![A-ZÄÖÜ0-9])/;
  const BK_TITEL_RE=/(^|[^A-ZÄÖÜ0-9])TITEL(?![A-ZÄÖÜ0-9])/;
  const BK_BETREUER_RE=/(^|[^A-ZÄÖÜ0-9])BETREUER(?![A-ZÄÖÜ0-9])/;
  function briefkopfEigenAnwenden(karte,eigen){
    const e=briefkopfEigenBereinigt(eigen);
    karte.eigen=e;
    if(!e)return karte;
    const kl=karte.kopfLinks||(karte.kopfLinks={an:true,zeilen:[]});
    const zl=Array.isArray(kl.zeilen)?kl.zeilen:(kl.zeilen=[]);
    if(e.funktion){
      /* Zeile 1 kommt nur in Frage, wenn KEINE Zeile einen Namensbaustein trägt - sonst bleibt sie der Name. */
      const hatNamen=zl.some(w=>BK_NAMEN_RE.test(String((w&&w.t)||'')));
      const ziel=zl.find((z,i)=>z&&z.an!==false&&!BK_NAMEN_RE.test(String(z.t||''))&&(i>0||!hatNamen));
      if(ziel)ziel.t=e.funktion;
      else if(zl.length<BRIEFKOPF_MAX_ZEILEN.kopfLinks)zl.push({t:e.funktion,size:8.5,color:'grau',an:true});
      /* sonst: alle drei Zeilen tragen Namensbausteine - die Funktionszeile findet keinen Platz, das Zeilenmaximum bleibt. */
    }
    if(e.titel){
      if(!zl.some(z=>BK_TITEL_RE.test(String((z&&z.t)||'')))){
        const mitName=zl.find(z=>z&&BK_BETREUER_RE.test(String(z.t||'')));
        if(mitName)mitName.t=String(mitName.t).replace(BK_BETREUER_RE,'$1BETREUER, TITEL');
      }
      /* Titel der Person NUR im linken Kopf: literal einsetzen (maskiert wie eingesetzte Werte, damit * und _
         keine Auszeichnung werden), damit INHABER (TITEL) in Fußzeile und Infoblock den Grad des Büros behält. */
      const lit=e.titel.replace(/\*/g,'\u0003').replace(/_/g,'\u0004').replace(/\$/g,'$$$$');
      zl.forEach(z=>{if(z&&z.t)z.t=String(z.t).replace(new RegExp(BK_TITEL_RE.source,'g'),'$1'+lit);});
    }
    return karte;
  }

  /* ── Zustand, Effektiv-Karte, Cache ── */
  let briefkopfBuero=null;        // gespeicherte Büro-Vorgabe (null = Standard gilt)
  let briefkopfEigen=null;        // persönliche Abweichung dieser Person (null = keine)
  let briefkopfBasisCache=null;   // normalisierte Büro-Vorgabe bzw. Standardkarte
  let briefkopfEffektivCache=null,briefkopfEffektivSchluessel='';
  function briefkopfInvalidieren(){briefkopfBasisCache=null;briefkopfEffektivCache=null;briefkopfEffektivSchluessel='';}
  function briefkopfEigenErlaubt(){
    const basis=briefkopfBasisCache||(briefkopfBasisCache=briefkopfNormalisieren(briefkopfBuero));
    if(basis.eigeneErlaubt===false)return false;
    try{if(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('briefkopf.eigeneErlaubt'))return false;}catch(_e){}
    return true;
  }
  /* ── Fallbezug der Abweichung (Nacharbeit 06.09.2026 P2, Fund 12) ──
     Die persönliche Anpassung (Name → BETREUER, Titel, Funktionszeile) gilt auf Bürodokumenten ohne
     Fallbezug und in Fällen, die die angemeldete Person als rechtliche Betreuer:in führt. Führt eine
     andere Person den Fall, steht deren Name (Unterschriftenspeicher bzw. Fallfeld); Titel und
     Funktionszeile folgen dann der Bürovorgabe. FAIL-OPEN: nur ein POSITIVER Fremdbeleg sperrt -
     unbekannte Identität (Datei-Betrieb ohne Server, Außendienst ohne Ersteller) oder ein fehlender
     Fallbeleg lassen die Anpassung gelten.
     Belege für die Betreuer:in des Falls, in dieser Reihenfolge (Nacharbeit 06.09.2026, Befund 5):
     (1) Fallfeld rechtlicherBetreuerUserId (ausdrückliche Nutzer-ID, Serverwahrheit höchster Priorität),
     (2) Fallfeld rechtlicherBetreuer über das Register __qmPersons (Personen-ID → userId/Name; ein
         Namensschlüssel, der genau eine Registerperson trifft, ebenso),
     (3) online der Betreuer-Cache des Unterschriftenspeichers (nur bei caseId === __activeServerCaseId),
     (4) ein Namensschlüssel (lokal/Altbestand) als Name. Das Fallfeld ist die frischere Wahrheit - es
     ändert sich im offenen Fall, der Cache wird nur beim Öffnen gewärmt; der Cache deckt allein den Fall
     ab, dass das Fallfeld leer oder (kaltes Register) nicht auflösbar ist. Der LOKALE
     Unterschriftenspeicher liefert immer die angemeldete Person und zählt deshalb NIE als Beleg.
     Vergleich bevorzugt die Nutzer-ID (__currentUser.id gegen caregiver.userId bzw. person.userId),
     sonst normalisierter Namensabgleich (v159Norm; Vor-/Nachname, sonst Anzeigename). Im Außendienst
     (Befund 2) zählen NUR erstellerUserId und Vor-/Nachname des Erstellers aus __adKopf - der freie
     Anzeigename sperrt nie. Person ohne Nutzerkonto → Namensvergleich (der Server fällt dort
     auf owner_user_id zurück - bewusst hingenommene, kleine Divergenz).
     Rein synchron, kein fetch: höchstens EIN Hintergrund-Refresh des Personen-Registers bei kaltem
     Cache, danach Invalidierung. Rückgabe {gilt, grund, betreuer}; grund ∈ 'ohne-fall' |
     'identitaet-unbekannt' | 'eigener-fall' | 'fremder-fall' | 'kein-beleg'. */
  const BK_UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  function bkNorm(v){
    try{if(typeof v159Norm==='function')return v159Norm(v);}catch(_e){}
    return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();
  }
  function bkEigenBefund(kontext){
    const w=(typeof window!=='undefined'&&window)||{};
    const explizit=!!(kontext&&kontext.fall&&typeof kontext.fall==='object');
    const fall=bkFall(kontext);
    /* bkFall liefert state.caseData auch ohne geladenen Fall (state.ui.caseLoaded=false) - dann zählt
       ein Restwert im Fallfeld nicht; ein ausdrücklich übergebener kontext.fall zählt immer. */
    let geladen=true;
    try{if(!explizit&&typeof state!=='undefined'&&state&&state.ui&&state.ui.caseLoaded===false)geladen=false;}catch(_e){}
    const care=(fall&&fall.care&&typeof fall.care==='object')?fall.care:{};
    const roh=fall?bkTrim(fall.rechtlicherBetreuer||care.rechtlicherBetreuer||care.legalGuardian||care.caregiver||care.betreuer):'';
    /* Nacharbeit 06.09.2026 (Befund 4): ausdrückliche Nutzer-ID der Betreuer:in - der Server wertet sie zuerst
       (signature-routes caregiverUserId, nur positive Ganzzahl), der Client las sie bisher nirgends. */
    const rohIdRoh=fall?bkTrim(fall.rechtlicherBetreuerUserId!=null?fall.rechtlicherBetreuerUserId:care.rechtlicherBetreuerUserId):'';
    const rohId=/^[1-9]\d*$/.test(rohIdRoh)?rohIdRoh:'';
    /* Identität der angemeldeten Person. In der Außendienst-Datei ist __currentUser ein Pseudo-Nutzer
       („Außendienst“, ohne id/Namen) - dort zählt nur der Ersteller aus dem AD-Kopf. */
    const u=w.__currentUser||null;
    const ad=!!w.__adSnapshotId;
    const demo=!!w.__demoModus;   /* Nacharbeit 06.09.2026 P4: Vorführkonten sind nie Betreuer:in der Vorführfälle - Identität unbekannt, Anpassung bleibt ausprobierbar (fail-open) */
    const meinName=(u&&!ad)?(bkTrim([u.firstName,u.lastName].filter(Boolean).join(' '))||bkTrim(u.displayName)):'';
    let meineId=(u&&!ad&&u.id!=null&&u.id!=='')?String(u.id):'';
    let adName='',adFrei=false;
    if(ad){
      /* Nacharbeit 06.09.2026 (Befund 2): Identität des Erstellers = Nutzer-ID (erstellerUserId, gegen
         person.userId/caregiver.userId) und Vor-/Nachname aus dem AD-Kopf. Der freie Anzeigename
         (ersteller: „Zepp, Christoph“, „czepp“) ist KEIN Vergleichswert - er träfe den Registernamen nie
         und sperrte fail-closed; liegt nur er vor, gibt es keinen Beleg (kein-beleg, Anpassung gilt). */
      const kopf=(w.__adKopf&&typeof w.__adKopf==='object')?w.__adKopf:{};
      meineId=(kopf.erstellerUserId!=null&&kopf.erstellerUserId!=='')?String(kopf.erstellerUserId):'';
      adName=bkTrim([kopf.erstellerVorname,kopf.erstellerNachname].filter(Boolean).join(' '));
      const e=bkTrim(kopf.ersteller);
      adFrei=!meineId&&!adName&&!!e&&bkNorm(e)!=='unbekannt';
    }
    const ident=!demo&&!!(meineId||meinName||adName);
    /* Betreuer:in des Falls - Reihenfolge der Belege siehe Blockkommentar (Befund 5): (1) rechtlicherBetreuerUserId,
       (2) Fallfeld über das Register, (3) online der Cache bei passender caseId, (4) Namensschlüssel als Name. */
    const liste=Array.isArray(w.__qmPersons)?w.__qmPersons:[];
    const pName=p=>bkTrim(p.name)||bkTrim([p.firstName,p.lastName].filter(Boolean).join(' '));
    let bId=rohId,bName='',refresh=false;
    if(roh){
      let p=liste.find(x=>x&&String(x.key||'')===roh)||null;
      if(!p&&!BK_UUID_RE.test(roh)){const nz=bkNorm(roh);const treffer=nz?liste.filter(x=>x&&bkNorm(pName(x))===nz):[];if(treffer.length===1)p=treffer[0];}
      if(p){if(!bId)bId=(p.userId!=null&&p.userId!=='')?String(p.userId):'';bName=pName(p);}
      else if(!liste.length||BK_UUID_RE.test(roh))refresh=true;   /* kaltes Register bzw. unbekannte Personen-ID */
    }
    if(bId&&!bName){const q=liste.find(x=>x&&x.userId!=null&&x.userId!==''&&String(x.userId)===bId);if(q)bName=pName(q);}
    if(!bkLokal()&&(!bId||!bName)){
      try{
        const c=(w.__sigStore&&typeof w.__sigStore.caregiverCached==='function')?w.__sigStore.caregiverCached():null;
        const aktiv=String(w.__activeServerCaseId||'');
        if(c&&c.caregiver&&aktiv&&String(c.caseId||'')===aktiv){
          const cId=(c.caregiver.userId!=null&&c.caregiver.userId!=='')?String(c.caregiver.userId):'';
          const cName=bkTrim(c.caregiver.name)||bkTrim([c.caregiver.firstName,c.caregiver.lastName].filter(Boolean).join(' '));
          if(!bId&&!bName){bId=cId;bName=cName;}          /* (3) Fallfeld leer/unauflösbar → Cache */
          else if(bId&&!bName&&cId===bId)bName=cName;     /* nur der Anzeigename fehlt */
        }
      }catch(_e){}
    }
    if(roh&&!bName&&!BK_UUID_RE.test(roh)){
      /* Nacharbeit 06.09.2026 (Befund 3): Nicht-UUID-Wert ohne Registertreffer - sieht er wie ein Name aus
         (Leerzeichen), ist es der Namensschlüssel des Lokalmodus/Altbestands → als Name werten, für die
         Anzeige die Wortanfänge groß („sabine kraft“ → „Sabine Kraft“); ein sonstiger Schlüssel (z. B. das
         Demo-Register 'demo-pers-1') ist kein Beleg und stößt das Nachladen des Registers an. */
      let n=roh;
      try{if(typeof w.__personAnzeigename==='function')n=bkTrim(w.__personAnzeigename(roh))||roh;}catch(_e){}
      if(/\s/.test(n))bName=n.replace(/(^|[\s-])(\S)/g,(m,a,b)=>a+b.toLocaleUpperCase('de-DE'));
      else refresh=true;
    }
    if(refresh){
      try{
        if(!bkEigenBefund._warm&&typeof w.__qmRefreshPersons==='function'){
          bkEigenBefund._warm=true;
          Promise.resolve(w.__qmRefreshPersons()).then(()=>briefkopfInvalidieren()).catch(()=>{});
        }
      }catch(_e){}
    }
    if(!geladen||(!roh&&!bId&&!bName))return {gilt:true,grund:'ohne-fall',betreuer:''};
    if(!ident)return {gilt:true,grund:adFrei?'kein-beleg':'identitaet-unbekannt',betreuer:bName};
    if(meineId&&bId){const gleich=meineId===bId;return {gilt:gleich,grund:gleich?'eigener-fall':'fremder-fall',betreuer:bName};}
    if(bName&&(meinName||adName)){
      const ziel=bkNorm(bName);
      const gleich=!!ziel&&[meinName,adName].filter(Boolean).some(n=>bkNorm(n)===ziel);
      return {gilt:gleich,grund:gleich?'eigener-fall':'fremder-fall',betreuer:bName};
    }
    return {gilt:true,grund:'kein-beleg',betreuer:bName};
  }
  function bkEigenGiltFuer(kontext){return bkEigenBefund(kontext).gilt}
  /* Karte, die die Zeichner benutzen: Büro-Vorgabe (sonst Standardkarte) + erlaubte
     persönliche Abweichung. Zusatzfelder: gepflegt (Büro hat eine eigene Vorgabe),
     eigen (wirksame Abweichung oder null). Der Cache hängt an Vorgabe, Abweichung und
     Sperrschalter; das Ereignis briefkopfReady leert ihn. */
  function briefkopfVorschauSetzen(karte,kontext){
    if(karte){
      const nk=briefkopfNormalisieren(karte);
      nk.gepflegt=karte.gepflegt!==undefined?!!karte.gepflegt:true;   // ohne Flag = gepflegt (WYSIWYG)
      briefkopfVorschau={karte:nk,kontext:(kontext&&typeof kontext==='object')?kontext:{}};
    }else briefkopfVorschau=null;
    briefkopfInvalidieren();
  }
  function briefkopfEffektiv(){
    if(briefkopfVorschau){
      const v=JSON.parse(JSON.stringify(briefkopfVorschau.karte));
      v.gepflegt=v.gepflegt!==false;v.eigen=null;v.vorschau=true;
      return v;
    }
    const erlaubt=briefkopfEigenErlaubt();
    /* Nacharbeit 06.09.2026 P2 (Fund 12): zweite Bedingung neben der Büro-Erlaubnis - die Anpassung wirkt
       nur ohne Fallbezug oder im eigenen Fall (bkEigenGiltFuer). Der Cache-Schlüssel trägt den Fallbezug,
       sonst bliebe nach einem Fallwechsel die Karte mit Anpassung stehen. */
    const gilt=erlaubt&&bkEigenGiltFuer();
    const eigen=gilt?briefkopfEigenBereinigt(briefkopfEigen):null;
    const schluessel=(erlaubt?'1':'0')+(gilt?'1':'0')+'|'+JSON.stringify(eigen);
    if(briefkopfEffektivCache&&briefkopfEffektivSchluessel===schluessel)return briefkopfEffektivCache;
    const basis=briefkopfBasisCache||(briefkopfBasisCache=briefkopfNormalisieren(briefkopfBuero));
    const karte=JSON.parse(JSON.stringify(basis));
    karte.gepflegt=!!briefkopfBuero;
    briefkopfEigenAnwenden(karte,eigen);
    briefkopfEffektivCache=karte;briefkopfEffektivSchluessel=schluessel;
    return karte;
  }
  /* Stand in einem Satz (Exportdialog, Sprunglinks): Bürovorgabe und wirksame Abweichung. */
  function briefkopfStatus(){
    const k=briefkopfEffektiv();
    /* Nacharbeit 06.09.2026 P2 (Fund 12): ruht = Erlaubnis und gespeicherte Anpassung vorhanden, aber im
       geöffneten Fall nicht wirksam (Befund mit dem Namen der Betreuer:in); null, wenn sie wirkt. */
    const ruht=(!k.eigen&&!k.vorschau&&briefkopfEigenErlaubt()&&briefkopfEigenBereinigt(briefkopfEigen))?bkEigenBefund():null;
    return {gepflegt:!!k.gepflegt,eigen:k.eigen||null,ruht:ruht,
      text:(k.gepflegt?'Eigener Briefkopf des Büros':'Standard-Briefkopf')+(k.eigen?' · mit Ihrer Anpassung':
        ((ruht&&ruht.grund==='fremder-fall')?' · Ihre Anpassung ruht (Betreuung: '+(ruht.betreuer||'andere Person')+')':''))};
  }
  function briefkopfEreignis(){
    briefkopfInvalidieren();
    try{window.dispatchEvent(new CustomEvent('briefkopfReady',{detail:{gepflegt:!!briefkopfBuero}}));}catch(_e){}
  }
  try{window.addEventListener('briefkopfReady',()=>{briefkopfInvalidieren();});}catch(_e){}
  /* Nacharbeit 06.09.2026 P2 (Fund 12): Betreuer:in des Falls (nach)geladen → Fallbezug neu bewerten. */
  try{window.addEventListener('caseCaregiverReady',()=>{briefkopfInvalidieren();});}catch(_e){}

  /* ── Persistenz ── */
  function bkLokal(){try{return !(window.__appMode==='online')}catch(_e){return true}}
  function briefkopfLadenLokal(){
    const L=(window.bueroLocal&&typeof window.bueroLocal==='object')?window.bueroLocal:{};
    briefkopfBuero=(L.briefkopf&&typeof L.briefkopf==='object'&&L.briefkopf.version)?L.briefkopf:null;
    briefkopfEigen=briefkopfEigenBereinigt(L.briefkopfEigen);
  }
  async function briefkopfLaden(){
    if(bkLokal()){briefkopfLadenLokal();briefkopfEreignis();return briefkopfEffektiv();}
    /* Online: Fehler beim Abruf lassen den zuletzt bekannten Stand stehen (nie still auf
       Standard zurückfallen, während der Server nur kurz nicht antwortet). */
    try{
      const r=await fetch('/api/office-json/briefkopf',{credentials:'same-origin'});
      if(r.ok){const j=await r.json();briefkopfBuero=(j&&j.data&&typeof j.data==='object'&&j.data.version)?j.data:null;}
    }catch(_e){}
    try{
      const r=await fetch('/api/user-prefs/briefkopf-eigen',{credentials:'same-origin'});
      if(r.ok){const j=await r.json();briefkopfEigen=briefkopfEigenBereinigt(j&&j.prefs);}
    }catch(_e){}
    await briefkopfBankenLaden();
    briefkopfEreignis();
    return briefkopfEffektiv();
  }
  async function briefkopfBankenLaden(){
    if(bkLokal())return;
    try{
      if(window.__officeProfile&&typeof window.__officeProfile.fetchBankAccounts==='function'){
        const liste=await window.__officeProfile.fetchBankAccounts();
        if(Array.isArray(liste))briefkopfBanken=liste;
      }
    }catch(_e){}
  }
  /* Speichert die Büro-Vorgabe. Online wird der Schlüssel VOR dem PUT frisch gelesen, damit
     Felder einer neueren Programmfassung überleben (Ganzblob-Falle); lokal in bueroLocal.
     Wirft bei Fehlern (der Aufrufer meldet), feuert bei Erfolg briefkopfReady. */
  async function briefkopfSpeichern(karte){
    const neu=briefkopfNormalisieren(karte);
    if(neu.ausgangspunkt==='klassisch'&&!briefkopfIstStandard(neu))neu.ausgangspunkt='eigen';
    if(bkLokal()){
      window.bueroLocal=window.bueroLocal||{};
      window.bueroLocal.briefkopf=neu;
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      briefkopfBuero=neu;briefkopfEreignis();
      return neu;
    }
    let basis={};
    try{
      const cur=await fetch('/api/office-json/briefkopf',{credentials:'same-origin'});
      if(cur.ok){const cj=await cur.json();basis=(cj&&cj.data&&typeof cj.data==='object')?cj.data:{};}
    }catch(_e){}
    const data=Object.assign({},basis,neu);
    const r=await fetch('/api/office-json/briefkopf',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data})});
    if(!r.ok){
      let msg='HTTP '+r.status;
      try{const j=await r.json();if(j&&j.error)msg=j.error;}catch(_e){}
      throw new Error(msg);
    }
    briefkopfBuero=neu;briefkopfEreignis();
    return neu;
  }
  /* Büro-Vorgabe entfernen → Standardkarte gilt wieder. */
  async function briefkopfZuruecksetzen(){
    if(bkLokal()){
      if(window.bueroLocal){window.bueroLocal.briefkopf=null;if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}
      briefkopfBuero=null;briefkopfEreignis();return;
    }
    const r=await fetch('/api/office-json/briefkopf',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:{}})});
    if(!r.ok){let msg='HTTP '+r.status;try{const j=await r.json();if(j&&j.error)msg=j.error;}catch(_e){}throw new Error(msg);}
    briefkopfBuero=null;briefkopfEreignis();
  }
  /* Persönliche Abweichung speichern (null/leer = entfernen). */
  async function briefkopfEigenSpeichern(eigen){
    const e=briefkopfEigenBereinigt(eigen);
    if(bkLokal()){
      window.bueroLocal=window.bueroLocal||{};
      window.bueroLocal.briefkopfEigen=e;
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      briefkopfEigen=e;briefkopfEreignis();
      return e;
    }
    const prefs=e||{version:1,name:'',titel:'',funktion:''};
    const r=await fetch('/api/user-prefs/briefkopf-eigen',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs})});
    if(!r.ok){let msg='HTTP '+r.status;try{const j=await r.json();if(j&&j.error)msg=j.error;}catch(_e){}throw new Error(msg);}
    briefkopfEigen=e;briefkopfEreignis();
    return e;
  }

  /* ── Anschluss an den Programmlauf ── */
  try{briefkopfLadenLokal();}catch(_e){}
  try{
    window.addEventListener('appLoginReady',()=>{briefkopfLaden().catch(()=>{});});
    /* Bürostammdaten neu geladen/gespeichert: Bankkonten nachziehen; die übrigen Werte liest
       der Resolver ohnehin erst beim Zeichnen aus OFFICE/officeProfile. */
    window.addEventListener('officeProfileReady',()=>{briefkopfBankenLaden().catch(()=>{});});
    /* Realtime: ein anderes Fenster hat die Vorgabe geändert (Muster Formulareditor). */
    document.addEventListener('betreuung:office-event',ev=>{
      try{
        const d=(ev&&ev.detail)||{};
        /* briefkopf: Vorgabe geändert. einstellungs_vorgaben: daran hängt der Sperrschalter briefkopf.eigeneErlaubt -
           und die Entprellung je Bereich (handleOfficeEvent) behält nur die letzte Nutzlast, Speichern schreibt beides. */
        if(d.area==='officeJson'&&/briefkopf|einstellungs_vorgaben/.test(String((d.payload&&d.payload.path)||'')))briefkopfLaden().catch(()=>{});
      }catch(_e){}
    });
  }catch(_e){}

  window.__briefkopfBausteine=BRIEFKOPF_BAUSTEINE.slice();
  window.__briefkopfMusterdaten=Object.assign({},BRIEFKOPF_MUSTER);
  window.__briefkopfWert=briefkopfWert;
  window.__briefkopfAdresse=briefkopfAdresse;
  window.__briefkopfSignaturText=briefkopfSignaturText;
  window.__briefkopfZeile=briefkopfZeile;
  window.__briefkopfRuns=briefkopfRuns;
  window.__briefkopfZeileRuns=briefkopfZeileRuns;
  window.__briefkopfKlartext=briefkopfKlartext;
  window.__briefkopfZeilen=briefkopfZeilen;
  window.__briefkopfFarbe=briefkopfFarbe;
  window.__briefkopfRgb=briefkopfRgb;
  window.__briefkopfStandardKarte=briefkopfKlassisch;
  window.__briefkopfAusgangspunkte=BRIEFKOPF_AUSGANGSPUNKTE;
  window.__briefkopfNormalisieren=briefkopfNormalisieren;
  window.__briefkopfIstStandard=briefkopfIstStandard;
  window.__briefkopfEffektiv=briefkopfEffektiv;
  window.__briefkopfInvalidieren=briefkopfInvalidieren;
  window.__briefkopfBuero=()=>briefkopfBuero;
  window.__briefkopfEigen=()=>briefkopfEigen;
  window.__briefkopfEigenErlaubt=briefkopfEigenErlaubt;
  window.__briefkopfEigenGiltFuer=bkEigenGiltFuer;
  window.__briefkopfEigenBefund=bkEigenBefund;
  window.__briefkopfEigenBereinigt=briefkopfEigenBereinigt;
  window.__briefkopfEigenAnwenden=briefkopfEigenAnwenden;
  window.__briefkopfStatus=briefkopfStatus;
  window.__briefkopfBanken=briefkopfBankenListe;
  window.__briefkopfLaden=briefkopfLaden;
  window.__briefkopfSpeichern=briefkopfSpeichern;
  window.__briefkopfZuruecksetzen=briefkopfZuruecksetzen;
  window.__briefkopfEigenSpeichern=briefkopfEigenSpeichern;
  window.__briefkopfVorschauSetzen=briefkopfVorschauSetzen;
  window.__briefkopfVorschau=()=>briefkopfVorschau;
  window.__briefkopfMaxZeilen=Object.assign({},BRIEFKOPF_MAX_ZEILEN);
  /* ═══ BRIEFKOPF-KARTE: ENDE ═══ */
})();
