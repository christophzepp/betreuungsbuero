
(function(){
  /* Phase 2.1.1: Admin-Panel (ersetzt die separate Phase 2.2) - Nutzerverwaltung, bürobezogene
     KI-/Versand-Zugangsdaten, Fallverwaltung. Nur für is_admin sichtbar/aufrufbar (Server prüft
     jede Route zusätzlich selbst über requireAdmin - die UI-Sichtbarkeit hier ist nur Komfort).
     Wiederverwendet den bestehenden generischen #modal/#modalTitle/#modalBody-Dialog, genau wie
     alle anderen Einstellungs-/Verwaltungsdialoge der App (showAISettings, showExportHistory, …). */
  let activeTab='users';
  // true waehrend openMailSettingsOnly() aktiv ist - laesst saveSmtpConfig() nach dem Speichern den
  // richtigen Dialog (schlanker Einzeldialog statt der vollen, admin-only Tab-Leiste) neu rendern.
  let mailOnlyMode=false;
  /* Einbettung ins einheitliche Einstellungsmenü (27.08.2026, Nutzerwunsch „die Bereiche
     ziehen IN den Dialog statt nur verlinkt zu werden"): renderTabInto rendert einen Tab in
     einen fremden Wirt. Solange dieser Wirt im DOM steht, laufen auch alle Re-Render nach
     Aktionen (renderActiveTab-Aufrufe der Handler, Audit-Filter, Vertretung, refreshCaldav)
     dorthin - verschwindet er (anderer Dialog im geteilten Modal), greift der Panel-Pfad. */
  let einbettung=null; // {tab, host}
  function einbettungAktiv(){return !!(einbettung&&einbettung.host&&document.body.contains(einbettung.host));}
  function tabWirt(){return einbettungAktiv()?einbettung.host:document.getElementById('adminTabBody');}
  let usersCache=[];
  // Fälle-Tab: Volltextliste + aktueller Suchfilter + Auswahl (fuer Mehrfachauswahl/Sammel-Löschen).
  let casesCache=[];
  let casesQuery='';
  let casesSelected=new Set();

  function providerLabelSafe(id){return typeof providerLabel==='function'?providerLabel(id):id}
  /* 2026-07-26: my-settings-script-v1 ruft diese Funktion auf oberster Ebene seiner eigenen
     IIFE auf (AI_PROV-Aufbau). Ohne globale Bereitstellung warf das beim Laden einen
     ReferenceError, der die GESAMTE my-settings-IIFE abbrach - "Meine Zugangsdaten" und die
     Kontakt-Importe existierten dadurch nie. */
  try{window.providerLabelSafe=providerLabelSafe;}catch(_e){}

  async function openAdminPanel(){
    /* Online abgeloest: alle Reiter stecken als Bereiche im Einstellungsmenue (der
       Fälle-Reiter seit 29.08.2026 im Bereich Datenadministration). Die
       bekannten Einstiege sind einzeln umgeleitet - dies ist die letzte Sicherung, damit
       kein uebersehener Aufruf die alte Huelle doch noch ins geteilte Modal schreibt. */
    if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('nutzer');
    /* Aussendienst (Nutzerentscheid 30.08.2026): Es gab keinen Knopf hierher, aber der
       Funktionsweg stand offen - und das Panel haette unterwegs nur Serverfehler und
       Schein-Formulare gezeigt. Gleicher Riegel wie am Einstellungsmenue. */
    if(window.__adSnapshotId){try{toast('In der Außendienst-Datei gibt es die Verwaltung bewusst nicht - Änderungen laufen über die Rückgabedatei.');}catch(_e){}return;}
    mailOnlyMode=false;caldavOnlyMode=false;
    activeTab='users';
    document.getElementById('modalTitle').textContent='Admin-Panel';
    document.getElementById('modalBody').innerHTML=adminShellHTML();
    document.getElementById('modal').classList.remove('hidden');
    await renderActiveTab();
  }

  /* Admin-Panel-Redesign: gruppierte Seitennavigation links (Stil der Nutzerliste im
     Nutzer & Rechte-Tab), Inhaltsbereich mit Kopfzeile rechts. Die Icons folgen dem etablierten
     Feather-Stil der Sidebar (stroke=currentColor, 24er viewBox). */
  const ADMIN_ICON={
    /* Schild: die Datenschutz-Dokumentation ist Schutzpflicht, nicht Verwaltung. */
    datenschutz:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>',
    vertretung:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/></svg>',
    forms:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
    prompts:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 7h7M9 11h5"/></svg>',
    users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    extension:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 11H19V7a2 2 0 0 0-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4a2 2 0 0 0-2 2v3.8h1.5a2.2 2.2 0 1 1 0 4.4H2V19a2 2 0 0 0 2 2h3.8v-1.5a2.2 2.2 0 1 1 4.4 0V21H17a2 2 0 0 0 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg>',
    cases:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    audit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
    ai:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    send:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
    mail:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>',
    office:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
    maps:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    caldav:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    dataadmin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
    localmode:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"></rect><path d="M8 21h8M12 17v4"></path><path d="M12 7v6M9 10l3 3 3-3"></path></svg>',
    signatures:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17c3 0 3-8 6-8s3 6 6 6 3-4 6-4"></path><path d="M3 21h18"></path></svg>',
    bank:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>',
    mcpremote:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/><path d="M7 8h.01M12 8h.01M17 8h.01"/></svg>',
    banking:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/></svg>',
    suggestions:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h7"/><path d="M18 11v6"/><path d="M15 14h6"/></svg>',
    download:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    docs:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>'
  };
  // Reihenfolge und Sichtbarkeit gemäß Nutzerwunsch: „Bankverbindungen" entfernt (nicht mehr geplant);
  // Einstellungen umsortiert (Bürostammdaten, Kalender & Aufgaben, Versand, Mail, KI, Karten).
  const ADMIN_NAV_GROUPS=[
    {title:'Verwaltung',items:[['users','Nutzer & Rechte'],['cases','Fälle'],['dataadmin','Datenadministration'],['vertretung','Vertretung'],['datenschutz','Datenschutz'],['localmode','Lokaler Modus'],['mcpremote','KI-Fernzugriff (MCP)'],['extension','Erweiterung'],['audit','Audit-Log']]},
    {title:'Einstellungen',items:[['office','Bürostammdaten'],['signatures','Unterschriften'],['suggestions','Vorschlagslisten'],['forms','Formulare'],['caldav','Kalender, Aufgaben & Kontakte'],['send','Versand-Zugangsdaten'],['mail','Mail-Einstellungen'],['ai','KI'],['prompts','Promptbibliothek'],['maps','Karten-Einstellungen'],['docs','Datei-Explorer'],['banking','Banking']]}
  ];
  function adminTabLabel(id){
    for(const g of ADMIN_NAV_GROUPS)for(const [tid,label] of g.items)if(tid===id)return label;
    return '';
  }
  /* Erklaerzeile je Tab, direkt UNTER der blauen Bereichsueberschrift (Nutzerwunsch): der Tab-Inhalt
     soll keine eigene zweite (dunkle) Ueberschrift mehr setzen - die stand doppelt zur blauen. */
  const ADMIN_TAB_SUB={
    datenschutz:'Verzeichnis der Verarbeitungstätigkeiten, technische und organisatorische Maßnahmen, Auskunftsersuchen und Datenpannen – die vier Nachweispflichten der DSGVO an einer Stelle.',
    forms:'Eigene Formulare als Baukasten anlegen, bearbeiten und löschen. Mitgelieferte Dokumente lassen sich kopieren und ausblenden, nie verändern.',
    prompts:'Büroweite Vorgaben für alle KI-Prompts. Persönliche Abweichungen können Nutzer:innen im KI-Direktverbindungsmenü setzen.',
    suggestions:'Büroweite Vorgaben für Comboboxen und Feldvorschläge. Die ursprünglichen App- und Excel-Vorgaben bleiben als Rückfall erhalten.'
  };
  function adminShellHTML(){
    const nav=ADMIN_NAV_GROUPS.map(g=>
      `<div class="admin-nav-group">${esc(g.title)}</div>`+
      g.items.map(([id,label])=>`<button type="button" class="${activeTab===id?'active':''}" onclick="window.__adminPanel.switchTab('${id}')">${ADMIN_ICON[id]||''}<span>${esc(label)}</span></button>`).join('')
    ).join('');
    // "Zugangsdatenexport (HTML)": tab-uebergreifend im Nav-Footer (der Export buendelt KI-/Versand-/
    // Karten-Zugangsdaten aus drei verschiedenen Bereichen), weiterhin nur im Lokal-Modus - im
    // Online-Modus liegen diese Zugangsdaten serverseitig in der DB, nicht in state.ui.
    const footer=!window.__wieOnline()
      ?`<div class="admin-nav-footer"><button type="button" onclick="window.downloadAllCredentialsHTML()">${ADMIN_ICON.download}<span>Zugangsdatenexport (HTML)</span></button></div>`
      :'';
    const headActions=activeTab==='users'
      ?`<div class="head-actions"><button type="button" class="btn" onclick="window.__adminPanel.showUserForm()">Neuen Nutzer anlegen</button></div>`
      :'';
    return `<div class="admin-shell">
      <div class="admin-nav">${nav}${footer}</div>
      <div class="admin-content">
        <div class="admin-content-head"><div class="admin-head-text"><h3>${esc(adminTabLabel(activeTab))}</h3>${ADMIN_TAB_SUB[activeTab]?`<div class="admin-head-sub">${esc(ADMIN_TAB_SUB[activeTab])}</div>`:''}</div>${headActions}</div>
        <div id="adminTabBody"><p>Lade …</p></div>
      </div>
    </div>`;
  }

  async function switchTab(tab){
    /* Eingebetteter Betrieb (einheitliches Einstellungsmenue): NICHT die Admin-Shell ins
       geteilte Modal schreiben - das hat den umgebenden Dialog zerstoert. Zeigt der Ruf auf
       einen ANDEREN Bereich (z. B. "Zur Datenadministration"), springt das Menue dorthin;
       sonst wird derselbe Tab im Wirt neu gezeichnet (der Regelfall nach dem Speichern). */
    if(einbettungAktiv()){
      if(tab!==einbettung.tab&&typeof window.__einTabSpringe==='function'&&window.__einTabSpringe(tab))return;
      einbettung.tab=tab;
      return renderTabInto(tab,einbettung.host,{nurOnline:true});
    }
    activeTab=tab;
    document.getElementById('modalBody').innerHTML=adminShellHTML();
    await renderActiveTab();
  }

  /* Plan Abschnitt AV, Phase 4: jeder Einstellungs-Tab bekommt oben zentriert einen
     [Lokal|Online]-Schalter. Online = bisherige Betriebskonfiguration (unveraenderte Formulare),
     Lokal = Admin-VORGABEN fuer den Lokal-Modus (server: local_mode_defaults, Bereiche ai/send/
     maps/office). Mail-Einstellungen und Kalender & Aufgaben zeigen auf der Lokal-Seite bewusst
     nur einen Hinweis statt eines Formulars: SMTP-Versand laeuft serverseitig und modusunabhaengig,
     Kalender-Verbindungen synchronisieren die Server-Datenbank - beides hat im Lokal-Modus keinen
     eigenen, abweichenden Datenbestand (der lokale Kalender lebt in localStorage ohne Sync). */
  const SETTINGS_MODE_TABS=['ai','send','mail','office','maps','caldav'];
  let settingsMode='online';
  let localDefaultsCache=null;
  function setSettingsMode(mode){settingsMode=mode;renderActiveTab()}
  /* Lokal-Vorgaben im EINGEBETTETEN Menü (30.08.2026, behebt die Regression des Umbaus):
     opts.nurOnline trug zwei Bedeutungen - „Umschalter unterdrücken" und „Nicht-Admin bekommt
     die persönliche Fassung". Getrennt: Der Umschalter erscheint eingebettet wieder, wenn ein
     ADMIN in einer ONLINE-Sitzung arbeitet (die local-defaults-Routen liegen selbst hinter
     requireOnlineMode - lokal gäbe es nur 403). Die Nicht-Admin-Zeile (nurPers) bleibt wortgleich. */
  function settingsModeReset(){
    /* Skeptiker-Fund 30.08.: settingsMode ist modulglobal und ueberlebte den Bereichswechsel -
       nach einem [Lokal-Modus]-Klick in „Versandwege" zeigte auch „Mail"/„Kalender" nur noch
       die Lokal-Vorgaben-Seite, bis zum Seiten-Reload. Jedes NEUE Einbetten beginnt online;
       wer Lokal-Vorgaben pflegt, waehlt das je Bereich bewusst (oder nutzt den gebuendelten
       Ort im Bereich „Lokaler Modus"). */
    settingsMode='online';
  }
  function lokalVorgabenImEinbett(){
    return window.__appMode==='online'&&!!(window.__currentUser&&window.__currentUser.isAdmin);
  }
  function settingsModeSwitchHTML(){
    // Echtes Segmented-Control (.adm-seg): verbundene Buttons mit gemeinsamem Rahmen statt zweier
    // einzeln abgerundeter .btn - behebt das vom Nutzer gemeldete Spacing-Problem.
    const seg=(mode,label)=>`<button type="button" class="${settingsMode===mode?'active':''}" style="min-width:120px" onclick="window.__adminPanel.setSettingsMode('${mode}')">${label}</button>`;
    return `<div style="display:flex;justify-content:center;margin:0 0 14px"><div class="adm-seg">${seg('local','Lokal-Modus')}${seg('online','Online-Modus')}</div></div>`;
  }
  async function loadLocalDefaults(){
    try{
      const res=await fetch('/api/admin/local-defaults',{credentials:'same-origin'});
      if(!res.ok)return null;
      localDefaultsCache=(await res.json()).defaults||{};
      return localDefaultsCache;
    }catch(_e){return null}
  }
  /* „Lokaler Modus": die Programmdatei für den reinen Offline-Betrieb herunterladen (Nutzerwunsch).
     Die vom Server ausgelieferte HTML ist eine STATISCHE Datei (server/index.js: express.static mit
     index=APP_FILE, KEINE Injektion) – sie enthält daher von Haus aus weder Zugangsdaten noch Fall-
     daten: Zugangsdaten liegen serverseitig in der SQLite-DB, Falldaten in der DB bzw. im localStorage
     des Browsers. Der Download ist damit genau die Programmdatei ohne Datenbestand; er wird hier aus
     der laufenden Seite geholt, damit Version und Stand garantiert zusammenpassen. */
  function ldMenueZeigen(tab){
    /* Vom Reiter-Kranz im Bereich „Lokaler Modus" gerufen - rendert dieselben Vorgaben-Karten
       wie der [Lokal-Modus]-Umschalter, nur an EINEM gebuendelten Ort. */
    const host=document.getElementById('ldMenueHost');
    if(!host)return;
    document.querySelectorAll('[data-ld-menue-tab]').forEach(b=>b.classList.toggle('active',b.dataset.ldMenueTab===tab));
    renderLocalDefaultsTab(host,tab);
  }
  async function renderLocalModeTab(body){
    /* Vorgaben-Pflege gebuendelt (30.08.2026, behebt die Regression vollstaendig): Der
       [Lokal-Modus]-Umschalter existiert nur in Bereichen, die den Admin-Panel-Renderer
       einbetten (Versandwege/Mail/Kalender). KI, Karten und Buerostammdaten haben eigene
       Renderer OHNE Umschalter - ohne diesen Block waeren genau ihre Lokal-Vorgaben online
       weiter unerreichbar. Nur Online-Admin: die local-defaults-Routen liegen hinter
       requireOnlineMode. */
    const ldSeg=(window.__appMode==='online'&&window.__currentUser&&window.__currentUser.isAdmin)?`
      <div class="review-card" style="margin-top:14px">
        <h3>Vorgaben für den Lokal-Modus</h3>
        <p style="margin:6px 0 12px;color:#41586b;line-height:1.5">
          Zugänge und Stammdaten, die lokal arbeitende Nutzer beim Anmelden als Vorgabe erhalten
          (verschlüsselt auf dem Server; die Vorgaben inkl. Schlüssel landen im Browser des
          lokalen Nutzers). Pflege nur in der Online-Sitzung möglich.
        </p>
        <div class="adm-seg" style="margin:0 0 12px">
          <button type="button" data-ld-menue-tab="ai" onclick="window.__adminPanel.ldMenueZeigen('ai')">KI-Verbindung</button>
          <button type="button" data-ld-menue-tab="send" onclick="window.__adminPanel.ldMenueZeigen('send')">Versand (eBO/Fax)</button>
          <button type="button" data-ld-menue-tab="maps" onclick="window.__adminPanel.ldMenueZeigen('maps')">Karten</button>
          <button type="button" data-ld-menue-tab="office" onclick="window.__adminPanel.ldMenueZeigen('office')">Bürostammdaten</button>
        </div>
        <div id="ldMenueHost"><p style="color:#7d8b97;font-size:12.5px;margin:0">Bereich wählen …</p></div>
      </div>`:'';
    body.innerHTML=`
      <div class="review-card">
        <h3>Programmdatei für den Lokal-Modus</h3>
        <p style="margin:6px 0 12px;color:#41586b;line-height:1.5">
          Lädt die Programmdatei (HTML) herunter – <strong>ohne Zugangsdaten und ohne Falldaten</strong>.
          Beides steckt nicht in der Datei: Zugangsdaten liegen auf dem Server, Falldaten in der Datenbank
          bzw. im Browser-Speicher. Die Datei lässt sich per Doppelklick öffnen und arbeitet dann rein
          lokal – ohne Server, ohne Anmeldung.
        </p>
        <div class="review-field" style="grid-column:1/-1;background:#fbfcfd;border:1px solid #e3e9ef;border-radius:8px;padding:10px 12px;margin-bottom:12px">
          <div style="font-size:12.5px;color:#41586b;line-height:1.6">
            <strong>Was danach zu tun ist:</strong><br>
            • Beim ersten Start „Lokal-Modus" wählen.<br>
            • Fälle über die Stammdaten-Excel importieren – die heruntergeladene Datei startet leer.<br>
            • KI-, Versand- und Kartenzugänge für den Lokal-Modus pflegen Admins <strong>im Online-Modus</strong> unter „Vorgaben für den Lokal-Modus" weiter unten auf dieser Seite (seit 30.08.2026; die Vorgaben liegen verschlüsselt auf dem Server, deshalb braucht ihre Pflege die Online-Sitzung). In „Versandwege" steht derselbe Weg zusätzlich als Umschalter <strong>[Lokal-Modus]</strong> oberhalb der Bereiche.<br>
            • Der lokale Stand liegt im Browser-Speicher der geöffneten Datei; Sicherungen bitte über „Sicherung" anlegen.
          </div>
        </div>
        <div class="button-row">
          <button type="button" class="btn" id="lmDownloadBtn"${window.__demoModus?' disabled title="In der Vorführung werden keine Programmdateien ausgeliefert."':''} onclick="window.__adminPanel.downloadAppHtml(false)">Programmdatei herunterladen (HTML)</button>
          <button type="button" class="btn secondary"${window.__demoModus?' disabled title="In der Vorführung werden keine Programmdateien ausgeliefert."':''} onclick="window.downloadAllCredentialsHTML&&window.downloadAllCredentialsHTML()">Zugangsdatenexport (HTML)</button>
        </div>${window.__demoModus?'<p style="margin:8px 0 0;font-size:12px;color:#8a6d3b">Vorführbetrieb: Die Anwendung wird hier nicht als Datei ausgeliefert – die Knöpfe sind deshalb gesperrt.</p>':''}
        <p style="margin:8px 0 0;font-size:12px;color:#7d8b97">Der Zugangsdatenexport bettet die im Browser hinterlegten KI-/Versand-/Karten-Zugänge in eine Programmdatei ein – für den eigenen Zweitrechner, nicht zur Weitergabe. Er stand früher nur im Fuß des Admin-Panels.</p>
        <p style="margin:10px 0 0;font-size:12px;color:#7d8b97">Version ${esc(typeof APP_VERSION!=='undefined'?APP_VERSION:'')} · entspricht exakt der gerade laufenden Fassung.</p>
      </div>
      <div class="review-card" style="margin-top:14px">
        <h3>Blanko-Version (für andere Büros)</h3>
        <p style="margin:6px 0 12px;color:#41586b;line-height:1.5">
          Wie oben, aber zusätzlich <strong>ohne jede Büro-Identität</strong>. Anders als Zugangs- und Falldaten
          stecken diese Angaben tatsächlich in der Programmdatei und werden hier gezielt entfernt:
        </p>
        <div class="review-field" style="grid-column:1/-1;background:#fbfcfd;border:1px solid #e3e9ef;border-radius:8px;padding:10px 12px;margin-bottom:12px">
          <div style="font-size:12.5px;color:#41586b;line-height:1.6">
            • <strong>Bürostammdaten</strong> – Name, Grad, Anschrift, Telefon, E-Mail, Bank, IBAN/BIC, Steuernummer<br>
            • <strong>Bürologo</strong> (eingebettetes Bild)<br>
            • <strong>Hinterlegte Unterschrift</strong> (eingebettetes Bild)<br>
            • dieselben Angaben in <strong>Brief-Vorlagen</strong>, Seitentitel und PDF-Autor
          </div>
        </div>
        <p style="margin:0 0 12px;font-size:12.5px;color:#41586b;line-height:1.5">
          Der Empfänger trägt seine eigenen Daten unter <em>Bürostammdaten</em> ein – sie überschreiben die
          leeren Vorgaben automatisch. Vorlagen, Module und Funktionen bleiben vollständig erhalten.
        </p>
        <div class="button-row">
          <button type="button" class="btn" id="lmBlankBtn"${window.__demoModus?' disabled title="In der Vorführung werden keine Programmdateien ausgeliefert."':''} onclick="window.__adminPanel.downloadAppHtml(true)">Blanko-Version herunterladen (HTML)</button>
        </div>
        <p style="margin:10px 0 0;font-size:12px;color:#7d8b97">Nach dem Download meldet eine Kurzmeldung, welche Angaben tatsächlich entfernt wurden.</p>
      </div>${ldSeg}`;
  }
  /* BLANKO: Bürostammdaten, Bürologo und die hinterlegte Unterschrift aus der Programmdatei entfernen.
     Anders als Zugangs-/Falldaten stecken diese Dinge WIRKLICH in der Datei (const OFFICE ~2570,
     SIGNATURE_DATA ~2569, Logo-PNG ~2448, dazu Briefvorlagen „Mit freundlichen Grüßen <Name>").
     Die Suchbegriffe kommen aus der laufenden OFFICE-Konstante SELBST – damit veraltet die Liste nicht,
     wenn sich die Bürodaten ändern. applyOfficeBranding (~41164) überschreibt OFFICE später aus dem
     Büroprofil, die Blankodatei ist also voll benutzbar: neue Bürostammdaten eintragen, fertig. */
  function blankAppHtml(txt){
    let out=txt;const entfernt=[];
    const cut=(label,re,ersatz)=>{const m=out.match(re);if(m){out=out.replace(m[0],ersatz);entfernt.push(label);return true}return false};
    cut('Bürostammdaten (Konstante)',/const OFFICE=\{[^}]*\};/,"const OFFICE={name:'',degree:'',address:'',phone:'',email:'',bank:'',iban:'',bic:'',tax:''};");
    cut('Hinterlegte Unterschrift',/const SIGNATURE_DATA='data:image\/png;base64,[A-Za-z0-9+/=]*';/,"const SIGNATURE_DATA='';");
    // Bürologo: gezielt die eine Daten-URL im Marken-Container leeren (kein globales Bild-Wegwerfen).
    const anker='id="workspaceBrandSource"><img src="';
    const i=out.indexOf(anker);
    if(i>=0){const a=i+anker.length,b=out.indexOf('"',a);if(b>a){out=out.slice(0,a)+out.slice(b);entfernt.push('Bürologo');}}
    // Freitext-Vorkommen der Büroidentität (Briefvorlagen, Titel, alt-Texte, PDF-Autor).
    const esc2=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    const werte=[];
    try{Object.keys(OFFICE||{}).forEach(k=>{const v=String(OFFICE[k]||'').trim();if(v.length>=4)werte.push(v);})}catch(_e){}
    werte.sort((a,b)=>b.length-a.length); // längste zuerst, sonst zerlegt ein Teiltreffer den längeren
    werte.forEach(v=>{const re=new RegExp(esc2(v),'g');if(re.test(out)){out=out.replace(re,'');entfernt.push('Angabe „'+v.slice(0,28)+(v.length>28?'…':'')+'"');}});
    if(out.indexOf('Betreuungsbüro Zepp')>=0){out=out.split('Betreuungsbüro Zepp').join('Betreuungsbüro');entfernt.push('Büroname im Titel/Logo-Text');}
    return {html:out,entfernt};
  }
  async function fetchAppHtml(){
    // Die Seite selbst holen (Server liefert unter „/" die App-Datei aus). Bewusst NICHT
    // document.documentElement.outerHTML: das wäre der zur LAUFZEIT veränderte DOM – inklusive
    // eingefügter Daten/Zustände. fetch liefert die unveränderte Datei von der Platte.
    const res=await fetch(location.pathname||'/',{credentials:'same-origin',cache:'no-store'});
    if(!res.ok)throw new Error('HTTP '+res.status);
    const txt=await res.text();
    if(!/<html/i.test(txt))throw new Error('Antwort ist keine HTML-Datei.');
    return txt;
  }
  function saveHtmlFile(txt,name){
    const blob=new Blob([txt],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.appendChild(a);a.click();
    setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},150);
  }
  async function downloadAppHtml(blank){
    /* Nutzerentscheid 30.08.2026: Die Vorführung liefert die Anwendung nicht als Datei aus.
       Die Knöpfe sind gesperrt; dieser Riegel fängt jeden anderen Weg ab (Konsole, Skript).
       Ehrlich bleibt: Wer die Seite im Browser hat, kann sie über „Sichern unter" ohnehin
       speichern - das hier nimmt den bequemen, eingebauten Weg. */
    if(window.__demoModus){try{toast('In der Vorführung werden keine Programmdateien ausgeliefert.')}catch(_e){}return;}
    const id=blank?'lmBlankBtn':'lmDownloadBtn';
    const label=blank?'Blanko-Version herunterladen (HTML)':'Programmdatei herunterladen (HTML)';
    const btn=document.getElementById(id);
    if(btn){btn.disabled=true;btn.textContent=blank?'Wird erstellt …':'Wird geladen …'}
    try{
      let txt=await fetchAppHtml();
      const ver=(typeof APP_VERSION!=='undefined'?APP_VERSION:'').replace(/\./g,'_');
      if(blank){
        const r=blankAppHtml(txt);
        txt=r.html;
        saveHtmlFile(txt,`Betreuungsbuero_Dokumentenassistent_v${ver}_blanko.html`);
        toast('Blanko-Version heruntergeladen – entfernt: '+(r.entfernt.length?r.entfernt.join(', '):'nichts gefunden'));
      }else{
        saveHtmlFile(txt,`Betreuungsbuero_Dokumentenassistent_v${ver}_lokal.html`);
        toast('Programmdatei heruntergeladen – enthält keine Zugangs- oder Falldaten.');
      }
    }catch(e){
      toast('Download fehlgeschlagen: '+String(e&&e.message||e));
    }finally{
      const b2=document.getElementById(id);
      if(b2){b2.disabled=false;b2.textContent=label}
    }
  }
  /* „Unterschriften": nur die Hülle – die Oberfläche selbst liefert __sigUI (signatures-store-v1),
     damit das Nutzer-Menü („Meine Zugangsdaten") EXAKT dieselbe verwendet und beide nicht mit der Zeit
     auseinanderlaufen. verwaltung:true → Admin-Sicht (alle Nutzer, Upload für andere). */
  async function renderSignaturesTab(body){
    body.innerHTML=`<div class="review-card"><h3>Unterschriften</h3><div id="sigAdminHost"><p style="color:#7d8b97">Lade …</p></div></div>`;
    await window.__sigUI.mount('sigAdminHost',{verwaltung:true});
  }
  async function renderActiveTab(){
    if(einbettungAktiv())return renderTabInto(einbettung.tab,einbettung.host,{nurOnline:true});
    const body=document.getElementById('adminTabBody');
    if(!body)return;
    return renderTabInto(activeTab,body);
  }
  /* Der frühere Rumpf von renderActiveTab, parametrisiert (tab + Ziel-Element). opts.nurOnline
     unterdrückt den Lokal|Online-Schalter - das einheitliche Einstellungsmenü ist ausdrücklich
     ein Online-Menü, die Lokal-Vorgaben bleiben im Admin-Panel. */
  async function renderTabInto(tab,body,opts){
    const activeTab=tab; // Schattenname: der Rumpf unten liest weiter activeTab
    if(body&&body!==document.getElementById('adminTabBody')){
      einbettung={tab,host:body};
      /* Die Einzeldialog-Flags gehoeren dem Modal-Betrieb. Blieben sie stehen, schickten
         die Speicherpfade (saveSmtpConfig -> openMailSettingsOnly, refreshCaldav) den
         eingebetteten Betrieb in den Einzeldialog zurueck (Review-Befund). */
      mailOnlyMode=false;caldavOnlyMode=false;
    }
    if(!body)return;
    if(activeTab==='docs'){
      /* D26b: direkt eingebettet (Nutzerwunsch) - gleicher Bauer wie der ⚙-Dialog, ohne Rahmen. */
      body.innerHTML='<div id="adminDocsHost"><div class="dok-lade">Wird geladen …</div></div>';
      const dHost=document.getElementById('adminDocsHost');
      if(window.__dok&&typeof window.__dok.einstellungen==='function')window.__dok.einstellungen(dHost);
      else dHost.innerHTML='<p>Der Datei-Explorer-Baustein ist nicht geladen.</p>';
      return}
    if(activeTab==='signatures'){await renderSignaturesTab(body);return}
    if(activeTab==='mcpremote'){
      body.innerHTML='<div id="adminMcpHost"><p>Lade …</p></div>';
      if(window.__mcpAdminRender)window.__mcpAdminRender(document.getElementById('adminMcpHost'));
      else document.getElementById('adminMcpHost').innerHTML='<p>Der MCP-Baustein ist nicht geladen.</p>';
      return}
    if(activeTab==='banking'){
      /* Renderer liegt im Banking-Block (geteilt mit dem Einstellungs-Submenue). */
      body.innerHTML='<div id="adminBankingHost"><p>Lade …</p></div>';
      const bHost=document.getElementById('adminBankingHost');
      if(window.__bankRenderSettings)window.__bankRenderSettings(bHost,{admin:true});
      else bHost.innerHTML='<p>Der Banking-Baustein ist nicht geladen.</p>';
      return}
    if(activeTab==='suggestions'){if(window.__suggestionRegistry?.renderAdmin)await window.__suggestionRegistry.renderAdmin(body);else body.innerHTML='<p>Vorschlagslisten-Modul nicht geladen.</p>';return}
    if(activeTab==='forms'){
      /* Formulareditor liegt im mode-intro-Block (Registrierung + UI aus einer Hand). */
      body.innerHTML='<div id="adminFormsHost"><p>Lade …</p></div>';
      const fHost=document.getElementById('adminFormsHost');
      if(window.__formulareditor&&typeof window.__formulareditor.render==='function')window.__formulareditor.render(fHost);
      else fHost.innerHTML='<p>Der Formulareditor-Baustein ist nicht geladen.</p>';
      return}
    /* Ueberschrift + Erklaerzeile kommen aus dem Panel-Kopf (adminShellHTML / ADMIN_TAB_SUB) -
       hier KEINE zweite Ueberschrift mehr setzen, die stand doppelt zur blauen darueber. */
    if(activeTab==='prompts'){body.innerHTML=(window.__aiPromptLibraryHTML?window.__aiPromptLibraryHTML('buero'):'<p>Bibliothek nicht geladen.</p>');return}
    if(SETTINGS_MODE_TABS.includes(activeTab)){
      if(opts&&opts.nurOnline&&!lokalVorgabenImEinbett())body.innerHTML='<div id="adminSettingsModeBody"><p>Lade …</p></div>';
      else body.innerHTML=`${settingsModeSwitchHTML()}<div id="adminSettingsModeBody"><p>Lade …</p></div>`;
      const inner=document.getElementById('adminSettingsModeBody');
      if((!(opts&&opts.nurOnline)||lokalVorgabenImEinbett())&&settingsMode==='local'){await renderLocalDefaultsTab(inner,activeTab);return}
      if(activeTab==='ai'){inner.innerHTML='<p class="set-hilfe">Die Büro-KI-Zugänge werden seit dem 30.08.2026 direkt in der KI-Direktverbindung gepflegt (Einstellungen › KI-Direktverbindung).</p>';}
      else if(activeTab==='send')await renderSendTab(inner);
      else if(activeTab==='mail')await renderMailTab(inner,opts);
      else if(activeTab==='office')await renderOfficeTab(inner);
      else if(activeTab==='maps')await renderMapSettingsTab(inner);
      else if(activeTab==='caldav'){
        /* Eingebettet im Einstellungsmenue: Nicht-Admins bekommen die persoenliche Fassung -
           die Admin-Karten (Feed-Zugaenge, Sync-Protokoll) sprechen admin-only Routen und
           waeren fuer sie 403-Sackgassen (Review-Befund). */
        const nurPers=!!(opts&&opts.nurOnline)&&!(window.__currentUser&&window.__currentUser.isAdmin);
        await renderCaldavTab(inner,nurPers?true:undefined);
      }
      return;
    }
    if(activeTab==='users')await renderUsersTab(body);
    else if(activeTab==='cases')await renderCasesTab(body);
    else if(activeTab==='dataadmin')await renderDataAdminTab(body);
    else if(activeTab==='localmode')await renderLocalModeTab(body);

    else if(activeTab==='vertretung')await renderVertretungTab(body);
    else if(activeTab==='datenschutz')await renderDatenschutzTab(body);
    else if(activeTab==='audit')await renderAuditTab(body);
    else if(activeTab==='extension')await renderExtensionTab(body,opts);
  }

  // Datenadministration im Admin-Panel (Nutzerwunsch: "im Admin-Panel natürlich mit dem restlichen
  // Aufbau"): dasselbe geteilte Markup wie das Sidebar-Modal (window.__caseAdminContentHTML aus
  // online-case-sync-script-v1 + window.__dataAdminSectionsHTML aus data-admin-script-v1), hier in
  // die Admin-Shell eingebettet. Im Lokal-Modus gibt es keine Server-Fallliste - dort erscheinen
  // ein Hinweis (Falldaten laufen lokal ueber Startseite/Sicherungsmenue) und die Datensektionen.

  /* ───────────────────────── Vertretungsplan je Person (25.08.2026) ─────────────────────────
     Zweitebene zur fallbezogenen Vertretung in der Datenadministration: hier wird EINMAL je
     Person ein Zeitraum hinterlegt ("Zepp wird vom 1.-14.9. von X vertreten"), der fuer ALLE
     Faelle dieser Person gilt. Vorrang hat immer die fallbezogene Angabe.
     WICHTIG: reine ANGABE - es werden bewusst keine Zugriffsrechte vergeben (Rechte haengen an
     der Fallfreigabe, siehe server/src/modules/cases/case-visibility.js).
     Ablage: office_json['vertretungsplan'] (Whitelist json-routes.js; Schreiben verlangt
     Admin- bzw. Buerostammdaten-Recht - identisch zu custom_forms). */
  let vertretungStand={version:1,eintraege:[]};

  /* Externe Vertretung: seit Etappe 2 (29.08.2026 abends) sind Externe regulaere
     Register-Personen (art extern) - Plan-Eintraege speichern ihre Personen-ID wie bei
     internen auch; das 'extern:'-Praefix und das Blob-Verzeichnis vom Vormittag sind
     serverseitig wegmigriert. ABWESEND sein kann weiterhin nur eine eigene Person -
     der Plan verwaltet die Abwesenheiten DIESES Bueros. */

  /* Demo: fiktiver Vorführplan (ein laufender, ein künftiger Eintrag), IDs passend zum
   RAM-Personenregister aus demoBoot. */
function vertretungDemoSeed(){
  const jetzt=Date.now(),iso=(t)=>new Date(t).toISOString().slice(0,10);
  return {version:1,eintraege:[
    {id:'vt-demo-1',person:'demo-pers-1',vertretung:'demo-pers-2',von:iso(jetzt-3*86400000),bis:iso(jetzt+11*86400000),notiz:'Urlaub'},
    {id:'vt-demo-2',person:'demo-pers-2',vertretung:'demo-pers-ext-1',von:iso(jetzt+30*86400000),bis:iso(jetzt+44*86400000),notiz:'Fortbildung'}
  ]};
}
function vertretungLeer(){return {version:1,eintraege:[]}}
  function vertretungSaeubern(roh){
    const q=(roh&&typeof roh==='object')?roh:{};
    const txt=(w,n)=>String(w==null?'':w).replace(/[<>]/g,'').trim().slice(0,n||120);
    const iso=(w)=>/^\d{4}-\d{2}-\d{2}$/.test(String(w||''))?String(w):'';
    const eintraege=(Array.isArray(q.eintraege)?q.eintraege:[]).map((e,i)=>({
      id:txt(e&&e.id,40)||('vt-'+(i+1)),
      person:txt(e&&e.person,120), vertretung:txt(e&&e.vertretung,120),
      von:iso(e&&e.von), bis:iso(e&&e.bis), notiz:txt(e&&e.notiz,300)
    })).filter(e=>e.person&&e.vertretung).slice(0,200);
    return {version:1,eintraege};
  }
  let vertretungGeladen=false;
  async function vertretungLaden(){
    /* Demo: der Plan lebt im RAM - Neuladen stellt den Seed wieder her. */
    if(window.__demoModus){window.__vertretungDemoStand=window.__vertretungDemoStand||vertretungDemoSeed();return vertretungSaeubern(window.__vertretungDemoStand);}
    if(window.__appMode!=='online'||!/^https?:$/.test(location.protocol))return vertretungLeer();
    try{
      const r=await fetch('/api/office-json/vertretungsplan',{credentials:'same-origin'});
      if(!r.ok)return vertretungLeer();
      const j=await r.json();
      vertretungGeladen=true;
      return vertretungSaeubern(j&&j.data);
    }catch(_e){return vertretungLeer()}
  }
  async function vertretungSpeichern(stand){
    if(window.__demoModus){vertretungStand=vertretungSaeubern(stand);window.__vertretungDemoStand=vertretungStand;return vertretungStand;}
    const rein=vertretungSaeubern(stand);
    const r=await fetch('/api/office-json/vertretungsplan',{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rein})});
    if(!r.ok){
      const f=await r.json().catch(()=>({}));
      throw new Error(f.error||('Speichern fehlgeschlagen (HTTP '+r.status+').'));
    }
    vertretungStand=rein; return rein;
  }
  /* Heute wirksame Vertretungen als {personSchluessel:{vertretung,zeitraum}} - wird auch von der
     Datenadministration gelesen (Spaltenhinweis "laut Plan"). */
  /* Ortszeit, nicht UTC: sonst gilt ein Zeitraum abends bereits/noch einen Tag falsch. */
  function vertretungHeute(){const d=new Date(),z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate());}
  window.__vertretungsplanAktiv=async function(){
    const stand=vertretungStand.eintraege.length?vertretungStand:await vertretungLaden();
    const heute=vertretungHeute();
    const aus={};
    stand.eintraege.forEach(e=>{
      if(e.von&&heute<e.von)return;
      if(e.bis&&heute>e.bis)return;
      const de=(x)=>x?x.slice(8,10)+'.'+x.slice(5,7)+'.'+x.slice(0,4):'';
      aus[e.person]={vertretung:e.vertretung,
        zeitraum:[e.von?'ab '+de(e.von):'',e.bis?'bis '+de(e.bis):''].filter(Boolean).join(' ')||'unbefristet'};
    });
    return aus;
  };

  /* Neue externe Person aus einer Vertretungs-Auswahl heraus anlegen - als Register-Person.
     Von Plan-Formular UND Fallzellen genutzt; wer sie loeschen oder umbenennen will, tut das
     im Bereich "Personen" (Externe sind dort loeschbar). */
  window.__personExternAnlegen=async function(name){
    name=String(name||'').trim();
    if(!name)return null;
    /* Demo: externe Person nur ins RAM-Register. */
    if(window.__demoModus){
      const pd={id:'demo-pers-ext-'+Date.now(),lastName:name,name:name,art:'extern',aktiv:true};
      try{(window.bueroLocal.persons=window.bueroLocal.persons||[]).push(pd);if(typeof saveBueroLocal==='function')saveBueroLocal();}catch(_e){}
      return {id:pd.id,name:name};
    }
    try{
      const r=await fetch('/api/persons',{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({lastName:name,art:'extern'})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){toast(d.error||'Externe Person konnte nicht angelegt werden.');return null;}
      return {id:d.person.id,name:d.person.name||name};
    }catch(_e){toast('Server nicht erreichbar.');return null;}
  };

  async function renderVertretungTab(body){
    body.innerHTML='<p>Lade …</p>';
    if((window.__appMode!=='online'&&!window.__demoModus)||!/^https?:$/.test(location.protocol)){
      body.innerHTML='<div class="doc-info-note">Der Vertretungsplan wird büroweit auf dem Server geführt und ist nur im Online-Betrieb verfügbar.</div>';
      return;
    }
    vertretungStand=await vertretungLaden();
    let personen=[];
    try{personen=(window.__qmGatherPersons&&await window.__qmGatherPersons())||[];}catch(_e){}
    const darfSchreiben=!!(window.__currentUser&&(window.__currentUser.isAdmin||window.__currentUser.canManageOfficeProfile))||!!window.__demoModus;
    /* nameVon kennt ALLE Personen (auch deaktivierte) - alte Eintraege muessen lesbar bleiben. */
    const nameVon=(schluessel)=>{
      const p=personen.find(x=>x.key===schluessel);
      if(!p)return schluessel;
      return p.name+(p.art==='extern'?' (extern)':(p.maKennung?' ('+p.maKennung+')':''));
    };
    /* In die AUSWAHL nur aktive Personen; Externe als eigene Gruppe (nur bei "Vertreten durch"). */
    const intern=personen.filter(p=>p.aktiv!==false&&p.art!=='extern');
    const externe=personen.filter(p=>p.aktiv!==false&&p.art==='extern');
    const externGruppe=()=>externe.length
      ?('<optgroup label="Externe Personen">'+externe.map(p=>'<option value="'+escAttr(p.key)+'">'+esc(p.name)+' (extern)</option>').join('')+'</optgroup>')
      :'';
    const auswahl=(name,wert,leer,mitExtern)=>'<select data-vtfeld="'+name+'"'+(darfSchreiben?'':' disabled')
      +(mitExtern?' onchange="window.__vertretungExternUmschalten&&window.__vertretungExternUmschalten(this)"':'')+'>'
      +'<option value="">'+esc(leer)+'</option>'
      +intern.map(p=>'<option value="'+escAttr(p.key)+'"'+(p.key===wert?' selected':'')+'>'
        +esc(p.name+(p.maKennung?' ('+p.maKennung+')':''))+'</option>').join('')
      +(mitExtern?externGruppe()+'<option value="__extern__">Externe Person …</option>':'')
      +'</select>';
    const heute=vertretungHeute();
    const de=(x)=>x?x.slice(8,10)+'.'+x.slice(5,7)+'.'+x.slice(0,4):'—';
    const laeuft=(e)=>(!e.von||heute>=e.von)&&(!e.bis||heute<=e.bis);
    const zeilen=vertretungStand.eintraege.map((e,i)=>
      '<tr'+(laeuft(e)?' style="background:#f2f9f4"':'')+'>'
      +'<td>'+esc(nameVon(e.person))+'</td>'
      +'<td>'+esc(nameVon(e.vertretung))+'</td>'
      +'<td style="white-space:nowrap">'+de(e.von)+' – '+de(e.bis)+'</td>'
      +'<td>'+(laeuft(e)?'<span class="cf-tag eigen">läuft</span>':'<span class="cf-tag mit">ruht</span>')+'</td>'
      +'<td>'+esc(e.notiz||'')+'</td>'
      +'<td style="text-align:right">'+(darfSchreiben?'<button type="button" class="btn mini danger" onclick="window.__vertretungWeg('+i+')">Entfernen</button>':'')+'</td></tr>').join('')
      ||'<tr><td colspan="6" style="text-align:center;color:#8a97a1;padding:18px">Noch kein Vertretungszeitraum hinterlegt.</td></tr>';
    /* Vertretung je Fall (Nutzerentscheidung 29.08.2026 "Seite ergänzen, Spalte bleibt"): die
       Seite ist damit die EINE vollstaendige Anlaufstelle - Zeitraeume UND die dauerhaften
       Fall-Angaben. Die Tabelle nutzt WOERTLICH dieselben Auswahlfelder wie die Spalte in der
       Datenadministration (select.da-rb/.da-vt samt data-Attributen): __caseAdminFillBetreuer
       fuellt sie, __caseSetBetreuer/__caseSetVertretung speichern, der "laut Plan"-Hinweis und
       die Externe-Person-Wahl kommen von selbst mit. Der rechtliche Betreuer steht daneben,
       weil der Abwesenheitsplan ueber ihn greift. */
    let vtFaelle=[];
    try{vtFaelle=((window.__onlineCaseSync&&window.__onlineCaseSync.list)?(await window.__onlineCaseSync.list())||[]:[]).filter(c=>!c.archived);}catch(_e){}
    const darfFall=!!(window.__currentUser&&(window.__currentUser.isAdmin||window.__currentUser.allowCaseManagement))||!!window.__demoModus;
    const fallZeilen=vtFaelle.map(c=>'<tr>'
      +'<td>'+esc(c.label||'(ohne Bezeichnung)')+'</td>'
      +'<td>'+esc(c.fileNumber||'—')+'</td>'
      +'<td><select class="da-rb" data-rb-case="'+escAttr(c.id)+'"'+(darfFall?'':' disabled')+' onchange="window.__caseSetBetreuer&&window.__caseSetBetreuer(\''+escAttr(c.id)+'\',this.value)" style="max-width:230px;min-width:150px;font-size:11.5px;padding:3px 5px"><option value="">— lädt …</option></select></td>'
      +'<td><select class="da-vt" data-vt-case="'+escAttr(c.id)+'"'+(darfFall?'':' disabled')+' onchange="window.__caseSetVertretung&&window.__caseSetVertretung(\''+escAttr(c.id)+'\',this.value,this)" style="max-width:230px;min-width:150px;font-size:11.5px;padding:3px 5px"><option value="">— lädt …</option></select></td>'
      +'</tr>').join('')
      ||'<tr><td colspan="4" style="text-align:center;color:#8a97a1;padding:18px">Noch keine Fälle angelegt.</td></tr>';
    /* Eingebettet traegt die SEITE Titel und Hauptsatz (Nutzerfund 29.08.: "Die doppelte
       Ueberschrift ist nicht notwendig") - hier stehen nur noch die zwei Abschnittstitel.
       Allein im alten Panel-Rahmen (nicht eingebettet) ersetzt eine Kopfzeile die Seite. */
    const eingebettet=!!(body.closest&&body.closest('.set-einbett'));
    const abschnitt=(titel,hinweis,erster)=>'<h3 style="margin:'+(erster?'0':'22px')+' 0 3px;color:var(--blue);font-size:15px">'+titel+'</h3>'
      +'<div class="cf-hinweis" style="margin:0 0 8px">'+hinweis+'</div>';
    body.innerHTML=(eingebettet?'':'<div class="cf-kopfzeile"><div><h3 style="margin:0;color:var(--blue);font-size:16px">Vertretung</h3>'
      +'<div class="cf-hinweis" style="margin-top:3px">Wer vertritt wen — nach Zeitraum bei Abwesenheit und dauerhaft je Fall.</div></div></div>')
      +abschnitt('Bei Abwesenheit','Gilt im Zeitraum für alle Fälle der abwesenden Person. Eine je Fall eingetragene Vertretung hat Vorrang. Reine Angabe: Zugriffsrechte werden dadurch nicht vergeben.',eingebettet)
      +(darfSchreiben?('<div class="cf-filterzeile" style="align-items:flex-end;gap:10px">'
        +'<div><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Abwesend</label>'+auswahl('person','','— Person wählen —')+'</div>'
        +'<div><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Vertreten durch</label>'+auswahl('vertretung','','— Vertretung wählen —',true)+'</div>'
        /* Eigenes Reihen-Feld statt zweiter Zeile UNTER dem Auswahlfeld: die Filterzeile ist
           eine flex-Reihe mit Grundlinie unten - ein Kind mit zwei Zeilen drueckte alle
           Nachbarfelder versetzt untereinander (am Pruefstand gesehen). */
        +'<div data-vtfeld-extern-wrap style="display:none;flex:1;min-width:180px"><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Name (extern)</label>'
        +'<input type="text" data-vtfeld="externname" placeholder="z. B. RA Dr. Hofmann, Mainz" aria-label="Name der externen Vertretung" style="width:100%;box-sizing:border-box"></div>'
        +'<div><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Von</label><input type="date" data-vtfeld="von"></div>'
        +'<div><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Bis</label><input type="date" data-vtfeld="bis"></div>'
        +'<div style="flex:1;min-width:140px"><label style="display:block;font-size:11px;font-weight:700;color:#35434e;margin-bottom:3px">Notiz</label><input type="text" data-vtfeld="notiz" placeholder="optional"></div>'
        +'<button type="button" class="btn" onclick="window.__vertretungNeu()">Eintragen</button></div>')
        :'<div class="doc-info-note" style="font-size:12px">Zum Ändern des Vertretungsplans wird das Recht „Bürostammdaten verwalten" benötigt.</div>')
      +'<div style="overflow:auto;max-height:40vh"><table class="cf-liste"><thead><tr>'
      +'<th>Abwesend</th><th>Vertreten durch</th><th>Zeitraum</th><th>Status</th><th>Notiz</th><th style="width:1%"></th>'
      +'</tr></thead><tbody>'+zeilen+'</tbody></table></div>'
      +abschnitt('Je Fall','Dauerhafte Vertretung einzelner Fälle — dieselbe Angabe wie die Spalte „Vertretung“ in der Datenadministration, an beiden Stellen änderbar. Externe Personen entstehen über „Externe Person …“ und werden '+(window.__demoModus?'nur für diese Vorführung angelegt':'im Bereich Personen verwaltet')+'.',false)
      +'<div style="overflow:auto;max-height:40vh"><table class="cf-liste"><thead><tr>'
      +'<th>Fall</th><th>Aktenzeichen</th><th>Rechtl. Betreuer</th><th>Vertretung</th>'
      +'</tr></thead><tbody>'+fallZeilen+'</tbody></table></div>'
      ;
    /* Die Auswahlfelder starten bei "— lädt …" - derselbe Fueller wie in der Datenadministration. */
    try{if(window.__caseAdminFillBetreuer)window.__caseAdminFillBetreuer();}catch(_e){}
  }

  /* Das Namensfeld erscheint erst mit der Wahl „Externe Person …" - vorher waere es ein
     totes Pflichtfeld-Fragezeichen in der Zeile. */
  window.__vertretungExternUmschalten=function(sel){
    const huelle=document.querySelector('[data-vtfeld-extern-wrap]');
    const f=document.querySelector('[data-vtfeld="externname"]');
    if(!huelle||!f)return;
    const an=sel.value==='__extern__';
    huelle.style.display=an?'':'none';
    if(an)f.focus();
  };
  /* Bugjagd 30.08.2026: EIN In-flight-Riegel fuer beide Plan-Schreibwege. Ohne ihn erzeugte
     ein Doppelklick auf "Eintragen" zwei externe Dubletten-Personen plus ein PUT-Wettrennen,
     und zwei schnelle Loeschungen stellten den zuerst geloeschten Eintrag wieder her (beide
     PUTs gingen vom selben alten Stand aus). Der zweite Klick wartet jetzt schlicht auf das
     Re-Render nach dem ersten. */
  let vtLauf=false;
  window.__vertretungNeu=async function(){
    if(vtLauf)return; vtLauf=true;
    try{ await vertretungNeuInnen(); } finally { vtLauf=false; }
  };
  async function vertretungNeuInnen(){
    const feld=(n)=>document.querySelector('[data-vtfeld="'+n+'"]');
    const person=feld('person')&&feld('person').value;
    let vertretung=feld('vertretung')&&feld('vertretung').value;
    if(vertretung==='__extern__'){
      const name=((feld('externname')&&feld('externname').value)||'').trim();
      if(!name){toast('Bitte den Namen der externen Person angeben.');return}
      /* Etappe 2: die Externe entsteht als Register-Person, der Plan speichert ihre ID. */
      const neuePerson=await window.__personExternAnlegen(name);
      if(!neuePerson)return;
      vertretung=neuePerson.id;
    }
    if(!person||!vertretung){toast('Bitte abwesende Person und Vertretung wählen.');return}
    if(person===vertretung){toast('Eine Person kann sich nicht selbst vertreten.');return}
    const von=(feld('von')&&feld('von').value)||'', bis=(feld('bis')&&feld('bis').value)||'';
    if(von&&bis&&bis<von){toast('Das Ende darf nicht vor dem Beginn liegen.');return}
    const naechster={version:1,eintraege:vertretungStand.eintraege.concat([{
      id:'vt-'+Date.now(),person,vertretung,von,bis,notiz:(feld('notiz')&&feld('notiz').value)||''}])};
    try{await vertretungSpeichern(naechster);toast('Vertretung eingetragen.');
      const body=tabWirt(); if(body)await renderVertretungTab(body);
    }catch(fehler){toast(fehler.message||'Speichern fehlgeschlagen.')}
  }
  window.__vertretungWeg=async function(i){
    if(vtLauf)return; vtLauf=true;
    try{
      const naechster={version:1,eintraege:vertretungStand.eintraege.filter((_e,k)=>k!==i)};
      try{await vertretungSpeichern(naechster);toast('Eintrag entfernt.');
        const body=tabWirt(); if(body)await renderVertretungTab(body);
      }catch(fehler){toast(fehler.message||'Speichern fehlgeschlagen.')}
    } finally { vtLauf=false; }
  };

  /* ═══════════════ Datenschutz-Dokumentation (Art. 30/32/15/33 DSGVO) – 25.08.2026 ═══════════════
     Vier Pflichtbausteine an EINER Stelle: Verzeichnis der Verarbeitungstaetigkeiten (Art. 30),
     technische und organisatorische Massnahmen (Art. 32), Auskunftsersuchen (Art. 15) und
     Datenschutzverletzungen (Art. 33/34).

     ABLAGE: office_json['datenschutz'] im Online-Betrieb, window.bueroLocal.datenschutz im
     Lokalbetrieb. Beide Wege sind noetig, weil auch ein Buero ohne Server der Pflicht aus
     Art. 30 unterliegt - das Verzeichnis haengt am Verantwortlichen, nicht an der Betriebsart.

     RECHTE - und warum sie von den uebrigen Buerodaten abweichen:
       Schreiben: isAdmin || canManageOfficeProfile. Dieselbe Schranke wie beim Vertretungsplan:
         das Verzeichnis ist eine Buero-Aussage nach aussen, keine Fallbearbeitung.
       Lesen:  isAdmin || canManageOfficeProfile || canViewAuditLog - bewusst NICHT das
         Fall-Sichtrecht. Die Bereiche Auskunftsersuchen und Datenpannen nennen Namen
         betroffener Personen und beschreiben Vorfaelle; das ist Governance-Material und kein
         Fallwissen. Wer Faelle sehen darf, hat deshalb hier nichts zu suchen; wer das Audit-Log
         einsehen darf (die typische Rolle der/des Datenschutzbeauftragten), sehr wohl.
       Die Gegenstuecke stehen serverseitig in server/src/modules/office/json-routes.js
       (LESE_SCHRANKEN / SCHREIB_SCHRANKEN) - die Pruefung hier ist nur die Anzeige-Seite. */

  const DS_SCHLUESSEL='datenschutz';
  let dsStand=null;                 /* zuletzt geladener/gespeicherter Datensatz */
  /* Erst wenn der Bestand NACHWEISLICH geladen wurde, darf ueberhaupt geschrieben werden.
     Ohne diese Sperre genuegte ein einziges fehlgeschlagenes Laden, um die gesamte
     DSGVO-Dokumentation zu vernichten: der Reiter haette den leeren Rueckfall fuer ein leeres
     Buero gehalten und ihn beim ersten Tastendruck ueber Verzeichnis, TOM, Auskunftsersuchen
     und Datenpannen geschrieben (Befund 25.08.2026). */
  let dsGeladen=false;
  let dsUnter='vvt';                /* 'kopf' | 'vvt' | 'tom' | 'auskuenfte' | 'pannen' */
  let dsOffen={};                   /* aufgeklappte Eintraege je id - ueberlebt das Neuzeichnen */
  let dsZeigeEntfernte=false;       /* Papierkorb der Vorlagenzeilen eingeblendet? */
  let dsProfilVorschlag={name:'',anschrift:''};   /* Vorbelegung aus den Buerostammdaten */

  /* Fachlicher Startbestand des Verzeichnisses von Verarbeitungstaetigkeiten (Art. 30 DSGVO)
     fuer ein Berufsbetreuungsbuero. Vom Assistenten am 25.08.2026 verfasst, VOM BUERO ZU PRUEFEN.

     Grundsatz fuer diesen Entwurf: Es wird nur beschrieben, was dieses Programm tatsaechlich
     verarbeitet. Jede Zeile ist aenderbar und loeschbar; nichts davon ist eine Rechtsberatung.
     Die Kennungen (id) sind stabil, damit spaetere Fassungen des Programms einen Eintrag
     wiedererkennen, ohne die Aenderungen des Buueros zu ueberschreiben. */
  const VVT_VORLAGE=[
    {
      id:'vvt_betreuungsfuehrung',
      name:'Führung rechtlicher Betreuungen',
      zweck:'Wahrnehmung der vom Betreuungsgericht übertragenen Aufgabenkreise: Vertretung der betreuten Person, '
        +'Ermittlung von Wünschen und Bedarfen, Falldokumentation sowie Berichts- und Auskunftspflichten '
        +'gegenüber dem Betreuungsgericht.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. c DSGVO i. V. m. §§ 1814 ff., 1821, 1863, 1864 BGB (rechtliche Verpflichtung). '
        +'Für Gesundheitsdaten zusätzlich Art. 9 Abs. 2 lit. b und lit. f DSGVO.',
      betroffene:'Betreute Personen; Angehörige und Bezugspersonen; Ansprechpartner in Einrichtungen und Behörden.',
      daten:'Stammdaten, Kontaktdaten, Angaben zu Wohnform und Betreuungsverhältnis, Gesundheits- und Pflegeangaben, '
        +'Fähigkeitsprofil, Wünsche und Bedarfe, Dokumentation der Betreuungstätigkeit, Genehmigungsvorgänge.',
      empfaenger:'Betreuungsgericht; Betreuungsbehörde; Einrichtungen und Pflegedienste; Ärztinnen und Ärzte; '
        +'Sozialleistungsträger – jeweils nur im Rahmen der übertragenen Aufgabenkreise.',
      drittland:'nein',
      frist:'10 Jahre ab Ende der Betreuung (entspricht dem Aufbewahrungstermin im Fallabschluss dieses Programms). '
        +'Herausgabe an die betreute Person bzw. die Erben geht der Aufbewahrung vor.',
      tom:'Rechtematrix je Nutzer und Fallfreigabe; Verarbeitungs-Log über alle ändernden Zugriffe; verschlüsselte Sicherung.',
      vomProgramm:true,
    },
    {
      id:'vvt_vermoegenssorge',
      name:'Vermögenssorge und Rechnungslegung',
      zweck:'Verwaltung des Vermögens der betreuten Person, Zahlungsverkehr, Erstellung des Vermögensverzeichnisses '
        +'und der jährlichen Rechnungslegung gegenüber dem Betreuungsgericht.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. c DSGVO i. V. m. §§ 1835, 1839, 1841, 1865 BGB.',
      betroffene:'Betreute Personen; Zahlungsempfänger und Vertragspartner der betreuten Person.',
      daten:'Konto- und Depotdaten, Kontoumsätze, Verträge, Forderungen und Verbindlichkeiten, Einkommensnachweise, '
        +'Belege und Quittungen.',
      empfaenger:'Betreuungsgericht; Kreditinstitute; Gläubiger und Vertragspartner; Sozialleistungsträger.',
      drittland:'nein',
      frist:'10 Jahre ab Ende der Betreuung; steuerlich relevante Belege 10 Jahre nach § 147 AO.',
      tom:'Getrenntes Recht für Bankdaten und ein eigenes, ausdrücklich zu vergebendes Recht für Zahlungsaufträge.',
      vomProgramm:true,
    },
    {
      id:'vvt_verguetung',
      name:'Vergütungsabrechnung und Aufwendungsersatz',
      zweck:'Geltendmachung der Betreuervergütung und des Aufwendungsersatzes, Erstellung der Vergütungsanträge, '
        +'Führung der Ausgangsrechnungen und Überwachung des Zahlungseingangs.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. c DSGVO i. V. m. VBVG und § 1877 BGB; steuerliche Aufbewahrung nach § 147 AO.',
      betroffene:'Betreute Personen; bei mittellosen Betreuungen zusätzlich die Staatskasse als Kostenschuldnerin.',
      daten:'Betreuungsbeginn und -dauer, Vergütungsstufe, Vermögensstatus, Wohnform, Abrechnungszeiträume, '
        +'Rechnungs- und Zahlungsdaten.',
      empfaenger:'Landesjustizkasse bzw. Staatskasse; Betreuungsgericht; Steuerberatung; Finanzamt.',
      drittland:'nein',
      frist:'10 Jahre nach § 147 AO ab Ende des Kalenderjahres der Rechnungsstellung.',
      tom:'Rechnungsstatus und Zahlungsabgleich getrennt vom Fallrecht; Vergütungsauswertung hinter eigenem Recht.',
      vomProgramm:true,
    },
    {
      id:'vvt_post',
      name:'Posteingang, Schriftverkehr und Fristenwahrung',
      zweck:'Erfassung, Zuordnung und fristgerechte Bearbeitung eingehender Post sowie Erstellung und Versand '
        +'ausgehender Schreiben, einschließlich der Überwachung von Rechtsbehelfsfristen.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. c DSGVO i. V. m. den Pflichten aus §§ 1814 ff. BGB; '
        +'Art. 6 Abs. 1 lit. f DSGVO für die Organisation des Bürobetriebs.',
      betroffene:'Betreute Personen; Absender und Empfänger des Schriftverkehrs.',
      daten:'Inhalt der Schreiben und Bescheide, Fristen und Wiedervorlagen, Versandnachweise.',
      empfaenger:'Behörden, Gerichte, Sozialleistungsträger, Vertragspartner – je nach Vorgang. '
        +'Versandwege: Brief, E-Mail, Fax und besonderes elektronisches Bürgerpostfach (eBO).',
      drittland:'nein',
      frist:'Mit der Betreuungsakte: 10 Jahre ab Ende der Betreuung.',
      tom:'Versandprotokoll je Kanal im Verarbeitungs-Log; Kennwortschutz für versandte PDF-Dateien.',
      vomProgramm:true,
    },
    {
      id:'vvt_personal',
      name:'Personalverwaltung',
      zweck:'Begründung, Durchführung und Beendigung von Beschäftigungsverhältnissen, Nachweis der Sachkunde '
        +'nach dem BtOG, Fortbildungsplanung und Vertretungsorganisation.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. b DSGVO und § 26 Abs. 1 BDSG; für Entgeltabrechnung zusätzlich '
        +'Art. 6 Abs. 1 lit. c DSGVO i. V. m. steuer- und sozialversicherungsrechtlichen Pflichten.',
      betroffene:'Beschäftigte; Bewerberinnen und Bewerber.',
      daten:'Stammdaten, Qualifikation und Einstufung, Stundenumfang, Fortbildungen, Sonderaufgaben, Entgeltdaten.',
      empfaenger:'Sozialversicherungsträger; Finanzamt; Steuerberatung; Kreditinstitut; Registrierungsbehörde nach BtOG.',
      drittland:'nein',
      frist:'Entgeltunterlagen 10 Jahre (§ 147 AO); übrige Personalunterlagen bis zu 3 Jahre nach Ende des '
        +'Beschäftigungsverhältnisses; Bewerbungsunterlagen 6 Monate nach Abschluss des Verfahrens.',
      tom:'Gehaltsdaten hinter eigenem Finanzrecht; Qualifikationsübersicht hinter eigenem Recht.',
      vomProgramm:true,
    },
    {
      id:'vvt_it',
      name:'IT-Betrieb, Protokollierung und Datensicherung',
      zweck:'Betrieb der Fachanwendung, Sicherstellung von Vertraulichkeit, Integrität und Verfügbarkeit, '
        +'Nachvollziehbarkeit von Zugriffen und Änderungen sowie Wiederherstellbarkeit nach Störungen.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. c DSGVO i. V. m. Art. 32 DSGVO; Art. 6 Abs. 1 lit. f DSGVO '
        +'(berechtigtes Interesse an einem sicheren Betrieb).',
      betroffene:'Alle in den übrigen Verarbeitungstätigkeiten genannten Personengruppen; Beschäftigte als Nutzende.',
      daten:'Anmelde- und Zugriffsprotokolle, Änderungs- und Weitergabeprotokolle, Sicherungskopien.',
      empfaenger:'Keine Weitergabe. Bei Fernwartung oder Hosting: der jeweilige Auftragsverarbeiter '
        +'(Vertrag nach Art. 28 DSGVO erforderlich).',
      drittland:'nein',
      frist:'Protokolldaten 12 Monate; Sicherungskopien nach dem Sicherungskonzept des Büros.',
      tom:'Verarbeitungs-Log über alle ändernden Zugriffe; verschlüsselte Sicherungen mit geprüfter Wiederherstellung.',
      vomProgramm:true,
    },
    {
      id:'vvt_ki',
      name:'KI-gestützte Textvorschläge und Dokumentauswertung',
      zweck:'Unterstützung bei Formulierungen, Zusammenfassungen und der Auswertung eingehender Dokumente. '
        +'Die Entscheidung trifft stets die betreuende Person; es findet keine automatisierte Entscheidung '
        +'im Sinne des Art. 22 DSGVO statt.',
      rechtsgrundlage:'Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an wirtschaftlicher Aufgabenerfüllung). '
        +'Der Einsatz setzt einen Vertrag zur Auftragsverarbeitung nach Art. 28 DSGVO mit dem Anbieter voraus.',
      betroffene:'Betreute Personen und weitere in den übermittelten Texten genannte Personen.',
      daten:'Die jeweils übergebenen Textausschnitte und Dokumentinhalte – abhängig vom Vorgang können darunter '
        +'Gesundheitsdaten und Vermögensangaben sein.',
      empfaenger:'Der eingesetzte KI-Anbieter als Auftragsverarbeiter.',
      drittland:'PRÜFEN: Sitzt der Anbieter außerhalb der EU/des EWR, ist eine Übermittlung in ein Drittland '
        +'nur auf Grundlage eines Angemessenheitsbeschlusses oder von Standardvertragsklauseln zulässig '
        +'(Art. 44 ff. DSGVO). Diese Zeile bitte anhand des tatsächlich eingesetzten Anbieters ausfüllen.',
      frist:'Beim Anbieter nach dessen vertraglicher Zusage; im Büro nur das Ergebnis als Teil der Akte.',
      tom:'KI-Nutzung hinter eigenem Recht; Auswahl der übergebenen Inhalte durch die Nutzenden.',
      vomProgramm:true,
      warnung:true,
    },
  ];

  /* Technische und organisatorische Maßnahmen (Art. 32 DSGVO). Bewusst zweigeteilt:
     Was DIESES PROGRAMM bereitstellt, ist vorbeschrieben und mit "vom Programm" gekennzeichnet.
     Was nur das Büro selbst beantworten kann (Räume, Verträge, Verfahren), startet LEER -
     eine vorausgefüllte Behauptung über fremde Räume wäre schlimmer als eine offene Zeile. */
  const TOM_VORLAGE=[
    { id:'tom_zutritt', gruppe:'Vertraulichkeit', name:'Zutrittskontrolle',
      frage:'Wie ist der Zutritt zu Büroräumen, Aktenschränken und Serverstandort geregelt?',
      beschreibung:'', vomProgramm:false },
    { id:'tom_zugang', gruppe:'Vertraulichkeit', name:'Zugangskontrolle',
      frage:'Wie wird verhindert, dass Unbefugte die Systeme nutzen?',
      beschreibung:'Anmeldung je Person mit eigenem Konto; getrennte Rechte für Lokal- und Online-Betrieb; '
        +'Passwortwechsel und Kontosperrung über das Admin-Panel.', vomProgramm:true },
    { id:'tom_zugriff', gruppe:'Vertraulichkeit', name:'Zugriffskontrolle',
      frage:'Wer darf auf welche Daten zugreifen?',
      beschreibung:'Rechtematrix mit getrennten Rechten für Fälle, Dokumente, Finanzen, Bankdaten, Zahlungen, '
        +'Qualifikationen, Audit-Log und Controlling; Fallfreigaben je Nutzer (lesen/schreiben); '
        +'Fälle ohne Zuordnung sind für alle Fallberechtigten sichtbar.', vomProgramm:true },
    { id:'tom_trennung', gruppe:'Vertraulichkeit', name:'Trennungskontrolle',
      frage:'Wie werden Daten unterschiedlicher Zwecke getrennt verarbeitet?',
      beschreibung:'Falldaten, Bürofinanzen und Personaldaten liegen in getrennten Beständen mit je eigenen Rechten.',
      vomProgramm:true },
    { id:'tom_pseudo', gruppe:'Vertraulichkeit', name:'Pseudonymisierung und Verschlüsselung',
      frage:'Wo werden Daten verschlüsselt oder pseudonymisiert?',
      beschreibung:'Kennwortschutz für versandte PDF-Dateien; verschlüsselte Datensicherungen. '
        +'Transportverschlüsselung des Serverbetriebs bitte ergänzen (HTTPS/Zertifikat).', vomProgramm:true },
    { id:'tom_weitergabe', gruppe:'Integrität', name:'Weitergabekontrolle',
      frage:'Wie ist die Weitergabe von Daten abgesichert und nachvollziehbar?',
      beschreibung:'Jede Weitergabe über Mail, Fax, eBO oder Export wird im Verarbeitungs-Log mit Kanal '
        +'und Empfänger festgehalten.', vomProgramm:true },
    { id:'tom_eingabe', gruppe:'Integrität', name:'Eingabekontrolle',
      frage:'Lässt sich nachvollziehen, wer wann was eingegeben oder geändert hat?',
      beschreibung:'Das Verarbeitungs-Log erfasst alle ändernden Zugriffe mit Person, Zeitpunkt, Fall, '
        +'Kategorie und Zweck; Anmeldungen und Rechteänderungen werden mitprotokolliert.', vomProgramm:true },
    { id:'tom_auftrag', gruppe:'Verfügbarkeit', name:'Auftragskontrolle',
      frage:'Welche Auftragsverarbeiter gibt es, und liegen Verträge nach Art. 28 DSGVO vor?',
      beschreibung:'', vomProgramm:false },
    { id:'tom_verfuegbar', gruppe:'Verfügbarkeit', name:'Verfügbarkeits- und Wiederherstellbarkeitskontrolle',
      frage:'Wie wird gesichert, und wann wurde die Wiederherstellung zuletzt geprüft?',
      beschreibung:'Automatische Datensicherung mit Prüfsumme und Wiederherstellungsprüfung; '
        +'Datum der letzten erfolgreichen Rücksicherung bitte eintragen.', vomProgramm:true },
    { id:'tom_belastbar', gruppe:'Verfügbarkeit', name:'Belastbarkeit der Systeme',
      frage:'Wie arbeitet das Büro weiter, wenn Server oder Internet ausfallen?',
      beschreibung:'Lokalbetrieb und Außendienstmodus erlauben das Weiterarbeiten ohne Serververbindung; '
        +'die Daten werden anschließend zurückgeführt.', vomProgramm:true },
    { id:'tom_ueberpruefung', gruppe:'Verfahren', name:'Regelmäßige Überprüfung',
      frage:'In welchem Turnus werden die Maßnahmen überprüft, und wer ist zuständig?',
      beschreibung:'', vomProgramm:false },
    { id:'tom_schulung', gruppe:'Verfahren', name:'Verpflichtung und Schulung der Beschäftigten',
      frage:'Sind alle Beschäftigten auf die Vertraulichkeit verpflichtet und geschult?',
      beschreibung:'', vomProgramm:false },
  ];

  /* Register der Programmvorlagen (29.08.2026). Vorher entschied `vomProgramm` darueber, ob ein
     geloeschter Punkt in den Papierkorb wandert - aber diese Flagge sagt etwas anderes: dass der
     BESCHREIBUNGSTEXT vom Programm stammt. Bei den vier TOM-Punkten, die bewusst leer starten
     (Zutritt, Auftrag, Ueberpruefung, Schulung), ist sie deshalb false, obwohl Name und
     Leitfrage sehr wohl vorgegeben sind - sie wurden endgueltig geloescht und liessen sich nicht
     wieder anlegen (Nutzerfund). Massgeblich ist jetzt die HERKUNFT DER KENNUNG. */
  const DS_VORLAGEN={vvt:VVT_VORLAGE,tom:TOM_VORLAGE};
  function dsVorlagePunkt(bereich,id){return (DS_VORLAGEN[bereich]||[]).find(v=>v.id===id)||null}
  function dsIstVorlage(bereich,id){return !!dsVorlagePunkt(bereich,id)}
  const DS_TOM_GRUPPEN=['Vertraulichkeit','Integrität','Verfügbarkeit','Verfahren'];
  const DS_TOM_STATUS=[['','— noch nicht bewertet —'],['umgesetzt','umgesetzt'],['teilweise','teilweise umgesetzt'],
    ['nicht','nicht umgesetzt'],['na','nicht anwendbar']];
  /* Fristverlängerung nach Art. 12 Abs. 3 Satz 2 DSGVO: „um weitere zwei Monate", wenn dies
     unter Beruecksichtigung der Komplexitaet und der Anzahl von Antraegen erforderlich ist.
     Ein Monat steht als Zwischenschritt zur Wahl, weil die Vorschrift eine Obergrenze setzt und
     nicht zur vollen Ausschoepfung zwingt. */
  const DS_VERLAENGERUNG=[['','keine Verlängerung'],['1','um 1 Monat'],['2','um 2 Monate']];
  const DS_ARTEN=['Auskunft','Berichtigung','Löschung','Einschränkung','Datenübertragbarkeit','Widerspruch'];
  const DS_KANAELE=['Brief','E-Mail','Telefon','persönlich','Fax','eBO','sonstiges'];
  const DS_RISIKO=[['gering','gering'],['mittel','mittel'],['hoch','hoch']];
  const DS_MELDEPFLICHT=[['ungeprueft','noch nicht geprüft'],['ja','ja – meldepflichtig'],['nein','nein – nicht meldepflichtig']];

  /* ── Ablage: leerer Datensatz, Saeuberung, Laden, Speichern ───────────────────────────── */
  function dsLeer(){
    return {version:1,
      verantwortlicher:{name:'',anschrift:'',vertreter:'',dsb:'',dsbKontakt:'',aufsichtsbehoerde:'',stand:''},
      vvt:[],tom:[],auskuenfte:[],pannen:[]};
  }
  function dsTxt(w,n){return String(w==null?'':w).replace(/[<>]/g,'').trim().slice(0,n||300)}
  /* Kennungen landen in inline-onclick-Attributen - deshalb hart auf harmlose Zeichen begrenzt. */
  function dsKennung(w){return String(w==null?'':w).replace(/[^A-Za-z0-9_-]/g,'').slice(0,60)}
  /* Die FORM allein genuegt nicht: „2026-13-01“ passt auf das Muster und ist doch kein Datum.
     Aus der Oberflaeche kommt so etwas nicht (<input type="date">), aus Import und Sicherung
     aber sehr wohl - und dsFristAuskunft rechnete daraus stillschweigend eine Frist („2027-02-01“),
     statt die Angabe zu verwerfen. Geprueft wird deshalb durch Rueckrechnung des zerlegten
     Datums: nur was Tag, Monat und Jahr unveraendert zurueckliefert, ist ein echtes Datum. */
  function dsIso(w){
    const s=String(w||'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return '';
    const j=+s.slice(0,4),m=+s.slice(5,7),t=+s.slice(8,10);
    const d=new Date(Date.UTC(j,m-1,t));
    return (d.getUTCFullYear()===j&&d.getUTCMonth()===m-1&&d.getUTCDate()===t)?s:'';
  }
  /* Wie dsIso: die Form allein genuegt nicht. '2026-13-01T10:00' passt auf das Muster und wuerde
     als '01.13.2026, 10:00 Uhr' angezeigt. Der Datumsanteil laeuft deshalb durch dsIso; die
     Uhrzeit wird zusaetzlich auf gueltige Stunden und Minuten geprueft. */
  function dsIsoZeit(w){
    const s=String(w||'');
    const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?/.exec(s);
    if(!m||!dsIso(m[1]))return '';
    return (+m[2]<24&&+m[3]<60)?(m[1]+'T'+m[2]+':'+m[3]):'';
  }
  function dsWahl(w,liste){const s=String(w==null?'':w);return liste.indexOf(s)>=0?s:''}
  /* Saeuberung mit fester Feldliste: der Blob geht bueroweit an alle Berechtigten - was hier nicht
     aufgezaehlt ist, kommt gar nicht erst in den Speicher. */
  function dsSaeubern(roh){
    const q=(roh&&typeof roh==='object')?roh:{};
    const v=(q.verantwortlicher&&typeof q.verantwortlicher==='object')?q.verantwortlicher:{};
    const vvt=(Array.isArray(q.vvt)?q.vvt:[]).map((e,i)=>({
      id:dsKennung(e&&e.id)||('vvt-'+(i+1)),
      name:dsTxt(e&&e.name,200), zweck:dsTxt(e&&e.zweck,3000),
      rechtsgrundlage:dsTxt(e&&e.rechtsgrundlage,3000), betroffene:dsTxt(e&&e.betroffene,3000),
      daten:dsTxt(e&&e.daten,3000), empfaenger:dsTxt(e&&e.empfaenger,3000),
      drittland:dsTxt(e&&e.drittland,3000), frist:dsTxt(e&&e.frist,3000), tom:dsTxt(e&&e.tom,3000),
      vomProgramm:!!(e&&e.vomProgramm), warnung:!!(e&&e.warnung),
      geprueft:!!(e&&e.geprueft), entfernt:!!(e&&e.entfernt)
    })).slice(0,200);
    const tom=(Array.isArray(q.tom)?q.tom:[]).map((e,i)=>({
      id:dsKennung(e&&e.id)||('tom-'+(i+1)),
      gruppe:dsWahl(e&&e.gruppe,DS_TOM_GRUPPEN)||DS_TOM_GRUPPEN[0],
      name:dsTxt(e&&e.name,200), frage:dsTxt(e&&e.frage,600),
      beschreibung:dsTxt(e&&e.beschreibung,3000),
      stand:dsWahl(e&&e.stand,['umgesetzt','teilweise','nicht','na']),
      vomProgramm:!!(e&&e.vomProgramm), entfernt:!!(e&&e.entfernt)
    })).slice(0,200);
    const auskuenfte=(Array.isArray(q.auskuenfte)?q.auskuenfte:[]).map((e,i)=>({
      id:dsKennung(e&&e.id)||('ausk-'+(i+1)),
      eingang:dsIso(e&&e.eingang), betroffene:dsTxt(e&&e.betroffene,200),
      art:dsWahl(e&&e.art,DS_ARTEN)||DS_ARTEN[0], kanal:dsWahl(e&&e.kanal,DS_KANAELE)||DS_KANAELE[0],
      frist:dsIso(e&&e.frist), erledigtAm:dsIso(e&&e.erledigtAm),
      /* Fristverlaengerung (Art. 12 Abs. 3 Satz 2): Dauer, Tag der Unterrichtung und ihre
         Gruende. Alle drei gehoeren zusammen - ohne Unterrichtung und Begruendung ist die
         Verlaengerung nicht wirksam dokumentiert. */
      verlaengerung:dsWahl(e&&e.verlaengerung,['1','2']),
      verlaengertAm:dsIso(e&&e.verlaengertAm),
      verlaengerungGrund:dsTxt(e&&e.verlaengerungGrund,2000),
      ergebnis:dsTxt(e&&e.ergebnis,2000), notiz:dsTxt(e&&e.notiz,2000),
      terminId:dsKennung(e&&e.terminId)
    })).slice(0,500);
    const pannen=(Array.isArray(q.pannen)?q.pannen:[]).map((e,i)=>({
      id:dsKennung(e&&e.id)||('panne-'+(i+1)),
      entdeckt:dsIsoZeit(e&&e.entdeckt), beschreibung:dsTxt(e&&e.beschreibung,3000),
      betroffeneZahl:dsTxt(e&&e.betroffeneZahl,40),
      risiko:dsWahl(e&&e.risiko,['gering','mittel','hoch']),
      meldepflichtig:dsWahl(e&&e.meldepflichtig,['ungeprueft','ja','nein'])||'ungeprueft',
      gemeldetAm:dsIso(e&&e.gemeldetAm), benachrichtigtAm:dsIso(e&&e.benachrichtigtAm),
      massnahmen:dsTxt(e&&e.massnahmen,3000), frist:dsIsoZeit(e&&e.frist),
      terminId:dsKennung(e&&e.terminId)
    })).slice(0,500);
    return {version:1,
      verantwortlicher:{
        name:dsTxt(v.name,200), anschrift:dsTxt(v.anschrift,400), vertreter:dsTxt(v.vertreter,200),
        dsb:dsTxt(v.dsb,200), dsbKontakt:dsTxt(v.dsbKontakt,300),
        aufsichtsbehoerde:dsTxt(v.aufsichtsbehoerde,400), stand:dsIso(v.stand)
      },
      vvt,tom,auskuenfte,pannen};
  }
  /* Nur ein wirklich JUNGFRAEULICHER Datensatz wird vorbefuellt. Sobald auch nur eine Zeile
     existiert - oder alle Vorlagenzeilen bewusst entfernt wurden (entfernt:true bleibt in der
     Liste stehen) - kaeme jede geloeschte Zeile sonst beim naechsten Oeffnen zurueck.
     Geprueft werden AUSSCHLIESSLICH die beiden Listen, die ueberhaupt vorbefuellt werden.
     Frueher zaehlten auch Auskunftsersuchen und Datenpannen mit: wer zuerst eine Datenpanne
     erfasste und danach das Verzeichnis oeffnete, bekam den fachlichen Startbestand NIE -
     obwohl an Verzeichnis und TOM noch keine einzige Zeile stand. */
  function dsIstJungfraeulich(stand){
    return !!stand && !(stand.vvt||[]).length && !(stand.tom||[]).length;
  }
  function dsVorlagenEinsetzen(stand){
    const kopie=JSON.parse(JSON.stringify(stand||dsLeer()));
    kopie.vvt=JSON.parse(JSON.stringify(VVT_VORLAGE));
    kopie.tom=JSON.parse(JSON.stringify(TOM_VORLAGE));
    return dsSaeubern(kopie);
  }
  /* Fuer die lokale Buerosicherung: steht im Speicher noch WORTGLEICH die Programmvorlage - also
     nur das, was das erste Oeffnen des Reiters angelegt hat -, darf eine eingespielte Sicherung
     sie ersetzen. Andernfalls nicht: eine aeltere Sicherung ueber eine gepflegte Dokumentation
     zu schreiben waere genau der Datenverlust, den diese Runde beheben soll. */
  window.__dsIstVorlagenstand=function(d){
    if(!d||typeof d!=='object')return false;
    try{return JSON.stringify(dsSaeubern(d))===JSON.stringify(dsVorlagenEinsetzen(dsLeer()));}
    catch(_e){return false}
  };
  function dsLokal(){return window.__appMode!=='online'||!/^https?:$/.test(location.protocol)}
  async function dsLaden(){
    if(dsLokal()){
      try{return dsSaeubern(window.bueroLocal&&window.bueroLocal.datenschutz)}catch(_e){return dsLeer()}
    }
    try{
      const r=await fetch('/api/office-json/'+DS_SCHLUESSEL,{credentials:'same-origin'});
      /* null heisst ausdruecklich „nicht ladbar“ und ist etwas voellig anderes als „leer“.
         Frueher lieferten beide Fehlerausgaenge dsLeer() - damit konnte der Reiter ein
         gepflegtes Buero nicht von einem jungfraeulichen unterscheiden. */
      if(!r.ok)return null;
      const j=await r.json();
      return dsSaeubern(j&&j.data);
    }catch(_e){return null}
  }
  async function dsSpeichern(stand){
    /* Der PUT ersetzt den Blob VOLLSTAENDIG und es gibt keine Historie. Wurde der Bestand nicht
       sicher geladen, waere jedes Speichern ein Totalverlust - deshalb hier die harte Sperre
       und nicht nur eine unterdrueckte Erstbefuellung. */
    if(!dsGeladen)throw new Error('Die Datenschutz-Dokumentation wurde nicht geladen – es wird nichts gespeichert.');
    const rein=dsSaeubern(stand);
    if(dsLokal()){
      /* Lokalbetrieb: derselbe Datenbestand wie alle uebrigen Buerodaten (BUERO_LOCAL_KEY),
         damit die Dokumentation mit Export/Import und Gesamtsicherung mitwandert. */
      window.bueroLocal=window.bueroLocal||{};
      window.bueroLocal.datenschutz=rein;
      if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
      dsStand=rein; return rein;
    }
    const r=await fetch('/api/office-json/'+DS_SCHLUESSEL,{method:'PUT',credentials:'same-origin',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({data:rein})});
    if(!r.ok){
      const f=await r.json().catch(()=>({}));
      throw new Error(f.error||('Speichern fehlgeschlagen (HTTP '+r.status+').'));
    }
    dsStand=rein; return rein;
  }
  function dsDarfSchreiben(){
    if(dsLokal())return true;
    const u=window.__currentUser||{};
    return !!(u.isAdmin||u.canManageOfficeProfile);
  }
  function dsDarfLesen(){
    if(dsLokal())return true;
    const u=window.__currentUser||{};
    return !!(u.isAdmin||u.canManageOfficeProfile||u.canViewAuditLog);
  }

  /* ── Fristen ──────────────────────────────────────────────────────────────────────────── */
  function dsHeute(){const d=new Date(),z=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())}
  function dsDe(x){return x?String(x).slice(8,10)+'.'+String(x).slice(5,7)+'.'+String(x).slice(0,4):'—'}
  function dsDeZeit(x){return x?dsDe(String(x).slice(0,10))+', '+String(x).slice(11,16)+' Uhr':'—'}
  function dsTagPlus(iso,n){
    const d=new Date(Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,+iso.slice(8,10)));
    d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
  }
  /* Ein Monat nach Art. 12 Abs. 3 DSGVO, gerechnet wie Art. 3 der Fristenverordnung (EWG,
     Euratom) 1182/71: derselbe Tag im Folgemonat. Gibt es diesen Tag dort nicht (Eingang am
     29.-31.), endet die Frist am LETZTEN Tag des Folgemonats - deshalb die Deckelung. */
  function dsMonatPlus(iso,n){
    if(!dsIso(iso))return '';
    const j=+iso.slice(0,4), m=+iso.slice(5,7), t=+iso.slice(8,10);
    const letzterImZielmonat=new Date(Date.UTC(j,m+n,0)).getUTCDate();
    const d=new Date(Date.UTC(j,m-1+n,Math.min(t,letzterImZielmonat)));
    return d.toISOString().slice(0,10);
  }
  function dsFristAuskunft(eingang){return dsMonatPlus(eingang,1)}
  /* Die URSPRUENGLICHE Monatsfrist (Art. 12 Abs. 3 Satz 1). Sie bleibt im Feld `frist`
     gespeichert - dadurch braucht der Bestand keine Wanderung, und sie ist zugleich der
     Stichtag, bis zu dem die Verlaengerung mitgeteilt sein muss. */
  function dsFristBasis(e){return (e&&e.frist)||dsFristAuskunft(e&&e.eingang)}
  /* Die WIRKSAME Frist: Basis plus die vermerkte Verlaengerung. Ueberall dort zu verwenden, wo
     gefragt wird „wann laeuft die Frist ab" - Kartenkopf, Ueberfaellig-Zaehler, Alarmzeile,
     Kalendertermin und der Ausdruck „Offene Vorgaenge". */
  function dsFristAuskunftEff(e){
    const basis=dsFristBasis(e);
    const mon=+((e&&e.verlaengerung)||0);
    return (basis&&mon)?dsMonatPlus(basis,mon):basis;
  }
  /* 72 Stunden nach Art. 33 Abs. 1 DSGVO ab Entdeckung. Bewusst in STUNDEN gerechnet und
     angezeigt: bei einer Frist dieser Laenge waere eine Tagesanzeige irrefuehrend. */
  function dsFristPanne(entdeckt){
    const s=dsIsoZeit(entdeckt);
    if(!s)return '';
    const d=new Date(s);
    if(isNaN(d.getTime()))return '';
    d.setTime(d.getTime()+72*3600*1000);
    const z=n=>String(n).padStart(2,'0');
    return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes());
  }
  function dsStundePlus(isoZeit,n){
    const d=new Date(isoZeit);
    if(isNaN(d.getTime()))return isoZeit+':00';
    d.setTime(d.getTime()+n*3600*1000);
    const z=x=>String(x).padStart(2,'0');
    return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'T'+z(d.getHours())+':'+z(d.getMinutes())+':00';
  }
  function dsTageBis(iso){
    const h=dsHeute();
    const a=Date.UTC(+h.slice(0,4),+h.slice(5,7)-1,+h.slice(8,10));
    const b=Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,+iso.slice(8,10));
    return Math.round((b-a)/86400000);
  }
  function dsStundenBis(isoZeit){
    const d=new Date(isoZeit);
    if(isNaN(d.getTime()))return null;
    return Math.floor((d.getTime()-Date.now())/3600000);
  }
  function dsFristTageHTML(frist,erledigtAm){
    if(erledigtAm)return '<span class="ds-frist ok">erledigt am '+esc(dsDe(erledigtAm))+'</span>';
    if(!frist)return '<span class="ds-frist neutral">Frist offen – Eingangsdatum fehlt</span>';
    const t=dsTageBis(frist);
    if(t<0)return '<span class="ds-frist spaet">überfällig seit '+Math.abs(t)+(Math.abs(t)===1?' Tag':' Tagen')+' · Frist war '+esc(dsDe(frist))+'</span>';
    if(t===0)return '<span class="ds-frist warn">heute fällig · '+esc(dsDe(frist))+'</span>';
    return '<span class="ds-frist '+(t<=7?'warn':'ok')+'">noch '+t+(t===1?' Tag':' Tage')+' · bis '+esc(dsDe(frist))+'</span>';
  }
  function dsFristStundenHTML(frist,gemeldetAm){
    if(gemeldetAm)return '<span class="ds-frist ok">an die Aufsichtsbehörde gemeldet am '+esc(dsDe(gemeldetAm))+'</span>';
    if(!frist)return '<span class="ds-frist neutral">Frist offen – Entdeckungszeitpunkt fehlt</span>';
    const h=dsStundenBis(frist);
    if(h===null)return '';
    if(h<0)return '<span class="ds-frist spaet">überfällig seit '+Math.abs(h)+(Math.abs(h)===1?' Stunde':' Stunden')+' · Frist war '+esc(dsDeZeit(frist))+'</span>';
    return '<span class="ds-frist '+(h<=24?'spaet':(h<=48?'warn':'ok'))+'">noch '+h+(h===1?' Stunde':' Stunden')+' · bis '+esc(dsDeZeit(frist))+'</span>';
  }

  /* ── Kalendereintrag je Frist (an-/abschaltbar) ───────────────────────────────────────────
     Uebernommen vom Aufbewahrungstermin im Fallabschluss (coRetTerminAnlegen):
       - connectionId:'local' verhindert die automatische Spiegelung zu Google/Microsoft/CalDAV.
         Ein Datenschutz-Termin hat auf einem fremden Konto nichts verloren.
       - Der Titel bleibt NEUTRAL und enthaelt weder Namen noch die Schilderung des Vorfalls:
         diese Termine haben KEINEN Fallbezug und sind damit serverseitig Bueroorganisation,
         also fuer jeden Kalendernutzer lesbar (case-visibility.js - ohne caseId passiert die
         Zeile jeden Sichtfilter).
       - Ohne eindeutige Kennung und ohne berechenbare Frist wird gar kein Termin angelegt. */
  async function dsTerminAnlegen(bereich,e){
    if(typeof window.__calCreateItem!=='function')return {ok:false,text:'Kalender nicht verfügbar – kein Termin vorgemerkt.'};
    if(!e||!e.id)return {ok:false,text:'Ohne eindeutige Kennung wurde kein Termin angelegt.'};
    const auskunft=bereich==='auskuenfte';
    /* Die WIRKSAME Frist - sonst mahnt der Kalender bei einer verlaengerten Frist den alten Tag an. */
    const frist=auskunft?dsFristAuskunftEff(e):dsFristPanne(e.entdeckt);
    if(!frist)return {ok:false,text:auskunft
      ?'Ohne Eingangsdatum lässt sich keine Frist berechnen – kein Termin vorgemerkt.'
      :'Ohne Entdeckungszeitpunkt lässt sich keine Frist berechnen – kein Termin vorgemerkt.'};
    const ev=auskunft
      ?{title:'Frist: Auskunftsersuchen beantworten',
        description:'Ein Betroffenenrecht nach Art. 15 ff. DSGVO ist binnen eines Monats ab Eingang zu erfüllen (Art. 12 Abs. 3 DSGVO).'
          +(+(e.verlaengerung||0)?' Diese Frist wurde um '+(+e.verlaengerung)+((+e.verlaengerung)===1?' Monat':' Monate')+' verlängert (Art. 12 Abs. 3 Satz 2 DSGVO).':'')
          +' Der Vorgang steht im Admin-Panel unter „Datenschutz“.',
        startAt:frist+'T00:00:00', endAt:dsTagPlus(frist,1)+'T00:00:00', allDay:true, connectionId:'local'}
      :{title:'Frist: Meldung einer Datenschutzverletzung',
        description:'Die 72-Stunden-Frist für die Meldung an die Aufsichtsbehörde (Art. 33 Abs. 1 DSGVO) läuft ab. Der Vorgang steht im Admin-Panel unter „Datenschutz“.',
        startAt:frist+':00', endAt:dsStundePlus(frist,1), allDay:false, connectionId:'local'};
    try{
      const angelegt=await window.__calCreateItem(ev);
      const kennung=(angelegt&&(angelegt.id||angelegt.uid))||'';
      if(!kennung)return {ok:false,text:'Der Kalender hat keine Termin-Kennung zurückgegeben – kein Termin vorgemerkt.'};
      return {ok:true,terminId:String(kennung),text:'Termin vorgemerkt.'};
    }catch(_e){return {ok:false,text:'Der Termin konnte nicht angelegt werden.'}}
  }
  async function dsTerminWeg(terminId){
    if(!terminId)return;
    try{if(typeof window.__calRemoveItem==='function')await window.__calRemoveItem(terminId)}catch(_e){}
  }
  /* Verschiebt sich die Frist (neues Eingangs-/Entdeckungsdatum), muss der vorgemerkte Termin
     mitwandern - sonst mahnt der Kalender einen falschen Tag an. */
  async function dsTerminAuffrischen(bereich,e){
    if(!e||!e.terminId)return;
    await dsTerminWeg(e.terminId);
    e.terminId='';
    const neu=await dsTerminAnlegen(bereich,e);
    if(neu.ok)e.terminId=neu.terminId; else toast(neu.text);
  }

  /* ── Zugriff auf einzelne Eintraege ───────────────────────────────────────────────────── */
  function dsListe(bereich){
    dsStand=dsStand||dsLeer();
    if(!Array.isArray(dsStand[bereich]))dsStand[bereich]=[];
    return dsStand[bereich];
  }
  function dsFinde(bereich,id){return dsListe(bereich).find(x=>x.id===id)||null}
  function dsNeueId(praefix){return praefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6)}

  /* ── Bausteine der Oberflaeche ────────────────────────────────────────────────────────── */
  function dsSichtbar(bereich){return dsListe(bereich).filter(e=>!e.entfernt)}
  function dsSchreibSperre(){
    return '<div class="doc-info-note" style="font-size:12px">Zum Ändern der Datenschutz-Dokumentation wird das Recht „Bürostammdaten verwalten“ benötigt. '
      +'Die Angaben sind hier nur lesbar.</div>';
  }
  function dsText(bereich,id,feld,label,wert,zeilen,hinweis,klasse){
    const rw=dsDarfSchreiben();
    return '<div class="ds-feld'+(klasse?' '+klasse:'')+'"><label>'+esc(label)+'</label>'
      +'<textarea rows="'+(zeilen||3)+'"'+(rw?'':' readonly')
      +' onchange="window.__dsFeld(\''+bereich+'\',\''+escAttr(id)+'\',\''+feld+'\',this.value)">'+esc(wert||'')+'</textarea>'
      +(hinweis?'<div class="ds-mini">'+esc(hinweis)+'</div>':'')+'</div>';
  }
  function dsEinzeile(bereich,id,feld,label,wert,typ,hinweis){
    const rw=dsDarfSchreiben();
    return '<div class="ds-feld"><label>'+esc(label)+'</label>'
      +'<input type="'+(typ||'text')+'" value="'+escAttr(wert||'')+'"'+(rw?'':' readonly')
      +' onchange="window.__dsFeld(\''+bereich+'\',\''+escAttr(id)+'\',\''+feld+'\',this.value)">'
      +(hinweis?'<div class="ds-mini">'+esc(hinweis)+'</div>':'')+'</div>';
  }
  function dsAuswahl(bereich,id,feld,label,wert,optionen,hinweis){
    const rw=dsDarfSchreiben();
    const opt=optionen.map(o=>{
      const w=Array.isArray(o)?o[0]:o, t=Array.isArray(o)?o[1]:o;
      return '<option value="'+escAttr(w)+'"'+(String(wert||'')===String(w)?' selected':'')+'>'+esc(t)+'</option>';
    }).join('');
    return '<div class="ds-feld"><label>'+esc(label)+'</label>'
      +'<select'+(rw?'':' disabled')+' onchange="window.__dsFeld(\''+bereich+'\',\''+escAttr(id)+'\',\''+feld+'\',this.value)">'+opt+'</select>'
      +(hinweis?'<div class="ds-mini">'+esc(hinweis)+'</div>':'')+'</div>';
  }
  function dsTerminSchalter(bereich,e){
    const rw=dsDarfSchreiben();
    return '<label class="ds-termin"><input type="checkbox"'+(e.terminId?' checked':'')+(rw?'':' disabled')
      +' onchange="window.__dsTermin(\''+bereich+'\',\''+escAttr(e.id)+'\',this.checked)"> Frist als Kalendertermin vormerken'
      +'</label><div class="ds-mini">Neutraler Titel ohne Namen, nur im lokalen Kalender – kein Abgleich mit Google, Microsoft oder CalDAV.</div>';
  }

  /* ── (0) Kopf: Verantwortlicher, Vertretung, DSB, Aufsichtsbehoerde, Stand ────────────── */
  function dsKopfHTML(){
    const v=(dsStand&&dsStand.verantwortlicher)||{};
    const rw=dsDarfSchreiben();
    const feld=(name,label,typ,hinweis,platzhalter)=>
      '<div class="ds-feld"><label>'+esc(label)+'</label>'
      +'<input type="'+(typ||'text')+'" value="'+escAttr(v[name]||'')+'"'+(rw?'':' readonly')
      +(platzhalter?' placeholder="'+escAttr(platzhalter)+'"':'')
      +' onchange="window.__dsKopf(\''+name+'\',this.value)">'
      +(hinweis?'<div class="ds-mini">'+esc(hinweis)+'</div>':'')+'</div>';
    const mehrzeilig=(name,label,zeilen,hinweis,platzhalter)=>
      '<div class="ds-feld"><label>'+esc(label)+'</label>'
      +'<textarea rows="'+(zeilen||2)+'"'+(rw?'':' readonly')
      +(platzhalter?' placeholder="'+escAttr(platzhalter)+'"':'')
      +' onchange="window.__dsKopf(\''+name+'\',this.value)">'+esc(v[name]||'')+'</textarea>'
      +(hinweis?'<div class="ds-mini">'+esc(hinweis)+'</div>':'')+'</div>';
    /* Vorschlag aus den Buerostammdaten: angeboten, nicht erzwungen - der Verantwortliche im
       Sinne des Art. 4 Nr. 7 DSGVO muss nicht mit dem Briefkopf identisch sein. */
    const vorschlag=(dsProfilVorschlag.name||dsProfilVorschlag.anschrift)&&rw
      ?'<div class="ds-vorschlag"><div><strong>Vorschlag aus den Bürostammdaten:</strong> '
        +esc([dsProfilVorschlag.name,dsProfilVorschlag.anschrift].filter(Boolean).join(' · '))+'</div>'
        +'<button type="button" class="btn mini" onclick="window.__dsKopfUebernehmen()">Übernehmen</button></div>'
      :'';
    return (rw?'':dsSchreibSperre())
      +'<div class="ds-erklaerung">Diese Angaben stehen über allen vier Bereichen: Sie benennen, <em>wer</em> für die '
      +'Verarbeitung verantwortlich ist (Art. 4 Nr. 7 DSGVO) und an wen sich betroffene Personen und die Aufsichtsbehörde wenden.</div>'
      +vorschlag
      /* 29.08.2026 (Nutzerfund „Das sieht furchtbar aus!"): Die sieben Felder lagen in
         .ds-raster mit repeat(auto-fit,minmax(260px,1fr)) - im Einstellungsmenue sind das bei
         breitem Fenster VIER bis FUENF Spalten. Dadurch stand in einer Reihe ein einzeiliges
         Eingabefeld neben einem zweizeiligen Textfeld, die Erklaertexte darunter waren mal eine,
         mal drei Zeilen lang, und rechts unten blieb eine grosse leere Flaeche. Formularfelder in
         beliebig vielen Spalten sind kein Formular, sondern eine Streuung.
         Jetzt ein festes 3x2-Raster plus das Datum: OBEN die drei Namen (alle einzeilig, alle
         gleich hoch), DARUNTER die drei zugehoerigen Anschriften/Kontakte (alle dreizeilig, alle
         gleich hoch), zuletzt der Stand als schmales eigenes Feld. Die Spalten paaren sich dabei
         inhaltlich: Stelle-Anschrift, Vertretung-Aufsichtsbehoerde, DSB-DSB-Kontakt.
         Reihenfolge deshalb geaendert - sie folgt jetzt dem Raster, nicht dem Zufall. */
      +'<div class="ds-raster ds-kopfraster">'
      +feld('name','Verantwortliche Stelle (Name)','text','Kanzlei-, Büro- oder Personenname, so wie er nach außen auftritt.')
      +feld('vertreter','Gesetzliche Vertretung','text','Wer vertritt die Stelle nach außen (z. B. Inhaber:in, Geschäftsführung)?')
      +feld('dsb','Datenschutzbeauftragte/r','text','Frei lassen, wenn keine Bestellpflicht besteht (§ 38 BDSG).')
      +mehrzeilig('anschrift','Anschrift',3,'Vollständige ladungsfähige Anschrift.')
      +mehrzeilig('aufsichtsbehoerde','Zuständige Aufsichtsbehörde',3,'Landesdatenschutzbehörde am Sitz des Büros – Adresse für Meldungen nach Art. 33 DSGVO.')
      +mehrzeilig('dsbKontakt','Kontakt der/des Datenschutzbeauftragten',3,'Anschrift, E-Mail oder Telefon – muss veröffentlicht werden (Art. 37 Abs. 7 DSGVO).')
      +feld('stand','Stand dieser Fassung','date','Datum der letzten Überprüfung des Verzeichnisses.')
      +'</div>';
  }

  /* ── (1) Verzeichnis der Verarbeitungstaetigkeiten (Art. 30 DSGVO) ───────────────────── */
  function dsVvtKarteHTML(e){
    const auf=!!dsOffen[e.id];
    const marke=(e.vomProgramm&&!e.geprueft)
      ?'<span class="ds-marke">Vorschlag des Programms – bitte prüfen</span>':'';
    const achtung=e.warnung?'<span class="ds-marke achtung">Entscheidung nötig</span>':'';
    const kopf='<button type="button" class="ds-kopf" onclick="window.__dsAuf(\'vvt\',\''+escAttr(e.id)+'\')">'
      +'<span class="ds-pfeil">'+(auf?'▾':'▸')+'</span>'
      +'<span class="ds-titel">'+esc(e.name||'(ohne Bezeichnung)')+'</span>'
      +marke+achtung+'</button>';
    if(!auf)return '<div class="ds-karte'+(e.warnung?' warnend':'')+'">'+kopf+'</div>';
    const warnbanner=e.warnung
      ?'<div class="ds-warnbanner"><strong>Drittlandübermittlung prüfen.</strong> Diese Zeile ist die einzige, '
        +'die eine echte Entscheidung des Büros verlangt: Wo sitzt der eingesetzte KI-Anbieter, und auf welcher '
        +'Grundlage (Angemessenheitsbeschluss oder Standardvertragsklauseln, Art. 44 ff. DSGVO) werden Daten '
        +'übermittelt? Ohne Antwort darf die Verarbeitung nicht laufen.</div>'
      :'';
    return '<div class="ds-karte offen'+(e.warnung?' warnend':'')+'" data-ds-id="'+escAttr(e.id)+'">'+kopf
      +'<div class="ds-koerper">'+warnbanner
      +dsEinzeile('vvt',e.id,'name','Bezeichnung der Verarbeitungstätigkeit',e.name)
      /* vier wie Auskunft/Pannen (Review-Befund 29.08.): ohne den Deckel streute auto-fit die
         acht Textfelder je nach Wirt in 3 oder 4 ungedeckelte Spalten, waehrend das
         Bezeichnungs-Feld darueber bei 1120px endete. */
      +'<div class="ds-raster vier">'
      +dsText('vvt',e.id,'zweck','Zweck der Verarbeitung',e.zweck,4)
      +dsText('vvt',e.id,'rechtsgrundlage','Rechtsgrundlage',e.rechtsgrundlage,4)
      +dsText('vvt',e.id,'betroffene','Kategorien betroffener Personen',e.betroffene,3)
      +dsText('vvt',e.id,'daten','Kategorien personenbezogener Daten',e.daten,3)
      +dsText('vvt',e.id,'empfaenger','Empfänger oder Kategorien von Empfängern',e.empfaenger,3)
      +dsText('vvt',e.id,'frist','Löschfristen',e.frist,3)
      +dsText('vvt',e.id,'drittland','Übermittlung in ein Drittland',e.drittland,4,'',e.warnung?'achtung':'')
      +dsText('vvt',e.id,'tom','Technische und organisatorische Maßnahmen',e.tom,3)
      +'</div>'
      +(dsDarfSchreiben()?'<div class="ds-kartenfuss">'
        /* Ausdrueckliche Bestaetigung je Eintrag - dieselbe Bauweise wie bei den TOM, wo der
           Stand ebenfalls je Punkt gesetzt wird. Erst dieser Knopf nimmt die Marke weg. */
        +((e.vomProgramm&&!e.geprueft)
          ?'<button type="button" class="btn mini" onclick="window.__dsFeld(\'vvt\',\''+escAttr(e.id)+'\',\'geprueft\',true)">Alle Angaben dieser Zeile geprüft</button> '
          :'')
        +'<button type="button" class="btn mini danger" onclick="window.__dsWeg(\'vvt\',\''+escAttr(e.id)+'\')">Eintrag entfernen</button></div>':'')
      +'</div></div>';
  }
  function dsVvtHTML(){
    const rw=dsDarfSchreiben();
    const liste=dsSichtbar('vvt');
    return (rw?'':dsSchreibSperre())
      +'<div class="ds-erklaerung">Jede Verarbeitungstätigkeit des Büros mit Zweck, Rechtsgrundlage, betroffenen '
      +'Personen, Datenarten, Empfängern, Drittlandbezug, Löschfrist und Schutzmaßnahmen (Art. 30 Abs. 1 DSGVO). '
      +'Der Startbestand ist ein <em>Vorschlag</em> des Programms und beschreibt nur, was dieses Programm '
      +'tatsächlich verarbeitet – er ersetzt keine Prüfung und keine Rechtsberatung.</div>'
      /* 29.08.2026 (Nutzerwunsch „nicht gut gelayoutet"): Hinzufuegen-Knopf und die
         „Zum Vorlegen"-Leiste waren ZWEI gestapelte Reihen vor dem Inhalt - zusammen mit der
         Erklaerung drei Balken Verwaltungsrahmen, bevor die erste Karte kam. Jetzt teilen sich
         Anlegen (links) und Vorlegen (rechts) EINE Zeile; das Muster gilt in allen vier Reitern. */
      +'<div class="ds-kopfleiste">'
      +(rw?'<button type="button" class="btn" onclick="window.__dsNeu(\'vvt\')">+ Verarbeitungstätigkeit hinzufügen</button>':'')
      +dsAusgabeHTML('vvt')+'</div>'
      +(liste.length?liste.map(dsVvtKarteHTML).join(''):'<div class="ds-leer">Noch keine Verarbeitungstätigkeit erfasst.</div>')
      +dsBibliothekHTML('vvt','Verarbeitungstätigkeit','Verarbeitungstätigkeiten');
  }

  /* ── (2) Technische und organisatorische Massnahmen (Art. 32 DSGVO) ──────────────────── */
  function dsTomPunktHTML(e){
    /* DREI Zeilenarten in einer Liste, deshalb drei Hinweise (29.08.2026 nachgeschaerft):
       Vorlage + vomProgramm:true  - das Programm bringt die Massnahme mit, der Text ist belegbar.
       Vorlage + vomProgramm:false - Name und Leitfrage sind vorgegeben, der Inhalt startet leer,
                                     weil nur das Buero seine Raeume, Vertraege und Verfahren kennt.
       Eigener Punkt               - vom Buero selbst angelegt; hier gibt es nichts zu pruefen,
                                     aber Bezeichnung UND Leitfrage muessen bearbeitbar sein.
       Genau das fehlte: eine selbst angelegte Massnahme hiess dauerhaft „Neue Maßnahme" und
       hatte keine Leitfrage - in der TOM-Dokumentation stand bei ihr dann nichts, wo bei den
       Vorlagenpunkten die Frage steht. */
    const ausVorlage=dsIstVorlage('tom',e.id);
    const herkunft=ausVorlage
      ?(e.vomProgramm
        ?'<div class="ds-mini herkunft">Diese Maßnahme wird vom Programm bereitgestellt – bitte gegen die eigene Einrichtung prüfen.</div>'
        :'<div class="ds-mini offen">Diese Angabe kann nur das Büro selbst machen; sie startet deshalb bewusst leer.</div>')
      :'<div class="ds-mini">Eigene Maßnahme dieses Büros.</div>';
    const status=e.stand||'';
    return '<div class="ds-tom'+(status?' status-'+status:' status-leer')+'" data-ds-id="'+escAttr(e.id)+'">'
      +'<div class="ds-tomkopf"><strong>'+esc(e.name||'(ohne Bezeichnung)')+'</strong>'
      +'<span class="ds-tomstatus">'+esc((DS_TOM_STATUS.find(s=>s[0]===status)||DS_TOM_STATUS[0])[1])+'</span></div>'
      +(ausVorlage
        ?(e.frage?'<div class="ds-frage">'+esc(e.frage)+'</div>':'')
        :'<div class="ds-raster zwei">'
          +dsEinzeile('tom',e.id,'name','Bezeichnung der Maßnahme',e.name,'text','Erscheint so in der TOM-Dokumentation.')
          +dsEinzeile('tom',e.id,'frage','Leitfrage',e.frage,'text','Die Frage, die diese Maßnahme beantwortet – wie bei den vorgegebenen Punkten.')
          +'</div>')
      +'<div class="ds-raster zwei">'
      +dsAuswahl('tom',e.id,'stand','Umsetzungsstand',status,DS_TOM_STATUS)
      +dsAuswahl('tom',e.id,'gruppe','Gruppe',e.gruppe,DS_TOM_GRUPPEN)
      +'</div>'
      +dsText('tom',e.id,'beschreibung','Beschreibung der Maßnahme',e.beschreibung,3)
      /* Herkunftshinweis links, Entfernen rechts - EINE Fusszeile statt zwei gestapelter
         Zeilen, und der rote Knopf steht nicht mehr allein auf weiter Flur (29.08.). */
      +(dsDarfSchreiben()
        ?'<div class="ds-kartenfuss mit-hinweis">'+herkunft
          +'<button type="button" class="btn mini danger" onclick="window.__dsWeg(\'tom\',\''+escAttr(e.id)+'\')">Punkt entfernen</button></div>'
        :herkunft)
      +'</div>';
  }
  function dsTomHTML(){
    const rw=dsDarfSchreiben();
    const liste=dsSichtbar('tom');
    const gruppen=DS_TOM_GRUPPEN.concat(
      liste.map(e=>e.gruppe).filter(g=>DS_TOM_GRUPPEN.indexOf(g)<0)
    );
    const offen=liste.filter(e=>!e.stand).length;
    const bloecke=gruppen.map(g=>{
      const teil=liste.filter(e=>e.gruppe===g);
      if(!teil.length)return '';
      return '<div class="ds-gruppe"><h4>'+esc(g)+'</h4>'+teil.map(dsTomPunktHTML).join('')+'</div>';
    }).join('');
    return (rw?'':dsSchreibSperre())
      +'<div class="ds-erklaerung">Nachweis der Sicherheit der Verarbeitung (Art. 32 DSGVO), gegliedert nach '
      +'Vertraulichkeit, Integrität, Verfügbarkeit und Verfahren. '
      +(offen?'<strong>'+offen+' '+(offen===1?'Punkt ist':'Punkte sind')+' noch nicht bewertet.</strong>':'Alle Punkte sind bewertet.')
      +'</div>'
      +'<div class="ds-kopfleiste">'
      +(rw?'<button type="button" class="btn" title="Fügt der Liste eine eigene, leere Maßnahme hinzu – für Vorkehrungen des Büros, die das Programm nicht kennt (z. B. abschließbare Aktenschränke). Sie erscheint am Ende der Gruppe Vertraulichkeit; die Gruppe lässt sich am Punkt umstellen." onclick="window.__dsNeu(\'tom\')">+ Eigene Maßnahme hinzufügen</button>':'')
      +dsAusgabeHTML('tom')+'</div>'
      +(bloecke||'<div class="ds-leer">Noch keine Maßnahme erfasst.</div>')
      +dsBibliothekHTML('tom','Maßnahme','Maßnahmen');
  }

  /* ── (3) Auskunftsersuchen und andere Betroffenenrechte (Art. 15 ff. DSGVO) ───────────── */
  function dsAuskunftKarteHTML(e){
    const auf=!!dsOffen[e.id];
    /* basis = die urspruengliche Monatsfrist, frist = die wirksame (mit Verlaengerung). */
    const basis=dsFristBasis(e);
    const frist=dsFristAuskunftEff(e);
    const verlMonate=+(e.verlaengerung||0);
    const kopf='<button type="button" class="ds-kopf" onclick="window.__dsAuf(\'auskuenfte\',\''+escAttr(e.id)+'\')">'
      +'<span class="ds-pfeil">'+(auf?'▾':'▸')+'</span>'
      +'<span class="ds-titel">'+esc(e.betroffene||'(ohne Namen)')+'</span>'
      +'<span class="cf-tag mit">'+esc(e.art||'')+'</span>'
      +(verlMonate?'<span class="cf-tag" title="Frist nach Art. 12 Abs. 3 Satz 2 DSGVO verlängert">+'+verlMonate+(verlMonate===1?' Monat':' Monate')+'</span>':'')
      +'<span class="ds-nebentext">Eingang '+esc(dsDe(e.eingang))+'</span>'
      +dsFristTageHTML(frist,e.erledigtAm)+'</button>';
    if(!auf)return '<div class="ds-karte'+((!e.erledigtAm&&frist&&dsTageBis(frist)<0)?' warnend':'')+'">'+kopf+'</div>';
    /* Eine Verlaengerung wirkt nur, wenn sie der betroffenen Person INNERHALB DES ERSTEN MONATS
       mitgeteilt und begruendet wurde (Art. 12 Abs. 3 Satz 2 DSGVO). Fehlt eines von beidem oder
       datiert die Mitteilung nach der Basisfrist, steht das hier - der Fall sieht sonst erledigt
       aus, obwohl die verlaengerte Frist auf einer unvollstaendigen Grundlage steht. */
    let verlHinweis='';
    if(verlMonate){
      const luecken=[];
      if(!e.verlaengertAm)luecken.push('Der Tag der Mitteilung ist noch nicht vermerkt.');
      else if(basis&&e.verlaengertAm>basis)luecken.push('Die Mitteilung datiert auf '+esc(dsDe(e.verlaengertAm))
        +' und damit nach Ablauf des ersten Monats ('+esc(dsDe(basis))+').');
      if(!String(e.verlaengerungGrund||'').trim())luecken.push('Die Gründe für die Verzögerung fehlen.');
      if(luecken.length)verlHinweis='<div class="ds-warnbanner">Die Fristverlängerung ist noch nicht vollständig '
        +'dokumentiert: '+luecken.join(' ')+' Nach <strong>Art. 12 Abs. 3 Satz 2 DSGVO</strong> ist die betroffene '
        +'Person innerhalb eines Monats nach Eingang über die Verlängerung <em>und</em> deren Gründe zu unterrichten.</div>';
    }
    return '<div class="ds-karte offen'+((!e.erledigtAm&&frist&&dsTageBis(frist)<0)?' warnend':'')+'" data-ds-id="'+escAttr(e.id)+'">'+kopf
      +'<div class="ds-koerper">'
      /* Festes Vierer-Raster statt auto-fit (29.08., gleiche Entscheidung wie beim Reiter
         „Verantwortlicher"): auto-fit machte aus den sechs Feldern bei breitem Fenster fuenf
         Spalten mit einem Waisenfeld - jetzt zwei ordentliche Reihen (4 Nennfelder, dann
         Erledigt + Frist). */
      +'<div class="ds-raster vier">'
      +dsEinzeile('auskuenfte',e.id,'eingang','Eingang des Ersuchens',e.eingang,'date','Die Monatsfrist des Art. 12 Abs. 3 DSGVO läuft ab diesem Tag.')
      +dsEinzeile('auskuenfte',e.id,'betroffene','Betroffene Person',e.betroffene,'text','Name oder eindeutige Bezeichnung der Person, die das Recht geltend macht.')
      +dsAuswahl('auskuenfte',e.id,'art','Art des Ersuchens',e.art,DS_ARTEN)
      +dsAuswahl('auskuenfte',e.id,'kanal','Eingangskanal',e.kanal,DS_KANAELE)
      /* Frist VOR Erledigt (Nutzerfund 29.08.): erst laeuft die Frist, dann wird erledigt -
         die alte Reihenfolge las sich rueckwaerts. Der Kalendertermin-Schalter gehoert zur
         Frist und steht deshalb direkt unter dieser Reihe, nicht unter den Freitextfeldern. */
      +'<div class="ds-feld"><label>'+(verlMonate?'Frist (verlängert)':'Frist (1 Monat ab Eingang)')+'</label><div class="ds-fristfeld">'
      +(frist?esc(dsDe(frist)):'—')+'</div>'
      +'<div class="ds-mini">'+(verlMonate
        ?'Ursprünglich '+esc(dsDe(basis))+', um '+verlMonate+(verlMonate===1?' Monat':' Monate')+' verlängert (Art. 12 Abs. 3 Satz 2 DSGVO).'
        :'Verlängerung um bis zu zwei weitere Monate ist möglich, muss der betroffenen Person aber '
         +'innerhalb eines Monats mitgeteilt und begründet werden (Art. 12 Abs. 3 Satz 2 DSGVO).')
      +'</div></div>'
      /* Die Verlaengerung steht neben der Frist, auf die sie wirkt - erst die Dauer, dann der
         Tag der Unterrichtung (Nutzerwunsch 29.08.: die im Hinweistext genannte Option soll
         auch einstellbar sein). */
      +dsAuswahl('auskuenfte',e.id,'verlaengerung','Fristverlängerung',e.verlaengerung,DS_VERLAENGERUNG,
        'Nur zulässig, wenn die Bearbeitung wegen Komplexität oder Anzahl der Anträge mehr Zeit braucht.')
      +(verlMonate?dsEinzeile('auskuenfte',e.id,'verlaengertAm','Verlängerung mitgeteilt am',e.verlaengertAm,'date',
        'Muss innerhalb eines Monats nach Eingang erfolgen – also bis '+dsDe(basis)+'.'):'')
      +dsEinzeile('auskuenfte',e.id,'erledigtAm','Erledigt am',e.erledigtAm,'date','Solange leer, gilt das Ersuchen als offen.')
      +'</div>'
      +verlHinweis
      +(verlMonate?dsText('auskuenfte',e.id,'verlaengerungGrund','Gründe für die Verzögerung',e.verlaengerungGrund,3,
        'Art. 12 Abs. 3 Satz 2 DSGVO verlangt die Unterrichtung „zusammen mit den Gründen für die Verzögerung“ – dieser Text gehört in die Mitteilung an die betroffene Person.'):'')
      +dsTerminSchalter('auskuenfte',e)
      +dsText('auskuenfte',e.id,'ergebnis','Ergebnis / erteilte Auskunft',e.ergebnis,3)
      +dsText('auskuenfte',e.id,'notiz','Interne Notiz',e.notiz,2)
      +(dsDarfSchreiben()?'<div class="ds-kartenfuss">'
        +'<button type="button" class="btn mini danger" onclick="window.__dsWeg(\'auskuenfte\',\''+escAttr(e.id)+'\')">Vorgang löschen</button></div>':'')
      +'</div></div>';
  }
  function dsAuskunftHTML(){
    const rw=dsDarfSchreiben();
    const liste=dsSichtbar('auskuenfte').slice().sort((a,b)=>String(b.eingang||'').localeCompare(String(a.eingang||'')));
    /* Derselbe Frist-Fallback wie in Karte und Alarmzeile (Review-Befund 29.08.): bei leerem
       frist-Feld (Altbestand, extern geschriebene Daten) wurde die Karte rot markiert, der
       Zaehler in der Erklaerung zaehlte den Vorgang aber nicht mit. */
    const ueberfaellig=liste.filter(e=>{const f=dsFristAuskunftEff(e);return !e.erledigtAm&&f&&dsTageBis(f)<0}).length;
    return (rw?'':dsSchreibSperre())
      +'<div class="ds-erklaerung">Anträge betroffener Personen auf Auskunft, Berichtigung, Löschung, Einschränkung, '
      +'Datenübertragbarkeit oder Widerspruch. Die Antwort ist <strong>unverzüglich, spätestens binnen eines Monats</strong> '
      +'nach Eingang zu erteilen (Art. 12 Abs. 3 DSGVO).'
      +(ueberfaellig?' <strong class="ds-rot">'+ueberfaellig+' '+(ueberfaellig===1?'Vorgang ist':'Vorgänge sind')+' überfällig.</strong>':'')
      +'</div>'
      +'<div class="ds-kopfleiste">'
      +(rw?'<button type="button" class="btn" onclick="window.__dsNeu(\'auskuenfte\')">+ Ersuchen erfassen</button>':'')
      +dsAusgabeHTML('offen')+'</div>'
      +(liste.length?liste.map(dsAuskunftKarteHTML).join(''):'<div class="ds-leer">Noch kein Ersuchen erfasst.</div>');
  }

  /* ── (4) Datenschutzverletzungen (Art. 33/34 DSGVO) ──────────────────────────────────── */
  function dsPanneKarteHTML(e){
    const auf=!!dsOffen[e.id];
    const frist=e.frist||dsFristPanne(e.entdeckt);
    const offeneStunden=(!e.gemeldetAm&&frist)?dsStundenBis(frist):null;
    const brennt=!e.gemeldetAm&&e.meldepflichtig==='ungeprueft'&&frist;
    const kopf='<button type="button" class="ds-kopf" onclick="window.__dsAuf(\'pannen\',\''+escAttr(e.id)+'\')">'
      +'<span class="ds-pfeil">'+(auf?'▾':'▸')+'</span>'
      +'<span class="ds-titel">'+esc((e.beschreibung||'(ohne Beschreibung)').slice(0,90))+'</span>'
      +'<span class="cf-tag '+(e.risiko==='hoch'?'aus':(e.risiko==='mittel'?'mit':'eigen'))+'">Risiko: '+esc(e.risiko||'offen')+'</span>'
      +dsFristStundenHTML(frist,e.gemeldetAm)+'</button>';
    /* Der gefaehrlichste Zustand ueberhaupt: die Meldepflicht ist noch gar nicht geprueft und
       die 72-Stunden-Uhr laeuft bereits. Das muss man sehen, ohne die Karte zu oeffnen. */
    const pruefbanner=brennt
      ?'<div class="ds-warnbanner">Die <strong>Meldepflicht ist noch nicht geprüft</strong>, die 72-Stunden-Frist läuft '
        +(offeneStunden!=null?(offeneStunden<0?'seit '+Math.abs(offeneStunden)+' Stunden ab':'noch '+offeneStunden+' Stunden'):'')
        +'. Nach Art. 33 Abs. 1 DSGVO ist zu melden, sofern die Verletzung <em>nicht</em> voraussichtlich zu keinem Risiko führt – '
        +'die Nichtmeldung ist die begründungsbedürftige Ausnahme.</div>'
      :'';
    if(!auf)return '<div class="ds-karte'+(brennt||(offeneStunden!=null&&offeneStunden<0)?' warnend':'')+'">'+kopf+pruefbanner+'</div>';
    return '<div class="ds-karte offen'+(brennt||(offeneStunden!=null&&offeneStunden<0)?' warnend':'')+'" data-ds-id="'+escAttr(e.id)+'">'+kopf
      +'<div class="ds-koerper">'+pruefbanner
      +'<div class="ds-raster vier">'
      +dsEinzeile('pannen',e.id,'entdeckt','Entdeckt am/um',e.entdeckt,'datetime-local','Ab diesem Zeitpunkt laufen die 72 Stunden des Art. 33 Abs. 1 DSGVO – deshalb mit Uhrzeit.')
      +dsEinzeile('pannen',e.id,'betroffeneZahl','Zahl der betroffenen Personen',e.betroffeneZahl,'text','Schätzung genügt, wenn die genaue Zahl noch offen ist.')
      +dsAuswahl('pannen',e.id,'risiko','Risiko für die betroffenen Personen',e.risiko,[['','— noch nicht bewertet —']].concat(DS_RISIKO))
      +dsAuswahl('pannen',e.id,'meldepflichtig','Meldepflicht nach Art. 33',e.meldepflichtig,DS_MELDEPFLICHT)
      /* Die Frist steht IM Raster als erstes Feld der zweiten Reihe (Nutzerfund 29.08.: sie
         brauchte keine eigene Zeile) - und wie beim Auskunftsersuchen VOR der Meldung, denn erst
         laeuft die Frist, dann wird gemeldet. Der Kalendertermin-Schalter gehoert zur Frist und
         steht direkt unter dem Raster. */
      +'<div class="ds-feld"><label>Frist für die Meldung (72 Stunden ab Entdeckung)</label>'
      +'<div class="ds-fristfeld">'+(frist?esc(dsDeZeit(frist)):'—')+'</div></div>'
      +dsEinzeile('pannen',e.id,'gemeldetAm','Meldung an die Aufsichtsbehörde am',e.gemeldetAm,'date','Erfolgt die Meldung später als 72 Stunden nach Entdeckung, ist die Verzögerung zu begründen.')
      +dsEinzeile('pannen',e.id,'benachrichtigtAm','Benachrichtigung der Betroffenen am',e.benachrichtigtAm,'date','Pflicht bei voraussichtlich hohem Risiko (Art. 34 Abs. 1 DSGVO).')
      +'</div>'
      +dsTerminSchalter('pannen',e)
      +dsText('pannen',e.id,'beschreibung','Art der Verletzung und betroffene Daten',e.beschreibung,4)
      +dsText('pannen',e.id,'massnahmen','Ergriffene und vorgeschlagene Maßnahmen',e.massnahmen,3)
      +(dsDarfSchreiben()?'<div class="ds-kartenfuss">'
        +'<button type="button" class="btn mini danger" onclick="window.__dsWeg(\'pannen\',\''+escAttr(e.id)+'\')">Vorfall löschen</button></div>':'')
      +'</div></div>';
  }
  function dsPannenHTML(){
    const rw=dsDarfSchreiben();
    const liste=dsSichtbar('pannen').slice().sort((a,b)=>String(b.entdeckt||'').localeCompare(String(a.entdeckt||'')));
    const ungeprueft=liste.filter(e=>!e.gemeldetAm&&e.meldepflichtig==='ungeprueft').length;
    return (rw?'':dsSchreibSperre())
      +'<div class="ds-erklaerung">Verletzungen des Schutzes personenbezogener Daten. Die Meldung an die Aufsichtsbehörde '
      +'ist <strong>binnen 72 Stunden ab Kenntnis</strong> zu erstatten (Art. 33 Abs. 1 DSGVO); bei voraussichtlich hohem '
      +'Risiko sind zusätzlich die betroffenen Personen zu benachrichtigen (Art. 34 DSGVO). Auch nicht gemeldete Vorfälle '
      +'sind hier zu dokumentieren – die Dokumentationspflicht des Art. 33 Abs. 5 DSGVO gilt unabhängig von der Meldung.'
      +(ungeprueft?' <strong class="ds-rot">'+ungeprueft+' '+(ungeprueft===1?'Vorfall ist':'Vorfälle sind')+' noch nicht auf Meldepflicht geprüft.</strong>':'')
      +'</div>'
      +'<div class="ds-kopfleiste">'
      +(rw?'<button type="button" class="btn" onclick="window.__dsNeu(\'pannen\')">+ Vorfall erfassen</button>':'')
      +dsAusgabeHTML('offen')+'</div>'
      +(liste.length?liste.map(dsPanneKarteHTML).join(''):'<div class="ds-leer">Kein Vorfall dokumentiert.</div>');
  }

  /* Bibliothek „Nicht aufgenommene Punkte" (29.08.2026, Nutzerwunsch). Sie loest den frueheren
     Papierkorb ab und beantwortet eine Frage mehr: Der Papierkorb zeigte nur, was in DIESEM
     Bestand als entfernt:true gefuehrt war. Punkte, die vor der Reparatur endgueltig geloescht
     wurden - oder die eine spaetere Programmfassung ergaenzt hat -, waren darin unsichtbar und
     liessen sich nicht wieder anlegen. Die Bibliothek geht deshalb von der VORLAGE aus und
     zeigt jeden Punkt, der gerade nicht in der Liste steht, samt Leitfrage. Zwei Herkuenfte,
     ein Knopf:
       - im Bestand als entfernt:true  -> wieder aufnehmen (Inhalte bleiben erhalten)
       - gar nicht im Bestand          -> aus der Vorlage neu anlegen
     Dazu die dritte, seltene Gruppe: entfernte Eintraege OHNE Vorlagen-Entsprechung (Altbestand
     aus einer frueheren Vorlagenfassung). Ohne sie waeren sie fuer immer verborgen. */
  function dsBibliothekHTML(bereich,einzahl,mehrzahl){
    const liste=dsListe(bereich);
    const ausVorlage=(DS_VORLAGEN[bereich]||[]).map(v=>{
      const da=liste.find(e=>e.id===v.id);
      if(da&&!da.entfernt)return null;
      /* Die GESPEICHERTEN Angaben zeigen, die Vorlage nur als Rueckfall: Bei einem entfernten
         Eintrag kommt beim Aufnehmen das zurueck, was das Buero eingetragen hat - stuende hier
         der Vorlagentext, waere ein umbenannter Eintrag nicht wiederzuerkennen (Review 29.08.). */
      return {id:v.id,name:(da&&da.name)||v.name,
        unter:bereich==='tom'?((da&&da.frage)||v.frage||''):((da&&da.zweck)||v.zweck||''),imBestand:!!da};
    }).filter(Boolean);
    const verwaist=liste.filter(e=>e.entfernt&&!dsIstVorlage(bereich,e.id))
      .map(e=>({id:e.id,name:e.name,unter:bereich==='tom'?(e.frage||''):(e.zweck||''),imBestand:true}));
    const fehlend=ausVorlage.concat(verwaist);
    if(!fehlend.length)return '';
    if(!dsZeigeEntfernte)
      return '<div class="ds-papierkorb"><button type="button" class="btn mini light" onclick="window.__dsEntfernteZeigen(true)">'
        +fehlend.length+' nicht aufgenommene '+esc(fehlend.length===1?einzahl:mehrzahl)+' anzeigen</button></div>';
    return '<div class="ds-papierkorb"><div class="ds-bibkopf">'
      +'<button type="button" class="btn mini light" onclick="window.__dsEntfernteZeigen(false)">Ausblenden</button>'
      +'<span class="ds-mini">Diese Punkte gehören zur Vorlage des Programms, stehen aber nicht in Ihrer Liste – '
      +'entfernt oder nie aufgenommen.</span></div>'
      /* Die beiden Herkuenfte sind fachlich verschieden und muessen unterscheidbar sein: ein
         entfernter Eintrag kommt MIT seinen Angaben zurueck, ein fehlender entsteht frisch aus
         der Vorlage. Der pauschale Satz „behalten ihre bisherigen Angaben" war fuer den zweiten
         Fall schlicht falsch (Review 29.08.). */
      +fehlend.map(f=>'<div class="ds-wegzeile"><span><strong>'+esc(f.name||f.id)+'</strong> '
        +(f.imBestand
          ?'<span class="ds-mini">entfernt – kommt mit den bisherigen Angaben zurück</span>'
          :'<span class="ds-mini">neu aus der Vorlage</span>')
        +(f.unter?'<br><span class="ds-mini">'+esc(String(f.unter).slice(0,160))+'</span>':'')+'</span>'
        +(dsDarfSchreiben()?'<button type="button" class="btn mini" onclick="window.__dsAufnehmen(\''+bereich+'\',\''+escAttr(f.id)+'\')">Aufnehmen</button>':'')
        +'</div>').join('')+'</div>';
  }

  /* ── Ausdruck: PDF- und Excel-Ausgaben (25.08.2026) ───────────────────────────────────────
     Ein Verzeichnis nach Art. 30 DSGVO ist kein Bildschirminhalt. Art. 30 Abs. 4 verlangt, dass
     es der Aufsichtsbehoerde AUF ANFRAGE VORGELEGT werden kann - deshalb entstehen hier
     eigenstaendige Dokumente (A4 hoch, Deckblatt, Abschnitte, Fusszeile mit Bueroname und
     Seitenzahl) und nicht die Kopie einer Bildschirmmaske.

     SATZSPIEGEL - der Fallstrick der letzten Runde: eine Tabelle wurde mit 980 pt Spaltensumme
     breiter gebaut als das Blatt, die letzten Spalten lagen ausserhalb des Papiers. Hier gilt
     durchgehend: Blattbreite 595,28 pt minus 2 x 42 pt Rand = 511,28 pt nutzbare Breite. JEDE
     Spaltenaufteilung laeuft vor dem Zeichnen durch dsPdfSpalten() und bricht ab, wenn sie
     nicht passt - lieber eine ehrliche Fehlermeldung als ein abgeschnittenes Nachweisdokument. */
  const DS_PDF_BREITE=595.28;            /* A4 hoch */
  const DS_PDF_HOEHE=841.89;
  const DS_PDF_RAND=42;
  const DS_PDF_SATZ=DS_PDF_BREITE-2*DS_PDF_RAND;    /* 511,28 pt */
  const DS_PDF_FUSS=46;                  /* unterhalb davon beginnt die Fusszeile */
  /* Angabe-Zeilen der Abschnittsdokumente: Bezeichnung links, Inhalt rechts.
     148 + 10 Rinne + 353,28 = 511,28 pt = Satzspiegel. */
  const DS_PDF_LABEL=148, DS_PDF_RINNE=10;
  const DS_PDF_WERT=DS_PDF_SATZ-DS_PDF_LABEL-DS_PDF_RINNE;

  /* Die eingebetteten Standardschriften (Helvetica) koennen WinAnsi. Das ist Latin-1 - Umlaute
     und ß bleiben also erhalten - PLUS ein fest umrissener Vorrat typografischer Zeichen
     (Gedankenstrich, deutsche Anfuehrungszeichen, Aufzaehlungspunkt, Auslassungspunkte,
     Eurozeichen). Auch die bleiben deshalb stehen. Alles ausserhalb dieses Vorrats laesst
     pdf-lib beim Zeichnen werfen und wuerde den ganzen Ausdruck verhindern; solche Zeichen
     werden zuerst auf eine schlichte Entsprechung gebracht und erst im letzten Schritt
     entfernt - ein stillschweigend geschluckter Halbsatz waere in einem Nachweisdokument
     schlimmer als ein gerader Strich. */
  const DS_PDF_ZEICHEN='€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const DS_PDF_FILTER=new RegExp('[^\\n\\x20-\\x7E\\xA1-\\xFF'+DS_PDF_ZEICHEN+']','g');
  function dsPdfText(w){
    return String(w==null?'':w)
      .replace(/\r\n?/g,'\n')
      .replace(/[\u00a0\u2007\u2009\u202f]/g,' ')      /* geschuetzte und schmale Leerzeichen */
      .replace(/[\u200b-\u200d\ufeff]/g,'')             /* unsichtbare Trennhilfen */
      .replace(/[\u2010\u2011\u2012\u2015\u2212]/g,'-')/* Striche ohne Platz in WinAnsi */
      .replace(/[\u2032\u2035]/g,"'").replace(/[\u2033\u2036]/g,'"')
      .replace(/[\u2190-\u21ff\u2794-\u27bf]/g,'->')    /* Pfeile aus eingefuegtem Text */
      .replace(/[\u25a0-\u25ff\u2713\u2714\u2717]/g,'-')/* Kaestchen und Haken */
      .replace(DS_PDF_FILTER,'');
  }
  /* Umbruch auf eine feste Spaltenbreite. Absaetze bleiben Absaetze; ein einzelnes Wort, das
     breiter als die Spalte ist (lange E-Mail-Adresse, Aktenzeichen, URL), wird hart getrennt -
     genau daran laeuft Text sonst ueber den rechten Rand hinaus. */
  function dsPdfZeilen(text,font,groesse,breite){
    const raus=[];
    dsPdfText(text).split('\n').forEach(absatz=>{
      const worte=absatz.split(/\s+/).filter(Boolean);
      if(!worte.length){raus.push('');return}
      let akt='';
      worte.forEach(wort=>{
        let w=wort;
        while(w&&font.widthOfTextAtSize(w,groesse)>breite&&w.length>1){
          let teil=w;
          while(teil.length>1&&font.widthOfTextAtSize(teil,groesse)>breite)teil=teil.slice(0,-1);
          if(akt){raus.push(akt);akt=''}
          raus.push(teil);
          w=w.slice(teil.length);
        }
        if(!w)return;
        const probe=akt?akt+' '+w:w;
        if(akt&&font.widthOfTextAtSize(probe,groesse)>breite){raus.push(akt);akt=w}
        else akt=probe;
      });
      if(akt)raus.push(akt);
    });
    return raus.length?raus:[''];
  }
  /* Messung statt Vertrauen: die Spaltensumme MUSS in den Satzspiegel passen. */
  function dsPdfSpalten(breiten){
    const summe=breiten.reduce((a,b)=>a+b,0);
    if(summe>DS_PDF_SATZ+0.01)
      throw new Error('Spaltensumme '+summe.toFixed(2)+' pt passt nicht in den Satzspiegel von '+DS_PDF_SATZ.toFixed(2)+' pt.');
    return breiten;
  }

  /* Farben erst zur Laufzeit bilden: PDFLib wird nachgeladen und ist beim Auswerten dieses
     Blocks noch nicht zwingend da. */
  function dsPdfFarben(){
    const f=PDFLib.rgb;
    return {blau:f(.12,.31,.47), tinte:f(.10,.14,.18), grau:f(.42,.49,.55),
      linie:f(.78,.84,.89), zart:f(.95,.97,.99), rot:f(.64,.19,.17), gelb:f(.55,.36,.06),
      gruen:f(.16,.42,.27), weiss:f(1,1,1)};
  }

  /* Gemeinsames Blattwerk aller drei PDFs. Die Seitenzahl wird ERST am Schluss gesetzt
     (fussSetzen), weil die Gesamtzahl vorher nicht feststeht - "Seite 3 von 7" ist die Angabe,
     die eine Behoerde bei einem vorgelegten Verzeichnis erwartet. */
  function dsPdfMappe(pdf,reg,fett,F,titel,bueroname){
    const M={seiten:[],seite:null,y:0};
    M.neu=function(){
      M.seite=pdf.addPage([DS_PDF_BREITE,DS_PDF_HOEHE]);
      M.seiten.push(M.seite);
      M.y=DS_PDF_HOEHE-DS_PDF_RAND;
      if(M.seiten.length>1){
        M.seite.drawText(dsPdfText(titel),{x:DS_PDF_RAND,y:M.y-8,size:8,font:reg,color:F.grau});
        M.y-=15;
        M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y},thickness:.5,color:F.linie});
        M.y-=20;
      }
      return M.seite;
    };
    /* Passt der naechste Block nicht mehr aufs Blatt, wird umgebrochen. */
    M.platz=function(hoehe){if(!M.seite||M.y-hoehe<DS_PDF_FUSS)M.neu()};
    M.fussSetzen=function(){
      M.seiten.forEach((s,i)=>{
        s.drawLine({start:{x:DS_PDF_RAND,y:33},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:33},thickness:.45,color:F.linie});
        const links=dsPdfText(bueroname||'');
        const rechts=dsPdfText('Seite '+(i+1)+' von '+M.seiten.length);
        if(links)s.drawText(links,{x:DS_PDF_RAND,y:21,size:7.5,font:reg,color:F.grau});
        s.drawText(rechts,{x:DS_PDF_BREITE-DS_PDF_RAND-reg.widthOfTextAtSize(rechts,7.5),y:21,size:7.5,font:reg,color:F.grau});
      });
    };
    return M;
  }
  /* Fliesstext-Absatz ueber die volle Satzbreite (abzueglich Einzug). */
  function dsPdfAbsatz(M,text,font,groesse,farbe,einzug,abstand){
    const breite=DS_PDF_SATZ-(einzug||0);
    const zh=groesse*1.38;
    dsPdfZeilen(text,font,groesse,breite).forEach(z=>{
      M.platz(zh);
      if(z)M.seite.drawText(z,{x:DS_PDF_RAND+(einzug||0),y:M.y-groesse,size:groesse,font:font,color:farbe});
      M.y-=zh;
    });
    M.y-=(abstand==null?0:abstand);
  }
  /* Eine Pflichtangabe: Bezeichnung links, Inhalt rechts. Fehlt der Inhalt, steht das SICHTBAR
     da ("— keine Angabe —") - ein leeres Feld sieht sonst aus wie eine beantwortete Zeile. */
  function dsPdfAngabe(M,reg,fett,F,label,wert){
    const leer=!String(wert==null?'':wert).trim();
    const text=leer?'— keine Angabe —':wert;
    const lz=dsPdfZeilen(label,fett,9,DS_PDF_LABEL);
    const wz=dsPdfZeilen(text,reg,9.5,DS_PDF_WERT);
    const hoehe=Math.max(lz.length*12.4,wz.length*13.1)+6;
    M.platz(hoehe);
    const oben=M.y;
    lz.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND,y:oben-9-(i*12.4),size:9,font:fett,color:F.blau}));
    wz.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND+DS_PDF_LABEL+DS_PDF_RINNE,y:oben-9.5-(i*13.1),size:9.5,font:reg,
      color:leer?F.rot:F.tinte}));
    M.y=oben-hoehe;
  }
  /* Deckblattzeile: dieselbe Aufteilung, aber ohne Rot-Markierung - auf dem Deckblatt ist eine
     fehlende Angabe (z. B. kein bestellter Datenschutzbeauftragter) haeufig richtig. */
  function dsPdfKopfzeile(M,reg,fett,F,label,wert,ersatz){
    const text=String(wert==null?'':wert).trim()||(ersatz||'— nicht angegeben —');
    const lz=dsPdfZeilen(label,fett,9,DS_PDF_LABEL);
    const wz=dsPdfZeilen(text,reg,9.5,DS_PDF_WERT);
    const hoehe=Math.max(lz.length*12.4,wz.length*13.1)+5;
    M.platz(hoehe);
    const oben=M.y;
    lz.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND,y:oben-9-(i*12.4),size:9,font:fett,color:F.grau}));
    wz.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND+DS_PDF_LABEL+DS_PDF_RINNE,y:oben-9.5-(i*13.1),size:9.5,font:reg,color:F.tinte}));
    M.y=oben-hoehe;
  }
  /* Abschnittsueberschrift mit laufender Nummer und Trennlinie. */
  function dsPdfAbschnitt(M,reg,fett,F,nummer,name,marke){
    const zeilen=dsPdfZeilen(nummer+'  '+(name||'(ohne Bezeichnung)'),fett,13,DS_PDF_SATZ);
    M.platz(zeilen.length*17+30);
    M.y-=6;
    zeilen.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND,y:M.y-13-(i*17),size:13,font:fett,color:F.blau}));
    M.y-=zeilen.length*17+3;
    if(marke){
      M.seite.drawText(dsPdfText(marke),{x:DS_PDF_RAND,y:M.y-8,size:8,font:reg,color:F.gelb});
      M.y-=12;
    }
    M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y},thickness:.8,color:F.blau});
    M.y-=11;
  }
  /* Bueroname der Fusszeile. Quellen wie officeCompanyFooterName() im Qualifikationsmanager,
     ergaenzt um die im Kopf eingetragene verantwortliche Stelle: in DIESEM Dokument ist sie die
     Absenderin, und sie muss nicht mit dem Briefkopf identisch sein (Art. 4 Nr. 7 DSGVO). */
  async function dsBueroName(){
    const kopf=String((((dsStand||{}).verantwortlicher)||{}).name||'').trim();
    if(kopf)return kopf;
    if(dsProfilVorschlag.name)return dsProfilVorschlag.name;
    try{
      let p=(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function')
        ?await window.__officeProfile.fetchProfile():null;
      p=p||window.officeProfile||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
      const n=p&&(p.companyName||p.company||p.name);
      if(n)return String(n).trim();
    }catch(_e){}
    try{return String((window.OFFICE&&window.OFFICE.name)||'').trim()}catch(_e){return ''}
  }
  function dsJetztDe(){
    try{return new Date().toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}
    catch(_e){return dsDe(dsHeute())}
  }
  /* Die Pflichtangaben des Art. 30 Abs. 1 in der Reihenfolge der Vorschrift - einmal definiert,
     von PDF und Excel gemeinsam genutzt, damit beide Ausgaben nie auseinanderlaufen. */
  const DS_VVT_SPALTEN=[
    ['name','Bezeichnung der Verarbeitungstätigkeit'],
    ['zweck','Zweck der Verarbeitung (Art. 30 Abs. 1 lit. b)'],
    ['rechtsgrundlage','Rechtsgrundlage'],
    ['betroffene','Kategorien betroffener Personen (lit. c)'],
    ['daten','Kategorien personenbezogener Daten (lit. c)'],
    ['empfaenger','Empfänger oder Kategorien von Empfängern (lit. d)'],
    ['drittland','Übermittlung in ein Drittland (lit. e)'],
    ['frist','Löschfristen (lit. f)'],
    ['tom','Technische und organisatorische Maßnahmen (lit. g)']
  ];

  /* ── (A) Verzeichnis von Verarbeitungstaetigkeiten als PDF ────────────────────────────── */
  async function dsVvtPdfBytes(){
    const {PDFDocument,StandardFonts}=PDFLib;
    const pdf=await PDFDocument.create();
    const reg=await pdf.embedFont(StandardFonts.Helvetica);
    const fett=await pdf.embedFont(StandardFonts.HelveticaBold);
    const F=dsPdfFarben();
    const v=(dsStand&&dsStand.verantwortlicher)||{};
    const liste=dsSichtbar('vvt');          /* entfernt:true erscheint NICHT im Ausdruck */
    const buero=await dsBueroName();
    const titel='Verzeichnis von Verarbeitungstätigkeiten';
    const M=dsPdfMappe(pdf,reg,fett,F,titel,buero);

    /* --- Deckblatt --- */
    M.neu();
    M.y-=42;
    dsPdfAbsatz(M,titel,fett,22,F.blau,0,4);
    dsPdfAbsatz(M,'Verzeichnis nach Art. 30 Abs. 1 DSGVO',reg,11.5,F.grau,0,26);
    M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y},thickness:1.4,color:F.blau});
    M.y-=24;
    dsPdfKopfzeile(M,reg,fett,F,'Verantwortliche Stelle',v.name);
    dsPdfKopfzeile(M,reg,fett,F,'Gesetzliche Vertretung',v.vertreter);
    dsPdfKopfzeile(M,reg,fett,F,'Anschrift',v.anschrift);
    dsPdfKopfzeile(M,reg,fett,F,'Datenschutzbeauftragte/r',v.dsb,'— nicht bestellt / nicht angegeben —');
    dsPdfKopfzeile(M,reg,fett,F,'Kontakt der/des Datenschutzbeauftragten',v.dsbKontakt,'— nicht angegeben —');
    dsPdfKopfzeile(M,reg,fett,F,'Zuständige Aufsichtsbehörde',v.aufsichtsbehoerde);
    dsPdfKopfzeile(M,reg,fett,F,'Stand dieser Fassung',v.stand?dsDe(v.stand):'','— kein Stand eingetragen —');
    dsPdfKopfzeile(M,reg,fett,F,'Umfang',liste.length+(liste.length===1?' Verarbeitungstätigkeit':' Verarbeitungstätigkeiten'));
    dsPdfKopfzeile(M,reg,fett,F,'Ausdruck erstellt am',dsJetztDe());
    M.y-=20;
    M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y},thickness:.5,color:F.linie});
    M.y-=16;
    dsPdfAbsatz(M,'Dieses Verzeichnis wird nach Art. 30 Abs. 4 DSGVO der Aufsichtsbehörde auf Anfrage zur Verfügung '
      +'gestellt. Es beschreibt die Verarbeitungstätigkeiten des Büros zum oben genannten Stand. Angaben, die noch '
      +'nicht gemacht wurden, sind im Text ausdrücklich als fehlend gekennzeichnet und nicht etwa leer gelassen.',
      reg,9,F.grau,0,0);

    /* --- Je Verarbeitungstaetigkeit ein Abschnitt, jeweils auf neuer Seite --- */
    liste.forEach((e,i)=>{
      M.neu();
      const marke=(e.vomProgramm&&!e.geprueft)?'Vorschlag des Programms – vom Büro noch nicht geprüft':'';
      dsPdfAbschnitt(M,reg,fett,F,String(i+1)+'.',e.name,marke);
      DS_VVT_SPALTEN.forEach(sp=>{
        if(sp[0]==='name')return;                 /* steht bereits in der Ueberschrift */
        dsPdfAngabe(M,reg,fett,F,sp[1],e[sp[0]]);
      });
    });
    if(!liste.length){
      M.neu();
      dsPdfAbschnitt(M,reg,fett,F,'','Keine Verarbeitungstätigkeit erfasst','');
      dsPdfAbsatz(M,'In diesem Verzeichnis ist derzeit keine Verarbeitungstätigkeit eingetragen. Ein leeres Verzeichnis '
        +'genügt der Pflicht aus Art. 30 Abs. 1 DSGVO nicht.',reg,9.5,F.rot,0,0);
    }
    M.fussSetzen();
    return await pdf.save({useObjectStreams:false});
  }

  /* ── (B) Technische und organisatorische Massnahmen als PDF ───────────────────────────── */
  async function dsTomPdfBytes(){
    const {PDFDocument,StandardFonts}=PDFLib;
    const pdf=await PDFDocument.create();
    const reg=await pdf.embedFont(StandardFonts.Helvetica);
    const fett=await pdf.embedFont(StandardFonts.HelveticaBold);
    const F=dsPdfFarben();
    const v=(dsStand&&dsStand.verantwortlicher)||{};
    const liste=dsSichtbar('tom');
    const buero=await dsBueroName();
    const titel='Technische und organisatorische Maßnahmen';
    const M=dsPdfMappe(pdf,reg,fett,F,titel,buero);
    /* Der gefaehrlichste Ausdruck waere einer, in dem ein unbeantworteter Punkt aussieht wie ein
       erledigter. Deshalb hat der leere Status hier einen eigenen, ausgeschriebenen Text und
       eine eigene Farbe - und die Zahl der offenen Punkte steht schon auf dem Deckblatt. */
    const statusText=s=>s==='umgesetzt'?'umgesetzt'
      :s==='teilweise'?'teilweise umgesetzt'
      :s==='nicht'?'nicht umgesetzt'
      :s==='na'?'nicht anwendbar'
      :'noch nicht beantwortet';
    const statusFarbe=s=>s==='umgesetzt'?F.gruen:s==='teilweise'?F.gelb:s==='nicht'?F.rot:s==='na'?F.grau:F.rot;
    const offen=liste.filter(e=>!e.stand).length;

    M.neu();
    M.y-=42;
    dsPdfAbsatz(M,titel,fett,22,F.blau,0,4);
    dsPdfAbsatz(M,'Nachweis der Sicherheit der Verarbeitung nach Art. 32 DSGVO',reg,11.5,F.grau,0,26);
    M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y},thickness:1.4,color:F.blau});
    M.y-=24;
    dsPdfKopfzeile(M,reg,fett,F,'Verantwortliche Stelle',v.name);
    dsPdfKopfzeile(M,reg,fett,F,'Anschrift',v.anschrift);
    dsPdfKopfzeile(M,reg,fett,F,'Datenschutzbeauftragte/r',v.dsb,'— nicht bestellt / nicht angegeben —');
    dsPdfKopfzeile(M,reg,fett,F,'Stand dieser Fassung',v.stand?dsDe(v.stand):'','— kein Stand eingetragen —');
    dsPdfKopfzeile(M,reg,fett,F,'Umfang',liste.length+(liste.length===1?' Maßnahme':' Maßnahmen'));
    dsPdfKopfzeile(M,reg,fett,F,'Ausdruck erstellt am',dsJetztDe());
    M.y-=18;
    if(offen){
      const hinweis='Achtung: '+offen+(offen===1?' Punkt ist':' Punkte sind')+' noch nicht beantwortet. '
        +'Diese Punkte sind im Text als „noch nicht beantwortet“ ausgewiesen und stellen keinen Nachweis dar.';
      const zeilen=dsPdfZeilen(hinweis,fett,9.5,DS_PDF_SATZ-18);
      const hoehe=zeilen.length*13.5+14;
      M.platz(hoehe);
      M.seite.drawRectangle({x:DS_PDF_RAND,y:M.y-hoehe,width:DS_PDF_SATZ,height:hoehe,color:PDFLib.rgb(.99,.94,.93)});
      M.seite.drawRectangle({x:DS_PDF_RAND,y:M.y-hoehe,width:3,height:hoehe,color:F.rot});
      zeilen.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND+12,y:M.y-16-(i*13.5),size:9.5,font:fett,color:F.rot}));
      M.y-=hoehe+14;
    }else{
      dsPdfAbsatz(M,'Alle aufgeführten Punkte sind bewertet.',fett,9.5,F.gruen,0,14);
    }
    dsPdfAbsatz(M,'Die Maßnahmen sind nach Vertraulichkeit, Integrität, Verfügbarkeit und Verfahren gegliedert. '
      +'Zu jedem Punkt sind die Leitfrage, der Umsetzungsstand und die Beschreibung der tatsächlich getroffenen '
      +'Maßnahme angegeben.',reg,9,F.grau,0,0);

    /* --- Gruppen --- */
    const gruppen=DS_TOM_GRUPPEN.concat(liste.map(e=>e.gruppe).filter(g=>DS_TOM_GRUPPEN.indexOf(g)<0));
    let ersteGruppe=true;
    gruppen.forEach(g=>{
      const teil=liste.filter(e=>e.gruppe===g);
      if(!teil.length)return;
      if(ersteGruppe){M.neu();ersteGruppe=false}
      dsPdfAbschnitt(M,reg,fett,F,'',g,teil.filter(e=>!e.stand).length
        ? teil.filter(e=>!e.stand).length+' von '+teil.length+' Punkten noch nicht beantwortet' : '');
      teil.forEach(e=>{
        const nz=dsPdfZeilen(e.name||'(ohne Bezeichnung)',fett,10.5,DS_PDF_SATZ-150);
        const st=dsPdfText(statusText(e.stand));
        M.platz(nz.length*14+16);
        const oben=M.y;
        nz.forEach((z,i)=>M.seite.drawText(z,{x:DS_PDF_RAND,y:oben-10.5-(i*14),size:10.5,font:fett,color:F.tinte}));
        M.seite.drawText(st,{x:DS_PDF_BREITE-DS_PDF_RAND-fett.widthOfTextAtSize(st,9),y:oben-10.5,size:9,font:fett,
          color:statusFarbe(e.stand)});
        M.y=oben-nz.length*14-4;
        if(e.frage)dsPdfAbsatz(M,'Leitfrage: '+e.frage,reg,8.8,F.grau,12,2);
        dsPdfAbsatz(M,String(e.beschreibung||'').trim()||'— keine Beschreibung hinterlegt —',
          reg,9.3,String(e.beschreibung||'').trim()?F.tinte:F.rot,12,6);
        M.platz(8);
        M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y+3},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y+3},thickness:.4,color:F.linie});
        M.y-=8;
      });
    });
    if(!liste.length){
      M.neu();
      dsPdfAbschnitt(M,reg,fett,F,'','Keine Maßnahme erfasst','');
      dsPdfAbsatz(M,'Es ist derzeit keine technische oder organisatorische Maßnahme dokumentiert.',reg,9.5,F.rot,0,0);
    }
    M.fussSetzen();
    return await pdf.save({useObjectStreams:false});
  }

  /* ── (C) Offene Vorgaenge als kurzes PDF (fuer die Besprechung) ───────────────────────── */
  async function dsOffenPdfBytes(){
    const {PDFDocument,StandardFonts}=PDFLib;
    const pdf=await PDFDocument.create();
    const reg=await pdf.embedFont(StandardFonts.Helvetica);
    const fett=await pdf.embedFont(StandardFonts.HelveticaBold);
    const F=dsPdfFarben();
    const buero=await dsBueroName();
    const titel='Datenschutz – offene Vorgänge';
    const M=dsPdfMappe(pdf,reg,fett,F,titel,buero);
    /* Zwei Tabellen, zwei Spaltenmasse - beide auf 511,28 pt gerechnet und vor dem Zeichnen
       gegen den Satzspiegel geprueft (dsPdfSpalten). */
    const SP_A=dsPdfSpalten([64,130,96,56,165.28]);          /* Auskuenfte: 511,28 pt */
    const SP_P=dsPdfSpalten([92,168,52,88,111.28]);          /* Pannen:     511,28 pt */
    const KOPF_A=['Eingang','Betroffene Person','Art des Ersuchens','Kanal','Frist (Art. 12 Abs. 3)'];
    const KOPF_P=['Entdeckt','Kurzbeschreibung','Risiko','Meldepflicht','Frist (72 h, Art. 33 Abs. 1)'];

    const auskuenfte=dsSichtbar('auskuenfte').filter(e=>!e.erledigtAm)
      .slice().sort((a,b)=>String(dsFristAuskunftEff(a)||'9999').localeCompare(String(dsFristAuskunftEff(b)||'9999')));
    const pannen=dsSichtbar('pannen').filter(e=>!e.gemeldetAm)
      .slice().sort((a,b)=>String(a.frist||dsFristPanne(a.entdeckt)||'9999').localeCompare(String(b.frist||dsFristPanne(b.entdeckt)||'9999')));

    M.neu();
    dsPdfAbsatz(M,titel,fett,17,F.blau,0,2);
    dsPdfAbsatz(M,'Stand '+dsJetztDe()+' · '+auskuenfte.length+(auskuenfte.length===1?' offenes Auskunftsersuchen':' offene Auskunftsersuchen')
      +' · '+pannen.length+(pannen.length===1?' ungemeldeter Vorfall':' ungemeldete Vorfälle'),reg,9,F.grau,0,8);
    /* Diese Liste nennt Namen betroffener Personen und Vorfaelle. Wer sie ausdruckt, nimmt sie
       mit aus dem Haus - deshalb steht der Hinweis auf dem Blatt und nicht nur im Programm. */
    dsPdfAbsatz(M,'Enthält personenbezogene Daten – vertraulich behandeln und nach der Besprechung vernichten.',
      reg,8.2,F.rot,0,12);

    function tabelle(ueberschrift,spalten,kopf,zeilen,leerText){
      /* Ueberschrift, Spaltenkoepfe und mindestens eine Zeile gehoeren zusammen - sonst stuende
         die Ueberschrift allein am Seitenfuss. */
      M.platz(96);
      dsPdfAbschnitt(M,reg,fett,F,'',ueberschrift,'');
      /* Kopfzeile */
      const kh=20;
      M.platz(kh+18);
      M.seite.drawRectangle({x:DS_PDF_RAND,y:M.y-kh,width:DS_PDF_SATZ,height:kh,color:F.zart});
      let x=DS_PDF_RAND;
      kopf.forEach((h,i)=>{
        dsPdfZeilen(h,fett,7.6,spalten[i]-8).slice(0,2).forEach((z,k)=>
          M.seite.drawText(z,{x:x+4,y:M.y-9-(k*8.4),size:7.6,font:fett,color:F.blau}));
        if(i>0)M.seite.drawLine({start:{x:x,y:M.y},end:{x:x,y:M.y-kh},thickness:.4,color:F.linie});
        x+=spalten[i];
      });
      M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y-kh},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y-kh},thickness:.7,color:F.linie});
      M.y-=kh;
      if(!zeilen.length){
        M.platz(24);
        M.seite.drawText(dsPdfText(leerText),{x:DS_PDF_RAND+4,y:M.y-13,size:9,font:reg,color:F.gruen});
        M.y-=24;
        return;
      }
      zeilen.forEach((zeile,nr)=>{
        const saetze=zeile.werte.map((w,i)=>dsPdfZeilen(w,i===1?fett:reg,8.2,spalten[i]-8));
        const hoehe=Math.max(20,saetze.reduce((m,l)=>Math.max(m,l.length),1)*10+9);
        if(M.y-hoehe<DS_PDF_FUSS){
          M.neu();
          /* Kopfwiederholung nach dem Umbruch: eine Tabelle ohne Spaltenkoepfe ist auf der
             Folgeseite nicht mehr lesbar. */
          M.seite.drawRectangle({x:DS_PDF_RAND,y:M.y-kh,width:DS_PDF_SATZ,height:kh,color:F.zart});
          let xx=DS_PDF_RAND;
          kopf.forEach((h,i)=>{
            dsPdfZeilen(h,fett,7.6,spalten[i]-8).slice(0,2).forEach((z,k)=>
              M.seite.drawText(z,{x:xx+4,y:M.y-9-(k*8.4),size:7.6,font:fett,color:F.blau}));
            if(i>0)M.seite.drawLine({start:{x:xx,y:M.y},end:{x:xx,y:M.y-kh},thickness:.4,color:F.linie});
            xx+=spalten[i];
          });
          M.seite.drawLine({start:{x:DS_PDF_RAND,y:M.y-kh},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:M.y-kh},thickness:.7,color:F.linie});
          M.y-=kh;
        }
        const oben=M.y, unten=M.y-hoehe;
        if(nr%2===1)M.seite.drawRectangle({x:DS_PDF_RAND,y:unten,width:DS_PDF_SATZ,height:hoehe,color:PDFLib.rgb(.985,.99,.995)});
        if(zeile.spaet)M.seite.drawRectangle({x:DS_PDF_RAND,y:unten,width:2.5,height:hoehe,color:F.rot});
        let cx=DS_PDF_RAND;
        saetze.forEach((ls,i)=>{
          ls.forEach((z,k)=>M.seite.drawText(z,{x:cx+5,y:oben-11-(k*10),size:8.2,font:i===1?fett:reg,
            color:(i===4&&zeile.spaet)?F.rot:F.tinte}));
          if(i>0)M.seite.drawLine({start:{x:cx,y:oben},end:{x:cx,y:unten},thickness:.3,color:F.linie});
          cx+=spalten[i];
        });
        M.seite.drawLine({start:{x:DS_PDF_RAND,y:unten},end:{x:DS_PDF_BREITE-DS_PDF_RAND,y:unten},thickness:.4,color:F.linie});
        M.y=unten;
      });
      M.y-=14;
    }

    /* Klartext statt Farbcode: der Ausdruck wird auch schwarz-weiss gelesen. */
    function restTage(frist){
      if(!frist)return 'Frist offen – Eingangsdatum fehlt';
      const t=dsTageBis(frist);
      if(t<0)return 'ÜBERFÄLLIG seit '+Math.abs(t)+(Math.abs(t)===1?' Tag':' Tagen')+' (war '+dsDe(frist)+')';
      if(t===0)return 'heute fällig ('+dsDe(frist)+')';
      return 'noch '+t+(t===1?' Tag':' Tage')+' – bis '+dsDe(frist);
    }
    function restStunden(frist){
      if(!frist)return 'Frist offen – Entdeckungszeitpunkt fehlt';
      const h=dsStundenBis(frist);
      if(h===null)return 'Frist offen';
      if(h<0)return 'ÜBERFÄLLIG seit '+Math.abs(h)+(Math.abs(h)===1?' Stunde':' Stunden');
      return 'noch '+h+(h===1?' Stunde':' Stunden')+' – bis '+dsDeZeit(frist);
    }
    const meldeText=w=>w==='ja'?'ja – meldepflichtig':w==='nein'?'nein – nicht meldepflichtig':'NOCH NICHT GEPRÜFT';

    tabelle('Auskunftsersuchen und andere Betroffenenrechte (Art. 15 ff. DSGVO)',SP_A,KOPF_A,
      auskuenfte.map(e=>{
        const frist=dsFristAuskunftEff(e);
        const mon=+(e.verlaengerung||0);
        /* Der Ausdruck geht der Aufsichtsbehoerde vor: eine verlaengerte Frist ohne den Vermerk
           „verlaengert" saehe dort aus wie eine falsch gerechnete Monatsfrist. */
        return {spaet:!!(frist&&dsTageBis(frist)<0),
          werte:[dsDe(e.eingang),e.betroffene||'(ohne Namen)',e.art||'',e.kanal||'',
            restTage(frist)+(mon?(' · um '+mon+(mon===1?' Monat':' Monate')+' verlängert'
              +(e.verlaengertAm?', mitgeteilt am '+dsDe(e.verlaengertAm):', Mitteilung nicht vermerkt')):'')]};
      }),'Kein offenes Auskunftsersuchen.');

    tabelle('Datenschutzverletzungen ohne Meldung (Art. 33 DSGVO)',SP_P,KOPF_P,
      pannen.map(e=>{
        const frist=e.frist||dsFristPanne(e.entdeckt);
        const h=frist?dsStundenBis(frist):null;
        return {spaet:!!(h!==null&&h<0)||e.meldepflichtig==='ungeprueft',
          werte:[dsDeZeit(e.entdeckt),String(e.beschreibung||'(ohne Beschreibung)').slice(0,220),
            e.risiko||'offen',meldeText(e.meldepflichtig),restStunden(frist)]};
      }),'Kein ungemeldeter Vorfall.');

    M.fussSetzen();
    return await pdf.save({useObjectStreams:false});
  }

  /* ── (D) Verzeichnis als Excel-Arbeitsmappe ───────────────────────────────────────────────
     Zwei Blaetter: "Verzeichnis" mit einer Zeile je Verarbeitungstaetigkeit (Spalten = die
     Pflichtangaben des Art. 30 Abs. 1) und "Verantwortlicher" mit den Kopfdaten. Ein Buero, das
     die Angaben in die eigene Dokumentation uebernimmt, braucht beides. Aufbau wie
     financeBookingListXlsxBytes(): STORE-ZIP ueber phase4ZipStore, reine inlineStr-Zellen. */
  function dsVvtXlsxBytes(){
    if(typeof phase4ZipStore!=='function')throw new Error('Excel-Baustein nicht verfügbar.');
    const enc=new TextEncoder();
    const xml=w=>String(w==null?'':w).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
    const sp=i=>{let s='';i++;while(i>0){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
    const zelle=(r,c,w,stil)=>'<c r="'+sp(c)+r+'" s="'+(stil||0)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(w)+'</t></is></c>';
    const blatt=(zeilen,spaltenXml)=>'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+(spaltenXml||'')
      +'<sheetData>'+zeilen.map((zeile,ri)=>'<row r="'+(ri+1)+'">'
        +zeile.map((w,ci)=>zelle(ri+1,ci,w,ri===0?1:0)).join('')+'</row>').join('')+'</sheetData></worksheet>';

    const liste=dsSichtbar('vvt');          /* entfernt:true bleibt auch hier aussen vor */
    const kopf=['Nr.'].concat(DS_VVT_SPALTEN.map(s=>s[1])).concat(['Herkunft der Zeile']);
    const zeilen=[kopf];
    liste.forEach((e,i)=>{
      zeilen.push([String(i+1)].concat(DS_VVT_SPALTEN.map(s=>String(e[s[0]]||'')))
        .concat([e.vomProgramm?(e.geprueft?'Vorschlag des Programms, vom Büro geprüft':'Vorschlag des Programms, NOCH NICHT GEPRÜFT'):'vom Büro selbst erfasst']));
    });
    const breiten='<cols><col min="1" max="1" width="5" customWidth="1"/><col min="2" max="2" width="34" customWidth="1"/>'
      +'<col min="3" max="10" width="52" customWidth="1"/><col min="11" max="11" width="34" customWidth="1"/></cols>';

    const v=(dsStand&&dsStand.verantwortlicher)||{};
    const kopfZeilen=[['Angabe','Inhalt'],
      ['Verantwortliche Stelle',v.name||''],['Gesetzliche Vertretung',v.vertreter||''],['Anschrift',v.anschrift||''],
      ['Datenschutzbeauftragte/r',v.dsb||''],['Kontakt der/des Datenschutzbeauftragten',v.dsbKontakt||''],
      ['Zuständige Aufsichtsbehörde',v.aufsichtsbehoerde||''],['Stand dieser Fassung',v.stand?dsDe(v.stand):''],
      ['Anzahl Verarbeitungstätigkeiten',String(liste.length)],['Ausdruck erstellt am',dsJetztDe()]];
    const kopfBreiten='<cols><col min="1" max="1" width="42" customWidth="1"/><col min="2" max="2" width="70" customWidth="1"/></cols>';

    const ct='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      +'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      +'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      +'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      +'<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      +'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      +'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const wb='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
      +'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      +'<sheet name="Verzeichnis" sheetId="1" r:id="rId1"/><sheet name="Verantwortlicher" sheetId="2" r:id="rId2"/></sheets></workbook>';
    const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      +'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
      +'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>'
      +'<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    const styles='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      +'<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      +'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      +'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      +'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      +'<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>'
      +'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'
      +'</styleSheet>';
    return phase4ZipStore([
      {name:'[Content_Types].xml',data:enc.encode(ct)},
      {name:'_rels/.rels',data:enc.encode(rootRels)},
      {name:'xl/workbook.xml',data:enc.encode(wb)},
      {name:'xl/_rels/workbook.xml.rels',data:enc.encode(wbRels)},
      {name:'xl/styles.xml',data:enc.encode(styles)},
      {name:'xl/worksheets/sheet1.xml',data:enc.encode(blatt(zeilen,breiten))},
      {name:'xl/worksheets/sheet2.xml',data:enc.encode(blatt(kopfZeilen,kopfBreiten))}
    ]);
  }

  /* Dateiname ueber die Vorlagenmechanik der Software (__fnTplName); __fnFinal verhindert, dass
     der a[download]-Interceptor den fertigen Namen ein zweites Mal durch die Vorlage schickt. */
  function dsAusgabeDatei(bytes,mime,vorlageId,ersatzname,endung){
    let name='';
    try{if(typeof window.__fnTplName==='function')name=window.__fnTplName(vorlageId,{})}catch(_e){}
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([bytes],{type:mime}));
    a.download=(name||ersatzname)+endung;
    a.__fnFinal=true;
    document.body.appendChild(a);
    a.click();
    setTimeout(()=>{try{URL.revokeObjectURL(a.href)}catch(_e){}a.remove()},1500);
  }
  /* Die Knopfleiste haengt an dsDarfLesen(), NICHT an dsDarfSchreiben(): wer die Dokumentation
     einsehen darf, darf sie auch vorlegen - ausdrucken aendert nichts am Datensatz. */
  function dsAusgabeHTML(bereich){
    const knopf=(was,label,titel)=>'<button type="button" class="btn mini light" title="'+escAttr(titel)+'" '
      +'onclick="window.__dsAusgabe(\''+was+'\')">'+esc(label)+'</button>';
    let knoepfe='';
    if(bereich==='vvt')knoepfe=knopf('vvtPdf','Verzeichnis als PDF','A4 hoch: Deckblatt mit Verantwortlichem und Aufsichtsbehörde, danach je Verarbeitungstätigkeit ein Abschnitt mit allen Pflichtangaben des Art. 30 Abs. 1 DSGVO.')
      +knopf('vvtXlsx','Verzeichnis als Excel','Eine Zeile je Verarbeitungstätigkeit, Spalten wie die Pflichtangaben – zur Übernahme in die eigene Dokumentation.');
    else if(bereich==='tom')knoepfe=knopf('tomPdf','TOM-Dokumentation als PDF','A4 hoch, nach Gruppen: Leitfrage, Umsetzungsstand und Beschreibung je Punkt. Unbeantwortete Punkte werden ausdrücklich als solche ausgewiesen.');
    else knoepfe=knopf('offenPdf','Offene Vorgänge als PDF','Kurzliste der Auskunftsersuchen und Datenpannen mit laufender Frist – für die Besprechung.');
    return '<div class="ds-ausgabe"><span class="ds-ausgabetitel">Zum Vorlegen</span>'+knoepfe+'</div>';
  }
  window.__dsAusgabe=async function(was){
    if(!dsDarfLesen())return;
    if(was!=='vvtXlsx'&&typeof PDFLib==='undefined'){toast('PDF-Bibliothek nicht geladen.');return}
    try{
      if(was==='vvtPdf')
        dsAusgabeDatei(await dsVvtPdfBytes(),'application/pdf','datenschutzVerzeichnisPdf','Verzeichnis von Verarbeitungstaetigkeiten','.pdf');
      else if(was==='vvtXlsx')
        dsAusgabeDatei(dsVvtXlsxBytes(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','datenschutzVerzeichnisXlsx','Verzeichnis von Verarbeitungstaetigkeiten','.xlsx');
      else if(was==='tomPdf')
        dsAusgabeDatei(await dsTomPdfBytes(),'application/pdf','datenschutzTomPdf','Technische und organisatorische Massnahmen','.pdf');
      else
        dsAusgabeDatei(await dsOffenPdfBytes(),'application/pdf','datenschutzOffenPdf','Datenschutz offene Vorgaenge','.pdf');
      toast('Ausgabe erstellt.');
    }catch(e){
      console.error(e);
      toast('Ausgabe fehlgeschlagen: '+String((e&&e.message)||e).slice(0,180));
    }
  };

  /* ── Reiter, Unterreiter und Neuzeichnen ─────────────────────────────────────────────── */
  function dsSegHTML(){
    const knopf=(id,label,zahl,rot)=>'<button type="button" class="'+(dsUnter===id?'active':'')+'" '
      +'onclick="window.__dsUnter(\''+id+'\')">'+esc(label)
      +(zahl?'<span class="ds-zahl'+(rot?' rot':'')+'">'+zahl+'</span>':'')+'</button>';
    const offeneAuskuenfte=dsSichtbar('auskuenfte').filter(e=>!e.erledigtAm).length;
    const offenePannen=dsSichtbar('pannen').filter(e=>!e.gemeldetAm).length;
    return '<div class="ds-segzeile"><div class="adm-seg ds-seg">'
      +knopf('kopf','Verantwortlicher',0,false)
      +knopf('vvt','Verzeichnis (Art. 30)',dsSichtbar('vvt').length,false)
      +knopf('tom','TOM (Art. 32)',dsSichtbar('tom').filter(e=>!e.stand).length,true)
      +knopf('auskuenfte','Auskunftsersuchen (Art. 15)',offeneAuskuenfte,false)
      +knopf('pannen','Datenpannen (Art. 33)',offenePannen,true)
      +'</div></div>';
  }
  /* Eine Warnzeile ueber allen Unterreitern: was fristgebunden ist, darf nicht davon abhaengen,
     welchen Unterreiter jemand gerade offen hat. */
  function dsAlarmHTML(){
    const teile=[];
    /* Wirksame Frist, sonst meldete die Alarmzeile ein verlaengertes Ersuchen als ueberfaellig,
       waehrend die Karte darunter noch Tage uebrig zeigt (vom Pruefstein gefunden). */
    const ausk=dsSichtbar('auskuenfte').filter(e=>{const f=dsFristAuskunftEff(e);return !e.erledigtAm&&f&&dsTageBis(f)<0}).length;
    if(ausk)teile.push(ausk+' '+(ausk===1?'Auskunftsersuchen ist':'Auskunftsersuchen sind')+' überfällig');
    const pannenOffen=dsSichtbar('pannen').filter(e=>!e.gemeldetAm&&e.meldepflichtig==='ungeprueft').length;
    if(pannenOffen)teile.push(pannenOffen+' '+(pannenOffen===1?'Datenpanne ist':'Datenpannen sind')+' noch nicht auf Meldepflicht geprüft');
    const pannenSpaet=dsSichtbar('pannen').filter(e=>{
      const f=e.frist||dsFristPanne(e.entdeckt);
      return !e.gemeldetAm&&f&&dsStundenBis(f)<0;
    }).length;
    if(pannenSpaet)teile.push(pannenSpaet+' '+(pannenSpaet===1?'Meldefrist ist':'Meldefristen sind')+' abgelaufen');
    if(!teile.length)return '';
    return '<div class="ds-alarm">'+esc(teile.join(' · '))+'</div>';
  }
  function dsZeichnen(body){
    const ziel=body||tabWirt();
    if(!ziel)return;
    const inhalt=dsUnter==='kopf'?dsKopfHTML()
      :dsUnter==='tom'?dsTomHTML()
      :dsUnter==='auskuenfte'?dsAuskunftHTML()
      :dsUnter==='pannen'?dsPannenHTML()
      :dsVvtHTML();
    ziel.innerHTML='<div class="ds-schale">'+dsAlarmHTML()+dsSegHTML()+'<div class="ds-bereich">'+inhalt+'</div></div>';
  }
  async function renderDatenschutzTab(body){
    body.innerHTML='<p>Lade …</p>';
    if(!dsDarfLesen()){
      body.innerHTML='<div class="doc-info-note">Die Datenschutz-Dokumentation enthält Namen betroffener Personen und '
        +'ist deshalb an ein eigenes Recht gebunden: Administration, „Bürostammdaten verwalten“ oder „Audit-Log einsehen“.</div>';
      return;
    }
    dsGeladen=false;
    dsStand=await dsLaden();
    /* Konnte nicht geladen werden: NICHTS zeichnen und NICHTS schreiben. Eine leere Maske waere
       hier die gefaehrlichste Anzeige von allen - der Reiter hielte das Buero fuer neu, setzte
       die Vorlage ein und schriebe sie ueber Auskunftsersuchen und Datenpannen, fuer die es
       keine zweite Quelle gibt. */
    if(!dsStand){
      body.innerHTML='<div class="doc-info-note">Die Datenschutz-Dokumentation konnte gerade nicht geladen werden. '
        +'Der Reiter bleibt deshalb leer und speichert nichts – der vorhandene Bestand bleibt unangetastet. '
        +'Bitte später erneut öffnen.</div>';
      return;
    }
    dsGeladen=true;
    /* Erstbefuellung GENAU EINMAL: nur wenn noch gar nichts da ist. Danach nie wieder - sonst
       kaeme jede vom Buero geloeschte Vorlagenzeile beim naechsten Oeffnen zurueck. */
    if(dsIstJungfraeulich(dsStand)){
      dsStand=dsVorlagenEinsetzen(dsStand);
      if(dsDarfSchreiben()){
        try{await dsSpeichern(dsStand)}
        catch(_e){/* Nur-Lesen oder Server weg: der Vorschlag wird trotzdem angezeigt, aber nicht gespeichert. */}
      }
    }
    try{
      const p=(window.__officeProfile&&typeof window.__officeProfile.fetchProfile==='function')
        ?await window.__officeProfile.fetchProfile():null;
      if(p){
        dsProfilVorschlag.name=String(p.companyName||'').trim()
          ||[p.firstName,p.lastName].filter(Boolean).join(' ').trim();
        dsProfilVorschlag.anschrift=[String(p.street||'').trim(),
          [String(p.postalCode||'').trim(),String(p.city||'').trim()].filter(Boolean).join(' ')]
          .filter(Boolean).join(', ');
      }
    }catch(_e){}
    dsZeichnen(body);
  }

  /* ── Bedienung ───────────────────────────────────────────────────────────────────────── */
  /* Felder, deren Änderung die Zusammenfassung oben in der Karte verändert - nur dafür wird
     neu gezeichnet. Beim reinen Tippen in ein Textfeld bliebe sonst der Fokus auf der Strecke. */
  /* Was hier steht, loest nach dem Speichern ein dsZeichnen() aus - und das ersetzt den GANZEN
     Unterreiter (ziel.innerHTML). Fuer Auswahlfelder ist das harmlos: ein <select> ist mit dem
     change bereits verlassen. Fuer TEXTFELDER ist es ein Datenverlust-Pfad, und genau den hatte
     ich mit dem neuen Namensfeld gebaut (Review-Befund 29.08.): Wer die Bezeichnung tippt, mit
     Tab ins Feld daneben springt und dort weiterschreibt, verliert das Getippte, sobald der
     PUT zurueck ist - samt Fokus. Deshalb stehen 'name' und 'frage' hier NICHT mehr; ihre
     einzige Wirkung ausserhalb des eigenen Feldes ist der Kartenkopf, und den zieht __dsFeld
     punktuell nach. ('frage' war ausserdem wirkungslos: die Zeile .ds-frage gibt es nur fuer
     Vorlagenpunkte, bei denen das Feld gar nicht bearbeitbar ist.) */
  const DS_NEUZEICHNEN={
    vvt:['geprueft'],
    tom:['stand','gruppe'],
    /* verlaengerungGrund gehoert dazu, obwohl es ein Freitext ist: der Hinweisbalken darueber
       zaehlt auf, was zur Verlaengerung noch fehlt - ohne Neuzeichnen meldete er „Die Gruende
       fehlen" weiter, nachdem sie gerade eingetragen worden waren (am Pruefstand gesehen). */
    auskuenfte:['eingang','erledigtAm','art','betroffene','kanal','verlaengerung','verlaengertAm','verlaengerungGrund'],
    pannen:['entdeckt','gemeldetAm','meldepflichtig','risiko','benachrichtigtAm','beschreibung']
  };
  window.__dsUnter=function(id){dsUnter=id;dsZeichnen()};
  window.__dsAuf=function(bereich,id){dsOffen[id]=!dsOffen[id];dsZeichnen()};
  window.__dsEntfernteZeigen=function(an){dsZeigeEntfernte=!!an;dsZeichnen()};
  window.__dsKopf=async function(feld,wert){
    if(!dsDarfSchreiben())return;
    dsStand=dsStand||dsLeer();
    dsStand.verantwortlicher=dsStand.verantwortlicher||{};
    dsStand.verantwortlicher[feld]=wert;
    try{await dsSpeichern(dsStand)}catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
  };
  window.__dsKopfUebernehmen=async function(){
    if(!dsDarfSchreiben())return;
    dsStand=dsStand||dsLeer();
    const v=dsStand.verantwortlicher=dsStand.verantwortlicher||{};
    /* Vorschlag heisst Vorschlag: bereits ausgefuellte Felder werden NICHT ueberschrieben. */
    if(!v.name&&dsProfilVorschlag.name)v.name=dsProfilVorschlag.name;
    if(!v.anschrift&&dsProfilVorschlag.anschrift)v.anschrift=dsProfilVorschlag.anschrift;
    if(!v.stand)v.stand=dsHeute();
    try{await dsSpeichern(dsStand);toast('Aus den Bürostammdaten übernommen.')}
    catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    dsZeichnen();
  };
  window.__dsFeld=async function(bereich,id,feld,wert){
    if(!dsDarfSchreiben())return;
    const e=dsFinde(bereich,id);
    if(!e)return;
    e[feld]=wert;
    /* Kartenkopf punktuell nachziehen statt neu zu zeichnen - siehe DS_NEUZEICHNEN.
       Der typeof-Wachposten ist Pflicht: Die Suite fuehrt diesen Block in einer Sandbox ohne
       document aus (dieselbe Falle wie im Einstellungsblock - dort kostete sie schon einmal
       vier rote Pruefsteine). */
    if(feld==='name'&&typeof document!=='undefined'&&document.querySelector){
      const knoten=document.querySelector('[data-ds-id="'+id+'"]');
      const kopf=knoten&&(knoten.querySelector('.ds-titel')||knoten.querySelector('.ds-tomkopf>strong'));
      if(kopf)kopf.textContent=String(wert||'')||(bereich==='tom'?'(ohne Bezeichnung)':'(ohne Bezeichnung)');
    }
    /* Das Kennzeichen „Vorschlag des Programms – bitte prüfen“ verschwindet NICHT schon dadurch,
       dass die Zeile angefasst wurde. Eine Verzeichniszeile traegt neun Pflichtangaben; wer die
       Bezeichnung korrigiert, hat Rechtsgrundlage, Empfaenger, Drittland und Loeschfrist damit
       nicht geprueft. Die Excel-Spalte „Herkunft der Zeile“ liest eine Aufsichtsbehoerde -
       sie darf keine Pruefung behaupten, die nicht stattgefunden hat. Das Merkmal wird deshalb
       nur noch ausdruecklich gesetzt, ueber den Knopf im Kartenfuss (feld==='geprueft'). */
    if(bereich==='auskuenfte'&&feld==='eingang'){e.frist=dsFristAuskunft(e.eingang);await dsTerminAuffrischen(bereich,e)}
    /* Die Verlaengerung verschiebt die wirksame Frist - ein bereits vorgemerkter Kalendertermin
       muss mitwandern, sonst mahnt der Kalender den alten Tag an. */
    if(bereich==='auskuenfte'&&feld==='verlaengerung')await dsTerminAuffrischen(bereich,e);
    if(bereich==='pannen'&&feld==='entdeckt'){e.frist=dsFristPanne(e.entdeckt);await dsTerminAuffrischen(bereich,e)}
    try{await dsSpeichern(dsStand)}catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    if((DS_NEUZEICHNEN[bereich]||[]).indexOf(feld)>=0)dsZeichnen();
  };
  window.__dsNeu=async function(bereich){
    if(!dsDarfSchreiben())return;
    dsStand=dsStand||dsLeer();
    const heute=dsHeute();
    const z=n=>String(n).padStart(2,'0');
    const jetzt=new Date();
    let neu;
    if(bereich==='vvt')neu={id:dsNeueId('vvt'),name:'Neue Verarbeitungstätigkeit',zweck:'',rechtsgrundlage:'',
      betroffene:'',daten:'',empfaenger:'',drittland:'',frist:'',tom:'',vomProgramm:false,warnung:false,geprueft:false,entfernt:false};
    else if(bereich==='tom')neu={id:dsNeueId('tom'),gruppe:DS_TOM_GRUPPEN[0],name:'Neue Maßnahme',frage:'',
      beschreibung:'',stand:'',vomProgramm:false,entfernt:false};
    else if(bereich==='auskuenfte')neu={id:dsNeueId('ausk'),eingang:heute,betroffene:'',art:DS_ARTEN[0],
      kanal:DS_KANAELE[0],frist:dsFristAuskunft(heute),erledigtAm:'',
      verlaengerung:'',verlaengertAm:'',verlaengerungGrund:'',ergebnis:'',notiz:'',terminId:''};
    else neu={id:dsNeueId('panne'),
      entdeckt:jetzt.getFullYear()+'-'+z(jetzt.getMonth()+1)+'-'+z(jetzt.getDate())+'T'+z(jetzt.getHours())+':'+z(jetzt.getMinutes()),
      beschreibung:'',betroffeneZahl:'',risiko:'',meldepflichtig:'ungeprueft',gemeldetAm:'',benachrichtigtAm:'',
      massnahmen:'',frist:'',terminId:''};
    if(bereich==='pannen')neu.frist=dsFristPanne(neu.entdeckt);
    dsListe(bereich).push(neu);
    dsOffen[neu.id]=true;
    try{await dsSpeichern(dsStand)}catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    dsZeichnen();
    /* Zum neuen Eintrag springen (Nutzerfund 29.08. „unklar, was der Knopf macht"): Eine neue
       TOM-Massnahme landet am ENDE der Gruppe Vertraulichkeit, eine neue Verarbeitungstaetigkeit
       am Ende der Liste - beides ausserhalb des Sichtfelds, der Knopf wirkte wie ohne Wirkung.
       Auskunft/Pannen sortieren neu-zuoberst, dort ist der Sprung ein No-op. */
    try{
      const knoten=document.querySelector('[data-ds-id="'+neu.id+'"]');
      /* Bewusst OHNE behavior:'smooth': der weiche Lauf wurde am Pruefstand von nachlaufenden
         Zeichnungen abgebrochen und blieb oben stehen - der sofortige Sprung kommt an. */
      if(knoten)knoten.scrollIntoView({block:'center'});
    }catch(_e){}
  };
  window.__dsWeg=async function(bereich,id){
    if(!dsDarfSchreiben())return;
    const e=dsFinde(bereich,id);
    if(!e)return;
    if(e.terminId){await dsTerminWeg(e.terminId);e.terminId=''}
    if(dsIstVorlage(bereich,e.id)){
      /* Vorlagenzeile: als entfernt markieren statt loeschen - sie bleibt ueber die Bibliothek
         „Nicht aufgenommene Punkte" erreichbar. Massgeblich ist die Kennung, NICHT vomProgramm:
         die vier bewusst leer startenden TOM-Punkte tragen vomProgramm:false und waren dadurch
         unwiederbringlich (siehe DS_VORLAGEN). */
      e.entfernt=true;
    }else{
      const liste=dsListe(bereich);
      const k=liste.indexOf(e);
      if(k>=0)liste.splice(k,1);
    }
    delete dsOffen[id];
    try{await dsSpeichern(dsStand);toast('Eintrag entfernt.')}catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    dsZeichnen();
  };
  /* Ein Knopf fuer zwei Faelle (29.08.2026): Steht der Punkt als entfernt:true im Bestand, wird
     er nur wieder sichtbar gemacht - seine bisherigen Angaben bleiben erhalten. Fehlt er ganz,
     entsteht er neu aus der Vorlage. Neu angelegte Punkte werden an ihrer VORLAGENPOSITION
     einsortiert, nicht ans Ende gehaengt: sonst stuende „Zutrittskontrolle" hinter „Schulung",
     und die Reihenfolge der Vorlage ist im Nachweisdokument eine gewollte. */
  window.__dsAufnehmen=async function(bereich,id){
    if(!dsDarfSchreiben())return;
    const liste=dsListe(bereich);
    const da=liste.find(e=>e.id===id);
    /* dsOffen auch hier setzen: Die zugeklappte VVT-Karte traegt kein data-ds-id, der Sprung
       unten faende sie nicht - das Aufnehmen saehe wirkungslos aus (Review 29.08.). */
    if(da){da.entfernt=false;dsOffen[id]=true;}
    else{
      const v=dsVorlagePunkt(bereich,id);
      if(!v)return;
      const neu=JSON.parse(JSON.stringify(v));
      neu.entfernt=false;
      const reihenfolge=(DS_VORLAGEN[bereich]||[]).map(x=>x.id);
      const meinPlatz=reihenfolge.indexOf(id);
      /* Vor den ersten Nachbarn setzen, der in der Vorlage SPAETER kommt und hier schon steht. */
      let ziel=liste.length;
      for(let i=0;i<liste.length;i++){
        const r=reihenfolge.indexOf(liste[i].id);
        if(r>meinPlatz){ziel=i;break}
      }
      liste.splice(ziel,0,neu);
      dsOffen[neu.id]=true;
    }
    try{await dsSpeichern(dsStand);toast('Punkt aufgenommen.')}catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    dsZeichnen();
    try{
      const knoten=document.querySelector('[data-ds-id="'+id+'"]');
      if(knoten)knoten.scrollIntoView({block:'center'});
    }catch(_e){}
  };
  window.__dsTermin=async function(bereich,id,an){
    if(!dsDarfSchreiben())return;
    const e=dsFinde(bereich,id);
    if(!e)return;
    if(an){
      const r=await dsTerminAnlegen(bereich,e);
      if(!r.ok){toast(r.text);dsZeichnen();return}
      e.terminId=r.terminId;
    }else{
      await dsTerminWeg(e.terminId);
      e.terminId='';
    }
    try{await dsSpeichern(dsStand);toast(an?'Termin vorgemerkt.':'Termin entfernt.')}
    catch(f){toast(f.message||'Speichern fehlgeschlagen.')}
    dsZeichnen();
  };

  async function renderDataAdminTab(body){
    if(window.__wieOnline()&&typeof window.__caseAdminContentHTML==='function'){
      body.innerHTML='<div id="adminDataAdminBody"><p>Lade …</p></div>';
      try{if(typeof window.__renderOnlineCasesPanel==='function')await window.__renderOnlineCasesPanel()}catch(_e){}
      const host=document.getElementById('adminDataAdminBody');
      if(host)host.innerHTML=window.__caseAdminContentHTML();
      try{if(window.__caseAdminFillBetreuer)window.__caseAdminFillBetreuer();}catch(_e){}
      return;
    }
    const sections=typeof window.__dataAdminSectionsHTML==='function'?window.__dataAdminSectionsHTML():'<p>Datenbereich nicht verfügbar.</p>';
    body.innerHTML=`<div class="data-admin-view">
      <div class="status-line" style="margin:0 0 2px">Falldaten werden im <strong>Lokal-Modus</strong> über die Startseite eingelesen und über das Sicherungsmenü bzw. die Gesamtsicherung (ZIP) gesichert – eine zentrale Server-Fallliste gibt es nur im Online-Modus.</div>
      ${sections}
    </div>`;
  }

  /* ===== Lokal-Vorgaben-Editoren (Phase 4) ===== */
  function localDefaultsHint(){
    return `<div class="status-line" style="margin-bottom:12px">Vorgaben für den <strong>Lokal-Modus</strong>: Sind hier Werte gesetzt, gelten sie für alle Lokal-Nutzer. Nutzer mit dem Recht „Zugangsdaten/API-Keys verändern“ können eigene Werte darüberlegen (gelten nur für sie, werden über die Zugangsdaten-Sicherung mitgesichert). Ohne Vorgabe pflegen Nutzer ihre Werte wie bisher selbst.</div>`;
  }
  function ldInput(id,label,value,type,placeholder){
    return `<div class="review-field"><label>${label}</label><input id="${id}" type="${type||'text'}" value="${escAttr(value||'')}" placeholder="${escAttr(placeholder||'')}"></div>`;
  }
  async function renderLocalDefaultsTab(body,tab){
    if(tab==='mail'){
      body.innerHTML=`${localDefaultsHint()}<div class="card"><p style="margin:0;font-size:12.5px;color:var(--muted)">Die Mail-Einstellungen (SMTP) werden vom <strong>Server</strong> genutzt (Direktversand, „Passwort vergessen“-Benachrichtigung) und gelten modusunabhängig – es gibt keine separate Lokal-Konfiguration. Die Konfiguration erfolgt auf der Online-Seite dieses Tabs.</p></div>`;
      return;
    }
    if(tab==='caldav'){
      body.innerHTML=`${localDefaultsHint()}<div class="card"><p style="margin:0;font-size:12.5px;color:var(--muted)">Kalender-Verbindungen (Nextcloud/iCloud/Google/Microsoft) synchronisieren die <strong>Server-Datenbank</strong> und wirken daher nur im Online-Modus. Der lokale Kalender speichert seine Termine/Aufgaben direkt im Browser und wird über „Kalender & Aufgaben (JSON)“ im Sicherungsmenü gesichert.</p></div>`;
      return;
    }
    const defaults=await loadLocalDefaults();
    if(!defaults){body.innerHTML='<p>Lokal-Vorgaben konnten nicht geladen werden.</p>';return}
    const v=(defaults[tab]&&defaults[tab].value)||null;
    if(tab==='ai'){
      const providers=AI_PROVIDERS;
      body.innerHTML=localDefaultsHint()+providers.map(p=>{
        const pv=(v&&v[p])||{};
        const endpoint=pv.endpoint||aiProviderDefaults(p)?.endpoint||'';
        return `<div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">${esc(providerLabelSafe(p))}</h3>
          <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
            ${ldInput('ldAiKey_'+p,'API-Key','', 'password', pv.apiKey?'•••••••• (gesetzt, leer = unverändert)':'keine Vorgabe')}
            <div class="review-field"><label>Modell${pv.model?` <span style="font-weight:400;color:#8593a0;font-size:11px">· aktuell: ${esc(pv.model)}</span>`:''}</label><input id="ldAiModel_${p}" value="" placeholder="„Verbindung testen“ lädt die Modellliste"></div>
            <div class="review-field" style="grid-column:1/-1"><label>Endpoint (optional)</label><input id="ldAiEndpoint_${p}" value="${escAttr(endpoint)}"></div>
            <div class="review-field" style="grid-column:1/-1"><label>Freigegebene Modelle</label>
              <small class="ai-capability-note">Kein Haken = keine Einschränkung. Mit Haken stehen nur diese Modelle zur Auswahl – ein festes Modell oben hat weiterhin Vorrang.</small>
              <div id="ldAiFreigabe_${p}">${aiModellFreigabeHTMLV262(p,{models:(pv.allowedModels||[])},'ld-freigabe-box-'+p,(pv.allowedModels||[]))}</div></div>
          </div>
          <div class="button-row"><button type="button" class="btn light" id="ldAiTestBtn_${p}" onclick="window.__adminPanel.testAiConnection('${p}','ldAi')">Verbindung testen</button></div></div>`;
      }).join('')+`<div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.saveLocalDefaults('ai')">Lokal-Vorgaben speichern</button><button type="button" class="btn danger" onclick="window.__adminPanel.clearLocalDefaults('ai')">Vorgaben entfernen</button></div>`;
      return;
    }
    if(tab==='send'){
      const services=[['simplefax','Simple-Fax'],['ebo','eBO.connect']];
      body.innerHTML=localDefaultsHint()+services.map(([s,label])=>{
        const sv=(v&&v[s])||{};
        return `<div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">${esc(label)}</h3>
          <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
            ${ldInput('ldSendUser_'+s,'Nutzername',sv.username)}
            ${ldInput('ldSendPass_'+s,'Passwort','','password',sv.password?'•••••••• (gesetzt, leer = unverändert)':'keine Vorgabe')}
            ${ldInput('ldSendLogin_'+s,'Anmeldeadresse',sv.loginUrl)}
            ${ldInput('ldSendInbox_'+s,'Posteingang',sv.inboxUrl)}
            ${s==='simplefax'?ldInput('ldSendCompose_'+s,'Versandadresse',sv.composeUrl):''}
          </div></div>`;
      }).join('')+`<div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.saveLocalDefaults('send')">Lokal-Vorgaben speichern</button><button type="button" class="btn danger" onclick="window.__adminPanel.clearLocalDefaults('send')">Vorgaben entfernen</button></div>`;
      return;
    }
    if(tab==='maps'){
      // Nutzerwunsch: identische Optik wie die Online-Seite (mapSettingsFormHTML) - gleiche Karte,
      // gleiche Beschreibungstexte, gleiche Anzeigen-Buttons; nur Datenquelle/Speicherziel sind die
      // Lokal-Vorgaben (localDefaultsCache, bereits serverseitig entschluesselt geliefert).
      const mv=v||{};
      body.innerHTML=`${localDefaultsHint()}<div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Aktiver Kartenanbieter</h3>
        <p style="font-size:12px;color:var(--muted);margin-top:-6px">Wird für die Entfernungsberechnung und Adressvervollständigung im Fahrtkostennachweis verwendet.</p>
        <div class="review-field">
          <label>Anbieter</label>
          <select id="ldMapsProvider">
            <option value="osm" ${(!mv.activeProvider||mv.activeProvider==='osm')?'selected':''}>OpenStreetMap (kostenlos, kein Schlüssel nötig)</option>
            <option value="google" ${mv.activeProvider==='google'?'selected':''}>Google Maps</option>
            <option value="here" ${mv.activeProvider==='here'?'selected':''}>HERE</option>
          </select>
        </div>
        <div class="review-field">
          <label>Google-Maps-API-Schlüssel</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Erfordert ein Google-Cloud-Projekt mit aktivierter Abrechnung. Im Lokal-Modus wird die „Maps JavaScript API" genutzt (Schlüssel liegt im Klartext im Browser der Lokal-Nutzer). Nur nötig, wenn oben „Google Maps" gewählt ist.</p>
          <div style="display:flex;gap:8px">
            <input type="password" id="ldMapsGoogleKey" placeholder="${mv.googleMapsApiKey?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Schlüssel gesetzt'}" style="flex:1">
            <button type="button" class="btn light" onclick="window.__adminPanel.revealLocalMapsKey('google')">Anzeigen</button>
          </div>
        </div>
        <div class="review-field">
          <label>HERE-API-Schlüssel</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Erfordert ein kostenloses HERE-Entwicklerkonto (freies Kontingent verfügbar). Nur nötig, wenn oben „HERE" gewählt ist.</p>
          <div style="display:flex;gap:8px">
            <input type="password" id="ldMapsHereKey" placeholder="${mv.hereApiKey?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Schlüssel gesetzt'}" style="flex:1">
            <button type="button" class="btn light" onclick="window.__adminPanel.revealLocalMapsKey('here')">Anzeigen</button>
          </div>
        </div>
        <div class="button-row">
          <button type="button" class="btn" onclick="window.__adminPanel.saveLocalDefaults('maps')">Lokal-Vorgaben speichern</button>
          <button type="button" class="btn danger" onclick="window.__adminPanel.clearLocalDefaults('maps')">Vorgaben entfernen</button>
        </div>
      </div>`;
      return;
    }
    if(tab==='office'){
      ldOfficeHost=body;
      const ov=v||{};
      // Nutzerwunsch: die Lokal-Vorgaben sollen wie der Online-Tab AUCH Logo, Bankverbindungen und
      // Mitarbeitende abdecken - Bearbeitungszustand lebt in ldOffice (Modul-Variable), damit
      // Zeilen-Hinzufuegen/-Entfernen ohne Server-Reload neu rendern kann.
      ldOffice={
        scalars:{...ov},
        logoDataUrl:ov.logoDataUrl||'',
        banks:Array.isArray(ov.banks)?ov.banks.map(b=>({...b})):[],
        employees:Array.isArray(ov.employees)?ov.employees.map(e=>({...e})):[]
      };
      ldOfficeRenderBody();
      return;
    }
  }

  /* ===== Lokal-Vorgaben Bürostammdaten: Editor-Zustand + Renderer (Logo/Banken/Mitarbeitende) ===== */
  let ldOffice=null;
  /* Nutzerfund 30.08.2026: Der Reiter „Bürostammdaten" unter Einstellungen → Lokaler Modus tat
     nichts. Grund: ldOfficeRenderBody() zeichnete fest in #adminSettingsModeBody - den Bereich des
     ANDEREN Einstiegs ([Lokal-Modus]-Umschalter innerhalb der Bürostammdaten-Seite). Vom
     Reiter-Kranz aus heisst der Bereich aber #ldMenueHost; der Reiter wurde aktiv, geschrieben
     wurde ins Leere. Deshalb merkt sich der Renderer, fuer welchen Bereich er gerufen wurde. */
  let ldOfficeHost=null;
  function ldOfficeRenderBody(){
    /* Der gemerkte Bereich gewinnt, solange er noch im Dokument haengt; sonst der historische
       Standardbereich (Umschalter-Einstieg). */
    const body=(ldOfficeHost&&ldOfficeHost.isConnected)?ldOfficeHost:document.getElementById('adminSettingsModeBody');
    if(!body||!ldOffice)return;
    const ov=ldOffice.scalars||{};
    const logoPreview=ldOffice.logoDataUrl
      ?`<img src="${escAttr(ldOffice.logoDataUrl)}" alt="Logo" style="max-height:70px;max-width:180px;object-fit:contain;border:1px solid var(--line);border-radius:6px;background:#fff;padding:4px">`
      :'<span style="color:var(--muted);font-size:12px">Kein Logo vorgegeben.</span>';
    const bankRows=ldOffice.banks.map((b,i)=>`
      <div class="review-grid" style="grid-template-columns:repeat(5,1fr) auto;align-items:end">
        <div class="review-field"><label>Bank</label><input id="ldBankName_${i}" value="${escAttr(b.bankName||'')}"></div>
        <div class="review-field"><label>IBAN</label><input id="ldBankIban_${i}" value="${escAttr(b.iban||'')}"></div>
        <div class="review-field"><label>BIC</label><input id="ldBankBic_${i}" value="${escAttr(b.bic||'')}"></div>
        <div class="review-field"><label>Kontoinhaber/in</label><input id="ldBankHolder_${i}" value="${escAttr(b.accountHolder||'')}"></div>
        <div class="review-field"><label>Kontotyp</label>${bankTypeSelectHTML('ldBankType_'+i,b.accountType||'',false)}</div>
        <div class="review-field"><button type="button" class="btn danger" onclick="window.__adminPanel.ldOfficeRemoveBank(${i})">Löschen</button></div>
      </div>`).join('');
    const empRows=ldOffice.employees.map((e,i)=>`
      <div class="review-grid" style="grid-template-columns:repeat(5,1fr) auto;align-items:end">
        <div class="review-field"><label>Kennung (MA 1 …)</label><input id="ldEmpKennung_${i}" value="${escAttr(e.maKennung||'')}"></div>
        <div class="review-field"><label>Vorname</label><input id="ldEmpFirst_${i}" value="${escAttr(e.firstName||'')}"></div>
        <div class="review-field"><label>Nachname</label><input id="ldEmpLast_${i}" value="${escAttr(e.lastName||'')}"></div>
        <div class="review-field"><label>Funktion</label><input id="ldEmpRole_${i}" value="${escAttr(e.role||'')}" data-combo="office_jobTitle" autocomplete="off"></div>
        <div class="review-field"><label>E-Mail</label><input id="ldEmpEmail_${i}" value="${escAttr(e.email||'')}"></div>
        <div class="review-field"><label>Telefon</label><input id="ldEmpPhone_${i}" value="${escAttr(e.phone||'')}"></div>
        <div class="review-field"><button type="button" class="btn danger" onclick="window.__adminPanel.ldOfficeRemoveEmployee(${i})">Löschen</button></div>
      </div>`).join('');
    body.innerHTML=`${localDefaultsHint()}
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Firmen- und Kontaktdaten</h3>
        <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
          ${ldInput('ldOfficeCompany','Büro-/Firmenname',ov.companyName)}
          ${ldInput('ldOfficeSalutation','Anrede',ov.salutation)}
          ${ldInput('ldOfficeFirstName','Vorname',ov.firstName)}
          ${ldInput('ldOfficeLastName','Nachname',ov.lastName)}
          ${ldInput('ldOfficeStreet','Straße + Nr.',ov.street)}
          ${ldInput('ldOfficePostal','PLZ',ov.postalCode)}
          ${ldInput('ldOfficeCity','Ort',ov.city)}
          ${ldInput('ldOfficePhone','Telefon',ov.phone)}
          ${ldInput('ldOfficeMobile','Mobil',ov.mobile)}
          ${ldInput('ldOfficeEmail','E-Mail',ov.email)}
          ${ldInput('ldOfficeFax','Fax',ov.fax)}
          ${ldInput('ldOfficeWebsite','Website',ov.website)}
          ${ldInput('ldOfficeTax','Steuernummer',ov.taxNumber)}
          ${ldInput('ldOfficeVat','USt-IdNr.',ov.vatId)}
        </div>
        <div class="review-field">
          <label>Logo</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Formate: PNG, JPG, SVG oder WebP. Empfohlen 300–2000 px breit und mind. 100 px hoch (PNG mit transparentem Hintergrund wirkt in Seitenleiste und Anmeldung am besten). Maximale Dateigröße: 2 MB (wird verschlüsselt in der Vorgabe gespeichert und beim Login an alle Lokal-Nutzer ausgeliefert). Das Logo ist die App-Marke und wird nicht in den Briefkopf gedruckt; der Briefkopf selbst wird unter Einstellungen → Büro → Briefkopf gestaltet.</p>
          <div style="display:flex;align-items:center;gap:12px;margin-top:4px">
            ${logoPreview}
            <label class="btn light">Logo hochladen<input type="file" hidden accept="image/png,image/jpeg,image/svg+xml,image/webp,image/*" onchange="window.__adminPanel.ldOfficeLogoChange(this)"></label>
            ${ldOffice.logoDataUrl?'<button type="button" class="btn danger" onclick="window.__adminPanel.ldOfficeLogoRemove()">Entfernen</button>':''}
          </div>
        </div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Bankverbindungen</h3>
        ${bankRows||'<p style="font-size:12px;color:var(--muted);margin:0 0 8px">Keine Bankverbindung vorgegeben.</p>'}
        <div class="button-row"><button type="button" class="btn light" onclick="window.__adminPanel.ldOfficeAddBank()">+ Bankverbindung hinzufügen</button></div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Mitarbeitende</h3>
        ${empRows||'<p style="font-size:12px;color:var(--muted);margin:0 0 8px">Keine Mitarbeitenden vorgegeben.</p>'}
        <div class="button-row"><button type="button" class="btn light" onclick="window.__adminPanel.ldOfficeAddEmployee()">+ Mitarbeiter/in hinzufügen</button></div>
      </div>
      <div class="button-row">
        <button type="button" class="btn" onclick="window.__adminPanel.saveLocalDefaults('office')">Lokal-Vorgaben speichern</button>
        <button type="button" class="btn danger" onclick="window.__adminPanel.clearLocalDefaults('office')">Vorgaben entfernen</button>
      </div>`;
  }
  // Liest die aktuellen Eingabefelder in ldOffice zurueck, BEVOR Zeilen hinzugefuegt/entfernt oder
  // gespeichert wird - sonst gingen ungespeicherte Feldaenderungen beim Neu-Rendern verloren.
  function ldOfficeReadInputs(){
    if(!ldOffice)return;
    const val=id=>document.getElementById(id)?.value??'';
    ldOffice.scalars={
      companyName:val('ldOfficeCompany').trim(),salutation:val('ldOfficeSalutation').trim(),
      firstName:val('ldOfficeFirstName').trim(),lastName:val('ldOfficeLastName').trim(),
      street:val('ldOfficeStreet').trim(),postalCode:val('ldOfficePostal').trim(),city:val('ldOfficeCity').trim(),
      phone:val('ldOfficePhone').trim(),mobile:val('ldOfficeMobile').trim(),email:val('ldOfficeEmail').trim(),
      fax:val('ldOfficeFax').trim(),website:val('ldOfficeWebsite').trim(),
      taxNumber:val('ldOfficeTax').trim(),vatId:val('ldOfficeVat').trim()
    };
    ldOffice.banks=ldOffice.banks.map((_b,i)=>({
      bankName:val('ldBankName_'+i).trim(),iban:val('ldBankIban_'+i).trim(),
      bic:val('ldBankBic_'+i).trim(),accountHolder:val('ldBankHolder_'+i).trim(),
      accountType:val('ldBankType_'+i).trim()
    }));
    ldOffice.employees=ldOffice.employees.map((_e,i)=>({
      maKennung:val('ldEmpKennung_'+i).trim(),
      firstName:val('ldEmpFirst_'+i).trim(),lastName:val('ldEmpLast_'+i).trim(),role:val('ldEmpRole_'+i).trim(),
      email:val('ldEmpEmail_'+i).trim(),phone:val('ldEmpPhone_'+i).trim()
    }));
  }
  function ldOfficeAddBank(){ldOfficeReadInputs();ldOffice.banks.push({bankName:'',iban:'',bic:'',accountHolder:''});ldOfficeRenderBody()}
  function ldOfficeRemoveBank(i){ldOfficeReadInputs();ldOffice.banks.splice(i,1);ldOfficeRenderBody()}
  function ldOfficeAddEmployee(){ldOfficeReadInputs();ldOffice.employees.push({maKennung:'',firstName:'',lastName:'',role:'',email:'',phone:''});ldOfficeRenderBody()}
  function ldOfficeRemoveEmployee(i){ldOfficeReadInputs();ldOffice.employees.splice(i,1);ldOfficeRenderBody()}
  function ldOfficeLogoChange(input){
    const file=input.files&&input.files[0];
    if(!file)return;
    if(file.size>2*1024*1024){toast('Logo bitte kleiner als 2 MB wählen (wird verschlüsselt in der Vorgabe gespeichert und beim Login an alle Lokal-Nutzer ausgeliefert).');input.value='';return}
    const reader=new FileReader();
    reader.onload=()=>{ldOfficeReadInputs();ldOffice.logoDataUrl=String(reader.result||'');ldOfficeRenderBody()};
    reader.readAsDataURL(file);
    input.value='';
  }
  function ldOfficeLogoRemove(){ldOfficeReadInputs();ldOffice.logoDataUrl='';ldOfficeRenderBody()}
  // "Anzeigen" fuer die Karten-Vorgaben-Schluessel: die Werte liegen bereits entschluesselt im
  // localDefaultsCache (GET /api/admin/local-defaults liefert Klartext an Admins) - kein eigener
  // Reveal-Endpunkt noetig, nur Eintragen in das (dann sichtbare) Feld.
  function revealLocalMapsKey(which){
    const mv=(localDefaultsCache&&localDefaultsCache.maps&&localDefaultsCache.maps.value)||{};
    const input=document.getElementById(which==='google'?'ldMapsGoogleKey':'ldMapsHereKey');
    if(input){input.value=(which==='google'?mv.googleMapsApiKey:mv.hereApiKey)||'';input.type='text'}
  }
  async function saveLocalDefaults(area){
    const prev=(localDefaultsCache&&localDefaultsCache[area]&&localDefaultsCache[area].value)||{};
    const val=id=>document.getElementById(id)?.value??'';
    let value=null;
    if(area==='ai'){
      value={};
      for(const p of AI_PROVIDERS){
        const key=val('ldAiKey_'+p)||((prev[p]&&prev[p].apiKey)||'');
        const model=val('ldAiModel_'+p).trim()||((prev[p]&&prev[p].model)||''); // leer = bestehendes Modell erhalten
        const endpoint=val('ldAiEndpoint_'+p).trim();
        /* Ankreuzliste nur auswerten, wenn sie im DOM steht; ist die Karte nie gerendert worden,
           bleibt die bestehende Freigabe erhalten statt still geleert zu werden. */
        const freigabeHost=document.getElementById('ldAiFreigabe_'+p);
        const allowedModels=freigabeHost
          ?[...freigabeHost.querySelectorAll('input:checked')].map(x=>x.value)
          :((prev[p]&&prev[p].allowedModels)||[]);
        if(key||model||endpoint||allowedModels.length)value[p]={apiKey:key,model,endpoint,allowedModels};
      }
      if(!Object.keys(value).length){toast('Keine Vorgaben eingetragen.');return}
    }else if(area==='send'){
      value={};
      for(const s of ['simplefax','ebo']){
        const sv={
          username:val('ldSendUser_'+s).trim(),
          password:val('ldSendPass_'+s)||((prev[s]&&prev[s].password)||''),
          loginUrl:val('ldSendLogin_'+s).trim(),
          inboxUrl:val('ldSendInbox_'+s).trim(),
          composeUrl:val('ldSendCompose_'+s).trim()
        };
        if(sv.username||sv.password||sv.loginUrl||sv.inboxUrl||sv.composeUrl)value[s]=sv;
      }
      if(!Object.keys(value).length){toast('Keine Vorgaben eingetragen.');return}
    }else if(area==='maps'){
      value={
        activeProvider:val('ldMapsProvider')||'osm',
        googleMapsApiKey:val('ldMapsGoogleKey')||prev.googleMapsApiKey||'',
        hereApiKey:val('ldMapsHereKey')||prev.hereApiKey||''
      };
    }else if(area==='office'){
      ldOfficeReadInputs();
      const banks=ldOffice.banks.filter(b=>b.bankName||b.iban||b.bic||b.accountHolder||b.accountType);
      const employees=ldOffice.employees.filter(e=>e.firstName||e.lastName||e.role||e.email||e.phone);
      value={...ldOffice.scalars,logoDataUrl:ldOffice.logoDataUrl||'',banks,employees};
      if(!Object.values(ldOffice.scalars).some(Boolean)&&!ldOffice.logoDataUrl&&!banks.length&&!employees.length){toast('Keine Vorgaben eingetragen.');return}
    }else return;
    try{
      const res=await fetch(`/api/admin/local-defaults/${area}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Speichern fehlgeschlagen.');return}
      toast('Lokal-Vorgaben gespeichert.');
      await renderActiveTab();
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function clearLocalDefaults(area){
    if(!confirm('Lokal-Vorgaben für diesen Bereich wirklich entfernen? Nutzer pflegen ihre Werte dann wieder selbst.'))return;
    try{
      const res=await fetch(`/api/admin/local-defaults/${area}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:null})});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Entfernen fehlgeschlagen.');return}
      toast('Lokal-Vorgaben entfernt.');
      await renderActiveTab();
    }catch(_e){toast('Server nicht erreichbar.');}
  }

  /* ===== Audit-Log ===== */
  /* Verarbeitungs-Log (25.08.2026): Filterzustand lebt zwischen zwei Aufrufen im Tab weiter,
     damit ein Klick auf "Aktualisieren" nicht die Auswahl verwirft. */
  let auditFilter={von:'',bis:'',nutzer:'',kategorie:'',fall:'',suche:''};
  window.__auditFilterSetzen=function(feld,wert){auditFilter[feld]=String(wert||'');const b=tabWirt();if(b)renderAuditTab(b);};
  window.__auditFilterLeeren=function(){auditFilter={von:'',bis:'',nutzer:'',kategorie:'',fall:'',suche:''};const b=tabWirt();if(b)renderAuditTab(b);};
  function auditAbfrage(){
    const p=new URLSearchParams();
    Object.keys(auditFilter).forEach(k=>{if(auditFilter[k])p.set(k,auditFilter[k]);});
    const q=p.toString();
    return '/api/admin/audit-log'+(q?('?'+q):'');
  }
  async function renderAuditTab(body){
    let data;
    try{const res=await fetch(auditAbfrage(),{credentials:'same-origin'});data=await res.json()}catch(_e){body.innerHTML='<p>Audit-Log konnte nicht geladen werden.</p>';return}
    const entries=data.entries||[];
    const KAT={aenderung:'Änderung',loeschung:'Löschung',offenlegung:'Weitergabe',zugriff:'Zugriff',verwaltung:'Verwaltung'};
    const katFarbe={offenlegung:'#8a4b00',loeschung:'#a23a3a',zugriff:'#2a648b',aenderung:'#3a5566',verwaltung:'#66737f'};
    const nutzerOpt=(data.nutzerListe||[]).map(n=>'<option value="'+escAttr(n)+'"'+(auditFilter.nutzer===n?' selected':'')+'>'+esc(n)+'</option>').join('');
    const KAT_FILTER=['aenderung','loeschung','offenlegung','zugriff'];
    const katOpt=KAT_FILTER.map(k=>'<option value="'+k+'"'+(auditFilter.kategorie===k?' selected':'')+'>'+KAT[k]+'</option>').join('');
    const filterLeiste=`<div class="cf-filterzeile" style="align-items:flex-end;gap:8px;flex-wrap:wrap">
      <div><label>Von</label><input type="date" value="${escAttr(auditFilter.von)}" onchange="window.__auditFilterSetzen('von',this.value)"></div>
      <div><label>Bis</label><input type="date" value="${escAttr(auditFilter.bis)}" onchange="window.__auditFilterSetzen('bis',this.value)"></div>
      <div><label>Nutzer</label><select onchange="window.__auditFilterSetzen('nutzer',this.value)"><option value="">alle</option>${nutzerOpt}</select></div>
      <div><label>Kategorie</label><select onchange="window.__auditFilterSetzen('kategorie',this.value)"><option value="">alle</option>${katOpt}</select></div>
      <div><label>Fall</label><input type="search" style="width:130px" placeholder="Fall-Kennung" value="${escAttr(auditFilter.fall)}" onchange="window.__auditFilterSetzen('fall',this.value)"></div>
      <div style="flex:1;min-width:150px"><label>Suche</label><input type="search" placeholder="Aktion, Ziel, Empfänger …" value="${escAttr(auditFilter.suche)}" onchange="window.__auditFilterSetzen('suche',this.value)"></div>
      <!-- 29.08.2026 (Nutzerwunsch): „Exportieren (CSV)" und „Audit-Log leeren" standen in einer
           EIGENEN Reihe unter den Filtern - drei Knöpfe zu einer Sache, verteilt auf zwei Zeilen,
           und die untere Reihe hatte eine andere Knopfhöhe als die Filterzeile. Jetzt stehen alle
           drei in derselben Zeile wie die Felder, auf derselben Grundlinie (align-items:flex-end
           plus die feste Höhe aus .cf-filterzeile .btn). Reihenfolge nach Häufigkeit und Gewicht:
           erst der Export, dann das Zurücksetzen, ganz rechts die Löschung. -->
      <button type="button" class="btn light" onclick="window.__adminPanel.exportAuditLog()">Exportieren (CSV)</button>
      <button type="button" class="btn light" onclick="window.__auditFilterLeeren()">Filter zurücksetzen</button>
      <button type="button" class="btn danger" onclick="window.__adminPanel.clearAuditLog()">Audit-Log leeren</button>
      <span class="cf-hinweis cf-zaehler">${Number(data.gesamt||entries.length)} Einträge${data.gesamt&&data.gesamt>entries.length?(' · '+entries.length+' angezeigt'):''}</span>
    </div>`;
    // password.forgot_request-Einträge werden als Warnung hervorgehoben (roter Hintergrund/Text) -
    // das sind unauthentifizierte "Passwort vergessen"-Meldungen, die der Admin bewusst wahrnehmen soll.
    /* 29.08.2026 (Nutzerfund „Die doppelte Überschrift ist nicht notwendig"): Im Einstellungsmenü
       stand „Verarbeitungs-Log" zweimal untereinander - einmal als Seitentitel, einmal als
       Überschrift dieses Bausteins - und darunter zwei Beschreibungen. Im Admin-Bereich gibt es
       keinen Seitentitel, dort MUSS die Überschrift bleiben. Deshalb entscheidet der Wirt:
       steckt der Baustein in einer .set-einbett, trägt die Seite den Titel und den Hauptsatz
       (EIN_EINBETT.audit.unter), und hier steht nur noch das Kleingedruckte, das der Seitentitel
       nicht fasst. */
    const eingebettet=!!(body.closest&&body.closest('.set-einbett'));
    const HAUPTSATZ='Büroweites Protokoll jeder ändernden Aktion und jeder Weitergabe nach außen – mit Nutzer, Zweck und Fallbezug (Art. 30 DSGVO).';
    const FEINDRUCK='Lesezugriffe werden bewusst nicht protokolliert; die laufende Fallbearbeitung wird stündlich zusammengefasst. Die Sammelerfassung speichert nie den Inhalt einer Änderung.';
    const kopfzeile=eingebettet
      ?`<div class="cf-hinweis" style="margin:0 0 12px">${FEINDRUCK}</div>`
      :`<div class="cf-kopfzeile"><div><h3 style="margin:0;color:var(--blue);font-size:16px">Verarbeitungs-Log</h3>
      <div class="cf-hinweis" style="margin-top:3px">${HAUPTSATZ} ${FEINDRUCK}</div></div></div>`;
    body.innerHTML=`${kopfzeile}
    ${filterLeiste}
    <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">
      <thead><tr style="text-align:left;border-bottom:1px solid var(--line)"><th style="padding:6px 8px">Zeitpunkt</th><th style="padding:6px 8px">Nutzer</th><th style="padding:6px 8px">Aktion</th><th style="padding:6px 8px">Kategorie</th><th style="padding:6px 8px">Zweck</th><th style="padding:6px 8px">Fall</th><th style="padding:6px 8px">Ziel</th><th style="padding:6px 8px">Details</th></tr></thead>
      <tbody>${entries.length?entries.map(e=>{
        const isWarning=e.action==='password.forgot_request';
        const rowStyle=isWarning?'border-bottom:1px solid var(--line);background:#fff0ef;color:#7e2924':'border-bottom:1px solid var(--line)';
        return `<tr style="${rowStyle}">
        <td style="padding:6px 8px;white-space:nowrap">${esc(window.__formatOfficeTime(e.createdAt))}</td>
        <td style="padding:6px 8px">${esc(e.actorUsername)}</td>
        <td style="padding:6px 8px">${isWarning?'⚠ ':''}${esc(e.action)}</td>
        <td style="padding:6px 8px;white-space:nowrap">${e.kategorie?`<span style="color:${katFarbe[e.kategorie]||'#66737f'};font-weight:600">${esc(KAT[e.kategorie]||e.kategorie)}</span>${e.kanal?(' · '+esc(e.kanal)):''}`:'—'}</td>
        <td style="padding:6px 8px">${esc(e.zweck||'—')}</td>
        <td style="padding:6px 8px">${e.caseId?`<span title="${escAttr(e.caseId)} — klicken, um nach diesem Fall zu filtern" style="cursor:pointer;text-decoration:underline dotted" onclick="window.__auditFilterSetzen('fall','${escAttr(e.caseId)}')">${esc(String(e.caseId).slice(0,8))}…</span>`:'—'}</td>
        <td style="padding:6px 8px">${esc(e.targetType)} ${esc(e.targetId)}${e.empfaenger?`<br><small>an: ${esc(e.empfaenger)}</small>`:''}</td>
        <td style="padding:6px 8px">${esc(JSON.stringify(e.details))}</td>
      </tr>`}).join(''):'<tr><td colspan="8" style="padding:6px 8px">Keine Einträge für diesen Filter.</td></tr>'}</tbody>
    </table></div>`;
  }
  // CSV-Export des Audit-Logs (bis 10000 Eintraege, Server-Deckel) - nutzt die app-weiten globalen
  // Helfer rowsToCsv (csv-ods-export-script-v1) + downloadText (Hauptskript); beide sind echte
  // function-Deklarationen und daher zur Klickzeit blockuebergreifend verfuegbar.
  async function exportAuditLog(){
    try{
      /* Der Export folgt der ANGEZEIGTEN Auswahl - sonst exportiert der Nutzer etwas anderes,
         als er vor sich sieht - und traegt die Verarbeitungs-Merkmale (Art. 30 DSGVO). */
      const u=auditAbfrage();
      const res=await fetch(u+(u.includes('?')?'&':'?')+'limit=10000',{credentials:'same-origin'});
      if(!res.ok){toast('Export fehlgeschlagen.');return}
      const entries=(await res.json()).entries||[];
      if(!entries.length){toast('Keine Einträge zum Exportieren.');return}
      const rows=[['Zeitpunkt','Nutzer','Aktion','Kategorie','Zweck','Fall','Kanal','Empfänger','Ziel-Typ','Ziel-ID','Details'],
        ...entries.map(e=>[e.createdAt||'',e.actorUsername||'',e.action||'',e.kategorie||'',e.zweck||'',e.caseId||'',e.kanal||'',e.empfaenger||'',e.targetType||'',String(e.targetId??''),JSON.stringify(e.details||{})])];
      downloadText(`Audit-Log_${new Date().toISOString().slice(0,10)}.csv`,rowsToCsv(rows),'text/csv');
      toast(`${entries.length} Einträge exportiert.`);
    }catch(_e){toast('Export fehlgeschlagen.');}
  }
  async function clearAuditLog(){
    if(!confirm('Das gesamte Audit-Log wirklich unwiderruflich leeren?\n\nTipp: vorher „Exportieren (CSV)“ nutzen, um den Stand zu sichern.'))return;
    try{
      const res=await fetch('/api/admin/audit-log',{method:'DELETE',credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Leeren fehlgeschlagen.');return}
      toast(`Audit-Log geleert (${data.deleted} Einträge entfernt).`);
      await switchTab('audit');
    }catch(_e){toast('Server nicht erreichbar.');}
  }

  /* ===== Nutzer & Rechte (Plan Abschnitt AV, Phase 3 - kompletter Neuaufbau) =====
     Zweispalten-Layout statt der historisch gewachsenen 18-Spalten-Tabelle: links durchsuchbare
     Nutzerliste (Initialen-Avatar in der persoenlichen Kalenderfarbe, Funktion, Admin-Badge,
     deaktivierte Nutzer gedimmt), rechts der Detailbereich des ausgewaehlten Nutzers mit drei
     Untertabs Profil/Rechte/Sicherheit. Die Rechte-Matrix zeigt jedes Recht mit ZWEI Schaltern
     (Lokal | Online) - gespeichert als permissions-Matrix (Server: users.permissions_json).
     Admins: Matrix wird komplett gruen/gesperrt dargestellt (Server erzwingt das ohnehin). */
  let selectedUserId=null;      // number | 'new' | null
  /* Personenregister (Etappe 1, 29.08.2026): die Liste links zeigt PERSONEN (mit Konto, ohne
     Konto, extern). Eine Konto-Person oeffnet die bestehende Nutzer-Detailmaschinerie
     (selectedUserId), eine Person ohne Konto das schlanke Personen-Formular. */
  let personsCache=[];
  let selectedPersonId=null;    // uuid | 'new' | null
  let userDetailTab='profil';   // 'profil' | 'rechte' | 'sicherheit'
  let userSearchQuery='';
  let userListFilter='alle';    // 'alle' | 'aktiv' | 'deaktiviert' | 'admins'
  const MENU_PERMISSION_ITEMS=[
    ['menuDashboard','Dashboard'],
    ['menuFileExplorer','Datei-Explorer'],
    ['menuStammdaten','Stammdaten'],
    ['menuAiCase','KI-Fallbesprechung'],
    ['menuDocumentation','Falldokumentation'],
    ['menuCalendar','Kalender'],
    ['menuTasks','Aufgaben'],
    ['menuDeadlines','Fristen'],
    ['menuEmail','E-Mail'],
    ['menuAddressbook','Adressbuch'],
    ['menuCaseFile','Fallakte'],
    ['menuCaseFileArchive','Fallakte > Archiv'],
    ['menuCaseFileSendHistory','Fallakte > Export- und Versandhistorie'],
    ['menuCaseFileCash','Fallakte > Handkasse'],
    ['menuCaseFileAssets','Fallakte > Vermögensaufstellung'],
    ['menuCaseFileLivelihood','Fallakte > Lebensunterhalt'],
    ['menuCaseFileDebtRegulation','Fallakte > Schuldenregulierung'],
    ['menuCaseFileBanking','Fallakte > Banken'],
    ['menuSettingsBanking','Einstellungen > Banking'],
    ['menuCaseFileHousing','Fallakte > Wohnen'],
    ['menuCaseFileGoalPlanning','Fallakte > Bedarfe & Wille'],
    ['menuCaseFileHealth','Fallakte > Gesundheit'],
    ['menuCaseFileApprovals','Fallakte > Genehmigungen'],
    ['menuCaseFileFolderGenerator','Fallakte > Ordnergenerator'],
    ['menuCaseOrganization','Fallorganisation'],
    ['menuCaseOrgCases','Fallorganisation > Fälle'],
    ['menuCaseOrgArchive','Fallorganisation > Fallarchiv'],
    ['menuCaseOrgOverview','Fallorganisation > Betreuungsübersicht'],
    ['menuCaseOrgContactMonitor','Fallorganisation > Kontaktmonitor'],
    ['menuCaseOrgIntake','Fallorganisation > Fallbeginn (Intake)'],
    ['menuCaseOrgOuttake','Fallorganisation > Fallabschluss (Outtake)'],
    ['menuOfficeOrganization','Büroorganisation'],
    ['menuOfficeInbox','Büroorganisation > Posteingang'],
    ['menuOfficeOnlineForms','Büroorganisation > Online-Formulare'],
    ['menuOfficeFinance','Büroorganisation > Finanzverwaltung'],
    ['menuOfficeInvoices','Büroorganisation > Ausgangsrechnungen'],
    ['menuOfficeMileage','Büroorganisation > Fahrtkostennachweis'],
    ['menuOfficeQualifications','Büroorganisation > Qualifikationsmanager'],
    ['menuBackup','Sicherung'],
    ['menuSettings','Einstellungen'],
    ['menuSettingsDataAdmin','Einstellungen > Datenadministration'],
    ['menuSettingsOfficeProfile','Einstellungen > Bürostammdaten'],
    ['menuSettingsSendAccounts','Einstellungen > Export- und Versandkonten'],
    ['menuSettingsMail','Einstellungen > Mail-Einstellungen'],
    ['menuSettingsCalendarContacts','Einstellungen > Kalender, Aufgaben & Kontakte'],
    ['menuSettingsFileExplorer','Einstellungen: Datei-Explorer'],
    ['menuSettingsMaps','Einstellungen > Karten-Einstellungen'],
    ['menuSettingsAi','Einstellungen > KI-Direktverbindung'],
    ['menuSettingsSystem','Einstellungen > Systemdiagnose'],
    ['menuAdmin','Admin-Menü'],
    ['menuAdminPanel','Admin-Menü > Admin-Panel'],
    ['menuAdminModeSwitch','Admin-Menü > Modus wechseln'],
    ['menuAdminFieldService','Admin-Menü > Außendienst'],
    ['menuAdminPassword','Admin-Menü > Passwort ändern'],
    ['menuAdminMySettings','Admin-Menü > Meine Zugangsdaten'],
    ['menuAdminExtensionTokens','Admin-Menü > Erweiterungs-Zugänge'],
    ['menuAdminLogout','Admin-Menü > Abmelden']
  ];
  const PERM_GROUPS=[
    {title:'Fälle',items:[['viewCases','Fallansicht'],['editCases','Fallbearbeitung'],['caseManagement','Fallverwaltung (anlegen/importieren/archivieren/löschen)']]},
    {title:'Dokumente',items:[['viewDocuments','Dokumentenansicht'],['editDocuments','Dokumentenbearbeitung und -erstellung']]},
    {title:'Büroorganisation',items:[['viewFinance','Finanzenansicht'],['editFinance','Finanzenbearbeitung'],['viewControlling','Controlling einsehen'],['financePersonNames','Personalkosten: Klarnamen sehen (sonst nur die Kennung, z. B. „MA 1“ – auch das Zuordnen verlangt dieses Recht)'],['approveMileage','Fahrtkosten prüfen/genehmigen'],['viewAllQualifications','Qualifikationsmanager: alle Einträge sehen (sonst nur den eigenen)'],['viewAllCases','Fallakten: ALLE Fälle des Büros sehen (aus = nur Fälle, für die die Person zuständig ist, ausdrücklich freigegebene und Fälle ohne Zuständige/n)'],['docsAllCases','Dokumente: alle Fallakten sehen (sonst nur eigene Fälle - Abgleich über „rechtlicher Betreuer" in den Stammdaten; Büroorganisation bleibt sichtbar)']]},
    {title:'KI, Versand & externe Wege',items:[['useAi','KI-Funktionen nutzen (Chats, Posteingang-KI, Fallbeginn/-abschluss)'],['sendMail','E-Mail-/Fax-Versand über die Bürokonten'],['useFieldService','Außendienstmodus nutzen (Dateien erzeugen/Rückgaben übernehmen)'],['useExtension','Browser-Erweiterung nutzen (Formular-Assistent)']]},
    /* Banking (Hibiscus, 2026-07-26): drei Gefahrenstufen - Sehen, Verwalten, Zahlen. */
    {title:'Banking',items:[['viewBankData','Bankdaten ansehen (Konten, Umsätze, Statistiken)'],['manageBankConnections','Banking-Verbindung verwalten (Hibiscus-Zugang, Konten, Abruf)'],['initiatePayments','Überweisungen erstellen, freigeben und einreichen']]},
    {title:'Menüs',items:MENU_PERMISSION_ITEMS},
    {title:'Einstellungen',items:[['manageOfficeProfile','Bürostammdaten bearbeiten'],['manageMapSettings','Karten-Einstellungen bearbeiten'],['manageMailSettings','Mail-Einstellungen verwalten'],['manageCalendarConnections','Kalender-Verbindungen verwalten'],['manageCredentials','Zugangsdaten/API-Keys verändern']]},
    {title:'Administration',items:[['viewAuditLog','Audit-Log einsehen']]}
  ];
  const ALL_PERM_KEYS=PERM_GROUPS.flatMap(g=>g.items.map(([k])=>k));
  function defaultPermBranch(){
    // Spiegel der Server-Defaults (permissions.js): Inhalte-Rechte an, Delegations-Rechte aus.
    // useAi/sendMail/useFieldService/useExtension sind Nutzungs-Rechte mit Default AN.
    const on=['viewCases','editCases','viewDocuments','editDocuments','viewFinance','editFinance','useAi','sendMail','useFieldService','useExtension','docsAllCases','viewBankData',...MENU_PERMISSION_ITEMS.map(([k])=>k)];
    return Object.fromEntries(ALL_PERM_KEYS.map(k=>[k,on.includes(k)]));
  }
    function filteredPersons(){
    const q=userSearchQuery.toLowerCase();
    return personsCache.filter(p=>{
      if(userListFilter==='aktiv'&&!p.aktiv)return false;
      if(userListFilter==='deaktiviert'&&p.aktiv)return false;
      if(userListFilter==='admins'&&!p.isAdmin)return false;
      if(userListFilter==='konto'&&!p.userId)return false;
      if(userListFilter==='ohnekonto'&&(p.userId||p.art==='extern'))return false;
      if(userListFilter==='extern'&&p.art!=='extern')return false;
      /* Deaktivierte standardmaessig ausblenden - wie die alte Nutzerliste zeigt "Alle" nur
         Lebendiges; wer Abgaenge sucht, filtert gezielt. */
      if(userListFilter!=='deaktiviert'&&!p.aktiv)return false;
      if(!q)return true;
      return [p.name,p.firstName,p.lastName,p.kennung,p.username,p.funktion,p.email].some(v=>String(v||'').toLowerCase().includes(q));
    });
  }
  async function personsLaden(){
    try{const r=await fetch('/api/persons',{credentials:'same-origin'});
      personsCache=r.ok?((await r.json()).persons||[]):[];
    }catch(_e){personsCache=[];}
  }

  async function renderUsersTab(body){
    let data;
    try{const res=await fetch('/api/admin/users',{credentials:'same-origin'});data=await res.json()}catch(_e){body.innerHTML='<p>Personen konnten nicht geladen werden.</p>';return}
    usersCache=data.users||[];
    /* Personenregister (Etappe 1): die Liste links kommt aus /api/persons - EINE Liste fuer
       alle. Die fruehere Spiegelleiste "Mitarbeitende ohne Zugang" entfaellt damit ersatzlos:
       es gibt keine zweite Liste mehr, aus der gespiegelt werden muesste. */
    await personsLaden();
    // Stundenumfang (Qualifikationsmanager, büroweit): Cache frisch ziehen, damit die Vorbelegung
    // im Profilformular den gespeicherten Wert zeigt (Feld liegt in office_json 'qualifikationen').
    try{if(window.__qmRefreshHours)await window.__qmRefreshHours();}catch(_e){}
    const mirrorBar='';
    if(selectedUserId&&selectedUserId!=='new'&&!usersCache.some(u=>u.id===selectedUserId))selectedUserId=null;
    if(selectedPersonId&&selectedPersonId!=='new'&&!personsCache.some(p=>p.id===selectedPersonId))selectedPersonId=null;
    body.innerHTML=`
      <div style="display:grid;grid-template-columns:290px minmax(0,1fr);gap:16px;align-items:start">
        ${mirrorBar}
        <div>
          <input id="adminUserSearch" placeholder="Personen suchen …" value="${escAttr(userSearchQuery)}" style="width:100%;box-sizing:border-box;margin-bottom:8px" oninput="window.__adminPanel.userSearch(this.value)">
          <select id="adminUserFilter" style="width:100%;box-sizing:border-box;margin-bottom:10px" onchange="window.__adminPanel.userFilter(this.value)">
            <option value="alle" ${userListFilter==='alle'?'selected':''}>Alle Personen</option>
            <option value="konto" ${userListFilter==='konto'?'selected':''}>Mit Nutzerkonto</option>
            <option value="ohnekonto" ${userListFilter==='ohnekonto'?'selected':''}>Ohne Konto</option>
            <option value="extern" ${userListFilter==='extern'?'selected':''}>Externe</option>
            <option value="admins" ${userListFilter==='admins'?'selected':''}>Nur Admins</option>
            <option value="deaktiviert" ${userListFilter==='deaktiviert'?'selected':''}>Deaktivierte</option>
          </select>
          <div id="adminUserList" style="display:flex;flex-direction:column;gap:5px;max-height:520px;overflow-y:auto">${renderPersonListHTML()}</div>
        </div>
        <div id="adminUserDetail" style="min-width:0">${renderUserDetailHTML()}</div>
      </div>`;
    initNotesAutoGrow();
    // Der Sicherheit-Untertab laedt seinen Protokoll-Auszug asynchron nach - auch beim VOLLEN
    // Tab-Neuaufbau (switchTab nach Aktivieren/Deaktivieren), nicht nur bei rerenderUserDetail().
    if(userDetailTab==='sicherheit'&&selectedUserId&&selectedUserId!=='new'){
      const u=usersCache.find(x=>x.id===selectedUserId);
      if(u)loadUserAuditExcerpt(u);
    }
    if(userDetailTab==='faelle'&&selectedUserId&&selectedUserId!=='new'){
      const u=usersCache.find(x=>x.id===selectedUserId);
      if(u)loadUserCases(u);
    }
  }
  /* Zeile je PERSON: Konto-Personen tragen ihre Kalenderfarbe und die Konto-/Admin-Marken,
     Personen ohne Konto einen neutralen Kreis, Externe die eigene Marke. */
  function renderPersonListHTML(){
    const rows=filteredPersons().map(p=>{
      const sel=p.userId?(selectedUserId===p.userId&&selectedPersonId!=='new'):(selectedPersonId===p.id);
      const u=p.userId?usersCache.find(x=>x.id===p.userId):null;
      const color=p.art==='extern'?'#8a97a4':((u&&u.calendarColor)||'#4a7dab');
      const initialen=((p.firstName||'').charAt(0)+(p.lastName||'').charAt(0)).toUpperCase()||'–';
      const unter=[p.kennung,p.funktion||(p.art==='extern'?'extern':'' )].filter(Boolean).join(' · ')||(p.username?'@'+p.username:'');
      const marke=p.isAdmin?'<span style="flex:0 0 auto;font-size:9px;font-weight:700;letter-spacing:.04em;background:#1f4e78;color:#fff;border-radius:999px;padding:2px 7px">ADMIN</span>'
        :(p.userId?'<span style="flex:0 0 auto;font-size:9px;font-weight:700;letter-spacing:.04em;background:#eaf2f8;color:#2f6e9f;border-radius:999px;padding:2px 7px">KONTO</span>'
        :(p.art==='extern'?'<span style="flex:0 0 auto;font-size:9px;font-weight:700;letter-spacing:.04em;background:#f1eee6;color:#7c6b3f;border-radius:999px;padding:2px 7px">EXTERN</span>':''));
      return `<button type="button" onclick="window.__adminPanel.selectPerson('${escAttr(p.id)}')" style="display:flex;align-items:center;gap:9px;text-align:left;width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid ${sel?'#2f6e9f':'#dfe7ee'};border-radius:9px;background:${sel?'#eef5fb':'#fff'};cursor:pointer">
        <span style="flex:0 0 30px;width:30px;height:30px;border-radius:50%;background:${escAttr(color)};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700">${esc(initialen)}</span>
        <span style="min-width:0;flex:1">
          <span style="display:block;font-weight:600;font-size:12.5px;color:#1f2933;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name||p.kennung||'(ohne Name)')}</span>
          <span style="display:block;font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(unter)}${p.aktiv?'':' · deaktiviert'}</span>
        </span>
        ${marke}
      </button>`;
    }).join('');
    return rows||'<p style="font-size:12px;color:var(--muted)">Keine Personen gefunden.</p>';
  }
  function userDetailTabButton(tab,label){
    return `<button type="button" class="${userDetailTab===tab?'active':''}" onclick="window.__adminPanel.userDetailTab('${tab}')">${label}</button>`;
  }
  function renderUserDetailHTML(){
    /* Personen-Weiche: eine Person ohne Konto (oder das Neu-Formular) zeigt das schlanke
       Personen-Formular; Konto-Personen laufen unveraendert durch die Nutzer-Detailmaschinerie. */
    if(selectedPersonId&&!selectedUserId)return personDetailHTML();
    if(!selectedUserId)return '<div class="card"><p style="margin:0;color:var(--muted)">Person links auswählen oder oben „Neue Person anlegen“.</p></div>';
    const isNew=selectedUserId==='new';
    const u=isNew?null:usersCache.find(x=>x.id===selectedUserId);
    if(!isNew&&!u)return '';
    const head=isNew?'Neue/n Nutzer/in anlegen':`${esc(u.displayName||u.username)} <span style="font-weight:400;color:var(--muted);font-size:12px">(@${esc(u.username)})</span>`;
    return `
      <div class="card">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px">
          <h3 style="margin:0">${head}</h3>
          ${isNew?'':`<div class="adm-seg" style="margin-left:auto">${userDetailTabButton('profil','Profil')}${userDetailTabButton('rechte','Rechte')}${userDetailTabButton('faelle','Fälle')}${userDetailTabButton('sicherheit','Sicherheit')}</div>`}
        </div>
        <div id="adminUserDetailBody">${userDetailTab==='profil'||isNew?userProfileFormHTML(u):userDetailTab==='rechte'?userRightsFormHTML(u):userDetailTab==='faelle'?userCasesHTML(u):userSecurityHTML(u)}</div>
      </div>`;
  }
  /* Untertab „Fälle" (2026-07-26): Fallzuordnung je Nutzer. Vier Stufen; „zuständig" ist die
     Zuordnung selbst (cases.owner_user_id), „bearbeiten"/„sehen" sind Freigaben (case_access). */
  const CASE_STUFEN=[['none','kein Zugriff'],['read','sehen'],['write','bearbeiten'],['owner','zuständig']];
  window.__admUserCases={};
  function userCasesHTML(u){
    if(u&&u.isAdmin){
      return `<p class="status-line" style="margin:0">${esc(u.displayName||u.username)} ist Administrator und sieht dadurch ohnehin alle Fälle. Eine Zuordnung ist hier wirkungslos.</p>`;
    }
    return `<div id="admUserCasesBox"><p class="status-line" style="margin:0">Fälle werden geladen …</p></div>`;
  }
  async function loadUserCases(u){
    const box=document.getElementById('admUserCasesBox');
    if(!box||!u||u.isAdmin)return;
    let daten=null;
    try{
      const r=await fetch('/api/admin/users/'+encodeURIComponent(u.id)+'/cases',{credentials:'same-origin'});
      if(!r.ok)throw new Error('Status '+r.status);
      daten=await r.json();
    }catch(e){
      box.innerHTML='<p class="status-line" style="margin:0;color:#a4442c">Die Fallzuordnung konnte nicht geladen werden ('+esc(String(e&&e.message||e))+').</p>';
      return;
    }
    const faelle=(daten&&daten.faelle)||[];
    window.__admUserCases[u.id]=faelle;
    if(!faelle.length){box.innerHTML='<p class="status-line" style="margin:0">Es sind noch keine Fälle angelegt.</p>';return}
    const zeilen=faelle.map(f=>{
      const fremd=f.stufe!=='owner'&&f.ownerUserId!=null;
      const hinweis=fremd?`<span style="color:#7b8b99;font-size:11.5px">zuständig: ${esc(f.ownerName||'anderes Konto')}</span>`
        :(f.ownerUserId==null&&f.stufe!=='owner'?'<span style="color:#7b8b99;font-size:11.5px">niemandem zugeordnet – für alle sichtbar</span>':'');
      return `<tr data-case-row="${escAttr(f.id)}">
        <td style="padding:6px 8px;border-bottom:1px solid #eef3f8">
          <div style="font-weight:600">${esc(f.label||'Fall')}${f.archived?' <span style="color:#7b8b99;font-weight:400">(Archiv)</span>':''}</div>
          <div style="color:#7b8b99;font-size:11.5px">${esc(f.fileNumber||'ohne Aktenzeichen')}${hinweis?' · ':''}${hinweis}</div>
        </td>
        <td style="padding:6px 8px;border-bottom:1px solid #eef3f8;text-align:right;white-space:nowrap">
          <select data-case-stufe="${escAttr(f.id)}" style="min-width:140px">
            ${CASE_STUFEN.map(([w,l])=>`<option value="${w}" ${f.stufe===w?'selected':''}>${l}</option>`).join('')}
          </select>
        </td></tr>`;
    }).join('');
    box.innerHTML=`
      <p class="status-line" style="margin:0 0 10px">Zuordnung von <strong>${esc(u.displayName||u.username)}</strong>.
        „Zuständig" ist die Fallverantwortung – ein Fall hat genau eine zuständige Person; die Übernahme entzieht sie dem bisherigen Konto.
        Fälle ohne zuständige Person sind für alle sichtbar.</p>
      <div style="max-height:46vh;overflow:auto;border:1px solid #e3ecf4;border-radius:8px">
        <table style="width:100%;border-collapse:collapse;font-size:13px"><tbody>${zeilen}</tbody></table>
      </div>
      <div class="button-row" style="margin-top:12px;display:flex;gap:8px;align-items:center">
        <button type="button" class="btn" onclick="window.__admSaveUserCases(${Number(u.id)})">Fallzuordnung speichern</button>
        <button type="button" class="btn light" onclick="window.__admSetAllUserCases('none')">Alle auf „kein Zugriff"</button>
        <span id="admUserCasesHint" style="color:#7b8b99;font-size:12px"></span>
      </div>`;
  }
  window.__admSetAllUserCases=function(wert){
    document.querySelectorAll('[data-case-stufe]').forEach(sel=>{sel.value=wert;});
  };
  window.__admSaveUserCases=async function(userId){
    const hint=document.getElementById('admUserCasesHint');
    const faelle=[].slice.call(document.querySelectorAll('[data-case-stufe]')).map(sel=>({
      id:sel.getAttribute('data-case-stufe'), stufe:sel.value
    }));
    if(hint)hint.textContent='Wird gespeichert …';
    try{
      const r=await fetch('/api/admin/users/'+encodeURIComponent(userId)+'/cases',{
        method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({faelle})});
      if(!r.ok){let m='';try{m=(await r.json()).error||'';}catch(_e){}throw new Error(m||('Status '+r.status));}
      const j=await r.json();
      const teile=[];
      if(j.uebernommen)teile.push(j.uebernommen+' Fall/Fälle übernommen');
      if(j.entzogen)teile.push(j.entzogen+' Zuständigkeit(en) abgegeben (jetzt ohne zuständige Person)');
      if(hint)hint.textContent='Gespeichert.'+(teile.length?' '+teile.join(', ')+'.':'');
      const u=usersCache.find(x=>x.id===userId);
      if(u)loadUserCases(u);
    }catch(e){
      if(hint)hint.textContent='Fehlgeschlagen: '+String(e&&e.message||e);
    }
  };
  function profileField(id,label,value,type){
    return `<div class="review-field"><label>${label}</label><input id="${id}" type="${type||'text'}" value="${escAttr(value||'')}"></div>`;
  }
  /* Gegliedertes Profil (30.08.2026, Nutzerwunsch "optimiere die Felder rechts"): 20 Felder
     ohne Ordnung waren nicht lesbar. Vier Abschnitte in DERSELBEN Grid-Spur (grid-column:1/-1),
     damit die Spaltenaufteilung erhalten bleibt. Feld-IDs unveraendert - Formular-Sammler und
     Pruefstand haengen daran.
     ENTFERNT: "Bevorzugte Darstellung" + "Automatische Nachtdarstellung". Beides ist eine
     persoenliche Wahl, die jede Person unter Darstellung & Bedienung selbst trifft; wo das
     Buero es vorgeben will, gibt es dort die Vorgabe je Buero/Rolle/Person (mit "zwingend
     oder ueberschreibbar", was dieses Feld nie konnte). Nebenbei behoben: der Sammler schickte
     IMMER einen Wert mit - beim Speichern irgendeines anderen Feldes bekam eine Person ohne
     eigene Wahl still ein hartes "hell" und war damit gegen jede Buerovorgabe immunisiert. */
  function profilAbschnitt(titel){
    return `<div class="profil-abschnitt">${esc(titel)}</div>`;
  }
  function userProfileFormHTML(u){
    const isNew=!u;
    return `
      <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
        ${profilAbschnitt('Zugang')}
        ${isNew?profileField('adminUserUsername','Nutzername *',''):`<div class="review-field"><label>Nutzername</label><input value="${escAttr(u.username)}" disabled></div>`}
        ${isNew?`<div class="review-field"><label>Passwort *</label><input id="adminUserPassword" type="password"></div>`:''}
        ${profileField('adminUserDisplayName','Anzeigename',u?.displayName)}
        ${(!isNew&&window.__appMode==='online')?`<div class="review-field"><label>Rolle (Rechte &amp; Vorgaben)</label><select id="adminUserRolle" disabled data-user-rolle="${Number(u.id)}"><option value="">– wird geladen … –</option></select><span class="feld-hilfe">Was sie in der Software darf – Rechte und Vorgaben.</span></div>`:''}
        ${profilAbschnitt('Person')}
        ${profileField('adminUserSalutation','Anrede/Titel',u?.salutation)}
        ${profileField('adminUserFirstName','Vorname',u?.firstName)}
        ${profileField('adminUserLastName','Nachname',u?.lastName)}
        ${profileField('adminUserEmail','E-Mail (dienstlich)',u?.email,'email')}
        ${profileField('adminUserPhone','Telefon',u?.phone)}
        ${profileField('adminUserMobile','Mobil',u?.mobile)}
        ${profilAbschnitt('Im Büro')}
        <div class="review-field"><label>Funktion / Berufsbezeichnung</label><input id="adminUserJobTitle" value="${escAttr(u?.jobTitle||'')}" data-combo="office_jobTitle" autocomplete="off"><span class="feld-hilfe">Berufsbezeichnung – steht in Listen und Excel.</span></div>
        <div class="review-field"><label>Führt eigene Betreuungen</label><label class="adm-checkbox-row"><input id="adminUserIstBetreuer" type="checkbox" ${u?.istBetreuer?'checked':''}> Ist rechtliche:r Betreuer:in</label><span class="feld-hilfe">Steht dann bei Fällen in der Betreuer-Auswahl.</span></div>
        ${profileField('adminUserMaKennung','Mitarbeiterkennung (MA 1 …)',u?.maKennung)}
        ${profileField('adminUserInitials','Kürzel (2-3 Buchstaben)',u?.initials)}
        <div class="review-field"><label>Stundenumfang der Stelle (Std./Woche)</label><input id="adminUserWeeklyHours" type="number" min="0" step="0.5" value="${escAttr(window.__qmGetStundenumfang&&u?window.__qmGetStundenumfang(u.firstName,u.lastName):'')}"></div>
        ${profileField('adminUserJoinedAt','Eintrittsdatum',u?.joinedAt,'date')}
        ${profileField('adminUserLeftAt','Austrittsdatum',u?.leftAt,'date')}
        ${profilAbschnitt('Anzeige & Notizen')}
        <div class="review-field"><label>Kalenderfarbe</label><input id="adminUserCalendarColor" type="color" value="${escAttr(u?.calendarColor||'#4a7dab')}" style="height:34px;width:130px;padding:2px"><span class="feld-hilfe">Farbe der Termine dieser Person im Kalender.</span></div>
        <div class="review-field" style="grid-column:1/-1"><label>Notizen (nur für Admins sichtbar)</label><textarea id="adminUserNotes" rows="1" style="min-height:32px;height:32px;resize:vertical" oninput="window.__adminPanel.autoGrowNotes(this)">${esc(u?.notes||'')}</textarea></div>
      </div>
      <div class="button-row" style="margin-top:12px">
        <button type="button" class="btn" onclick="window.__adminPanel.saveUserProfile(${u?u.id:'null'})">${u?'Profil speichern':'Nutzer anlegen'}</button>
        ${u?'':'<button type="button" class="btn secondary" onclick="window.__adminPanel.selectUser(null)">Abbrechen</button>'}
      </div>`;
  }
  function userRightsFormHTML(u){
    const perms=u.permissions&&u.permissions.local?u.permissions:{local:defaultPermBranch(),online:defaultPermBranch()};
    const admin=!!u.isAdmin;
    const cb=(id,checked,disabled)=>`<input type="checkbox" id="${id}" ${checked?'checked':''} ${disabled?'disabled':''} style="width:auto">`;
    const matrixRows=PERM_GROUPS.map(g=>`
      <tr><td colspan="3" style="padding:9px 8px 4px;font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#41586b">${esc(g.title)}</td></tr>
      ${g.items.map(([key,label])=>`<tr style="border-bottom:1px solid #eef2f5">
        <td style="padding:5px 8px;font-size:12.5px">${esc(label)}</td>
        <td style="padding:5px 8px;text-align:center">${cb('permL_'+key,admin||!!perms.local[key],admin)}</td>
        <td style="padding:5px 8px;text-align:center">${cb('permO_'+key,admin||!!perms.online[key],admin)}</td>
      </tr>`).join('')}`).join('');
    return `
      <div class="button-row" style="margin-bottom:10px">
        <label><input type="checkbox" id="adminUserIsAdmin" ${admin?'checked':''} style="width:auto" onchange="window.__adminPanel.adminToggleRerender(this.checked)"> <strong>Administrator</strong> (alle Rechte in beiden Modi, nicht einschränkbar)</label>
      </div>
      <div class="button-row" style="margin-bottom:10px">
        <label><input type="checkbox" id="adminUserAllowLocal" ${u.allowLocal?'checked':''} style="width:auto"> Lokal-Modus nutzen</label>
        <label><input type="checkbox" id="adminUserAllowOnline" ${u.allowOnline?'checked':''} style="width:auto"> Online-Modus nutzen</label>
        <label><input type="checkbox" id="adminUserModeSwitch" ${u.allowModeSwitch?'checked':''} style="width:auto"> Moduswechsel ohne Neuanmeldung</label>
      </div>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse">
        <thead><tr style="border-bottom:2px solid var(--line)">
          <th style="text-align:left;padding:6px 8px;font-size:12px;vertical-align:top">Recht</th>
          <th style="padding:6px 8px;font-size:12px;width:110px;text-align:center;vertical-align:top">Lokal${admin?'':`<br><span class="adm-colact"><button type="button" onclick="window.__adminPanel.setPermColumn('L',true)">alle</button><button type="button" onclick="window.__adminPanel.setPermColumn('L',false)">keine</button></span>`}</th>
          <th style="padding:6px 8px;font-size:12px;width:110px;text-align:center;vertical-align:top">Online${admin?'':`<br><span class="adm-colact"><button type="button" onclick="window.__adminPanel.setPermColumn('O',true)">alle</button><button type="button" onclick="window.__adminPanel.setPermColumn('O',false)">keine</button></span>`}</th>
        </tr></thead>
        <tbody>${matrixRows}</tbody>
      </table></div>
      <div class="button-row" style="margin-top:12px"><button type="button" class="btn" onclick="window.__adminPanel.saveUserRights(${u.id})">Rechte speichern</button></div>`;
  }
  function userSecurityHTML(u){
    return `
      <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
        <div class="review-field"><label>Neues Passwort setzen</label><input id="adminUserNewPassword" type="password" placeholder="mind. 8 Zeichen"></div>
        <div class="review-field"><label>Konto angelegt</label><input value="${escAttr(u.createdAt||'')}" disabled></div>
      </div>
      <div class="button-row" style="margin:10px 0;flex-wrap:nowrap">
        <button type="button" class="btn" style="white-space:nowrap" onclick="window.__adminPanel.resetUserPassword(${u.id})">Passwort zurücksetzen</button>
        <button type="button" class="btn ${u.active===false?'':'secondary'}" style="white-space:nowrap" onclick="window.__adminPanel.toggleUserActive(${u.id},${u.active===false?'true':'false'})">${u.active===false?'Konto aktivieren':'Konto deaktivieren'}</button>
        <button type="button" class="btn danger" style="margin-left:auto;white-space:nowrap" onclick="window.__adminPanel.deleteUser(${u.id},'${escAttr(u.username)}')">Nutzer löschen</button>
      </div>
      ${u.active===false?'<div class="status-line warn" style="margin-bottom:10px">Dieses Konto ist deaktiviert - Anmeldung gesperrt, alle Daten/Zuordnungen bleiben erhalten.</div>':''}
      <h4 style="margin:14px 0 6px">Letzte Protokoll-Einträge dieses Nutzers</h4>
      <div id="adminUserAuditExcerpt" style="font-size:11.5px;color:var(--muted)">Lade …</div>`;
  }
  async function loadUserAuditExcerpt(u){
    const el=document.getElementById('adminUserAuditExcerpt');
    if(!el)return;
    try{
      const res=await fetch('/api/admin/audit-log',{credentials:'same-origin'});
      const data=await res.json();
      const rel=(data.entries||[]).filter(e=>e.actorUsername===u.username||(e.targetType==='user'&&String(e.targetId)===String(u.id))).slice(0,10);
      el.innerHTML=rel.length?`<table style="width:100%;border-collapse:collapse;font-size:11.5px">${rel.map(e=>`<tr style="border-bottom:1px solid #eef2f5"><td style="padding:4px 6px;white-space:nowrap">${esc(window.__formatOfficeTime(e.createdAt))}</td><td style="padding:4px 6px">${esc(e.action)}</td><td style="padding:4px 6px">${esc(e.targetType)} ${esc(e.targetId)}</td></tr>`).join('')}</table>`:'Keine Einträge zu diesem Nutzer.';
    }catch(_e){el.textContent='Protokoll konnte nicht geladen werden.'}
  }
  // Notizen-Textarea: startet einzeilig, waechst beim Tippen mit dem Inhalt mit (Deckel 320px),
  // bleibt aber per Maus vertikal ziehbar (resize:vertical, siehe Formular-Markup) - dasselbe
  // Muster wie autoGrowNotiz im Kalender-Modul, hier bewusst eigenstaendig, damit das Admin-Panel
  // nicht von der Ladereihenfolge eines anderen Skriptblocks abhaengt.
  function autoGrowNotes(ta){
    if(!ta)return;
    ta.style.height='auto';
    ta.style.height=Math.min(ta.scrollHeight+2,320)+'px';
  }
  function initNotesAutoGrow(){
    const ta=document.getElementById('adminUserNotes');
    if(ta&&ta.value)autoGrowNotes(ta);
  }
  function selectPerson(pid){
    const p=personsCache.find(x=>x.id===pid);
    if(!p)return;
    selectedPersonId=pid;
    if(p.userId){selectedUserId=p.userId;userDetailTab='profil';}
    else selectedUserId=null;
    rerenderUserDetail();
    try{document.getElementById('adminUserList').innerHTML=renderPersonListHTML();}catch(_e){}
  }
  function showPersonForm(){selectedPersonId='new';selectedUserId=null;rerenderUserDetail();}
  /* Naechste freie Kennung ueber ALLE Personen (auch deaktivierte!) - Kennungen werden nie
     wiederverwendet, deshalb zaehlt der Vorschlag den historischen Hoechststand hoch. */
  function personKennungVorschlag(){
    const nums=personsCache.map(p=>{const m=/^MA\s*(\d+)$/i.exec(String(p.kennung||'').trim());return m?Number(m[1]):0});
    return 'MA '+((nums.length?Math.max(...nums,0):0)+1);
  }
  function personDetailHTML(){
    const isNew=selectedPersonId==='new';
    const p=isNew?{art:'intern',aktiv:true}:personsCache.find(x=>x.id===selectedPersonId);
    if(!p)return '';
    const feld=(id,label,wert,platz)=>`<div class="review-field"><label>${label}</label><input id="${id}" value="${escAttr(wert||'')}" placeholder="${escAttr(platz||'')}"></div>`;
    const stunden=(!isNew&&window.__qmGetStundenumfang)?window.__qmGetStundenumfang(p.firstName,p.lastName):'';
    const kopf=isNew?'Neue Person anlegen':`${esc(p.name||'(ohne Name)')} <span style="font-weight:400;color:var(--muted);font-size:12px">${p.art==='extern'?'(extern)':'(ohne Nutzerkonto)'}</span>`;
    return `<div class="card">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px"><h3 style="margin:0">${kopf}</h3>
        ${p.aktiv?'':'<span class="da-chip miss">deaktiviert</span>'}</div>
      ${isNew?`<div class="review-field" style="max-width:340px;margin-bottom:10px"><label>Art</label><select id="perArt" onchange="(function(a){var w=document.getElementById('perInternFelder'),h=document.getElementById('perKennungHinweis'),k=document.getElementById('perKennung');var ex=a.value==='extern';if(w)w.style.display=ex?'none':'contents';if(h)h.hidden=ex;if(ex&&k)k.value='';})(this)"><option value="intern">Intern (Mitarbeiter/in des Büros)</option><option value="extern">Extern (z. B. externe Betreuer/in)</option></select></div>`:''}
      <div class="review-grid" style="grid-template-columns:repeat(3,1fr)">
        ${feld('perFirst','Vorname',p.firstName)}
        ${feld('perLast','Nachname',p.lastName)}
        ${feld('perFunktion','Funktion / Berufsbezeichnung',p.funktion,p.art==='extern'?'z. B. Rechtsanwalt, Betreuungsverein':'')}
        <div class="review-field"><label>Führt eigene Betreuungen</label><label class="adm-checkbox-row"><input id="perIstBetreuer" type="checkbox" ${p.istBetreuer?'checked':''}> Ist rechtliche:r Betreuer:in</label></div>
        ${feld('perEmail','E-Mail',p.email)}
        ${feld('perPhone','Telefon',p.phone)}
        ${feld('perMobile','Mobil',p.mobile)}
        <div id="perInternFelder" style="display:${(!isNew&&p.art==='extern')?'none':'contents'}">
        ${feld('perKennung','Mitarbeiterkennung (MA 1 …)',p.kennung,isNew?personKennungVorschlag():'')}
        <div class="review-field"><label>Stundenumfang (Std./Woche)</label><input id="perStunden" type="number" min="0" step="0.5" value="${escAttr(stunden)}"></div>
        </div>
      </div>
      ${(!isNew&&!p.userId&&p.art!=='extern')?'<p class="set-hilfe" style="margin:2px 0 8px">Eine <strong>Rolle</strong> (Rechte-Schablone) lässt sich erst nach „Konto anlegen“ zuweisen – Rollen wirken auf Nutzerkonten.</p>':''}
      <p class="status-line" style="margin:10px 0 12px" ${(!isNew&&p.art==='extern')?'hidden':''} id="perKennungHinweis">Die Kennung ist das <strong>Pseudonym</strong> der Person (z. B. für anonymisierte Gehaltsangaben in den Bürofinanzen) – einmal vergeben, wird sie nie erneut genutzt. Externe Personen tragen keine Kennung.</p>
      <div class="button-row" style="align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn" onclick="window.__adminPanel.savePerson()">${isNew?'Person anlegen':'Speichern'}</button>
        ${(!isNew&&p.art!=='extern'&&p.aktiv)?`<button type="button" class="btn light" title="Öffnet das Konto-Formular, vorbefüllt aus dieser Person – beim Speichern wird das Konto mit ihr verknüpft" onclick="window.__adminPanel.personKontoAnlegen('${escAttr(p.id)}')">Konto anlegen</button>`:''}
        ${(!isNew&&p.art!=='extern')?`<button type="button" class="btn light" onclick="window.__adminPanel.personAktiv('${escAttr(p.id)}',${p.aktiv?'false':'true'})">${p.aktiv?'Deaktivieren':'Aktivieren'}</button>`:''}
        ${(!isNew&&p.art==='extern')?`<button type="button" class="btn danger" onclick="window.__adminPanel.personLoeschen('${escAttr(p.id)}')">Löschen</button>`:''}
      </div>
    </div>`;
  }
  async function savePerson(){
    const v=id=>{const el=document.getElementById(id);return el?el.value.trim():undefined};
    const isNew=selectedPersonId==='new';
    const body={firstName:v('perFirst'),lastName:v('perLast'),funktion:v('perFunktion'),
      email:v('perEmail'),phone:v('perPhone'),mobile:v('perMobile'),
      istBetreuer:!!document.getElementById('perIstBetreuer')?.checked};
    if(isNew){const a=document.getElementById('perArt');body.art=a?a.value:'intern';}
    /* Kennung nur fuer INTERNE mitschicken - Externe tragen keine (der Server lehnt sie ab). */
    const bestand=isNew?null:personsCache.find(x=>x.id===selectedPersonId);
    const wirdExtern=isNew?body.art==='extern':!!(bestand&&bestand.art==='extern');
    if(!wirdExtern)body.kennung=v('perKennung');
    if(!body.firstName&&!body.lastName){toast('Bitte mindestens Vor- oder Nachname angeben.');return}
    let res,data;
    try{
      res=await fetch(isNew?'/api/persons':'/api/persons/'+encodeURIComponent(selectedPersonId),{
        method:isNew?'POST':'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      data=await res.json().catch(()=>({}));
    }catch(_e){toast('Server nicht erreichbar.');return}
    if(!res.ok){toast(data.error||'Speichern fehlgeschlagen.');return}
    const stunden=v('perStunden');
    if(!wirdExtern&&stunden!==undefined&&window.__qmSetStundenumfang){
      try{await window.__qmSetStundenumfang(body.firstName||'',body.lastName||'',stunden);}catch(_e){}
    }
    toast(isNew?'Person angelegt.':'Person gespeichert.');
    selectedPersonId=(data.person&&data.person.id)||selectedPersonId;
    await switchTab('users');
  }
  async function personAktiv(pid,an){
    try{
      const r=await fetch('/api/persons/'+encodeURIComponent(pid),{method:'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({aktiv:!!an})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){toast(d.error||'Änderung fehlgeschlagen.');return}
      toast(an?'Person aktiviert.':'Person deaktiviert – die Kennung bleibt vergeben.');
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function personLoeschen(pid){
    const p=personsCache.find(x=>x.id===pid);
    if(!confirm('Externe Person „'+((p&&p.name)||'')+'“ endgültig löschen?'))return;
    try{
      const r=await fetch('/api/persons/'+encodeURIComponent(pid),{method:'DELETE',credentials:'same-origin'});
      const d=await r.json().catch(()=>({}));
      if(!r.ok){toast(d.error||'Löschen fehlgeschlagen.');return}
      toast('Externe Person gelöscht.');
      selectedPersonId=null;
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  /* Bugjagd 30.08.2026: die Ziel-Person reist als ID bis zum POST /users mit. Vorher
     verknuepfte der Server nur per Namensabgleich - wer im vorbefuellten Formular den Namen
     korrigierte (Tippfehler!), bekam eine Duplikat-Person, und die Kennung klemmte fuer
     immer auf der Waise. */
  let kontoAnlegenPersonId=null;
  function personKontoAnlegen(pid){
    const p=personsCache.find(x=>x.id===pid);
    if(!p)return;
    newUserFromEmployee(p.firstName||'',p.lastName||'',p.funktion||'',p.kennung||'');
    kontoAnlegenPersonId=pid;
  }
  /* Rollen-Wahl je Person (Umbau 30.08.2026, Nutzerentscheidung): "Personen" ist das
     zentrale Menue je Mensch - die Rolle wird HIER gewaehlt, der Reiter Rollen & Vorgaben
     pflegt nur noch den Katalog. Asynchron befuellt (Select startet gesperrt, bekannte
     Lade-Race-Regel), gespeichert sofort ueber die Rollen-API des Einstellungsmenues. */
  async function adminRolleFuellen(){
    const sel=document.getElementById('adminUserRolle');
    if(!sel||!window.__einRollenApi)return;
    const uid=sel.getAttribute('data-user-rolle');
    try{
      const d=await window.__einRollenApi.holen();
      const aktuelle=d.zuweisungen[String(uid)]||'';
      sel.innerHTML='<option value="">– keine Rolle –</option>'+d.rollen.map(r=>
        `<option value="${escAttr(r.id)}"${r.id===aktuelle?' selected':''}>${esc(r.name)}${r.hatSchablone?'':' (ohne Rechte-Schablone)'}</option>`).join('');
      sel.disabled=false;
      sel.onchange=async()=>{
        sel.disabled=true;
        try{await window.__einRollenApi.setzen(uid,sel.value||'');}finally{sel.disabled=false;}
      };
    }catch(_e){sel.innerHTML='<option value="">– Rollen nicht ladbar –</option>';}
  }
  function rerenderUserDetail(){
    const box=document.getElementById('adminUserDetail');
    if(box)box.innerHTML=renderUserDetailHTML();
    if(userDetailTab==='profil')adminRolleFuellen();
    const listBox=document.getElementById('adminUserList');
    if(listBox)listBox.innerHTML=renderPersonListHTML();
    initNotesAutoGrow();
    if(userDetailTab==='sicherheit'&&selectedUserId&&selectedUserId!=='new'){
      const u=usersCache.find(x=>x.id===selectedUserId);
      if(u)loadUserAuditExcerpt(u);
    }
    if(userDetailTab==='faelle'&&selectedUserId&&selectedUserId!=='new'){
      const u=usersCache.find(x=>x.id===selectedUserId);
      if(u)loadUserCases(u);
    }
  }
  function selectUser(id){selectedUserId=id;userDetailTab='profil';
    const p=personsCache.find(x=>x.userId===id);selectedPersonId=p?p.id:null;
    rerenderUserDetail()}
  function setUserDetailTab(tab){userDetailTab=tab;rerenderUserDetail()}
  function setUserSearch(v){userSearchQuery=v;const listBox=document.getElementById('adminUserList');if(listBox)listBox.innerHTML=renderPersonListHTML()}
  function setUserFilter(v){userListFilter=v;const listBox=document.getElementById('adminUserList');if(listBox)listBox.innerHTML=renderPersonListHTML()}
  // "Neuen Nutzer anlegen" (Kopfzeilen-Button der Tab-Leiste ruft weiterhin showUserForm auf).
  function showUserForm(){selectedUserId='new';selectedPersonId=null;kontoAnlegenPersonId=null;userDetailTab='profil';rerenderUserDetail()}
  // Mitarbeiter/in aus den Bürostammdaten -> neuen Login-Zugang mit vorbefülltem Formular anlegen
  // (Spiegelung der Mitarbeiterliste, Nutzerwunsch). Prefill nach dem Neu-Rendern des leeren Formulars.
  function newUserFromEmployee(firstName,lastName,role,maKennung){
    selectedUserId='new';kontoAnlegenPersonId=null;userDetailTab='profil';rerenderUserDetail();
    setTimeout(function(){
      var set=function(id,v){var el=document.getElementById(id);if(el&&v!=null&&v!=='')el.value=v;};
      set('adminUserFirstName',firstName);set('adminUserLastName',lastName);
      set('adminUserJobTitle',role);set('adminUserMaKennung',maKennung);
      set('adminUserDisplayName',[firstName,lastName].filter(Boolean).join(' '));
      var un=document.getElementById('adminUserUsername');
      if(un&&!un.value){var base=((String(firstName||'').charAt(0))+String(lastName||'')).toLowerCase().replace(/[^a-z0-9.]/g,'');if(base)un.value=base;}
      try{var uh=document.getElementById('adminUserWeeklyHours');if(uh&&!uh.value&&window.__qmGetStundenumfang){var h=window.__qmGetStundenumfang(firstName,lastName);if(h)uh.value=h;}}catch(_e){}
    },50);
  }
  // Admin-Haken im Rechte-Tab: Matrix sofort gesperrt/entsperrt darstellen. Der Haken selbst wird
  // dabei ueber das (noch ungespeicherte) Nutzerobjekt im Cache gespiegelt, damit das Neu-Rendern
  // den gerade gesetzten Zustand nicht verwirft - gespeichert wird erst per "Rechte speichern".
  function adminToggleRerender(checked){
    const u=usersCache.find(x=>x.id===selectedUserId);
    if(u){u.isAdmin=checked;rerenderUserDetail()}
  }
  function setPermColumn(side,value){
    ALL_PERM_KEYS.forEach(key=>{
      const el=document.getElementById(`perm${side}_`+key);
      if(el&&!el.disabled)el.checked=value;
    });
  }
  function collectProfilePayload(isNew){
    const val=id=>document.getElementById(id)?.value??'';
    const payload={
      displayName:val('adminUserDisplayName').trim(),
      salutation:val('adminUserSalutation').trim(),
      firstName:val('adminUserFirstName').trim(),
      lastName:val('adminUserLastName').trim(),
      email:val('adminUserEmail').trim(),
      phone:val('adminUserPhone').trim(),
      mobile:val('adminUserMobile').trim(),
      jobTitle:val('adminUserJobTitle').trim(),
      initials:val('adminUserInitials').trim(),
      maKennung:val('adminUserMaKennung').trim(),
      istBetreuer:!!document.getElementById('adminUserIstBetreuer')?.checked,
      joinedAt:val('adminUserJoinedAt').trim(),
      leftAt:val('adminUserLeftAt').trim(),
      calendarColor:val('adminUserCalendarColor').trim(),

      notes:val('adminUserNotes').trim()
    };
    if(isNew){
      payload.username=val('adminUserUsername').trim();
      payload.password=val('adminUserPassword');
      // Neu angelegte Nutzer starten mit den Katalog-Defaults; Zugang/Rechte werden danach im
      // Rechte-Tab gepflegt (allowLocal standardmaessig an, damit ein frisch angelegtes Konto
      // nicht versehentlich komplett zugangslos ist).
      payload.allowLocal=true;
    }
    return payload;
  }
  async function saveUserProfile(userId){
    const isNew=!userId;
    const payload=collectProfilePayload(isNew);
    // Stundenumfang liegt NICHT in der users-Tabelle, sondern büroweit im Qualifikationsmanager-
    // Speicher (office_json 'qualifikationen', Schlüssel = Name) – hier vor dem Neu-Rendern auslesen.
    const weeklyHours=document.getElementById('adminUserWeeklyHours')?.value??'';
    if(isNew&&!payload.username){toast('Bitte einen Nutzernamen vergeben.');return}
    if(isNew&&!payload.password){toast('Bitte ein Passwort vergeben.');return}
    if(isNew&&kontoAnlegenPersonId)payload.personId=kontoAnlegenPersonId;
    const url=isNew?'/api/admin/users':`/api/admin/users/${userId}`;
    try{
      const res=await fetch(url,{method:isNew?'POST':'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Speichern fehlgeschlagen.');return}
      try{if(window.__qmSetStundenumfang&&(payload.firstName||payload.lastName))await window.__qmSetStundenumfang(payload.firstName,payload.lastName,weeklyHours);}catch(_e){}
      toast(isNew?'Nutzer angelegt.':'Profil gespeichert.');
      if(isNew)kontoAnlegenPersonId=null;
      selectedUserId=data.user?data.user.id:selectedUserId;
      if(isNew)userDetailTab='rechte';
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function saveUserRights(userId){
    const branch=side=>Object.fromEntries(ALL_PERM_KEYS.map(key=>[key,!!document.getElementById(`perm${side}_`+key)?.checked]));
    const payload={
      isAdmin:document.getElementById('adminUserIsAdmin').checked,
      allowLocal:document.getElementById('adminUserAllowLocal').checked,
      allowOnline:document.getElementById('adminUserAllowOnline').checked,
      allowModeSwitch:document.getElementById('adminUserModeSwitch').checked,
      permissions:{local:branch('L'),online:branch('O')}
    };
    try{
      const res=await fetch(`/api/admin/users/${userId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Speichern fehlgeschlagen.');return}
      toast('Rechte gespeichert.');
      userDetailTab='rechte';
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function resetUserPassword(userId){
    const pw=document.getElementById('adminUserNewPassword').value;
    if(!pw||pw.length<8){toast('Neues Passwort muss mindestens 8 Zeichen haben.');return}
    try{
      const res=await fetch(`/api/admin/users/${userId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pw})});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Zurücksetzen fehlgeschlagen.');return}
      toast('Passwort zurückgesetzt.');
      document.getElementById('adminUserNewPassword').value='';
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function toggleUserActive(userId,makeActive){
    try{
      const res=await fetch(`/api/admin/users/${userId}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:makeActive})});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Änderung fehlgeschlagen.');return}
      toast(makeActive?'Konto aktiviert.':'Konto deaktiviert.');
      userDetailTab='sicherheit';
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  async function deleteUser(userId,username){
    if(!confirm(`Nutzer „${username}“ wirklich löschen? (Tipp: „Deaktivieren“ sperrt nur die Anmeldung und erhält die Historie.)`))return;
    try{
      const res=await fetch(`/api/admin/users/${userId}`,{method:'DELETE',credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Löschen fehlgeschlagen.');return}
      toast('Nutzer gelöscht.');
      selectedUserId=null;
      await switchTab('users');
    }catch(_e){toast('Server nicht erreichbar.');}
  }

  /* ===== KI-Zugangsdaten ===== */
  const adminAiSavedModels={}; // gespeicherte Modelle je Anbieter (Feld startet leer -> beim Speichern erhalten)
    /* renderAiTab + revealAiKey + saveAiConfig (die alte "Buero-KI-Vorgabe"-Kartenliste) sind
     am 30.08.2026 entfallen: die KI-Maske (showAISettings) ist seither die einzige
     Bedienstelle - beim Admin schreibt ihr Schluesselfeld direkt die Buero-Zugaenge
     (PUT/DELETE /api/admin/ai-config, Anzeigen ueber __aiBueroKeyZeigen). testAiConnection
     und adminAiFetchModels bleiben: der Lokal-Vorgaben-Tab (ldAi) nutzt sie weiter. */
  async function adminAiFetchModels(provider,apiKey,endpoint){
    let r,data,models=[];
    if(provider==='openai'){
      r=await window.__aiFetch('https://api.openai.com/v1/models',{headers:{Authorization:`Bearer ${apiKey}`}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,300));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(id=>/^(gpt-|o[1-9]|chatgpt-)/i.test(id)&&!/(audio|realtime|transcribe|tts|image|search|moderation|embedding)/i.test(id)).sort();
    }else if(provider==='anthropic'){
      r=await window.__aiFetch('https://api.anthropic.com/v1/models',{headers:{'x-api-key':apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,300));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(Boolean).sort();
    }else if(provider==='gemini'){
      r=await window.__aiFetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,300));data=await r.json();
      models=(data.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes('generateContent')).map(x=>x.name).filter(Boolean).sort();
    }else if(aiOpenAICompatibleProvider(provider)){
      const base=(endpoint||aiProviderDefaults(provider)?.endpoint||'https://openai.inference.de-txl.ionos.com/v1').replace(/\/$/,'');
      r=await window.__aiFetch(`${base}/models`,{headers:{Authorization:`Bearer ${apiKey}`}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,300));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(Boolean).sort();
    }else{
      r=await window.__aiFetch(`${(endpoint||'http://localhost:11434').replace(/\/$/,'')}/api/tags`,{headers:apiKey?{Authorization:`Bearer ${apiKey}`}:{}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,300));data=await r.json();
      models=(data.models||[]).map(x=>x.name||x.model).filter(Boolean).sort();
    }
    return [...new Set(models)];
  }
  // prefix: 'adminAi' (Online-Server-Config) oder 'ldAi' (Lokal-Vorgaben). Beide nutzen dieselben
  // Feld-IDs im Muster ${prefix}Key_/Model_/Endpoint_/TestBtn_${provider}. Reveal nur online.
  async function testAiConnection(provider,prefix){
    prefix=prefix||'adminAi';
    const keyField=document.getElementById(`${prefix}Key_${provider}`);
    const endpoint=(document.getElementById(`${prefix}Endpoint_${provider}`)||{}).value?.trim()||'';
    let apiKey=(keyField&&keyField.value.trim())||'';
    if(!apiKey&&prefix==='adminAi'){ try{const res=await fetch(`/api/admin/ai-config/${provider}/reveal`,{credentials:'same-origin'});const d=await res.json();apiKey=(d&&d.apiKey)||'';}catch(_e){} }
    if(!apiKey&&provider!=='ollama'){toast(prefix==='ldAi'?'Zum Testen bitte den API-Key ins Feld eingeben.':'Bitte zuerst einen API-Key eingeben oder speichern.');return;}
    const btn=document.getElementById(`${prefix}TestBtn_${provider}`);
    if(btn){btn.disabled=true;btn.textContent='Teste …';}
    try{
      const models=await adminAiFetchModels(provider,apiKey,endpoint);
      if(!models.length){toast('Verbindung ok, aber keine nutzbaren Modelle gefunden.');return;}
      const modelField=document.getElementById(`${prefix}Model_${provider}`);
      const current=modelField?modelField.value:'';
      const sel=document.createElement('select');
      sel.id=`${prefix}Model_${provider}`;
      const sichtbar=neuesteModellgenerationenV262(models,current);
      sel.innerHTML=sichtbar.map(m=>`<option value="${escAttr(m)}" ${m===current?'selected':''}>${esc(m)}</option>`).join('');
      if(modelField)modelField.replaceWith(sel);
      /* Die Freigabe-Ankreuzliste zeigt bewusst die VOLLE Anbieterliste (nicht `sichtbar`):
         Hier wird die Richtlinie festgelegt, also muss auch ein aelteres Modell freigebbar sein. */
      const freigabeHost=document.getElementById(`${prefix}Freigabe_${provider}`);
      if(freigabeHost&&typeof aiModellFreigabeHTMLV262==='function'){
        const bisher=[...freigabeHost.querySelectorAll('input:checked')].map(x=>x.value);
        const klasse=prefix==='ldAi'?('ld-freigabe-box-'+provider):'ai-freigabe-box';
        freigabeHost.innerHTML=aiModellFreigabeHTMLV262(provider,{models},klasse,bisher);
      }
      toast(sichtbar.length<models.length
        ?`${sichtbar.length} von ${models.length} Modellen angezeigt (nur die zwei neuesten Generationen je Familie) – bitte auswählen und speichern.`
        :`${models.length} Modell(e) geladen – bitte auswählen und speichern.`);
    }catch(e){toast('Verbindung fehlgeschlagen: '+(e.message||e));}
    finally{ const b=document.getElementById(`${prefix}TestBtn_${provider}`); if(b){b.disabled=false;b.textContent='Verbindung testen';} }
  }

  async function renderSendTab(body){
    let data;
    try{const res=await fetch('/api/admin/send-credentials',{credentials:'same-origin'});data=await res.json()}catch(_e){body.innerHTML='<p>Zugangsdaten konnten nicht geladen werden.</p>';return}
    body.innerHTML=(data.services||[]).map(s=>`
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">${esc(SEND_SERVICE_LABELS[s.service]||s.service)}</h3>
        <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="review-field"><label>Nutzername</label><input id="adminSendUser_${s.service}" value="${escAttr(s.username||'')}"></div>
          <div class="review-field"><label>Passwort</label><input id="adminSendPass_${s.service}" type="password" placeholder="${s.hasPassword?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Passwort gesetzt'}"></div>
          <div class="review-field"><label>Login-URL</label><input id="adminSendLogin_${s.service}" value="${escAttr(s.loginUrl||'')}"></div>
          <div class="review-field"><label>Posteingang-URL</label><input id="adminSendInbox_${s.service}" value="${escAttr(s.inboxUrl||'')}"></div>
          <div class="review-field" style="grid-column:1/-1"><label>Versand-URL</label><input id="adminSendCompose_${s.service}" value="${escAttr(s.composeUrl||'')}"></div>
        </div>
        <div class="button-row" style="margin-top:12px">
          <button type="button" class="btn light" onclick="window.__adminPanel.revealSendPassword('${s.service}')">Aktuelles Passwort anzeigen</button>
          <button type="button" class="btn" onclick="window.__adminPanel.saveSendCredentials('${s.service}')">Speichern</button>
        </div>
      </div>`).join('');
  }

  async function revealSendPassword(service){
    try{
      const res=await fetch(`/api/admin/send-credentials/${service}/reveal`,{credentials:'same-origin'});
      const data=await res.json();
      const input=document.getElementById(`adminSendPass_${service}`);
      if(input){input.value=data.password||'';input.type='text'}
    }catch(_e){toast('Passwort konnte nicht geladen werden.');}
  }

  async function saveSendCredentials(service){
    const payload={
      username:document.getElementById(`adminSendUser_${service}`).value.trim(),
      password:document.getElementById(`adminSendPass_${service}`).value,
      loginUrl:document.getElementById(`adminSendLogin_${service}`).value.trim(),
      inboxUrl:document.getElementById(`adminSendInbox_${service}`).value.trim(),
      composeUrl:document.getElementById(`adminSendCompose_${service}`).value.trim()
    };
    try{
      const res=await fetch(`/api/admin/send-credentials/${service}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!res.ok){toast('Speichern fehlgeschlagen.');return}
      toast('Versand-Zugangsdaten gespeichert.');
      await switchTab('send');
    }catch(_e){toast('Server nicht erreichbar.');}
  }

  /* ===== Mail-Einstellungen (Phase 5, "Passwort vergessen"-Benachrichtigung) ===== */
  // Anbieter-Vorlagen fuer den SMTP-Versand (Nutzerwunsch): transaktionale Dienste (Brevo/SendGrid/
  // Mailjet/Postmark/Mailgun) plus gaengige Postfach-Anbieter. Auswahl fuellt Host/Port/Verschluesselung
  // automatisch; Zugangsdaten traegt der Nutzer gemaess Hinweis selbst ein. Rein clientseitig - der
  // Speicherpfad (PUT /api/admin/smtp-config) verarbeitet Host/Port/secure/Nutzername bereits generisch,
  // kein Server-/DB-Eingriff noetig. Microsoft 365/Outlook bewusst mit Warnung (Basic-Auth abgeschaltet,
  // Fehler 535) - nur als Vorlage gelistet, damit der Anbieter erkennbar ist, aber der Nutzer sofort
  // sieht, dass Nutzername+Passwort dort nicht mehr funktionieren.
  const SMTP_PRESETS=[
    {id:'custom',label:'Eigener SMTP-Server (manuell)',host:'',port:587,secure:false},
    {id:'brevo',label:'Brevo (transaktionaler Dienst)',host:'smtp-relay.brevo.com',port:587,secure:false,hint:'Nutzername = deine Brevo-Login-E-Mail, Passwort = SMTP-Schlüssel (Brevo → „SMTP & API" → Registerkarte SMTP). Die Absender-Adresse muss in Brevo als Absender verifiziert sein.'},
    {id:'sendgrid',label:'SendGrid (transaktionaler Dienst)',host:'smtp.sendgrid.net',port:587,secure:false,user:'apikey',hint:'Nutzername ist fest „apikey", Passwort = dein SendGrid-API-Schlüssel. Absender-Adresse/-Domain vorher in SendGrid verifizieren (Sender Authentication).'},
    {id:'mailjet',label:'Mailjet (transaktionaler Dienst)',host:'in-v3.mailjet.com',port:587,secure:false,hint:'Nutzername = API-Key, Passwort = Secret-Key (Mailjet → Account-Einstellungen → API-Schlüsselverwaltung). Absender-Adresse in Mailjet verifizieren.'},
    {id:'postmark',label:'Postmark (transaktionaler Dienst)',host:'smtp.postmarkapp.com',port:587,secure:false,hint:'Nutzername UND Passwort = dein Postmark Server-API-Token (identisch in beide Felder eintragen). Absender-Signatur in Postmark bestätigen.'},
    {id:'mailgun',label:'Mailgun (transaktionaler Dienst)',host:'smtp.mailgun.org',port:587,secure:false,hint:'Nutzername = postmaster@deine-domain (aus dem Mailgun-Dashboard), Passwort = das dort angezeigte SMTP-Passwort. Domain in Mailgun verifizieren.'},
    {id:'gmail',label:'Gmail (App-Passwort)',host:'smtp.gmail.com',port:587,secure:false,hint:'Im Google-Konto die Zwei-Faktor-Authentifizierung aktivieren, dann ein App-Passwort erzeugen (Google-Konto → Sicherheit → App-Passwörter). Nutzername = Gmail-Adresse, Passwort = das 16-stellige App-Passwort (ohne Leerzeichen).'},
    {id:'ionos',label:'IONOS / 1&1',host:'smtp.ionos.de',port:587,secure:false,hint:'Nutzername = vollständige IONOS-E-Mail-Adresse, Passwort = das Postfach-Passwort.'},
    {id:'telekom',label:'T-Online / Telekom',host:'securesmtp.t-online.de',port:587,secure:false,hint:'Nutzername = vollständige T-Online-/Telekom-E-Mail-Adresse (@t-online.de/@magenta.de), Passwort = das eigens vergebene „E-Mail-Passwort" (nicht das Telekom-Login-Kennwort – im Telekom-Kundencenter unter E-Mail-Einstellungen festlegen).'},
    {id:'gmx',label:'GMX',host:'mail.gmx.net',port:587,secure:false,hint:'Nutzername = vollständige GMX-Adresse, Passwort = Postfach-Passwort. Wichtig: In den GMX-Einstellungen muss der Zugriff über „POP3/IMAP" (Drittanbieter-Programme) aktiviert sein.'},
    {id:'webde',label:'WEB.DE',host:'smtp.web.de',port:587,secure:false,hint:'Nutzername = vollständige WEB.DE-Adresse, Passwort = Postfach-Passwort. Wichtig: In den WEB.DE-Einstellungen muss der Zugriff über „POP3/IMAP" (Drittanbieter-Programme) aktiviert sein.'},
    {id:'posteo',label:'Posteo',host:'posteo.de',port:587,secure:false,hint:'Nutzername = vollständige Posteo-Adresse, Passwort = das Postfach-Passwort.'},
    {id:'mailbox',label:'mailbox.org',host:'smtp.mailbox.org',port:587,secure:false,hint:'Nutzername = vollständige mailbox.org-Adresse, Passwort = das Postfach-Passwort.'},
    {id:'strato',label:'STRATO',host:'smtp.strato.de',port:587,secure:false,hint:'Nutzername = vollständige E-Mail-Adresse, Passwort = das Postfach-Passwort.'},
    {id:'office365',label:'Microsoft 365 / Outlook (Basic-Auth abgeschaltet!)',host:'smtp.office365.com',port:587,secure:false,warn:'Microsoft hat die einfache Anmeldung (Basic-Auth) für SMTP deaktiviert – Nutzername + Passwort führen hier zum Fehler „535 5.7.139 basic authentication is disabled". Nutze stattdessen einen transaktionalen Dienst (Brevo, SendGrid, Mailjet …) oder Gmail mit App-Passwort.'}
  ];
  function smtpPresetById(id){return SMTP_PRESETS.find(x=>x.id===id)||SMTP_PRESETS[0];}
  function detectSmtpPreset(host){
    const h=(host||'').trim().toLowerCase();
    if(!h)return 'custom';
    const m=SMTP_PRESETS.find(p=>p.host&&p.host.toLowerCase()===h);
    return m?m.id:'custom';
  }
  function smtpHintHTML(p){
    if(p.warn)return `<div id="smtpProviderHint" style="margin:8px 0 4px;padding:8px 10px;border-radius:7px;background:#fdecea;border:1px solid #d9a09a;font-size:12px;color:#8f2b23;line-height:1.4">⚠ ${esc(p.warn)}</div>`;
    if(p.hint)return `<div id="smtpProviderHint" style="margin:8px 0 4px;padding:8px 10px;border-radius:7px;background:#eaf3ff;border:1px solid #b7d3ee;font-size:12px;color:#1f4e78;line-height:1.4">${esc(p.hint)}</div>`;
    return `<div id="smtpProviderHint" style="display:none"></div>`;
  }
  // onchange-Handler des Anbieter-Selects: fuellt Host/Port/Verschluesselung (und bei festem Nutzernamen
  // wie SendGrid auch den Nutzernamen) und aktualisiert den Hinweiskasten. Bei "custom" bleiben alle
  // bereits eingegebenen Werte unangetastet.
  function applySmtpPreset(){
    const sel=document.getElementById('adminSmtpProvider');
    if(!sel)return;
    const p=smtpPresetById(sel.value);
    if(p.id!=='custom'){
      const hostEl=document.getElementById('adminSmtpHost');
      const portEl=document.getElementById('adminSmtpPort');
      const secEl=document.getElementById('adminSmtpSecure');
      const userEl=document.getElementById('adminSmtpUser');
      if(hostEl)hostEl.value=p.host;
      if(portEl)portEl.value=String(p.port);
      if(secEl)secEl.checked=!!p.secure;
      if(userEl&&p.user!==undefined)userEl.value=p.user;
    }
    const hintEl=document.getElementById('smtpProviderHint');
    if(hintEl)hintEl.outerHTML=smtpHintHTML(p);
  }

  async function renderMailTab(body,optM){
    const eigeneZugang=!!(optM&&optM.eigeneZugang);
    let cfg;
    try{const res=await fetch('/api/admin/smtp-config',{credentials:'same-origin'});cfg=await res.json()}catch(_e){body.innerHTML='<p>Mail-Einstellungen konnten nicht geladen werden.</p>';return}
    const presetId=detectSmtpPreset(cfg.host);
    const isMs=cfg.transport==='microsoft';
    const conns=Array.isArray(cfg.graphConnections)?cfg.graphConnections:[];
    /* Vereinheitlichung 2026-07-18: EIN Ort fuer alles rund um Mail - oben die Postfach-Konten des
       E-Mail-Bausteins (gleiche Verwaltung wie im Postfach-Zahnrad), darunter der bueroweite
       Systemversand. Admin-only-Felder sind fuer Nicht-Admins ausgeblendet (hidden, Werte bleiben
       im Formular und werden beim Speichern unveraendert mitgereicht - kein Datenverlust). */
    const isAdminUser=!!(window.__currentUser&&window.__currentUser.isAdmin);
    /* Nutzerfund 29.08.: „In den Mail-Einstellungen bleibt total unklar, was nur für mich gilt."
       Zu Recht - die Reichweite stand an sieben Karten auf sieben verschiedene Arten da: mal im
       Titel („Persoenliche ...", „... des Bueros"), mal als Zwischenueberschrift („Was fuer Sie
       gilt"), mal als winzige Fusszeile neben dem Speichern-Knopf, mal als Marke je Zeile - und
       bei Eingangs-Regeln und Vorlagen ueberhaupt nicht. Jede Karte traegt jetzt dieselbe Marke
       an derselben Stelle, gleich neben ihrem Titel. Drei Werte, mehr braucht es nicht:
         ich    - gilt nur fuer das eigene Konto
         buero  - gilt fuer alle
         beide  - die Karte enthaelt beides; am EINTRAG steht dann, was er ist
       Die Marke ersetzt keine der bestehenden Angaben, sie fasst sie zusammen: der Titel „Signatur
       des Bueros" bleibt, die Zwischenueberschriften des Systemversands bleiben, die Marke je
       Konto/Regel/Vorlage bleibt - nur muss man sie nicht mehr suchen. */
    const REICHW={
      ich:['Nur für Sie','Gilt ausschließlich für Ihr Konto – andere im Büro sehen diese Werte nicht.'],
      buero:['Ganzes Büro','Gilt für alle im Büro – Änderungen wirken für jede Nutzerin und jeden Nutzer.'],
      beide:['Sie + Büro','Diese Karte enthält beides – am jeweiligen Eintrag steht, ob er privat oder büroweit gilt.']
    };
    const reich=(art,titel)=>'<span class="set-reich set-reich-'+art+'" title="'+escAttr(titel||REICHW[art][1])+'">'+REICHW[art][0]+'</span>';
    body.innerHTML=`
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>E-Mail-Konten (Postfach)</h3>${reich('beide','Jedes Konto ist entweder privat oder büroweit – die Marke dazu steht in der Kontozeile.')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Konten für das E-Mail-Postfach in der Seitenleiste (Lesen &amp; Senden). Private Konten sieht nur, wer sie angelegt hat, büroweite das ganze Büro – dieselbe Verwaltung wie im Postfach über das Zahnrad-Symbol.</p>
        <div id="mxMailAccountsHost"><p style="font-size:12px;color:var(--muted)">Konten-Verwaltung wird geladen …</p></div>
      </div>
      <!-- Das Standard-Ausgangskonto stand bis 28.08.2026 unter „Versandwege" - fachlich eine
           Mail-Einstellung, die dort niemand suchte. Es ist eine KATALOGZEILE (mit Vorgabespalte
           Büro/Rolle/Person), deshalb nur ein Wirt: gezeichnet wird sie vom Einstellungsmenü,
           direkt unter der Kontenliste, auf die sie sich bezieht.
           Die Karte ist Nutzerwunsch vom 28.08. („Der Bereich ... ist schlecht gelayoutet"):
           Als einziger rahmenloser Block zwischen lauter Karten sah die Zeile aus, als sei sie
           aus einer Karte gefallen. Sie bleibt eine Katalogzeile - nur mit Kartenfläche.
           Leer wird die Karte per CSS ausgeblendet, siehe #einAusgangskontoWirt.card:empty. -->
      <div id="einAusgangskontoWirt" class="card" style="margin-bottom:12px"></div>
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>Persönliche E-Mail-Einstellungen</h3>${reich('ich')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Sendeverzögerung („Rückgängig senden"), Standardkonto, Zitier- und Signaturverhalten, Warnungen, Standard-Bcc und die persönliche Signatur – gilt nur für den angemeldeten Nutzer.</p>
        <div id="mxMailPrefsHost"></div>
      </div>
      <!-- 29.08.2026 (Nutzerfrage „zu welchem Bereich gehört dieser Speichern-Knopf?"): „E-Mail-Links
           aus Adressbuch/Kontakten öffnen" stand INNERHALB der Karte „Persönliche E-Mail-
           Einstellungen", direkt unter deren Speichern-Fußzeile. Das war doppelt irreführend:
           (1) Der Speichern-Knopf speichert dieses Feld NICHT - es wird sofort beim Umstellen
               übernommen (setMailAddressLinkMode).
           (2) Die Karte trägt die Marke „Nur für Sie". Dieses Feld ist aber KEINE persönliche
               Einstellung: setMailAddressLinkMode schreibt nach office_json/ui_prefs, und
               getMailAddressLinkMode liest diesen büroweiten Wert ZUERST (localStorage nur als
               Rückfall). Wer hier umstellt, stellt es für alle um.
           Deshalb eine eigene Karte mit der Marke, die dem heutigen Verhalten entspricht.
           OFFEN: Der Kommentar am Code nennt es „Nutzerpraeferenz" - Absicht und Umsetzung gehen
           auseinander. Ob das Feld persönlich werden soll, ist eine Verhaltensfrage und wurde dem
           Nutzer vorgelegt; hier steht bis dahin, was es TUT. -->
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>E-Mail-Links im Adressbuch</h3>${reich('buero','Diese Wahl wird büroweit gespeichert – wer sie umstellt, stellt sie für alle um.')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Womit sich eine angeklickte E-Mail-Adresse im Adressbuch öffnet. Wird sofort übernommen – der Speichern-Knopf der Karte darüber gilt dafür nicht.</p>
        <div class="review-field">
          <label>E-Mail-Links aus Adressbuch/Kontakten öffnen</label>
          <select id="mailAddressLinkMode" onchange="window.__mailAddressLinkMode&&window.__mailAddressLinkMode.set(this.value)" style="height:34px;box-sizing:border-box;width:100%;max-width:520px">
            <option value="external" ${((window.__mailAddressLinkMode&&window.__mailAddressLinkMode.get&&window.__mailAddressLinkMode.get())==='external')?'selected':''}>Externes Standardmailprogramm (Outlook, Apple Mail ...)</option>
            <option value="internal" ${((window.__mailAddressLinkMode&&window.__mailAddressLinkMode.get&&window.__mailAddressLinkMode.get())==='internal')?'selected':''}>Internes Mail-Modul („Mail senden")</option>
          </select>
          <p style="font-size:11.5px;color:var(--muted);margin:4px 0 0">Gilt für klickbare E-Mail-Adressen im Adressbuch. Die separaten Buttons „E-Mail öffnen (Intern)" und „E-Mail öffnen (extern)" bleiben unverändert.</p>
        </div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>Systemversand (Passwort-Mails, Direktversand)</h3>${reich('beide','Oben, was für Sie gilt; darunter die Einstellung des Büros.')}</div>
        ${eigeneZugang?`<p style="font-size:12px;color:var(--muted);margin:0 0 10px">Womit das Programm in Ihrem Namen sendet: Passwort-vergessen-Nachricht, Direktversand von Dokumenten, Testmails. Ihr Postfach oben ist davon nicht betroffen.</p>
        <h4 style="margin:0 0 6px;color:var(--blue);font-size:14px">Was für Sie gilt</h4>
        <div id="mailEigeneZugangHost" style="margin:0 0 18px"></div>
        <h4 style="margin:0 0 6px;color:var(--blue);font-size:14px">Einstellung des Büros</h4>`:''}
        <p style="font-size:12px;color:var(--muted);margin-top:0">Wird für den Mailversand des Programms genutzt (Passwort-vergessen-Benachrichtigung, direkter Dokumentversand aus dem Sendemenü). Die Postfach-Konten oben senden dagegen über ihre eigenen Zugangsdaten.</p>
        <!-- 28.08.2026 (Nutzerwunsch „layoute die Schrift hier besser"): Hier standen zwei
             <label>, die NICHTS beschrifteten - das erste ein <select hidden>, das zweite gar
             nichts. Zusammen mit dem echten Feld „Empfänger für Test-/Passwort-Mails" darunter
             sahen alle drei gleich aus: kleines graues Label plus Text. Zwei davon waren aber
             reine Wegweiser ohne Bedienelement; wer sie für Einstellungen hielt, suchte den
             Schalter. Jetzt tragen sie die Verweis-Optik (getönte Fläche mit Akzentkante), und
             nur das echte Feld sieht aus wie ein Feld.
             ZUGLEICH ein Sachfehler behoben: der zweite Verweis schickte zu „Einstellungen →
             Versandwege". Dort steht das Standard-Ausgangskonto seit dem 28.08.2026 nicht mehr -
             es ist eine Mail-Einstellung und sitzt jetzt auf DIESER Seite, zwei Karten weiter
             oben. Der Text zeigte also auf einen Ort, an dem nichts mehr zu finden ist. -->
        <div class="set-wegweiser">
          <span class="set-wegweiser-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg></span>
          <div class="set-wegweiser-liste">
            <div>
              <b>Standard-Versandkonto (büroweit)</b>
              <span>Welches Konto den Systemversand trägt, bestimmen Sie oben in der Kontenliste – über das Aktenkoffer-Symbol in der Zeile.${(cfg.sendAccounts||[]).length?'':' Noch kein büroweites Konto vorhanden: legen Sie oben unter „E-Mail-Konten (Postfach)" eines mit Sichtbarkeit „Büroweit" an.'}</span>
            </div>
            <div>
              <b>Standard-Ausgangskonto für neue E-Mails</b>
              <span>Welches Konto beim Verfassen vorausgewählt ist, steht in den Mail-Einstellungen unter „Standard-Ausgangskonto (E-Mail)" – dort auch je Rolle oder Person und wahlweise verbindlich. <button type="button" class="set-wegweiser-link" onclick="document.getElementById('einAusgangskontoWirt')?.scrollIntoView({block:'center',behavior:'smooth'})">dorthin &rarr;</button></span>
            </div>
          </div>
        </div>
        <div hidden>
          <select id="adminSendAccount" hidden>
            <option value="">Bitte wählen …</option>
            ${(cfg.sendAccounts||[]).map(a=>`<option value="${escAttr(a.id)}" ${cfg.sendAccountId===a.id?'selected':''}>${esc(a.label||a.email||a.id)}${a.email?' – '+esc(a.email):''} (${a.kind==='microsoft'?'Microsoft 365':'SMTP'})</option>`).join('')}
          </select>
          <!-- 28.08.2026 entfernt (Nutzerwunsch „soll obsolet werden"): Die gelbe Meldung ueber
               die frueher hier hinterlegten Alt-Zugangsdaten (cfg.legacyActive)
               forderte zu einer Handlung auf, die gar nicht noetig ist - der Versand funktioniert
               ueber die hinterlegten Server-Zugangsdaten genauso. Die Ausweichstrecke im Dienst
               (mail/service.js getSmtpConfig: ohne send_account_id gelten die Alt-Felder der
               smtp_config-Zeile) BLEIBT als Sicherheitsnetz bestehen - sie wird nur nicht mehr
               als offene Baustelle angekuendigt. cfg.legacyActive liefert der Server weiter. -->
        </div>
        <div class="review-field" style="margin-top:8px" ${isAdminUser?'':'hidden'}><label>Empfänger für Test-/Passwort-Mails (Admin-Adresse)</label><input id="adminSmtpRecipient" value="${escAttr(cfg.adminRecipient||'')}" placeholder="admin@example.com"></div>
        <div class="button-row" style="margin-top:12px" ${isAdminUser?'':'hidden'}>
          <button type="button" class="btn" onclick="window.__adminPanel.saveSmtpConfig()">Speichern</button>
          <button type="button" class="btn secondary" onclick="window.__adminPanel.sendTestMail()">Testmail senden</button>
        </div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>Signatur des Büros</h3>${reich('buero')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Steht unter jeder Mail aus einem Konto, das auf „Büro-Signatur“ eingestellt ist – die Wahl treffen Sie oben in der Kontenliste beim jeweiligen Konto. Ihre eigene Signatur steht unter „Persönliche E-Mail-Einstellungen“.</p>
        ${window.__mxSigEditor?window.__mxSigEditor('adminSmtpSignature',cfg.signature||''):('<textarea id="adminSmtpSignature" rows="4" style="width:100%;min-height:72px;resize:vertical;box-sizing:border-box;font-family:inherit;font-size:inherit">'+esc(cfg.signature||'')+'</textarea>')}
        <div class="button-row" style="margin-top:12px">
          <button type="button" class="btn" onclick="window.__adminPanel.saveBueroSignatur()">Speichern</button>
        </div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>Eingangs-Regeln</h3>${reich('beide','Jede Regel ist entweder privat oder büroweit – die Marke dazu steht in der Regelzeile.')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Wirken serverseitig auf neu eingehende Mails: in Ordner verschieben, als gelesen oder mit Stern markieren – auch bei geschlossenem Browser.</p>
        <div id="mxMailRulesHost"></div>
      </div>
      <div class="card" style="margin-bottom:12px">
        <div class="set-kartenkopf"><h3>E-Mail-Vorlagen</h3>${reich('beide','Jede Vorlage ist entweder privat oder büroweit – die Marke dazu steht in der Vorlagenzeile.')}</div>
        <p style="font-size:12px;color:var(--muted);margin-top:0">Wiederkehrende Schreiben mit Platzhaltern ([NAME], [AKTENZEICHEN], [DATUM] …) – privat oder büroweit, im Verfassen-Fenster über den Vorlagen-Knopf einfügbar.</p>
        <div id="mxMailTemplatesHost"></div>
      </div>
`;
    mountMailAccountsPanel();
  }
  // Eingebettete Postfach-Konten-Verwaltung nachladen (gemeinsame Implementierung im mailx-Block).
  function mountMailAccountsPanel(){
    const fallback='<p style="font-size:12px;color:var(--muted)">Steht nach einem Neuladen der App zur Verfügung.</p>';
    const mount=(id,fn)=>{const h=document.getElementById(id);if(!h)return;if(fn)fn(h);else h.innerHTML=fallback};
    mount('mxMailAccountsHost',window.__mxAccountsPanel);
    mount('mxMailPrefsHost',window.__mxPrefsPanel);
    mount('mxMailTemplatesHost',window.__mxTemplatesPanel);
    mount('mxMailRulesHost',window.__mxRulesPanel);
  }
  function setMailTransport(v){
    const smtp=document.getElementById('mailSmtpBlock'),graph=document.getElementById('mailGraphBlock');
    if(smtp)smtp.style.display=v==='microsoft'?'none':'';
    if(graph)graph.style.display=v==='microsoft'?'':'none';
  }

  async function revealSmtpPassword(){
    try{
      const res=await fetch('/api/admin/smtp-config/reveal',{credentials:'same-origin'});
      const data=await res.json();
      const input=document.getElementById('adminSmtpPass');
      if(input){input.value=data.password||'';input.type='text'}
    }catch(_e){toast('Passwort konnte nicht geladen werden.');}
  }

  async function saveSmtpConfig(){
    /* Vereinheitlichung: Zugangsdaten liegen bei den Postfach-Konten - hier werden nur noch
       Standard-Versandkonto, Admin-Empfaenger und Signatur gespeichert. Nicht mitgeschickte
       Alt-Felder laesst der Server unveraendert (Fallback bleibt erhalten). */
    const sel=document.getElementById('adminSendAccount');
    const payload={
      sendAccountId:sel?sel.value:undefined,
      adminRecipient:document.getElementById('adminSmtpRecipient')?document.getElementById('adminSmtpRecipient').value.trim():undefined,
      signature:(function(){const se=document.getElementById('adminSmtpSignature');return se?(se.isContentEditable?(window.__mxSig?window.__mxSig.read('adminSmtpSignature'):se.innerHTML):se.value):null})()
    };
    try{
      const res=await fetch('/api/admin/smtp-config',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Speichern fehlgeschlagen.');return}
      toast('Mail-Einstellungen gespeichert.');
      /* v187: Der Statuspunkt fragt nur noch einmal je Minute nach - hier weiß er es sofort. */
      try{if(window.__updateMailSettingsIndicator)window.__updateMailSettingsIndicator(true);}catch(_e){}
      if(mailOnlyMode)await openMailSettingsOnly();
      else await switchTab('mail');
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  /* Schritt 3 (Nutzerwunsch 28.08.2026): Die Buero-Signatur hat einen EIGENEN Kasten und darum
     einen eigenen Speicherweg. Der Server laesst nicht mitgeschickte Felder unveraendert - hier
     geht also nur die Signatur hinaus, nicht nebenbei Empfaenger und Versandkonto.
     Kein Neu-Zeichnen des Reiters danach: das wuerde den Editor unter den Haenden austauschen. */
  async function saveBueroSignatur(){
    const se=document.getElementById('adminSmtpSignature');
    if(!se)return;
    const text=se.isContentEditable?(window.__mxSig?window.__mxSig.read('adminSmtpSignature'):se.innerHTML):se.value;
    try{
      const res=await fetch('/api/admin/smtp-config',{method:'PUT',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({signature:text})});
      if(!res.ok){const d=await res.json().catch(()=>({}));toast(d.error||'Speichern fehlgeschlagen.');return}
      toast('Signatur des Büros gespeichert.');
      /* Der Mail-Baustein haelt die Signatur zwischengespeichert (MX.signature) - sonst zeigt der
         Editor beim naechsten Verfassen noch den alten Text. */
      try{if(window.__mxSignaturNeu)window.__mxSignaturNeu(text);}catch(_e){}
      /* Alttexte: Sobald die neue Buero-Signatur steht, ist die Sicherung der abgeloesten
         Konto-Signaturen ihren Zweck los (so entschieden am 28.08.). */
      try{if(text&&text.trim()&&window.__einSigAltAbraeumen)await window.__einSigAltAbraeumen();}catch(_e){}
    }catch(_e){toast('Server nicht erreichbar.');}
  }
  /* Dropdown nach Konto-Aenderungen in der eingebetteten Verwaltung auffrischen (ohne Neu-Render). */
  async function refreshSendAccountSelect(){
    const sel=document.getElementById('adminSendAccount');
    if(!sel)return;
    try{
      const res=await fetch('/api/admin/smtp-config',{credentials:'same-origin'});
      if(!res.ok)return;
      const cfg=await res.json();
      const cur=sel.value||cfg.sendAccountId||'';
      sel.innerHTML='<option value="">Bitte wählen …</option>'+(cfg.sendAccounts||[]).map(a=>`<option value="${escAttr(a.id)}">${esc(a.label||a.email||a.id)}${a.email?' – '+esc(a.email):''} (${a.kind==='microsoft'?'Microsoft 365':'SMTP'})</option>`).join('');
      sel.value=cur;
    }catch(_e){}
  }

  /* ===== Bürostammdaten (Nutzerwunsch Runde 11 + Nachtrag) — Datenzugriff über
     window.__officeProfile (office-profile-script-v1), hier nur Formular-Aufbau +
     Speicher-/Lösch-Handler. Als eigenstaendiges, parametrisiertes Modul gebaut (statt fest an
     das Admin-Panel gekoppelt), damit DIESELBE Formular-/Speicherlogik sowohl im Admin-Panel-Tab
     "Bürostammdaten" (immer voll editierbar, admin-only erreichbar) ALS AUCH im neuen
     eigenstaendigen Seitenleisten-Editor (office-profile-shortcut-script-v1) genutzt werden kann -
     dort je nach can_manage_office_profile-Berechtigung editierbar oder nur lesbar. `officeProfileRenderTarget`
     merkt sich, WELCHER Container zuletzt befuellt wurde (Admin-Panel-Tab-Body ODER Sidebar-Modal-
     Body) - es ist zu jedem Zeitpunkt nur eine dieser beiden Ansichten gleichzeitig offen, daher
     reicht ein einzelner modulweiter Zeiger statt eines Callback-Parameters an jeder Speicherstelle. */
  let officeProfileRenderTarget=null;

  // Kontotypen (Nutzerwunsch): fuer ein Betreuungsbüro relevante Arten - insbesondere das
  // Anderkonto (treuhaenderisch gefuehrtes Konto fuer betreute Personen) gehoert hier dazu.
  const BANK_ACCOUNT_TYPES=['Geschäftskonto','Privatkonto','Anderkonto','Sparkonto','Tagesgeldkonto','Kreditkonto','Sonstiges'];
  function bankTypeSelectHTML(id,value,disabled){
    // Inline-Hoehe, damit der Select im Buerostammdaten-Formular exakt so hoch ist wie die
    // Text-Inputs daneben (native Selects rendern sonst niedriger; Inline schlaegt jede Scoped-Regel).
    return `<select id="${id}" style="height:34px;box-sizing:border-box" ${disabled?'disabled':''}><option value="">–</option>${BANK_ACCOUNT_TYPES.map(t=>`<option value="${escAttr(t)}" ${value===t?'selected':''}>${esc(t)}</option>`).join('')}</select>`;
  }

  // Inline-Bearbeitung in den Bürostammdaten (Nutzerwunsch): je eine offene Zeile für
  // Bankverbindung bzw. Mitarbeiter/in – „Bearbeiten" links neben „Löschen".
  let opEditBankId=null, opEditEmpId=null;
  function officeProfileFormHTML(profile,banks,employees,readOnly){
    /* Personenregister (Etappe 1, 29.08.2026): ONLINE ist die Mitarbeitendenliste hier nur noch
       ANSICHT - gepflegt wird im Personenverzeichnis (Einstellungen > Personen), der einen Liste
       fuer alle. Lokal (ohne Register/Server) bleibt der bisherige Editor unveraendert. */
    const empNurAnsicht=readOnly||window.__appMode==='online';
    const dis=readOnly?'disabled':'';
    const logoPreview=profile.hasLogo||profile.logoDataUrl
      ?`<img src="${escAttr(profile.logoDataUrl||('/api/office-profile/logo?t='+Date.now()))}" alt="Logo" style="max-height:70px;max-width:180px;object-fit:contain;border:1px solid var(--line);border-radius:6px;background:#fff;padding:4px">`
      :'<span style="color:var(--muted);font-size:12px">Kein Logo hinterlegt.</span>';
    const readOnlyHint=readOnly?`<div class="card" style="margin-bottom:12px;background:#fff8e1;border-color:#e8d18a"><p style="margin:0;font-size:12.5px">Nur-Lese-Ansicht — Änderungen an den Bürostammdaten erfordern die Berechtigung „Bürostammdaten bearbeiten"${(function(){var o=(typeof window.__rechteVergabeOrt==='function')?window.__rechteVergabeOrt():'';return o?' (vom Admin unter '+o+' vergeben)':' (in der Büro-Installation vergeben – diese Datei läuft ohne Anmeldung)';})()} oder Admin-Rechte.</p></div>`:'';
    return `
      ${readOnlyHint}
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Firmen- und Kontaktdaten</h3>
        <p style="font-size:12px;color:var(--muted);margin-top:-6px">Diese Angaben füllen die Bausteine des Briefkopfs (BÜRO, INHABER, ANSCHRIFT, TELEFON …) auf allen Ausgaben. Aufbau, Farben und Fußzeile gestalten Sie unter <a href="#" onclick="return window.__briefkopfOeffnen?window.__briefkopfOeffnen():false">Einstellungen → Büro → Briefkopf</a>. Das Logo ist die App-Marke (Seitenleiste, Anmeldung) und wird nicht gedruckt.</p>
        <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="review-field"><label>Firmenname</label><input id="opCompanyName" value="${escAttr(profile.companyName)}" ${dis}></div>
          <div class="review-field"><label>Anrede</label><input id="opSalutation" data-combo="sd_anrede" autocomplete="off" value="${escAttr(profile.salutation)}" placeholder="Herr/Frau" ${dis}></div>
          <div class="review-field"><label>Vorname (Ansprechpartner/in)</label><input id="opFirstName" value="${escAttr(profile.firstName)}" ${dis}></div>
          <div class="review-field"><label>Nachname (Ansprechpartner/in)</label><input id="opLastName" value="${escAttr(profile.lastName)}" ${dis}></div>
          <div class="review-field" style="grid-column:1/-1"><label>Studienabschlüsse / akademische Grade (Baustein TITEL im Briefkopf – im Standard-Briefkopf in der Fußzeile hinter dem Namen)</label><input id="opAcademicDegree" value="${escAttr(profile.academicDegree||'')}" placeholder="z. B. B.A. Soziale Arbeit; M.Sc. …" ${dis}></div>
          <div class="review-field"><label>Straße + Hausnummer</label><input id="opStreet" value="${escAttr(profile.street)}" ${dis}></div>
          <div class="review-field"><label>PLZ</label><input id="opPostalCode" data-combo="sd_plz" autocomplete="off" value="${escAttr(profile.postalCode)}" ${dis}></div>
          <div class="review-field"><label>Ort</label><input id="opCity" data-combo="sd_ort" autocomplete="off" value="${escAttr(profile.city)}" ${dis}></div>
          <div class="review-field"><label>Land</label><input id="opCountry" data-combo="sd_land" autocomplete="off" value="${escAttr(profile.country)}" ${dis}></div>
          <div class="review-field"><label>Telefon</label><input id="opPhone" value="${escAttr(profile.phone)}" ${dis}></div>
          <div class="review-field"><label>Mobil</label><input id="opMobile" value="${escAttr(profile.mobile)}" ${dis}></div>
          <div class="review-field"><label>E-Mail</label><input id="opEmail" value="${escAttr(profile.email)}" ${dis}></div>
          <div class="review-field"><label>Fax</label><input id="opFax" value="${escAttr(profile.fax)}" ${dis}></div>
          <div class="review-field"><label>Website</label><input id="opWebsite" value="${escAttr(profile.website)}" ${dis}></div>
          <div class="review-field"><label>Steuernummer</label><input id="opTaxNumber" value="${escAttr(profile.taxNumber)}" ${dis}></div>
          <div class="review-field"><label>USt-IdNr.</label><input id="opVatId" value="${escAttr(profile.vatId)}" ${dis}></div>
        </div>
        <div class="review-field">
          <label>Logo</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Formate: PNG, JPG, SVG oder WebP. Empfohlen 300–2000 px breit und mind. 100 px hoch (PNG mit transparentem Hintergrund wirkt in Seitenleiste und Anmeldung am besten). Maximale Dateigröße: 5 MB. Das Logo ist die App-Marke und wird nicht in den Briefkopf gedruckt.</p>
          <div style="display:flex;align-items:center;gap:12px;margin-top:4px">
            ${logoPreview}
            ${readOnly?'':`<label class="btn light">Logo hochladen<input type="file" hidden accept="image/png,image/jpeg,image/svg+xml,image/webp,image/*" onchange="window.__officeProfileForm.uploadLogo(this)"></label>`}
            ${!readOnly&&(profile.hasLogo||profile.logoDataUrl)?'<button type="button" class="btn danger" onclick="window.__officeProfileForm.deleteLogo()">Entfernen</button>':''}
          </div>
        </div>
        ${readOnly?'':'<div class="button-row"><button type="button" class="btn" onclick="window.__officeProfileForm.save()">Speichern</button></div>'}
      </div>
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Bankverbindungen</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:10px">
          <thead><tr style="text-align:left;border-bottom:1px solid var(--line)"><th style="padding:6px 8px">Bank</th><th style="padding:6px 8px">IBAN</th><th style="padding:6px 8px">BIC</th><th style="padding:6px 8px">Kontoinhaber/in</th><th style="padding:6px 8px">Kontotyp</th>${readOnly?'':'<th></th>'}</tr></thead>
          <tbody>${banks.length?banks.map(b=>(!readOnly&&b.id===opEditBankId)?`<tr style="border-bottom:1px solid var(--line)">
            <td style="padding:4px 8px"><input id="opEdBankName" class="finance-edit-input" value="${escAttr(b.bankName||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdBankIban" class="finance-edit-input" value="${escAttr(b.iban||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdBankBic" class="finance-edit-input" value="${escAttr(b.bic||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdBankHolder" class="finance-edit-input" value="${escAttr(b.accountHolder||'')}"></td>
            <td style="padding:4px 8px">${bankTypeSelectHTML('opEdBankType',b.accountType||'',false)}</td>
            <td style="padding:6px 8px;white-space:nowrap"><button type="button" class="btn" onclick="window.__officeProfileForm.saveBankEdit('${escAttr(b.id)}')">Speichern</button> <button type="button" class="btn secondary" onclick="window.__officeProfileForm.cancelEdit()">Abbrechen</button></td>
          </tr>`:`<tr style="border-bottom:1px solid var(--line)">
            <td style="padding:6px 8px">${esc(b.bankName)}</td><td style="padding:6px 8px">${esc(b.iban)}</td><td style="padding:6px 8px">${esc(b.bic)}</td><td style="padding:6px 8px">${esc(b.accountHolder)}</td><td style="padding:6px 8px">${esc(b.accountType||'')}</td>
            ${readOnly?'':`<td style="padding:6px 8px;white-space:nowrap"><button type="button" class="btn light" onclick="window.__officeProfileForm.editBankAccount('${escAttr(b.id)}')">Bearbeiten</button> <button type="button" class="btn danger" onclick="window.__officeProfileForm.deleteBankAccount('${escAttr(b.id)}')">Löschen</button></td>`}
          </tr>`).join(''):`<tr><td colspan="${readOnly?5:6}" style="padding:6px 8px;color:var(--muted)">Noch keine Bankverbindung hinterlegt.</td></tr>`}</tbody>
        </table>
        ${readOnly?'':`
        <div class="review-grid" style="grid-template-columns:repeat(5,1fr)">
          <div class="review-field"><label>Bank</label><input id="opNewBankName"></div>
          <div class="review-field"><label>IBAN</label><input id="opNewBankIban"></div>
          <div class="review-field"><label>BIC</label><input id="opNewBankBic"></div>
          <div class="review-field"><label>Kontoinhaber/in</label><input id="opNewBankHolder"></div>
          <div class="review-field"><label>Kontotyp</label>${bankTypeSelectHTML('opNewBankType','',false)}</div>
        </div>
        <div class="button-row"><button type="button" class="btn light" onclick="window.__officeProfileForm.addBankAccount()">+ Bankverbindung hinzufügen</button></div>`}
      </div>
      <div class="card">
        <h3 style="margin-top:0">Mitarbeitende</h3>
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:10px">
          <thead><tr style="text-align:left;border-bottom:1px solid var(--line)"><th style="padding:6px 8px">Kennung</th><th style="padding:6px 8px">Name</th><th style="padding:6px 8px">Funktion</th><th style="padding:6px 8px">E-Mail</th><th style="padding:6px 8px">Telefon</th><th style="padding:6px 8px" title="Stundenumfang der Stelle – gespiegelt in den Qualifikationsmanager">Std./Woche</th>${empNurAnsicht?'':'<th></th>'}</tr></thead>
          <tbody>${employees.length?employees.map(e=>(!empNurAnsicht&&!e.__fromUser&&e.id===opEditEmpId)?`<tr style="border-bottom:1px solid var(--line)">
            <td style="padding:4px 8px"><input id="opEdEmpKennung" class="finance-edit-input" value="${escAttr(e.maKennung||'')}"></td>
            <td style="padding:4px 8px"><div style="display:flex;gap:4px"><input id="opEdEmpFirst" class="finance-edit-input" value="${escAttr(e.firstName||'')}" placeholder="Vorname"><input id="opEdEmpLast" class="finance-edit-input" value="${escAttr(e.lastName||'')}" placeholder="Nachname"></div></td>
            <td style="padding:4px 8px"><input id="opEdEmpRole" class="finance-edit-input" data-combo="office_jobTitle" autocomplete="off" value="${escAttr(e.role||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdEmpEmail" class="finance-edit-input" value="${escAttr(e.email||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdEmpPhone" class="finance-edit-input" value="${escAttr(e.phone||'')}"></td>
            <td style="padding:4px 8px"><input id="opEdEmpHours" type="number" min="0" step="0.5" class="finance-edit-input" style="width:78px" value="${escAttr(window.__qmGetStundenumfang?window.__qmGetStundenumfang(e.firstName,e.lastName):'')}"></td>
            <td style="padding:6px 8px;white-space:nowrap"><button type="button" class="btn" onclick="window.__officeProfileForm.saveEmployeeEdit('${escAttr(e.id)}')">Speichern</button> <button type="button" class="btn secondary" onclick="window.__officeProfileForm.cancelEdit()">Abbrechen</button></td>
          </tr>`:`<tr style="border-bottom:1px solid var(--line)">
            <td style="padding:6px 8px">${esc(e.maKennung||'')}</td><td style="padding:6px 8px">${esc([e.firstName,e.lastName].filter(Boolean).join(' '))}${e.__fromUser?' <span style="font-size:8.5px;font-weight:700;letter-spacing:.03em;background:#eaf2f8;color:#2f6e9f;border-radius:8px;padding:1px 6px;vertical-align:middle" title="Aus der Nutzerverwaltung – hier nur gespiegelt">NUTZERKONTO</span>':''}</td><td style="padding:6px 8px">${esc(e.role)}</td><td style="padding:6px 8px">${esc(e.email)}</td><td style="padding:6px 8px">${esc(e.phone)}</td><td style="padding:4px 8px"><input type="number" min="0" step="0.5" value="${escAttr(window.__qmGetStundenumfang?window.__qmGetStundenumfang(e.firstName,e.lastName):'')}" ${empNurAnsicht?'disabled':''} onchange="window.__qmSetStundenumfang&&window.__qmSetStundenumfang('${escAttr(e.firstName)}','${escAttr(e.lastName)}',this.value)" style="width:78px;font-size:12px;padding:4px 6px" title="Stundenumfang (büroweit, Qualifikationsmanager)"></td>
            ${empNurAnsicht?'':(e.__fromUser?'<td style="padding:6px 8px;font-size:11px;color:#8a97a4">verwaltet unter Nutzer &amp; Rechte</td>':`<td style="padding:6px 8px;white-space:nowrap"><button type="button" class="btn light" onclick="window.__officeProfileForm.editEmployee('${escAttr(e.id)}')">Bearbeiten</button> <button type="button" class="btn danger" onclick="window.__officeProfileForm.deleteEmployee('${escAttr(e.id)}')">Löschen</button></td>`)}
          </tr>`).join(''):`<tr><td colspan="${empNurAnsicht?6:7}" style="padding:6px 8px;color:var(--muted)">Noch keine Mitarbeitenden hinterlegt.</td></tr>`}</tbody>
        </table>
        ${(!readOnly&&window.__appMode==='online')?`
        <div class="button-row" style="align-items:center;gap:10px;flex-wrap:wrap">
          <span class="set-hilfe" style="margin:0">Gepflegt wird im Personenverzeichnis – der einen Liste für alle (mit Konto, ohne Konto, extern).</span>
          <button type="button" class="btn light" onclick="window.openEinstellungenApp&&window.openEinstellungenApp('nutzer')">Personen verwalten →</button>
        </div>`:''}
        ${empNurAnsicht?'':`
        <div class="review-grid" style="grid-template-columns:repeat(6,1fr)">
          <div class="review-field"><label>Kennung</label><input id="opNewEmpKennung" value="" placeholder="${escAttr(officeNextMaSuggestion(employees))}"></div>
          <div class="review-field"><label>Vorname</label><input id="opNewEmpFirst"></div>
          <div class="review-field"><label>Nachname</label><input id="opNewEmpLast"></div>
          <div class="review-field"><label>Funktion</label><input id="opNewEmpRole" data-combo="office_jobTitle" autocomplete="off"></div>
          <div class="review-field"><label>E-Mail</label><input id="opNewEmpEmail"></div>
          <div class="review-field"><label>Std./Woche</label><input id="opNewEmpHours" type="number" min="0" step="0.5"></div>
        </div>
        <div class="button-row"><button type="button" class="btn light" onclick="window.__officeProfileForm.addEmployee()">+ Mitarbeiter/in hinzufügen</button></div>
        `}
      </div>`;
  }

  async function renderOfficeProfileInto(containerEl,readOnly){
    if(!containerEl)return;
    officeProfileRenderTarget={containerEl,readOnly};
    if(!window.__officeProfile){containerEl.innerHTML='<p>Bürostammdaten-Modul konnte nicht geladen werden.</p>';return}
    const [profile,banks,employees]=await Promise.all([
      window.__officeProfile.fetchProfile(),
      window.__officeProfile.fetchBankAccounts(),
      window.__officeProfile.fetchEmployees()
    ]);
    try{if(window.__qmRefreshHours)await window.__qmRefreshHours();}catch(_e){}
    if(!profile){containerEl.innerHTML='<p>Bürostammdaten konnten nicht geladen werden.</p>';return}
    // Mitarbeiterliste spiegeln (Nutzerwunsch): aktive Login-Nutzer (online „Personen", lokal
    // „Nutzer & Rechte" im Admin-Panel),
    // die noch KEINEN Mitarbeitenden-Eintrag haben, hier als „Nutzerkonto"-Zeilen mitanzeigen (dedupe
    // nach Name). So erscheint ein in der Nutzerverwaltung angelegter Mitarbeiter auch hier.
    /* Personenregister (Etappe 1): online kommt die Liste direkt aus /api/persons - eine
       Quelle statt des frueheren Zusammenspiegelns aus zwei Listen. __fromUser kennzeichnet
       Konto-Personen (Badge "NUTZERKONTO", keine Bearbeiten-Knoepfe - online ist die ganze
       Liste ohnehin nur Ansicht). Lokal bleibt die uebergebene bueroLocal-Liste. */
    let mergedEmployees=employees;
    if(window.__appMode==='online'){
      try{
        const pres=await fetch('/api/persons',{credentials:'same-origin'});
        if(pres.ok){
          mergedEmployees=(((await pres.json()).persons)||[]).filter(p=>p.aktiv&&p.art!=='extern').map(p=>({
            id:p.id,firstName:p.firstName||'',lastName:p.lastName||'',role:p.funktion||'',
            email:p.email||'',phone:p.phone||'',maKennung:p.kennung||'',__fromUser:!!p.userId}));
        }
      }catch(_e){}
    }
    containerEl.innerHTML=officeProfileFormHTML(profile,banks,mergedEmployees,readOnly);
    /* Lokal ist das Büroprofil Teil des Arbeitsbestands, nicht eine serverseitige
       Admin-Einstellung. Deshalb laufend sichern: Auch ein Klick auf eine andere
       Einstellungsseite oder auf „Schließen" darf die gerade eingegebenen Daten nicht
       verwerfen. Die eigentlichen Bank-/Mitarbeitenden-Editoren speichern separat. */
    if(!readOnly&&isLocalOfficeProfileEdit()){
      for(const id of Object.values(OFFICE_PROFILE_FIELD_IDS)){
        const field=containerEl.querySelector('#'+id);
        if(field){
          field.addEventListener('input',()=>queueLocalOfficeProfileAutosave(containerEl));
          field.addEventListener('change',()=>queueLocalOfficeProfileAutosave(containerEl));
        }
      }
    }
    // Vorlagen-Download (Nutzerwunsch): erscheint sowohl im Sidebar-Editor als auch im Admin-Panel-Tab
    // Bürostammdaten (beide nutzen renderInto). Leere, korrigierte Basis-Vorlagen, programm-intern.
    try{if(typeof window.__curatedTemplateSectionHTML==='function')containerEl.insertAdjacentHTML('beforeend',window.__curatedTemplateSectionHTML());}catch(_e){}
    // Eigenständiges Bürostammdaten-#modal (Sidebar): klare Fußzeile Abbrechen + Speichern statt des
    // globalen „Schließen"-Buttons (den blendet CSS via #modal:has(.doc-info-actions) automatisch aus).
    // Nur hier (containerEl ist #modalBody), im Admin-Panel-Tab (rendert in einen anderen Container)
    // unverändert. Läuft bei JEDEM (Re-)Render, damit die Fußzeile auch nach Bank-/Mitarbeiter-Aktionen
    // erhalten bleibt. Die verstreute Inline-Speichern-Schaltfläche wird dabei entfernt (Dublette).
    if(!readOnly&&containerEl.id==='modalBody'){
      containerEl.querySelectorAll('.button-row').forEach(function(row){if(row.querySelector('button[onclick*="__officeProfileForm.save"]'))row.remove();});
      var __opFoot=document.createElement('div');
      __opFoot.className='doc-info-actions';
      __opFoot.innerHTML='<button type="button" class="btn secondary" onclick="closeModal()">Abbrechen</button><button type="button" class="btn" onclick="window.__officeProfileForm.save().then(function(r){if(r&&r.ok)closeModal();})">Speichern</button>';
      containerEl.appendChild(__opFoot);
    }
  }

  async function refreshOfficeProfileRender(skipLocalProfileFlush){
    if(!officeProfileRenderTarget)return;
    /* Auch Logo-, Bank- und Mitarbeitendenaktionen bauen das ganze Formular neu auf.
       Offene lokale Textfelder deshalb vorher mitnehmen; nach einem ausdrücklichen
       Profilspeichern ist das bereits erledigt und kann übersprungen werden. */
    if(!skipLocalProfileFlush&&isLocalOfficeProfileEdit()){
      try{await flushLocalOfficeProfileAutosave(officeProfileRenderTarget.containerEl);}catch(_e){}
    }
    await renderOfficeProfileInto(officeProfileRenderTarget.containerEl,officeProfileRenderTarget.readOnly);
  }

  // Admin-Panel-Tab bleibt ein duenner Wrapper: dort immer voll editierbar (der Tab selbst ist nur
  // innerhalb des admin-only Admin-Panels erreichbar).
  async function renderOfficeTab(body){
    await renderOfficeProfileInto(body,false);
  }

  /* Patch 0.7.6: Im vereinten Einstellungsdialog wird der eingebettete Inhalt bei jedem
     Seitenwechsel komplett ersetzt. Wer lokale Bürostammdaten eingab und links weiterklickte,
     verlor deshalb alles, solange der weit unten stehende Speichern-Knopf noch nicht gedrückt
     worden war. Die Feldliste hat jetzt genau eine Quelle; lokale Eingaben werden kurz
     entprellt automatisch gespeichert und vor Navigation/Schließen sofort geleert. Online
     bleibt Speichern weiterhin eine ausdrückliche Aktion. */
  const OFFICE_PROFILE_FIELD_IDS={
    companyName:'opCompanyName',salutation:'opSalutation',firstName:'opFirstName',lastName:'opLastName',
    academicDegree:'opAcademicDegree',street:'opStreet',postalCode:'opPostalCode',city:'opCity',
    country:'opCountry',phone:'opPhone',mobile:'opMobile',email:'opEmail',fax:'opFax',
    website:'opWebsite',taxNumber:'opTaxNumber',vatId:'opVatId'
  };
  let opLocalAutosaveTimer=null,opLocalAutosavePayload=null;
  function officeProfilePayloadFromForm(root){
    const scope=root&&typeof root.querySelector==='function'?root:document;
    const payload={};
    for(const [key,id] of Object.entries(OFFICE_PROFILE_FIELD_IDS)){
      const el=scope.querySelector('#'+id);
      if(!el)return null;
      payload[key]=String(el.value||'').trim();
    }
    return payload;
  }
  function isLocalOfficeProfileEdit(){
    return !!(window.isBueroLocalMode&&window.isBueroLocalMode());
  }
  function queueLocalOfficeProfileAutosave(root){
    if(!isLocalOfficeProfileEdit())return;
    const payload=officeProfilePayloadFromForm(root);
    if(!payload)return;
    opLocalAutosavePayload=payload;
    if(opLocalAutosaveTimer)clearTimeout(opLocalAutosaveTimer);
    opLocalAutosaveTimer=setTimeout(()=>{void flushLocalOfficeProfileAutosave();},180);
  }
  async function flushLocalOfficeProfileAutosave(root){
    if(!isLocalOfficeProfileEdit())return {ok:true,skipped:true};
    const current=officeProfilePayloadFromForm(root);
    if(current)opLocalAutosavePayload=current;
    if(opLocalAutosaveTimer){clearTimeout(opLocalAutosaveTimer);opLocalAutosaveTimer=null;}
    const payload=opLocalAutosavePayload;
    opLocalAutosavePayload=null;
    if(!payload)return {ok:true,skipped:true};
    return window.__officeProfile.saveProfile(payload);
  }
  async function saveOfficeProfileFromForm(){
    const payload=officeProfilePayloadFromForm();
    if(!payload)return {ok:false,error:'Formular nicht verfügbar.'};
    if(opLocalAutosaveTimer){clearTimeout(opLocalAutosaveTimer);opLocalAutosaveTimer=null;}
    opLocalAutosavePayload=null;
    const result=await window.__officeProfile.saveProfile(payload);
    if(!result.ok){toast(result.error||'Speichern fehlgeschlagen.');return result}
    toast('Bürostammdaten gespeichert.');
    await refreshOfficeProfileRender(true);
    return result;
  }
  async function uploadOfficeLogo(input){
    const file=input.files?.[0];
    if(!file)return;
    input.value='';
    const result=await window.__officeProfile.uploadLogo(file);
    if(!result.ok){toast(result.error||'Logo-Upload fehlgeschlagen.');return}
    toast('Logo aktualisiert.');
    await refreshOfficeProfileRender();
  }
  async function deleteOfficeLogo(){
    if(!confirm('Logo wirklich entfernen?'))return;
    const result=await window.__officeProfile.deleteLogo();
    if(!result.ok){toast(result.error||'Logo konnte nicht entfernt werden.');return}
    toast('Logo entfernt.');
    await refreshOfficeProfileRender();
  }
  async function addOfficeBankAccount(){
    const bankName=document.getElementById('opNewBankName').value.trim();
    const iban=document.getElementById('opNewBankIban').value.trim();
    if(!bankName&&!iban){toast('Bitte mindestens Bank oder IBAN angeben.');return}
    await window.__officeProfile.saveBankAccount(null,{bankName,iban,bic:document.getElementById('opNewBankBic').value.trim(),accountHolder:document.getElementById('opNewBankHolder').value.trim(),accountType:document.getElementById('opNewBankType')?.value||''});
    toast('Bankverbindung hinzugefügt.');
    await refreshOfficeProfileRender();
  }
  async function deleteOfficeBankAccount(id){
    if(!confirm('Diese Bankverbindung wirklich löschen?'))return;
    await window.__officeProfile.deleteBankAccount(id);
    toast('Bankverbindung gelöscht.');
    await refreshOfficeProfileRender();
  }
  // Naechste freie Mitarbeiterkennung im festen Muster "MA 1", "MA 2", ... vorschlagen
  // (Nutzerwunsch: abgleichbar mit den Finanzen-Posten "Gehalt MA 1" und der Buero-Excel).
  function officeNextMaSuggestion(list){
    const nums=(list||[]).map(e=>{const m=/^MA\s*(\d+)$/i.exec(String(e.maKennung||'').trim());return m?Number(m[1]):0});
    return 'MA '+((nums.length?Math.max(...nums,0):0)+1);
  }
  async function addOfficeEmployee(){
    const firstName=document.getElementById('opNewEmpFirst').value.trim();
    const lastName=document.getElementById('opNewEmpLast').value.trim();
    if(!firstName&&!lastName){toast('Bitte mindestens Vor- oder Nachname angeben.');return}
    const kennungEl=document.getElementById('opNewEmpKennung');
    const maKennung=(kennungEl.value.trim())||(kennungEl.placeholder||'').trim(); // leer -> Vorschlag aus dem Platzhalter
    await window.__officeProfile.saveEmployee(null,{firstName,lastName,role:document.getElementById('opNewEmpRole').value.trim(),email:document.getElementById('opNewEmpEmail').value.trim(),maKennung});
    try{var _hrs=document.getElementById('opNewEmpHours');if(_hrs&&_hrs.value&&window.__qmSetStundenumfang)await window.__qmSetStundenumfang(firstName,lastName,_hrs.value);}catch(_e){}
    toast('Mitarbeiter/in hinzugefügt.');
    await refreshOfficeProfileRender();
  }
  async function deleteOfficeEmployee(id){
    if(!confirm('Diese/n Mitarbeiter/in wirklich löschen?'))return;
    await window.__officeProfile.deleteEmployee(id);
    toast('Mitarbeiter/in gelöscht.');
    await refreshOfficeProfileRender();
  }

  // Gemeinsame, modusunabhaengige Handler-Fassade fuer BEIDE Nutzungsorte (Admin-Panel-Tab UND
  // eigenstaendiger Seitenleisten-Editor) - die Formular-onclick-Attribute rufen bewusst dieses
  // stabile window.__officeProfileForm statt window.__adminPanel auf, damit der Seitenleisten-
  // Editor (der KEIN window.__adminPanel-Kontext ist) dieselben Handler nutzen kann.
  /* Inline-Bearbeitung (Nutzerwunsch): „Bearbeiten" je Bankverbindung / Mitarbeiter/in. */
  function opEditBank(id){opEditBankId=id;opEditEmpId=null;refreshOfficeProfileRender();}
  function opEditEmp(id){opEditEmpId=id;opEditBankId=null;refreshOfficeProfileRender();}
  function opCancelEdit(){opEditBankId=null;opEditEmpId=null;refreshOfficeProfileRender();}
  async function opSaveBankEdit(id){
    const v=x=>(document.getElementById(x)?.value||'').trim();
    await window.__officeProfile.saveBankAccount(id,{bankName:v('opEdBankName'),iban:v('opEdBankIban'),bic:v('opEdBankBic'),accountHolder:v('opEdBankHolder'),accountType:document.getElementById('opEdBankType')?.value||''});
    opEditBankId=null; toast('Bankverbindung aktualisiert.');
    await refreshOfficeProfileRender();
  }
  async function opSaveEmpEdit(id){
    const v=x=>(document.getElementById(x)?.value||'').trim();
    const first=v('opEdEmpFirst'), last=v('opEdEmpLast');
    if(!first&&!last){toast('Bitte mindestens Vor- oder Nachname angeben.');return}
    // Der Server-PUT überschreibt ALLE Felder – daher immer den kompletten Satz senden.
    await window.__officeProfile.saveEmployee(id,{firstName:first,lastName:last,role:v('opEdEmpRole'),email:v('opEdEmpEmail'),phone:v('opEdEmpPhone'),maKennung:v('opEdEmpKennung')});
    try{const h=document.getElementById('opEdEmpHours'); if(h&&window.__qmSetStundenumfang)await window.__qmSetStundenumfang(first,last,h.value);}catch(_e){}
    opEditEmpId=null; toast('Mitarbeiter/in aktualisiert.');
    await refreshOfficeProfileRender();
  }
  window.__officeProfileForm={
    save:saveOfficeProfileFromForm, uploadLogo:uploadOfficeLogo,
    flushLocal:flushLocalOfficeProfileAutosave,
    deleteLogo:deleteOfficeLogo, addBankAccount:addOfficeBankAccount, deleteBankAccount:deleteOfficeBankAccount,
    addEmployee:addOfficeEmployee, deleteEmployee:deleteOfficeEmployee,
    editBankAccount:opEditBank, saveBankEdit:opSaveBankEdit,
    editEmployee:opEditEmp, saveEmployeeEdit:opSaveEmpEdit, cancelEdit:opCancelEdit,
    // renderInto: von office-profile-shortcut-script-v1 genutzt, um denselben Formular-Bau (siehe
    // officeProfileFormHTML weiter oben) auch AUSSERHALB des Admin-Panels in einem eigenstaendigen
    // #modal-Dialog zu befuellen - eine spaetere, separate <script>-IIFE hat sonst keinen Zugriff
    // auf diese Closure-Funktion.
    renderInto:renderOfficeProfileInto
  };

  /* ===== Karten-/Navigationseinstellungen (Nutzerwunsch Runde 12) — Datenzugriff über
     window.__mapSettings (map-settings-script-v1), hier nur Formular-Aufbau + Speicher-Handler.
     Exakt dasselbe Zweisurface-Muster wie Bürostammdaten oben: Admin-Panel-Tab (immer voll
     editierbar) UND eigenstaendiger Seitenleisten-Editor (map-settings-shortcut-script-v1),
     readOnly-Variante fuer Nutzer ohne can_manage_map_settings-Berechtigung. */
  let mapSettingsRenderTarget=null;
  const MAP_PROVIDER_LABELS={osm:'OpenStreetMap (kostenlos, kein Schlüssel nötig)',google:'Google Maps',here:'HERE'};

  function mapSettingsFormHTML(settings,readOnly){
    const dis=readOnly?'disabled':'';
    const readOnlyHint=readOnly?`<div class="card" style="margin-bottom:12px;background:#fff8e1;border-color:#e8d18a"><p style="margin:0;font-size:12.5px">Nur-Lese-Ansicht — Änderungen an den Karteneinstellungen erfordern die Berechtigung „Karteneinstellungen bearbeiten"${(function(){var o=(typeof window.__rechteVergabeOrt==='function')?window.__rechteVergabeOrt():'';return o?' (vom Admin unter '+o+' vergeben)':' (in der Büro-Installation vergeben – diese Datei läuft ohne Anmeldung)';})()} oder Admin-Rechte.</p></div>`:'';
    // Karten-/Navigationsseite für Ort-Links: bewusst IMMER editierbar (auch in der Nur-Lese-Ansicht) –
    // reine Anzeige-/Navigationspräferenz pro Browser, unabhängig von der Server-Berechtigung.
    const linkProv=(window.__mapLinkProvider&&window.__mapLinkProvider.get)?window.__mapLinkProvider.get():'google';
    const linkProvOpts=(window.__mapLinkProvider&&window.__mapLinkProvider.providers)?Object.entries(window.__mapLinkProvider.providers).map(([id,p])=>`<option value="${id}" ${linkProv===id?'selected':''}>${esc(p.label)}</option>`).join(''):'';
    const linkProvCard=`
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Karten-/Navigationsseite für Ort-Links</h3>
        <p style="font-size:12px;color:var(--muted);margin-top:-6px">Legt fest, welche Karten-/Navigations-Website sich öffnet, wenn ein <strong>Ort angeklickt</strong> wird – z. B. der Ort eines Kalendertermins. Gilt pro Browser, funktioniert online wie lokal und braucht keinen API-Schlüssel.</p>
        <div class="review-field">
          <label>Beim Klick auf einen Ort öffnen mit</label>
          <select id="msLinkProvider" onchange="window.__mapSettingsForm.setLinkProvider(this.value)">${linkProvOpts}</select>
        </div>
      </div>`;
    return `
      ${readOnlyHint}
      ${linkProvCard}
      <div class="card" style="margin-bottom:12px">
        <h3 style="margin-top:0">Aktiver Kartenanbieter</h3>
        <p style="font-size:12px;color:var(--muted);margin-top:-6px">Wird für die Entfernungsberechnung und Adressvervollständigung im Fahrtkostennachweis verwendet.</p>
        <div class="review-field">
          <label>Anbieter</label>
          <select id="msActiveProvider" ${dis}>
            ${Object.entries(MAP_PROVIDER_LABELS).map(([id,label])=>`<option value="${id}" ${settings.activeProvider===id?'selected':''}>${esc(label)}</option>`).join('')}
          </select>
        </div>
        <div class="review-field">
          <label>Google-Maps-API-Schlüssel</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Erfordert ein Google-Cloud-Projekt mit aktivierter Abrechnung. Im Online-Modus wird die serverseitige „Distance Matrix API"/"Geocoding API" genutzt (Schlüssel bleibt geheim); im Lokal-Modus die „Maps JavaScript API" (Schlüssel liegt dort im Klartext im Browser). Nur nötig, wenn oben „Google Maps" gewählt ist.</p>
          <div style="display:flex;gap:8px">
            <input type="password" id="msGoogleKey" placeholder="${settings.hasGoogleKey?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Schlüssel gesetzt'}" style="flex:1" ${dis}>
            ${readOnly?'':'<button type="button" class="btn light" onclick="window.__mapSettingsForm.revealGoogleKey()">Anzeigen</button>'}
          </div>
        </div>
        <div class="review-field">
          <label>HERE-API-Schlüssel</label>
          <p style="font-size:11.5px;color:var(--muted);margin:2px 0 6px">Erfordert ein kostenloses HERE-Entwicklerkonto (freies Kontingent verfügbar). Nur nötig, wenn oben „HERE" gewählt ist.</p>
          <div style="display:flex;gap:8px">
            <input type="password" id="msHereKey" placeholder="${settings.hasHereKey?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Schlüssel gesetzt'}" style="flex:1" ${dis}>
            ${readOnly?'':'<button type="button" class="btn light" onclick="window.__mapSettingsForm.revealHereKey()">Anzeigen</button>'}
          </div>
        </div>
        ${readOnly?'':'<div class="button-row"><button type="button" class="btn" onclick="window.__mapSettingsForm.save()">Speichern</button></div>'}
      </div>`;
  }

  async function renderMapSettingsInto(containerEl,readOnly){
    if(!containerEl)return;
    mapSettingsRenderTarget={containerEl,readOnly};
    if(!window.__mapSettings){containerEl.innerHTML='<p>Karten-Einstellungen-Modul konnte nicht geladen werden.</p>';return}
    const settings=await window.__mapSettings.fetchSettings();
    if(!settings){containerEl.innerHTML='<p>Karten-Einstellungen konnten nicht geladen werden.</p>';return}
    containerEl.innerHTML=mapSettingsFormHTML(settings,readOnly);
  }

  async function refreshMapSettingsRender(){
    if(!mapSettingsRenderTarget)return;
    await renderMapSettingsInto(mapSettingsRenderTarget.containerEl,mapSettingsRenderTarget.readOnly);
  }

  async function renderMapSettingsTab(body){
    await renderMapSettingsInto(body,false);
  }

  async function saveMapSettingsFromForm(){
    const payload={
      activeProvider:document.getElementById('msActiveProvider').value,
      googleMapsApiKey:document.getElementById('msGoogleKey').value,
      hereApiKey:document.getElementById('msHereKey').value
    };
    const result=await window.__mapSettings.saveSettings(payload);
    if(!result.ok){toast(result.error||'Speichern fehlgeschlagen.');return}
    toast('Karten-Einstellungen gespeichert.');
    await refreshMapSettingsRender();
  }
  async function revealMapSettingsGoogleKey(){
    const key=await window.__mapSettings.revealGoogleKey();
    const input=document.getElementById('msGoogleKey');
    if(input){input.value=key;input.type='text';}
  }
  async function revealMapSettingsHereKey(){
    const key=await window.__mapSettings.revealHereKey();
    const input=document.getElementById('msHereKey');
    if(input){input.value=key;input.type='text';}
  }

  // Ort-Link-Ziel sofort speichern (localStorage, pro Browser) – kein „Speichern"-Klick nötig, da
  // unabhängig von den serverseitigen Karten-Einstellungen (und ohne Berechtigung nutzbar).
  function setMapLinkProviderFromForm(v){
    if(window.__mapLinkProvider&&window.__mapLinkProvider.set)window.__mapLinkProvider.set(v);
    const lbl=(window.__mapLinkProvider&&window.__mapLinkProvider.label)?window.__mapLinkProvider.label():'Karten';
    toast('Ort-Links öffnen jetzt in: '+lbl);
    try{if(typeof window.__refreshCalendarTodoIndicators==='function')window.__refreshCalendarTodoIndicators();}catch(_e){}
  }
  window.__mapSettingsForm={
    save:saveMapSettingsFromForm, revealGoogleKey:revealMapSettingsGoogleKey, revealHereKey:revealMapSettingsHereKey,
    renderInto:renderMapSettingsInto, setLinkProvider:setMapLinkProviderFromForm
  };

  async function sendTestMail(){
    toast('Testmail wird gesendet …');
    try{
      const res=await fetch('/api/admin/smtp-config/test',{method:'POST',credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Testmail konnte nicht gesendet werden.');return}
      toast('Testmail erfolgreich gesendet.');
    }catch(_e){toast('Server nicht erreichbar.');}
  }

  /* ===== Kalender & Aufgaben (Phase 7, "Vollwertiger Kalender + To-Do-Verwaltung", Plan
     Abschnitt AB) - buerobezogene CalDAV-Verbindung, bewusst auf Nextcloud beschraenkt (App-
     Passwort statt vollem OAuth-Registrierungsprozess, den nur der Nutzer selbst haette anlegen
     koennen). Gleiches Speicher-/Reveal-Muster wie die SMTP-Einstellungen oben. */
  /* Plan Abschnitt AE: mehrere gleichzeitig aktive Kalenderverbindungen ueber verschiedene
     Anbieter (Nextcloud/iCloud sprechen Standard-CalDAV mit App-Passwort; Google/Microsoft
     verlangen zwingend eine eigene, vom Admin registrierte OAuth-App). newConnProvider haelt fest,
     welches Anbieter-Formular gerade eingeblendet ist (null = keins). */
  let newConnProvider=null;
  /* PLAN-AUFGABEN-SYNC (02.08.2026): drei selbst gehostete Aufgaben-Anbieter dazu. 'vikunja'
     laeuft ueber die CalDAV-Schiene (VTODO), 'vikunja-api' und 'openproject' sprechen ihre
     eigene REST-API (Basis-URL + API-Token, Projekte = Aufgabenlisten, Projekt je Fall). */
  const PROVIDER_LABELS={nextcloud:'Nextcloud',icloud:'Apple iCloud',google:'Google Kalender',microsoft:'Microsoft/Outlook',vikunja:'Vikunja (CalDAV)','vikunja-api':'Vikunja',openproject:'OpenProject'};
  const TASK_API_PROVIDERS=['vikunja-api','openproject'];

  /* persoenlich=true blendet die Admin-Karten aus (Feed-Zugaenge, Sync-Protokoll) und zeigt
     die persoenlichen Standard-Kalender. Ohne Angabe gilt wie bisher das Modulflag. */
  async function renderCaldavTab(body,persoenlich){
    let data;
    try{const res=await fetch('/api/admin/calendar-connections',{credentials:'same-origin'});data=await res.json()}catch(_e){body.innerHTML='<p>Kalenderverbindungen konnten nicht geladen werden.</p>';return}
    const connections=data.connections||[];
    window.__lastCalConnections=connections; // fuer das Fälle-&-Projekte-Panel (Provider/ical/Webhook-Stand)
    /* Standard-Kalender/-Aufgabenliste (Nutzerwunsch): dieselbe renderCaldavTab dient dem persönlichen
       Dialog (caldavOnlyMode) UND dem Admin-Panel. Persönlicher Dialog → eigene Vorgabe (bueroLocal),
       Admin → büroweite Vorgabe (ui_prefs). */
    const _pers=(persoenlich===undefined)?caldavOnlyMode:!!persoenlich;
    const _dfAdmin=!_pers;
    const _dfSelCal=_dfAdmin?((window.__uiPrefs||{}).defaultCalendar):((window.bueroLocal||{}).defaultCalendar);
    const _dfSelTask=_dfAdmin?((window.__uiPrefs||{}).defaultTaskList):((window.bueroLocal||{}).defaultTaskList);
    const _dfSelFrCal=_dfAdmin?((window.__uiPrefs||{}).defaultFristCalendar):((window.bueroLocal||{}).defaultFristCalendar);
    const _dfSelFrTask=_dfAdmin?((window.__uiPrefs||{}).defaultFristTaskList):((window.bueroLocal||{}).defaultFristTaskList);
    const _dfCalOpts=(typeof window.__defaultCalOptions==='function')?window.__defaultCalOptions('event',_dfSelCal,connections):'';
    const _dfTaskOpts=(typeof window.__defaultCalOptions==='function')?window.__defaultCalOptions('task',_dfSelTask,connections):'';
    const _dfFrCalOpts=(typeof window.__defaultCalOptions==='function')?window.__defaultCalOptions('event',_dfSelFrCal,connections):'';
    const _dfFrTaskOpts=(typeof window.__defaultCalOptions==='function')?window.__defaultCalOptions('task',_dfSelFrTask,connections):'';
    const _dfSetCal=_dfAdmin?'__setDefaultCalendarAdmin':'__setDefaultCalendar';
    const _dfSetTask=_dfAdmin?'__setDefaultTaskListAdmin':'__setDefaultTaskList';
    const _dfSetFrCal=_dfAdmin?'__setDefaultFristCalendarAdmin':'__setDefaultFristCalendar';
    const _dfSetFrTask=_dfAdmin?'__setDefaultFristTaskListAdmin':'__setDefaultFristTaskList';
    /* Vier gleich aussehende Felder in einer Viererreihe zwangen dazu, jede Beschriftung zu
       lesen, um „neu" von „Fristen" zu unterscheiden. Jetzt zwei benannte Paare - die
       Wiederholung „Standard-…" in jeder Beschriftung wird damit ueberfluessig. */
    const defaultsCard=connections.length?`
      <p class="cal-abschnitt-hilfe">Wohin neue Einträge standardmäßig gehen.${_dfAdmin?' Gilt büroweit, solange jemand keine eigene Wahl trifft.':' Geht der büroweiten Vorgabe vor.'}</p>
      <div class="review-card" style="margin-bottom:10px">
        <h4 class="cal-kartentitel">Neue Termine und Aufgaben${_dfAdmin?' (büroweite Vorgabe)':''}</h4>
        <div class="review-grid" style="grid-template-columns:repeat(2,1fr);margin-top:9px">
          <div class="review-field"><label>Kalender</label><select onchange="var v=window.__splitCalVal(this.value);window.${_dfSetCal}(v.connectionId,v.calendarRef)">${_dfCalOpts}</select></div>
          <div class="review-field"><label>Aufgabenliste</label><select onchange="var v=window.__splitCalVal(this.value);window.${_dfSetTask}(v.connectionId,v.calendarRef)">${_dfTaskOpts}</select></div>
        </div>
      </div>
      <div class="review-card" style="margin-bottom:14px">
        <h4 class="cal-kartentitel">Fristen</h4>
        <p class="cal-kartentext" style="margin:3px 0 9px">Können getrennt laufen. Ohne Auswahl gilt, was oben steht.</p>
        <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="review-field"><label>Kalender</label><select onchange="var v=window.__splitCalVal(this.value);window.${_dfSetFrCal}(v.connectionId,v.calendarRef)">${_dfFrCalOpts}</select></div>
          <div class="review-field"><label>Aufgabenliste</label><select onchange="var v=window.__splitCalVal(this.value);window.${_dfSetFrTask}(v.connectionId,v.calendarRef)">${_dfFrTaskOpts}</select></div>
        </div>
      </div>`:'';
    /* ═══ Neue Ordnung (Nutzerentscheidung 28.08.2026, nach Mockup-Vergleich) ═══
       Vorher stand die bueroweite Vorgabe ZWISCHEN der Ueberschrift „Verbindungen verwalten"
       und den Verbindungen - und damit ueber dem, wovon sie abhaengt: Bei einem frischen Buero
       vier leere Auswahlfelder ueber einer leeren Liste. Jetzt drei nummerierte Abschnitte in
       der Reihenfolge, in der man arbeitet: erst verbinden, dann voreinstellen, dann die
       Zugaenge nach aussen. Die Abschnittsleisten sind bewusst keine Ueberschriften-Elemente
       (siehe .cal-abschnitt im Stilblock). */
    const kontaktAblage=(typeof window.__openContactImports==='function')?`
      <div class="review-card" style="margin-top:12px"><h4 class="cal-kartentitel">Kontakt-Import-Ablage</h4>
        <p class="cal-kartentext">Der Ordner, in dem Kontakte aus einer Verbindung landen, bevor sie ins Büro-Adressbuch übernommen werden.</p>
        <div class="button-row" style="margin-top:8px"><button type="button" class="btn light" onclick="window.__openContactImports()">Ablage öffnen ↗</button></div>
      </div>`:'';
    body.innerHTML=`
      <div class="cal-abschnitt">1 · Verbindungen</div>
      <p class="cal-abschnitt-hilfe">Jede Verbindung gleicht ab, was sie kann: Termine, Aufgaben, Kontakte. Mehrere gleichzeitig sind möglich – z. B. Nextcloud und ein persönlicher Outlook-Kalender parallel; alles läuft im selben Kalender der Anwendung zusammen.</p>
      <div id="calConnList">${connections.length?connections.map(connectionCardHTML).join(''):'<p style="color:var(--muted);font-size:13px">Noch keine Kalenderverbindung eingerichtet.</p>'}</div>
      <div id="calConnNewForm"></div>
      <div class="cal-anbieter">
        <div class="cal-agruppe">Kalender &amp; Kontakte</div>
        <div class="cal-aknoepfe">
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('nextcloud')">+ Nextcloud</button>
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('icloud')">+ Apple iCloud</button>
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('google')">+ Google Kalender</button>
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('microsoft')">+ Microsoft/Outlook</button>
        </div>
        <div class="cal-agruppe">Aufgaben</div>
        <div class="cal-aknoepfe">
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('vikunja-api')">+ Vikunja</button>
          <button type="button" class="btn" onclick="window.__adminPanel.showAddCalendarForm('openproject')">+ OpenProject</button>
          <button type="button" class="btn light" title="Schmaler Weg über Vikunjas CalDAV-Schnittstelle – nutzt die vorhandene Nextcloud-Mechanik. Der normale „+ Vikunja"-Weg (API) kann mehr (Projekt je Fall, Webhook-Sofort-Sync)." onclick="window.__adminPanel.showAddCalendarForm('vikunja')">+ Vikunja (CalDAV)</button>
        </div>
        <!-- Nutzerfrage 30.08.2026: „Müsste hier nicht auch etwas zu Super Productivity stehen?"
             Ja - aber als Wegweiser, nicht als vierter Knopf: Super Productivity ist kein Server,
             den das Büro anbindet, sondern läuft auf dem Rechner der Nutzerin. Beide Wege dorthin
             stehen anderswo (Plugin bei der Browser-Erweiterung, Feed im Abschnitt darunter). -->
        <p class="cal-abschnitt-hilfe" style="margin:8px 0 0">
          <strong>Super Productivity</strong> wird nicht hier verbunden, sondern läuft auf dem eigenen Rechner:
          entweder mit dem Plugin „Betreuungsbüro Sync" (beidseitig; Download unter
          <a href="#" onclick="event.preventDefault();window.openEinstellungenApp&amp;&amp;window.openEinstellungenApp('erweiterung')">Einstellungen → Browser-Erweiterung</a>)
          oder – ganz ohne Plugin – über den Aufgaben-Feed weiter unten (lesend, plus Erledigt-Rückmeldung).
        </p>
      </div>
      ${defaultsCard?`<div class="cal-abschnitt">2 · Voreinstellungen</div>${defaultsCard}`:''}
      ${(_pers&&!kontaktAblage)?'':`<div class="cal-abschnitt">${defaultsCard?'3':'2'} · Zugänge &amp; Prüfung</div>
      <p class="cal-abschnitt-hilfe">Was von außen hereinkommt oder nach außen geht – und was der Abgleich zuletzt gemacht hat.</p>`}
      ${_pers?'':feedTokenCardHTML()}
      ${kontaktAblage}
      ${_pers?'':`<div class="review-card" style="margin-top:14px"><h4 class="cal-kartentitel">Sync-Protokoll</h4>
        <p class="cal-kartentext">Was der Abgleich verworfen, repariert oder abgelehnt hat – zuletzt zuerst.<br>Fristen sind Nur-Export: Änderungen von außen erscheinen hier als „verworfen".</p>
        <div class="button-row"><button type="button" class="btn light" onclick="window.__adminPanel.loadSyncJournal()">Protokoll laden</button></div>
        <div id="syncJournalList" style="max-height:260px;overflow:auto;font-size:12px"></div></div>`}`;
  }

  /* Aufgaben-Feed (Etappe 4): Token-URLs fuer CalDAV-faehige Clients (Super Productivity,
     Tasks-Apps). Der Klartext-Token erscheint nur einmal in der Anlage-Antwort. */
  function feedTokenCardHTML(){
    return `<div class="review-card" style="margin-top:14px"><h4 class="cal-kartentitel">Aufgaben-Feed (CalDAV)</h4>
      <div class="cal-kartentext">Die büroweiten Aufgaben in anderen Aufgaben-Apps – über eine geheime Token-Adresse (CalDAV).
        <ul>
          <li>Liefert Aufgaben samt Fristen.</li>
          <li>Zurück nimmt er nur die Erledigt-Rückmeldung – Fristen bleiben auch dort unantastbar.</li>
          <li>Einrichtung z. B. in Super Productivity: Einstellungen → Sync &amp; Export → CalDAV.</li>
        </ul></div>
      <div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.createFeedToken()">+ Feed-Zugang anlegen</button>
      <button type="button" class="btn light" onclick="window.__loadFeedTokens()">Liste aktualisieren</button></div>
      <div id="feedTokenList" style="font-size:12px"></div></div>`;
  }

  function connectionCardHTML(c){
    const isOauth=c.provider==='google'||c.provider==='microsoft';
    const isTaskApi=TASK_API_PROVIDERS.includes(c.provider);
    const isVikunjaDav=c.provider==='vikunja';
    const selCount=(c.calendars||[]).filter(x=>x.selected).length;
    const countSuffix=selCount?` <span style="font-size:11px;color:var(--muted)">· ${selCount} Liste${selCount===1?'':'n'} aktiv</span>`:'';
    /* Vikunja hat nur Aufgaben: „eingerichtet" haengt dort an der Aufgaben-URL, nicht an der
       Kalender-URL; Task-API-Anbieter brauchen Basis-URL + Token. */
    const caldavReady=c.hasPassword&&(isVikunjaDav?(c.todoUrl||c.calendarUrl):c.calendarUrl);
    const canDiscover=isOauth?c.authorized:(isTaskApi?(c.hasPassword&&c.calendarUrl):caldavReady);
    const statusBadge=isOauth
      ?(c.authorized?(selCount?'<span style="color:var(--ok)">✓ verbunden</span>'+countSuffix:'<span style="color:var(--warn)">verbunden, aber noch kein Kalender ausgewählt</span>'):'<span style="color:var(--muted)">nicht autorisiert</span>')
      :((isTaskApi?(c.hasPassword&&c.calendarUrl):caldavReady)?'<span style="color:var(--ok)">✓ eingerichtet</span>'+countSuffix:'<span style="color:var(--muted)">unvollständig</span>');
    // Multi-User: Zugehörigkeit (büroweit/persönlich) + Sichtbarkeit (öffentlich/privat) + Verwaltbarkeit.
    const scopeBadge=c.scope==='personal'
      ?'<span style="font-size:11px;color:#2f6db3;font-weight:600">Persönlich</span>'
      :'<span style="font-size:11px;color:#6a7a86;font-weight:600">Büroweit</span>';
    const visBadge=c.visibility==='private'
      ?'<span style="font-size:11px;color:#a3406b;font-weight:600">🔒 Privat</span>'
      :'<span style="font-size:11px;color:#178048;font-weight:600">Öffentlich</span>';
    const canManage=c.canManage!==false;
    /* Was diese Verbindung abgleicht - als eigenes Band, damit man es sieht, ohne die
       Knopfreihe zu lesen. Nur die Spalten, die der Anbieter wirklich kann: CalDAV/OAuth
       koennen Kalender und Kontakte, die Aufgaben-APIs (Vikunja, OpenProject) und der
       schmale Vikunja-CalDAV-Weg koennen Aufgaben. Erfunden wird nichts: Wo keine Zahl
       vorliegt, steht ein Strich. */
    const kannKontakte=canDiscover&&!isTaskApi&&!isVikunjaDav;
    const kontakteText=(c.contactsSyncMode&&c.contactsSyncMode!=='off')
      ?(c.contactsSyncMode==='auto'?'automatisch':'manuell'):'aus';
    const chip=(titel,wert,knopf)=>`<div class="cal-chip"><span><b>${titel}</b> <span class="zahl">· ${wert}</span></span>${knopf||''}</div>`;
    const waehlenKnopf=(text,ruf)=>canManage&&canDiscover
      ?`<button type="button" class="btn light" onclick="${ruf}">${text}</button>`:'';
    const teile=[];
    if(isTaskApi||isVikunjaDav){
      teile.push(chip('Aufgaben',selCount?`${selCount} aktiv`:'keine',
        waehlenKnopf(isTaskApi?'Projekte wählen':'Listen wählen',`window.__adminPanel.pickCalendars('${escAttr(c.id)}')`)));
    }else{
      teile.push(chip('Kalender',selCount?`${selCount} aktiv`:'keine',
        waehlenKnopf('wählen',`window.__adminPanel.pickCalendars('${escAttr(c.id)}')`)));
    }
    if(kannKontakte){
      teile.push(chip('Kontakte',kontakteText,
        waehlenKnopf('wählen',`window.__adminPanel.pickAddressbooks('${escAttr(c.id)}','${escAttr(c.contactsSyncMode||'off')}')`)));
    }
    const teileHTML=teile.length?`<div class="cal-vteil">${teile.join('')}</div>`:'';
    /* Schalter (Zustand) und Aktionen sind zweierlei und stehen jetzt getrennt. */
    const schalter=canManage?`
          <label title="Verbindung wird abgeglichen"><input type="checkbox" ${c.enabled?'checked':''} onchange="window.__adminPanel.toggleCalendarConnection('${escAttr(c.id)}',this.checked)">Aktiv</label>
          <label title="Privat = nur Sie sehen die Termine/Aufgaben dieser Verbindung; Öffentlich = büroweit sichtbar"><input type="checkbox" ${c.visibility==='private'?'checked':''} onchange="window.__adminPanel.setCalendarVisibility('${escAttr(c.id)}',this.checked?'private':'public')">Privat</label>
          ${canDiscover?`<label title="Offene Fristen und Wiedervorlagen in diese Verbindung exportieren. Strikter Nur-Export: Änderungen oder Löschungen von außen werden verworfen und zurückgeschrieben (siehe Sync-Protokoll). Nur EINE Verbindung übernimmt den Export."><input type="checkbox" ${c.deadlineExport?'checked':''} onchange="window.__adminPanel.toggleDeadlineExport('${escAttr(c.id)}',this.checked)">Fristen-Export</label>`:''}`
      :'';
    const aktionen=canManage?`
          ${!isOauth?`<button type="button" class="btn light" onclick="window.__adminPanel.testCalendarConnection('${escAttr(c.id)}','${isVikunjaDav||isTaskApi?'todo':'calendar'}')">Testen</button>`:''}
          ${isOauth&&!c.authorized?`<button type="button" class="btn" onclick="window.__adminPanel.startCalendarOAuth('${escAttr(c.id)}')">Verbinden</button>`:''}
          ${isOauth&&c.authorized?`<button type="button" class="btn light" onclick="window.__adminPanel.startCalendarOAuth('${escAttr(c.id)}')" title="Zustimmung bei Microsoft/Google erneut einholen – nötig, wenn die Software neue Rechte braucht (z. B. Kontakte). Kalender und Aufgaben laufen davon unberührt weiter; es öffnet sich die Anmeldeseite des Anbieters.">Neu verbinden</button>`:''}
          ${canDiscover&&isTaskApi?`<button type="button" class="btn light" onclick="window.__adminPanel.openTaskMapping('${escAttr(c.id)}')" title="Projekt je Fall zuordnen oder anlegen; bei OpenProject zusätzlich die Statuszuordnung offen/erledigt; Webhook und iCal-Abo">Fälle &amp; Projekte</button>`:''}
          <span class="cal-trenner"></span>
          <button type="button" class="btn danger" onclick="window.__adminPanel.deleteCalendarConnection('${escAttr(c.id)}')">Entfernen</button>`
      :'<span style="font-size:11px;color:var(--muted)">Büroweit vom Admin verwaltet</span>';
    return `<div class="card" style="margin-bottom:10px">
      <div class="cal-vkopf">
        <div class="cal-vname">${esc(c.displayName)} <span class="anbieter">(${esc(PROVIDER_LABELS[c.provider]||c.provider)})</span></div>
        <div style="margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap">${scopeBadge}${visBadge}</div>
        <div class="cal-vmeta">${statusBadge}</div>
      </div>
      ${teileHTML}
      <div class="cal-vfuss">
        <div class="cal-vschalter">${schalter}</div>
        <div class="cal-vaktionen conn-actions-row">${aktionen}</div>
      </div>
      <div id="calConnPicker-${escAttr(c.id)}"></div>
    </div>`;
  }

  window.showAddCalendarForm=function(provider){
    newConnProvider=provider;
    const isOauth=provider==='google'||provider==='microsoft';
    const isTaskApi=TASK_API_PROVIDERS.includes(provider);
    const urlHints={
      nextcloud:{cal:'https://cloud.beispiel.de/remote.php/dav/calendars/buero/termine/',todo:'https://cloud.beispiel.de/remote.php/dav/calendars/buero/aufgaben/'},
      icloud:{cal:'https://caldav.icloud.com/12345678/calendars/home/',todo:'https://caldav.icloud.com/12345678/calendars/tasks/'},
      vikunja:{cal:'',todo:'https://vikunja.beispiel.de/dav/projects/'}
    };
    const help=provider==='vikunja'
      ?'Schmaler CalDAV-Weg. Benutzername = Vikunja-Anmeldename; als Passwort ein <strong>CalDAV-Token</strong> (Vikunja → Einstellungen → CalDAV). Als Aufgabenlisten-URL reicht <code>…/dav/projects/</code> – „Kalender wählen" listet dann die Projekte auf. Mehr kann die API-Variante („+ Vikunja"): Projekt je Fall und Webhook-Sofort-Sync.'
      :provider==='vikunja-api'
      ?'Empfohlener Weg. Basis-URL der Instanz (z. B. <code>https://vikunja.beispiel.de</code>) und ein <strong>API-Token</strong> (Vikunja → Einstellungen → API-Tokens; Rechte für Projekte und Aufgaben). Danach unter „Projekte wählen" die Aufgabenlisten anhaken und unter „Fälle &amp; Projekte" je Fall ein Projekt anlegen lassen.'
      :provider==='openproject'
      ?'Basis-URL der Instanz (z. B. <code>https://openproject.beispiel.de</code>) und ein <strong>API-Token</strong> (OpenProject → Mein Konto → Zugriffstokens → API). Danach unter „Projekte wählen" Projekte anhaken; unter „Fälle &amp; Projekte" liegen Projekt-je-Fall, die Statuszuordnung offen/erledigt und das iCal-Kalenderabo (nur lesend).'
      :provider==='icloud'
      ?'Als Passwort ein <strong>app-spezifisches Passwort</strong> verwenden (appleid.apple.com → Anmeldung und Sicherheit → App-spezifische Passwörter), nicht das normale Apple-ID-Passwort. Voraussetzung ist eine mit Zwei-Faktor-Authentifizierung gesicherte Apple-ID. Die genauen CalDAV-Adressen findest du z. B. über ein CalDAV-Auskunftstool oder in der Dokumentation deines Kalender-Clients.'
      :provider==='nextcloud'
      ?'Als Passwort ein <strong>App-Passwort</strong> verwenden (Nextcloud-Einstellungen → Sicherheit → App-Passwörter). Die vollständigen CalDAV-Adressen finden sich in Nextcloud im Kalender-/Aufgaben-Freigabedialog („Link kopieren").'
      :provider==='google'
      ?'Erfordert ein selbst angelegtes Google-Cloud-Projekt mit aktivierter Calendar- und Tasks-API sowie OAuth-Zugangsdaten (Typ „Webanwendung"). Als Redirect-URI exakt eintragen: <code>'+esc(location.origin)+'/api/admin/calendar-connections/oauth/callback/google</code>'
      :'Erfordert eine App-Registrierung im Azure-Portal (Microsoft Entra ID) mit den API-Berechtigungen Calendars.ReadWrite und Tasks.ReadWrite. Als Redirect-URI exakt eintragen: <code>'+esc(location.origin)+'/api/admin/calendar-connections/oauth/callback/microsoft</code>';
    const fieldsHTML=isOauth
      ?`<div class="review-field" style="grid-column:1/-1"><label>Anzeigename</label><input id="calNewDisplayName" placeholder="${esc(PROVIDER_LABELS[provider])}"></div>
         <div class="review-field" style="grid-column:1/-1"><label>Client-ID</label><input id="calNewClientId"></div>
         <div class="review-field" style="grid-column:1/-1"><label>Client-Secret</label><input id="calNewClientSecret" type="password"></div>`
      :isTaskApi
      ?`<div class="review-field" style="grid-column:1/-1"><label>Anzeigename</label><input id="calNewDisplayName" placeholder="${esc(PROVIDER_LABELS[provider])}"></div>
         <div class="review-field" style="grid-column:1/-1"><label>Basis-URL</label><input id="calNewCalendarUrl" placeholder="https://${provider==='openproject'?'openproject':'vikunja'}.beispiel.de"></div>
         <div class="review-field" style="grid-column:1/-1"><label>API-Token</label><input id="calNewPassword" type="password"></div>`
      :`<div class="review-field" style="grid-column:1/-1"><label>Anzeigename</label><input id="calNewDisplayName" placeholder="${esc(PROVIDER_LABELS[provider])}"></div>
         <div class="review-field"><label>Benutzername</label><input id="calNewUsername"></div>
         <div class="review-field"><label>${provider==='vikunja'?'CalDAV-Token':'Passwort'}</label><input id="calNewPassword" type="password"></div>
         ${provider==='vikunja'?'':`<div class="review-field" style="grid-column:1/-1"><label>Kalender-URL (Termine)</label><input id="calNewCalendarUrl" placeholder="${esc(urlHints[provider]?.cal||'')}"></div>`}
         <div class="review-field" style="grid-column:1/-1"><label>Aufgabenlisten-URL (To-Do)</label><input id="calNewTodoUrl" placeholder="${esc(urlHints[provider]?.todo||'')}"></div>`;
    // Multi-User: Admins wählen Büroweit vs. Persönlich; Nicht-Admins legen immer persönliche an.
    // Sichtbarkeit (öffentlich/privat) für alle wählbar; Vorbelegung passend zur Zugehörigkeit.
    const isAdmin=!!(window.__currentUser&&window.__currentUser.isAdmin);
    const scopeVisHTML=`${isAdmin?`<div class="review-field"><label>Zugehörigkeit</label><select id="calNewScope" onchange="var v=document.getElementById('calNewVisibility');if(v)v.value=this.value==='office'?'public':'private'">
           <option value="office">Büroweit (für alle, vom Admin)</option>
           <option value="personal">Persönlich (nur für mich)</option></select></div>`:''}
         <div class="review-field"><label>Sichtbarkeit</label><select id="calNewVisibility">
           <option value="public"${isAdmin?'':' '}>Öffentlich (büroweit sichtbar)</option>
           <option value="private"${isAdmin?'':' selected'}>Privat (nur ich)</option></select></div>`;
    document.getElementById('calConnNewForm').innerHTML=`<div class="card" style="margin:10px 0">
      <h4 style="margin-top:0">${esc(PROVIDER_LABELS[provider])} hinzufügen</h4>
      <p style="font-size:12px;color:var(--muted)">${help}</p>
      <div class="review-grid" style="grid-template-columns:repeat(2,1fr)">${fieldsHTML}${scopeVisHTML}</div>
      <div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.saveNewCalendarConnection('${provider}')">${isOauth?'Speichern und verbinden':'Speichern'}</button><button type="button" class="btn secondary" onclick="document.getElementById('calConnNewForm').innerHTML=''">Abbrechen</button></div>
    </div>`;
  };

  window.saveNewCalendarConnection=async function(provider){
    const isOauth=provider==='google'||provider==='microsoft';
    const payload={provider,displayName:document.getElementById('calNewDisplayName').value.trim()};
    const scopeEl=document.getElementById('calNewScope');if(scopeEl)payload.scope=scopeEl.value;
    const visEl=document.getElementById('calNewVisibility');if(visEl)payload.visibility=visEl.value;
    if(isOauth){
      payload.clientId=document.getElementById('calNewClientId').value.trim();
      payload.clientSecret=document.getElementById('calNewClientSecret').value;
    }else if(TASK_API_PROVIDERS.includes(provider)){
      /* Task-API-Anbieter (Vikunja/OpenProject): Basis-URL + API-Token genuegen. */
      payload.password=document.getElementById('calNewPassword').value;
      payload.calendarUrl=document.getElementById('calNewCalendarUrl').value.trim();
    }else{
      payload.username=document.getElementById('calNewUsername').value.trim();
      payload.password=document.getElementById('calNewPassword').value;
      const calUrlEl=document.getElementById('calNewCalendarUrl');
      payload.calendarUrl=calUrlEl?calUrlEl.value.trim():'';
      payload.todoUrl=document.getElementById('calNewTodoUrl').value.trim();
    }
    try{
      const res=await fetch('/api/admin/calendar-connections',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Anlegen fehlgeschlagen.');return}
      if(isOauth&&data.authUrl){window.location.href=data.authUrl;return}
      toast('Kalenderverbindung gespeichert.');
      document.getElementById('calConnNewForm').innerHTML='';
      await refreshCaldav();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.toggleCalendarConnection=async function(id,enabled){
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled})});
      if(!res.ok){toast('Änderung fehlgeschlagen.');return}
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  // Multi-User: Verbindung auf Privat (nur ich) oder Öffentlich (büroweit) stellen. Der Server zieht
  // die Sichtbarkeit auf die bereits synchronisierten Termine/Aufgaben nach.
  window.setCalendarVisibility=async function(id,visibility){
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({visibility})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Änderung fehlgeschlagen.');return}
      toast(visibility==='private'?'Verbindung auf Privat gestellt.':'Verbindung auf Öffentlich (büroweit) gestellt.');
      await refreshCaldav();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.deleteCalendarConnection=async function(id){
    if(!confirm('Diese Kalenderverbindung wirklich entfernen? Bereits gespiegelte Termine/Aufgaben bleiben lokal erhalten, werden aber nicht mehr abgeglichen.'))return;
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'DELETE',credentials:'same-origin'});
      if(!res.ok){toast('Entfernen fehlgeschlagen.');return}
      toast('Kalenderverbindung entfernt.');
      await refreshCaldav();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.testCalendarConnection=async function(id,which){
    toast('Verbindung wird geprüft …');
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/test`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({which})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Verbindung fehlgeschlagen.');return}
      toast(`Verbindung erfolgreich${data.displayName?` (${data.displayName})`:''}.`);
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.startCalendarOAuth=function(id){
    window.location.href=`/api/admin/calendar-connections/${encodeURIComponent(id)}/oauth/start`;
  };

  /* ===== Aufgaben-Sync-Ausbau (PLAN-AUFGABEN-SYNC): Fälle & Projekte, Fristen-Export,
     Statuszuordnung, Webhook, iCal-Abo, Sync-Protokoll, Feed-Tokens ===== */
  window.toggleDeadlineExport=async function(id,on){
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({deadlineExport:!!on})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Änderung fehlgeschlagen.');return}
      toast(on?'Fristen-Export eingeschaltet (Nur-Export, siehe Sync-Protokoll).':'Fristen-Export ausgeschaltet.');
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.openTaskMapping=async function(id){
    const holder=document.getElementById(`calConnPicker-${id}`);
    if(!holder)return;
    holder.innerHTML='<p style="font-size:12px;color:var(--muted)">Zuordnung wird geladen …</p>';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/case-projects`,{credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){holder.innerHTML=`<p style="font-size:12px;color:var(--bad)">${esc(data.error||'Konnte nicht geladen werden.')}</p>`;return}
      const conns=(window.__lastCalConnections||[]);
      const conn=conns.find(c=>c.id===id)||{};
      const projOpts=(sel)=>['<option value="">– kein Projekt –</option>'].concat((data.projects||[]).map(p=>`<option value="${escAttr(p.remoteId)}" ${String(sel)===String(p.remoteId)?'selected':''}>${esc(p.name||p.remoteId)}</option>`)).join('');
      const rows=(data.cases||[]).map(c=>`<tr><td style="padding:3px 8px 3px 0">${esc(c.caseLabel||c.caseId)}</td>
        <td><select onchange="window.__adminPanel.setCaseProject('${escAttr(id)}','${escAttr(c.caseId)}',this.value,this.options[this.selectedIndex].textContent)" style="min-width:180px">${projOpts(c.remoteProjectId)}</select></td></tr>`).join('');
      /* OpenProject: Statuszuordnung offen/erledigt (Workflows sind je Instanz anders). */
      let statusHTML='';
      if(conn.provider==='openproject'){
        statusHTML=`<div id="opStatusMap-${escAttr(id)}" style="margin-top:10px;font-size:12.5px;color:var(--muted)">Statusliste wird geladen …</div>`;
        fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/task-statuses`,{credentials:'same-origin'}).then(r=>r.json().then(d=>({ok:r.ok,d}))).then(({ok,d})=>{
          const el=document.getElementById(`opStatusMap-${id}`);
          if(!el)return;
          if(!ok){el.innerHTML=`<span style="color:var(--bad)">${esc(d.error||'Statusliste nicht ladbar.')}</span>`;return}
          const opts=(sel)=>['<option value="">– automatisch –</option>'].concat((d.statuses||[]).map(s=>`<option value="${escAttr(s.href)}" ${sel===s.href?'selected':''}>${esc(s.name)}${s.isClosed?' (geschlossen)':''}</option>`)).join('');
          el.innerHTML=`<div class="review-grid" style="grid-template-columns:repeat(2,1fr);margin-top:4px">
            <div class="review-field"><label>Status für „offen"</label><select id="opStatusOpen-${escAttr(id)}">${opts(d.taskStatusOpen)}</select></div>
            <div class="review-field"><label>Status für „erledigt"</label><select id="opStatusDone-${escAttr(id)}">${opts(d.taskStatusDone)}</select></div>
          </div><div class="button-row"><button type="button" class="btn light" onclick="window.__adminPanel.saveTaskStatusMap('${escAttr(id)}')">Statuszuordnung speichern</button></div>`;
        }).catch(()=>{});
      }
      /* iCal-Abo nur bei OpenProject (nur lesend); Webhook nur bei Vikunja (API). */
      const icalHTML=conn.provider==='openproject'
        ?`<div class="review-field" style="margin-top:8px"><label>iCal-Kalenderabo (nur lesend, optional)</label>
           <input id="opIcal-${escAttr(id)}" value="${escAttr(conn.icalUrl||'')}" placeholder="https://openproject.beispiel.de/projects/…/calendars/….ics?…">
           <div class="button-row" style="margin-top:6px"><button type="button" class="btn light" onclick="window.__adminPanel.saveIcalUrl('${escAttr(id)}')">Abo speichern</button></div></div>`
        :'';
      const hookHTML=conn.provider==='vikunja-api'
        ?`<div style="margin-top:8px;font-size:12.5px"><strong>Webhook-Sofort-Sync:</strong> ${conn.hasWebhookSecret?'eingerichtet – bei Bedarf neu erzeugen.':'noch nicht eingerichtet.'}
           <div class="button-row" style="margin-top:6px"><button type="button" class="btn light" onclick="window.__adminPanel.makeWebhookSecret('${escAttr(id)}')">${conn.hasWebhookSecret?'Secret neu erzeugen':'Webhook einrichten'}</button></div>
           <div id="hookInfo-${escAttr(id)}"></div></div>`
        :'';
      holder.innerHTML=`<div class="card" style="margin-top:8px">
        <h4 style="margin-top:0">Fälle &amp; Projekte</h4>
        <p style="font-size:12px;color:var(--muted);margin-top:-4px">Projekt je Fall (beschlossen 02.08.2026): Aufgaben eines Falls laufen in sein Projekt; Aufgaben aus dem Projekt bekommen den Fall angeheftet. „Fehlende Projekte anlegen" erzeugt für jeden Fall ohne Zuordnung ein Projekt im Zielsystem und hakt es als Aufgabenliste an.</p>
        <div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.autoCreateCaseProjects('${escAttr(id)}')">Fehlende Projekte anlegen</button>
        <button type="button" class="btn secondary" onclick="document.getElementById('calConnPicker-${escAttr(id)}').innerHTML=''">Schließen</button></div>
        <div style="overflow:auto;max-height:260px"><table style="font-size:13px"><thead><tr><th style="text-align:left;padding-right:8px">Fall</th><th style="text-align:left">Projekt</th></tr></thead><tbody>${rows||'<tr><td colspan="2" style="color:var(--muted);padding:6px">Keine Fälle vorhanden.</td></tr>'}</tbody></table></div>
        ${statusHTML}${icalHTML}${hookHTML}
      </div>`;
    }catch(_e){holder.innerHTML='<p style="font-size:12px;color:var(--bad)">Server nicht erreichbar.</p>';}
  };

  window.setCaseProject=async function(id,caseId,remoteProjectId,remoteProjectName){
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/case-projects`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({caseId,remoteProjectId,remoteProjectName:String(remoteProjectName||'').trim()})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Zuordnung fehlgeschlagen.');return}
      toast(remoteProjectId?'Fall dem Projekt zugeordnet.':'Zuordnung gelöst.');
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.autoCreateCaseProjects=async function(id){
    toast('Projekte werden angelegt …');
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/case-projects/auto`,{method:'POST',credentials:'same-origin'});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Anlegen fehlgeschlagen.');return}
      const n=(d.created||[]).length;
      toast(`${n} Projekt${n===1?'':'e'} angelegt${(d.errors||[]).length?` – ${d.errors.length} Fehler (Details im Sync-Protokoll/Serverlog).`:'.'}`);
      window.openTaskMapping(id);
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.saveTaskStatusMap=async function(id){
    const open=(document.getElementById(`opStatusOpen-${id}`)||{}).value||'';
    const done=(document.getElementById(`opStatusDone-${id}`)||{}).value||'';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({taskStatusOpen:open,taskStatusDone:done})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Speichern fehlgeschlagen.');return}
      toast('Statuszuordnung gespeichert.');
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.saveIcalUrl=async function(id){
    const url=(document.getElementById(`opIcal-${id}`)||{}).value||'';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({icalUrl:url.trim()})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Speichern fehlgeschlagen.');return}
      toast(url.trim()?'iCal-Abo gespeichert – Termine erscheinen nach dem nächsten Abgleich (nur lesend).':'iCal-Abo entfernt.');
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.makeWebhookSecret=async function(id){
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/webhook-secret`,{method:'POST',credentials:'same-origin'});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Erzeugen fehlgeschlagen.');return}
      const el=document.getElementById(`hookInfo-${id}`);
      if(el)el.innerHTML=`<div style="margin-top:6px;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--soft,#f5f7fa)">
        In Vikunja beim Projekt unter <strong>Webhooks</strong> eintragen (Ereignisse task.created/updated/deleted):<br>
        Ziel-URL: <code style="user-select:all">${esc(d.hookUrl)}</code><br>
        Secret: <code style="user-select:all">${esc(d.secret)}</code><br>
        <span style="color:var(--muted)">Das Secret erscheint nur dieses eine Mal – Vikunja signiert damit (HMAC); ersatzweise funktioniert auch <code>?s=&lt;Secret&gt;</code> an der Ziel-URL.</span></div>`;
      toast('Webhook-Zugang erzeugt.');
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.loadSyncJournal=async function(){
    const el=document.getElementById('syncJournalList');
    if(!el)return;
    el.innerHTML='<p style="color:var(--muted)">Wird geladen …</p>';
    try{
      const res=await fetch('/api/admin/sync-journal?limit=100',{credentials:'same-origin'});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){el.innerHTML=`<p style="color:var(--bad)">${esc(d.error||'Konnte nicht geladen werden.')}</p>`;return}
      const A={verworfen:'#a13a34',wiederhergestellt:'#8a5b12',exportiert:'#1f6b3a',erledigt:'#1f6b3a','wieder-geöffnet':'#8a5b12','projekt-angelegt':'#1c4f74',fehler:'#a13a34'};
      el.innerHTML=(d.entries||[]).map(e=>`<div style="padding:5px 2px;border-bottom:1px solid var(--line)">
        <span style="color:var(--muted)">${esc(window.__formatOfficeTime(e.ts))}</span>
        <strong style="color:${A[e.action]||'inherit'}"> ${esc(e.action)}</strong>
        ${e.local_type?` <span style="color:var(--muted)">(${esc(e.local_type)})</span>`:''}<br>${esc(e.detail||'')}</div>`).join('')||'<p style="color:var(--muted)">Noch keine Einträge.</p>';
    }catch(_e){el.innerHTML='<p style="color:var(--bad)">Server nicht erreichbar.</p>';}
  };

  window.__loadFeedTokens=async function(){
    const el=document.getElementById('feedTokenList');
    if(!el)return;
    try{
      const res=await fetch('/api/admin/feed-tokens',{credentials:'same-origin'});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){el.innerHTML=`<p style="color:var(--bad)">${esc(d.error||'Nur für Administratoren.')}</p>`;return}
      el.innerHTML=(d.tokens||[]).map(t=>`<div style="display:flex;gap:8px;align-items:center;padding:4px 0;border-bottom:1px solid var(--line)">
        <span style="flex:1">${esc(t.label||'(ohne Bezeichnung)')} <span style="color:var(--muted)">· angelegt ${esc(String(t.createdAt||'').slice(0,10))}${t.lastUsedAt?` · zuletzt genutzt ${esc(String(t.lastUsedAt).slice(0,16).replace('T',' '))}`:''}</span></span>
        ${t.revoked?'<span style="color:var(--muted)">widerrufen</span>':`<button type="button" class="btn danger" style="padding:2px 10px" onclick="window.__adminPanel.revokeFeedToken('${escAttr(t.id)}')">Widerrufen</button>`}
      </div>`).join('')||'<p style="color:var(--muted)">Noch keine Feed-Zugänge.</p>';
    }catch(_e){el.innerHTML='<p style="color:var(--bad)">Server nicht erreichbar.</p>';}
  };

  window.createFeedToken=async function(){
    const label=prompt('Bezeichnung des Feed-Zugangs (z. B. „Super Productivity Laptop"):','Super Productivity');
    if(label==null)return;
    try{
      const res=await fetch('/api/admin/feed-tokens',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({label})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok){toast(d.error||'Anlegen fehlgeschlagen.');return}
      const el=document.getElementById('feedTokenList');
      if(el)el.insertAdjacentHTML('afterbegin',`<div style="margin:6px 0;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--soft,#f5f7fa)">
        Feed-URL für „${esc(d.label||'Feed')}" – <strong>erscheint nur dieses eine Mal</strong>:<br>
        <code style="user-select:all;word-break:break-all">${esc(d.feedUrl)}</code><br>
        <span style="color:var(--muted)">In Super Productivity als CalDAV-Quelle eintragen (Benutzername beliebig, Passwort = der Token aus der URL). Der Feed nimmt nur die Erledigt-Rückmeldung an.</span></div>`);
      window.__loadFeedTokens();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.revokeFeedToken=async function(id){
    if(!confirm('Diesen Feed-Zugang widerrufen? Clients mit dieser URL verlieren sofort den Zugriff.'))return;
    try{
      const res=await fetch(`/api/admin/feed-tokens/${encodeURIComponent(id)}/revoke`,{method:'POST',credentials:'same-origin'});
      if(!res.ok){toast('Widerrufen fehlgeschlagen.');return}
      toast('Feed-Zugang widerrufen.');
      window.__loadFeedTokens();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  window.pickCalendars=async function(id){
    const holder=document.getElementById(`calConnPicker-${id}`);
    if(!holder)return;
    holder.innerHTML='<p style="font-size:12px;color:var(--muted)">Kalender werden geladen …</p>';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/available-calendars`,{credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){holder.innerHTML=`<p style="font-size:12px;color:var(--bad)">${esc(data.error||'Konnte nicht geladen werden.')}</p>`;return}
      // Mehrfach-Auswahl per Häkchen (Nutzerwunsch): jede entdeckte Liste mit Farbpunkt + Checkbox.
      const rowHTML=(c)=>`<label style="display:flex;align-items:center;gap:8px;padding:5px 2px;cursor:pointer;font-size:13px">
          <input type="checkbox" data-calpick="${escAttr(id)}" value="${escAttr(c.id)}" ${c.selected?'checked':''} style="width:auto;margin:0">
          <input type="color" data-calcolor="${escAttr(c.id)}" value="${esc(/^#[0-9a-fA-F]{6}$/.test(c.color||'')?c.color:'#8895a1')}" title="Farbe ändern" style="width:24px;height:20px;padding:0;border:1px solid var(--line);border-radius:4px;flex:0 0 auto;cursor:pointer;background:none">
          <span>${esc(c.name||'(ohne Name)')}</span>
        </label>`;
      const listHTML=(items,empty)=>items&&items.length?items.map(rowHTML).join(''):`<p style="font-size:12px;color:var(--muted);margin:4px 0">${empty}</p>`;
      holder.innerHTML=`<div class="review-grid" style="grid-template-columns:repeat(2,1fr);margin-top:8px">
        <div class="review-field"><label>Kalender (Termine) – Mehrfachauswahl</label><div style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:7px;padding:4px 8px">${listHTML(data.calendars,'Keine Kalender gefunden.')}</div></div>
        <div class="review-field"><label>Aufgabenlisten – Mehrfachauswahl</label><div style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:7px;padding:4px 8px">${listHTML(data.taskLists,'Keine Aufgabenlisten gefunden.')}</div></div>
      </div><div class="button-row"><button type="button" class="btn" onclick="window.__adminPanel.saveCalendarSelection('${id}')">Übernehmen</button></div>`;
    }catch(_e){holder.innerHTML='<p style="font-size:12px;color:var(--bad)">Server nicht erreichbar.</p>'}
  };

  window.saveCalendarSelection=async function(id){
    const esc2=(window.CSS&&CSS.escape)?CSS.escape(id):id;
    const selectedIds=Array.from(document.querySelectorAll(`input[data-calpick="${esc2}"]:checked`)).map(cb=>cb.value);
    const colors={};
    document.querySelectorAll(`input[data-calcolor]`).forEach(inp=>{const cid=inp.getAttribute('data-calcolor');if(cid)colors[cid]=inp.value;});
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/calendars`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({selectedIds,colors})});
      if(!res.ok){toast('Speichern fehlgeschlagen.');return}
      toast(`Kalenderauswahl gespeichert (${selectedIds.length} aktiv).`);
      await refreshCaldav();
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  // ===== Online-Kontakte-Sync je Verbindung (Nutzerwunsch) =====
  window.pickAddressbooks=async function(id,currentMode){
    const holder=document.getElementById(`calConnPicker-${id}`);
    if(!holder)return;
    holder.innerHTML='<p style="font-size:12px;color:var(--muted)">Adressbücher werden geladen …</p>';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/available-addressbooks`,{credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){holder.innerHTML=`<p style="font-size:12px;color:var(--bad)">${esc(data.error||'Konnte nicht geladen werden.')}</p>`;return}
      const mode=currentMode||'manual';
      const rowHTML=(b)=>`<label style="display:flex;align-items:center;gap:8px;padding:5px 2px;cursor:pointer;font-size:13px"><input type="checkbox" data-abpick="${escAttr(id)}" value="${escAttr(b.id)}" ${b.selected?'checked':''} style="width:auto;margin:0"><span>${esc(b.name||'(ohne Name)')}</span></label>`;
      const list=(data.addressbooks||[]);
      // Quell-/Ziel-Wahl für die Knöpfe „Kontakte importieren/exportieren" (Nutzerwunsch). ACHTUNG:
      // remoteId '' ist ein GÜLTIGER Wert (Microsofts Standardordner) – als option value unkritisch.
      const bookOpts=list.map(b=>`<option value="${escAttr(b.remoteId)}">${esc(b.name||'(ohne Name)')}</option>`).join('');
      holder.innerHTML=`<div class="review-field" style="margin-top:8px"><label>Adressbücher – Mehrfachauswahl (für „Jetzt synchronisieren" und den Intervall-Abgleich)</label><div style="max-height:200px;overflow:auto;border:1px solid var(--line);border-radius:7px;padding:4px 8px">${list.length?list.map(rowHTML).join(''):'<p style="font-size:12px;color:var(--muted);margin:4px 0">Keine Adressbücher gefunden.</p>'}</div></div>
        <div class="review-field contact-mode-field"><label>Kontakt-Synchronisation</label><select id="abMode-${escAttr(id)}"><option value="off"${mode==='off'?' selected':''}>Aus</option><option value="manual"${mode==='manual'?' selected':''}>Manuell (nur auf Knopfdruck)</option><option value="auto"${mode==='auto'?' selected':''}>Automatisch (im Intervall)</option></select></div>
        <div class="button-row contact-io-actions"><button type="button" class="btn" onclick="window.__adminPanel.saveAddressbookSelection('${id}')">Übernehmen</button><button type="button" class="btn light" onclick="window.__adminPanel.syncNowContacts('${id}')">Jetzt synchronisieren</button></div>
        ${list.length?`<div class="contact-io-grid" style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
          <div class="review-field" style="margin:0"><label>Kontakteliste, AUS der importiert wird</label><select id="abImportSrc-${escAttr(id)}">${bookOpts}</select></div>
          <button type="button" class="btn" onclick="window.__adminPanel.importContactsFrom('${id}')">Kontakte importieren (aus Online-Konto)</button>
          <div class="review-field" style="margin:0"><label>Kontakteliste, IN die exportiert wird</label><select id="abExportDst-${escAttr(id)}">${bookOpts}</select></div>
          <button type="button" class="btn" onclick="window.__adminPanel.exportContactsTo('${id}')">Kontakte exportieren (in Online-Konto)</button>
          <p style="grid-column:1/-1;font-size:11.5px;color:var(--muted);margin:0">Import holt die gewählte Liste in die Import-Ablage (von dort gezielt nach Büro/Fall übernehmen). Export schreibt das BÜRO-Adressbuch in die gewählte Liste; bereits mit diesem Konto verknüpfte Kontakte werden übersprungen.</p>
        </div>`:''}`;
    }catch(_e){holder.innerHTML='<p style="font-size:12px;color:var(--bad)">Server nicht erreichbar.</p>'}
  };
  window.saveAddressbookSelection=async function(id){
    const esc2=(window.CSS&&CSS.escape)?CSS.escape(id):id;
    const selectedIds=Array.from(document.querySelectorAll(`input[data-abpick="${esc2}"]:checked`)).map(cb=>cb.value);
    const mode=(document.getElementById(`abMode-${id}`)||{}).value||'manual';
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/addressbooks`,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({selectedIds,contactsSyncMode:mode})});
      if(!res.ok){toast('Speichern fehlgeschlagen.');return}
      toast(`Kontakt-Einstellungen gespeichert (${selectedIds.length} Adressbuch/-bücher, Modus: ${mode}).`);
      await refreshCaldav();
    }catch(_e){toast('Server nicht erreichbar.');}
  };
  window.syncNowContacts=async function(id){
    toast('Kontakte werden synchronisiert …');
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/sync-contacts`,{method:'POST',credentials:'same-origin'});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Synchronisation fehlgeschlagen.');return}
      toast(`Synchronisiert: ${data.added||0} neue(r) Kontakt(e) in der Import-Ablage.`);
      if(window.__openContactImports)window.__openContactImports();
    }catch(_e){toast('Server nicht erreichbar.');}
  };
  /* „Kontakte importieren (aus Online-Konto)" mit Quell-Auswahl (Nutzerwunsch): wie syncNowContacts,
     aber NUR die im Dropdown gewählte Liste – addressbookRef wird IMMER mitgesendet, auch als ''
     (Microsofts Standardordner; die Route unterscheidet „nicht angegeben" von ''). */
  window.importContactsFrom=async function(id){
    const sel=document.getElementById(`abImportSrc-${id}`);
    if(!sel){toast('Bitte zuerst die Adressbücher laden.');return}
    toast('Kontakte werden importiert …');
    try{
      const res=await fetch(`/api/admin/calendar-connections/${encodeURIComponent(id)}/sync-contacts`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({addressbookRef:sel.value})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Import fehlgeschlagen.');return}
      const fehler=(data.errors||[]).length?` Fehler: ${data.errors.join('; ')}`:'';
      toast(`Import aus „${sel.options[sel.selectedIndex]?.text||'Liste'}": ${data.added||0} neue(r) Kontakt(e) in der Import-Ablage.${fehler}`);
      if(window.__openContactImports)window.__openContactImports();
    }catch(_e){toast('Server nicht erreichbar.');}
  };
  /* „Kontakte exportieren (in Online-Konto)": schreibt das BÜRO-Adressbuch in die gewählte Ziel-Liste.
     Ohne contactIds exportiert die Route alle Büro-Kontakte; bereits mit diesem Konto verknüpfte
     (importierte oder früher exportierte) überspringt sie – kein Dubletten-Aufbau bei jedem Klick. */
  window.exportContactsTo=async function(id){
    const sel=document.getElementById(`abExportDst-${id}`);
    if(!sel){toast('Bitte zuerst die Adressbücher laden.');return}
    const zielName=sel.options[sel.selectedIndex]?.text||'Liste';
    if(!confirm(`Alle Büro-Kontakte in die Online-Liste „${zielName}" exportieren?\nBereits verknüpfte Kontakte werden übersprungen.`))return;
    toast('Kontakte werden exportiert …');
    try{
      const res=await fetch('/api/office-contacts/export',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({connectionId:id,addressbookRef:sel.value})});
      const data=await res.json().catch(()=>({}));
      if(!res.ok){toast(data.error||'Export fehlgeschlagen.');return}
      const fehler=(data.errors||[]).length?` Fehler (${data.errors.length}): ${data.errors.slice(0,3).join('; ')}`:'';
      toast(`Export nach „${zielName}": ${data.exported||0} exportiert, ${data.skipped||0} bereits verknüpft übersprungen.${fehler}`);
    }catch(_e){toast('Server nicht erreichbar.');}
  };

  /* ===== Fallverwaltung ===== */
  function filteredCases(){
    const q=casesQuery.trim().toLowerCase();
    if(!q)return casesCache;
    return casesCache.filter(c=>(c.label||'').toLowerCase().includes(q)||(c.fileNumber||'').toLowerCase().includes(q));
  }

  function casesTableBodyHTML(){
    const list=filteredCases();
    if(!list.length)return '<tr><td colspan="5" style="padding:6px 8px">Keine Fälle gefunden.</td></tr>';
    return list.map(c=>`<tr style="border-bottom:1px solid var(--line)">
      <td style="padding:6px 8px"><input type="checkbox" data-case-checkbox value="${escAttr(c.id)}" ${casesSelected.has(c.id)?'checked':''} onchange="window.__adminPanel.toggleCaseSelect('${escAttr(c.id)}',this.checked)"></td>
      <td style="padding:6px 8px">${esc(c.label||'(ohne Name)')}</td>
      <td style="padding:6px 8px">${esc(c.fileNumber||'')}</td>
      <td style="padding:6px 8px">${c.stammdatenUpdatedByName?esc(c.stammdatenUpdatedByName)+' · ':''}${esc(c.stammdatenUpdatedAt||'')}</td>
      <td style="padding:6px 8px;white-space:nowrap">
        <button type="button" class="btn light" onclick="window.__onlineCaseSync.open('${escAttr(c.id)}','${escAttr(c.label||'')}').then(()=>window.__adminPanel.close())">Öffnen</button>
        <button type="button" class="btn light" onclick="window.__onlineCaseSync.rename('${escAttr(c.id)}','${escAttr(c.label||'')}','${escAttr(c.fileNumber||'')}')">Umbenennen</button>
        ${c.archived
          ?`<button type="button" class="btn light" onclick="window.__onlineCaseSync.unarchive('${escAttr(c.id)}','${escAttr(c.label||'')}').then(()=>window.__adminPanel.switchTab('cases'))">Zurückholen</button>`
          :`<button type="button" class="btn light" onclick="window.__onlineCaseSync.archive('${escAttr(c.id)}','${escAttr(c.label||'')}').then(()=>window.__adminPanel.switchTab('cases'))">Archivieren</button>`}
        <button type="button" class="btn danger" onclick="window.__onlineCaseSync.remove('${escAttr(c.id)}','${escAttr(c.label||'')}').then(()=>window.__adminPanel.switchTab('cases'))">Löschen</button>
      </td>
    </tr>`).join('');
  }

  function refreshCasesTableBody(){
    const tbody=document.getElementById('casesTableBody');
    if(tbody)tbody.innerHTML=casesTableBodyHTML();
    updateBulkDeleteButton();
  }

  function updateBulkDeleteButton(){
    const btn=document.getElementById('bulkDeleteCasesBtn'),countEl=document.getElementById('bulkDeleteCount');
    if(countEl)countEl.textContent=casesSelected.size;
    if(btn)btn.disabled=casesSelected.size===0;
    const selectAllCb=document.getElementById('caseSelectAllCheckbox');
    if(selectAllCb){
      const list=filteredCases();
      selectAllCb.checked=list.length>0&&list.every(c=>casesSelected.has(c.id));
      selectAllCb.indeterminate=!selectAllCb.checked&&list.some(c=>casesSelected.has(c.id));
    }
  }

  function toggleCaseSelect(id,checked){
    if(checked)casesSelected.add(id);else casesSelected.delete(id);
    updateBulkDeleteButton();
  }
  function toggleAllCases(checked){
    if(checked)filteredCases().forEach(c=>casesSelected.add(c.id));
    else filteredCases().forEach(c=>casesSelected.delete(c.id));
    refreshCasesTableBody();
  }
  function selectAllCases(){toggleAllCases(true)}
  function selectNoneCases(){casesSelected.clear();refreshCasesTableBody()}

  function filterCasesInput(value){
    casesQuery=value;
    refreshCasesTableBody();
  }

  async function bulkDeleteCases(){
    const ids=[...casesSelected];
    if(!ids.length)return;
    const labels=casesCache.filter(c=>ids.includes(c.id)).map(c=>c.label||'(ohne Name)');
    if(!confirm(`${ids.length} Fälle wirklich unwiderruflich löschen?\n\n${labels.join('\n')}`))return;
    let failed=0;
    for(const id of ids){
      try{
        const res=await fetch(`/api/cases/${id}`,{method:'DELETE',credentials:'same-origin'});
        if(!res.ok)failed++;
        else if(window.__activeServerCaseId===id&&window.__onlineCaseSync?.close)window.__onlineCaseSync.close();
      }catch(_e){failed++}
    }
    casesSelected.clear();
    toast(failed?`${ids.length-failed} von ${ids.length} Fällen gelöscht, ${failed} fehlgeschlagen.`:`${ids.length} Fälle gelöscht.`);
    await switchTab('cases');
  }

  async function renderCasesTab(body){
    casesCache=await window.__onlineCaseSync.list();
    casesSelected=new Set([...casesSelected].filter(id=>casesCache.some(c=>c.id===id)));
    body.innerHTML=`
      <div class="status-line" style="margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <span>Import/Export, Sicherung und die Bestandsanzeige je Fall (Stammdaten/Adressbuch/Sicherung) bündelt das erweiterte Menü <strong>Datenadministration</strong>.</span>
        <button type="button" class="btn light" style="flex:0 0 auto" onclick="window.__adminPanel.switchTab('dataadmin')">Zur Datenadministration →</button>
      </div>
      <div class="button-row" style="margin-bottom:10px">
        <button type="button" class="btn" onclick="window.__onlineCaseSync.create()">Neuen Fall anlegen</button>
        <details class="folder-zip-menu">
          <summary class="btn light">Fall migrieren</summary>
          <div class="folder-zip-menu-body">
            <button type="button" onclick="event.preventDefault();this.closest('details').removeAttribute('open');window.__onlineCaseSync.migrateFromZip()">ZIP-Datei auswählen</button>
            <button type="button" onclick="event.preventDefault();this.closest('details').removeAttribute('open');window.__onlineCaseSync.migrateFromFiles()">Einzelne Dateien auswählen</button>
          </div>
        </details>
      </div>
      <div class="review-field" style="max-width:320px;margin-bottom:10px">
        <label style="margin-bottom:6px">Suche</label>
        <input type="search" placeholder="Name oder Aktenzeichen …" value="${escAttr(casesQuery)}" oninput="window.__adminPanel.filterCasesInput(this.value)">
      </div>
      <div class="button-row" style="margin-bottom:8px">
        <button type="button" class="btn light" onclick="window.__adminPanel.selectAllCases()">Alle auswählen</button>
        <button type="button" class="btn light" onclick="window.__adminPanel.selectNoneCases()">Alle abwählen</button>
        <button type="button" class="btn danger" id="bulkDeleteCasesBtn" disabled onclick="window.__adminPanel.bulkDeleteCases()">Ausgewählte löschen (<span id="bulkDeleteCount">0</span>)</button>
      </div>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">
        <thead><tr style="text-align:left;border-bottom:1px solid var(--line)">
          <th style="padding:6px 8px"><input type="checkbox" id="caseSelectAllCheckbox" onchange="window.__adminPanel.toggleAllCases(this.checked)"></th>
          <th style="padding:6px 8px">Name</th><th style="padding:6px 8px">Aktenzeichen</th><th style="padding:6px 8px">Zuletzt bearbeitet</th><th style="padding:6px 8px"></th>
        </tr></thead>
        <tbody id="casesTableBody">${casesTableBodyHTML()}</tbody>
      </table></div>`;
    updateBulkDeleteButton();
  }

  function closeAdminPanel(){
    if(typeof closeModal==='function')closeModal();
    else document.getElementById('modal')?.classList.add('hidden');
  }

  // Nutzerwunsch: nicht-admin Nutzer mit can_manage_mail_settings sollen die Mail-Einstellungen
  // erreichen koennen, OHNE Zugriff auf die uebrigen, admin-only Admin-Panel-Tabs (Nutzer, Fälle,
  // Audit-Log, ...) zu bekommen. Statt der vollen adminShellHTML()-Tab-Leiste rendert dieser
  // eigenstaendige Einstieg NUR renderMailTab() direkt in denselben #modal/#modalBody-Dialog -
  // dieselbe Funktion, die auch der Admin-Tab nutzt, nur ohne den Tab-Rahmen drumherum.
  async function openMailSettingsOnly(){
    /* Online abgeloest: aufgegangen im Bereich „Mail-Einstellungen". Das Menue bettet den
       Reiter ueber renderTabInto ein und laeuft NICHT durch diese Funktion. */
    if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('mail');
    mailOnlyMode=true;
    document.getElementById('modalTitle').textContent='Mail-Einstellungen';
    document.getElementById('modalBody').innerHTML='<p>Lade …</p>';
    document.getElementById('modal').classList.remove('hidden');
    await renderMailTab(document.getElementById('modalBody'));
  }
  // Nutzerwunsch (Multi-User-Kalender): Nicht-Admins mit manageCalendarConnections verwalten IHRE
  // eigenen Kalenderverbindungen im schlanken Einzeldialog (analog openMailSettingsOnly). Der Server
  // liefert ihnen nur die büroweiten (lesend) + eigenen Verbindungen; verwaltbar sind nur die eigenen.
  let caldavOnlyMode=false;
  async function openCalendarConnectionsOnly(){
    /* Online abgeloest: aufgegangen im Bereich „Kalender, Aufgaben & Kontakte". */
    if(!window.__adSnapshotId&&window.openEinstellungenApp){if(!window.__demoModus)return window.openEinstellungenApp('kalender');}
    caldavOnlyMode=true;
    document.getElementById('modalTitle').textContent='Kalender, Aufgaben & Kontakte';
    document.getElementById('modalBody').innerHTML='<p>Lade …</p>';
    document.getElementById('modal').classList.remove('hidden');
    await renderCaldavTab(document.getElementById('modalBody'));
  }
  // Refresh nach einer Kalender-Mutation: im Einzeldialog nur das Kalender-Modul neu rendern,
  // im vollen Admin-Panel den Tab wechseln (baut die Admin-Shell drumherum).
  async function refreshCaldav(){
    if(einbettungAktiv()&&einbettung.tab==='caldav'){await renderTabInto('caldav',einbettung.host,{nurOnline:true});}
    else if(caldavOnlyMode){await renderCaldavTab(document.getElementById('modalBody'));}
    else{await switchTab('caldav');}
    if(window.__updateCalConnIndicator)window.__updateCalConnIndicator(); // Seitenleisten-Indikator nachziehen
  }

  // Erweiterung (Nutzerwunsch): Admin hinterlegt pro Browser das installierbare Paket (Firefox .xpi,
  // Chrome/Edge .zip des entpackten Ordners). Nutzer installieren es über „Erweiterungs-Zugänge".
  async function renderExtensionTab(body,optE){
    const nurPakete=!!(optE&&optE.nurPakete);
    body.innerHTML='<p>Lade …</p>';
    let A={}, extTokenList=[];
    try{const r=await fetch('/api/ext-artifacts',{credentials:'same-origin'});A=((await r.json())||{}).artifacts||{};}catch(_e){}
    // Alle Erweiterungs-Zugänge (Tokens) des Büros - Admins können hier fremde widerrufen (Nutzerwunsch).
    if(!nurPakete){try{const r=await fetch('/api/ext-tokens?all=1',{credentials:'same-origin'});const d=await r.json().catch(()=>({}));if(r.ok)extTokenList=d.tokens||[];}catch(_e){}}
    const kb=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB';
    const fmtTs2=ts=>{if(!ts)return'–';const d=new Date(String(ts).includes('T')?ts:String(ts).replace(' ','T')+'Z');return isNaN(d)?ts:d.toLocaleString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});};
    const card=(id,name,hint,accept)=>{const a=A[id];return `<div style="border:1px solid var(--line);border-radius:10px;padding:14px;margin:0 0 12px">
      <div style="font-weight:700;color:var(--blue);margin-bottom:2px">${esc(name)}</div>
      <div style="color:var(--muted);font-size:12.5px;margin-bottom:9px">${esc(hint)}</div>
      <div style="margin-bottom:9px">${a?`<span style="color:#2e7d32">✓ Hinterlegt:</span> <strong>${esc(a.filename)}</strong> · ${kb(a.size)}${a.version?' · v'+esc(a.version):''}${a.uploadedAt?' · '+esc(new Date(a.uploadedAt).toLocaleString('de-DE')):''}`:'<span style="color:#b26a00">Noch nichts hinterlegt.</span>'}</div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input type="file" id="extFile_${id}" accept="${accept}" style="flex:1 1 220px">
        <input type="text" id="extVer_${id}" placeholder="Version (optional)" style="width:140px;padding:7px 9px;border:1px solid #aebcc7;border-radius:7px">
        <button type="button" class="btn" onclick="window.__adminPanel.extUpload('${id}')">Hochladen</button>
        ${a?`<button type="button" class="btn danger" onclick="window.__adminPanel.extDelete('${id}')">Entfernen</button>`:''}
      </div>
    </div>`;};
    body.innerHTML=`<div class="ext-admin-view">
      <div class="status-line" style="margin:0 0 12px">Hier hinterlegst du pro Browser das installierbare Erweiterungspaket. Nutzer installieren es dann über <strong>Einstellungen → Browser-Erweiterung</strong> (der Button erkennt den Browser automatisch und prüft die Verfügbarkeit).</div>
      ${card('firefox','Firefox','Signierte .xpi-Datei (AMO-signiert) – ermöglicht die 1-Klick-Installation direkt aus dem Browser.','.xpi')}
      ${card('chrome','Chrome','.zip des entpackten Erweiterungsordners – Chrome erlaubt keine Web-Installation, Nutzer laden es via „Entpackt laden" (Entwicklermodus).','.zip,.crx')}
      ${card('edge','Edge','.zip des entpackten Erweiterungsordners – wie Chrome („Entpackt laden").','.zip,.crx')}
      ${nurPakete?'':`<div style="margin:22px 0 8px;padding-top:16px;border-top:1px solid var(--line)">
        <div style="font-weight:700;color:var(--blue);font-size:15px">Erweiterungs-Zugänge aller Nutzer${extTokenList.length?` · ${extTokenList.filter(t=>!t.revoked).length} aktiv`:''}</div>
        <div style="color:var(--muted);font-size:12.5px;margin:2px 0 10px">Jeder Zugangs-Token verbindet die Browser-Erweiterung eines Nutzers mit dem Büro. Hier kannst du – auch fremde – Zugänge widerrufen; die verbundene Erweiterung verliert sofort den Zugriff.</div>
        ${extTokenList.length?extTokenList.map(t=>`<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:9px 12px;margin:0 0 7px;${t.revoked?'opacity:.55':''}">
          <div style="min-width:0"><div style="font-weight:600">${esc(t.label)||'Ohne Bezeichnung'}</div>
          <div style="color:var(--muted);font-size:12px">${esc(t.displayName||t.username||'?')} · erstellt ${fmtTs2(t.createdAt)} · zuletzt benutzt ${fmtTs2(t.lastUsedAt)}</div></div>
          <div style="flex:0 0 auto">${t.revoked?'<span style="color:#9aa7b0;font-size:12px;font-weight:600">Widerrufen</span>':`<button type="button" class="btn danger" style="padding:5px 11px" onclick="window.__adminPanel.extRevokeToken('${t.id}')">Widerrufen</button>`}</div>
        </div>`).join(''):'<div style="color:var(--muted)">Noch keine Zugänge angelegt. Nutzer erstellen sie über „Einstellungen → Browser-Erweiterung".</div>'}
      </div>`}
    </div>`;
  }
  async function extRevokeToken(id){
    if(!confirm('Diesen Erweiterungs-Zugang wirklich widerrufen? Die verbundene Erweiterung verliert sofort den Zugriff.'))return;
    try{const r=await fetch('/api/ext-tokens/'+encodeURIComponent(id),{method:'DELETE',credentials:'same-origin'});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Widerruf fehlgeschlagen.')}toast('Zugang widerrufen.');renderActiveTab();}catch(e){toast('Fehler: '+(e.message||e))}
  }
  async function extUpload(browser){
    const fi=document.getElementById('extFile_'+browser),file=fi&&fi.files&&fi.files[0];
    if(!file){toast('Bitte zuerst eine Datei auswählen.');return}
    if(file.size>60*1024*1024){toast('Datei zu groß (max. 60 MB).');return}
    const ver=(document.getElementById('extVer_'+browser)||{}).value||'';
    try{
      const b64=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).replace(/^data:[^,]*,/,''));r.onerror=()=>rej(new Error('Datei konnte nicht gelesen werden.'));r.readAsDataURL(file);});
      const r=await fetch('/api/ext-artifacts/'+browser,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({filename:file.name,dataBase64:b64,version:ver})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d.error||'Upload fehlgeschlagen.');
      toast('Erweiterung hinterlegt.');renderActiveTab();
    }catch(e){toast('Fehler: '+(e.message||e))}
  }
  async function extDelete(browser){
    if(!confirm('Hinterlegte Erweiterung für diesen Browser wirklich entfernen?'))return;
    try{const r=await fetch('/api/ext-artifacts/'+browser,{method:'DELETE',credentials:'same-origin'});if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Fehlgeschlagen.')}toast('Entfernt.');renderActiveTab();}catch(e){toast('Fehler: '+(e.message||e))}
  }
  window.__adminPanel={
    ldMenueZeigen,
    settingsModeReset,
    open:openAdminPanel,close:closeAdminPanel,switchTab,openMailSettingsOnly,
    renderTabInto:(tab,host,zusatz)=>renderTabInto(tab,host,Object.assign({nurOnline:true},zusatz||{})),
    downloadAppHtml,
    extUpload,extDelete,extRevokeToken,
    showUserForm,newUserFromEmployee,deleteUser,
    selectUser,userDetailTab:setUserDetailTab,userSearch:setUserSearch,userFilter:setUserFilter,
    selectPerson,showPersonForm,savePerson,personAktiv,personLoeschen,personKontoAnlegen,
    adminToggleRerender,setPermColumn,saveUserProfile,saveUserRights,resetUserPassword,toggleUserActive,autoGrowNotes,
    setSettingsMode,saveLocalDefaults,clearLocalDefaults,exportAuditLog,clearAuditLog,
    ldOfficeAddBank,ldOfficeRemoveBank,ldOfficeAddEmployee,ldOfficeRemoveEmployee,
    ldOfficeLogoChange,ldOfficeLogoRemove,revealLocalMapsKey,
    testAiConnection,
    revealSendPassword,saveSendCredentials,
    revealSmtpPassword,saveSmtpConfig,saveBueroSignatur,sendTestMail,applySmtpPreset,setMailTransport,refreshSendAccountSelect,
    showAddCalendarForm:window.showAddCalendarForm,saveNewCalendarConnection:window.saveNewCalendarConnection,
    openTaskMapping:window.openTaskMapping,saveTaskStatusMap:window.saveTaskStatusMap,autoCreateCaseProjects:window.autoCreateCaseProjects,setCaseProject:window.setCaseProject,
    toggleDeadlineExport:window.toggleDeadlineExport,saveIcalUrl:window.saveIcalUrl,makeWebhookSecret:window.makeWebhookSecret,
    loadSyncJournal:window.loadSyncJournal,createFeedToken:window.createFeedToken,revokeFeedToken:window.revokeFeedToken,
    toggleCalendarConnection:window.toggleCalendarConnection,deleteCalendarConnection:window.deleteCalendarConnection,
    setCalendarVisibility:window.setCalendarVisibility,openCalendarConnectionsOnly,
    testCalendarConnection:window.testCalendarConnection,startCalendarOAuth:window.startCalendarOAuth,
    pickCalendars:window.pickCalendars,saveCalendarSelection:window.saveCalendarSelection,
    pickAddressbooks:window.pickAddressbooks,saveAddressbookSelection:window.saveAddressbookSelection,syncNowContacts:window.syncNowContacts,importContactsFrom:window.importContactsFrom,exportContactsTo:window.exportContactsTo,
    toggleCaseSelect,toggleAllCases,selectAllCases,selectNoneCases,filterCasesInput,bulkDeleteCases
  };
})();
