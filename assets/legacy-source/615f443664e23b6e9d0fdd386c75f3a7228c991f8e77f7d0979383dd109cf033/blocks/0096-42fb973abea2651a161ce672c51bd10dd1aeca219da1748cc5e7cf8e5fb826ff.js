
/* ===== Version 1.12: Gerichts-Prüfindikator nach Wiederherstellung zuverlässig anzeigen ===== */
(function(){
  function refreshCourtIndicatorOnStart(){
    try{
      if(typeof renderCaseReview==='function' && !document.getElementById('startPage')?.classList.contains('hidden')){
        renderCaseReview();
      }
      if(typeof updateCourtVerificationIndicator==='function') updateCourtVerificationIndicator();
    }catch(e){ console.warn('Gerichts-Prüfindikator konnte nicht aktualisiert werden:',e); }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>setTimeout(refreshCourtIndicatorOnStart,0),{once:true});
  else setTimeout(refreshCourtIndicatorOnStart,0);
})();
