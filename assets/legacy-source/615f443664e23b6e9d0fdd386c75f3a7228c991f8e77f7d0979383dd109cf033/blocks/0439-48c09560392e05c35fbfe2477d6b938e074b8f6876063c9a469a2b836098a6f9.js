
(function(){
  'use strict';
  if(window.__sidebarIndicatorShapeV1)return;
  window.__sidebarIndicatorShapeV1=true;
  let queued=false;
  function normalize(){
    queued=false;
    document.querySelectorAll('.sidebar .ai-status-indicator').forEach(function(el){
      const value=String(el.textContent||'').replace(/\s+/g,'').trim();
      el.classList.toggle('indicator-wide',/^\d{3,}$/.test(value));
    });
  }
  function schedule(){
    if(queued)return;
    queued=true;
    requestAnimationFrame(normalize);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});
  else schedule();
  try{
    new MutationObserver(schedule).observe(document.documentElement,{
      childList:true,
      subtree:true,
      characterData:true,
      attributes:true,
      attributeFilter:['class']
    });
  }catch(_e){}
  setTimeout(schedule,300);
  setTimeout(schedule,1200);
})();
