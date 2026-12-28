
(function(){
'use strict';
/* Nutzerwunsch: die Mail-Einstellungen (SMTP-Konfiguration fürs "Passwort vergessen" und den
   Direktversand, bisher nur über Nutzer-Menü → Admin → Tab "Mail-Einstellungen" erreichbar) sollen
   zusätzlich als Schnellzugriff im Einstellungen-Untermenü (ehemals "Verbindungen &
   Systemdiagnose") auftauchen, damit der Umweg über das volle Admin-Panel nicht jedes Mal nötig ist.
   Sichtbar für Admins UND für einzelne, über die Admin-Nutzerverwaltung per can_manage_mail_settings
   freigeschaltete Nutzer (Nutzerwunsch, Runde 5) - die eigentliche Route bleibt fuer Nicht-Berechtigte
   weiterhin gesperrt (requireMailSettings serverseitig, siehe server/routes/mail-settings.js). Admins
   springen weiterhin in den vollen Admin-Panel-Tab (bereits vertrautes Verhalten); nicht-admin
   berechtigte Nutzer bekommen stattdessen den schlanken Einzeldialog (openMailSettingsOnly), der NICHT
   die uebrigen admin-only Tabs (Nutzer, Fälle, Audit-Log, ...) zeigt. Dynamisch per JS eingefügt
   (gleiches Muster wie Systemdiagnose, addMenu() weiter oben) statt zweimal statisches Markup, da der
   Button nur bedingt existieren soll - in beiden Modi (lokal und online) sichtbar, da beide Rechte
   kontobezogen und modusunabhängig sind. */
function install(){
  document.querySelectorAll('.sidebar-bottom').forEach(box=>{
    if(box.querySelector('[data-mail-settings-menu]'))return;
    const btn=document.createElement('button');
    btn.type='button';
    btn.dataset.mailSettingsMenu='1';
    btn.className='service-accounts-btn';
    btn.onclick=function(){
      // Nutzerwunsch: dieser Seitenleisten-Eintrag soll NICHT das volle Admin-Panel oeffnen
      // (gleiches Feedback wie bei Buerostammdaten, siehe office-profile-shortcut-script-v1) - auch
      // Admins bekommen hier den schlanken, eigenstaendigen Mail-Einstellungen-Dialog
      // (openMailSettingsOnly) statt des Admin-Panel-Tabs. Das volle Admin-Panel bleibt der Ort, an dem
      // ein Admin die serverweite SMTP-Konfiguration verwaltet (identische renderMailTab-Logik).
      if(!window.__adminPanel?.openMailSettingsOnly)return;
      window.__adminPanel.openMailSettingsOnly();
    };
    btn.innerHTML='<span style="display:flex;align-items:center;gap:9px"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><polyline points="22 6 12 13 2 6"></polyline></svg></span>Mail-Einstellungen</span> <span class="ai-status-indicator" data-mail-settings-status>•</span>';
    const diag=box.querySelector('[data-phase6-menu]');
    if(diag)diag.insertAdjacentElement('afterend',btn);else box.appendChild(btn);
  });
}
window.addEventListener('appLoginReady',()=>{
  if(!window.__currentUser?.isAdmin&&!window.__currentUser?.canManageMailSettings)return;
  install();
});
})();
