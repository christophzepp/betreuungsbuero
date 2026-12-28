
(function(){
  function syncBulkHeight(){
    const body=document.getElementById('modalBody');
    if(!body || body.dataset.v15721Export!=='1') return;
    const options=body.querySelector('[data-role="addressbook"] .bulk-export-options');
    if(!options) return;
    const left=options.firstElementChild;
    const side=options.querySelector('.bulk-export-side');
    if(!left || !side) return;
    if(window.matchMedia('(max-width:760px)').matches){
      side.style.height='';
      side.style.maxHeight='';
      return;
    }
    side.style.height='auto';
    side.style.maxHeight='none';
    requestAnimationFrame(function(){
      const h=Math.ceil(left.getBoundingClientRect().height);
      if(h>0){
        side.style.height=h+'px';
        side.style.maxHeight=h+'px';
      }
    });
  }
  window.syncBulkExportColumnHeight=syncBulkHeight;
  const observer=new MutationObserver(function(){requestAnimationFrame(syncBulkHeight)});
  function start(){
    const body=document.getElementById('modalBody');
    if(body) observer.observe(body,{childList:true,subtree:true});
    window.addEventListener('resize',syncBulkHeight,{passive:true});
    document.addEventListener('input',function(e){if(e.target.closest?.('.bulk-export-options')) requestAnimationFrame(syncBulkHeight)},true);
    document.addEventListener('change',function(e){if(e.target.closest?.('.bulk-export-options')) requestAnimationFrame(syncBulkHeight)},true);
    syncBulkHeight();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true}); else start();
})();
