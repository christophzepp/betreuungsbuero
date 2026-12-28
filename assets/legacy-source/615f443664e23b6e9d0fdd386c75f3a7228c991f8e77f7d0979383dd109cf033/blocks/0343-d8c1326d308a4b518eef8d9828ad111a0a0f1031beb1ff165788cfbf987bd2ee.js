
(function(){
'use strict';
/* Modul 5 (Nutzerwunsch): Handkasse/Kassenbuch pro betreuter Person - Barbetrag/Taschengeld mit
   laufendem Saldo, Kassenbuch-PDF und Übernahme in die Rechnungslegung. Daten unter
   state.caseData.handkasse (Array) -> automatischer Online-Sync über den Stammdaten-Blob
   (combinedStammdatenView spreadet ...caseData), lokale Persistenz via saveState(), Fall-Snapshot im
   Register. Bezieht sich auf den GEÖFFNETEN Fall. state ist ein Top-Level-let des Hauptskripts und
   über klassische Skripte hinweg direkt referenzierbar (wie im remuneration-invoice-bridge-Block). */
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s)}
function att(s){return window.escAttr?window.escAttr(s==null?'':String(s)):String(s==null?'':s)}
function hkData(){const cd=state.caseData||(state.caseData={});if(!Array.isArray(cd.handkasse))cd.handkasse=[];return cd.handkasse}
function caseOpen(){const cd=state.caseData||{},p=cd.person||{},c=cd.care||{};return !!(p.firstName||p.lastName||c.fileNumber)}
function personName(){try{const n=typeof fullName==='function'?fullName():'';return n||'die betreute Person'}catch(_e){return 'die betreute Person'}}
function num(v){const n=parseFloat(String(v==null?'':v).replace(',','.'));return isFinite(n)?n:0}
function euro(n){return (Number(n)||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'}
function nid(){return 'hk'+Math.random().toString(36).slice(2,9)}
function todayIso(){const d=new Date(),p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`}
/* v205: Jahresfilter. Reine Ansichtssache - er verändert weder die Buchungen noch den Saldo,
   nur die Auswahl der gezeigten Zeilen. 'all' = alles, sonst das vierstellige Jahr. */
let hkJahr='all';
function hkJahrVon(e){ const d=String((e&&e.date)||''); return /^\d{4}/.test(d)?d.slice(0,4):''; }
function hkJahre(){
  const s=new Set();
  hkData().forEach(e=>{ const j=hkJahrVon(e); if(j)s.add(j); });
  s.add(String(new Date().getFullYear()));   /* das laufende Jahr immer anbieten */
  return [...s].sort().reverse();
}
function hkPasst(e){ return hkJahr==='all'||hkJahrVon(e)===hkJahr; }
/* Bewegung des gewählten Jahres - der Gesamtbestand bleibt daneben unangetastet stehen. */
function hkJahresBewegung(){
  return hkData().filter(hkPasst).reduce((s,e)=>s+(e.type==='einnahme'?1:-1)*num(e.amount),0);
}
function hkJahrWahlHTML(){
  const j=hkJahre();
  /* v208: dieselbe Maß-Zeichenkette wie beim Fallwechsler - sie können nicht auseinanderlaufen. */
  return `<label class="hk-jahr" style="display:inline-flex;align-items:center;gap:6px;margin:0;padding:0;font-size:12px;font-weight:600;line-height:1;white-space:nowrap">Jahr <select style="height:36px;box-sizing:border-box;padding:5px 8px;font-family:inherit;font-size:12px;font-weight:400;line-height:normal;vertical-align:middle;margin:0;flex:0 0 auto;width:auto" onchange="window.__hkJahr(this.value)">`
    +`<option value="all" ${hkJahr==='all'?'selected':''}>Alle Jahre</option>`
    +j.map(y=>`<option value="${y}" ${hkJahr===y?'selected':''}>${y}</option>`).join('')
    +`</select></label>`;
}
window.__hkJahr=function(v){ hkJahr=(v==='all')?'all':String(v); render(); };
function sorted(){return hkData().map((e,i)=>({e,i})).sort((a,b)=>{const da=a.e.date||'',db=b.e.date||'';if(da!==db)return da<db?-1:1;return a.i-b.i}).map(x=>x.e)}
function balance(){return hkData().reduce((s,e)=>s+(e.type==='einnahme'?1:-1)*num(e.amount),0)}
function find(id){return hkData().find(e=>e.id===id)}
function hkAutoDokuV168(e){
  if(!e||!(num(e.amount)>0)||typeof window.createAutoDokuEntry!=='function')return Promise.resolve(null);
  return window.createAutoDokuEntry({
    sourceModule:'cash',sourceId:String(e.id||''),action:'booked',
    payload:{caseId:window.__activeServerCaseId||'',date:e.date||todayIso(),type:e.type||'ausgabe',
      recipient:e.recipient||'',purpose:e.purpose||'',category:e.category||'',amount:num(e.amount)}
  });
}
// --- Serienauszahlung/Intervall (Nutzerwunsch): eine Buchung mit Intervall ist eine "Vorlage"; die
// Folgezahlungen werden bis HEUTE automatisch als eigene Buchungen ergaenzt (seriesId = Vorlagen-ID,
// seriesLast = letztes erzeugtes Datum -> es wird nur vorwaerts ergaenzt, geloeschte bleiben geloescht). ---
const HK_INTERVALS=[['','Einmalig'],['weekly','Wöchentlich'],['biweekly','14-tägig'],['monthly','Monatlich'],['quarterly','Quartalsweise'],['yearly','Jährlich']];
function hkIntervalLabel(k){const f=HK_INTERVALS.find(x=>x[0]===k);return f?f[1]:''}
function hkNextDate(iso,interval){const d=new Date(iso+'T00:00:00');if(isNaN(d))return null;
  if(interval==='weekly')d.setDate(d.getDate()+7);
  else if(interval==='biweekly')d.setDate(d.getDate()+14);
  else if(interval==='monthly')d.setMonth(d.getMonth()+1);
  else if(interval==='quarterly')d.setMonth(d.getMonth()+3);
  else if(interval==='yearly')d.setFullYear(d.getFullYear()+1);
  else return null;
  const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
}
function hkMaterializeSeries(){
  const list=hkData();let changed=false,guard=0;const today=todayIso();
  list.filter(e=>e.interval&&!e.seriesId&&e.date).forEach(t=>{
    let cursor=t.seriesLast||t.date,next=hkNextDate(cursor,t.interval);
    while(next&&next<=today&&guard<800){
      if(!list.some(x=>x.seriesId===t.id&&x.date===next)){
        const generated={id:nid(),date:next,type:t.type,purpose:t.purpose||'',category:t.category||'',recipient:t.recipient||'',amount:t.amount,interval:'',seriesId:t.id};
        list.push(generated);Promise.resolve(hkAutoDokuV168(generated)).catch(()=>{});
      }
      if(t.seriesLast!==next){t.seriesLast=next;}changed=true;
      cursor=next;next=hkNextDate(cursor,t.interval);guard++;
    }
  });
  if(changed){try{saveState()}catch(_e){}}
  return changed;
}
// --- Fall-Umschalter (laedt den Fall zum Bearbeiten, stellt den Ursprungsfall beim Schliessen wieder her) ---
let hkReturnCaseId=null,hkSwitching=false;
function hkSwitcherHTML(){
  if(!window.__wieOnline())return ''; /* Demo: Cache+open() aus der RAM-Registry (s. demoBoot) */
  const cache=window.__onlineCaseCache;if(!cache||cache.size<2)return '';
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');
  const items=[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||'(ohne Bezeichnung)'})).sort((a,b)=>String(a.label).localeCompare(String(b.label),'de',{sensitivity:'base'}));
  const opts=items.map(it=>`<option value="${att(it.id)}" ${it.id===activeId?'selected':''}>${esc2(it.label)}</option>`).join('');
  const note=hkReturnCaseId?' <span class="ab-return-note">– beim Schließen zurück zum Ursprungsfall</span>':'';
  /* v206: kurze Beschriftung, damit Wechsler und Jahr in eine Zeile passen. Die Erklärung ist
     nicht weg - sie steht als Titel am Auswahlfeld. */
  /* v208: Maße direkt am Element - identische Zeichenkette wie beim Jahr-Feld. */
  return `<div class="review-field ab-case-switcher hk-switcher" style="display:flex;align-items:center;gap:6px;margin:0;flex:0 1 460px;min-width:0">`
    +`<label style="display:inline-flex;align-items:center;gap:6px;margin:0;padding:0;font-size:12px;font-weight:600;line-height:1;white-space:nowrap">Fall${note}</label>`
    +`<select id="hkCaseSwitcherSel" style="height:36px;box-sizing:border-box;padding:5px 8px;font-family:inherit;font-size:12px;font-weight:400;line-height:normal;vertical-align:middle;margin:0;flex:1 1 auto;width:auto;min-width:0" title="Fall wechseln – lädt die Handkasse des gewählten Falls zum Bearbeiten" onchange="window.__hkSwitchCase(this.value)">${opts}</select>`
    +`</div>`;
}
window.__hkSwitchCase=async function(id){
  const activeId=window.__offenerFallId?window.__offenerFallId():(window.__activeServerCaseId||'');if(!id||id===activeId)return;
  const selEl=document.getElementById('hkCaseSwitcherSel');if(selEl)selEl.disabled=true;
  hkSwitching=true;
  try{
    if(hkReturnCaseId===null)hkReturnCaseId=activeId;
    if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){await window.__onlineCaseSync.open(id);await new Promise(r=>setTimeout(r,140));}
    window.openHandkasseModal();
  }catch(_e){if(selEl)selEl.disabled=false;if(window.toast)toast('Der Fall konnte nicht geladen werden.');}
  finally{hkSwitching=false;}
};
window.__hkRestoreOriginCase=function(){
  if(hkSwitching)return;const back=hkReturnCaseId;hkReturnCaseId=null;
  if(back&&back!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){window.__onlineCaseSync.open(back).catch(()=>{});}
};
(function(){const orig=window.closeModal;window.closeModal=function(){const r=orig?orig.apply(this,arguments):undefined;try{window.__hkRestoreOriginCase&&window.__hkRestoreOriginCase()}catch(_e){}return r;};})();
function renderRows(){
  const rows=sorted();let run=0;
  /* v205: `run` läuft bewusst über ALLE Buchungen - der Saldo eines Jahres baut auf dem
     Bestand der Vorjahre auf. Der Filter entscheidet erst danach, ob die Zeile ausgegeben
     wird (leerer String = keine Zeile). */
  return rows.map(e=>{
    run+=(e.type==='einnahme'?1:-1)*num(e.amount);
    if(!hkPasst(e))return '';
    // Aus der Schuldenregulierung gespiegelte Barzahlung: schreibgeschützt (dort verwalten).
    if(e&&e.source==='schuldenregulierung'){
      return `<tr style="background:#f6f8fb">
        <td style="color:#33475b">${e.date?(typeof fmtDEDate==='function'?fmtDEDate(e.date):att(e.date)):''}</td>
        <td style="color:#33475b">${e.type==='einnahme'?'Einnahme':'Ausgabe'}</td>
        <td style="color:#33475b">${esc2(e.recipient||'')}</td>
        <td style="color:#33475b">${esc2(e.purpose||'')}</td>
        <td style="color:#33475b">${esc2(e.category||'')}</td>
        <td class="hk-amt" style="color:#33475b">${euro(num(e.amount))}</td>
        <td><span style="font-size:10.5px;color:#5a6b7b;white-space:nowrap" title="Aus dem Modul „Schuldenregulierung“ (Barzahlung) – dort verwalten.">🔒 SR</span></td>
        <td class="hk-saldo${run<0?' neg':''}">${euro(run)}</td>
        <td></td>
      </tr>`;
    }
    // Generierte Serien-Buchungen (seriesId gesetzt) sind selbst keine Vorlagen -> statt des Intervall-
    // Selects nur eine Kennzeichnung "aus Serie".
    const intervalCell=e.seriesId
      ?`<span class="hk-serie-badge" title="Automatisch aus einer Serienzahlung ergänzt">↻ aus Serie</span>`
      :`<select onchange="window.__hkField('${e.id}','interval',this.value)">${HK_INTERVALS.map(([v,l])=>`<option value="${v}" ${(e.interval||'')===v?'selected':''}>${l}</option>`).join('')}</select>`;
    return `<tr>
      <td><input type="date" value="${att(e.date||'')}" onchange="window.__hkField('${e.id}','date',this.value)"></td>
      <td><select onchange="window.__hkField('${e.id}','type',this.value)"><option value="ausgabe" ${e.type!=='einnahme'?'selected':''}>Ausgabe</option><option value="einnahme" ${e.type==='einnahme'?'selected':''}>Einnahme</option></select></td>
      <td><input value="${att(e.recipient||'')}" placeholder="Empfänger" onchange="window.__hkField('${e.id}','recipient',this.value)"></td>
      <td><input value="${att(e.purpose||'')}" placeholder="Verwendungszweck" onchange="window.__hkField('${e.id}','purpose',this.value)"></td>
      <td><input data-combo="${e.type==='einnahme'?'luIncomeCats':'luExpenseCats'}" autocomplete="off" value="${att(e.category||'')}" placeholder="z. B. Taschengeld" onchange="window.__hkField('${e.id}','category',this.value)"></td>
      <td><input class="hk-amt" type="number" step="0.01" min="0" value="${att(e.amount!=null?e.amount:'')}" onchange="window.__hkField('${e.id}','amount',this.value)"></td>
      <td>${intervalCell}</td>
      <td class="hk-saldo${run<0?' neg':''}">${euro(run)}</td>
      <td><button class="hk-del" title="Buchung löschen" onclick="window.__hkDelete('${e.id}')">×</button></td>
    </tr>`;
  }).join('')||`<tr><td colspan="9" style="color:var(--muted);padding:10px">Noch keine Buchungen. Mit „+ Buchung hinzufügen" die erste Bareinnahme/-ausgabe erfassen.</td></tr>`;
}
/* Echtzeit-Kollaboration: Patches anderer Fenster/Nutzer zeichnen dieses Modul neu, wenn es
   gerade offen ist (Marker verhindert das Kapern fremder Modale). Tipp-Schutz: während in einem
   Feld des Modals getippt wird, wird NICHT neu gezeichnet (sonst ginge die Eingabe verloren). */
document.addEventListener('betreuung:remote-change',function(ev){
  try{
    var ps=(ev&&ev.detail&&ev.detail.paths)||[];
    if(ps.length&&!ps.some(function(p){return /^(handkasse|schuldenregulierung)/.test(String(p))}))return;
    var b=document.getElementById('modalBody');
    if(!b||!b.querySelector('.hk-view'))return;
    /* Fokus-Schutz (Nutzerfund 2026-07-19): tippt der Nutzer gerade im Modal, wird das
       Neuzeichnen aufgeschoben und beim Verlassen des Feldes nachgeholt statt verworfen. */
    var doRender=function(){var b2=document.getElementById('modalBody');if(b2&&b2.querySelector('.hk-view'))render()};
    if(typeof window.__uiSyncWhenIdle==='function'){window.__uiSyncWhenIdle('remoteModal:hk',function(){return document.getElementById('modalBody')},doRender);return;}
    var ae=document.activeElement;
    if(ae&&b.contains(ae)&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))return;
    render();
  }catch(_e){}
});
function bodyHTML(){
  if(window.__srSyncToHandkasse)window.__srSyncToHandkasse();
  const bal=balance();
  return `<div class="hk-view">
    <div class="hk-filterzeile" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:0 0 8px">${hkSwitcherHTML()}${hkJahrWahlHTML()}</div>
    <div class="hk-mobile-actions" role="group" aria-label="Handkassenaktionen">
      <button type="button" class="btn hk-add-action" onclick="window.__hkAdd()">+ Buchung hinzufügen</button>
      <button type="button" class="btn light" onclick="window.__hkPdf()">Kassenbuch als PDF</button>
      <button type="button" class="btn light" onclick="window.__hkExcel()">Kassenbuch als Excel (.xlsx)</button>
      <button type="button" class="btn light" onclick="window.__hkToAccounting()" title="Legt in der Rechnungslegung ein Konto „Handkasse (Barbetrag)“ mit diesen Buchungen an bzw. aktualisiert es.">In Rechnungslegung übernehmen</button>
    </div>
    ${caseOpen()?'':'<div class="hk-hint">Es ist aktuell kein Fall geöffnet. Öffnen Sie einen Fall, um dessen Handkasse zu führen – Buchungen werden sonst keinem Fall zugeordnet.</div>'}
    <p class="mobile-desktop-context-note-v173" style="font-size:12.5px;color:var(--muted);margin:0 0 8px">Barbetrag / Taschengeld von <strong>${esc2(personName())}</strong>. Der Saldo wird laufend berechnet; Serienzahlungen werden automatisch fortgeschrieben. Die Buchungen lassen sich als PDF/Excel ausgeben und in die Rechnungslegung übernehmen.</p>
    <div class="modal-scroll" style="overflow-x:auto"><table class="hk-table">
      <colgroup><col style="width:128px"><col style="width:116px"><col style="width:16%"><col style="width:20%"><col style="width:150px"><col style="width:104px"><col style="width:132px"><col style="width:100px"><col style="width:34px"></colgroup>
      <thead><tr><th>Datum</th><th>Art</th><th>Empfänger</th><th>Verwendungszweck</th><th>Kategorie</th><th>Betrag</th><th>Intervall</th><th>Saldo</th><th></th></tr></thead>
      <tbody>${renderRows()}</tbody>
    </table></div>
    <div class="hk-foot">
      <button type="button" class="btn hk-add-action" onclick="window.__hkAdd()">+ Buchung hinzufügen</button>
      <span class="hk-balance"><span class="lbl">Aktueller Kassenbestand:</span><span style="${bal<0?'color:#c0392b':''}">${euro(bal)}</span></span>${hkJahr==='all'?'':`<span class="hk-balance hk-jahressumme"><span class="lbl">Bewegung ${esc2(hkJahr)}:</span><span>${euro(hkJahresBewegung())}</span></span>`}
      <span class="hk-export-actions" style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn light" onclick="window.__hkPdf()">Kassenbuch als PDF</button>
        <button type="button" class="btn light" onclick="window.__hkExcel()">Kassenbuch als Excel (.xlsx)</button>
        <button type="button" class="btn light" onclick="window.__hkToAccounting()" title="Legt in der Rechnungslegung ein Konto „Handkasse (Barbetrag)“ mit diesen Buchungen an bzw. aktualisiert es.">In Rechnungslegung übernehmen</button>
      </span>
    </div>
  </div>`;
}
function render(){if(hmOwned()&&HM.form){HM.pending=true;return}if(hmMobile()){hmRender();return}const b=document.getElementById('modalBody');if(!b)return;const sc=b.querySelector('.modal-scroll')||b;const top=sc.scrollTop;b.innerHTML=bodyHTML();const s2=b.querySelector('.modal-scroll')||b;s2.scrollTop=top;}
window.openHandkasseModal=function(){if(hmMobile()){hmOpen();return}hkMaterializeSeries();document.getElementById('modalTitle').textContent='Handkasse (Kassenbuch)';document.getElementById('modalBody').innerHTML=bodyHTML();document.getElementById('modal').classList.remove('hidden');};
/* Kopflose Anlage fuer den Schnelldialog der Falluebersicht (Nutzerwunsch 2026-07-26).
   Bewusst OHNE render(): render() schreibt #modalBody blind, dort liegt die Falluebersicht.
   Nachzug nur, wenn das Kassenbuch wirklich offen ist (.hk-view). AutoDoku wird - anders als
   bei __hkAdd - ausdruecklich angestossen, weil hier ein vollstaendiger Datensatz entsteht. */
window.__hkQuickCreate=function(initial){
  const src=initial&&typeof initial==='object'?initial:{};
  const e={id:nid(),date:String(src.date||todayIso()),type:src.type==='einnahme'?'einnahme':'ausgabe',
    recipient:String(src.recipient||''),purpose:String(src.purpose||''),category:String(src.category||''),
    amount:String(src.amount==null?'':src.amount),interval:String(src.interval||'')};
  hkData().push(e);
  saveState();
  Promise.resolve(hkAutoDokuV168(e)).catch(()=>{});
  const b=document.getElementById('modalBody');
  if(b&&b.querySelector('.hk-view'))render();
  return e;
};
window.__hkAdd=function(){
  const heute=todayIso();
  hkData().push({id:nid(),date:heute,type:'ausgabe',recipient:'',purpose:'',category:'',amount:'',interval:''});
  /* v205: Stünde der Jahresfilter auf einem anderen Jahr, wäre die neue Buchung sofort
     unsichtbar und sähe aus, als wäre sie nicht gespeichert worden. */
  const j=String(heute).slice(0,4);
  if(hkJahr!=='all'&&hkJahr!==j)hkJahr=j;
  saveState();render();
};
window.__hkField=function(id,key,val){const e=find(id);if(!e)return;e[key]=val;
  // Bei Intervall-/Datumsaenderung einer Vorlage die Serie neu fortschreiben (seriesLast zuruecksetzen,
  // damit ab dem geaenderten Datum korrekt ergaenzt wird).
  if((key==='interval'||key==='date')&&!e.seriesId){delete e.seriesLast;hkMaterializeSeries();}
  saveState();
  Promise.resolve(hkAutoDokuV168(e)).catch(()=>{});
  if(key==='date'||key==='type'||key==='amount'||key==='interval')render();
};
window.__hkDelete=function(id){if(!confirm('Diese Buchung wirklich löschen?'))return;const list=hkData();const i=list.findIndex(e=>e.id===id);if(i>=0)list.splice(i,1);saveState();render();};
function safe(t){return (typeof pdfSafeText==='function')?pdfSafeText(String(t==null?'':t)):String(t==null?'':t)}
async function buildPdf(){
  const pdf=await PDFLib.PDFDocument.create();
  const reg=await pdf.embedFont(PDFLib.StandardFonts.Helvetica);
  const bold=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBold);
  const W=841.89,H=595.28,mx=40,mb=48; // A4 QUER (Nutzerwunsch)
  const cols=[{k:'date',l:'Datum',w:64,a:'l'},{k:'art',l:'Art',w:52,a:'l'},{k:'recip',l:'Empfänger',w:110,a:'l'},{k:'purpose',l:'Verwendungszweck',w:170,a:'l'},{k:'cat',l:'Kategorie',w:92,a:'l'},{k:'in',l:'Einnahme',w:70,a:'r'},{k:'out',l:'Ausgabe',w:70,a:'r'},{k:'saldo',l:'Saldo',w:0,a:'r'}];
  const used=cols.reduce((s,c)=>s+c.w,0);cols[cols.length-1].w=(W-2*mx)-used;
  let page,y;const blue=PDFLib.rgb(0.12,0.31,0.47),ink=PDFLib.rgb(0.1,0.15,0.2);
  const tw=(t,f,s)=>f.widthOfTextAtSize(safe(t),s);
  function cell(t,x,yy,f,s,a,w){const str=safe(t);let xx=x;if(a==='r')xx=x+w-tw(str,f,s)-2;page.drawText(str,{x:xx,y:yy,size:s,font:f,color:ink})}
  // Header (Nutzerwunsch): Titel, Name der betreuten Person (*Geburtsdatum), Stand-Datum.
  function head(){page.drawText(safe('Kassenbuch – Handkasse'),{x:mx,y:H-46,size:15,font:bold,color:blue});page.drawText(safe(personDob()),{x:mx,y:H-64,size:10.5,font:reg,color:PDFLib.rgb(0.25,0.32,0.4)});page.drawText(safe('Stand: '+new Date().toLocaleDateString('de-DE')),{x:mx,y:H-78,size:9.5,font:reg,color:PDFLib.rgb(0.4,0.47,0.55)});}
  // Fußzeile (Nutzerwunsch): nur der Firmenname auf jeder Seite.
  function foot(){const c=officeCompany();if(c)page.drawText(safe(c),{x:mx,y:24,size:8.5,font:reg,color:PDFLib.rgb(0.5,0.55,0.6)});}
  function thead(yy){page.drawRectangle({x:mx,y:yy-3,width:W-2*mx,height:15,color:blue});let x=mx+3;cols.forEach(c=>{let xx=x;if(c.a==='r')xx=x+c.w-tw(c.l,bold,8.5)-4;page.drawText(safe(c.l),{x:xx,y:yy,size:8.5,font:bold,color:PDFLib.rgb(1,1,1)});x+=c.w;});}
  function newPage(first){page=pdf.addPage([W,H]);y=first?H-98:H-46;if(first)head();thead(y);y-=18;foot();}
  newPage(true);
  let run=0;
  sorted().forEach(e=>{
    if(y<mb+16)newPage(false);
    const val=num(e.amount);run+=(e.type==='einnahme'?1:-1)*val;
    const cells={date:e.date?new Date(e.date+'T00:00:00').toLocaleDateString('de-DE'):'',art:e.type==='einnahme'?'Einnahme':'Ausgabe',recip:e.recipient||'',purpose:e.purpose||'',cat:e.category||'',in:e.type==='einnahme'?euro(val):'',out:e.type!=='einnahme'?euro(val):'',saldo:euro(run)};
    let x=mx+3;
    cols.forEach(c=>{let t=cells[c.k]||'';if((c.k==='purpose'||c.k==='cat'||c.k==='recip')&&t){while(tw(t,reg,8.5)>c.w-4&&t.length>1)t=t.slice(0,-1);}cell(t,x,y,reg,8.5,c.a,c.w);x+=c.w;});
    y-=13.5;
  });
  y-=6;page.drawLine({start:{x:mx,y:y+8},end:{x:W-mx,y:y+8},thickness:0.7,color:blue});
  cell('Kassenbestand: '+euro(balance()),mx,y-5,bold,10.5,'l',W-2*mx);
  return await pdf.save();
}
function download(bytes,name){try{const blob=new Blob([bytes],{type:'application/pdf'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},120);}catch(_e){toast('Download fehlgeschlagen.')}}
window.__hkPdf=async function(){
  if(!hkData().length){toast('Keine Buchungen vorhanden.');return}
  try{const bytes=await buildPdf();const n=(personName()||'').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g,'').trim();download(bytes,`${fileTimestamp()}${n?' '+n:''} Kassenbuch.pdf`);}catch(e){console.error(e);toast('PDF konnte nicht erzeugt werden.')}
};
// Firmenname aus den Bürostammdaten (z. B. „Betreuungsbüro") für Excel-/PDF-Fußzeile.
function officeCompany(){
  try{const op=window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile);const n=op&&(op.companyName||op.company||op.name);if(n)return String(n).trim();}catch(_e){}
  try{if(typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)return String(OFFICE.name);}catch(_e){}
  return '';
}
function xesc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
// Geburtsdatum der betreuten Person, deutsch formatiert (für „(*DD.MM.YYYY)").
function hkBirth(){try{const b=(state.caseData&&state.caseData.person&&state.caseData.person.birthDate)||'';if(!b)return '';if(typeof fmtDEDate==='function')return fmtDEDate(b);const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(b));return m?`${m[3]}.${m[2]}.${m[1]}`:String(b);}catch(_e){return ''}}
function personDob(){const n=personName();const b=hkBirth();return b?`${n} (*${b})`:n;}
// Von-Grund-auf-.xlsx (echtes Excel-Format, nicht ODS) im BASIC-Layout der Vorlage „05 - Kassenbuch":
// Arial 12, keine Farben/Hinterlegungen, nur fette Kopfzeile + Rahmen. Rahmen nur um Kopf + echte
// Datenzeilen (+Kassenbestand) → wächst dynamisch. Saldo als laufende Formel, Kassenbestand als
// SUMIF-Endformel; Datenvalidierung (Dropdowns) für Art + Intervall wie in der Vorlage.
function hkBuildXlsx(){
  const enc=new TextEncoder();
  const stand='Stand: '+new Date().toLocaleDateString('de-DE')+' · '+personDob();
  const cols=[6,12,12,30,30,16,13,15,14]; // Spaltenbreiten A..I
  const headers=['Nr.','Datum','Art','Empfänger','Verwendungszweck','Kategorie','Betrag (in €)','Intervall','Saldo (in €)'];
  const L=i=>String.fromCharCode(65+i);
  const data=[];let run=0,nr=0;
  sorted().forEach(e=>{const val=num(e.amount);run+=(e.type==='einnahme'?1:-1)*val;nr++;
    data.push({nr,date:e.date?new Date(e.date+'T00:00:00').toLocaleDateString('de-DE'):'',art:e.type==='einnahme'?'Einnahme':'Ausgabe',recip:e.recipient||'',purpose:e.purpose||'',cat:e.category||'',betrag:val,interval:e.seriesId?'aus Serie':(hkIntervalLabel(e.interval)||'Einmalig'),saldo:run});
  });
  const HR=4,FIRST=HR+1,LAST=HR+data.length; // Kopfzeile + Datenbereich
  const tC=(ref,s,v)=>`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  const nC=(ref,s,v)=>`<c r="${ref}" s="${s}"><v>${Number(v)||0}</v></c>`;
  const fC=(ref,s,formula,cached)=>`<c r="${ref}" s="${s}"><f>${xesc(formula)}</f><v>${Number(cached)||0}</v></c>`;
  let rowsXml='';
  rowsXml+=`<row r="1">${tC('A1',1,'Kassenbuch / Handkasse')}</row>`;
  rowsXml+=`<row r="2">${tC('A2',0,stand)}</row>`;
  rowsXml+=`<row r="${HR}">${headers.map((h,i)=>tC(L(i)+HR,2,h)).join('')}</row>`;
  let r=FIRST;
  data.forEach(d=>{
    // Saldo als laufende Formel (Vorzeichen aus „Art"): erste Zeile eigenständig, danach kumuliert.
    const saldoF=(r===FIRST)?`IF(C${r}="Einnahme",G${r},-G${r})`:`I${r-1}+IF(C${r}="Einnahme",G${r},-G${r})`;
    rowsXml+=`<row r="${r}">${nC('A'+r,5,d.nr)}${tC('B'+r,3,d.date)}${tC('C'+r,3,d.art)}${tC('D'+r,3,d.recip)}${tC('E'+r,3,d.purpose)}${tC('F'+r,3,d.cat)}${nC('G'+r,4,d.betrag)}${tC('H'+r,3,d.interval)}${fC('I'+r,4,saldoF,d.saldo)}</row>`;r++;
  });
  // Kassenbestand als Endberechnungs-Formel (SUMIF über die Datenzeilen).
  const endF=`SUMIF(C${FIRST}:C${LAST},"Einnahme",G${FIRST}:G${LAST})-SUMIF(C${FIRST}:C${LAST},"Ausgabe",G${FIRST}:G${LAST})`;
  rowsXml+=`<row r="${r}">${tC('A'+r,6,'')}${tC('B'+r,6,'')}${tC('C'+r,6,'')}${tC('D'+r,6,'')}${tC('E'+r,6,'')}${tC('F'+r,6,'Kassenbestand')}${tC('G'+r,6,'')}${tC('H'+r,6,'')}${fC('I'+r,7,endF,balance())}</row>`;
  const colsXml='<cols>'+cols.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')+'</cols>';
  // Dropdowns (Datenvalidierung) wie in der Vorlage: Art (Ausgabe/Einnahme), Intervall.
  const dv='<dataValidations count="2">'+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="C${FIRST}:C1000"><formula1>"Ausgabe,Einnahme"</formula1></dataValidation>`+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="H${FIRST}:H1000"><formula1>"Einmalig,W&#246;chentlich,14-t&#228;gig,Monatlich,Quartalsweise,J&#228;hrlich"</formula1></dataValidation>`+
    '</dataValidations>';
  const sheet='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+colsXml+'<sheetData>'+rowsXml+'</sheetData>'+dv+'</worksheet>';
  const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>'+
    '<fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><name val="Arial"/></font></fonts>'+
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>'+
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="8">'+
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'+
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>'+
      '<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'+
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>'+
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>'+
      '<xf numFmtId="164" fontId="1" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>'+
    '</cellXfs>'+
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const relsRoot='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Kassenbuch" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>';
  const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  return phase4ZipStore([
    {name:'[Content_Types].xml',data:enc.encode(ct)},
    {name:'_rels/.rels',data:enc.encode(relsRoot)},
    {name:'xl/workbook.xml',data:enc.encode(wb)},
    {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
    {name:'xl/styles.xml',data:enc.encode(styles)},
    {name:'xl/worksheets/sheet1.xml',data:enc.encode(sheet)}
  ]);
}
// ===== Rückschreiben in das Stammdaten-Blatt „07 - Kassenbuch" (Nutzerwunsch). Regeneriert das Blatt
//       mit den Stilen der Vorlage; Datum als echtes Datum, Betrag als Zahl, laufende Saldo-Formel. =====
function hkExcelSerial(iso){const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');if(!m)return null;const d=Date.UTC(+m[1],+m[2]-1,+m[3]),ep=Date.UTC(1899,11,30);return Math.round((d-ep)/86400000);}
window.__hkHasData=function(){try{return hkData().length>0}catch(_e){return false}};
function hkSheetXml(sm){
  sm=sm||{title:1,sub:0,head:2,nr:3,date:4,text:5,num:5};
  const headers=['Nr.','Datum','Art','Empfänger','Verwendungszweck','Kategorie','Betrag (in €)','Intervall','Saldo (in €)'];
  const L=i=>String.fromCharCode(65+i);
  const data=[];let run=0,nr=0;
  sorted().forEach(e=>{const val=num(e.amount);run+=(e.type==='einnahme'?1:-1)*val;nr++;
    data.push({nr,serial:hkExcelSerial(e.date),art:e.type==='einnahme'?'Einnahme':'Ausgabe',recip:e.recipient||'',purpose:e.purpose||'',cat:e.category||'',betrag:val,interval:e.seriesId?'aus Serie':(hkIntervalLabel(e.interval)||'Einmalig'),saldo:run});
  });
  const HR=4,FIRST=HR+1,LAST=HR+data.length;
  const tC=(ref,s,v)=>(v===''||v==null)?`<c r="${ref}" s="${s}"/>`:`<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`;
  const nC=(ref,s,v)=>(v==null)?`<c r="${ref}" s="${s}"/>`:`<c r="${ref}" s="${s}"><v>${Number(v)||0}</v></c>`;
  const fC=(ref,s,f,cached)=>`<c r="${ref}" s="${s}"><f>${xesc(f)}</f><v>${Number(cached)||0}</v></c>`;
  let rows='';
  rows+=`<row r="1">${tC('A1',sm.title,'Kassenbuch / Handkasse')}</row>`;
  rows+=`<row r="2">${tC('A2',sm.sub,'Stand: '+new Date().toLocaleDateString('de-DE')+' · '+((typeof personDob==='function'?personDob():'')||''))}</row>`;
  rows+=`<row r="4">${headers.map((h,i)=>tC(L(i)+HR,sm.head,h)).join('')}</row>`;
  let r=FIRST;
  data.forEach(d=>{
    const saldoF=(r===FIRST)?`IF(C${r}="Einnahme",G${r},-G${r})`:`I${r-1}+IF(C${r}="Einnahme",G${r},-G${r})`;
    rows+=`<row r="${r}">${nC('A'+r,sm.nr,d.nr)}${nC('B'+r,sm.date,d.serial)}${tC('C'+r,sm.text,d.art)}${tC('D'+r,sm.text,d.recip)}${tC('E'+r,sm.text,d.purpose)}${tC('F'+r,sm.text,d.cat)}${nC('G'+r,sm.num,d.betrag)}${tC('H'+r,sm.text,d.interval)}${fC('I'+r,sm.num,saldoF,d.saldo)}</row>`;r++;
  });
  const dim=`A1:I${Math.max(LAST,5)}`;
  const dv='<dataValidations count="2">'+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="C${FIRST}:C1000"><formula1>"Ausgabe,Einnahme"</formula1></dataValidation>`+
    `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="H${FIRST}:H1000"><formula1>"Einmalig,W&#246;chentlich,14-t&#228;gig,Monatlich,Quartalsweise,J&#228;hrlich"</formula1></dataValidation>`+
    '</dataValidations>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="'+dim+'"/><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>'+
    '<cols><col min="1" max="1" width="10.83"/><col min="2" max="2" width="11.66"/><col min="3" max="3" width="10"/><col min="4" max="6" width="33.33"/><col min="7" max="7" width="12.5"/><col min="8" max="8" width="27.66"/><col min="9" max="9" width="14"/></cols>'+
    `<sheetData>${rows}</sheetData>${dv}</worksheet>`;
}
// #29 Ansatz B (Nutzerwunsch): Fach-Daten IN die kuratierte Blatt-Struktur füllen, statt das Blatt zu
// überschreiben. Bewahrt x14-Dropdowns, mergeCells, Formeln und Formatierung, weil AUSSCHLIESSLICH die
// <sheetData> (Kopfzeilen verbatim + neue Datenzeilen) und die <dimension> ersetzt werden; alles andere
// im worksheet-XML (cols, extLst mit x14, mergeCells, conditionalFormatting …) bleibt unverändert.
// opts: {matchKey (norm-Fragment des Blattnamens), headerLastRow, firstDataRow, rows:[[{v,s,n,f}]],
//        fixedCells:[{ref,v,n,s}]}. Rückgabe false, wenn das kuratierte Zielblatt fehlt (z.B. Lokal-Import
// einer alten Vorlage) -> Aufrufer kann auf sein Alt-Verhalten zurückfallen.
window.__fillCuratedSheet=function(entries,opts){
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const findE=n=>entries.find(x=>x.name===n);
    const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels');
    if(!wbE||!relE)return false;
    const wb=dec.decode(wbE.data),rel=dec.decode(relE.data);
    let partPath='';
    for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){
      const nm=((m[0].match(/name="([^"]*)"/)||[])[1]||'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'");
      if(norm(nm).includes(opts.matchKey)){
        const ridM=m[0].match(/r:id="([^"]+)"/);
        if(ridM){const relM=rel.match(new RegExp('<Relationship\\b[^>]*\\bId="'+ridM[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*/>'));
          if(relM){const tM=relM[0].match(/Target="([^"]+)"/);if(tM)partPath='xl/'+tM[1].replace(/^\//,'').replace(/^xl\//,'');}}
        break;
      }
    }
    if(!partPath)return false;
    const partE=findE(partPath);if(!partE)return false;
    let xml=dec.decode(partE.data);
    const sdRe=/<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>|<sheetData\b[^>]*\/>/;
    const sdM=xml.match(sdRe);if(!sdM)return false;
    const sdInner=sdM[1]||'';
    const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const colL=i=>{let s='',n=i+1;while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=Math.floor((n-1)/26);}return s;};
    const colIdx=L=>{let n=0;for(const ch of L.replace(/[0-9]/g,''))n=n*26+(ch.charCodeAt(0)-64);return n-1;};
    const rowMap={},rowOpen={};
    for(const rm of sdInner.matchAll(/<row\b([^>]*?)\s+r="(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)){
      const rn=+rm[2];rowMap[rn]=rm[4]||'';rowOpen[rn]=`<row${rm[1]} r="${rn}"${rm[3]}>`;
    }
    const tmplInner=rowMap[opts.firstDataRow]||'';
    const tmplS={};
    for(const cm of tmplInner.matchAll(/<c r="([A-Z]+)\d+"[^>]*?\bs="(\d+)"/g))tmplS[cm[1]]=cm[2];
    let maxColIdx=0;
    const mkCell=(ci,rn,cell)=>{
      const CL=colL(ci);if(ci>maxColIdx)maxColIdx=ci;const ref=CL+rn;
      let s=(cell&&cell.s!=null&&cell.s!=='')?cell.s:tmplS[CL];
      const sA=(s!=null&&s!=='')?` s="${s}"`:'';
      if(cell&&cell.f){const cv=(cell.v==null||cell.v==='')?'':`<v>${Number(cell.v)||0}</v>`;return `<c r="${ref}"${sA}><f>${esc(cell.f)}</f>${cv}</c>`;}
      if(cell&&cell.n){if(cell.v==null||cell.v==='')return `<c r="${ref}"${sA}/>`;return `<c r="${ref}"${sA}><v>${Number(cell.v)||0}</v></c>`;}
      const v=cell?cell.v:'';
      if(v==null||v==='')return sA?`<c r="${ref}"${sA}/>`:'';
      return `<c r="${ref}"${sA} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    };
    const parseCells=inner=>{const map={};for(const cm of inner.matchAll(/<c r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g))map[colIdx(cm[1])]=cm[0];return map;};
    const emitRow=(rn,cellMap)=>{const idxs=Object.keys(cellMap).map(Number).sort((a,b)=>a-b);for(const ci of idxs)if(ci>maxColIdx)maxColIdx=ci;const open=rowOpen[rn]||`<row r="${rn}">`;return open+idxs.map(ci=>cellMap[ci]).join('')+'</row>';};
    const fixedByRow={};(opts.fixedCells||[]).forEach(fc=>{const m=fc.ref.match(/^([A-Z]+)(\d+)$/);if(m)(fixedByRow[+m[2]]=fixedByRow[+m[2]]||[]).push({ci:colIdx(m[1]),ref:fc.ref,fc});});
    let body='';
    for(let rn=1;rn<=opts.headerLastRow;rn++){
      let cellMap=rowMap[rn]!=null?parseCells(rowMap[rn]):{};
      if(fixedByRow[rn])for(const it of fixedByRow[rn]){let s=it.fc.s;if(s==null){const em=(rowMap[rn]||'').match(new RegExp('<c r="'+it.ref+'"[^>]*?\\bs="(\\d+)"'));if(em)s=em[1];}cellMap[it.ci]=mkCell(it.ci,rn,{v:it.fc.v,n:it.fc.n,s});}
      if(Object.keys(cellMap).length||rowMap[rn]!=null)body+=emitRow(rn,cellMap);
    }
    (opts.rows||[]).forEach((cells,i)=>{const rn=opts.firstDataRow+i;body+=`<row r="${rn}">`+cells.map((c,ci)=>mkCell(ci,rn,c)).join('')+'</row>';});
    const lastRow=Math.max(opts.headerLastRow,opts.firstDataRow+(opts.rows||[]).length-1);
    xml=xml.replace(sdRe,`<sheetData>${body}</sheetData>`);
    xml=xml.replace(/<dimension ref="[^"]*"\/>/,`<dimension ref="A1:${colL(maxColIdx)}${lastRow}"/>`);
    partE.data=enc.encode(xml);
    return true;
  }catch(e){try{console.error('fillCuratedSheet fehlgeschlagen',e)}catch(_e){}return false;}
};
// Kassenbuch (#29 Ansatz B): Buchungen in die kuratierte „07 - Kassenbuch"-Struktur füllen (x14-Dropdowns
// C/H + Saldo-Formeln bleiben erhalten). Fällt bei fehlendem kuratierten Blatt auf das Alt-Verhalten zurück.
window.__hkInjectSheet=function(entries){
  try{
    if(typeof window.__fillCuratedSheet==='function'){
      const rows=[];let run=0,nr=0,r=5;
      sorted().forEach(e=>{const val=num(e.amount);run+=(e.type==='einnahme'?1:-1)*val;nr++;
        const saldoF=(r===5)?`IF(C${r}="Einnahme",G${r},-G${r})`:`I${r-1}+IF(C${r}="Einnahme",G${r},-G${r})`;
        rows.push([{v:nr,n:true},{v:hkExcelSerial(e.date),n:true},{v:e.type==='einnahme'?'Einnahme':'Ausgabe'},{v:e.recipient||''},{v:e.purpose||''},{v:e.category||''},{v:val,n:true},{v:e.seriesId?'aus Serie':(hkIntervalLabel(e.interval)||'Einmalig')},{f:saldoF,v:run,n:true}]);
        r++;
      });
      const dob=(typeof personDob==='function'?personDob():'')||'';
      const stand='Stand: '+new Date().toLocaleDateString('de-DE')+(dob?' · '+dob:'');
      if(window.__fillCuratedSheet(entries,{matchKey:'kassenbuch',headerLastRow:4,firstDataRow:5,rows,fixedCells:[{ref:'A2',v:stand}]}))return true;
    }
  }catch(e){try{console.error('Kassenbuch-Fill fehlgeschlagen',e)}catch(_e){}}
  return window.__hkInjectSheetLegacy(entries);
};
window.__hkInjectSheetLegacy=function(entries){
  try{
    const dec=new TextDecoder(),enc=new TextEncoder();
    const findE=name=>entries.find(x=>x.name===name);
    const wbE=findE('xl/workbook.xml'),relE=findE('xl/_rels/workbook.xml.rels'),ctE=findE('[Content_Types].xml');
    if(!wbE||!relE||!ctE)return false;
    let wb=dec.decode(wbE.data),rel=dec.decode(relE.data),ct=dec.decode(ctE.data);
    let partPath='';
    let existing=null;for(const m of wb.matchAll(/<sheet\b[^>]*\/>/g)){const nm=(m[0].match(/name="([^"]*)"/)||[])[1]||'';if(norm(nm).includes('kassenbuch')){existing=m;break;}}
    if(existing){const ridM=existing[0].match(/r:id="([^"]+)"/);if(ridM){const relM=rel.match(new RegExp('<Relationship\\b[^>]*\\bId="'+ridM[1].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*/>'));if(relM){const tM=relM[0].match(/Target="([^"]+)"/);if(tM)partPath='xl/'+tM[1].replace(/^\//,'').replace(/^xl\//,'');}}}
    if(!partPath){
      if(!/<\/sheets>/.test(wb)||!/<\/Relationships>/.test(rel)||!/<\/Types>/.test(ct))return false;
      let maxRid=0;for(const m of rel.matchAll(/Id="rId(\d+)"/g))maxRid=Math.max(maxRid,+m[1]);
      let maxSid=0;for(const m of wb.matchAll(/sheetId="(\d+)"/g))maxSid=Math.max(maxSid,+m[1]);
      const rid='rId'+(maxRid+1);let n=0;do{n++;partPath='xl/worksheets/sheetKassenbuch'+n+'.xml';}while(entries.some(x=>x.name===partPath));
      wb=wb.replace('</sheets>',`<sheet name="07 - Kassenbuch" sheetId="${maxSid+1}" r:id="${rid}"/></sheets>`);
      rel=rel.replace('</Relationships>',`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${partPath.split('/').pop()}"/></Relationships>`);
      ct=ct.replace('</Types>',`<Override PartName="/${partPath}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`);
      wbE.data=enc.encode(wb);relE.data=enc.encode(rel);ctE.data=enc.encode(ct);
    }
    const partE=findE(partPath);
    let sm;
    if(partE){try{const cur=dec.decode(partE.data);const sOf=(r,c)=>{const rm=cur.match(new RegExp('<row r="'+r+'"[^>]*>[\\s\\S]*?</row>'));if(!rm)return null;const cm=rm[0].match(new RegExp('<c r="'+c+r+'"[^>]*\\bs="(\\d+)"'));return cm?+cm[1]:null;};
      const title=sOf(1,'A'),sub=sOf(2,'A'),head=sOf(4,'A'),nr=sOf(5,'A'),date=sOf(5,'B'),text=sOf(5,'C');
      let numS=sOf(5,'G');if(numS==null){const cm=cur.match(/<col min="7"[^>]*\bstyle="(\d+)"/);numS=cm?+cm[1]:null;}
      if(head!=null)sm={title:title!=null?title:head,sub:sub!=null?sub:0,head,nr:nr!=null?nr:head,date:date!=null?date:head,text:text!=null?text:head,num:numS!=null?numS:(text!=null?text:head)};
    }catch(_e){}}
    const sheetXml=hkSheetXml(sm);
    if(partE)partE.data=enc.encode(sheetXml);else entries.push({name:partPath,data:enc.encode(sheetXml)});
    return true;
  }catch(e){try{console.error('Kassenbuch-Blatt-Injektion fehlgeschlagen',e)}catch(_e){}return false;}
};
window.__hkExcel=function(){
  if(!hkData().length){toast('Keine Buchungen vorhanden.');return}
  if(typeof phase4ZipStore!=='function'){toast('Excel-Export ist nicht verfügbar.');return}
  try{
    const bytes=hkBuildXlsx();
    const n=(personName()||'').replace(/[^a-zA-Z0-9äöüÄÖÜß _-]/g,'').trim();
    const blob=new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${fileTimestamp()}${n?' '+n:''} Kassenbuch.xlsx`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove()},120);
    toast('Kassenbuch als Excel (.xlsx) exportiert.');
  }catch(e){console.error(e);toast('Excel-Export fehlgeschlagen.')}
};
window.__hkToAccounting=function(){
  const list=hkData();
  if(!list.length){toast('Keine Buchungen vorhanden.');return}
  if(typeof window.accReport!=='function'){toast('Rechnungslegung ist nicht verfügbar.');return}
  try{
    const a=window.accReport();
    if(!Array.isArray(a.accounts))a.accounts=[];
    let acc=a.accounts.find(x=>x.id==='handkasse-cash');
    if(!acc){acc={id:'handkasse-cash',name:'Handkasse (Barbetrag)',type:'Barkasse',bank:'',iban:'',bic:'',currency:'EUR',holder:(typeof window.accFullName==='function'?window.accFullName():personName()),openingBalance:0,closingBalance:null,sourceIds:['handkasse'],transactions:[]};a.accounts.push(acc);}
    acc.sourceIds=['handkasse'];
    acc.transactions=sorted().map(e=>({id:'hk_'+e.id,bookingDate:e.date||'',valueDate:e.date||'',type:e.type==='einnahme'?'Bareinnahme':'Barausgabe',counterparty:e.recipient||e.category||'',purpose:e.purpose||'',amount:(e.type==='einnahme'?1:-1)*num(e.amount),currency:'EUR',balance:null,sourceId:'handkasse',manual:true,confidence:1,needsReview:false,reviewReason:'',assignments:[],importOrder:0}));
    if(typeof window.accRenumber==='function')window.accRenumber();
    if(typeof window.accSave==='function')window.accSave();else saveState();
    toast(`${acc.transactions.length} Handkasse-Buchung(en) in die Rechnungslegung übernommen (Konto „Handkasse (Barbetrag)“).`);
  }catch(e){console.error(e);toast('Übernahme in die Rechnungslegung fehlgeschlagen.')}
};
function triggerHTML(){return `<button type="button" class="service-accounts-btn no-print" data-handkasse-menu onclick="window.openHandkasseModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h13.5a2 2 0 0 1 2 2v6.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11.5"/><circle cx="15.5" cy="12.5" r="1.4"/></svg></span><span>Handkasse</span></span><span class="ai-status-indicator" data-handkasse-status title="Kassensaldo" style="margin-left:auto">•</span></button>`}
function install(){document.querySelectorAll('.sidebar-bottom').forEach(box=>{if(box.querySelector('[data-handkasse-menu]'))return;box.insertAdjacentHTML('beforeend',triggerHTML())})}
/* Indikator (Nutzerwunsch): Kassensaldo-Ampel – grün ✓ ≥ 0, rot ! < 0 (Handkasse darf nicht ins
   Minus), neutral wenn keine Buchungen. */
function refreshHkIndicator(){
  const els=document.querySelectorAll('[data-handkasse-status]');if(!els.length)return;
  let list=[],bal=0;try{list=hkData()||[];bal=balance();}catch(_e){list=[];bal=0;}
  els.forEach(el=>{
    if(!list.length){el.className='ai-status-indicator';el.textContent='•';el.title='Keine Kassenbuchungen erfasst.';}
    else if(bal>=0){el.className='ai-status-indicator verified';el.textContent='✓';el.title='Kassensaldo positiv/ausgeglichen: '+euro(bal);}
    else{el.className='ai-status-indicator error';el.textContent='!';el.title='Kassensaldo negativ: '+euro(bal)+' – die Handkasse darf nicht ins Minus laufen.';}
  });
}
window.__refreshHkIndicator=refreshHkIndicator;
window.addEventListener('appLoginReady',install);
window.addEventListener('appLoginReady',()=>setTimeout(refreshHkIndicator,900));
setTimeout(install,700);
setTimeout(refreshHkIndicator,1200);
setInterval(refreshHkIndicator,1500);

// Mobile Handkasse: UI drafts commit the complete existing record once. Ledger, series,
// AutoDoku, PDF/XLSX and accounting transfer retain the existing data contracts.
const HM={root:null,screen:'list',selected:'',form:null,guard:null,caseId:'',caseData:null,baseline:'',query:'',type:'all',category:'all',source:'all',sort:'newest',limit:60,searchOpen:false,pending:false,busy:false};
function hmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function hmCase(){return String(window.__offenerFallId?.()||window.__activeServerCaseId||'')}
function hmOwned(){return !!HM.root?.isConnected&&document.querySelector('#modal:not(.hidden) #modalBody')?.contains(HM.root)}
function hmCanWrite(){return caseOpen()&&!window.__mwReadOnly&&(typeof permissionValue!=='function'||permissionValue(window.__currentUser,'editCases'))}
function hmEditable(e){return hmCanWrite()&&e?.source!=='schuldenregulierung'}
function hmN(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function hmB(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
function hmDate(iso){return /^\d{4}-\d{2}-\d{2}$/.test(iso||'')?iso.slice(8)+'.'+iso.slice(5,7)+'.'+iso.slice(0,4):iso||'Ohne Datum'}
function hmOrigin(e){return e.source==='schuldenregulierung'?'Schuldenregulierung':e.seriesId?'Aus Serie':e.interval?'Serienvorlage':String(e.sourceRef||'').startsWith('bank:')?'Banking':e.source||'Manuell'}
function hmLedger(){let run=0;return sorted().map(e=>{run+=(e.type==='einnahme'?1:-1)*num(e.amount);return {entry:e,balance:run}})}
function hmRows(){const q=HM.query.trim().toLocaleLowerCase('de');return hmLedger().filter(({entry:e})=>hkPasst(e)&&(HM.type==='all'||e.type===HM.type)&&(HM.category==='all'||e.category===HM.category)&&(HM.source==='all'||(HM.source==='series'?e.seriesId||e.interval:HM.source==='sr'?e.source==='schuldenregulierung':!e.seriesId&&!e.interval&&e.source!=='schuldenregulierung'))&&(!q||[e.recipient,e.purpose,e.category,e.amount,e.date,hmDate(e.date),hmOrigin(e)].some(x=>String(x||'').toLocaleLowerCase('de').includes(q)))).sort((a,b)=>HM.sort==='amount'?num(b.entry.amount)-num(a.entry.amount):0)}
function hmVisibleRows(){const rows=hmRows();return HM.sort==='newest'?rows.reverse():rows}
function hmMount(options){const view=window.__mobileUI.createView(options);window.__mobileUI.mount('cash',view,'hk-view hk-mobile-view');HM.root=view.root;HM.root.dataset.cashScreen=HM.screen;HM.root.addEventListener('click',event=>{if(HM.busy){event.preventDefault();event.stopImmediatePropagation()}},true);return view}
function hmReset(){HM.guard?.release();HM.guard=null;HM.form=null;HM.pending=false;HM.baseline=''}
function hmBack(){const go=()=>{hmReset();HM.screen=HM.selected&&find(HM.selected)?'detail':'list';hmRender()};if(HM.guard)return HM.guard.leave(go);HM.selected='';HM.screen='list';hmRender()}
function hmRender(){
  if(HM.form){HM.pending=true;return}
  if(typeof window.__srSyncToHandkasse==='function')window.__srSyncToHandkasse();
  if(HM.screen==='detail'&&find(HM.selected))return hmDetail(HM.selected);
  HM.screen='list';HM.selected='';const body=hmN('div','hm-list');
  hmMount({title:'Handkasse',subtitle:personName()+' · '+(hkJahr==='all'?'Alle Jahre':hkJahr),body,actions:[{label:'Handkasse durchsuchen',icon:'search',iconOnly:true,onClick:()=>{HM.searchOpen=!HM.searchOpen;hmRender();if(HM.searchOpen)HM.root.querySelector('[type=search]')?.focus()}},{label:'Handkasse filtern',icon:'filter',iconOnly:true,onClick:hmFilter},{label:'Weitere Handkassenaktionen',icon:'more',iconOnly:true,onClick:hmMenu}],footer:hmCanWrite()?[{label:'Buchung hinzufügen',icon:'plus',primary:true,onClick:()=>hmForm(null)}]:[]});
  if(!caseOpen())body.append(hmN('p','hm-notice','Bitte zuerst einen Fall öffnen, um dessen Handkasse zu führen.'));else if(!hmCanWrite())body.append(hmN('p','hm-notice','Schreibgeschützte Ansicht.'));
  if(hkReturnCaseId)body.append(hmN('p','hm-notice','Beim Schließen kehren Sie zum Ursprungsfall zurück.'));
  const stats=hmN('div','hm-stats'),segments=hmN('nav','hm-segments');segments.setAttribute('aria-label','Buchungsart');
  for(const [value,label] of [['all','Alle'],['einnahme','Einnahmen'],['ausgabe','Ausgaben']]){const b=hmB(label,()=>{HM.type=value;HM.limit=60;hmRender()});b.setAttribute('aria-pressed',String(HM.type===value));segments.append(b)}body.append(stats,segments);
  if(HM.searchOpen||HM.query){const wrap=hmN('div','hm-search'),input=hmN('input');input.type='search';input.value=HM.query;input.placeholder='Empfänger, Zweck, Kategorie …';input.setAttribute('aria-label','Kassenbuch durchsuchen');input.oninput=()=>{HM.query=input.value;HM.limit=60;fill()};wrap.append(input,hmB('Suche löschen',()=>{HM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
  const counts=hmN('p','hm-counts'),rows=hmN('div','hm-rows');body.append(counts,rows);
  function fill(){const filtered=hmVisibleRows(),movement=filtered.reduce((sum,{entry:e})=>sum+(e.type==='einnahme'?1:-1)*num(e.amount),0);stats.replaceChildren();for(const [label,value] of [['Kassenbestand gesamt',balance()],['Bewegung in Auswahl',movement]]){const item=hmN('div');item.append(hmN('small','',label),hmN('strong',value<0?'hm-negative':'',euro(value)));stats.append(item)}counts.textContent=filtered.length+' von '+hkData().length+' Buchungen';rows.replaceChildren();
    if(!filtered.length)rows.append(hmN('p','hm-empty',hkData().length?'Keine Buchungen im aktuellen Filter.':'Noch keine Kassenbuchungen.'));
    for(const {entry:e,balance:run} of filtered.slice(0,HM.limit)){const row=hmN('button','hm-row');row.type='button';row.dataset.cashId=e.id;row.onclick=()=>hmDetail(e.id);const top=hmN('div','hm-row-top');top.append(hmN('strong','',e.recipient||e.purpose||e.category||'Kassenbuchung'),hmN('strong','hm-amount', (e.type==='einnahme'?'+':'−')+euro(num(e.amount))));row.append(top,hmN('small','',hmDate(e.date)+' · '+(e.type==='einnahme'?'Einnahme':'Ausgabe')),hmN('p','',e.purpose||e.category||'Ohne Verwendungszweck'),hmN('small','hm-row-foot',(e.category?e.category+' · ':'')+hmOrigin(e)+' · Saldo '+euro(run)));rows.append(row)}
    if(filtered.length>HM.limit)rows.append(hmB('Weitere '+Math.min(60,filtered.length-HM.limit)+' anzeigen',()=>{HM.limit+=60;fill()}));
  }fill();
}
function hmFilter(){const ui=window.__mobileUI,body=hmN('div','hm-filter');let year=hkJahr,type=HM.type,category=HM.category,source=HM.source,sort=HM.sort;
  const draw=()=>{body.replaceChildren();ui.field(body,'Jahr',[['all','Alle Jahre'],...hkJahre().map(y=>[y,y])],year,v=>year=v);ui.field(body,'Buchungsart',[['all','Alle Buchungen'],['einnahme','Einnahmen'],['ausgabe','Ausgaben']],type,v=>type=v);ui.field(body,'Kategorie',[['all','Alle Kategorien'],...[...new Set(hkData().map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de')).map(x=>[x,x])],category,v=>category=v);ui.field(body,'Herkunft',[['all','Alle Buchungen'],['manual','Einzelbuchungen'],['series','Serienzahlungen'],['sr','Schuldenregulierung']],source,v=>source=v);ui.field(body,'Sortierung',[['newest','Neueste zuerst'],['oldest','Älteste zuerst'],['amount','Höchster Betrag zuerst']],sort,v=>sort=v)};draw();ui.openFilter({title:'Handkasse filtern',content:body,onReset:()=>{year=type=category=source='all';sort='newest';draw()},onApply:()=>{hkJahr=year;Object.assign(HM,{type,category,source,sort,limit:60});hmRender()}})
}
function hmDetail(id){const e=find(id);if(!e){HM.screen='list';return hmRender()}HM.screen='detail';HM.selected=id;const body=hmN('div','hm-detail'),run=hmLedger().find(x=>x.entry.id===id)?.balance;
  body.append(window.__mobileUI.section('Buchung',[['Buchungsart',e.type==='einnahme'?'Einnahme':'Ausgabe'],['Datum',hmDate(e.date)],['Betrag',euro(num(e.amount))],['Empfänger',e.recipient],['Verwendungszweck',e.purpose],['Kategorie',e.category],['Saldo nach dieser Buchung',euro(run)]]),window.__mobileUI.section('Herkunft und Wiederholung',[['Herkunft',hmOrigin(e)],['Intervall',e.seriesId?'Automatisch aus einer Serie':hkIntervalLabel(e.interval)||'Einmalig'],['Zuletzt fortgeschrieben',e.seriesLast?hmDate(e.seriesLast):'—']]));
  if(e.source==='schuldenregulierung')body.append(hmN('p','hm-notice','Diese Barzahlung wird aus der Schuldenregulierung übernommen. Änderungen und Löschungen erfolgen dort.'));
  if(e.seriesId&&find(e.seriesId))body.append(hmB('Serienvorlage öffnen',()=>hmDetail(e.seriesId)));
  hmMount({kind:'detail',title:e.type==='einnahme'?'Einnahme':'Ausgabe',subtitle:personName(),onBack:()=>{HM.screen='list';HM.selected='';hmRender()},body,actions:hmEditable(e)?[{label:'Kassenbuchung löschen',icon:'close',iconOnly:true,onClick:()=>hmDelete(id)}]:[],footer:hmEditable(e)?[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>hmForm(id)}]:[]});
}
function hmForm(id){const e=id?find(id):null;if(!hmEditable(e)||id&&!e)return;HM.screen='form';HM.selected=id||'';HM.caseId=hmCase();HM.caseData=state.caseData;HM.baseline=e?JSON.stringify(e):'';const draft=e||{date:todayIso(),type:'ausgabe',amount:'',recipient:'',purpose:'',category:'',interval:''};const form=hmN('form','hm-form');form.noValidate=true;form.onsubmit=ev=>{ev.preventDefault();hmSave()};
  const add=(name,label,type='text')=>{const wrap=hmN('label','hm-field'),input=hmN(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=name;input.value=draft[name]??'';input.setAttribute('aria-label',label);if(type==='number'){input.min='0';input.step='0.01';input.required=true}if(type==='date')input.required=true;wrap.append(hmN('span','',label),input);form.append(wrap);return input};
  const type=window.__mobileUI.field(form,'Buchungsart',[['ausgabe','Ausgabe'],['einnahme','Einnahme']],draft.type,v=>{category.dataset.combo=v==='einnahme'?'luIncomeCats':'luExpenseCats'});type.name='type';add('date','Datum','date');add('amount','Betrag in €','number');add('recipient','Empfänger');add('purpose','Verwendungszweck','textarea');const category=add('category','Kategorie');category.dataset.combo=draft.type==='einnahme'?'luIncomeCats':'luExpenseCats';category.autocomplete='off';
  if(!e?.seriesId){const interval=window.__mobileUI.field(form,'Intervall',HK_INTERVALS,draft.interval||'',()=>{});interval.name='interval';form.append(hmN('p','hm-notice','Serienzahlungen werden beim Speichern bis heute fortgeschrieben. Bereits erzeugte Buchungen bleiben bestehen.'))}else form.append(hmN('p','hm-notice','Diese Buchung stammt aus einer Serie. Das Intervall ändern Sie an der Serienvorlage.'));
  HM.form=form;hmMount({kind:'form',title:id?'Kassenbuchung bearbeiten':'Neue Kassenbuchung',subtitle:personName()+' · Noch nicht gespeichert',onBack:hmBack,body:form,footer:[{label:'Abbrechen',onClick:hmBack},{label:'Speichern',icon:'check',primary:true,onClick:hmSave}]});HM.guard=window.__mobileUI.guardForm({root:HM.root,discard:hmReset});
}
function hmCommit(values){
  if(!hmCanWrite()||HM.caseId!==hmCase()||HM.caseData!==state.caseData)throw new Error('Der geöffnete Fall hat sich geändert. Bitte die Handkasse erneut öffnen.');
  const existing=HM.selected?find(HM.selected):null;if(HM.selected&&(!hmEditable(existing)||!existing||JSON.stringify(existing)!==HM.baseline))throw new Error('Diese Buchung wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben zur Prüfung erhalten.');
  const next={date:String(values.date||''),type:values.type==='einnahme'?'einnahme':'ausgabe',recipient:String(values.recipient||''),purpose:String(values.purpose||''),category:String(values.category||''),amount:String(values.amount??'')};if(!existing?.seriesId)next.interval=HK_INTERVALS.some(x=>x[0]===values.interval)?values.interval:'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(next.date)||!next.amount.trim()||!Number.isFinite(Number(next.amount))||Number(next.amount)<0)throw new Error('Bitte Datum und einen gültigen Betrag ab 0 € eingeben.');
  const entry=existing||{id:nid()},resetSeries=!entry.seriesId&&(next.date!==entry.date||next.interval!==entry.interval);Object.assign(entry,next);if(resetSeries)delete entry.seriesLast;if(!existing)hkData().push(entry);hkMaterializeSeries();saveState();Promise.resolve(hkAutoDokuV168(entry)).catch(()=>{});refreshHkIndicator();return entry;
}
function hmSave(){if(!HM.form||HM.busy)return;const invalid=[...HM.form.querySelectorAll('input,select,textarea')].find(x=>!x.checkValidity());if(invalid){invalid.reportValidity();return}HM.busy=true;HM.guard.busy=true;
  try{const values=Object.fromEntries(new FormData(HM.form)),entry=hmCommit(values);hmReset();HM.selected=entry.id;HM.screen='detail';hmRender();toast('Kassenbuchung gespeichert.')}catch(error){let box=HM.form?.querySelector('.hm-error');if(!box&&HM.form){box=hmN('p','hm-notice hm-error');box.setAttribute('role','alert');HM.form.prepend(box)}if(box){box.textContent=error.message;box.scrollIntoView({block:'nearest'})}else toast(error.message)}finally{HM.busy=false;if(HM.guard)HM.guard.busy=false}
}
function hmDelete(id){const e=find(id);if(!hmEditable(e))return;const caseId=hmCase(),snapshot=JSON.stringify(e);window.__mobileUI.openSheet('Kassenbuchung löschen?',body=>{body.classList.add('mobile-module-menu');body.append(hmN('p','',hmDate(e.date)+' · '+(e.recipient||e.purpose||'Buchung')+' · '+euro(num(e.amount))),hmN('p','',e.interval?'Nur diese Buchung und ihre Vorlage werden gelöscht. Bereits erzeugte Serienbuchungen bleiben erhalten.':'Die Buchung wird aus dem Kassenbuch entfernt.'),hmB('Abbrechen',()=>window.__mobileUI.closeSheet()),hmB('Buchung endgültig löschen',()=>{if(caseId!==hmCase()||!hmEditable(find(id))||JSON.stringify(find(id))!==snapshot){window.__mobileUI.closeSheet();toast('Die Buchung hat sich geändert. Bitte erneut prüfen.');return}const list=hkData(),index=list.findIndex(x=>x.id===id);if(index>=0)list.splice(index,1);saveState();refreshHkIndicator();window.__mobileUI.closeSheet();HM.screen='list';HM.selected='';hmRender()}))})}
async function hmExport(kind){if(HM.busy)return;const root=HM.root,guard=window.__mobileUI.guardForm({root});HM.busy=true;guard.busy=true;root.setAttribute('aria-busy','true');try{await window[kind==='pdf'?'__hkPdf':'__hkExcel']()}finally{HM.busy=false;guard.release();root.removeAttribute('aria-busy')}}
function hmMenu(){const ui=window.__mobileUI;ui.openSheet('Handkassenaktionen',body=>{body.classList.add('mobile-module-menu');const add=(label,fn)=>body.append(hmB(label,()=>{ui.closeSheet();fn()}));body.append(hmN('p','','Exporte und die Übernahme enthalten das vollständige Kassenbuch über alle Jahre, unabhängig vom aktuellen Filter.'));add('Vollständiges Kassenbuch als PDF',()=>hmExport('pdf'));add('Vollständiges Kassenbuch als Excel',()=>hmExport('xlsx'));if(hmCanWrite())add('In Rechnungslegung übernehmen',()=>{window.__hkToAccounting();hmRender()});if(hkSwitcherHTML())add('Fall wechseln',()=>ui.openSheet('Handkasse eines anderen Falls',b=>{const box=hmN('div','hm-case-switch');box.innerHTML=hkSwitcherHTML();const input=box.querySelector('select');if(input){input.setAttribute('aria-label','Fall für Handkasse');input.onchange=()=>{ui.closeSheet();window.__hkSwitchCase(input.value)}}b.append(box)}))})}
function hmOpen(){if(HM.form&&hmOwned()){HM.pending=true;return}hmReset();HM.screen='list';HM.selected='';HM.limit=60;HM.caseId=hmCase();if(hmCanWrite())hkMaterializeSeries();hmRender()}
const hmOriginalSwitch=window.__hkSwitchCase;
window.__hkSwitchCase=async function(id){if(!hmMobile()||!hmOwned())return hmOriginalSwitch.apply(this,arguments);const run=async()=>{if(HM.busy||!window.__onlineCaseSync?.open)return;const root=HM.root,guard=window.__mobileUI.guardForm({root});HM.busy=true;guard.busy=true;try{await hmOriginalSwitch(id)}finally{HM.busy=false;guard.release()}};if(HM.guard)return HM.guard.leave(run);return run()};
let hmTimer;function hmObserve(){if(hmTimer)return;hmTimer=setTimeout(()=>{hmTimer=null;if(!hmOwned())return;if(HM.form){if(HM.caseId!==hmCase()){hmReset();HM.screen='list';hmRender()}return}if(!hmMobile()){const body=document.getElementById('modalBody');body.innerHTML=bodyHTML();HM.root=null;document.getElementById('modalTitle').textContent='Handkasse (Kassenbuch)'}},40)}
window.addEventListener('resize',()=>{if(hmMobile()&&!hmOwned()&&document.querySelector('#modal:not(.hidden) .hk-view'))hmOpen();else hmObserve()});
window.addEventListener('mobileCaseChatReturned',()=>{if(hmOwned()){HM.guard?.activate();if(HM.pending&&!HM.form)hmRender()}});
new MutationObserver(hmObserve).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
window.__handkasseMobile={refresh:()=>{if(hmOwned())hmRender()},active:hmOwned};
})();
