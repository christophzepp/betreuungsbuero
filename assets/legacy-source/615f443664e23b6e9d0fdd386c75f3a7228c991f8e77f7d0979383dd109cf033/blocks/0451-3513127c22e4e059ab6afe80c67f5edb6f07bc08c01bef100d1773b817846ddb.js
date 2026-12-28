
(() => {
  'use strict';

  const MOBILE_QUERY = window.matchMedia('(max-width: 1024px)');
  const PHONE_USER_AGENT = (() => {
    const ua = String(navigator.userAgent || '');
    const iPhoneOrIPod = /\b(iPhone|iPod)\b/i.test(ua);
    const androidPhone = /\bAndroid\b/i.test(ua) && /\bMobile\b/i.test(ua);
    const iPadOrIPadOS = /\biPad\b/i.test(ua)
      || (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1);
    return !iPadOrIPadOS && (iPhoneOrIPod || androidPhone);
  })();
  const PREF_URL = '/api/user-prefs/mobile-navigation';
  const STORAGE_KEY = 'betreuungsbuero.mobile-navigation.v1';
  const DEFAULT_PINNED = ['case-overview', 'documentation', 'mail'];
  const DIRECT_INPUT_ATTR = 'data-mobile-source-direct';

  const ICONS = {
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 2.8a2 2 0 0 1-.6 2.1L7.7 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.6l2.8.5a2 2 0 0 1 2.1 2.4z"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
    edit: '<path d="m16 3 5 5-13 13H3v-5zM14 5l5 5"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 12-2l2 7M4 12l2 7a7 7 0 0 0 12-2"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    filter: '<path d="M3 4h18l-7 8v7l-4 2v-9z"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    sparkles: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5zM20 2v4M18 4h4"/>',
    chat: '<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
    overview: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
    home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/>',
    masterdata: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
    bell: '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
    documentation: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    tasks: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    contacts: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    folder: '<path d="M3 6h7l2 2h9v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    wallet: '<path d="M20 7V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h16v10a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V6"/><path d="M16 13h2"/>',
    assets: '<path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 21h20M12 3l9 5H3z"/>',
    livelihood: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/>',
    debt: '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 13h6M9 17h6"/>',
    banking: '<path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 21h20M12 3l9 5H3z"/>',
    health: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/><path d="M8 12h8M12 8v8"/>',
    abilities: '<circle cx="12" cy="7" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2M4 11l2 2 3-4M15 12h5M17.5 9.5v5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    approval: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    monitor: '<rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8M12 16v5"/><circle cx="9" cy="9" r="2"/><path d="M13 11a4 4 0 0 1 4-4"/>',
    supervision: '<path d="M4 4h16v16H4z"/><path d="M8 2v4M16 2v4M8 10h8M8 14h5"/>',
    inbox: '<path d="M4 4h16l2 10v6H2v-6z"/><path d="M2 14h5l2 3h6l2-3h5"/>',
    car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><path d="M5 12h14M7 17h10"/><circle cx="6" cy="17" r="2"/><circle cx="18" cy="17" r="2"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 22a8 8 0 0 1 16 0"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    reorder: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="m3 8 2-2-2-2M3 16l2 2 2-2"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    pin: '<path d="M12 17v5M5 3l14 14M14 4l6 6-4 4-6-6zM8 10l-5 5 6 1 1 5 5-5"/>',
    camera: '<path d="M14.5 4 16 7h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4l1.5-3z"/><circle cx="12" cy="14" r="4"/>',
    gallery: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    clip: '<path d="m21 11.5-8.5 8.5a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8"/>',
    microphone: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/>',
    upload: '<path d="M12 16V3M7 8l5-5 5 5"/><path d="M4 14v6h16v-6"/>',
    file: '<path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/>',
    arrow: '<path d="m9 18 6-6-6-6"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    logout: '<path d="M10 17l5-5-5-5M15 12H3"/><path d="M15 3h6v18h-6"/>'
  };

  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.file}</svg>`;
  }

  let mobileStartView = 'start';

  function renderMobileStartCasePicker() {
    const select = document.querySelector('[data-mobile-start-case-select]');
    const api = window.__caseOverview;
    if (!select || !api || typeof api.startCaseOptionsHTML !== 'function') return;
    select.innerHTML = api.startCaseOptionsHTML();
    if (select.dataset.mobileStartCaseBound === 'true') return;
    select.dataset.mobileStartCaseBound = 'true';
    select.addEventListener('change', async () => {
      const requested = select.value;
      select.disabled = true;
      try {
        if (typeof api.selectStartCase === 'function') await api.selectStartCase(requested);
      } finally {
        select.disabled = false;
        renderMobileStartCasePicker();
        renderMobileStartQuickActions();
      }
    });
  }

  function renderMobileStartQuickActions() {
    const target = document.querySelector('[data-mobile-start-quick-grid]');
    const api = window.__caseOverview;
    if (!target || !api || typeof api.quickActionsHTML !== 'function') return;
    const template = document.createElement('template');
    template.innerHTML = api.quickActionsHTML();
    const grid = template.content.querySelector('.cov-quick-grid');
    if (grid) target.replaceChildren(grid);
  }

  function applyMobileStartView() {
    const startPage = document.getElementById('startPage');
    if (!startPage) return;
    startPage.dataset.mobileStartView = mobileStartView;
    if (mobileStartView === 'start') {
      renderMobileStartCasePicker();
      renderMobileStartQuickActions();
      const host = document.getElementById('startTodayOverview');
      if (host && !host.querySelector('.mobile-start-header')) {
        const head = document.createElement('header'); head.className = 'mobile-start-header';
        const title = document.createElement('h2'); title.textContent = 'Start';
        const sub = document.createElement('small'); sub.textContent = 'Ihr Tagesüberblick';
        head.append(title, sub); host.prepend(head);
      }
    }
  }

  function openMobileStartPage(view) {
    mobileStartView = view === 'master-data' ? 'master-data' : 'start';
    if (typeof window.closeModal === 'function') window.closeModal();
    if (typeof window.goStart === 'function') window.goStart();
    else if (typeof goStart === 'function') goStart();
    applyMobileStartView();
    adoptMobileMasterData();
    return true;
  }

  function closeMobileStandaloneViews(exceptId) {
    if (exceptId === 'abilities') return;
    if (document.getElementById('functionalProfileHubOverlayV255')
      && typeof window.closeFunctionalProfileHubV255 === 'function') {
      window.closeFunctionalProfileHubV255();
    }
  }

  function openMobileAbilities() {
    if (typeof window.closeModal === 'function') window.closeModal();
    if (typeof window.openFunctionalProfileHubV255 !== 'function') return false;
    window.openFunctionalProfileHubV255();
    return true;
  }

  /* Jede Navigation deklariert ihr Smartphone-Profil. Bereits kuratierte Ansichten behalten
     ihr Speziallayout; alle übrigen Arbeitsbereiche erhalten denselben Vollhöhen-Scroller. */
  const ACTIONS = [
    { id: 'start', label: 'Start', short: 'Start', icon: 'home', run: () => openMobileStartPage('start'), mobileProfile: 'page' },
    { id: 'case-chat', label: 'KI-Fallchat', short: 'KI-Chat', icon: 'chat', fns: ['openCaseChat'], mobileProfile: 'bespoke', mobileRoot: '.cc2' },
    { id: 'case-overview', label: 'Fallübersicht', short: 'Übersicht', icon: 'overview', fns: ['openCaseOverview'], mobileProfile: 'bespoke', mobileRoot: '.cov-shell' },
    { id: 'master-data', label: 'Stammdaten', short: 'Stammdaten', icon: 'masterdata', run: () => openMobileStartPage('master-data'), mobileProfile: 'page' },
    { id: 'followups', label: 'Wiedervorlagen', short: 'Vorlagen', icon: 'bell', run: openFollowups, mobileProfile: 'bespoke', mobileRoot: '#wiedervorlagenWorkspace' },
    { id: 'documentation', label: 'Falldokumentation', short: 'Doku', icon: 'documentation', fns: ['openDocumentationView'], mobileProfile: 'bespoke', mobileRoot: '.doku-mobile-list-shell-v170,.doku-entry-form-shell-v170' },
    { id: 'calendar', label: 'Kalender', short: 'Kalender', icon: 'calendar', fns: ['openCalendarFullView'], mobileProfile: 'bespoke', mobileRoot: '.cal-mobile-view,.cal-toolbar-main' },
    { id: 'tasks', label: 'Aufgaben', short: 'Aufgaben', icon: 'tasks', fns: ['openTodoFullView'], mobileProfile: 'bespoke', mobileRoot: '.todo-full-list' },
    { id: 'deadlines', label: 'Fristen', short: 'Fristen', icon: 'clock', fns: ['openFristenModal'], mobileProfile: 'bespoke', mobileRoot: '.fr-view' },
    { id: 'contacts', label: 'Adressbuch', short: 'Kontakte', icon: 'contacts', fns: ['showImportedAddressbook'], mobileProfile: 'bespoke', mobileRoot: '.addressbook-list,.addressbook-editor-grid' },
    { id: 'mail', label: 'E-Mail', short: 'E-Mail', icon: 'mail', fns: ['openMailApp'], mobileProfile: 'bespoke', mobileRoot: '.mx-app' },
    { id: 'report-library', label: 'Dokumente', short: 'Dokumente', icon: 'file', fns: ['openMobileDocumentLibrary'], mobileProfile: 'bespoke', mobileRoot: '.mobile-document-library' },
    { id: 'documents', label: 'Datei-Explorer', short: 'Dateien', icon: 'folder', fns: ['openDokumenteModal'], mobileProfile: 'bespoke', mobileRoot: '.dok-app,.dok-lese' },
    { id: 'cash', label: 'Handkasse', short: 'Kasse', icon: 'wallet', fns: ['openHandkasseModal'], mobileProfile: 'workspace', mobileRoot: '.hk-view' },
    { id: 'assets', label: 'Vermögensaufstellung', short: 'Vermögen', icon: 'assets', fns: ['openVermoegenModal'], mobileProfile: 'workspace', mobileRoot: '.va-view' },
    { id: 'livelihood', label: 'Lebensunterhalt', short: 'Unterhalt', icon: 'livelihood', fns: ['openLebensunterhaltModal'], mobileProfile: 'workspace', mobileRoot: '.lu-view' },
    { id: 'debts', label: 'Schuldenregulierung', short: 'Schulden', icon: 'debt', fns: ['openSchuldenModal'], mobileProfile: 'workspace', mobileRoot: '.sr-view' },
    { id: 'banking', label: 'Banking', short: 'Banking', icon: 'banking', fns: ['openBankingModal'], mobileProfile: 'workspace', mobileRoot: '.bk2' },
    { id: 'health', label: 'Gesundheit', short: 'Gesundheit', icon: 'health', fns: ['openHealthModal'], mobileProfile: 'workspace', mobileRoot: '.hi-view' },
    { id: 'housing', label: 'Wohnen', short: 'Wohnen', icon: 'home', fns: ['openHousingModal'], mobileProfile: 'workspace', mobileRoot: '.housing-shell-v255' },
    { id: 'abilities', label: 'Fähigkeiten & Alltag', short: 'Fähigkeiten', icon: 'abilities', run: openMobileAbilities, mobileProfile: 'standalone', mobileRoot: '#functionalProfileHubOverlayV255' },
    { id: 'needs', label: 'Wünsche und Bedarfe', short: 'Bedarfe', icon: 'target', fns: ['openGoalDecisionPlanning'], mobileProfile: 'workspace', mobileRoot: '.gdp-shell' },
    { id: 'approvals', label: 'Genehmigungen', short: 'Genehm.', icon: 'approval', fns: ['openApprovalsModal'], mobileProfile: 'workspace', mobileRoot: '.ap-view' },
    { id: 'contact-monitor', label: 'Kontaktmonitor', short: 'Monitor', icon: 'monitor', fns: ['openKontaktMonitor'], mobileProfile: 'workspace', mobileRoot: '.km-scroll' },
    { id: 'supervision', label: 'Betreuungsübersicht', short: 'Betreuung', icon: 'supervision', fns: ['openBetreuungsuebersichtModal'], mobileProfile: 'workspace', mobileRoot: '.bu-table-wrap' },
    { id: 'inbox', label: 'Posteingang', short: 'Post', icon: 'inbox', fns: ['openInboxModal'], mobileProfile: 'workspace', mobileRoot: '.inbox-view' },
    { id: 'online-forms', label: 'Online-Formulare', short: 'Formulare', icon: 'approval', fns: ['openOnlineFormsModal'], mobileProfile: 'workspace', mobileRoot: '.of-view' },
    { id: 'finance', label: 'Finanzen', short: 'Finanzen', icon: 'wallet', fns: ['openFinanceModal'], mobileProfile: 'workspace', mobileRoot: '.finance-view' },
    { id: 'invoices', label: 'Ausgangsrechnungen', short: 'Rechnungen', icon: 'file', fns: ['openInvoiceModal'], mobileProfile: 'workspace', mobileRoot: '.invoice-view' },
    { id: 'mileage', label: 'Fahrtkosten', short: 'Fahrten', icon: 'car', fns: ['openMileageModal'], mobileProfile: 'workspace', mobileRoot: '.mileage-view' },
    { id: 'qualifications', label: 'Qualifikationsmanager', short: 'Qualifikation', icon: 'user', fns: ['openQualifikationsManager'], mobileProfile: 'workspace', mobileRoot: '.qm-wrap' },
    /* Nutzerentscheid 30.08.2026: Die beiden Lese-Bereiche der Fallakte kommen aufs Telefon -
       „Was wurde zuletzt eingereicht?" und „Wann ging was an wen raus?" sind genau die Fragen,
       die unterwegs auftauchen. Ordnergenerator, Fälle und Fallarchiv haben seit
       September 2026 ebenfalls eigene mobile Oberflächen.
       Die Wurzeln sind bewusst die inneren Listen-IDs: `.archive-toolbar` tragen BEIDE Ansichten,
       damit erkennt adaptMobileTopLevelView sonst die falsche. */
    { id: 'case-archive', label: 'Archivierte Formulare', short: 'Archiv', icon: 'file', fns: ['openArchiveView'], mobileProfile: 'workspace', mobileRoot: '#archiveViewBody' },
    { id: 'send-history', label: 'Export- und Versandhistorie', short: 'Versand', icon: 'upload', fns: ['showExportHistory'], mobileProfile: 'workspace', mobileRoot: '#phase4HistoryList' },
    { id: 'folder-generator', label: 'Ordnergenerator', short: 'Ordner', icon: 'folder', fns: ['openOrdnergeneratorModal'], mobileProfile: 'bespoke', mobileRoot: '.mobile-folder-generator' },
    { id: 'cases', label: 'Fälle', short: 'Fälle', icon: 'user', run: () => window.__onlineCaseSync.openList(), mobileProfile: 'bespoke', mobileRoot: '.mobile-cases-view' },
    { id: 'case-intake', label: 'Fallbeginn', short: 'Fallbeginn', icon: 'user', fns: ['openCaseIntake'], mobileProfile: 'standalone', mobileRoot: '#ciOverlay' },
    { id: 'case-outtake', label: 'Fallabschluss', short: 'Abschluss', icon: 'folder', fns: ['openCaseOuttake'], mobileProfile: 'standalone', mobileRoot: '#coOverlay' },
    { id: 'case-archive-management', label: 'Fallarchiv', short: 'Fallarchiv', icon: 'folder', run: () => window.__onlineCaseSync.openArchive(), mobileProfile: 'bespoke', mobileRoot: '.mobile-case-archive-view' },
    { id: 'user', label: 'Benutzermenü', short: 'Benutzer', icon: 'user', run: openUserMenu, mobileProfile: 'sheet' }
  ];
  // Voreingestellte Reihenfolge des mobilen Schnellmenüs. Bewusst getrennt von ACTIONS:
  // Die Registry bleibt technisch stabil, während Nutzer ihre gespeicherte Reihenfolge
  // weiterhin frei anpassen können (Nutzerwunsch 03.08.2026).
  const DEFAULT_ORDER = [
    'start',
    'master-data',
    'case-overview',
    'documentation',
    'calendar',
    'tasks',
    'deadlines',
    'followups',
    'contacts',
    'mail',
    'report-library',
    'documents',
    /* Nutzerentscheid 30.08.2026: Beide gehören zum Papierkram eines Falls - der Explorer hat
       die Dateien, das Archiv die Berichtsfassungen, die Historie den Weg nach draußen. Deshalb
       stehen sie hier beieinander und nicht am Listenende (und nicht in den ersten Plätzen,
       die als Favoriten in der unteren Leiste landen). */
    'case-archive',
    'send-history',
    'folder-generator',
    'banking',
    'cash',
    'assets',
    'livelihood',
    'debts',
    'health',
    'housing',
    'abilities',
    'needs',
    'approvals',
    'contact-monitor',
    'cases',
    'case-archive-management',
    'case-intake',
    'case-outtake',
    'supervision',
    'inbox',
    'finance',
    'invoices',
    'mileage',
    'qualifications',
    'user'
  ];
  const ACTION_MAP = new Map(ACTIONS.map(action => [action.id, action]));

  let shell = null;
  let sheet = null;
  let sheetCleanup = null;
  let preferencesLoaded = false;
  let adaptFrame = 0;
  let activeMobileActionId = '';
  let shellToggleAt = 0; // Letzter Sichtbarkeitswechsel; 250 ms Ruhe gegen Flackern.
  const state = {
    order: [...DEFAULT_ORDER],
    pinned: [...DEFAULT_PINNED],
    navOrder: ['start', 'chats', ...DEFAULT_PINNED]
  };

  
  function isAppReady() {
    const workspace = document.getElementById('workspace');
    const startPage = document.getElementById('startPage');
    const overlay = document.getElementById('loginGateOverlay');
    const visibleWorkspace = workspace && !workspace.hidden && !workspace.classList.contains('hidden');
    const visibleStart = startPage && !startPage.hidden && !startPage.classList.contains('hidden');
    const loginDone = !overlay || overlay.hidden || overlay.classList.contains('hidden');
    return loginDone && (visibleWorkspace || visibleStart);
  }

  function isMobileActive() {
    return PHONE_USER_AGENT && MOBILE_QUERY.matches && isAppReady();
  }

  // Bis zu ACHT Bereiche in der unteren Leiste (Nutzerwunsch 03.08.2026, vorher vier).
  // Die Leiste passt ihre Knopfgroesse ueber data-nav-count an (siehe CSS).
  const MAX_PINNED = 8;

  // Bereiche, die auf dem Telefon nicht angeboten werden (Nutzerwunsch 03.08.2026:
  // Online-Formulare sind reine Schreibtischarbeit). Die Registry behaelt die Eintraege,
  // damit adaptMobileTopLevelView eine trotzdem geoeffnete Ansicht weiter erkennt -
  // nur Leiste, Mehr-Menue und Anpassen-Dialog blenden sie aus.
  // Der KI-Fallchat bleibt in ACTIONS zur Ansichtserkennung und ist ausschließlich über Chats erreichbar.
  const MOBILE_HIDDEN_ACTIONS = new Set(['online-forms', 'case-chat']);
  function mobileVisible(id) { return !MOBILE_HIDDEN_ACTIONS.has(id); }

  /* Die vier fachlich zusammengehörigen Bereiche bleiben auch in älteren, bereits
     gespeicherten Nutzerprofilen beieinander. Alle anderen persönlichen Positionen
     bleiben unverändert; nur diese Gruppe wird am bisherigen Gesundheitsplatz geordnet. */
  const MOBILE_CASE_DOMAIN_ORDER = ['health', 'housing', 'abilities', 'needs'];
  function normalizeMobileCaseDomainOrder(ids) {
    const source = Array.isArray(ids) ? ids : [];
    const present = MOBILE_CASE_DOMAIN_ORDER.filter(id => source.includes(id));
    if (present.length < 2) return [...source];
    const domainIds = new Set(MOBILE_CASE_DOMAIN_ORDER);
    const anchorId = MOBILE_CASE_DOMAIN_ORDER.find(id => source.includes(id));
    const anchor = source.slice(0, source.indexOf(anchorId)).filter(id => !domainIds.has(id)).length;
    const result = source.filter(id => !domainIds.has(id));
    result.splice(anchor, 0, ...present);
    return result;
  }

  function normalizeMobileNavigationOrder(ids, pinned) {
    const defaults = ['start', 'chats', ...pinned];
    const valid = new Set(defaults);
    const source = Array.isArray(ids) ? ids.map(id => id === 'case-chat' ? 'chats' : id) : defaults;
    return [...new Set([...source, ...defaults])].filter(id => valid.has(id));
  }

  function sanitizePreferences(raw) {
    const valid = new Set(ACTIONS.map(action => action.id).filter(mobileVisible));
    const rawOrder = Array.isArray(raw && raw.order) ? raw.order : [];
    const order = rawOrder.filter((id, index) => valid.has(id) && rawOrder.indexOf(id) === index);
    const fallbackOrder = DEFAULT_ORDER.concat(ACTIONS.map(action => action.id));
    /* Fehlende Bereiche landeten bisher stumpf am Ende eines gespeicherten Profils - also hinter
       dem Benutzermenü, weit weg von ihren fachlichen Nachbarn (Nutzerfund 30.08.2026 bei Archiv
       und Versandhistorie). Jetzt wird jeder Nachzügler dort eingefügt, wo er in der
       Standardfolge steht: hinter seinem nächsten bereits vorhandenen Vorgänger, ersatzweise vor
       seinem nächsten vorhandenen Nachfolger. Die vom Nutzer gewählte Reihenfolge der übrigen
       Bereiche bleibt dabei unverändert. */
    for (const id of fallbackOrder) {
      if (!valid.has(id) || order.includes(id)) continue;
      const standard = DEFAULT_ORDER.indexOf(id);
      let ziel = -1;
      for (let i = standard - 1; standard >= 0 && i >= 0 && ziel < 0; i--) {
        const pos = order.indexOf(DEFAULT_ORDER[i]);
        if (pos >= 0) ziel = pos + 1;
      }
      for (let i = standard + 1; standard >= 0 && ziel < 0 && i < DEFAULT_ORDER.length; i++) {
        const pos = order.indexOf(DEFAULT_ORDER[i]);
        if (pos >= 0) ziel = pos;
      }
      if (ziel < 0) order.push(id); else order.splice(ziel, 0, id);
    }
    const normalizedOrder = normalizeMobileCaseDomainOrder(order);
    const rawPinned = Array.isArray(raw && raw.pinned) ? raw.pinned : DEFAULT_PINNED;
    // Start und Chats bleiben vorhanden, ihre Position wird separat mitgespeichert.
    let pinned = rawPinned.filter((id, index) => valid.has(id) && id !== 'start' && rawPinned.indexOf(id) === index).slice(0, MAX_PINNED);
    pinned = normalizeMobileCaseDomainOrder(pinned);
    const previousBar = Array.isArray(raw?.navOrder) ? raw.navOrder : rawPinned.some(id => ['start', 'case-chat', 'chats'].includes(id)) ? rawPinned : null;
    return { order: normalizedOrder, pinned, navOrder: normalizeMobileNavigationOrder(previousBar, pinned) };
  }

  function applyPreferences(raw) {
    const next = sanitizePreferences(raw);
    state.order = next.order;
    state.pinned = next.pinned;
    state.navOrder = next.navOrder;
    renderBottomNavigation();
  }

  function readLocalPreferences() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (_error) {
      return null;
    }
  }

  function writeLocalPreferences() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ order: state.order, pinned: state.pinned, navOrder: state.navOrder }));
    } catch (_error) {
      // Der Server bleibt die maßgebliche Ablage; lokaler Speicher ist nur eine Startbeschleunigung.
    }
  }

  async function loadPreferences() {
    if (preferencesLoaded) return;
    preferencesLoaded = true;
    const local = readLocalPreferences();
    if (local) applyPreferences(local);
    try {
      const response = await fetch(PREF_URL, { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data && data.prefs) {
        applyPreferences(data.prefs);
        writeLocalPreferences();
      }
    } catch (_error) {
      // Beim nächsten Login wird erneut versucht, die serverseitige Präferenz zu laden.
      preferencesLoaded = false;
    }
  }

  async function savePreferences() {
    writeLocalPreferences();
    const response = await fetch(PREF_URL, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefs: { order: state.order, pinned: state.pinned, navOrder: state.navOrder } })
    });
    if (!response.ok) {
      let message = 'Die Reihenfolge konnte nicht auf dem Server gespeichert werden.';
      try {
        const data = await response.json();
        if (data && data.error) message = data.error;
      } catch (_error) {
        // Die allgemeine Meldung ist ausreichend.
      }
      throw new Error(message);
    }
  }

  /* Gemeinsame Bausteine: echte DOM-Knoten übernehmen, nie Formulare kopieren oder ihre
     Fachlogik ersetzen. Moduladapter bestimmen Inhalt, Filter und sämtliche Aktionen. */
  function mobileButton({ label, icon: symbol, onClick, primary = false, iconOnly = false, disabled = false }) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `mobile-ui-button${primary ? ' primary' : ''}${iconOnly ? ' icon' : ''}`;
    button.setAttribute('aria-label', label);
    button.title = label;
    button.disabled = disabled;
    const knownIcons={Bearbeiten:'edit',Erledigen:'check',Beenden:'check',Anrufen:'phone','E-Mail':'mail',Antworten:'back',Weiterleiten:'arrow',Lesen:'documentation',Löschen:'trash','+14 Tage':'calendar',OCR:'file'};
    symbol = symbol || knownIcons[label];
    if (label === 'Löschen') button.classList.add('danger');
    if (symbol) button.innerHTML = icon(symbol);
    if (!iconOnly) button.append(document.createTextNode(label));
    if (onClick) button.addEventListener('click', onClick);
    return button;
  }

  function createMobileView({ kind = 'list', title, subtitle = '', onBack, actions = [], body, footer = [] }) {
    if (!['list', 'detail', 'form'].includes(kind)) throw new Error('Unbekannte mobile Ansicht.');
    const root = document.createElement('section');
    root.className = `mobile-ui-view${kind === 'form' ? ' mobile-ui-form' : ''}`;
    root.dataset.mobileScreen = kind;
    root.setAttribute('aria-label', title);
    const header = document.createElement('header');
    header.className = 'mobile-ui-header';
    if (onBack) header.append(mobileButton({ label: 'Zurück', icon: 'back', iconOnly: true, onClick: onBack }));
    const heading = document.createElement('div');
    heading.className = 'mobile-ui-heading';
    heading.innerHTML = `<h2>${escapeHtml(title)}</h2><small>${escapeHtml(subtitle)}</small>`;
    header.append(heading, ...actions.map(mobileButton));
    const content = document.createElement('div');
    content.className = 'mobile-ui-body';
    if (body) content.append(body);
    if (kind === 'detail' && body instanceof Element) {
      const summaries=[['hm-detail','Verwendungszweck','Betrag'],['vam-detail','Kategorie','Wert'],['lum-detail','Bezeichnung','Monatlicher Betrag'],['srm-detail','Gläubiger','Restschuld'],['fpm-detail','Posten','Monatlicher Betrag'],['mm-detail','Fahranlass / Betreuungsangelegenheit','Gesamtstrecke']];
      const spec=summaries.find(([cls])=>body.classList.contains(cls));
      if(spec){const value=label=>[...body.querySelectorAll('.mobile-module-value')].find(r=>r.firstElementChild?.textContent===label)?.lastElementChild?.textContent;const name=value(spec[1]),amount=value(spec[2]);if(name||amount){const summary=mobileNode('div','mobile-detail-summary');if(name)summary.append(mobileNode('h3','',name));if(amount)summary.append(mobileNode('strong','',amount));body.prepend(summary)}}
    }
    const actionBar = document.createElement('footer');
    actionBar.className = 'mobile-ui-actions';
    actionBar.append(...footer.map(item => item instanceof Node ? item : mobileButton(item)));
    actionBar.hidden = !footer.length;
    // List creation follows the approved thumb-reachable + button. Form actions keep their bar.
    if (kind === 'list' && footer.length === 1 && footer[0]?.icon === 'plus') {
      root.classList.add('mobile-list-create');
      const create = actionBar.firstElementChild;
      for (const child of [...create.childNodes]) if (child.nodeType === Node.TEXT_NODE) child.remove();
    }
    root.append(header, content, actionBar);
    return { root, header, content, actionBar };
  }

  /* Mobile Modulpakete: Darstellung und Eingabeschutz teilen, Fachabläufe im Modul lassen. */
  function mobileNode(tag, className, text) {
    const node=document.createElement(tag);if(className)node.className=className;
    if(text!==undefined)node.textContent=text;return node;
  }
  function mountMobileModule(id, view, marker='') {
    const modal=document.getElementById('modal'),body=document.getElementById('modalBody');
    view.root.classList.add('mobile-module-view');view.root.dataset.mobileModule=id;
    if(marker)view.root.classList.add(...marker.split(' ').filter(Boolean));
    modal.dataset.mobileView=id;modal.dataset.mobileViewProfile='bespoke';
    body.classList.remove('mobile-top-view-body-v171');body.replaceChildren(view.root);
    document.getElementById('modalTitle').textContent=view.root.getAttribute('aria-label')||'';
    modal.classList.remove('hidden');return view;
  }
  function mobileField(parent,label,options,value,onChange) {
    const wrap=mobileNode('label','mobile-module-field',label),select=mobileNode('select');
    select.setAttribute('aria-label',label);
    for(const [val,text] of options){const opt=mobileNode('option','',text);opt.value=val;select.append(opt)}
    select.value=value;select.onchange=()=>onChange(select.value);wrap.append(select);parent.append(wrap);return select;
  }
  function mobileSection(title,entries) {
    const section=mobileNode('section','mobile-module-section');section.append(mobileNode('h3','',title));
    for(const [label,value] of entries){const row=mobileNode('div','mobile-module-value');if(/^(Inhalt|Notiz|Notizen|Erläuterung|Ressourcen)$/.test(label)||String(value??'').length>220)row.classList.add('mobile-module-prose');row.append(mobileNode('small','',label),mobileNode('div','',String(value??'').trim()||'—'));section.append(row)}
    return section;
  }
  let mobileModuleGuard=null;
  function guardMobileForm({root,discard=()=>{},extra=()=>''}) {
    const snapshot=()=>JSON.stringify([...root.querySelectorAll('input,select,textarea,[contenteditable=true]')].map(el=>[el.id||el.name,el.type==='checkbox'||el.type==='radio'?el.checked:el.type==='file'?[...el.files].map(f=>[f.name,f.size,f.lastModified]):el.isContentEditable?el.textContent:el.value]).concat([extra()]));
    let baseline=snapshot(),released=false;
    const guard={root,busy:false,active:()=>!released&&root.isConnected&&!!root.closest('#modal:not(.hidden),#startPage:not(.hidden),#workspace:not(.hidden)'),dirty:()=>!released&&snapshot()!==baseline,
      get released(){return released},
      release(){released=true;if(mobileModuleGuard===guard)mobileModuleGuard=null},
      activate(){if(!released)mobileModuleGuard=guard},
      accept(){baseline=snapshot()},
      leave(proceed){
        if(guard.busy){window.toast?.('Bitte den Speichervorgang abwarten.');return false}
        const finish=()=>{guard.release();discard();proceed()};
        if(!guard.dirty()){finish();return true}
        openSheet('Änderungen verwerfen?',body=>{body.classList.add('mobile-module-menu');body.append(mobileNode('p','','Die noch nicht gespeicherten Eingaben gehen verloren.'),mobileButton({label:'Weiter bearbeiten',onClick:closeSheet}),mobileButton({label:'Änderungen verwerfen',onClick:()=>{closeSheet();finish()}}))});return false;
      }
    };
    mobileModuleGuard=guard;
    if(!window.closeModal?.__mobileModuleGuard){
      const previous=window.closeModal;
      const close=function(){const g=mobileModuleGuard;if(g?.active())return g.leave(()=>previous.apply(this,arguments));return previous.apply(this,arguments)};
      close.__mobileModuleGuard=true;window.closeModal=close;
    }
    return guard;
  }
  window.addEventListener('mobileBeforeNavigate',event=>{
    const guard=mobileModuleGuard;if(!guard?.active())return;
    event.preventDefault();guard.leave(event.detail.proceed);
  });
  window.addEventListener('beforeunload',event=>{const guard=mobileModuleGuard;if(guard?.active()&&(guard.dirty()||guard.busy)){event.preventDefault();event.returnValue=''}});

  let contactMobileGuard=null;
  function acceptContactForm(){contactMobileGuard?.release();contactMobileGuard=null}
  function adoptContactForm(){
    if(!isMobileActive())return;
    const host=document.getElementById('modalBody');if(!host||host.querySelector('.mobile-contact-form'))return;
    const social=host.querySelector('.social-network-editor-shell'),person=host.querySelector('.person-contact-editor-shell');
    const kind=(social||person)?'master-data':'contacts',title=document.getElementById('modalTitle').textContent;
    const content=mobileNode('div','mobile-contact-fields');content.append(...host.childNodes);
    const actions=content.querySelector('.social-network-editor-actions,.person-contact-editor-actions,.doc-info-actions,.button-row');
    if(!actions){host.append(...content.childNodes);return}
    actions.remove();
    const view=mountMobileModule(kind,createMobileView({kind:'form',title,subtitle:'Noch nicht gespeicherte Änderungen',onBack:()=>window.closeModal(),body:content,footer:[actions]}),'mobile-contact-form');
    content.querySelectorAll('label').forEach(label=>{const field=label.parentElement,input=field.querySelector('input,textarea,select');if(input?.id)label.htmlFor=input.id});
    contactMobileGuard=guardMobileForm({root:view.root});
    const save=actions.querySelector('button[onclick*="save"],button[onclick*="__baUniSubmit"]');
    if(save){
      const call=save.getAttribute('onclick')||'';
      const name=['saveAddressbookContact','saveSocialNetworkEntry','savePersonContactEditor','__baUniSubmit'].find(n=>call.includes(n));
      if(name){save.onclick=async()=>{
        if(contactMobileGuard?.busy)return;
        const invalid=[...content.querySelectorAll('input,select,textarea')].find(el=>!el.disabled&&!el.checkValidity());if(invalid){invalid.reportValidity();return}
        const guard=contactMobileGuard;guard.busy=true;save.disabled=true;
        try{await window[name]()}finally{guard.busy=false;save.disabled=false}
      }}
    }
  }
  const masterMobile={selected:'',group:'all',search:'',searchOpen:false,filled:'all',view:null};
  function masterMobileCategory(title){return /Person und|Kontakt und/.test(title)?'person':/Betreuungsverfahren|Aufgabenkreise/.test(title)?'care':/Soziales Netzwerk/.test(title)?'contacts':'other'}
  function adoptMobileMasterData(){
    const host=document.getElementById('caseReview');if(!host)return;
    if(!isMobileActive()){
      const root=host.querySelector('.master-mobile-view'),original=root?.querySelector('.master-review-v156');
      if(original){original.querySelectorAll('.master-cluster-v156').forEach(el=>el.hidden=false);host.replaceChildren(original)}return;
    }
    if(host.querySelector('.master-mobile-view'))return;
    const original=host.querySelector('.master-review-v156');if(!original)return;
    const clusters=[...original.querySelectorAll(':scope>.master-cluster-v156')];if(!clusters.length)return;
    const content=mobileNode('div'),index=mobileNode('div','mobile-module-rows'),view=createMobileView({kind:'list',title:'Stammdaten',subtitle:document.getElementById('startMiniName')?.textContent||'Aktueller Fall',body:content,actions:[
      {label:'Stammdaten durchsuchen',icon:'search',iconOnly:true,onClick:()=>{masterMobile.searchOpen=!masterMobile.searchOpen;show();input.focus()}},
      {label:'Stammdaten filtern',icon:'filter',iconOnly:true,onClick:filterSheet}
    ]});view.root.classList.add('master-mobile-view','mobile-module-view');view.root.dataset.mobileModule='master-data';
    const personName=currentCaseName();
    if(personName){const identity=mobileNode('div','master-mobile-identity');identity.append(mobileNode('span','',personName.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('')),mobileNode('strong','',personName));content.append(identity)}
    content.append(index,original);host.replaceChildren(view.root);masterMobile.view=view;
    const controls=mobileNode('div','mobile-module-controls'),search=mobileNode('div','mobile-module-search'),input=mobileNode('input');input.type='search';input.placeholder='Abschnitt oder Angabe suchen';input.setAttribute('aria-label','Stammdaten durchsuchen');input.value=masterMobile.search;input.oninput=()=>{masterMobile.search=input.value;drawIndex()};search.append(input);controls.append(search);
    const groups=mobileNode('div','mobile-module-segments');[['all','Alle'],['person','Person'],['care','Betreuung'],['contacts','Kontakte'],['other','Weitere']].forEach(([key,label])=>{const b=mobileButton({label,onClick:()=>{masterMobile.group=key;drawIndex()}});b.dataset.masterGroup=key;groups.append(b)});controls.append(groups);view.header.after(controls);
    const entries=clusters.map((cluster,i)=>({cluster,title:cluster.querySelector('summary h4')?.textContent||'Bereich',key:cluster.dataset.clusterKey||String(i)}));
    const hasValues=entry=>[...entry.cluster.querySelectorAll('input:not([type=file]),select,textarea')].some(el=>el.type==='checkbox'?el.checked:!!String(el.value||'').replace(/^--$/,'').trim());
    function drawIndex(){index.replaceChildren();const q=masterMobile.search.trim().toLocaleLowerCase('de');
      for(const entry of entries){if(masterMobile.group!=='all'&&masterMobileCategory(entry.title)!==masterMobile.group)continue;if(masterMobile.filled==='filled'&&!hasValues(entry)||masterMobile.filled==='empty'&&hasValues(entry))continue;
        const hay=[entry.title,...[...entry.cluster.querySelectorAll('label')].map(l=>l.textContent),...[...entry.cluster.querySelectorAll('input,select,textarea')].map(el=>el.value)].join(' ').toLocaleLowerCase('de');if(q&&!hay.includes(q))continue;
        const button=mobileNode('button','mobile-module-row');button.type='button';button.setAttribute('aria-label','Öffnen: '+entry.title);button.dataset.masterKey=entry.key;
        const copy=mobileNode('span','mobile-module-row-copy');copy.append(mobileNode('strong','',entry.title),mobileNode('small','',entry.cluster.querySelector('.cluster-count-v156')?.textContent||'Angaben ansehen und bearbeiten'));button.append(copy,mobileNode('span','','›'));button.onclick=()=>{masterMobile.selected=entry.key;show()};index.append(button);
      }
      if(!index.children.length)index.append(mobileNode('p','mobile-module-empty','Keine passenden Datenbereiche.'));groups.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.masterGroup===masterMobile.group)));
    }
    function show(){
      const entry=entries.find(e=>e.key===masterMobile.selected);view.header.querySelector('[data-master-back]')?.remove();
      view.header.querySelectorAll('.mobile-ui-button:not([data-master-back])').forEach(button=>button.hidden=!!entry);
      view.root.dataset.mobileScreen=entry?'form':'list';view.root.classList.toggle('mobile-ui-form',!!entry);view.header.querySelector('h2').textContent=entry?entry.title:'Stammdaten';
      view.header.querySelector('small').textContent=entry?'Änderungen werden laufend übernommen':(typeof window.__casePickerCurrentLabel==='function'?window.__casePickerCurrentLabel():'Aktueller Fall');
      index.hidden=!!entry;original.hidden=!entry;controls.hidden=!!entry;search.hidden=!masterMobile.searchOpen&&!masterMobile.search;
      clusters.forEach(el=>{el.hidden=!entry||el!==entry.cluster;if(el===entry?.cluster)el.open=true});
      if(entry){const back=mobileButton({label:'Zurück zu Stammdaten',icon:'back',iconOnly:true,onClick:()=>{masterMobile.selected='';show()}});back.dataset.masterBack='true';view.header.prepend(back)}
      view.content.scrollTop=0;drawIndex();
    }
    function filterSheet(){const body=mobileNode('div','mobile-module-filter'),draft={group:masterMobile.group,filled:masterMobile.filled};
      mobileField(body,'Bereich',[['all','Alle Bereiche'],['person','Person'],['care','Betreuung'],['contacts','Kontakte'],['other','Weitere Stammdaten']],draft.group,v=>draft.group=v);
      mobileField(body,'Datenstand',[['all','Alle Datenbereiche'],['filled','Mit Angaben'],['empty','Ohne Angaben']],draft.filled,v=>draft.filled=v);
      openMobileFilter({title:'Stammdaten filtern',content:body,applyLabel:'Anwenden',onReset:()=>{draft.group='all';draft.filled='all';body.querySelectorAll('select').forEach(el=>el.value='all')},onApply:()=>{Object.assign(masterMobile,draft);show()}});
    }
    show();
  }

  function adoptDocumentation(root) {
    if (!root) return;
    const classes = {
      '.fd-shell': 'mobile-ui-view', '.fd-m-top': 'mobile-ui-header',
      '#dokuListBody': 'mobile-ui-body', '.fd-rows': 'mobile-ui-list', '.fd-row': 'mobile-ui-row',
      '.fd-read': 'mobile-ui-body', '.fd-m-bar': 'mobile-ui-actions',
      '.fd-form': 'mobile-ui-view mobile-ui-form', '.fd-form-bar': 'mobile-ui-header',
      '.fd-form-b': 'mobile-ui-body', '.fd-form-f': 'mobile-ui-actions',
      '.fd-sheet-in': 'mobile-ui-sheet'
    };
    Object.entries(classes).forEach(([selector, names]) => {
      const nodes = [...root.querySelectorAll(selector)];
      if (root.matches?.(selector)) nodes.unshift(root);
      nodes.forEach(node => node.classList.add(...names.split(' ')));
    });
    const doku = root.matches?.('.fd-shell') ? root : root.querySelector('.fd-shell');
    if (doku) {
      doku.dataset.mobileScreen = doku.classList.contains('fd-mobil-form') ? 'form' : doku.classList.contains('fd-mobil-lesen') ? 'detail' : 'list';
      const filter = doku.querySelector('.fd-sheet-in');
      if (filter && !doku.__mobileFilterGuard) {
        const nodes = [...doku.children].filter(node => !node.classList.contains('fd-sheet-slot')).map(node => [node, node.inert]);
        doku.__mobileFilterGuard = nodes;
        nodes.forEach(([node]) => { node.inert = true; });
        requestAnimationFrame(() => filter.querySelector('button,input,select')?.focus({ preventScroll: true }));
      } else if (!filter && doku.__mobileFilterGuard) {
        doku.__mobileFilterGuard.forEach(([node, inert]) => { node.inert = inert; });
        delete doku.__mobileFilterGuard;
        doku.querySelector('.fd-m-top [aria-label^="Filter"]')?.focus({ preventScroll: true });
      }
    }
  }

  function openMobileFilter({ title = 'Filter', heading = 'Filter', content, applyLabel = 'Anwenden', onApply, onReset, cleanup }) {
    openSheet(title, (body, panel) => {
      if (typeof content === 'function') content(body); else if (content) body.append(content);
      const actions = document.createElement('footer');
      actions.className = 'mobile-ui-actions';
      panel.classList.add('mobile-filter-sheet');panel.querySelector('.mobile-sheet-title').textContent=heading;
      if (onReset) {const reset=mobileButton({ label: 'Zurücksetzen', onClick: onReset });reset.classList.add('mobile-filter-reset');panel.querySelector('.mobile-sheet-head')?.insertBefore(reset,panel.querySelector('[data-mobile-sheet-close]'));}
      actions.append(mobileButton({ label: applyLabel, primary: true, onClick: async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try { if (!onApply || await onApply() !== false) closeSheet(); }
        catch (error) { showMobileToast(error.message || 'Filter konnten nicht angewendet werden.', 'error'); }
        finally { button.disabled = false; }
      } }));
      panel.append(actions);
    }, { cleanup });
  }

  let sheetReturnFocus = null;
  let sheetInertNodes = [];
  let mobileChatReturnAction = null;
  let employeeChatWasOpen = false;
  let mobileCaseChatLayer = null;
  const mobileCaseChatDrafts = new WeakMap();
  let lastChatAnnouncement = '';

  function chatState() {
    return window.__userChat?.getState?.() || { available: false, unread: 0, unreadConversations: 0, open: false };
  }

  function updateChatAccess() {
    if (!shell) return;
    const status = chatState();
    if (status.open && !employeeChatWasOpen && !mobileCaseChatLayer) mobileChatReturnAction = activeMobileActionId;
    employeeChatWasOpen = status.open;
    const count = Math.max(0, Number(status.unread) || 0);
    const label = count > 99 ? '99+' : String(count);
    document.querySelectorAll('[data-mobile-chat-badge]').forEach(badge => {
      if (badge.textContent !== label) badge.textContent = label;
      badge.hidden = !count;
    });
    const access = shell.querySelector('[data-mobile-chats]');
    const expanded = sheet?.classList.contains('is-open') && sheet.dataset.kind === 'chats';
    access?.setAttribute('aria-expanded', String(!!expanded));
    access?.setAttribute('aria-label', count ? `Chats, ${count} ungelesene Mitarbeiternachrichten` : 'Chats');
    const current = status.open || mobileCaseChatLayer || activeMobileActionId === 'case-chat';
    if (current) access?.setAttribute('aria-current', 'page'); else access?.removeAttribute('aria-current');
    shell.querySelectorAll('[data-mobile-action]').forEach(button => {
      if (!current && button.dataset.mobileAction === activeMobileActionId) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const team = sheet?.querySelector('[data-mobile-team-chat]');
    if (team) team.disabled = !status.available;
    const summary = sheet?.querySelector('[data-mobile-chat-summary]');
    const message = !status.available ? 'Im Online-Modus mit Mitarbeiterkonto verfügbar' : count ? `${count} ungelesen in ${status.unreadConversations} Gesprächen` : 'Alle Nachrichten gelesen';
    if (summary && summary.textContent !== message) summary.textContent = message;
    const live = shell.querySelector('[data-mobile-chat-live]');
    const announcement = count ? `${count} ungelesene Mitarbeiternachrichten` : 'Keine ungelesenen Mitarbeiternachrichten';
    if (live && announcement !== lastChatAnnouncement) { live.textContent = announcement; lastChatAnnouncement = announcement; }
  }

  function openChats() {
    if (!chatState().open && !mobileCaseChatLayer) mobileChatReturnAction = activeMobileActionId;
    openSheet('Chats', content => {
      content.innerHTML = '<div class="mobile-chat-choices">'
        + `<button type="button" class="mobile-chat-choice team" data-mobile-team-chat><span class="mobile-chat-avatar">${icon('contacts')}</span><span class="mobile-chat-copy"><strong>Mitarbeiterchat</strong><small>Direktnachrichten und Bürogruppen</small><small class="mobile-chat-summary" data-mobile-chat-summary></small></span><span class="mobile-chat-badge" data-mobile-chat-badge hidden></span></button>`
        + `<button type="button" class="mobile-chat-choice" data-mobile-case-chat><span class="mobile-chat-avatar">${icon('sparkles')}</span><span class="mobile-chat-copy"><strong>KI-Fallchat</strong><small>Fragen und Unterstützung zum Fall</small><small class="mobile-chat-summary">${escapeHtml(currentCaseName() || 'Aktueller Fall')}</small></span></button>`
        + '</div>'
        + `<button type="button" class="mobile-chat-return" data-mobile-chat-return>${icon('back')} Zurück zur geöffneten Ansicht</button>`;
      content.querySelector('[data-mobile-team-chat]').addEventListener('click', () => {
        if (mobileModuleGuard?.active() && mobileModuleGuard.busy) { showMobileToast('Bitte den Speichervorgang abwarten.'); return; }
        closeSheet();
        restoreMobileCaseChat();
        window.__userChat?.open({ list: true });
        updateChatAccess();
      });
      content.querySelector('[data-mobile-case-chat]').addEventListener('click', () => {
        closeSheet();
        window.__userChat?.close();
        openMobileCaseChat();
      });
      content.querySelector('[data-mobile-chat-return]').addEventListener('click', () => {
        closeSheet();
        window.__userChat?.close();
        restoreMobileCaseChat();
        updateChatAccess();
      });
    });
    sheet.dataset.kind = 'chats';
    updateChatAccess();
  }

  /* Der KI-Chat verwendet #modal. Das bisherige Dialogelement wird für diesen Ausflug
     als DOM-Knoten aufbewahrt: Werte, FileLists, Listener und modulinterner Zustand bleiben
     erhalten. Insbesondere bekommt es KEIN hidden, das Dokumentationsentwürfe abbaut. */
  function openMobileCaseChat() {
    if (mobileModuleGuard?.active() && mobileModuleGuard.busy) { showMobileToast('Bitte den Speichervorgang abwarten.'); return; }
    if (mobileCaseChatLayer) return;
    const original = document.getElementById('modal');
    if (!original || typeof window.openCaseChat !== 'function') { showMobileToast('KI-Fallchat ist momentan nicht verfügbar.', 'error'); return; }
    const temporary = document.createElement('div');
    temporary.id = 'modal';
    temporary.className = 'modal hidden';
    temporary.dataset.mobileChatLayer = 'true';
    temporary.innerHTML = '<div class="modal-box"><h2 id="modalTitle"></h2><div id="modalBody"></div><div class="modal-actions"><button type="button" class="btn secondary" onclick="closeModal()">Zurück zur geöffneten Ansicht</button></div></div>';
    const scroll = [original, ...original.querySelectorAll('*')].filter(node => node.scrollTop || node.scrollLeft).map(node => [node, node.scrollTop, node.scrollLeft]);
    mobileCaseChatLayer = { original, temporary, close: window.closeModal, focus: document.activeElement, action: activeMobileActionId, scroll };
    original.replaceWith(temporary);
    window.closeModal = function() { if (mobileCaseChatLayer) return restoreMobileCaseChat(); };
    activeMobileActionId = 'case-chat';
    try {
      if (window.openCaseChat() === false) throw new Error('KI-Fallchat ist momentan nicht verfügbar.');
      const input = document.getElementById('caseChatInput');
      const conversation = window.__aiChatBridge?.case?.msgs?.();
      const draft = conversation && mobileCaseChatDrafts.get(conversation);
      if (input && draft) { input.value = draft; input.dispatchEvent(new Event('input', { bubbles: true })); }
      queueMobileAdaptation();
    } catch (error) { restoreMobileCaseChat(); showMobileToast(error.message || 'KI-Fallchat konnte nicht geöffnet werden.', 'error'); }
    updateChatAccess();
  }

  function restoreMobileCaseChat() {
    if (!mobileCaseChatLayer) return false;
    const layer = mobileCaseChatLayer;
    const input = layer.temporary.querySelector('#caseChatInput');
    const conversation = window.__aiChatBridge?.case?.msgs?.();
    if (input && conversation) mobileCaseChatDrafts.set(conversation, input.value);
    mobileCaseChatLayer = null;
    window.closeModal = layer.close;
    layer.temporary.replaceWith(layer.original);
    activeMobileActionId = layer.action;
    layer.scroll.forEach(([node, top, left]) => { node.scrollTop = top; node.scrollLeft = left; });
    if (layer.focus?.isConnected) layer.focus.focus({ preventScroll: true });
    queueMobileAdaptation();
    updateChatAccess();
    window.dispatchEvent(new Event('mobileCaseChatReturned'));
    return true;
  }

  // Gemeinsame Navigationsregel: Scrollrichtung mit Hysterese, Tastatur hat Vorrang.
  let keyboardOpen = false;
  let viewportBaseline = { width: 0, height: 0 };
  let navigationView = null;
  let navigationScreen = '';
  let navigationScroll = new WeakMap();
  let navigationWindowScroll = { position: 0, travel: 0, direction: 0 };
  let navigationPending = null;
  let navigationLastScroller = null;

  function mobileTextInput(element) {
    if (!element || element.disabled || element.readOnly) return false;
    if (element.isContentEditable || element.tagName === 'TEXTAREA') return true;
    return element.tagName === 'INPUT' && /^(text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/.test(element.type || 'text');
  }

  function applyNavigationVisibility(hidden) {
    if (!shell) return;
    hidden = keyboardOpen || hidden;
    if (shell.classList.contains('is-hidden') !== hidden) {
      shell.classList.toggle('is-hidden', hidden);
      shellToggleAt = Date.now();
    }
    // Synchron mit der Leiste die nutzbare Höhe ändern. Am Listenende kann der Browser
    // scrollTop dabei klemmen; diesen Layoutschritt nicht als neue Scrollrichtung werten.
    const root = document.documentElement;
    if (root.classList.contains('mobile-shell-verdeckt') !== hidden) {
      root.classList.toggle('mobile-shell-verdeckt', hidden);
      if (navigationLastScroller && navigationLastScroller !== window) {
        const movement = navigationScroll.get(navigationLastScroller);
        if (movement) movement.position = navigationLastScroller.scrollTop;
      } else navigationWindowScroll.position = window.scrollY || 0;
    }
    const aria = String(hidden);
    if (shell.getAttribute('aria-hidden') !== aria) shell.setAttribute('aria-hidden', aria);
    if (shell.inert !== hidden) shell.inert = hidden;
  }

  function revealMobileNavigation() {
    clearTimeout(navigationPending);
    navigationPending = null;
    navigationScroll = new WeakMap();
    navigationWindowScroll = { position: window.scrollY || 0, travel: 0, direction: 0 };
    applyNavigationVisibility(false);
  }

  function syncMobileNavigationView() {
    const probe = computeScrollProbe();
    const root = probe.root;
    const view = [...root?.querySelectorAll?.('.mobile-ui-view,.fd-form,.cov-shell,.uchat-panel') || []].find(el => el.getClientRects().length) || root?.firstElementChild || root;
    const screen = `${activeMobileActionId}:${view?.dataset?.mobileScreen || view?.dataset?.mobileTab || ''}:${view?.classList?.contains('uchat-thread-v262') ? 'conversation' : 'list'}`;
    if (view !== navigationView || screen !== navigationScreen) {
      navigationView = view;
      navigationScreen = screen;
      revealMobileNavigation();
    }
    scrollProbe = null;
  }

  function syncMobileViewport() {
    if (!isMobileActive()) return;
    const viewport = window.visualViewport;
    const root = document.documentElement;
    const height = viewport?.height || window.innerHeight;
    const width = window.innerWidth;
    const zoomed = Math.abs((viewport?.scale || 1) - 1) > 0.05;
    if (!viewportBaseline.width || Math.abs(width - viewportBaseline.width) > 80) {
      viewportBaseline = { width, height: window.innerHeight };
    }
    const reference = Math.max(viewportBaseline.height, window.innerHeight);
    const editing = mobileTextInput(document.activeElement);
    const next = !zoomed && (editing || keyboardOpen) && reference - height > (keyboardOpen ? 90 : 140);
    if (!next && !editing && !zoomed) viewportBaseline.height = Math.max(viewportBaseline.height, window.innerHeight, height);
    root.style.setProperty('--mobile-viewport-top', `${viewport?.offsetTop || 0}px`);
    root.style.setProperty('--mobile-viewport-height', `${height}px`);
    if (root.classList.contains('mobile-keyboard-open') !== next) root.classList.toggle('mobile-keyboard-open', next);
    if (keyboardOpen !== next) {
      keyboardOpen = next;
      revealMobileNavigation();
    } else if (next) applyNavigationVisibility(true);
  }

  const masterHost=document.getElementById('caseReview');if(masterHost)new MutationObserver(()=>{if(isMobileActive()&&!masterHost.querySelector('.master-mobile-view'))adoptMobileMasterData()}).observe(masterHost,{childList:true});
  window.__mobileUI = Object.freeze({ version: 2, createView: createMobileView, button: mobileButton, node: mobileNode, mount: mountMobileModule, field: mobileField, section: mobileSection, guardForm: guardMobileForm, adoptContactForm, acceptContactForm, adoptDocumentation, openSheet, closeSheet, openFilter: openMobileFilter, openChats, returnFromCaseChat: restoreMobileCaseChat });
  window.addEventListener('userChatStateChanged', () => { updateChatAccess(); if (isMobileActive()) syncMobileNavigationView(); });
  window.visualViewport?.addEventListener('resize', syncMobileViewport);
  window.visualViewport?.addEventListener('scroll', syncMobileViewport);

  /* Capture auf window liegt vor den alten Escape-Handlern einzelner Fachmodule. Ein
     offenes Blatt / Mitarbeiterchat darf niemals das Formular dahinter abbrechen. */
  window.addEventListener('keydown', event => {
    if (!isMobileActive()) return;
    if (event.key === 'Escape' && (sheet?.classList.contains('is-open') || chatState().open)) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (sheet?.classList.contains('is-open')) closeSheet();
      else window.__userChat?.close();
      return;
    }
    const activeSheet = sheet?.classList.contains('is-open') ? sheet : document.querySelector('#modal:not(.hidden) .fd-sheet-in');
    if (event.key === 'Tab' && activeSheet) {
      const targets = [...activeSheet.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(el => el.getClientRects().length);
      const first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
  }, true);

  function ensureShell() {
    if (shell && sheet) return;
    shell = document.createElement('nav');
    shell.id = 'mobileOnlineShell';
    shell.className = 'mobile-online-shell mobile-ui-nav';
    shell.setAttribute('aria-label', 'Schnellnavigation');

    sheet = document.createElement('div');
    sheet.id = 'mobileOnlineSheet';
    sheet.className = 'mobile-online-sheet';
    sheet.inert = true;
    sheet.setAttribute('aria-hidden', 'true');
    sheet.addEventListener('click', event => {
      if (event.target === sheet) closeSheet();
    });

    document.body.append(shell, sheet);
    renderBottomNavigation();
    // Reale Leistenhöhe einschließlich Safe Area und Schriftgröße statt fester Schätzung.
    new ResizeObserver(() => {
      const height = shell.getBoundingClientRect().height;
      if (height > 0) document.documentElement.style.setProperty('--mobile-nav-height', `${height}px`);
    }).observe(shell);
    /* Sichtbarkeit der Leiste als schlichte Klasse am <html> nachfuehren (03.08.2026): das
       CSS des Datei-Explorers rueckt Kontextmenue/Ordnerbaum bei verdeckter Leiste nach.
       Frueher hing das an einer Root-:has(…is-hidden)-Regel - deren Invalidierung war Teil
       des Scroll-Haengers. Der Beobachter feuert nur bei echten Klassenwechseln der Leiste
       (selten) und deckt ALLE Setzer ab, auch fremde classList.remove-Aufrufe. */
    try {
      new MutationObserver(() => {
        applyNavigationVisibility(shell.classList.contains('is-hidden'));
        document.documentElement.classList.toggle('mobile-shell-verdeckt', shell.classList.contains('is-hidden'));
      }).observe(shell, { attributes: true, attributeFilter: ['class'] });
    } catch (_error) { /* Ohne Beobachter fehlt nur die Nachrueck-Kosmetik des Explorers. */ }
  }

  function actionButton(action, bottomNavigation) {
    const shortLabel = bottomNavigation ? action.short : action.label;
    const classes = bottomNavigation ? 'mobile-nav-action' : `mobile-more-item${action.id === 'start' || state.pinned.includes(action.id) ? ' is-pinned' : ''}`;
    return `<button type="button" class="${classes}" data-mobile-action="${action.id}" aria-label="${escapeAttr(action.label)}" title="${escapeAttr(action.label)}">${icon(action.icon)}<span${bottomNavigation ? ' class="mobile-nav-label"' : ''}>${escapeHtml(shortLabel)}</span></button>`;
  }

  function renderBottomNavigation() {
    if (!shell) return;
    const pinnedActions = state.pinned.filter(mobileVisible).map(id => ACTION_MAP.get(id)).filter(Boolean).slice(0, MAX_PINNED);
    const favorites = pinnedActions.filter(action => action.id !== 'start');
    const ids = normalizeMobileNavigationOrder(state.navOrder, favorites.map(action => action.id));
    shell.dataset.navCount = String(ids.length + 1);
    shell.style.setProperty('--mobile-nav-middle', `${ids.length}fr`);
    const chatButton = `<button type="button" class="mobile-nav-action" data-mobile-chats aria-label="Chats" aria-haspopup="dialog" aria-controls="mobileOnlineSheet" aria-expanded="false"><span class="mobile-nav-symbol">${icon('chat')}<span class="mobile-chat-badge" data-mobile-chat-badge hidden></span></span><span class="mobile-nav-label">Chats</span></button>`;
    shell.innerHTML = '<div class="mobile-nav-favorites" aria-label="Sortierte Schnellzugänge">' + ids.map(id => id === 'chats' ? chatButton : actionButton(ACTION_MAP.get(id), true)).join('') + '</div>'
      + `<button type="button" class="mobile-nav-action" data-mobile-more aria-label="Weitere Bereiche" title="Weitere Bereiche">${icon('more')}<span class="mobile-nav-label">Mehr</span></button>`;
    shell.querySelectorAll('[data-mobile-action]').forEach(button => {
      button.addEventListener('click', () => invokeAction(button.dataset.mobileAction));
    });
    const more = shell.querySelector('[data-mobile-more]');
    if (more) more.addEventListener('click', openMoreMenu);
    shell.querySelector('[data-mobile-chats]').addEventListener('click', openChats);
    const live = document.createElement('span');
    live.dataset.mobileChatLive = '';
    live.setAttribute('role', 'status');
    live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
    shell.append(live);
    updateChatAccess();
  }

  function openSheet(title, renderBody, options = {}) {
    ensureShell();
    closeSheet();
    sheetReturnFocus = document.activeElement;
    delete sheet.dataset.kind;
    const panel = document.createElement('section');
    panel.className = 'mobile-sheet-panel mobile-ui-sheet';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', title);
    panel.innerHTML = '<div class="mobile-sheet-handle"></div>'
      + '<header class="mobile-sheet-head">'
      + `<h2 class="mobile-sheet-title">${escapeHtml(title)}</h2>`
      + `<button type="button" class="mobile-icon-button" data-mobile-sheet-close aria-label="Schließen" title="Schließen">${icon('close')}</button>`
      + '</header>'
      + '<div class="mobile-sheet-content"></div>';
    sheet.replaceChildren(panel);
    const content = panel.querySelector('.mobile-sheet-content');
    renderBody(content, panel);
    panel.querySelector('[data-mobile-sheet-close]').addEventListener('click', closeSheet);
    sheetCleanup = typeof options.cleanup === 'function' ? options.cleanup : null;
    sheet.classList.add('is-open');
    sheet.setAttribute('aria-hidden', 'false');
    sheet.inert = false;
    sheetInertNodes = [...document.body.children].filter(node => node !== sheet && node !== shell && !['SCRIPT', 'STYLE', 'LINK'].includes(node.tagName)).map(node => [node, node.inert]);
    sheetInertNodes.forEach(([node]) => { node.inert = true; });
    revealMobileNavigation();
    requestAnimationFrame(() => { if (sheet.classList.contains('is-open') && panel.parentElement === sheet) panel.querySelector('button, input, select, textarea')?.focus({ preventScroll: true }); });
  }

  function closeSheet() {
    if (!sheet) return;
    const cleanup = sheetCleanup;
    sheetCleanup = null;
    if (cleanup) {
      try { cleanup(); } catch (_error) { /* Aufräumen darf das Schließen nie verhindern. */ }
    }
    sheet.classList.remove('is-open');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.inert = true;
    sheetInertNodes.forEach(([node, inert]) => { node.inert = inert; });
    sheetInertNodes = [];
    const focus = sheetReturnFocus;
    sheetReturnFocus = null;
    if (focus?.isConnected && !focus.closest('[inert]')) focus.focus({ preventScroll: true });
    updateChatAccess();
  }

  function openMoreMenu() {
    openSheet('Schnellbereiche', content => {
      content.innerHTML = '<div class="mobile-sheet-tools">'
        + `<button type="button" class="mobile-sheet-command" data-mobile-edit-navigation>${icon('reorder')} Menü anpassen</button>`
        + '</div>'
        + '<div class="mobile-more-grid"></div>';
      const grid = content.querySelector('.mobile-more-grid');
      grid.innerHTML = state.order.filter(mobileVisible).map(id => ACTION_MAP.get(id)).filter(Boolean).map(action => actionButton(action, false)).join('');
      grid.querySelectorAll('[data-mobile-action]').forEach(button => {
        button.addEventListener('click', () => {
          const id = button.dataset.mobileAction;
          closeSheet();
          invokeAction(id);
        });
      });
      content.querySelector('[data-mobile-edit-navigation]').addEventListener('click', openNavigationEditor);
    });
  }

  function openNavigationEditor() {
    let workingOrder = [...state.order];
    let workingPinned = [...state.pinned].filter(mobileVisible).filter(id => id !== 'start');
    let workingNavOrder = normalizeMobileNavigationOrder(state.navOrder, workingPinned);
    openSheet('Schnellmenü anpassen', content => {
      content.innerHTML = `<p class="mobile-sheet-note">Start und Chats bleiben in der Leiste und sind genauso wie deine Favoriten sortierbar. Ziehe die Vorschau-Buttons an die gewünschte Stelle oder nutze die Pfeiltasten links/rechts. Mehr bleibt rechts. Mit den Stecknadeln wählst du bis zu ${MAX_PINNED} weitere Favoriten; bei vielen Einträgen lässt sich die Leiste seitlich wischen. Die Pfeile unten ändern nur die Reihenfolge im Mehr-Menü.</p>`
        + '<div class="mobile-nav-preview" aria-label="Untere Leiste – Vorschau, Reihenfolge per Ziehen"></div>'
        + '<div class="mobile-nav-editor"></div>'
        + '<div class="mobile-sheet-tools">'
        + '<button type="button" class="mobile-sheet-command" data-mobile-editor-cancel>Abbrechen</button>'
        + '<button type="button" class="mobile-sheet-command primary" data-mobile-editor-save>Speichern</button>'
        + '</div>';
      const list = content.querySelector('.mobile-nav-editor');
      const preview = content.querySelector('.mobile-nav-preview');

      /* Live-Vorschau der unteren Leiste (Nutzerwunsch 03.08.2026): die angehefteten Bereiche
         als horizontale Reihe, Reihenfolge per Ziehen (Pointer Events decken Finger UND Maus ab).
         Waehrend des Ziehens wird NICHT neu gerendert, sondern der gezogene Knopf per
         insertBefore verschoben - so bleibt die Pointer-Capture am Element und die Geste lebt. */
      function previewChip(action) {
        return `<button type="button" class="mobile-nav-preview-chip" data-preview-id="${escapeAttr(action.id)}" aria-label="${escapeAttr(action.label)} – ziehen zum Umsortieren">${icon(action.icon)}<span>${escapeHtml(action.short || action.label)}</span></button>`;
      }
      function renderPreview() {
        workingNavOrder = normalizeMobileNavigationOrder(workingNavOrder, workingPinned);
        const actions = workingNavOrder.map(id => id === 'chats' ? {id, label:'Chats', short:'Chats', icon:'chat'} : ACTION_MAP.get(id)).filter(Boolean);
        preview.innerHTML = actions.map(previewChip).join('')
          + `<span class="mobile-nav-preview-chip is-static" aria-hidden="true">${icon('more')}<span>Mehr</span></span>`
          + (actions.length ? '' : '<span class="mobile-nav-preview-empty">Noch nichts angeheftet – unten Stecknadeln setzen.</span>');
        preview.querySelectorAll('[data-preview-id]').forEach(chip => {
          chip.addEventListener('pointerdown', startPreviewDrag);
          chip.addEventListener('keydown', event => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            const id = chip.dataset.previewId, from = workingNavOrder.indexOf(id), to = from + (event.key === 'ArrowLeft' ? -1 : 1);
            if (to < 0 || to >= workingNavOrder.length) return;
            [workingNavOrder[from], workingNavOrder[to]] = [workingNavOrder[to], workingNavOrder[from]];
            workingPinned = workingNavOrder.filter(id => !['start', 'chats'].includes(id));
            renderRows();
            preview.querySelector(`[data-preview-id="${id}"]`)?.focus({preventScroll:true});
          });
        });
      }
      /* Die Geste in drei sichtbaren Schichten (Nutzerwunsch 03.08.2026, "optisches Feedback
         vor dem Loslassen"):
         1. Der gezogene Knopf loest sich als "Geist" und klebt am Finger (leicht vergroessert
            und gekippt) - sein leerer Platz in der Reihe zeigt, wo er landen wird.
         2. Die Nachbarn springen nicht, sondern GLEITEN zur Seite (FLIP: alte Position messen,
            nach dem Umsortieren per Transform zurueckversetzen, dann weich auf null).
         3. Beim Loslassen gleitet der Geist sichtbar in seinen Platz, erst danach wird neu
            aufgebaut. Am Rand der Vorschau rollt die Reihe automatisch mit, damit auch bei
            acht Knoepfen das ferne Ende erreichbar ist. */
      function startPreviewDrag(event) {
        const chip = event.currentTarget;
        if (!chip || event.button > 0) return;
        event.preventDefault();
        chip.setPointerCapture(event.pointerId);
        chip.classList.add('is-dragging');
        preview.classList.add('is-reordering');
        const r0 = chip.getBoundingClientRect();
        let origin = { left: r0.left, top: r0.top };
        const grabX = event.clientX - r0.left;
        const grabY = event.clientY - r0.top;
        let settled = false;

        // Ruhelage des Knopfs messen, ohne die Mitzieh-Verschiebung mitzumessen. Zwischen
        // Nullsetzen und Wiederherstellen liegt kein Paint - das flackert nicht.
        const layoutRect = () => {
          const prev = chip.style.transform;
          chip.style.transform = 'none';
          const rect = chip.getBoundingClientRect();
          chip.style.transform = prev;
          return rect;
        };
        const follow = (ev) => {
          chip.style.transform = `translate(${ev.clientX - grabX - origin.left}px, ${ev.clientY - grabY - origin.top}px) scale(1.07) rotate(1.5deg)`;
        };
        const shiftSiblings = (mutate) => {
          const others = Array.from(preview.querySelectorAll('[data-preview-id]')).filter(el => el !== chip);
          const before = new Map(others.map(el => [el, el.getBoundingClientRect().left]));
          mutate();
          for (const el of others) {
            const delta = before.get(el) - el.getBoundingClientRect().left;
            if (!delta) continue;
            el.style.transition = 'none';
            el.style.transform = `translateX(${delta}px)`;
            requestAnimationFrame(() => {
              el.style.transition = 'transform 140ms ease';
              el.style.transform = '';
            });
          }
          const rect = layoutRect();
          origin = { left: rect.left, top: rect.top };
        };
        const move = (ev) => {
          // Randrollen: nahe der Kante schiebt sich die Reihe unter dem Finger weiter.
          const box = preview.getBoundingClientRect();
          const beforeScroll = preview.scrollLeft;
          if (ev.clientX > box.right - 30) preview.scrollLeft += 9;
          else if (ev.clientX < box.left + 30) preview.scrollLeft -= 9;
          const scrolled = preview.scrollLeft - beforeScroll;
          if (scrolled) origin.left -= scrolled;
          const over = document.elementsFromPoint(ev.clientX, ev.clientY)
            .find(el => el !== chip && el.matches && el.matches('[data-preview-id]'));
          if (over) {
            const rect = over.getBoundingClientRect();
            const target = ev.clientX < rect.left + rect.width / 2 ? over : over.nextSibling;
            if (target !== chip && target !== chip.nextSibling) {
              shiftSiblings(() => preview.insertBefore(chip, target));
            }
          }
          follow(ev);
        };
        const settle = () => {
          if (settled) return;
          settled = true;
          chip.style.transition = '';
          chip.classList.remove('is-dragging');
          // Neue Reihenfolge aus dem DOM ablesen - das ist die Wahrheit nach dem Ziehen.
          workingNavOrder = Array.from(preview.querySelectorAll('[data-preview-id]')).map(el => el.dataset.previewId);
          workingPinned = workingNavOrder.filter(id => !['start', 'chats'].includes(id));
          renderRows(); // rendert auch die Vorschau neu
        };
        const up = () => {
          chip.removeEventListener('pointermove', move);
          chip.removeEventListener('pointerup', up);
          chip.removeEventListener('pointercancel', up);
          preview.classList.remove('is-reordering');
          // Sichtbar einrasten: vom Finger in die Ruhelage gleiten, DANN erst neu aufbauen.
          chip.style.transition = 'transform 140ms ease';
          chip.style.transform = '';
          chip.addEventListener('transitionend', settle, { once: true });
          window.setTimeout(settle, 220); // Rueckfallebene: ohne Bewegung feuert transitionend nicht
        };
        chip.addEventListener('pointermove', move);
        chip.addEventListener('pointerup', up);
        chip.addEventListener('pointercancel', up);
      }

      function renderRows() {
        renderPreview();
        list.innerHTML = workingOrder.filter(mobileVisible).map((id, index) => {
          const action = ACTION_MAP.get(id);
          if (!action) return '';
          const pressed = id === 'start' || workingPinned.includes(id);
          return '<div class="mobile-nav-editor-row" data-editor-id="' + escapeAttr(id) + '">'
            + `<button type="button" class="mobile-icon-button mobile-pin-toggle" ${id === 'start' ? 'disabled aria-description="Start bleibt angeheftet; die Position ist in der Vorschau änderbar"' : ''} aria-label="${id === 'start' ? 'Start bleibt angeheftet, oben sortierbar' : pressed ? 'Aus der unteren Leiste entfernen' : 'An die untere Leiste anheften'}" aria-pressed="${pressed}" title="Untere Leiste">${icon('pin')}</button>`
            + `<div class="mobile-editor-name">${icon(action.icon)}<span>${escapeHtml(action.label)}</span></div>`
            + `<button type="button" class="mobile-icon-button" data-editor-up aria-label="Nach oben" title="Nach oben" ${index === 0 ? 'disabled' : ''}>${icon('up')}</button>`
            + `<button type="button" class="mobile-icon-button" data-editor-down aria-label="Nach unten" title="Nach unten" ${index === workingOrder.length - 1 ? 'disabled' : ''}>${icon('down')}</button>`
            + '</div>';
        }).join('');
        list.querySelectorAll('.mobile-nav-editor-row').forEach(row => {
          const id = row.dataset.editorId;
          row.querySelector('.mobile-pin-toggle').addEventListener('click', () => {
            if (workingPinned.includes(id)) {
              workingPinned = workingPinned.filter(item => item !== id);
            } else if (workingPinned.length >= MAX_PINNED) {
              showMobileToast(`In der unteren Leiste sind höchstens ${MAX_PINNED} Favoriten zusätzlich zu Start, Chats und Mehr möglich.`);
              return;
            } else {
              workingPinned.push(id);
            }
            renderRows();
          });
          row.querySelector('[data-editor-up]').addEventListener('click', () => {
            const index = workingOrder.indexOf(id);
            if (index <= 0) return;
            [workingOrder[index - 1], workingOrder[index]] = [workingOrder[index], workingOrder[index - 1]];
            renderRows();
          });
          row.querySelector('[data-editor-down]').addEventListener('click', () => {
            const index = workingOrder.indexOf(id);
            if (index < 0 || index >= workingOrder.length - 1) return;
            [workingOrder[index + 1], workingOrder[index]] = [workingOrder[index], workingOrder[index + 1]];
            renderRows();
          });
        });
      }

      renderRows();
      content.querySelector('[data-mobile-editor-cancel]').addEventListener('click', openMoreMenu);
      content.querySelector('[data-mobile-editor-save]').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        state.order = workingOrder;
        state.pinned = workingPinned;
        state.navOrder = [...workingNavOrder];
        renderBottomNavigation();
        try {
          await savePreferences();
          showMobileToast('Schnellmenü gespeichert.', 'success');
          openMoreMenu();
        } catch (error) {
          button.disabled = false;
          showMobileToast(error.message || 'Speichern fehlgeschlagen.', 'error');
        }
      });
      const footer = content.querySelector('.mobile-sheet-tools');
      footer.classList.add('mobile-ui-actions');
      content.closest('.mobile-sheet-panel').append(footer);
    });
  }

  function openUserMenu() {
    openSheet('Benutzermenü', content => {
      content.classList.add('mobile-user-menu');
      const user = window.__currentUser || {};
      const name = user.displayName || [user.firstName,user.lastName].filter(Boolean).join(' ') || user.username || 'Online-Sitzung';
      const profile = mobileNode('div','mobile-user-profile');
      const initials = name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('');
      profile.append(mobileNode('span','mobile-user-avatar',initials),mobileNode('strong','',name));
      if(user.email)profile.append(mobileNode('small','',user.email));
      content.append(profile);
      const api = window.__caseOverview;
      if (api?.startCaseOptionsHTML && api?.selectStartCase) {
        const field = mobileNode('label','mobile-user-case','Aktueller Fall');
        const select = mobileNode('select'); select.setAttribute('aria-label','Aktueller Fall');
        select.innerHTML=api.startCaseOptionsHTML(); field.append(select);content.append(field);
        select.onchange=async()=>{select.disabled=true;try{await api.selectStartCase(select.value)}catch(error){showMobileToast(error.message,'error')}finally{select.disabled=false;select.innerHTML=api.startCaseOptionsHTML()}};
      }
      if (window.AppTheme?.setPreference) {
        content.append(mobileNode('h3','','Darstellung'));
        const group=mobileNode('div','mc-segments');group.setAttribute('role','group');group.setAttribute('aria-label','Darstellung');
        const refresh=()=>{const theme=AppTheme.getState();for(const el of group.children)el.setAttribute('aria-pressed',String(theme.scheduleEnabled?el.dataset.themeChoice==='night':el.dataset.themeChoice===theme.preference))};
        for(const [value,label] of [['light','Hell'],['dark','Dunkel'],['night','Nachts dunkel']]){
          const btn=mobileButton({label,onClick:async()=>{group.querySelectorAll('button').forEach(b=>b.disabled=true);try{await AppTheme.setScheduleEnabled(value==='night');await AppTheme.setPreference(value==='night'?'light':value);await AppTheme.save()}catch(error){showMobileToast(error.message,'error')}finally{refresh();group.querySelectorAll('button').forEach(b=>b.disabled=false)}}});btn.dataset.themeChoice=value;group.append(btn);
        }
        content.append(group);refresh();
      }
      content.append(mobileNode('h3','','Navigation'));
      content.append(mobileButton({label:'Favoriten und Menü anpassen',icon:'reorder',onClick:openNavigationEditor}));
      const logout=mobileButton({label:'Abmelden',icon:'logout',onClick:async()=>{
        if (!window.confirm('Von der Online-Sitzung abmelden?')) return;
        closeSheet();
        if (typeof window.__performLogout === 'function') {await window.__performLogout();return;}
        await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        window.location.reload();
      }});logout.classList.add('danger');logout.dataset.mobileLogout='';content.append(logout);
    });
  }

  function openFollowups() {
    if (window.__caseOverview && typeof window.__caseOverview.openFollowups === 'function') {
      window.__caseOverview.openFollowups();
      return;
    }
    if (typeof window.openCaseOverview !== 'function') return false;
    window.openCaseOverview();
    window.setTimeout(() => {
      if (window.__caseOverview && typeof window.__caseOverview.openFollowups === 'function') {
        window.__caseOverview.openFollowups();
      }
    }, 350);
    return true;
  }

  function invokeAction(id, guarded = false) {
    const action = ACTION_MAP.get(id);
    if (!action) return;
    closeSheet();
    const returning = (chatState().open || mobileCaseChatLayer) && (id === mobileChatReturnAction || id === mobileCaseChatLayer?.action);
    window.__userChat?.close();
    restoreMobileCaseChat();
    if (returning) { queueMobileAdaptation(); updateChatAccess(); return; }
    if (id === 'case-chat' && isMobileActive()) { openMobileCaseChat(); return; }
    if (!guarded && !window.dispatchEvent(new CustomEvent('mobileBeforeNavigate', { cancelable: true, detail: { id, proceed: () => invokeAction(id, true) } }))) return;
    activeMobileActionId = id;
    updateChatAccess();
    closeMobileStandaloneViews(id);
    revealMobileNavigation();
    try {
      let result;
      if (typeof action.run === 'function') {
        result = action.run();
      } else {
        const fnName = (action.fns || []).find(name => typeof window[name] === 'function');
        if (!fnName) throw new Error('Dieser Bereich ist momentan nicht verfügbar.');
        result = window[fnName]();
      }
      if (result === false) throw new Error('Dieser Bereich ist momentan nicht verfügbar.');
      window.setTimeout(queueMobileAdaptation, 50);
    } catch (error) {
      showMobileToast(error.message || `${action.label} konnte nicht geöffnet werden.`, 'error');
    }
  }

  function currentCaseName() {
    const candidates = [
      document.querySelector('.fd-fall-text'),
      document.querySelector('.fd-m-fall'),
      document.getElementById('startMiniName'),
      document.querySelector('#workspace .case-mini .name'),
      document.querySelector('.case-mini .name')
    ].filter(Boolean);
    const value = candidates.map(node => String(node.textContent || '').trim()).find(Boolean);
    return value && value !== 'Unbenannter Fall' ? value.replace(/ · Excel offen$/, '') : ''; 
  }

  function showMobileToast(message, type = 'info') {
    let toast = document.getElementById('mobileOnlineToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'mobileOnlineToast';
      toast.className = 'mobile-online-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = String(message || '');
    toast.dataset.type = type;
    toast.classList.add('is-visible');
    clearTimeout(showMobileToast.timer);
    showMobileToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(value) {
    return escapeHtml(value);
  }

  function syncMobileMode() {
    const active = isMobileActive();
    document.documentElement.classList.toggle('mobile-online-active', active);
    if(!active)adoptMobileMasterData();
    if (active) {
      ensureShell();
      shell.hidden = false;
      if (!document.querySelector('#modal:not(.hidden)') && (window.scrollY || document.documentElement.scrollTop || 0) < 28) {
        revealMobileNavigation();
      }
      loadPreferences();
      applyMobileStartView();
      queueMobileAdaptation();
    } else {
      keyboardOpen = false;
      revealMobileNavigation();
      viewportBaseline = { width: 0, height: 0 };
      document.documentElement.classList.remove('mobile-keyboard-open');
      clearTimeout(navigationPending);
      if (shell) shell.hidden = true;
      closeSheet();
      clearMobileTopLevelView();
    }
  }

  /* ================================================================================
     Vollansicht für einen einzelnen Datensatz (Telefon).

     Handkasse, Lebensunterhalt, Schuldenregulierung und die Genehmigungen sind am
     Schreibtisch durchgängig beschreibbare Tabellen: JEDE Zeile ist bereits ein Formular.
     Auf dem Telefon wird daraus eine endlose Kette von Eingabemasken - wer eine neue
     Buchung anlegt, sucht sie zwischen zwanzig anderen. Gewünscht war, dass „hinzufügen"
     den neuen Eintrag allein und formatfüllend zeigt.

     Absichtlich OHNE Eingriff in die vier Module: die Zeilen tragen ihre fachliche
     Kennung längst in den Handlerattributen (…Field('<id>',…)). Daraus wird der Schlüssel
     gelesen, ein Klick auf einen Anlegen-Knopf vergleicht die Schlüssel vorher/nachher und
     der neu hinzugekommene wird herausgestellt. Kein Modul weiß davon etwas, und am
     Schreibtisch passiert nichts davon - isMobileActive() ist dort false. */
  let mobFocusKey = '';
  let mobFocusWatch = null;

  function mobRowKey(row) {
    const el = row.querySelector('[onchange],[oninput],[onclick]');
    if (!el) return '';
    const code = el.getAttribute('onchange') || el.getAttribute('oninput') || el.getAttribute('onclick') || '';
    const hit = code.match(/'([A-Za-z0-9_.:-]{6,})'/);
    return hit ? hit[1] : '';
  }

  function mobRows() {
    const body = document.getElementById('modalBody');
    return body ? Array.from(body.querySelectorAll('tbody > tr')) : [];
  }

  function mobRowKeys() {
    const set = new Set();
    mobRows().forEach((row) => { const key = mobRowKey(row); if (key) set.add(key); });
    return set;
  }

  function mobFocusBar(modal) {
    let bar = modal.querySelector('.mob-focus-bar');
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'mob-focus-bar';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Fertig – zurück zur Liste';
    btn.addEventListener('click', () => mobFocusClear());
    bar.appendChild(btn);
    modal.appendChild(bar);
    return bar;
  }

  function mobFocusClear() {
    mobFocusKey = '';
    mobFocusApply();
  }

  function mobFocusApply() {
    const modal = document.getElementById('modal');
    const body = document.getElementById('modalBody');
    document.querySelectorAll('.mob-ed-path,.mob-ed-keep').forEach((node) => {
      node.classList.remove('mob-ed-path', 'mob-ed-keep');
    });
    const off = () => {
      if (modal) {
        modal.classList.remove('mobile-row-focus');
        modal.querySelector('.mob-focus-bar')?.remove();
      }
    };
    if (!mobFocusKey || !modal || !body || modal.classList.contains('hidden') || !isMobileActive()) {
      off();
      return;
    }
    const row = mobRows().find((item) => mobRowKey(item) === mobFocusKey);
    if (!row) { mobFocusKey = ''; off(); return; }
    row.classList.add('mob-ed-keep');
    /* Folgezeilen ohne eigenen Schlüssel - oder mit demselben - gehören zum Datensatz:
       die aufklappbare Editorzeile der Schuldenregulierung ist genau so gebaut. */
    let sib = row.nextElementSibling;
    while (sib) {
      const key = mobRowKey(sib);
      if (key && key !== mobFocusKey) break;
      sib.classList.add('mob-ed-keep');
      sib = sib.nextElementSibling;
    }
    let node = row.parentElement;
    while (node && node !== body) { node.classList.add('mob-ed-path'); node = node.parentElement; }
    body.classList.add('mob-ed-path');
    modal.classList.add('mobile-row-focus');
    mobFocusBar(modal);
    body.scrollTop = 0;
  }

  function mobFocusObserve() {
    const body = document.getElementById('modalBody');
    if (!body || mobFocusWatch?.target === body) return;
    mobFocusWatch?.obs.disconnect();
    /* Nur childList: die Module bauen bei jedem Feldwechsel neu auf und würden die
       Markierungen sonst mitreißen. Klassenänderungen bleiben unbeobachtet, sonst löste
       das Setzen der Markierungen den Beobachter erneut aus. */
    const obs = new MutationObserver(() => {
      if (!mobFocusKey) return;
      window.requestAnimationFrame(() => mobFocusApply());
    });
    obs.observe(body, { childList: true, subtree: true });
    mobFocusWatch = { target: body, obs };
  }

  document.addEventListener('click', (ev) => {
    if (!isMobileActive()) return;
    /* Wird das Fenster geschlossen, muss die Vollansicht mitsamt Fußleiste verschwinden. */
    if (mobFocusKey) {
      window.setTimeout(() => {
        const open = document.querySelector('#modal:not(.hidden)');
        if (!open) mobFocusClear();
      }, 0);
    }
    const btn = ev.target && ev.target.closest ? ev.target.closest('[onclick]') : null;
    if (!btn) return;
    if (!/__(sr|hk|lu|ap)Add\s*\(/.test(btn.getAttribute('onclick') || '')) return;
    const before = mobRowKeys();
    /* Nach dem Inline-Handler: die vier Module bauen dort synchron neu auf. */
    window.setTimeout(() => {
      const fresh = mobRows().find((row) => {
        const key = mobRowKey(row);
        return key && !before.has(key);
      });
      if (!fresh) return;
      mobFocusKey = mobRowKey(fresh);
      mobFocusObserve();
      mobFocusApply();
    }, 0);
  }, true);

  /* Scroll-Prüf-Zwischenspeicher (Nutzerfund 03.08.2026: "Finanzen hängt sich beim Scrollen
     auf"). handleScroll lief bisher bei JEDEM Scroll-Ereignis (Fenster + alle inneren Roller,
     capture) durch bis zu sechs document.querySelector-Kaskaden über das gesamte, sehr grosse
     Dokument - darunter ein 14-teiliges :is(). Bei langen Listen (Finanzen!) fror die Seite.
     Diese Antworten haengen aber nur vom AUFBAU des Fensters ab, nicht von der Scrollposition -
     sie aendern sich ausschliesslich, wenn der Fensterinhalt neu gerendert wird. Genau dafuer
     laeuft bereits die Beobachter-Kette (MutationObserver -> queueMobileAdaptation): dort wird
     der Zwischenspeicher verworfen; das NAECHSTE Scroll-Ereignis rechnet ihn EINMAL neu, alle
     weiteren lesen nur noch Objektfelder. */
  let scrollProbe = null;

  function computeScrollProbe() {
    // Die aktive Oberfläche begrenzt die Scrollquelle. Felder und Unterdialoge zählen nicht.
    const chat = chatState().open && document.getElementById('uchatDock');
    const modal = document.getElementById('modal');
    const modalOpen = !!modal && !modal.hidden && !modal.classList.contains('hidden');
    if (chat) return { root: chat, modalOpen, chatOpen: true };
    if (modalOpen) return { root: document.getElementById('modalBody'), modalOpen, chatOpen: false };
    const wizard = ['ciOverlay', 'coOverlay'].map(id => document.getElementById(id)).find(el => el?.classList.contains('ci-open') && el.classList.contains('mcw'));
    if (wizard) return { root: wizard, modalOpen, chatOpen: false };
    const workspace = document.getElementById('workspace');
    return { root: workspace && !workspace.hidden && !workspace.classList.contains('hidden')
      ? workspace : document.getElementById('startPage') || document.body,
      modalOpen, chatOpen: false };
  }

  function handleScroll(target, current) {
    if (!shell || !isMobileActive()) return;
    if (keyboardOpen) { applyNavigationVisibility(true); return; }
    if (sheet?.classList.contains('is-open')) return;
    const modal = document.getElementById('modal');
    const modalOpen = !!modal && !modal.hidden && !modal.classList.contains('hidden');
    const chatOpen = !!chatState().open;
    const probe = scrollProbe && scrollProbe.modalOpen === modalOpen && scrollProbe.chatOpen === chatOpen
      ? scrollProbe : (scrollProbe = computeScrollProbe());
    if (target === window) {
      if (modalOpen || chatOpen) return;
    } else {
      if (!probe.root?.contains(target) || target.isContentEditable || target.matches('input,textarea,select,[contenteditable="true"]')
        || target.closest('.mobile-sheet-panel,.fd-sheet-in')
        || target.scrollHeight <= target.clientHeight + 1) return;
    }
    // Safari-Overscroll wird geklemmt; horizontales Rollen ändert die Leiste nicht.
    const max = target === window ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      : Math.max(0, target.scrollHeight - target.clientHeight);
    current = Math.max(0, Math.min(Number(current) || 0, max));
    let movement = target === window ? navigationWindowScroll : navigationScroll.get(target);
    if (!movement) {
      movement = { position: current, travel: 0, direction: 0 };
      navigationScroll.set(target, movement);
    }
    navigationLastScroller = target;
    const delta = current - movement.position;
    movement.position = current;
    if (current < 28) { clearTimeout(navigationPending); movement.travel = 0; applyNavigationVisibility(false); return; }
    if (!delta) return;
    const direction = delta > 0 ? 1 : -1;
    if (movement.direction !== direction) {
      movement.direction = direction;
      movement.travel = 0;
      clearTimeout(navigationPending);
    }
    movement.travel += Math.abs(delta);
    const hidden = shell.classList.contains('is-hidden');
    const wantsHide = !hidden && direction > 0 && current > 72 && movement.travel >= 40;
    const wantsShow = hidden && direction < 0 && movement.travel >= 18;
    if (!wantsHide && !wantsShow) return;
    // Auch schnelle Richtungswechsel werden nach kurzer Sperrfrist übernommen, ohne
    // auf ein weiteres Scrollereignis zu warten. Layoutbedingtes Klemmen am Listenende zählt nicht als Aufwärtsscrollen.
    const remaining = Math.max(0, 250 - (Date.now() - shellToggleAt));
    const change = () => {
      navigationPending = null;
      if (keyboardOpen || sheet?.classList.contains('is-open')) return;
      movement.travel = 0;
      applyNavigationVisibility(wantsHide);
    };
    clearTimeout(navigationPending);
    if (remaining) navigationPending = window.setTimeout(change, remaining);
    else change();
  }

  function bindScrollBehavior() {
    window.addEventListener('scroll', () => handleScroll(window, window.scrollY || document.documentElement.scrollTop || 0), { passive: true });
    document.addEventListener('scroll', event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      handleScroll(target, target.scrollTop || 0);
    }, { passive: true, capture: true });
    // A pointer click focuses its button before click. Revealing the navigation here
    // would move the action bar away from the pointer and swallow the click.
    document.addEventListener('focusin', syncMobileViewport);
    document.addEventListener('keydown', event => { if(event.key==='Tab')revealMobileNavigation(); });
    document.addEventListener('focusout', () => requestAnimationFrame(syncMobileViewport));
    document.addEventListener('touchstart', event => {
      if (shell && event.target instanceof Node && shell.contains(event.target)) revealMobileNavigation();
    }, { passive: true });
  }

  function shouldSkipTable(table) {
    if (!(table instanceof HTMLTableElement)) return true;
    if (table.classList.contains('mobile-keep-table')) return true;
    const marker = `${table.id || ''} ${table.className || ''} ${table.parentElement?.id || ''} ${table.parentElement?.className || ''}`.toLowerCase();
    if (/(calendar|kalender|month-grid|week-grid|day-grid|matrix|heatmap)/.test(marker)) return true;
    if (table.closest('[role="grid"], .cal-month, .cal-week, .calendar-grid, .kalender-grid')) return true;
    return false;
  }

  function adaptTables(root) {
    const tables = root.matches && root.matches('table') ? [root] : Array.from(root.querySelectorAll?.('table') || []);
    for (const table of tables) {
      if (shouldSkipTable(table) || table.classList.contains('mobile-card-table')) continue;
      const headers = Array.from(table.querySelectorAll('thead th')).map(header => String(header.textContent || '').trim());
      if (!headers.length) continue;
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      if (!rows.length) continue;
      for (const row of rows) {
        const cells = Array.from(row.children).filter(cell => cell.tagName === 'TD');
        cells.forEach((cell, index) => cell.setAttribute('data-mobile-label', cell.colSpan > 1 ? '' : (headers[index] || '')));
      }
      table.classList.add('mobile-card-table');
      if (table.parentElement) table.parentElement.setAttribute('data-mobile-table-scroll', '1');
    }
  }

  function adaptGrids(root) {
    const selector = [
      '[style*="grid-template-columns"]',
      '.form-grid', '.field-grid', '.grid-2', '.grid-3', '.two-col', '.three-col',
      '.finance-block-grid', '.dash-panels', '.bk2-settings-grid', '.case-chat-wrap',
      '.cov-layout', '.sr-grid', '.va-grid2', '.lu-grid', '.hk-grid', '.inbox-grid'
    ].join(',');
    const grids = Array.from(root.querySelectorAll?.(selector) || []);
    for (const grid of grids) {
      if (!(grid instanceof HTMLElement)) continue;
      if (grid.closest('.mobile-online-sheet')) continue;
      const marker = `${grid.id || ''} ${grid.className || ''}`.toLowerCase();
      /* Kalender-Raster sind keine Formularraster. Kopf, Ganztagsbereich und Stundenachse
         muessen dasselbe dynamische Spaltenraster behalten; ein mobile-stack-grid auf nur
         einem dieser drei Teile verschiebt Wochentage, Termine und Uhrzeiten gegeneinander.
         classList.remove() heilt auch bereits kuratierte Knoten nach einem erneuten Rendern. */
      if (grid.closest('.calgrid-wrap,.caltime-wrap') ||
          /(calendar|kalender|calgrid|caltime|month-grid|week-grid|day-grid|mobile-more-grid|mobile-upload-grid)/.test(marker)) {
        grid.classList.remove('mobile-stack-grid');
        continue;
      }
      const style = window.getComputedStyle(grid);
      if (style.display === 'grid' && style.gridTemplateColumns.split(' ').length > 1) grid.classList.add('mobile-stack-grid');
    }
  }

  function adaptActionRows(root) {
    const rows = root.querySelectorAll?.('.button-row,.actions,.toolbar,.modal-actions,[class*="-actions"],[class*="-toolbar"]') || [];
    for (const row of rows) {
      if (!(row instanceof HTMLElement) || row.closest('.mobile-online-sheet')) continue;
      // These workspaces provide their own responsive action layouts.
      if (row.closest('#todoWorkspace,#fristenWorkspace,#wiedervorlagenWorkspace')) {
        row.classList.remove('mobile-wrap-actions');
        continue;
      }
      const style = window.getComputedStyle(row);
      if (style.display === 'flex') row.classList.add('mobile-wrap-actions');
    }
  }

  function adaptSpecialLayouts(root) {
    const chats = root.matches?.('.cc2') ? [root] : Array.from(root.querySelectorAll?.('.cc2') || []);
    for (const chat of chats) {
      if (!(chat instanceof HTMLElement) || chat.dataset.mobilePhonePrepared === '1') continue;
      chat.dataset.mobilePhonePrepared = '1';
      chat.classList.add('cc2-rail-collapsed');
    }
    const mailApps = root.matches?.('.mx-app') ? [root] : Array.from(root.querySelectorAll?.('.mx-app') || []);
    if (mailApps.length && typeof window.__mxResponsiveCheck === 'function') {
      window.setTimeout(() => window.__mxResponsiveCheck(), 0);
    }
  }

  /* Die Vollmasken-Klassen (Rechnung/Fahrtenbuch/Finanzen/Aufgaben) leben am GETEILTEN #modal
     und tragen overflow:hidden fuer den Koerper. Ihre Module raeumen sie beim Speichern/Abbrechen
     selbst ab - aber wer die Maske ueber das Schliessen-Kreuz oder die untere Menueleiste
     verlaesst, nahm die Klasse bisher mit ins naechste Modul: dort passte weiterhin
     "#modal.invoice-mobile-form-open #modalBody { overflow:hidden }", und KEINE mobile Ansicht
     liess sich mehr rollen (Nutzerfund 03.08.2026, "nach dem Bearbeiten einer Rechnung").
     Regel deshalb zentral: eine Vollmasken-Klasse ist nur gueltig, solange die Wurzel ihres
     Moduls wirklich im Koerper steht - sonst fliegt sie. */
  const MOBILE_FORM_STATE_CLASSES = [
    ['invoice-mobile-form-open', '.invoice-view'],
    ['mileage-mobile-form-open', '.mileage-view'],
    ['finance-mobile-form-open', '.finance-view'],
    ['todo-mobile-form-open', '.todo-full-list'],
    // Kalender: die Wurzel ist die Formularkarte selbst - verschwindet sie (Speichern/
    // Abbrechen/Neuaufbau), ist die Vollbildmaske vorbei.
    ['calendar-mobile-form-open', '.cal-mform-keep']
  ];

  function pruneStaleFormStates(modal, root) {
    if (!modal) return;
    // "Ein anderes Modul ist sichtbar" erkennt man an dessen registrierter Wurzel. Der
    // Unterschied traegt (Nutzerfund 03.08.2026, Rechnungsmaske): renderInvoiceModal setzt die
    // Vollmasken-Klasse, zeigt dann kurz "Lädt …" (die eigene Wurzel fehlt!) und baut erst nach
    // dem Abruf fertig auf. In dieser Luecke darf die Klasse NICHT fliegen - sonst oeffnet die
    // Maske nie. Sie fliegt erst, wenn wirklich ein anderes Modul im Koerper steht (oder gar
    // kein Koerper mehr da ist).
    const anderesModulSichtbar = root && ACTIONS.some(action => action.mobileRoot && root.querySelector(action.mobileRoot));
    for (const [cls, ownRoot] of MOBILE_FORM_STATE_CLASSES) {
      if (!modal.classList.contains(cls)) continue;
      if (root && root.querySelector(ownRoot)) continue;
      if (!root || anderesModulSichtbar) modal.classList.remove(cls);
    }
  }

  // Volle Raeumung - NUR fuer "Fenster ist zu" und "Mobilmodus verlassen". Fuer den Zustand
  // "Fenster offen, aber (noch) kein Modul erkennbar" gibt es die sanfte Variante darunter.
  function clearMobileTopLevelView() {
    const modal = document.getElementById('modal');
    const modalBody = document.getElementById('modalBody');
    if (modal) {
      delete modal.dataset.mobileView;
      delete modal.dataset.mobileViewProfile;
      // Geschlossenes/abgeloestes Fenster: kein Modul mehr sichtbar -> alle Vollmasken-Klassen
      // und die Einzel-Datensatz-Vollansicht abraeumen.
      for (const [cls] of MOBILE_FORM_STATE_CLASSES) modal.classList.remove(cls);
      modal.classList.remove('mobile-row-focus');
    }
    modalBody?.classList.remove('mobile-top-view-body-v171');
  }

  // Sanfte Raeumung (Nutzerfund 03.08.2026, zweiter Anlauf): waehrend "Lädt …" ist KEIN Modul
  // erkennbar, das Fenster aber offen - die Renderer von Rechnungen/Fahrtenbuch/Finanzen setzen
  // ihre Vollmasken-Klasse VOR dem Ladeplatzhalter. Die volle Raeumung hat sie hier abgeraeumt,
  // eine Zeile NACH der Ladeluecken-Ausnahme des Pruners - die Maske oeffnete deshalb nie.
  // Ueber die Vollmasken-Klassen entscheidet ausschliesslich pruneStaleFormStates (der andere
  // Module erkennt); hier verschwinden nur die Ansichtsmarken.
  function softClearMobileTopLevelView(root) {
    const modal = document.getElementById('modal');
    if (modal) {
      delete modal.dataset.mobileView;
      delete modal.dataset.mobileViewProfile;
    }
    (root || document.getElementById('modalBody'))?.classList.remove('mobile-top-view-body-v171');
  }

  function adaptMobileTopLevelView(root) {
    const standalone = ACTIONS.find(action => action.mobileProfile === 'standalone'
      && action.mobileRoot && document.querySelector(action.mobileRoot));
    if (standalone) {
      const standaloneRoot = document.querySelector(standalone.mobileRoot);
      activeMobileActionId = standalone.id;
      standaloneRoot.dataset.mobileView = standalone.id;
      standaloneRoot.dataset.mobileViewProfile = 'standalone';
    }
    const modal = document.getElementById('modal');
    if (!modal || modal.hidden || modal.classList.contains('hidden')) {
      clearMobileTopLevelView();
      return;
    }
    pruneStaleFormStates(modal, root);
    const mounted=root.querySelector('.mobile-module-view[data-mobile-module]');
    if(mounted&&(mounted.dataset.mobileModule==='accounting'||ACTIONS.some(action=>action.id===mounted.dataset.mobileModule))){activeMobileActionId=mounted.dataset.mobileModule;modal.dataset.mobileView=activeMobileActionId;modal.dataset.mobileViewProfile='bespoke';root.classList.remove('mobile-top-view-body-v171');return}
    const matches = action => Boolean(action?.mobileRoot && root.querySelector(action.mobileRoot));
    let action = ACTION_MAP.get(activeMobileActionId);
    if (!matches(action)) action = ACTIONS.find(matches);
    if (!action) {
      softClearMobileTopLevelView(root);
      return;
    }
    activeMobileActionId = action.id;
    modal.dataset.mobileView = action.id;
    modal.dataset.mobileViewProfile = action.mobileProfile || 'bespoke';
    root.classList.toggle('mobile-top-view-body-v171', action.mobileProfile === 'workspace');
  }

  function queueMobileAdaptation() {
    if (!isMobileActive() || adaptFrame) return;
    adaptFrame = requestAnimationFrame(() => {
      adaptFrame = 0;
      // Der Fensterinhalt hat sich geaendert - die gespeicherten Scroll-Prüf-Antworten
      // (computeScrollProbe) gelten nicht mehr; das naechste Scroll-Ereignis rechnet neu.
      scrollProbe = null;
      const modalBody = document.getElementById('modalBody');
      if (!modalBody) {
        adaptMobileTopLevelView(document.body);
        return;
      }
      adaptTables(modalBody);
      adaptGrids(modalBody);
      adaptActionRows(modalBody);
      adaptSpecialLayouts(modalBody);
      adaptMobileTopLevelView(modalBody);
      adoptDocumentation(modalBody);
      adoptMobileMasterData();
      updateChatAccess();
      syncMobileViewport();
      syncMobileNavigationView();
    });
  }

  function createTemporaryInput(original, options) {
    const temporary = document.createElement('input');
    temporary.type = 'file';
    temporary.hidden = true;
    temporary.setAttribute(DIRECT_INPUT_ATTR, '1');
    temporary.accept = options.accept != null ? options.accept : (original.accept || '');
    temporary.multiple = Boolean(original.multiple);
    if (options.capture) temporary.setAttribute('capture', options.capture);
    if (options.directory && original.hasAttribute('webkitdirectory')) temporary.setAttribute('webkitdirectory', '');
    document.body.appendChild(temporary);
    temporary.addEventListener('change', () => {
      const files = Array.from(temporary.files || []);
      if (files.length) assignFiles(original, files);
      temporary.remove();
    }, { once: true });
    temporary.addEventListener('cancel', () => temporary.remove(), { once: true });
    temporary.click();
    window.setTimeout(() => {
      if (temporary.isConnected && !temporary.files?.length) temporary.remove();
    }, 120000);
  }

  function assignFiles(original, files) {
    try {
      const transfer = new DataTransfer();
      files.forEach(file => transfer.items.add(file));
      original.files = transfer.files;
    } catch (_error) {
      showMobileToast('Die ausgewählte Datei konnte diesem Uploadfeld nicht zugeordnet werden.', 'error');
      return;
    }
    original.dispatchEvent(new Event('input', { bubbles: true }));
    original.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function openUploadChooser(original) {
    const label = String(
      original.getAttribute('aria-label')
      || original.getAttribute('title')
      || original.closest('label')?.textContent
      || 'Datei hinzufügen'
    ).replace(/\s+/g, ' ').trim().slice(0, 80);
    openSheet(label || 'Datei hinzufügen', content => {
      const internalAvailable = Boolean(original.hasAttribute('data-mobile-case-id')?original.dataset.mobileCaseId:activeCaseId());
      content.innerHTML = '<div class="mobile-upload-grid">'
        + `<button type="button" class="mobile-upload-item" data-upload-source="camera" title="Kamera">${icon('camera')}<span>Kamera</span></button>`
        + `<button type="button" class="mobile-upload-item" data-upload-source="gallery" title="Foto-Galerie">${icon('gallery')}<span>Galerie</span></button>`
        + `<button type="button" class="mobile-upload-item" data-upload-source="microphone" title="Mikrofon">${icon('microphone')}<span>Mikro</span></button>`
        + `<button type="button" class="mobile-upload-item" data-upload-source="files">${icon('upload')}<span>Dateien</span></button>`
        + `<button type="button" class="mobile-upload-item" data-upload-source="internal" title="Interner Datei-Explorer" ${internalAvailable ? '' : 'disabled'}>${icon('folder')}<span>Explorer</span></button>`
        + '</div>'
        + (internalAvailable ? '' : '<p class="mobile-sheet-note">Der interne Datei-Explorer ist verfügbar, sobald ein Fall geöffnet ist.</p>');
      const kind=original.dataset.mobileSourceKind;
      if(kind==='bank-invoice'||kind==='bank-statement')content.querySelector('[data-upload-source=microphone]')?.remove();
      if(kind==='bank-statement')content.querySelectorAll('[data-upload-source=camera],[data-upload-source=gallery]').forEach(el=>el.remove());
      content.querySelectorAll('[data-upload-source]').forEach(button => {
        button.addEventListener('click', () => {
          const source = button.dataset.uploadSource;
          if (source === 'camera') {
            closeSheet();
            createTemporaryInput(original, { accept: 'image/*', capture: 'environment' });
          } else if (source === 'gallery') {
            closeSheet();
            createTemporaryInput(original, { accept: kind==='bank-invoice'?'image/*':'image/*,video/*' });
          } else if (source === 'files') {
            closeSheet();
            createTemporaryInput(original, { directory: true });
          } else if (source === 'microphone') {
            startMicrophoneRecording(original);
          } else if (source === 'internal') {
            openInternalExplorer(original);
          }
        });
      });
    });
  }

  async function startMicrophoneRecording(original) {
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder !== 'function') {
      showMobileToast('Dieses Gerät oder diese Verbindung unterstützt keine Browser-Aufnahme.', 'error');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (_error) {
      showMobileToast('Der Mikrofonzugriff wurde nicht freigegeben oder benötigt HTTPS.', 'error');
      return;
    }
    const mimeCandidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
    const mimeType = mimeCandidates.find(type => window.MediaRecorder.isTypeSupported?.(type)) || '';
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks = [];
    let accepted = false;
    let elapsed = 0;
    let timer = null;
    recorder.addEventListener('dataavailable', event => {
      if (event.data && event.data.size) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      stream.getTracks().forEach(track => track.stop());
      clearInterval(timer);
      if (!accepted || !chunks.length) return;
      const actualType = recorder.mimeType || mimeType || 'audio/webm';
      const extension = actualType.includes('mp4') ? 'm4a' : 'webm';
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
      const blob = new Blob(chunks, { type: actualType });
      assignFiles(original, [new File([blob], `Aufnahme-${stamp}.${extension}`, { type: actualType, lastModified: Date.now() })]);
      showMobileToast('Audioaufnahme übernommen.', 'success');
    });
    recorder.start(500);
    openSheet('Audio aufnehmen', content => {
      content.innerHTML = '<div class="mobile-recording-panel">'
        + '<div class="mobile-recording-pulse" aria-hidden="true"></div>'
        + '<div class="mobile-recording-time" data-recording-time>00:00</div>'
        + '<button type="button" class="mobile-sheet-command danger" data-recording-stop>Aufnahme beenden</button>'
        + '</div>';
      const time = content.querySelector('[data-recording-time]');
      timer = window.setInterval(() => {
        elapsed += 1;
        const minutes = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const seconds = String(elapsed % 60).padStart(2, '0');
        time.textContent = `${minutes}:${seconds}`;
      }, 1000);
      content.querySelector('[data-recording-stop]').addEventListener('click', () => {
        accepted = true;
        if (recorder.state !== 'inactive') recorder.stop();
        closeSheet();
      });
    }, {
      cleanup: () => {
        clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
        else stream.getTracks().forEach(track => track.stop());
      }
    });
  }

  function activeCaseId() {
    return String(
      window.__activeServerCaseId
      || window.__serverActiveCaseId
      || document.body?.dataset?.activeCaseId
      || ''
    );
  }

  async function fetchJson(url) {
    const response = await fetch(url, { credentials: 'same-origin' });
    let data = null;
    try { data = await response.json(); } catch (_error) { /* Fehlermeldung folgt unten. */ }
    if (!response.ok) throw new Error((data && data.error) || `Serverfehler (${response.status})`);
    return data || {};
  }

  async function openInternalExplorer(original) {
    const caseId = original.hasAttribute('data-mobile-case-id')?String(original.dataset.mobileCaseId||''):activeCaseId();
    if (!caseId) {
      showMobileToast('Bitte zuerst einen Fall öffnen.', 'error');
      return;
    }
    openSheet('Interner Datei-Explorer', content => {
      content.innerHTML = '<p class="mobile-sheet-note">Ordner werden vom Dokumentenserver geladen.</p>';
    });
    try {
      const params = `area=case&caseId=${encodeURIComponent(caseId)}`;
      const tree = await fetchJson(`/api/documents/tree?${params}`);
      const folders = Array.isArray(tree.folders) ? tree.folders : [];
      const folderMap = new Map(folders.map(folder => [folder.id, folder]));
      let currentFolderId = '';

      async function renderFolder() {
        const panelContent = sheet?.querySelector('.mobile-sheet-content');
        if (!panelContent) return;
        panelContent.innerHTML = '<p class="mobile-sheet-note">Ordnerinhalt wird geladen.</p>';
        let list;
        try {
          list = await fetchJson(`/api/documents/list?${params}&folderId=${encodeURIComponent(currentFolderId)}`);
        } catch (error) {
          panelContent.innerHTML = `<p class="mobile-sheet-note">${escapeHtml(error.message)}</p>`;
          return;
        }
        const children = folders
          .filter(folder => String(folder.parentId || '') === currentFolderId)
          .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de', { sensitivity: 'base' }));
        const files = (Array.isArray(list.files) ? list.files : [])
          .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de', { sensitivity: 'base' }));
        const breadcrumb = [];
        let cursor = currentFolderId ? folderMap.get(currentFolderId) : null;
        while (cursor) {
          breadcrumb.unshift(cursor.name);
          cursor = cursor.parentId ? folderMap.get(cursor.parentId) : null;
        }
        panelContent.innerHTML = '<div class="mobile-folder-breadcrumb">'
          + (currentFolderId ? `<button type="button" class="mobile-icon-button" data-internal-back aria-label="Eine Ebene zurück" title="Eine Ebene zurück">${icon('back')}</button>` : '')
          + `<span>Fallakte${breadcrumb.length ? ` / ${escapeHtml(breadcrumb.join(' / '))}` : ''}</span>`
          + '</div>'
          + '<div class="mobile-internal-list"></div>'
          + ((!children.length && !files.length) ? '<p class="mobile-sheet-note">Dieser Ordner ist leer.</p>' : '');
        const host = panelContent.querySelector('.mobile-internal-list');
        host.innerHTML = children.map(folder => (
          `<button type="button" class="mobile-internal-row" data-internal-folder="${escapeAttr(folder.id)}">${icon('folder')}<span class="mobile-internal-name">${escapeHtml(folder.name)}</span>${icon('arrow')}</button>`
        )).join('') + files.map(file => (
          `<button type="button" class="mobile-internal-row" data-internal-file="${escapeAttr(file.id)}">${icon('file')}<span class="mobile-internal-name">${escapeHtml(file.name)}<small class="mobile-internal-meta">${escapeHtml(file.mimeType || 'Datei')} · ${formatFileSize(file.size)}</small></span>${icon('arrow')}</button>`
        )).join('');
        panelContent.querySelector('[data-internal-back]')?.addEventListener('click', () => {
          const folder = folderMap.get(currentFolderId);
          currentFolderId = folder ? String(folder.parentId || '') : '';
          renderFolder();
        });
        host.querySelectorAll('[data-internal-folder]').forEach(button => {
          button.addEventListener('click', () => {
            currentFolderId = button.dataset.internalFolder;
            renderFolder();
          });
        });
        host.querySelectorAll('[data-internal-file]').forEach(button => {
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const file = files.find(item => String(item.id) === String(button.dataset.internalFile));
              const response = await fetch(`/api/documents/files/${encodeURIComponent(button.dataset.internalFile)}`, { credentials: 'same-origin' });
              if (!response.ok) throw new Error(`Datei konnte nicht geladen werden (${response.status}).`);
              const blob = await response.blob();
              const selected = new File([blob], (file && file.name) || 'Dokument', {
                type: (file && file.mimeType) || blob.type || 'application/octet-stream',
                lastModified: Date.now()
              });
              assignFiles(original, [selected]);
              closeSheet();
              showMobileToast('Datei aus dem internen Explorer übernommen.', 'success');
            } catch (error) {
              button.disabled = false;
              showMobileToast(error.message, 'error');
            }
          });
        });
      }

      await renderFolder();
    } catch (error) {
      showMobileToast(error.message || 'Der interne Datei-Explorer konnte nicht geladen werden.', 'error');
      closeSheet();
    }
  }

  function formatFileSize(value) {
    const bytes = Number(value || 0);
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`;
  }

  function bindUploadInterception() {
    document.addEventListener('click', event => {
      if (!isMobileActive()) return;
      const input = event.target instanceof HTMLInputElement && event.target.type === 'file' ? event.target : null;
      if (!input || input.hasAttribute(DIRECT_INPUT_ATTR)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      input.value = '';
      openUploadChooser(input);
    }, true);
  }

  function bindLifecycle() {
    const update = () => window.setTimeout(syncMobileMode, 0);
    if (typeof MOBILE_QUERY.addEventListener === 'function') MOBILE_QUERY.addEventListener('change', update);
    else MOBILE_QUERY.addListener(update);
    window.addEventListener('appLoginReady', update);
    window.addEventListener('mobileWizardViewChanged', queueMobileAdaptation);
    window.addEventListener('online', update);
    window.addEventListener('resize', update, { passive: true });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && sheet?.classList.contains('is-open')) closeSheet();
    });
    const observer = new MutationObserver(mutations => {
      let lifecycleChanged = false;
      let modalChanged = false;
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') lifecycleChanged = true;
        if (mutation.type === 'childList' && mutation.target instanceof Node) {
          const element = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
          if (element?.closest?.('#modal') || Array.from(mutation.addedNodes).some(node => node instanceof Element && (node.id === 'modal' || node.querySelector?.('#modal')))) {
            modalChanged = true;
          }
          if (element?.closest?.('#functionalProfileHubOverlayV255')
            || [...mutation.addedNodes, ...mutation.removedNodes].some(node => node instanceof Element
              && (node.id === 'functionalProfileHubOverlayV255' || node.querySelector?.('#functionalProfileHubOverlayV255')))) {
            modalChanged = true;
          }
        }
      }
      if (lifecycleChanged) update();
      if (modalChanged) queueMobileAdaptation();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    ['loginGateOverlay', 'workspace', 'startPage'].map(id => document.getElementById(id)).filter(Boolean).forEach(element => {
      observer.observe(element, { attributes: true, attributeFilter: ['class', 'hidden'] });
    });
    window.setTimeout(syncMobileMode, 0);
    window.setTimeout(syncMobileMode, 800);
    window.setTimeout(syncMobileMode, 2200);
  }

  bindScrollBehavior();
  bindUploadInterception();
  bindLifecycle();
})();



/* Mobile Abschlussmodule: gemeinsamer Ansichtswechsel, Fachmodelle bleiben beim Modul. */
(function(){
'use strict';
const U=()=>window.__mobileUI,N=(t,c,s)=>U().node(t,c,s),B=o=>U().button(o);
const active=()=>!!U()&&document.documentElement.classList.contains('mobile-online-active');
const caseKey=()=>String(window.__activeServerCaseId||window.__offenerFallId?.()||'local');
const text=v=>String(v==null?'':v),clone=v=>JSON.parse(JSON.stringify(v??null));
function input(parent,f,value){const wrap=N('label','mc-field'),label=N('span','',f.label);let el=N(f.options?'select':f.type==='textarea'?'textarea':'input');if(f.options){for(const o of typeof f.options==='function'?f.options():f.options){const [v,l]=Array.isArray(o)?o:[o,o],opt=N('option','',l);opt.value=v;el.append(opt)}}else if(f.type!=='textarea')el.type=f.type||'text';el.value=text(value);el.setAttribute('aria-label',f.label);if(f.id)el.id=f.id;if(f.combo){el.dataset.combo=f.combo;el.autocomplete='off'}if(f.type==='checkbox'){el.checked=!!value;wrap.classList.add('mc-check')}if(f.required)el.required=true;if(f.min!==undefined)el.min=f.min;if(f.max!==undefined)el.max=f.max;if(f.step)el.step=f.step;if(f.placeholder)el.placeholder=f.placeholder;if(f.readOnly)el.disabled=true;wrap.append(label,el);if(f.hint)wrap.append(N('small','',f.hint));parent.append(wrap);return el}
function tools(title,items){U().openSheet(title,body=>{body.classList.add('mc-tools');for(const item of items.filter(Boolean)){if(item instanceof Node)body.append(item);else body.append(B({...item,onClick:()=>{U().closeSheet();item.onClick?.()}}))}})}
// Labels use DOM text nodes, so adjacent source badges remain distinct and safe.
function readable(node){if(!node)return '';if(node.nodeType===Node.TEXT_NODE)return node.textContent.trim();return [...node.childNodes].map(readable).filter(Boolean).join(' ').replace(/\s+/g,' ').trim()}
function rowContent(button,r,kind){
 button.replaceChildren();
 if(kind==='person')button.append(N('span','mc-avatar',text(r.title).split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('')));
 if(kind==='file'){const icon=B({label:'',icon:'file',iconOnly:true}).querySelector('svg');const lead=N('span','mc-file-icon');lead.setAttribute('aria-hidden','true');lead.append(icon);button.append(lead)}
 const copy=N('span','mc-row-copy');copy.append(N('strong','',r.title));
 if(r.meta&&r.meta!==r.title)copy.append(N('span','mc-row-meta',r.meta));
 if(r.preview&&r.preview!==r.title)copy.append(N('small','mc-row-preview',r.preview));
 button.append(copy);const arrow=N('span','mc-row-arrow','›');arrow.setAttribute('aria-hidden','true');button.append(arrow);
}
function segments(items){const nav=N('nav','mc-segments');nav.setAttribute('aria-label','Ansichten');for(const item of items){const b=B({label:item.label,onClick:item.onClick});b.setAttribute('aria-pressed',String(!!item.selected));nav.append(b)}return nav}
function collection(c){
 const s={query:'',filters:{},screen:'list',key:null,guard:null,view:null,pending:false,limit:60,caseId:caseKey()};
 const fs=()=>typeof c.filters==='function'?c.filters():c.filters||[];
 const recs=()=>c.records(), find=key=>recs().find(r=>text(r.id)===text(key));
 const filtered=()=>recs().filter(r=>(!s.query||text(r.search||[r.title,r.meta,r.preview,...(r.entries||[]).map(e=>e.join(' '))].join(' ')).toLocaleLowerCase('de').includes(s.query.toLocaleLowerCase('de')))&&fs().every(f=>!s.filters[f.key]||f.match(r,s.filters[f.key])));
 const sub=()=>typeof c.subtitle==='function'?c.subtitle():c.subtitle||'Aktueller Fall';
 const mount=(kind,title,body,footer=[],actions=[],back)=>{s.view=U().mount(c.id,U().createView({kind,title,subtitle:sub(),body,footer,actions,onBack:back}),'mc-view '+(c.marker||''));return s.view};
 function filter(){const draft={...s.filters};const body=N('div','mc-filter');for(const f of fs())input(body,{label:f.label,options:[['','Alle'],...(typeof f.options==='function'?f.options():f.options)]},draft[f.key]||'').onchange=e=>draft[f.key]=e.target.value;U().openFilter({title:c.title+' filtern',content:body,onReset:()=>{s.filters={};U().closeSheet();render()},onApply:()=>{s.filters=draft;s.limit=60;U().closeSheet();render()},applyLabel:'Anwenden'})}
 function list(){s.screen='list';s.key=null;const body=N('div','mc-list-content'),query=N('div','mc-search');const q=input(query,{label:c.searchLabel||'Suche',type:'search',placeholder:c.searchPlaceholder||c.title+' durchsuchen'},s.query);q.oninput=()=>{s.query=q.value;s.limit=60;rows()};query.hidden=!s.query&&!s.searchOpen;body.append(query);
  if(c.tabs)body.append(segments((typeof c.tabs==='function'?c.tabs(api):c.tabs).map(t=>({...t,selected:t.selected!==undefined?t.selected:(s.filters[t.key]||'')===(t.value||''),onClick:t.onClick||(()=>{s.filters[t.key]=t.value||'';s.limit=60;list()})}))));const count=N('div','mc-count'),rowsNode=N('div','mc-rows');body.append(count,rowsNode);if(c.intro)body.append(N('p','mc-note',typeof c.intro==='function'?c.intro():c.intro));
  function rows(){const rr=filtered();count.textContent=rr.length+' von '+recs().length+' '+(c.unit||'Einträgen');rowsNode.replaceChildren();for(const r of rr.slice(0,s.limit)){const b=B({label:'Details: '+r.title,onClick:()=>detail(r.id)});b.className='mc-row';rowContent(b,r,c.rowKind);rowsNode.append(b)}if(!rr.length)rowsNode.append(N('p','mc-empty','Keine passenden Einträge.'));if(rr.length>s.limit)rowsNode.append(B({label:'Weitere laden',onClick:()=>{s.limit+=60;rows()}}));}
  const actions=[{label:c.title+' durchsuchen',icon:'search',iconOnly:true,onClick:()=>{s.searchOpen=!s.searchOpen;query.hidden=!s.searchOpen;if(s.searchOpen)q.focus()}}];if(fs().length)actions.push({label:c.title+' filtern',icon:'filter',iconOnly:true,onClick:filter});if(c.tools)actions.push({label:'Weitere Aktionen: '+c.title,icon:'more',iconOnly:true,onClick:()=>tools(c.title,c.tools(api))});const footer=c.create?[{label:c.createLabel||'Neuer Eintrag',icon:'plus',primary:true,onClick:()=>c.create(api)}]:[];mount('list',c.title,body,footer,actions);rows();
 }
 function detail(key){s.screen='detail';s.key=text(key);const r=find(key);if(!r)return list();const body=N('div');body.append(N('h3','mc-detail-title',r.title));if(r.meta)body.append(N('p','mc-note',r.meta));const entries=c.detailEntries?c.detailEntries(r):r.entries;if(entries?.length)body.append(U().section(c.detailTitle||'Angaben',entries));if(c.detailBody)c.detailBody(body,r,api);const actions=c.actions?c.actions(r,api):[];const footer=c.edit?[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>edit(key)}]:[];footer.push(...actions.slice(0,2));mount('detail',c.title,body,footer,actions.length>2?[{label:'Weitere Eintragsaktionen',icon:'more',iconOnly:true,onClick:()=>tools('Eintragsaktionen',actions.slice(2))}]:[],list)}
 function edit(key,custom){const r=key==null?null:find(key);if(key!=null&&!r)return list();const def=custom||c.edit(r,api);if(!def)return;s.screen='form';s.key=key==null?null:text(key);const identity=caseKey(),baseline=r?JSON.stringify(r.raw??r):null;let committed=false,commitResult;const body=N('form','mc-form');body.onsubmit=e=>{e.preventDefault();save()};const fields=new Map;let section=body;for(const f of def.fields){if(f.section){section=N('section','mc-form-section');section.append(N('h3','',f.section));body.append(section)}if(f.key)fields.set(f.key,input(section,f,(def.values||r?.raw||{})[f.key]))}if(def.body)def.body(body,fields);const error=N('p','mc-error');error.setAttribute('role','alert');body.append(error);const back=()=>s.guard?s.guard.leave(()=>{s.guard=null;s.pending=false;def.discard?.();key==null?list():detail(key)}):list();const view=mount('form',def.title||'Eintrag bearbeiten',body,[{label:'Abbrechen',onClick:back},{label:def.saveLabel||'Speichern',icon:'check',primary:true,onClick:save}],[],back);s.guard=U().guardForm({root:view.root});
  async function save(){if(s.guard?.busy)return;if(!body.reportValidity())return;if(identity!==caseKey()){error.textContent='Der Fall hat gewechselt. Bitte den ursprünglichen Fall erneut öffnen.';return}if(!committed&&r&&JSON.stringify(find(key)?.raw??find(key))!==baseline){error.textContent='Der Eintrag wurde inzwischen geändert. Ihre Eingaben bleiben erhalten. Bitte den aktuellen Stand erneut öffnen.';return}const vals={};for(const [k,el]of fields)vals[k]=el.type==='checkbox'?el.checked:el.value;s.guard.busy=true;view.root.setAttribute('aria-busy','true');error.textContent='';try{if(!committed){const before=JSON.stringify(state.caseData);commitResult=await def.commit(vals);committed=before!==JSON.stringify(state.caseData);if(committed){for(const el of fields.values())el.disabled=true;for(const b of view.root.querySelectorAll('button'))if(b.textContent==='Abbrechen')b.textContent='Zurück zur Übersicht';}}if(committed)await window.__saveCaseNow?.();const result=commitResult;s.guard.release();s.guard=null;s.pending=false;if(view.root.isConnected){if(def.after)def.after(result,api);else if(key==null)list();else detail(key)}}catch(e){error.textContent=e?.message||'Speichern fehlgeschlagen.'}finally{if(s.guard)s.guard.busy=false;view.root.removeAttribute('aria-busy')}}
 }
 function render(){if(!active())return false;if(s.caseId!==caseKey()&&!s.guard){s.caseId=caseKey();s.screen='list';s.filters={}}if(s.guard&&(s.guard.dirty()||s.guard.busy)){s.pending=true;return true}if(s.guard){s.guard.release();s.guard=null}if(s.screen==='detail')detail(s.key);else list();return true}
 window.addEventListener('mobileCaseChatReturned',()=>{if(s.guard&&s.guard.root.isConnected)s.guard.activate();else if(s.pending&&s.view?.root.isConnected){s.pending=false;render()}});
 const api={render,list,detail,edit,filter,state:s};return api;
}
window.__mobileCompletion={active,collection,input,tools,node:N,button:B,caseKey,segments,rowContent,readable};
})();

/* Archiv, Versand und Eingang verwenden ihre echten Karten samt Fachaktionen.
   Nur Navigation, Filterplatz und sichtbare Arbeitsebene wechseln. */
(function(){
'use strict';
const configs=[
{id:'case-overview',title:'Fallübersicht',list:'.cov-list',cards:'.cov-entry',heading:'.cov-entry-title',meta:'.cov-entry-meta,.cov-tags',actions:'.cov-actions',tools:'.cov-filterbox,.cov-mobile-case-row,.cov-head-actions,.cov-list-tools',key:el=>el.dataset.covId},
{id:'case-archive',title:'Archivierte Formulare',list:'#archiveViewBody,#mobileOfficeArchive',cards:'.archive-item',heading:'.archive-title,.archive-summary-title-v152',meta:'.archive-meta,.archive-summary-meta-v152',actions:'.archive-actions',tools:'.archive-toolbar,#modalCaseSwitcher,.archive-note',key:el=>el.querySelector('[onclick*="downloadArchive"]')?.getAttribute('onclick')||el.querySelector('[onclick*="applyArchive"]')?.getAttribute('onclick')||el.querySelector('[onclick*="__bdocArchJson"]')?.getAttribute('onclick')||el.textContent},
{id:'send-history',title:'Export & Versand',list:'#phase4HistoryList,#bdocSendList',cards:'.phase4-history-item',heading:'.phase4-history-title',meta:'.phase4-history-meta',actions:'.phase4-history-actions',tools:'.phase4-history-toolbar,#modalCaseSwitcher,.phase4-excel-note,#exaEinstieg',key:el=>el.dataset.phase4HistoryId||el.querySelector('[data-phase4-confirm-id]')?.dataset.phase4ConfirmId||el.querySelector('[onclick*="phase4Copy"]')?.getAttribute('onclick')||el.textContent},
{id:'inbox',title:'Posteingang',list:'#inboxList',cards:'.inbox-doc-card',heading:'.inbox-name',meta:'.inbox-orig,.inbox-status',actions:'.inbox-doc-actions',tools:'.inbox-toolbar,.inbox-hint',key:el=>el.querySelector('.inbox-name')?.id||el.textContent}
];
const states=new Map();let timer=null;
window.addEventListener('mobileCaseChatReturned',()=>{for(const s of states.values())if(s.guard?.root.isConnected)s.guard.activate()});
function movedSheet(title,nodes,filter,onApply){const U=window.__mobileUI;nodes=nodes.filter(Boolean);const slots=[];const cleanup=()=>slots.forEach(([n,slot,hidden])=>{n.hidden=hidden;if(slot.parentNode)slot.replaceWith(n)});U.openSheet(title,(body,panel)=>{body.classList.add('mc-tools');if(filter){panel.classList.add('mobile-filter-sheet');panel.querySelector('.mobile-sheet-title').textContent='Filter'}for(const n of nodes){const slot=document.createComment('mobile sheet return');n.before(slot);slots.push([n,slot,n.hidden]);n.hidden=false;body.append(n)}if(filter){const actions=U.node('footer','mobile-ui-actions');actions.append(U.button({label:'Anwenden',primary:true,onClick:()=>{U.closeSheet();onApply?.();schedule()}}));panel.append(actions)}},{cleanup})}
function adopt(c){const C=window.__mobileCompletion,U=window.__mobileUI,mb=document.getElementById('modalBody'),list=mb?.querySelector(c.list);if(!list||!C?.active())return;let s=states.get(c.id);if(!s||s.list!==list){const old=s;s={list,cards:[],source:C.node('div','mc-source mc-native-content'),query:old?.query||'',status:old?.status||'',year:old?.year||'',selected:old?.selected||'',search:old?.search||false};states.set(c.id,s);s.source.dataset.sourceModule=c.id;while(mb.firstChild)s.source.append(mb.firstChild);s.new=true}
 let added=false;for(const n of [...mb.children]){if(n===s.view?.root)continue;if(n.id==='modalCaseSwitcher'||n.id==='exaEinstieg'){s.source.prepend(n);added=true}}
 const overlay=s.source.querySelector('#covActionOverlay');if(overlay&&s.view) s.view.root.append(overlay);const cards=[...list.querySelectorAll(c.cards)];if(!s.new&&!added&&cards.length===s.cards.length&&cards.every((el,i)=>el===s.cards[i]))return;s.new=false;s.cards=cards;draw(c,s);
}
function draw(c,s){const C=window.__mobileCompletion,U=window.__mobileUI;const selected=s.cards.find(el=>c.key(el)===s.selected);if(!selected)s.selected='';const body=C.node('div','mc-native-work'),overview=C.node('div','mc-native-overview');const search=C.node('div','mc-search');search.hidden=!s.search&&!s.query;const inp=C.input(search,{label:c.title+' durchsuchen',type:'search'},s.query);overview.append(search);
 if(c.id==='inbox')overview.append(C.segments([['','Alle'],['__open','Offen'],['verarbeitet','Erledigt']].map(([value,label])=>({label,selected:s.status===value,onClick:()=>{s.status=value;draw(c,s)}}))));
 if(c.id==='case-overview')overview.append(C.segments([{label:'Verlauf',selected:true,onClick:()=>{s.selected='';draw(c,s)}},{label:'Wiedervorlagen',onClick:()=>window.__caseOverview.setMobileTab('followups')},{label:'Schnellaktionen',onClick:()=>{const panel=s.source.querySelector('#cov-quick-panel');movedSheet('Schnellaktionen',[panel],false);panel?.addEventListener('click',ev=>{if(ev.target.closest('button')){U.closeSheet();schedule()}},{once:true})}}]));
 const count=C.node('div','mc-count'),rows=C.node('div','mc-rows');overview.append(count,rows);body.append(overview,s.source);overview.hidden=!!selected;s.source.hidden=!selected;
 s.cards.forEach(el=>{el.hidden=el!==selected;el.classList.toggle('mc-native-selected',el===selected);if(el===selected){el.classList.add('is-open','expanded');el.querySelector('.archive-details-v152')?.classList.remove('hidden');el.classList.remove('collapsed');el.classList.add('mc-native-selected')}});
 function renderRows(){rows.replaceChildren();const matches=s.cards.filter(el=>{const txt=el.textContent.toLocaleLowerCase('de');return(!s.query||txt.includes(s.query.toLocaleLowerCase('de')))&&(!s.status||(s.status==='__open'?el.dataset.inboxStatus!=='verarbeitet':(el.dataset.inboxStatus||'')===s.status))&&(!s.year||txt.includes(s.year))});count.textContent=matches.length+' von '+s.cards.length+' Einträgen';for(const el of matches){const b=C.button({label:'Details: '+(el.querySelector(c.heading)?.textContent||'Eintrag'),onClick:()=>{s.selected=c.key(el);draw(c,s)}});b.className='mc-row';C.rowContent(b,{title:C.readable(el.querySelector(c.heading))||'Eintrag',meta:[...el.querySelectorAll(c.meta)].map(C.readable).filter(Boolean).join(' · ')},c.id==='case-overview'?undefined:'file');rows.append(b)}if(!matches.length)rows.append(C.node('p','mc-empty',listEmpty()));}
 function listEmpty(){return s.cards.length?'Keine passenden Einträge.':s.list.textContent.trim()||'Noch keine Einträge.'}
 inp.oninput=()=>{s.query=inp.value;renderRows()};renderRows();
 const filter=()=>{const draft={status:s.status,year:s.year},parts=[...s.source.querySelectorAll(c.tools)];let fields=C.node('div');if(c.id==='inbox'){const el=C.input(fields,{label:'Bearbeitungsstand',options:[['','Alle'],['__open','Offen'],['neu','Neu'],['ocr','Text erkannt'],['analysiert','Analysiert'],['verarbeitet','Verarbeitet']]},s.status);el.onchange=()=>{draft.status=el.value}}else{const years=[...new Set(s.cards.flatMap(el=>el.textContent.match(/\b20\d{2}\b/g)||[]))].sort().reverse();const el=C.input(fields,{label:'Jahr',options:[['','Alle Jahre'],...years]},s.year);el.onchange=()=>{draft.year=el.value}}movedSheet(c.title+' filtern',[fields,...parts.filter(el=>el.matches('.archive-toolbar,.phase4-history-toolbar,#modalCaseSwitcher,.cov-filterbox,.cov-mobile-case-row')||c.id==='inbox'&&el.matches('.inbox-toolbar'))],true,()=>{const live=states.get(c.id);if(live?.view.root.isConnected){live.status=draft.status;live.year=draft.year;draw(c,live)}})};
 const more=()=>{const nodes=s.edit?[...selected.querySelectorAll(c.actions+' button')].filter(b=>/Lokaler Vorschlag|KI-Zusammenfassung/.test(b.textContent)):selected?[...selected.querySelectorAll(c.actions)]:[...s.source.querySelectorAll(c.tools)];movedSheet(selected?'Eintragsaktionen':c.title+' – Werkzeuge',nodes,false)};
 const actions=selected?[{label:'Weitere Eintragsaktionen',icon:'more',iconOnly:true,onClick:more}]:[{label:c.title+' durchsuchen',icon:'search',iconOnly:true,onClick:()=>{s.search=!s.search;search.hidden=!s.search;if(s.search)inp.focus()}},{label:c.title+' filtern',icon:'filter',iconOnly:true,onClick:filter},{label:'Weitere Aktionen: '+c.title,icon:'more',iconOnly:true,onClick:more}];
 let footer=[];if(selected){if(c.id==='inbox'){footer=[{label:'OCR',disabled:!!selected.querySelector('[id^=inboxOcrBtn]')?.disabled,onClick:()=>selected.querySelector('[id^=inboxOcrBtn]')?.click()},{label:'KI auswerten',icon:'sparkles',disabled:!!selected.querySelector('[id^=inboxAnalyzeBtn]')?.disabled,onClick:async()=>{const key=c.key(selected);if(!selected.querySelector('.inbox-ai-drop'))await window.__inboxAiMenu(key.replace(/^inboxName-/,''));adopt(c);const live=states.get(c.id);if(live?.view.root.isConnected&&live.selected===key)movedSheet('KI-Auswertung',[...live.source.querySelectorAll('.mc-native-selected .inbox-ai-cell')],false)}},{label:'Vorschläge übernehmen',icon:'check',primary:true,disabled:!!selected.querySelector('.inbox-apply-btn')?.disabled,onClick:()=>selected.querySelector('.inbox-apply-btn')?.click()}]}else footer=[{label:'Aktionen',icon:'more',primary:true,onClick:more}]}else if(c.id==='inbox')footer=[{label:'Post erfassen',icon:'plus',primary:true,onClick:()=>movedSheet('Post erfassen',[s.source.querySelector('.inbox-toolbar>label')],false)}];
 if(c.id==='case-overview'&&!selected){footer=[{label:'Aktion erfassen',icon:'plus',primary:true,onClick:()=>{const panel=s.source.querySelector('#cov-quick-panel');movedSheet('Schnellaktionen',[panel],false);panel?.addEventListener('click',ev=>{if(ev.target.closest('button')){U.closeSheet();schedule()}},{once:true})}}]}
 const editor=c.id==='case-archive'&&selected?.querySelector('.archive-editor-v148');
 if(editor){editor.hidden=!s.edit;selected.querySelector('.mc-archive-reading')?.remove();if(!s.edit){const values=[...editor.querySelectorAll('input,textarea')].map(el=>[el.matches('input')?'Archivname':'Notizen',el.value]);const read=U.section('Archivfassung',values);read.classList.add('mc-archive-reading');selected.append(read);footer=[{label:'Bearbeiten',icon:'edit',primary:true,onClick:()=>{s.edit=true;s.baseline=[...editor.querySelectorAll('input,textarea')].map(el=>[el,el.value]);draw(c,s)}},{label:'Aktionen',icon:'more',onClick:more}]}}
 const returnToList=()=>{s.selected='';draw(c,s)},discardEdit=()=>{for(const [el,value] of s.baseline||[])el.value=value;s.edit=false;s.guard=null;draw(c,s)};
 const back=()=>s.edit?s.guard.leave(discardEdit):returnToList();
 if(s.edit&&editor)footer=[{label:'Abbrechen',onClick:back},{label:'Speichern',icon:'check',primary:true,onClick:()=>{const save=[...selected.querySelectorAll(c.actions+' button')].find(el=>el.textContent.trim()==='Speichern');if(!save)return;s.guard?.release();s.guard=null;s.edit=false;save.click();schedule()}}];
 s.view=U.mount(c.id,U.createView({kind:s.edit?'form':selected?'detail':'list',title:s.edit?'Archivfassung bearbeiten':c.title,subtitle:s.source.querySelector('#modalCaseSwitcherSel')?.selectedOptions[0]?.textContent|| (c.id==='inbox'?'Dokumente prüfen und zuordnen':'Aktueller Fall'),body,footer,actions,onBack:selected?back:undefined}),'mc-view mc-native-cards');if(s.edit&&editor){s.guard?.release();s.guard=U.guardForm({root:s.view.root,discard:()=>{for(const [el,value]of s.baseline||[])el.value=value;s.edit=false}})}if(c.id==='inbox'&&selected){const note=C.node('p','mc-note','Angaben und Vorschlagsauswahl werden wie bisher fortlaufend übernommen. „Vorschläge übernehmen“ führt die ausgewählten Fachaktionen aus.');body.prepend(note)}
}
// Ein direkter Versandlink öffnet auch auf dem Handy die konkrete Detailkarte.
window.__mobileOpenHistoryEntry=function(id){
 if(!window.__mobileCompletion?.active())return false;
 const c=configs.find(c=>c.id==='send-history');adopt(c);const s=states.get(c.id);
 const card=s?.cards.find(el=>el.dataset.phase4HistoryId===id);
 if(!card)return false;s.selected=c.key(card);draw(c,s);return true;
};
function schedule(){if(timer)return;timer=setTimeout(()=>{timer=null;if(!window.__mobileCompletion?.active())return;for(const c of configs)adopt(c)},30)}
document.addEventListener('click',async event=>{const button=event.target.closest('.mc-tools #inboxBulkAnalyzeBtn');if(!button||button.disabled)return;event.preventDefault();event.stopImmediatePropagation();const c=configs.find(c=>c.id==='inbox');if(!button.parentElement.querySelector('.inbox-ai-drop'))await window.__inboxAiBulkMenu();adopt(c);const live=states.get('inbox');if(live?.view.root.isConnected)movedSheet('KI für alle Dokumente',[live.source.querySelector('.inbox-toolbar .inbox-ai-cell')],false)},true);
new MutationObserver(schedule).observe(document.getElementById('modalBody'),{childList:true,subtree:true});window.addEventListener('resize',schedule);schedule();
})();
