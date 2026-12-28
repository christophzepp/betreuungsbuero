
/* E-Mail-Modul responsiv: unter THRESH px zeigt .mx-app nur den Lesebereich; Ordner-Leiste (.mx-rail)
   und Nachrichtenliste (.mx-list) werden zu einklappbaren Overlays mit Umschalt-Buttons. Im echten
   Mobilmodus startet das Modul mit geöffneter Liste; schmale Desktop-Fenster behalten ihr Verhalten.
   Breitenprüfung per getBoundingClientRect + ResizeObserver UND window.resize (RO-Fallback). */
(function(){
  var THRESH=780;
  function inject(app){
    if(!app.querySelector(':scope>.mx-narrow-bd')){
      var bd=document.createElement('div'); bd.className='mx-narrow-bd';
      bd.addEventListener('click',function(){app.classList.remove('mx-show-rail','mx-show-list');});
      app.appendChild(bd);
    }
    if(!app.querySelector(':scope>.mx-narrowbar')){
      var bar=document.createElement('div'); bar.className='mx-narrowbar';
      bar.innerHTML='<button type="button" class="mx-nbtn" data-mxtg="rail" title="Ordner und Konten">☰ Ordner</button>'
        +'<button type="button" class="mx-nbtn" data-mxtg="list" title="Nachrichtenliste">✉ Liste</button>';
      bar.addEventListener('click',function(e){
        var b=e.target.closest('[data-mxtg]'); if(!b)return; e.preventDefault(); e.stopPropagation();
        var k=b.getAttribute('data-mxtg');
        if(k==='rail'){ app.classList.toggle('mx-show-rail'); app.classList.remove('mx-show-list'); }
        else { app.classList.toggle('mx-show-list'); app.classList.remove('mx-show-rail'); }
      });
      app.appendChild(bar);
    }
  }
  function autoFirst(app){
    try{ if(app.querySelector('.mx-read .mx-read-head'))return; var f=app.querySelector('.mx-list .mx-msg'); if(f)f.click(); }catch(_e){}
  }
  function checkNarrow(app){
    if(!app)return;
    if(app.classList.contains('mx-mobile-adapted')&&document.documentElement.classList.contains('mobile-online-active'))return;
    var w=app.getBoundingClientRect().width; var narrow=w>0 && w<THRESH;
    if(narrow!==app.classList.contains('mx-narrow')){
      app.classList.toggle('mx-narrow',narrow);
      if(!narrow){ app.classList.remove('mx-show-rail','mx-show-list'); }
      else {
        inject(app);
        if(document.documentElement.classList.contains('mobile-online-active')){
          app.classList.remove('mx-show-rail');app.classList.add('mx-show-list');
        }else setTimeout(function(){autoFirst(app);},80);
      }
    }
  }
  function wire(app){
    if(app.__mxResp)return; app.__mxResp=true;
    app.addEventListener('click',function(e){
      if(!app.classList.contains('mx-narrow'))return;
      if(e.target.closest('.mx-list') && e.target.closest('.mx-msg')){ app.classList.remove('mx-show-list'); }
      if(document.documentElement.classList.contains('mobile-online-active') &&
         e.target.closest('.mx-rail') && e.target.closest('.mx-folder')){
        app.classList.remove('mx-show-rail');app.classList.add('mx-show-list');
      }
    });
    try{ var ro=new ResizeObserver(function(){ checkNarrow(app); }); ro.observe(app); app.__mxRo=ro; }catch(_e){}
    checkNarrow(app);
  }
  function ensure(){ var app=document.querySelector('#modal .mx-app'); if(app){ wire(app); if(app.classList.contains('mx-narrow'))inject(app); checkNarrow(app); } return app; }
  window.__mxResponsiveCheck=function(){ return ensure(); };
  var pend=false; function sched(){ if(pend)return; pend=true; setTimeout(function(){pend=false;ensure();},50); }
  function start(){
    var mb=document.getElementById('modalBody'); if(mb){ try{new MutationObserver(sched).observe(mb,{childList:true,subtree:true});}catch(_e){} }
    window.addEventListener('resize',function(){ var app=document.querySelector('#modal .mx-app'); if(app)checkNarrow(app); });
    ensure();
  }
  if(document.readyState!=='loading')start(); else document.addEventListener('DOMContentLoaded',start);
})();
