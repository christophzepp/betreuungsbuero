
/* Phase 4: sichtbare Sidebar-Rueckmeldung fuer die granularen Online-Rechte (can_view_cases/
   can_view_documents/can_edit_documents, siehe Plan Abschnitt K). Die eigentliche Zugriffskontrolle
   liegt serverseitig (server/auth.js requireViewCases/requireViewDocuments/... - siehe
   online-realtime-sync-script-v1's warnPermissionDeniedOnce fuer den Schreibfall); das hier ist nur
   eine sichtbare Rueckmeldung, damit ein eingeschraenkter Nutzer nicht raetseln muss, warum ein
   Bereich leer bleibt. Wrapped buildNav/buildStartNav additiv per bare Zuweisung - sicher, weil
   beide als echte function-Deklaration weiter oben in der Datei bereits global existieren (siehe
   Lehre zu Abschnitt E im Plan), keine inhaltliche Aenderung der Original-Funktionen.
   Bewusst NICHT bis in jedes einzelne Formularfeld hinein umgesetzt (Lese-/Schreibsperre pro Feld
   ueberall waere ein eigener, aehnlich grosser Umbau ueber Dutzende Editoren hinweg) - siehe Plan
   Abschnitt K, "bewusst zurueckgestellt". */
const MENU_PERMISSION_RULES=[
  ['menuDashboard',text=>text.trim()==='Dashboard'],
  ['menuStammdaten',(text,node)=>!!node?.hasAttribute?.('data-go-start')||text.trim()==='Stammdaten'],
  ['menuAiCase',text=>text.includes('KI-Fallbesprechung')],
  ['menuDocumentation',(text,node)=>!!node?.hasAttribute?.('data-case-overview-menu')||text.includes('Falldokumentation')],
  ['menuCalendar',(text,node)=>!!node?.hasAttribute?.('data-calendar-menu')],
  ['menuTasks',(text,node)=>!!node?.hasAttribute?.('data-todo-menu')],
  ['menuDeadlines',(text,node)=>!!node?.hasAttribute?.('data-fristen-menu')],
  ['menuEmail',(text,node)=>!!node?.hasAttribute?.('data-mailx-menu')||text.trim().startsWith('E-Mail')],
  ['menuAddressbook',text=>text.trim().startsWith('Adressbuch')],
  ['menuCaseFileArchive',text=>text.trim().startsWith('Archiv')],
  ['menuCaseFileSendHistory',text=>text.includes('Export- und Versandhistorie')],
  ['menuCaseFileCash',(text,node)=>!!node?.hasAttribute?.('data-handkasse-menu')],
  ['menuCaseFileAssets',(text,node)=>!!node?.hasAttribute?.('data-vermoegen-menu')],
  ['menuCaseFileLivelihood',(text,node)=>!!node?.hasAttribute?.('data-lebensunterhalt-menu')],
  ['menuCaseFileDebtRegulation',(text,node)=>!!node?.hasAttribute?.('data-schulden-menu')],
  ['menuCaseFileHousing',(text,node)=>!!node?.hasAttribute?.('data-housing-menu')],
  ['menuCaseFileFunctionalProfile',(text,node)=>!!node?.hasAttribute?.('data-functional-profile-menu')],
  ['menuCaseFileGoalPlanning',(text,node)=>!!node?.hasAttribute?.('data-goal-planning-menu')],
  ['menuCaseFileBanking',(text,node)=>!!node?.hasAttribute?.('data-bank-menu')],
  ['menuSettingsBanking',(text,node)=>!!node?.hasAttribute?.('data-bank-settings-menu')],
  ['menuFileExplorer',(text,node)=>!!node?.hasAttribute?.('data-dokumente-menu')],
  ['menuSettingsFileExplorer',(text,node)=>!!node?.hasAttribute?.('data-dok-settings-menu')],
  ['menuCaseFileHealth',(text,node)=>!!node?.hasAttribute?.('data-health-menu')],
  ['menuCaseFileApprovals',(text,node)=>!!node?.hasAttribute?.('data-approvals-menu')],
  ['menuCaseFileFolderGenerator',(text,node)=>!!node?.hasAttribute?.('data-ordnergenerator-menu')],
  ['menuCaseFile',(text,node)=>!!node?.hasAttribute?.('data-group-fallakte')],
  ['menuCaseOrgCases',(text,node)=>!!node?.hasAttribute?.('data-case-list-menu')],
  ['menuCaseOrgArchive',(text,node)=>!!node?.hasAttribute?.('data-case-archive-menu')],
  ['menuCaseOrgOverview',(text,node)=>!!node?.hasAttribute?.('data-betreuungsuebersicht-menu')],
  ['menuCaseOrgContactMonitor',(text,node)=>!!node?.hasAttribute?.('data-kontakt-menu')],
  ['menuCaseOrgIntake',(text,node)=>!!node?.hasAttribute?.('data-caseintake-menu')],
  ['menuCaseOrgOuttake',(text,node)=>!!node?.hasAttribute?.('data-caseouttake-menu')],
  ['menuCaseOrganization',(text,node)=>!!node?.hasAttribute?.('data-group-fallverwaltung')],
  ['menuOfficeInbox',(text,node)=>!!node?.hasAttribute?.('data-inbox-menu')],
  ['menuOfficeOnlineForms',(text,node)=>!!node?.hasAttribute?.('data-online-forms-menu')],
  ['menuOfficeFinance',(text,node)=>!!node?.hasAttribute?.('data-finance-menu')],
  ['menuOfficeInvoices',(text,node)=>!!node?.hasAttribute?.('data-invoice-menu')],
  ['menuOfficeMileage',(text,node)=>!!node?.hasAttribute?.('data-mileage-menu')],
  ['menuOfficeQualifications',(text,node)=>!!node?.hasAttribute?.('data-quali-menu')],
  ['menuOfficeOrganization',(text,node)=>!!node?.hasAttribute?.('data-group-buero')],
  ['menuBackup',(text,node)=>!!node?.hasAttribute?.('data-backup-status-menu')||text.trim().startsWith('Sicherung')],
  ['menuSettingsDataAdmin',(text,node)=>!!node?.hasAttribute?.('data-case-admin-menu')],
  ['menuSettingsOfficeProfile',(text,node)=>!!node?.hasAttribute?.('data-office-profile-menu')],
  ['menuSettingsSendAccounts',text=>text.includes('Export- und Versandkonten')],
  ['menuSettingsMail',(text,node)=>!!node?.hasAttribute?.('data-mail-settings-menu')],
  ['menuSettingsCalendarContacts',(text,node)=>!!node?.hasAttribute?.('data-calconn-menu')],
  ['menuSettingsMaps',(text,node)=>!!node?.hasAttribute?.('data-map-settings-menu')],
  ['menuSettingsAi',text=>text.includes('KI-Direktverbindung')],
  ['menuSettingsSystem',text=>text.includes('Systemdiagnose')],
  // Einheitliches Einstellungsmenü (27.08.2026): online ist der Gruppenkopf selbst der Knopf
  // zum Dialog, es gibt keinen eigenen Eintrag „Alle Einstellungen" mehr. Das Gruppenrecht
  // menuSettings entscheidet damit unmittelbar über den Zugang zum ganzen Menü.
  ['menuSettings',(text,node)=>!!node?.hasAttribute?.('data-group-verbindungen')],
  /* Der Einstieg ins Einstellungsmenü sitzt online im Nutzer-Menü (27.08. abends) - er hängt
     weiterhin an menuSettings, nicht an menuAdmin. */
  ['menuSettings',(text,node)=>!!node?.hasAttribute?.('data-user-menu-settings')],
  // Der Zahnrad-Schnellknopf in der Kopfzeile des Nutzermenues fuehrt an dieselbe Stelle -
  // gleiches Recht, sonst saehe ein Nutzer ohne menuSettings das Zahnrad trotzdem.
  ['menuSettings',(text,node)=>!!node?.hasAttribute?.('data-user-menu-settings-quick')],
  ['menuAdminPanel',(text,node)=>!!node?.hasAttribute?.('data-user-menu-admin')],
  ['menuAdminModeSwitch',text=>text.includes('Zu Lokal-Modus wechseln')||text.includes('Zu Online-Modus wechseln')],
  ['menuAdminFieldService',(text,node)=>!!node?.hasAttribute?.('data-user-menu-aussendienst')||text.trim()==='Außendienst'],
  ['menuAdminPassword',(text,node)=>!!node?.hasAttribute?.('data-user-menu-pw')],
  ['menuAdminMySettings',(text,node)=>!!node?.hasAttribute?.('data-user-menu-my-settings')],
  ['menuAdminExtensionTokens',(text,node)=>!!node?.hasAttribute?.('data-user-menu-ext-tokens')],
  ['menuAdminLogout',(text,node)=>!!node?.hasAttribute?.('data-user-menu-logout')||!!node?.hasAttribute?.('data-user-menu-logout-quick')||text.trim()==='Abmelden'],
  ['menuAdmin',(text,node)=>!!node?.hasAttribute?.('data-user-menu')]
];
const MENU_PERMISSION_GROUPS=[
  {key:'menuCaseFile',selector:'details[data-group-fallakte]',body:'[data-group-body="fallakte"]'},
  {key:'menuCaseOrganization',selector:'details[data-group-fallverwaltung]',body:'[data-group-body="fallverwaltung"]'},
  {key:'menuOfficeOrganization',selector:'details[data-group-buero]',body:'[data-group-body="buero"]'},
  {key:'menuSettings',selector:'details[data-group-verbindungen]',body:'[data-group-body="verbindungen"]'},
  /* auchWenn: Seit der Einstieg ins Einstellungsmenü online IM Nutzer-Menü sitzt, würde ein
     entzogenes menuAdmin auch die Einstellungen unerreichbar machen - obwohl menuSettings
     erlaubt ist. Die Gruppe öffnet deshalb auch für dieses Recht. */
  {key:'menuAdmin',selector:'details[data-user-menu]',body:'.ai-direct-body',auchWenn:['menuSettings','menuSettingsAi']}
];
function permissionValue(u,key){
  // Konto-Menü und Abmeldung sind für jede angemeldete Person erreichbar.
  if(key==='menuAdmin'||key==='menuAdminLogout')return true;
  if(!u||u.isAdmin)return true;
  const mode=window.__wieOnline()?'online':'local';
  const branch=u.permissions&&u.permissions[mode];
  if(branch&&Object.prototype.hasOwnProperty.call(branch,key))return branch[key]!==false;
  const flat='can'+key.charAt(0).toUpperCase()+key.slice(1);
  if(Object.prototype.hasOwnProperty.call(u,flat))return u[flat]!==false;
  return true;
}
window.__menuPermissionAllowed=function(key){
  const u=window.__currentUser;
  return permissionValue(u,key);
};
function navMenuText(node){
  if(!node)return '';
  const summary=node.matches&&node.matches('details')?node.querySelector(':scope > summary'):node;
  return String((summary||node).textContent||'').replace(/\s+/g,' ').trim();
}
function applyMenuPermissionUI(root){
  if(!root)return;
  const u=window.__currentUser;
  if(!u||u.isAdmin)return;
  const sidebars=new Set([root,root.closest&&root.closest('.sidebar'),document.getElementById('startSidebar'),document.querySelector('#workspace .sidebar')].filter(Boolean));
  sidebars.forEach(sb=>{
    const nodes=[...sb.querySelectorAll('button,details.ai-direct-menu')];
    nodes.forEach(node=>{
      const text=navMenuText(node);
      const rule=MENU_PERMISSION_RULES.find(([,match])=>{try{return match(text,node)}catch(_e){return false}});
      if(!rule)return;
      const allowed=permissionValue(u,rule[0]);
      node.hidden=!allowed;
      if(!allowed){
        node.setAttribute('aria-hidden','true');
        if('disabled' in node)node.disabled=true;
        node.removeAttribute('open');
      }else{
        node.removeAttribute('aria-hidden');
        if('disabled' in node)node.disabled=false;
      }
    });
    MENU_PERMISSION_GROUPS.forEach(group=>{
      [...sb.querySelectorAll(group.selector)].forEach(node=>{
        const parentAllowed=permissionValue(u,group.key)
          ||(group.auchWenn||[]).some(k=>permissionValue(u,k));
        const body=group.body?node.querySelector(group.body):null;
        const children=body?[...body.children].filter(el=>el.nodeType===1):[];
        /* Die Sonderregel für die Einstellungen-Gruppe ist entfallen: online verbirgt CSS die
           ganze Gruppe (der Einstieg sitzt jetzt im Nutzer-Menü), lokal gilt wieder die
           normale Regel „weg, wenn kein Kind sichtbar". */
        const anyVisible=!children.length||children.some(el=>!el.hidden&&el.style.display!=='none');
        node.hidden=!parentAllowed||!anyVisible;
        if(node.hidden){
          node.setAttribute('aria-hidden','true');
          node.removeAttribute('open');
        }else{
          node.removeAttribute('aria-hidden');
        }
      });
    });
  });
}
function applyOnlinePermissionUI(nav){
  if(!nav)return;
  const u=window.__currentUser;
  if(!u||u.isAdmin)return;
  applyMenuPermissionUI(nav);
  const groupsRoot=nav.querySelector('.nav-groups-root');
  if(u.canViewDocuments===false){
    [...nav.querySelectorAll('.nav-label')].filter(el=>el.textContent==='Dokumente').forEach(el=>{
      el.textContent='Dokumente (gesperrt)';el.style.opacity='0.6';
    });
    if(groupsRoot)groupsRoot.innerHTML='<div class="muted" style="padding:8px 12px;font-size:11.5px">Keine Berechtigung, Dokumente anzusehen.</div>';
  }else if(u.canEditDocuments===false&&groupsRoot&&!groupsRoot.previousElementSibling?.dataset?.permNote){
    const note=document.createElement('div');
    note.className='muted';note.dataset.permNote='1';
    note.style.cssText='padding:6px 12px 2px;font-size:11px';
    note.textContent='Nur Ansicht – keine Bearbeitungsrechte für Dokumente.';
    groupsRoot.parentNode.insertBefore(note,groupsRoot);
  }
  if(u.canViewCases===false){
    const home=nav.querySelector('[data-go-start]');
    if(home){home.disabled=true;home.title='Keine Berechtigung, Fälle anzusehen.';home.style.opacity='0.5'}
  }
}
// Das Nutzer-Menü haelt sich selbst ganz unten in .sidebar-bottom (per MutationObserver, siehe
// showBadge() in login-gate-script-v1) - hier daher keine weitere Nachsortierung noetig.
const originalBuildNavForPermissions=window.buildNav;
if(typeof originalBuildNavForPermissions==='function'){
  window.buildNav=function(){
    const result=originalBuildNavForPermissions.apply(this,arguments);
    applyOnlinePermissionUI(document.getElementById('nav'));
    return result;
  };
}
const originalBuildStartNavForPermissions=window.buildStartNav;
if(typeof originalBuildStartNavForPermissions==='function'){
  window.buildStartNav=function(){
    const result=originalBuildStartNavForPermissions.apply(this,arguments);
    applyOnlinePermissionUI(document.getElementById('startNav'));
    return result;
  };
}
let menuPermissionApplyScheduled=false;
function scheduleMenuPermissionApply(){
  if(menuPermissionApplyScheduled)return;
  menuPermissionApplyScheduled=true;
  setTimeout(()=>{
    menuPermissionApplyScheduled=false;
    applyMenuPermissionUI(document.getElementById('nav'));
    applyMenuPermissionUI(document.getElementById('startNav'));
  },0);
}
try{
  new MutationObserver(scheduleMenuPermissionApply).observe(document.body,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',scheduleMenuPermissionApply);
}catch(_e){}
