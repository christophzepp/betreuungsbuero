
(function(){
'use strict';
/* Nutzerwunsch Runde 9: Finanzen-Detailliste fuer die Buchhaltung - Kontoauszuege/Umsatzuebersichten
   und Belege/Rechnungen werden hochgeladen, geparst bzw. per Hybrid-OCR erkannt (gleiche Grund-
   technik wie bei der bestehenden Rechnungslegung - Tesseract.js lazy per CDN geladen, siehe
   accLocalOcrTextV1575 im accounting-Report - hier bewusst als EIGENSTAENDIGE, schlankere Ein-
   Pass-Variante nachgebaut statt in die stark gekoppelte acc*-Namensraum-Logik einzugreifen, um
   die dort bereits gruendlich getestete Rechnungslegung nicht zu gefaehrden). ANDERS als dort wird
   hier serverseitig gespeichert (siehe finance.js/db.js-Kommentar - Ruecksprache zum Speicherbedarf
   ergab kein Problem fuer ein kleines Buero) - ueberlebt ein Neuladen, mehrere Nutzer koennen an
   derselben Zuordnung weiterarbeiten. */

let financeStatements=[],financeTransactions=[],financeReceiptsDetail=[],financeEntriesForMatch=[];
let financeDetailTab='buchungen'; // 'buchungen' | 'kontoauszuege' | 'belege'
// #175 Fortschritt/Status: OCR läuft im Hintergrund (Zähler), KI-Vorgänge setzen eine Statuszeile.
let financeOcrActive=0, financeKiBusy='';
// #176/#177 Inline-Bearbeitung (statt prompt()): je eine offene Bearbeitungszeile.
let financeEditStatementId=null, financeEditReceiptId=null, financeEditTransactionId=null;
/* Nutzerbefund 2026-07-21: Es fehlte ein echter ARBEITSSTAND des OCR. Der bisherige Zaehler sagte
   nur „X Belege in Arbeit", und die Prozentspalte zeigt den Feld-Vollstaendigkeits-Score
   (issuer/nr/datum/betrag), NICHT den OCR-Fortschritt - beides wurde verwechselt.
   Hier jetzt je Datei die tatsaechliche Etappe inkl. Seitenzaehler. Bewusst KEINE erfundene
   Prozentzahl: die gemeinsame Worker-Pool-Nutzung liefert keine Fortschrittswerte innerhalb einer
   Seite, Seitengenauigkeit ist das ehrlich Erreichbare. */
const financeOcrJobs=new Map();          /* receiptId -> {name,stage,page,pages} */
function financeOcrStageText(j){
  if(!j)return '';
  let t=j.stage||'läuft …';
  if(j.pages>1&&j.page)t+=' · Seite '+j.page+' von '+j.pages;
  return t;
}
function financeOcrPaintRows(){
  try{
    document.querySelectorAll('[data-fin-ocr-cell]').forEach(function(el){
      const j=financeOcrJobs.get(el.getAttribute('data-fin-ocr-cell'));
      if(j)el.innerHTML='<span class="fin-busy">'+esc(financeOcrStageText(j))+'</span>';
    });
  }catch(_e){}
}
function financeOcrSet(id,patch){
  if(!id)return;
  const cur=financeOcrJobs.get(id)||{name:'',stage:'',page:0,pages:0};
  financeOcrJobs.set(id,Object.assign(cur,patch||{}));
  financeRefreshBar(); financeOcrPaintRows();
}
function financeOcrClear(id){financeOcrJobs.delete(id);financeRefreshBar();}
function financeBusyInnerHTML(){
  let inner='';
  if(financeOcrJobs.size){
    financeOcrJobs.forEach(function(j){
      inner+='<span class="fin-busy">'+esc(j.name||'Beleg')+': '+esc(financeOcrStageText(j))+'</span>';
    });
  }else if(financeOcrActive>0){
    inner+='<span class="fin-busy">OCR läuft … '+financeOcrActive+' Beleg'+(financeOcrActive>1?'e':'')+' in Arbeit</span>';
  }
  if(financeKiBusy)inner+='<span class="fin-busy">KI: '+esc(financeKiBusy)+'</span>';
  return inner;
}
function financeBarHTML(){
  const active=financeOcrActive>0||!!financeKiBusy;
  return '<div id="financeStatusBar" class="finance-status-bar'+(active?' busy':'')+'"'+(active?'':' style="display:none"')+'>'+financeBusyInnerHTML()+'</div>';
}
function financeRefreshBar(){
  const bar=document.getElementById('financeStatusBar'); if(!bar)return;
  const active=financeOcrActive>0||!!financeKiBusy;
  bar.innerHTML=financeBusyInnerHTML(); bar.style.display=active?'':'none'; bar.className='finance-status-bar'+(active?' busy':'');
  const view=document.querySelector('.finance-detail-view'); if(view)view.classList.toggle('fin-locked',!!financeKiBusy);
}
function financeSetKiBusy(msg){financeKiBusy=msg||'';financeRefreshBar();}
// #179 Empfänger/Sender aus dem Buchungstext ableiten: viele PDF-Auszüge liefern nur EINEN Text-Blob
// (Zahler/Zweck vermischt). Hier konservativ den Namen vor den typischen SEPA-/Zweck-Markern greifen.
function financeGuessCounterparty(blob){
  let s=String(blob||'').replace(/\s+/g,' ').trim(); if(!s)return '';
  // Zeilen ohne echten Gegenpart (Zinsen/Entgelte/Zeitstempel/Salden) gar nicht raten.
  if(/^(um\s+\d{1,2}[:.]\d{2}|vor\s+steuer|entgelt|abrechnung|zinsen?|sollzins|habenzins|kontoführ|saldo|kontostand|gebühr|geduldete)/i.test(s))return '';
  // Transaktionsart-Präfix + SEPA-Scheme-Token entfernen
  const m=s.match(/^(?:SEPA[- ]?)?(?:Basis[- ]?)?(?:Folgelastschrift|Lastschrift|Lastschr\.?|Gutschr(?:ift)?\.?|Überweisung|Ueberweisung|Dauerauftrag|Kartenzahlung|Kartenverf(?:ü|ue)gung|Bargeldeinz(?:ahlung)?\.?|Auszahlung|Zahlungseingang|Zahlungsausgang|Echtzeit(?:-Überweisung)?)\b[.:]?\s+/i);
  let rest=m?s.slice(m[0].length):s;
  while(/^(?:CORE|CRED|SEPA|Echtz|Überw\.?|Ueberw\.?|Basis|SB)\s+/i.test(rest))rest=rest.replace(/^(?:CORE|CRED|SEPA|Echtz|Überw\.?|Ueberw\.?|Basis|SB)\s+/i,'');
  // vor Verwendungszweck-/Referenz-Markern abschneiden
  rest=rest.split(/\s+(?:EREF|KREF|MREF|SVWZ|Mandat|Mandatsref\.?|IBAN|BIC|Verwendungszweck|Rechnungsnr\.?|Kundennr\.?|Kundennummer|Vertragsnr\.?|Vertragsnummer|Wert:|End-to-End|ABWA|ABWE|Buchung|Erstattung|Bezuege|Bezüge)\b/i)[0];
  // längsten Lauf namensartiger (großgeschriebener) Tokens nehmen
  const tokens=rest.split(/\s+/); let best=[],cur=[];
  for(const t of tokens){ if(/^[A-ZÄÖÜ][A-Za-zÄÖÜäöüß.&-]*$/.test(t)&&t.length>=2){cur.push(t);if(cur.length>best.length)best=cur.slice();} else cur=[]; }
  let name=best.slice(0,5).join(' ').replace(/[·,;:.\/\-\s]+$/,'').trim();
  return name.length<3?'':name.slice(0,60);
}
let financeDetailFilterKonto='alle',financeDetailFilterStatus='alle',financeDetailFilterYear='alle';
/* Punkt 2: Sprung aus einer Buchung in ihre Belege. Leer = kein solcher Sprung aktiv.
   Bewusst KEIN Feld am Datensatz - das ist Ansichtszustand, nichts Gespeichertes. */
let financeDetailFilterBuchung='';
const financeBulkSelection={buchungen:new Set(),kontoauszuege:new Set(),belege:new Set()};
const financeOcrScriptPromises={};
// finance-script-v1 deklariert dieselbe Hilfsfunktion bereits, aber innerhalb seiner eigenen IIFE
// (nicht window-exponiert) - hier bewusst dupliziert statt dort zu aendern, um das dort bereits
// verifizierte Skript nicht anzufassen.
function kontoLabel(k){return k==='privat'?'Privat':'Geschäftlich'}

// ===== Lokal-Modus-Shim (Nutzerwunsch Runde 10): im Lokal-Modus wird NICHTS dauerhaft
// gespeichert - weder Original-Belegdateien noch die daraus abgeleiteten Buchungen/Zuordnungen
// (weder Server noch localStorage) - exakt wie bei der bestehenden Rechnungslegung
// (state.accounting). ffetch() spiegelt dieselben /api/finance/*-Endpunkte rein im Arbeitsspeicher
// der aktuellen Sitzung, damit der gesamte darunterliegende Rendering-/Matching-/Stempel-Code
// (financeBuchungenTabHTML, financeSuggestMatches, __financeStampReceipt, ...) UNVERAENDERT sowohl
// online als auch lokal funktioniert. Ein Neuladen der Seite verwirft diesen Zustand vollstaendig.
let financeLocalSession={statements:[],transactions:[],receipts:[]};
/* Kontoauszüge, Buchungen und Belege leben im Lokalmodus NUR hier - nicht in
   `bueroLocal`. Der Außendienst-Snapshot muss sie deshalb direkt hier einsetzen,
   sonst bleibt die Finanzansicht unterwegs leer (im Praxistest so aufgefallen).
   Export der Referenz; befüllt wird an Ort und Stelle, nie neu zugewiesen. */
window.__financeLocalSession=financeLocalSession;
const financeLocalFileBytes=new Map(); // 'statement:<id>'/'receipt:<id>' -> Base64, NIE persistiert

function flId(){return window.newBueroLocalId?window.newBueroLocalId():('id-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
function flRes(status,body){return {ok:status>=200&&status<300,status,json:async()=>body};}
function flBase64ToArrayBuffer(b64){
  const bin=atob(b64);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  return bytes.buffer;
}

async function financeLocalRoute(url,opts){
  const method=(opts&&opts.method)||'GET';
  const body=opts&&opts.body?JSON.parse(opts.body):null;
  let mm;
  if(url==='/api/finance/entries'&&method==='GET')return flRes(200,{entries:(window.bueroLocal.financeEntries||[]).slice()});
  if(url==='/api/finance/statements'&&method==='GET')return flRes(200,{statements:financeLocalSession.statements});
  if(url==='/api/finance/statements'&&method==='POST'){
    const st={id:flId(),filename:body.filename,mimeType:body.mimeType,konto:body.konto||'geschaeftlich',parseStatus:'pending',uploadedAt:new Date().toISOString()};
    financeLocalSession.statements.push(st);
    financeLocalFileBytes.set('statement:'+st.id,body.dataBase64);
    return flRes(201,{statement:st});
  }
  if((mm=url.match(/^\/api\/finance\/statements\/([^/]+)\/transactions$/))&&method==='POST'){
    const statementId=decodeURIComponent(mm[1]);
    const statement=financeLocalSession.statements.find(s=>s.id===statementId);
    const oldIds=new Set(financeLocalSession.transactions.filter(t=>t.statementId===statementId).map(t=>t.id));
    financeLocalSession.receipts.forEach(r=>{if(oldIds.has(r.matchedTransactionId)){r.matchedTransactionId=null;r.status='offen';}});
    financeLocalSession.transactions=financeLocalSession.transactions.filter(t=>t.statementId!==statementId);
    financeDedupTransactions(body.transactions||[]).forEach(t=>{
      financeLocalSession.transactions.push({id:flId(),statementId,konto:statement?statement.konto:'geschaeftlich',status:'offen',isPrivateSuspect:false,privateReason:'',...t});
    });
    if(statement){statement.parseStatus='done';statement.parseError=''}
    return flRes(201,{ok:true});
  }
  if((mm=url.match(/^\/api\/finance\/statements\/([^/]+)$/))&&method==='DELETE'){
    const id=decodeURIComponent(mm[1]);
    financeLocalSession.statements=financeLocalSession.statements.filter(s=>s.id!==id);
    const removed=new Set(financeLocalSession.transactions.filter(t=>t.statementId===id).map(t=>t.id));
    financeLocalSession.transactions=financeLocalSession.transactions.filter(t=>t.statementId!==id);
    financeLocalSession.receipts.forEach(r=>{if(removed.has(r.matchedTransactionId)){r.matchedTransactionId=null;r.status='offen'}});
    financeLocalFileBytes.delete('statement:'+id);
    return flRes(200,{ok:true});
  }
  if((mm=url.match(/^\/api\/finance\/statements\/([^/]+)$/))&&method==='PUT'){
    const st=financeLocalSession.statements.find(x=>x.id===decodeURIComponent(mm[1]));
    if(!st)return flRes(404,{error:'Kontoauszug nicht gefunden.'});
    if(body.filename!==undefined)st.filename=String(body.filename).trim()||st.filename;
    if(['geschaeftlich','privat'].includes(body.konto))st.konto=body.konto;
    return flRes(200,{statement:st});
  }
  if((mm=url.match(/^\/api\/finance\/(statements|receipts)\/([^/]+)\/(file|text)$/))&&method==='GET'){
    const receipt=mm[1]==='receipts',id=decodeURIComponent(mm[2]),row=(receipt?financeLocalSession.receipts:financeLocalSession.statements).find(x=>x.id===id);
    if(mm[3]==='text')return row?flRes(200,{text:row.ocrText||''}):flRes(404,{error:'Datei nicht gefunden.'});
    const encoded=financeLocalFileBytes.get((receipt?'receipt:':'statement:')+id);
    if(!encoded)return flRes(404,{error:'Die Originaldatei liegt in dieser Sitzung nicht vor.'});
    const bytes=flBase64ToArrayBuffer(encoded);
    return {ok:true,status:200,arrayBuffer:async()=>bytes,blob:async()=>new Blob([bytes],{type:row?.mimeType||'application/octet-stream'})};
  }
  if(url==='/api/finance/transactions'&&method==='GET')return flRes(200,{transactions:financeLocalSession.transactions});
  if((mm=url.match(/^\/api\/finance\/transactions\/([^/]+)$/))&&method==='PUT'){
    const id=decodeURIComponent(mm[1]);
    const t=financeLocalSession.transactions.find(x=>x.id===id);
    if(!t)return flRes(404,{error:'nicht gefunden'});
    Object.assign(t,body);
    return flRes(200,{transaction:t});
  }
  if((mm=url.match(/^\/api\/finance\/transactions\/([^/]+)$/))&&method==='DELETE'){
    const id=decodeURIComponent(mm[1]);
    financeLocalSession.transactions=financeLocalSession.transactions.filter(x=>x.id!==id);
    financeLocalSession.receipts.forEach(r=>{if(r.matchedTransactionId===id){r.matchedTransactionId=null;r.status='offen';}});
    return flRes(200,{ok:true});
  }
  if(url==='/api/finance/receipts'&&method==='GET')return flRes(200,{receipts:financeLocalSession.receipts});
  if(url==='/api/finance/receipts'&&method==='POST'){
    const rec={id:flId(),filename:body.filename,mimeType:body.mimeType,issuer:'',invoiceNumber:'',invoiceDate:'',totalAmount:null,confidence:null,ocrStatus:'pending',ocrText:'',matchedTransactionId:null,status:'offen',uploadedAt:new Date().toISOString()};
    financeLocalSession.receipts.push(rec);
    financeLocalFileBytes.set('receipt:'+rec.id,body.dataBase64);
    return flRes(201,{receipt:rec});
  }
  if((mm=url.match(/^\/api\/finance\/receipts\/([^/]+)\/file$/))&&method==='GET'){
    const id=decodeURIComponent(mm[1]);
    const b64=financeLocalFileBytes.get('receipt:'+id);
    if(!b64)return {ok:false,status:404,arrayBuffer:async()=>new ArrayBuffer(0)};
    return {ok:true,status:200,arrayBuffer:async()=>flBase64ToArrayBuffer(b64)};
  }
  if((mm=url.match(/^\/api\/finance\/receipts\/([^/]+)$/))&&method==='PUT'){
    const id=decodeURIComponent(mm[1]);
    const r=financeLocalSession.receipts.find(x=>x.id===id);
    if(!r)return flRes(404,{error:'nicht gefunden'});
    Object.assign(r,body);
    return flRes(200,{receipt:r});
  }
  if((mm=url.match(/^\/api\/finance\/receipts\/([^/]+)$/))&&method==='DELETE'){
    const id=decodeURIComponent(mm[1]);
    financeLocalSession.receipts=financeLocalSession.receipts.filter(x=>x.id!==id);
    financeLocalFileBytes.delete('receipt:'+id);
    return flRes(200,{ok:true});
  }
  return flRes(404,{error:'unbekannter lokaler Endpunkt: '+method+' '+url});
}

/* V212 (Nutzerbefund 01.08.2026): „Der Wechsel ist immer mit einer kurzen Ladezeit verbunden."
   Die Detailliste holte bei JEDEM Reiterwechsel alle vier Listen neu. Sie bleibt jetzt im
   Speicher; der Wechsel zeigt sofort und gleicht im Hintergrund ab.
   Hier ist die einzige Stelle, durch die alle Schreibvorgaenge des Finanzmoduls laufen -
   deshalb wird der Stand genau hier verworfen. So sieht man die EIGENE Aenderung nie
   verzoegert, ganz gleich welcher Knopf sie ausgeloest hat. */
let financeReadGeneration=0;
let financeDatenStand=0;        /* 0 = nichts Verlaessliches im Speicher */
let financeAbgleichLaeuft=false;
function financeFileBase64(buffer){const bytes=new Uint8Array(buffer);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary)}
async function ffetch(url,opts){
  if(opts&&opts.method&&String(opts.method).toUpperCase()!=='GET'){financeDatenStand=0;financeReadGeneration++;}
  const res=window.isBueroLocalMode&&window.isBueroLocalMode()?await financeLocalRoute(url,opts||{}):await window.fetch(url,opts);
  if(!res.ok&&opts?.method&&opts.method!=='GET'&&fdmOwned()){
    let message='Ein Vorgang konnte nicht gespeichert werden.';
    try{message=(await (res.clone?res.clone():res).json()).error||message}catch(_){}
    FDM.operationError=message;
  }
  return res;
}
/* Fingerabdruck der drei angezeigten Listen. Nur wenn er sich aendert, wird neu gezeichnet -
   sonst blitzte die Liste bei jedem Reiterwechsel ohne Grund auf. */
function financeDatenAbdruck(){
  return JSON.stringify([financeStatements,financeTransactions,financeReceiptsDetail]);
}
function financeAbgleichen(){
  if(financeAbgleichLaeuft)return;
  /* Nicht abgleichen, solange jemand in einer Zeile schreibt - ein Neuzeichnen naehme die
     Eingabe unter den Haenden weg. */
  if(financeEditStatementId||financeEditReceiptId||financeEditTransactionId)return;
  financeAbgleichLaeuft=true;
  const vorher=financeDatenAbdruck();
  loadFinanceDetailData(true).then(function(){
    financeAbgleichLaeuft=false;
    if(financeDatenAbdruck()!==vorher)renderFinanceDetailModal();
  },function(e){
    financeAbgleichLaeuft=false;
    console.warn('Finanzdaten konnten im Hintergrund nicht abgeglichen werden',e);
  });
}


async function loadFinanceDetailData(erzwinge){
  /* Ohne erzwinge wird nur geholt, was noch nicht im Speicher steht. */
  if(!erzwinge&&financeDatenStand)return;
  const generation=++financeReadGeneration;
  const [stRes,txRes,rcRes,enRes]=await Promise.all([
    ffetch('/api/finance/statements',{credentials:'same-origin'}),
    ffetch('/api/finance/transactions',{credentials:'same-origin'}),
    ffetch('/api/finance/receipts',{credentials:'same-origin'}),
    ffetch('/api/finance/entries',{credentials:'same-origin'})
  ]);
  const responses=[stRes,txRes,rcRes,enRes];
  if(responses.some(r=>!r.ok))throw new Error(responses.some(r=>r.status===403)?'Keine Berechtigung für die vollständige Buchhaltung.':'Die Buchhaltung konnte nicht vollständig geladen werden.');
  const values=await Promise.all(responses.map(r=>r.json()));
  const arrays=[values[0].statements,values[1].transactions,values[2].receipts,values[3].entries];
  if(arrays.some(a=>!Array.isArray(a)))throw new Error('Die Buchhaltungsdaten konnten nicht gelesen werden.');
  if(generation!==financeReadGeneration)return;
  [financeStatements,financeTransactions,financeReceiptsDetail,financeEntriesForMatch]=arrays;
  financeDatenStand=Date.now();
}

function fmtEuroDetail(n){
  if(n==null)return '—';
  return Number(n).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
}
function financeOfficeCompanyName(){
  try{const op=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile);const n=op&&(op.companyName||op.company||op.name);if(n)return String(n).trim();}catch(_e){}
  try{if(window.OFFICE&&window.OFFICE.name)return String(window.OFFICE.name).trim();}catch(_e){}
  return 'Buero';
}
function financeFilteredTransactions(){
  let rows=financeTransactions.slice();
  if(financeDetailFilterKonto!=='alle')rows=rows.filter(t=>t.konto===financeDetailFilterKonto);
  if(financeDetailFilterStatus!=='alle')rows=rows.filter(t=>financeDetailFilterStatus==='privatverdacht'?t.isPrivateSuspect:t.status===financeDetailFilterStatus);
  if(financeDetailFilterYear!=='alle')rows=rows.filter(t=>financeYearOfDate(t.bookingDate)===financeDetailFilterYear);
  return fdmExtraRows(rows,'buchungen');
}
function financeYearOfDate(v){
  const s=String(v||'').trim();
  let m=s.match(/^(\d{4})-\d{2}-\d{2}/);
  if(m)return m[1];
  m=s.match(/^\d{1,2}\.\d{1,2}\.(\d{4})/);
  if(m)return m[1];
  m=s.match(/^(\d{4})/);
  return m?m[1]:'';
}
function financeDedupTransactions(rows){
  const seen=new Set(),out=[];
  (rows||[]).forEach(t=>{
    if(!t||t.amount==null||isNaN(Number(t.amount)))return;
    const n={
      bookingDate:String(t.bookingDate||'').trim(),
      counterparty:String(t.counterparty||'').replace(/\s+/g,' ').trim(),
      purpose:String(t.purpose||'').replace(/\s+/g,' ').trim(),
      amount:Number(t.amount),
      currency:String(t.currency||'EUR').trim()||'EUR'
    };
    const key=[n.bookingDate,n.counterparty.toLowerCase(),n.purpose.toLowerCase(),n.amount.toFixed(2),n.currency.toUpperCase()].join('|');
    if(seen.has(key))return;
    seen.add(key);
    out.push(n);
  });
  return out;
}
function financeStatementNoiseText(t){
  return norm([t&&t.counterparty,t&&t.purpose].filter(Boolean).join(' '));
}
function financeIsStatementNoise(t){
  const s=financeStatementNoiseText(t);
  if(!s)return true;
  if(/\b(kontostand|rechnungabschluss|rechnungsabschluss|saldo|seite \d|kundenmitteilungen|anzahl anlagen)\b/.test(s))return true;
  if(/\b(abrechnungszeitraum|sollzinssatze|sollzinssaetze|uberr?z zins|ueberz zins|umsatzsteuer|grundpreis)\b/.test(s))return true;
  if(/\b(vor steuer|um \d{1,2} \d{2} uhr|um \d{1,2}:\d{2} uhr)\b/.test(s)&&s.length<90)return true;
  if(/^\s*(?:vor steuer|um \d{1,2}:?\d{2} uhr|zinsen|entgelte)\b/.test(s))return true;
  return false;
}
function financeCleanStatementTransactions(rows){
  const cleaned=financeDedupTransactions(rows).filter(t=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(t.bookingDate||'')))return false;
    if(!Number.isFinite(Number(t.amount)))return false;
    if(financeIsStatementNoise(t))return false;
    return true;
  });
  return cleaned;
}
function financeReceiptYear(r){
  const tx=financeTransactions.find(t=>t.id===r.matchedTransactionId);
  return financeYearOfDate(r.invoiceDate)||financeYearOfDate(tx&&tx.bookingDate)||financeYearOfDate(r.uploadedAt);
}
/* Punkt 2: Belege je Buchung zaehlen. Die Verknuepfung steht am BELEG (matchedTransactionId),
   nicht an der Buchung - deshalb einmal umdrehen statt je Zeile die Belegliste zu durchsuchen. */
function financeReceiptsByTransaction(){
  const m=new Map();
  for(const r of financeReceiptsDetail){
    const k=String(r&&r.matchedTransactionId||'');
    if(!k)continue;
    m.set(k,(m.get(k)||0)+1);
  }
  return m;
}
function financeFilteredReceipts(){
  let rows=financeReceiptsDetail.slice();
  /* Der Sprung aus einer Buchung schlaegt alles andere - er soll genau ihre Belege zeigen. */
  if(financeDetailFilterBuchung)rows=rows.filter(r=>String(r&&r.matchedTransactionId||'')===financeDetailFilterBuchung);
  if(financeDetailFilterYear!=='alle')rows=rows.filter(r=>financeReceiptYear(r)===financeDetailFilterYear);
  return fdmExtraRows(rows,'belege');
}
function financeBulkSet(kind){return financeBulkSelection[kind]||financeBulkSelection.buchungen}
function financeVisibleIds(kind){
  /* Punkt 1: MUSS dem Filter folgen - sonst greift „Alles auswaehlen" auch Zeilen,
     die gerade gar nicht zu sehen sind. */
  if(kind==='kontoauszuege')return financeFilteredStatements().map(s=>String(s.id));
  if(kind==='belege')return financeFilteredReceipts().map(r=>String(r.id));
  return financeFilteredTransactions().map(t=>String(t.id));
}
function financeBulkControls(kind){
  const ids=financeVisibleIds(kind),set=financeBulkSet(kind);
  const selected=ids.filter(id=>set.has(id)).length;
  return `<div class="finance-bulk-row">
    <button type="button" onclick="window.__financeBulkSelectAll('${kind}')" ${ids.length?'':'disabled'}>Alles auswählen</button>
    <button type="button" onclick="window.__financeBulkClear('${kind}')" ${ids.length?'':'disabled'}>Alles abwählen</button>
    <span class="finance-bulk-count">${selected} von ${ids.length} ausgewählt</span>
  </div>`;
}
function financeBulkCheckbox(kind,id,disabled){
  id=String(id||'');
  return `<td class="finance-select-col"><input type="checkbox" ${financeBulkSet(kind).has(id)?'checked':''} ${disabled?'disabled':''} onchange="window.__financeBulkToggle('${kind}','${escAttr(id)}',this.checked)" aria-label="Zeile auswählen"></td>`;
}
/* Punkt 1 (Stufe 2): Der Reiter Kontoauszuege zeigte bisher IMMER alle Auszuege. Eine
   gemeinsame Filterleiste mit Konto/Jahr waere dort also ein Filter, der sichtbar ist und
   nichts tut. Das Konto steht am Auszug selbst; das Jahr kommt aus den Buchungen des Auszugs
   (exakt, ueber statementId) und faellt nur ersatzweise auf das Hochladedatum zurueck.
   Ein Auszug ueber zwei Jahre erscheint bewusst unter BEIDEN. */
function financeStatementYears(s){
  const set=new Set(financeTransactions.filter(t=>t.statementId===s.id).map(t=>financeYearOfDate(t.bookingDate)).filter(Boolean));
  if(!set.size){const u=financeYearOfDate(s&&s.uploadedAt);if(u)set.add(u);}
  return set;
}
function financeFilteredStatements(){
  let rows=financeStatements.slice();
  if(financeDetailFilterKonto!=='alle')rows=rows.filter(s=>(s.konto==='privat'?'privat':'geschaeftlich')===financeDetailFilterKonto);
  if(financeDetailFilterYear!=='alle')rows=rows.filter(s=>financeStatementYears(s).has(financeDetailFilterYear));
  return fdmExtraRows(rows,'kontoauszuege');
}
/* Die Jahresliste als reine Auskunft - die Auswahl daneben braucht sie ebenso wie die
   gemeinsame Leiste im Schalen-Block. */
function financeYearValues(){
  return [...new Set([
    ...financeTransactions.map(t=>financeYearOfDate(t.bookingDate)),
    ...financeReceiptsDetail.map(r=>financeReceiptYear(r)),
    ...financeStatements.map(s=>[...financeStatementYears(s)]).reduce((a,b)=>a.concat(b),[])
  ].filter(Boolean))].sort((a,b)=>b.localeCompare(a));
}
function financeYearSelectHTML(){
  const vals=financeYearValues();
  if(financeDetailFilterYear!=='alle'&&!vals.includes(financeDetailFilterYear))financeDetailFilterYear='alle';
  return `<label>Jahr <select onchange="window.__financeFilterYear(this.value)"><option value="alle" ${financeDetailFilterYear==='alle'?'selected':''}>Alle</option>${vals.map(y=>`<option value="${escAttr(y)}" ${financeDetailFilterYear===y?'selected':''}>${esc(y)}</option>`).join('')}</select></label>`;
}
function financeBookingListName(kind){
  const id=kind==='xlsx'?'finBuchungslisteXlsx':'finBuchungslistePdf';
  try{if(typeof window.__fnTplName==='function'){const n=window.__fnTplName(id,{});if(n)return n;}}catch(_e){}
  return `${fileTimestamp()} ${financeOfficeCompanyName()} Buchungsliste`;
}
function financeBookingStatusText(t){
  return t&&t.isPrivateSuspect?'Privatverdacht':(t&&t.status?t.status:'offen');
}

async function financeBookingListPdfBytes(items){
  if(typeof PDFLib==='undefined')throw new Error('PDF-Bibliothek nicht geladen.');
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.43,.49,.54),ink=PDFLib.rgb(.08,.11,.14),line=PDFLib.rgb(.76,.82,.86),light=PDFLib.rgb(.92,.96,.98);
  const W=841.89,H=595.28,margin=40,tableW=W-margin*2,cols=[76,132,304,76,82,91],heads=['Datum','Empfänger/Sender','Zweck','Betrag','Konto','Status'];
  let page,y;
  function safe(s){return pdfSafeText(String(s==null?'':s));}
  function fitWord(word,font,size,maxW){let out=word;while(out.length>1&&font.widthOfTextAtSize(out,size)>maxW)out=out.slice(0,-1);return out;}
  function wrap(text,font,size,maxW,maxLines){const words=safe(text).split(/\s+/).filter(Boolean);let cur='',out=[];words.forEach(w=>{w=fitWord(w,font,size,maxW);const t=cur?cur+' '+w:w;if(font.widthOfTextAtSize(t,size)>maxW&&cur){out.push(cur);cur=w;}else cur=t;});if(cur)out.push(cur);if(!out.length)out=[''];return out.slice(0,maxLines||3);}
  function filterText(){return 'Filter: Konto '+(financeDetailFilterKonto==='alle'?'Alle':kontoLabel(financeDetailFilterKonto))+' · Status '+(financeDetailFilterStatus==='alle'?'Alle':financeDetailFilterStatus)+' · '+items.length+' Buchung(en)';}
  function footer(){const c=financeOfficeCompanyName();page.drawLine({start:{x:margin,y:31},end:{x:W-margin,y:31},thickness:.45,color:line});if(c)page.drawText(safe(c),{x:margin,y:19,size:7.5,font:reg,color:muted});}
  function header(){
    page=pdf.addPage([W,H]);y=H-42;footer();
    page.drawText('Buchungsliste',{x:margin,y,size:17,font:bold,color:blue});y-=16;
    page.drawText(safe('Stand: '+new Date().toLocaleDateString('de-DE')+' · '+filterText()),{x:margin,y,size:8.8,font:reg,color:muted});y-=22;
    page.drawRectangle({x:margin,y:y-22,width:tableW,height:25,color:light});
    page.drawLine({start:{x:margin,y:y+4},end:{x:W-margin,y:y+4},thickness:.7,color:line});
    page.drawLine({start:{x:margin,y:y-22},end:{x:W-margin,y:y-22},thickness:.7,color:line});
    let x=margin;heads.forEach((h,i)=>{page.drawText(safe(h),{x:x+4,y:y-9,size:8.4,font:bold,color:blue});if(i>0)page.drawLine({start:{x,y:y+4},end:{x,y:y-22},thickness:.45,color:line});x+=cols[i];});
    y-=29;
  }
  header();
  items.forEach((t,idx)=>{
    const vals=[t.bookingDate||'—',t.counterparty||'—',t.purpose||'',fmtEuroDetail(t.amount),kontoLabel(t.konto),financeBookingStatusText(t)];
    const lineSets=vals.map((v,i)=>wrap(v,reg,8,cols[i]-8,i===2?3:2));
    const rowH=Math.max(22,lineSets.reduce((m,l)=>Math.max(m,l.length),1)*9.4+9);
    if(y<42+rowH)header();
    const top=y+2,bottom=y-rowH+2;let x=margin;
    if(idx%2)page.drawRectangle({x:margin,y:bottom,width:tableW,height:rowH,color:PDFLib.rgb(.985,.99,.995)});
    lineSets.forEach((ls,i)=>{ls.forEach((ln,k)=>{const size=8,tx=i===3?x+cols[i]-4-reg.widthOfTextAtSize(ln,size):x+4;page.drawText(ln,{x:tx,y:y-10-(k*9.4),size,font:reg,color:ink});});if(i>0)page.drawLine({start:{x,y:top},end:{x,y:bottom},thickness:.35,color:PDFLib.rgb(.86,.9,.93)});x+=cols[i];});
    page.drawLine({start:{x:margin,y:bottom},end:{x:W-margin,y:bottom},thickness:.5,color:line});
    y-=rowH;
  });
  return await pdf.save({useObjectStreams:false});
}

function financeBookingListXlsxBytes(items){
  if(typeof phase4ZipStore!=='function')throw new Error('Excel-Baustein nicht verfügbar.');
  const enc=new TextEncoder();
  const escXml=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const col=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
  const cell=(r,c,v,s=0)=>`<c r="${col(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
  const rows=[['Datum','Empfänger/Sender','Zweck','Betrag','Konto','Status']];
  items.forEach(t=>rows.push([t.bookingDate||'',t.counterparty||'',t.purpose||'',fmtEuroDetail(t.amount),kontoLabel(t.konto),financeBookingStatusText(t)]));
  const rowsXml=rows.map((row,ri)=>`<row r="${ri+1}">${row.map((v,ci)=>cell(ri+1,ci,v,ri===0?1:0)).join('')}</row>`).join('');
  const cols='<cols><col min="1" max="1" width="14" customWidth="1"/><col min="2" max="2" width="32" customWidth="1"/><col min="3" max="3" width="70" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/><col min="5" max="6" width="18" customWidth="1"/></cols>';
  const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+cols+'<sheetData>'+rowsXml+'</sheetData></worksheet>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Buchungsliste" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return phase4ZipStore([{name:'[Content_Types].xml',data:enc.encode(ct)},{name:'_rels/.rels',data:enc.encode(rootRels)},{name:'xl/workbook.xml',data:enc.encode(wb)},{name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},{name:'xl/styles.xml',data:enc.encode(styles)},{name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}]);
}

// ===== Kontoauszuege: Upload + clientseitiges Parsen (CSV/XLSX zuverlaessig, PDF bestmoeglich
// per OCR mit anschliessender manueller Pruefung - siehe Kommentar bei financeParsePdfStatement) =====

// Deutsche Bank-CSV-/XLSX-Exporte verwenden sehr unterschiedliche Spaltennamen je Bank (Sparkasse,
// Volksbank, DKB, comdirect, ...) - statt eines starren XLSX.header()-Exakt-Treffers (siehe
// extractAddresses) wird hier je Zielfeld eine Aliasliste gegen die erkannte Kopfzeile geprueft.
// Werte sind bereits im norm()-Zielformat notiert (NFD-Diakritika-Streifung, nicht die deutsche
// ae/oe/ue-Transliteration - ä wird zu "a", nicht "ae"; Sonderzeichen wie "/" werden zu Leerzeichen)
// - siehe norm() weiter oben im Hauptskript. Direkt gegen echte Beispiele verifiziert
// (norm('Empfänger/Zahlungspflichtiger')==='empfanger zahlungspflichtiger').
const FINANCE_COLUMN_ALIASES={
  bookingDate:['buchungstag','buchungsdatum','datum','valuta','valutadatum'],
  counterparty:['empfanger','zahlungspflichtiger','empfanger zahlungspflichtiger','name','begunstigter zahlungspflichtiger','auftraggeber empfanger'],
  purpose:['verwendungszweck','buchungstext','vorgang','zweck'],
  amount:['betrag','betrag eur','umsatz']
};
// csvToRows() (csv-ods-export-script-v1) spaltet ausschliesslich an Kommas - deutsche Bank-CSV-
// Exporte (Sparkasse, Volksbank, DKB, comdirect, ...) verwenden aber ueberwiegend Semikolon als
// Trennzeichen (Excel-Standardgebietsschema DE). Statt csvToRows() zu aendern (wird an anderer
// Stelle bereits fest auf Komma verifiziert, z.B. Adressverzeichnis-Reimport) hier eine eigene,
// trennzeichen-parametrisierte Kopie derselben Zeichen-fuer-Zeichen-Logik.
function financeDetectDelimiter(text){
  const firstLine=String(text||'').split(/\r?\n/)[0]||'';
  const semis=(firstLine.match(/;/g)||[]).length,commas=(firstLine.match(/,/g)||[]).length;
  return semis>commas?';':',';
}
function financeCsvToRows(text,delimiter){
  const rows=[];let row=[],cell='',inQuotes=false;
  const s=String(text||'').replace(/^﻿/,'');
  for(let i=0;i<s.length;i++){
    const ch=s[i];
    if(inQuotes){
      if(ch==='"'){if(s[i+1]==='"'){cell+='"';i++}else inQuotes=false}
      else cell+=ch;
    }else if(ch==='"'){inQuotes=true}
    else if(ch===delimiter){row.push(cell);cell=''}
    else if(ch==='\r'){if(s[i+1]!=='\n'){row.push(cell);cell='';rows.push(row);row=[]}}
    else if(ch==='\n'){row.push(cell);cell='';rows.push(row);row=[]}
    else cell+=ch;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row)}
  return rows;
}
function financeFindStatementHeaderRow(rows){
  for(let r=0;r<Math.min(rows.length,10);r++){
    const cells=(rows[r]||[]).map(c=>norm(String(c??'')));
    const hasDate=cells.some(c=>FINANCE_COLUMN_ALIASES.bookingDate.includes(c));
    const hasAmount=cells.some(c=>FINANCE_COLUMN_ALIASES.amount.includes(c));
    if(hasDate&&hasAmount)return {r,cells};
  }
  return null;
}
function financeParseGermanAmount(v){
  if(v==null||v==='')return null;
  if(typeof v==='number')return v;
  const s=String(v).trim().replace(/\./g,'').replace(',','.').replace(/[^\d.\-]/g,'');
  const n=Number(s);
  return Number.isFinite(n)?n:null;
}
function financeParseGermanDate(v){
  if(v==null||v==='')return '';
  const s=String(v).trim();
  const m=s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;
  const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(iso)return iso[0];
  return s;
}
function financeRowsToTransactions(rows){
  const header=financeFindStatementHeaderRow(rows);
  if(!header)return null;
  const idx=(aliases)=>{for(const a of aliases){const i=header.cells.indexOf(a);if(i>=0)return i}return -1};
  const iDate=idx(FINANCE_COLUMN_ALIASES.bookingDate),iCounterparty=idx(FINANCE_COLUMN_ALIASES.counterparty),
    iPurpose=idx(FINANCE_COLUMN_ALIASES.purpose),iAmount=idx(FINANCE_COLUMN_ALIASES.amount);
  const out=[];
  for(let r=header.r+1;r<rows.length;r++){
    const row=rows[r]||[];
    const amount=iAmount>=0?financeParseGermanAmount(row[iAmount]):null;
    if(amount==null)continue;
    out.push({
      bookingDate:iDate>=0?financeParseGermanDate(row[iDate]):'',
      counterparty:iCounterparty>=0?String(row[iCounterparty]??'').trim():'',
      purpose:iPurpose>=0?String(row[iPurpose]??'').trim():'',
      amount,currency:'EUR'
    });
  }
  return out;
}

async function financeEnsureLocalOcr(){
  // Bevorzugt vom EIGENEN Server (/ocr-assets, s. ui-feinheiten-v162), CDN als Rückfall; die
  // Promise-Zwischenspeicher verhindern weiterhin doppeltes Laden bei parallelen Aufrufen.
  const oa=(typeof window.__ocrAssets==='function')?window.__ocrAssets():{primary:{tesseract:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',pdf:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',pdfWorker:'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'},fallback:null};
  const ladeScript=(url)=>new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src=url;s.async=true;
    s.onload=resolve;s.onerror=()=>reject(new Error(url+' konnte nicht geladen werden.'));
    document.head.appendChild(s);
  });
  let pdfWorkerSrc=oa.primary.pdfWorker;
  if(!window.pdfjsLib){
    if(!financeOcrScriptPromises.pdfjs){
      financeOcrScriptPromises.pdfjs=ladeScript(oa.primary.pdf).catch((e)=>{
        if(!oa.fallback)throw e;
        pdfWorkerSrc=oa.fallback.pdfWorker;
        return ladeScript(oa.fallback.pdf);
      });
    }
    await financeOcrScriptPromises.pdfjs;
  }
  if(window.pdfjsLib)window.pdfjsLib.GlobalWorkerOptions.workerSrc=pdfWorkerSrc;
  if(!window.Tesseract){
    if(!financeOcrScriptPromises.tesseract){
      financeOcrScriptPromises.tesseract=ladeScript(oa.primary.tesseract).catch((e)=>{
        if(!oa.fallback)throw e;
        return ladeScript(oa.fallback.tesseract);
      });
    }
    await financeOcrScriptPromises.tesseract;
  }
  if(!window.Tesseract)throw new Error('Die lokale OCR-Komponente ist nicht verfügbar.');
}

// Einfache Ein-Pass-OCR (im Unterschied zur mehrstufigen Hybrid-OCR der Rechnungslegung) - liest
// bei PDFs alle Seiten als Bild (bis max. 8, danach nur die ersten 8 - Kontoauszuege/Belege sind
// selten laenger), bei Bildern direkt. Bewusst kein Kontrast-Retry/Crop-Pass wie dort, um den
// Umfang dieser neuen, eigenstaendigen Funktion beherrschbar zu halten - Ergebnis bleibt fuer
// Rechnungsbelege (meist kurz, klar strukturiert) in der Praxis ausreichend, Nutzer kann erkannte
// Felder danach jederzeit manuell korrigieren.
async function financeOcrFile(file,onStage){
  /* onStage(etappe,seite,seiten) meldet den ECHTEN Arbeitsstand nach aussen (Statusleiste + Zeile).
     Optional - alle bisherigen Aufrufer ohne Callback laufen unveraendert weiter. */
  const rep=(stage,page,pages)=>{try{if(onStage)onStage(stage,page||0,pages||0);}catch(_e){}};
  rep('Texterkennung wird vorbereitet');
  await financeEnsureLocalOcr();
  // Angleichung an den optimierten OCR-Kern (Nutzerwunsch „an jeder Stelle"): (1) Textebene zuerst –
  // digitale Kontoauszüge/PDFs ohne Bild-OCR; (2) Worker-WIEDERVERWENDUNG über den gemeinsamen Pool
  // statt pro Datei einen neuen Worker zu erzeugen/terminieren.
  let text='';let slot=null;
  const acquire=window.__ocrAcquireSlot,release=window.__ocrReleaseSlot;
  const getWorker=async()=>{
    if(slot)return slot.worker;
    if(acquire){slot=await acquire();}else{slot={worker:await ((typeof window.__ocrCreateWorker==='function')?window.__ocrCreateWorker('deu+eng',1,{}):Tesseract.createWorker('deu+eng')),_own:true};}
    try{await slot.worker.setParameters({tessedit_pageseg_mode:'3',preserve_interword_spaces:'1',user_defined_dpi:'300'});}catch(_e){}
    return slot.worker;
  };
  try{
    if(file.type==='application/pdf'||/\.pdf$/i.test(file.name)){
      rep('PDF wird geöffnet');
      const buf=await file.arrayBuffer();
      const pdf=await window.pdfjsLib.getDocument({data:buf}).promise;
      const pageCount=Math.min(pdf.numPages,8);
      for(let p=1;p<=pageCount;p++){
        rep('Textebene wird geprüft',p,pageCount);
        const page=await pdf.getPage(p);
        let native='';try{const tc=await page.getTextContent();native=(tc.items||[]).map(it=>it.str).join(' ').replace(/\s+/g,' ').trim();}catch(_e){}
        /* Digitales PDF: Text steht schon drin, keine Bilderkennung noetig - das ist der schnelle Weg. */
        if(native.length>=100){rep('Text direkt übernommen',p,pageCount);text+=native+'\n';continue;}
        rep('Seite wird gerendert',p,pageCount);
        const viewport=page.getViewport({scale:2.4});
        const canvas=document.createElement('canvas');canvas.width=viewport.width;canvas.height=viewport.height;
        await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        rep('Texterkennung läuft',p,pageCount);
        const worker=await getWorker();
        const {data}=await worker.recognize(canvas);
        text+=(data.text||'')+'\n';
      }
    }else{
      rep('Bild wird vorbereitet');
      const bitmap=await createImageBitmap(file);
      const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
      canvas.getContext('2d').drawImage(bitmap,0,0);
      rep('Texterkennung läuft');
      const worker=await getWorker();
      const {data}=await worker.recognize(canvas);
      text=data.text||'';
    }
    return text;
  }finally{
    if(slot){if(slot._own){try{await slot.worker.terminate();}catch(_e){}}else if(release){release(slot);}}
  }
}

// Angelehnt an accInvoiceHeuristic (Rechnungslegung) - vereinfachte Feldextraktion per
// Label-Regex statt der dortigen umfangreicheren Garbled-Line-Filterung/Stoplisten-Logik.
/* V1.58.1 (V6): Feldextraktion aus der Rechnungslegung; die bisherige Fassung
   bleibt als Rueckfall darunter erhalten. */
function financeInvoiceHeuristic(text,file){
  if(typeof window.accInvoiceHeuristic==='function'){
    try{
      const name=String((file&&file.name)||''),ext=(name.split('.').pop()||'').toLowerCase();
      const r=window.accInvoiceHeuristic(String(text||''),{name,type:ext});
      const issuer=String(r.issuer||'').slice(0,120),invoiceNumber=String(r.invoiceNumber||''),
            invoiceDate=String(r.invoiceDate||''),total=(r.total==null?null:Number(r.total));
      /* Spalte "Felder erkannt": weiterhin der Anteil der vier Felder. */
      const confidence=(issuer?0.25:0)+(invoiceNumber?0.25:0)+(invoiceDate?0.25:0)+(total!=null?0.25:0);
      return {issuer,invoiceNumber,invoiceDate,total,confidence};
    }catch(e){console.warn('Rechnungslegungs-Erkennung nicht nutzbar, Rueckfall auf die einfache Feldsuche.',e);}
  }
  return financeInvoiceHeuristicLegacyV1581(text);
}
function financeInvoiceHeuristicLegacyV1581(text){
  const lines=String(text||'').split(/\n/).map(l=>l.trim()).filter(Boolean);
  const joined=lines.join('\n');
  const valueAfter=(re)=>{const m=joined.match(re);return m?m[1].trim():''};
  const issuerGuess=lines.find(l=>l.length>3&&l.length<60&&!/summe|rechnung|datum|betrag/i.test(l))||'';
  /* Nutzerbefund: als Rechnungsnummer stand „Seite" im Feld. Ursache: `[:\s]+` schluckt auch
     ZEILENUMBRUECHE - bei „Rechnungsnummer\nSeite 1 von 3" wurde das naechste Wort gegriffen.
     Jetzt (a) nur Leerzeichen/Doppelpunkt auf DERSELBEN Zeile, (b) eine Rechnungsnummer muss
     mindestens eine Ziffer enthalten, sonst gilt sie als nicht erkannt (lieber leer als falsch). */
  let invoiceNumber=valueAfter(/(?:rechnungs?-?nr\.?|rechnungsnummer|beleg-?nr\.?)[:\t ]*([A-Za-z0-9][A-Za-z0-9\-\/]*)/i);
  if(!/\d/.test(invoiceNumber))invoiceNumber='';
  const dateMatch=joined.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  const invoiceDate=dateMatch?`${dateMatch[3]}-${dateMatch[2].padStart(2,'0')}-${dateMatch[1].padStart(2,'0')}`:'';
  const amountMatches=[...joined.matchAll(/(?:gesamt(?:betrag)?|summe|zu\s*zahlen|rechnungsbetrag)[:\s]*€?\s*([\d.,]+)\s*€?/gi)];
  let total=null;
  if(amountMatches.length){
    const raw=amountMatches[amountMatches.length-1][1];
    total=financeParseGermanAmount(raw);
  }
  if(total==null){
    const anyAmount=[...joined.matchAll(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*€/g)];
    if(anyAmount.length)total=financeParseGermanAmount(anyAmount[anyAmount.length-1][1]);
  }
  const confidence=(issuerGuess?0.3:0)+(invoiceNumber?0.2:0)+(invoiceDate?0.2:0)+(total!=null?0.3:0);
  return {issuer:issuerGuess.slice(0,120),invoiceNumber,invoiceDate,total,confidence};
}

// ===== Zuordnung (Matching) - vereinfachte Variante von accMatchScore (Rechnungslegung):
// Betrag + Ausstellertext-Ueberlappung + Datumsnaehe, ohne die dortige Raten-/Sammelzahlungs-
// Kombinationssuche (accCombination) - fuer den realistischen Umfang eines kleinen Buero-Beleg-
// bestands (typischerweise Einzelbetraege) ausreichend. =====
function financeNormTokens(s){
  return String(s||'').toLowerCase().replace(/[^a-zäöüß0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>2&&!['gmbh','ag','ug','ev','kg','ohg','mbh','co'].includes(w));
}
function financeMatchScore(receipt,tx){
  if(tx.amount>=0)return -1; // nur ausgehende Buchungen kommen als Zahlung fuer einen Beleg infrage
  let score=0;
  if(receipt.totalAmount!=null){
    const diff=Math.abs(Math.abs(tx.amount)-Math.abs(receipt.totalAmount));
    if(diff<=0.02)score+=60;else if(diff<=Math.abs(receipt.totalAmount)*0.02)score+=40;
  }
  const a=new Set(financeNormTokens(receipt.issuer)),b=new Set(financeNormTokens(tx.counterparty+' '+tx.purpose));
  const overlap=[...a].filter(w=>b.has(w)).length;
  if(overlap)score+=Math.min(30,overlap*15);
  if(receipt.invoiceDate&&tx.bookingDate){
    const d1=new Date(receipt.invoiceDate),d2=new Date(tx.bookingDate);
    const days=Math.abs((d2-d1)/86400000);
    if(days<=3)score+=15;else if(days<=14)score+=8;else if(days<=45)score+=3;
  }
  if(receipt.invoiceNumber&&tx.purpose&&tx.purpose.includes(receipt.invoiceNumber))score+=25;
  return score;
}
function financeSuggestMatches(receipt){
  return financeTransactions
    .filter(t=>t.status!=='zugeordnet'||t.id===receipt.matchedTransactionId)
    .map(t=>({tx:t,score:financeMatchScore(receipt,t)}))
    .filter(x=>x.score>0)
    .sort((a,b)=>b.score-a.score)
    .slice(0,8);
}

// ===== Rendering =====

function financeStatementStatusLabel(s){
  if(!s)return '—';
  if(s.parseStatus==='done')return 'erkannt';
  if(s.parseStatus==='failed')return 'Fehler';
  return 'bereit für KI';
}
function financeStatementStatusClass(s){
  if(!s)return 'ignoriert';
  if(s.parseStatus==='done')return 'zugeordnet';
  if(s.parseStatus==='failed')return 'offen';
  return 'ignoriert';
}

function financeKontoauszuegeTabHTML(){
  const sichtbareAuszuege=financeFilteredStatements();
  const rows=sichtbareAuszuege.length?sichtbareAuszuege.map(s=>{
    if(s.id===financeEditStatementId){
      return `<tr>
        <td class="finance-select-col"></td>
        <td class="fin-col-wide"><input id="fesFilename" class="finance-edit-input" value="${escAttr(s.filename||'')}"></td>
        <td><select id="fesKonto" class="finance-edit-input"><option value="geschaeftlich"${s.konto!=='privat'?' selected':''}>Geschäftlich</option><option value="privat"${s.konto==='privat'?' selected':''}>Privat</option></select></td>
        <td colspan="2" style="color:var(--muted);font-size:11px">Dateiname &amp; Kontotyp bearbeiten</td>
        <td style="white-space:nowrap"><button type="button" class="btn" onclick="window.__financeSaveStatement('${escAttr(s.id)}')">Speichern</button> <button type="button" class="btn secondary" onclick="window.__financeCancelEdit()">Abbrechen</button></td>
      </tr>`;
    }
    return `<tr>
    ${financeBulkCheckbox('kontoauszuege',s.id)}
    <td class="fin-col-wide"><a href="/api/finance/statements/${escAttr(s.id)}/file" target="_blank" rel="noopener">${esc(s.filename)}</a></td><td>${kontoLabel(s.konto)}</td>
    <td><span class="finance-status-chip finance-status-${financeStatementStatusClass(s)}">${esc(financeStatementStatusLabel(s))}</span></td>
    <td>${esc((s.uploadedAt||'').slice(0,16).replace('T',' '))}</td>
    <td style="white-space:nowrap"><button type="button" class="btn light" onclick="window.__financeAiStatement('${escAttr(s.id)}')">KI-Analyse</button> <button type="button" class="btn light" onclick="window.__financeEditStatement('${escAttr(s.id)}')">Bearbeiten</button> <button type="button" class="btn danger" onclick="window.__financeDeleteStatement('${escAttr(s.id)}')">Löschen</button></td>
  </tr>`;
  }).join(''):(financeStatements.length?'<tr><td colspan="6" class="calmini-agenda-empty">Keine Kontoauszüge im aktuellen Filter.</td></tr>':'<tr><td colspan="6" class="calmini-agenda-empty">Noch keine Kontoauszüge hochgeladen.</td></tr>');
  return `<div class="finance-upload-zone">
    <p style="margin:0 0 8px;color:var(--muted)">Kontoauszug/Umsatzübersicht hochladen. CSV/XLSX werden automatisch in Buchungszeilen zerlegt. PDF-Kontoauszüge werden zunächst nur gespeichert; die Buchungszeilen entstehen erst über „KI-Analyse“ oder „KI-Analyse (Gesamt)“.</p>
    <div class="review-grid" style="grid-template-columns:auto 1fr;align-items:center;max-width:420px;margin:0 auto 10px">
      <label style="text-align:right;margin-right:8px">Konto</label>
      <select id="financeStatementKonto"><option value="geschaeftlich">Geschäftlich</option><option value="privat">Privat</option></select>
    </div>
    <label class="btn">Datei auswählen<input type="file" hidden multiple accept=".csv,.xlsx,.xlsm,.pdf,text/csv,application/pdf" onchange="window.__financeUploadStatement(this)"></label>
  </div>
  <div class="finance-filter-row">
    <label>Konto <select onchange="window.__financeFilterKonto(this.value)">
      <option value="alle" ${financeDetailFilterKonto==='alle'?'selected':''}>Alle</option>
      <option value="geschaeftlich" ${financeDetailFilterKonto==='geschaeftlich'?'selected':''}>Geschäftlich</option>
      <option value="privat" ${financeDetailFilterKonto==='privat'?'selected':''}>Privat</option>
    </select></label>
    ${financeYearSelectHTML()}
    <button type="button" class="btn light" onclick="window.__financeAiAnalyzeAllStatements()" ${sichtbareAuszuege.length?'':'disabled'}>KI-Analyse (Gesamt)</button>
  </div>
  ${financeBulkControls('kontoauszuege')}
  <div class="finance-detail-table-wrap"><table class="finance-detail-table"><thead><tr><th class="finance-select-col"></th><th class="fin-col-wide">Datei</th><th>Konto</th><th>Status</th><th>Hochgeladen</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function financeBelegeTabHTML(){
  const filteredReceipts=financeFilteredReceipts();
  const stampable=filteredReceipts.filter(r=>r.matchedTransactionId).length;
  const rows=filteredReceipts.length?filteredReceipts.map(r=>{
    if(r.id===financeEditReceiptId){
      return `<tr>
      <td class="finance-select-col"></td>
      <td class="fin-col-wide"><a href="/api/finance/receipts/${escAttr(r.id)}/file" target="_blank">${esc(r.filename)}</a></td>
      <td><input id="ferIssuer" class="finance-edit-input" value="${escAttr(r.issuer||'')}"></td>
      <td><input id="ferAmount" class="finance-edit-input" style="max-width:90px" value="${escAttr(r.totalAmount!=null?String(r.totalAmount).replace('.',','):'')}" placeholder="12,34"></td>
      <td><input id="ferDate" type="date" class="finance-edit-input" value="${escAttr(r.invoiceDate||'')}"></td>
      <td><input id="ferNum" class="finance-edit-input" value="${escAttr(r.invoiceNumber||'')}" placeholder="optional"></td>
      <td colspan="2" style="color:var(--muted);font-size:11px">Aussteller, Betrag, Datum und Rechnungsnummer korrigieren</td>
      <td><div class="finance-receipts-actions"><button type="button" class="btn" onclick="window.__financeSaveReceipt('${escAttr(r.id)}')">Speichern</button><button type="button" class="btn secondary" onclick="window.__financeCancelEdit()">Abbrechen</button></div></td>
    </tr>`;
    }
    const matchTx=financeTransactions.find(t=>t.id===r.matchedTransactionId);
    return `<tr>
      ${financeBulkCheckbox('belege',r.id)}
      <td class="fin-col-wide"><a href="/api/finance/receipts/${escAttr(r.id)}/file" target="_blank">${esc(r.filename)}</a></td>
      <td>${esc(r.issuer||'—')}</td>
      <td>${fmtEuroDetail(r.totalAmount)}</td>
      <td>${esc(r.invoiceDate||'—')}</td>
      <td>${esc(r.invoiceNumber||'—')}</td>
      <td data-fin-ocr-cell="${escAttr(r.id)}">${financeOcrJobs.has(r.id)?'<span class="fin-busy">'+esc(financeOcrStageText(financeOcrJobs.get(r.id)))+'</span>':(r.ocrStatus==='processing'?'⏳ Texterkennung läuft …':r.ocrStatus==='failed'?'⚠ Texterkennung fehlgeschlagen':(r.confidence?Math.round(r.confidence*100)+' %':'—'))}</td>
      <td>${matchTx?esc((matchTx.bookingDate||'')+' · '+fmtEuroDetail(matchTx.amount)):'<span class="finance-status-chip finance-status-offen">nicht zugeordnet</span>'}</td>
      <td><div class="finance-receipts-actions">
        <button type="button" class="btn light" onclick="window.__financeOpenMatchPicker('${escAttr(r.id)}')">Zuordnen</button>
        <button type="button" class="btn light" onclick="window.__financeAiMatchReceipt('${escAttr(r.id)}')" title="KI-Zuordnung zu einer passenden Buchung anhand der Belegdaten und Buchungskandidaten">KI-Zuordnung</button>
        <button type="button" class="btn light" onclick="window.__financeStampReceipt('${escAttr(r.id)}')" ${r.matchedTransactionId?'':'disabled'}>Stempel-PDF</button>
        <button type="button" class="btn light" onclick="window.__financeAiReceipt('${escAttr(r.id)}')" title="KI-Analyse der Originaldatei (Bild/PDF) – erkennt Aussteller/Betrag/Datum zuverlässiger als OCR">KI-Analyse</button>
        <button type="button" class="btn light" onclick="window.__financeEditReceipt('${escAttr(r.id)}')">Bearbeiten</button>
        <button type="button" class="btn danger" onclick="window.__financeDeleteReceipt('${escAttr(r.id)}')">Löschen</button>
      </div></td>
    </tr>`;
  }).join(''):'<tr><td colspan="9" class="calmini-agenda-empty">Keine Belege im aktuellen Filter.</td></tr>';
  return `<div class="finance-upload-zone">
    <p style="margin:0 0 8px;color:var(--muted)">Belege/Rechnungen hochladen (PDF, PNG, JPG - beliebig viele auf einmal). Aussteller/Betrag/Datum werden automatisch per lokaler OCR erkannt.</p>
    <label class="btn">Dateien auswählen<input type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*" onchange="window.__financeUploadReceipts(this)"></label>
  </div>
  ${financeDetailFilterBuchung?`<div class="finance-bulk-row">Gezeigt werden nur die Belege zu einer ausgewählten Buchung. <button type="button" onclick="window.__financeClearBuchungFilter()">Alle Belege zeigen</button></div>`:''}
  <div class="finance-filter-row">
    ${financeYearSelectHTML()}
    <button type="button" class="btn light" onclick="window.__financeAiAnalyzeAllReceipts()" ${filteredReceipts.length?'':'disabled'}>KI-Analyse (Gesamt)</button>
    <button type="button" class="btn light" onclick="window.__financeAiMatchReceipts()">KI-Zuordnung (Gesamt)</button>
    <button type="button" class="btn light" onclick="window.__financeExportReceiptCollectionPdf()" ${stampable?'':'disabled'}>Belegesammlung (PDF)</button>
    <button type="button" class="btn light" onclick="window.__financeExportReceiptCollectionXlsx()" ${stampable?'':'disabled'}>Belegesammlung (Excel)</button>
  </div>
  ${financeBulkControls('belege')}
  <div class="finance-detail-table-wrap"><table class="finance-detail-table finance-receipts-table"><colgroup><col style="width:30px"><col style="width:15%"><col style="width:17%"><col style="width:6%"><col style="width:7%"><col style="width:8%"><col style="width:7%"><col style="width:10%"><col style="width:22%"></colgroup><thead><tr><th class="finance-select-col"></th><th class="fin-col-wide">Datei</th><th>Aussteller</th><th>Betrag</th><th>Datum</th><th>Rechnungsnr.</th><th title="Wie vollständig die vier Felder Aussteller, Rechnungsnummer, Datum und Betrag erkannt wurden – KEIN Fortschritt der Texterkennung. Während der Erkennung steht hier der laufende Arbeitsschritt.">Felder erkannt</th><th>Zugeordnete Buchung</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function financeBuchungenTabHTML(){
  let rows=financeFilteredTransactions();
  const belegZahl=financeReceiptsByTransaction();
  const belegZelle=t=>{
    const n=belegZahl.get(String(t.id))||0;
    return n
      ? `<td><button type="button" class="finance-status-chip finance-status-zugeordnet finance-beleg-marke" onclick="window.__financeShowReceiptsFor('${escAttr(t.id)}')" title="Diese Belege im Reiter „Belege“ zeigen">${n} Beleg${n>1?'e':''}</button></td>`
      : `<td><span class="finance-status-chip finance-status-offen">fehlt</span></td>`;
  };
  const body=rows.length?rows.map(t=>{
    const status=`<span class="finance-status-chip finance-status-${t.status==='zugeordnet'?'zugeordnet':t.status==='ignoriert'?'ignoriert':'offen'}">${esc(t.status)}</span>${t.isPrivateSuspect?' <span title="'+escAttr(t.privateReason||'')+'">🔒 privat?</span>':''}`;
    if(t.id===financeEditTransactionId)return `<tr class="fin-edit-row ${t.isPrivateSuspect?'finance-private-suspect':''}">
      <td class="finance-select-col"></td>
      <td><input id="fetDate" type="date" class="finance-edit-input" value="${escAttr(t.bookingDate||'')}"></td>
      <td><input id="fetCounterparty" class="finance-edit-input" value="${escAttr(t.counterparty||'')}"></td>
      <td class="fin-col-wide"><textarea id="fetPurpose" class="finance-edit-input" rows="2" style="min-width:280px">${esc(t.purpose||'')}</textarea></td>
      <td><input id="fetAmount" class="finance-edit-input" style="max-width:110px;text-align:right" value="${escAttr(t.amount!=null?String(t.amount).replace('.',','):'')}" placeholder="12,34"></td>
      <td><select id="fetKonto" class="finance-edit-input"><option value="geschaeftlich" ${t.konto!=='privat'?'selected':''}>Geschäftlich</option><option value="privat" ${t.konto==='privat'?'selected':''}>Privat</option></select></td>
      <td>${status}</td>
      <td></td>
      <td><div class="fin-edit-actions"><button type="button" class="btn" onclick="window.__financeSaveTransaction('${escAttr(t.id)}')">Speichern</button><button type="button" class="btn secondary" onclick="window.__financeCancelEdit()">Abbrechen</button></div></td>
    </tr>`;
    return `<tr class="${t.isPrivateSuspect?'finance-private-suspect':''}">
      ${financeBulkCheckbox('buchungen',t.id)}
      <td>${esc(t.bookingDate||'—')}</td>
      <td>${esc(t.counterparty||'—')}</td>
      <td class="fin-col-wide">${esc((t.purpose||'').slice(0,80))}</td>
      <td style="text-align:right">${fmtEuroDetail(t.amount)}</td>
      <td>${kontoLabel(t.konto)}</td>
      <td>${status}</td>
      ${belegZelle(t)}
      <td style="white-space:nowrap">
        <button type="button" class="btn light" onclick="window.__financeTogglePrivate('${escAttr(t.id)}')">${t.isPrivateSuspect?'Nicht privat':'Als privat markieren'}</button>
        <button type="button" class="btn light" onclick="window.__financeEditTransaction('${escAttr(t.id)}')">Bearbeiten</button>
        <button type="button" class="btn danger" onclick="window.__financeDeleteTransaction('${escAttr(t.id)}')">Löschen</button>
      </td>
    </tr>`;
  }).join(''):'<tr><td colspan="9" class="calmini-agenda-empty">Keine Buchungen vorhanden.</td></tr>';
  return `<div class="finance-filter-row">
    <label>Konto <select onchange="window.__financeFilterKonto(this.value)">
      <option value="alle" ${financeDetailFilterKonto==='alle'?'selected':''}>Alle</option>
      <option value="geschaeftlich" ${financeDetailFilterKonto==='geschaeftlich'?'selected':''}>Geschäftlich</option>
      <option value="privat" ${financeDetailFilterKonto==='privat'?'selected':''}>Privat</option>
    </select></label>
    ${financeYearSelectHTML()}
    <label>Status <select onchange="window.__financeFilterStatus(this.value)">
      <option value="alle" ${financeDetailFilterStatus==='alle'?'selected':''}>Alle</option>
      <option value="offen" ${financeDetailFilterStatus==='offen'?'selected':''}>Offen</option>
      <option value="zugeordnet" ${financeDetailFilterStatus==='zugeordnet'?'selected':''}>Zugeordnet</option>
      <option value="privatverdacht" ${financeDetailFilterStatus==='privatverdacht'?'selected':''}>Privatverdacht</option>
    </select></label>
    <button type="button" class="btn light" onclick="window.__financeAiAnalyzeAllBookings()" ${rows.length?'':'disabled'}>KI-Analyse (Gesamt)</button>
    <button type="button" class="btn light" onclick="window.__financeDeriveCounterparties()" title="Empfänger/Sender aus dem Buchungstext (Zweck) ableiten – füllt leere Empfänger-Felder">Empfänger aus Zweck ableiten</button>
    <button type="button" class="btn light" onclick="window.__financeExportBookingListPdf()" ${rows.length?'':'disabled'}>Buchungsliste (PDF)</button>
    <button type="button" class="btn light" onclick="window.__financeExportBookingListXlsx()" ${rows.length?'':'disabled'}>Buchungsliste (Excel)</button>
    <button type="button" class="btn light" onclick="window.__financeAiFlagPrivate()">KI: private Buchungen vorschlagen</button>
    <button type="button" class="btn danger" onclick="window.__financeDeleteAllPrivateSuspects()">Als privat markierte löschen</button>
  </div>
  ${financeBulkControls('buchungen')}
  <div class="finance-detail-table-wrap"><table class="finance-detail-table"><thead><tr><th class="finance-select-col"></th><th>Datum</th><th>Empfänger/Sender</th><th class="fin-col-wide">Zweck</th><th>Betrag</th><th>Konto</th><th>Status</th><th>Beleg</th><th></th></tr></thead><tbody>${body}</tbody></table></div>`;
}

async function renderFinanceDetailModal(){
  if((fdmMobile()&&FDM.root)||(FDM.form&&fdmOwned()))return fdmRequestRender();
  document.getElementById('modalTitle').textContent='Finanzen – Detailliste (Buchhaltung)';
  /* V212: Steht schon etwas im Speicher, wird SOFORT gezeichnet - kein „Lädt …" beim
     Reiterwechsel. Der Abgleich laeuft danach im Hintergrund und zeichnet nur nach,
     wenn sich tatsaechlich etwas geaendert hat. */
  const warmerStand=financeDatenStand>0;
  if(!warmerStand){
    document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">Lädt …</div>';
    try{await loadFinanceDetailData()}catch(error){document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">'+esc(error.message)+'</div><button type="button" class="btn" onclick="window.openFinanceDetailModal()">Erneut laden</button>';return}
  }
  const tabs=[['buchungen','Buchungen'],['kontoauszuege','Kontoauszüge'],['belege','Belege']];
  const body=financeDetailTab==='kontoauszuege'?financeKontoauszuegeTabHTML():financeDetailTab==='belege'?financeBelegeTabHTML():financeBuchungenTabHTML();
  document.getElementById('modalBody').innerHTML=`<div class="finance-detail-view">
    <div class="finance-detail-tabs">${tabs.map(([id,label])=>`<button type="button" class="btn light ${financeDetailTab===id?'active':''}" onclick="window.__financeDetailTab('${id}')">${label}</button>`).join('')}</div>
    ${financeBarHTML()}
    ${body}
  </div>`;
  financeRefreshBar();
  if(warmerStand)financeAbgleichen();
}

window.openFinanceDetailModal=function(){
  if(fdmMobile())return fdmOpen();
  document.getElementById('modal').classList.remove('hidden');
  renderFinanceDetailModal();
};
/* Punkt 2: Wer einen Reiter von Hand waehlt, will die ganze Liste sehen. Der Belegfilter
   gilt nur fuer den einen Sprung aus einer Buchung heraus. */
window.__financeDetailTab=function(id){financeDetailTab=id;financeDetailFilterBuchung='';renderFinanceDetailModal();};
/* Punkt 2: Aus einer Buchung in ihre Belege springen. Bewusst NICHT ueber __financeDetailTab -
   der wuerde den gerade gesetzten Filter sofort wieder wegwerfen. Das Jahr faellt dabei auf
   „Alle" zurueck, sonst koennte der gesuchte Beleg durch den Jahresfilter fallen und die
   Marke fuehrte auf eine leere Liste. */
window.__financeShowReceiptsFor=function(txId){
  financeDetailFilterBuchung=String(txId||'');
  financeDetailFilterYear='alle';
  financeDetailTab='belege';
  if(typeof window.__bfReiterMarkieren==='function')window.__bfReiterMarkieren('belege');
  renderFinanceDetailModal();
};
window.__financeClearBuchungFilter=function(){
  financeDetailFilterBuchung='';
  renderFinanceDetailModal();
};
/* Punkt 3: „Was liegt an" zaehlt ueber DIESELBE Ladefunktion und dieselben Listen wie die
   Reiter selbst. Kein zweiter Weg zu den Daten - sonst waere der Ueberblick eine zweite
   Quelle, die frueher oder spaeter etwas anderes sagt als die Liste darunter.
   „bereit für KI" wird NICHT nachgebaut, sondern an derselben Beschriftung abgelesen,
   die auch in der Auszugsliste steht. */
window.__financeOffenZaehlen=async function(){
  await loadFinanceDetailData();
  /* V213: Die Uebersicht war mit drei Zahlen zu duenn. Alles Weitere kommt aus GENAU
     denselben Listen, die ohnehin geladen sind - keine einzige zusaetzliche Abfrage. */
  const mitBeleg=new Set(financeReceiptsDetail.map(r=>String(r&&r.matchedTransactionId||'')).filter(Boolean));
  const laufend=financeEntriesForMatch.filter(e=>e&&e.frequenz!=='einmalig');
  const jeRichtung=k=>laufend.filter(e=>e.kind===k).reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0);
  return {
    belegeOhneBuchung:financeReceiptsDetail.filter(r=>!(r&&r.matchedTransactionId)).length,
    buchungenOhneBeleg:financeTransactions.filter(t=>!mitBeleg.has(String(t&&t.id))).length,
    auszuegeBereit:financeStatements.filter(s=>financeStatementStatusLabel(s)==='bereit für KI').length,
    belegeOcrFehler:financeReceiptsDetail.filter(r=>r&&r.ocrStatus==='failed').length,
    privatMarkiert:financeTransactions.filter(t=>t&&t.isPrivateSuspect).length,
    planungBilanz:jeRichtung('einnahme')-jeRichtung('ausgabe'),
    /* V215: vier weitere Arbeitsvorraete. Auch das ist reines Zaehlen ueber dieselben
       Listen - „unvollstaendig" heisst hier: es fehlt genau das Feld, das man von Hand
       nachtragen muesste. */
    belegeUnvollstaendig:financeReceiptsDetail.filter(r=>r&&(!String(r.issuer||'').trim()||r.totalAmount==null)).length,
    buchungenOhneGegenpart:financeTransactions.filter(t=>t&&!String(t.counterparty||'').trim()).length,
    auszuegeFehler:financeStatements.filter(s=>s&&s.parseStatus==='failed').length,
    planungOhneGegenpart:financeEntriesForMatch.filter(e=>e&&!String(e.partner||'').trim()).length,
    planungOhneDatum:financeEntriesForMatch.filter(e=>e&&e.frequenz==='einmalig'&&!String(e.datum||'').trim()).length,
    /* V214: Aggregate fuer die Verlaufsbilder. Auch das ist reines Zaehlen ueber die
       schon geladenen Listen - keine zusaetzliche Abfrage. */
    monate:financeMonatsverlauf(),
    buchungStatus:{
      offen:financeTransactions.filter(t=>t&&t.status!=='zugeordnet'&&t.status!=='ignoriert').length,
      zugeordnet:financeTransactions.filter(t=>t&&t.status==='zugeordnet').length,
      ignoriert:financeTransactions.filter(t=>t&&t.status==='ignoriert').length,
      privat:financeTransactions.filter(t=>t&&t.isPrivateSuspect).length
    },
    belegStand:{
      zugeordnet:financeReceiptsDetail.filter(r=>r&&r.matchedTransactionId).length,
      offen:financeReceiptsDetail.filter(r=>!(r&&r.matchedTransactionId)).length,
      fehler:financeReceiptsDetail.filter(r=>r&&r.ocrStatus==='failed').length
    },
    topAusgaben:laufend.filter(e=>e&&e.kind==='ausgabe')
      .map(e=>({posten:String(e.posten||'—'),betrag:Number(e.summeMonatlich)||0}))
      .sort((a,b)=>b.betrag-a.betrag).slice(0,5)
  };
};
/* V214: Einnahmen und Ausgaben je Monat, hoechstens die letzten sechs Monate MIT Daten.
   Bewusst aus den vorhandenen Buchungen und nicht aus dem Kalender: sonst zeigte die
   Uebersicht sechs leere Saeulen, wenn die Buchungen aelter sind. */
function financeMonatsverlauf(){
  const proMonat=new Map();
  for(const t of financeTransactions){
    const m=String(t&&t.bookingDate||'').slice(0,7);
    if(!/^\d{4}-\d{2}$/.test(m))continue;
    const e=proMonat.get(m)||{ein:0,aus:0};
    const b=Number(t.amount)||0;
    if(b>=0)e.ein+=b;else e.aus+=-b;
    proMonat.set(m,e);
  }
  return [...proMonat.keys()].sort().slice(-6).map(m=>({
    label:m.slice(5)+'/'+m.slice(2,4),ein:proMonat.get(m).ein,aus:proMonat.get(m).aus
  }));
}
/* Punkt 1: Die gemeinsame Filterleiste liegt in einem anderen Block. Gesetzt wird weiter
   ueber die vorhandenen __financeFilter*-Setzer; hier nur der lesende Gegenpart. Die
   Jahres-Ruecksetzung ist dieselbe wie in financeYearSelectHTML - ein Jahr ohne Daten
   darf in keiner der beiden Auswahlen stehenbleiben. */
window.__financeFilterState=function(){
  const jahre=financeYearValues();
  if(financeDetailFilterYear!=='alle'&&!jahre.includes(financeDetailFilterYear))financeDetailFilterYear='alle';
  return {konto:financeDetailFilterKonto,status:financeDetailFilterStatus,jahr:financeDetailFilterYear,jahre:jahre};
};
window.__financeFilterKonto=function(v){financeDetailFilterKonto=v;renderFinanceDetailModal();};
window.__financeFilterStatus=function(v){financeDetailFilterStatus=v;renderFinanceDetailModal();};
window.__financeFilterYear=function(v){financeDetailFilterYear=v||'alle';renderFinanceDetailModal();};
window.__financeBulkToggle=function(kind,id,checked){
  const set=financeBulkSet(kind);
  id=String(id||'');
  if(!id)return;
  if(checked)set.add(id);else set.delete(id);
  const row=document.querySelector('.finance-bulk-row .finance-bulk-count');
  if(row){
    const ids=financeVisibleIds(kind),selected=ids.filter(x=>set.has(x)).length;
    row.textContent=selected+' von '+ids.length+' ausgewählt';
  }
};
window.__financeBulkSelectAll=function(kind){
  const set=financeBulkSet(kind);
  financeVisibleIds(kind).forEach(id=>set.add(String(id)));
  renderFinanceDetailModal();
};
/* Punkt 5: Die Sammelauswahl gab es bisher OHNE jede Aktion - Haekchen, die nichts bewirkten.
   Hier bekommt sie ihren Zweck. Geloescht wird ueber genau dieselben Endpunkte wie beim
   Loeschen einer einzelnen Zeile, die Rueckfrage nennt ausdruecklich die Anzahl.
   Bewusst nur, was ausgewaehlt UND sichtbar ist: sonst raeumt ein alter Haken etwas weg,
   das im aktuellen Filter gar nicht auf dem Schirm steht. */
window.__financeDeleteSelected=async function(kind){
  const set=financeBulkSet(kind);
  const sichtbar=new Set(financeVisibleIds(kind));
  const ids=[...set].filter(id=>sichtbar.has(id));
  const was=kind==='belege'?'Beleg(e)':kind==='kontoauszuege'?'Kontoauszug/Kontoauszüge':'Buchung(en)';
  if(!ids.length){toast('Nichts ausgewählt.');return}
  if(!confirm(`${ids.length} ${was} wirklich löschen? Das lässt sich nicht rückgängig machen.`))return;
  const pfad=kind==='belege'?'receipts':kind==='kontoauszuege'?'statements':'transactions';
  let ok=0;
  for(const id of ids){
    const res=await ffetch(`/api/finance/${pfad}/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
    if(res.ok){ok++;set.delete(id);}
  }
  toast(`${ok} von ${ids.length} gelöscht.`);
  await renderFinanceDetailModal();
};
window.__financeBulkClear=function(kind){
  const set=financeBulkSet(kind);
  financeVisibleIds(kind).forEach(id=>set.delete(String(id)));
  renderFinanceDetailModal();
};

// ===== Aktionen: Kontoauszüge =====

window.__financeUploadStatement=async function(input){
  const files=Array.from(input.files||[]);
  if(!files.length)return;
  const konto=document.getElementById('financeStatementKonto')?.value||'geschaeftlich';
  input.value='';
  for(const file of files){
  try{
    const buf=await file.arrayBuffer();
    const dataBase64=financeFileBase64(buf);
    const res=await ffetch('/api/finance/statements',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename:file.name,mimeType:file.type,dataBase64,konto})});
    if(!res.ok){toast('„'+file.name+'“ konnte nicht hochgeladen werden.');continue}
    const {statement}=await res.json();
    let transactions=null;
    if(/\.csv$/i.test(file.name)||file.type==='text/csv'){
      const text=new TextDecoder().decode(buf);
      transactions=financeRowsToTransactions(financeCsvToRows(text,financeDetectDelimiter(text)));
    }else if(/\.xlsx$|\.xlsm$/i.test(file.name)){
      const book=await XLSX.workbook(new File([buf],file.name,{type:file.type}));
      const rows=await XLSX.sheet(book,book.sheets[0]);
      transactions=financeRowsToTransactions(rows);
    }else if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
      transactions=null;
    }
    if(transactions&&transactions.length){
      const clean=financeDedupTransactions(transactions);
      await ffetch(`/api/finance/statements/${statement.id}/transactions`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({transactions:clean})});
      toast(`${clean.length} Buchungszeile(n) erkannt und übernommen.`);
    }else{
      toast(/\.pdf$/i.test(file.name)||file.type==='application/pdf'?'PDF bereit für KI-Erkennung.':'Es konnten keine Buchungszeilen automatisch erkannt werden - bitte im Bedarfsfall manuell prüfen.');
    }
  }catch(e){console.error(e);toast('Kontoauszug „'+file.name+'“ konnte nicht verarbeitet werden.');}
  }
  await renderFinanceDetailModal();
};

// PDF-Kontoauszuege haben kein einheitliches Tabellenformat - dieser bestmoegliche Zeilen-Parser
// sucht nach Zeilen im Muster "DD.MM.YYYY ... -123,45" (deutsches Datum + Betrag am Zeilenende,
// sehr verbreitetes Kontoauszugs-Layout). Ergebnis ist bewusst als Ausgangspunkt zur manuellen
// Nachbearbeitung gedacht, nicht als exakte Buchungszeilen-Erkennung wie bei CSV/XLSX.

window.__financeDeleteStatement=async function(id){
  if(!confirm('Diesen Kontoauszug und alle daraus erkannten Buchungszeilen wirklich löschen?'))return;
  const res=await ffetch(`/api/finance/statements/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
  if(!res.ok){toast('Löschen fehlgeschlagen.');return}
  toast('Kontoauszug gelöscht.');
  await renderFinanceDetailModal();
};
window.__financeEditStatement=function(id){ if(fdmMobile()&&fdmOwned()){FDM.id=id;FDM.kind='kontoauszuege';return fdmForm();} financeEditStatementId=id; financeEditReceiptId=null; financeEditTransactionId=null; renderFinanceDetailModal(); };
window.__financeCancelEdit=function(){ if(FDM.form&&fdmOwned())return fdmLeave(); financeEditStatementId=null; financeEditReceiptId=null; financeEditTransactionId=null; renderFinanceDetailModal(); };
window.__financeSaveStatement=async function(id){
  const st=(typeof financeStatements!=='undefined'?financeStatements:[]).find(x=>x.id===id);
  const filename=(document.getElementById('fesFilename')?.value||'').trim();
  const konto=(document.getElementById('fesKonto')?.value)==='privat'?'privat':'geschaeftlich';
  const res=await ffetch(`/api/finance/statements/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename:filename||(st&&st.filename)||'',konto})});
  if(!res.ok){toast('Änderung fehlgeschlagen.');return}
  financeEditStatementId=null; toast('Kontoauszug aktualisiert.'); await renderFinanceDetailModal();
};
window.__financeEditReceipt=function(id){ if(fdmMobile()&&fdmOwned()){FDM.id=id;FDM.kind='belege';return fdmForm();} financeEditReceiptId=id; financeEditStatementId=null; financeEditTransactionId=null; renderFinanceDetailModal(); };
window.__financeSaveReceipt=async function(id){
  const issuer=(document.getElementById('ferIssuer')?.value||'').trim();
  const raw=(document.getElementById('ferAmount')?.value||'').trim();
  const amt=raw===''?null:Number(raw.replace(/\./g,'').replace(',','.'));
  const date=(document.getElementById('ferDate')?.value||'').trim();
  const num=(document.getElementById('ferNum')?.value||'').trim();
  const res=await ffetch(`/api/finance/receipts/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({issuer,totalAmount:(amt!=null&&!isNaN(amt))?amt:null,invoiceDate:date,invoiceNumber:num})});
  if(!res.ok){toast('Änderung fehlgeschlagen.');return}
  financeEditReceiptId=null; toast('Beleg aktualisiert.'); await renderFinanceDetailModal();
};
function __financeAiCfg(){
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(c.provider))){toast('Für die KI-Erkennung ist keine KI-Direktverbindung konfiguriert (siehe KI-Einstellungen).');return null;}
  return c;
}
// Datei (Bild/PDF) als KI-Objekt {name,dataUrl,mime,data} laden – Format wie von providerCall erwartet.
async function financeFileToAiObj(url,name,fallbackMime){
  const fr=await ffetch(url,{credentials:'same-origin'});
  if(!fr||!fr.ok)return null;
  const blob=await fr.blob();
  const mime=blob.type||fallbackMime||'application/octet-stream';
  const dataUrl=await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(blob);});
  return {name:name||'beleg',mime,dataUrl:String(dataUrl),data:String(dataUrl).split(',')[1]||''};
}
// #178 KI-Analyse: schickt die ORIGINALDATEI (Bild/PDF) an das KI-Modell (Vision) – erkennt Beträge/
// Datum zuverlässiger als der lokale OCR-Text (Nutzerproblem: OCR las 1,13 € statt 10,58 €). Der
// OCR-Text wird als Zusatzkontext mitgegeben; bei Fehlern Rückfall auf reine Textauswertung.
window.__financeAiReceipt=async function(id){
  const c=__financeAiCfg(); if(!c)return false;
  const r=(typeof financeReceiptsDetail!=='undefined'?financeReceiptsDetail:[]).find(x=>x.id===id);
  financeSetKiBusy('Beleg wird per KI analysiert …');
  try{
    let text=''; try{const tr=await ffetch(`/api/finance/receipts/${encodeURIComponent(id)}/text`,{credentials:'same-origin'}); if(tr&&tr.ok){const j=await tr.json(); text=(j&&j.text)||'';}}catch(_e){}
    let fileObj=null; try{fileObj=await financeFileToAiObj(`/api/finance/receipts/${encodeURIComponent(id)}/file`,(r&&r.filename)||'beleg',r&&r.mimeType);}catch(_e){}
	    const schema={type:'object',additionalProperties:false,required:['issuer','totalAmount','invoiceDate','invoiceNumber'],properties:{issuer:{type:'string'},totalAmount:{type:['number','null']},invoiceDate:{type:'string'},invoiceNumber:{type:'string'}}};
    const prompt=window.__aiTpl('fin.receipt')+(text?('\n\nErgänzend der per OCR erkannte Text (kann Fehler enthalten – das Bild ist maßgeblich):\n'+String(text).slice(0,8000)):'');
    window.__aiModuleKey='receipts';
    let obj=null;
    try{ obj=await window.providerCall(prompt,schema,fileObj?Object.assign({},c,{sendOriginalExcel:true}):c,fileObj?[fileObj]:[],'extract'); }
    catch(e1){
      if(!String(text).trim())throw e1;
      obj=await window.providerCall(window.__aiTpl('fin.receipt.text')+String(text).slice(0,12000),schema,c,[],'extract');
    }
    if(!obj){toast('KI-Auswertung ohne Ergebnis.');return false}
    const res=await ffetch(`/api/finance/receipts/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({issuer:String(obj.issuer||'').trim(),totalAmount:(obj.totalAmount==null||obj.totalAmount==='')?null:Number(obj.totalAmount),invoiceDate:String(obj.invoiceDate||'').trim(),invoiceNumber:String(obj.invoiceNumber||'').trim()})});
    if(!res.ok){toast('Übernahme fehlgeschlagen.');return false}
    toast('Beleg per KI-Analyse erkannt.'); await renderFinanceDetailModal();
    return true;
  }catch(e){console.error(e);toast('KI-Analyse fehlgeschlagen: '+(e.message||e));return false;}
  finally{financeSetKiBusy('');}
};
window.__financeAiStatement=async function(id){
  try{
    const c=__financeAiCfg(); if(!c)return 0;
    const st=(typeof financeStatements!=='undefined'?financeStatements:[]).find(x=>x.id===id); if(!st)return;
    toast('KI wertet den Kontoauszug aus – das kann einen Moment dauern …'); financeSetKiBusy('Kontoauszug wird analysiert …');
    const fr=await ffetch(`/api/finance/statements/${encodeURIComponent(id)}/file`,{credentials:'same-origin'});
    if(!fr||!fr.ok){toast('Datei konnte nicht geladen werden.');return}
    const blob=await fr.blob(); const file=new File([blob],st.filename||'auszug.pdf',{type:blob.type||'application/pdf'});
    let text=''; try{text=await financeOcrFile(file);}catch(_e){}
    let fileObj=null;
    try{
      const dataUrl=await new Promise((resolve,reject)=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result);rd.onerror=reject;rd.readAsDataURL(blob);});
      fileObj={name:st.filename||'kontoauszug.pdf',mime:blob.type||'application/pdf',dataUrl:String(dataUrl),data:String(dataUrl).split(',')[1]||''};
    }catch(_e){}
    if(!String(text).trim()&&!fileObj){toast('Kein Text und keine Originaldatei aus dem Kontoauszug gewinnbar.');return}
    const schema={type:'object',additionalProperties:false,required:['transactions'],properties:{transactions:{type:'array',items:{type:'object',additionalProperties:false,required:['bookingDate','purpose','counterparty','amount','currency'],properties:{bookingDate:{type:'string'},purpose:{type:'string'},counterparty:{type:'string'},amount:{type:'number'},currency:{type:'string'}}}}}};
    const prompt=window.__aiTpl('fin.statement')+`Datei: ${st.filename||'Kontoauszug'}\n\nOCR-TEXT (kann Umbrüche und Beträge fehlerhaft fragmentieren; bei PDF ist die Originaldatei maßgeblich):\n`+String(text).slice(0,18000);
    window.__aiModuleKey='statements';
    let obj=null;
    try{obj=await window.providerCall(prompt,schema,fileObj?Object.assign({},c,{sendOriginalExcel:true}):c,fileObj?[fileObj]:[],'extract');}
    catch(e1){obj=await window.providerCall(prompt,schema,c,[],'extract');}
    const tx=(obj&&Array.isArray(obj.transactions)?obj.transactions:[]).filter(t=>t&&t.amount!=null&&!isNaN(Number(t.amount)));
    if(!tx.length){toast('KI hat keine Buchungszeilen erkannt.');return 0}
    const payload=financeCleanStatementTransactions(tx.map(t=>({bookingDate:String(t.bookingDate||''),counterparty:String(t.counterparty||''),purpose:String(t.purpose||''),amount:Number(t.amount),currency:String(t.currency||'EUR')})));
    if(!payload.length){toast('KI-Auswertung enthielt nur Salden/Fragmente; keine Buchungszeilen übernommen.');return 0}
    const res=await ffetch(`/api/finance/statements/${encodeURIComponent(id)}/transactions`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({transactions:payload})});
    if(!res.ok){toast('Übernahme fehlgeschlagen.');return 0}
    toast(payload.length+' Buchungszeile(n) per KI erkannt und übernommen.'); await renderFinanceDetailModal();
    return payload.length;
  }catch(e){console.error(e);toast('KI-Auswertung fehlgeschlagen: '+(e.message||e));return 0;}
  finally{financeSetKiBusy('');}
};

window.__financeAiAnalyzeAllStatements=async function(){
  /* Punkt 1: Seit der Reiter filtert, muss auch die Gesamt-Analyse dem Filter folgen -
     sonst arbeitet der Knopf an Auszuegen, die gerade niemand sieht. */
  const targets=financeFilteredStatements();
  if(!targets.length){toast('Keine Kontoauszüge vorhanden.');return}
  if(!confirm(`${targets.length} Kontoauszug/Kontoauszüge werden per KI erneut ausgewertet. Bereits erkannte Zeilen dieser Auszüge werden ersetzt, damit keine Dopplungen entstehen. Fortfahren?`))return;
  let done=0,rows=0;
  for(const st of targets){
    const n=await window.__financeAiStatement(st.id);
    if(n>0){done++;rows+=n;}
    await loadFinanceDetailData();
  }
  toast(`${done} Kontoauszug/Kontoauszüge analysiert, ${rows} Buchungszeile(n) übernommen.`);
  await renderFinanceDetailModal();
};

function financeBookingsAnalysisSchema(){
  return {type:'object',additionalProperties:false,required:['updates','deletes'],properties:{
    updates:{type:'array',items:{type:'object',additionalProperties:false,required:['transactionId','counterparty','isPrivate','reason'],properties:{transactionId:{type:'string'},counterparty:{type:'string'},isPrivate:{type:'boolean'},reason:{type:'string'}}}},
    deletes:{type:'array',items:{type:'object',additionalProperties:false,required:['transactionId','reason'],properties:{transactionId:{type:'string'},reason:{type:'string'}}}}
  }};
}

window.__financeAiAnalyzeAllBookings=async function(){
  const c=__financeAiCfg(); if(!c)return;
  const candidates=financeFilteredTransactions().filter(t=>t.status!=='ignoriert');
  if(!candidates.length){toast('Keine Buchungen im aktuellen Filter.');return}
  if(!confirm(`${candidates.length} Buchung(en) im aktuellen Filter werden an ${providerLabel(c.provider)} übertragen (Datum, Empfänger/Zweck/Betrag/Konto/Status), um Empfänger/Sender zu verbessern, private Buchungen vorzuschlagen und offensichtliche OCR-Fragmente/Dubletten zu entfernen. Fortfahren?`))return;
  const payload=candidates.map(t=>({transactionId:t.id,bookingDate:t.bookingDate,counterparty:t.counterparty,purpose:t.purpose,amount:t.amount,konto:t.konto,status:t.status,isPrivateSuspect:!!t.isPrivateSuspect}));
  const prompt=window.__aiTpl('fin.bookings')+JSON.stringify(payload);
  financeSetKiBusy('Buchungsliste wird analysiert …');
  try{
    const obj=await providerCall(prompt,financeBookingsAnalysisSchema(),c,[],'extract',[]);
    const deleteIds=new Set((obj.deletes||[]).map(d=>String(d.transactionId||'')).filter(Boolean));
    let changed=0,privateMarked=0,counterparties=0,deleted=0;
    for(const u of obj.updates||[]){
      if(deleteIds.has(String(u.transactionId||'')))continue;
      const t=financeTransactions.find(x=>x.id===u.transactionId);
      if(!t)continue;
      const patch={};
      const cp=String(u.counterparty||'').replace(/\s+/g,' ').trim();
      if(cp&&cp!==String(t.counterparty||'').trim()){patch.counterparty=cp.slice(0,255);counterparties++;}
      if(u.isPrivate&&!t.isPrivateSuspect){patch.isPrivateSuspect=true;patch.privateReason=String(u.reason||'KI-Gesamtanalyse').slice(0,500);privateMarked++;}
      if(!Object.keys(patch).length)continue;
      const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(t.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(patch)});
      if(res.ok)changed++;
    }
    for(const d of obj.deletes||[]){
      const t=financeTransactions.find(x=>x.id===d.transactionId);
      if(!t)continue;
      const reason=String(d.reason||'').slice(0,500);
      if(!financeIsStatementNoise(t)&&!/dublett|doppelt|fragment|saldo|kontostand|abschluss|keine echte buchung/i.test(reason))continue;
      const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(t.id)}`,{method:'DELETE',credentials:'same-origin'});
      if(res.ok)deleted++;
    }
    toast(`${changed} Buchung(en) aktualisiert (${counterparties} Empfänger/Sender, ${privateMarked} Privatvorschlag/-vorschläge), ${deleted} offensichtliche OCR-Fragmente entfernt.`);
    await renderFinanceDetailModal();
  }catch(e){console.error(e);toast('KI-Gesamtanalyse fehlgeschlagen: '+(e.message||e));}
  finally{financeSetKiBusy('');}
};

window.__financeAiAnalyzeAllReceipts=async function(){
  const targets=financeFilteredReceipts();
  if(!targets.length){toast('Keine Belege im aktuellen Filter.');return}
  if(!confirm(`${targets.length} Beleg(e) im aktuellen Filter werden per KI anhand der Originaldateien analysiert. Fortfahren?`))return;
  let ok=0;
  for(const r of targets){
    if(await window.__financeAiReceipt(r.id))ok++;
    await loadFinanceDetailData();
  }
  toast(`${ok} Beleg(e) per KI analysiert.`);
  await renderFinanceDetailModal();
};

// ===== Aktionen: Buchungen =====

window.__financeEditTransaction=function(id){
  if(fdmMobile()&&fdmOwned()){FDM.id=id;FDM.kind='buchungen';return fdmForm();}
  financeEditTransactionId=id; financeEditStatementId=null; financeEditReceiptId=null; renderFinanceDetailModal();
};

window.__financeSaveTransaction=async function(id){
  const t=financeTransactions.find(x=>x.id===id);
  const rawAmount=(document.getElementById('fetAmount')?.value||'').trim();
  const amount=rawAmount===''?null:Number(rawAmount.replace(/\./g,'').replace(',','.'));
  if(amount==null||!Number.isFinite(amount)){toast('Bitte einen gültigen Betrag eingeben.');return}
  const payload={
    bookingDate:(document.getElementById('fetDate')?.value||'').trim(),
    counterparty:(document.getElementById('fetCounterparty')?.value||'').trim(),
    purpose:(document.getElementById('fetPurpose')?.value||'').trim(),
    amount,
    konto:(document.getElementById('fetKonto')?.value)==='privat'?'privat':'geschaeftlich'
  };
  const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok){toast('Änderung fehlgeschlagen.');return}
  financeEditTransactionId=null;
  toast('Buchung aktualisiert.');
  await renderFinanceDetailModal();
};

window.__financeTogglePrivate=async function(id){
  const t=financeTransactions.find(x=>x.id===id);
  if(!t)return;
  const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({isPrivateSuspect:!t.isPrivateSuspect,privateReason:t.isPrivateSuspect?'':'Manuell markiert'})});
  if(!res.ok){toast('Änderung fehlgeschlagen.');return}
  await renderFinanceDetailModal();
};

window.__financeDeleteTransaction=async function(id){
  if(!confirm('Diese Buchung wirklich löschen?'))return;
  const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
  if(!res.ok){toast('Löschen fehlgeschlagen.');return}
  toast('Buchung gelöscht.');
  await renderFinanceDetailModal();
};

// #179 Empfänger/Sender aus dem Buchungstext ableiten (für bestehende Buchungen mit leerem Feld).
window.__financeDeriveCounterparties=async function(){
  const targets=financeTransactions.filter(t=>!(t.counterparty&&String(t.counterparty).trim())&&(t.purpose&&String(t.purpose).trim()));
  if(!targets.length){toast('Keine Buchungen ohne Empfänger/Sender vorhanden.');return}
  let n=0;
  for(const t of targets){
    const cp=financeGuessCounterparty(t.purpose); if(!cp)continue;
    const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(t.id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({counterparty:cp})});
    if(res.ok)n++;
  }
  toast(n+' Empfänger/Sender aus dem Zweck abgeleitet'+(n<targets.length?' ('+(targets.length-n)+' unklar – bitte manuell)':'')+'.');
  await renderFinanceDetailModal();
};
window.__financeDeleteAllPrivateSuspects=async function(){
  const targets=financeTransactions.filter(t=>t.isPrivateSuspect);
  if(!targets.length){toast('Keine als privat markierten Buchungen vorhanden.');return}
  if(!confirm(`${targets.length} als privat markierte Buchung(en) wirklich löschen?`))return;
  let ok=0;
  for(const t of targets){
    const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(t.id)}`,{method:'DELETE',credentials:'same-origin'});
    if(res.ok)ok++;
  }
  toast(`${ok} von ${targets.length} Buchung(en) gelöscht.`);
  await renderFinanceDetailModal();
};
window.__financeExportBookingListPdf=async function(){
  try{
    const rows=financeFilteredTransactions();
    if(!rows.length){toast('Keine Buchungen im aktuellen Filter.');return}
    const bytes=await financeBookingListPdfBytes(rows);
    financeDownloadBlob(bytes,financeBookingListName('pdf')+'.pdf','application/pdf');
    toast('Buchungsliste als PDF erstellt.');
  }catch(e){console.error(e);toast('Buchungsliste-PDF fehlgeschlagen: '+(e.message||e));}
};
window.__financeExportBookingListXlsx=function(){
  try{
    const rows=financeFilteredTransactions();
    if(!rows.length){toast('Keine Buchungen im aktuellen Filter.');return}
    const bytes=financeBookingListXlsxBytes(rows);
    financeDownloadBlob(bytes,financeBookingListName('xlsx')+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Buchungsliste als Excel erstellt.');
  }catch(e){console.error(e);toast('Buchungsliste-Excel fehlgeschlagen: '+(e.message||e));}
};

// KI-gestuetzte Erkennung wahrscheinlich privater Buchungen - sendet bewusst NUR Empfaenger/Zweck/
// Betrag (keine Originaldateien, kein Kontoauszug-Volltext), gleiches Datenschutzprinzip wie
// accAiAssignV1578 bei der Rechnungslegung ("keine Original-PDFs übertragen").
function financePrivateFlagSchema(){
  return {type:'object',additionalProperties:false,required:['flags'],properties:{flags:{type:'array',items:{type:'object',additionalProperties:false,required:['transactionId','isPrivate','reason'],properties:{transactionId:{type:'string'},isPrivate:{type:'boolean'},reason:{type:'string'}}}}}};
}
window.__financeAiFlagPrivate=async function(){
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren und testen.');return}
  const candidates=financeTransactions.filter(t=>t.status!=='ignoriert');
  if(!candidates.length){toast('Keine Buchungen vorhanden.');return}
  if(!confirm(`${candidates.length} Buchung(en) (nur Empfänger/Zweck/Betrag, keine Originaldateien) werden an ${providerLabel(c.provider)} übertragen, um mögliche private Buchungen vorzuschlagen. Fortfahren?`))return;
  const prompt=window.__aiTpl('fin.private')+`${JSON.stringify(candidates.map(t=>({transactionId:t.id,counterparty:t.counterparty,purpose:t.purpose,amount:t.amount})))}`;
  financeSetKiBusy('Buchungen werden geprüft …');
  try{
    const obj=await providerCall(prompt,financePrivateFlagSchema(),c,[],'extract',[]);
    let flagged=0;
    for(const f of obj.flags||[]){
      if(!f.isPrivate)continue;
      const res=await ffetch(`/api/finance/transactions/${encodeURIComponent(f.transactionId)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({isPrivateSuspect:true,privateReason:f.reason||'KI-Vorschlag'})});
      if(res.ok)flagged++;
    }
    toast(`${flagged} Buchung(en) als möglich privat markiert - bitte prüfen und ggf. löschen.`);
    await renderFinanceDetailModal();
  }catch(e){console.error(e);toast('KI-Prüfung fehlgeschlagen: '+(e.message||e));}
  finally{financeSetKiBusy('');}
};

// ===== Aktionen: Belege =====

window.__financeUploadReceipts=async function(input){
  const files=[...(input.files||[])];
  if(!files.length)return;
  input.value='';
  for(const file of files){
    try{
      const buf=await file.arrayBuffer();
      const dataBase64=financeFileBase64(buf);
      const res=await ffetch('/api/finance/receipts',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename:file.name,mimeType:file.type,dataBase64})});
      if(!res.ok){toast(`„${file.name}“ konnte nicht hochgeladen werden.`);continue}
      const {receipt}=await res.json();
      financeOcrReceiptAsync(receipt.id,file);
    }catch(e){console.error(e);toast(`„${file.name}“ fehlgeschlagen: `+(e.message||e));}
  }
  toast(`${files.length} Datei(en) hochgeladen, OCR läuft im Hintergrund.`);
  await renderFinanceDetailModal();
};

async function financeOcrReceiptAsync(receiptId,file){
  financeOcrActive++;
  financeOcrSet(receiptId,{name:(file&&file.name)||'Beleg',stage:'Warten auf freien Erkenner',page:0,pages:0});
  try{
    await ffetch(`/api/finance/receipts/${receiptId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({ocrStatus:'processing'})});
    const text=await financeOcrFile(file,function(stage,page,pages){financeOcrSet(receiptId,{stage,page,pages});});
    financeOcrSet(receiptId,{stage:'Felder werden ausgewertet',page:0,pages:0});
    const fields=financeInvoiceHeuristic(text,file);
    await ffetch(`/api/finance/receipts/${receiptId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      issuer:fields.issuer,invoiceNumber:fields.invoiceNumber,invoiceDate:fields.invoiceDate,
      totalAmount:fields.total,confidence:fields.confidence,ocrStatus:'done',ocrText:text.slice(0,50000)
    })});
  }catch(e){
    console.error(e);
    try{await ffetch(`/api/finance/receipts/${receiptId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({ocrStatus:'failed'})});}catch(_e){}
  }
  financeOcrActive=Math.max(0,financeOcrActive-1);
  financeOcrClear(receiptId);
  if(fdmOwned())await fdmRefresh();else if(document.getElementById('modalTitle')?.textContent?.includes('Detailliste'))await renderFinanceDetailModal();
  else financeRefreshBar();
}

window.__financeDeleteReceipt=async function(id){
  if(!confirm('Diesen Beleg wirklich löschen?'))return;
  const res=await ffetch(`/api/finance/receipts/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
  if(!res.ok){toast('Löschen fehlgeschlagen.');return}
  toast('Beleg gelöscht.');
  await renderFinanceDetailModal();
};

window.__financeOpenMatchPicker=function(receiptId){
  if(fdmMobile()&&fdmOwned()){FDM.id=receiptId;FDM.kind='belege';return fdmMatch();}
  const receipt=financeReceiptsDetail.find(r=>r.id===receiptId);
  if(!receipt)return;
  const suggestions=financeSuggestMatches(receipt);
  const options=suggestions.map(s=>`<option value="${escAttr(s.tx.id)}" ${s.tx.id===receipt.matchedTransactionId?'selected':''}>${esc(s.tx.bookingDate||'')} · ${esc(s.tx.counterparty||'')} · ${fmtEuroDetail(s.tx.amount)} (Score ${Math.round(s.score)})</option>`).join('');
  document.getElementById('modalTitle').textContent='Beleg zuordnen';
  document.getElementById('modalBody').innerHTML=`
    <p><strong>${esc(receipt.filename)}</strong> — Aussteller: ${esc(receipt.issuer||'—')}, Betrag: ${fmtEuroDetail(receipt.totalAmount)}</p>
    <div class="review-field"><label>Vorgeschlagene Buchungen</label><select id="financeMatchSelect"><option value="">— keine Zuordnung —</option>${options}</select></div>
    <div class="button-row" style="margin-top:10px">
      <button type="button" class="btn" onclick="window.__financeConfirmMatch('${escAttr(receiptId)}')">Zuordnen</button>
      <button type="button" class="btn secondary" onclick="window.openFinanceDetailModal()">Abbrechen</button>
    </div>`;
};

window.__financeConfirmMatch=async function(receiptId){
  const transactionId=document.getElementById('financeMatchSelect').value||null;
  const res=await ffetch(`/api/finance/receipts/${encodeURIComponent(receiptId)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({matchedTransactionId:transactionId,status:transactionId?'zugeordnet':'offen'})});
  if(!res.ok){toast('Zuordnung fehlgeschlagen.');return}
  if(transactionId)await ffetch(`/api/finance/transactions/${encodeURIComponent(transactionId)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'zugeordnet'})});
  toast('Zuordnung gespeichert.');
  await renderFinanceDetailModal();
};

// KI-gestuetzte Sammelzuordnung - gleiches Prinzip wie accAiAssignV1578: nur Metadaten (Beleg-
// felder + bereits lokal vorberechnete Top-Kandidaten) werden uebertragen, nie die Originaldatei.
function financeAiMatchSchema(){
  return {type:'object',additionalProperties:false,required:['assignments'],properties:{assignments:{type:'array',items:{type:'object',additionalProperties:false,required:['receiptId','transactionId','confidence'],properties:{receiptId:{type:'string'},transactionId:{type:'string'},confidence:{type:'number'}}}}}};
}
async function financeAiMatchReceiptBatch(receipts,opts={}){
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren und testen.');return 0}
  const targets=(receipts||[]).filter(r=>r&&r.ocrStatus==='done');
  if(!targets.length){toast(opts.single?'Dieser Beleg ist noch nicht fertig erkannt.':'Keine offenen, bereits erkannten Belege vorhanden.');return 0}
  const payload=targets.map(r=>({
    receiptId:r.id,issuer:r.issuer,invoiceNumber:r.invoiceNumber,invoiceDate:r.invoiceDate,total:r.totalAmount,
    candidates:financeSuggestMatches(r).map(s=>({transactionId:s.tx.id,score:s.score,bookingDate:s.tx.bookingDate,counterparty:s.tx.counterparty,purpose:s.tx.purpose,amount:s.tx.amount}))
  }));
  const prompt=window.__aiTpl('fin.match')+`${JSON.stringify(payload)}`;
  financeSetKiBusy(targets.length===1?'Beleg wird zugeordnet …':'Belege werden zugeordnet …');
  try{
    const obj=await providerCall(prompt,financeAiMatchSchema(),c,[],'extract',[]);
    let applied=0;
    const usedTransactions=new Set();
    for(const a of obj.assignments||[]){
      if(!a.transactionId||Number(a.confidence)<0.55)continue;
      if(usedTransactions.has(a.transactionId))continue;
      const res=await ffetch(`/api/finance/receipts/${encodeURIComponent(a.receiptId)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({matchedTransactionId:a.transactionId,status:'zugeordnet'})});
      if(res.ok){usedTransactions.add(a.transactionId);await ffetch(`/api/finance/transactions/${encodeURIComponent(a.transactionId)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'zugeordnet'})});applied++}
    }
    toast(`${applied} Beleg(e) per KI-Zuordnung zugeordnet.`);
    await renderFinanceDetailModal();
    return applied;
  }catch(e){console.error(e);toast('KI-Zuordnung fehlgeschlagen: '+(e.message||e));return 0;}
  finally{financeSetKiBusy('');}
}
window.__financeAiMatchReceipt=async function(receiptId){
  const receipt=financeReceiptsDetail.find(r=>r.id===receiptId);
  if(!receipt){toast('Beleg nicht gefunden.');return}
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren und testen.');return}
  if(!confirm(`Dieser Beleg (nur erkannte Felder + Buchungskandidaten, keine Originaldatei) wird an ${providerLabel(c.provider)} übertragen. Fortfahren?`))return;
  await financeAiMatchReceiptBatch([receipt],{single:true});
};
window.__financeAiMatchReceipts=async function(){
  const c=ensureAIConfig();
  if(!aiProviderKeyConfigured(c.provider)){toast('Bitte zuerst die KI-Direktverbindung konfigurieren und testen.');return}
  const open=financeReceiptsDetail.filter(r=>!r.matchedTransactionId&&r.ocrStatus==='done');
  if(!open.length){toast('Keine offenen, bereits erkannten Belege vorhanden.');return}
  if(!confirm(`${open.length} Beleg(e) (nur erkannte Felder + Buchungskandidaten, keine Originaldateien) werden an ${providerLabel(c.provider)} übertragen. Fortfahren?`))return;
  await financeAiMatchReceiptBatch(open);
};

// ===== Gestempeltes PDF (angelehnt an accStampInvoicePdf) =====

async function financeStampedReceiptPdfBytes(receipt){
  const tx=receipt&&financeTransactions.find(t=>t.id===receipt.matchedTransactionId);
  if(!receipt||!tx)throw new Error('Beleg ist keiner Buchung zugeordnet.');
  const fileRes=await ffetch(`/api/finance/receipts/${encodeURIComponent(receipt.id)}/file`,{credentials:'same-origin'});
  if(!fileRes.ok)throw new Error('Originaldatei nicht verfügbar.');
  const bytes=new Uint8Array(await fileRes.arrayBuffer());
  let pdfDoc;
  if(receipt.mimeType==='application/pdf'||/\.pdf$/i.test(receipt.filename)){
    pdfDoc=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});
  }else{
    pdfDoc=await PDFLib.PDFDocument.create();
    const img=receipt.mimeType==='image/png'?await pdfDoc.embedPng(bytes):await pdfDoc.embedJpg(bytes);
    const page=pdfDoc.addPage([595.28,841.89]);
    const scale=Math.min(535/img.width,780/img.height);
    page.drawImage(img,{x:30,y:30,width:img.width*scale,height:img.height*scale});
  }
  const page=pdfDoc.getPages()[0];
  const font=await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const {width,height}=page.getSize();
  const boxW=230,boxH=30;
  page.drawRectangle({x:width-boxW-20,y:height-boxH-20,width:boxW,height:boxH,color:PDFLib.rgb(.87,.93,.98),borderColor:PDFLib.rgb(.12,.31,.47),borderWidth:1});
  const stampText=pdfSafeText(`Zugeordnet: ${tx.bookingDate||''} · ${fmtEuroDetail(tx.amount)} · Konto ${kontoLabel(tx.konto)}`).slice(0,60);
  page.drawText(stampText,{x:width-boxW-14,y:height-boxH-2,size:8,font,color:PDFLib.rgb(.12,.31,.47)});
  return await pdfDoc.save({useObjectStreams:false});
}

function financeReceiptCollectionName(kind){
  const id=kind==='xlsx'?'belegesammlungXlsx':'belegesammlungPdf';
  try{if(typeof window.__fnTplName==='function'){const n=window.__fnTplName(id,{});if(n)return n;}}catch(_e){}
  const buero=((window.OFFICE&&window.OFFICE.name)||'Buero').replace(/[<>:"/\\|?*\x00-\x1F]/g,' ').replace(/\s+/g,' ').trim();
  return `${fileTimestamp()} ${buero} Belegesammlung Gestempelt`;
}

function financeDownloadBlob(bytes,name,type){
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  const a=document.createElement('a');a.href=url;a.download=name;a.__fnFinal=true;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}

window.__financeStampReceipt=async function(receiptId){
  const receipt=financeReceiptsDetail.find(r=>r.id===receiptId);
  if(!receipt){toast('Beleg nicht gefunden.');return}
  try{
    const outBytes=await financeStampedReceiptPdfBytes(receipt);
    const url=URL.createObjectURL(new Blob([outBytes],{type:'application/pdf'}));
    const origName=receipt.filename.replace(/\.[^.]+$/,'');
    let outName='';try{if(typeof window.__fnTplName==='function')outName=window.__fnTplName('belegGestempeltPdf',{ORIGINAL:origName});}catch(_e){}
    const a=document.createElement('a');a.href=url;a.download=(outName||`${fileTimestamp()} Beleg Stempel ${origName}`)+'.pdf';a.__fnFinal=true;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Gestempeltes PDF erstellt.');
  }catch(e){console.error(e);toast('Stempeln fehlgeschlagen: '+(e.message||e));}
};

window.__financeExportReceiptCollectionPdf=async function(){
  try{
    if(typeof PDFLib==='undefined'){toast('PDF-Bibliothek nicht geladen.');return}
    const items=financeFilteredReceipts().filter(r=>r.matchedTransactionId);
    if(!items.length){toast('Keine zugeordneten Belege zum Stempeln vorhanden.');return}
    const out=await PDFLib.PDFDocument.create();
    let done=0,skipped=0;
    for(const receipt of items){
      try{
        const bytes=await financeStampedReceiptPdfBytes(receipt);
        const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});
        const pages=await out.copyPages(src,src.getPageIndices());
        pages.forEach(p=>out.addPage(p));
        done++;
      }catch(e){console.warn('Beleg konnte nicht in die Sammlung aufgenommen werden',receipt&&receipt.filename,e);skipped++}
    }
    if(!done){toast('Keine verfügbaren Originalbelege für die Sammlung.');return}
    const bytes=await out.save({useObjectStreams:false});
    financeDownloadBlob(bytes,financeReceiptCollectionName('pdf')+'.pdf','application/pdf');
    toast(`Belegesammlung als PDF erstellt${skipped?` (${skipped} übersprungen)`:''}.`);
  }catch(e){console.error(e);toast('Belegesammlung-PDF fehlgeschlagen: '+(e.message||e));}
};

function financeReceiptCollectionXlsxBytes(items){
  if(typeof phase4ZipStore!=='function')throw new Error('Excel-Baustein nicht verfügbar.');
  const enc=new TextEncoder();
  const escXml=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const col=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
  const cell=(r,c,v,s=0)=>`<c r="${col(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${escXml(v)}</t></is></c>`;
  const rows=[['Datei','Aussteller','Betrag','Rechnungsdatum','Rechnungsnr.','Zugeordnete Buchung','Konto','Stempeltext']];
  items.forEach(receipt=>{
    const tx=financeTransactions.find(t=>t.id===receipt.matchedTransactionId);
    rows.push([
      receipt.filename||'',
      receipt.issuer||'',
      fmtEuroDetail(receipt.totalAmount),
      receipt.invoiceDate||'',
      receipt.invoiceNumber||'',
      tx?[tx.bookingDate||'',fmtEuroDetail(tx.amount)].filter(Boolean).join(' · '):'',
      tx?kontoLabel(tx.konto):'',
      tx?`Zugeordnet: ${tx.bookingDate||''} · ${fmtEuroDetail(tx.amount)} · Konto ${kontoLabel(tx.konto)}`:''
    ]);
  });
  const rowsXml=rows.map((row,ri)=>`<row r="${ri+1}">${row.map((v,ci)=>cell(ri+1,ci,v,ri===0?1:0)).join('')}</row>`).join('');
  const cols='<cols><col min="1" max="1" width="46" customWidth="1"/><col min="2" max="2" width="28" customWidth="1"/><col min="3" max="3" width="14" customWidth="1"/><col min="4" max="5" width="16" customWidth="1"/><col min="6" max="6" width="28" customWidth="1"/><col min="7" max="7" width="18" customWidth="1"/><col min="8" max="8" width="52" customWidth="1"/></cols>';
  const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+cols+'<sheetData>'+rowsXml+'</sheetData></worksheet>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Belegesammlung" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  return phase4ZipStore([{name:'[Content_Types].xml',data:enc.encode(ct)},{name:'_rels/.rels',data:enc.encode(rootRels)},{name:'xl/workbook.xml',data:enc.encode(wb)},{name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},{name:'xl/styles.xml',data:enc.encode(styles)},{name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}]);
}

window.__financeExportReceiptCollectionXlsx=function(){
  try{
    const items=financeFilteredReceipts().filter(r=>r.matchedTransactionId);
    if(!items.length){toast('Keine zugeordneten Belege für die Belegesammlung vorhanden.');return}
    const bytes=financeReceiptCollectionXlsxBytes(items);
    financeDownloadBlob(bytes,financeReceiptCollectionName('xlsx')+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast('Belegesammlung als Excel erstellt.');
  }catch(e){console.error(e);toast('Belegesammlung-Excel fehlgeschlagen: '+(e.message||e));}
};


/* Mobile Buchhaltung: gemeinsame Oberfläche, bestehende Datensätze und Fachaktionen. */
const FDM={root:null,screen:'list',query:'',search:false,receiptStatus:'alle',parse:'alle',direction:'alle',attachment:'alle',sort:'new',statement:'',limit:60,id:'',kind:'buchungen',form:null,guard:null,baseline:'',busy:false,loading:false,loaded:false,error:'',pending:false,seq:0,selection:false,operationError:'',fileUrl:''};
function fdmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function fdmOwned(){return !!FDM.root?.isConnected&&!!FDM.root.closest('#modal:not(.hidden)')}
function fdmRight(key){return !!window.isBueroLocalMode?.()||(typeof permissionValue==='function'?permissionValue(window.__currentUser,key):!!window.__currentUser?.isAdmin||window.__currentUser?.['can'+key[0].toUpperCase()+key.slice(1)]!==false)}
function fdmWrite(){return !window.__mwReadOnly&&fdmRight('editFinance')&&fdmRight('viewFinance')&&!FDM.loading&&!FDM.error}
function fdmN(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function fdmB(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
function fdmDate(v){return /^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(8,10)+'.'+v.slice(5,7)+'.'+v.slice(0,4):v||'—'}
function fdmLabel(kind=financeDetailTab){return {buchungen:'Buchungen',kontoauszuege:'Kontoauszüge',belege:'Belege'}[kind]}
function fdmPath(kind=FDM.kind){return {buchungen:'transactions',kontoauszuege:'statements',belege:'receipts'}[kind]}
function fdmData(kind=FDM.kind){return {buchungen:financeTransactions,kontoauszuege:financeStatements,belege:financeReceiptsDetail}[kind]}
function fdmFind(id=FDM.id,kind=FDM.kind){return fdmData(kind).find(e=>String(e.id)===String(id))}
function fdmStatus(r){if(financeOcrJobs.has(r.id))return financeOcrStageText(financeOcrJobs.get(r.id));return r.ocrStatus==='processing'?'Texterkennung läuft':r.ocrStatus==='pending'?'Texterkennung ausstehend':r.ocrStatus==='failed'?'Texterkennung fehlgeschlagen':r.confidence!=null?'Felder erkannt: '+Math.round(r.confidence*100)+' %':'Felderkennung offen'}
function fdmExtraRows(rows,kind){if(!fdmMobile()||!fdmOwned())return rows;const q=FDM.query.toLocaleLowerCase('de').trim(),linked=financeReceiptsByTransaction();return rows.filter(e=>{
 if(kind==='buchungen'){if(FDM.statement&&e.statementId!==FDM.statement)return false;if(FDM.direction!=='alle'&&(FDM.direction==='in'?Number(e.amount)<0:Number(e.amount)>=0))return false;if(FDM.attachment!=='alle'&&(FDM.attachment==='with'?!linked.get(String(e.id)):!!linked.get(String(e.id))))return false}
 if(kind==='kontoauszuege'&&FDM.parse!=='alle'&&financeStatementStatusLabel(e)!==FDM.parse)return false;
 if(kind==='belege'&&FDM.receiptStatus!=='alle'&&(FDM.receiptStatus==='matched'?!e.matchedTransactionId:FDM.receiptStatus==='open'?!!e.matchedTransactionId:FDM.receiptStatus==='incomplete'?!!String(e.issuer||'').trim()&&e.totalAmount!=null:e.ocrStatus!==FDM.receiptStatus))return false;
 return !q||[e.filename,e.counterparty,e.purpose,e.bookingDate,e.issuer,e.invoiceNumber,e.invoiceDate,e.privateReason,e.amount,e.totalAmount].some(v=>String(v??'').toLocaleLowerCase('de').includes(q));
 }).sort((a,b)=>FDM.sort==='amount'?Math.abs(Number(b.amount??b.totalAmount??0))-Math.abs(Number(a.amount??a.totalAmount??0)):FDM.sort==='name'?String(a.counterparty||a.issuer||a.filename||'').localeCompare(String(b.counterparty||b.issuer||b.filename||''),'de'):String(b.bookingDate||b.invoiceDate||b.uploadedAt||'').localeCompare(String(a.bookingDate||a.invoiceDate||a.uploadedAt||'')))}
function fdmRows(){return financeDetailTab==='buchungen'?financeFilteredTransactions():financeDetailTab==='kontoauszuege'?financeFilteredStatements():financeFilteredReceipts()}
function fdmMount(opt){window.__bfBeenden?.();const v=window.__mobileUI.mount('finance',window.__mobileUI.createView(opt),'finance-detail-view finance-bookkeeping-mobile');FDM.root=v.root;v.root.dataset.bookkeepingScreen=FDM.screen;document.getElementById('modal').classList.remove('finance-mobile-form-open');return v}
function fdmNotice(body,text,retry){const box=fdmN('div','fpm-notice',text);box.setAttribute('role','status');if(retry)box.append(fdmB('Erneut laden',retry));body.append(box);return box}
function fdmError(error){const text=error.message||'Vorgang fehlgeschlagen.',body=FDM.form||FDM.root?.querySelector('.mobile-ui-body');if(body){body.querySelector('.fdm-error')?.remove();const box=fdmNotice(body,text);box.classList.add('fdm-error');box.setAttribute('role','alert');body.prepend(box);box.scrollIntoView({block:'nearest'})}toast(text)}
function fdmReset(){FDM.guard?.release();FDM.guard=null;FDM.form=null;financeEditStatementId=null;financeEditReceiptId=null;financeEditTransactionId=null}
function fdmLeave(){const done=()=>{FDM.screen=fdmFind()?'detail':'list';fdmRender();if(FDM.pending)fdmRefresh()};if(FDM.guard)return FDM.guard.leave(done);fdmReset();done()}
function fdmGo(screen,id,kind){if(FDM.busy)return;if(FDM.fileUrl){URL.revokeObjectURL(FDM.fileUrl);FDM.fileUrl=''}FDM.screen=screen;if(id!==undefined)FDM.id=id;if(kind)FDM.kind=kind;fdmRender()}
function fdmRender(){if(FDM.form)return fdmRenderForm();if(!fdmMobile())return;if(FDM.screen==='detail')return fdmDetail();return fdmList()}
function fdmList(){const body=fdmN('div','fdm-list');fdmMount({title:'Buchhaltung',subtitle:'Bürofinanzen',body,actions:[{label:'Buchhaltung durchsuchen',icon:'search',iconOnly:true,onClick:()=>{FDM.search=!FDM.search;fdmList();if(FDM.search)FDM.root.querySelector('[type=search]')?.focus()}},{label:'Buchhaltung filtern',icon:'filter',iconOnly:true,onClick:fdmFilter},{label:'Buchhaltungsaktionen',icon:'more',iconOnly:true,onClick:fdmMenu}],footer:fdmWrite()?[{label:financeDetailTab==='buchungen'?'Kontoauszug importieren':financeDetailTab==='belege'?'Belege hinzufügen':'Kontoauszug hinzufügen',icon:'plus',primary:true,onClick:()=>fdmUpload(financeDetailTab==='belege'?'belege':'kontoauszuege')}]:[]});
 if(FDM.error)fdmNotice(body,FDM.error+(FDM.loaded?' Der letzte vollständige Stand bleibt sichtbar.':''),fdmRefresh);if(FDM.loading)fdmNotice(body,'Buchhaltung wird geladen …');const busy=fdmN('div');busy.innerHTML=financeBarHTML();body.append(busy);financeRefreshBar();
 const tabs=fdmN('nav','fpm-tabs');tabs.setAttribute('aria-label','Buchhaltungsbereiche');for(const kind of ['buchungen','kontoauszuege','belege']){const b=fdmB(fdmLabel(kind),()=>{financeDetailTab=kind;FDM.statement='';financeDetailFilterBuchung='';FDM.limit=60;FDM.selection=false;fdmList()});b.setAttribute('aria-pressed',String(kind===financeDetailTab));tabs.append(b)}body.append(tabs);
 if(FDM.search||FDM.query){const wrap=fdmN('div','fpm-search'),input=fdmN('input');input.type='search';input.value=FDM.query;input.placeholder='Datei, Gegenüber, Zweck …';input.setAttribute('aria-label','Buchhaltung durchsuchen');input.oninput=()=>{FDM.query=input.value;FDM.limit=60;fill()};wrap.append(input,fdmB('Suche löschen',()=>{FDM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
 if(financeDetailFilterBuchung)fdmNotice(body,'Belege der ausgewählten Buchung.').append(fdmB('Alle Belege zeigen',()=>{financeDetailFilterBuchung='';fdmList()}));if(FDM.statement)fdmNotice(body,'Buchungen des ausgewählten Kontoauszugs.').append(fdmB('Alle Buchungen zeigen',()=>{FDM.statement='';fdmList()}));
 const summary=fdmN('div','fpm-summary'),count=fdmN('div','fpm-count'),list=fdmN('div','fpm-rows');body.append(summary,count,list);
 function fill(){const rows=fdmRows(),set=financeBulkSet(financeDetailTab),selected=rows.filter(e=>set.has(String(e.id))).length;summary.replaceChildren();const tx=financeDetailTab==='buchungen';summary.append(fdmN('small','',tx?'Buchungssaldo · Auswahl':financeDetailTab==='belege'?'Belege · Auswahl':'Kontoauszüge · Auswahl'),fdmN('strong','',FDM.loaded?(tx?fmtEuroDetail(rows.reduce((n,e)=>n+Number(e.amount||0),0)):String(rows.length)):'—'));const extra=tx?rows.filter(e=>!financeReceiptsByTransaction().get(String(e.id))).length+' ohne Beleg':financeDetailTab==='belege'?rows.filter(e=>!e.matchedTransactionId).length+' ohne Buchungszuordnung':rows.filter(e=>financeStatementStatusLabel(e)==='bereit für KI').length+' bereit für KI';summary.append(fdmN('small','',extra));count.replaceChildren(fdmN('span','',rows.length+' '+fdmLabel()+' in Auswahl'));if(fdmWrite()){count.append(fdmB(FDM.selection?'Auswahl schließen':'Auswählen',()=>{FDM.selection=!FDM.selection;fill()}));if(FDM.selection){const controls=fdmN('div','fdm-selection');controls.append(fdmN('span','',selected+' ausgewählt'),fdmB('Alle Treffer auswählen',()=>{rows.forEach(e=>set.add(String(e.id)));fill()}),fdmB('Alle Treffer abwählen',()=>{rows.forEach(e=>set.delete(String(e.id)));fill()}),fdmB('Auswahl löschen',()=>fdmRun(()=>window.__financeDeleteSelected(financeDetailTab)),{disabled:!selected}));count.append(controls)}}list.replaceChildren();if(!rows.length&&!FDM.loading)list.append(fdmN('p','fpm-empty','Keine Einträge in dieser Auswahl.'));for(const e of rows.slice(0,FDM.limit)){const row=fdmN('div','fdm-row-wrap');if(FDM.selection&&fdmWrite()){const check=fdmN('input');check.type='checkbox';check.checked=set.has(String(e.id));check.setAttribute('aria-label',(e.filename||e.counterparty||e.bookingDate||'Eintrag')+' auswählen');check.onchange=()=>{if(check.checked)set.add(String(e.id));else set.delete(String(e.id));fill()};row.append(check)}const b=fdmN('button','fpm-row');b.type='button';b.dataset.bookkeepingId=e.id;b.onclick=()=>fdmGo('detail',e.id,financeDetailTab);const top=fdmN('div','fpm-row-top');top.append(fdmN('strong','',tx?e.counterparty||'Empfänger/Sender offen':e.filename||'Datei'),fdmN('b','',tx?fmtEuroDetail(e.amount):financeDetailTab==='belege'?fmtEuroDetail(e.totalAmount):''));b.append(top);if(tx)b.append(fdmN('small','',[fdmDate(e.bookingDate),kontoLabel(e.konto),financeBookingStatusText(e)].join(' · ')),fdmN('p','',e.purpose||'Kein Zweck'),fdmN('small','',(financeReceiptsByTransaction().get(String(e.id))||0)+' Belege'+(e.isPrivateSuspect?' · Als privat markiert':'')));else if(financeDetailTab==='belege')b.append(fdmN('span','',e.issuer||'Aussteller offen'),fdmN('p','',[fdmDate(e.invoiceDate),e.invoiceNumber||'Rechnungsnummer offen'].join(' · ')),fdmN('small','',fdmStatus(e)+' · '+(e.matchedTransactionId?'Zugeordnet':'Nicht zugeordnet')));else b.append(fdmN('span','',[kontoLabel(e.konto),financeStatementStatusLabel(e)].join(' · ')),fdmN('p','','Hochgeladen '+fdmDate(e.uploadedAt)),fdmN('small','',financeTransactions.filter(t=>t.statementId===e.id).length+' Buchungen'));row.append(b);list.append(row)}if(rows.length>FDM.limit)list.append(fdmB('Weitere '+Math.min(60,rows.length-FDM.limit)+' anzeigen',()=>{FDM.limit+=60;fill()}))}fill()}
function fdmFilter(){const d={konto:financeDetailFilterKonto,status:financeDetailFilterStatus,year:financeDetailFilterYear,receiptStatus:FDM.receiptStatus,parse:FDM.parse,direction:FDM.direction,attachment:FDM.attachment,sort:FDM.sort},body=fdmN('div'),ui=window.__mobileUI;function draw(){body.replaceChildren();const field=(key,label,opts)=>ui.field(body,label,opts,d[key],v=>d[key]=v);if(financeDetailTab!=='belege')field('konto','Kontoart',[['alle','Alle Kontoarten'],['geschaeftlich','Geschäftlich'],['privat','Privat']]);field('year','Jahr',[['alle','Alle Jahre'],...financeYearValues().map(y=>[y,y])]);if(financeDetailTab==='buchungen'){field('status','Buchungsstatus',[['alle','Alle Status'],['offen','Offen'],['zugeordnet','Zugeordnet'],['ignoriert','Ignoriert'],['privatverdacht','Als privat markiert']]);field('direction','Richtung',[['alle','Alle Buchungen'],['in','Einnahmen'],['out','Ausgaben']]);field('attachment','Belegzuordnung',[['alle','Alle Buchungen'],['with','Mit Beleg'],['without','Ohne Beleg']])}else if(financeDetailTab==='belege')field('receiptStatus','Belegstatus',[['alle','Alle Belege'],['open','Ohne Buchung'],['matched','Zugeordnet'],['incomplete','Aussteller oder Betrag fehlt'],['done','Texterkennung fertig'],['processing','Texterkennung läuft'],['pending','Texterkennung ausstehend'],['failed','Texterkennung fehlgeschlagen']]);else field('parse','Verarbeitung',[['alle','Alle Verarbeitungsstände'],...[...new Set(financeStatements.map(financeStatementStatusLabel))].map(s=>[s,s])]);field('sort','Sortierung',[['new','Neuestes Datum zuerst'],['name','Name A–Z'],...(financeDetailTab==='kontoauszuege'?[]:[['amount','Höchster Betrag zuerst']])])}draw();ui.openFilter({title:fdmLabel()+' filtern',content:body,onReset:()=>{Object.assign(d,{konto:'alle',status:'alle',year:'alle',receiptStatus:'alle',parse:'alle',direction:'alle',attachment:'alle',sort:'new'});draw()},onApply:()=>{financeDetailFilterKonto=d.konto;financeDetailFilterStatus=d.status;financeDetailFilterYear=d.year;for(const k of ['receiptStatus','parse','direction','attachment','sort'])FDM[k]=d[k];FDM.limit=60;fdmList()}})}
function fdmMenu(){window.__mobileUI.openSheet('Buchhaltungsaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run,write=false)=>{if(write&&!fdmWrite())return;body.append(fdmB(label,()=>{window.__mobileUI.closeSheet();fdmRun(run,write)}))};const direct=(label,run)=>body.append(fdmB(label,()=>{window.__mobileUI.closeSheet();run()}));
 if(financeDetailTab==='buchungen'){add('Buchungsliste · PDF',()=>window.__financeExportBookingListPdf());add('Buchungsliste · Excel',()=>window.__financeExportBookingListXlsx());add('KI-Analyse · gefilterte Buchungen',()=>window.__financeAiAnalyzeAllBookings(),true);add('Empfänger aus Zweck ableiten · alle Buchungen',()=>window.__financeDeriveCounterparties(),true);add('KI · private Buchungen im gesamten Bestand vorschlagen',()=>window.__financeAiFlagPrivate(),true);add('Alle als privat markierten Buchungen löschen',()=>window.__financeDeleteAllPrivateSuspects(),true)}
 if(financeDetailTab==='belege'){add('Belegesammlung · PDF',()=>window.__financeExportReceiptCollectionPdf());add('Belegesammlung · Excel',()=>window.__financeExportReceiptCollectionXlsx());add('KI-Analyse · gefilterte Belege',()=>window.__financeAiAnalyzeAllReceipts(),true);add('KI-Zuordnung · alle offenen Belege',()=>window.__financeAiMatchReceipts(),true)}
 if(financeDetailTab==='kontoauszuege')add('KI-Analyse · gefilterte Kontoauszüge',()=>window.__financeAiAnalyzeAllStatements(),true);
 body.append(fdmN('p','','Listen- und Belegexporte berücksichtigen die aktuelle Suche und Filter. Belegesammlungen enthalten die zugeordneten Belege.'));direct('Büroplanung öffnen',()=>window.openFinanceModal());direct('Büroübersicht und Controlling',()=>window.openBueroFinanzenModal('uebersicht'));if(fdmRight('viewBankData'))direct('Bürokonten öffnen',()=>window.openOfficeBankingModal());direct('Aktualisieren',fdmRefresh)})}
function fdmDetail(){const e=fdmFind();if(!e){FDM.screen='list';return fdmList()}const body=fdmN('div','fdm-detail'),ui=window.__mobileUI;let title,fields=[];
 if(FDM.kind==='buchungen'){title='Buchung';fields=[['Buchungsdatum',fdmDate(e.bookingDate)],['Empfänger / Sender',e.counterparty],['Verwendungszweck',e.purpose],['Betrag',fmtEuroDetail(e.amount)],['Währung',e.currency||'EUR'],['Kontoart',kontoLabel(e.konto)],['Status',financeBookingStatusText(e)],['Privatmarkierung',e.isPrivateSuspect?'Als privat markiert':'Keine'],['Begründung',e.privateReason]];const statement=financeStatements.find(s=>s.id===e.statementId);if(statement)fields.push(['Kontoauszug',statement.filename]);const plan=financeEntriesForMatch.find(p=>p.id===e.matchedEntryId);if(plan)fields.push(['Planungsposten',plan.posten]);body.append(ui.section('Buchungsdaten',fields));const receipts=financeReceiptsDetail.filter(r=>r.matchedTransactionId===e.id);body.append(ui.section('Belege',[['Anzahl',receipts.length]]));for(const r of receipts)body.append(fdmB(r.filename||'Beleg',()=>fdmGo('detail',r.id,'belege')));if(statement)body.append(fdmB('Kontoauszug ansehen',()=>fdmGo('detail',statement.id,'kontoauszuege')))}
 else if(FDM.kind==='kontoauszuege'){title='Kontoauszug';fields=[['Dateiname',e.filename],['Kontoart',kontoLabel(e.konto)],['Verarbeitung',financeStatementStatusLabel(e)],['Verarbeitungsfehler',e.parseError],['Hochgeladen',fdmDate(e.uploadedAt)],['Dateityp',e.mimeType]];body.append(ui.section('Kontoauszug',fields),fdmB('Enthaltene Buchungen anzeigen',()=>{financeDetailTab='buchungen';FDM.statement=e.id;FDM.query='';financeDetailFilterKonto='alle';financeDetailFilterYear='alle';financeDetailFilterStatus='alle';FDM.direction='alle';FDM.attachment='alle';fdmGo('list')}))}
 else{title='Beleg';fields=[['Dateiname',e.filename],['Aussteller',e.issuer],['Rechnungsnummer',e.invoiceNumber],['Rechnungsdatum',fdmDate(e.invoiceDate)],['Betrag',fmtEuroDetail(e.totalAmount)],['Texterkennung',fdmStatus(e)],['Hochgeladen',fdmDate(e.uploadedAt)],['Dateityp',e.mimeType]];body.append(ui.section('Belegdaten',fields));const t=financeTransactions.find(t=>t.id===e.matchedTransactionId);if(t){body.append(ui.section('Zugeordnete Buchung',[['Gegenüber',t.counterparty],['Datum',fdmDate(t.bookingDate)],['Betrag',fmtEuroDetail(t.amount)],['Zweck',t.purpose]]),fdmB('Buchung ansehen',()=>fdmGo('detail',t.id,'buchungen')))}else body.append(fdmN('p','fpm-notice','Noch keiner Buchung zugeordnet.'))}
 const footer=[];if(fdmWrite())footer.push({label:'Bearbeiten',icon:'edit',onClick:()=>fdmForm()});if(FDM.kind!=='buchungen')footer.push({label:'Originaldatei',icon:'file',onClick:()=>fdmFile(e,FDM.kind)});footer.push({label:'Aktionen',icon:'more',onClick:fdmDetailMenu});fdmMount({title,subtitle:'Bürobuchhaltung',kind:'detail',onBack:()=>fdmGo('list'),body,footer})}
function fdmDetailMenu(){const e=fdmFind();if(!e)return;window.__mobileUI.openSheet('Aktionen · '+(FDM.kind==='buchungen'?'Buchung':FDM.kind==='belege'?'Beleg':'Kontoauszug'),body=>{body.classList.add('mobile-module-menu');const add=(label,run,write=true)=>{if(write&&!fdmWrite())return;body.append(fdmB(label,()=>{window.__mobileUI.closeSheet();fdmRun(run,write)}))};
 if(FDM.kind==='buchungen'){add(e.isPrivateSuspect?'Privatmarkierung entfernen':'Als privat markieren',()=>window.__financeTogglePrivate(e.id));add('Buchung löschen',()=>window.__financeDeleteTransaction(e.id))}
 else if(FDM.kind==='kontoauszuege'){add('Kontoauszug per KI analysieren',()=>{if(financeTransactions.some(t=>t.statementId===e.id)&&!confirm('Die KI-Analyse ersetzt die erkannten Buchungen dieses Auszugs und löst deren bisherige Belegzuordnungen. Fortfahren?'))return;return window.__financeAiStatement(e.id)});add('Kontoauszug und seine Buchungen löschen',()=>window.__financeDeleteStatement(e.id))}
 else{if(fdmWrite())body.append(fdmB('Buchung zuordnen oder Zuordnung lösen',()=>{window.__mobileUI.closeSheet();fdmMatch()}));add('KI-Zuordnung',()=>window.__financeAiMatchReceipt(e.id));add('KI-Analyse',()=>window.__financeAiReceipt(e.id));if(e.matchedTransactionId)add('Stempel-PDF',()=>window.__financeStampReceipt(e.id),false);add('Beleg löschen',()=>window.__financeDeleteReceipt(e.id))}})}
function fdmField(form,id,label,value,type='text',options){const wrap=fdmN('label','mobile-module-field',label),input=fdmN(type==='textarea'?'textarea':options?'select':'input');input.id=id;input.setAttribute('aria-label',label);if(options){for(const [v,t] of options)input.add(new Option(t,v));if(value&&!options.some(([v])=>v===value))input.add(new Option(value,value));input.value=value||''}else{if(type!=='textarea')input.type=type;input.value=value??'';if(type==='textarea')input.rows=4;if(type==='decimal')input.type='text';if(type==='decimal')input.inputMode='decimal'}wrap.append(input);form.append(wrap);return input}
function fdmStart(screen){if(!fdmWrite()||FDM.busy)return null;const e=fdmFind();if(!e)return null;FDM.seq++;FDM.screen=screen;FDM.baseline=JSON.stringify(e);FDM.form=fdmN('div','fdm-form');return FDM.form}
function fdmForm(){const form=fdmStart('form'),e=fdmFind();if(!form)return;const field=(id,label,val,type,opts)=>fdmField(form,id,label,val,type,opts),accounts=[['geschaeftlich','Geschäftlich'],['privat','Privat']];if(FDM.kind==='buchungen'){financeEditTransactionId=e.id;field('fetDate','Buchungsdatum',e.bookingDate,'date');field('fetCounterparty','Empfänger / Sender',e.counterparty);field('fetPurpose','Verwendungszweck',e.purpose,'textarea');field('fetAmount','Betrag in €',String(e.amount??'').replace('.',','),'decimal');field('fetKonto','Kontoart',e.konto,'select',accounts)}else if(FDM.kind==='kontoauszuege'){financeEditStatementId=e.id;field('fesFilename','Dateiname',e.filename).required=true;field('fesKonto','Kontoart',e.konto,'select',accounts)}else{financeEditReceiptId=e.id;field('ferIssuer','Aussteller',e.issuer);field('ferAmount','Betrag in €',String(e.totalAmount??'').replace('.',','),'decimal');field('ferDate','Rechnungsdatum',e.invoiceDate,'date');field('ferNum','Rechnungsnummer',e.invoiceNumber)}fdmRenderForm();FDM.guard=window.__mobileUI.guardForm({root:form,discard:fdmReset})}
function fdmMatch(){const form=fdmStart('match'),e=fdmFind();if(!form)return;form.append(window.__mobileUI.section('Beleg',[['Datei',e.filename],['Aussteller',e.issuer],['Betrag',fmtEuroDetail(e.totalAmount)]]));const suggestions=financeSuggestMatches(e),byId=new Map(suggestions.map(x=>[x.tx.id,x])),all=[...suggestions.map(s=>s.tx),...financeTransactions.filter(t=>!byId.has(t.id))],opts=[['','Keine Zuordnung'],...all.map(t=>[t.id,[fdmDate(t.bookingDate),t.counterparty,fmtEuroDetail(t.amount),byId.has(t.id)?'Vorschlag':'Weitere Buchung'].filter(Boolean).join(' · ')])];fdmField(form,'financeMatchSelect','Buchung',e.matchedTransactionId||'','select',opts);fdmRenderForm();FDM.guard=window.__mobileUI.guardForm({root:form,discard:fdmReset})}
function fdmRenderForm(){fdmMount({title:FDM.screen==='match'?'Beleg zuordnen':FDM.kind==='buchungen'?'Buchung bearbeiten':FDM.kind==='belege'?'Beleg bearbeiten':'Kontoauszug bearbeiten',subtitle:'Bürofinanzen · Noch nicht gespeichert',kind:'form',onBack:fdmLeave,body:FDM.form,footer:[{label:'Abbrechen',onClick:fdmLeave},{label:FDM.screen==='match'?'Zuordnung speichern':'Speichern',icon:'check',primary:true,onClick:fdmSave}]});FDM.guard?.activate()}
function fdmPayload(){const get=id=>FDM.form.querySelector('#'+id)?.value.trim()||'';if(FDM.screen==='match'){const id=get('financeMatchSelect');return {matchedTransactionId:id||null,status:id?'zugeordnet':'offen'}}if(FDM.kind==='kontoauszuege')return{filename:get('fesFilename'),konto:get('fesKonto')};const receipt=FDM.kind==='belege',raw=get(receipt?'ferAmount':'fetAmount'),amount=raw===''?null:Number(raw.replace(/\./g,'').replace(',','.'));if((!receipt&&amount==null)||(amount!=null&&!Number.isFinite(amount)))throw new Error('Bitte einen gültigen Betrag eingeben.');return receipt?{issuer:get('ferIssuer'),totalAmount:amount,invoiceDate:get('ferDate'),invoiceNumber:get('ferNum')}:{bookingDate:get('fetDate'),counterparty:get('fetCounterparty'),purpose:get('fetPurpose'),amount,konto:get('fetKonto')}}
async function fdmCheck(kind,id,baseline){if(!fdmRight('editFinance')||window.__mwReadOnly)throw new Error('Keine Berechtigung zum Bearbeiten.');const path=fdmPath(kind),res=await ffetch('/api/finance/'+path,{credentials:'same-origin'});if(!res.ok)throw new Error('Der aktuelle Datenstand konnte nicht geprüft werden.');const latest=((await res.json())[path]||[]).find(e=>String(e.id)===String(id));if(!latest||JSON.stringify(latest)!==baseline)throw new Error('Dieser Datensatz wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben zur Prüfung erhalten.');if(!fdmRight('editFinance')||window.__mwReadOnly)throw new Error('Die Bearbeitungsberechtigung hat sich geändert.')}
async function fdmPut(kind,id,payload){const res=await ffetch('/api/finance/'+fdmPath(kind)+'/'+encodeURIComponent(id),{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!res.ok){let message='Änderung konnte nicht gespeichert werden.';try{message=(await res.json()).error||message}catch(_){}throw new Error(message)}return res}
async function fdmSave(){if(!FDM.form||FDM.busy)return;const invalid=[...FDM.form.querySelectorAll('input,select,textarea')].find(e=>!e.checkValidity());if(invalid){invalid.reportValidity();return}let payload;try{payload=fdmPayload()}catch(error){fdmError(error);return}const kind=FDM.kind,id=FDM.id,match=FDM.screen==='match';return fdmRun(async()=>{await fdmCheck(kind,id,FDM.baseline);await fdmPut(kind,id,payload);/* Eine bestätigte Belegzuordnung bleibt gespeichert, auch wenn das nachgelagerte Statusfeld fehlschlägt. */fdmReset();FDM.screen='detail';if(match&&payload.matchedTransactionId){try{await fdmPut('buchungen',payload.matchedTransactionId,{status:'zugeordnet'})}catch(error){toast('Zuordnung gespeichert; Buchungsstatus konnte nicht aktualisiert werden: '+error.message)}}toast('Gespeichert.')},true)}
async function fdmRun(run,write=true){if(FDM.busy||!fdmOwned()||(write&&!fdmWrite()))return;const root=FDM.root,guard=FDM.guard||window.__mobileUI.guardForm({root}),controls=[...root.querySelectorAll('input,select,textarea,button')].map(e=>[e,e.disabled]);FDM.seq++;FDM.busy=true;FDM.operationError='';guard.busy=true;root.setAttribute('aria-busy','true');controls.forEach(([e])=>e.disabled=true);try{await run()}catch(error){fdmError(error)}finally{FDM.busy=false;guard.busy=false;root.removeAttribute('aria-busy');controls.forEach(([e,d])=>e.disabled=d);if(guard!==FDM.guard)guard.release()}if(fdmOwned()&&!FDM.form){await fdmRefresh();if(FDM.operationError)fdmError(new Error(FDM.operationError))}}
async function fdmRefresh(){if(FDM.busy||FDM.form){FDM.pending=true;return}if(!fdmOwned())return;const seq=++FDM.seq;FDM.loading=true;FDM.error='';fdmRender();try{await loadFinanceDetailData(true);if(seq!==FDM.seq||!fdmOwned()||FDM.form)return;FDM.loaded=true;FDM.pending=false}catch(error){if(seq===FDM.seq&&fdmOwned())FDM.error=error.message||'Buchhaltung konnte nicht geladen werden.'}finally{if(seq===FDM.seq){FDM.loading=false;if(fdmOwned()&&!FDM.form)fdmRender()}}}
function fdmRequestRender(){if(FDM.busy||FDM.form){FDM.pending=true;return}if(!fdmOwned())return;fdmRender();return fdmRefresh()}
function fdmOpen(){if(FDM.busy)return;if(FDM.form&&fdmOwned())return fdmRenderForm();fdmReset();FDM.seq++;FDM.screen='list';FDM.id='';FDM.loading=false;FDM.loaded=false;FDM.error='';financeStatements=[];financeTransactions=[];financeReceiptsDetail=[];financeEntriesForMatch=[];financeDatenStand=0;fdmRender();return fdmRefresh()}
function fdmUpload(kind){if(!fdmWrite()||FDM.busy)return;const ui=window.__mobileUI;ui.openSheet(kind==='belege'?'Belege hinzufügen':'Kontoauszug hinzufügen',body=>{const konto=fdmField(body,'financeStatementKonto','Kontoart','geschaeftlich','select',[['geschaeftlich','Geschäftlich'],['privat','Privat']]);if(kind==='belege')konto.closest('label').remove();body.append(fdmN('p','',kind==='belege'?'PDF oder Bild hinzufügen. Die vorhandene lokale Texterkennung ergänzt die Belegfelder.':'CSV und Excel werden als Buchungen eingelesen. PDF-Auszüge werden gespeichert und können anschließend per KI ausgewertet werden.'));const input=fdmN('input');input.type='file';input.multiple=true;input.hidden=true;input.accept=kind==='belege'?'.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*':'.csv,.xlsx,.xlsm,.pdf,text/csv,application/pdf';body.append(input);input.onchange=()=>{const files=[...input.files],account=konto.value;if(!files.length)return;ui.closeSheet();financeDetailTab=kind;FDM.screen='list';fdmRender();const control=fdmN('select');control.id='financeStatementKonto';control.hidden=true;control.add(new Option(account,account));FDM.root.append(control);fdmRun(()=>kind==='belege'?window.__financeUploadReceipts({files,value:''}):window.__financeUploadStatement({files,value:''}),true)};body.append(fdmB('Dateien auswählen',()=>input.click(),{primary:true,icon:'plus'}))})}
async function fdmFile(e,kind){return fdmRun(async()=>{const res=await ffetch('/api/finance/'+fdmPath(kind)+'/'+encodeURIComponent(e.id)+'/file',{credentials:'same-origin'});if(!res.ok)throw new Error('Die Originaldatei konnte nicht geladen werden.');const blob=res.blob?await res.blob():new Blob([await res.arrayBuffer()],{type:e.mimeType||'application/octet-stream'});financeDownloadBlob(await blob.arrayBuffer(),e.filename||'Originaldatei',e.mimeType||blob.type||'application/octet-stream')},false)}
/* Vollständige mobile Planungsausgabe: zusätzliche Liste ohne die festen Zeilengrenzen der historischen Vorlage. */
window.__financeMobileWorkbook=function(rows,sheetName,filename){try{const enc=new TextEncoder(),xml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])),col=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s},sheet='<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((v,c)=>typeof v==='number'&&Number.isFinite(v)?'<c r="'+col(c)+(r+1)+'"><v>'+v+'</v></c>':'<c r="'+col(c)+(r+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>',parts={
 '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+xml(sheetName)+'" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>','xl/worksheets/sheet1.xml':sheet};financeDownloadBlob(phase4ZipStore(Object.entries(parts).map(([name,text])=>({name,data:enc.encode(text)}))),filename,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}catch(error){toast('Excel konnte nicht erstellt werden: '+error.message)}};
let fdmSizeTimer;function fdmSize(){if(fdmSizeTimer)return;fdmSizeTimer=setTimeout(()=>{fdmSizeTimer=null;if(fdmOwned()){if(!fdmMobile()&&!FDM.form&&!FDM.busy){FDM.seq++;FDM.root=null;renderFinanceDetailModal()}return}const original=document.querySelector('#modal:not(.hidden) #modalBody>.finance-detail-view:not(.finance-bookkeeping-mobile)');if(fdmMobile()&&original){FDM.root=original;FDM.loaded=true;const id=financeEditStatementId||financeEditReceiptId||financeEditTransactionId;if(id){FDM.id=id;FDM.kind=financeEditStatementId?'kontoauszuege':financeEditReceiptId?'belege':'buchungen';const values=[...original.querySelectorAll('input[id],select[id],textarea[id]')].map(e=>[e.id,e.value]);fdmForm();for(const [key,value] of values){const el=FDM.form?.querySelector('#'+key);if(el)el.value=value}}else{FDM.screen='list';fdmRender();fdmRefresh()}}},80)}
window.addEventListener('resize',fdmSize);new MutationObserver(fdmSize).observe(document.documentElement,{attributes:true,attributeFilter:['class']});document.addEventListener('betreuung:office-event',event=>{if(event.detail?.area==='finance'){financeDatenStand=0;if(fdmOwned())fdmRefresh()}});window.addEventListener('mobileCaseChatReturned',()=>{FDM.guard?.activate();if(FDM.pending&&fdmOwned()&&!FDM.form)fdmRefresh()});

})();
