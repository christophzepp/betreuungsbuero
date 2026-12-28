
(function(){
'use strict';
/* Startseiten-Dashboard v3 (Nutzerwunsch): 12 Panels (Kachel-Kopf mit Zahl/Farbe + scrollbare Liste),
   nahezu Vollbild, alle Listen auf einen Blick. Fallübergreifend (Gesundheit/Genehmigungen/Fristen/
   Vergütung/Fälle) über window.__dashAllCases (online: Preload-Cache; lokal: aktiver Fall). Klick auf
   Kopf oder Zeile öffnet das jeweilige Modul. Icons im App-Stil. */
function esc2(s){return window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s);}
const ICONS={
  resubmit:'<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"></path><polyline points="3 3 3 8 8 8"></polyline><path d="M12 8.5V12l2.5 1.6"></path>',
  target:'<circle cx="12" cy="12" r="8.5"></circle><circle cx="12" cy="12" r="4.5"></circle><circle cx="12" cy="12" r="1"></circle>',
  calendar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5M9 2h6"/></svg>',
  tasks:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  contacts:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>',
  health:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.8 6.6a5 5 0 0 0-8.8-1.9A5 5 0 0 0 3.2 6.6c-1 3 1.4 6 8.8 11 7.4-5 9.8-8 8.8-11Z"/><path d="M8 12h2.5l1-2 1.5 3 1-1H16"/></svg>',
  approve:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>',
  euro:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
  receipt:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 7h8M8 11h8M8 15h5"/></svg>',
  inbox:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  mail:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
  cycle:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>',
  cases:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 4.5-9 4.5-9-4.5L12 3z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/></svg>'
};
function today0(){const d=new Date();d.setHours(0,0,0,0);return d;}
function parseIsoD(v){
  if(!v)return null;
  const s=String(v).trim(),m=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s),de=/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\D|$)/.exec(s);
  const p=m?[+m[1],+m[2]-1,+m[3]]:(de?[+de[3],+de[2]-1,+de[1]]:null);
  if(p){const d=new Date(p[0],p[1],p[2]);return d.getFullYear()===p[0]&&d.getMonth()===p[1]&&d.getDate()===p[2]?d:null;}
  const d=new Date(v);return isNaN(d)?null:d;
}
function fmtDShort(v){const d=parseIsoD(v);return d?String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear():'';}
function fmtTime(v){const d=v?new Date(v):null;return (d&&!isNaN(d))?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):'';}
function isSameDay(a,b){return a&&b&&a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();}
function daysDiff(d){return Math.round((d-today0())/86400000);}
function byDueAsc(a,b){return (a.due?a.due.getTime():9e15)-(b.due?b.due.getTime():9e15);}
function frBadge(diff){if(diff==null)return '';if(diff<0)return '<span class="fr-badge fr-over">überfällig ('+(-diff)+' T.)</span>';if(diff===0)return '<span class="fr-badge fr-soon">heute</span>';if(diff<=7)return '<span class="fr-badge fr-soon">in '+diff+' T.</span>';return '<span class="fr-badge fr-up">in '+diff+' T.</span>';}
async function safe(fn,fb){try{const v=(typeof fn==='function')?fn():fn;const r=await v;return (r==null)?fb:r;}catch(_e){return fb;}}
window.__dashOpen=function(fn){
  /* Zweite Schranke: auch ein ausgelöster Klick auf eine (theoretisch) nicht gerenderte Kachel
     darf das Modul nicht öffnen. */
  if(!dashRecht(DASH_RECHT[fn])){try{if(typeof toast==='function')toast('Für diesen Bereich fehlt die Berechtigung.');}catch(_e){}return;}
  try{if(typeof window.closeModal==='function')window.closeModal();}catch(_e){}setTimeout(function(){try{if(typeof window[fn]==='function')window[fn]();}catch(_e){}},70);};
window.__dashOpenItem=function(el){
  var d=(el&&el.dataset)||{}; var mod=d.dashmod||'', id=d.dashid||'';
  try{if(typeof window.closeModal==='function')window.closeModal();}catch(_e){}
  var later=function(fn){setTimeout(fn,300);};
  setTimeout(function(){
    try{
      if(mod==='termin'){
        if(typeof window.__calendarOpenFromMini==='function'){window.__calendarOpenFromMini(id);}
        else if(typeof window.openCalendarFullView==='function'){window.openCalendarFullView();later(function(){try{if(window.__calendarShowEditForm)window.__calendarShowEditForm(id);}catch(_e){}});}
      } else if(mod==='aufgabe'){
        if(typeof window.openTodoFullView==='function'){window.openTodoFullView();later(function(){try{if(window.__todoShowEditForm)window.__todoShowEditForm(id);}catch(_e){}});}
      } else if(mod==='frist'){
        if(typeof window.__frOpenFromMini==='function'){window.__frOpenFromMini(id);}
        else if(typeof window.openFristenModal==='function'){window.openFristenModal();later(function(){try{if(window.__frEditRow)window.__frEditRow(id);}catch(_e){}});}
      } else if(mod==='rechnung'){
        if(typeof window.openInvoiceModal==='function'){window.openInvoiceModal();later(function(){try{if(window.__invoiceEdit)window.__invoiceEdit(id);}catch(_e){}});}
      } else if(mod==='genehmigung'){
        if(typeof window.openApprovalsModal==='function')window.openApprovalsModal();
      }
    }catch(_e){}
  },70);
};

window.__dashOpenMail=function(el){var acc=el&&el.dataset?el.dataset.macc:'';var uid=el&&el.dataset?el.dataset.muid:'';var folder=el&&el.dataset?el.dataset.mfolder:'';var po=null;try{if(acc&&uid&&typeof window.__mxOpenMsg==='function')po=window.__mxOpenMsg(acc,folder,uid);}catch(_e){}if(!po){try{if(typeof window.closeModal==='function')window.closeModal();}catch(_e){}setTimeout(function(){try{if(typeof window.openMailApp==='function')window.openMailApp();}catch(_e){}},70);}};
function row(main,meta,badge,openFn,unread,clickJs,dataAttrs){var _oc=clickJs||("window.__dashOpen('"+openFn+"')");return '<div class="dash-row'+(unread?' unread':'')+'" '+(dataAttrs||'')+' role="button" tabindex="0" onclick="'+_oc+'" onkeydown="if(event.key===\'Enter\'){'+_oc+'}"><span class="dash-row-main">'+esc2(main)+'</span>'+(meta?'<span class="dash-row-meta">'+esc2(meta)+'</span>':'')+(badge||'')+'</div>';}
/* Öffner -> Menü-Recht. Die Kacheln/Panels tragen ihren Öffner ohnehin schon; darüber lässt
   sich das passende Recht eindeutig bestimmen, ohne jede Zeile anzufassen. */
const DASH_RECHT={
  openCalendarFullView:'menuCalendar',
  openFristenModal:'menuDeadlines',
  __frOpenVerguetung:'menuDeadlines',
  openTodoFullView:'menuTasks',
  openKontaktMonitor:'menuCaseOrgContactMonitor',
  openInboxModal:'menuOfficeInbox',
  openMailApp:'menuEmail',
  openDokumenteModal:'menuFileExplorer',
  openHealthModal:'menuCaseFileHealth',
  openApprovalsModal:'menuCaseFileApprovals',
  openGoalDecisionPlanning:'menuCaseFileGoalPlanning',
  openHousingModal:'menuCaseFileHousing',
  openInvoiceModal:'menuOfficeInvoices',
  openCaseIntake:'menuCaseOrgIntake',
  __dashOpenCaseCycle:'menuCaseOrganization',
  __dashComposeMail:'menuEmail',
  __dashNewGoal:'menuCaseFileGoalPlanning',
  openBetreuungsuebersichtModal:'menuCaseOrgOverview',
  /* Wiedervorlagen-Kachel: führt über __caseOverview.openFollowups in die Fallübersicht, die sich
     das Recht mit der Falldokumentation teilt. */
  __dashOpenFollowups:'menuDocumentation',
  goStart:'menuStammdaten',
  openCaseChat:'menuAiCase',
  openDocumentationView:'menuDocumentation',
  showImportedAddressbook:'menuAddressbook',
  openArchiveView:'menuCaseFileArchive',
  showExportHistory:'menuCaseFileSendHistory',
  openHandkasseModal:'menuCaseFileCash',
  openVermoegenModal:'menuCaseFileAssets',
  openLebensunterhaltModal:'menuCaseFileLivelihood',
  openSchuldenModal:'menuCaseFileDebtRegulation',
  openBankingModal:'menuCaseFileBanking',
  openOrdnergeneratorModal:'menuCaseFileFolderGenerator',
  openFinanceModal:'menuOfficeFinance',
  openOfficeBankingModal:'menuCaseFileBanking',
  openMileageModal:'menuOfficeMileage',
  openQualifikationsManager:'menuOfficeQualifications',
  openOnlineFormsModal:'menuOfficeOnlineForms',
  openCaseOuttake:'menuCaseOrgOuttake',
  openBueroAddressModal:'menuAddressbook',
  openOfficeProfileModal:'menuSettingsOfficeProfile',
  openMySettings:'menuAdminMySettings',
  // Klassik-Dialog und der KI-Bereich des Einstellungsmenüs hängen am selben Menü-Recht.
  openMySettingsKlassisch:'menuAdminMySettings',
  __einKiZugaenge:'menuAdminMySettings'
};
/* Darf der/die Angemeldete diesen Bereich sehen? Bewusst eigenständig statt permissionValue
   direkt aufzurufen: die Funktion liegt in einem anderen Script-Block und ist von hier aus nicht
   garantiert erreichbar (dieselbe Falle, die heute schon escHtml im Admin-Panel erwischt hat).
   Ist die Rechtematrix nicht lesbar, wird ANGEZEIGT statt versteckt - ein Lesefehler darf nicht
   das halbe Dashboard leeren; die Daten selbst schützen weiterhin die Server-Routen. */
function dashRecht(key){
  if(!key)return true;
  try{
    const u=window.__currentUser;
    if(!u||u.isAdmin)return true;
    if(typeof permissionValue==='function')return permissionValue(u,key)!==false;
    const zweig=(u.permissions&&u.permissions[window.__appMode==='local'?'local':'online'])||null;
    return !zweig||zweig[key]!==false;
  }catch(_e){return true;}
}
function card(icon,title,openFn,num,lvl,sub){
  if(!dashRecht(DASH_RECHT[openFn]))return '';return '<div class="dash-card" role="button" tabindex="0" onclick="window.__dashOpen(\''+openFn+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();window.__dashOpen(\''+openFn+'\')}"><div class="dash-chead"><span class="nav-icon-svg">'+(ICONS[icon]||'')+'</span><span class="dash-ctitle">'+esc2(title)+'</span></div><div class="dash-cnum'+(lvl?' '+lvl:'')+'">'+num+'</div><div class="dash-csub">'+esc2(sub)+'</div><div class="dash-copen">Öffnen →</div></div>';}
function panel(icon,title,openFn,count,lvl,rowsHtml,emptyText){
  if(!dashRecht(DASH_RECHT[openFn]))return '';
  const headAction=openFn?' role="button" tabindex="0" onclick="window.__dashOpen(\''+openFn+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();window.__dashOpen(\''+openFn+'\')}"':'';
  return '<section class="dash-panel"><div class="dash-phead'+(openFn?'':' static')+'"'+headAction+'><span class="nav-icon-svg">'+(ICONS[icon]||'')+'</span><span class="dash-ptitle">'+esc2(title)+'</span><span class="dash-pnum'+(lvl?' '+lvl:'')+'">'+count+'</span></div><div class="dash-plist">'+(rowsHtml||'<div class="dash-empty">'+esc2(emptyText||'Keine Einträge vorhanden.')+'</div>')+'</div></section>';}

const DASH_DEFAULT_LAYOUT=Object.freeze({
  version:1,columns:4,
  cards:[
    {id:'calendar.today',size:'normal'},{id:'deadlines.open',size:'normal'},
    {id:'tasks.open',size:'normal'},{id:'tasks.followups',size:'normal'},
    {id:'inbox.open',size:'normal'},{id:'mail.unread',size:'normal'},
    {id:'contacts.due',size:'normal'}
  ],
  panels:[
    {id:'calendar.today',size:'1x1'},{id:'deadlines.open',size:'1x1'},
    {id:'tasks.open',size:'1x1'},{id:'contacts.due',size:'1x1'},
    {id:'health.upcoming',size:'1x1'},{id:'approvals.open',size:'1x1'},
    {id:'goals.open',size:'1x1'},{id:'remuneration.open',size:'1x1'},
    {id:'inbox.open',size:'1x1'},{id:'mail.latest',size:'1x1'},
    {id:'casecycle.open',size:'1x1'},{id:'cases.active',size:'1x1'}
  ]
});
const DASH_PANEL_SIZES=['1x1','2x1','3x1','4x1','1x2','2x2','3x2','4x2','1x3','2x3','3x3','4x3'];
const DASH_META=[
  /* obere Kennzahlen */
  {id:'calendar.today',kind:'card',cat:'Kalender & Aufgaben',title:'Termine heute',desc:'Heutige Termine',icon:'calendar',openFn:'openCalendarFullView'},
  {id:'deadlines.open',kind:'card',cat:'Kalender & Aufgaben',title:'Fristen',desc:'Offene und überfällige Fristen',icon:'clock',openFn:'openFristenModal'},
  {id:'tasks.open',kind:'card',cat:'Kalender & Aufgaben',title:'Offene Aufgaben',desc:'Offene und überfällige Aufgaben',icon:'tasks',openFn:'openTodoFullView'},
  {id:'tasks.followups',kind:'card',cat:'Kalender & Aufgaben',title:'Wiedervorlagen',desc:'Offene Wiedervorlagen',icon:'resubmit',openFn:'__dashOpenFollowups'},
  {id:'inbox.open',kind:'card',cat:'Büroorganisation',title:'Posteingang',desc:'Unbearbeitete Dokumente',icon:'inbox',openFn:'openInboxModal'},
  {id:'mail.unread',kind:'card',cat:'Kommunikation',title:'E-Mail',desc:'Ungelesene Nachrichten',icon:'mail',openFn:'openMailApp'},
  {id:'contacts.due',kind:'card',cat:'Fallorganisation',title:'Persönliche Kontakte',desc:'Fällige Kontakte nach § 1863',icon:'contacts',openFn:'openKontaktMonitor'},
  {id:'health.upcoming',kind:'card',cat:'Fallakte',title:'Gesundheit',desc:'Anstehende Termine',icon:'health',openFn:'openHealthModal'},
  {id:'approvals.open',kind:'card',cat:'Fallakte',title:'Genehmigungen',desc:'Offene Genehmigungen',icon:'approve',openFn:'openApprovalsModal'},
  {id:'goals.open',kind:'card',cat:'Fallakte',title:'Wünsche & Ziele',desc:'Offene Planungen',icon:'target',openFn:'openGoalDecisionPlanning'},
  {id:'remuneration.open',kind:'card',cat:'Fallakte',title:'Vergütungsanträge',desc:'Offene Anträge',icon:'euro',openFn:'__frOpenVerguetung'},
  {id:'invoices.open',kind:'card',cat:'Büroorganisation',title:'Ausgangsrechnungen',desc:'Offene Rechnungen',icon:'receipt',openFn:'openInvoiceModal'},
  {id:'cases.active',kind:'card',cat:'Fallorganisation',title:'Betreuungen',desc:'Sichtbare aktive Fälle',icon:'cases',openFn:'openBetreuungsuebersichtModal'},
  {id:'documentation.recent',kind:'card',cat:'Falldaten',title:'Falldokumentation',desc:'Einträge in den letzten 30 Tagen',icon:'receipt',openFn:'openDocumentationView'},
  {id:'addressbook.count',kind:'card',cat:'Kommunikation',title:'Adressbuch',desc:'Verfügbare Kontakte',icon:'contacts',openFn:'showImportedAddressbook'},
  {id:'banking.accounts',kind:'card',cat:'Büroorganisation',title:'Banking',desc:'Konten und Zahlungsentwürfe',icon:'euro',openFn:'openOfficeBankingModal',rights:['viewBankData']},
  {id:'casecycle.open',kind:'card',cat:'Fallorganisation',title:'Fallbeginn und Fallabschluss',desc:'Offene Assistenten',icon:'cycle',openFn:'__dashOpenCaseCycle'},
  {id:'ai.usage',kind:'card',cat:'KI & System',title:'KI-Anfragen (Sitzung)',desc:'Anfragen und Tokens seit dem Seitenaufruf',icon:'target',openFn:'openCaseChat',rights:['useAi']},

  /* Listen und Schnellaktionen */
  {id:'calendar.today',kind:'panel',cat:'Kalender & Aufgaben',title:'Termine heute',desc:'Liste der heutigen Termine',icon:'calendar',openFn:'openCalendarFullView'},
  {id:'calendar.upcoming',kind:'panel',cat:'Kalender & Aufgaben',title:'Termine – nächste 7 Tage',desc:'Kommende Woche',icon:'calendar',openFn:'openCalendarFullView'},
  {id:'calendar.quick',kind:'panel',cat:'Kalender & Aufgaben',title:'Kalender – Aktionen',desc:'Kalender öffnen und Termin anlegen',icon:'calendar',openFn:'openCalendarFullView'},
  {id:'tasks.open',kind:'panel',cat:'Kalender & Aufgaben',title:'Offene Aufgaben',desc:'Alle offenen Aufgaben',icon:'tasks',openFn:'openTodoFullView'},
  {id:'tasks.overdue',kind:'panel',cat:'Kalender & Aufgaben',title:'Überfällige Aufgaben',desc:'Nur überfällige Aufgaben',icon:'tasks',openFn:'openTodoFullView'},
  {id:'tasks.followups',kind:'panel',cat:'Kalender & Aufgaben',title:'Wiedervorlagen',desc:'Offene Wiedervorlagen',icon:'resubmit',openFn:'__dashOpenFollowups'},
  {id:'tasks.quick',kind:'panel',cat:'Kalender & Aufgaben',title:'Aufgaben – Aktionen',desc:'Öffnen und neue Aufgabe',icon:'tasks',openFn:'openTodoFullView'},
  {id:'deadlines.open',kind:'panel',cat:'Kalender & Aufgaben',title:'Fristen',desc:'Alle offenen Fristen',icon:'clock',openFn:'openFristenModal'},
  {id:'deadlines.overdue',kind:'panel',cat:'Kalender & Aufgaben',title:'Überfällige Fristen',desc:'Nur überschrittene Fristen',icon:'clock',openFn:'openFristenModal'},
  {id:'deadlines.quick',kind:'panel',cat:'Kalender & Aufgaben',title:'Fristen – Aktionen',desc:'Fristen öffnen und erfassen',icon:'clock',openFn:'openFristenModal'},
  {id:'contacts.due',kind:'panel',cat:'Fallorganisation',title:'Persönliche Kontakte',desc:'Fällige und bald fällige Kontakte',icon:'contacts',openFn:'openKontaktMonitor'},
  {id:'health.upcoming',kind:'panel',cat:'Fallakte',title:'Anstehende Gesundheitstermine',desc:'Arzt, Klinik und Eingriffe',icon:'health',openFn:'openHealthModal'},
  {id:'health.quick',kind:'panel',cat:'Fallakte',title:'Gesundheit – Aktionen',desc:'Gesundheitsübersicht öffnen',icon:'health',openFn:'openHealthModal'},
  {id:'approvals.open',kind:'panel',cat:'Fallakte',title:'Offene Genehmigungen',desc:'Offene gerichtliche Genehmigungen',icon:'approve',openFn:'openApprovalsModal'},
  {id:'approvals.quick',kind:'panel',cat:'Fallakte',title:'Genehmigungen – Aktionen',desc:'Genehmigungen öffnen',icon:'approve',openFn:'openApprovalsModal'},
  {id:'goals.open',kind:'panel',cat:'Fallakte',title:'Wünsche, Ziele & Entscheidungen',desc:'Offene Planungen',icon:'target',openFn:'openGoalDecisionPlanning'},
  {id:'goals.quick',kind:'panel',cat:'Fallakte',title:'Wünsche & Ziele – Aktionen',desc:'Planung öffnen und Eintrag anlegen',icon:'target',openFn:'openGoalDecisionPlanning'},
  {id:'remuneration.open',kind:'panel',cat:'Fallakte',title:'Vergütungsanträge',desc:'Offene Vergütungsfristen',icon:'euro',openFn:'__frOpenVerguetung'},
  {id:'inbox.open',kind:'panel',cat:'Büroorganisation',title:'Posteingang',desc:'Unbearbeitete Eingangsdokumente',icon:'inbox',openFn:'openInboxModal'},
  {id:'mail.latest',kind:'panel',cat:'Kommunikation',title:'Neueste E-Mails',desc:'Neueste Nachrichten',icon:'mail',openFn:'openMailApp'},
  {id:'mail.quick',kind:'panel',cat:'Kommunikation',title:'E-Mail – Aktionen',desc:'Postfach öffnen und Nachricht verfassen',icon:'mail',openFn:'openMailApp'},
  {id:'invoices.open',kind:'panel',cat:'Büroorganisation',title:'Offene Ausgangsrechnungen',desc:'Nicht ausgeglichene Rechnungen',icon:'receipt',openFn:'openInvoiceModal',rights:['viewFinance']},
  {id:'casecycle.open',kind:'panel',cat:'Fallorganisation',title:'Fallbeginn und Fallabschluss',desc:'Offene Assistenten',icon:'cycle',openFn:'__dashOpenCaseCycle'},
  {id:'cases.active',kind:'panel',cat:'Fallorganisation',title:'Sichtbare Fälle',desc:'Für den Nutzer sichtbare Fallakten',icon:'cases',openFn:'openBetreuungsuebersichtModal'},
  {id:'documentation.recent',kind:'panel',cat:'Falldaten',title:'Letzte Falldokumentation',desc:'Neueste Einträge über alle Fälle',icon:'receipt',openFn:'openDocumentationView'},
  {id:'documentation.quick',kind:'panel',cat:'Falldaten',title:'Falldokumentation – Aktionen',desc:'Übersicht und neuen Eintrag öffnen',icon:'receipt',openFn:'openDocumentationView'},
  {id:'stammdaten.summary',kind:'panel',cat:'Falldaten',title:'Stammdaten – Überblick',desc:'Vollständigkeit des aktiven Falls',icon:'cases',openFn:'goStart'},
  {id:'reports.quick',kind:'panel',cat:'Dokumente',title:'Berichte & Dokumente',desc:'Stammdaten und Berichte bearbeiten',icon:'receipt',openFn:'goStart',rights:['viewDocuments']},
  {id:'addressbook.summary',kind:'panel',cat:'Kommunikation',title:'Adressbuch – Überblick',desc:'Kontakte und Schnellzugriff',icon:'contacts',openFn:'showImportedAddressbook'},
  {id:'fileexplorer.quick',kind:'panel',cat:'Dokumente',title:'Datei-Explorer – Aktionen',desc:'Dokumentenspeicher und Ordnergenerator öffnen',icon:'inbox',openFn:'openDokumenteModal',rights:['viewDocuments']},
  {id:'casefile.quick',kind:'panel',cat:'Fallakte',title:'Fallakte – Schnellzugriff',desc:'Finanzen, Gesundheit, Genehmigungen',icon:'cases',rights:['menuCaseFile']},
  {id:'cash.quick',kind:'panel',cat:'Fallakte',title:'Handkasse – Aktionen',desc:'Kassenbuch öffnen',icon:'euro',openFn:'openHandkasseModal',rights:['viewFinance']},
  {id:'assets.quick',kind:'panel',cat:'Fallakte',title:'Vermögen – Aktionen',desc:'Vermögensaufstellung öffnen',icon:'euro',openFn:'openVermoegenModal',rights:['viewFinance']},
  {id:'livelihood.quick',kind:'panel',cat:'Fallakte',title:'Lebensunterhalt – Aktionen',desc:'Leistungen und Lebensunterhalt',icon:'receipt',openFn:'openLebensunterhaltModal'},
  {id:'debts.quick',kind:'panel',cat:'Fallakte',title:'Schulden – Aktionen',desc:'Schuldenregulierung öffnen',icon:'receipt',openFn:'openSchuldenModal',rights:['viewFinance']},
  {id:'folders.quick',kind:'panel',cat:'Fallakte',title:'Fallordner – Aktionen',desc:'Fallordner öffnen',icon:'inbox',openFn:'openOrdnergeneratorModal',rights:['viewDocuments']},
  {id:'finance.quick',kind:'panel',cat:'Büroorganisation',title:'Finanzen – Aktionen',desc:'Finanzen, Buchhaltung, Rechnungen',icon:'euro',openFn:'openFinanceModal',rights:['viewFinance']},
  {id:'banking.quick',kind:'panel',cat:'Büroorganisation',title:'Banking – Überblick',desc:'Konten, Salden und Aufträge',icon:'euro',openFn:'openOfficeBankingModal',rights:['viewBankData']},
  {id:'mileage.quick',kind:'panel',cat:'Büroorganisation',title:'Fahrtkosten – Aktionen',desc:'Fahrten erfassen und prüfen',icon:'cycle',openFn:'openMileageModal',rights:['viewFinance']},
  {id:'qualifications.quick',kind:'panel',cat:'Büroorganisation',title:'Qualifikationen – Aktionen',desc:'Qualifikationsmanager öffnen',icon:'approve',openFn:'openQualifikationsManager'},
  {id:'onlineforms.quick',kind:'panel',cat:'Büroorganisation',title:'Online-Formulare',desc:'Formular-Assistent öffnen',icon:'receipt',openFn:'openOnlineFormsModal'},
  {id:'caseorg.quick',kind:'panel',cat:'Fallorganisation',title:'Fallorganisation – Schnellzugriff',desc:'Fälle, Intake, Outtake, Kontakte',icon:'cycle',rights:['menuCaseOrganization']},
  {id:'office.quick',kind:'panel',cat:'Büroorganisation',title:'Büroorganisation – Schnellzugriff',desc:'Posteingang, Finanzen, Fahrten',icon:'cases',rights:['menuOfficeOrganization']},
  {id:'archive.quick',kind:'panel',cat:'Dokumente',title:'Archiv & Versand',desc:'Archiv und Versandhistorie öffnen',icon:'cycle',rights:['menuCaseFile']},
  {id:'ai.quick',kind:'panel',cat:'KI & System',title:'KI – Aktionen',desc:'Fallbesprechung und Einstellungen',icon:'target',openFn:'openCaseChat',rights:['useAi']}
];
const DASH_META_MAP=new Map(DASH_META.map(function(m){return [m.kind+':'+m.id,m];}));
let dashLayoutCache=null,dashEditorDraft=null,dashEditorDrag=null,dashLayoutPending=false;
function dashClone(v){return JSON.parse(JSON.stringify(v));}
function dashMeta(kind,id){return DASH_META_MAP.get(kind+':'+id)||null;}
function dashWidgetAllowed(meta){
  if(!meta)return false;
  if(meta.openFn&&!dashRecht(DASH_RECHT[meta.openFn]))return false;
  return (meta.rights||[]).every(dashRecht);
}
function dashNormalizeLayout(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||raw.version!==1)return dashClone(DASH_DEFAULT_LAYOUT);
  const out={version:1,columns:Math.max(1,Math.min(4,parseInt(raw.columns,10)||4)),cards:[],panels:[]};
  const seenC=new Set(),seenP=new Set();
  (Array.isArray(raw.cards)?raw.cards:[]).slice(0,7).forEach(function(x){
    const id=String(x&&x.id||'');if(!dashMeta('card',id)||seenC.has(id))return;seenC.add(id);
    out.cards.push({id:id,size:x&&x.size==='compact'?'compact':'normal'});
  });
  (Array.isArray(raw.panels)?raw.panels:[]).slice(0,64).forEach(function(x){
    const id=String(x&&x.id||'');if(!dashMeta('panel',id)||seenP.has(id))return;seenP.add(id);
    let size=DASH_PANEL_SIZES.includes(String(x&&x.size||''))?String(x.size):'1x1';
    let w=Math.min(out.columns,parseInt(size,10)||1),h=Math.max(1,Math.min(3,parseInt(size.split('x')[1],10)||1));
    out.panels.push({id:id,size:w+'x'+h});
  });
  return out;
}
function dashLocalKey(){
  const uid=window.__currentUser&&window.__currentUser.id||'offline';
  return 'bb_dashboard_layout_v1_'+String(window.__appMode||'local')+'_'+String(uid);
}
function dashPendingKey(){
  const uid=window.__currentUser&&window.__currentUser.id||'offline';
  return 'bb_dashboard_pending_v1_'+String(uid);
}
function dashPendingRead(){
  try{return JSON.parse(localStorage.getItem(dashPendingKey())||'null');}catch(_e){return null;}
}
function dashPendingWrite(layout){
  try{localStorage.setItem(dashPendingKey(),JSON.stringify(layout));return true;}catch(_e){return false;}
}
function dashPendingClear(){
  try{if(typeof localStorage.removeItem==='function')localStorage.removeItem(dashPendingKey());else localStorage.setItem(dashPendingKey(),'');}catch(_e){}
}
async function dashLoadLayout(force){
  if(dashLayoutCache&&!force)return dashClone(dashLayoutCache);
  let raw=null;
  dashLayoutPending=false;
  if(window.__appMode==='online'){
    const pending=dashPendingRead();
    try{
      const r=await fetch('/api/user-prefs/dashboard',{credentials:'same-origin'});
      if(r.ok){
        raw=(await r.json()).prefs;
        if(pending){
          const normalized=dashNormalizeLayout(pending);
          const sync=await fetch('/api/user-prefs/dashboard',{method:'PUT',credentials:'same-origin',
            headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs:normalized})});
          if(sync.ok){raw=normalized;dashPendingClear();}
          else{raw=normalized;dashLayoutPending=true;}
        }
      }else if(r.status===404&&pending){
        raw=pending;dashLayoutPending=true;
      }
    }catch(_e){
      if(pending){raw=pending;dashLayoutPending=true;}
    }
  }else{
    try{raw=JSON.parse(localStorage.getItem(dashLocalKey())||'null');}catch(_e){}
  }
  dashLayoutCache=dashNormalizeLayout(raw||DASH_DEFAULT_LAYOUT);
  return dashClone(dashLayoutCache);
}
async function dashSaveLayout(value){
  const normalized=dashNormalizeLayout(value);
  dashLayoutPending=false;
  if(window.__appMode==='online'){
    const r=await fetch('/api/user-prefs/dashboard',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({prefs:normalized})});
    if(!r.ok){
      if(r.status===404){
        if(!dashPendingWrite(normalized))throw new Error('Der Server muss neu gestartet werden; auch die lokale Vormerkung ist fehlgeschlagen.');
        dashLayoutPending=true;
      }else{
        let msg='Dashboard-Layout konnte nicht gespeichert werden.';try{msg=(await r.json()).error||msg;}catch(_e){}throw new Error(msg);
      }
    }else dashPendingClear();
  }else{
    localStorage.setItem(dashLocalKey(),JSON.stringify(normalized));
  }
  dashLayoutCache=normalized;
  return dashClone(normalized);
}
function dashSizeOptions(kind,current,columns){
  const sizes=kind==='card'?['compact','normal']:DASH_PANEL_SIZES.filter(function(s){return parseInt(s,10)<=columns;});
  return sizes.map(function(s){const lab=s==='compact'?'Kompakt':(s==='normal'?'Normal':s);return '<option value="'+s+'"'+(s===current?' selected':'')+'>'+lab+'</option>';}).join('');
}
function dashEditorItem(kind,item,index){
  const meta=dashMeta(kind,item.id),allowed=dashWidgetAllowed(meta);
  return '<div class="dash-edit-item'+(allowed?'':' locked')+'" draggable="true" data-dash-edit-kind="'+kind+'" data-dash-edit-index="'+index+'" data-dash-id="'+esc2(item.id)+'" ondragstart="window.__dashEditorDragStart(event,\''+kind+'\','+index+')" ondragend="window.__dashEditorDragEnd(event)" ondragover="window.__dashEditorDragOver(event,\''+kind+'\',this)" ondrop="window.__dashEditorDrop(event,\''+kind+'\',this)">'
    +'<span class="dash-drag" title="Widget ziehen" aria-hidden="true">⠿</span><span class="dash-edit-name"><strong>'+esc2(meta.title)+'</strong><small>'+(allowed?esc2(meta.desc):'Keine Berechtigung – im Dashboard ausgeblendet')+'</small></span>'
    +'<span class="dash-edit-controls"><select aria-label="'+(kind==='card'?'Darstellung':'Widget-Größe')+'" title="'+(kind==='card'?'Darstellung':'Breite × Höhe')+'" onchange="window.__dashEditorSize(\''+kind+'\','+index+',this.value)">'+dashSizeOptions(kind,item.size,dashEditorDraft.columns)+'</select>'
    +'<button type="button" class="dash-edit-iconbtn" title="Eine Position zurück" aria-label="Eine Position zurück" onclick="window.__dashEditorMove(\''+kind+'\','+index+',-1)">↑</button>'
    +'<button type="button" class="dash-edit-iconbtn" title="Eine Position weiter" aria-label="Eine Position weiter" onclick="window.__dashEditorMove(\''+kind+'\','+index+',1)">↓</button>'
    +'<button type="button" class="dash-edit-iconbtn danger" title="Widget entfernen" aria-label="Widget entfernen" onclick="window.__dashEditorRemove(\''+kind+'\','+index+')">×</button></span></div>';
}
function dashEditorLibrary(){
  const cats=[...new Set(DASH_META.map(function(m){return m.cat;}))];
  return cats.map(function(cat){
    const items=DASH_META.filter(function(m){return m.cat===cat;});
    return '<div class="dash-library-group" data-dash-lib-group><h4>'+esc2(cat)+'</h4>'+items.map(function(meta){
      const list=meta.kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;
      const added=list.some(function(x){return x.id===meta.id;}),allowed=dashWidgetAllowed(meta);
      const full=meta.kind==='card'&&dashEditorDraft.cards.length>=7;
      const canDrag=allowed&&!added;
      return '<div class="dash-library-item'+(allowed?'':' disabled')+(added?' active':'')+'" '+(canDrag?'draggable="true" ondragstart="window.__dashEditorLibraryDragStart(event,\\\''+meta.kind+'\\\',\\\''+meta.id+'\\\')" ondragend="window.__dashEditorDragEnd(event)" ':'')+'data-dash-search="'+esc2((meta.title+' '+meta.desc+' '+cat).toLowerCase())+'"><span class="dash-library-copy"><span class="dash-library-title"><strong>'+esc2(meta.title)+'</strong><span class="dash-widget-type">'+(meta.kind==='card'?'Kennzahl':'Inhaltswidget')+'</span></span><small>'+esc2(meta.desc)+(allowed?'':' · wegen fehlender Rechte gesperrt')+'</small></span>'
        +'<button type="button" '+((added||!allowed||full)?'disabled ':'')+'onclick="window.__dashEditorAdd(\''+meta.kind+'\',\''+meta.id+'\')">'+(added?'Verwendet':(full?'Leiste voll':'Hinzufügen'))+'</button></div>';
    }).join('')+'</div>';
  }).join('');
}
function dashRenderEditor(){
  const box=document.getElementById('dashBody');if(!box||!dashEditorDraft)return;
  box.innerHTML='<div class="dash-editor"><div class="dash-editor-top"><div class="dash-editor-copy"><strong>Dashboard konfigurieren</strong><span>Widgets mit der Maus an die gewünschte Position ziehen. Die übrigen Elemente ordnen sich dabei sofort neu an.</span></div>'
    +'<label><span>Inhaltsraster</span><select onchange="window.__dashEditorColumns(this.value)"><option value="1"'+(dashEditorDraft.columns===1?' selected':'')+'>1 Spalte</option><option value="2"'+(dashEditorDraft.columns===2?' selected':'')+'>2 Spalten</option><option value="3"'+(dashEditorDraft.columns===3?' selected':'')+'>3 Spalten</option><option value="4"'+(dashEditorDraft.columns===4?' selected':'')+'>4 Spalten (Standard)</option></select></label></div>'
    +'<div class="dash-editor-main"><div class="dash-editor-layout"><section class="dash-editor-section"><div class="dash-section-head"><div><h3>Kennzahlenleiste <span class="dash-section-count">'+dashEditorDraft.cards.length+' von 7</span></h3><p class="dash-editor-hint">Kompakte Statuswerte für den schnellen Überblick. Die Darstellung „Kompakt“ zeigt nur Bezeichnung und Wert.</p></div><span class="dash-drag-help"><b>⠿</b> Ziehen zum Sortieren</span></div><div class="dash-edit-list cards" ondragover="window.__dashEditorListDragOver(event,\'card\',this)" ondrop="window.__dashEditorDrop(event,\'card\',this)">'+(dashEditorDraft.cards.map(function(x,i){return dashEditorItem('card',x,i);}).join('')||'<div class="dash-empty">Noch keine Kennzahlen ausgewählt.</div>')+'</div></section>'
    +'<section class="dash-editor-section"><div class="dash-section-head"><div><h3>Inhaltsbereich <span class="dash-section-count">'+dashEditorDraft.panels.length+' Widgets</span></h3><p class="dash-editor-hint">Listen, Übersichten und Schnellaktionen. Die Größe gibt Breite × Höhe im gewählten Raster an.</p></div><span class="dash-drag-help"><b>⠿</b> Ziehen zum Sortieren</span></div><div class="dash-edit-list panels" ondragover="window.__dashEditorListDragOver(event,\'panel\',this)" ondrop="window.__dashEditorDrop(event,\'panel\',this)">'+(dashEditorDraft.panels.map(function(x,i){return dashEditorItem('panel',x,i);}).join('')||'<div class="dash-empty">Noch keine Inhaltswidgets ausgewählt.</div>')+'</div></section></div>'
    +'<aside class="dash-editor-library"><div class="dash-library-header"><div class="dash-library-heading"><strong>Widget-Katalog</strong><span>'+DASH_META.length+' verfügbar</span></div><small>Widgets per Drag-and-drop einordnen oder über „Hinzufügen“ übernehmen. Fehlende Rechte werden transparent ausgewiesen.</small><div class="dash-library-search"><input type="search" placeholder="Widget suchen …" aria-label="Widget-Katalog durchsuchen" oninput="window.__dashEditorFilter(this.value)"></div></div>'+dashEditorLibrary()+'</aside></div>'
    +'<div class="dash-editor-actions"><button type="button" class="btn light" onclick="window.__dashEditorReset()">Standard wiederherstellen</button><button type="button" class="btn light" onclick="window.__dashEditorCancel()">Abbrechen</button><button type="button" class="btn" onclick="window.__dashEditorSave(this)">Änderungen speichern</button></div></div>';
}
window.__dashOpenEditor=async function(){dashEditorDraft=await dashLoadLayout();const title=document.getElementById('modalTitle');if(title)title.textContent='Dashboard konfigurieren';dashRenderEditor();};
window.__dashEditorCancel=function(){dashEditorDraft=null;renderDashboard();};
window.__dashEditorReset=function(){if(!confirm('Das heutige Standard-Dashboard wiederherstellen?'))return;dashEditorDraft=dashClone(DASH_DEFAULT_LAYOUT);dashRenderEditor();};
window.__dashEditorColumns=function(v){
  dashEditorDraft.columns=Math.max(1,Math.min(4,parseInt(v,10)||4));
  dashEditorDraft.panels=dashEditorDraft.panels.map(function(x){let p=String(x.size).split('x');return {id:x.id,size:Math.min(+p[0]||1,dashEditorDraft.columns)+'x'+Math.min(+p[1]||1,3)};});
  dashRenderEditor();
};
window.__dashEditorAdd=function(kind,id){
  const meta=dashMeta(kind,id);if(!dashWidgetAllowed(meta))return;
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;
  if(list.some(function(x){return x.id===id;}))return;
  if(kind==='card'&&list.length>=7)return;
  list.push({id:id,size:kind==='card'?'normal':'1x1'});dashRenderEditor();
};
window.__dashEditorRemove=function(kind,index){(kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels).splice(index,1);dashRenderEditor();};
window.__dashEditorMove=function(kind,index,delta){
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels,other=index+delta;
  if(other<0||other>=list.length)return;const tmp=list[index];list[index]=list[other];list[other]=tmp;dashRenderEditor();
};
window.__dashEditorSize=function(kind,index,size){
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;if(!list[index])return;
  if(kind==='card')list[index].size=size==='compact'?'compact':'normal';
  else if(DASH_PANEL_SIZES.includes(size)&&parseInt(size,10)<=dashEditorDraft.columns)list[index].size=size;
};
function dashEditorChildren(container,selector){
  return Array.from(container&&container.children||[]).filter(function(el){return !selector||el.matches(selector);});
}
function dashEditorCleanup(){
  document.querySelectorAll('.dash-drop-placeholder').forEach(function(el){el.remove();});
  document.querySelectorAll('.dash-edit-item.dragging,.dash-edit-item.dash-replace-target').forEach(function(el){el.classList.remove('dragging','dash-replace-target');});
  document.querySelectorAll('.dash-edit-list.is-dragover').forEach(function(el){el.classList.remove('is-dragover');});
}
function dashEditorReflow(container,mutate){
  const before=new Map();
  dashEditorChildren(container,'.dash-edit-item').forEach(function(el){if(el.getBoundingClientRect)before.set(el,el.getBoundingClientRect());});
  mutate();
  dashEditorChildren(container,'.dash-edit-item').forEach(function(el){
    const first=before.get(el);if(!first||!el.getBoundingClientRect||typeof el.animate!=='function')return;
    const last=el.getBoundingClientRect(),dx=first.left-last.left,dy=first.top-last.top;
    if(Math.abs(dx)>1||Math.abs(dy)>1)el.animate([{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'translate(0,0)'}],{duration:165,easing:'cubic-bezier(.2,.7,.2,1)'});
  });
}
function dashEditorCommitDom(kind,container){
  const current=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;
  const byId=new Map(current.map(function(item){return [item.id,item];}));
  const ordered=dashEditorChildren(container,'.dash-edit-item').map(function(el){return byId.get(el.dataset.dashId);}).filter(Boolean);
  if(ordered.length!==current.length)return;
  if(kind==='card')dashEditorDraft.cards=ordered;else dashEditorDraft.panels=ordered;
  if(dashEditorDrag&&!dashEditorDrag.fromLibrary)dashEditorDrag.index=ordered.findIndex(function(item){return item.id===dashEditorDrag.id;});
}
function dashEditorPlaceholder(kind,container){
  let placeholder=dashEditorChildren(container,'.dash-drop-placeholder')[0];
  if(!placeholder){
    placeholder=document.createElement('div');
    placeholder.className='dash-drop-placeholder';
    placeholder.dataset.dashPlaceholder=kind;
    placeholder.innerHTML='<span>Hier einordnen</span>';
  }
  return placeholder;
}
function dashEditorBeforeTarget(ev,target,container){
  const rect=target.getBoundingClientRect();
  let columns=1;
  try{columns=String(getComputedStyle(container).gridTemplateColumns||'').trim().split(/\s+/).filter(Boolean).length||1;}catch(_e){}
  return columns>1?ev.clientX<rect.left+rect.width/2:ev.clientY<rect.top+rect.height/2;
}
function dashEditorLibraryAllowed(kind,id){
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;
  return dashWidgetAllowed(dashMeta(kind,id))&&!list.some(function(item){return item.id===id;});
}
window.__dashEditorDragStart=function(ev,kind,index){
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels,item=list[index];if(!item)return;
  dashEditorDrag={kind:kind,index:index,id:item.id,fromLibrary:false};
  try{ev.currentTarget.classList.add('dragging');ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain',kind+':'+item.id);}catch(_e){}
};
window.__dashEditorLibraryDragStart=function(ev,kind,id){
  if(!dashEditorLibraryAllowed(kind,id))return;
  dashEditorDrag={kind:kind,id:id,fromLibrary:true,replaceId:null};
  try{ev.dataTransfer.effectAllowed='copyMove';ev.dataTransfer.setData('text/plain',kind+':'+id);}catch(_e){}
};
window.__dashEditorDragOver=function(ev,kind,target){
  if(!dashEditorDrag||dashEditorDrag.kind!==kind)return;
  ev.preventDefault();if(ev.stopPropagation)ev.stopPropagation();
  const container=target.parentElement;if(!container)return;
  container.classList.add('is-dragover');
  try{ev.dataTransfer.dropEffect=dashEditorDrag.fromLibrary?'copy':'move';}catch(_e){}
  const before=dashEditorBeforeTarget(ev,target,container);
  if(dashEditorDrag.fromLibrary){
    if(!dashEditorLibraryAllowed(kind,dashEditorDrag.id))return;
    if(kind==='card'&&dashEditorDraft.cards.length>=7){
      dashEditorChildren(container,'.dash-drop-placeholder').forEach(function(el){el.remove();});
      dashEditorChildren(container,'.dash-edit-item').forEach(function(el){el.classList.remove('dash-replace-target');});
      target.classList.add('dash-replace-target');dashEditorDrag.replaceId=target.dataset.dashId;return;
    }
    const placeholder=dashEditorPlaceholder(kind,container);
    dashEditorReflow(container,function(){container.insertBefore(placeholder,before?target:target.nextSibling);});
    return;
  }
  const dragged=dashEditorChildren(container,'.dash-edit-item').find(function(el){return el.dataset.dashId===dashEditorDrag.id;});
  if(!dragged||dragged===target)return;
  dashEditorReflow(container,function(){container.insertBefore(dragged,before?target:target.nextSibling);});
  dashEditorCommitDom(kind,container);
};
window.__dashEditorListDragOver=function(ev,kind,container){
  if(!dashEditorDrag||dashEditorDrag.kind!==kind)return;
  ev.preventDefault();if(ev.target!==container&&!ev.target.classList.contains('dash-empty'))return;
  container.classList.add('is-dragover');
  if(dashEditorDrag.fromLibrary){
    if(!dashEditorLibraryAllowed(kind,dashEditorDrag.id)||(kind==='card'&&dashEditorDraft.cards.length>=7))return;
    const placeholder=dashEditorPlaceholder(kind,container);
    if(placeholder!==container.lastElementChild)dashEditorReflow(container,function(){container.appendChild(placeholder);});
    return;
  }
  const dragged=dashEditorChildren(container,'.dash-edit-item').find(function(el){return el.dataset.dashId===dashEditorDrag.id;});
  if(dragged&&dragged!==dashEditorChildren(container,'.dash-edit-item').slice(-1)[0]){
    dashEditorReflow(container,function(){container.appendChild(dragged);});dashEditorCommitDom(kind,container);
  }
};
window.__dashEditorDrop=function(ev,kind,target){
  ev.preventDefault();if(ev.stopPropagation)ev.stopPropagation();
  if(!dashEditorDrag||dashEditorDrag.kind!==kind)return;
  const list=kind==='card'?dashEditorDraft.cards:dashEditorDraft.panels;
  if(typeof target==='number'){
    const to=Math.max(0,Math.min(target,list.length));
    if(dashEditorDrag.fromLibrary){
      if(!dashEditorLibraryAllowed(kind,dashEditorDrag.id)){dashEditorDrag=null;return;}
      const fresh={id:dashEditorDrag.id,size:kind==='card'?'normal':'1x1'};
      if(kind==='card'&&list.length>=7){if(to>=list.length){dashEditorDrag=null;return;}list.splice(to,1,fresh);}else list.splice(to,0,fresh);
    }else{
      const from=list.findIndex(function(item){return item.id===dashEditorDrag.id;});if(from<0){dashEditorDrag=null;return;}
      const item=list.splice(from,1)[0];list.splice(from<to?to-1:to,0,item);
    }
    dashEditorDrag=null;dashEditorCleanup();dashRenderEditor();return;
  }
  const container=target&&target.classList&&target.classList.contains('dash-edit-list')?target:(target&&target.parentElement);
  if(!container)return;
  if(dashEditorDrag.fromLibrary){
    if(!dashEditorLibraryAllowed(kind,dashEditorDrag.id)){dashEditorDrag=null;dashEditorCleanup();return;}
    const fresh={id:dashEditorDrag.id,size:kind==='card'?'normal':'1x1'};
    if(kind==='card'&&list.length>=7){
      const replaceId=dashEditorDrag.replaceId||(target.dataset&&target.dataset.dashId);
      const replaceAt=list.findIndex(function(item){return item.id===replaceId;});
      if(replaceAt<0){dashEditorDrag=null;dashEditorCleanup();return;}
      list.splice(replaceAt,1,fresh);
    }else{
      const ordered=dashEditorChildren(container,'.dash-edit-item,.dash-drop-placeholder');
      const placeholder=ordered.find(function(el){return el.classList.contains('dash-drop-placeholder');});
      let to=placeholder?ordered.indexOf(placeholder):list.length;
      if(!placeholder&&target.dataset&&target.dataset.dashId){
        const at=list.findIndex(function(item){return item.id===target.dataset.dashId;});if(at>=0)to=at;
      }
      list.splice(Math.max(0,Math.min(to,list.length)),0,fresh);
    }
  }else dashEditorCommitDom(kind,container);
  dashEditorDrag=null;dashEditorCleanup();dashRenderEditor();
};
window.__dashEditorDragEnd=function(ev){
  if(!dashEditorDrag){dashEditorCleanup();return;}
  if(!dashEditorDrag.fromLibrary){
    const item=ev&&ev.currentTarget,container=item&&item.parentElement;
    if(container)dashEditorCommitDom(dashEditorDrag.kind,container);
  }
  dashEditorDrag=null;dashEditorCleanup();dashRenderEditor();
};
window.__dashEditorFilter=function(value){
  const q=String(value||'').trim().toLowerCase();
  document.querySelectorAll('.dash-library-item').forEach(function(el){el.hidden=!!q&&!String(el.dataset.dashSearch||'').includes(q);});
  document.querySelectorAll('[data-dash-lib-group]').forEach(function(g){g.hidden=!g.querySelector('.dash-library-item:not([hidden])');});
};
window.__dashEditorSave=async function(btn){
  try{
    if(btn)btn.disabled=true;
    await dashSaveLayout(dashEditorDraft);
    const pending=dashLayoutPending;dashEditorDraft=null;
    if(typeof toast==='function')toast(pending?'Dashboard auf diesem Gerät vorgemerkt. Nach dem Serverneustart wird es automatisch zentral gespeichert.':'Dashboard gespeichert.');
    await renderDashboard();
  }catch(e){if(typeof toast==='function')toast(e&&e.message||'Speichern fehlgeschlagen.');if(btn)btn.disabled=false;}
};
window.__dashQuick=async function(fn,after,right){
  if((right&&!dashRecht(right))||!dashRecht(DASH_RECHT[fn]))return;
  try{if(typeof window.closeModal==='function')window.closeModal();}catch(_e){}
  setTimeout(async function(){try{if(typeof window[fn]==='function')await window[fn]();if(after&&typeof window[after]==='function')window[after]();}catch(_e){}},70);
};
function quickPanel(icon,title,openFn,actions){
  const head=openFn?' role="button" tabindex="0" onclick="window.__dashOpen(\''+openFn+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();window.__dashOpen(\''+openFn+'\')}"':'';
  const buttons=(actions||[]).map(function(a){
    const allowed=(!a.right||dashRecht(a.right))&&(!a.fn||dashRecht(DASH_RECHT[a.fn]));
    return '<button type="button" class="dash-quick-btn" '+(allowed?'':'disabled ')+'onclick="event.stopPropagation();window.__dashQuick(\''+(a.fn||'')+'\',\''+(a.after||'')+'\',\''+(a.right||'')+'\')">'+esc2(a.label)+'</button>';
  }).join('');
  return '<section class="dash-panel"><div class="dash-phead'+(openFn?'':' static')+'"'+head+'><span class="nav-icon-svg">'+(ICONS[icon]||'')+'</span><span class="dash-ptitle">'+esc2(title)+'</span></div><div class="dash-quick-grid">'+buttons+'</div></section>';
}
function infoPanel(icon,title,openFn,cells){
  const head=openFn?' role="button" tabindex="0" onclick="window.__dashOpen(\''+openFn+'\')" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();window.__dashOpen(\''+openFn+'\')}"':'';
  return '<section class="dash-panel"><div class="dash-phead'+(openFn?'':' static')+'"'+head+'><span class="nav-icon-svg">'+(ICONS[icon]||'')+'</span><span class="dash-ptitle">'+esc2(title)+'</span></div><div class="dash-info-grid">'+cells.map(function(c){return '<div class="dash-info-cell"><strong>'+esc2(c[0])+'</strong><span>'+esc2(c[1])+'</span></div>';}).join('')+'</div></section>';
}

window.__dashOpenFollowups=function(){ /* zugleich Öffner des Wiedervorlagen-Widgets */
  if(window.__caseOverview&&typeof window.__caseOverview.openFollowups==='function'){
    window.__caseOverview.openFollowups();
    return;
  }
  if(typeof window.openCaseOverview==='function')window.openCaseOverview();
};
window.__dashOpenCaseCycle=function(){
  const s=window.__dashCaseCycleState||{};
  if(s.intake&&dashRecht('menuCaseOrgIntake')&&typeof window.openCaseIntake==='function')return window.openCaseIntake();
  if(s.outtake&&dashRecht('menuCaseOrgOuttake')&&typeof window.openCaseOuttake==='function')return window.openCaseOuttake();
  if(typeof window.openBetreuungsuebersichtModal==='function')return window.openBetreuungsuebersichtModal();
};
window.__dashComposeMail=async function(){
  if(typeof window.openMailApp==='function')await window.openMailApp();
  setTimeout(function(){try{if(typeof window.__mxComposeTo==='function')window.__mxComposeTo({});}catch(_e){}},120);
};
window.__dashNewGoal=function(){
  if(typeof window.openGoalDecisionPlanning==='function')window.openGoalDecisionPlanning();
  setTimeout(function(){try{if(window.__goalDecisionPlanning&&typeof window.__goalDecisionPlanning.edit==='function')window.__goalDecisionPlanning.edit('goal','');}catch(_e){}},120);
};
/* D73: Nur die noch offenen Eintraege der Wunsch-/Ziel-/Bedarfsplanung. */
const GDP_TYP_LABEL={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Überprüfung'};
const GDP_ERLEDIGT={'erreicht':1,'abgeschlossen':1,'verworfen':1};
async function renderDashboard(){
  const title=document.getElementById('modalTitle');if(title)title.textContent='Dashboard';
  const box=document.getElementById('dashBody');if(!box)return;
  const layout=await dashLoadLayout();
  const active=new Set(layout.cards.concat(layout.panels).map(function(x){return x.id;}));
  const wants=function(){for(let i=0;i<arguments.length;i++)if(active.has(arguments[i]))return true;return false;};
  try{if(wants('contacts.due'))window.__kmRefreshIndicator&&window.__kmRefreshIndicator();}catch(_e){}
  const needBank=wants('banking.accounts','banking.quick')&&dashRecht('viewBankData');
  const loaded=await Promise.all([
    wants('contacts.due')?safe(async function(){
      const snapshot=await window.__kmSnapshot();
      if(!snapshot||!['list','over','soon'].every(key=>Array.isArray(snapshot[key])))throw new Error('Ungültige Kontaktauswertung.');
      return snapshot;
    },null):{over:[],soon:[],list:[]},
    wants('mail.unread','mail.latest','mail.quick')?safe(function(){return window.__mxLatestInbox?window.__mxLatestInbox(8):[];},[]):[],
    wants('inbox.open','office.quick')?safe(function(){return window.__inboxDocsGet?window.__inboxDocsGet():[];},[]):[],
    wants('calendar.today','calendar.upcoming','calendar.quick')?safe(function(){return window.__calEventsAll?window.__calEventsAll():[];},[]):[],
    wants('tasks.open','tasks.overdue','tasks.followups','tasks.quick')?safe(function(){return window.__todoItemsAll?window.__todoItemsAll():[];},[]):[],
    safe(function(){return window.__dashAllCases?window.__dashAllCases():[];},[]),
    wants('invoices.open','finance.quick')?safe(function(){return window.__invoicesGet?window.__invoicesGet():[];},[]):[],
    wants('casecycle.open','caseorg.quick')?safe(function(){return window.__ciStoreLoad?window.__ciStoreLoad():[];},[]):[],
    wants('casecycle.open','caseorg.quick')?safe(function(){return window.__coStoreLoad?window.__coStoreLoad():[];},[]):[],
    wants('addressbook.count','addressbook.summary')?safe(function(){return window.__baCollectRows?window.__baCollectRows():[];},[]):[],
    needBank?safe(async function(){if(window.__demoModus&&window.__bankDemoApi){const da=await window.__bankDemoApi('GET','/api/bank/accounts')||{};const dor=await window.__bankDemoApi('GET','/api/bank/orders')||{};return {accounts:da.accounts||[],orders:dor.orders||[]};}const rs=await Promise.all([fetch('/api/bank/accounts',{credentials:'same-origin'}),fetch('/api/bank/orders',{credentials:'same-origin'})]);return {accounts:rs[0].ok?((await rs[0].json()).accounts||[]):[],orders:rs[1].ok?((await rs[1].json()).orders||[]):[]};},{accounts:[],orders:[]}):{accounts:[],orders:[]}
  ]);
  const km=loaded[0],mails=loaded[1],inboxAll=loaded[2],eventsAll=loaded[3],todosAll=loaded[4],
    cases=loaded[5],invoices=loaded[6],intake=loaded[7],outtake=loaded[8],addressRows=loaded[9],bankDash=loaded[10];
  const now=new Date(),t0=today0();

  // ---- büroweite / fallübergreifende Aggregation ----
  const kmUnavailable=wants('contacts.due')&&!km,kmError='Kontaktdaten konnten nicht geladen werden.';
  const kmOver=(km&&km.over||[]),kmSoon=(km&&km.soon||[]);
  const frOpen=[],vergOpen=[],healthUp=[],apOpen=[],gdpOpen=[];
  const DONE_AP={genehmigt:1,abgelehnt:1,erledigt:1,nicht_erforderlich:1};
  (cases||[]).forEach(function(c){
    const cd=c.caseData||{},lab=c.label||'Fall';
    (Array.isArray(cd.fristen)?cd.fristen:[]).forEach(function(fr){
      if(!fr||fr.status==='erledigt')return;
      const d=parseIsoD(fr.dueDate),it={id:fr.id||'',label:fr.title||'(ohne Titel)',caseLabel:lab,due:d,diff:d?daysDiff(d):null};
      frOpen.push(it);
      /* Befund 25.08.2026: der Titelfilter suchte "Vergütungsantrag…", KEIN Erzeuger vergibt
         diesen Titel - die erzeugten Fristen heissen "Vergütungsabrechnung fällig (…, VBVG)".
         Das Panel war dadurch dauerhaft leer. Jetzt ueber die Kategorie, die alle Erzeuger
         setzen (category:'verguetung'); der Titel bleibt als Rueckfall fuer Handeintraege. */
      if(String(fr.category||'')==='verguetung'||/verg[uü]tungs(antrag|abrechnung)/i.test(String(fr.title||'')))vergOpen.push(it);
    });
    const hi=cd.healthInfo||{};
    [['appointments','doctor','reason','Arzttermin'],['hospital','clinic','reason','Krankenhaus'],['procedures','procedure','doctor','Eingriff']].forEach(function(spec){
      (Array.isArray(hi[spec[0]])?hi[spec[0]]:[]).forEach(function(e){
        const d=parseIsoD(e.from);if(!d||d<t0)return;
        const title=[e[spec[1]],e[spec[2]]].filter(Boolean).join(' – ')||spec[3];
        healthUp.push({label:title,caseLabel:lab,due:d});
      });
    });
    (Array.isArray(cd.approvals)?cd.approvals:[]).forEach(function(a){
      const st=String(a&&a.status||''),stKey=st.trim().toLowerCase().replace(/[ -]+/g,'_');if(DONE_AP[stKey])return;
      apOpen.push({id:a&&a.id||'',label:(a&&(a.gegenstand||a.subject||a.massnahme||a.title))||'Genehmigung',caseLabel:lab,status:st||'offen'});
    });
    /* D73: Wuensche/Ziele/Bedarfe/Entscheidungen/Ueberpruefungen - erledigte bleiben draussen.
       Termin ist das Zieldatum, ersatzweise der Pruef-/Wiedervorlagetermin. */
    const gdp=cd.goalDecisionPlanning||{};
    (Array.isArray(gdp.records)?gdp.records:[]).forEach(function(g){
      if(!g)return;
      const st=String(g.status||'');
      if(GDP_ERLEDIGT[st.toLowerCase()])return;
      const d=parseIsoD(g.targetDate||g.reviewDate);
      gdpOpen.push({label:g.title||g.statement||'(ohne Titel)',caseLabel:lab,
        typ:GDP_TYP_LABEL[String(g.type||'')]||'Eintrag',status:st||'offen',
        due:d,diff:d?daysDiff(d):null,id:g.id||''});
    });
  });
  frOpen.sort(byDueAsc);vergOpen.sort(byDueAsc);healthUp.sort(byDueAsc);gdpOpen.sort(byDueAsc);
  apOpen.sort(function(a,b){return String(a.caseLabel+' '+a.label).localeCompare(String(b.caseLabel+' '+b.label),'de');});
  const frOver=frOpen.filter(function(f){return f.diff!=null&&f.diff<0;}).length;

  const evToday=(eventsAll||[]).filter(function(e){return e&&isSameDay(new Date(e.startAt),now);}).sort(function(a,b){return String(a.startAt).localeCompare(String(b.startAt));});
  const typeOfTodo=function(t){return window.__todoItemType?window.__todoItemType(t):String(t&&t.itemType||'task');};
  const tdOpen=(todosAll||[]).filter(function(t){return t&&!t.done&&typeOfTodo(t)==='task';}).map(function(t){const d=t.dueAt?new Date(t.dueAt):null;return {id:t.id||'',title:t.title||'(ohne Titel)',caseLabel:t.caseLabel||'',due:d,diff:(d&&!isNaN(d))?daysDiff(new Date(d.getFullYear(),d.getMonth(),d.getDate())):null};}).sort(byDueAsc);
  const tdOver=tdOpen.filter(function(t){return t.diff!=null&&t.diff<0;}).length;
  const wvOpen=(todosAll||[]).filter(function(t){return t&&!t.done&&typeOfTodo(t)==='followup';}).map(function(t){const d=t.dueAt?new Date(t.dueAt):null;return {id:t.id||'',title:t.title||'(ohne Titel)',caseLabel:t.caseLabel||'',due:d,diff:(d&&!isNaN(d))?daysDiff(new Date(d.getFullYear(),d.getMonth(),d.getDate())):null};}).sort(byDueAsc);
  const wvOver=wvOpen.filter(function(w){return w.diff!=null&&w.diff<0;}).length;
  const wvToday=wvOpen.filter(function(w){return w.diff===0;}).length;
  const inOpen=(inboxAll||[]).filter(function(d){return d&&d.status!=='verarbeitet';});
  const mUnread=(mails||[]).filter(function(m){return m&&m.seen===false;}).length;
  const invOpen=(invoices||[]).filter(function(inv){return window.__invoiceOffen?window.__invoiceOffen(inv):(function(){const d=(window.__invoiceDiff&&window.__invoiceDiff(inv));return d==null||d<0;})();});
  const ciOpen=(intake||[]).filter(function(e){return e&&e.status!=='abgeschlossen';});
  const coOpen=(outtake||[]).filter(function(e){return e&&e.status!=='abgeschlossen';});
  window.__dashCaseCycleState={intake:ciOpen.length,outtake:coOpen.length};
  const metaParts=function(){return Array.prototype.slice.call(arguments).filter(function(v){return String(v||'').trim();}).join(' · ');};

  // ---- Zeilen je Thema: Fallbezug und absolutes Datum bleiben immer sichtbar ----
  const rTermine=evToday.map(function(e){return row(e.title||'(ohne Titel)',metaParts(e.caseLabel,fmtDShort(e.startAt),e.allDay?'ganztägig':fmtTime(e.startAt)),'','openCalendarFullView',false,'window.__dashOpenItem(this)','data-dashmod="termin" data-dashid="'+esc2(e.id||'')+'"');}).join('');
  const rFristen=frOpen.slice(0,80).map(function(f){return row(f.label,metaParts(f.caseLabel,f.due&&fmtDShort(f.due)),frBadge(f.diff),'openFristenModal',false,'window.__dashOpenItem(this)','data-dashmod="frist" data-dashid="'+esc2(f.id||'')+'"');}).join('');
  const rAufgaben=tdOpen.slice(0,80).map(function(t){return row(t.title,metaParts(t.caseLabel,t.due&&fmtDShort(t.due)),frBadge(t.diff),'openTodoFullView',false,'window.__dashOpenItem(this)','data-dashmod="aufgabe" data-dashid="'+esc2(t.id||'')+'"');}).join('');
  const rKontakte=[].concat(kmOver.map(function(e){return row(e.caseLabel||'Fall',e._dueIso?('fällig '+fmtDShort(e._dueIso)):'',frBadge(e._days!=null?e._days:-1),'openKontaktMonitor');}),kmSoon.map(function(e){return row(e.caseLabel||'Fall',e._dueIso?('fällig '+fmtDShort(e._dueIso)):'',frBadge(e._days!=null?e._days:0),'openKontaktMonitor');})).join('');
  const rHealth=healthUp.slice(0,80).map(function(h){return row(h.label,h.caseLabel,'<span class="fr-badge fr-up">'+esc2(fmtDShort(h.due))+'</span>','openHealthModal');}).join('');
  const rGeneh=apOpen.slice(0,80).map(function(a){return row(a.label,a.caseLabel,'<span class="fr-badge fr-soon">'+esc2(a.status)+'</span>','openApprovalsModal',false,'window.__dashOpenItem(this)','data-dashmod="genehmigung" data-dashid="'+esc2(a.id||'')+'"');}).join('');
  const rVerg=vergOpen.slice(0,80).map(function(f){return row(f.label,metaParts(f.caseLabel,f.due&&fmtDShort(f.due)),frBadge(f.diff),'openFristenModal',false,'window.__dashOpenItem(this)','data-dashmod="frist" data-dashid="'+esc2(f.id||'')+'"');}).join('');
  const rRech=invOpen.slice(0,80).map(function(inv){
    const amount=(inv.summe!=null&&String(inv.summe).trim()!==''&&isFinite(Number(inv.summe)))?Number(inv.summe).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €':'';
    const main=inv.reNummer?('RE '+inv.reNummer+(inv.empfaenger?' – '+inv.empfaenger:'')):(inv.empfaenger||'Rechnung');
    return row(main,metaParts(inv.caseLabel,inv.reDatum&&fmtDShort(inv.reDatum),amount),'','openInvoiceModal',false,'window.__dashOpenItem(this)','data-dashmod="rechnung" data-dashid="'+esc2(inv.id||'')+'"');
  }).join('');
  const rGdp=gdpOpen.slice(0,80).map(function(g){
    const badge=g.diff!=null?frBadge(g.diff):'<span class="fr-badge fr-soon">'+esc2(g.status)+'</span>';
    return row(g.label,metaParts(g.caseLabel,g.typ,g.due&&fmtDShort(g.due)),badge,'openGoalDecisionPlanning');
  }).join('');
  const rInbox=inOpen.slice(0,80).map(function(d){return row(d.sender||d.fileName||'Dokument',metaParts(d.caseLabel,d.receivedDate&&fmtDShort(d.receivedDate)),'','openInboxModal');}).join('');
  const rMail=(mails||[]).map(function(m){const from=(m.from&&(m.from.name||m.from.address))||'(unbekannt)';return row(from+' — '+(m.subject||'(ohne Betreff)'),metaParts(fmtDShort(m.date),fmtTime(m.date)),'','openMailApp',!m.seen,'window.__dashOpenMail(this)','data-macc="'+esc2(String(m.__acc||''))+'" data-muid="'+esc2(String(m.uid||''))+'" data-mfolder="'+esc2(String(m.__folder||''))+'"');}).join('');
  const rZyklen=[].concat(ciOpen.map(function(e){return row(e.label||'Fall','Fallbeginn','<span class="fr-badge fr-up">offen</span>','openCaseIntake');}),coOpen.map(function(e){return row(e.label||'Fall','Fallabschluss','<span class="fr-badge fr-up">offen</span>','openCaseOuttake');})).join('');
  const rFaelle=(cases||[]).slice(0,120).map(function(c){const cd=c.caseData||{},careRow=cd.care||{},az=careRow.fileNumber||'';return row(c.label||'Fall',metaParts(az&&('Az. '+az),careRow.courtName),'','openBetreuungsuebersichtModal');}).join('');
  const upcomingEnd=new Date(t0.getTime()+7*86400000);
  const evUpcoming=(eventsAll||[]).filter(function(e){const d=e&&new Date(e.startAt);return d&&!isNaN(d)&&d>=t0&&d<upcomingEnd;}).sort(function(a,b){return String(a.startAt).localeCompare(String(b.startAt));});
  const rUpcoming=evUpcoming.map(function(e){return row(e.title||'(ohne Titel)',metaParts(e.caseLabel,fmtDShort(e.startAt),e.allDay?'ganztägig':fmtTime(e.startAt)),'','openCalendarFullView',false,'window.__dashOpenItem(this)','data-dashmod="termin" data-dashid="'+esc2(e.id||'')+'"');}).join('');
  const rTaskOver=tdOpen.filter(function(t){return t.diff!=null&&t.diff<0;}).map(function(t){return row(t.title,metaParts(t.caseLabel,t.due&&fmtDShort(t.due)),frBadge(t.diff),'openTodoFullView',false,'window.__dashOpenItem(this)','data-dashmod="aufgabe" data-dashid="'+esc2(t.id||'')+'"');}).join('');
  const rFollow=wvOpen.map(function(w){return row(w.title,metaParts(w.caseLabel,w.due&&fmtDShort(w.due)),frBadge(w.diff),'openTodoFullView',false,'window.__dashOpenItem(this)','data-dashmod="aufgabe" data-dashid="'+esc2(w.id||'')+'"');}).join('');
  const rFrOver=frOpen.filter(function(f){return f.diff!=null&&f.diff<0;}).map(function(f){return row(f.label,metaParts(f.caseLabel,f.due&&fmtDShort(f.due)),frBadge(f.diff),'openFristenModal',false,'window.__dashOpenItem(this)','data-dashmod="frist" data-dashid="'+esc2(f.id||'')+'"');}).join('');
  const dokuRecent=[];
  (cases||[]).forEach(function(c){const cd=c.caseData||{},lab=c.label||'Fall';(Array.isArray(cd.documentationEntries)?cd.documentationEntries:[]).forEach(function(e){
    const raw=e&&((e.eventDate||e.date||e.datum||e.createdAt||e.updatedAt));const d=parseIsoD(raw);
    dokuRecent.push({title:e&&(e.title||e.subject||e.type||e.note)||'Dokumentationseintrag',caseLabel:lab,date:d,rawDate:raw||''});
  });});
  dokuRecent.sort(function(a,b){return (b.date?b.date.getTime():0)-(a.date?a.date.getTime():0);});
  const rDoku=dokuRecent.slice(0,100).map(function(e){return row(e.title,e.caseLabel+(e.rawDate?' · '+fmtDShort(e.rawDate):''),'','openDocumentationView');}).join('');
  const thirtyDaysAgo=new Date(t0.getTime()-30*86400000);
  const doku30=dokuRecent.filter(function(e){return e.date&&e.date>=thirtyDaysAgo;}).length;
  const activeState=window.__appState?window.__appState():null,activeData=activeState&&activeState.caseData||{};
  const p=activeData.person||{},care=activeData.care||{};
  const coreFields=[p.firstName,p.lastName,p.birthDate,p.street,p.postalCode||p.postal,p.city,care.fileNumber,care.courtName];
  const coreDone=coreFields.filter(function(v){return String(v||'').trim();}).length;
  const bankAccounts=bankDash.accounts||[],bankOrders=(bankDash.orders||[]).filter(function(o){return !['ausgeführt','storniert','abgelehnt'].includes(String(o.status||'').toLowerCase());});
  const bankBalance=bankAccounts.reduce(function(sum,a){return sum+(Number(a.saldo)||0);},0);
  const aiTotal=window.__aiUsageTotal||{calls:0,tokens:0};

  // ---- Widget-Inhalte: heutiger Aufbau bleibt die Standardbelegung ----
  const panelMap={
    'calendar.today':panel('calendar','Termine heute','openCalendarFullView',evToday.length,evToday.length?'':'ok',rTermine,'Heute sind keine Termine eingetragen.'),
    'calendar.upcoming':panel('calendar','Termine – nächste 7 Tage','openCalendarFullView',evUpcoming.length,evUpcoming.length?'':'ok',rUpcoming,'In den nächsten sieben Tagen sind keine Termine eingetragen.'),
    'calendar.quick':quickPanel('calendar','Kalender – Aktionen','openCalendarFullView',[
      {label:'Kalender öffnen',fn:'openCalendarFullView'},{label:'Neuer Termin',fn:'openCalendarFullView',after:'__calendarShowNewForm',right:'editCases'}
    ]),
    'deadlines.open':panel('clock','Fristen','openFristenModal',frOpen.length,frOver?'crit':(frOpen.length?'warn':'ok'),rFristen,'Keine offenen Fristen.'),
    'deadlines.overdue':panel('clock','Überfällige Fristen','openFristenModal',frOver,frOver?'crit':'ok',rFrOver,'Keine überfälligen Fristen.'),
    'deadlines.quick':quickPanel('clock','Fristen – Aktionen','openFristenModal',[
      {label:'Fristen öffnen',fn:'openFristenModal'},{label:'Neue Frist',fn:'openFristenModal',after:'__frNew',right:'editCases'}
    ]),
    'tasks.open':panel('tasks','Offene Aufgaben','openTodoFullView',tdOpen.length,tdOver?'crit':(tdOpen.length?'warn':'ok'),rAufgaben,'Keine offenen Aufgaben.'),
    'tasks.overdue':panel('tasks','Überfällige Aufgaben','openTodoFullView',tdOver,tdOver?'crit':'ok',rTaskOver,'Keine überfälligen Aufgaben.'),
    'tasks.followups':panel('resubmit','Wiedervorlagen','__dashOpenFollowups',wvOpen.length,wvOver?'crit':(wvOpen.length?'warn':'ok'),rFollow,'Keine offenen Wiedervorlagen.'),
    'tasks.quick':quickPanel('tasks','Aufgaben – Aktionen','openTodoFullView',[
      {label:'Aufgaben öffnen',fn:'openTodoFullView'},{label:'Neue Aufgabe',fn:'openTodoFullView',after:'__todoShowNewForm',right:'editCases'}
    ]),
    'contacts.due':kmUnavailable?panel('contacts','Persönliche Kontakte','openKontaktMonitor','?','warn','<p class="dash-empty" role="alert">'+kmError+' Bitte erneut laden.</p>'):panel('contacts','Persönliche Kontakte','openKontaktMonitor',(kmOver.length+kmSoon.length),kmOver.length?'crit':(kmSoon.length?'warn':'ok'),rKontakte,'Keine fälligen oder bald fälligen Kontakte.'),
    'health.upcoming':panel('health','Anstehende Gesundheitstermine','openHealthModal',healthUp.length,healthUp.length?'':'ok',rHealth,'Keine anstehenden Gesundheitstermine.'),
    'health.quick':quickPanel('health','Gesundheit – Aktionen','openHealthModal',[{label:'Gesundheitsübersicht',fn:'openHealthModal'},{label:'Stammdaten öffnen',fn:'goStart'}]),
    'approvals.open':panel('approve','Offene Genehmigungen','openApprovalsModal',apOpen.length,apOpen.length?'warn':'ok',rGeneh,'Keine offenen Genehmigungen.'),
    'approvals.quick':quickPanel('approve','Genehmigungen – Aktionen','openApprovalsModal',[{label:'Genehmigungen öffnen',fn:'openApprovalsModal'},{label:'Neue Genehmigung',fn:'openApprovalsModal',after:'__apAdd',right:'editCases'}]),
    'goals.open':panel('target','Wünsche, Ziele & Entscheidungsplanung','openGoalDecisionPlanning',gdpOpen.length,gdpOpen.filter(function(g){return g.diff!=null&&g.diff<0;}).length?'crit':(gdpOpen.length?'warn':'ok'),rGdp,'Keine offenen Planungen.'),
    'goals.quick':quickPanel('target','Wünsche & Ziele – Aktionen','openGoalDecisionPlanning',[{label:'Planung öffnen',fn:'openGoalDecisionPlanning'},{label:'Neues Ziel',fn:'__dashNewGoal',right:'editCases'}]),
    'remuneration.open':panel('euro','Vergütungsanträge','__frOpenVerguetung',vergOpen.length,vergOpen.filter(function(f){return f.diff!=null&&f.diff<0;}).length?'crit':(vergOpen.length?'warn':'ok'),rVerg,'Keine offenen Vergütungsanträge.'),
    'inbox.open':panel('inbox','Posteingang','openInboxModal',inOpen.length,inOpen.length?'warn':'ok',rInbox,'Keine unbearbeiteten Eingangsdokumente.'),
    'mail.latest':panel('mail','Neueste E-Mails','openMailApp',(mails||[]).length,mUnread?'warn':'ok',rMail,'Keine E-Mails im Posteingang.'),
    'mail.quick':quickPanel('mail','E-Mail – Aktionen','openMailApp',[{label:'Postfach öffnen',fn:'openMailApp'},{label:'Neue Nachricht',fn:'__dashComposeMail',right:'sendMail'},{label:'Adressbuch',fn:'showImportedAddressbook'}]),
    'invoices.open':panel('receipt','Offene Ausgangsrechnungen','openInvoiceModal',invOpen.length,invOpen.length?'warn':'ok',rRech,'Keine offenen Ausgangsrechnungen.'),
    'casecycle.open':panel('cycle','Fallbeginn und Fallabschluss','__dashOpenCaseCycle',(ciOpen.length+coOpen.length),(ciOpen.length+coOpen.length)?'warn':'ok',rZyklen,'Keine offenen Assistenten.'),
    'cases.active':panel('cases','Sichtbare Fälle','openBetreuungsuebersichtModal',(cases||[]).length,'ok',rFaelle,'Keine sichtbaren Fälle.'),
    'documentation.recent':panel('receipt','Letzte Falldokumentation','openDocumentationView',dokuRecent.length,dokuRecent.length?'':'ok',rDoku,'Noch keine Falldokumentation vorhanden.'),
    'documentation.quick':quickPanel('receipt','Falldokumentation – Aktionen','openDocumentationView',[{label:'Übersicht öffnen',fn:'openDocumentationView'},{label:'Neuer Eintrag',fn:'__dokuQuickAdd',right:'editCases'}]),
    'stammdaten.summary':infoPanel('cases','Stammdaten – Überblick','goStart',[[coreDone+' / '+coreFields.length,'Kernangaben vorhanden'],[p.photo?'Ja':'Nein','Passfoto'],[care.fileNumber||'—','Aktenzeichen'],[(activeData.banks||[]).length,'Bankverbindungen']]),
    'reports.quick':quickPanel('receipt','Berichte & Dokumente','',[{label:'Stammdaten öffnen',fn:'goStart'},{label:'Archiv öffnen',fn:'openArchiveView'},{label:'Versandhistorie',fn:'showExportHistory'}]),
    'addressbook.summary':infoPanel('contacts','Adressbuch – Überblick','showImportedAddressbook',[[addressRows.length,'Kontakte gesamt'],[addressRows.filter(function(x){return String(x&&x.status||'').toLowerCase()!=='beendet';}).length,'Aktiv'],[addressRows.filter(function(x){return String(x&&x.status||'').toLowerCase()==='beendet';}).length,'Beendet'],[(activeData.contacts||[]).length,'Kontakte im aktiven Fall']]),
    'fileexplorer.quick':quickPanel('inbox','Datei-Explorer – Aktionen','openDokumenteModal',[{label:'Dokumentenspeicher öffnen',fn:'openDokumenteModal'},{label:'Ordnergenerator öffnen',fn:'openOrdnergeneratorModal',right:'editDocuments'}]),
    'casefile.quick':quickPanel('cases','Fallakte – Schnellzugriff','',[
      {label:'Gesundheit',fn:'openHealthModal'},{label:'Genehmigungen',fn:'openApprovalsModal'},{label:'Handkasse',fn:'openHandkasseModal',right:'viewFinance'},{label:'Vermögen',fn:'openVermoegenModal',right:'viewFinance'},{label:'Schulden',fn:'openSchuldenModal',right:'viewFinance'},{label:'Banking',fn:'openBankingModal',right:'viewBankData'}
    ]),
    'cash.quick':quickPanel('euro','Handkasse – Aktionen','openHandkasseModal',[{label:'Kassenbuch öffnen',fn:'openHandkasseModal'},{label:'Finanzen öffnen',fn:'openFinanceModal'}]),
    'assets.quick':quickPanel('euro','Vermögen – Aktionen','openVermoegenModal',[{label:'Vermögen öffnen',fn:'openVermoegenModal'},{label:'Banking öffnen',fn:'openBankingModal',right:'viewBankData'}]),
    'livelihood.quick':quickPanel('receipt','Lebensunterhalt – Aktionen','openLebensunterhaltModal',[{label:'Lebensunterhalt öffnen',fn:'openLebensunterhaltModal'},{label:'Stammdaten öffnen',fn:'goStart'}]),
    'debts.quick':quickPanel('receipt','Schulden – Aktionen','openSchuldenModal',[{label:'Schuldenregulierung',fn:'openSchuldenModal'},{label:'Zahlungsauftrag',fn:'openBankingModal',right:'initiatePayments'}]),
    'folders.quick':quickPanel('inbox','Fallordner – Aktionen','openOrdnergeneratorModal',[{label:'Fallordner öffnen',fn:'openDokumenteModal'},{label:'Ordnerstruktur',fn:'openOrdnergeneratorModal'}]),
    'finance.quick':quickPanel('euro','Finanzen – Aktionen','openFinanceModal',[{label:'Finanzen öffnen',fn:'openFinanceModal'},{label:'Buchhaltung',fn:'openFinanceDetailModal'},{label:'Ausgangsrechnungen',fn:'openInvoiceModal'},{label:'Banking',fn:'openOfficeBankingModal',right:'viewBankData'}]),
    'banking.quick':infoPanel('euro','Banking – Überblick','openOfficeBankingModal',[[bankAccounts.length,'Sichtbare Konten'],[bankOrders.length,'Offene Aufträge'],[bankBalance.toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' €','Gesamtsaldo'],[bankAccounts.reduce(function(n,a){return n+(Number(a.unimportedCount)||0);},0),'Nicht übernommene Umsätze']]),
    'mileage.quick':quickPanel('cycle','Fahrtkosten – Aktionen','openMileageModal',[{label:'Fahrtkosten öffnen',fn:'openMileageModal'},{label:'Neue Fahrt',fn:'openMileageModal',after:'__mileageNew',right:'editFinance'}]),
    'qualifications.quick':quickPanel('approve','Qualifikationen – Aktionen','openQualifikationsManager',[{label:'Qualifikationen öffnen',fn:'openQualifikationsManager'},{label:'Bürostammdaten',fn:'openOfficeProfileModal'}]),
    'onlineforms.quick':quickPanel('receipt','Online-Formulare','openOnlineFormsModal',[{label:'Formular-Assistent öffnen',fn:'openOnlineFormsModal'},{label:'Datei-Explorer',fn:'openDokumenteModal'}]),
    'caseorg.quick':quickPanel('cycle','Fallorganisation – Schnellzugriff','',[{label:'Betreuungsübersicht',fn:'openBetreuungsuebersichtModal'},{label:'Kontaktmonitor',fn:'openKontaktMonitor'},{label:'Fallbeginn',fn:'openCaseIntake',right:'caseManagement'},{label:'Fallabschluss',fn:'openCaseOuttake',right:'caseManagement'}]),
    'office.quick':quickPanel('cases','Büroorganisation – Schnellzugriff','',[{label:'Posteingang',fn:'openInboxModal'},{label:'Finanzen',fn:'openFinanceModal',right:'viewFinance'},{label:'Fahrtkosten',fn:'openMileageModal',right:'viewFinance'},{label:'Qualifikationen',fn:'openQualifikationsManager'}]),
    'archive.quick':quickPanel('cycle','Archiv & Versand','',[{label:'Dokumentenarchiv',fn:'openArchiveView'},{label:'Versandhistorie',fn:'showExportHistory'},{label:'Datei-Explorer',fn:'openDokumenteModal'}]),
    'ai.quick':quickPanel('target','KI – Aktionen','openCaseChat',[{label:'KI-Fallbesprechung',fn:'openCaseChat',right:'useAi'},{label:'Meine KI-Zugänge',fn:'__einKiZugaenge',right:'manageCredentials'}])
  };
  const cardMap={
    'calendar.today':card('calendar','Termine heute','openCalendarFullView',evToday.length,evToday.length?'':'ok','heute'),
    'deadlines.open':card('clock','Fristen','openFristenModal',frOpen.length,frOver?'crit':(frOpen.length?'warn':'ok'),frOver?(frOver+' überschritten'):'offen'),
    'tasks.open':card('tasks','Offene Aufgaben','openTodoFullView',tdOpen.length,tdOver?'crit':(tdOpen.length?'warn':'ok'),tdOver?(tdOver+' überfällig'):'offen'),
    'tasks.followups':card('resubmit','Wiedervorlagen','__dashOpenFollowups',wvOpen.length,wvOver?'crit':(wvOpen.length?'warn':'ok'),wvOver?(wvOver+' überfällig'):(wvToday?(wvToday+' heute fällig'):'terminiert')),
    'inbox.open':card('inbox','Posteingang','openInboxModal',inOpen.length,inOpen.length?'warn':'ok','unbearbeitet'),
    'mail.unread':card('mail','E-Mail','openMailApp',mUnread,mUnread?'warn':'ok',mUnread?(mUnread+' ungelesen'):'keine ungelesenen'),
    'contacts.due':kmUnavailable?card('contacts','Persönliche Kontakte','openKontaktMonitor','?','warn',kmError):card('contacts','Persönliche Kontakte','openKontaktMonitor',(kmOver.length+kmSoon.length),kmOver.length?'crit':(kmSoon.length?'warn':'ok'),kmOver.length?(kmOver.length+' überfällig (§ 1863)'):(kmSoon.length?(kmSoon.length+' bald fällig'):'alle im Turnus')),
    'health.upcoming':card('health','Gesundheit','openHealthModal',healthUp.length,healthUp.length?'warn':'ok','anstehend'),
    'approvals.open':card('approve','Genehmigungen','openApprovalsModal',apOpen.length,apOpen.length?'warn':'ok','offen'),
    'goals.open':card('target','Wünsche & Ziele','openGoalDecisionPlanning',gdpOpen.length,gdpOpen.length?'warn':'ok','offen'),
    'remuneration.open':card('euro','Vergütungsanträge','__frOpenVerguetung',vergOpen.length,vergOpen.length?'warn':'ok','offen'),
    'invoices.open':card('receipt','Ausgangsrechnungen','openInvoiceModal',invOpen.length,invOpen.length?'warn':'ok','offen'),
    'cases.active':card('cases','Sichtbare Fälle','openBetreuungsuebersichtModal',(cases||[]).length,'ok','Fallakten'),
    'documentation.recent':card('receipt','Falldokumentation','openDocumentationView',doku30,doku30?'':'ok','letzte 30 Tage'),
    'addressbook.count':card('contacts','Adressbuch','showImportedAddressbook',addressRows.length,'ok','Kontakte'),
    'banking.accounts':card('euro','Banking','openOfficeBankingModal',bankAccounts.length,bankOrders.length?'warn':'ok',bankOrders.length+' offene Aufträge'),
    'casecycle.open':card('cycle','Fallbeginn und Fallabschluss','__dashOpenCaseCycle',(ciOpen.length+coOpen.length),(ciOpen.length+coOpen.length)?'warn':'ok','offene Assistenten'),
    'ai.usage':card('target','KI-Anfragen (Sitzung)','openCaseChat',aiTotal.calls||0,'ok',(aiTotal.tokens||0).toLocaleString('de-DE')+' Tokens')
  };
  const cards=layout.cards.slice(0,7).map(function(item){const meta=dashMeta('card',item.id);if(!dashWidgetAllowed(meta)||!cardMap[item.id])return '';return '<div class="dash-card-slot" data-size="'+item.size+'">'+cardMap[item.id]+'</div>';}).join('');
  const panels=layout.panels.map(function(item){const meta=dashMeta('panel',item.id);if(!dashWidgetAllowed(meta)||!panelMap[item.id])return '';return '<div class="dash-widget-slot" data-size="'+item.size+'">'+panelMap[item.id]+'</div>';}).join('');
  box.innerHTML=((window.__dokDashWidgetHTML&&dashRecht('menuFileExplorer'))?window.__dokDashWidgetHTML():'')+'<div class="dash-headrow"><div class="dash-intro">Ihr persönliches Dashboard – Anordnung, Auswahl und Größe der Widgets sind individuell einstellbar.</div><div class="dash-head-actions"><button type="button" class="dash-editor-open" title="Dashboard konfigurieren" aria-label="Dashboard konfigurieren" onclick="window.__dashOpenEditor()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="4" rx="1.5"></rect><rect x="14" y="11" width="7" height="10" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect></svg></button><button type="button" class="dash-reload" title="Inhalte neu laden" aria-label="Inhalte neu laden" onclick="window.__dashReload&&window.__dashReload(this)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6M1 20v-6h6"></path><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg></button></div></div><div class="dash-cards">'+cards+'</div><div class="dash-panels" data-cols="'+layout.columns+'">'+panels+'</div>';
}
window.openDashboard=async function(){
  document.getElementById('modalTitle').textContent='Dashboard';
  document.getElementById('modalBody').innerHTML='<div id="dashBody"><p class="calmini-agenda-empty">Lädt … (Fälle werden fallübergreifend zusammengestellt)</p></div>';
  document.getElementById('modal').classList.remove('hidden');
  await renderDashboard();
};
window.__dashReload=function(btn){ try{ if(btn){ btn.classList.add('dash-reload-spin'); btn.disabled=true; } }catch(_e){} try{ return renderDashboard(); }catch(_e){} };
})();
