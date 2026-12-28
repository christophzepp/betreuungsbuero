
(function(){
'use strict';
/* Modul „Schuldenregulierung" (Nutzerwunsch): vollständige Schuldenregulierung der betreuten Person.
   Daten unter state.caseData.schuldenregulierung (Array) -> automatischer Online-Sync über den
   Stammdaten-Blob (nicht in STAMMDATEN_EXCLUDE), lokale Persistenz via srPersist(). Bezieht sich auf
   den GEÖFFNETEN Fall; büroweite Übersicht (schreibgeschützt) aggregiert aus window.__onlineCaseCache
   (data.stammdaten.schuldenregulierung) wie das Fristen-Modul. Berechnet Forderungshöhe, Restschuld
   und das Datum des Schuldenabbaus (Ende der Ratenzahlung). state ist ein Top-Level-let des
   Hauptskripts und über klassische Skripte hinweg direkt referenzierbar (wie Handkasse/Lebensunterhalt). */

// ---- Styles einmalig injizieren (ein Skript-Block, kein separater <style>) ----
if(!document.getElementById('sr-style-v1')){
  const st=document.createElement('style');st.id='sr-style-v1';
  st.textContent=`
.sr-view{font-size:13px}
.sr-toolbar{display:flex;flex-wrap:wrap;gap:10px 16px;align-items:flex-end;margin:2px 0 10px}
.sr-toolbar label{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}
.sr-toolbar select{height:32px;border:1px solid var(--line);border-radius:6px;padding:0 8px;background:#fff}
.sr-actions-bar{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:6px}
.sr-totals{display:flex;flex-wrap:wrap;gap:8px 18px;margin:8px 0;padding:8px 11px;background:var(--soft,#f5f7fa);border:1px solid var(--line);border-radius:8px;font-size:12.5px}
.sr-totals b{font-variant-numeric:tabular-nums}
.sr-table{width:100%;border-collapse:collapse;font-size:12.5px}
.sr-table th,.sr-table td{border:1px solid var(--line);padding:4px 6px;vertical-align:middle}
.sr-table th{background:var(--soft,#eef2f6);font-weight:600;text-align:left;white-space:nowrap;font-size:11.5px}
.sr-table td input,.sr-table td select{width:100%;box-sizing:border-box;border:1px solid transparent;border-radius:5px;padding:3px 5px;background:transparent;font-size:12.5px}
.sr-table td input:hover,.sr-table td select:hover,.sr-table td input:focus,.sr-table td select:focus{border-color:var(--line);background:#fff}
.sr-num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.sr-actions{display:flex;gap:4px;flex-wrap:nowrap}
.sr-iconbtn{width:30px;height:30px;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:7px;background:#fff;color:#4a5763;cursor:pointer;padding:0;transition:background .12s,color .12s,border-color .12s}
.sr-iconbtn:hover{background:#f0f4f8}
.sr-iconbtn.edit:hover{color:#2f6fb0;border-color:#8fb4d8}
.sr-iconbtn.pay:hover{color:#1f7a3d;border-color:#a9d8bb}
.sr-iconbtn.del{color:#b23b3b}
.sr-iconbtn.del:hover{background:#fbeaea;border-color:#e0a3a3}
.sr-iconbtn.done.active{background:#e6f5ec;color:#1f7a3d;border-color:#a9d8bb}
.sr-iconbtn[disabled]{opacity:.35;cursor:default}
.sr-status{display:inline-block;padding:1px 8px;border-radius:11px;font-size:11px;font-weight:600}
.sr-status.offen{background:#eef2f6;color:#4a5763}
.sr-status.ratenzahlung{background:#e6f0fb;color:#2f6fb0}
.sr-status.pausiert{background:#fdf0dd;color:#9a6a1a}
.sr-status.erledigt{background:#e6f5ec;color:#1f7a3d}
.sr-editrow>td{background:#f8fafc;padding:12px 14px}
.sr-editor{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px 14px}
.sr-editor .fld{display:flex;flex-direction:column;gap:3px}
.sr-editor label{font-size:11.5px;color:var(--muted);font-weight:600}
.sr-editrow .sr-editor input,.sr-editrow .sr-editor textarea{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:6px;padding:6px 8px;font-size:12.5px;background:#fff;font-family:inherit}
.sr-editrow .sr-editor textarea{height:auto;min-height:40px;max-height:320px;resize:vertical;overflow-y:auto;line-height:1.4}
.sr-editor .wide{grid-column:1/-1}
.sr-paylist{width:100%;border-collapse:collapse;margin-top:4px;font-size:12px}
.sr-paylist th,.sr-paylist td{border:1px solid var(--line);padding:3px 5px}
.sr-paylist input{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:5px;padding:3px 5px}
.sr-hint{color:var(--muted);font-size:12px;margin:4px 0 10px;line-height:1.4}
.sr-open-btn{border:1px solid var(--line);border-radius:6px;background:#fff;padding:3px 8px;cursor:pointer;font-size:11.5px;white-space:nowrap}
.sr-open-btn:hover{background:#f0f4f8}
`;
  document.head.appendChild(st);
}

// ---- Helfer ----
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function num(v){const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)?n:0}
function euro(n){return (Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
function nid(){return 'sr'+Math.random().toString(36).slice(2,9)}
function pid(){return 'sp'+Math.random().toString(36).slice(2,9)}
function todayIso(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
function deDate(v){return (typeof fmtDEDate==='function')?fmtDEDate(v):String(v||'')}
function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
function toastMsg(m){try{if(window.toast)toast(m);}catch(_e){}}

const SR_STATUS=[['offen','Offen'],['ratenzahlung','In Ratenzahlung'],['pausiert','Pausiert'],['erledigt','Erledigt']];
const SR_PAYMENT_INTERVALS=[
  {debt:'täglich',bank:'taeglich',label:'täglich'},
  {debt:'wöchentlich',bank:'woechentlich',label:'wöchentlich'},
  {debt:'14-tägig',bank:'vierzehntaegig',label:'14-tägig'},
  {debt:'monatlich',bank:'monatlich',label:'monatlich'},
  {debt:'vierteljährlich',bank:'vierteljaehrlich',label:'vierteljährlich'},
  {debt:'halbjährlich',bank:'halbjaehrlich',label:'halbjährlich'},
  {debt:'jährlich',bank:'jaehrlich',label:'jährlich'}
];
const SR_INTERVALS=SR_PAYMENT_INTERVALS.map(o=>[o.debt,o.label]);
try{window.__srStatus=SR_STATUS;window.__srIntervals=SR_INTERVALS;window.__paymentIntervalOptions=SR_PAYMENT_INTERVALS.map(o=>Object.assign({},o));}catch(_e){}
const SR_HEADERS=['Forderungs&shy;beginn','Erfasst','Inkasso / Gläubiger','Forderungs&shy;höhe','Gezahlt','Rest&shy;schuld','Rate','Intervall','Status','Abbau bis','DA','Aktionen'];
const RECOMPUTE=new Set(['hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten','basisGezahlt','ratenhoehe','ratenintervall','status']);

// ---- Icons (klein, quadratisch – wie im Screenshot gewünscht) ----
function svgIcon(inner,filled){return `<svg viewBox="0 0 24 24" width="15" height="15" fill="${filled?'currentColor':'none'}" stroke="${filled?'none':'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`}
const ICON_PENCIL=svgIcon('<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>');
const ICON_PLUS=svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>');
const ICON_CHECK=svgIcon('<polyline points="20 6 9 17 4 12"/>');
const ICON_PAUSE=svgIcon('<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',true);
const ICON_PLAY=svgIcon('<polygon points="6 4 20 12 6 20 6 4"/>',true);
const ICON_X=svgIcon('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>');
const ICON_CAL=svgIcon('<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>');
const ICON_BANK=svgIcon('<line x1="3" y1="21" x2="21" y2="21"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M5 6l7-3 7 3"/><line x1="4" y1="10" x2="4" y2="21"/><line x1="20" y1="10" x2="20" y2="21"/><line x1="8" y1="14" x2="8" y2="17"/><line x1="12" y1="14" x2="12" y2="17"/><line x1="16" y1="14" x2="16" y2="17"/>');

// ---- Datenmodell ----
function srData(){const cd=state.caseData||(state.caseData={});if(!Array.isArray(cd.schuldenregulierung))cd.schuldenregulierung=[];cd.schuldenregulierung.forEach(d=>{if(d&&!d.id)d.id=nid();if(d&&!Array.isArray(d.payments))d.payments=[];if(d&&(!d.bankverbindung||typeof d.bankverbindung!=='object'))d.bankverbindung={};});return cd.schuldenregulierung}
function find(id){return srData().find(d=>d.id===id)}
function forderungshoehe(d){return num(d.hauptforderung)+num(d.mahnkosten)+num(d.bearbeitungskosten)+num(d.prozesskosten)}
function gezahlt(d){const ps=Array.isArray(d.payments)?d.payments:[];return num(d.basisGezahlt)+ps.reduce((s,p)=>s+num(p.betrag),0)}
function restschuld(d){return Math.max(0,forderungshoehe(d)-gezahlt(d))}
function statusLabel(s){const f=SR_STATUS.find(x=>x[0]===s);return f?f[1]:'Offen'}
function paymentSummary(d){const ps=Array.isArray(d.payments)?d.payments:[];const parts=[];if(num(d.basisGezahlt)>0)parts.push('Basis '+euro(num(d.basisGezahlt)));parts.push(ps.length+' Einzelzahlung(en)');return parts.join(' · ')}
// Monatsäquivalent der Rate (für laufende Ratensumme in den Kennzahlen)
function monthlyRate(d){const r=num(d.ratenhoehe);if(r<=0)return 0;const map={'täglich':365/12,'wöchentlich':52/12,'14-tägig':26/12,'monatlich':1,'vierteljährlich':1/3,'halbjährlich':1/6,'jährlich':1/12};return r*(map[d.ratenintervall||'monatlich']||1)}

// Datum des Schuldenabbaus: heute + (aufgerundete Anzahl Raten) × Intervall.
function srPayoffDate(d){
  if(d.status==='erledigt')return d.erledigtAm?('erledigt '+deDate(d.erledigtAm)):'erledigt';
  const rest=restschuld(d);
  if(rest<=0)return 'getilgt';
  if(d.status==='pausiert')return 'pausiert';
  const rate=num(d.ratenhoehe);
  if(rate<=0)return '—';
  const n=Math.ceil(rest/rate);
  const base=new Date();base.setHours(0,0,0,0);
  const iv=d.ratenintervall||'monatlich';let end;
  if(iv==='täglich')end=new Date(base.getTime()+n*86400000);
  else if(iv==='wöchentlich')end=new Date(base.getTime()+n*7*86400000);
  else if(iv==='14-tägig')end=new Date(base.getTime()+n*14*86400000);
  else{const m={'monatlich':1,'vierteljährlich':3,'halbjährlich':6,'jährlich':12}[iv]||1;end=new Date(base);end.setMonth(end.getMonth()+n*m);}
  const p=x=>String(x).padStart(2,'0');
  return `${deDate(`${end.getFullYear()}-${p(end.getMonth()+1)}-${p(end.getDate())}`)} · ${n} Raten`;
}

// ---- Zustand ----
let srScope='self',srFilter='alle',srEditing=null;
function passFilter(d){if(srFilter==='aktuell')return d.status!=='erledigt';if(srFilter==='historisch')return d.status==='erledigt';return true}

// ---- Eingabe-Zellen ----
function moneyInput(id,key,val){return `<input class="sr-num" type="number" step="0.01" min="0" value="${att(val!=null&&val!==''?val:'')}" onchange="window.__srField('${id}','${key}',this.value)">`}
function textInput(id,key,val,ph){return `<input value="${att(val||'')}" placeholder="${att(ph||'')}" onchange="window.__srField('${id}','${key}',this.value)">`}
function dateInput(id,key,val){return `<input type="date" value="${att(val||'')}" onchange="window.__srField('${id}','${key}',this.value)">`}
function statusSelect(d){return `<select onchange="window.__srField('${d.id}','status',this.value)">${SR_STATUS.map(([v,l])=>`<option value="${v}" ${(d.status||'offen')===v?'selected':''}>${l}</option>`).join('')}</select>`}
function intervalSelect(d){return `<select onchange="window.__srField('${d.id}','ratenintervall',this.value)">${SR_INTERVALS.map(([v,l])=>`<option value="${v}" ${(d.ratenintervall||'monatlich')===v?'selected':''}>${l}</option>`).join('')}</select>`}

function srActions(d){
  const isErl=d.status==='erledigt';
  const isPaused=d.status==='pausiert';
  const pauseBtn=isPaused
    ?`<button class="sr-iconbtn resume" title="Ratenzahlung fortsetzen" onclick="window.__srTogglePause('${d.id}')">${ICON_PLAY}</button>`
    :`<button class="sr-iconbtn pause" title="Ratenzahlung pausieren" ${isErl?'disabled':''} onclick="window.__srTogglePause('${d.id}')">${ICON_PAUSE}</button>`;
  return `<div class="sr-actions">
    <button class="sr-iconbtn edit" title="Details bearbeiten" onclick="window.__srEdit('${d.id}')">${ICON_PENCIL}</button>
    <button class="sr-iconbtn pay" title="Zahlung erfassen" onclick="window.__srAddPayment('${d.id}')">${ICON_PLUS}</button>
    <button class="sr-iconbtn bank" title="Überweisungsgenerator: SEPA-Datei (pain.001) &amp; QR-Code" onclick="window.__srPayWizard('${d.id}')">${ICON_BANK}</button>
    <button class="sr-iconbtn done${isErl?' active':''}" title="${isErl?'„Erledigt" zurücknehmen':'Als vorzeitig erledigt markieren'}" onclick="window.__srToggleDone('${d.id}')">${ICON_CHECK}</button>
    ${pauseBtn}
    <button class="sr-iconbtn fr${d.fristLinked?' active':''}" title="Ratenende als Frist/Wiedervorlage in Kalender &amp; Aufgaben (an/aus)" onclick="window.__srToggleFrist('${d.id}')">${ICON_CAL}</button>
    <button class="sr-iconbtn del" title="Schuld löschen" onclick="window.__srDelete('${d.id}')">${ICON_X}</button>
  </div>`;
}

function rowHTML(d){
  const fh=forderungshoehe(d),gz=gezahlt(d),rest=Math.max(0,fh-gz);
  const brk=`Hauptforderung ${euro(num(d.hauptforderung))} + Mahnkosten ${euro(num(d.mahnkosten))} + Bearbeitung ${euro(num(d.bearbeitungskosten))} + Prozesskosten ${euro(num(d.prozesskosten))}`;
  return `<tr data-id="${d.id}">
    <td>${dateInput(d.id,'forderungsbeginn',d.forderungsbeginn)}</td>
    <td style="white-space:nowrap;color:var(--muted);font-size:11.5px">${d.erfasstAm?deDate(d.erfasstAm):''}</td>
    <td>${textInput(d.id,'glaeubiger',d.glaeubiger,'Inkasso / Gläubiger')}</td>
    <td class="sr-num" title="${att(brk)}"><b>${euro(fh)}</b></td>
    <td class="sr-num" title="${att(paymentSummary(d))}">${euro(gz)}</td>
    <td class="sr-num">${euro(rest)}</td>
    <td>${moneyInput(d.id,'ratenhoehe',d.ratenhoehe)}</td>
    <td>${intervalSelect(d)}</td>
    <td>${statusSelect(d)}</td>
    <td style="white-space:nowrap;font-size:11.5px">${srPayoffDate(d)}</td>
    <td style="text-align:center"><input type="checkbox" ${d.dauerauftrag?'checked':''} onchange="window.__srField('${d.id}','dauerauftrag',this.checked)" title="Dauerauftrag eingerichtet"></td>
    <td>${srActions(d)}</td>
  </tr>${srEditing===d.id?editorRowHTML(d):''}`;
}

function paymentRows(d){
  const ps=Array.isArray(d.payments)?d.payments:[];
  return ps.map(p=>`<tr>
    <td style="width:130px"><input type="date" value="${att(p.datum||'')}" onchange="window.__srPayField('${d.id}','${p.id}','datum',this.value)"></td>
    <td style="width:120px"><input type="number" step="0.01" value="${att(p.betrag!=null?p.betrag:'')}" onchange="window.__srPayField('${d.id}','${p.id}','betrag',this.value)"></td>
    <td><input value="${att(p.hinweis||'')}" placeholder="Hinweis (z. B. Einmalzahlung)" onchange="window.__srPayField('${d.id}','${p.id}','hinweis',this.value)"></td>
    <td style="width:96px;text-align:center"><input type="checkbox" ${p.ausHandkasse?'checked':''} title="Bar aus der Handkasse geleistet – wird als Ausgabe in die Handkasse gebucht (Überweisungen NICHT ankreuzen)" onchange="window.__srPayField('${d.id}','${p.id}','ausHandkasse',this.checked)"></td>
    <td style="width:34px"><button class="sr-iconbtn del" title="Zahlung löschen" onclick="window.__srPayDelete('${d.id}','${p.id}')">${ICON_X}</button></td>
  </tr>`).join('')||`<tr><td colspan="5" style="color:var(--muted);padding:6px">Noch keine Einzelzahlungen erfasst.</td></tr>`;
}

function editorRowHTML(d){
  const bv=d.bankverbindung||{};
  return `<tr class="sr-editrow"><td colspan="12">
    <div class="sr-editor">
      <div class="fld wide"><label>Schuldenart / Kategorie (fließt ins Vermögensverzeichnis)</label><input data-combo="vaDebtCats" autocomplete="off" value="${att(d.kategorie||'')}" placeholder="Schuldenart wählen (z. B. Mietschulden, Ratenkredit …)" onchange="window.__srField('${d.id}','kategorie',this.value)"></div>
      <div class="fld"><label>Hauptforderung (€)</label><input type="number" step="0.01" value="${att(d.hauptforderung||'')}" onchange="window.__srField('${d.id}','hauptforderung',this.value)"></div>
      <div class="fld"><label>Mahnkosten (€)</label><input type="number" step="0.01" value="${att(d.mahnkosten||'')}" onchange="window.__srField('${d.id}','mahnkosten',this.value)"></div>
      <div class="fld"><label>Bearbeitungskosten (€)</label><input type="number" step="0.01" value="${att(d.bearbeitungskosten||'')}" onchange="window.__srField('${d.id}','bearbeitungskosten',this.value)"></div>
      <div class="fld"><label>Prozesskosten (€)</label><input type="number" step="0.01" value="${att(d.prozesskosten||'')}" onchange="window.__srField('${d.id}','prozesskosten',this.value)"></div>
      <div class="fld"><label>Aktenzeichen</label><input value="${att(d.aktenzeichen||'')}" onchange="window.__srField('${d.id}','aktenzeichen',this.value)"></div>
      <div class="fld"><label>Basis bereits gezahlt (€)</label><input type="number" step="0.01" value="${att(d.basisGezahlt||'')}" title="Vor der Erfassung geleistete Zahlungen (Sockelbetrag)" onchange="window.__srField('${d.id}','basisGezahlt',this.value)"></div>
      <div class="fld"><label>Kontoinhaber (Zahlungsempfänger)</label><input value="${att(bv.kontoinhaber||'')}" onchange="window.__srBank('${d.id}','kontoinhaber',this.value)"></div>
      <div class="fld"><label>IBAN</label><input value="${att(bv.iban||'')}" onchange="window.__srBank('${d.id}','iban',this.value)"></div>
      <div class="fld"><label>BIC</label><input value="${att(bv.bic||'')}" onchange="window.__srBank('${d.id}','bic',this.value)"></div>
      <div class="fld"><label>Bank</label><input value="${att(bv.bank||'')}" onchange="window.__srBank('${d.id}','bank',this.value)"></div>
      <div class="fld wide"><label>Verwendungszweck</label><input value="${att(d.verwendungszweck||'')}" onchange="window.__srField('${d.id}','verwendungszweck',this.value)"></div>
      <div class="fld wide"><label>Notizen</label><textarea rows="2" oninput="window.__srGrow&&window.__srGrow(this)" onchange="window.__srField('${d.id}','notizen',this.value)">${esc2(d.notizen||'')}</textarea></div>
      <div class="wide">
        <label style="font-size:11.5px;color:var(--muted);font-weight:600">Geleistete Zahlungen</label>
        <table class="sr-paylist"><thead><tr><th>Datum</th><th>Betrag (€)</th><th>Hinweis</th><th>aus Handkasse</th><th></th></tr></thead>
        <tbody>${paymentRows(d)}</tbody></table>
        <div style="margin-top:6px;display:flex;gap:8px">
          <button type="button" class="btn light" onclick="window.__srAddPayment('${d.id}')">+ Zahlung</button>
          <button type="button" class="btn light" onclick="window.__srEdit('${d.id}')">Fertig</button>
        </div>
      </div>
    </div>
  </td></tr>`;
}

function totalsHTML(rows){
  let fh=0,gz=0,rest=0,mon=0;
  rows.forEach(d=>{const f=forderungshoehe(d),g=gezahlt(d);fh+=f;gz+=g;rest+=Math.max(0,f-g);if(d.status==='ratenzahlung')mon+=monthlyRate(d);});
  return `<div class="sr-totals"><span>Forderungen gesamt: <b>${euro(fh)}</b></span><span>Bereits gezahlt: <b>${euro(gz)}</b></span><span>Restschuld gesamt: <b>${euro(rest)}</b></span><span>Laufende Raten (mtl.): <b>${euro(mon)}</b></span><span>Positionen: <b>${rows.length}</b></span></div>`;
}

function selfTableHTML(rows){
  if(!rows.length)return `<p class="sr-hint">Keine Schulden im gewählten Filter. Legen Sie mit „+ Neue Schuld" eine Position an – oder werten Sie ein Gläubigerschreiben mit der KI aus.</p>`;
  return `<div class="modal-scroll" style="overflow:auto"><table class="sr-table">
    <thead><tr>${SR_HEADERS.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(rowHTML).join('')}</tbody>
  </table></div>`;
}

// ---- Büroweite Aggregation (schreibgeschützt), analog frAllOwnFristen ----
function srAllDebts(){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');const out=[];const cache=window.__onlineCaseCache;
  if(window.__appMode==='online'&&cache&&cache.size){
    cache.forEach((entry,id)=>{
      const label=(entry&&entry.label)||'(ohne Bezeichnung)';
      const list=(id===activeId)
        ?((state.caseData&&Array.isArray(state.caseData.schuldenregulierung))?state.caseData.schuldenregulierung:[])
        :((entry&&entry.data&&entry.data.stammdaten&&Array.isArray(entry.data.stammdaten.schuldenregulierung))?entry.data.stammdaten.schuldenregulierung:[]);
      list.forEach(d=>{if(d)out.push({caseId:id,caseLabel:label,d});});
    });
  }else{
    srData().forEach(d=>{if(d)out.push({caseId:activeId,caseLabel:'Aktueller Fall',d});});
  }
  return out;
}
function aggTableHTML(items){
  if(!items.length)return `<p class="sr-hint">Keine Schulden in den geladenen Fällen (im gewählten Filter).</p>`;
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  return `<div class="modal-scroll" style="overflow:auto"><table class="sr-table">
    <thead><tr><th>Fall</th><th>Inkasso / Gläubiger</th><th>Forderungs&shy;höhe</th><th>Gezahlt</th><th>Rest&shy;schuld</th><th>Rate</th><th>Intervall</th><th>Status</th><th>Abbau bis</th><th></th></tr></thead>
    <tbody>${items.map(({caseId,caseLabel,d})=>{const fh=forderungshoehe(d),gz=gezahlt(d);return `<tr>
      <td>${esc2(caseLabel)}</td>
      <td>${esc2(d.glaeubiger||'')}</td>
      <td class="sr-num">${euro(fh)}</td>
      <td class="sr-num">${euro(gz)}</td>
      <td class="sr-num">${euro(Math.max(0,fh-gz))}</td>
      <td class="sr-num">${num(d.ratenhoehe)>0?euro(num(d.ratenhoehe)):'—'}</td>
      <td style="font-size:11.5px">${esc2(d.ratenintervall||'')}</td>
      <td><span class="sr-status ${d.status||'offen'}">${statusLabel(d.status)}</span></td>
      <td style="white-space:nowrap;font-size:11.5px">${srPayoffDate(d)}</td>
      <td>${(caseId&&caseId!==activeId)?`<button class="sr-open-btn" onclick="window.__srOpenCase('${att(caseId)}')">→ Fall öffnen</button>`:'<span style="color:var(--muted);font-size:11px">aktueller Fall</span>'}</td>
    </tr>`;}).join('')}</tbody>
  </table></div>`;
}

function scopeSelectHTML(){
  if(!window.__wieOnline())return ''; /* Demo: Cache aus der RAM-Registry (s. demoBoot) */
  const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
  return `<label>Ansicht <select onchange="window.__srScope(this.value)"><option value="self" ${srScope==='self'?'selected':''}>${window.__casePickerCurrentLabel()}</option><option value="all" ${srScope==='all'?'selected':''}>Alle Fälle (büroweit)</option></select></label>`;
}
function filterSelectHTML(){
  return `<label>Filter <select onchange="window.__srFilter(this.value)">${[['alle','Alle Schulden'],['aktuell','Aktuelle Schulden'],['historisch','Historische Schulden']].map(([v,l])=>`<option value="${v}" ${srFilter===v?'selected':''}>${l}</option>`).join('')}</select></label>`;
}

/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^(schuldenregulierung|assets|livelihood|handkasse)/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector('.sr-view'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector('.sr-view'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:sr',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
function bodyHTML(){
  const agg=(srScope==='all');
  let rowsForTotals,tableHtml;
  if(agg){const items=srAllDebts().filter(x=>passFilter(x.d));rowsForTotals=items.map(x=>x.d);tableHtml=aggTableHTML(items);}
  else{const rows=srData().filter(passFilter);rowsForTotals=rows;tableHtml=selfTableHTML(rows);}
  const noCase=(!caseOpen()&&!agg)?'<div class="sr-hint" style="background:#fdf0dd;border:1px solid #eccd97;padding:8px 10px;border-radius:8px;color:#7a5a12">Es ist aktuell kein Fall geöffnet – neue Schulden würden keinem Fall zugeordnet. Bitte zuerst einen Fall öffnen.</div>':'';
  return `<div class="sr-view">
    ${noCase}
    ${warningsHTML()}
    <p class="sr-hint mobile-desktop-context-note-v173">Vollständige Schuldenregulierung der betreuten Person: Forderungen, Kosten, Ratenpläne und Zahlungen – mit automatischer Berechnung von Restschuld und Datum des Schuldenabbaus. ${agg?'<strong>Büroweite Übersicht</strong> (schreibgeschützt – zum Bearbeiten den jeweiligen Fall öffnen).':''}</p>
    <div class="sr-toolbar">${scopeSelectHTML()}${filterSelectHTML()}</div>
    <div class="sr-actions-bar">
      ${agg?'':'<button type="button" class="btn" onclick="window.__srAdd()">+ Neue Schuld</button>'}
      ${agg?'':`<button type="button" class="btn light" title="Gläubiger-/Inkassoschreiben hochladen – die KI erkennt Gläubiger, Summen, Raten, Bankverbindung und geleistete Zahlungen (OCR, ganzes Dokument)" onclick="document.getElementById('srDocFile').click()">Gläubigerschreiben mit KI auswerten</button>`}
      <input type="file" id="srDocFile" accept=".pdf,image/*" style="display:none" onchange="window.__srUploadDoc(this)">
    </div>
    ${totalsHTML(rowsForTotals)}
    ${tableHtml}
  </div>`;
}

window.__srGrow=function(t){if(!t)return;t.style.height='auto';t.style.height=Math.min(t.scrollHeight+2,320)+'px';};
function render(){if(srmOwned()&&SRM.form)return;if(srmMobile()){srmRender();return}const b=document.getElementById('modalBody');if(!b)return;const sc=b.querySelector('.modal-scroll');const top=sc?sc.scrollTop:0;b.innerHTML=bodyHTML();const s2=b.querySelector('.modal-scroll');if(s2)s2.scrollTop=top;try{b.querySelectorAll('.sr-editrow textarea').forEach(t=>window.__srGrow(t));}catch(_e){}}
window.openSchuldenModal=function(){if(srmMobile()){srmOpen();return}srEditing=null;srScope='self';document.getElementById('modalTitle').textContent='Schuldenregulierung';document.getElementById('modalBody').innerHTML=bodyHTML();document.getElementById('modal').classList.remove('hidden');};
window.__srRender=render;

// ---- Variante 2: Write-Through in assets.debtsBegin/End (getaggt) → Dokumente + Vermögensübersicht ----
// Schuldenregulierung ist die EINZIGE Bearbeitungsstelle für Schulden; von hier werden sie (getaggt
// mit source:'schuldenregulierung') in assets gespiegelt, sodass ALLE bestehenden Dokumentstellen
// (Vermögensverzeichnis, Jahresbericht, Rechnungslegung, Sozial-Anträge, VA-Excel/ODS/CSV) unverändert
// weiterlaufen — ohne Dopplung. debtsBegin = Forderungshöhe (Gesamtforderung), debtsEnd = Restschuld (>0).
// Rebuild ist idempotent: erst alle getaggten Einträge entfernen, dann aus schuldenregulierung neu.
function srAssetCategory(d){const g=((d&&(d.verwendungszweck||d.glaeubiger))||'').toLowerCase();if(/hypothek|grundschuld|immobilien|baudarlehen/.test(g))return 'Hypothekendarlehen / Immobilienkredit';if(/miete|wohn|nebenkosten|strom|gas|wasser/.test(g))return 'Mietschulden';return 'Forderung / Verbindlichkeit';}
// Debts einer caseData-Instanz (geöffneter Fall → srData() mit Normalisierung; Cross-Fall → rohes Array).
function srDebtsFor(cd){if(!cd||cd===state.caseData)return srData();if(!Array.isArray(cd.schuldenregulierung))cd.schuldenregulierung=[];return cd.schuldenregulierung;}
function srSyncToAssets(cd){
  try{
    cd=cd||state.caseData||(state.caseData={});
    if(!cd.assets||typeof cd.assets!=='object')cd.assets={begin:[],end:[],debtsBegin:[],debtsEnd:[]};
    for(const k of ['begin','end','debtsBegin','debtsEnd'])if(!Array.isArray(cd.assets[k]))cd.assets[k]=[];
    cd.assets.debtsBegin=cd.assets.debtsBegin.filter(e=>!(e&&e.source==='schuldenregulierung'));
    cd.assets.debtsEnd=cd.assets.debtsEnd.filter(e=>!(e&&e.source==='schuldenregulierung'));
    srDebtsFor(cd).forEach(d=>{
      if(!d)return;
      const fh=forderungshoehe(d),rest=restschuld(d),cat=d.kategorie||srAssetCategory(d);
      const details=[d.aktenzeichen?('Az. '+d.aktenzeichen):'',d.verwendungszweck||''].filter(Boolean).join(' · ');
      const inst=d.glaeubiger||'';
      if(fh>0)cd.assets.debtsBegin.push({id:'sr:'+d.id,category:cat,details,institution:inst,amount:fh,source:'schuldenregulierung',sourceId:d.id});
      if(rest>0)cd.assets.debtsEnd.push({id:'sr:'+d.id,category:cat,details,institution:inst,amount:rest,source:'schuldenregulierung',sourceId:d.id});
    });
  }catch(_e){}
}
// Spiegelung der laufenden Rate in den Lebensunterhalt (getaggt, dort read-only). Nur Schulden in
// Ratenzahlung mit Ratenhöhe>0; monthly = Monatsäquivalent der Rate.
function srSyncToLivelihood(cd){
  try{
    cd=cd||state.caseData||(state.caseData={});
    if(!cd.livelihood||typeof cd.livelihood!=='object')cd.livelihood={income:[],expenses:[]};
    if(!Array.isArray(cd.livelihood.expenses))cd.livelihood.expenses=[];
    cd.livelihood.expenses=cd.livelihood.expenses.filter(e=>!(e&&e.source==='schuldenregulierung'));
    srDebtsFor(cd).forEach(d=>{
      if(!d)return;
      if(d.status==='ratenzahlung'&&num(d.ratenhoehe)>0){
        cd.livelihood.expenses.push({id:'sr:'+d.id,category:d.kategorie||'Schulden, Raten & laufende Verpflichtungen',description:'Rate '+(d.glaeubiger||'Schuld'),creditor:d.glaeubiger||'',frequency:d.ratenintervall||'monatlich',total:forderungshoehe(d),monthly:monthlyRate(d),status:'in Ratenzahlung',ratenzahlungBis:srPayoffIso(d),source:'schuldenregulierung',sourceId:d.id});
      }
    });
  }catch(_e){}
}
// Spiegelung BAR aus der Handkasse geleisteter Zahlungen (getaggt, dort read-only). NUR Zahlungen mit
// ausHandkasse=true – Überweisungen/Daueraufträge gehören nicht in die Barkasse (sonst falscher Bestand).
function srSyncToHandkasse(cd){
  try{
    cd=cd||state.caseData||(state.caseData={});
    if(!Array.isArray(cd.handkasse))cd.handkasse=[];
    cd.handkasse=cd.handkasse.filter(e=>!(e&&e.source==='schuldenregulierung'));
    srDebtsFor(cd).forEach(d=>{
      if(!d)return;
      (Array.isArray(d.payments)?d.payments:[]).forEach(p=>{
        if(p&&p.ausHandkasse&&num(p.betrag)>0){
          cd.handkasse.push({id:'sr:'+d.id+':'+p.id,date:p.datum||todayIso(),type:'ausgabe',recipient:d.glaeubiger||'',purpose:'Schuldenzahlung'+(p.hinweis?(' – '+p.hinweis):''),category:'Schuldenregulierung',amount:num(p.betrag),interval:'',source:'schuldenregulierung',sourceId:d.id,sourcePayId:p.id});
        }
      });
    });
  }catch(_e){}
}
function srSyncMirrors(cd){srSyncToAssets(cd);srSyncToLivelihood(cd);srSyncToHandkasse(cd);}
window.__srSyncToLivelihood=srSyncToLivelihood;
window.__srSyncToHandkasse=srSyncToHandkasse;
window.__srSyncMirrors=srSyncMirrors;
// Reine Spiegel-Neuberechnung auf einer beliebigen caseData-Instanz (Cross-Fall-Bearbeitung im
// Posteingang): baut assets.debts*/livelihood.expenses/handkasse aus cd.schuldenregulierung neu.
window.__srRebuildMirrorsOn=function(cd){if(!cd||typeof cd!=='object')return;try{srSyncToAssets(cd);srSyncToLivelihood(cd);srSyncToHandkasse(cd);}catch(_e){}};
function srPersist(){srSyncMirrors();saveState();srSyncFristen();}
// Verknüpfte Fristen aller Schulden mit fristLinked abgleichen (nur bei geändertem Ratenende wird
// tatsächlich Kalender/Aufgabe neu gesetzt – siehe __frUpsertLinked). Läuft nach jedem Speichern.
function srSyncFristen(){try{srData().forEach(d=>{if(d&&d.fristLinked)srMaybeSyncFrist(d);});}catch(_e){}}
window.__srSyncToAssets=srSyncToAssets;
// Bestandsschutz: eine früher direkt im Vermögensmenü erfasste (ungetaggte) Schuld einmalig ins Modul heben.
window.__srImportFromVermoegen=function(o){
  o=o||{};
  const haupt=(o.hauptforderung!=null&&o.hauptforderung!=='')?o.hauptforderung:'';
  const d={id:nid(),erfasstAm:todayIso(),forderungsbeginn:'',glaeubiger:String(o.glaeubiger||''),kategorie:String(o.category||''),aktenzeichen:'',hauptforderung:haupt,mahnkosten:'',bearbeitungskosten:'',prozesskosten:'',ratenhoehe:'',ratenintervall:'monatlich',status:'offen',dauerauftrag:false,bankverbindung:{},verwendungszweck:String(o.verwendungszweck||''),notizen:'Übernommen aus Vermögensaufstellung',payments:[],basisGezahlt:((o.basisGezahlt!=null&&o.basisGezahlt!==''&&Number(o.basisGezahlt)>0)?o.basisGezahlt:''),erledigtAm:'',pausiertSeit:''};
  srData().unshift(d);srPersist();
  return d.id;
};
// Allgemeiner Debt-Import (Posteingang): baut eine Schuld aus beliebigen Feldern und hängt sie an
// die Schuldenregulierung des GEÖFFNETEN Falls; ruft srPersist() (Mirror-Rebuild + Fristen + Save).
// Liefert die neue id. Der Posteingang übergibt genau die Felder aus dem KI-/Handvorschlag.
const SR_IMPORT_KEYS=['forderungsbeginn','glaeubiger','kategorie','aktenzeichen','hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten','ratenhoehe','ratenintervall','status','verwendungszweck','notizen','basisGezahlt'];
window.__srImportDebt=function(o){
  o=o||{};
  const d={id:nid(),erfasstAm:todayIso(),forderungsbeginn:'',glaeubiger:'',kategorie:'',aktenzeichen:'',hauptforderung:'',mahnkosten:'',bearbeitungskosten:'',prozesskosten:'',ratenhoehe:'',ratenintervall:'monatlich',status:'offen',dauerauftrag:false,bankverbindung:{},verwendungszweck:'',notizen:'',payments:[],basisGezahlt:'',erledigtAm:'',pausiertSeit:'',fristLinked:false};
  SR_IMPORT_KEYS.forEach(k=>{if(o[k]!=null&&o[k]!=='')d[k]=String(o[k]);});
  if(o.bankverbindung&&typeof o.bankverbindung==='object')d.bankverbindung={iban:String(o.bankverbindung.iban||''),bic:String(o.bankverbindung.bic||''),kontoinhaber:String(o.bankverbindung.kontoinhaber||''),bank:String(o.bankverbindung.bank||'')};
  if(!SR_STATUS.some(s=>s[0]===d.status))d.status='offen';
  if(!SR_INTERVALS.some(s=>s[0]===d.ratenintervall))d.ratenintervall='monatlich';
  srData().unshift(d);srPersist();
  return d.id;
};
// Schuld anhand eines Vorschlags finden (Posteingang Ändern/Löschen): Gläubiger + optional Aktenzeichen.
window.__srFindDebt=function(o){
  o=o||{};const gl=String(o.glaeubiger||'').trim().toLowerCase(),az=String(o.aktenzeichen||'').trim().toLowerCase();
  if(!gl&&!az)return null;
  return srData().find(d=>{
    const dg=String(d.glaeubiger||'').trim().toLowerCase(),da=String(d.aktenzeichen||'').trim().toLowerCase();
    if(az&&da)return da===az;
    return gl&&dg===gl;
  })||null;
};
// Bestehende Schuld aktualisieren (nur gesetzte Felder überschreiben) bzw. löschen (Posteingang).
window.__srUpdateDebt=function(id,o){
  const d=find(id);if(!d)return false;o=o||{};
  SR_IMPORT_KEYS.forEach(k=>{if(o[k]!=null&&o[k]!=='')d[k]=String(o[k]);});
  if(o.bankverbindung&&typeof o.bankverbindung==='object'){d.bankverbindung=d.bankverbindung||{};['iban','bic','kontoinhaber','bank'].forEach(k=>{if(o.bankverbindung[k]!=null&&o.bankverbindung[k]!=='')d.bankverbindung[k]=String(o.bankverbindung[k]);});}
  srPersist();return true;
};
window.__srDeleteDebt=function(id){
  const l=srData();const i=l.findIndex(x=>x.id===id);if(i<0)return false;
  l.splice(i,1);
  try{if(typeof window.__frRemoveLinked==='function')window.__frRemoveLinked('schuld:'+id);}catch(_e){}
  srPersist();return true;
};
// Schuldenliste des geöffneten Falls für die Auswahl im Posteingang (Ändern/Löschen).
window.__srListDebts=function(){try{return srData().map(d=>({id:d.id,label:(d.glaeubiger||'(ohne Gläubiger)')+(d.aktenzeichen?(' · '+d.aktenzeichen):'')+(forderungshoehe(d)>0?(' · '+euro(forderungshoehe(d))):'')}));}catch(_e){return [];}};
// Schulden eines (nicht geöffneten) Zielfalls für die Cross-Fall-Auswahl im Posteingang (Fetch).
window.__srListDebtsForCase=async function(caseId){
  try{const sd=await (await fetch(`/api/cases/${encodeURIComponent(caseId)}/stammdaten`,{credentials:'same-origin'})).json();
    const arr=(sd&&sd.data&&Array.isArray(sd.data.schuldenregulierung))?sd.data.schuldenregulierung:[];
    return arr.map(d=>({id:d.id,label:(d.glaeubiger||'(ohne Gläubiger)')+(d.aktenzeichen?(' · '+d.aktenzeichen):'')+(forderungshoehe(d)>0?(' · '+euro(forderungshoehe(d))):''),data:d}));
  }catch(_e){return [];}
};


// ===== Warnungen (oben) + Fristen-/Kalender-Verknüpfung =====
if(!document.getElementById('sr-style-v2')){const st=document.createElement('style');st.id='sr-style-v2';st.textContent=`
.sr-iconbtn.bank:hover{color:#1f4e78;border-color:#8fb4d8}
.sr-iconbtn.fr.active{background:#e6f0fb;color:#2f6fb0;border-color:#8fb4d8}
.sr-warnbox{border-radius:9px;padding:9px 12px;margin:0 0 12px;font-size:12.5px}
.sr-warnbox.err{background:#fdecea;border:1px solid #e0a3a3}
.sr-warnbox.warn{background:#fff7e6;border:1px solid #e6c37a}
.sr-warnbox.info{background:#eef4fb;border:1px solid #b9d0ea}
.sr-warnhead{font-weight:700;margin-bottom:5px}
.sr-warnlist{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:3px}
.sr-warnlist li{display:flex;gap:7px;align-items:flex-start;line-height:1.35}
.sr-warnlist li.error{color:#8a1f1f}
.sr-warnlist li.warn{color:#7a5a12}
.sr-warnlist li.info{color:#3a4a5a}
#modal:has(.sr-view) .modal-box{width:min(1600px,98vw)!important;max-width:1600px!important}
.fr-srlock{display:inline-flex;align-items:center;font-size:10.5px;color:#5a6b7b;white-space:nowrap;margin-right:6px}
`;document.head.appendChild(st);}

// ---- Part A: Warnungen ----
function srWarnings(d){
  const w=[];const fh=forderungshoehe(d),rest=restschuld(d),gz=gezahlt(d),rate=num(d.ratenhoehe);
  const bv=d.bankverbindung||{};const done=(d.status==='erledigt')||rest<=0;
  if(d.dauerauftrag&&done)w.push({level:'error',msg:'Dauerauftrag ist noch aktiv, obwohl die Schuld '+(d.status==='erledigt'?'als erledigt markiert':'getilgt')+' ist – Dauerauftrag bei der Bank beenden.'});
  if(d.status==='ratenzahlung'&&rate<=0)w.push({level:'warn',msg:'Status „In Ratenzahlung", aber keine Ratenhöhe hinterlegt.'});
  if(d.status==='ratenzahlung'&&d.dauerauftrag&&!(bv.iban&&String(bv.iban).trim()))w.push({level:'warn',msg:'Ratenzahlung mit Dauerauftrag, aber keine IBAN des Gläubigers hinterlegt.'});
  if(gz>fh+0.005)w.push({level:'warn',msg:'Es wurde mehr gezahlt ('+euro(gz)+') als die Forderungshöhe ('+euro(fh)+').'});
  if(d.status==='pausiert'&&rest>0)w.push({level:'info',msg:'Ratenzahlung pausiert – offene Restschuld '+euro(rest)+'.'});
  if(rest>0&&rate>0&&d.status==='offen')w.push({level:'info',msg:'Ratenhöhe hinterlegt, aber Status „Offen" – ggf. auf „In Ratenzahlung" setzen.'});
  if(d.status==='ratenzahlung'&&rate>0&&!d.ratenintervall)w.push({level:'warn',msg:'Ratenzahlung ohne Intervall – Ratenintervall wählen.'});
  return w;
}
function srWarnRank(l){return l==='error'?0:l==='warn'?1:2}
function srCollectWarnings(){
  const out=[];
  if(srScope==='all'){srAllDebts().forEach(({caseLabel,d})=>{srWarnings(d).forEach(w=>out.push({caseLabel,glaeubiger:d.glaeubiger||'(ohne Gläubiger)',...w}));});}
  else{srData().forEach(d=>{srWarnings(d).forEach(w=>out.push({glaeubiger:d.glaeubiger||'(ohne Gläubiger)',...w}));});}
  out.sort((a,b)=>srWarnRank(a.level)-srWarnRank(b.level));
  return out;
}
function warningsHTML(){
  const ws=srCollectWarnings();if(!ws.length)return '';
  const nErr=ws.filter(w=>w.level==='error').length,nWarn=ws.filter(w=>w.level==='warn').length;
  const boxCls=nErr?'err':nWarn?'warn':'info';
  const ic=l=>l==='error'?'⛔':l==='warn'?'⚠️':'ℹ️';
  const items=ws.slice(0,50).map(w=>`<li class="${w.level}"><span>${ic(w.level)}</span><span>${w.caseLabel?`<b>${esc2(w.caseLabel)}</b> · `:''}${esc2(w.glaeubiger)}: ${esc2(w.msg)}</span></li>`).join('');
  const parts=[];if(nErr)parts.push(nErr+' dringend');if(nWarn)parts.push(nWarn+' Warnung(en)');if(!nErr&&!nWarn)parts.push(ws.length+' Hinweis(e)');
  return `<div class="sr-warnbox ${boxCls}"><div class="sr-warnhead">Hinweise zur Schuldenregulierung${srScope==='all'?' – büroweit (alle Fälle)':''}: ${parts.join(', ')}</div><ul class="sr-warnlist">${items}</ul>${ws.length>50?`<div style="margin-top:4px;color:var(--muted)">… ${ws.length-50} weitere</div>`:''}</div>`;
}

// ---- Part B: Fristen-/Kalender-/Aufgaben-Verknüpfung ----
function srPayoffIso(d){
  if(d.status==='erledigt')return '';
  const rest=restschuld(d);if(rest<=0)return '';
  if(d.status==='pausiert')return '';
  const rate=num(d.ratenhoehe);if(rate<=0)return '';
  const n=Math.ceil(rest/rate);const base=new Date();base.setHours(0,0,0,0);
  const iv=d.ratenintervall||'monatlich';let end;
  if(iv==='täglich')end=new Date(base.getTime()+n*86400000);
  else if(iv==='wöchentlich')end=new Date(base.getTime()+n*7*86400000);
  else if(iv==='14-tägig')end=new Date(base.getTime()+n*14*86400000);
  else{const m={'monatlich':1,'vierteljährlich':3,'halbjährlich':6,'jährlich':12}[iv]||1;end=new Date(base);end.setMonth(end.getMonth()+n*m);}
  const p=x=>String(x).padStart(2,'0');return `${end.getFullYear()}-${p(end.getMonth()+1)}-${p(end.getDate())}`;
}
function srMaybeSyncFrist(d){
  if(!d||!d.fristLinked)return;
  try{
    const iso=srPayoffIso(d);
    if(iso&&typeof window.__frUpsertLinked==='function'){
      window.__frUpsertLinked({srcRef:'schuld:'+d.id,title:'Ratenende '+(d.glaeubiger||'Schuld')+' – Dauerauftrag ggf. beenden',institution:d.glaeubiger||'',dueDate:iso,note:'Automatisch aus der Schuldenregulierung: voraussichtliches Ende der Ratenzahlung. Danach Dauerauftrag prüfen/beenden.',category:'sonstige',priority:'normal',remindDays:14});
    }else if(typeof window.__frRemoveLinked==='function'){
      window.__frRemoveLinked('schuld:'+d.id);
    }
  }catch(_e){}
}
window.__srToggleFrist=function(id){
  const d=find(id);if(!d)return;
  d.fristLinked=!d.fristLinked;
  if(!d.fristLinked){try{if(typeof window.__frRemoveLinked==='function')window.__frRemoveLinked('schuld:'+d.id);}catch(_e){}if(window.toast)toast('Frist/Wiedervorlage entfernt.');}
  else{const iso=srPayoffIso(d);if(!iso){if(window.toast)toast('Keine Frist möglich: kein Ratenende berechenbar (Status, Ratenhöhe/Intervall prüfen).');d.fristLinked=false;}else{srMaybeSyncFrist(d);if(window.toast)toast('Ratenende als Frist in Kalender & Aufgaben eingetragen.');}}
  srPersist();render();
};

// ===== Part C: Überweisungsgenerator (SEPA-pain.001 + Giro-/EPC-QR-Code) =====
if(!document.getElementById('sr-style-v3')){const st=document.createElement('style');st.id='sr-style-v3';st.textContent='.srpf{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:#5a6b7b}.srpf input:not([type="checkbox"]),.srpf select{width:100%;height:32px;min-height:32px;box-sizing:border-box;margin:0;border:1px solid #cfd6de;border-radius:6px;padding:6px 8px;line-height:18px;font-size:12.5px;font-family:inherit;background:#fff;color:#16283a}.sr-pay-interval{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:10px 14px}.sr-pay-interval[hidden]{display:none}';document.head.appendChild(st);}

// QR-Encoder (Byte-Modus, ECC M) inline – im Projekt ist kein QR-Lib, CDN ist gesperrt. Verifiziert
// gegen segno (Referenz-Encoder) und OpenCV (Referenz-Decoder): scannt zurück auf den exakten Payload,
// Versionen 1-12 inkl. UTF-8-Umlaute. Vorbild Project Nayuki (Public Domain).
const srQrEncode=(function(){
  const EXP=new Uint8Array(256),LOG=new Uint8Array(256);
  (function(){let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&0x100)x^=0x11d;}})();
  function gmul(a,b){if(a===0||b===0)return 0;return EXP[(LOG[a]+LOG[b])%255];}
  const ECC_CW=[[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],[-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],[-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
  const NUM_BLK=[[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],[-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],[-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
  const ECC_IDX={L:0,M:1,Q:2,H:3},ECC_FORMAT={L:1,M:0,Q:3,H:2};
  function numRaw(v){let r=(16*v+128)*v+64;if(v>=2){const na=Math.floor(v/7)+2;r-=(25*na-10)*na-55;if(v>=7)r-=36;}return r;}
  function numData(v,e){return Math.floor(numRaw(v)/8)-ECC_CW[e][v]*NUM_BLK[e][v];}
  function rsDiv(deg){const r=new Uint8Array(deg);r[deg-1]=1;let root=1;for(let i=0;i<deg;i++){for(let j=0;j<deg;j++){r[j]=gmul(r[j],root);if(j+1<deg)r[j]^=r[j+1];}root=gmul(root,2);}return r;}
  function rsRem(data,div){const r=new Uint8Array(div.length);for(const b of data){const f=b^r[0];r.copyWithin(0,1);r[r.length-1]=0;for(let i=0;i<r.length;i++)r[i]^=gmul(div[i],f);}return r;}
  function ccBits(v){return v<=9?8:16;}
  function bit(x,i){return((x>>>i)&1)!==0;}
  function alignPos(v){if(v===1)return[];const size=v*4+17,na=Math.floor(v/7)+2,step=(v===32)?26:Math.ceil((size-13)/(na*2-2))*2,res=[6];for(let p=size-7;res.length<na;p-=step)res.splice(1,0,p);return res;}
  function encode(bytes,ecc,fver){
    const e=ECC_IDX[ecc];let v=fver||0;
    if(!v){for(let k=1;k<=40;k++){if(4+ccBits(k)+8*bytes.length<=numData(k,e)*8){v=k;break;}}if(!v)throw new Error('QR: Daten zu lang');}
    const bb=[],push=(val,len)=>{for(let i=len-1;i>=0;i--)bb.push((val>>>i)&1);};
    push(4,4);push(bytes.length,ccBits(v));for(const b of bytes)push(b,8);
    const cap=numData(v,e)*8;push(0,Math.min(4,cap-bb.length));while(bb.length%8!==0)bb.push(0);
    for(let pad=0xEC;bb.length<cap;pad^=0xEC^0x11)push(pad,8);
    const dc=new Uint8Array(cap/8);for(let j=0;j<dc.length;j++){let x=0;for(let k=0;k<8;k++)x=(x<<1)|bb[j*8+k];dc[j]=x;}
    const nb=NUM_BLK[e][v],el=ECC_CW[e][v],raw=Math.floor(numRaw(v)/8),ns=nb-raw%nb,sl=Math.floor(raw/nb),blocks=[],div=rsDiv(el);
    for(let i=0,k=0;i<nb;i++){const dl=sl-el+(i<ns?0:1);const dat=Array.from(dc.slice(k,k+dl));k+=dl;const ec=rsRem(dat,div);if(i<ns)dat.push(0);blocks.push(dat.concat(Array.from(ec)));}
    const cw=[];for(let i=0;i<blocks[0].length;i++)for(let j=0;j<blocks.length;j++)if(i!==sl-el||j>=ns)cw.push(blocks[j][i]);
    return{ver:v,ecc,cw:Uint8Array.from(cw)};
  }
  function matrix(enc,fmask){
    const v=enc.ver,ecc=enc.ecc,size=v*4+17;
    const M=Array.from({length:size},()=>new Array(size).fill(false)),F=Array.from({length:size},()=>new Array(size).fill(false));
    const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true;};
    function fnd(cx,cy){for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const dist=Math.max(Math.abs(dx),Math.abs(dy)),x=cx+dx,y=cy+dy;if(x>=0&&x<size&&y>=0&&y<size)set(x,y,dist!==2&&dist!==4);}}
    for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
    fnd(3,3);fnd(size-4,3);fnd(3,size-4);
    const ap=alignPos(v),na=ap.length;
    for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;const cx=ap[i],cy=ap[j];for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(cx+dx,cy+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}
    function fmt(mask){const data=(ECC_FORMAT[ecc]<<3)|mask;let rem=data;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);const bits=((data<<10)|rem)^0x5412;for(let i=0;i<=5;i++)set(8,i,bit(bits,i));set(8,7,bit(bits,6));set(8,8,bit(bits,7));set(7,8,bit(bits,8));for(let i=9;i<15;i++)set(14-i,8,bit(bits,i));for(let i=0;i<8;i++)set(size-1-i,8,bit(bits,i));for(let i=8;i<15;i++)set(8,size-15+i,bit(bits,i));set(8,size-8,true);}
    function ver(){if(v<7)return;let rem=v;for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1f25);const bits=(v<<12)|rem;for(let i=0;i<18;i++){const b=bit(bits,i),a=size-11+i%3,c=Math.floor(i/3);set(a,c,b);set(c,a,b);}}
    fmt(0);ver();
    const data=enc.cw;let bi=0;
    for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?size-1-vert:vert;if(!F[y][x]&&bi<data.length*8){M[y][x]=bit(data[bi>>>3],7-(bi&7));bi++;}}}
    function mfn(m,x,y){switch(m){case 0:return(x+y)%2===0;case 1:return y%2===0;case 2:return x%3===0;case 3:return(x+y)%3===0;case 4:return(Math.floor(x/3)+Math.floor(y/2))%2===0;case 5:return(x*y)%2+(x*y)%3===0;case 6:return((x*y)%2+(x*y)%3)%2===0;case 7:return((x+y)%2+(x*y)%3)%2===0;}}
    function apply(m){for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!F[y][x]&&mfn(m,x,y))M[y][x]=!M[y][x];}
    function pen(){let res=0;
      for(let y=0;y<size;y++){let col=false,run=0;const rh=[0,0,0,0,0,0,0];for(let x=0;x<size;x++){if(M[y][x]===col){run++;if(run===5)res+=3;else if(run>5)res++;}else{fa(run,rh);if(!col)res+=fc(rh)*40;col=M[y][x];run=1;}}res+=ft(col,run,rh)*40;}
      for(let x=0;x<size;x++){let col=false,run=0;const rh=[0,0,0,0,0,0,0];for(let y=0;y<size;y++){if(M[y][x]===col){run++;if(run===5)res+=3;else if(run>5)res++;}else{fa(run,rh);if(!col)res+=fc(rh)*40;col=M[y][x];run=1;}}res+=ft(col,run,rh)*40;}
      for(let y=0;y<size-1;y++)for(let x=0;x<size-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])res+=3;}
      let dark=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(M[y][x])dark++;const tot=size*size,k=Math.ceil(Math.abs(dark*20-tot*10)/tot)-1;res+=k*10;return res;
      function fc(rh){const n=rh[1],core=n>0&&rh[2]===n&&rh[3]===n*3&&rh[4]===n&&rh[5]===n;return(core&&rh[0]>=n*4&&rh[6]>=n?1:0)+(core&&rh[6]>=n*4&&rh[0]>=n?1:0);}
      function ft(col,run,rh){if(col){fa(run,rh);run=0;}run+=size;fa(run,rh);return fc(rh);}
      function fa(run,rh){if(rh[0]===0)run+=size;rh.copyWithin(1,0);rh[0]=run;}
    }
    let mask=(fmask!=null&&fmask>=0)?fmask:-1;
    if(mask<0){let best=Infinity;for(let m=0;m<8;m++){apply(m);fmt(m);const p=pen();apply(m);if(p<best){best=p;mask=m;}}}
    apply(mask);fmt(mask);
    return{size,version:v,mask,modules:M};
  }
  return function(text,opts){opts=opts||{};const bytes=Array.from(new TextEncoder().encode(String(text)));return matrix(encode(bytes,opts.ecc||'M',opts.version||0),opts.mask==null?-1:opts.mask);};
})();

function srQrSvg(text,px){
  const m=srQrEncode(text,{ecc:'M'}),n=m.size,q=4,total=n+2*q;let path='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(m.modules[y][x])path+='M'+(x+q)+' '+(y+q)+'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(px||210)+'" height="'+(px||210)+'" viewBox="0 0 '+total+' '+total+'" shape-rendering="crispEdges"><rect width="'+total+'" height="'+total+'" fill="#fff"/><path d="'+path+'" fill="#000"/></svg>';
}
function srEpcPayload(o){
  const amt='EUR'+(Number(o.amount)||0).toFixed(2);
  return ['BCD','002','1','SCT',(o.bic||'').slice(0,11),String(o.name||'').slice(0,70),String(o.iban||'').replace(/\s+/g,''),amt,'','',String(o.remittance||'').slice(0,140)].join('\n');
}
function srSepaXml(v,amt){
  const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const nm=s=>esc(String(s||'').slice(0,70)),amtS=(Number(amt)||0).toFixed(2),now=new Date(),pad=n=>String(n).padStart(2,'0');
  const dt=now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+'T'+pad(now.getHours())+':'+pad(now.getMinutes())+':'+pad(now.getSeconds());
  const stamp=''+now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())+pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds());
  const rnd=Math.random().toString(36).slice(2,8).toUpperCase(),msgId=('SR'+stamp+rnd).slice(0,35),e2e=('E2E'+stamp+rnd).slice(0,35);
  const execDt=v.date||(now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate()));
  const agt=bic=>bic?'<FinInstnId><BIC>'+esc(bic)+'</BIC></FinInstnId>':'<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>';
  return '<?xml version="1.0" encoding="UTF-8"?>\n<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n <CstmrCdtTrfInitn>\n  <GrpHdr>\n   <MsgId>'+esc(msgId)+'</MsgId>\n   <CreDtTm>'+dt+'</CreDtTm>\n   <NbOfTxs>1</NbOfTxs>\n   <CtrlSum>'+amtS+'</CtrlSum>\n   <InitgPty><Nm>'+nm(v.dbtrNm)+'</Nm></InitgPty>\n  </GrpHdr>\n  <PmtInf>\n   <PmtInfId>'+esc(msgId)+'</PmtInfId>\n   <PmtMtd>TRF</PmtMtd>\n   <BtchBookg>false</BtchBookg>\n   <NbOfTxs>1</NbOfTxs>\n   <CtrlSum>'+amtS+'</CtrlSum>\n   <PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>\n   <ReqdExctnDt>'+esc(execDt)+'</ReqdExctnDt>\n   <Dbtr><Nm>'+nm(v.dbtrNm)+'</Nm></Dbtr>\n   <DbtrAcct><Id><IBAN>'+esc(v.dbtrIban)+'</IBAN></Id></DbtrAcct>\n   <DbtrAgt>'+agt(v.dbtrBic)+'</DbtrAgt>\n   <ChrgBr>SLEV</ChrgBr>\n   <CdtTrfTxInf>\n    <PmtId><EndToEndId>'+esc(e2e)+'</EndToEndId></PmtId>\n    <Amt><InstdAmt Ccy="EUR">'+amtS+'</InstdAmt></Amt>\n    <CdtrAgt>'+agt(v.cdtrBic)+'</CdtrAgt>\n    <Cdtr><Nm>'+nm(v.cdtrNm)+'</Nm></Cdtr>\n    <CdtrAcct><Id><IBAN>'+esc(v.cdtrIban)+'</IBAN></Id></CdtrAcct>\n    <RmtInf><Ustrd>'+esc(String(v.zweck||'').slice(0,140))+'</Ustrd></RmtInf>\n   </CdtTrfTxInf>\n  </PmtInf>\n </CstmrCdtTrfInitn>\n</Document>';
}
function srPayVals(){
  const g=id=>{const e=document.getElementById(id);return e?String(e.value||'').trim():'';};
  return {sourceId:g('srPaySourceId'),debtId:g('srPayDebtId'),cdtrNm:g('srPayCdtrNm'),cdtrIban:g('srPayCdtrIban').replace(/\s+/g,''),cdtrBic:g('srPayCdtrBic').replace(/\s+/g,''),amt:g('srPayAmt'),zweck:g('srPayZweck'),date:g('srPayDate'),intervall:g('srPayIntervall'),intervallTag:g('srPayIntervallTag'),intervallEnde:g('srPayIntervallEnde'),dbtrNm:g('srPayDbtrNm'),dbtrIban:g('srPayDbtrIban').replace(/\s+/g,''),dbtrBic:g('srPayDbtrBic').replace(/\s+/g,''),hk:!!(document.getElementById('srPayHk')&&document.getElementById('srPayHk').checked),doku:!!(document.getElementById('srPayDoku')&&document.getElementById('srPayDoku').checked)};
}
window.__srPayIntervalChange=function(){
  const select=document.getElementById('srPayIntervall');
  const felder=document.getElementById('srPayIntervalFields');
  const tag=document.getElementById('srPayIntervalTagLabel');
  const datum=document.getElementById('srPayDateText');
  const aktiv=!!(select&&select.value);
  if(felder)felder.hidden=!aktiv;
  if(tag)tag.hidden=!aktiv||['taeglich','woechentlich','vierzehntaegig'].includes(select.value);
  if(datum)datum.textContent=aktiv?'Intervall-Beginn':'Ausführungsdatum';
};
function srTransferShouldDokuV168(debt,v,amount){
  const text=[debt&&debt.kategorie,debt&&debt.glaeubiger,v&&v.zweck].filter(Boolean).join(' ');
  return !!(debt||v.doku||Number(amount)>=500||/miete|pflege|gerichtskosten?|gericht|schuld/i.test(text));
}
function srPayClose(){const o=document.getElementById('srPayOverlay');if(o&&o.remove)o.remove();if(SRM.transfer)srmTransferClosed();}
window.__srPayClose=srPayClose;
/* Banking-Modul (2026-07-26): QR-/EPC-/pain.001-Bausteine wiederverwenden statt duplizieren.
   Die Funktionen sind IIFE-lokal - dieselbe Kapselungsfalle wie bei escHtml/providerLabelSafe,
   deshalb hier der ausdrueckliche Export. */
window.__bankSepaKit={qrSvg:function(txt,px){return srQrSvg(txt,px)},epc:function(o){return srEpcPayload(o)},painXml:function(v,amt){return srSepaXml(v,amt)}};
async function srAutoDokuTransferV168(v,d,action){
  const amt=num(v.amt);
  if(!d||!(amt>0)||typeof window.createAutoDokuEntry!=='function')return;
  await window.createAutoDokuEntry({sourceModule:'transfer',sourceId:String(v.sourceId||d.id||''),action:action,
    payload:{caseId:window.__activeServerCaseId||'',date:v.date||todayIso(),amount:amt,recipient:v.cdtrNm||d.glaeubiger||'',
      purpose:v.zweck||'',category:d.kategorie||'Schuld',actor:d.glaeubiger||v.cdtrNm||''}});
}
window.__srPayWizard=function(debtId){
  const d=find(debtId);if(!d){if(window.toast)toast('Schuld nicht gefunden.');return;}
  srPayClose();
  const bv=d.bankverbindung||{},banks=(state.caseData&&state.caseData.banks)||[],db=banks[0]||{};
  const rest=restschuld(d),rate=num(d.ratenhoehe),defAmt=(rate>0?rate:rest);
  const defZweck=[d.verwendungszweck||'',d.aktenzeichen?('Az '+d.aktenzeichen):''].filter(Boolean).join(' · ')||('Rate '+(d.glaeubiger||''));
  const today=todayIso();
  const intervallMap=SR_PAYMENT_INTERVALS.reduce((map,o)=>{map[o.debt]=o.bank;return map;},{});
  const defIntervall=(d.status==='ratenzahlung'&&rate>0)?(intervallMap[d.ratenintervall]||''):'';
  const defIntervallTag=Math.min(28,Math.max(1,parseInt(today.slice(8,10),10)||1));
  const defIntervallEnde=defIntervall?(srPayoffIso(d)||''):'';
  const intervallOptionen=[{bank:'',label:'Kein Intervall (einmalig)'}].concat(SR_PAYMENT_INTERVALS)
    .map(o=>'<option value="'+o.bank+'"'+(defIntervall===o.bank?' selected':'')+'>'+o.label+'</option>').join('');
  const ov=document.createElement('div');ov.id='srPayOverlay';
  ov.style.cssText='position:fixed;inset:0;z-index:1000000;background:rgba(20,30,45,.55);display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML='<div class="sr-paywiz" style="background:#fff;border-radius:12px;max-width:760px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 18px 60px rgba(0,0,0,.35)">'
    +'<div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px 8px"><h3 style="margin:0;color:#1f4e78">Überweisungsgenerator</h3><button onclick="window.__srPayClose()" style="border:none;background:none;font-size:22px;cursor:pointer;color:#888">×</button></div>'
    +'<div style="padding:0 20px 16px">'
    +'<p style="color:#5a6b7b;font-size:12px;margin:0 0 12px">Daten prüfen/bearbeiten, dann SEPA-Datei (pain.001) oder QR-Code für Banking-Apps erzeugen. „Überweisung bestätigen" speichert die Zahlung in der Schuld (und optional in der Handkasse).</p>'
    +'<input type="hidden" id="srPayDebtId" value="'+att(debtId)+'">'
    +'<input type="hidden" id="srPaySourceId" value="'+att('transfer-'+debtId+'-'+Date.now().toString(36))+'">'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 14px">'
    +'<div style="grid-column:1/-1;font-weight:700;color:#8a1f1f;font-size:12.5px;border-top:1px solid #eee;padding-top:8px">Empfänger (Gläubiger)</div>'
    +'<label class="srpf">Empfänger / Kontoinhaber<input id="srPayCdtrNm" value="'+att(bv.kontoinhaber||d.glaeubiger||'')+'"></label>'
    +'<label class="srpf">IBAN<input id="srPayCdtrIban" value="'+att(bv.iban||'')+'" placeholder="DE.."></label>'
    +'<label class="srpf">BIC (optional)<input id="srPayCdtrBic" value="'+att(bv.bic||'')+'"></label>'
    +'<label class="srpf">Betrag (€)<input id="srPayAmt" type="number" step="0.01" min="0.01" value="'+att(defAmt>0?defAmt.toFixed(2):'')+'"></label>'
    +'<label class="srpf" style="grid-column:1/-1">Verwendungszweck<input id="srPayZweck" maxlength="140" value="'+att(defZweck)+'"></label>'
    +'<label class="srpf"><span id="srPayDateText">'+(defIntervall?'Intervall-Beginn':'Ausführungsdatum')+'</span><input id="srPayDate" type="date" value="'+att(today)+'"></label>'
    +'<label class="srpf">Intervall<select id="srPayIntervall" onchange="window.__srPayIntervalChange()">'+intervallOptionen+'</select></label>'
    +'<div class="sr-pay-interval" id="srPayIntervalFields"'+(defIntervall?'':' hidden')+'>'
    +'<label class="srpf" id="srPayIntervalTagLabel"'+(['taeglich','woechentlich','vierzehntaegig'].includes(defIntervall)?' hidden':'')+'>Ausführungstag im Monat (1–28)<input id="srPayIntervallTag" type="number" min="1" max="28" value="'+att(String(defIntervallTag))+'"></label>'
    +'<label class="srpf">Ende (optional)<input id="srPayIntervallEnde" type="date" value="'+att(defIntervallEnde)+'"></label>'
    +'</div>'
    +'<div style="grid-column:1/-1;font-weight:700;color:#1f4e78;font-size:12.5px;border-top:1px solid #eee;padding-top:8px;margin-top:4px">Auftraggeber (betreute Person)</div>'
    +'<label class="srpf">Kontoinhaber<input id="srPayDbtrNm" value="'+att(db.accountHolder||(typeof fullName==='function'?fullName():'')||'')+'"></label>'
    +'<label class="srpf">IBAN<input id="srPayDbtrIban" value="'+att(db.iban||'')+'" placeholder="DE.."></label>'
    +'<label class="srpf">BIC (optional)<input id="srPayDbtrBic" value="'+att(db.bic||'')+'"></label>'
    +'<label class="srpf" style="grid-column:1/-1;flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="srPayHk" style="width:auto"> Betrag zusätzlich als Barausgabe in die Handkasse buchen (nur wenn bar aus der Handkasse gezahlt)</label>'
    +'<label class="srpf" style="grid-column:1/-1;flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="srPayDoku" style="width:auto"> Dokumentation zusätzlich erzwingen <span style="font-weight:400;color:#6f7f8d">(bei Schuld, Miete, Pflege, Gerichtskosten oder ab 500 € automatisch)</span></label>'
    +'</div>'
    +'<div id="srPayQrBox" style="text-align:center;margin:12px 0 0"></div>'
    +'<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px;border-top:1px solid #eee;padding-top:12px">'
    +'<button type="button" class="btn light" onclick="window.__srPaySepa()">SEPA-Datei (pain.001)</button>'
    +'<button type="button" class="btn light" onclick="window.__srPayShowQr()">QR-Code anzeigen</button>'
    +(window.__bankOrderFromSrDialog?'<button type="button" class="btn light" onclick="window.__bankOrderFromSrDialog()">In Banking übernehmen</button>':'')
    +'<button type="button" class="btn" onclick="window.__srConfirmTransfer()">Überweisung bestätigen</button>'
    +'</div></div></div>';
  document.body.appendChild(ov);
  window.__srPayIntervalChange();
  ov.addEventListener('mousedown',e=>{if(e.target===ov)srPayClose();});
};
window.__srPayShowQr=async function(){
  const v=srPayVals();
  if(!v.cdtrIban){if(window.toast)toast('Bitte die IBAN des Empfängers eingeben.');return;}
  const amt=num(v.amt);if(!(amt>0)){if(window.toast)toast('Bitte einen gültigen Betrag eingeben.');return;}
  const payload=srEpcPayload({bic:v.cdtrBic,name:v.cdtrNm,iban:v.cdtrIban,amount:amt,remittance:v.zweck});
  const box=document.getElementById('srPayQrBox');
  if(box)box.innerHTML='<div style="display:inline-block;padding:10px;border:1px solid #e3e8ee;border-radius:10px;background:#fff">'+srQrSvg(payload,210)+'<div style="font-size:10.5px;color:#8a97a3;margin-top:6px">Mit der Banking-App scannen (Giro-Code / EPC)</div></div>';
  await srAutoDokuTransferV168(v,find(v.debtId),'created');
};
window.__srPaySepa=async function(){
  const v=srPayVals();
  if(!v.cdtrIban||!v.dbtrIban){if(window.toast)toast('Empfänger- und Auftraggeber-IBAN werden für die SEPA-Datei benötigt.');return;}
  const amt=num(v.amt);if(!(amt>0)){if(window.toast)toast('Bitte einen gültigen Betrag eingeben.');return;}
  const xml=srSepaXml(v,amt),blob=new Blob([xml],{type:'application/xml'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='SEPA-Ueberweisung_'+(String(v.cdtrNm||'Empfaenger').replace(/[^a-zA-Z0-9-]+/g,'_'))+'.xml';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  await srAutoDokuTransferV168(v,find(v.debtId),'created');
  if(window.toast)toast('SEPA-Datei (pain.001) erstellt.');
};
window.__srConfirmTransfer=async function(){
  const v=srPayVals(),d=find(v.debtId);if(!d){if(window.toast)toast('Schuld nicht gefunden.');return;}
  const amt=num(v.amt);if(!(amt>0)){if(window.toast)toast('Bitte einen gültigen Betrag eingeben.');return;}
  if(!confirm('Überweisung über '+euro(amt)+' an '+(v.cdtrNm||v.cdtrIban)+' als geleistete Zahlung erfassen?'))return;
  d.bankverbindung=d.bankverbindung||{};d.bankverbindung.kontoinhaber=v.cdtrNm;d.bankverbindung.iban=v.cdtrIban;d.bankverbindung.bic=v.cdtrBic;
  d.payments=Array.isArray(d.payments)?d.payments:[];
  const payment={id:pid(),datum:v.date||todayIso(),betrag:amt,hinweis:'Überweisung'+(v.cdtrNm?(' an '+v.cdtrNm):'')+(v.zweck?(' · '+v.zweck):''),ausHandkasse:v.hk};
  d.payments.push(payment);
  try{const banks=state.caseData.banks=Array.isArray(state.caseData.banks)?state.caseData.banks:[];if(v.dbtrIban){if(!banks[0])banks[0]={};if(!banks[0].iban)banks[0].iban=v.dbtrIban;if(!banks[0].bic&&v.dbtrBic)banks[0].bic=v.dbtrBic;if(!banks[0].accountHolder&&v.dbtrNm)banks[0].accountHolder=v.dbtrNm;}}catch(_e){}
  if(srTransferShouldDokuV168(d,v,amt)&&typeof window.createAutoDokuEntry==='function'){
    await srAutoDokuTransferV168(v,d,'confirmed');
  }
  if(v.hk&&typeof window.createAutoDokuEntry==='function'){
    await window.createAutoDokuEntry({sourceModule:'cash',sourceId:payment.id,action:'booked',
      payload:{caseId:window.__activeServerCaseId||'',date:payment.datum,type:'ausgabe',amount:amt,
        recipient:v.cdtrNm||d.glaeubiger||'',purpose:v.zweck||'',category:d.kategorie||'Schuld'}});
  }
  srPersist();srPayClose();render();
  if(window.toast)toast('Überweisung erfasst'+(v.hk?' und in die Handkasse gebucht.':'.'));
};

// ---- Aktionen ----
window.__srAdd=function(initial){
  if(srScope!=='self'){toastMsg('Zum Anlegen bitte oben „Aktueller Fall" wählen.');return;}
  const base={id:nid(),erfasstAm:todayIso(),forderungsbeginn:'',glaeubiger:'',kategorie:'',aktenzeichen:'',hauptforderung:'',mahnkosten:'',bearbeitungskosten:'',prozesskosten:'',ratenhoehe:'',ratenintervall:'monatlich',status:'offen',dauerauftrag:false,bankverbindung:{},verwendungszweck:'',notizen:'',payments:[],basisGezahlt:'',erledigtAm:'',pausiertSeit:''};
  const d=Object.assign(base,initial&&typeof initial==='object'?initial:{});
  d.bankverbindung=Object.assign({},base.bankverbindung,initial&&initial.bankverbindung||{});
  srData().unshift(d);srEditing=d.id;srPersist();render();
  return d;
};
window.__srField=function(id,key,val){
  const d=find(id);if(!d)return;
  d[key]=(key==='dauerauftrag')?!!val:val;
  if(key==='status'){
    if(val==='erledigt'){if(!d.erledigtAm)d.erledigtAm=todayIso();d.pausiertSeit='';}
    else{d.erledigtAm='';}
    if(val==='pausiert'){if(!d.pausiertSeit)d.pausiertSeit=todayIso();}
    else if(val!=='erledigt'){d.pausiertSeit='';}
  }
  srPersist();
  if(RECOMPUTE.has(key))render();
};
window.__srBank=function(id,key,val){const d=find(id);if(!d)return;d.bankverbindung=d.bankverbindung||{};d.bankverbindung[key]=val;srPersist();};
window.__srEdit=function(id){srEditing=(srEditing===id)?null:id;render();};
window.__srDelete=function(id){if(!confirm('Diese Schuld wirklich löschen? Erfasste Zahlungen gehen dabei verloren.'))return;const l=srData();const i=l.findIndex(x=>x.id===id);if(i>=0)l.splice(i,1);if(srEditing===id)srEditing=null;try{if(typeof window.__frRemoveLinked==='function')window.__frRemoveLinked('schuld:'+id);}catch(_e){}srPersist();render();};
window.__srToggleDone=function(id){
  const d=find(id);if(!d)return;
  if(d.status==='erledigt'){d.status=(num(d.ratenhoehe)>0)?'ratenzahlung':'offen';d.erledigtAm='';}
  else{if(!confirm('Diese Schuld als vorzeitig / vollständig erledigt markieren?'))return;d.status='erledigt';d.erledigtAm=todayIso();d.pausiertSeit='';}
  srPersist();render();
};
window.__srTogglePause=function(id){
  const d=find(id);if(!d)return;
  if(d.status==='erledigt')return;
  if(d.status==='pausiert'){d.status='ratenzahlung';d.pausiertSeit='';}
  else{d.status='pausiert';d.pausiertSeit=todayIso();}
  srPersist();render();
};
window.__srAddPayment=function(id){
  const d=find(id);if(!d)return;
  d.payments=Array.isArray(d.payments)?d.payments:[];
  d.payments.push({id:pid(),datum:todayIso(),betrag:'',hinweis:''});
  srEditing=id;srPersist();render();
};
/* Kopflose Anlage fuer den Schnelldialog der Falluebersicht (Nutzerwunsch 2026-07-26), Muster
   __vaQuickCreate/__hkQuickCreate: KEIN blindes render() - render() schreibt #modalBody, dort liegt
   in diesem Moment die Falluebersicht. Nachzug nur, wenn die Schuldenregulierung wirklich offen ist
   (.sr-view). Auch ohne die srScope-Sperre von __srAdd, weil der Zielfall im Dialog gewaehlt wird.
   Die Feldnamen werden NICHT nachgebaut: die Forderung entsteht ueber den vorhandenen Normalisierer
   __srImportDebt (SR_IMPORT_KEYS + Bankverbindung + Status-/Intervallpruefung + srPersist). */
window.__srQuickCreate=function(initial){
  const id=window.__srImportDebt(initial&&typeof initial==='object'?initial:{});
  const b=document.getElementById('modalBody');
  if(b&&b.querySelector('.sr-view'))render();
  return find(id)||null;
};
/* Zahlung kopflos erfassen - genau der Datensatz, den die Zahlungszeile des Moduls erzeugt
   (id/datum/betrag/hinweis/ausHandkasse), und derselbe Speicherweg srPersist(): Spiegel nach
   assets/livelihood/handkasse + Fristenabgleich. Kein eigener Doku-Weg. */
window.__srQuickPayment=function(debtId,initial){
  const d=find(debtId);if(!d)return false;
  const src=initial&&typeof initial==='object'?initial:{};
  const p={id:pid(),datum:String(src.datum||todayIso()),betrag:String(src.betrag==null?'':src.betrag),
    hinweis:String(src.hinweis||''),ausHandkasse:!!src.ausHandkasse};
  d.payments=Array.isArray(d.payments)?d.payments:[];
  d.payments.push(p);
  srPersist();
  const b=document.getElementById('modalBody');
  if(b&&b.querySelector('.sr-view'))render();
  return p;
};
window.__srPayField=function(debtId,payId,key,val){const d=find(debtId);if(!d)return;const p=(d.payments||[]).find(x=>x.id===payId);if(!p)return;p[key]=val;srPersist();if(key==='betrag')render();};
window.__srPayDelete=function(debtId,payId){const d=find(debtId);if(!d)return;const i=(d.payments||[]).findIndex(x=>x.id===payId);if(i>=0)d.payments.splice(i,1);srPersist();render();};
window.__srScope=function(v){srScope=v||'self';srEditing=null;render();};
window.__srFilter=function(v){srFilter=v||'alle';render();};
window.__srOpenCase=async function(id){
  if(!id)return;
  try{
    if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){await window.__onlineCaseSync.open(id);await new Promise(r=>setTimeout(r,150));}
    srScope='self';window.openSchuldenModal();
  }catch(_e){toastMsg('Der Fall konnte nicht geöffnet werden.');}
};

// ---- KI: Gläubigerschreiben auswerten (OCR ganzes Dokument -> strukturierte Extraktion) ----
function cleanNum(v){if(v==null)return '';let s=String(v).replace(/[^0-9.,-]/g,'');if(!s)return '';if(s.indexOf(',')>-1&&s.indexOf('.')>-1){s=s.replace(/\./g,'').replace(',','.');}else if(s.indexOf(',')>-1){s=s.replace(',','.');}const n=parseFloat(s);return isFinite(n)?n:''}
function mapRhythmus(s){s=String(s||'').toLowerCase();if(s.includes('täglich')||s.includes('taeglich')||s.includes('daily'))return 'täglich';if(s.includes('wöch')||s.includes('woch')||s.includes('week'))return 'wöchentlich';if(s.includes('14')||s.includes('zwei'))return '14-tägig';if(s.includes('quart')||s.includes('viertel'))return 'vierteljährlich';if(s.includes('halb'))return 'halbjährlich';if(s.includes('jähr')||s.includes('jahr')||s.includes('annual'))return 'jährlich';return 'monatlich'}
function toIsoLoose(v){if(!v)return '';const s=String(v).trim();let m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);if(m)return `${m[1]}-${String(m[2]).padStart(2,'0')}-${String(m[3]).padStart(2,'0')}`;m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);if(m)return `${m[3]}-${String(m[2]).padStart(2,'0')}-${String(m[1]).padStart(2,'0')}`;return ''}
function srNotes(o){const parts=[];if(o.zinsen&&cleanNum(o.zinsen)!=='')parts.push('Zinsen lt. Schreiben: '+o.zinsen);if(o.gesamtsumme&&cleanNum(o.gesamtsumme)!=='')parts.push('Gesamtsumme lt. Schreiben: '+o.gesamtsumme);if(o.zahlungsziel)parts.push('Zahlungsziel: '+o.zahlungsziel);if(o.notizen)parts.push(String(o.notizen));return parts.join(' · ')}
function srSchema(){
  const S={type:'string'};
  return {type:'object',additionalProperties:false,
    required:['glaeubiger','aktenzeichen','hauptforderung','zinsen','kosten','gesamtsumme','waehrung','zahlungsziel','verwendungszweck','bankverbindung','ratenvereinbarung','bereitsGezahlt','notizen'],
    properties:{
      glaeubiger:S,aktenzeichen:S,hauptforderung:S,zinsen:S,kosten:S,gesamtsumme:S,waehrung:S,zahlungsziel:S,verwendungszweck:S,notizen:S,
      bankverbindung:{type:'object',additionalProperties:false,required:['iban','bic','kontoinhaber','bank'],properties:{iban:S,bic:S,kontoinhaber:S,bank:S}},
      ratenvereinbarung:{type:'array',items:{type:'object',additionalProperties:false,required:['betrag','rhythmus','faelligAb','anzahl'],properties:{betrag:S,rhythmus:S,faelligAb:S,anzahl:S}}},
      bereitsGezahlt:{type:'array',items:{type:'object',additionalProperties:false,required:['datum','betrag','hinweis'],properties:{datum:S,betrag:S,hinweis:S}}}
    }};
}
function srPrompt(text){
  return window.__aiTpl('sr.system') + `${String(text||'').slice(0,12000)}`;
}
function srExtractDebt(o){
  o=o||{};
  const bv=o.bankverbindung||{};
  const rate=(Array.isArray(o.ratenvereinbarung)&&o.ratenvereinbarung[0])||{};
  const d={
    id:nid(),erfasstAm:todayIso(),forderungsbeginn:'',
    glaeubiger:String(o.glaeubiger||''),aktenzeichen:String(o.aktenzeichen||''),
    hauptforderung:cleanNum(o.hauptforderung),mahnkosten:'',bearbeitungskosten:cleanNum(o.kosten),prozesskosten:'',
    ratenhoehe:cleanNum(rate.betrag),ratenintervall:mapRhythmus(rate.rhythmus),
    status:(cleanNum(rate.betrag)!==''&&cleanNum(rate.betrag)>0)?'ratenzahlung':'offen',
    dauerauftrag:false,
    bankverbindung:{kontoinhaber:String(bv.kontoinhaber||''),iban:String(bv.iban||''),bic:String(bv.bic||''),bank:String(bv.bank||'')},
    verwendungszweck:String(o.verwendungszweck||''),
    notizen:srNotes(o),payments:[],basisGezahlt:'',erledigtAm:'',pausiertSeit:''
  };
  if(Array.isArray(o.bereitsGezahlt))o.bereitsGezahlt.forEach(p=>{const b=cleanNum(p&&p.betrag);if(b!==''&&b>0)d.payments.push({id:pid(),datum:toIsoLoose(p.datum),betrag:b,hinweis:String((p&&p.hinweis)||'')});});
  return d;
}
function srApplyExtract(o){
  const d=srExtractDebt(o);
  srData().unshift(d);srEditing=d.id;srPersist();
  if(srScope!=='self')srScope='self';
  render();
  toastMsg('Gläubigerschreiben ausgewertet – bitte die erkannten Angaben prüfen.');
}
async function srAnalyzeFile(file){
  if(srmMobile()&&srmOwned())return srmAnalyze(file);
  const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
  if(!c||typeof aiProviderKeyConfigured!=='function'||!aiProviderKeyConfigured(c.provider)){toastMsg('Bitte zuerst die KI-Direktverbindung einrichten (Einstellungen → KI-Direktverbindung).');return;}
  toastMsg('Dokument wird gelesen und ausgewertet …');
  try{
    let text='';
    try{if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();if(window.accLocalOcrTextV1575){const r=await window.accLocalOcrTextV1575(file);text=String((r&&r.text)||'');}}catch(e){console.error(e);}
    if(!text.trim()){toastMsg('Aus diesem Dokument konnte kein Text erkannt werden.');return;}
    window.__aiModuleKey='schuldenregulierung';
    const supp=(typeof aiModuleOriginalsV45==='function')?await aiModuleOriginalsV45('schuldenregulierung',file):[];
    let out=await providerCall(srPrompt(text),srSchema(),c,[],'extract',supp);
    if(typeof out==='string'){try{out=JSON.parse(out)}catch(_e){out=null}}
    if(!out||typeof out!=='object'){toastMsg('Die KI-Antwort konnte nicht gelesen werden.');return;}
    srApplyExtract(out);
  }catch(e){console.error(e);toastMsg('KI-Analyse fehlgeschlagen: '+((e&&e.message)||e));}
}
window.__srUploadDoc=function(inp){const f=inp&&inp.files&&inp.files[0];if(inp)inp.value='';if(f)srAnalyzeFile(f);};

// ---- Sidebar-Eintrag (Gruppe „Fallakte") ----
// Mobile debt workspace. Financial calculations, mirrors and linked deadlines use the original core.
const SRM={root:null,screen:'list',tab:'debts',query:'',search:false,status:'all',creditor:'all',payment:'all',route:'all',year:'all',caseFilter:'all',sort:'rest',limit:60,caseId:'',id:'',payId:'',form:null,guard:null,busy:false,context:null,baseline:'',draft:null,transfer:false};
const srmUI=()=>window.__mobileUI;
const srmN=(tag,cls,text)=>srmUI().node(tag,cls,text);
const srmB=(label,onClick,extra={})=>srmUI().button({label,onClick,...extra});
function srmMobile(){return !!srmUI()&&document.documentElement.classList.contains('mobile-online-active')}
function srmCase(){return String(window.__offenerFallId?.()||window.__activeServerCaseId||'')}
function srmOwned(){return !!SRM.root?.isConnected&&document.querySelector('#modal:not(.hidden) #modalBody')?.contains(SRM.root)}
function srmCanWrite(){return caseOpen()&&!window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'))}
function srmCanPay(){return srmCanWrite()&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'initiatePayments'))}
function srmName(){try{return fullName()||'Kein Fall geöffnet'}catch(_e){return 'Schuldenregulierung'}}
function srmReset(){SRM.guard?.release();SRM.guard=null;SRM.form=null;SRM.transfer=false;SRM.baseline='';SRM.context=null;SRM.draft=null}
function srmMount(options){const view=srmUI().createView(options);srmUI().mount('debts',view,'sr-view sr-mobile-view');window.__finUnmountFooterLinks?.();SRM.root=view.root;view.root.dataset.debtScreen=SRM.screen;view.root.addEventListener('click',e=>{if(SRM.busy){e.preventDefault();e.stopImmediatePropagation()}},true);return view}
function srmAll(){return srScope==='all'?srAllDebts():srData().map(d=>({caseId:srmCase(),caseLabel:srmName(),d}))}
function srmItem(caseId,id){return srmAll().find(x=>String(x.caseId)===String(caseId)&&x.d.id===id)||((String(caseId)===srmCase()&&find(id))?{caseId:srmCase(),caseLabel:srmName(),d:find(id)}:null)}
function srmEditable(item){return !!item&&String(item.caseId)===srmCase()&&srmCanWrite()&&srScope!=='all'}
function srmRows({search=true}={}){const q=search?SRM.query.toLocaleLowerCase('de').trim():'';return srmAll().filter(x=>passFilter(x.d)&&(SRM.caseFilter==='all'||String(x.caseId)===SRM.caseFilter)&&(SRM.status==='all'||x.d.status===SRM.status)&&(SRM.creditor==='all'||x.d.glaeubiger===SRM.creditor)&&(SRM.payment==='all'||(SRM.payment==='rate'?x.d.status==='ratenzahlung'&&num(x.d.ratenhoehe)>0:SRM.payment==='paid'?gezahlt(x.d)>0:gezahlt(x.d)<=0))&&(!q||[x.caseLabel,x.d.glaeubiger,x.d.aktenzeichen,x.d.kategorie,x.d.verwendungszweck,x.d.notizen,statusLabel(x.d.status),...(x.d.payments||[]).map(p=>p.hinweis)].some(v=>String(v||'').toLocaleLowerCase('de').includes(q)))).sort((a,b)=>SRM.sort==='creditor'?String(a.d.glaeubiger||'').localeCompare(String(b.d.glaeubiger||''),'de'):SRM.sort==='date'?String(b.d.erfasstAm||'').localeCompare(String(a.d.erfasstAm||'')):restschuld(b.d)-restschuld(a.d))}
function srmPayments(){const q=SRM.query.toLocaleLowerCase('de').trim();return srmRows({search:false}).flatMap(item=>(item.d.payments||[]).map(p=>({...item,p}))).filter(x=>(!q||[x.caseLabel,x.d.glaeubiger,x.d.aktenzeichen,x.d.verwendungszweck,x.p.hinweis,x.p.datum,x.p.betrag].some(v=>String(v||'').toLocaleLowerCase('de').includes(q)))&&(SRM.route==='all'||(SRM.route==='cash')===!!x.p.ausHandkasse)&&(SRM.year==='all'||String(x.p.datum||'').slice(0,4)===SRM.year)).sort((a,b)=>String(b.p.datum||'').localeCompare(String(a.p.datum||'')))}
function srmRender(){if(SRM.form)return;if(SRM.screen==='detail'&&srmItem(SRM.caseId,SRM.id))return srmDetail(SRM.caseId,SRM.id);if(SRM.screen==='payment-detail'&&srmItem(SRM.caseId,SRM.id)?.d.payments?.some(p=>p.id===SRM.payId))return srmPaymentDetail(SRM.caseId,SRM.id,SRM.payId);if(SRM.screen==='warnings')return srmWarnings();SRM.screen='list';const body=srmN('div','srm-list');
 srmMount({title:'Schuldenregulierung',subtitle:srScope==='all'?'Alle geladenen Fälle · schreibgeschützt':srmName(),body,actions:[{label:'Schulden durchsuchen',icon:'search',iconOnly:true,onClick:()=>{SRM.search=!SRM.search;srmRender();if(SRM.search)SRM.root.querySelector('[type=search]')?.focus()}},{label:'Schulden filtern',icon:'filter',iconOnly:true,onClick:srmFilter},{label:'Weitere Schuldenaktionen',icon:'more',iconOnly:true,onClick:srmMenu}],footer:srScope==='self'&&srmCanWrite()?[{label:SRM.tab==='payments'?'Zahlung erfassen':'Forderung hinzufügen',icon:'plus',primary:true,onClick:()=>SRM.tab==='payments'?srmChooseDebt():srmForm('')}]:[]});
 if(!caseOpen()&&srScope==='self')body.append(srmN('p','srm-notice','Bitte zuerst einen Fall öffnen.'));else if(!srmCanWrite()&&srScope==='self')body.append(srmN('p','srm-notice','Schreibgeschützte Ansicht.'));
 const tabs=srmN('nav','srm-segments');for(const [v,label] of [['debts','Forderungen'],['payments','Zahlungen']]){const b=srmB(label,()=>{SRM.tab=v;SRM.limit=60;srmRender()});b.setAttribute('aria-pressed',String(v===SRM.tab));tabs.append(b)}body.append(tabs);
 if(SRM.search||SRM.query){const wrap=srmN('div','srm-search'),input=srmN('input');input.type='search';input.value=SRM.query;input.placeholder='Gläubiger, Aktenzeichen, Zweck …';input.setAttribute('aria-label','Forderungen und Zahlungen durchsuchen');input.oninput=()=>{SRM.query=input.value;SRM.limit=60;fill()};wrap.append(input,srmB('Suche löschen',()=>{SRM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
 const summary=srmN('div','srm-summary'),warning=srmN('div'),count=srmN('p','srm-count'),list=srmN('div','srm-rows');body.append(summary,warning,count,list);
 function fill(){const payments=srmPayments(),items=SRM.tab==='payments'?[...new Map(payments.map(x=>[String(x.caseId)+'|'+x.d.id,x])).values()]:srmRows();summary.replaceChildren();let rest=0,claim=0,paid=0,rate=0;items.forEach(({d})=>{rest+=restschuld(d);claim+=forderungshoehe(d);paid+=gezahlt(d);if(d.status==='ratenzahlung')rate+=monthlyRate(d)});summary.append(srmN('small','',SRM.tab==='payments'?'Zahlungen · Auswahl':'Restschuld · gefilterte Forderungen'),srmN('strong','',euro(SRM.tab==='payments'?payments.reduce((sum,x)=>sum+num(x.p.betrag),0):rest)));const totals=srmN('div','srm-totals');for(const [label,v] of [['Forderungen',claim],['Gezahlt',paid],['Laufende Raten / Monat',rate]]){const item=srmN('div');item.append(srmN('small','',label),srmN('b','',euro(v)));totals.append(item)}summary.append(totals);warning.replaceChildren();const warnings=srCollectWarnings();if(warnings.length)warning.append(srmB(warnings.length+' '+(warnings.length===1?'Hinweis':'Hinweise')+' prüfen',srmWarnings));list.replaceChildren();const visible=SRM.tab==='payments'?payments:items;count.textContent=visible.length+' '+(SRM.tab==='payments'?'Einzelzahlungen':'Forderungen')+' in Auswahl';if(!visible.length)list.append(srmN('p','srm-empty','Keine Einträge in dieser Auswahl.'));for(const item of visible.slice(0,SRM.limit)){const {d,p}=item,row=srmN('button','srm-row');row.type='button';row.dataset.debtId=d.id;row.dataset.debtCase=String(item.caseId);if(p)row.dataset.paymentId=p.id;row.onclick=()=>p?srmPaymentDetail(item.caseId,d.id,p.id):srmDetail(item.caseId,d.id);const top=srmN('div','srm-row-top');top.append(srmN('strong','',d.glaeubiger||'Gläubiger offen'),srmN('strong','srm-amount',euro(p?num(p.betrag):restschuld(d))));row.append(top,srmN('small','',p?[deDate(p.datum),p.ausHandkasse?'Aus Handkasse':'Ohne Handkasse'].filter(Boolean).join(' · '):statusLabel(d.status)),srmN('p','',p?p.hinweis||'Zahlung':d.verwendungszweck||d.aktenzeichen||'Keine weiteren Angaben'),srmN('small','srm-row-foot',srScope==='all'?item.caseLabel:p?(d.aktenzeichen||''):[d.aktenzeichen,num(d.ratenhoehe)>0?euro(num(d.ratenhoehe))+' '+(d.ratenintervall||'monatlich'):'Keine Rate'].filter(Boolean).join(' · ')));list.append(row)}if(visible.length>SRM.limit)list.append(srmB('Weitere '+Math.min(60,visible.length-SRM.limit)+' anzeigen',()=>{SRM.limit+=60;fill()}))}fill();
}
function srmFilter(){const body=srmN('div','srm-filter'),all=window.__onlineCaseCache?.size>1?srAllDebts():srmAll(),draft={scope:srScope,history:srFilter,status:SRM.status,creditor:SRM.creditor,payment:SRM.payment,caseFilter:SRM.caseFilter,route:SRM.route,year:SRM.year,sort:SRM.sort},creditors=[...new Set(all.map(x=>x.d.glaeubiger).filter(Boolean))].sort().map(v=>[v,v]),cases=[...new Map(all.map(x=>[String(x.caseId),x.caseLabel]))],years=[...new Set(all.flatMap(x=>(x.d.payments||[]).map(p=>String(p.datum||'').slice(0,4))).filter(Boolean))].sort().reverse().map(v=>[v,v]);const draw=()=>{body.replaceChildren();const fields=[['history','Bestand',[['alle','Alle Schulden'],['aktuell','Aktuelle Schulden'],['historisch','Historische Schulden']]],['status','Stadium',[['all','Alle Stadien'],...SR_STATUS]],['creditor','Gläubiger',[['all','Alle Gläubiger'],...creditors]],['payment','Zahlungsstand',[['all','Alle Forderungen'],['rate','Laufende Rate'],['paid','Bereits Zahlungen'],['unpaid','Noch keine Zahlung']]],['sort','Sortierung',[['rest','Höchste Restschuld zuerst'],['creditor','Gläubiger A–Z'],['date','Neu erfasst zuerst']]]];if(window.__onlineCaseCache?.size>1)fields.unshift(['scope','Ansicht',[['self','Aktueller Fall'],['all','Alle geladenen Fälle']]]);if(draft.scope==='all')fields.splice(1,0,['caseFilter','Fall',[['all','Alle geladenen Fälle'],...cases]]);if(SRM.tab==='payments')fields.push(['route','Zahlungsweg',[['all','Alle Zahlungen'],['cash','Aus Handkasse'],['other','Ohne Handkasse']]],['year','Zahlungsjahr',[['all','Alle Jahre'],...years]]);for(const [key,label,opts] of fields)srmUI().field(body,label,opts,draft[key],v=>{draft[key]=v;if(key==='scope')draw()})};draw();srmUI().openFilter({title:SRM.tab==='payments'?'Zahlungen filtern':'Forderungen filtern',content:body,onReset:()=>{Object.assign(draft,{scope:'self',history:'alle',status:'all',creditor:'all',payment:'all',caseFilter:'all',route:'all',year:'all',sort:'rest'});draw()},onApply:()=>{srScope=draft.scope;srFilter=draft.history;for(const k of ['status','creditor','payment','caseFilter','route','year','sort'])SRM[k]=draft[k];SRM.screen='list';SRM.limit=60;srmRender()}})}
function srmDebtFields(d){return [['Gläubiger',d.glaeubiger],['Schuldenart / Kategorie',d.kategorie],['Aktenzeichen',d.aktenzeichen],['Forderungsbeginn',deDate(d.forderungsbeginn)],['Erfasst am',deDate(d.erfasstAm)],['Hauptforderung',euro(num(d.hauptforderung))],['Mahnkosten',euro(num(d.mahnkosten))],['Bearbeitungskosten',euro(num(d.bearbeitungskosten))],['Prozesskosten',euro(num(d.prozesskosten))],['Forderung gesamt',euro(forderungshoehe(d))],['Basis bereits gezahlt',euro(num(d.basisGezahlt))],['Gezahlt einschließlich Einzelzahlungen',euro(gezahlt(d))],['Restschuld',euro(restschuld(d))],['Rate',euro(num(d.ratenhoehe))],['Intervall',d.ratenintervall],['Stadium',statusLabel(d.status)],['Voraussichtlicher Abbau',srPayoffDate(d)],['Dauerauftrag eingerichtet',d.dauerauftrag?'Ja':'Nein'],['Ratenende als Frist',d.fristLinked?'Verknüpft':'Nicht verknüpft'],['Erledigt am',deDate(d.erledigtAm)],['Pausiert seit',deDate(d.pausiertSeit)],['Verwendungszweck',d.verwendungszweck],['Notizen',d.notizen]]}
function srmDetail(caseId,id){const item=srmItem(caseId,id);if(!item){SRM.screen='list';return srmRender()}const {d}=item;Object.assign(SRM,{screen:'detail',caseId:String(caseId),id,payId:''});const body=srmN('div','srm-detail');body.append(srmUI().section('Forderung',srmDebtFields(d)));const bank=d.bankverbindung||{};body.append(srmUI().section('Bankverbindung',[['Kontoinhaber',bank.kontoinhaber],['IBAN',bank.iban],['BIC',bank.bic],['Bank',bank.bank]]));for(const w of srWarnings(d))body.append(srmN('p','srm-notice',w.msg));const payments=srmN('section','srm-payment-links');payments.append(srmN('h3','','Geleistete Einzelzahlungen'));for(const p of d.payments||[])payments.append(srmB([deDate(p.datum),euro(num(p.betrag)),p.ausHandkasse?'Handkasse':p.hinweis].filter(Boolean).join(' · '),()=>srmPaymentDetail(caseId,id,p.id)));if(!(d.payments||[]).length)payments.append(srmN('p','','Noch keine Einzelzahlungen.'));body.append(payments);if(!srmEditable(item)&&srScope==='all')body.prepend(srmN('p','srm-notice','Die büroweite Übersicht ist schreibgeschützt. Zum Bearbeiten den Fall öffnen.'));srmMount({kind:'detail',title:d.glaeubiger||'Forderung',subtitle:item.caseLabel,onBack:()=>{SRM.screen='list';srmRender()},actions:srmEditable(item)?[{label:'Forderungsaktionen',icon:'more',iconOnly:true,onClick:()=>srmDebtMenu(id)}]:[],body,footer:srmEditable(item)?[{label:'Bearbeiten',icon:'edit',onClick:()=>srmForm(id)},{label:'Zahlung erfassen',icon:'plus',primary:true,onClick:()=>srmPaymentForm(id,'')}]:srScope==='all'?[{label:'Fall zum Bearbeiten öffnen',primary:true,onClick:()=>srmOpenCase(caseId)}]:[]})}
function srmPaymentDetail(caseId,id,payId){const item=srmItem(caseId,id),p=item?.d.payments?.find(p=>p.id===payId);if(!p){SRM.screen='list';return srmRender()}Object.assign(SRM,{screen:'payment-detail',caseId:String(caseId),id,payId});const body=srmN('div','srm-detail');body.append(srmUI().section('Zahlung',[['Gläubiger',item.d.glaeubiger],['Datum',deDate(p.datum)],['Betrag',euro(num(p.betrag))],['Hinweis',p.hinweis],['Aus Handkasse',p.ausHandkasse?'Ja – als Barausgabe gespiegelt':'Nein'],['Aktenzeichen',item.d.aktenzeichen],['Restschuld nach allen Zahlungen',euro(restschuld(item.d))]]));srmMount({kind:'detail',title:'Zahlung',subtitle:item.caseLabel,onBack:()=>SRM.tab==='payments'?(SRM.screen='list',srmRender()):srmDetail(caseId,id),body,actions:srmEditable(item)?[{label:'Zahlung löschen',icon:'close',iconOnly:true,onClick:()=>srmDelete(id,payId)}]:[],footer:srmEditable(item)?[{label:'Zahlung bearbeiten',icon:'edit',primary:true,onClick:()=>srmPaymentForm(id,payId)}]:srScope==='all'?[{label:'Fall zum Bearbeiten öffnen',primary:true,onClick:()=>srmOpenCase(caseId)}]:[]})}
function srmInput(form,key,label,type,value,options){if(options){const opts=options.slice();if(value&&!opts.some(x=>x[0]===value))opts.push([value,value]);const input=srmUI().field(form,label,opts,value||opts[0][0],()=>{});input.name=key;return input}const wrap=srmN('label','srm-field'),input=srmN(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=key;input.setAttribute('aria-label',label);if(type==='checkbox'){input.checked=!!value;wrap.classList.add('srm-check');wrap.append(input,srmN('span','',label))}else{input.value=value??'';if(type==='number')input.step='0.01';wrap.append(srmN('span','',label),input)}form.append(wrap);return input}
function srmBeginForm(id,screen,draft){if(!srmCanWrite()||srScope!=='self')return null;srmReset();SRM.caseId=srmCase();SRM.context=state.caseData;SRM.id=id;SRM.screen=screen;SRM.draft=draft||null;SRM.baseline=id?JSON.stringify(find(id)):'';const form=srmN('form','srm-form');form.noValidate=true;form.onsubmit=e=>{e.preventDefault();srmSave()};SRM.form=form;return form}
function srmForm(id,initial){const existing=id?find(id):null;if(id&&!existing)return;const d=existing||initial||{ratenintervall:'monatlich',status:'offen',payments:[],bankverbindung:{}},form=srmBeginForm(id,'form',d);if(!form)return;SRM.payId='';for(const [title,fields] of [['Forderung',[['glaeubiger','Inkasso / Gläubiger','text'],['kategorie','Schuldenart / Kategorie','text'],['aktenzeichen','Aktenzeichen','text'],['forderungsbeginn','Forderungsbeginn','date'],['hauptforderung','Hauptforderung in €','number'],['mahnkosten','Mahnkosten in €','number'],['bearbeitungskosten','Bearbeitungskosten in €','number'],['prozesskosten','Prozesskosten in €','number'],['basisGezahlt','Basis bereits gezahlt in €','number']]],['Ratenplan',[['ratenhoehe','Rate in €','number'],['ratenintervall','Ratenintervall','select'],['status','Stadium','select'],['dauerauftrag','Dauerauftrag eingerichtet','checkbox']]],['Empfängerbank',[['bank.kontoinhaber','Kontoinhaber','text'],['bank.iban','IBAN','text'],['bank.bic','BIC','text'],['bank.bank','Bank','text']]],['Weitere Angaben',[['verwendungszweck','Verwendungszweck','textarea'],['notizen','Notizen','textarea']]]]){const section=srmN('section','srm-form-section');section.append(srmN('h3','',title));for(const [key,label,type] of fields){const value=key.startsWith('bank.')?d.bankverbindung?.[key.slice(5)]:d[key],input=srmInput(section,key,label,type,value,key==='status'?SR_STATUS:key==='ratenintervall'?SR_INTERVALS:null);if(key==='kategorie'){input.dataset.combo='vaDebtCats';input.autocomplete='off'}}form.append(section)}if(!id&&(d.payments||[]).length)form.append(srmUI().section('Erkannte Zahlungen – werden mit der Forderung gespeichert',d.payments.map(p=>[deDate(p.datum),euro(num(p.betrag))+' · '+(p.hinweis||'')])));srmMountForm(id?'Forderung bearbeiten':initial?'Erkannte Forderung prüfen':'Neue Forderung')}
function srmPaymentForm(id,payId){const d=find(id),p=d?.payments?.find(p=>p.id===payId);if(!d||payId&&!p)return;const form=srmBeginForm(id,'payment-form');if(!form)return;SRM.payId=payId;form.append(srmN('p','srm-notice',d.glaeubiger+' · Restschuld '+euro(restschuld(d))));srmInput(form,'datum','Zahlungsdatum','date',p?.datum||todayIso());srmInput(form,'betrag','Betrag in €','number',p?.betrag??'');srmInput(form,'hinweis','Hinweis','textarea',p?.hinweis);srmInput(form,'ausHandkasse','Bar aus der Handkasse geleistet','checkbox',p?.ausHandkasse);form.append(srmN('p','srm-notice','Als bar markierte Zahlungen erscheinen automatisch als Ausgabe in der Handkasse.'));srmMountForm(payId?'Zahlung bearbeiten':'Zahlung erfassen')}
function srmMountForm(title){srmMount({kind:'form',title,subtitle:srmName()+' · Noch nicht gespeichert',onBack:srmBack,body:SRM.form,footer:[{label:'Abbrechen',onClick:srmBack},{label:'Speichern',icon:'check',primary:true,onClick:srmSave}]});SRM.guard=srmUI().guardForm({root:SRM.root,discard:srmReset})}
function srmBack(){const id=SRM.id,caseId=SRM.caseId,payId=SRM.payId,screen=SRM.screen;const run=()=>{srmReset();if(id&&find(id)){if(screen==='payment-form'&&payId)srmPaymentDetail(caseId,id,payId);else srmDetail(caseId,id)}else{SRM.screen='list';srmRender()}};if(SRM.guard)return SRM.guard.leave(run);run()}
function srmSnapshot(){const cd=state.caseData,result={};for(const k of ['schuldenregulierung','assets','livelihood','handkasse','fristen','banks'])result[k]=cd[k]===undefined?undefined:JSON.parse(JSON.stringify(cd[k]));return result}
function srmPersist(run){const cd=state.caseData,before=srmSnapshot();try{const result=run();srPersist();schuldRefreshInd();return result}catch(error){for(const [key,value] of Object.entries(before)){if(value===undefined)delete cd[key];else cd[key]=value}throw error}}
function srmCheckContext(){if(!srmCanWrite()||SRM.caseId!==srmCase()||SRM.context!==state.caseData)throw new Error('Der geöffnete Fall hat sich geändert. Ihre Eingaben bleiben erhalten.');if(SRM.id&&JSON.stringify(find(SRM.id))!==SRM.baseline)throw new Error('Diese Forderung oder ihre Zahlungen wurden zwischenzeitlich geändert. Bitte den aktuellen Stand prüfen.');}
function srmStatusDates(d,oldStatus){if(d.status===oldStatus)return;if(d.status==='erledigt'){if(!d.erledigtAm)d.erledigtAm=todayIso();d.pausiertSeit=''}else d.erledigtAm='';if(d.status==='pausiert'){if(!d.pausiertSeit)d.pausiertSeit=todayIso()}else if(d.status!=='erledigt')d.pausiertSeit=''}
function srmCommit(values){srmCheckContext();const payment=SRM.screen==='payment-form';for(const key of payment?['betrag']:['hauptforderung','mahnkosten','bearbeitungskosten','prozesskosten','basisGezahlt','ratenhoehe'])if(values[key]!==''&&!Number.isFinite(Number(values[key])))throw new Error('Bitte gültige Beträge eingeben.');return srmPersist(()=>{if(payment){const d=find(SRM.id),existing=SRM.payId?d.payments.find(p=>p.id===SRM.payId):null;if(SRM.payId&&!existing)throw new Error('Die Zahlung wurde gelöscht.');const p=existing||{id:pid()};Object.assign(p,{datum:String(values.datum||''),betrag:String(values.betrag??''),hinweis:String(values.hinweis||''),ausHandkasse:values.ausHandkasse==='on'||values.ausHandkasse===true});if(!existing)d.payments.push(p);return {id:d.id,payId:p.id}}const d=SRM.id?find(SRM.id):Object.assign({id:nid(),erfasstAm:todayIso(),payments:[],bankverbindung:{},erledigtAm:'',pausiertSeit:'',fristLinked:false},SRM.draft||{}),oldStatus=d.status;for(const key of SR_IMPORT_KEYS)d[key]=String(values[key]??'');d.dauerauftrag=values.dauerauftrag==='on'||values.dauerauftrag===true;d.bankverbindung={...d.bankverbindung};for(const key of ['kontoinhaber','iban','bic','bank'])d.bankverbindung[key]=String(values['bank.'+key]??'');srmStatusDates(d,oldStatus);if(!SRM.id)srData().unshift(d);return{id:d.id}})}
function srmError(error){let box=SRM.root?.querySelector('.srm-error');if(!box){box=srmN('p','srm-notice srm-error');box.setAttribute('role','alert');SRM.root?.querySelector('.mobile-ui-body')?.prepend(box)}box.textContent=error.message||String(error);box.scrollIntoView({block:'nearest'})}
function srmSave(){if(!SRM.form||SRM.busy)return;const invalid=[...SRM.form.querySelectorAll('input,select,textarea')].find(e=>!e.checkValidity());if(invalid){invalid.reportValidity();return}SRM.busy=true;SRM.guard.busy=true;try{const result=srmCommit(Object.fromEntries(new FormData(SRM.form))),caseId=SRM.caseId;srmReset();if(result.payId)srmPaymentDetail(caseId,result.id,result.payId);else srmDetail(caseId,result.id);toastMsg('Gespeichert.')}catch(error){srmError(error)}finally{SRM.busy=false;if(SRM.guard)SRM.guard.busy=false}}
function srmChooseDebt(){srmUI().openSheet('Zahlung zuordnen',body=>{body.classList.add('mobile-module-menu');for(const d of srData())body.append(srmB((d.glaeubiger||'Gläubiger offen')+' · '+euro(restschuld(d)),()=>{srmUI().closeSheet();srmPaymentForm(d.id,'')}));if(!srData().length)body.append(srmN('p','','Bitte zunächst eine Forderung erfassen.'))})}
function srmDelete(id,payId){const d=find(id);if(!d||!srmCanWrite())return;const context=state.caseData,baseline=JSON.stringify(d);srmUI().openSheet(payId?'Zahlung löschen?':'Forderung löschen?',body=>{body.classList.add('mobile-module-menu');body.append(srmN('p','',d.glaeubiger||'Forderung'),srmN('p','',payId?'Die Zahlung und eine zugehörige Spiegelung in der Handkasse werden entfernt.':'Auch die zugehörigen Zahlungen, Spiegelungen und die verknüpfte Frist werden entfernt.'),srmB('Abbrechen',()=>srmUI().closeSheet()),srmB(payId?'Zahlung endgültig löschen':'Forderung endgültig löschen',()=>{if(!srmCanWrite()||state.caseData!==context||JSON.stringify(find(id))!==baseline){srmUI().closeSheet();srmError(new Error('Die Forderung hat sich geändert. Bitte erneut prüfen.'));return}try{srmPersist(()=>{if(payId){const index=d.payments.findIndex(p=>p.id===payId);if(index<0)throw new Error('Zahlung nicht gefunden.');d.payments.splice(index,1)}else{srData().splice(srData().indexOf(d),1);window.__frRemoveLinked?.('schuld:'+id)}});srmUI().closeSheet();if(payId)srmDetail(srmCase(),id);else{SRM.screen='list';srmRender()}}catch(error){srmUI().closeSheet();srmError(error)}}))})}
function srmDebtMenu(id){const d=find(id);if(!d||!srmCanWrite())return;srmUI().openSheet('Forderungsaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run)=>body.append(srmB(label,()=>{srmUI().closeSheet();if(!srmCanWrite()||!find(id))return;run()}));if(srmCanPay())add('Überweisung vorbereiten',()=>srmWizard(id));add(d.status==='erledigt'?'Erledigt zurücknehmen':'Als erledigt markieren',()=>srmCoreAction('__srToggleDone',id));if(d.status!=='erledigt')add(d.status==='pausiert'?'Ratenzahlung fortsetzen':'Ratenzahlung pausieren',()=>srmCoreAction('__srTogglePause',id));add(d.fristLinked?'Verknüpfte Frist entfernen':'Ratenende als Frist verknüpfen',()=>srmCoreAction('__srToggleFrist',id));add('Forderung löschen',()=>srmDelete(id,''))})}
function srmCoreAction(name,id){if(!srmCanWrite())return;const context=state.caseData,before=srmSnapshot();try{window[name](id)}catch(error){if(state.caseData===context)for(const [k,v] of Object.entries(before)){if(v===undefined)delete context[k];else context[k]=v}srmError(error)}}
function srmWarnings(){SRM.screen='warnings';const body=srmN('div','srm-detail');for(const item of srmAll())for(const w of srWarnings(item.d)){const card=srmN('section','srm-warning');card.append(srmN('strong','',[item.caseLabel,item.d.glaeubiger].filter(Boolean).join(' · ')),srmN('p','',w.msg),srmB('Forderung ansehen',()=>srmDetail(item.caseId,item.d.id)));body.append(card)}if(!body.children.length)body.append(srmN('p','','Keine Hinweise im gewählten Fallumfang.'));srmMount({title:'Hinweise prüfen',subtitle:srScope==='all'?'Alle geladenen Fälle':srmName(),kind:'detail',body,onBack:()=>{SRM.screen='list';srmRender()}})}
async function srmBusy(run,message){if(SRM.busy)return;const root=SRM.root,guard=SRM.guard||srmUI().guardForm({root});SRM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');const notice=srmN('p','srm-notice',message||'Wird verarbeitet …');notice.setAttribute('role','status');root.querySelector('.mobile-ui-body')?.prepend(notice);try{return await run()}catch(error){srmError(error)}finally{SRM.busy=false;guard.busy=false;if(guard!==SRM.guard)guard.release();root.removeAttribute('aria-busy');notice.remove()}}
function srmOpenCase(id){return srmBusy(async()=>{if(!window.__onlineCaseSync?.open)throw new Error('Fallwechsel ist derzeit nicht verfügbar.');await window.__srOpenCase(id)},'Fall wird geladen …')}
function srmMenu(){srmUI().openSheet('Schuldenaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,run)=>body.append(srmB(label,()=>{srmUI().closeSheet();run()}));if(srScope==='self'&&srmCanWrite()){add('Forderung hinzufügen',()=>srmForm(''));add('Zahlung erfassen',srmChooseDebt);add('Gläubigerschreiben auswerten',srmChooseFile)}add('Hinweise prüfen',srmWarnings);if(window.__onlineCaseCache?.size>1)add(srScope==='all'?'Aktuellen Fall anzeigen':'Alle geladenen Fälle anzeigen',()=>{srScope=srScope==='all'?'self':'all';SRM.caseFilter='all';SRM.screen='list';srmRender()})})}
function srmChooseFile(){if(!srmCanWrite())return;const input=srmN('input');input.type='file';input.accept='.pdf,image/*';input.hidden=true;input.id='srMobileDocFile';input.onchange=()=>{const f=input.files[0];input.remove();if(f)srmAnalyze(f)};SRM.root.append(input);input.click()}
async function srmAnalyze(file){if(!srmCanWrite())return;const cfg=typeof ensureAIConfig==='function'?ensureAIConfig():null;if(!cfg||!aiProviderKeyConfigured(cfg.provider)){toastMsg('Bitte zuerst die KI-Direktverbindung einrichten.');return}const context=state.caseData,caseId=srmCase();return srmBusy(async()=>{if(typeof accEnsureLocalOcrV1575==='function')await accEnsureLocalOcrV1575();const result=await window.accLocalOcrTextV1575(file);if(!String(result?.text||'').trim())throw new Error('Aus diesem Dokument konnte kein Text erkannt werden.');if(context!==state.caseData||caseId!==srmCase()||!srmCanWrite())throw new Error('Der Fall hat sich geändert. Bitte erneut auswerten.');const supp=typeof aiModuleOriginalsV45==='function'?await aiModuleOriginalsV45('schuldenregulierung',file):[];window.__aiModuleKey='schuldenregulierung';let out=await providerCall(srPrompt(result.text),srSchema(),cfg,[],'extract',supp);if(typeof out==='string')out=JSON.parse(out);if(!out||typeof out!=='object')throw new Error('Die Auswertung konnte nicht gelesen werden.');if(context!==state.caseData||caseId!==srmCase()||!srmCanWrite())throw new Error('Die Auswertung gehört zu einem inzwischen geschlossenen Fall. Es wurde nichts gespeichert.');srmForm('',srExtractDebt(out))},'Gläubigerschreiben wird ausgewertet …')}
function srmWizard(id){if(!srmCanPay())return;window.__srPayWizard(id);const old=document.getElementById('srPayOverlay'),panel=old?.querySelector('.sr-paywiz'),content=panel?.children[1];if(!content)return;const buttons=content.lastElementChild;buttons?.remove();const intro=content.querySelector('p');if(intro)intro.textContent='Empfänger und Zahlungsdaten prüfen. Über die Zahlungswerkzeuge stehen Giro-Code, SEPA-Datei und Banking bereit. Eine bereits ausgeführte Zahlung kann anschließend als geleistet erfasst werden.';const form=srmBeginForm(id,'transfer');if(!form)return;SRM.transfer=true;form.id='srPayOverlay';form.append(...content.childNodes);for(const label of form.querySelectorAll('.srpf:has(input[type=checkbox])')){const input=label.querySelector('input'),copy=srmN('span');copy.append(...[...label.childNodes].filter(n=>n!==input));label.replaceChildren(input,copy)}old.remove();srmMount({kind:'form',title:'Überweisung vorbereiten',subtitle:srmName(),onBack:srmBack,body:form,footer:[{label:'Zahlungswerkzeuge',icon:'more',onClick:srmTransferMenu},{label:'Zahlung als geleistet erfassen',primary:true,onClick:srmConfirmTransfer}]});SRM.guard=srmUI().guardForm({root:SRM.root,discard:srmReset});window.__srPayIntervalChange();}
function srmTransferMenu(){srmUI().openSheet('Zahlungswerkzeuge',body=>{body.classList.add('mobile-module-menu');for(const [label,name] of [['SEPA-Datei erstellen','__srPaySepa'],['Giro-Code anzeigen','__srPayShowQr'],['In Banking übernehmen','__bankOrderFromSrDialog']])if(typeof window[name]==='function')body.append(srmB(label,()=>{srmUI().closeSheet();if(!srmCanPay())return;try{srmCheckContext();if(name==='__bankOrderFromSrDialog'){SRM.guard?.release();SRM.guard=null;window[name]()}else srmBusy(()=>window[name](),'Zahlungsdaten werden vorbereitet …')}catch(error){srmError(error)}}))})}
function srmTransferClosed(){if(!SRM.transfer)return;const id=SRM.id,caseId=SRM.caseId;srmReset();if(find(id))srmDetail(caseId,id);else{SRM.screen='list';srmRender()}}
async function srmConfirmTransfer(){if(SRM.busy||!srmCanPay())return;try{srmCheckContext();const v=srPayVals(),d=find(v.debtId),amount=num(v.amt);if(!d||!(amount>0))throw new Error('Bitte eine gültige Forderung und einen positiven Betrag eingeben.');if(!confirm('Überweisung über '+euro(amount)+' an '+(v.cdtrNm||v.cdtrIban)+' als geleistete Zahlung erfassen?'))return;return srmBusy(async()=>{srmCheckContext();const payment=srmPersist(()=>{Object.assign(d.bankverbindung,{kontoinhaber:v.cdtrNm,iban:v.cdtrIban,bic:v.cdtrBic});const p={id:pid(),datum:v.date||todayIso(),betrag:amount,hinweis:'Überweisung'+(v.cdtrNm?' an '+v.cdtrNm:'')+(v.zweck?' · '+v.zweck:''),ausHandkasse:v.hk};d.payments.push(p);const banks=state.caseData.banks=Array.isArray(state.caseData.banks)?state.caseData.banks:[];if(v.dbtrIban){if(!banks[0])banks[0]={};if(!banks[0].iban)banks[0].iban=v.dbtrIban;if(!banks[0].bic&&v.dbtrBic)banks[0].bic=v.dbtrBic;if(!banks[0].accountHolder&&v.dbtrNm)banks[0].accountHolder=v.dbtrNm}return p});SRM.baseline=JSON.stringify(d);SRM.guard?.accept();try{if(srTransferShouldDokuV168(d,v,amount))await srAutoDokuTransferV168(v,d,'confirmed');if(v.hk&&window.createAutoDokuEntry)await window.createAutoDokuEntry({sourceModule:'cash',sourceId:payment.id,action:'booked',payload:{caseId:srmCase(),date:payment.datum,type:'ausgabe',amount,recipient:v.cdtrNm||d.glaeubiger||'',purpose:v.zweck||'',category:d.kategorie||'Schuld'}})}catch(error){toastMsg('Zahlung gespeichert. Automatische Dokumentation fehlgeschlagen: '+error.message)}srmTransferClosed();toastMsg('Geleistete Zahlung erfasst.')} ,'Zahlung wird gespeichert …')}catch(error){srmError(error)}}
function srmOpen(){if(SRM.form&&srmOwned()&&SRM.caseId===srmCase())return;srmReset();if(SRM.caseId!==srmCase())Object.assign(SRM,{query:'',status:'all',creditor:'all',payment:'all',caseFilter:'all',route:'all',year:'all'});SRM.caseId=srmCase();SRM.screen='list';SRM.id='';SRM.limit=60;srScope='self';srmRender()}
let srmTimer;function srmObserve(){if(srmTimer)return;srmTimer=setTimeout(()=>{srmTimer=null;if(!srmOwned()||SRM.form||SRM.busy)return;if(!srmMobile()){document.getElementById('modalBody').innerHTML=bodyHTML();SRM.root=null;document.getElementById('modalTitle').textContent='Schuldenregulierung'}},40)}
window.addEventListener('resize',()=>{if(srmMobile()&&!srmOwned()&&document.querySelector('#modal:not(.hidden) .sr-view'))srmOpen();else srmObserve()});
window.addEventListener('mobileCaseChatReturned',()=>{if(srmOwned()){SRM.guard?.activate();if(!SRM.form)srmRender()}});
new MutationObserver(srmObserve).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
window.__debtsMobile={active:srmOwned,refresh:()=>{if(srmOwned())srmRender()}};

function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-schulden-menu onclick="window.openSchuldenModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M14.6 13.4c-.4-.5-1-.8-1.8-.8-1.2 0-2.2 1-2.2 2.4s1 2.4 2.2 2.4c.8 0 1.4-.3 1.8-.8M9.4 15h3.4"/></svg></span><span>Schuldenregulierung</span></span><span class="ai-status-indicator" data-schulden-status title="Schuldenstatus" style="margin-left:auto">•</span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-schulden-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())});schuldRefreshInd();}
/* Sidebar-Indikator (Nutzerwunsch): neutral=keine Schulden, grün=alle reguliert (Status 'erledigt'),
   Zahl=Anzahl offener Schulden. Liest read-only den aktuell geöffneten Fall. */
function schuldRefreshInd(){
  try{
    const arr=(window.state&&window.state.caseData&&Array.isArray(window.state.caseData.schuldenregulierung))?window.state.caseData.schuldenregulierung:[];
    const open=arr.filter(d=>d&&d.status!=='erledigt').length;
    document.querySelectorAll('[data-schulden-status]').forEach(el=>{
      if(!arr.length){el.className='ai-status-indicator';el.textContent='•';el.title='Keine Schulden eingetragen.';}
      else if(open===0){el.className='ai-status-indicator verified';el.textContent='✓';el.title='Alle Schulden reguliert.';}
      else{el.className='ai-status-indicator busy';el.textContent=String(open);el.title=open+' offene Schuld'+(open===1?'':'en')+' zu regulieren.';}
    });
  }catch(_e){}
}
setInterval(schuldRefreshInd,1500);
window.addEventListener('appLoginReady',install);
setTimeout(install,720);
})();
