
(function(){
'use strict';
/* Nutzerwunsch Runde 12: Karten-/Navigationseinstellungen als eigener Seitenleisten-Schnellzugriff
   im Einstellungen-Untermenü, exakt dasselbe Zweisurface-Muster wie Bürostammdaten (siehe
   office-profile-shortcut-script-v1) - eigenstaendiger #modal-Dialog statt Sprung ins Admin-Panel,
   sichtbar fuer ALLE eingeloggten Nutzer, editierbar fuer Admins ODER can_manage_map_settings. */
function canEdit(){
  return !!(window.__currentUser?.isAdmin||window.__currentUser?.canManageMapSettings);
}
window.openMapSettingsModal=async function(){
  /* Online abgeloest (27.08.2026): Dieser Einzeldialog ist im Einstellungsmenue
     aufgegangen. Das Menue rendert __mapSettingsForm selbst, nicht ueber diese Funktion. */
  if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('karten');
  const modal=document.getElementById('modal');
  if(!modal)return;
  modal.classList.remove('hidden');
  document.getElementById('modalTitle').textContent='Karten-Einstellungen';
  const body=document.getElementById('modalBody');
  body.innerHTML='<p>Lädt …</p>';
  if(!window.__mapSettingsForm?.renderInto){body.innerHTML='<p>Karten-Einstellungen-Modul konnte nicht geladen werden.</p>';return}
  await window.__mapSettingsForm.renderInto(body,!canEdit());
};
function install(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-map-settings-menu]'))return;
    const btn=document.createElement('button');
    btn.type='button';
    btn.dataset.mapSettingsMenu='1';
    btn.className='service-accounts-btn';
    btn.onclick=function(){window.openMapSettingsModal();};
    btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg></span>Karten-Einstellungen</span> <span class="ai-status-indicator" data-map-settings-status>•</span>';
    const office=box.querySelector('[data-office-profile-menu]');
    if(office)office.insertAdjacentElement('afterend',btn);else box.appendChild(btn);
  });
}
window.addEventListener('appLoginReady',()=>{install();});
})();
