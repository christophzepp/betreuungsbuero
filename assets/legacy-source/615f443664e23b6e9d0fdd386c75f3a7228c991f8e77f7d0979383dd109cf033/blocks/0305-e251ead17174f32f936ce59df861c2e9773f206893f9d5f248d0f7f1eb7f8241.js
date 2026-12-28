
(function(){
'use strict';
/* Plan Abschnitt AL, Phase 4: Büroorganisation - Ausgangsrechnungen. Büroweiter Rechnungsausgang,
   optionale Fall-Zuordnung per freiem Bezeichnungstext (case_label, gleiches Muster wie bei
   Kalender/Aufgaben - siehe calendar-todo-script-v1). Läuft hinter der BESTEHENDEN
   Fallverwaltungs-Berechtigung (requireViewCases/requireEditCases), keine eigene neue Berechtigung
   nötig (kein Gehaltsbezug, anders als Finanzen). Differenz wird live berechnet, nie gespeichert. */

let invoiceEntries=[];
let invoiceFormEditId=null;
let invoiceFormOpen=false;
let invoiceCases=[];
let invoiceFilterYear='alle';

function fmtEuro2(n){
  if(n==null||n==='')return '';
  const v=Number(n)||0;
  return v.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
}
function invoiceOfficeCompanyName(){
  try{
    const op=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile);
    const name=op&&(op.companyName||op.company||op.name);
    if(name)return String(name).trim();
  }catch(_e){}
  return (typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)?String(OFFICE.name).trim():'';
}

window.__invoicesGet=fetchInvoices;window.__invoiceDiff=invoiceDiff;window.__invoiceStatus=invoiceStatusOf;window.__invoiceOffen=invoiceIstOffen;window.__invoiceOffenerBetrag=invoiceOffenerBetrag;window.__invoiceBewilligt=invoiceIstBewilligt;window.__invoiceStandardFaellig=invoiceStandardFaellig; /* Dashboard-Detailliste Ausgangsrechnungen + Vergütungs-Pipeline: EINE Statuswahrheit */
/* 25.08.2026 - Fallbezug einer Rechnung: Es gibt ihn auf ZWEI Wegen. Neu angelegte Rechnungen
   tragen die belastbare Fallkennung caseId; Altbestand, Excel-Import und bewusst fallfreie
   Rechnungen haben nur das freie Etikett caseLabel. Beim Vergleich hat die Kennung Vorrang,
   das Etikett bleibt Rueckfallebene - sonst verlieren genau die Altzeilen ihren Fallbezug,
   um derentwillen das Textfeld ueberhaupt eingefuehrt wurde. Etiketten treten in mehreren
   Schreibweisen auf ("Mustermann, Max" vs. "Max Mustermann", teils mit Klammerzusatz),
   deshalb wird fuer den Textvergleich normalisiert. */
function invoiceNrmLabel(x){return String(x||'').toLowerCase().replace(/\s*\([^)]*\)\s*$/,'')
  .split(/[^a-z0-9äöüß]+/).filter(Boolean).sort().join(' ')}
function invoiceGehoertZuFall(inv,caseId,label){
  if(!inv)return false;
  const iid=String(inv.caseId||'').trim(),zid=String(caseId||'').trim();
  if(iid&&zid)return iid===zid;
  const l=invoiceNrmLabel(label);
  return !!l&&invoiceNrmLabel(inv.caseLabel)===l;
}
window.__invoiceNrmLabel=invoiceNrmLabel;window.__invoiceGehoertZuFall=invoiceGehoertZuFall;
/* Liefert {id,label} statt blosser Etiketten: das Rechnungsformular speichert seit 25.08.2026
   die Fallkennung mit, und ohne die id waere die Auswahl wieder ein Namensrate-Verfahren. */
async function fetchKnownCases(){
  const strict=arguments[0]===true;
  // Nutzerwunsch Runde 10: im Lokal-Modus gibt es keine Server-Fallliste - window.caseRegistry
  // (lokales Multi-Fall-Register, siehe case-registry-v161) uebernimmt hier dieselbe Rolle.
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    return (window.caseRegistry||[]).filter(e=>!e.archived&&e.label)
      .map(e=>({id:String(e.id||''),label:String(e.label)}));
  }
  try{
    const res=await fetch('/api/cases',{credentials:'same-origin'});
    if(!res.ok){if(strict)throw new Error('Fallliste konnte nicht geladen werden.');return []}
    const d=await res.json();
    return (d.cases||[]).filter(c=>!c.archived&&c.label).map(c=>({id:String(c.id||''),label:String(c.label)}));
  }catch(_e){if(strict)throw _e;return []}
}

async function fetchInvoices(){
  const strict=arguments[0]===true;
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return (window.bueroLocal.invoiceEntries||[]).slice();
  try{
    const res=await fetch('/api/invoices',{credentials:'same-origin'});
    if(!res.ok){
      if(strict)throw new Error(res.status===403?'Keine Berechtigung, Ausgangsrechnungen anzusehen.':'Ausgangsrechnungen konnten nicht geladen werden.');
      if(res.status===403)toast('Keine Berechtigung, Ausgangsrechnungen anzusehen.');
      else toast('Ausgangsrechnungen konnten nicht geladen werden.');
      return [];
    }
    const data=await res.json();
    return data.invoices||[];
  }catch(_e){if(strict)throw _e;toast('Server nicht erreichbar.');return [];}
}

// Lokal-Modus-Pendant zu GET /api/invoices/next-number (server/routes/invoices.js) - identisches
// Format NNN-JJJJ, damit lokal erzeugte und online erzeugte Rechnungsnummern konsistent aussehen.
function invoiceNextLocalNumber(year){
  const y=String(year||new Date().getFullYear());
  /* Dieselbe Regel wie serverseitig: beide Serien erkennen, die gefuehrte fortsetzen. Sonst
     beginnt der Lokalmodus bei bestehender RE-Serie eine zweite Zaehlung (Befund Review 25.08.). */
  const kurz=new RegExp(`^(\\d{3,})-${y}$`), lang=new RegExp(`^RE-${y}-(\\d{4,})$`), langIrgendwann=/^RE-\d{4}-\d{4,}$/;
  let maxKurz=0,maxLang=0,langGefuehrt=false;
  (window.bueroLocal.invoiceEntries||[]).forEach(inv=>{
    const n=String(inv.reNummer||'').trim();
    const a=kurz.exec(n); if(a)maxKurz=Math.max(maxKurz,Number(a[1]));
    const b=lang.exec(n); if(b)maxLang=Math.max(maxLang,Number(b[1]));
    if(langIrgendwann.test(n))langGefuehrt=true;
  });
  if(maxLang>0||langGefuehrt)return 'RE-'+y+'-'+String(maxLang+1).padStart(4,'0');
  return String(maxKurz+1).padStart(3,'0')+'-'+y;
}

function invoiceDiff(inv){
  if(inv.eingangsbetrag==null||inv.eingangsbetrag==='')return null;
  return (Number(inv.eingangsbetrag)||0)-(Number(inv.summe)||0);
}
/* ═══════════ Vergütungs-Pipeline (25.08.2026): EINE Wahrheit fuer den Rechnungsstatus ═══════════
   Vorher leiteten DREI Stellen den Zustand unterschiedlich ab - Menue-Abzeichen ("kein
   Eingangsdatum"), Dashboard ("Differenz < 0") und Fall-Zeitleiste ("Datum ODER Betrag") - eine
   teilbezahlte Rechnung galt gleichzeitig als bezahlt und als offen. Alle Verbraucher rufen jetzt
   diese Funktion. 'ueberfaellig' wird berechnet, nicht gespeichert. */
function invoiceIso(wert){
  const t=String(wert||'').trim();
  const de=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  if(de)return de[3]+'-'+String(de[2]).padStart(2,'0')+'-'+String(de[1]).padStart(2,'0');
  return /^\d{4}-\d{2}-\d{2}/.test(t)?t.slice(0,10):'';
}
function invoiceHeuteIso(){const d=new Date(),z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate());}
const INVOICE_STATUS_TEXT={entwurf:'Entwurf',gestellt:'gestellt',bewilligt:'bewilligt',teilbezahlt:'teilbezahlt',bezahlt:'bezahlt',ueberfaellig:'überfällig',storniert:'storniert'};
/* Lokalmodus hat keinen Server, der das Zahlungsziel setzt - dieselbe Regel hier. */
function invoiceStandardFaellig(reDatum){
  const iso=invoiceIso(reDatum);
  if(!iso)return '';
  const d=new Date(iso+'T00:00:00');
  if(isNaN(d.getTime()))return '';
  d.setDate(d.getDate()+30);
  const z=n=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate());
}
function invoiceStatusOf(inv){
  if(!inv)return 'gestellt';
  const gesetzt=String(inv.status||'').trim();
  if(gesetzt==='storniert')return 'storniert';
  const summe=Number(inv.summe)||0;
  const eingang=(inv.eingangsbetrag==null||inv.eingangsbetrag==='')?null:(Number(inv.eingangsbetrag)||0);
  /* 1) Zahlung schlaegt jeden gespeicherten Status - Geld ist die haerteste Tatsache.
     Die summe>0-Schranke faellt bewusst weg: eine Null- oder Gutschriftrechnung liesse sich sonst
     nie abschliessen (Befund Review 25.08.). */
  if(eingang!=null&&eingang+0.005>=summe)return 'bezahlt';
  if(eingang!=null&&eingang>0&&eingang<summe)return 'teilbezahlt';
  /* Eingangsdatum ohne Betrag = vollstaendig bezahlt (so bucht der 'Gebucht'-Knopf). */
  if(String(inv.eingangDatum||'').trim()&&(eingang==null||summe<=0))return 'bezahlt';
  /* 2) Ausdruecklich gesetzte Zahlungsstatus ehren (Verrechnung ohne Kontoeingang o. ae.).
     Ohne diesen Zweig waeren 'bezahlt'/'teilbezahlt' im Formular wirkungslos. */
  if(gesetzt==='bezahlt')return 'bezahlt';
  if(gesetzt==='teilbezahlt')return 'teilbezahlt';
  /* 3) Noch kein Geld: Faelligkeit entscheidet. Fehlt sie (Altbestand, Lokalmodus, Import),
     wird sie aus dem Rechnungsdatum abgeleitet - sonst koennte nichts je ueberfaellig werden. */
  const faellig=invoiceIso(inv.faelligAm)||invoiceStandardFaellig(inv.reDatum);
  const bewilligt=gesetzt==='bewilligt'||!!String(inv.bewilligtAm||'').trim();
  if(faellig&&faellig<invoiceHeuteIso())return 'ueberfaellig';
  if(bewilligt)return 'bewilligt';
  if(gesetzt==='entwurf')return 'entwurf';
  return 'gestellt';
}
/* Bewilligung ist eine EIGENSCHAFT, kein Zustand: eine ueberfaellige Rechnung kann bewilligt sein.
   Die Ansicht zeigt das als Zusatz, damit der Festsetzungsbeschluss nicht unsichtbar wird. */
function invoiceIstBewilligt(inv){
  return !!inv&&(String(inv.status||'').trim()==='bewilligt'||!!String(inv.bewilligtAm||'').trim());
}
function invoiceStatusText(inv){return INVOICE_STATUS_TEXT[invoiceStatusOf(inv)]||'gestellt'}
/* Offen = Geld steht noch aus (deckt gestellt, bewilligt, teilbezahlt und ueberfaellig ab). */
function invoiceIstOffen(inv){return ['gestellt','bewilligt','teilbezahlt','ueberfaellig','entwurf'].includes(invoiceStatusOf(inv))}
function invoiceOffenerBetrag(inv){
  const summe=Number(inv&&inv.summe)||0;
  const eingang=(!inv||inv.eingangsbetrag==null||inv.eingangsbetrag==='')?0:(Number(inv.eingangsbetrag)||0);
  if(!invoiceIstOffen(inv))return 0;
  return Math.max(0,Math.round((summe-eingang)*100)/100);
}
function invoiceYearOfDate(v){
  const s=String(v||'').trim();
  let m=s.match(/^(\d{4})-\d{2}-\d{2}/);
  if(m)return m[1];
  m=s.match(/^\d{1,2}\.\d{1,2}\.(\d{4})/);
  if(m)return m[1];
  m=s.match(/^(\d{4})/);
  return m?m[1]:'';
}
function invoiceFilteredEntries(){
  if(imMobile()&&imOwned())return imRows();
  if(invoiceFilterYear==='alle')return invoiceEntries.slice();
  return invoiceEntries.filter(inv=>{
    const y=invoiceYearOfDate(inv.reDatum)||invoiceYearOfDate(inv.eingangDatum)||(String(inv.reNummer||'').match(/(\d{4})/)||[])[1]||'';
    return y===invoiceFilterYear;
  });
}
function invoiceYearSelectHTML(){
  const years=[...new Set(invoiceEntries.map(inv=>invoiceYearOfDate(inv.reDatum)||invoiceYearOfDate(inv.eingangDatum)||(String(inv.reNummer||'').match(/(\d{4})/)||[])[1]||'').filter(Boolean))].sort((a,b)=>b.localeCompare(a));
  if(invoiceFilterYear!=='alle'&&!years.includes(invoiceFilterYear))invoiceFilterYear='alle';
  return `<label>Jahr <select onchange="window.__invoiceFilterYear(this.value)"><option value="alle" ${invoiceFilterYear==='alle'?'selected':''}>Alle</option>${years.map(y=>`<option value="${escAttr(y)}" ${invoiceFilterYear===y?'selected':''}>${esc(y)}</option>`).join('')}</select></label>`;
}

function invoiceRowHTML(inv){
  const diff=invoiceDiff(inv);
  const diffText=diff==null?'':fmtEuro2(diff);
  const diffClass=diff==null?'':(diff<0?'invoice-diff-neg':'invoice-diff-pos');
  const zustand=invoiceStatusOf(inv);
  const faelligIso=invoiceIso(inv.faelligAm)||invoiceStandardFaellig(inv.reDatum);
  const faelligDe=faelligIso?(faelligIso.slice(8,10)+'.'+faelligIso.slice(5,7)+'.'+faelligIso.slice(0,4)):'';
  const tage=faelligIso?Math.round((new Date(faelligIso+'T00:00:00')-new Date(invoiceHeuteIso()+'T00:00:00'))/86400000):null;
  const faelligText=!faelligDe?'—':(zustand==='ueberfaellig'?`<span class="inv-status inv-ueberfaellig">${faelligDe}<br><small>${Math.abs(tage)} Tage überfällig</small></span>`
    :(['bezahlt','storniert'].includes(zustand)?faelligDe:`${faelligDe}${tage!=null&&tage<=14?`<br><small>in ${tage} Tagen</small>`:''}`));
  return `<tr>
    <td>${esc(inv.reDatum)}</td><td>${esc(inv.reNummer)}</td><td>${esc(inv.empfaenger)}</td><td>${esc(inv.verwendungszweck)}</td>
    <td>${esc(inv.caseLabel)}</td><td>${esc(inv.rechnungszeitraum)}</td><td>${fmtEuro2(inv.summe)}</td>
    <td><span class="inv-status inv-${zustand}">${esc(INVOICE_STATUS_TEXT[zustand]||zustand)}</span>${(zustand==='ueberfaellig'&&invoiceIstBewilligt(inv))?'<br><small title="Festsetzungsbeschluss liegt vor">bewilligt</small>':''}</td>
    <td style="white-space:nowrap">${faelligText}</td>
    <td>${esc(inv.eingangDatum)}</td><td>${fmtEuro2(inv.eingangsbetrag)}</td><td class="${diffClass}">${diffText}</td>
    <td style="white-space:nowrap;text-align:right">${((zustand==='gestellt'||zustand==='ueberfaellig')&&!invoiceIstBewilligt(inv))?`<button type="button" class="btn light" title="Festsetzungsbeschluss liegt vor" onclick="window.__invoiceMarkApproved('${escAttr(inv.id)}')">Bewilligt</button> `:''}${inv.eingangDatum?'':`<button type="button" class="btn" onclick="window.__invoiceMarkPaid('${escAttr(inv.id)}')">Gebucht</button> `}<button type="button" class="btn light" onclick="window.__invoiceEdit('${escAttr(inv.id)}')">Bearbeiten</button> <button type="button" class="btn danger" onclick="window.__invoiceDelete('${escAttr(inv.id)}')">Löschen</button></td>
  </tr>`;
}

/* Die Auswahl traegt seit 25.08.2026 die FALLKENNUNG als Wert und das Etikett als data-label.
   Zwei Fallen, die es zu vermeiden gilt:
   (1) Traegt eine Altrechnung ein Etikett, zu dem es keinen Fall (mehr) gibt, darf das Oeffnen
       und Speichern das Etikett NICHT stillschweigend loeschen - genau so ist zuletzt das
       Zahlungsziel verschwunden. Dafuer gibt es die Sonderzeile '__keep'.
   (2) Altrechnungen ohne Kennung sollen trotzdem vorausgewaehlt erscheinen, wenn ihr Etikett
       zu einem bekannten Fall passt - deshalb der normalisierte Vergleich. */
function invoiceCaseSelectHTML(inv){
  const invId=String((inv&&inv.caseId)||'').trim();
  const invLabel=String((inv&&inv.caseLabel)||'').trim();
  /* Reihenfolge: erst die Kennung, dann das Etikett. Der Etikettenweg gilt AUCH, wenn eine
     Kennung dasteht, die zu keinem lebenden Fall mehr passt - sonst zeigte eine Rechnung mit
     verwaister Kennung "nicht mehr im Bestand" an, obwohl ihr Fall unter neuer Kennung existiert. */
  const treffer=(invId&&invoiceCases.find(c=>c.id===invId))
    ||(invLabel&&invoiceCases.find(c=>invoiceNrmLabel(c.label)===invoiceNrmLabel(invLabel)))
    ||null;
  const gewaehlt=treffer?treffer.id:'';
  /* Auch eine Rechnung MIT Kennung, aber OHNE Etikett braucht die Halte-Zeile: sonst stuende
     "Kein Fall zugeordnet" vorgewaehlt da und das Speichern loeschte die Kennung (Befund
     25.08.2026, Fall E). */
  const verwaist=!treffer&&(!!invLabel||!!invId);
  const zeilen=invoiceCases.map(c=>`<option value="${escAttr(c.id)}" data-label="${escAttr(c.label)}"`
    +`${gewaehlt===c.id?' selected':''}>${esc(c.label)}</option>`).join('');
  const halten=verwaist?`<option value="__keep" data-label="${escAttr(invLabel)}" selected>`
    +`${esc(invLabel||'Fall nicht in der Liste')} — nicht mehr im Bestand</option>`:'';
  return `<select id="invoiceFormCaseId"><option value="" data-label=""`
    +`${(!gewaehlt&&!verwaist)?' selected':''}>Kein Fall zugeordnet</option>${halten}${zeilen}</select>`;
}
function invoiceFormHTML(){
  const inv=invoiceFormEditId?invoiceEntries.find(x=>x.id===invoiceFormEditId):null;
  return `<div class="finance-form invoice-form">
    <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="review-field"><label>RE-Datum</label>${window.__dateFieldHTML('invoiceFormReDatum',inv?imDate(inv.reDatum):'')}</div>
      <div class="review-field"><label>RE-Nummer</label><input id="invoiceFormReNummer" value="${escAttr(inv?inv.reNummer:'')}"></div>
      <div class="review-field"><label>Rechnungsempfänger</label><input id="invoiceFormEmpfaenger" value="${escAttr(inv?inv.empfaenger:'')}"></div>
      <div class="review-field"><label>Verwendungszweck</label><input id="invoiceFormVerwendungszweck" value="${escAttr(inv?inv.verwendungszweck:'')}"></div>
      <div class="review-field"><label>Fall (optional)</label>${invoiceCaseSelectHTML(inv)}</div>
      <div class="review-field"><label>Rechnungszeitraum</label><input id="invoiceFormZeitraum" value="${escAttr(inv?inv.rechnungszeitraum:'')}"></div>
      <div class="review-field"><label>Summe in €</label><input type="number" step="0.01" id="invoiceFormSumme" value="${inv?inv.summe:''}"></div>
      <div class="review-field"><label>Zahlungsziel</label>${window.__dateFieldHTML('invoiceFormFaellig',inv?((window.__isoToGermanDate&&window.__isoToGermanDate(invoiceIso(inv.faelligAm)))||''):'')}<div class="hint" style="font-size:10.5px;color:#77848e;margin-top:3px">Leer = 30 Tage ab Rechnungsdatum</div></div>
      <div class="review-field"><label>Status</label><select id="invoiceFormStatus">${[...(inv?.status==='entwurf'?['entwurf']:[]),'gestellt','bewilligt','teilbezahlt','bezahlt','storniert'].map(w=>`<option value="${w}" ${inv&&String(inv.status||'gestellt')===w?'selected':''}>${INVOICE_STATUS_TEXT[w]}</option>`).join('')}</select><div class="hint" style="font-size:10.5px;color:#77848e;margin-top:3px">Ein Zahlungseingang übersteuert die Auswahl.</div></div>
      <div class="review-field"><label>Eingang (Datum)</label>${window.__dateFieldHTML('invoiceFormEingangDatum',inv&&inv.eingangDatum?imDate(inv.eingangDatum):'')}</div>
      <div class="review-field"><label>Eingangsbetrag in €</label><input type="number" step="0.01" id="invoiceFormEingangsbetrag" value="${inv&&inv.eingangsbetrag!=null?inv.eingangsbetrag:''}"></div>
    </div>
    <div class="button-row invoice-form-footer" style="margin-top:8px">
      <button type="button" class="btn" onclick="window.__invoiceSave()">Speichern</button>
      <button type="button" class="btn secondary" onclick="window.__invoiceCancelForm()">Abbrechen</button>
    </div>
  </div>`;
}

window.__invoiceEdit=function(id){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imStartForm(id);
  invoiceFormEditId=id;
  invoiceFormOpen=true;
  renderInvoiceModal();
};
window.__invoiceCancelForm=function(){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imLeave();
  invoiceFormEditId=null;
  invoiceFormOpen=false;
  renderInvoiceModal();
};
// Nutzerwunsch: die naechste freie Rechnungsnummer soll nicht nur beim automatisch aus dem
// Vergütungsantrag erzeugten Eintrag vorbelegt sein (siehe remuneration-invoice-bridge-script-v1),
// sondern auch beim manuellen "+ Neue Rechnung" hier direkt vorgeschlagen werden. renderInvoiceModal()
// muss zuerst durchlaufen sein (baut das Formular-DOM erst asynchron auf, siehe dort), sonst existiert
// #invoiceFormReNummer noch nicht - daher await statt fire-and-forget, DANACH erst die Nummer holen.
window.__invoiceNew=async function(){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imStartForm(null);
  invoiceFormEditId=null;
  invoiceFormOpen=true;
  await renderInvoiceModal();
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const input=document.getElementById('invoiceFormReNummer');
    if(input&&!input.value.trim())input.value=invoiceNextLocalNumber();
    return;
  }
  try{
    const res=await fetch('/api/invoices/next-number',{credentials:'same-origin'});
    if(!res.ok)return;
    const d=await res.json();
    const input=document.getElementById('invoiceFormReNummer');
    if(input&&!input.value.trim())input.value=d.nextNumber||'';
  }catch(_e){/* stiller Fallback - Feld bleibt leer, manuelle Eingabe weiterhin moeglich */}
};

/* Kopflose Rechnungsanlage fuer den Schnelldialog (2026-07-26). Der Fallbezug war hier lange
   nur TEXT (caseLabel); seit 25.08.2026 wandert zusaetzlich die belastbare Fallkennung mit.
   reportId benennt die DOKUMENTART, aus der die Rechnung stammt ('remuneration' = Verguetungs-
   antrag). caseId+reportId zeigen zusammen genau auf eine Zeile in case_reports, das dort
   UNIQUE(case_id,report_id) ist - eine feinere Kennung (welche ANTRAGSFASSUNG) gibt es
   serverseitig gar nicht, weil das Dokument je Fall ueberschrieben wird. Das Etikett bleibt
   daneben stehen, weil Altbestand und fallfreie Rechnungen sonst ihre Anzeige verlieren.
   Zahlenaufbereitung wie in __mileageSave/__invoiceSave (lokal Number, online Rohwert). */
window.__invoiceQuickCreate=async function(payload){
  const p=payload||{};
  const body={reDatum:String(p.reDatum||''),reNummer:String(p.reNummer||'').trim(),
    empfaenger:String(p.empfaenger||'').trim(),verwendungszweck:String(p.verwendungszweck||'').trim(),
    caseLabel:String(p.caseLabel||''),caseId:String(p.caseId||''),reportId:String(p.reportId||''),
    rechnungszeitraum:String(p.rechnungszeitraum||'').trim(),
    summe:p.summe,eingangDatum:'',eingangsbetrag:''};
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const bl=window.bueroLocal||{};
    const list=bl.invoiceEntries=bl.invoiceEntries||[];
    const rec=Object.assign({id:window.newBueroLocalId()},body,{summe:Number(body.summe)||0,eingangDatum:null,eingangsbetrag:null,faelligAm:(window.__invoiceStandardFaellig?window.__invoiceStandardFaellig(body&&body.reDatum):''),status:'gestellt'});
    list.push(rec);window.saveBueroLocal();
    return rec;
  }
  const res=await fetch('/api/invoices',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!res.ok){let m='Rechnung konnte nicht gespeichert werden.';try{m=(await res.json()).error||m}catch(_e){}throw new Error(m)}
  return await res.json();
};
window.__invoiceNextNumber=async function(){
  try{
    if(window.isBueroLocalMode&&window.isBueroLocalMode())return invoiceNextLocalNumber(new Date().getFullYear());
    const r=await fetch('/api/invoices/next-number',{credentials:'same-origin'});
    if(r.ok){const d=await r.json();return d.nextNumber||d.number||''}   /* Route liefert nextNumber - .number war immer leer */
  }catch(_e){}
  return '';
};
/* Liest die Fallauswahl als PAAR. '__keep' behaelt das Etikett einer verwaisten Altrechnung;
   die Leerzeile loescht beides, weil der Nutzer dann ausdruecklich "Kein Fall zugeordnet"
   gewaehlt hat.
   Befund 25.08.2026: '__keep' lieferte frueher caseId:'' und LOESCHTE damit eine vorhandene
   Kennung. Die Halte-Zeile erscheint aber genau dann, wenn der Fall nur nicht in der Liste
   steht - archiviert oder dem Bearbeiter nicht zugewiesen (fetchKnownCases filtert beides
   heraus). Wer den Zahlungseingang bucht, hat die Fallzuordnung gar nicht angefasst; sie
   darf ihm nicht unter der Hand abhandenkommen. Deshalb wird die Kennung bei '__keep' NICHT
   mitgesendet: JSON.stringify laesst den fehlenden Schluessel weg, der PUT behandelt
   "nicht gesendet" als unveraendert, und im Lokalmodus behaelt {...alt,...neu} sie aus
   demselben Grund. */
function invoiceCaseAuswahl(){
  const sel=document.getElementById('invoiceFormCaseId');
  if(!sel)return {caseLabel:'',caseId:''};
  const opt=sel.selectedOptions&&sel.selectedOptions[0];
  const label=opt?String(opt.getAttribute('data-label')||''):'';
  const wert=String(sel.value||'');
  if(wert==='__keep')return {caseLabel:label};
  return {caseLabel:label,caseId:wert||''};
}
window.__invoiceSave=async function(){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imSave();
  const reNummer=document.getElementById('invoiceFormReNummer').value.trim();
  if(!reNummer){toast('RE-Nummer erforderlich.');return}
  const payload=imFormPayload();
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.invoiceEntries;
    const norm={...payload,faelligAm:payload.faelligAm||invoiceStandardFaellig(payload.reDatum),summe:Number(payload.summe)||0,eingangDatum:payload.eingangDatum||null,eingangsbetrag:payload.eingangsbetrag!=null&&payload.eingangsbetrag!==''?Number(payload.eingangsbetrag):null};
    if(invoiceFormEditId){
      const idx=list.findIndex(x=>x.id===invoiceFormEditId);
      if(idx>=0)list[idx]={...list[idx],...norm};
    }else{
      list.push({id:window.newBueroLocalId(),...norm});
    }
    window.saveBueroLocal();
    toast('Gespeichert.');
    invoiceFormEditId=null;
    invoiceFormOpen=false;
    await renderInvoiceModal();
    return;
  }
  try{
    const url=invoiceFormEditId?`/api/invoices/${encodeURIComponent(invoiceFormEditId)}`:'/api/invoices';
    const res=await fetch(url,{method:invoiceFormEditId?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){toast('Speichern fehlgeschlagen.');return}
    toast('Gespeichert.');
    invoiceFormEditId=null;
    invoiceFormOpen=false;
    await renderInvoiceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

window.__invoiceDelete=async function(id){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imDelete(id);
  if(!confirm('Diese Rechnung wirklich löschen?'))return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.invoiceEntries;
    const idx=list.findIndex(x=>x.id===id);
    if(idx>=0)list.splice(idx,1);
    window.saveBueroLocal();
    toast('Gelöscht.');
    await renderInvoiceModal();
    return;
  }
  try{
    const res=await fetch(`/api/invoices/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
    if(!res.ok){toast('Löschen fehlgeschlagen.');return}
    toast('Gelöscht.');
    await renderInvoiceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

// Nutzerwunsch: Eingang direkt bestätigen, ohne das volle Bearbeiten-Formular zu öffnen - übernimmt
// bewusst die Rechnungssumme als Eingangsbetrag (deckt den Regelfall "vollständig bezahlt" ab); bei
// abweichendem Betrag bleibt "Bearbeiten" weiterhin der Weg für eine Korrektur.
window.__invoiceMarkPaid=async function(id){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imMarkPaid(id);
  const inv=invoiceEntries.find(x=>x.id===id);
  if(!inv)return;
  const today=new Date().toLocaleDateString('de-DE');
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.invoiceEntries;
    const idx=list.findIndex(x=>x.id===id);
    if(idx>=0){list[idx].eingangDatum=today;list[idx].eingangsbetrag=inv.summe;list[idx].status='bezahlt';}
    window.saveBueroLocal();
    toast('Als gebucht markiert.');
    await renderInvoiceModal();
    return;
  }
  try{
    const res=await fetch(`/api/invoices/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({eingangDatum:today,eingangsbetrag:inv.summe,status:'bezahlt'})});
    if(!res.ok){toast('Konnte nicht als gebucht markiert werden.');return}
    toast('Als gebucht markiert.');
    await renderInvoiceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};
/* Festsetzungsbeschluss der Staatskasse: der Schritt zwischen "gestellt" und "bezahlt", in dem
   Bueros erfahrungsgemaess den Ueberblick verlieren. Setzt Status und Datum, kein Geldfluss. */
window.__invoiceMarkApproved=async function(id){
  if((imMobile()&&imOwned())||(IM.form&&imOwned()))return imMarkApproved(id);
  const inv=invoiceEntries.find(x=>x.id===id);
  if(!inv)return;
  if(invoiceIstBewilligt(inv)){toast('Diese Rechnung ist bereits als bewilligt vermerkt.');return}
  const heute=invoiceHeuteIso();
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.invoiceEntries;
    const idx=list.findIndex(x=>x.id===id);
    if(idx>=0){list[idx].status='bewilligt';list[idx].bewilligtAm=heute;}
    window.saveBueroLocal();
    toast('Als bewilligt vermerkt.');
    await renderInvoiceModal();
    return;
  }
  try{
    const res=await fetch(`/api/invoices/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({status:'bewilligt',bewilligtAm:heute})});
    if(!res.ok){toast('Konnte nicht als bewilligt vermerkt werden.');return}
    toast('Als bewilligt vermerkt.');
    await renderInvoiceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};
window.__invoiceFilterYear=function(v){
  invoiceFilterYear=v||'alle';
  renderInvoiceModal();
};


/* ══════════════════════ Vergütungs-Pipeline (Nutzerwunsch 25.08.2026) ══════════════════════
   Die Rechnungsliste ist die RUECKSCHAU auf bereits Gestelltes. Die Pipeline ergaenzt die beiden
   fehlenden Blickrichtungen:
     1. VORAUSSCHAU - welche Vergütung wird faellig? Quelle sind die vorhandenen quartalsweisen
        Vergütungsfristen je Fall (category 'verguetung'), bueroweit ueber __dashAllCases gelesen.
        Je Fall wird geprueft, ob dafuer schon eine Rechnung existiert.
     2. GELDFLUSS - was ist gestellt, bewilligt, ueberfaellig; und welche Kontobuchung passt zu
        welcher offenen Rechnung (Vorschlag, keine Automatik).                                    */
let invoicePipelineOffen=false;
let invoicePipelineDaten=null;

window.__invoicePipelineToggle=async function(){
  if(imMobile()&&imOwned())return imGo(IM.screen==='pipeline'?'list':'pipeline');
  invoicePipelineOffen=!invoicePipelineOffen;
  if(invoicePipelineOffen)invoicePipelineDaten=null;
  await renderInvoiceModal();
};

/* Offene Vergütungsfristen ueber ALLE Faelle - dieselbe Quelle wie das Fristenmodul. */
async function invoicePipelineFristen(){
  const strict=arguments[0]===true;
  const heute=invoiceHeuteIso();
  const aus=[];
  try{
    const alle=await Promise.race([
      (window.__dashAllCases?window.__dashAllCases():Promise.resolve([])),
      new Promise(res=>setTimeout(()=>res(null),8000))
    ]);
    if(strict&&alle===null)throw new Error('Zeitüberschreitung beim Laden der Vergütungsfristen.');
    (alle||[]).forEach(function(c){
      const fristen=(c.caseData&&c.caseData.fristen)||[];
      fristen.forEach(function(f){
        if(!f||String(f.category||'')!=='verguetung')return;
        if(String(f.status||'')==='erledigt')return;
        const faellig=invoiceIso(f.dueDate);
        aus.push({caseId:String(c.caseId||''),label:c.label||(c.caseData&&c.caseData.person&&c.caseData.person.fullName)||'Fall',
          titel:f.title||'Vergütungsabrechnung',faellig,
          tage:faellig?Math.round((new Date(faellig+'T00:00:00')-new Date(heute+'T00:00:00'))/86400000):null});
      });
    });
  }catch(_e){if(strict)throw _e}
  aus.sort((a,b)=>String(a.faellig||'9999').localeCompare(String(b.faellig||'9999')));
  return aus;
}

/* Zahlungsvorschlaege vom Server (Abgleich mit den Kontoumsaetzen der Buerofinanzen). */
async function invoicePipelineVorschlaege(){
  const strict=arguments[0]===true;
  /* Demo (Online-Grundlage, 6. Runde): Vorschläge aus den fiktiven Umsätzen der Banking-
     Attrappe, mit der Server-Matchlogik in vereinfachter Form (zwei Runden nummer/betrag,
     jede Buchung höchstens ein Vorschlag, je Rechnung max. 3). EINE bewusste Abweichung:
     Beträge per Math.abs - auf den Betreuten-Konten der Vorführung erscheint eine
     Vergütungszahlung als NEGATIVE Abbuchung. */
  if(window.__demoModus&&window.__bankDemoApi){
    try{
      const offen=((window.bueroLocal&&window.bueroLocal.invoiceEntries)||[]).filter(re=>invoiceIstOffen(re));
      if(!offen.length)return [];
      const acc=await window.__bankDemoApi('GET','/api/bank/accounts')||{};
      let ums=[];
      for(const a of (acc.accounts||[])){
        const t=await window.__bankDemoApi('GET','/api/bank/transactions?iban='+encodeURIComponent(a.iban)+'&limit=800')||{};
        ums=ums.concat(t.transactions||[]);
      }
      ums.sort((a,b)=>String(b.bookingDate||'').localeCompare(String(a.bookingDate||'')));
      const vergeben=new Set(),proRe={},vorschlaege=[];
      const passtNummer=(re,b)=>{const n=String(re.reNummer||'').trim();return n.length>=4&&String(b.purpose||'').replace(/\s+/g,'').includes(n.replace(/\s+/g,''));};
      const imFenster=(re,b)=>{const iso=invoiceIso(re.reDatum);return !iso||String(b.bookingDate||'')>=iso;};
      for(const runde of ['nummer','betrag']){
        for(const re of offen){
          for(const b of ums){
            if(vergeben.has(b.id)||(proRe[re.id]||0)>=3)continue;
            const summe=Number(re.summe)||0;
            const betragPasst=summe>0&&Math.abs(Math.abs(Number(b.amount)||0)-summe)<0.005;
            const nummer=passtNummer(re,b);
            if(runde==='nummer'?!nummer:(nummer||!betragPasst||!imFenster(re,b)))continue;
            vergeben.add(b.id);proRe[re.id]=(proRe[re.id]||0)+1;
            vorschlaege.push({invoiceId:re.id,reNummer:re.reNummer||'',summe:summe,buchungId:b.id,buchungsdatum:b.bookingDate,betrag:Math.abs(Number(b.amount)||0),zahler:b.counterparty||'',zweck:String(b.purpose||'').slice(0,200),guete:(nummer&&betragPasst)?'sicher':(nummer?'nummer':'betrag')});
            if(vorschlaege.length>=200)return vorschlaege;
          }
        }
      }
      return vorschlaege;
    }catch(_e){return [];}
  }
  if(!(window.__appMode==='online'&&/^https?:$/.test(location.protocol)))return [];
  try{
    const r=await fetch('/api/invoices/zahlungsvorschlaege',{credentials:'same-origin'});
    if(!r.ok){if(strict)throw new Error(r.status===403?'Für den Zahlungsabgleich fehlt die Berechtigung für Büro-Finanzen.':'Zahlungsvorschläge konnten nicht geladen werden.');return []}
    return (await r.json()).vorschlaege||[];
  }catch(_e){if(strict)throw _e;return []}
}

window.__invoiceVorschlagBuchen=async function(invoiceId,betrag,datum){
  const iso=invoiceIso(datum)||invoiceHeuteIso();
  const de=iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4);
  const inv=invoiceEntries.find(x=>String(x.id)===String(invoiceId));
  /* Eine zweite Teilzahlung ADDIERT sich zur ersten - frueher wurde sie ueberschrieben und die
     erste Zahlung verschwand aus der Akte (Befund Review 25.08.). */
  const alt=(inv&&inv.eingangsbetrag!=null&&inv.eingangsbetrag!=='')?(Number(inv.eingangsbetrag)||0):0;
  const gesamt=Math.round((alt+(Number(betrag)||0))*100)/100;
  const summe=Number(inv&&inv.summe)||0;
  const neuerStatus=(summe>0&&gesamt+0.005<summe)?'teilbezahlt':'bezahlt';
  /* Demo/Lokal: dieselbe Buchung in den RAM-Bestand statt per PUT an den Server -
     gleiches Muster wie __invoiceMarkPaid/__invoiceSave (bueroLocal + saveBueroLocal). */
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    try{
      const list=(window.bueroLocal&&window.bueroLocal.invoiceEntries)||[];
      const idx=list.findIndex(x=>String(x.id)===String(invoiceId));
      if(idx<0){toast('Rechnung nicht gefunden.');return}
      if(!String(list[idx].eingangDatum||'').trim())list[idx].eingangDatum=de;
      list[idx].eingangsbetrag=gesamt;
      list[idx].status=neuerStatus;
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      toast(neuerStatus==='teilbezahlt'?'Teilzahlung übernommen — Rest bleibt offen.':'Zahlungseingang übernommen.');
      invoicePipelineDaten=null;
      await renderInvoiceModal();
    }catch(_e){toast('Buchung fehlgeschlagen.');}
    return;
  }
  try{
    const res=await fetch('/api/invoices/'+encodeURIComponent(invoiceId),{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({eingangDatum:(inv&&String(inv.eingangDatum||'').trim())||de,eingangsbetrag:gesamt,status:neuerStatus})});
    if(!res.ok){toast('Buchung fehlgeschlagen.');return}
    toast(neuerStatus==='teilbezahlt'?'Teilzahlung übernommen — Rest bleibt offen.':'Zahlungseingang übernommen.');
    invoicePipelineDaten=null;
    await renderInvoiceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

function invoicePipelineHTML(){
  if(!invoicePipelineOffen)return '';
  const d=invoicePipelineDaten;
  if(!d)return '<div class="invoice-pipeline"><div class="calmini-agenda-empty">Pipeline wird geladen …</div></div>';
  const eur=(n)=>fmtEuro2(n);
  const offen=invoiceEntries.filter(invoiceIstOffen);
  const zustand=(w)=>offen.filter(x=>invoiceStatusOf(x)===w);
  const summe=(liste)=>liste.reduce((n,x)=>n+invoiceOffenerBetrag(x),0);
  const kachel=(titel,liste,klasse)=>`<div class="inv-kachel ${klasse||''}"><strong>${liste.length}</strong><span>${esc(titel)}</span><small>${eur(summe(liste))}</small></div>`;

  /* Vorausschau: Fristen, zu denen noch keine Rechnung im passenden Zeitraum existiert. */
  /* Abgeglichen wird ueber die Fallkennung; das normalisierte Etikett bleibt Rueckfallebene
     fuer Rechnungen ohne Kennung (Altbestand, Excel-Import). Siehe invoiceGehoertZuFall. */
  const gestellteIds=new Set(invoiceEntries.map(x=>String(x.caseId||'').trim()).filter(Boolean));
  /* Nur Rechnungen OHNE Kennung duerfen ueber ihr Etikett wirken - sonst ist das Etikett keine
     Rueckfallebene mehr, sondern ein zweiter, gleichberechtigter Weg: eine Rechnung des Falls
     "Mueller, Hans" markierte dann auch jeden gleichnamigen anderen Fall als abgerechnet und
     verdeckte dessen offene Verguetungsfrist (Befund 25.08.2026). */
  const gestellteFaelle=new Set(invoiceEntries.filter(x=>!String(x.caseId||'').trim())
    .map(x=>invoiceNrmLabel(x.caseLabel)).filter(Boolean));
  const vorschau=d.fristen.slice(0,40).map(f=>{
    const schonGestellt=(f.caseId&&gestellteIds.has(String(f.caseId)))
      ||gestellteFaelle.has(invoiceNrmLabel(f.label));
    const faelligDe=f.faellig?(f.faellig.slice(8,10)+'.'+f.faellig.slice(5,7)+'.'+f.faellig.slice(0,4)):'—';
    const dringend=f.tage!=null&&f.tage<=0;
    return `<tr${dringend?' class="inv-zeile-dringend"':''}>
      <td>${esc(f.label)}</td><td>${esc(f.titel)}</td>
      <td style="white-space:nowrap">${faelligDe}${f.tage!=null?`<br><small>${f.tage<0?Math.abs(f.tage)+' Tage überfällig':(f.tage===0?'heute':'in '+f.tage+' Tagen')}</small>`:''}</td>
      <td>${schonGestellt?'<span class="inv-status inv-bezahlt">Rechnung vorhanden</span>':'<span class="inv-status inv-gestellt">offen</span>'}</td>
    </tr>`;
  }).join('')||'<tr><td colspan="4" class="calmini-agenda-empty">Keine offenen Vergütungsfristen. Die Fristen entstehen je Fall über „Antragsfristen automatisch erzeugen“ im Vergütungsantrag.</td></tr>';

  const vorschlaege=d.vorschlaege.slice(0,25).map(v=>{
    const guete={sicher:'sicher (Nummer und Betrag)',nummer:'RE-Nummer im Verwendungszweck',betrag:'Betrag passt'}[v.guete]||v.guete;
    return `<tr>
      <td>${esc(v.reNummer)}</td><td>${eur(v.summe)}</td>
      <td>${esc(v.buchungsdatum||'')}</td><td>${eur(v.betrag)}</td>
      <td>${esc(v.zahler||'')}<br><small>${esc(String(v.zweck||'').slice(0,70))}</small></td>
      <td><span class="inv-status inv-${v.guete==='sicher'?'bezahlt':'gestellt'}">${esc(guete)}</span></td>
      <td style="text-align:right"><button type="button" class="btn mini" onclick="window.__invoiceVorschlagBuchen('${escAttr(v.invoiceId)}',${Number(v.betrag)||0},'${escAttr(v.buchungsdatum||'')}')">Als bezahlt buchen</button></td>
    </tr>`;
  }).join('')||'<tr><td colspan="7" class="calmini-agenda-empty">Keine passenden Kontobuchungen gefunden. Der Abgleich braucht eingelesene Kontoauszüge in den Bürofinanzen.</td></tr>';

  return `<div class="invoice-pipeline">
    <div class="inv-kacheln">
      ${kachel('gestellt',zustand('gestellt'))}
      ${kachel('bewilligt',zustand('bewilligt'))}
      ${kachel('teilbezahlt',zustand('teilbezahlt'))}
      ${kachel('überfällig',zustand('ueberfaellig'),'warn')}
    </div>
    <h4 class="inv-abschnitt">Vorausschau — fällige Vergütungsabrechnungen</h4>
    <div class="cf-hinweis" style="margin-bottom:6px">${(window.__appMode==='online')?'Aus den quartalsweisen Vergütungsfristen aller Fälle.':window.__demoModus?'In der Vorführung aus den Fristen des geöffneten Vorführfalls.':'Im Lokalmodus nur aus den Fristen des geöffneten Falls — die büroweite Auswertung gibt es im Online-Betrieb.'} „Rechnung vorhanden“ heißt: für diesen Fall existiert bereits eine Ausgangsrechnung — den Zeitraum bitte prüfen.</div>
    <div class="invoice-table-wrap"><table class="invoice-table"><thead><tr><th>Fall</th><th>Frist</th><th>Fällig</th><th>Status</th></tr></thead><tbody>${vorschau}</tbody></table></div>
    <h4 class="inv-abschnitt">Zahlungsabgleich — Vorschläge aus den Kontoauszügen</h4>
    <div class="cf-hinweis" style="margin-bottom:6px">${(window.__appMode==='online')?'Vorschläge, keine Automatik: gebucht wird erst per Klick. Jede Buchung wird höchstens einmal vorgeschlagen.':window.__demoModus?'Abgleich mit den fiktiven Umsätzen der Vorführkonten – gebucht wird nur im Arbeitsspeicher dieser Sitzung.':'Der Abgleich mit Kontoauszügen ist nur im Online-Betrieb verfügbar.'}</div>
    <div class="invoice-table-wrap"><table class="invoice-table"><thead><tr><th>RE-Nummer</th><th>Summe</th><th>Buchung</th><th>Betrag</th><th>Zahler / Verwendungszweck</th><th>Treffer</th><th></th></tr></thead><tbody>${vorschlaege}</tbody></table></div>
  </div>`;
}

async function renderInvoiceModal(){
  if(imMobile()){if(imOwned())return imRefresh();return imOpen()}
  if(IM.form&&imOwned())return;
  const renderTicket=++IM.seq;
  const invoiceModal=document.getElementById('modal');
  invoiceModal.classList.toggle('invoice-mobile-form-open',invoiceFormOpen&&document.documentElement.classList.contains('mobile-online-active'));
  document.getElementById('modalTitle').textContent='Ausgangsrechnungen';
  document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">Lädt …</div>';
  const invoiceLoadingBody=document.getElementById('modalBody'),invoiceLoadingNode=invoiceLoadingBody.firstElementChild;
  const [loadedInvoices,loadedCases]=await Promise.all([fetchInvoices(),fetchKnownCases()]);
  if(renderTicket!==IM.seq||!invoiceLoadingNode?.isConnected||invoiceLoadingBody.firstElementChild!==invoiceLoadingNode)return;
  invoiceEntries=loadedInvoices;invoiceCases=loadedCases;
  /* Pipeline-Daten nur laden, wenn die Ansicht offen ist - sie kostet einen Durchlauf ueber alle
     Faelle und eine Serverabfrage. */
  if(invoicePipelineOffen&&!invoicePipelineDaten){
    const [fristen,vorschlaege]=await Promise.all([invoicePipelineFristen(),invoicePipelineVorschlaege()]);
    invoicePipelineDaten={fristen,vorschlaege};
  }
  if(renderTicket!==IM.seq||!invoiceLoadingNode?.isConnected||invoiceLoadingBody.firstElementChild!==invoiceLoadingNode)return;
  const filtered=invoiceFilteredEntries();
  const rows=filtered.length?filtered.map(invoiceRowHTML).join(''):`<tr><td colspan="13" class="calmini-agenda-empty">Keine Rechnungen im aktuellen Filter.</td></tr>`;
  document.getElementById('modalBody').innerHTML=`<div class="invoice-view">
    <div class="button-row invoice-primary-actions" style="margin-bottom:10px">
      <button type="button" class="btn" onclick="window.__invoiceNew()">+ Neue Rechnung</button>
      <button type="button" class="btn light" onclick="window.__invoiceExport()">Als Excel exportieren</button>
      <button type="button" class="btn light" onclick="window.__invoiceExportPdf()">Als PDF exportieren</button>
      <button type="button" class="btn ${invoicePipelineOffen?'':'light'}" style="margin-left:auto" onclick="window.__invoicePipelineToggle()">${invoicePipelineOffen?'Pipeline ausblenden':'Vergütungs-Pipeline'}</button>
    </div>
    ${invoicePipelineHTML()}
    <div class="finance-filter-row">${invoiceYearSelectHTML()}</div>
    <div id="invoiceFormArea">${invoiceFormOpen?invoiceFormHTML():''}</div>
    <div class="invoice-table-wrap modal-scroll"><table class="invoice-table"><thead><tr>
      <th>RE-Datum</th><th>RE-Nummer</th><th>Rechnungsempfänger</th><th>Verwendungszweck</th><th>Fall</th><th>Rechnungszeitraum</th><th>Summe</th><th>Status</th><th>Fällig</th><th>Eingang</th><th>Eingangsbetrag</th><th>Differenz</th><th></th>
    </tr></thead><tbody>${rows}</tbody></table></div>
  </div>`;
}

window.openInvoiceModal=function(){
  if(imMobile())return imOpen();
  document.getElementById('modal').classList.remove('hidden');
  renderInvoiceModal();
};

// Baut eine eigenstaendige Arbeitsmappe ohne Vorlagenreste/Formeln, damit Excel den Export nicht
// wegen leerer Formelwerte oder alter Template-Zeilen reparieren muss.
window.__invoiceExport=async function(){
  try{
    const exportRows=invoiceFilteredEntries();
    if(!exportRows.length){toast('Keine Rechnungen im aktuellen Filter.');return}
    if(exportRows.length>999)throw new Error('Zu viele Rechnungen für den Export (max. 999).');
    const enc=new TextEncoder();
    const invEsc=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const colL=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;};
    const invNumVal=v=>{if(v==null||v==='')return null;const n=Number(String(v).replace(',','.'));return Number.isFinite(n)?n:null;};
    const txt=(ref,v,s=2)=>{const val=String(v==null?'':v);return val?`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${invEsc(val)}</t></is></c>`:`<c r="${ref}" s="${s}"/>`;};
    const num=(ref,v,s=3)=>v==null?`<c r="${ref}" s="${s}"/>`:`<c r="${ref}" s="${s}"><v>${v}</v></c>`;
    /* Status und Fälligkeit bewusst HINTEN (K/L): die Zellen darunter sind über feste
       Spaltenbuchstaben adressiert - ein Einschub in der Mitte würde sie stillschweigend verschieben. */
    const headers=['RE-Datum','RE-Nummer','Rechnungsempfänger','Verwendungszweck','Betreuung (Nachname, Vorname)','Rechnungszeitraum','Summe in €','Eingang','Eingangsbetrag in €','Differenz in €','Status','Fällig'];
    let rows='<row r="1">'+headers.map((h,i)=>txt(colL(i)+'1',h,1)).join('')+'</row>';
    exportRows.forEach((inv,i)=>{
      const rn=2+i,sN=invNumVal(inv.summe),eN=invNumVal(inv.eingangsbetrag),diff=(sN!=null&&eN!=null)?(eN-sN):null;
      const faelligX=invoiceIso(inv.faelligAm)||invoiceStandardFaellig(inv.reDatum);
      const cells=[txt('A'+rn,inv.reDatum),txt('B'+rn,inv.reNummer),txt('C'+rn,inv.empfaenger),txt('D'+rn,inv.verwendungszweck),txt('E'+rn,inv.caseLabel),txt('F'+rn,inv.rechnungszeitraum),num('G'+rn,sN),txt('H'+rn,inv.eingangDatum),num('I'+rn,eN),num('J'+rn,diff),txt('K'+rn,invoiceStatusText(inv)),txt('L'+rn,faelligX?(faelligX.slice(8,10)+'.'+faelligX.slice(5,7)+'.'+faelligX.slice(0,4)):'')];
      rows+=`<row r="${rn}">${cells.join('')}</row>`;
    });
    const lastRow=Math.max(1,exportRows.length+1);
    const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
      `<dimension ref="A1:L${lastRow}"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>`+
      '<cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="13" customWidth="1"/><col min="3" max="3" width="25" customWidth="1"/><col min="4" max="4" width="28" customWidth="1"/><col min="5" max="5" width="34" customWidth="1"/><col min="6" max="6" width="28" customWidth="1"/><col min="7" max="7" width="13" customWidth="1"/><col min="8" max="8" width="12" customWidth="1"/><col min="9" max="10" width="17" customWidth="1"/></cols>'+
      `<sheetData>${rows}</sheetData><pageMargins left="0.75" right="0.75" top="1" bottom="1" header="0.5" footer="0.5"/></worksheet>`;
    const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border/><border><left style="thin"><color indexed="64"/></left><right style="thin"><color indexed="64"/></right><top style="thin"><color indexed="64"/></top><bottom style="thin"><color indexed="64"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    const rels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Ausgangsrechnungen" sheetId="1" r:id="rId1"/></sheets></workbook>';
    const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const zip=phase4ZipStore([{name:'[Content_Types].xml',data:enc.encode(ct)},{name:'_rels/.rels',data:enc.encode(rels)},{name:'xl/workbook.xml',data:enc.encode(wb)},{name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},{name:'xl/styles.xml',data:enc.encode(styles)},{name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}]);
    const filename=`${fileTimestamp()} Ausgangsrechnungen.xlsx`;
    const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Ausgangsrechnungen exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};

// PDF-Export der Ausgangsrechnungen (Nutzerwunsch Runde 13). A4 quer als Tabellen-Report, gleiches
// pdf-lib-Grundgeruest wie createMileagePdf; Differenz wird - wie in der Tabelle/Excel - live
// berechnet (Eingangsbetrag − Summe) und nie gespeichert.
async function createInvoicePdf(rows){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const blue=PDFLib.rgb(.12,.31,.47),muted=PDFLib.rgb(.38,.44,.48),ink=PDFLib.rgb(.05,.07,.09),line=PDFLib.rgb(.75,.8,.83),headBg=PDFLib.rgb(.95,.96,.97);
  const pageW=841.89,pageH=595.28,marginX=40,marginBottom=40;
  // Spaltenbreiten so, dass die Tabelle innerhalb der Seitenränder bleibt (nutzbare Breite bei A4
  // quer = 841,89 - 2*40 = 761,89 pt). Vorher summierten sich die Breiten auf 809 pt -> die Tabelle
  // ragte rechts über den Seitenrand hinaus (Nutzerbericht "ohne Seitenrand"/abgeschnitten).
  /* Status und Fälligkeit ergänzt (Vergütungs-Pipeline 25.08.2026); die übrigen Breiten wurden
     dafür gekürzt, damit die Summe unter den nutzbaren 761,89 pt bleibt - sonst ragt die Tabelle
     wieder über den Seitenrand hinaus (Altbefund). Summe der Breiten: 754 pt. */
  const cols=[
    {key:'nr',label:'Nr.',w:22,align:'l'},
    {key:'reDatum',label:'RE-Datum',w:52,align:'l'},
    {key:'reNummer',label:'RE-Nummer',w:60,align:'l'},
    {key:'empfaenger',label:'Rechnungsempfänger',w:90,align:'l'},
    {key:'verwendungszweck',label:'Verwendungszweck',w:80,align:'l'},
    {key:'caseLabel',label:'Fall',w:74,align:'l'},
    {key:'rechnungszeitraum',label:'Zeitraum',w:60,align:'l'},
    {key:'summe',label:'Summe',w:58,align:'r'},
    {key:'status',label:'Status',w:48,align:'l'},
    {key:'faellig',label:'Fällig',w:52,align:'l'},
    {key:'eingangDatum',label:'Eingang',w:52,align:'l'},
    {key:'eingangsbetrag',label:'Eingangsbetrag',w:56,align:'r'},
    {key:'differenz',label:'Differenz',w:50,align:'r'}
  ];
  const tableWidth=cols.reduce((a,c)=>a+c.w,0);
  let page,y;
  function drawTableHeader(){
    page.drawRectangle({x:marginX,y:y-14,width:tableWidth,height:16,color:blue});
    let x=marginX;
    for(const c of cols){page.drawText(c.label,{x:x+3,y:y-10,size:7.5,font:bold,color:PDFLib.rgb(1,1,1)});x+=c.w}
    y-=18;
  }
  function newPage(){
    page=pdf.addPage([pageW,pageH]);
    y=pageH-marginX;
    page.drawText('Ausgangsrechnungen',{x:marginX,y,size:16,font:bold,color:blue});
    y-=20;
    page.drawText(pdfSafeText(invoiceOfficeCompanyName()),{x:marginX,y,size:10,font:reg,color:muted});
    y-=8;
    page.drawText(pdfSafeText(`Erstellt am ${todayDE()}`),{x:marginX,y,size:8,font:reg,color:muted});
    y-=18;
    drawTableHeader();
  }
  newPage();
    let totSumme=0,totEingang=0;
  rows.forEach((inv,i)=>{
    if(y<marginBottom+40)newPage();
    const diff=invoiceDiff(inv);
    const vals={nr:String(i+1),reDatum:inv.reDatum,reNummer:inv.reNummer,empfaenger:inv.empfaenger,verwendungszweck:inv.verwendungszweck,caseLabel:inv.caseLabel,rechnungszeitraum:inv.rechnungszeitraum,summe:inv.summe==null||inv.summe===''?'':fmtEuro2(inv.summe),eingangDatum:inv.eingangDatum,eingangsbetrag:inv.eingangsbetrag==null||inv.eingangsbetrag===''?'':fmtEuro2(inv.eingangsbetrag),differenz:diff==null?'':fmtEuro2(diff),
        status:invoiceStatusText(inv),
        faellig:(function(){const f=invoiceIso(inv.faelligAm)||invoiceStandardFaellig(inv.reDatum);return f?(f.slice(8,10)+'.'+f.slice(5,7)+'.'+f.slice(0,4)):''})()};
    let x=marginX,maxLines=1;
    const cellLines=cols.map(c=>{const lines=pdfWrap(String(vals[c.key]==null?'':vals[c.key]),reg,7,c.w-6).slice(0,2);maxLines=Math.max(maxLines,lines.length);return lines});
    const rowHeight=8+maxLines*8;
    cols.forEach((c,ci)=>{
      cellLines[ci].forEach((l,li)=>{
        const s=pdfSafeText(l);
        if(c.align==='r'){const w=reg.widthOfTextAtSize(s,7);page.drawText(s,{x:x+c.w-3-w,y:y-9-li*8,size:7,font:reg,color:ink})}
        else page.drawText(s,{x:x+3,y:y-9-li*8,size:7,font:reg,color:ink});
      });
      x+=c.w;
    });
    page.drawLine({start:{x:marginX,y:y-rowHeight+2},end:{x:marginX+tableWidth,y:y-rowHeight+2},thickness:.4,color:line});
    y-=rowHeight;
    totSumme+=Number(inv.summe)||0;
    totEingang+=(inv.eingangsbetrag==null||inv.eingangsbetrag==='')?0:(Number(inv.eingangsbetrag)||0);
  });
  if(y<marginBottom+40)newPage();
  page.drawRectangle({x:marginX,y:y-14,width:tableWidth,height:16,color:headBg});
  page.drawText('Gesamt',{x:marginX+3,y:y-10,size:8,font:bold,color:ink});
  const summeX=marginX+cols.slice(0,7).reduce((a,c)=>a+c.w,0),summeC=cols[7];
  const eingX=marginX+cols.slice(0,11).reduce((a,c)=>a+c.w,0),eingC=cols[11];
  const sT=pdfSafeText(fmtEuro2(totSumme)),eT=pdfSafeText(fmtEuro2(totEingang));
  page.drawText(sT,{x:summeX+summeC.w-3-bold.widthOfTextAtSize(sT,8),y:y-10,size:8,font:bold,color:ink});
  page.drawText(eT,{x:eingX+eingC.w-3-bold.widthOfTextAtSize(eT,8),y:y-10,size:8,font:bold,color:ink});
  return new Uint8Array(await pdf.save({useObjectStreams:false}));
}
window.__invoiceExportPdf=async function(){
  try{
    const exportRows=invoiceFilteredEntries();
    if(!exportRows.length){toast('Keine Rechnungen im aktuellen Filter.');return}
    const bytes=await createInvoicePdf(exportRows);
    const filename=`${fileTimestamp()} Ausgangsrechnungen.pdf`;
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Ausgangsrechnungen als PDF exportiert.');
  }catch(e){console.error(e);toast('PDF-Export fehlgeschlagen: '+(e.message||e));}
};

function invoiceTriggerHTML(){
  return `<button type="button" class="service-accounts-btn no-print" data-invoice-menu onclick="window.openInvoiceModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12a1 1 0 0 1 1 1v18l-3-2-2 2-2-2-2 2-2-2-3 2V3a1 1 0 0 1 1-1z"></path><line x1="9" y1="8" x2="15" y2="8"></line><line x1="9" y1="12" x2="15" y2="12"></line></svg></span><span>Ausgangsrechnungen</span></span> <span class="ai-status-indicator" data-invoice-count title="Offene, noch nicht beglichene Ausgangsrechnungen">•</span></button>`;
}

function installInvoiceMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-invoice-menu]'))return;
    box.insertAdjacentHTML('beforeend',invoiceTriggerHTML());
  });
}

window.addEventListener('appLoginReady',(e)=>{
  if(e.detail.mode==='online'){
    const u=window.__currentUser;
    if(u&&!u.isAdmin&&u.canViewCases===false)return;
  }
  installInvoiceMenu();
});

/* Mobile Ausgangsrechnungen: dieselben Datensätze, Statusregeln und Schreibverträge.
   Eigene Ansichten für Rechnungsliste, Datensatz, Formular und Vergütungs-Pipeline. */
const IM={root:null,screen:'list',segment:'open',query:'',searchOpen:false,id:'',limit:60,
  filters:{status:'',recipient:'',caseId:'',due:'',sort:'new'},seq:0,loaded:false,loading:false,
  error:'',casesError:'',pending:false,busy:false,form:null,guard:null,formFooter:null,
  returnScreen:'list',pipelineTab:'forecast',pipelineErrors:{},consumed:new Set()};
function imMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function imOwned(){return !!IM.root?.isConnected&&document.getElementById('modalBody')?.contains(IM.root)&&!document.getElementById('modal')?.classList.contains('hidden')}
function imPermission(key){return typeof permissionValue==='function'?permissionValue(window.__currentUser,key):window.__currentUser?.['can'+key[0].toUpperCase()+key.slice(1)]!==false}
function imCanEdit(){return !window.__mwReadOnly&&imPermission('editCases')&&!IM.error&&!IM.loading}
function imNode(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function imButton(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
function imDate(value){const iso=invoiceIso(value);return iso?iso.slice(8,10)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4):String(value||'—')}
function imDue(inv){return invoiceIso(inv.faelligAm)||invoiceStandardFaellig(inv.reDatum)}
function imYear(inv){return invoiceYearOfDate(inv.reDatum)||invoiceYearOfDate(inv.eingangDatum)||(String(inv.reNummer||'').match(/(\d{4})/)||[])[1]||''}
function imRows(entries=invoiceEntries,filters=IM.filters,segment=IM.segment,query=IM.query,year=invoiceFilterYear){
  const today=invoiceHeuteIso(),date=new Date(today+'T00:00:00');date.setDate(date.getDate()+((7-date.getDay())%7));const week=invoiceIso([date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'));
  const needle=query.trim().toLocaleLowerCase('de');
  return entries.filter(inv=>{
    const status=invoiceStatusOf(inv),due=imDue(inv);
    return (year==='alle'||imYear(inv)===year)
      &&(segment==='all'||(segment==='open'?invoiceIstOffen(inv):status==='bezahlt'))
      &&(!filters.status||status===filters.status)
      &&(!filters.recipient||String(inv.empfaenger||'')===filters.recipient)
      &&(!filters.caseId||(filters.caseId==='__none'?!inv.caseId&&!inv.caseLabel:invoiceGehoertZuFall(inv,filters.caseId,invoiceCases.find(c=>c.id===filters.caseId)?.label)))
      &&(!filters.due||(filters.due==='overdue'?invoiceIstOffen(inv)&&!!due&&due<today:filters.due==='week'?!!due&&due>=today&&due<=week:!!due&&due.slice(0,7)===today.slice(0,7)))
      &&(!needle||[inv.reNummer,inv.empfaenger,inv.verwendungszweck,inv.caseLabel,inv.rechnungszeitraum,inv.reDatum,inv.summe].some(v=>String(v??'').toLocaleLowerCase('de').includes(needle)));
  }).sort((a,b)=>filters.sort==='due'?String(imDue(a)||'9999').localeCompare(String(imDue(b)||'9999')):filters.sort==='amount'?invoiceOffenerBetrag(b)-invoiceOffenerBetrag(a):String(invoiceIso(b.reDatum)).localeCompare(String(invoiceIso(a.reDatum)))||String(b.reNummer).localeCompare(String(a.reNummer),undefined,{numeric:true}));
}
function imBadge(inv){const s=invoiceStatusOf(inv),badge=imNode('span','im-status im-status-'+s,invoiceStatusText(inv));return badge}
function imNotice(parent,message,retry){const box=imNode('div','im-notice',message);box.setAttribute('role','status');if(retry)box.append(imButton('Erneut laden',retry));parent.append(box);return box}
function imMount(opt){
  const view=window.__mobileUI.createView(opt);window.__mobileUI.mount('invoices',view,'invoice-mobile-view invoice-view');
  document.getElementById('modal').classList.remove('invoice-mobile-form-open');IM.root=view.root;view.root.dataset.invoiceScreen=IM.screen;return view;
}
function imResetForm(){IM.guard?.release();IM.guard=null;IM.form=null;IM.formFooter=null;invoiceFormOpen=false;invoiceFormEditId=null}
function imLeave(){
  const proceed=()=>{IM.screen=IM.returnScreen==='detail'&&invoiceEntries.some(x=>x.id===IM.id)?'detail':'list';imRender();if(IM.pending)imRefresh()};
  if(IM.guard)return IM.guard.leave(proceed);imResetForm();proceed();
}
function imGo(screen,id){if(IM.busy)return;IM.seq++;IM.loading=false;IM.screen=screen;if(id!==undefined)IM.id=id;imRender();if(screen==='pipeline'&&!invoicePipelineDaten)imRefresh()}
function imRender(){
  if(!imMobile())return;
  if(IM.screen==='form'&&IM.form){imRenderForm();return}
  if(IM.screen==='detail'){imRenderDetail();return}
  if(IM.screen==='pipeline'){imRenderPipeline();return}
  imRenderList();
}
function imRenderList(){
  const ui=window.__mobileUI,content=imNode('div','im-list-content');
  const view=imMount({title:'Ausgangsrechnungen',subtitle:'Büro · '+(invoiceFilterYear==='alle'?'Alle Rechnungsjahre':'Rechnungsjahr '+invoiceFilterYear),body:content,actions:[
    {label:'Rechnungen durchsuchen',icon:'search',iconOnly:true,onClick:()=>{IM.searchOpen=!IM.searchOpen;imRenderList();if(IM.searchOpen)IM.root.querySelector('input[type=search]')?.focus()}},
    {label:'Rechnungen filtern',icon:'filter',iconOnly:true,onClick:imFilter},
    {label:'Weitere Rechnungsaktionen',icon:'more',iconOnly:true,onClick:imMenu}
  ],footer:imCanEdit()?[{label:'Neue Rechnung',icon:'plus',primary:true,onClick:()=>imStartForm(null)}]:[]});
  if(IM.error)imNotice(content,IM.error+(IM.loaded?' Der zuletzt geladene Stand bleibt sichtbar.':''),()=>imRefresh());
  if(IM.loading)imNotice(content,'Rechnungen werden geladen …');
  const segments=imNode('nav','im-segments');segments.setAttribute('aria-label','Rechnungsstatus');
  for(const [value,label] of [['open','Offen'],['paid','Bezahlt'],['all','Alle']]){const b=imButton(label,()=>{IM.segment=value;IM.filters.status='';IM.limit=60;imRenderList()});b.setAttribute('aria-pressed',String(IM.segment===value));segments.append(b)}content.append(segments);
  if(IM.searchOpen||IM.query){const wrap=imNode('div','im-search'),input=imNode('input');input.type='search';input.placeholder='Nummer, Empfänger, Fall …';input.value=IM.query;input.setAttribute('aria-label','Rechnungen durchsuchen');input.oninput=()=>{IM.query=input.value;IM.limit=60;fill()};wrap.append(input,imButton('Suche löschen',()=>{IM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));content.append(wrap)}
  const stats=imNode('div','im-stats'),counts=imNode('div','im-counts'),rows=imNode('div','im-rows');content.append(stats,counts,rows);
  function fill(){
    const data=imRows(),sum=data.reduce((n,r)=>n+invoiceOffenerBetrag(r),0),overdue=data.filter(r=>invoiceStatusOf(r)==='ueberfaellig').reduce((n,r)=>n+invoiceOffenerBetrag(r),0);
    stats.replaceChildren();for(const [label,value] of [['Offener Betrag',sum],['Davon überfällig',overdue]]){const s=imNode('div');s.append(imNode('small','',label),imNode('strong','',fmtEuro2(value)));stats.append(s)}
    counts.textContent=data.length+' von '+invoiceEntries.length+' Rechnungen';rows.replaceChildren();
    if(!data.length&&!IM.loading&&!IM.error)rows.append(imNode('p','im-empty',invoiceEntries.length?'Keine Rechnungen im aktuellen Filter.':'Noch keine Ausgangsrechnungen.'));
    for(const inv of data.slice(0,IM.limit)){
      const row=imNode('button','im-row');row.type='button';row.dataset.invoiceId=inv.id;row.onclick=()=>imGo('detail',inv.id);
      const top=imNode('div','im-row-top');top.append(imNode('strong','',inv.reNummer||'Rechnung'),imNode('strong','im-amount',fmtEuro2(inv.summe)));
      const middle=imNode('div','im-row-middle');middle.append(imNode('span','',inv.empfaenger||'Ohne Empfänger'),imBadge(inv));
      row.append(top,middle,imNode('p','im-preview',[inv.caseLabel,inv.verwendungszweck||inv.rechnungszeitraum].filter(Boolean).join(' · ')),imNode('small','im-row-foot','Fällig '+imDate(imDue(inv))+(invoiceIstOffen(inv)?' · Offen '+fmtEuro2(invoiceOffenerBetrag(inv)):'')));
      if(invoiceIstBewilligt(inv)&&invoiceStatusOf(inv)!=='bewilligt')row.append(imNode('small','im-row-foot','Bewilligung liegt vor'));rows.append(row);
    }
    if(data.length>IM.limit)rows.append(imButton('Weitere '+Math.min(60,data.length-IM.limit)+' anzeigen',()=>{IM.limit+=60;fill()}));
  }fill();
  return view;
}
function imFilter(){
  let draft={...IM.filters},year=invoiceFilterYear;const body=imNode('div','im-filter');const ui=window.__mobileUI;
  const paint=()=>{
    body.replaceChildren();
    ui.field(body,'Status',[['','Alle Status'],...Object.entries(INVOICE_STATUS_TEXT)],draft.status,v=>draft.status=v);
    ui.field(body,'Rechnungsjahr',[['alle','Alle Jahre'],...[...new Set(invoiceEntries.map(imYear).filter(Boolean))].sort().reverse().map(x=>[x,x])],year,v=>year=v);
    ui.field(body,'Empfänger',[['','Alle Empfänger'],...[...new Set(invoiceEntries.map(x=>String(x.empfaenger||'')).filter(Boolean))].sort().map(x=>[x,x])],draft.recipient,v=>draft.recipient=v);
    ui.field(body,'Fall',[['','Alle Fälle'],['__none','Ohne Fallzuordnung'],...invoiceCases.map(c=>[c.id,c.label])],draft.caseId,v=>draft.caseId=v);
    if(IM.casesError)imNotice(body,IM.casesError);
    ui.field(body,'Fälligkeit',[['','Jeder Zeitraum'],['overdue','Überfällig'],['week','Diese Woche, ab heute'],['month','Dieser Monat']],draft.due,v=>draft.due=v);
    ui.field(body,'Sortierung',[['new','Neueste zuerst'],['due','Fälligkeit zuerst'],['amount','Höchster offener Betrag']],draft.sort,v=>draft.sort=v);
  };paint();
  ui.openFilter({title:'Rechnungen filtern',content:body,onReset:()=>{draft={status:'',recipient:'',caseId:'',due:'',sort:'new'};year='alle';paint()},onApply:()=>{IM.filters=draft;invoiceFilterYear=year;if(draft.status)IM.segment='all';IM.limit=60;imRenderList()}});
}
function imMenu(){
  window.__mobileUI.openSheet('Rechnungsaktionen',body=>{
    body.classList.add('mobile-module-menu');
    const add=(label,fn)=>body.append(imButton(label,()=>{window.__mobileUI.closeSheet();fn()}));
    add('Vergütungsvorschau',()=>{IM.pipelineTab='forecast';imGo('pipeline')});add('Zahlungen abgleichen',()=>{IM.pipelineTab='payments';imGo('pipeline')});
    if(IM.loaded&&!IM.error){add('Gefilterte Liste als Excel',()=>window.__invoiceExport());add('Gefilterte Liste als PDF',()=>window.__invoiceExportPdf())}
    add('Aktualisieren',()=>imRefresh());
  });
}
function imRenderDetail(){
  const inv=invoiceEntries.find(x=>x.id===IM.id);if(!inv){IM.screen='list';imRenderList();return}
  const data=imRows(),index=data.findIndex(x=>x.id===inv.id),ui=window.__mobileUI,content=imNode('div','im-detail');
  const hero=imNode('div','im-detail-hero');hero.append(imBadge(inv),imNode('h3','',inv.empfaenger||'Ohne Empfänger'),imNode('strong','im-detail-amount',fmtEuro2(inv.summe)),imNode('p','',inv.verwendungszweck||'Kein Verwendungszweck'));content.append(hero);
  if(IM.error)imNotice(content,IM.error,()=>imRefresh());
  content.append(ui.section('Rechnung',[['RE-Nummer',inv.reNummer],['RE-Datum',imDate(inv.reDatum)],['Fall',inv.caseLabel||inv.caseId],['Rechnungszeitraum',inv.rechnungszeitraum],['Zahlungsziel',imDate(imDue(inv))]]),ui.section('Zahlung und Bewilligung',[['Rechnungssumme',fmtEuro2(inv.summe)],['Eingangsbetrag',fmtEuro2(inv.eingangsbetrag)],['Eingang (Datum)',imDate(inv.eingangDatum)],['Noch offen',fmtEuro2(invoiceOffenerBetrag(inv))],['Differenz (Eingang − Summe)',fmtEuro2(invoiceDiff(inv))],['Bewilligung',invoiceIstBewilligt(inv)?'Liegt vor'+(inv.bewilligtAm?' · '+imDate(inv.bewilligtAm):''):'Nicht vermerkt']]));
  const footer=imCanEdit()?[{label:'Bearbeiten',icon:'edit',onClick:()=>imStartForm(inv.id)},...(invoiceIstOffen(inv)?[{label:'Zahlung erfassen',primary:true,onClick:()=>imPaymentMenu(inv)}]:[])]:[];
  imMount({kind:'detail',title:inv.reNummer||'Rechnung',subtitle:index>=0?(index+1)+' von '+data.length+' · '+invoiceStatusText(inv):invoiceStatusText(inv),onBack:()=>imGo('list'),body:content,footer,actions:[
    {label:'Vorherige Rechnung',icon:'back',iconOnly:true,disabled:index<=0,onClick:()=>imGo('detail',data[index-1].id)},
    {label:'Nächste Rechnung',icon:'arrow',iconOnly:true,disabled:index<0||index>=data.length-1,onClick:()=>imGo('detail',data[index+1].id)},
    {label:'Weitere Aktionen zur Rechnung',icon:'more',iconOnly:true,onClick:()=>ui.openSheet('Aktionen · '+(inv.reNummer||'Rechnung'),body=>{
      body.classList.add('mobile-module-menu');body.append(imButton('Datensatz als PDF',()=>{ui.closeSheet();imRecordPdf(inv)}));
      if(imCanEdit()){
        if(['gestellt','ueberfaellig'].includes(invoiceStatusOf(inv))&&!invoiceIstBewilligt(inv))body.append(imButton('Als bewilligt vermerken',()=>{ui.closeSheet();imMarkApproved(inv.id)}));
        body.append(imButton('Rechnung löschen',()=>{ui.closeSheet();imDelete(inv.id)}));
      }
    })}
  ]});
}
function imPaymentMenu(inv){
  if(!imCanEdit())return;
  window.__mobileUI.openSheet('Zahlung erfassen',body=>{body.classList.add('mobile-module-menu');body.append(imNode('p','',inv.reNummer+' · Noch offen '+fmtEuro2(invoiceOffenerBetrag(inv))),imButton('Teilzahlung oder Korrektur',()=>{window.__mobileUI.closeSheet();imStartForm(inv.id,'invoiceFormEingangsbetrag')}),imNode('p','im-hint','Vollständig bezahlt setzt den gesamten Eingang auf '+fmtEuro2(inv.summe)+' und das Eingangsdatum auf heute.'),imButton('Vollständig bezahlt bestätigen',()=>{window.__mobileUI.closeSheet();imMarkPaid(inv.id)},{primary:true}))});
}
async function imRecordPdf(inv){try{const bytes=await createInvoicePdf([inv]),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=document.createElement('a');a.href=url;a.download='Rechnungsdatensatz.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}catch(e){toast('PDF konnte nicht erstellt werden: '+e.message)}}
function imPrepareForm(form,adopting=false){
  IM.form=form;IM.formFooter=form.querySelector('.invoice-form-footer');
  const number=form.querySelector('#invoiceFormReNummer');number.required=true;number.addEventListener('input',()=>number.dataset.touched='true');
  for(const field of form.querySelectorAll('.review-field')){const label=field.querySelector('label'),input=field.querySelector('input,select,textarea');if(label&&input?.id)label.htmlFor=input.id}
  const fields=[...form.querySelectorAll('.review-grid>.review-field')];
  for(const [i,label] of [[0,'Rechnung'],[2,'Empfänger und Zuordnung'],[6,'Betrag und Zahlung']])fields[i]?.before(imNode('h3','im-form-heading',label));
  // Snapshot from the persisted form when adopting an already edited desktop form.
  // Restore actual controls after registering the baseline, so pre-existing edits stay dirty.
  const values=[...form.querySelectorAll('input,select,textarea')].map(e=>[e,e.value]);
  if(adopting){const baseline=imNode('div');baseline.innerHTML=invoiceFormHTML();for(const [e] of values){const original=baseline.querySelector('#'+e.id);if(original)e.value=original.value}}
  IM.guard=window.__mobileUI.guardForm({root:form,discard:imResetForm});
  if(adopting)for(const [e,value] of values)e.value=value;
}
async function imStartForm(id,focus){
  if(!imCanEdit()||IM.busy)return;
  IM.seq++;IM.returnScreen=IM.screen==='detail'?'detail':'list';invoiceFormEditId=id;invoiceFormOpen=true;IM.screen='form';
  const wrap=imNode('div');wrap.innerHTML=invoiceFormHTML();imPrepareForm(wrap.firstElementChild);imRenderForm();
  if(focus){const input=IM.form.querySelector('#'+focus);input?.scrollIntoView({block:'center'});input?.focus()}
  if(!id){const input=IM.form.querySelector('#invoiceFormReNummer'),form=IM.form,guard=IM.guard;const next=await window.__invoiceNextNumber();if(IM.form===form&&input===form.querySelector('#invoiceFormReNummer')&&!input.value.trim()&&!input.dataset.touched){const pristine=!guard.dirty();input.value=next;if(pristine)guard.accept()}}
}
function imRenderForm(){
  const form=IM.form;if(!form)return;
  IM.formFooter?.remove();
  let error=form.querySelector('.im-form-error');if(!error){error=imNode('div','im-form-error');error.setAttribute('role','alert');error.hidden=true;form.prepend(error)}
  if(IM.casesError&&!form.querySelector('.im-case-error'))imNotice(form,IM.casesError+' Die vorhandene Zuordnung bleibt erhalten.').classList.add('im-case-error');
  imMount({kind:'form',title:invoiceFormEditId?'Rechnung bearbeiten':'Neue Rechnung',subtitle:invoiceFormEditId?'Änderungen noch nicht gespeichert':'Noch nicht gespeichert',onBack:imLeave,body:form,footer:[{label:'Abbrechen',onClick:imLeave},{label:'Speichern',icon:'check',primary:true,onClick:imSave}]});
  IM.guard?.activate();
}
function imFormPayload(){
  const get=id=>document.getElementById(id).value;
  return {reDatum:window.__dateFieldValue('invoiceFormReDatum'),reNummer:get('invoiceFormReNummer').trim(),empfaenger:get('invoiceFormEmpfaenger').trim(),verwendungszweck:get('invoiceFormVerwendungszweck').trim(),...invoiceCaseAuswahl(),rechnungszeitraum:get('invoiceFormZeitraum').trim(),summe:get('invoiceFormSumme'),eingangDatum:window.__dateFieldValue('invoiceFormEingangDatum'),eingangsbetrag:get('invoiceFormEingangsbetrag'),faelligAm:window.__dateFieldValue('invoiceFormFaellig')||'',status:get('invoiceFormStatus')||'gestellt'};
}
async function imPersist(method,id,payload){
  if(window.isBueroLocalMode?.()){
    const list=window.bueroLocal.invoiceEntries=window.bueroLocal.invoiceEntries||[],i=list.findIndex(x=>x.id===id);
    if(method==='DELETE'){if(i<0)throw new Error('Rechnung nicht gefunden.');list.splice(i,1);window.saveBueroLocal();return null}
    if(id&&i<0)throw new Error('Rechnung nicht gefunden.');
    const row={...(i>=0?list[i]:{id:window.newBueroLocalId()}),...payload};
    if('summe' in payload)row.summe=Number(payload.summe)||0;
    if('eingangsbetrag' in payload)row.eingangsbetrag=payload.eingangsbetrag==null||payload.eingangsbetrag===''?null:Number(payload.eingangsbetrag);
    if('eingangDatum' in payload)row.eingangDatum=payload.eingangDatum||null;
    if('faelligAm' in payload)row.faelligAm=payload.faelligAm||invoiceStandardFaellig(row.reDatum);
    if(i>=0)list[i]=row;else list.push(row);window.saveBueroLocal();return {...row};
  }
  const response=await fetch('/api/invoices'+(id?'/'+encodeURIComponent(id):''),{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});
  if(!response.ok){let message=response.status===403?'Keine Berechtigung zum Ändern von Rechnungen.':'Speichern fehlgeschlagen.';try{message=(await response.json()).error||message}catch(_){}throw new Error(message)}
  if(method==='DELETE')return null;
  // Der Server bestätigt die gespeicherte Rechnung. Ein anschließender Lesefehler darf
  // nicht erneut zum Absenden derselben Neuanlage führen.
  let data={};try{data=await response.json()}catch(_){}
  return data.invoice||{...invoiceEntries.find(x=>x.id===id),...payload,id:id||''};
}
async function imMutate(method,id,payload,onSuccess){
  if(IM.busy||!imCanEdit()||!imOwned())return false;
  const root=IM.root,guard=IM.guard||window.__mobileUI.guardForm({root}),controls=[...root.querySelectorAll('input,select,textarea,button')].map(e=>[e,e.disabled]);
  IM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');controls.forEach(([e])=>e.disabled=true);
  const error=root.querySelector('.im-form-error');if(error)error.hidden=true;
  let success=false;
  try{
    const saved=await imPersist(method,id,payload);
    if(method==='DELETE')invoiceEntries=invoiceEntries.filter(x=>x.id!==id);
    else if(saved?.id){const index=invoiceEntries.findIndex(x=>x.id===saved.id);if(index<0)invoiceEntries.push(saved);else invoiceEntries[index]=saved}
    success=true;invoicePipelineDaten=null;IM.pending=true;toast(method==='DELETE'?'Gelöscht.':'Gespeichert.');onSuccess?.(saved);
  }catch(e){if(error){error.textContent=e.message||'Server nicht erreichbar.';error.hidden=false;error.scrollIntoView({block:'nearest'})}else{root.querySelector('.im-action-error')?.remove();const body=root.querySelector('.mobile-ui-body')||root,notice=imNotice(body,e.message||'Server nicht erreichbar.');notice.classList.add('im-action-error');body.prepend(notice);body.scrollTop=0};toast(e.message||'Server nicht erreichbar.')}
  finally{IM.busy=false;guard.busy=false;root.setAttribute('aria-busy','false');controls.forEach(([e,d])=>e.disabled=d);if(guard!==IM.guard)guard.release()}
  if(success&&imOwned()){if(imMobile()){imRender();await imRefresh()}else await renderInvoiceModal()}
  return success;
}
async function imSave(){
  if(!IM.form||IM.busy||!imOwned())return;
  const invalid=[...IM.form.querySelectorAll('input,select,textarea')].find(e=>!e.disabled&&!e.checkValidity());if(invalid){invalid.reportValidity();return}
  const payload=imFormPayload();if(!payload.reNummer){toast('RE-Nummer erforderlich.');return}
  return imMutate(invoiceFormEditId?'PUT':'POST',invoiceFormEditId,payload,saved=>{imResetForm();IM.id=saved?.id||'';IM.screen=IM.id?'detail':'list'});
}
function imDelete(id){if(!imCanEdit()||IM.busy)return;if(!confirm('Diese Rechnung wirklich löschen?'))return;return imMutate('DELETE',id,null,()=>{IM.screen='list';IM.id=''})}
function imMarkPaid(id){const inv=invoiceEntries.find(x=>x.id===id);if(!inv||!invoiceIstOffen(inv))return;return imMutate('PUT',id,{eingangDatum:new Date().toLocaleDateString('de-DE'),eingangsbetrag:inv.summe,status:'bezahlt'})}
function imMarkApproved(id){const inv=invoiceEntries.find(x=>x.id===id);if(!inv||invoiceIstBewilligt(inv))return;return imMutate('PUT',id,{status:'bewilligt',bewilligtAm:invoiceHeuteIso()})}
function imProposalKey(p){return String(p.buchungId||[p.invoiceId,p.buchungsdatum,p.betrag,p.zahler,p.zweck].join('|'))}
function imProposalReview(p){
  const inv=invoiceEntries.find(x=>String(x.id)===String(p.invoiceId));if(!inv||!invoiceIstOffen(inv))return;
  const before=Number(inv.eingangsbetrag)||0,total=Math.round((before+Number(p.betrag||0))*100)/100;
  window.__mobileUI.openSheet('Zahlung zuordnen',(body,panel)=>{
    body.append(window.__mobileUI.section(inv.reNummer,[['Rechnungsempfänger',inv.empfaenger],['Fall',inv.caseLabel],['Zahler',p.zahler],['Buchungsdatum',imDate(p.buchungsdatum)],['Verwendungszweck',p.zweck],['Rechnungssumme',fmtEuro2(inv.summe)],['Bisher eingegangen',fmtEuro2(before)],['Diese Zahlung',fmtEuro2(p.betrag)],['Neuer Gesamteingang',fmtEuro2(total)],['Danach offen',fmtEuro2(Math.max(0,Number(inv.summe)-total))]]));
    const actions=imNode('footer','mobile-ui-actions im-proposal-actions');
    actions.append(imNode('p','im-hint','Zahler und Zeitraum prüfen. Der Betrag wird zum bisherigen Eingang addiert.'));
    panel.append(actions);
    if(imCanEdit())actions.append(imButton('Zahlung übernehmen',()=>{
      if(IM.busy||IM.consumed.has(imProposalKey(p)))return;window.__mobileUI.closeSheet();
      const current=invoiceEntries.find(x=>x.id===inv.id);
      if(!current||!invoiceIstOffen(current)||(Number(current.eingangsbetrag)||0)!==before){toast('Der Zahlungseingang hat sich geändert. Bitte erneut prüfen.');imRefresh();return}
      const iso=invoiceIso(p.buchungsdatum)||invoiceHeuteIso();
      imMutate('PUT',current.id,{eingangDatum:String(current.eingangDatum||'').trim()||imDate(iso),eingangsbetrag:total,status:Number(current.summe)>0&&total+0.005<Number(current.summe)?'teilbezahlt':'bezahlt'},()=>IM.consumed.add(imProposalKey(p)));
    },{primary:true}));
  });
}
function imRenderPipeline(){
  const content=imNode('div','im-pipeline'),tabs=imNode('nav','im-segments');tabs.setAttribute('aria-label','Vergütungs-Pipeline');
  for(const [value,label] of [['forecast','Vorschau'],['payments','Zahlungsabgleich']]){const b=imButton(label,()=>{IM.pipelineTab=value;imRenderPipeline()});b.setAttribute('aria-pressed',String(IM.pipelineTab===value));tabs.append(b)}content.append(tabs);
  if(IM.error)imNotice(content,IM.error,()=>imRefresh());
  if(IM.loading)imNotice(content,'Vergütungsdaten werden geladen …');
  const all=invoiceEntries.filter(invoiceIstOffen),stats=imNode('div','im-pipeline-stats');
  for(const status of ['gestellt','bewilligt','teilbezahlt','ueberfaellig']){const rows=all.filter(x=>invoiceStatusOf(x)===status),item=imNode('div');item.append(imNode('small','',INVOICE_STATUS_TEXT[status]+' · '+rows.length),imNode('strong','',fmtEuro2(rows.reduce((n,r)=>n+invoiceOffenerBetrag(r),0))));stats.append(item)}content.append(stats);
  const data=invoicePipelineDaten||{fristen:[],vorschlaege:[]};
  if(IM.pipelineTab==='forecast'){
    content.append(imNode('p','im-pipeline-hint',(window.__appMode==='online'?'Offene Vergütungsfristen aller Fälle. ':'Fristen des geöffneten Falls. ')+'„Rechnung vorhanden“ bezieht sich auf den Fall. Den Abrechnungszeitraum bitte prüfen.'));
    if(IM.pipelineErrors.fristen)imNotice(content,IM.pipelineErrors.fristen,()=>imRefresh());
    else if(!data.fristen.length&&!IM.loading)content.append(imNode('p','im-empty','Keine offenen Vergütungsfristen.'));
    const ids=new Set(invoiceEntries.map(x=>String(x.caseId||'').trim()).filter(Boolean)),labels=new Set(invoiceEntries.filter(x=>!String(x.caseId||'').trim()).map(x=>invoiceNrmLabel(x.caseLabel)).filter(Boolean));
    for(const f of data.fristen){const exists=(f.caseId&&ids.has(String(f.caseId)))||labels.has(invoiceNrmLabel(f.label)),row=imNode('article','im-pipeline-row');row.append(imNode('strong','',f.label),imNode('p','',f.titel),imNode('small','',imDate(f.faellig)+' · '+(exists?'Rechnung vorhanden · Zeitraum prüfen':'Noch keine Rechnung')));content.append(row)}
  }else{
    content.append(imNode('p','im-pipeline-hint','Vorschläge aus den Büro-Kontoauszügen. Erst nach Prüfung übernehmen.'));
    if(IM.pipelineErrors.vorschlaege)imNotice(content,IM.pipelineErrors.vorschlaege,()=>imRefresh());
    else if(window.__appMode!=='online'&&!window.__demoModus)content.append(imNode('p','im-empty','Der Zahlungsabgleich ist nur im Online-Betrieb verfügbar.'));
    else{
      const proposals=data.vorschlaege.filter(p=>!IM.consumed.has(imProposalKey(p))&&invoiceIstOffen(invoiceEntries.find(x=>String(x.id)===String(p.invoiceId))));
      if(!proposals.length&&!IM.loading)content.append(imNode('p','im-empty','Keine offenen Zahlungsvorschläge.'));
      for(const p of proposals){const row=imNode('button','im-row');row.type='button';row.dataset.invoiceProposal=imProposalKey(p);row.onclick=()=>imProposalReview(p);const top=imNode('div','im-row-top');top.append(imNode('strong','',p.reNummer),imNode('strong','im-amount',fmtEuro2(p.betrag)));row.append(top,imNode('p','',p.zahler||'Zahlungseingang'),imNode('p','im-preview',p.zweck),imNode('small','',imDate(p.buchungsdatum)+' · '+({sicher:'Nummer und Betrag passen',nummer:'Rechnungsnummer passt',betrag:'Nur Betrag passt – bitte prüfen'}[p.guete]||'Bitte prüfen')));content.append(row)}
    }
  }
  imMount({title:'Vergütungs-Pipeline',subtitle:'Büro · Vorschau und Zahlungseingänge',onBack:()=>imGo('list'),body:content,actions:[{label:'Pipeline aktualisieren',icon:'refresh',iconOnly:true,onClick:()=>imRefresh()}]});
}
async function imRefresh(){
  if(IM.busy||IM.form){IM.pending=true;return}
  if(!imMobile()||!imOwned())return;
  const ticket=++IM.seq;IM.loading=true;IM.error='';imRender();
  const pipeline=IM.screen==='pipeline';
  const results=await Promise.allSettled([fetchInvoices(true),fetchKnownCases(true),...(pipeline?[invoicePipelineFristen(true),imPermission('viewFinance')?invoicePipelineVorschlaege(true):Promise.reject(new Error('Für den Zahlungsabgleich fehlt die Berechtigung für Büro-Finanzen.'))]:[])]);
  if(ticket!==IM.seq)return;
  if(!imOwned()||!imMobile()||IM.form){IM.loading=false;IM.pending=true;return}
  IM.loading=false;IM.pending=false;
  if(results[0].status==='fulfilled'){invoiceEntries=results[0].value;IM.loaded=true}else IM.error=results[0].reason?.message||'Rechnungen konnten nicht geladen werden.';
  IM.casesError=results[1].status==='rejected'?'Die Fallliste konnte nicht geladen werden.':'';if(!IM.casesError)invoiceCases=results[1].value;
  if(pipeline){invoicePipelineDaten={fristen:results[2].status==='fulfilled'?results[2].value:[],vorschlaege:results[3].status==='fulfilled'?results[3].value:[]};IM.pipelineErrors={fristen:results[2].status==='rejected'?'Vergütungsfristen konnten nicht geladen werden.':'',vorschlaege:results[3].status==='rejected'?results[3].reason?.message||'Zahlungsvorschläge konnten nicht geladen werden.':''}}
  imRender();
}
function imOpen(){
  if(IM.busy)return;
  if(IM.form&&imOwned()){imRenderForm();return}
  imResetForm();IM.seq++;IM.screen='list';IM.id='';IM.loaded=false;IM.loading=false;IM.pending=false;IM.error='';IM.casesError='';invoiceEntries=[];invoiceCases=[];invoicePipelineDaten=null;
  imRender();return imRefresh();
}
let imSizeTimer;
// Coalesce layout signals without postponing a pending viewport switch indefinitely.
function imSizeChanged(){if(imSizeTimer)return;imSizeTimer=setTimeout(()=>{imSizeTimer=null;
  if(!imOwned()){
    const original=document.querySelector('#modal:not(.hidden) #modalBody>.invoice-view:not(.invoice-mobile-view)');
    if(!imMobile()||!original)return;
    IM.root=original;if(invoiceFormOpen){IM.screen='form';IM.returnScreen='list';if(!IM.form)imPrepareForm(original.querySelector('.invoice-form'),true);imRenderForm()}else{IM.screen='list';imRender();imRefresh()};return;
  }
  if(imMobile()){if(!IM.root.classList.contains('invoice-mobile-view')){if(IM.form)imRenderForm();else{imRender();imRefresh()}}return}
  if(!IM.root.classList.contains('invoice-mobile-view')||IM.busy)return;
  IM.seq++;IM.loading=false;window.__mobileUI.closeSheet();
  if(IM.form){const root=imNode('div','invoice-view');IM.form.append(IM.formFooter);root.append(IM.form);document.getElementById('modalBody').replaceChildren(root);IM.root=root;document.getElementById('modalTitle').textContent='Ausgangsrechnungen';}
  else renderInvoiceModal();
},80)}
window.addEventListener('resize',imSizeChanged);
new MutationObserver(imSizeChanged).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
document.addEventListener('betreuung:office-event',event=>{if(event.detail?.area!=='invoices')return;invoicePipelineDaten=null;IM.pending=true;if(imOwned()&&!IM.form&&!IM.busy&&imMobile())imRefresh()});
window.addEventListener('mobileCaseChatReturned',()=>{IM.guard?.activate();if(IM.pending&&imOwned()&&!IM.form&&!IM.busy)imRefresh()});

})();
