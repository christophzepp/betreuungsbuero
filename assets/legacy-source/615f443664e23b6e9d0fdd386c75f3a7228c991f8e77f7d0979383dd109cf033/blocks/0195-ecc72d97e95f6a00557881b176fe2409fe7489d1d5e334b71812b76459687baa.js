
/* Version 1.57.79 – nach bewusstem manuellem Löschen keine Schließen-Warnung */
(function(){
  'use strict';
  if(window.__manualDeleteCloseFixV15779)return;
  window.__manualDeleteCloseFixV15779=true;

  const originalDelete=window.deleteAllContents;
  if(typeof originalDelete==='function'){
    window.deleteAllContents=function(){
      const deleted=originalDelete.apply(this,arguments);
      if(deleted===true){
        window.__manualCaseDeletionCompletedV15779=true;
        try{window.__caseSnapshotDirtyV15713=false}catch(_e){}
        try{backupDirty=false}catch(_e){}
      }
      return deleted;
    };
    try{deleteAllContents=window.deleteAllContents}catch(_e){}
  }

  function resetManualDeletionFlagV15779(){
    window.__manualCaseDeletionCompletedV15779=false;
  }
  ['masterFile','projectFileStart','projectFile'].forEach(id=>{
    const input=document.getElementById(id);
    if(input&&!input.dataset.manualDeleteResetV15779){
      input.dataset.manualDeleteResetV15779='1';
      input.addEventListener('change',()=>{
        if(input.files&&input.files.length)resetManualDeletionFlagV15779();
      },{capture:true});
    }
  });

  document.title=document.title.replace(/v1\.57\.\d+\b/,'v1.57.79');
  console.info('Version 1.57.79: Manuelles Löschen unterdrückt veraltete Schließen-Warnungen.');
})();
