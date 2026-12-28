
/* Robustes Multi-Window (Nutzerwunsch): Sperre gegen Doppelbearbeitung desselben Falls + Live-Sync.
   Zwei sich ergaenzende Ebenen:
     - Web Locks (navigator.locks): harte Sperre zwischen Tabs/Fenstern DESSELBEN Browsers (alle Modi).
     - WebSocket-editlock (server/ws.js): Sperre ueber Nutzer/Browser/Rechner hinweg (nur Online).
   Bearbeitbar nur, wenn BEIDE Ebenen frei sind; sonst read-only-Banner + "Bearbeitung uebernehmen".
   Live-Sync der Inhalte laeuft im Online-Modus bereits ueber die Feld-Patches
   (online-realtime-sync-script-v1). Im Lokal-Modus: BroadcastChannel "geaendert -> neu laden". */
(function(){
  if(window.__mwInit)return; window.__mwInit=true;
  function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  var MW={caseId:null,mode:null,onlineByOther:false,onlineHolder:'',localByOther:false,localHeld:false,wantKey:null,ac:null,releaseLock:null};
  window.__mwState=MW; window.__mwReadOnly=false;
  window.__mwWinTag=(function(){try{return crypto.randomUUID()}catch(_e){return 'w'+Math.random().toString(36).slice(2)}})();
  /* Online-Modus (Nutzerwunsch): ECHTE Echtzeit-Kollaboration statt Sperre - die Feld-Patches der
     Realtime-Synchronisation halten alle Fenster/Nutzer live abgeglichen; auf read-only wird online
     verzichtet. Lokal (ohne Server-Merge) bleibt die Web-Locks-Sperre bestehen. Notschalter:
     window.__mwCollabOnline=false stellt das alte Sperrverhalten wieder her. */
  window.__mwCollabOnline=true;

  function recompute(){ window.__mwReadOnly=!!(MW.onlineByOther||MW.localByOther); renderBanner(); }

  function bannerEl(){ var b=document.getElementById('mwLockBanner'); if(!b){b=document.createElement('div');b.id='mwLockBanner';b.className='mw-lockbanner';(document.body||document.documentElement).appendChild(b);} return b; }
  function renderBanner(){
    var b=bannerEl();
    if(!window.__mwReadOnly){ b.style.display='none'; return; }
    var who=(MW.onlineByOther&&MW.onlineHolder)?('von '+esc(MW.onlineHolder)):'in einem anderen Fenster';
    b.innerHTML='<span class="mw-ico">&#128274;</span><span class="mw-txt">Dieser Fall wird gerade '+who+' bearbeitet. Sie sehen ihn <b>schreibgesch&uuml;tzt</b> &ndash; &Auml;nderungen werden erst gespeichert, wenn Sie die Bearbeitung &uuml;bernehmen.</span><button type="button" class="mw-take">Bearbeitung &uuml;bernehmen</button>';
    var btn=b.querySelector('.mw-take'); if(btn)btn.onclick=takeover;
    b.style.display='flex';
  }
  function takeover(){
    if(MW.onlineByOther&&typeof window.__mwSendClaim==='function')window.__mwSendClaim();
    if(MW.localByOther&&!MW.onlineByOther){ try{alert('Dieser Fall ist bereits in einem anderen Fenster dieses Browsers geöffnet. Bitte schließen Sie ihn dort – die Bearbeitung wechselt dann automatisch hierher.');}catch(_e){} }
  }

  function releaseLocalLock(){
    MW.wantKey=null;
    if(MW.ac){try{MW.ac.abort()}catch(_e){}MW.ac=null;}
    if(MW.releaseLock){try{MW.releaseLock()}catch(_e){}MW.releaseLock=null;}
    MW.localHeld=false; MW.localByOther=false;
  }
  function acquireLocalLock(key){
    releaseLocalLock();
    if(!(navigator&&navigator.locks&&navigator.locks.request))return; // ohne Web Locks nur Online-/BC-Ebene
    MW.wantKey=key;
    var ac=null; try{ac=new AbortController()}catch(_e){ac=null}
    MW.ac=ac;
    var opts={mode:'exclusive'}; if(ac)opts.signal=ac.signal;
    try{
      navigator.locks.request(key,opts,function(){
        MW.localByOther=false; MW.localHeld=true; recompute();
        return new Promise(function(res){ MW.releaseLock=res; });
      })['catch'](function(){});
    }catch(_e){}
    try{ navigator.locks.query().then(function(st){
      if(MW.wantKey!==key||MW.localHeld)return;
      var held=(st.held||[]).some(function(h){return h.name===key;});
      if(held){ MW.localByOther=true; recompute(); }
    })['catch'](function(){}); }catch(_e){}
  }

  window.__mwActiveCase=function(caseId,mode){
    releaseLocalLock();
    MW.caseId=caseId||null; MW.mode=mode||null;
    MW.onlineByOther=false; MW.onlineHolder='';
    const collabOnline=(mode==='online'&&window.__mwCollabOnline!==false);
    if(caseId&&!collabOnline)acquireLocalLock('betreuung-case:'+(mode==='online'?caseId:'local'));
    if(!caseId){try{var pb=document.getElementById('mwPresenceBadge');if(pb)pb.style.display='none'}catch(_e){}}
    recompute();
  };
  window.__mwSetOnlineLock=function(holder,myWindowId){
    if(window.__mwCollabOnline!==false){ MW.onlineByOther=false; MW.onlineHolder=''; recompute(); return; }
    MW.onlineByOther=!!(holder&&holder.windowId&&holder.windowId!==myWindowId);
    MW.onlineHolder=MW.onlineByOther?(holder.displayName||''):'';
    recompute();
  };

  /* Dezenter Live-Hinweis (Kollaborationsmodus): wer arbeitet gerade gleichzeitig in diesem Fall. */
  window.__mwPresenceBadge=function(others){
    var b=document.getElementById('mwPresenceBadge');
    if(!others||!others.length){ if(b)b.style.display='none'; return; }
    if(!b){b=document.createElement('div');b.id='mwPresenceBadge';b.className='mw-presence';(document.body||document.documentElement).appendChild(b);}
    var names=others.map(function(u){return esc((u&&u.displayName)||'')}).filter(Boolean).join(', ');
    b.innerHTML='<span class="dot"></span><span>Live im Fall: '+names+'</span>';
    b.title='Dieser Fall wird gerade gleichzeitig bearbeitet – Änderungen werden in Echtzeit synchronisiert.';
    b.style.display='flex';
  };
  var bc=null; try{bc=new BroadcastChannel('betreuung-mw')}catch(_e){bc=null}
  function reloadNotice(){
    var n=document.getElementById('mwReloadNotice');
    if(!n){n=document.createElement('div');n.id='mwReloadNotice';n.className='mw-reload';(document.body||document.documentElement).appendChild(n);}
    n.innerHTML='<span>Dieser Fall wurde in einem anderen Fenster ge&auml;ndert.</span><button type="button" class="mw-go">Neu laden</button><button type="button" class="mw-x" title="Schließen">×</button>';
    var go=n.querySelector('.mw-go'); if(go)go.onclick=function(){location.reload()};
    var x=n.querySelector('.mw-x'); if(x)x.onclick=function(){n.style.display='none'};
    n.style.display='flex';
  }
  if(bc){ bc.onmessage=function(ev){ var m=(ev&&ev.data)||{}; if(m.type==='case-saved'&&m.from!==window.__mwWinTag&&window.__appMode!=='online')reloadNotice(); }; }

  function initLocalLock(){
    if(window.__appMode==='online')return;
    try{
      var has=typeof caseIdentityOf==='function'&&window.state&&caseIdentityOf(window.state);
      if(has&&MW.mode!=='local'){ MW.mode='local'; MW.caseId='local'; acquireLocalLock('betreuung-case:local'); recompute(); }
    }catch(_e){}
  }
  var _mwPrevSave=window.saveState;
  window.saveState=function(){
    var r=(typeof _mwPrevSave==='function'?_mwPrevSave:function(){}).apply(this,arguments);
    if(window.__appMode!=='online'){
      try{ bc&&bc.postMessage({type:'case-saved',from:window.__mwWinTag}); }catch(_e){}
      try{ initLocalLock(); }catch(_e){}
    }
    return r;
  };
  try{saveState=window.saveState}catch(_e){}
  window.addEventListener('pagehide',releaseLocalLock);
  setTimeout(initLocalLock,1500);
})();
