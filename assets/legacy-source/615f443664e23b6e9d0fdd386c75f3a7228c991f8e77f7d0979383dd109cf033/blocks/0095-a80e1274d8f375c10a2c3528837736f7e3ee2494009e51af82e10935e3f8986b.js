
(function(){
  const TRANSIENT=window.__exportTransientRecipients||(window.__exportTransientRecipients={});
  const originalGet=window.getExportOptions;
  const originalChoose=window.phase5ChooseExportRecipient;
  const originalRenderExport=window.renderExportDialog;
  const originalRun=window.runSelectedExport;
  const originalOpenReport=window.openReport;
  const originalOpenReportFromStart=window.openReportFromStart;
  const originalApplyContact=window.phase5ApplyContact;

  function persistentType(id){return state.ui?.exportOptions?.[id]?.recipientType||'court'}
  function contactByKey(key){return window.phase5FindContact?.(key)||(state.caseData?.contacts||[]).find(c=>(c.key||window.phase5ContactKey?.(c))===key)||null}
  function contactKey(c){return c?.key||window.phase5ContactKey?.(c)||''}
  function contactLabel(c){return [c?.institution,[c?.title,c?.firstName,c?.lastName].filter(Boolean).join(' ')].filter(Boolean).join(' – ')||c?.role||'Empfänger'}
  function contactAddress(c){const st=[c?.street,[c?.house,c?.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim()||(c?.postbox?`Postfach ${c.postbox}`:'');return [st,[c?.postal,c?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}
  function clearTransient(id){if(id&&TRANSIENT[id])delete TRANSIENT[id]}

  window.getExportOptions=function(id){
    const eo=originalGet(id),t=TRANSIENT[id];
    if(persistentType(id)!=='export'||!t)return eo;
    eo._persistentRecipientType='export';
    if(t.kind==='court'){
      eo.recipientType='court';eo.recipientContactKey='';eo.recipientEmail='';eo.recipientFax='';
    }else if(t.kind==='contact'){
      const c=contactByKey(t.key);
      if(c){eo.recipientType='contact';eo.recipientContactKey=contactKey(c);eo.recipientEmail=c.email||'';eo.recipientFax=c.fax||'';eo._effectiveContact=c}
    }
    return eo;
  };
  try{getExportOptions=window.getExportOptions}catch(_e){}

  window.phase5ChooseExportRecipient=function(value){
    const id=currentReport;
    if(persistentType(id)!=='export')return originalChoose(value);
    if(value==='__open'||value==='__auto')clearTransient(id);
    else if(value==='__court')TRANSIENT[id]={kind:'court'};
    else if(contactByKey(value))TRANSIENT[id]={kind:'contact',key:value};
    renderReport?.();renderExportDialog?.();
  };

  window.phase5ApplyContact=function(key){
    if(persistentType(currentReport)!=='export')return originalApplyContact(key);
    const c=contactByKey(key);if(!c)return;
    TRANSIENT[currentReport]={kind:'contact',key};
    toast(`„${contactLabel(c)}“ wurde vorübergehend für diesen Export ausgewählt.`);
    closeModal();renderReport?.();
  };

  function refreshTransientChooser(){
    if(persistentType(currentReport)!=='export')return;
    const t=TRANSIENT[currentReport],sel=document.getElementById('phase5ExportRecipientSelect');
    if(sel)sel.value=!t?'__open':t.kind==='court'?'__court':t.key;
    const box=document.querySelector('.phase5-export-recipient .phase5-recipient-preview, .phase5-export-recipient .phase5-recipient-warning');
    if(!box)return;
    if(!t){box.className='phase5-recipient-warning';box.textContent='Für diesen Export ist noch kein konkreter Empfänger ausgewählt.';return}
    box.className='phase5-recipient-preview';box.dataset.transient='true';
    if(t.kind==='court'){
      const c=state.caseData?.care||{};box.innerHTML=`<strong>Vorübergehend verwendeter Empfänger:</strong><br>${esc(c.courtName||'Betreuungsgericht')}<br>${esc([c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean).join(', '))}`;
    }else{
      const c=contactByKey(t.key);box.innerHTML=c?`<strong>Vorübergehend verwendeter Empfänger:</strong><br>${esc(contactLabel(c))}<br>${esc(contactAddress(c))}`:'Für diesen Export ist noch kein konkreter Empfänger ausgewählt.';
    }
  }
  window.renderExportDialog=function(){originalRenderExport();refreshTransientChooser()};
  try{renderExportDialog=window.renderExportDialog}catch(_e){}

  window.runSelectedExport=async function(){
    const id=currentReport;
    if(persistentType(id)==='export'&&!TRANSIENT[id]){toast('Bitte wähle im Exportdialog zunächst einen Empfänger aus.');const sel=document.getElementById('phase5ExportRecipientSelect');if(window.__exportFehltZeigen)window.__exportFehltZeigen(sel);else sel?.focus();return}
    let saved,hadKey=false,oldKey='';
    if(persistentType(id)==='export'){
      state.ui=state.ui||{};state.ui.exportOptions=state.ui.exportOptions||{};
      saved=state.ui.exportOptions[id]||(state.ui.exportOptions[id]=getExportOptions(id));
      hadKey=Object.prototype.hasOwnProperty.call(saved,'recipientContactKey');oldKey=saved.recipientContactKey;
      /* Ältere Exportprüfung erwartet bei Empfängerart „Export“ einen gespeicherten Schlüssel.
         Temporäre Auswahl nur für die Dauer des Exports sichtbar machen. */
      saved.recipientContactKey=TRANSIENT[id]?.kind==='contact'?TRANSIENT[id].key:'__transient_court__';
    }
    try{
      const result=await originalRun();
      if(persistentType(id)==='export'){clearTransient(id);if(currentReport===id)renderReport?.()}
      return result;
    }finally{
      if(saved){if(hadKey)saved.recipientContactKey=oldKey;else delete saved.recipientContactKey;}
    }
  };
  try{runSelectedExport=window.runSelectedExport}catch(_e){}

  window.openReport=function(id){const previous=currentReport;if(previous&&previous!==id&&persistentType(previous)==='export')clearTransient(previous);return originalOpenReport(id)};
  window.openReportFromStart=function(id){const previous=currentReport;if(previous&&previous!==id&&persistentType(previous)==='export')clearTransient(previous);return originalOpenReportFromStart(id)};
  try{openReport=window.openReport;openReportFromStart=window.openReportFromStart}catch(_e){}

  /* Robuste erneute Gerichtsadresssuche nach Wiederherstellung aus dem Browsercache. */
  function cleanCourtName(v){return String(v||'').replace(/\s*\([^)]*\)\s*/g,' ').replace(/\s+/g,' ').trim()}
  function courtTown(c){return String(c?.courtCity||cleanCourtName(c?.courtName).replace(/^Amtsgericht\s+/i,'')).trim()}
  window.lookupCourtViaNominatim=async function(){
    const c=state.caseData?.care||{},name=cleanCourtName(c.courtName);if(!name)return null;
    const town=courtTown(c),queries=[[name,town,'Deutschland'],[`Amtsgericht ${town}`,town,'Deutschland'],[name,'Deutschland']];
    let rows=[];
    for(const parts of queries){
      const q=parts.filter(Boolean).join(', '),url=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=de&limit=8&q=${encodeURIComponent(q)}`;
      try{const response=await fetch(url,{headers:{'Accept-Language':'de'}});if(response.ok){rows=await response.json();if(Array.isArray(rows)&&rows.length)break}}catch(_e){}
    }
    if(!Array.isArray(rows)||!rows.length)return null;
    const wanted=norm(name),cityWanted=norm(town);const score=r=>{const n=norm(`${r.name||''} ${r.display_name||''}`);let s=0;if(n.includes(wanted))s+=100;if(n.includes('amtsgericht'))s+=45;if(cityWanted&&n.includes(cityWanted))s+=30;if(r.type==='courthouse'||r.category==='amenity')s+=15;return s};
    const r=[...rows].sort((a,b)=>score(b)-score(a))[0],a=r.address||{},road=a.road||a.pedestrian||a.square||a.place||a.building,house=a.house_number||'',postal=a.postcode||'',city=a.city||a.town||a.municipality||a.village||a.county||town;
    if(!road||!postal||!city)return null;return {name:c.courtName||name,street:[road,house].filter(Boolean).join(' '),postal,city};
  };
  try{lookupCourtViaNominatim=window.lookupCourtViaNominatim}catch(_e){}

  const oldEnsure=window.ensureCourtAddressOnline||ensureCourtAddressOnline;
  window.ensureCourtAddressOnline=async function(silent=false,force=false){
    if(state?.caseData?.care){state.caseData.care.courtName=String(state.caseData.care.courtName||'').trim();refreshCourtCompleteness?.()}
    return oldEnsure(silent,force);
  };
  try{ensureCourtAddressOnline=window.ensureCourtAddressOnline}catch(_e){}
})();
