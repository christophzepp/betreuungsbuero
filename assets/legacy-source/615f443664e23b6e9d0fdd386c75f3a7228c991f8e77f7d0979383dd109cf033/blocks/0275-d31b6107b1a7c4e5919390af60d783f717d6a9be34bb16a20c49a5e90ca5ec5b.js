
/* Version 1.61 – Das Dokumentensuchfeld in der Seitenleiste findet zusätzlich Fälle aus
   window.caseRegistry (nicht nur Dokumentvorlagen). Treffer erscheinen oberhalb der
   Dokument-Treffer, Klick wechselt per switchToCase() direkt den Fall. */
(function(){
  'use strict';
  const oldRenderNavSearchV161=window.renderNavSearch;
  if(typeof oldRenderNavSearchV161==='function'){
    window.renderNavSearch=function(nav,query,forStart){
      oldRenderNavSearchV161.apply(this,arguments);
      const q=String(query||'').trim();
      const results=nav?.querySelector('[data-nav-search-results]');
      if(!q||!results)return;
      // Fallquelle modusabhängig (wie der Fall-Umschalter): online aus dem Server-Cache
      // (window.__onlineCaseCache), lokal aus der caseRegistry – sonst findet die Suche im
      // Online-Modus keine der geladenen Fälle (gleicher Bug wie beim Umschalter oben links).
      const qNorm=norm(q);
      let source,activeId;
      if(window.__appMode==='online'){
        const cache=(window.__onlineCaseCache instanceof Map)?window.__onlineCaseCache:null;
        source=cache?[...cache.entries()].map(([id,e])=>({id,label:(e&&e.label)||''})):[];
        activeId=window.__activeServerCaseId||null;
      }else{
        source=(window.caseRegistry||[]).filter(e=>!e.archived);
        activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
      }
      const hits=source.filter(e=>norm(e.label||'').includes(qNorm)).slice(0,8);
      if(!hits.length)return;
      const html=`<div class="nav-search-summary">${hits.length} passende${hits.length===1?'r':'r'} Fall/Fälle</div>`
        +hits.map(e=>`<div class="nav-search-hit"><button type="button" class="nav-search-case-hit ${e.id===activeId?'active':''}" data-switch-case="${escAttr(e.id)}"><span>👤</span><span class="nav-search-hit-title"><strong>${esc(e.label)}</strong><small>Fall</small></span></button></div>`).join('');
      results.classList.remove('hidden');
      results.innerHTML=html+results.innerHTML;
    };
    try{renderNavSearch=window.renderNavSearch}catch(_e){}
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-switch-case]');
    if(!btn)return;
    e.preventDefault();
    const id=btn.dataset.switchCase;
    if(!id)return;
    if(window.__appMode==='online'){
      if(id!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')window.__onlineCaseSync.open(id);
    }else if(typeof window.switchToCase==='function'){
      window.switchToCase(id);
    }
  });
})();
