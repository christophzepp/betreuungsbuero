
/* Solo-Modal-Fenster: das Modul IST das Fenster. „Schließen" darf nicht auf eine Leerseite fuehren
   (Startseite ist ausgeblendet). Daher: Schliessen-Schaltflaechen ausblenden + jeden Versuch, #modal
   zu verbergen, rueckgaengig machen. Zum Verlassen schliesst der Nutzer das Browserfenster. */
(function(){
  if(!window.__soloMode)return;
  if(!document.documentElement.hasAttribute("data-solo-modal"))return;
  function sweep(){
    var modal=document.getElementById("modal"); if(!modal)return;
    var body=document.getElementById("modalBody");
    if(body&&body.children.length&&modal.classList.contains("hidden")){ modal.classList.remove("hidden"); }
    try{
      modal.querySelectorAll("[onclick*=\"closeModal\"],[onclick*=\"mxClose\"]").forEach(function(b){ if(b.style.display!=="none")b.style.setProperty("display","none","important"); });
      var bs=modal.querySelectorAll("button,.btn,.mx-ib");
      for(var i=0;i<bs.length;i++){ var b=bs[i]; if((b.textContent||"").trim()==="Schließen"&&b.style.display!=="none"){ b.style.setProperty("display","none","important"); } }
    }catch(_e){}
  }
  var pending=false;
  function schedule(){ if(pending)return; pending=true; setTimeout(function(){pending=false;sweep();},60); }
  function start(){
    var modal=document.getElementById("modal"); if(!modal){setTimeout(start,120);return;}
    sweep();
    try{ new MutationObserver(schedule).observe(modal,{attributes:true,attributeFilter:["class"],childList:true,subtree:true}); }catch(_e){}
    [200,600,1200,2500,4000].forEach(function(d){setTimeout(sweep,d);});
  }
  if(document.readyState!=="loading")start(); else document.addEventListener("DOMContentLoaded",start);
})();
