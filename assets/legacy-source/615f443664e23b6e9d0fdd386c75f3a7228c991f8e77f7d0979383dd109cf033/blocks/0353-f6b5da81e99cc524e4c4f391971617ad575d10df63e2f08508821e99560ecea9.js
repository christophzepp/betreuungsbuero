
/* Verknüpfung der Finanz-Modals (Vermögen/Lebensunterhalt) mit den Dokumenten, die diese Daten nutzen.
   Nur der „Jahresbericht mit Vermögenssorge" (annual_assets) besitzt die Vermögens-/Einkommens-Tabellen
   (Felder assets_detail/income_detail, Schema 2697-2723) -> dorthin wird caseData übernommen (Force-Set,
   überschreibt bewusst, im Gegensatz zum seedIfEmpty). Die Rechnungslegung (accounting) nutzt einen
   eigenen Assistenten-Store (state.accounting); der Link öffnet sie (eigener Stammdaten-Import dort).
   Anfangs-/Endbericht besitzen keine solchen Tabellen -> kein Link (gäbe nichts zu übernehmen). */
(function(){
  window.__finReportLink=function(reportId,label){
    const mode=({annual_assets:'push',accounting:'push'})[reportId]; if(!mode)return '';
    const a=s=>window.escAttr?window.escAttr(String(s)):String(s),e=s=>window.esc?window.esc(String(s)):String(s);
    const title=mode==='push'?('Vermögens-/Einkommensdaten in „'+label+'" übernehmen und öffnen'):('„'+label+'" öffnen');
    return '<button type="button" class="btn light" style="font-size:12px;padding:4px 10px" title="'+a(title)+'" onclick="window.__finOpenReport(\''+reportId+'\')">→ '+e(label)+'</button>';
  };
  // Doc-Verknüpfungen der Finanz-Modals in die feste Fußleiste (.modal-actions) setzen, auf gleicher
  // Höhe wie „Schließen" (Nutzerwunsch). Wird beim Öffnen von Vermögen/Lebensunterhalt aufgerufen und
  // beim Schließen wieder entfernt (closeModal). Idempotent: bestehende Leiste wird zuerst entfernt.
  window.__finUnmountFooterLinks=function(){
    document.querySelectorAll('#modal .modal-actions .modal-footer-extras').forEach(el=>el.remove());
  };
  window.__finMountFooterLinks=function(){
    const acts=document.querySelector('#modal .modal-box .modal-actions'); if(!acts)return;
    window.__finUnmountFooterLinks();
    if(typeof window.__finReportLink!=='function')return;
    const html='<span style="color:var(--muted);font-size:12px;align-self:center">In Bericht übernehmen &amp; öffnen:</span>'+
      window.__finReportLink('annual_assets','Jahresbericht')+window.__finReportLink('accounting','Rechnungslegung')+
      window.__finReportLink('initial','Anfangsbericht')+window.__finReportLink('closing','Endbericht');
    acts.insertAdjacentHTML('afterbegin','<div class="modal-footer-extras">'+html+'</div>');
  };
  window.__finPushToReport=function(reportId){
    if(reportId==='accounting'){try{if(typeof accAddAssetsFromMaster==='function')accAddAssetsFromMaster();}catch(_e){}return;}
    if(reportId!=='annual_assets')return; // nur dieser Bericht rendert die Tabellen
    const d=state.caseData||{},A=d.assets||{},inc=(d.livelihood&&d.livelihood.income)||[];
    const assetRows=[...((A.end||[]).map(x=>({...x,type:'Vermögen'}))),...((A.debtsEnd||[]).map(x=>({...x,type:'Schuld'})))];
    const incomeRows=inc.map(x=>({type:x.description,provider:x.provider,amount:x.monthly}));
    try{
      if(typeof setReportValue==='function'&&state.reports&&state.reports[reportId]){
        setReportValue(reportId,'assets_detail',JSON.parse(JSON.stringify(assetRows)),'master',true,false);
        setReportValue(reportId,'income_detail',JSON.parse(JSON.stringify(incomeRows)),'master',true,false);
      }
    }catch(_e){}
  };
  window.__finOpenReport=function(reportId){
    try{if(typeof closeModal==='function')closeModal();}catch(_e){}
    try{const ws=document.getElementById('workspace');if(ws&&ws.classList.contains('hidden')&&typeof enterWorkspace==='function')enterWorkspace();}catch(_e){}
    try{(window.openReport||openReport)(reportId);}catch(_e){}
    window.__finPushToReport(reportId);
    try{if(typeof currentReport!=='undefined'&&currentReport===reportId&&typeof renderReport==='function')renderReport();}catch(_e){}
    try{if(reportId==='annual_assets'&&typeof toast==='function')toast('Vermögens-/Einkommensdaten in den Jahresbericht übernommen.');}catch(_e){}
  };
})();
