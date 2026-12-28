
/* Version 1.61 – Fallauswahl: die Namensanzeige oben links in der Seitenleiste (`.case-mini`,
   sowohl in der Arbeitsfläche als auch auf der Startseite) wird per Klick zu einer
   alphabetisch sortierten Liste aller in `window.caseRegistry` geladenen Fälle. Eine einzige,
   wiederverwendete Auswahlbox (statt einer eigenen pro `.case-mini`) folgt demselben Muster wie
   die Stammdaten-Vorschlagsbox dieser Sitzung. */
(function(){
  'use strict';
  // Plan Abschnitt AL, Phase 1: archivierte Faelle sollen aus der normalen Fallauswahl verschwinden.
  // Im Lokal-Modus gibt es (noch) keine UI, um ein caseRegistry-Eintrag als archiviert zu markieren -
  // der Filter ist trotzdem hier ergaenzt (zukunftssicher, kostet nichts), das eigentliche
  // Fallarchiv-Feature ist bewusst zunaechst nur fuer den Online-/Server-Modus umgesetzt (siehe
  // caseAdminModalHTML/Fallarchiv unten), wo Faelle bereits zentral in der DB verwaltet werden.
  function sortedRegistryV161(){
    return [...(window.caseRegistry||[])].filter(e=>!e.archived).sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'de'));
  }

  let switcherBoxV161=null;
  function switcherPanelV161(){
    if(switcherBoxV161)return switcherBoxV161;
    const box=document.createElement('div');
    box.className='case-switcher-panel';
    box.style.display='none';
    document.body.appendChild(box);
    box.addEventListener('click',e=>{
      const item=e.target.closest('.case-switcher-item');
      if(!item)return;
      const id=item.dataset.caseId;
      box.style.display='none';
      if(!id)return;
      // Online-Modus: Fälle liegen im Server-Cache (window.__onlineCaseCache), Wechsel über
      // __onlineCaseSync.open (lädt den Fall wirklich). Lokal: über die caseRegistry/switchToCase.
      if(window.__appMode==='online'){
        if(id!==(window.__activeServerCaseId||'')&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')window.__onlineCaseSync.open(id);
      }else if(typeof window.caseIdentityOf==='function'&&id!==window.caseIdentityOf(state)){
        window.switchToCase(id);
      }
    });
    document.addEventListener('click',e=>{
      if(box.style.display==='none')return;
      if(e.target.closest('.case-mini')||e.target.closest('.case-switcher-panel'))return;
      box.style.display='none';
    });
    // Scroll schließt das Panel – ABER NICHT, wenn INNERHALB des Panels gescrollt wird (sonst ließen
    // sich bei vielen Fällen die unteren gar nicht erreichen: das eigene Scrollen schloss die Liste
    // sofort). Nur Scrollen der Seite/anderer Container schließt.
    window.addEventListener('scroll',(e)=>{
      const t=e.target;
      if(t&&t.nodeType===1&&typeof t.closest==='function'&&t.closest('.case-switcher-panel'))return;
      box.style.display='none';
    },true);
    switcherBoxV161=box;
    return box;
  }
  function renderSwitcherPanelV161(anchorEl,skipPreload){
    const box=switcherPanelV161();
    // Quelle der Fallliste je nach Modus: online aus dem beim Login vorgeladenen Server-Cache
    // (window.__onlineCaseCache – dieselbe Quelle wie der Adressbuch-Fallumschalter), lokal aus der
    // caseRegistry. Vorher wurde IMMER nur die (im Online-Modus weitgehend leere) caseRegistry
    // gelesen – dadurch blieb die Fallauswahl trotz „X von X Fällen geladen" leer (Bugfix).
    let list,activeId;
    if(window.__appMode==='online'){
      activeId=window.__activeServerCaseId||null;
      const cache=(window.__onlineCaseCache instanceof Map)?window.__onlineCaseCache:null;
      /* Aktenzeichen anhängen, wenn es nicht ohnehin im Server-Label steckt (Nutzerwunsch
         30.08.2026: einheitliche Beschriftung „Nachname, Vorname (Az.)" in ALLEN Modi -
         online kommt das Label aus der Fallliste des Servers, dort ohne Aktenzeichen). */
      list=cache?[...cache.entries()].map(([id,e])=>{
        const roh=(e&&e.label)||'(ohne Bezeichnung)';
        /* Nutzerfund 30.08.2026: Beim GEÖFFNETEN Fall fehlte das Aktenzeichen. Ursache: wird ein
           Fall geöffnet, BEVOR der Vorlade-Cache ihn hat (Login öffnet den zuletzt genutzten Fall
           sofort), legt openServerCase den Eintrag ohne fileNumber an - und der Vorlader
           überspringt danach jeden bereits gecachten Fall. Deshalb hier zusätzlich aus den
           Falldaten lesen (gleiche Zerlegung wie überall: online {stammdaten}, Demo {caseData}). */
        let az=String((e&&e.fileNumber)||'').trim();
        if(!az)try{const d=(e&&e.data)||{},cd=(d.stammdaten&&(d.stammdaten.person||d.stammdaten.care))?d.stammdaten:(d.caseData||d.stammdaten||d||{});az=String((cd.care&&cd.care.fileNumber)||'').trim();}catch(_e){}
        return {id,label:(az&&roh.indexOf(az)<0)?(roh+' ('+az+')'):roh};
      }):[];
      list.sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'de',{sensitivity:'base'}));
      // Falls der beim Login angestoßene Vorlade-Cache (noch) unvollständig ist, EINMAL im Hintergrund
      // nachladen und die Box danach genau einmal neu aufbauen (skipPreload verhindert eine Schleife).
      if(!skipPreload&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.preloadCache==='function'){
        Promise.resolve(window.__onlineCaseSync.preloadCache()).then(()=>{if(box.style.display!=='none')renderSwitcherPanelV161(anchorEl,true);}).catch(()=>{});
      }
    }else{
      activeId=typeof window.caseIdentityOf==='function'?window.caseIdentityOf(state):null;
      list=sortedRegistryV161();
    }
    box.innerHTML=list.length?list.map(e=>`<div class="case-switcher-item ${e.id===activeId?'active':''}" data-case-id="${escAttr(e.id)}">${e.id===activeId?'✓ ':''}${esc(e.label)}</div>`).join(''):'<div class="case-switcher-empty">Noch keine weiteren Fälle geladen.</div>';
    const r=anchorEl.getBoundingClientRect();
    box.style.left=`${r.left+window.scrollX}px`;
    box.style.top=`${r.bottom+window.scrollY+2}px`;
    box.style.width=`${Math.max(r.width,220)}px`;
    box.style.display='block';
  }
  function wireCaseMiniV161(el){
    if(!el||el.dataset.switcherWiredV161)return;
    el.dataset.switcherWiredV161='1';
    el.classList.add('case-mini-switchable');
    const chevron=document.createElement('span');
    chevron.className='case-mini-chevron';
    chevron.textContent='▾';
    chevron.title='Fall wechseln';
    el.appendChild(chevron);
    el.addEventListener('click',()=>{
      const box=switcherPanelV161();
      if(box.style.display==='block'){box.style.display='none';return}
      renderSwitcherPanelV161(el);
    });
  }
  function wireAllCaseMinisV161(){document.querySelectorAll('.case-mini').forEach(wireCaseMiniV161)}

  const oldUpdateCaseHeaderSwitcherV161=window.updateCaseHeader;
  if(typeof oldUpdateCaseHeaderSwitcherV161==='function'){
    window.updateCaseHeader=function(){
      const r=oldUpdateCaseHeaderSwitcherV161.apply(this,arguments);
      wireAllCaseMinisV161();
      return r;
    };
    try{updateCaseHeader=window.updateCaseHeader}catch(_e){}
  }
  setTimeout(wireAllCaseMinisV161,0);
})();
