
(function(){
  'use strict';
  function ensure(){
    if(document.getElementById('sbReopen'))return;
    var bd=document.createElement('div');bd.id='sbBackdrop';bd.addEventListener('click',close);
    var btn=document.createElement('button');btn.id='sbReopen';btn.type='button';
    btn.setAttribute('aria-label','Menüleiste aufklappen');btn.title='Menüleiste aufklappen';
    btn.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>';
    btn.addEventListener('click',function(e){e.stopPropagation();toggle();});
    document.body.appendChild(bd);document.body.appendChild(btn);
  }
  function open(){document.body.classList.add('sb-open');}
  function close(){document.body.classList.remove('sb-open');}
  function toggle(){document.body.classList.toggle('sb-open');}
  window.__sidebarClose=close;
  // Nach Klick auf einen Menü-Eintrag (öffnet i.d.R. ein Modal) die Overlay-Leiste wieder schließen.
  document.addEventListener('click',function(e){
    if(!document.body.classList.contains('sb-open'))return;
    var t=e.target&&e.target.closest?e.target.closest('.sidebar,.start-sidebar'):null;
    if(t&&e.target.closest('button,a,[role=button],.service-accounts-btn,.nav-btn'))setTimeout(close,10);
  },true);
  // Wird der Viewport wieder breit genug (Leiste ohnehin sichtbar), Overlay-Zustand zurücksetzen.
  window.addEventListener('resize',function(){if(window.innerWidth>900)close();});
  if(document.body)ensure();else document.addEventListener('DOMContentLoaded',ensure);
})();
