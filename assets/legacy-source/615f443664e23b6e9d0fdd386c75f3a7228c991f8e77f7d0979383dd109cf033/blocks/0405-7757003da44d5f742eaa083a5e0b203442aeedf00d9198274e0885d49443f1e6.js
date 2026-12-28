
/* Reduziertes „Solo"-Fenster (Nutzerwunsch 2b/3): ein Modul in einem eigenen, menülosen Browserfenster.
   Auth = Session-Cookie ⇒ das neue Fenster ist im echten Browser automatisch eingeloggt (/api/me);
   der Fall wird über die Hash-URL mitgegeben und vor dem Öffnen des Moduls geladen. */
(function(){
  window.__moduleSolo=function(key){
    var caseId='';
    try{ caseId=window.__activeServerCaseId||''; }catch(_e){}
    if(!caseId){ try{ if(typeof caseIdentityOf==='function') caseId=caseIdentityOf(window.state)||''; }catch(_e){} }
    var u=location.pathname+'#solo='+encodeURIComponent(key)+(caseId?('~'+encodeURIComponent(caseId)):'');
    var name='betreuung_solo_'+key+(caseId?('_'+caseId):'');
    var _W=1200,_H=860; if(key==='dashboard'){ try{ _W=Math.min(1640,(screen.availWidth||1640)-24); _H=Math.min(1000,(screen.availHeight||1000)-24); }catch(_e){} }
    var w=window.open(u,name,'width='+_W+',height='+_H+',menubar=no,toolbar=no,location=no,status=no');
    try{ if(w){w.focus();} else {(window.toast||function(){})('Pop-up wurde blockiert - bitte Pop-ups für diese Seite erlauben.');} }catch(_e){}
    return w;
  };
  var hash=String(location.hash||'');
  var m=hash.match(/^#solo=([^~]+)(?:~([\s\S]*))?$/);
  if(!m)return;
  var key=decodeURIComponent(m[1]||''), caseId=m[2]?decodeURIComponent(m[2]):'';
  window.__soloMode={key:key,caseId:caseId};
  try{document.documentElement.classList.add('solo-boot');}catch(_e){}
  if(key!=='stammdaten'){try{document.documentElement.setAttribute('data-solo-modal','1');}catch(_e){}}
  try{if(!document.getElementById('soloLoader')){var _sl=document.createElement('div');_sl.id='soloLoader';_sl.innerHTML='<div class="sl-spin"></div><div>Wird geladen …</div>';(document.body||document.documentElement).appendChild(_sl);}}catch(_e){}
  var OPENERS={dashboard:'openDashboard',stammdaten:'goStart',kichat:'openCaseChat',kalender:'openCalendarFullView',aufgaben:'openTodoFullView',fristen:'openFristenModal',wiedervorlagen:'openFollowupsWorkspace',adressbuch:'showImportedAddressbook',email:'openMailApp',falluebersicht:'openCaseOverview',falldoku:'openDocumentationView',dokumente:'openDokumenteModal'};
  var opened=false;
  function revealSolo(){var l=document.getElementById('soloLoader');if(!l||l.__gone)return;l.__gone=1;l.style.opacity='0';setTimeout(function(){try{l.remove();}catch(_e){}},380);}
  function waitReveal(t){t=t||0;var rdy=false;try{ if(key==='stammdaten'){rdy=t>=2;} else {var md=document.getElementById('modal');var vis=md&&!md.classList.contains('hidden');var bd=document.getElementById('modalBody');var ld=bd&&/lädt|wird geladen|zusammengestellt/i.test(bd.textContent||'');rdy=!!(vis&&!ld&&bd&&bd.children.length);} }catch(_e){rdy=true;} if(rdy||t>45){revealSolo();}else{setTimeout(function(){waitReveal(t+1);},150);} }
  window.__soloReveal=revealSolo;
  function _soloChkLogin(){if(opened)return;var lg=document.getElementById('loginGateOverlay');var pw=lg&&lg.querySelector('input[type=password]');if(lg&&pw&&pw.offsetParent!==null&&getComputedStyle(lg).display!=='none'){revealSolo();return;}setTimeout(_soloChkLogin,400);}setTimeout(_soloChkLogin,700);
  setTimeout(revealSolo,9000);
  function openModule(){
    if(opened)return;
    var fn=OPENERS[key];
    if(fn&&typeof window[fn]==='function'){ opened=true; try{document.title='Betreuung – '+key;}catch(_e){} try{window[fn]();}catch(_e){} waitReveal(0); }
    else { setTimeout(function(){ if(!opened&&fn&&typeof window[fn]==='function'){opened=true;try{window[fn]();}catch(_e){}waitReveal(0);} else {revealSolo();} }, 800); }
  }
  window.addEventListener('appLoginReady',function(ev){
    if(!window.__soloMode||opened)return;
    var mode=(ev&&ev.detail&&ev.detail.mode)||window.__appMode;
    var proceed=function(){ setTimeout(openModule, key==='stammdaten'?60:220); };
    try{
      if(caseId&&mode==='online'&&window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'&&caseId!==(window.__activeServerCaseId||'')){
        Promise.resolve(window.__onlineCaseSync.open(caseId)).then(proceed).catch(proceed); return;
      }
      if(caseId&&mode!=='online'&&typeof window.switchToCase==='function'){ try{window.switchToCase(caseId);}catch(_e){} proceed(); return; }
    }catch(_e){}
    proceed();
  });
})();
