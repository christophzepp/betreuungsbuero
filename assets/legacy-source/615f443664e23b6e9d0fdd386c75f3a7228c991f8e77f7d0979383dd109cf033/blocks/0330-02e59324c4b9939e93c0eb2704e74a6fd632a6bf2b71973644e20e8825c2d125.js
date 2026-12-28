
/* Nutzerwunsch Runde 17 (Reinladeassistent): markiert die Büroorganisation-/Datensicherung-Buttons
   im "1. Dateien einlesen"-Assistenten gruen, sobald der jeweilige Import erfolgreich war - egal ob
   ueber den Direktbutton, den Ordner-Import oder den ZIP-Import ausgeloest (alle drei Wege rufen
   letztlich window.importProject bzw. window.__importBueroverwaltungWorkbook auf, siehe
   handleFolderFiles/importBackupZip/importMultiCaseBackupZip) - ein einziger Umschlusspunkt statt
   mehrerer verstreuter Einzelaufrufe. */
(function(){
  'use strict';
  window.__startWizardDone=window.__startWizardDone||{buero:false,backup:false,credentials:false,calendarTodo:false};
  const baseImportProject=window.importProject;
  if(typeof baseImportProject==='function'){
    window.importProject=async function(file){
      const ok=await baseImportProject.apply(this,arguments);
      if(ok!==false){
        window.__startWizardDone.backup=true;
        if(typeof updateStartImportRowState==='function')updateStartImportRowState();
      }
      return ok;
    };
    try{importProject=window.importProject}catch(_e){}
  }
  const baseImportBuero=window.__importBueroverwaltungWorkbook;
  if(typeof baseImportBuero==='function'){
    window.__importBueroverwaltungWorkbook=async function(){
      const r=await baseImportBuero.apply(this,arguments);
      window.__startWizardDone.buero=true;
      if(typeof updateStartImportRowState==='function')updateStartImportRowState();
      return r;
    };
  }
})();
