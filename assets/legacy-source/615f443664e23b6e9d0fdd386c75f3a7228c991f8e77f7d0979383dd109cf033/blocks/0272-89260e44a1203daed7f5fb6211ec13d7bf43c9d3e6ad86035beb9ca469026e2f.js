
(function(){
  window.updateServiceAccountsIndicator=function(){
    const g=typeof getExportGlobal==='function'?getExportGlobal():null;
    const saved=!!(g&&(g.simpleFaxUsername||g.simpleFaxPassword||g.eboUsername||g.eboPassword));
    document.querySelectorAll('[data-service-accounts-status]').forEach(el=>{
      el.className=`ai-status-indicator ${saved?'verified':''}`;
      el.textContent=saved?'✓':'•';
      el.title=saved?'Export- und Versandkonten sind gespeichert.':'Noch keine Export- und Versandkonten konfiguriert.';
    });
  };
  const oldSave=typeof saveGlobalServiceSettings==='function'?saveGlobalServiceSettings:null;
  if(oldSave){
    saveGlobalServiceSettings=function(){const r=oldSave.apply(this,arguments);window.updateServiceAccountsIndicator();return r};
  }
  setTimeout(()=>window.updateServiceAccountsIndicator(),300);
  setTimeout(()=>window.updateServiceAccountsIndicator(),1000);
  setInterval(()=>window.updateServiceAccountsIndicator(),1500);
})();
