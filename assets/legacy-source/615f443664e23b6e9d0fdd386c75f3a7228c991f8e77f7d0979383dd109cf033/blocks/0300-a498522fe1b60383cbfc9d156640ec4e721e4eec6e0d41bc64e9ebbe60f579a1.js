
(function(){
'use strict';
/* Plan Abschnitt AL, Phase 3: Büroorganisation - Finanzen. Büroweite laufende/einmalige Ausgaben/
   Einnahmen, eigene Berechtigung can_view_finance/can_edit_finance (Gehaltsdaten-Geschäftsgeheimnis,
   siehe server/auth.js). Summen werden bewusst NICHT gespeichert, sondern hier live aus den
   geladenen Zeilen berechnet - wie im Original-Excel per SUM-Formel (siehe financeSums()). */

const FREQUENZ_LABELS={monatlich:'Monatlich',jaehrlich:'Jährlich',halbjaehrlich:'Halbjährlich',einmalig:'Einmalig'};
let financeEntries=[];
let financeFormEditId=null; // null = neuer Eintrag (falls Formular offen), sonst id des bearbeiteten Eintrags
let financeFormOpen=false;
/* Punkt 4: Jede der beiden Tabellen hat ihren eigenen Knopf „+ Neuer Posten". Er gibt vor,
   WELCHE der beiden Tabellen gemeint ist (laufend oder einmalig); die Richtung waehlt man
   danach im Feld „Art". Gilt nur fuer NEUE Eintraege - beim Bearbeiten zaehlt die Frequenz
   des Eintrags. */
let financeFormNeuFrequenz='monatlich';
/* V215 (Nutzerwunsch 01.08.2026): Zeitraumfilter der Planung. Er greift auf die EINMALIGEN
   Posten - nur die tragen ein Datum. Die laufenden gelten in jedem Jahr und bleiben deshalb
   stehen; das steht auch so in der Ansicht, damit niemand sie fuer gefiltert haelt. */
let financePlanFilterJahr='alle';
function financePlanJahr(e){
  const m=String((e&&e.datum)||'').match(/^(\d{4})/);
  return m?m[1]:'';
}
function financePlanJahre(){
  return [...new Set(financeEntries.filter(e=>e&&e.frequenz==='einmalig').map(financePlanJahr).filter(Boolean))]
    .sort((a,b)=>b.localeCompare(a));
}
/* V216 (Nutzerbefund 01.08.2026): Ein einmaliger Posten ohne Datum liess den ganzen
   Zeitraumfilter verschwinden - die Regel „kein Filter ohne Wirkung" war hier zu streng.
   Undatierte Posten sind ein eigener Zeitraum: „ohne Datum". Damit ist der Filter sichtbar,
   wirkt, und macht die Luecke gleich auffindbar. */
function financePlanOhneDatum(){
  return financeEntries.filter(e=>e&&e.frequenz==='einmalig'&&!financePlanJahr(e)).length;
}
function financePlanEinmalig(){
  let rows=financeEntries.filter(e=>e.frequenz==='einmalig');
  if(financePlanFilterJahr==='ohne')return rows.filter(e=>!financePlanJahr(e));
  if(financePlanFilterJahr!=='alle')rows=rows.filter(e=>financePlanJahr(e)===financePlanFilterJahr);
  return rows;
}

function fmtEuro(n){
  const v=Number(n)||0;
  return v.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
}

async function fetchFinanceEntries(){
  // Nutzerwunsch Runde 10: im Lokal-Modus liest/schreibt Finanzen direkt window.bueroLocal
  // (localStorage-gestuetzt, siehe buero-local-mode-script-v1) statt der Server-API - Persistenz
  // erfolgt dort ausschliesslich ueber den Buerverwaltung-Excel-Import/-Export.
  if(window.isBueroLocalMode&&window.isBueroLocalMode())return (window.bueroLocal.financeEntries||[]).slice();
  try{
    const res=await fetch('/api/finance/entries',{credentials:'same-origin'});
    if(!res.ok){
      if(res.status===403)toast('Keine Berechtigung, Finanzen anzusehen.');
      else toast('Finanzen konnten nicht geladen werden.');
      return [];
    }
    const data=await res.json();
    return data.entries||[];
  }catch(_e){toast('Server nicht erreichbar.');return [];}
}

function financeSums(){
  const laufend=financeEntries.filter(e=>e.frequenz!=='einmalig');
  const ausgabenMonatlich=laufend.filter(e=>e.kind==='ausgabe').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0);
  const einnahmenMonatlich=laufend.filter(e=>e.kind==='einnahme').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0);
  return {ausgabenMonatlich,einnahmenMonatlich,bilanz:einnahmenMonatlich-ausgabenMonatlich};
}

function financeRowActions(entry){
  return `<button type="button" class="btn light" onclick="window.__financeEdit('${escAttr(entry.id)}')">Bearbeiten</button> <button type="button" class="btn danger" onclick="window.__financeDelete('${escAttr(entry.id)}')">Löschen</button>`;
}

function kontoLabel(k){return k==='privat'?'Privat':'Geschäftlich'}

/* Punkt 4 (Stufe 2): Getrennt bleibt, was sich in den Spalten wirklich unterscheidet -
   laufend gegen einmalig. Zusammengelegt wird Einnahme gegen Ausgabe: dort waren die Felder
   identisch, nur die Richtung war eine andere. Die steht jetzt als Marke in der Spalte „Art".
   Das DATENMODELL bleibt unangetastet: jeder Eintrag behaelt sein Feld `kind`. Excel-Export
   und Rechnungslegung haengen daran - hier wird ausschliesslich die Anzeige zusammengelegt. */
function financeArtChip(e){
  const ein=!!(e&&e.kind==='einnahme');
  return `<span class="finance-art-chip ${ein?'finance-art-einnahme':'finance-art-ausgabe'}">${ein?'Einnahme':'Ausgabe'}</span>`;
}

function financeLaufendTableHTML(){
  const rows=financeEntries.filter(e=>e.frequenz!=='einmalig');
  const body=rows.length?rows.map(e=>`<tr>
    <td>${financeArtChip(e)}</td><td>${esc(e.posten)}${financePersonChip(e)}</td><td>${esc(e.partner)}</td><td>${FREQUENZ_LABELS[e.frequenz]||esc(e.frequenz)}</td>
    <td>${fmtEuro(e.summeGesamt)}</td><td>${fmtEuro(e.summeMonatlich)}</td><td>${kontoLabel(e.konto)}</td><td style="white-space:nowrap">${financeRowActions(e)}</td>
  </tr>`).join(''):`<tr><td colspan="8" class="calmini-agenda-empty">Keine Einträge.</td></tr>`;
  return `<table><thead><tr><th>Art</th><th>Posten</th><th>Empfänger/Sender</th><th>Frequenz</th><th>Summe insgesamt</th><th>Summe monatlich</th><th>Konto</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
}

function financeEinmaligTableHTML(){
  const rows=financePlanEinmalig();
  const body=rows.length?rows.map(e=>`<tr>
    <td>${financeArtChip(e)}</td><td>${esc(e.posten)}${financePersonChip(e)}</td><td>${esc(e.partner)}</td><td>${fmtEuro(e.summeGesamt)}</td><td>${esc(e.datum||'')}</td><td>${kontoLabel(e.konto)}</td><td style="white-space:nowrap">${financeRowActions(e)}</td>
  </tr>`).join(''):`<tr><td colspan="7" class="calmini-agenda-empty">Keine Einträge.</td></tr>`;
  return `<table><thead><tr><th>Art</th><th>Posten</th><th>Empfänger/Sender</th><th>Summe insgesamt</th><th>Datum</th><th>Konto</th><th></th></tr></thead><tbody>${body}</tbody></table>`;
}

/* Personen-Feld an Personalkosten-Posten (Etappe 3, 29.08.2026). NUR wer Klarnamen sehen darf,
   darf auch ZUORDNEN - wer zuordnet, kennt die Zuordnung zwangslaeufig; ohne das Recht koennte
   jede Person mit Bearbeitungsrecht die Pseudonyme per Probezuordnung entschluesseln (der
   Server erzwingt dieselbe Schranke, hier verschwindet nur das Feld). Lokal gibt es kein
   Register - das Feld ist ein Online-Baustein. */
function financeDarfPersonen(){
  const u=window.__currentUser||{};
  return window.__appMode==='online'&&!!(u.isAdmin||u.canFinancePersonNames);
}
function financePersonFeldHTML(e){
  if(!financeDarfPersonen()){
    /* Bestehende Zuordnung wenigstens ZEIGEN (als Pseudonym), damit beim Bearbeiten klar ist,
       dass eine da ist - der Server laesst sie beim Speichern unangetastet. */
    return (e&&e.personKennung)?`<div class="review-field"><label>Person</label><input value="${escAttr(e.personKennung)}" disabled title="Personen-Zuordnung – zum Ändern wird das Recht „Personalkosten: Klarnamen sehen“ benötigt"></div>`:'';
  }
  return `<div class="review-field"><label>Person (z. B. bei Gehältern)</label>
    <select id="financeFormPerson" disabled data-vorher="${escAttr(e&&e.personId||'')}"><option value="">— keine —</option></select>
  </div>`;
}
async function financePersonenFuellen(){
  const sel=document.getElementById('financeFormPerson');
  if(!sel)return;
  const gewaehlt=sel.getAttribute('data-vorher')||'';
  let personen=[];
  try{personen=(window.__qmGatherPersons&&await window.__qmGatherPersons())||[];}catch(_e){}
  /* Nur aktive INTERNE mit Kennung - die Kennung ist das Pseudonym, ohne sie lehnt der Server
     die Zuordnung ohnehin ab (mit Hinweis auf den Bereich Personen). */
  const waehlbar=personen.filter(p=>p.aktiv!==false&&p.art!=='extern'&&String(p.maKennung||'').trim());
  sel.innerHTML='<option value="">— keine —</option>'+waehlbar.map(p=>
    `<option value="${escAttr(p.key)}"${p.key===gewaehlt?' selected':''}>${esc(p.name)} (${esc(p.maKennung)})</option>`).join('');
  if(gewaehlt&&![...sel.options].some(o=>o.value===gewaehlt))
    sel.insertAdjacentHTML('beforeend',`<option value="${escAttr(gewaehlt)}" selected>Frühere Person</option>`);
  /* Erst jetzt bedienbar (Bugjagd 30.08.2026): das Select startet disabled - wer VOR dem
     asynchronen Befuellen speicherte, schickte sonst ein leeres personId mit und entfernte
     die bestehende Zuordnung stillschweigend. */
  sel.disabled=false;sel.dataset.geladen='1';
}
/* Anzeige in den Tabellen: mit Recht der Klarname, ohne Recht NUR die Kennung - der Server
   liefert je Betrachter genau eines davon. */
function financePersonChip(e){
  if(!e)return '';
  const text=e.personName?`${e.personName}${e.personKennung?' ('+e.personKennung+')':''}`:(e.personKennung||'');
  return text?` <span class="finance-person-chip" title="Personen-Zuordnung dieses Postens">${esc(text)}</span>`:'';
}
function financeFormHTML(){
  const e=financeFormEditId?financeEntries.find(x=>x.id===financeFormEditId):null;
  const kind=e?e.kind:'ausgabe',frequenz=e?e.frequenz:financeFormNeuFrequenz;
  return `<div class="finance-form">
    <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
      <div class="review-field"><label>Art</label><select id="financeFormKind"><option value="ausgabe" ${kind==='ausgabe'?'selected':''}>Ausgabe</option><option value="einnahme" ${kind==='einnahme'?'selected':''}>Einnahme</option></select></div>
      <div class="review-field"><label>Posten</label><input id="financeFormPosten" value="${escAttr(e?e.posten:'')}"></div>
      <div class="review-field"><label>Geldempfänger/-sender</label><input id="financeFormPartner" value="${escAttr(e?e.partner:'')}"></div>
      <div class="review-field"><label>Konto</label><select id="financeFormKonto"><option value="geschaeftlich" ${(!e||e.konto==='geschaeftlich')?'selected':''}>Geschäftlich</option><option value="privat" ${e&&e.konto==='privat'?'selected':''}>Privat</option></select></div>
      <div class="review-field"><label>Zahlungsfrequenz</label><select id="financeFormFrequenz" onchange="window.__financeFrequenzChange(this.value)"><option value="monatlich" ${frequenz==='monatlich'?'selected':''}>Monatlich</option><option value="jaehrlich" ${frequenz==='jaehrlich'?'selected':''}>Jährlich</option><option value="halbjaehrlich" ${frequenz==='halbjaehrlich'?'selected':''}>Halbjährlich</option><option value="einmalig" ${frequenz==='einmalig'?'selected':''}>Einmalig</option></select></div>
      <div class="review-field"><label>Summe insgesamt in €</label><input type="number" step="0.01" id="financeFormSummeGesamt" value="${e?e.summeGesamt:''}"></div>
      <div class="review-field" id="financeFormMonatlichWrap" style="display:${frequenz==='einmalig'?'none':'block'}"><label>Summe monatlich in €</label><input type="number" step="0.01" id="financeFormSummeMonatlich" value="${e&&e.summeMonatlich!=null?e.summeMonatlich:''}"></div>
      <div class="review-field" id="financeFormDatumWrap" style="display:${frequenz==='einmalig'?'block':'none'}"><label>Datum</label>${window.__dateFieldHTML('financeFormDatum',e?e.datum||'':'')}</div>
      ${financePersonFeldHTML(e)}
    </div>
    <div class="button-row" style="margin-top:8px">
      <button type="button" class="btn" onclick="window.__financeSave()">Speichern</button>
      <button type="button" class="btn secondary" onclick="window.__financeCancelForm()">Abbrechen</button>
    </div>
  </div>`;
}

window.__financeFrequenzChange=function(v){
  const monWrap=document.getElementById('financeFormMonatlichWrap'),datWrap=document.getElementById('financeFormDatumWrap');
  if(monWrap)monWrap.style.display=v==='einmalig'?'none':'block';
  if(datWrap)datWrap.style.display=v==='einmalig'?'block':'none';
};

window.__financeEdit=function(id){
  if(fpmMobile()&&fpmOwned())return fpmForm(id);
  financeFormEditId=id;
  financeFormOpen=true;
  renderFinanceModal();
};

window.__financeCancelForm=function(){
  if(FPM.form&&fpmOwned())return fpmLeave();
  financeFormEditId=null;
  financeFormOpen=false;
  renderFinanceModal();
};

/* V215: Setzer und lesender Gegenpart fuer die gemeinsame Filterleiste im Schalen-Block. */
window.__financePlanFilterYear=function(v){
  financePlanFilterJahr=v||'alle';
  renderFinanceModal();
};
window.__financePlanFilterState=function(){
  const jahre=financePlanJahre();
  const ohneDatum=financePlanOhneDatum()>0;
  const gueltig=['alle'].concat(jahre).concat(ohneDatum?['ohne']:[]);
  if(!gueltig.includes(financePlanFilterJahr))financePlanFilterJahr='alle';
  return {jahr:financePlanFilterJahr,jahre:jahre,ohneDatum:ohneDatum};
};
window.__financeNew=function(frequenzVorgabe){
  if(fpmMobile()&&fpmOwned()){FPM.tab=frequenzVorgabe==='einmalig'?'einmalig':'laufend';return fpmForm(null);}
  financeFormEditId=null;
  financeFormNeuFrequenz=(frequenzVorgabe==='einmalig')?'einmalig':'monatlich';
  financeFormOpen=true;
  renderFinanceModal();
};

window.__financeSave=async function(){
  if(FPM.form&&fpmOwned())return fpmSave();
  const kind=document.getElementById('financeFormKind').value;
  const posten=document.getElementById('financeFormPosten').value.trim();
  const partner=document.getElementById('financeFormPartner').value.trim();
  const frequenz=document.getElementById('financeFormFrequenz').value;
  const summeGesamt=document.getElementById('financeFormSummeGesamt').value;
  const summeMonatlich=document.getElementById('financeFormSummeMonatlich')?.value ?? '';
  const datum=window.__dateFieldValue('financeFormDatum');
  const konto=document.getElementById('financeFormKonto').value;
  if(!posten){toast('Posten erforderlich.');return}
  const payload={kind,posten,partner,frequenz,summeGesamt,summeMonatlich:frequenz==='einmalig'?null:summeMonatlich,datum:frequenz==='einmalig'?datum:null,konto};
  /* Personen-Feld nur mitsenden, wenn es gerendert war (Recht + online) - sonst laesst der
     Server die bestehende Zuordnung unangetastet. */
  const personSel=document.getElementById('financeFormPerson');
  if(personSel&&personSel.dataset.geladen==='1')payload.personId=personSel.value||null;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.financeEntries;
    const norm={...payload,summeGesamt:Number(payload.summeGesamt)||0,summeMonatlich:payload.summeMonatlich!=null&&payload.summeMonatlich!==''?Number(payload.summeMonatlich):null};
    if(financeFormEditId){
      const idx=list.findIndex(x=>x.id===financeFormEditId);
      if(idx>=0)list[idx]={...list[idx],...norm};
    }else{
      list.push({id:window.newBueroLocalId(),...norm});
    }
    window.saveBueroLocal();
    toast('Gespeichert.');
    financeFormEditId=null;
    financeFormOpen=false;
    await renderFinanceModal();
    return;
  }
  try{
    const url=financeFormEditId?`/api/finance/entries/${encodeURIComponent(financeFormEditId)}`:'/api/finance/entries';
    const res=await fetch(url,{method:financeFormEditId?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!res.ok){toast('Speichern fehlgeschlagen.');return}
    toast('Gespeichert.');
    financeFormEditId=null;
    financeFormOpen=false;
    await renderFinanceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

window.__financeDelete=async function(id){
  if(fpmMobile()&&fpmOwned())return fpmDelete(id);
  if(!confirm('Diesen Finanzeintrag wirklich löschen?'))return;
  if(window.isBueroLocalMode&&window.isBueroLocalMode()){
    const list=window.bueroLocal.financeEntries;
    const idx=list.findIndex(x=>x.id===id);
    if(idx>=0)list.splice(idx,1);
    window.saveBueroLocal();
    toast('Gelöscht.');
    await renderFinanceModal();
    return;
  }
  try{
    const res=await fetch(`/api/finance/entries/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
    if(!res.ok){toast('Löschen fehlgeschlagen.');return}
    toast('Gelöscht.');
    await renderFinanceModal();
  }catch(_e){toast('Server nicht erreichbar.');}
};

async function renderFinanceModal(){
  if(fpmMobile()||(FPM.form&&fpmOwned())){if(FPM.form)return fpmRenderForm();if(fpmOwned())return fpmRefresh();return fpmOpen();}
  // Auf dem Telefon ist das Anlegen/Bearbeiten eines Postens eine eigenstaendige Vollbildmaske
  // (Nutzerwunsch: ohne Scrollen bedienbar). Gleiche Mechanik wie bei den Ausgangsrechnungen:
  // eine Klasse am #modal, den Rest erledigt das Mobil-CSS. Am Schreibtisch aendert sich nichts.
  document.getElementById('modal').classList.toggle('finance-mobile-form-open',
    financeFormOpen&&document.documentElement.classList.contains('mobile-online-active'));
  document.getElementById('modalTitle').textContent='Finanzen';
  document.getElementById('modalBody').innerHTML='<div class="calmini-agenda-empty">Lädt …</div>';
  financeEntries=await fetchFinanceEntries();
  const sums=financeSums();
  document.getElementById('modalBody').innerHTML=`<div class="finance-view">
    <div class="button-row" style="margin-bottom:10px">
      <!-- Punkt 4: Der Knopf zum Anlegen steht jetzt an jeder der beiden Tabellen selbst -
           dort ist auch zu sehen, in welche von beiden der neue Posten kommt. -->
      <button type="button" class="btn light" onclick="window.__financeExport()">Als Excel exportieren</button>
      <button type="button" class="btn light" onclick="window.openFinanceDetailModal?.()">Detailliste (Buchhaltung)</button>
      <button type="button" class="btn light" onclick="window.openOfficeBankingModal?.()">Bürokonten (Banking)</button>
    </div>
    <div id="financeFormArea">${financeFormOpen?financeFormHTML():''}</div>
    <div class="modal-scroll">
    <div class="finance-balance-row">
      <span>Gesamtsumme Ausgabe monatlich: ${fmtEuro(sums.ausgabenMonatlich)}</span>
      <span>Gesamtsumme Einnahmen monatlich: ${fmtEuro(sums.einnahmenMonatlich)}</span>
      <span>Monatliche Gesamtbilanz: ${fmtEuro(sums.bilanz)}</span>
    </div>
    <div class="finance-block finance-planung-block">
      <div class="finance-planung-kopf"><h4>1. Laufende Posten</h4>
        <button type="button" class="btn light" onclick="window.__financeNew('monatlich')">+ Neuer Posten</button>
        ${financePlanFilterJahr==='alle'?'':'<span class="finance-planung-hinweis">gelten in jedem Jahr – vom Jahresfilter unberührt</span>'}</div>
      ${financeLaufendTableHTML()}
    </div>
    <div class="finance-block finance-planung-block">
      <div class="finance-planung-kopf"><h4>2. Einmalige Posten${financePlanFilterJahr==='alle'?'':(financePlanFilterJahr==='ohne'?' ohne Datum':' '+esc(financePlanFilterJahr))}</h4>
        <button type="button" class="btn light" onclick="window.__financeNew('einmalig')">+ Neuer Posten</button></div>
      ${financeEinmaligTableHTML()}
    </div>
    </div>
  </div>`;
  /* Das Personen-Feld startet leer und wird asynchron aus dem Register befuellt - blockiert
     das Modal nicht und haelt die gewaehlte Person ueber data-vorher fest. */
  try{financePersonenFuellen();}catch(_e){}
}

window.openFinanceModal=function(){
  if(fpmMobile())return fpmOpen();
  document.getElementById('modal').classList.remove('hidden');
  renderFinanceModal();
};

// Export-Strategie identisch zu window.__buExport (siehe betreuungsuebersicht-script-v1): leere
// Vorlage laden, NUR Datenzellen befuellen (Formelzellen E23/M23/E25 NIE anfassen), ZIP neu bauen.
window.__financeExport=async function(){
  try{
    const res=await fetch('/api/templates/finanzen',{credentials:'same-origin'});
    if(!res.ok)throw new Error('Leere Vorlage konnte nicht geladen werden.');
    const buf=await res.arrayBuffer();
    const file=new File([buf],'Finanzen.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const book=await XLSX.workbook(file);
    const sh=book.sheets.find(s=>norm(s.name).includes('finanzen'))||book.sheets[0];
    if(!sh?.path)throw new Error('Tabellenblatt wurde in der Vorlage nicht gefunden.');
    const source=await book.archive.read(sh.path);
    if(!source)throw new Error('Tabellenblatt konnte nicht gelesen werden.');
    const doc=new DOMParser().parseFromString(new TextDecoder().decode(source),'application/xml');
    if(doc.querySelector('parsererror'))throw new Error('XML der Vorlage ist ungültig.');
    phase4SetCell(doc,2,'B',new Date().toLocaleDateString('de-DE'),false);
    const writeBlock=(rows,startRow,maxRow,cols)=>{
      rows.slice(0,maxRow-startRow+1).forEach((e,i)=>{
        const rn=startRow+i;
        cols.forEach((colInfo,ci)=>phase4SetCell(doc,rn,colInfo.col,colInfo.value(e)||'',false));
      });
    };
    writeBlock(financeEntries.filter(e=>e.kind==='ausgabe'&&e.frequenz!=='einmalig'),6,20,[
      {col:'A',value:e=>e.posten},{col:'B',value:e=>e.partner},{col:'C',value:e=>FREQUENZ_LABELS[e.frequenz]},
      {col:'D',value:e=>e.summeGesamt},{col:'E',value:e=>e.summeMonatlich}
    ]);
    writeBlock(financeEntries.filter(e=>e.kind==='einnahme'&&e.frequenz!=='einmalig'),6,18,[
      {col:'I',value:e=>e.posten},{col:'J',value:e=>e.partner},{col:'K',value:e=>FREQUENZ_LABELS[e.frequenz]},
      {col:'L',value:e=>e.summeGesamt},{col:'M',value:e=>e.summeMonatlich}
    ]);
    writeBlock(financeEntries.filter(e=>e.kind==='ausgabe'&&e.frequenz==='einmalig'),29,43,[
      {col:'A',value:e=>e.posten},{col:'B',value:e=>e.partner},{col:'C',value:e=>FREQUENZ_LABELS[e.frequenz]},
      {col:'D',value:e=>e.summeGesamt},{col:'E',value:e=>e.datum}
    ]);
    writeBlock(financeEntries.filter(e=>e.kind==='einnahme'&&e.frequenz==='einmalig'),29,43,[
      {col:'I',value:e=>e.posten},{col:'J',value:e=>e.partner},{col:'K',value:e=>FREQUENZ_LABELS[e.frequenz]},
      {col:'L',value:e=>e.summeGesamt},{col:'M',value:e=>e.datum}
    ]);
    const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+new XMLSerializer().serializeToString(doc).replace(/^<\?xml[^>]*\?>/,'');
    const replacements=new Map([[sh.path,new TextEncoder().encode(xml)]]),entries=[];
    for(const name of Object.keys(book.archive.entries)){const data=replacements.get(name)||await book.archive.read(name);if(data)entries.push({name,data})}
    const zip=phase4ZipStore(entries);
    const filename=(function(){try{if(typeof window.__fnTplName==='function'){const n=window.__fnTplName('finanzenXlsx',{});if(n)return n+'.xlsx';}}catch(_e){}return `${fileTimestamp()} Finanzen.xlsx`;})();
    const url=URL.createObjectURL(new Blob([zip],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    toast('Finanzen exportiert.');
  }catch(e){console.error(e);toast('Export fehlgeschlagen: '+(e.message||e));}
};


/* Mobile Büroplanung: dieselben Posten, Zuordnungen und Speicherwege in eigenständigen Ansichten. */
const FPM={root:null,tab:'laufend',screen:'list',query:'',search:false,kind:'alle',konto:'alle',partner:'alle',frequency:'alle',person:'alle',sort:'original',limit:60,id:null,form:null,guard:null,busy:false,loading:false,loaded:false,error:'',pending:false,seq:0,baseline:''};
function fpmMobile(){return !!window.__mobileUI&&document.documentElement.classList.contains('mobile-online-active')}
function fpmOwned(){return !!FPM.root?.isConnected&&!!FPM.root.closest('#modal:not(.hidden)')}
function fpmRight(key){return !!window.isBueroLocalMode?.()||(typeof permissionValue==='function'?permissionValue(window.__currentUser,key):!!window.__currentUser?.isAdmin||window.__currentUser?.['can'+key[0].toUpperCase()+key.slice(1)]!==false)}
function fpmWrite(){return !window.__mwReadOnly&&fpmRight('editFinance')&&fpmRight('viewFinance')&&!FPM.loading&&!FPM.error}
function fpmN(tag,cls,text){return window.__mobileUI.node(tag,cls,text)}
function fpmB(label,onClick,extra={}){return window.__mobileUI.button({label,onClick,...extra})}
function fpmPerson(e){return financeDarfPersonen()&&e.personName?[e.personName,e.personKennung].filter(Boolean).join(' · '):e.personKennung||''}
function fpmDate(v){return /^\d{4}-\d{2}-\d{2}/.test(v||'')?v.slice(8,10)+'.'+v.slice(5,7)+'.'+v.slice(0,4):v||'—'}
function fpmRows(tab=FPM.tab){const q=FPM.query.toLocaleLowerCase('de').trim();return financeEntries.filter(e=>(tab==='einmalig'?e.frequenz==='einmalig'&&(financePlanFilterJahr==='alle'||(financePlanFilterJahr==='ohne'?!financePlanJahr(e):financePlanJahr(e)===financePlanFilterJahr)):e.frequenz!=='einmalig')&&(FPM.kind==='alle'||e.kind===FPM.kind)&&(FPM.konto==='alle'||e.konto===FPM.konto)&&(FPM.partner==='alle'||e.partner===FPM.partner)&&(tab==='einmalig'||FPM.frequency==='alle'||e.frequenz===FPM.frequency)&&(FPM.person==='alle'||fpmPerson(e)===FPM.person)&&(!q||[e.posten,e.partner,e.datum,FREQUENZ_LABELS[e.frequenz],fpmPerson(e),kontoLabel(e.konto)].some(v=>String(v||'').toLocaleLowerCase('de').includes(q)))).sort((a,b)=>FPM.sort==='amount'?Number(b.frequenz==='einmalig'?b.summeGesamt:b.summeMonatlich)-Number(a.frequenz==='einmalig'?a.summeGesamt:a.summeMonatlich):FPM.sort==='name'?String(a.posten||'').localeCompare(String(b.posten||''),'de'):FPM.sort==='date'?String(b.datum||'').localeCompare(String(a.datum||'')):0)}
function fpmMount(opt){window.__bfBeenden?.();const v=window.__mobileUI.mount('finance',window.__mobileUI.createView(opt),'finance-view finance-mobile-view');FPM.root=v.root;FPM.root.dataset.financeScreen=FPM.screen;document.getElementById('modal').classList.remove('finance-mobile-form-open');return v}
function fpmNotice(parent,text,retry){const n=fpmN('div','fpm-notice',text);n.setAttribute('role','status');if(retry)n.append(fpmB('Erneut laden',retry));parent.append(n);return n}
function fpmReset(){FPM.guard?.release();FPM.guard=null;FPM.form=null;financeFormOpen=false;financeFormEditId=null}
function fpmLeave(){const next=()=>{FPM.screen=FPM.id&&financeEntries.some(e=>e.id===FPM.id)?'detail':'list';fpmRender();if(FPM.pending)fpmRefresh()};if(FPM.guard)return FPM.guard.leave(next);fpmReset();next()}
function fpmGo(screen,id){if(FPM.busy)return;FPM.screen=screen;if(id!==undefined)FPM.id=id;fpmRender()}
function fpmRender(){if(FPM.form)return fpmRenderForm();if(!fpmMobile())return;if(FPM.screen==='detail')return fpmDetail();return fpmList()}
function fpmList(){const ui=window.__mobileUI,body=fpmN('div','fpm-list'),v=fpmMount({title:'Finanzen',subtitle:'Büroplanung',body,actions:[{label:'Finanzen durchsuchen',icon:'search',iconOnly:true,onClick:()=>{FPM.search=!FPM.search;fpmList();if(FPM.search)FPM.root.querySelector('[type=search]')?.focus()}},{label:'Finanzen filtern',icon:'filter',iconOnly:true,onClick:fpmFilter},{label:'Finanzaktionen',icon:'more',iconOnly:true,onClick:fpmMenu}],footer:fpmWrite()?[{label:'Posten hinzufügen',icon:'plus',primary:true,onClick:()=>fpmForm(null)}]:[]});
 if(FPM.error)fpmNotice(body,FPM.error+(FPM.loaded?' Der zuletzt geladene Stand bleibt sichtbar.':''),fpmRefresh);if(FPM.loading)fpmNotice(body,'Büroposten werden geladen …');
 const tabs=fpmN('nav','fpm-tabs');tabs.setAttribute('aria-label','Büroplanung');for(const [id,label] of [['laufend','Laufend'],['einmalig','Einmalig'],['bilanz','Bilanz']]){const b=fpmB(label,()=>{FPM.tab=id;FPM.limit=60;fpmList()});b.setAttribute('aria-pressed',String(FPM.tab===id));tabs.append(b)}body.append(tabs);
 const sums=financeSums(),sum=fpmN('div','fpm-summary');sum.append(fpmN('small','','Monatsbilanz · alle laufenden Posten'),fpmN('strong','',FPM.loaded?fmtEuro(sums.bilanz):'—'));const pair=fpmN('div','fpm-totals');for(const [label,n] of [['Einnahmen',sums.einnahmenMonatlich],['Ausgaben',sums.ausgabenMonatlich]]){const el=fpmN('div');el.append(fpmN('small','',label),fpmN('b','',FPM.loaded?fmtEuro(n):'—'));pair.append(el)}sum.append(pair);body.append(sum);
 if(FPM.tab==='bilanz'){fpmNotice(body,'Die Monatsbilanz verwendet die gespeicherten Monatsbeträge aller laufenden Posten. Einmalige Posten und Listenfilter verändern diese Bilanz nicht.');for(const kind of ['einnahme','ausgabe'])body.append(ui.section(kind==='einnahme'?'Laufende Einnahmen':'Laufende Ausgaben',financeEntries.filter(e=>e.frequenz!=='einmalig'&&e.kind===kind).map(e=>[e.posten||'Ohne Bezeichnung',fmtEuro(e.summeMonatlich)])));const once=financeEntries.filter(e=>e.frequenz==='einmalig'),income=once.filter(e=>e.kind==='einnahme').reduce((n,e)=>n+Number(e.summeGesamt||0),0),expenses=once.filter(e=>e.kind==='ausgabe').reduce((n,e)=>n+Number(e.summeGesamt||0),0);body.append(ui.section('Einmalige Posten · gesamter Bestand',[['Einnahmen',fmtEuro(income)],['Ausgaben',fmtEuro(expenses)],['Saldo',fmtEuro(income-expenses)]]));return v}
 if(FPM.search||FPM.query){const wrap=fpmN('div','fpm-search'),input=fpmN('input');input.type='search';input.value=FPM.query;input.placeholder='Posten, Partner, Person …';input.setAttribute('aria-label','Finanzen durchsuchen');input.oninput=()=>{FPM.query=input.value;FPM.limit=60;fill()};wrap.append(input,fpmB('Suche löschen',()=>{FPM.query='';input.value='';fill();input.focus()},{icon:'close',iconOnly:true}));body.append(wrap)}
 const count=fpmN('div','fpm-count'),list=fpmN('div','fpm-rows');body.append(count,list);function fill(){const rows=fpmRows();count.textContent=rows.length+' Posten in Auswahl'+(FPM.tab==='laufend'?' · gelten in jedem Jahr':'');list.replaceChildren();if(!rows.length&&!FPM.loading)list.append(fpmN('p','fpm-empty','Keine Posten in dieser Auswahl.'));for(const e of rows.slice(0,FPM.limit)){const b=fpmN('button','fpm-row');b.type='button';b.dataset.financeId=e.id;b.onclick=()=>fpmGo('detail',e.id);const top=fpmN('div','fpm-row-top');top.append(fpmN('strong','',e.posten||'Ohne Bezeichnung'),fpmN('b','',(e.kind==='einnahme'?'+':'−')+fmtEuro(FPM.tab==='einmalig'?e.summeGesamt:e.summeMonatlich)));b.append(top,fpmN('span','',[(e.kind==='einnahme'?'Einnahme':'Ausgabe'),kontoLabel(e.konto),fpmPerson(e)].filter(Boolean).join(' · ')),fpmN('p','',e.partner||'Kein Empfänger/Sender'),fpmN('small','',FPM.tab==='einmalig'?fpmDate(e.datum):(FREQUENZ_LABELS[e.frequenz]||e.frequenz)+' · Gesamt '+fmtEuro(e.summeGesamt)));list.append(b)}if(rows.length>FPM.limit)list.append(fpmB('Weitere '+Math.min(60,rows.length-FPM.limit)+' anzeigen',()=>{FPM.limit+=60;fill()}))}fill();return v}
function fpmFilter(){const ui=window.__mobileUI,d={kind:FPM.kind,konto:FPM.konto,partner:FPM.partner,frequency:FPM.frequency,person:FPM.person,sort:FPM.sort,year:financePlanFilterJahr},body=fpmN('div');function draw(){body.replaceChildren();const field=(key,label,opts)=>ui.field(body,label,opts,d[key],v=>d[key]=v),values=key=>[...new Set(financeEntries.map(key).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de')).map(x=>[x,x]);field('kind','Art',[['alle','Alle Arten'],['einnahme','Einnahmen'],['ausgabe','Ausgaben']]);field('konto','Kontoart',[['alle','Alle Kontoarten'],['geschaeftlich','Geschäftlich'],['privat','Privat']]);field('partner','Empfänger / Sender',[['alle','Alle Partner'],...values(e=>e.partner)]);if(FPM.tab==='einmalig')field('year','Zeitraum',[['alle','Alle Jahre'],...financePlanJahre().map(y=>[y,y]),['ohne','Ohne Datum']]);else field('frequency','Zahlungsfrequenz',[['alle','Alle Frequenzen'],...Object.entries(FREQUENZ_LABELS).filter(([id])=>id!=='einmalig')]);const people=values(fpmPerson);if(people.length)field('person','Person',[['alle','Alle Personen'],...people]);field('sort','Sortierung',[['original','Reihenfolge der Erfassung'],['name','Posten A–Z'],['amount','Höchster Betrag zuerst'],...(FPM.tab==='einmalig'?[['date','Neuestes Datum zuerst']]:[])]);if(FPM.tab==='bilanz')fpmNotice(body,'Diese Filter gelten für die Postenlisten. Die Gesamtbilanz bleibt unverändert.')}draw();ui.openFilter({title:'Finanzen filtern',content:body,onReset:()=>{Object.assign(d,{kind:'alle',konto:'alle',partner:'alle',frequency:'alle',person:'alle',sort:'original',year:'alle'});draw()},onApply:()=>{financePlanFilterJahr=d.year;for(const k of ['kind','konto','partner','frequency','person','sort'])FPM[k]=d[k];if(FPM.tab==='einmalig')FPM.frequency='alle';FPM.limit=60;fpmList()}})}
function fpmMenu(){window.__mobileUI.openSheet('Finanzaktionen',body=>{body.classList.add('mobile-module-menu');const add=(text,run)=>body.append(fpmB(text,()=>{window.__mobileUI.closeSheet();run()}));add('Buchhaltung öffnen',()=>window.openFinanceDetailModal());if(fpmRight('viewBankData'))add('Bürokonten öffnen',()=>window.openOfficeBankingModal());add('Büroübersicht und Controlling',()=>window.openBueroFinanzenModal('uebersicht'));add('Excel · vollständige Postenliste',fpmExport);add('Excel · bestehende Vorlage',()=>{if(financeEntries.length>13&&!confirm('Die bestehende Excel-Vorlage hat feste Zeilengrenzen (13–15 Posten je Bereich). Für den gesamten Bestand verwenden Sie die vollständige Postenliste. Vorlage trotzdem erzeugen?'))return;window.__financeExport()});add('Aktualisieren',fpmRefresh)})}
function fpmDetail(){const e=financeEntries.find(x=>x.id===FPM.id);if(!e){FPM.screen='list';return fpmList()}const entries=[['Art',e.kind==='einnahme'?'Einnahme':'Ausgabe'],['Posten',e.posten],['Empfänger / Sender',e.partner],['Kontoart',kontoLabel(e.konto)],['Zahlungsfrequenz',FREQUENZ_LABELS[e.frequenz]||e.frequenz],['Gesamtbetrag',fmtEuro(e.summeGesamt)],[e.frequenz==='einmalig'?'Datum':'Monatlicher Betrag',e.frequenz==='einmalig'?fpmDate(e.datum):fmtEuro(e.summeMonatlich)]];if(fpmPerson(e))entries.push(['Person',fpmPerson(e)]);const body=fpmN('div','fpm-detail');body.append(window.__mobileUI.section('Büroposten',entries));return fpmMount({title:'Posten',subtitle:'Büroplanung',kind:'detail',onBack:()=>fpmGo('list'),body,footer:fpmWrite()?[{label:'Bearbeiten',icon:'edit',onClick:()=>fpmForm(e.id)},{label:'Löschen',icon:'trash',onClick:()=>fpmDelete(e.id)}]:[]})}
function fpmForm(id,adopt){if(!fpmWrite()||FPM.busy)return;FPM.seq++;FPM.id=id;FPM.screen='form';financeFormEditId=id;financeFormOpen=true;financeFormNeuFrequenz=FPM.tab==='einmalig'?'einmalig':'monatlich';FPM.baseline=JSON.stringify(financeEntries.find(e=>e.id===id)||null);const box=fpmN('div');box.innerHTML=financeFormHTML();const form=adopt||box.firstElementChild;FPM.form=form;form.classList.add('fpm-form');form.querySelector('.button-row')?.remove();for(const wrap of form.querySelectorAll('.review-field')){const field=wrap.querySelector('input,select,textarea'),label=wrap.querySelector('label');if(field?.id&&label)label.htmlFor=field.id;if(field?.type==='number')field.inputMode='decimal'}form.querySelector('#financeFormPosten').required=true;const fields=[...form.querySelectorAll('.review-grid>.review-field')];fields[0]?.before(fpmN('h3','fpm-form-title','Posten und Zuordnung'));fields[4]?.before(fpmN('h3','fpm-form-title','Betrag und Zeitraum'));fpmRenderForm();const adopted=adopt?[...form.querySelectorAll('input,select,textarea')].map(e=>[e,e.value]):[];for(const [e] of adopted){const base=box.querySelector('#'+e.id);if(base)e.value=base.value}FPM.guard=window.__mobileUI.guardForm({root:form,discard:fpmReset});for(const [e,value] of adopted)e.value=value;fpmPeople(form)}
async function fpmPeople(form){const select=form.querySelector('#financeFormPerson');if(!select||select.dataset.geladen==='1')return;const chosen=select.dataset.vorher||'';try{if(typeof window.__qmGatherPersons!=='function')throw new Error('Personenregister nicht erreichbar.');const people=await window.__qmGatherPersons();if(FPM.form!==form)return;const guard=FPM.guard,pristine=!guard?.dirty();select.replaceChildren(new Option('— keine —',''));for(const p of people||[])if(p.aktiv!==false&&p.art!=='extern'&&String(p.maKennung||'').trim())select.add(new Option(p.name+' ('+p.maKennung+')',p.key));if(chosen&&![...select.options].some(o=>o.value===chosen))select.add(new Option('Frühere Person',chosen));select.value=chosen;select.disabled=false;select.dataset.geladen='1';if(pristine)guard?.accept()}catch(error){if(FPM.form===form)fpmNotice(form,'Die Personenauswahl konnte nicht geladen werden. Die vorhandene Zuordnung bleibt erhalten.',()=>fpmPeople(form))}}
function fpmRenderForm(){if(!FPM.form)return;fpmMount({title:financeFormEditId?'Posten bearbeiten':'Neuer Posten',subtitle:'Büroplanung · Noch nicht gespeichert',kind:'form',onBack:fpmLeave,body:FPM.form,footer:[{label:'Abbrechen',onClick:fpmLeave},{label:'Speichern',icon:'check',primary:true,onClick:fpmSave}]});FPM.guard?.activate()}
function fpmPayload(){const get=id=>FPM.form.querySelector('#'+id)?.value??'',frequency=get('financeFormFrequenz'),payload={kind:get('financeFormKind'),posten:get('financeFormPosten').trim(),partner:get('financeFormPartner').trim(),konto:get('financeFormKonto'),frequenz:frequency,summeGesamt:get('financeFormSummeGesamt'),summeMonatlich:frequency==='einmalig'?null:get('financeFormSummeMonatlich'),datum:frequency==='einmalig'?window.__dateFieldValue('financeFormDatum'):null};const person=FPM.form.querySelector('#financeFormPerson');if(person?.dataset.geladen==='1'&&financeDarfPersonen())payload.personId=person.value||null;for(const key of ['summeGesamt','summeMonatlich'])if(payload[key]!=null&&payload[key]!==''&&!Number.isFinite(Number(payload[key])))throw new Error('Bitte gültige Beträge eingeben.');if(!payload.posten)throw new Error('Posten erforderlich.');return payload}
async function fpmRead(){if(!fpmRight('viewFinance'))throw new Error('Keine Berechtigung für Bürofinanzen.');if(window.isBueroLocalMode?.())return (window.bueroLocal.financeEntries||[]).map(e=>({...e}));const res=await fetch('/api/finance/entries',{credentials:'same-origin'});if(!res.ok)throw new Error(res.status===403?'Keine Berechtigung für Bürofinanzen.':'Büroposten konnten nicht geladen werden.');const data=await res.json();if(!Array.isArray(data.entries))throw new Error('Die Postenliste konnte nicht gelesen werden.');return data.entries}
async function fpmPersist(method,id,payload,baseline){if(!fpmRight('editFinance')||window.__mwReadOnly)throw new Error('Keine Berechtigung zum Bearbeiten.');if(id){const latest=(await fpmRead()).find(e=>e.id===id);if(!latest||JSON.stringify(latest)!==baseline)throw new Error('Dieser Posten wurde zwischenzeitlich geändert oder gelöscht. Ihre Eingaben bleiben erhalten.')}if(!fpmRight('editFinance')||window.__mwReadOnly)throw new Error('Die Bearbeitungsberechtigung hat sich geändert.');if(window.isBueroLocalMode?.()){const list=window.bueroLocal.financeEntries,index=list.findIndex(e=>e.id===id),before=list.map(e=>({...e}));try{if(method==='DELETE'){list.splice(index,1);window.saveBueroLocal();return null}const row={...(index>=0?list[index]:{id:window.newBueroLocalId()}),...payload,summeGesamt:Number(payload.summeGesamt)||0,summeMonatlich:payload.summeMonatlich==null||payload.summeMonatlich===''?null:Number(payload.summeMonatlich)};if(index>=0)list[index]=row;else list.push(row);window.saveBueroLocal();return {...row}}catch(error){window.bueroLocal.financeEntries=before;throw error}}const res=await fetch('/api/finance/entries'+(id?'/'+encodeURIComponent(id):''),{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});if(!res.ok){let msg='Änderung konnte nicht gespeichert werden.';try{msg=(await res.json()).error||msg}catch(_){}throw new Error(msg)}let data={};try{data=await res.json()}catch(_){}if(data.personHinweis)toast(data.personHinweis);return method==='DELETE'?null:data.entry||{...payload,id:id||''}}
function fpmError(error){const body=FPM.form||FPM.root?.querySelector('.mobile-ui-body');body?.querySelector('.fpm-action-error')?.remove();if(body){const box=fpmNotice(body,error.message||'Vorgang fehlgeschlagen.');box.classList.add('fpm-action-error');box.setAttribute('role','alert');body.prepend(box);box.scrollIntoView({block:'nearest'})}toast(error.message||'Vorgang fehlgeschlagen.')}
async function fpmMutate(method,id,payload,baseline){if(FPM.busy||!fpmWrite()||!fpmOwned())return;const root=FPM.root,guard=FPM.guard||window.__mobileUI.guardForm({root}),controls=[...root.querySelectorAll('input,select,textarea,button')].map(e=>[e,e.disabled]);FPM.busy=true;guard.busy=true;controls.forEach(([e])=>e.disabled=true);root.setAttribute('aria-busy','true');let ok=false;try{const saved=await fpmPersist(method,id,payload,baseline);if(method==='DELETE')financeEntries=financeEntries.filter(e=>e.id!==id);else if(saved?.id){const i=financeEntries.findIndex(e=>e.id===saved.id);if(i<0)financeEntries.push(saved);else financeEntries[i]=saved}ok=true;fpmReset();FPM.id=saved?.id||null;FPM.screen=FPM.id?'detail':'list';financeIndicatorRender(financeEntries);toast(method==='DELETE'?'Posten gelöscht.':'Posten gespeichert.')}catch(error){fpmError(error)}finally{FPM.busy=false;guard.busy=false;controls.forEach(([e,disabled])=>e.disabled=disabled);root.removeAttribute('aria-busy');if(guard!==FPM.guard)guard.release()}if(ok){fpmRender();await fpmRefresh()}}
function fpmSave(){if(!FPM.form||FPM.busy)return;const invalid=[...FPM.form.querySelectorAll('input,select,textarea')].find(e=>!e.disabled&&!e.checkValidity());if(invalid){invalid.reportValidity();return}try{return fpmMutate(financeFormEditId?'PUT':'POST',financeFormEditId,fpmPayload(),FPM.baseline)}catch(error){fpmError(error)}}
function fpmDelete(id){if(!fpmWrite()||FPM.busy)return;const e=financeEntries.find(e=>e.id===id);if(!e||!confirm('Diesen Büroposten wirklich löschen?'))return;return fpmMutate('DELETE',id,null,JSON.stringify(e))}
async function fpmRefresh(){if(FPM.busy||FPM.form){FPM.pending=true;return}if(!fpmOwned())return;const seq=++FPM.seq;FPM.loading=true;FPM.error='';fpmRender();try{const rows=await fpmRead();if(seq!==FPM.seq||!fpmOwned()||FPM.form)return;financeEntries=rows;FPM.loaded=true;FPM.pending=false;financeIndicatorRender(rows)}catch(error){if(seq===FPM.seq&&fpmOwned())FPM.error=error.message}finally{if(seq===FPM.seq){FPM.loading=false;if(fpmOwned()&&!FPM.form)fpmRender()}}}
function fpmOpen(){if(FPM.busy)return;if(FPM.form&&fpmOwned())return fpmRenderForm();fpmReset();FPM.seq++;FPM.screen='list';FPM.id=null;FPM.loaded=false;FPM.loading=false;FPM.error='';financeEntries=[];fpmRender();return fpmRefresh()}
function fpmExport(){const rows=[['Art','Posten','Empfänger / Sender','Frequenz','Gesamtbetrag','Monatsbetrag','Datum','Kontoart','Person'],...financeEntries.map(e=>[e.kind==='einnahme'?'Einnahme':'Ausgabe',e.posten,e.partner,FREQUENZ_LABELS[e.frequenz]||e.frequenz,Number(e.summeGesamt)||0,e.summeMonatlich==null?'':Number(e.summeMonatlich),e.datum||'',kontoLabel(e.konto),fpmPerson(e)])];window.__financeMobileWorkbook?.(rows,'Büroplanung','Bueroplanung-vollstaendig.xlsx')}
let fpmSizeTimer;function fpmSize(){if(fpmSizeTimer)return;fpmSizeTimer=setTimeout(()=>{fpmSizeTimer=null;if(fpmOwned()){if(!fpmMobile()&&!FPM.form&&!FPM.busy){FPM.seq++;FPM.root=null;renderFinanceModal()}return}const original=document.querySelector('#modal:not(.hidden) #modalBody>.finance-view:not(.finance-mobile-view)');if(fpmMobile()&&original){FPM.root=original;FPM.loaded=true;if(financeFormOpen)fpmForm(financeFormEditId,original.querySelector('.finance-form'));else{FPM.screen='list';fpmRender();fpmRefresh()}}},80)}
window.addEventListener('resize',fpmSize);new MutationObserver(fpmSize).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
document.addEventListener('betreuung:office-event',event=>{if(event.detail?.area==='finance'&&fpmOwned())fpmRefresh()});window.addEventListener('mobileCaseChatReturned',()=>{FPM.guard?.activate();if(FPM.pending&&fpmOwned()&&!FPM.form)fpmRefresh()});

function financeTriggerHTML(){
  return `<button type="button" class="service-accounts-btn no-print" data-finance-menu onclick="window.openBueroFinanzenModal()"><span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path></svg></span><span>Finanzen</span></span><span class="ai-status-indicator" data-finance-status title="Finanz-Bilanz" style="margin-left:auto">•</span></button>`;
}

function installFinanceMenu(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-finance-menu]'))return;
    box.insertAdjacentHTML('beforeend',financeTriggerHTML());
  });
}
/* Bilanz-Ampel (Nutzerwunsch): grün ✓ = monatliche Einnahmen ≥ Ausgaben, rot ! = negativ,
   neutraler Punkt = keine Einträge. Wie der Lebensunterhalt-Indikator. */
function financeIndicatorRender(list){
  const els=document.querySelectorAll('[data-finance-status]');
  if(!els.length)return;
  els.forEach(el=>{
    if(list==null){el.className='ai-status-indicator';el.textContent='•';el.title='Finanz-Bilanz (noch nicht geladen)';return;}
    if(!list.length){el.className='ai-status-indicator';el.textContent='•';el.title='Keine Finanzdaten erfasst.';return;}
    const lauf=list.filter(e=>e&&e.frequenz!=='einmalig');
    const ein=lauf.filter(e=>e.kind==='einnahme').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0);
    const aus=lauf.filter(e=>e.kind==='ausgabe').reduce((a,e)=>a+(Number(e.summeMonatlich)||0),0);
    const bil=ein-aus;
    if(bil>=0){el.className='ai-status-indicator verified';el.textContent='✓';el.title='Monatliche Bilanz ausgeglichen/positiv: '+fmtEuro(bil)+' (Einnahmen '+fmtEuro(ein)+' ≥ Ausgaben '+fmtEuro(aus)+').';}
    else{el.className='ai-status-indicator error';el.textContent='!';el.title='Monatliche Ausgaben ('+fmtEuro(aus)+') übersteigen die Einnahmen ('+fmtEuro(ein)+').';}
  });
}
async function refreshFinanceIndicator(){
  if(!document.querySelector('[data-finance-status]'))return;
  let list=null;
  try{
    if(window.isBueroLocalMode&&window.isBueroLocalMode())list=(window.bueroLocal.financeEntries||[]).slice();
    else{const res=await fetch('/api/finance/entries',{credentials:'same-origin'});if(res.ok){const d=await res.json();list=d.entries||[];}}
  }catch(_e){list=null;}
  financeIndicatorRender(list);
}
window.__refreshFinanceIndicator=refreshFinanceIndicator;
/* Jede Änderung im offenen Modal zeichnet neu → Ampel gratis aus dem frisch geladenen Cache. */
const _renderFinanceModalBaseInd=renderFinanceModal;
renderFinanceModal=async function(){const r=await _renderFinanceModalBaseInd.apply(this,arguments);try{financeIndicatorRender(financeEntries)}catch(_e){}return r;};
/* Fremd-Änderung anderer Fenster (Modal ggf. zu): büroweites Ereignis → neu bewerten. */
document.addEventListener('betreuung:office-event',function(ev){try{if(ev&&ev.detail&&ev.detail.area==='finance')refreshFinanceIndicator();}catch(_e){}});
window.addEventListener('appLoginReady',()=>setTimeout(refreshFinanceIndicator,900));
setTimeout(refreshFinanceIndicator,1300);
setInterval(refreshFinanceIndicator,30000);

window.addEventListener('appLoginReady',(e)=>{
  // Nutzerwunsch Runde 10: Finanzen ist jetzt auch im Lokal-Modus nutzbar (keine granulare
  // Berechtigungspruefung dort - Lokal-Modus ist per Definition Einzelplatz-Nutzung).
  if(e.detail.mode==='online'){
    const u=window.__currentUser;
    if(u&&!u.isAdmin&&u.canViewFinance===false)return;
  }
  installFinanceMenu();
});

})();
