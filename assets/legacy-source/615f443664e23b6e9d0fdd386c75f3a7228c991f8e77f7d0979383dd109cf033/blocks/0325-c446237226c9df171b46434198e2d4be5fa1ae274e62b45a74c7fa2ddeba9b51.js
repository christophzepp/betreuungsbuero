
(function(){
'use strict';
/* Nutzerwunsch Runde 11 Nachtrag: Buerostammdaten sind im Einstellungen-Untermenü als eigener
   Schnellzugriff erreichbar, ABSICHTLICH NICHT mehr als Sprung ins Admin-Panel (Nutzer-Feedback:
   "das Menü in der Seitenleiste sollte nicht das gleiche sein wie das vom Admin-Menü") - das
   Admin-Panel bleibt die admin-only Stelle, an der ein Admin die Buerostammdaten fuer alle
   Online-Nutzer VORGIBT; dieser Seitenleisten-Eintrag ist ein eigenstaendiger #modal-Dialog, der
   dieselbe Formular-/Speicherlogik wiederverwendet (window.__officeProfileForm.renderInto, siehe
   admin-panel-script-v1) OHNE die uebrigen, hier voellig unpassenden Admin-Tabs (Nutzer, KI-
   Zugangsdaten, ...) mit anzuzeigen. Sichtbar fuer ALLE eingeloggten Nutzer (nicht mehr admin-only) -
   nur editierbar fuer Admins ODER Nutzer mit der neuen can_manage_office_profile-Berechtigung
   (online: Einstellungen → Personen, lokal: Admin-Panel → Nutzer & Rechte - siehe
   window.__rechteVergabeOrt), alle anderen sehen eine schreibgeschuetzte Ansicht mit Hinweistext. */
function canEdit(){
  return !!((window.isBueroLocalMode&&window.isBueroLocalMode())
    ||window.__currentUser?.isAdmin||window.__currentUser?.canManageOfficeProfile);
}
window.openOfficeProfileModal=async function(){
  /* Online abgeloest (27.08.2026): Dieser Einzeldialog ist im Einstellungsmenue
     aufgegangen. Das Menue rendert __officeProfileForm selbst. */
  if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('stammdaten');
  const modal=document.getElementById('modal');
  if(!modal)return;
  modal.classList.remove('hidden');
  document.getElementById('modalTitle').textContent='Bürostammdaten';
  const body=document.getElementById('modalBody');
  body.innerHTML='<p>Lädt …</p>';
  if(!window.__officeProfileForm?.renderInto){body.innerHTML='<p>Bürostammdaten-Modul konnte nicht geladen werden.</p>';return}
  await window.__officeProfileForm.renderInto(body,!canEdit());
};
function install(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-office-profile-menu]'))return;
    const btn=document.createElement('button');
    btn.type='button';
    btn.dataset.officeProfileMenu='1';
    btn.className='service-accounts-btn';
    btn.onclick=function(){window.openOfficeProfileModal();};
    btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"></path><path d="M5 21V7l8-4v18"></path><path d="M19 21V11l-6-4"></path><path d="M9 9v.01M9 12v.01M9 15v.01M9 18v.01"></path></svg></span>Bürostammdaten</span> <span class="ai-status-indicator" data-office-profile-status>•</span>';
    const mail=box.querySelector('[data-mail-settings-menu]');
    if(mail)mail.insertAdjacentElement('afterend',btn);else box.appendChild(btn);
  });
}
window.addEventListener('appLoginReady',()=>{install();});
})();
