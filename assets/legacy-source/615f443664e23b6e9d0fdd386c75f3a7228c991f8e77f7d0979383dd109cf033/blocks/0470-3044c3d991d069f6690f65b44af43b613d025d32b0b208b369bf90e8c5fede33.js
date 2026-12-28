
(function(){
  'use strict';
  const choices=window.__deferredSignatureChoices||(window.__deferredSignatureChoices={});
  /* Einmalige Umstellung des Freidokuments vom früheren Standard „Freilassen" auf
     „Beim Erstellen auswählen". Konkrete oder bewusst deaktivierte Signaturen bleiben erhalten. */
  try{
    state.ui=state.ui||{};state.ui.documentOptions=state.ui.documentOptions||{};
    const free=state.ui.documentOptions.free_document||(state.ui.documentOptions.free_document={});
    if(!free.__signatureDefaultDeferredV219){
      if(!free.signatureId||free.signatureId==='blank'||free.signatureId==='builtin'){
        free.signatureId='defer';free.ownSignature=false;
      }
      free.__signatureDefaultDeferredV219=true;
      saveState();
    }
  }catch(_e){}

  function exportBody(){
    const body=document.getElementById('modalBody'),title=document.getElementById('modalTitle');
    return body&&/^Export:/i.test(title?.textContent||'')?body:null;
  }
  function option(value,label,selected){
    return `<option value="${escAttr(value)}" ${String(value)===String(selected)?'selected':''}>${esc(label)}</option>`;
  }
  function signatureOptions(reportId){
    const selected=String(choices[reportId]||''),list=window.__sigStore?.cached?.()||[];
    const own=list.filter(item=>item.isOwn),shared=list.filter(item=>!item.isOwn);
    let html=option('','— Hinterlegte Unterschrift auswählen —',selected);
    if(own.length)html+=`<optgroup label="Meine Unterschriften">${own.map(item=>option(item.id,item.name+(item.visibility==='public'?' · büroweit':''),selected)).join('')}</optgroup>`;
    if(shared.length)html+=`<optgroup label="Büroweit geteilt">${shared.map(item=>option(item.id,item.name,selected)).join('')}</optgroup>`;
    return {html,count:list.length};
  }
  /* Optionen aus dem AKTUELLEN Store-Stand (neu) aufbauen - erhaelt die getroffene Wahl.
     Nutzerfund 30.08.2026: Das Feld wurde mit dem Zwischenspeicher-Stand gebaut und danach
     nie aktualisiert. War der Speicher beim ersten Oeffnen noch leer (frische Sitzung, die
     Unterschriften laden asynchron), stand hier ein totes `disabled`-Feld samt "keine
     Unterschrift hinterlegt" - obwohl das Buero laengst welche hat. Deshalb: bei jedem
     inject() nachfuellen, und bei leerem Stand einmal je Dialog das Laden anstossen. */
  function fuelleAuswahl(select){
    const data=signatureOptions(currentReport);
    /* NUR bei echter Aenderung schreiben: inject() haengt (ueber den Modal-Beobachter unten)
       an JEDER DOM-Aenderung - ein bedingungsloses innerHTML waere selbst eine Aenderung und
       fuetterte den Beobachter endlos (beim Bauen dieses Nachladers passiert und am
       Pruefstand als eingefrorener Tab geerntet). Der Stand wird als JS-Eigenschaft
       verglichen, nicht als data-Attribut - Attribute waeren wieder DOM-Mutationen. */
    if(select.__sigStand!==data.html){
      select.__sigStand=data.html;
      select.innerHTML=data.html;
    }
    select.disabled=!data.count;
    const small=select.closest('.deferred-signature-export')?.querySelector('small');
    const hinweis=data.count
      ?'Die Auswahl gilt nur für diesen Erstellungsvorgang; die Dokumentvorgabe bleibt unverändert.'
      :'Unterschriften werden geladen … Falls keine erscheinen, ist noch keine hinterlegt.';
    if(small&&small.textContent!==hinweis)small.textContent=hinweis;
    if(!data.count&&!select.__sigNachladen&&window.__sigStore?.load){
      select.__sigNachladen=true;
      window.__sigStore.load(true).then(function(){
        const el=document.getElementById('deferredExportSignature');
        if(el)fuelleAuswahl(el);
      }).catch(function(){});
    }
  }
  function inject(){
    const body=exportBody();if(!body)return;
    const reportId=currentReport,options=getDocumentOptions(reportId);
    const old=document.getElementById('deferredExportSignature');
    if(options.signatureId!=='defer'){old?.closest('.deferred-signature-export')?.remove();return}
    if(old){
      const box=old.closest('.deferred-signature-export'),summary=body.querySelector('.export-summary');
      if(box&&summary&&box.parentElement!==summary)summary.appendChild(box);
      fuelleAuswahl(old);
      guardButtons(body);
      return;
    }
    const box=document.createElement('section');
    box.className='deferred-signature-export';
    box.innerHTML=`<label for="deferredExportSignature">Eigene Unterschrift für diese Ausgabe</label><select id="deferredExportSignature" onchange="window.__setDeferredExportSignature(this.value)"></select><small></small>`;
    const summary=body.querySelector('.export-summary');
    if(summary)summary.appendChild(box);else body.appendChild(box);
    fuelleAuswahl(box.querySelector('select'));
    guardButtons(body);
  }
  /* Nutzerwunsch 30.08.2026: Wo eine fehlende Auswahl den Export blockiert, bekommt das
     Feld eine rote Umrandung und wird in Sicht gescrollt. Die Markierung raeumt sich beim
     naechsten Aendern des Felds oder nach ein paar Sekunden selbst weg. */
  window.__exportFehltZeigen=function(el){
    if(!el)return;
    try{el.scrollIntoView({block:'center',behavior:'smooth'});}catch(_e){try{el.scrollIntoView();}catch(_e2){}}
    el.classList.add('export-fehlt');
    try{el.focus({preventScroll:true});}catch(_e){}
    const weg=function(){el.classList.remove('export-fehlt');el.removeEventListener('change',weg);el.removeEventListener('input',weg);};
    el.addEventListener('change',weg);el.addEventListener('input',weg);
    clearTimeout(el.__exportFehltTimer);el.__exportFehltTimer=setTimeout(weg,7000);
  };
  window.__setDeferredExportSignature=function(value){
    const id=currentReport;
    if(value)choices[id]=String(value);else delete choices[id];
  };
  function selectedOrWarn(required){
    const picker=document.getElementById('deferredExportSignature');if(!picker&&!required)return true;
    const value=String(picker.value||choices[currentReport]||'');
    if(value&&(window.__sigStore?.cached?.()||[]).some(item=>String(item.id)===value)){choices[currentReport]=value;return true}
    toast('Bitte wähle für diese Ausgabe eine hinterlegte Unterschrift aus.');
    window.__exportFehltZeigen(document.getElementById('deferredExportSignature'));return false;
  }
  function guardButtons(body){
    body.querySelectorAll('button[onclick*="runSelectedExport"],button[onclick*="previewCombinedPhase3"]').forEach(button=>{
      if(button.dataset.deferredSignatureGuard==='1')return;
      button.dataset.deferredSignatureGuard='1';
      button.addEventListener('click',function(event){
        if(selectedOrWarn(true))return;
        event.preventDefault();event.stopImmediatePropagation();
      },true);
    });
  }

  const previousRender=window.renderExportDialog;
  if(typeof previousRender==='function'){
    window.renderExportDialog=function(){const result=previousRender.apply(this,arguments);requestAnimationFrame(inject);setTimeout(inject,80);setTimeout(inject,260);return result};
    try{renderExportDialog=window.renderExportDialog}catch(_e){}
  }
  const previousOpen=window.openExportDialog;
  if(typeof previousOpen==='function'){
    window.openExportDialog=function(){const result=previousOpen.apply(this,arguments);setTimeout(inject,0);setTimeout(inject,180);return result};
    try{openExportDialog=window.openExportDialog}catch(_e){}
  }
  const previousRun=window.runSelectedExport;
  if(typeof previousRun==='function'){
    window.runSelectedExport=async function(){if(!selectedOrWarn())return;return previousRun.apply(this,arguments)};
    try{runSelectedExport=window.runSelectedExport}catch(_e){}
  }
  const previousPreview=window.previewCombinedPhase3;
  if(typeof previousPreview==='function'){
    window.previewCombinedPhase3=async function(){if(!selectedOrWarn())return;return previousPreview.apply(this,arguments)};
    try{previewCombinedPhase3=window.previewCombinedPhase3}catch(_e){}
  }
  /* Inline-Handler älterer Exportstufen können noch auf ihre früh gebundene Funktion zeigen.
     Die Validierung deshalb zusätzlich vor dem Klick abfangen, bevor irgendein Export startet. */
  document.addEventListener('click',function(event){
    const button=event.target.closest?.('button');if(!button||!exportBody())return;
    const action=button.getAttribute('onclick')||'';
    if(!/runSelectedExport|previewCombinedPhase3/.test(action)||selectedOrWarn(button.dataset.deferredSignatureGuard==='1'))return;
    event.preventDefault();event.stopImmediatePropagation();
  },true);
  const modal=document.getElementById('modal');
  if(modal)new MutationObserver(inject).observe(modal,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
})();
