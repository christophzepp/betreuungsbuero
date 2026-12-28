
/* V1.57.9 - semantische Rechnungs-OCR: Absender/Empfaenger trennen, mehrseitige Dokumente und Sammelbelege */
(function(){
  'use strict';

  const ACC_V1579_ALLOWED_TYPES=['Rechnung','Buchungsbeleg','Sonstiger Beleg','Gutschrift','Mahnung','Unbekannt'];
  /* V1.58.1 (V5): Herkunftsmerker. Wird gesetzt, sobald der Aussteller nicht aus
     dem Dokument, sondern aus dem Dateinamen abgeleitet wurde. */
  let accIssuerFromFileV1581=false;
  const accBaseMatchScoreV1579=window.accMatchScore;
  const accBaseApplyInvoiceDataV1579=window.accApplyInvoiceDataV1575;

  function accOcrCleanV1579(value){
    return String(value||'')
      .replace(/\u0000/g,' ').replace(/\u00ad/g,'').replace(/[‐‑‒–—]/g,'-')
      .replace(/Gemeinsch(?:o|a)ftsklinikum/gi,'Gemeinschaftsklinikum')
      .replace(/Mittelr(?:n|h)ein/gi,'Mittelrhein')
      .replace(/g6mbH|gGmbn|gGmbli/gi,'gGmbH').replace(/\bSmbH\b/g,'GmbH')
      .replace(/Haraid/gi,'Harald').replace(/GCARSHAUSEN/gi,'GOARSHAUSEN')
      .replace(/Rechnungs-Nr[,;]/gi,'Rechnungs-Nr.:').replace(/Rechnungsnummer\s*[,;]/gi,'Rechnungsnummer:')
      .replace(/Mahnbeirag/gi,'Mahnbetrag').replace(/Zahlumgen/gi,'Zahlungen')
      .replace(/[ \t]+/g,' ').replace(/\r/g,'');
  }
  function accLinesV1579(text){return accOcrCleanV1579(text).split(/\n+/).map(accCompact).filter(x=>x.length>1&&!accLooksGarbledV1575(x))}
  function accValidIbanV1579(value){
    const s=String(value||'').replace(/\s/g,'').toUpperCase();if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s))return '';
    const expanded=(s.slice(4)+s.slice(0,4)).replace(/[A-Z]/g,c=>String(c.charCodeAt(0)-55));let mod=0;
    for(const ch of expanded)mod=(mod*10+Number(ch))%97;return mod===1?s:'';
  }
  function accAllAmountsV1579(value){
    const out=[],re=/([+\-]?\s*\d{1,3}(?:\.\d{3})*,\d{2}|[+\-]?\s*\d+[,\.]\d{2})\s*(?:EUR|€)?/gi;let m;
    while((m=re.exec(String(value||'')))){const n=accNum(m[1]);if(n!=null&&Math.abs(n)>=.01&&Math.abs(n)<=10000000)out.push(Math.abs(n))}
    return out;
  }
  function accKnownIssuerV1579(text,file){
    const n=accNorm(`${text||''} ${file?.name||''}`),name=accNorm(file?.name||'');
    /* Nur GENERISCHE Branchenmuster - Eigennamen und Beleg-/Kundennummern realer
       Leistungserbringer sind aus Datenschutzgruenden ersatzlos entfernt (2026-07-27).
       Der Text ist hier bereits durch accNorm gelaufen: klein, ohne Umlaute, ohne Satzzeichen. */
    const rules=[
      [/laboratoriumsmedizin|\blabor\b|\bmvz\b/,'Labor / MVZ'],
      [/zentraler abrechnungs dienst|abrechnungs dienst|abrechnungsstelle/,'Zentraler Abrechnungsdienst'],
      [/klinikum|krankenhaus|\bklinik\b/,'Klinik / Krankenhaus'],
      [/apotheke/,'Apotheke'],
      [/rettungsdienst|krankentransport/,'Rettungsdienst / Krankentransport'],
      [/gemeinschaftspraxis|arztpraxis|hausarztpraxis|facharzt/,'Arztpraxis'],
      [/beihilfestelle|beihilfebescheid/,'Beihilfestelle']
    ];
    for(const [re,label] of rules)if(re.test(n))return label;
    if(/\bapo\b/.test(name)&&/apotheke/.test(n))return 'Apotheke';
    return '';
  }
  function accRecipientIndexesV1579(lines,file){
    const marked=new Set(),caseNames=[accFullName(),state?.caseData?.person?.firstName,state?.caseData?.person?.lastName]
      .filter(Boolean).map(accNorm),fileTokens=String(file?.name||'').replace(/\.[^.]+$/,'').split(/\s+-\s+|\s+/).map(accNorm).filter(x=>x.length>4);
    const mark=(i,count=5)=>{for(let k=i;k<Math.min(lines.length,i+count);k++)marked.add(k)};
    lines.forEach((line,i)=>{
      const n=accNorm(line);
      if(/^(herrn?|frau|an|z hd|zu handen|c o|rechtsanwalt|rechtsanwaltskanzlei)(?:\s|$)/.test(n))mark(i,5);
      if(/^(patient|versicherter|rechnungsempfanger|forderung gegen|betreff.*forderung)/.test(n))mark(i,4);
      if(/sehr geehrt(?:er|e|en).*\b(?:herr|frau)/.test(n))marked.add(i);
      if(caseNames.some(x=>x&&n.includes(x)))marked.add(i);
      if(fileTokens.some(x=>x&&n===x))marked.add(i);
      if(/marktplatz\s*8|humperdinck|boppard|st goarshausen|goarshausen/.test(n)&&i>0)mark(Math.max(0,i-2),4);
    });
    return marked;
  }
  function accGenericIssuerV1579(lines,file){
    const recipients=accRecipientIndexesV1579(lines,file),counts=new Map();
    for(const line of lines){const k=accNorm(line);if(k.length>3)counts.set(k,(counts.get(k)||0)+1)}
    const ignore=/^(?:rechnung|mahnung|zahlungserinnerung|gutschrift|datum|seite|telefon|telefax|fax|e mail|internet|www|bankverbindung|iban|bic|sehr geehrt|mit freundlichen grussen|eingegangen|rechnungsnummer|rechnungs nr|gesamtbetrag|zahlbetrag|mahnbetrag|zu zahlen|patient|versicherter|herr|frau)$/;
    const candidates=[];
    lines.slice(0,100).forEach((line,i)=>{
      const n=accNorm(line);if(!n||ignore.test(n)||/^\d/.test(n)||line.length<3||line.length>150)return;
      let score=0;
      if(/\b(?:gmbh|ggmbh|egmbh|ag|kg|ohg|gbr|egbr|e\. ?v\.|e\. ?k\.|praxis|apotheke|klinikum|klinik|labor|mvz|pvs|zad|kreisverband|beihilfestelle|stadt|gemeinde)\b/i.test(line))score+=12;
      if(/^(?:tragerin|aussteller|rechnungssteller|firma)\s*:/i.test(line))score+=15;
      if(/sitz der gesellschaft|amtsgericht|geschaftsfuhrung|ust id|registergericht/i.test(line))score+=5;
      if((counts.get(n)||0)>1)score+=5;
      if(i<15)score+=4;
      if(recipients.has(i))score-=24;
      if(/rechtsanwalt|rechtsanwaltskanzlei|patient|versichert|forderung gegen|sachbearbeiter|ansprechpartner/i.test(line))score-=18;
      if(/\d{5}\s+[A-Za-zÄÖÜäöüß]/.test(line))score-=5;
      if(score>0)candidates.push({line:line.replace(/^(?:Trägerin|Aussteller|Rechnungssteller|Firma)\s*:\s*/i,''),score});
    });
    candidates.sort((a,b)=>b.score-a.score||a.line.length-b.line.length);
    if(candidates[0]?.score>=7)return accSmartEntityV1575(candidates[0].line);
    accIssuerFromFileV1581=true;return accFilenameIssuerV1575(file);
  }
  function accCleanDocNoV1579(value){
    let s=accCompact(value||'').replace(/^[#:\-–—.\s]+|[#:\-–—.,;\s]+$/g,'');
    s=s.replace(/^(?:rechnungs?(?:nummer|nr)?|beleg(?:nummer|nr)?|invoice(?:\s*no)?|rg-?nr|re-?nr|rechnung\s*nr)\s*[:#.-]?\s*/i,'');
    s=s.split(/\s+(?=\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}\b)|\s+EUR\b|\s+Datum\b|\s+Fällig\b/i)[0];
    const m=s.match(/[A-Z0-9][A-Z0-9.\/_-]{2,35}/i);s=m?m[0]:'';
    if(!s||(s.match(/\d/g)||[]).length<2||/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(s)||/^DE\d{20}$/i.test(s)||/^(?:19|20)\d{6}$/.test(s)||/^\d{1,3}$/.test(s))return '';
    return s;
  }
  function accNumbersV1579(segment){
    const found=[];const add=(v,score)=>{v=accCleanDocNoV1579(v);if(!v)return;const key=accNorm(v);const old=found.find(x=>accNorm(x.value)===key);if(old){old.score=Math.max(old.score,score);return}found.push({value:v,score})};
    const patterns=[
      [/(?:Rechnungs(?:nummer|[-\s]?Nr\.?|\s+Nr\.?)|Rechnung\s+Nr\.?|Beleg(?:nummer|[-\s]?Nr\.?)|Invoice\s*(?:No\.?|#)|ReNr\.?|RG[-\s]?Nr\.?)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9.\/_-]{2,40})/gi,30],
      [/\bRE\s*[:#.-]?\s*([A-Z0-9][A-Z0-9.\/_-]{3,40})/gi,22],
      [/\bRG\s*[:#.-]?\s*(\d{6,14})\b/gi,24]
    ];
    for(const [re,score] of patterns){let m;while((m=re.exec(segment)))add(m[1],score)}
    let m;const row=/(?:^|\n)\s*([A-Z0-9][A-Z0-9.\/_-]{4,35})\s+(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})\b/gim;
    while((m=row.exec(segment)))add(m[1],18);
    return found.sort((a,b)=>b.score-a.score).map(x=>x.value);
  }
  function accDateCandidatesV1579(segment,numbers=[]){
    const out=[];const add=(v,score,reason)=>{const iso=accDate(v);if(!iso)return;const y=Number(iso.slice(0,4)),now=new Date().getFullYear();if(y<2000||y>now+2)return;const old=out.find(x=>x.iso===iso);if(old){if(score>old.score){old.score=score;old.reason=reason}return}out.push({iso,score,reason})};
    let m;const high=[
      [/(?:Rechnungsdatum|Rechnungs-Datum|RG[-\s]?Datum|Rg\.?[-\s]?Datum)\s*[:#.-]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gi,40,'Rechnungsdatum'],
      [/(?:Rechnungsnummer|Rechnungs-Nr\.?)[^\n]{0,80}?\/\s*Datum\s*[:;]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gi,38,'Datum zur Rechnungsnummer'],
      [/(?:Rechnung\s+Nr\.?[^\n]{0,60}?)(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gi,34,'Datum zur Rechnung']
    ];
    for(const [re,score,reason] of high)while((m=re.exec(segment)))add(m[1],score,reason);
    for(const no of numbers){const escaped=no.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),re=new RegExp(escaped+'[^\\n]{0,80}?(\\d{1,2}[.\\/-]\\d{1,2}[.\\/-]\\d{2,4})','i');m=segment.match(re);if(m)add(m[1],32,'Tabellenzeile zur Rechnungsnummer')}
    const generic=/(?:^|\n)\s*(?:Datum|Tagesdatum|Koblenz,?|Mülheim an der Ruhr[^\n]{0,20})\s*[:;,.°]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gim;while((m=generic.exec(segment)))add(m[1],12,'Dokumentdatum');
    const cross=/(?:^|\n)\s*(?:Datum|Tagesdatum)\s*[:;,.]?\s*\n\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gim;while((m=cross.exec(segment)))add(m[1],14,'Dokumentdatum');
    return out.sort((a,b)=>b.score-a.score);
  }
  function accBestTotalV1579(segment,docType='Unbekannt'){
    const candidates=[];const add=(label,value,score,index)=>{const n=accNum(value);if(n==null||Math.abs(n)<.01||Math.abs(n)>10000000)return;candidates.push({value:Math.abs(n),score,label,index})};
    const rules=[
      [/Beihilfe\s+in\s+Höhe\s+von\s+([\d.]+,\d{2})\s*€/gi,125,'Auszahlungsbetrag Beihilfe'],
      [/(?:Mahnbetrag|Mahn-Betrag)\s*(?:in\s+EUR)?\s*[:=]?\s*([\d.]+,\d{2})/gi,118,'Mahnbetrag'],
      [/(?:Zu\s+zahlen|Zahlbetrag|zu\s+zahlender\s+Gesamtbetrag(?:\s+in\s+EUR)?)\s*[:=]?\s*([\d.]+,\d{2})/gi,115,'Zahlbetrag'],
      [/(?:Summe\s+fälliger\s+Posten|Offener\s+Betrag|Offene\s+Forderung)\s*(?:EUR)?\s*[:=]?\s*([\d.]+,\d{2})/gi,112,'Offener Betrag'],
      [/(?:Gesamtbetrag|Gesamtsumme|Endbetrag|Summe\s+brutto)\s*(?:in\s+EUR|EUR)?\s*[:=]?[^\n\d]{0,20}([\d.]+,\d{2})/gi,106,'Gesamtbetrag'],
      [/(?:Total\s+EUR|Totalbetrag)\s*[:=]?\s*([\d.]+,\d{2})/gi,105,'Total'],
      [/(?:Rechnungs[-\s]?Betrag|Rechnungsbetrag)\s*[:=]?\s*([\d.]+,\d{2})/gi,92,'Rechnungsbetrag'],
      [/(?:Betrag|Restbetrag)\s*[:=]?\s*([\d.]+,\d{2})/gi,55,'Betrag']
    ];
    for(const [re,score,label] of rules){let m;while((m=re.exec(segment)))add(label,m[1],score,m.index)}
    // Bei Tabellen/mehrspaltigen Summenzeilen steht der relevante Betrag oft als letzter Betrag derselben Zeile.
    const lines=segment.split(/\n+/);for(let i=0;i<lines.length;i++){
      const n=accNorm(lines[i]);let score=0,label='';
      if(/mahnbetrag/.test(n)){score=118;label='Mahnbetrag'}
      else if(/zu zahlen|zahlbetrag|zu zahlender gesamtbetrag/.test(n)){score=115;label='Zahlbetrag'}
      else if(/summe falliger posten|offener betrag/.test(n)){score=112;label='Offener Betrag'}
      else if(/gesamtbetrag|gesamtsumme|total eur/.test(n)){score=106;label='Gesamtbetrag'}
      else if(/rechnungsbetrag/.test(n)){score=92;label='Rechnungsbetrag'}
      if(!score)continue;const windowText=[lines[i],lines[i+1]||'',lines[i+2]||''].join(' '),vals=accAllAmountsV1579(windowText);if(vals.length)add(label,vals[vals.length-1],score,i);
    }
    if(docType==='Mahnung')for(const c of candidates){if(/Mahn|Zahl|Offen/.test(c.label))c.score+=12}
    if(docType==='Sonstiger Beleg')for(const c of candidates){if(/Beihilfe/.test(c.label))c.score+=20}
    candidates.sort((a,b)=>b.score-a.score||b.value-a.value);return candidates[0]||null;
  }
  function accPageSegmentsV1579(clean){
    const parts=clean.split(/\n\s*\[Seite\s+\d+\]\s*\n/i).map(x=>String(x||'').trim()).filter(Boolean);return parts.length?parts:[clean];
  }
  function accComponentsV1579(clean,docType){
    const components=[];for(const segment of accPageSegmentsV1579(clean)){
      const numbers=accNumbersV1579(segment),dates=accDateCandidatesV1579(segment,numbers),best=accBestTotalV1579(segment,docType);
      if(numbers.length&&best)components.push({invoiceNumber:numbers.join('; '),invoiceDate:dates[0]?.iso||'',total:best.value,evidence:best.label});
    }
    const map=new Map();for(const c of components){const key=accNorm(c.invoiceNumber);if(!key)continue;const old=map.get(key);if(!old||c.total>old.total||c.invoiceDate)map.set(key,c)}return [...map.values()];
  }
  function accRecipientV1579(lines){
    for(let i=0;i<Math.min(lines.length,80);i++){
      if(!/^(?:Herrn?|Frau|Rechtsanwalt|Rechtsanwaltskanzlei|An)\b/i.test(lines[i]))continue;
      const prev=accNorm([lines[i-2]||'',lines[i-1]||''].join(' '));if(/sachbearbeiter|auskunft erteilt|ansprechpartner|team/.test(prev))continue;
      const look=[lines[i],lines[i+1]||'',lines[i+2]||'',lines[i+3]||''].join(' ');if(!/\b\d{5}\b|straße|str\.|strasse|platz|weg|allee/i.test(look))continue;
      const vals=[];for(let k=i;k<Math.min(lines.length,i+5);k++){if(k>i&&/^(?:Datum|Seite|Telefon|Telefax|E-?Mail|Sachbearbeiter|Team)\b/i.test(lines[k]))break;vals.push(lines[k])}return accCompact(vals.join(' '));
    }return '';
  }
  function accSubjectPersonV1579(lines,file){
    const all=lines.join('\n');let m=all.match(/(?:Forderung\s+gegen|Patient|Versicherter|Name(?:,\s*Vorname)?|Bewohner)\s*[:]?\s*(?:Herrn?\s+)?([A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+(?:,\s*|\s+)[A-ZÄÖÜ][A-Za-zÄÖÜäöüß-]+)/i);
    if(m)return accSmartEntityV1575(m[1].replace(/^([^,]+),\s*(.+)$/,'$2 $1'));
    const fname=String(file?.name||'').match(/^([A-Za-zÄÖÜäöüß-]{4,})\s+-/);return fname?accSmartEntityV1575(fname[1]):'';
  }
  function accCustomerRefV1579(clean){
    const patterns=[/(?:Kunden(?:nummer|nr\.?)|Debitor(?:ennummer)?|Vertrags(?:nummer|nr\.?)|Patientennummer|Mitgliedsnummer|Beihilfenummer|Antragsnummer|Mandant)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9.\/_-]{2,35})/gi];
    for(const re of patterns){const m=re.exec(clean);if(m&&m[1]&&!/^(?:datum|seite|en)$/i.test(m[1]))return m[1]}return '';
  }
  function accIbanV1579(clean){
    const found=[];let m;const re=/\b[A-Z]{2}\s*\d{2}(?:\s*[A-Z0-9]){11,30}\b/g;
    while((m=re.exec(clean))){const v=accValidIbanV1579(m[0]);if(v&&!found.includes(v))found.push(v)}return found[0]||'';
  }

  window.accDocumentTypeV1575=function(text,fileName=''){const n=accNorm(String(text||'').slice(0,12000)+' '+fileName);if(/beihilfebescheid|leistungsbescheid|bewilligungsbescheid|\bbescheid\b/.test(n))return 'Sonstiger Beleg';if(/mahnung|zahlungserinnerung/.test(n))return 'Mahnung';if(/gutschrift|credit note/.test(n))return 'Gutschrift';if(/rechnung|invoice|honorarnote|liquidation/.test(n))return 'Rechnung';if(/quittung|kassenbon|zahlungsbeleg|buchungsbeleg|kontoauszug/.test(n))return 'Buchungsbeleg';if(/vertrag|anschreiben|nachweis/.test(n))return 'Sonstiger Beleg';return 'Unbekannt'};

  window.accInvoiceHeuristic=function(text,file){
    accIssuerFromFileV1581=false;
    const clean=accOcrCleanV1579(text),lines=accLinesV1579(clean),docType=window.accDocumentTypeV1575(clean,file?.name);
    const knownIssuer=accKnownIssuerV1579(clean,file),issuer=knownIssuer||accGenericIssuerV1579(lines,file);
    const components=accComponentsV1579(clean,docType),allNumbers=accNumbersV1579(clean),allDates=accDateCandidatesV1579(clean,allNumbers),bestTotal=accBestTotalV1579(clean,docType);
    const compNumbers=[...new Set(components.flatMap(c=>String(c.invoiceNumber||'').split(/\s*;\s*/)).filter(Boolean))];
    const numbers=[...new Set([...compNumbers,...allNumbers])].slice(0,8);
    let total=bestTotal?.value??null;
    if(components.length>1){const unique=new Map();for(const c of components){for(const no of String(c.invoiceNumber||'').split(/\s*;\s*/)){if(no&&!unique.has(accNorm(no)))unique.set(accNorm(no),c)}}if(unique.size>1){const vals=[...new Set([...unique.values()].map(c=>c.total).filter(Number.isFinite))];if(vals.length>1)total=vals.reduce((s,x)=>s+x,0)}}
    const invoiceDate=(components.map(c=>c.invoiceDate).filter(Boolean).sort()[0])||allDates[0]?.iso||'';
    let documentDate=allDates.find(x=>x.reason==='Dokumentdatum')?.iso||'';
    if(!documentDate){for(let i=0;i<lines.length-1;i++){if(/^(?:datum|tagesdatum)$/i.test(accNorm(lines[i]))){const d=accDate(lines[i+1]);if(d){documentDate=d;break}}}}
    const iban=accIbanV1579(clean),customerRef=accCustomerRefV1579(clean),recipient=accRecipientV1579(lines),subjectPerson=accSubjectPersonV1579(lines,file);
    const relatedAmounts=[...new Set(components.map(c=>c.total).filter(Number.isFinite))];
    const quality=accTextQualityV1575(clean),missing=[];if(!issuer)missing.push('Rechnungssteller');if(total==null)missing.push('Gesamtbetrag');if(!numbers.length)missing.push('Rechnungsnummer');if(!invoiceDate)missing.push('Rechnungsdatum');
    let confidence=(issuer?.length?0.3:0)+(total!=null?0.3:0)+(numbers.length?0.18:0)+(invoiceDate?0.12:0)+(iban?0.04:0)+(quality>.35?0.06:0);confidence=Math.min(1,confidence);
    const notes=[];if(missing.length)notes.push(`Nicht sicher erkannt: ${missing.join(', ')}.`);if(recipient&&issuer&&accNorm(recipient).includes(accNorm(issuer)))notes.push('Absender und Anschriftblock konnten nicht sicher getrennt werden.');if(components.length>1)notes.push(`${components.length} Teilrechnungen bzw. Forderungen im Dokument erkannt.`);
    return {documentType:docType,issuerFromFile:accIssuerFromFileV1581,issuer:knownIssuer||accSmartEntityV1575(issuer),recipient,subjectPerson,invoiceNumber:numbers.join('; '),invoiceDate,documentDate,serviceDate:'',total,relatedAmounts,components,iban,customerRef,textSnippet:clean.slice(0,12000),confidence,notes:notes.join(' '),currency:'EUR'};
  };

  window.accAiDocumentSchemaV1575=function(){
    const component={type:'object',additionalProperties:false,required:['invoiceNumber','invoiceDate','total'],properties:{invoiceNumber:{type:'string'},invoiceDate:{type:'string'},total:{type:['number','null']}}};
    const props={
      fileName:{type:'string'},documentType:{type:'string',enum:ACC_V1579_ALLOWED_TYPES},issuer:{type:'string'},recipient:{type:'string'},subjectPerson:{type:'string'},
      invoiceNumber:{type:'string'},invoiceDate:{type:'string'},documentDate:{type:'string'},serviceDate:{type:'string'},total:{type:['number','null']},
      currency:{type:'string'},iban:{type:'string'},customerRef:{type:'string'},components:{type:'array',items:component},confidence:{type:'number'},notes:{type:'string'}
    };return {type:'object',additionalProperties:false,required:Object.keys(props),properties:props};
  };
  window.accAiPromptV1575=function(files){
    const person=accFullName();
    return window.__aiTpl('acc.extract')+`${person}“ ist regelmäßig Empfänger oder betroffene Person.
Beispiele für die Rollenlogik: Steht „Muster-Apotheke“ im Briefkopf und „Rechtsanwalt ...“ im Anschriftblock, ist die Apotheke der Aussteller. Steht „Klinikum Musterstadt“ im Briefkopf und ein Betreuer im Anschriftblock, ist das Klinikum der Aussteller.
Für jede Datei:
- Klassifiziere als Rechnung, Buchungsbeleg, sonstiger Beleg, Gutschrift, Mahnung oder Unbekannt.
- Extrahiere issuer, recipient und subjectPerson getrennt.
- Bei Mahnungen ist total der aktuell zu zahlende Mahnbetrag einschließlich Mahnkosten/Zinsen. invoiceDate ist das Datum der zugrunde liegenden Rechnung, documentDate das Datum der Mahnung.
- Bei Beihilfe-/Erstattungsbescheiden ist total der tatsächlich bewilligte bzw. ausgezahlte Betrag, nicht der zugrunde liegende Rechnungsbetrag.
- Bei mehrseitigen Dokumenten und Anschreiben mit Anlagen sind die Anlagen maßgeblich. Erfasse alle separaten Forderungen in components. invoiceNumber darf mehrere Nummern mit Semikolon enthalten; total ist bei mehreren separaten Forderungen deren Summe.
- Extrahiere IBAN des Ausstellers sowie Kunden-, Vertrags-, Debitor-, Patienten-, Beihilfe- oder Antragsnummer.
- Erfinde nichts. Nicht erkennbare Textwerte leer, unbekannter Betrag null. Namen normalisieren; confidence unter 0.7 bei Unsicherheit.
Dateien: ${files.map(x=>x.file.name).join(', ')}`;
  };

  window.accApplyInvoiceDataV1575=function(inv,data,method){
    if(!inv||!data)return;
    const normalized={
      documentType:ACC_V1579_ALLOWED_TYPES.includes(data.documentType)?data.documentType:(inv.documentType||'Unbekannt'),
      issuer:accLooksGarbledV1575(data.issuer)?'':accSmartEntityV1575(data.issuer||''),recipient:accCompact(data.recipient||''),subjectPerson:accSmartEntityV1575(data.subjectPerson||''),
      invoiceNumber:accCompact(data.invoiceNumber||''),invoiceDate:accDate(data.invoiceDate||''),documentDate:accDate(data.documentDate||''),serviceDate:accDate(data.serviceDate||''),
      total:data.total==null?null:accNum(data.total),relatedAmounts:Array.isArray(data.relatedAmounts)?data.relatedAmounts.map(accNum).filter(Number.isFinite):[],
      components:Array.isArray(data.components)?data.components.map(c=>({invoiceNumber:accCompact(c.invoiceNumber||''),invoiceDate:accDate(c.invoiceDate||''),total:c.total==null?null:accNum(c.total)})).filter(c=>c.invoiceNumber||c.invoiceDate||c.total!=null):[],
      currency:accCompact(data.currency||'EUR').toUpperCase()||'EUR',iban:accValidIbanV1579(data.iban||''),customerRef:accCompact(data.customerRef||''),
      confidence:Math.max(0,Math.min(1,Number(data.confidence)||0)),method:method||inv.method||'',notes:accCompact(data.notes||'')
    };
    Object.assign(inv,normalized);inv.status='ready';inv.ocrProgress=0;inv.ocrStatus='';
    inv.warning=normalized.notes||(!normalized.issuer||normalized.total==null?'Rechnungssteller oder Gesamtbetrag nicht sicher erkannt.':'');
  };

  window.accMatchScore=function(inv,t){
    const components=(Array.isArray(inv?.components)&&inv.components.length?inv.components:[]).filter(c=>c&&c.total!=null);
    const alternatives=[{invoiceNumber:inv?.invoiceNumber,invoiceDate:inv?.invoiceDate,total:inv?.total},...components];
    let best=null;
    for(const c of alternatives){const test=Object.assign({},inv,{invoiceNumber:c.invoiceNumber||inv.invoiceNumber,invoiceDate:c.invoiceDate||inv.invoiceDate,total:c.total==null?inv.total:c.total}),r=accBaseMatchScoreV1579(test,t);if(!best||r.score>best.score)best=r}
    if(!best)best=accBaseMatchScoreV1579(inv,t);
    if(components.length&&best.score>0)best.reasons=[...new Set([...(best.reasons||[]),'Teilrechnung/Forderung berücksichtigt'])];
    return best;
  };

  // Bestehende OCR-Daten beim Öffnen erneut semantisch auswerten, ohne manuell geänderte Felder zu überschreiben.
  window.accReevaluateInvoicesV1579=function(){
    const a=accReport();let changed=0;
    for(const inv of a.invoices||[]){const text=accTextCache.get(inv.id);if(!text)continue;const data=window.accInvoiceHeuristic(text,{name:inv.name,type:inv.type});
      if(!inv.manual||!inv.issuer||!inv.invoiceNumber||inv.total==null){window.accApplyInvoiceDataV1575(inv,data,`${inv.method||'Lokale OCR'} · semantisch V1.57.9`);changed++}
    }
    if(changed){accGenerateMatches(false);accRunPlausibility(false);accSave();accRender()}return changed;
  };

  // Neue lokale Erkennungen tragen die verbesserte semantische Auswertung im Methodennamen.
  const baseLocalOcr=window.accLocalOcrTextV1575;
  window.accLocalOcrTextV1575=async function(file,inv){const r=await baseLocalOcr(file,inv);r.method=String(r.method||'Lokale Hybrid-OCR')+' · semantische Dokumentanalyse V1.57.9';return r};

  setTimeout(()=>{
    try{
      document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.12');
      /* Stand der Rechnungslegung kommt aus dem Katalog (Kuratierung 23.08.2026), nicht aus der Programmversion. */
      console.info('Version 1.57.9: Rollenbasierte Rechnungs-OCR, mehrseitige Forderungserkennung und verbesserte Zuordnung aktiviert.');
    }catch(e){console.warn('V1.57.9-Initialisierung',e)}
  },0);

  Object.assign(window,{accDocumentTypeV1575:window.accDocumentTypeV1575,accInvoiceHeuristic:window.accInvoiceHeuristic,accAiDocumentSchemaV1575:window.accAiDocumentSchemaV1575,accAiPromptV1575:window.accAiPromptV1575,accApplyInvoiceDataV1575:window.accApplyInvoiceDataV1575,accMatchScore:window.accMatchScore,accReevaluateInvoicesV1579:window.accReevaluateInvoicesV1579});
})();

