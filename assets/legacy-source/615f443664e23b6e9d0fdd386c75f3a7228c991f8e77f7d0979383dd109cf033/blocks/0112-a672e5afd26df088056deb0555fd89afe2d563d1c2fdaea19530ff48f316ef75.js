
(()=>{
  if(window.__edgeExportCompatV149)return;
  window.__edgeExportCompatV149=true;

  function updateDiagnosticBadge(){
    const errors=Array.isArray(state?.ui?.systemErrors)?state.ui.systemErrors:[];
    document.querySelectorAll('[data-phase6-badge]').forEach(b=>{
      const hasErrors=errors.length>0;
      b.textContent=hasErrors?'!':'✓';
      b.className=`ai-status-indicator ${hasErrors?'error':'verified'}`;
      b.title=hasErrors?'Die Systemdiagnose enthält Warnungen.':'Die Systemdiagnose enthält keine Warnungen.';
    });
  }
  function clearResolvedLegacyErrors(){
    if(!Array.isArray(state?.ui?.systemErrors))return;
    const before=state.ui.systemErrors.length;
    state.ui.systemErrors=state.ui.systemErrors.filter(entry=>{
      const text=[entry?.message,entry?.error,entry?.context,entry?.type].filter(Boolean).join(' ');
      return !/phase3ComponentBytes\s+is\s+not\s+defined/i.test(text);
    });
    if(state.ui.systemErrors.length!==before){
      try{saveState()}catch(_e){}
      updateDiagnosticBadge();
    }
  }
  clearResolvedLegacyErrors();

  // Guarantee a globally reachable component generator for modules that run in Edge.
  if(typeof window.phase3ComponentBytes!=='function'&&typeof phase3ComponentBytes==='function')window.phase3ComponentBytes=phase3ComponentBytes;

  // The progress overlay must never become part of a browser print job.
  window.addEventListener('beforeprint',()=>document.getElementById('phase6Progress')?.classList.add('hidden'));

  // Edge derives the suggested "Save as PDF" name from document.title.
  const oldPrintCurrent=window.printCurrentReport;
  if(typeof oldPrintCurrent==='function'&&!oldPrintCurrent.__v149){
    const wrapped=function(){
      const rawTitle=typeof exportBaseName==='function'?exportBaseName(currentReport):(typeof currentReportBaseName==='function'?currentReportBaseName():document.title);
      const title=(typeof withSignatureSuffix==='function'&&typeof exportHasOwnSignature==='function')?withSignatureSuffix(rawTitle,exportHasOwnSignature(currentReport,null)):rawTitle;
      const old=document.title;
      document.title=title;
      document.getElementById('phase6Progress')?.classList.add('hidden');
      void document.body.offsetHeight;
      let restored=false;
      const restore=()=>{if(restored)return;restored=true;document.title=old;window.removeEventListener('afterprint',restore)};
      window.addEventListener('afterprint',restore,{once:true});
      window.print();
      setTimeout(restore,15000);
    };
    wrapped.__v149=true;
    window.printCurrentReport=wrapped;
    try{printCurrentReport=wrapped}catch(_e){}
  }

  // Keep visible version information and diagnostics aligned with the repaired build.
  document.title=document.title.replace(/v1\.4[789]\b/,'v1.50');
  console.info('Version 1.50: Navigation, Layout, Edge-Druck, Dateinamen und Systemdiagnose repariert.');
})();
