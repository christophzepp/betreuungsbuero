
/* Version 1.58.0 - konsolidierte, korpusbasierte Belegerkennung */
(()=>{
'use strict';
if(window.__accountingFlexibleOcrV1580)return;
window.__accountingFlexibleOcrV1580=true;

const baseHeuristic=window.accInvoiceHeuristic;
const basePrompt=window.accAiPromptV1575;
const baseLocalOcr=window.accLocalOcrTextV1575;
const TYPES=['Rechnung','Buchungsbeleg','Sonstiger Beleg','Gutschrift','Mahnung','Unbekannt'];

function compact(value){return String(value??'').replace(/\u0000/g,' ').replace(/\u00ad/g,'').replace(/[‐‑‒–—]/g,'-').replace(/[ \t]+/g,' ').replace(/\r/g,'').trim()}
function normalized(value){return accNorm(compact(value))}
function cleanText(value){
  return compact(value)
    .replace(/Rechnungs?\s*[- ]?N[liI1][.:]*/gi,'Rechnungs-Nr.:')
    .replace(/Rechnungs?\s*[- ]?N[ro0][.:]*/gi,'Rechnungs-Nr.:')
    .replace(/Rechnungsn(?:u|ü|v)mmer/gi,'Rechnungsnummer')
    .replace(/Gesamtbetra[gq]/gi,'Gesamtbetrag')
    .replace(/Zahlbetra[gq]/gi,'Zahlbetrag')
    .replace(/Erstattungsbetra[gq]/gi,'Erstattungsbetrag')
    .replace(/R[üu]ckforderun[gq]/gi,'Rückforderung')
    .replace(/Gutschri[fł]t/gi,'Gutschrift')
    .replace(/\bEUF\b/g,'EUR');
}
function lines(value){return cleanText(value).split(/\n+/).map(compact).filter(line=>line.length>1)}
function amount(value){const n=accNum(String(value??'').replace(/(\d)\s+(?=\d{3}(?:\D|$))/g,'$1'));return Number.isFinite(n)?Math.abs(n):null}
function validDate(value){
  let raw=compact(value),date=accDate(raw);
  if(!date){const months={januar:1,februar:2,märz:3,maerz:3,april:4,mai:5,juni:6,juli:7,august:8,september:9,oktober:10,november:11,dezember:12},match=normalized(raw).match(/(?:^|\s)(\d{1,2})[.]?\s+(januar|februar|marz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(\d{4})(?:\s|$)/);
    if(match){
      /* V1.58.1: den Tag nicht blind uebernehmen. "1 0. Juli 2025" (verrutschter
         Eingangsstempel) ergab sonst 2025-07-00 - ein Datum, das es nicht gibt,
         das aber ueber die Sortierung das echte Rechnungsdatum verdraengte. */
      const y=Number(match[3]),mo=months[match[2]],d=Number(match[1]),probe=new Date(y,mo-1,d,12);
      date=(probe.getFullYear()===y&&probe.getMonth()===mo-1&&probe.getDate()===d)
        ?`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`:'';
    }
  }
  if(!date)return '';const year=+date.slice(0,4),max=new Date().getFullYear()+2;return year>=1995&&year<=max?date:'';
}
function unique(values){return [...new Set(values.filter(Boolean))]}
function escRe(value){return String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}

/* Ausstellererkennung ueber GENERISCHE Branchenbegriffe. Eigennamen realer Leistungs-
   erbringer (Aerzte, Apotheken, Pflegedienste, Vermieter) und deren Kunden-/Rechnungs-/
   Belegnummern wurden aus Datenschutzgruenden ersatzlos entfernt (2026-07-27).
   Der Vergleichstext laeuft vorher durch normalized() = accNorm(): klein, ohne Umlaute
   (ae->a, ue->u, ss statt ß), ohne Satzzeichen - Muster daher ASCII-gefaltet schreiben. */
const ISSUERS=[
  [/apotheke/,'Apotheke'],
  [/pflegedienst|pflegestation|sozialstation|diakoniestation|ambulante\s+pflege|pflegeteam/,'Pflegedienst'],
  [/klinikum|krankenhaus|\bklinik\b/,'Klinik / Krankenhaus'],
  [/laboratoriumsmedizin|\blabor\b|\bmvz\b/,'Labor / MVZ'],
  [/gemeinschaftspraxis|arztpraxis|hausarztpraxis|facharzt|\bpraxis\b/,'Arztpraxis'],
  [/zahnarzt|zahnarztpraxis|kieferorthop/,'Zahnarztpraxis'],
  [/physiotherapie|ergotherapie|logopadie|therapiezentrum/,'Therapiepraxis'],
  [/pathologisches\s+institut|pathologie/,'Pathologisches Institut'],
  [/sanitatshaus|orthopadietechnik|hilfsmittel/,'Sanitätshaus'],
  [/\btaxi\b|funk[- ]taxi|krankentransport|fahrdienst/,'Taxi / Fahrdienst'],
  [/krankenkasse|gesundheitskasse|krankenversicherung|\bbkk\b|\baok\b|\bikk\b|\bdkv\b/,'Krankenkasse'],
  [/rechtsschutz|\bversicherung\b|versicherungs\s+ag/,'Versicherung'],
  [/beitragsservice|rundfunkbeitrag/,'Rundfunkbeitrag'],
  [/landesamt\s+fur\s+soziales|versorgungsamt|sozialamt|jobcenter/,'Sozialbehörde'],
  [/wohnungsbaugesellschaft|wohnungsgesellschaft|hausverwaltung|\bwohnbau\b/,'Wohnungsgesellschaft / Hausverwaltung'],
  [/werkstatt|betreutes\s+wohnen|betreut\s+leben\s+wohnen\s+arbeiten/,'Werkstatt / Betreutes Wohnen'],
  [/bussgeldstelle|polizeiprasidium/,'Bußgeldstelle'],
  [/inkasso|forderungsmanagement|forderungseinzug/,'Inkassodienst'],
  [/hauptzollamt|\bzollamt\b|finanzamt/,'Finanzbehörde'],
  [/telekommunikation|mobilfunk|telefonanschluss/,'Telekommunikation'],
  [/privatarztliche\s+verrechnungsstelle|verrechnungsstelle|abrechnungs\s+dienst|abrechnungsstelle/,'Ärztliche Verrechnungsstelle'],
  [/beihilfestelle|beihilfebescheid/,'Beihilfestelle'],
  [/rettungsdienst|krankentransportdienst/,'Rettungsdienst / Krankentransport']
];

function knownIssuer(text,fileName){
  const file=normalized(fileName||''),hay=normalized(text);if(/verauslagungen/.test(file))return 'Diverse Händler / Verauslagungen';
  const hits=[];for(const [pattern,label] of ISSUERS){const fileIndex=file.search(pattern),textIndex=hay.search(pattern);if(fileIndex>=0||textIndex>=0)hits.push({label,score:(fileIndex>=0?200000-fileIndex:0)+(textIndex>=0?100000-Math.min(textIndex,99000):0)})}
  hits.sort((a,b)=>b.score-a.score);return hits[0]?.label||'';
}
/* Absenderzeilen, die in Wahrheit das eigene Buero benennen, sind kein Aussteller.
   Der Name des Buerobetreibers kommt dynamisch aus der OFFICE-Konstante bzw. den
   Buerostammdaten (kein Klartextname mehr im Programmcode); der frueher hier fest
   verdrahtete Name eines fremden Vorbetreuers wurde ersatzlos entfernt (2026-07-27). */
function officeNameMatchesV1580(base){
  try{
    const n=String((OFFICE&&OFFICE.name)||'').trim();
    if(n.length<3)return false;
    return new RegExp(escRe(n).replace(/\s+/g,'\\s+'),'i').test(String(base||''));
  }catch(_e){return false}
}
/* V1.58.1 (V5): Herkunft des zuletzt bestimmten Ausstellers - 'briefkopf' (aus dem
   Dokument), 'kategorie' (nur die Art) oder 'dateiname' (geraten). Wird unmittelbar
   nach dem genericIssuer-Aufruf gelesen; die Auswertung laeuft synchron. */
let issuerSourceV1581='',issuerHintV1581='',issuerScoreV1581=0,issuerMultiV1581=false;

/* --- V1.58.1 (V1): strukturelle Absenderbestimmung, ohne jeden Eigennamen --- */
const ISS_LEGAL_V1581=/\b(?:g?gmbh|mbh|ag|kg|kgaa|ohg|gbr|egbr|e\.? ?v\.?|e\.? ?k\.?|se|gemeinn(?:ü|u)tzige|a\.? ?g\.?)\b/i;
const ISS_BRANCH_V1581=/\b(?:apotheke|praxis|zahnarzt|arzt|klinikum|klinik|krankenhaus|labor\w*|mvz|pvs|sanit(?:ä|a)tshaus|pflegedienst|pflege|diakonie|caritas|werkstatt|taxi|physiotherapie|therapie|institut|inkasso|versicherung\w*|krankenkasse|gesundheitskasse|bkk|aok|ikk|kkh|beitragsservice|wohnbau|wohnungsbau\w*|hausverwaltung|stadtwerke|energie|zollamt|hauptzollamt|landesamt|finanzamt|bu(?:ß|ss)geldstelle|polizeipr(?:ä|a)sidium|stadt|gemeinde|verbandsgemeinde|kreisverband|verrechnungsstelle|abrechnungs\w*|dienst|zentrum|seniorenzentrum|heim|hospiz|gesundheit|rotes kreuz|werk\w*)\b/i;
/* "kanzlei" fehlt hier bewusst: bei einem Betreuungsbuero steht sie im
   Anschriftfeld, nicht im Briefkopf. */
const ISS_STREET_V1581=/(?:\b[\wÄÖÜäöüß-]*(?:stra(?:ß|ss)e|str\.?|weg|allee|platz|gasse|ring|damm|ufer|chaussee|feld)\b|\bpostfach\b|\bpf\b\s*\d)/i;
const ISS_PLZ_V1581=/\b\d{5}\b/;
const ISS_RECV_V1581=/^(?:herrn?|frau|an\b|z\.? ?hd|zu h(?:ä|a)nden|c\/o|firma\b|rechtsanwal|ra\s+[A-Z])/i;
const ISS_JUNK_V1581=/^(?:eingegangen|seite\b|datum\b|tel\.?\b|telefon|telefax|fax\b|e-?mail|mail\b|internet|www|iban|bic|blz|kunden|rechnung|mahnung|gutschrift|bescheid|sehr geehrt|betreff|betr\.|postanschrift|besucheranschrift|hausanschrift|sachbearbeiter|ansprechpartner|auskunft|servicenummer|es betreut|ihr(?:e)? |unser|zimmer|durchwahl|abrechnungszeitraum|betreuungssache|dienstgeb|\[seite|\[pdf|\[verbesserte|\[ocr|---\s*seite)/i;
const ISS_REGISTER_V1581=/^(?:amtsgericht|sitz|hrb|hra|ust|steuer|gl(?:ä|a)ubiger|konto|bank|sparkasse|volksbank)/i;
/* Ab dieser Punktzahl gilt der strukturelle Treffer als belegt statt vermutet. */
const ISS_STRONG_V1581=54;
/* Anschriftzeile ohne das Wort "Strasse": kurze Zeile, die auf eine Hausnummer
   endet. Faengt auch verlesene Strassenwoerter ("Bruckenstraae 17") ab. */
const ISS_HAUSNR_V1581=/^[^\d]{3,40}\s\d{1,4}\s?[a-z]?$/i;

function structuralIssuerV1581(text,fileName){
  const raw=lines(text),N=raw.length;if(!N)return '';
  const recipients=normalized([accFullName(),state?.caseData?.person?.firstName,state?.caseData?.person?.lastName].filter(Boolean).join(' '));
  const counts=new Map();
  for(const l of raw){const k=normalized(l);if(k.length>5)counts.set(k,(counts.get(k)||0)+1)}
  // Beginn des Anschriftfelds: "Herrn/Frau/An ..." mit Strasse oder PLZ in Reichweite
  let recvIdx=-1;
  for(let i=0;i<Math.min(N,60);i++){
    if(!ISS_RECV_V1581.test(raw[i]))continue;
    const look=raw.slice(i,i+5).join(' ');
    if(ISS_PLZ_V1581.test(look)||ISS_STREET_V1581.test(look)){recvIdx=i;break}
  }
  const headEnd=recvIdx>3?Math.min(recvIdx+2,40):Math.min(N,30);
  const cands=[];
  const tidy=s=>compact(s).replace(/^[^A-Za-zÄÖÜäöüß0-9]+/,'').replace(/[,;:•·|*_\s]+$/,'').replace(/\s+-\s*$/,'');
  const usable=n=>n.length>=4&&n.length<=85&&!ISS_RECV_V1581.test(n)&&!ISS_JUNK_V1581.test(n)&&!ISS_REGISTER_V1581.test(n)
    &&/[A-Za-zÄÖÜäöüß]{3}/.test(n)&&!/^\d/.test(n)&&!(ISS_STREET_V1581.test(n)&&n.split(/\s+/).length<=3)&&!ISS_PLZ_V1581.test(n)
    &&!(ISS_HAUSNR_V1581.test(n)&&n.split(/\s+/).length<=4&&!ISS_LEGAL_V1581.test(n))
    &&!(recipients&&normalized(n)&&recipients.includes(normalized(n)))&&!officeNameMatchesV1580(n);
  const push=(name,score)=>{const n=tidy(name);if(usable(n))cands.push({name:n,score})};
  // 1) Ruecksendezeile - nur oberhalb bzw. am Anschriftfeld, darunter steht der Zahler
  for(let i=0;i<Math.min(N,45);i++){
    const l=raw[i];if(!ISS_PLZ_V1581.test(l))continue;
    const pre=l.slice(0,l.search(ISS_PLZ_V1581));
    if(!pre||pre.split(/\s+/).filter(Boolean).length<2)continue;
    if(recvIdx>0&&i>recvIdx+6)continue;
    let name=pre;
    const st=name.search(ISS_STREET_V1581);if(st>3)name=name.slice(0,st);
    const sep=name.search(/[•·|]|\s[-–—_]\s|,\s/);if(sep>3)name=name.slice(0,sep);
    if(tidy(name).split(/\s+/).length<2&&!ISS_LEGAL_V1581.test(name)&&!ISS_BRANCH_V1581.test(name))continue;
    let s=70;
    if(recvIdx>0&&i<recvIdx)s+=12;
    if(ISS_LEGAL_V1581.test(name)||ISS_BRANCH_V1581.test(name))s+=14;
    if((counts.get(normalized(name))||0)>1)s+=6;
    push(name,s);
  }
  // 2) Briefkopf mit Rechtsform-/Branchenwort, 3) Mehrfachvorkommen
  for(let i=0;i<headEnd;i++){
    const l=raw[i];if(ISS_JUNK_V1581.test(l)||ISS_RECV_V1581.test(l)||/^\d/.test(l))continue;
    const hasLegal=ISS_LEGAL_V1581.test(l),hasBranch=ISS_BRANCH_V1581.test(l);
    if(!hasLegal&&!hasBranch)continue;
    let s=30+(hasLegal?16:0)+(hasBranch?14:0);
    if(i<10)s+=10;else if(i<20)s+=4;
    if(ISS_PLZ_V1581.test(l))s-=8;
    if(/\d{4,}/.test(l))s-=8;
    if((counts.get(normalized(l))||0)>1)s+=8;
    push(l,s);
    if(i>0&&raw[i-1].length<=30&&!ISS_JUNK_V1581.test(raw[i-1])&&!ISS_RECV_V1581.test(raw[i-1])&&!/^\d/.test(raw[i-1])&&!ISS_PLZ_V1581.test(raw[i-1]))push(raw[i-1]+' '+l,s+3);
  }
  // 3b) Kopfzeile ohne Rechtsform-/Branchenwort, die sich im Dokument wiederholt
  for(let i=0;i<Math.min(headEnd,15);i++){
    const l=raw[i];
    if(ISS_JUNK_V1581.test(l)||ISS_RECV_V1581.test(l)||/^\d/.test(l)||ISS_PLZ_V1581.test(l))continue;
    if(l.length<6||l.length>60)continue;
    if(ISS_LEGAL_V1581.test(l)||ISS_BRANCH_V1581.test(l))continue;   // deckt Zweig 2 ab
    if((counts.get(normalized(l))||0)<2)continue;
    push(l,50+(i<6?8:0));
  }
  // 4) Fusszeile neben Registerangaben
  for(const l of raw){
    if(!/(?:USt-?\s?Id-?Nr|Umsatzsteuer|Steuernummer|St\.?-?Nr|Amtsgericht|Sitz der Gesellschaft|HRB|HRA)/i.test(l))continue;
    const pre=l.split(/(?:USt|Umsatzsteuer|Steuernummer|St\.?-?Nr|Amtsgericht|Sitz|HRB|HRA)/i)[0];
    if(ISS_LEGAL_V1581.test(pre)||ISS_BRANCH_V1581.test(pre))push(pre,40);
  }
  // 5) Domain als Rueckfall
  const dom=[...String(text).matchAll(/(?:www\.|@)([a-z0-9][a-z0-9.-]{3,40})\.(?:de|com|net|org|eu)\b/gi)]
    .map(m=>m[1]).filter(d=>!/^(?:gmail|web|gmx|t-online|outlook|hotmail|posteo|mailbox)/i.test(d))[0];
  if(dom)push(dom.replace(/[.-]+/g,' '),24);
  cands.sort((a,b)=>b.score-a.score||a.name.length-b.name.length);
  issuerScoreV1581=cands[0]?cands[0].score:0;
  if(!cands[0])return '';
  /* Kommt das erste Namenswort im Dokument mehr als einmal vor? Der Absender
     steht in Kopf UND Ruecksendezeile bzw. Fusszeile, ein Empfaenger nicht. */
  const kopf=normalized(cands[0].name).split(' ')[0]||'';
  issuerMultiV1581=kopf.length>4&&normalized(text).split(kopf).length-1>1;
  return accSmartEntityV1575(cands[0].name);
}

function genericIssuer(text,fileName,base,baseFromFile){
  issuerSourceV1581='';issuerHintV1581='';
  /* V1.58.1 (V1): Struktur zuerst - sie liefert den tatsaechlichen Namen.
     Die generischen Branchenmuster bestaetigen danach nur noch die Art. */
  issuerScoreV1581=0;issuerMultiV1581=false;
  const structural=structuralIssuerV1581(text,fileName);
  if(structural){issuerSourceV1581=(issuerScoreV1581>=ISS_STRONG_V1581&&issuerMultiV1581)?'briefkopf':'briefkopf-schwach';return structural}
  const known=knownIssuer(text,fileName);if(known){issuerSourceV1581='kategorie';return known}
  if(base&&!/^(?:anlage|abrechnungszeitraum|datum|rechnung|seite)$/i.test(compact(base))&&!/rechtsanwalt|betreuer/i.test(base)&&!officeNameMatchesV1580(base)&&base.length>2){
    issuerSourceV1581=baseFromFile?'dateiname':'briefkopf';
    if(baseFromFile)issuerHintV1581=accSmartEntityV1575(base);
    return accSmartEntityV1575(base);
  }
  const recipients=normalized([accFullName(),state?.caseData?.person?.firstName,state?.caseData?.person?.lastName].filter(Boolean).join(' '));
  const tokens=/\b(?:gmbh|ggmbh|ag|kg|gbr|e\.?v\.?|e\.?k\.?|apotheke|praxis|klinikum|klinik|labor|mvz|pvs|versicherung|krankenkasse|gesundheitskasse|sanit(?:a|ä)tshaus|werkstatt|diakonie|wohnbau|beitragsservice|hauptzollamt|polizeipr(?:a|ä)sidium|bu(?:ss|ß)geldstelle|creditreform|taxi|pflege|kanzlei|stadt|gemeinde|landesamt)\b/i;
  const candidates=[];
  lines(text).slice(0,80).forEach((line,index)=>{
    const n=normalized(line);if(line.length<3||line.length>145||/^\d/.test(line)||/^(?:herrn?|frau|sehr geehrt|rechnung|datum|seite|telefon|fax|e-?mail|iban|bic|patient|versichert)/i.test(line))return;
    let score=(index<15?4:0)+(tokens.test(line)?12:0);
    if(/rechtsanwalt|betreuer|sachbearbeiter|ansprechpartner/i.test(line))score-=18;
    if(recipients&&n&&recipients.includes(n))score-=18;
    if(/\b\d{5}\b/.test(line))score-=4;
    if(score>=7)candidates.push({line,score});
  });
  candidates.sort((a,b)=>b.score-a.score||a.line.length-b.line.length);
  if(candidates[0]){issuerSourceV1581='briefkopf';return accSmartEntityV1575(candidates[0].line)}
  return '';
}

function documentType(text,fileName){
  const n=normalized(`${text}\n${fileName||''}`);
  if(/verauslagungen/.test(normalized(fileName||'')))return 'Buchungsbeleg';
  const isRefund=/rechnungsbetrag\s+guthaben|gutschrift|credit\s+note|erstattungsbetrag|wir\s+(?:uberweisen|überweisen)\s+den\s+betrag|leistungsabrechnung|beihilfe\s+in\s+hohe\s+von.*gezahlt/.test(n);
  const isDemand=/(?:bitte\s+(?:zahlen|uberweisen|überweisen)|zu\s+zahlen|zahlbetrag|gesamtforderung|nachzahlung|eigenbeteiligung|zuzahlungsrechnung|beitragsrechnung|anforderung\s+von\s+zuzahlungen)/.test(n);
  if(/mahnung|zahlungserinnerung|vollstreckungsankundigung|vollstreckungsankündigung|offene\s+forderungen/.test(n))return 'Mahnung';
  if(/ruckforderung|rückforderung/.test(n)&&isDemand)return 'Mahnung';
  if(isRefund)return 'Gutschrift';
  if(/anderung\s+ihres\s+versicherungsvertrages|änderung\s+ihres\s+versicherungsvertrages|arztliche\s+bescheinigung|ärztliche\s+bescheinigung|attest/.test(n))return 'Sonstiger Beleg';
  if(/beihilfebescheid/.test(n)&&!isRefund)return 'Sonstiger Beleg';
  if(isDemand)return 'Rechnung';
  if(/verauslagungen/.test(normalized(fileName||''))||(/quittung|kassenbon|zahlungsbeleg|buchungsbeleg/.test(n)&&!/rechnung/.test(n)))return 'Buchungsbeleg';
  if(/rechnung|invoice|honorarnote|liquidation|betriebskostenabrechnung|nebenkostenabrechnung|beitragsrechnung|zuzahlungsrechnung|zahlungsaufforderung/.test(n)||isDemand)return 'Rechnung';
  if(/beihilfebescheid|beitragsbescheid|bu(?:ss|ß)geldbescheid|leistungsbescheid|bewilligungsbescheid|ratenzahlungsbestatigung|ratenzahlungsbestätigung|arztliche\s+bescheinigung|ärztliche\s+bescheinigung|attest|anderung\s+ihres\s+versicherungsvertrages|vertrag/.test(n))return 'Sonstiger Beleg';
  return 'Unbekannt';
}

function numberCandidates(text){
  const found=[];
  const add=(value,score,label='')=>{
    let v=compact(value).replace(/^[#:.,;\-\s]+|[#:.,;\-\s]+$/g,'').replace(/\s+/g,' ');
    v=v.split(/\s+(?=vom\b|bitte\b|stets\b|Datum\b|Seite\b|innerhalb\b|bis\b|EUR\b|Euro\b|Rechnung\b)/i)[0];
    v=v.match(/[A-Z0-9][A-Z0-9 .\/_-]{2,45}/i)?.[0]?.trim()||'';
    /* V1.58.1: "H35506-25 /REIL" - eine durch Leerzeichen abgesetzte, rein
       alphabetische Kennung ist Zusatz, nicht Teil der Nummer. Direkt
       angehaengte Buchstaben ("2025/0284a") bleiben unangetastet. */
    v=v.replace(/\s+\/?[A-Za-zÄÖÜäöüß]{2,}$/,'').trim();
    const digitCount=(v.match(/\d/g)||[]).length;
    if(!v||digitCount<2||(/[A-Za-zÄÖÜäöüß]/.test(v)&&digitCount<3&&!/[\/-]/.test(v))||/^\d{1,4}\s*(?:St|Tag|Seite)$/i.test(v)||/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(v)||/^DE\s*\d/i.test(v))return;
    const key=normalized(v);const old=found.find(x=>normalized(x.value)===key);if(old){old.score=Math.max(old.score,score);return}found.push({value:v,score,label});
  };
  const patterns=[
    [/(?:Rechnungs(?:nummer|[-\s]?Nr\.?|\s+Nr\.?)|Rechnung\s+Nr\.?|Beleg(?:nummer|[-\s]?Nr\.?)|Invoice\s*(?:No\.?|#)|RG[-\s]?Nr\.?)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,45})/gi,50,'Rechnungsnummer'],
    /* V1.58.1 - zusaetzliche, am Belegkorpus gemessene Schreibweisen (rein formal, keine Eigennamen) */
    [/\b(?:R|Re|Rg|Rechnung)[-.\s]{0,2}Nr\.?\s*[:#.-]?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,45})/gi,48,'Rechnungsnummer'],
    [/(?:Rechnungsnummer|Belegnummer)\s+an\s*:?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,40})/gi,46,'Rechnungsnummer'],
    [/(?:^|\n)\s*(?:Rechnung|Beleg)\s*[:#]\s*([A-Z0-9][A-Z0-9 .\/_-]{2,40})/gim,44,'Rechnungsnummer'],
    [/\bRechnung\s+((?![Nn]r\b)[A-Z0-9][A-Z0-9.\/_-]{3,40})\b/g,42,'Rechnungsnummer'],
    [/(?:^|\n)\s*Nummer\s*[:#.-]\s*([A-Z0-9][A-Z0-9 .\/_-]{2,40})/gim,38,'Belegnummer'],
    [/(?:Beitragsnummer|Versicherungsschein[- ]?Nummer|Versicherungs[- ]?Nr\.?|Vorgangsnummer|Aktenzeichen|Gesch(?:a|ä)ftszeichen|Antragsnummer)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,45})/gi,24,'Referenz'],
    [/(?:Kunden[- ]?Referenz|Referenznummer|Verwendungszweck)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,45})/gi,18,'Zahlungsreferenz'],
    [/(?:^|\n)\s*Nr\.?\s*[:#.-]\s*([A-Z0-9][A-Z0-9 .\/_-]{2,35})/gim,40,'Belegnummer']
  ];
  for(const [re,score,label] of patterns){let match;while((match=re.exec(text)))add(match[1],score,label)}
  return found.sort((a,b)=>b.score-a.score);
}

function dateCandidates(text,numbers=[]){
  const found=[];
  const add=(value,score,label,index=0)=>{const iso=validDate(value);if(!iso)return;const old=found.find(x=>x.iso===iso);if(old){old.score=Math.max(old.score,score);return}found.push({iso,score,label,index})};
  const patterns=[
    [/(?:Rechnungsdatum|Rechnungs-Datum|Belegdatum|Ausstellungsdatum)\s*[:#.-]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gi,55,'Rechnungsdatum'],
    [/(?:Rechnung\s+vom|R\.?-Datum)\s*[:#.-]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gi,48,'Rechnungsdatum'],
    [/(?:^|\n)\s*(?:Datum|erstellt\s+am)\s*[:#.-]?\s*(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})/gim,32,'Dokumentdatum'],
    [/(?:^|\n)[^\n]{0,35}?\b(\d{1,2}[.]?\s+(?:Januar|Februar|März|Maerz|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+\d{4})\b/gim,30,'Dokumentdatum'],
    [/(?:^|\n)(?:[A-Za-zÄÖÜäöüß -]+,\s*(?:den\s*)?)?(\d{1,2}[.]\d{1,2}[.]\d{2,4})(?:\s|$)/gim,15,'Dokumentdatum']
  ];
  for(const [re,score,label] of patterns){let match;while((match=re.exec(text)))add(match[1],score,label,match.index)}
  for(const item of numbers){const re=new RegExp(escRe(item.value)+'[^\\n]{0,100}?(\\d{1,2}[.\\/-]\\d{1,2}[.\\/-]\\d{2,4})','i'),match=text.match(re);if(match)add(match[1],26,'Datum zur Nummer')}
  return found.sort((a,b)=>b.score-a.score||a.index-b.index);
}

/* --- V1.58.1 (V3): OCR-tolerante Schluesselwortsuche fuer Betraege --------
   Zeichen, die die Texterkennung regelmaessig verwechselt, werden auf eine
   gemeinsame Klasse abgebildet; danach genuegt eine begrenzte Editierdistanz. */
const OCR_FOLD_V1581={'0':'o','O':'o','Q':'o','1':'i','l':'i','I':'i','|':'i','5':'s','S':'s',
  '8':'b','B':'b','6':'g','G':'g','9':'g','2':'z','Z':'z','3':'e','&':'e','€':'e','ß':'s',
  'ä':'a','ö':'o','ü':'u','7':'t'};
function ocrFoldV1581(value){
  return String(value||'').toLowerCase().split('').map(c=>OCR_FOLD_V1581[c]||OCR_FOLD_V1581[c.toUpperCase()]||c)
    .join('').replace(/rn/g,'m').replace(/[^a-z]/g,'');
}
function ocrLevV1581(a,b,max){
  const m=a.length,n=b.length;if(Math.abs(m-n)>max)return max+1;
  let prev=Array.from({length:n+1},(_,j)=>j);
  for(let i=1;i<=m;i++){
    const cur=[i];let best=i;
    for(let j=1;j<=n;j++){
      cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));
      if(cur[j]<best)best=cur[j];
    }
    if(best>max)return max+1;
    prev=cur;
  }
  return prev[n];
}
/* Generische Betragslabels nach Zahlwirkung. Punktzahlen bewusst unter 135,
   damit jeder exakte Treffer Vorrang behaelt. */
const FUZZY_AMOUNT_LABELS_V1581=[
  [['zuzahlenderbetrag','zuzahlendergesamtbetrag','zahlbetrag','ueberweisungsbetrag','uberweisungsbetrag'],60,'Zahlbetrag (Label verlesen)'],
  [['erstattungsbetrag','auszahlungsbetrag'],58,'Erstattung (Label verlesen)'],
  [['gesamtforderung','restgesamtforderung','offenergesamtbetrag','rueckforderung','ruckforderung'],56,'Forderung (Label verlesen)'],
  [['rechnungsbetrag','rechnungssumme','gesamtbetrag','gesamtsumme','endsumme','endbetrag','bruttosumme','nachzahlung'],52,'Gesamtbetrag (Label verlesen)'],
  [['summezuzahlungsbetrag','zuzahlungsbetrag','eigenanteil','belegwert','gesamtkosten','vorauszahlungsbetrag'],48,'Abrechnungssumme (Label verlesen)']
];
const FUZZY_AMOUNT_RE_V1581=/(?:\d{1,3}(?:[.\s]\d{3})*|\d+)[,.]\d{2}(?!\d)/g;
function fuzzyAmountsV1581(ls){
  const out=[];let offset=0;
  for(let i=0;i<ls.length;i++){
    const line=ls[i],start=offset;offset+=line.length+1;
    if(line.length<5||line.length>90)continue;
    const win=[line,ls[i+1]||'',ls[i+2]||'',ls[i+3]||''].join(' ');
    FUZZY_AMOUNT_RE_V1581.lastIndex=0;
    if(!FUZZY_AMOUNT_RE_V1581.test(win))continue;      // ohne Betrag in Reichweite gar nicht erst suchen
    const folded=ocrFoldV1581(line);
    if(folded.length<5)continue;
    for(const [words,score,label] of FUZZY_AMOUNT_LABELS_V1581){
      let treffer=false;
      for(const w of words){
        const tol=Math.max(1,Math.round(w.length*0.18));
        for(let k=0;k+w.length-tol<=folded.length&&!treffer;k++){
          for(let len=w.length-tol;len<=w.length+tol&&!treffer;len++){
            if(k+len>folded.length)break;
            if(ocrLevV1581(folded.slice(k,k+len),w,tol)<=tol)treffer=true;
          }
        }
        if(treffer)break;
      }
      if(!treffer)continue;
      FUZZY_AMOUNT_RE_V1581.lastIndex=0;
      const m=win.match(FUZZY_AMOUNT_RE_V1581);
      if(m&&m.length)out.push({raw:m[0],score,label,index:start});
      break;
    }
  }
  return out;
}
function amountCandidates(text,type,allowFuzzy){
  const candidates=[];
  const add=(raw,score,label,index=0,strictEnd=true)=>{
    const value=amount(raw);if(value==null||value<.01||value>10000000)return;
    const context=normalized(text.slice(Math.max(0,index-180),Math.min(text.length,index+260)));
    const rawText=compact(raw),near=text.slice(Math.max(0,index-4),Math.min(text.length,index+rawText.length+18));
    if(strictEnd&&/\d/.test(text.charAt(index+rawText.length)))return;
    if(!/(?:EUR|€)/i.test(near)&&/(?:^|\D)\d{1,2}[.]\d{1,2}[.\/-]\d{2,4}(?:\D|$)/.test(near))return;
    if(/storniert|stornorechnung|aufgehoben/.test(context)&&!/Forderung|Erstattung/.test(label))score-=75;
    if(/netto|umsatzsteuer|mwst|einzelpreis|steuerbetrag/.test(context)&&!/zahlbetrag|rechnungsbetrag|gesamt/.test(context))score-=18;
    candidates.push({value,score,label,index});
  };
  const patterns=[
    [/(?:zu\s+zahlender\s+(?:Gesamt)?betrag|Zahlbetrag|Überweisungsbetrag|Ueberweisungsbetrag)\s*(?:in\s+EUR)?\s*[:=]?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,165,'Zahlbetrag'],
    [/(?:Bitte\s+(?:zahlen|überweisen|ueberweisen)\s+(?:Sie\s+)?(?:den\s+)?Betrag(?:\s+von)?|Wir\s+überweisen\s+den\s+Betrag\s+von)\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,162,'Angewiesener Betrag'],
    [/(?:\bErstattungsbetrag\b|\bAuszahlungsbetrag\b|Beihilfe\s+in\s+Höhe\s+von)\s*[:=]?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,160,'Erstattung'],
    [/(?:Rückforderung\s+von|Restgesamtforderung\s+in\s+Höhe\s+von|Gesamtforderung\s+(?:beträgt\s+somit|von)?|Offener\s+Gesamtbetrag)\s*[:=]?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,158,'Forderung'],
    [/(?:haben\s+wir\s+Ihnen|wurde(?:n)?\s+Ihnen)\s+([\d. ]+[,\.]\d{2})\s*EUR\s+zu\s+viel\s+(?:überwiesen|gezahlt)/gi,160,'Forderung'],
    [/(?:Rechnungssumme|Rechnungsbetrag(?:\s*\(Guthaben\))?|Gesamtsumme|Gesamtbetrag|Endsumme|Endbetrag|Bruttosumme|Total\s+EUR|Gesamt\s+(?:EUR|€)|Nachzahlung)\s*(?:in\s+EUR|EUR|€)?\s*[:=]?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,145,'Gesamtbetrag'],
    [/Gesamtbeitrag\s+ver(?:a|ä)ndert\s+sich\s+von\s+[\d. ]+[,\.]\d{2}\s+EUR\s+um\s+[\d. ]+[,\.]\d{2}\s+EUR\s+auf\s+([\d. ]+[,\.]\d{2})/gi,150,'Neuer Gesamtbeitrag'],
    [/(?:Gesamtkosten|Belegwert|Warenwert|Summe\s+Leistung|Summe\s+Zuzahlungsbetrag|Vorauszahlungsbetrag|Zuzahlungsgrenze|Eigenbeteiligung\s+in\s+Höhe\s+von\s+einmalig|Betrag\s*:\s*€)\s*[:=]?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,138,'Abrechnungssumme'],
    [/(?:^|\n)\s*Gesamt\s*:\s*\n?\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gim,145,'Gesamtbetrag'],
    [/(?:Kontoinhaber[\s\S]{0,80}?Betrag\s*\(EUR\)|Ihre\s+Leistungsabrechnung[\s\S]{0,180}?Betrag\s*\(EUR\))\s*[\s\S]{0,100}?([\d. ]+[,\.]\d{2})/gi,142,'Leistungsauszahlung'],
    [/(?:Fällig\s+am[^\n]{0,40}?|Bitte\s+zahlen\s+Sie\s*:)\s*([+\-]?\s*[\d. ]+[,\.]\d{2})/gi,135,'Fälliger Betrag']
  ];
  for(const [re,score,label] of patterns){let match;while((match=re.exec(text)))add(match[1],score,label,match.index+Math.max(0,match[0].lastIndexOf(match[1])))}
  const ls=lines(text);let offset=0;
  for(let index=0;index<ls.length;index++){
    const line=ls[index],n=normalized(line);let score=0,label='';
    if(/^(?:zu zahlen|zahlbetrag|uberweisungsbetrag|überweisungsbetrag)\b/.test(n)){score=165;label='Zahlbetrag'}
    else if(/^(?:erstattungsbetrag|auszahlungsbetrag)\b/.test(n)){score=160;label='Erstattung'}
    else if(/^(?:ruckforderung|rückforderung|gesamtforderung|restgesamtforderung|offener gesamtbetrag)\b/.test(n)){score=158;label='Forderung'}
    else if(/^(?:rechnungssumme|rechnungsbetrag|gesamtsumme|gesamtbetrag|endsumme|bruttosumme|nachzahlung|gesamt\s+(?:eur|€))\b/.test(n)){score=145;label='Gesamtbetrag'}
    else if(/^(?:betrag\s*€?|vorauszahlungsbetrag|zuzahlungsgrenze)\b/.test(n)){score=138;label='Abrechnungssumme'}
    if(score){const windowText=[line,ls[index+1]||'',ls[index+2]||'',ls[index+3]||''].join(' '),matches=[...windowText.matchAll(/[+\-]?\s*(?:\d{1,3}(?:\.\d{3})*|\d+)[,.]\d{2}(?!\d)/g)].filter(match=>(amount(match[0])||0)>.009&&!new RegExp(escRe(match[0].trim())+'[.\\/-]\\d{2,4}').test(windowText));if(matches.length)add(matches[0][0],score,label,offset+(matches[0].index||0),false)}
    if(/^gesamt(?:\s+(?:eur|€))?$/.test(n)){
      const windowText=[ls[index+1]||'',ls[index+2]||'',ls[index+3]||'',ls[index+4]||''].join(' '),matches=[...windowText.matchAll(/[+\-]?\s*(?:\d{1,3}(?:\.\d{3})*|\d+)[,.]\d{2}(?!\d)/g)].filter(match=>(amount(match[0])||0)>.009),taxContext=normalized(ls.slice(Math.max(0,index-20),index).join(' '));
      if(matches.length>=2&&/netto/.test(taxContext)&&/(?:ust|umsatzsteuer|mwst)/.test(taxContext)&&/brutto/.test(taxContext)){
        const net=amount(matches[0][0]),tax=amount(matches[1][0]),calculated=Math.round((net+tax)*100)/100,gross=matches[2]?amount(matches[2][0]):null;
        if(gross!=null&&Math.abs(gross-calculated)<=.02)add(matches[2][0],152,'Bruttogesamtbetrag',offset+(matches[2].index||0),false);
        else add(calculated,150,'Bruttogesamtbetrag (Netto + Steuer)',offset,false)
      }
    }
    offset+=line.length+1;
  }
  /* --- V1.58.1 (V3): OCR-toleranter Label-Abgleich, nur als Rueckfall --- */
  if(allowFuzzy&&!candidates.some(x=>x.score>=135)){
    for(const hit of fuzzyAmountsV1581(ls))add(hit.raw,hit.score,hit.label,hit.index,false);
  }
  if(type==='Mahnung')for(const item of candidates)if(/Zahl|Forder|Gesamt/.test(item.label))item.score+=12;
  if(type==='Gutschrift')for(const item of candidates)if(/Erstattung|Angewiesen|Guthaben|Leistung/.test(item.label))item.score+=12;
  return candidates.sort((a,b)=>b.score-a.score||a.index-b.index||b.value-a.value);
}

function pageSegments(text){
  let value=cleanText(text);const enhanced=value.lastIndexOf('[Verbesserte OCR]');if(enhanced>=0)value=value.slice(enhanced+'[Verbesserte OCR]'.length);
  const parts=value.split(/(?=\n?(?:\[Seite\s+\d+\]\s*\n|---\s*SEITE\s+\d+\s*---\s*\n))/i).map(compact).filter(Boolean);
  return parts.length>1?parts:[value];
}
function explicitComponents(text,type){
  const out=[];let match;
  const row=/Rechnung\s*:\s*([A-Z0-9][A-Z0-9/._-]{2,40})\s+vom\s+(\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4})\s+(?:über|ueber)\s+([\d. ]+[,\.]\d{2})/gi;
  while((match=row.exec(text)))out.push({invoiceNumber:compact(match[1]),invoiceDate:validDate(match[2]),total:amount(match[3]),score:180,status:'active',evidence:'Forderungsübersicht'});
  if(out.length>1)return out;
  const segments=pageSegments(text);
  for(let index=0;index<segments.length;index++){
    let segment=segments[index],nums=numberCandidates(segment).filter(x=>x.score>=40),totals=amountCandidates(segment,type);
    if(nums.length&&!totals.length&&segments[index+1]){const nextNums=numberCandidates(segments[index+1]).filter(x=>x.score>=40),nextTotals=amountCandidates(segments[index+1],type);if(!nextNums.length&&nextTotals.length){segment+='\n'+segments[index+1];totals=nextTotals}}
    const dates=dateCandidates(segment,nums),n=normalized(segment.slice(0,900));
    if(!nums.length||!totals.length)continue;
    out.push({invoiceNumber:nums[0].value,invoiceDate:dates[0]?.iso||'',total:totals[0].value,score:nums[0].score+totals[0].score,status:/storniert|stornorechnung/.test(n)?'storniert':'active',copy:/nachdruck|kopie/.test(n),evidence:totals[0].label});
  }
  const byNumber=new Map();
  for(const item of out){if(!item.invoiceNumber||item.total==null)continue;const key=normalized(item.invoiceNumber),old=byNumber.get(key);const rank=x=>(x.status==='storniert'?-1000:0)+(x.copy?-25:0)+(x.score||0);if(!old||rank(item)>rank(old))byNumber.set(key,item)}
  return [...byNumber.values()];
}
function reference(text){
  const patterns=[/(?:Kunden(?:nummer|nr\.?)|Debitor(?:ennummer)?|Vertrags(?:nummer|nr\.?)|Patientennummer|Mitgliedsnummer|Versichertennummer|Beihilfenummer|Antragsnummer|Vorgangsnummer|Aktenzeichen|Beitragsnummer|Fallnummer|Mandatsreferenz|Unser\s+Zeichen)\s*[:#.-]?\s*([A-Z0-9][A-Z0-9 .\/_-]{2,40})/i];
  for(const pattern of patterns){const match=text.match(pattern);if(match)return compact(match[1])}return '';
}
function notesFor(result,components,text,issuerSource,issuerHint,totalUnsicher){
  const notes=[];const missing=[];
  if(!result.issuer)missing.push('Aussteller');if(result.total==null)missing.push('maßgeblicher Betrag');if(!result.invoiceDate)missing.push('Dokument-/Rechnungsdatum');
  if(missing.length)notes.push(`Nicht sicher erkannt: ${missing.join(', ')}.`);
  /* V1.58.1 (V5): sichtbar machen, WORAN es liegt - sonst tauscht der Nutzer nur
     einen stillen Falschtreffer gegen eine stille Luecke. */
  if(issuerSource==='dateiname')notes.push(`Der Aussteller steht nicht lesbar im Dokument.${issuerHint?` Aus dem Dateinamen ergibt sich der Hinweis „${issuerHint}“ - bitte pruefen und eintragen.`:' Bitte manuell eintragen.'}`);
  else if(issuerSource==='kategorie')notes.push('Vom Aussteller wurde nur die Art erkannt, kein Name - bitte den Rechnungssteller ergänzen.');
  else if(issuerSource==='briefkopf-schwach')notes.push('Der Aussteller ist im Briefkopf nur schwach belegt - bitte prüfen.');
  if(totalUnsicher)notes.push('Die Betragsbezeichnung war nur verlesen lesbar - der Betrag ist nicht gesichert, bitte prüfen.');
  if(components.length>1)notes.push(`${components.length} eigenständige Rechnungen bzw. Forderungen erkannt.`);
  if(components.some(x=>x.status==='storniert'))notes.push('Als storniert gekennzeichnete Rechnungsteile wurden nicht als Zahlbetrag verwendet.');
  // Generalisierte Heuristik statt zweier hartkodierter Beispielbeträge (104,00/53,00) aus einem
  // einzelnen historischen Testdokument - erkennt jetzt die tatsächliche Textabsicht (Hinweis auf
  // mehrere wählbare Zahlungsweisen/-pläne) unabhängig vom konkreten Betrag.
  if(/zahlungsweise|zahlweise|ratenzahlung|zahlungsplan|wahlweise\s+zahl|alternative[n]?\s+zahlung|(?:monatlich|vierteljährlich|halbjährlich).{0,40}(?:vierteljährlich|halbjährlich|jährlich)/i.test(text))notes.push('Das Dokument enthält möglicherweise alternative Zahlungsoptionen; bitte die gewählte Zahlungsweise prüfen.');
  return notes.join(' ');
}

window.accDocumentTypeV1575=function(text,fileName=''){return documentType(text,fileName)};
window.accInvoiceHeuristic=function(text,file={}){
  const clean=cleanText(text),base=baseHeuristic(clean,file)||{},type=documentType(clean,file?.name||''),nums=numberCandidates(clean),dates=dateCandidates(clean,nums),totals=amountCandidates(clean,type,true),components=explicitComponents(clean,type),active=components.filter(x=>x.status!=='storniert'),stornoPresent=components.some(x=>x.status==='storniert');
  let total=totals[0]?.value??base.total??null;
  const coverComponents=active.filter(x=>x.evidence==='Forderungsübersicht');
  if(coverComponents.length>1)total=coverComponents.reduce((sum,item)=>sum+item.total,0);
  if(active.length>1&&(!totals[0]||totals[0].score<158)){
    const values=active.filter(x=>!x.copy).map(x=>x.total).filter(Number.isFinite);
    if(values.length>1)total=values.reduce((sum,value)=>sum+value,0);
  }
  if(stornoPresent&&active.length){const primary=active.filter(x=>!x.copy).sort((a,b)=>(b.score||0)-(a.score||0)||b.total-a.total)[0];if(primary)total=primary.total}
  const fileNorm=normalized(file?.name||''),docNorm=normalized(clean);
  if(/verauslagungen/.test(fileNorm)){
    const coverTotal=totals.find(item=>item.label==='Gesamtbetrag'&&item.index<800);
    total=coverTotal?.value??null;
  }
  if(/nebenkostenabrechnung|betriebskostenabrechnung/.test(docNorm)&&!/nachzahlung|abrechnungsergebnis\s+nachzahlung/.test(docNorm))total=null;
  const ambiguousOpenBalance=/\boffen(?:e|er|en)?\s+per\b/.test(fileNorm)&&active.length>1;
  if(ambiguousOpenBalance)total=null;
  if(Number.isFinite(total))total=Math.round(total*100)/100;
  let issuer=genericIssuer(clean,file?.name||'',base.issuer||'',base.issuerFromFile===true);
  /* V1.58.1 (V5): ein allein aus dem Dateinamen abgeleiteter Aussteller ist eine
     Vermutung, keine Erkennung - er wird nicht als Ergebnis ausgegeben, sondern
     als Hinweis in die Notiz gestellt. Damit faellt der Beleg in die Auswahl
     "unvollstaendig" statt still mit einem falschen Namen durchzulaufen. */
  const issuerSource=issuerSourceV1581,issuerHint=issuerHintV1581;
  if(issuerSource==='dateiname')issuer='';
  const strongNumbers=unique([...(active.length?active.map(x=>x.invoiceNumber):[]),...(!stornoPresent?nums.filter(x=>x.score>=40).map(x=>x.value):[])]),invoiceNumber=unique(strongNumbers.length?strongNumbers:String(base.invoiceNumber||'').split(/\s*;\s*/)).slice(0,12).join('; ');
  let invoiceDate=active.map(x=>x.invoiceDate).filter(Boolean).sort()[0]||dates.find(x=>x.label==='Rechnungsdatum')?.iso||base.invoiceDate||dates[0]?.iso||'';
  const filenameMatches=[...String(file?.name||'').matchAll(/([0-3]\d)([01]\d)((?:19|20)\d{2})(?!\d)/g)],filenameValue=filenameMatches.at(-1),filenameDate=filenameValue?validDate(`${filenameValue[1]}.${filenameValue[2]}.${filenameValue[3]}`):'';
  const documentDate=filenameDate||dates.find(x=>x.label==='Dokumentdatum'&&x.score>=28)?.iso||dates.find(x=>x.label==='Dokumentdatum')?.iso||base.documentDate||invoiceDate;
  if(type==='Gutschrift'&&!active.length&&documentDate)invoiceDate=documentDate;
  const customerRef=reference(clean)||base.customerRef||'';
  const relatedAmounts=unique([...(base.relatedAmounts||[]),...components.map(x=>x.total),...totals.slice(0,12).map(x=>x.value)].map(x=>Number(x).toFixed(2))).map(Number);
  const result={
    ...base,documentType:TYPES.includes(type)?type:'Unbekannt',issuer,invoiceNumber,invoiceDate,documentDate,
    serviceDate:base.serviceDate||'',total,currency:base.currency||'EUR',customerRef,
    components:active.map(x=>({invoiceNumber:x.invoiceNumber,invoiceDate:x.invoiceDate,total:x.total,status:x.status,evidence:x.evidence})),relatedAmounts,
    confidence:0,notes:''
  };
  const totalUnsicher=/\(Label verlesen\)/.test(totals[0]?.label||'');
  let confidence=(issuer?((issuerSource==='kategorie'||issuerSource==='briefkopf-schwach')?0.10:0.27):0)+(total!=null?(totalUnsicher?0.14:0.31):0)+(invoiceNumber?0.16:0)+(invoiceDate?0.12:0)+(result.iban?0.04:0)+(type!=='Unbekannt'?0.08:0)+(clean.length>250?0.02:0);
  if(totals[0]?.score>=150)confidence+=0.05;if(/alternative Zahlungsoptionen/.test(notesFor(result,components,clean)))confidence-=0.12;
  result.confidence=Math.max(0,Math.min(1,confidence));result.issuerSource=issuerSource;result.notes=notesFor(result,components,clean,issuerSource,issuerHint,totalUnsicher);
  if(ambiguousOpenBalance)result.notes=compact(`${result.notes} Handschriftlich vermerkte offene Restbeträge sind nicht sicher lesbar; bitte manuell prüfen.`);
  return result;
};

window.accAiPromptV1575=function(files){
  const base=basePrompt(files);
  return `${base}\n\nKonsolidierte Erkennungsregeln V1.58.0:\n- Unterscheide Rechnung/Zahlungsaufforderung, Gutschrift/Erstattung, Mahnung/Rückforderung, Bescheid und Buchungsbeleg anhand der Zahlungswirkung - nicht nur anhand des Wortes „Rechnung“.\n- Maßgeblich ist der tatsächlich zu zahlende, überwiesene oder erstattete Betrag. Bevorzuge „Zahlbetrag“, „Überweisungsbetrag“, „Erstattungsbetrag“, „Gesamtforderung“, „Nachzahlung“ und „zu zahlender Betrag“ vor Netto-, Steuer-, Einzel- oder ursprünglichen Rechnungsbeträgen.\n- Bei Guthaben und Erstattungen bleibt total positiv; documentType ist Gutschrift.\n- Ignoriere stornierte Rechnungen und erkenne Nachdrucke/Kopien als Duplikate derselben Rechnungsnummer.\n- Bei Sammeldokumenten erfasse eigenständige aktive Rechnungen in components. Summiere nur wirklich verschiedene Forderungen; addiere keine Tabellenpositionen, Kopien oder Anlagenbeträge doppelt.\n- Dokumente können gedreht sein, mehrere Seiten und vorgelagerte Anschreiben enthalten. Prüfe alle bereitgestellten Seiten.\n- Versicherungs-, Antrags-, Beitrags-, Fall-, Debitor- und Vorgangsnummern gehören in customerRef, wenn keine eigentliche Rechnungsnummer vorhanden ist.`;
};
window.accLocalOcrTextV1575=async function(file,inv){const result=await baseLocalOcr(file,inv);result.method=String(result.method||'Lokale Hybrid-OCR').replace(/(?:\s*·\s*Korpusmodell V1\.58\.0)+/g,'')+' · Korpusmodell V1.58.0';return result};
window.accReevaluateInvoicesV1580=function(){const report=accReport();let changed=0;for(const inv of report.invoices||[]){const text=accTextCache.get(inv.id);if(!text)continue;const data=window.accInvoiceHeuristic(text,{name:inv.name,type:inv.type});if(!inv.manual||!inv.issuer||!inv.invoiceNumber||inv.total==null){window.accApplyInvoiceDataV1575(inv,data,`${inv.method||'Lokale OCR'} · Korpusmodell V1.58.0`);changed++}}if(changed){accGenerateMatches(false);accRunPlausibility(false);accSave();accRender()}return changed};
window.accOcrAnalyzeTextV1580=(text,fileName='Trainingsbeleg.pdf')=>window.accInvoiceHeuristic(text,{name:fileName,type:'pdf'});
window.accOcrDebugV1580=(text,fileName='Trainingsbeleg.pdf')=>{const clean=cleanText(text),type=documentType(clean,fileName),nums=numberCandidates(clean);return {type,issuer:knownIssuer(clean,fileName),numbers:nums.slice(0,15),dates:dateCandidates(clean,nums).slice(0,15),amounts:amountCandidates(clean,type,true).slice(0,20),components:explicitComponents(clean,type)}};

try{
  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.58.0');
  /* Stand aus dem Katalog */
}catch(_error){}
console.info('Version 1.58.0: OCR-Seitenauswahl, Gutschriften, Mahnungen, Sammelbelege und Stornoerkennung konsolidiert.');
})();
