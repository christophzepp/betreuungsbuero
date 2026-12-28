
/* Rüstet die Sidebar-Modulzeilen + die FALLDATEN-Navigation mit „Öffnen"-Icons nach:
   bestehendes ⧉ (öffnen) -> „In neuem Fenster öffnen" (__moduleSolo); neues Maximize-Icon davor
   -> „Im aktuellen Fenster öffnen". Reihenfolge je Zeile: [aktuell][neues Fenster][+ …]. */
(function(){
  if(window.__soloMode)return; /* im Solo-Fenster selbst nicht nachrüsten */
  var POPOUT='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><line x1="10" y1="14" x2="21" y2="3"/><path d="M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/></svg>';
  var MAXIC='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 1 2-2v-3"/></svg>';
  function mkMini(title,icon,key,curFn){
    var b=document.createElement('span');
    b.className='mx-nav-mini mx-nav-solo';b.setAttribute('role','button');b.setAttribute('tabindex','0');b.title=title;b.innerHTML=icon;
    var act=function(e){try{e.preventDefault();e.stopPropagation();}catch(_e){} if(curFn){try{if(window[curFn])window[curFn]();}catch(_e2){}} else {window.__moduleSolo(key);} };
    b.addEventListener('click',act);
    b.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' ')act(e);});
    return b;
  }
  function enhanceRow(host,key,curFn,hasOpen,onlyNew){
    if(!host)return;
    var summary=host.tagName==='DETAILS'?host.querySelector('summary'):host;
    if(!summary)return;
    if(summary.querySelector('.mx-nav-solo'))return;
    var cluster=summary.querySelector('span[style*="margin-left:auto"]');
    if(cluster&&(cluster.hasAttribute('data-addressbook-count')||cluster.classList.contains('ai-status-indicator'))){
      var _w=document.createElement('span');
      _w.className='mx-nav-action-group';
      _w.style.cssText='margin-left:auto;display:inline-flex;align-items:center;gap:5px';
      if(!onlyNew)_w.appendChild(mkMini('Im aktuellen Fenster öffnen',MAXIC,key,curFn));
      _w.appendChild(mkMini('In neuem Fenster öffnen',POPOUT,key,null));
      cluster.parentNode.insertBefore(_w,cluster);
      try{cluster.style.marginLeft='0';}catch(_e){}
      _w.appendChild(cluster);
      host.__soloDone=true;return;
    }
    var openMini=(hasOpen&&cluster)?cluster.querySelector('.mx-nav-mini'):null;
    var cur=onlyNew?null:mkMini('Im aktuellen Fenster öffnen',MAXIC,key,curFn);
    if(cluster&&openMini){
      openMini.removeAttribute('onclick');openMini.removeAttribute('onkeydown');openMini.onclick=null;openMini.onkeydown=null;
      openMini.title='In neuem Fenster öffnen';openMini.classList.add('mx-nav-solo');
      openMini.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();window.__moduleSolo(key);});
      openMini.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();window.__moduleSolo(key);}});
      if(cur)cluster.insertBefore(cur,openMini);
    } else if(cluster){
      var nw=mkMini('In neuem Fenster öffnen',POPOUT,key,null);
      cluster.insertBefore(nw,cluster.firstChild);
      if(cur)cluster.insertBefore(cur,nw);
    } else {
      var nw2=mkMini('In neuem Fenster öffnen',POPOUT,key,null);
      var wrap=document.createElement('span');wrap.style.cssText='margin-left:auto;display:inline-flex;align-items:center;gap:5px';
      if(cur)wrap.appendChild(cur);wrap.appendChild(nw2);summary.appendChild(wrap);
    }
  }
  function enhanceNavItem(btn,key){
    if(!btn||btn.querySelector('.mx-nav-solo'))return;
    var mini=mkMini('In neuem Fenster öffnen',POPOUT,key,null);
    btn.appendChild(mini);
  }
  function run(){
    try{
      document.querySelectorAll('.sidebar-bottom').forEach(function(box){
        enhanceRow(box.querySelector('[data-case-overview-menu]'),'falluebersicht','openCaseOverview',false,true);
        enhanceRow(box.querySelector('[data-doku-menu]'),'falldoku','openDocumentationView',false,true);
        enhanceRow(box.querySelector('[data-dokumente-menu]'),'dokumente','openDokumenteModal',false,true);
        enhanceRow(box.querySelector('[data-calendar-menu]'),'kalender','openCalendarFullView',true);
        enhanceRow(box.querySelector('[data-todo-menu]'),'aufgaben','openTodoFullView',true);
        enhanceRow(box.querySelector('[data-fristen-menu]'),'fristen','openFristenModal',true);
        enhanceRow(box.querySelector('[data-wiedervorlagen-menu]'),'wiedervorlagen','openFollowupsWorkspace',false);
        enhanceRow(box.querySelector('[data-mailx-menu]'),'email','openMailApp',true);
        enhanceRow(box.querySelector('[data-phase5-addressbook]'),'adressbuch','showImportedAddressbook',false,true);
      });
      var scopes=[document.getElementById('nav'),document.getElementById('startNav')];
      scopes.forEach(function(nav){ if(!nav)return;
        enhanceNavItem(nav.querySelector('button[onclick*="openDashboard"]'),'dashboard');
        enhanceNavItem(nav.querySelector('button[data-go-start]'),'stammdaten');
        enhanceNavItem(nav.querySelector('button[onclick*="openCaseChat"]'),'kichat');
      });
    }catch(_e){}
  }
  window.__soloEnhanceNav=run;
  window.addEventListener('appLoginReady',function(){ run();[300,800,1600,3000].forEach(function(d){setTimeout(run,d);}); });
  var _busy=false;function schedule(){ if(_busy)return; _busy=true; try{run();}catch(_e){} _busy=false; }
  function wireObs(){ try{ var mo=new MutationObserver(schedule);
    ['startPage','workspace','nav','startNav','startSidebar'].forEach(function(_id){var _el=document.getElementById(_id);if(_el)mo.observe(_el,{childList:true,subtree:true});});
    document.querySelectorAll('.sidebar-bottom,.start-sidebar').forEach(function(b){mo.observe(b,{childList:true,subtree:true});});
  }catch(_e){} }
  if(document.readyState!=='loading')wireObs(); else document.addEventListener('DOMContentLoaded',wireObs);
})();
