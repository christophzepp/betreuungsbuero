
(function(){
'use strict';
/* Nutzerwunsch: Kalender-Verbindungen (eigene Kalender verbinden, Privat/Öffentlich, Kalender wählen)
   auch als Schnellzugriff im Einstellungen-Untermenü unterhalb der Mail-Einstellungen - OHNE das volle
   Admin-Panel (schlanker Einzeldialog openCalendarConnectionsOnly, gleiches Muster wie mail-settings-
   und office-profile-shortcut). Nur im Online-Modus (Kalenderverbindungen wirken nur serverseitig). */
function makeBtn(){
  const btn=document.createElement('button');
  btn.type='button'; btn.dataset.calconnMenu='1'; btn.className='service-accounts-btn';
  btn.onclick=function(){ if(window.__adminPanel&&window.__adminPanel.openCalendarConnectionsOnly)window.__adminPanel.openCalendarConnectionsOnly(); };
  btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg></span>Kalender, Aufgaben &amp; Kontakte</span> <span class="ai-status-indicator" data-calconn-status title="Kalenderverbindung noch nicht konfiguriert">•</span>';
  setTimeout(function(){ if(window.__updateCalConnIndicator)window.__updateCalConnIndicator(); },0);
  return btn;
}
// Idempotent + selbstkorrigierend: gehört zwischen Mail-Einstellungen und Karten-Einstellungen. Da die
// Karten-Verknüpfung ERST NACH diesem Skript installiert, mehrfach (auch verzögert) einsortieren und
// dabei einen evtl. falsch platzierten Button vorher entfernen.
function install(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    const mail=box.querySelector('[data-mail-settings-menu]');
    const karten=box.querySelector('[data-map-settings-menu]');
    if(!mail&&!karten)return; // nur die Einstellungen-Box
    const old=box.querySelector('[data-calconn-menu]'); if(old)old.remove();
    const btn=makeBtn();
    if(karten)karten.insertAdjacentElement('beforebegin',btn);
    else mail.insertAdjacentElement('afterend',btn);
  });
}
/* 30.08.2026 (Nutzerentscheid, Aufraeumrunde): Im Aussendienst wurde dieser Eintrag
   eigens gebaut und sofort wieder versteckt (Ausblend-CSS + WEG_TEXT 'Kalender, Aufgaben
   & Kontakte') - reine Leerarbeit samt Indikator-Zeitschaltung. Der Klon bringt den im
   Buero gebauten Eintrag ohnehin mit; um DEN kuemmern sich CSS und Kompat-Durchgang. */
window.addEventListener('appLoginReady',()=>{ if(window.__wieOnline()&&!window.__adSnapshotId){ install(); setTimeout(install,400); setTimeout(install,1000); } });
})();
