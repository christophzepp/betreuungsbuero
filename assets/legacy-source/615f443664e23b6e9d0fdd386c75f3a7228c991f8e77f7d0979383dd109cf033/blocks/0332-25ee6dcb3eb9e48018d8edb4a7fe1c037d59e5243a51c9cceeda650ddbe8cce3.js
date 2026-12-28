
/* ===== Runde 13: Fall-Umschalter in "Archivierte Formulare" + "Export- und Versandhistorie" =====
   Nutzerwunsch: zwischen Fällen wechseln können, ohne das Modal erst schließen und den Fall über die
   Falladministration neu öffnen zu müssen. Nur im Online-Modus sinnvoll (dort liegen mehrere Fälle
   auf dem Server; im Lokal-Modus ist genau ein Fall geladen). Umgesetzt als äußerer Wrap der bereits
   mehrfach überschriebenen Modal-Funktionen (window.openArchiveView / window.showExportHistory) -
   nach dem Rendern wird oben eine Fall-Auswahl-Leiste in #modalBody eingefügt; die Auswahl öffnet den
   gewählten Fall (openServerCase lädt dessen state) und rendert dasselbe Modal erneut. */
(function(){
'use strict';
function esc2(s){return String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
async function insertCaseSwitcher(reopenFn,kind){
  if(!window.__wieOnline())return; // Lokal: nur ein Fall geladen, kein Umschalter nötig
  const body=document.getElementById('modalBody');
  if(!body||body.querySelector('#modalCaseSwitcher'))return;
  let cases=[];
  /* Demo: Fallliste aus der RAM-Registry - /api/cases ist dort gesperrt, der Wechsel läuft
     über die umgehängte __onlineCaseSync.open-Brücke (s. demoBoot). */
  if(window.__demoModus){cases=(window.caseRegistry||[]).map(r=>({id:r.id,label:r.label}));}
  else try{const res=await fetch('/api/cases',{credentials:'same-origin'});if(res.ok)cases=((await res.json()).cases||[]).filter(c=>!c.archived)}catch(_e){}
  const wide=!!window.__modalBueroWide;
  const bueroable=(kind==='archive'||kind==='history');
  if(!cases.length&&!bueroable)return;
  cases.sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'de',{sensitivity:'base'}));
  const active=window.__activeServerCaseId||'';
  const bar=document.createElement('div');
  bar.id='modalCaseSwitcher';
  bar.className='review-field';
  bar.style.cssText='max-width:460px;margin:0 0 12px';
  // Elegante Auswahl analog zum Adressbuch (Nutzerwunsch): „Büroweit – Fallunabhängig" zuerst, die
  // Fälle in einer eigenen Gruppe darunter. Der frühere „– Fall auswählen –"-Platzhalter entfällt bei
  // Archiv/Versandhistorie – er war nur bei GAR keinem geladenen Fall der Standard und ohnehin
  // redundant; hier ist „Büroweit" der sinnvolle Standard, wenn kein Fall aktiv ist.
  const caseOpts=cases.map(c=>`<option value="${esc2(c.id)}" ${(!wide&&c.id===active)?'selected':''}>${esc2(c.label||'(ohne Bezeichnung)')}</option>`).join('');
  const caseGroup=cases.length?`<optgroup label="Fallbezogen">${caseOpts}</optgroup>`:'';
  let optionsHtml;
  if(bueroable){
    const bueroSelected=wide||!active; // Büroweit ist Standard, wenn kein Fall aktiv ist
    optionsHtml=`<option value="__buerowide" ${bueroSelected?'selected':''}>Büroweit – Fallunabhängig</option>${caseGroup}`;
  }else{
    // Andere fallbezogene Modals ohne Büro-Ebene: schlanker Platzhalter nur, wenn kein Fall aktiv ist.
    optionsHtml=`${active?'':`<option value="" selected>Kein Fall geöffnet – Fall auswählen</option>`}${caseGroup}`;
  }
  bar.innerHTML=`<label>Ansicht</label><select id="modalCaseSwitcherSel" class="mobile-case-picker-v171">${optionsHtml}</select>`;
  body.insertBefore(bar,body.firstChild);
  bar.querySelector('#modalCaseSwitcherSel').addEventListener('change',async function(){
    const id=this.value;
    if(id==='__buerowide'){
      window.__modalBueroWide=true;
      if(kind==='archive'&&typeof window.__bdocShowArchive==='function')window.__bdocShowArchive();
      else if(kind==='history'&&typeof window.__bdocShowSends==='function')window.__bdocShowSends();
      return;
    }
    window.__modalBueroWide=false;
    const std=()=>{if(kind==='archive'&&typeof window.openArchiveView==='function')window.openArchiveView();else if(kind==='history'&&typeof window.showExportHistory==='function')window.showExportHistory();else reopenFn();};
    if(!id||id===(window.__offenerFallId?window.__offenerFallId():window.__activeServerCaseId)){std();return}
    this.disabled=true;
    try{
      if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){
        await window.__onlineCaseSync.open(id);
        await new Promise(r=>setTimeout(r,120)); // dem State-/Render-Zyklus Zeit geben
      }
    }catch(_e){}
    std(); // Standardansicht (Fallbezug) des gewählten Falls
  });
}
window.__insertModalCaseSwitcher=insertCaseSwitcher;
function wrapModal(name,kind){
  const orig=window[name];
  if(typeof orig!=='function')return;
  window[name]=function(...args){
    if(kind==='archive'||kind==='history')window.__modalBueroWide=false; // Standardansicht = Fallbezug
    const r=orig.apply(this,args);
    Promise.resolve(r).then(()=>insertCaseSwitcher(()=>window[name](...args),kind)).catch(()=>{});
    return r;
  };
}
wrapModal('openArchiveView','archive');
wrapModal('showExportHistory','history');
// Adressbuch: NICHT ueber diesen generischen Umschalter (der __onlineCaseSync.open ruft und damit den
// GESAMTEN aktiven Fall wechseln wuerde). Das Adressbuch hat einen eigenen, rein lesenden Fall-Umschalter
// (abForeignSwitcherHTML/__abSwitchCase in der Adressbuch-IIFE), der nur die Kontakte des anderen Falls
// anzeigt, ohne den aktiven Fall im Hintergrund zu veraendern.
// showArchiveModal ist ein Shim auf openArchiveView (bereits gewrappt) - kein separater Wrap nötig.
})();
