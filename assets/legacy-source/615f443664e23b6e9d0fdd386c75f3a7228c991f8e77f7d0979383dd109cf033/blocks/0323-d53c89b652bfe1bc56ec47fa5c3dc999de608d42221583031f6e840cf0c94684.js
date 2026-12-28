
(function(){
'use strict';
/* Nutzerwunsch: das Dokument "Betreuervergütung" (Report-Typ 'remuneration', SCHEMAS.remuneration)
   und die Büroorganisation-Ausgangsrechnungen sollen gekoppelt werden: (1) das Dokument holt sich
   die nächste freie Rechnungsnummer aus /api/invoices/next-number, (2) sobald ein Versandweg im
   Sendemenü bestätigt wird (phase4MarkStatus - siehe dortiger Kommentar "Version 0.95: mehrere
   bestätigte Versandwege je Export", der Button-Klick ist dort ein TOGGLE, kein reiner "sent"-Event),
   wird für einen Vergütungsantrag automatisch ein Ausgangsrechnungen-Eintrag angelegt.
   Bewusst als non-invasive Wraps um bereits bestehende globale Funktionen umgesetzt
   (renderReportHeader/openReport/phase4MarkStatus), kein Eingriff in deren Originalkörper - exakt
   dasselbe bereits mehrfach in dieser Datei verwendete Muster (siehe z.B. die eigenen, bereits
   vorhandenen phase4MarkStatus-Wraps an früherer Stelle). Rechnungsnummer lebt bewusst NICHT als
   generisches SCHEMA-Feld, sondern wie der Berichtszeitraum in report.meta.invoiceNumber - nutzt
   damit die bereits bestehende generische [data-meta]-Bindung aus bindReportInputs() mit, keine neue
   Bind-Logik nötig. */

async function fetchNextInvoiceNumber(){
  // Mode-aware: im Lokal-Modus gibt es keine Server-Route - die naechste freie Nummer wird aus
  // window.bueroLocal.invoiceEntries berechnet, exakt im selben Format NNN-JJJJ und nach derselben
  // Max+1-Logik wie invoiceNextLocalNumber() im Ausgangsrechnungen-Modul (dort modulprivat, hier
  // bewusst reimplementiert statt das andere Modul anzufassen).
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const y=String(new Date().getFullYear());
    const pat=new RegExp('^(\\d{3})-'+y+'$');
    let max=0;
    ((window.bueroLocal&&window.bueroLocal.invoiceEntries)||[]).forEach(inv=>{const m=pat.exec(inv.reNummer||'');if(m)max=Math.max(max,Number(m[1]));});
    return String(max+1).padStart(3,'0')+'-'+y;
  }
  try{
    const res=await fetch('/api/invoices/next-number',{credentials:'same-origin'});
    if(!res.ok)return null;
    const d=await res.json();
    return d.nextNumber||null;
  }catch(_e){return null}
}

// ===== 1) Rechnungsnummer-Feld im Kopf des Vergütungsantrags =====
if(typeof window.renderReportHeader==='function'){
  const baseRenderReportHeader=window.renderReportHeader;
  window.renderReportHeader=function(def,report){
    let html=baseRenderReportHeader.apply(this,arguments);
    if(def&&def.id==='remuneration'){
      html+=`<div class="report-subtitle no-print">Rechnungsnummer: <input class="inline-period" id="remInvoiceNumberInput" data-meta="invoiceNumber" value="${escAttr(report.meta.invoiceNumber||'')}" placeholder="wird automatisch vergeben" style="width:110px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"> <button type="button" class="btn light" style="padding:2px 8px;font-size:11px" onclick="window.__remunerationFillInvoiceNumber()">Nächste Nummer holen</button> <button type="button" class="btn" style="padding:2px 8px;font-size:11px" onclick="window.__remunerationCreateInvoice()" title="Erstellt aus dieser Vergütungsberechnung eine Ausgangsrechnung (Empfänger = Betreuungsgericht, Betrag = Vergütungssumme).">Als Ausgangsrechnung übernehmen</button></div>`;
    }
    return html;
  };
  try{renderReportHeader=window.renderReportHeader}catch(_e){}
}

window.__remunerationFillInvoiceNumber=async function(){
  const next=await fetchNextInvoiceNumber();
  if(!next){toast('Rechnungsnummer konnte nicht ermittelt werden.');return}
  if(state.reports.remuneration){
    state.reports.remuneration.meta.invoiceNumber=next;
    saveState();
  }
  const input=document.getElementById('remInvoiceNumberInput');
  if(input)input.value=next;
  toast(`Rechnungsnummer ${next} übernommen.`);
};

// Beim Öffnen des Vergütungsantrags automatisch die nächste Nummer vorbelegen - aber NUR wenn noch
// keine gesetzt ist (ein bereits nummeriertes, erneut geöffnetes Dokument darf nicht stillschweigend
// eine neue Nummer bekommen).
if(typeof window.openReport==='function'){
  const baseOpenReport=window.openReport;
  window.openReport=function(id){
    const result=baseOpenReport.apply(this,arguments);
    if(id==='remuneration'&&state.reports.remuneration&&!state.reports.remuneration.meta.invoiceNumber){
      fetchNextInvoiceNumber().then(next=>{
        if(!next||!state.reports.remuneration||state.reports.remuneration.meta.invoiceNumber)return;
        state.reports.remuneration.meta.invoiceNumber=next;
        saveState();
        const input=document.getElementById('remInvoiceNumberInput');
        if(input)input.value=next;
      });
    }
    return result;
  };
  try{openReport=window.openReport}catch(_e){}
}

// ===== 2) Automatische Ausgangsrechnung bei bestätigtem Versand =====
// Rechnet die Vergütungssumme headless (ohne DOM) nach exakt derselben Formel wie
// updateRemuneration() (siehe dort) - der Gesamtbetrag wird nirgends als eigenes Feld gespeichert.
function remunerationTotal(){
  if(typeof getReportValue!=='function')return 0;
  const rows=getReportValue('rem_sections','remuneration')||[],stage=getReportValue('rem_stage','remuneration')||'';
  /* V1.59.2 (A6): exakt derselbe Rechenkern wie updateRemuneration (remTotalsV1592) - inklusive
     der Auftrennung von CROSS-Abschnitten und der Cent-Rundung je Zeile. Bei unklaren Zeilen
     wird KEINE Zahl geliefert (null), sonst entstuende aus einer stillen Null eine automatische
     Ausgangsrechnung ueber 0,00 EUR. */
  const ergV1592=remTotalsV1592(rows,stage);
  if(ergV1592.fehler.length)return null;
  return ergV1592.total;
}

// Fall-Label mode-aware: online aus /api/cases (aktiver Server-Fall), lokal aus dem Multi-Fall-
// Register (caseIdentityOf->findCaseEntry.label, exakt das Label, das auch die Ausgangsrechnungen-
// Fallauswahl anzeigt) mit Fallback auf caseLabelOf(state).
async function invoiceCaseLabel(){
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{
      if(typeof window.caseIdentityOf==='function'&&typeof window.findCaseEntry==='function'){
        const id=window.caseIdentityOf(state);
        const entry=id?window.findCaseEntry(id):null;
        if(entry&&entry.label)return entry.label;
      }
      if(typeof window.caseLabelOf==='function')return window.caseLabelOf(state)||'';
    }catch(_e){}
    return '';
  }
  if(!window.__activeServerCaseId)return '';
  try{
    const res=await fetch('/api/cases',{credentials:'same-origin'});
    if(!res.ok)return '';
    const d=await res.json();
    const c=(d.cases||[]).find(x=>x.id===window.__activeServerCaseId);
    return c?c.label:'';
  }catch(_e){return ''}
}

// Gemeinsamer Kern (mode-aware): legt aus dem aktuellen Vergütungsantrag EINEN
// Ausgangsrechnungen-Eintrag an - lokal in window.bueroLocal.invoiceEntries (Muster wie
// __invoiceSave), online per POST /api/invoices. Gibt die verwendete Rechnungsnummer zurück
// (oder null bei Fehler). Betrag = headless nachgerechnete Vergütungssumme (remunerationTotal),
// Empfänger = Betreuungsgericht.
async function pushRemunerationInvoice(recipientFallback){
  const report=state.reports.remuneration;
  if(!report)return null;
  let reNummer=report.meta.invoiceNumber;
  if(!reNummer){
    reNummer=await fetchNextInvoiceNumber();
    if(reNummer){report.meta.invoiceNumber=reNummer;saveState()}
  }
  if(!reNummer){toast('Ausgangsrechnung konnte nicht angelegt werden: keine Rechnungsnummer.');return null}
  const summe=remunerationTotal();
  /* V1.59.2 (Rechenkern-Audit A6): lieber keine Rechnung als eine ueber 0,00 EUR. */
  if(summe==null||!Number.isFinite(summe)){toast('Ausgangsrechnung nicht angelegt: Der Vergütungsbetrag ist nicht vollständig berechenbar – bitte die Abschnitte im Vergütungsantrag prüfen.');return null}
  if(!(summe>0)){toast('Ausgangsrechnung nicht angelegt: Der errechnete Vergütungsbetrag ist 0,00 € – bitte den Vergütungsantrag prüfen.');return null}
  const payload={
    reDatum:new Date().toLocaleDateString('de-DE'),
    reNummer,
    empfaenger:state.caseData?.care?.courtName||recipientFallback||'',
    verwendungszweck:'Betreuervergütung',
    caseLabel:await invoiceCaseLabel(),
    /* Die Rechnung entsteht AUS diesem Verguetungsantrag - Kennung und Dokumentart mitgeben,
       damit die Verbindung nicht allein an der RE-Nummer im Text haengt (Befund 25.08.). */
    caseId:String(window.__activeServerCaseId||''),
    reportId:'remuneration',
    rechnungszeitraum:[report.meta.periodFrom,report.meta.periodTo].filter(Boolean).join('-'),
    summe
  };
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    if(!window.bueroLocal||!Array.isArray(window.bueroLocal.invoiceEntries)){toast('Büroorganisation-Daten nicht verfügbar.');return null}
    const lokalId=window.newBueroLocalId();
    window.bueroLocal.invoiceEntries.push({id:lokalId,...payload,summe:Number(summe)||0,eingangDatum:null,eingangsbetrag:null,faelligAm:(window.__invoiceStandardFaellig?window.__invoiceStandardFaellig(payload&&payload.reDatum):''),status:'gestellt'});
    window.saveBueroLocal();
    report.meta.invoiceId=String(lokalId);
    return reNummer;
  }
  try{
    const res=await fetch('/api/invoices',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){toast('Ausgangsrechnung konnte nicht angelegt werden.');return null}
    /* Rueckrichtung: die Kennung der erzeugten Rechnung im Antrag ablegen. Die RE-Nummer allein
       traegt nicht - wird sie im Dokument spaeter von Hand geaendert, zerreisst die Verbindung
       stillschweigend (Befund 25.08.). Ein Fehlschlag hier ist unkritisch: die Rechnung steht,
       nur der Rueckverweis fehlt, und die Vorwaertsrichtung caseId+reportId bleibt intakt. */
    /* Die Route antwortet mit der Huelle {invoice:{id,...}}; frueher wurde eine Ebene zu hoch
       gelesen, deshalb blieb der Rueckverweis online IMMER leer. Beide Formen zulassen. */
    try{const antwort=await res.json();const angelegt=antwort&&(antwort.invoice||antwort);if(angelegt&&angelegt.id!=null)report.meta.invoiceId=String(angelegt.id)}catch(_e){}
    return reNummer;
  }catch(_e){toast('Ausgangsrechnung konnte nicht angelegt werden (Server nicht erreichbar).');return null}
}

// entry.autoInvoiceCreated markiert bereits verarbeitete Versandeintraege - verhindert Duplikate,
// wenn z.B. zusaetzlich zu "Mail versendet" spaeter noch "eBO versendet" fuer DASSELBE Dokument
// bestaetigt wird (ein zweiter genuiner "neu bestaetigt"-Event fuer denselben Eintrag, aber es soll
// nur EINE Ausgangsrechnung je Vergütungsantrags-Versand entstehen, nicht eine je Kanal).
async function createInvoiceFromRemuneration(entry){
  if(entry.autoInvoiceCreated)return;
  const num=await pushRemunerationInvoice(entry.recipient);
  if(!num)return;
  entry.autoInvoiceCreated=true;
  const r=state.reports.remuneration;if(r)r.meta.invoiceCreatedNumber=num;
  saveState();
  toast(`Ausgangsrechnung ${num} automatisch angelegt.`);
}

// Expliziter Button "Als Ausgangsrechnung übernehmen" im Vergütungsantrag - erzeugt die
// Ausgangsrechnung auf Knopfdruck (unabhängig vom Versand). Dedup: wurde für dieselbe
// Rechnungsnummer schon eine Rechnung erzeugt, wird rückgefragt.
window.__remunerationCreateInvoice=async function(){
  const report=state.reports&&state.reports.remuneration;
  if(!report){toast('Kein Vergütungsantrag geöffnet.');return}
  const cur=report.meta.invoiceNumber;
  if(cur&&report.meta.invoiceCreatedNumber===cur){
    if(!confirm(`Für Rechnungsnummer ${cur} wurde bereits eine Ausgangsrechnung erzeugt. Erneut anlegen?`))return;
  }
  const num=await pushRemunerationInvoice('');
  if(!num)return;
  report.meta.invoiceCreatedNumber=num;
  saveState();
  toast(`Ausgangsrechnung ${num} übernommen.`);
};

// "print" bewusst ausgenommen - Nutzerwunsch war explizit "sobald sie als VERSENDET bestätigt
// wurde", nicht gedruckt. wasConfirmed/nachher-Vergleich statt reinem status-Parameter noetig, da
// phase4MarkStatus ein TOGGLE ist (zweiter Klick auf denselben Kanal entfernt die Bestätigung
// wieder) - ein naiver "status==='sent'"-Check würde auch beim Entfernen einer Bestätigung feuern.
if(typeof window.phase4MarkStatus==='function'&&typeof window.phase4Find==='function'&&typeof window.phase4Channels==='function'){
  const baseMarkStatus=window.phase4MarkStatus;
  window.phase4MarkStatus=function(id,status,channel){
    const entry=phase4Find(id);
    // Büro-Dokumente stehen nicht in der Fall-Exporthistorie -> Statusbestätigung ins Büro-Versandprotokoll.
    if(!entry&&(status==='sent'||status==='printed')&&typeof window.__bdocMarkLatestSend==='function'&&/^buero_/.test(String(typeof currentReport!=='undefined'?currentReport:''))){window.__bdocMarkLatestSend(currentReport,status==='printed'?'print':(channel||'mail'));if(typeof toast==='function')toast('✓ Im Büro-Versandprotokoll bestätigt.');return;}
    const wasConfirmed=entry?phase4Channels(entry).includes(channel):false;
    const result=baseMarkStatus.apply(this,arguments);
    if(entry&&!wasConfirmed&&channel!=='print'&&entry.reportId==='remuneration'&&phase4Channels(entry).includes(channel)){
      createInvoiceFromRemuneration(entry);
    }
    return result;
  };
  try{phase4MarkStatus=window.phase4MarkStatus}catch(_e){}
}

})();
