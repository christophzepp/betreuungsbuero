
/* Version 1.58.03 – erweitertes Stammdatenmodell und dokumentübergreifende Vorbefüllung */
(function(){
  'use strict';
  try{
    if(state&&typeof state==='object')state.version=(typeof APP_VERSION==='string'?APP_VERSION:'0.7.12');
    document.title=document.title.replace(/v1\.\d+(?:\.\d+)+\b/,'v1.58.03');
    window.masterdataDiagnosticsV15803=function(){
      const data=state?.caseData||{},reports={};
      for(const report of REPORTS||[]){
        const fields=state?.reports?.[report.id]?.fields||{};
        reports[report.id]=Object.values(fields).filter(entry=>entry?.source==='master'&&!isEmpty(entry.value)).length;
      }
      return {version:'1.58.03',person:data.person||{},benefits:(data.benefits||[]).length,identifiers:(data.identifiers||[]).length,insurances:(data.insurances||[]).length,banks:(data.banks||[]).length,socialNetwork:(data.socialNetwork||[]).length,reports};
    };
  }catch(error){console.warn('Versionskennzeichnung der Stammdatenerweiterung konnte nicht gesetzt werden.',error)}
  console.info('Version 1.58.03: Stammdatenimport und automatische Dokumentvorbefüllung erweitert.');
})();
