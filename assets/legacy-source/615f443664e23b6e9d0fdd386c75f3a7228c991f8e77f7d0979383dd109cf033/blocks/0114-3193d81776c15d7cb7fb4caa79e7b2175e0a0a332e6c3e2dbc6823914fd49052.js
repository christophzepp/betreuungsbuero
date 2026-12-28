
(()=>{
  if(window.__archiveAiV151)return;
  window.__archiveAiV151=true;

  function cleanValueV151(value){
    if(value===null||value===undefined||value==='')return '';
    if(Array.isArray(value))return value.map(cleanValueV151).filter(Boolean).join(', ');
    if(typeof value==='object')return Object.values(value).map(cleanValueV151).filter(Boolean).join(', ');
    return String(value).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  }
  function archiveContextV151(a){
    const report=(window.REPORTS||REPORTS||[]).find(r=>r.id===a.reportId);
    const person=typeof fullName==='function'?fullName():[state.caseData?.person?.firstName,state.caseData?.person?.lastName].filter(Boolean).join(' ');
    const rows=[];
    let defs=[];
    try{defs=typeof allSchemaFields==='function'?(allSchemaFields(a.reportId)||[]):[]}catch(_e){}
    for(const f of defs){
      if(rows.length>=60)break;
      if(/unterschrift|stichpunkte|zusatzinformationen/i.test(String(f.label||'')))continue;
      const value=cleanValueV151(a.data?.fields?.[f.id]?.value);
      if(!value||value==='---')continue;
      rows.push(`${f.label||f.id}: ${value.slice(0,700)}`);
    }
    const period=[a.periodFrom,a.periodTo].filter(Boolean).join(' bis ');
    return [
      `Dokument: ${report?.title||a.reportId||'Archivdokument'}`,
      person?`Betreute Person: ${person}`:'',
      period?`Zeitraum: ${period}`:'',
      a.archivedAt?`Archiviert: ${new Date(a.archivedAt).toLocaleString('de-DE')}`:'',
      a.notes?`Bisherige interne Notiz: ${String(a.notes).slice(0,1500)}`:'',
      rows.length?`Ausgefüllte Dokumentangaben:\n${rows.join('\n')}`:'Keine auswertbaren Dokumentfelder vorhanden.'
    ].filter(Boolean).join('\n').slice(0,24000);
  }

  window.generateArchiveNoteWithAIV151=async function(id){
    const a=(state.archives||[]).find(x=>String(x.id)===String(id));
    if(!a){toast('Die Archivfassung wurde nicht gefunden.');return}
    const field=document.getElementById(`archiveNotesV148-${id}`),button=document.getElementById(`archiveAiButtonV151-${id}`);
    if(!field)return;
    if(typeof ensureAIConfig!=='function'||typeof providerCall!=='function'){
      toast('Die KI-Direktverbindung ist in dieser Version nicht verfügbar.');return;
    }
    const cfg=ensureAIConfig(),provider=cfg.provider;
    if(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(provider)){
      if(typeof showAISettings==='function')showAISettings();
      toast('Bitte zunächst die KI-Direktverbindung konfigurieren.');return;
    }
    const schema={type:'object',properties:{summary:{type:'string'}},required:['summary'],additionalProperties:false};
    const prompt=window.__aiTpl('arch.note.case')+`${archiveContextV151(a)}`;
    const oldText=button?.textContent||'KI-Zusammenfassung';
    if(button){button.disabled=true;button.textContent='KI arbeitet ...'}
    try{
      if(typeof setAIStatus==='function')setAIStatus(provider,'busy');
      const result=await providerCall(prompt,schema,cfg,[],'analysis',[]);
      let summary=String(result?.summary||result?.note||result?.text||'').replace(/\s+/g,' ').trim();
      if(!summary)throw new Error('Die KI hat keine Zusammenfassung zurückgegeben.');
      summary=summary.slice(0,1000);
      field.value=field.value.trim()?`${field.value.trim()}\n\n${summary}`:summary;
      field.focus();
      field.dispatchEvent(new Event('input',{bubbles:true}));
      if(typeof setAIStatus==='function')setAIStatus(provider,'verified');
      toast('KI-Zusammenfassung wurde eingefügt. Bitte prüfen und anschließend speichern.');
    }catch(error){
      console.error(error);
      if(typeof setAIStatus==='function')setAIStatus(provider,'error');
      toast('KI-Zusammenfassung fehlgeschlagen: '+(error?.message||error));
    }finally{
      if(button){button.disabled=false;button.textContent=oldText}
    }
  };
  try{generateArchiveNoteWithAIV151=window.generateArchiveNoteWithAIV151}catch(_e){}

  document.title=document.title.replace(/v1\.50\b/,'v1.51');
  console.info('Version 1.51: moderner Freidokument-Briefkopf und KI-Zusammenfassung für Archivnotizen aktiv.');
})();
