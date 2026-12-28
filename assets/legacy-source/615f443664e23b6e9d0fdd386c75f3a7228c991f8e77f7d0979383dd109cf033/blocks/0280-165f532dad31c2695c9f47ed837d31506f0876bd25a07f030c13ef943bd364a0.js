
(function(){
  /* Phase 2.1: Login-/Modus-Gate. Läuft ausschließlich, wenn die Seite vom neuen
     Node/Express-Server (server/index.js) ausgeliefert wird - GET /api/me ist dann erreichbar.
     Wird die HTML-Datei weiterhin direkt/statisch ohne diesen Server geöffnet, schlägt der Fetch
     fehl und das komplette bisherige Verhalten bleibt unverändert (kein Login, kein Gate).
     Overlay + Styles (login-gate-style-v1) sitzen jetzt als STATISCHES Markup ganz am Anfang von
     <body> (siehe Fix "Flash der Hauptseite vor dem Login") statt hier per JS erzeugt zu werden -
  dieses Skript steht erst ganz am Ende der (sehr langen) Datei, nach Dutzenden anderen
     Skriptbloecken, die im Lokal-Modus-Pfad #startPage bereits vor Erreichen dieser Zeile wieder
     sichtbar machen koennen. Mit dynamischer Erzeugung waere das Overlay selbst dann noch gar
     nicht im DOM, saemtliche vorherige Sichtbarkeits-Aenderungen koennten also kurz aufblitzen. */
  const overlay=document.getElementById('loginGateOverlay');
  let visualBootRun=0;

  function removeOverlay(){
    if(!overlay||!overlay.isConnected)return Promise.resolve();
    overlay.classList.add('is-leaving');
    return new Promise(resolve=>setTimeout(()=>{
      if(overlay.isConnected)overlay.remove();
      resolve();
    },190));
  }
  function waitForBootEvent(name,timeoutMs){
    return new Promise(resolve=>{
      let done=false,timer=null;
      const finish=event=>{
        if(done)return;
        done=true;
        clearTimeout(timer);
        window.removeEventListener(name,finish);
        resolve(event||null);
      };
      window.addEventListener(name,finish,{once:true});
      timer=setTimeout(()=>finish(null),timeoutMs);
    });
  }
  function syncVisualBootBranding(profile){
    const mark=document.getElementById('loginGateAppBootMark');
    if(!mark)return;
    const source=document.querySelector('#heroLogo img')||document.querySelector('#workspaceBrandSource img');
    const profileLogo=String(profile&&profile.logoUrl||'').trim();
    const sourceUrl=profileLogo||String(source&&(source.currentSrc||source.getAttribute('src'))||'').trim();
    if(!sourceUrl){
      mark.classList.remove('has-image');
      mark.textContent='BS';
      return;
    }
    const image=source?source.cloneNode(true):document.createElement('img');
    image.removeAttribute('id');
    image.src=sourceUrl;
    image.alt='';
    image.setAttribute('aria-hidden','true');
    mark.classList.add('has-image');
    mark.replaceChildren(image);
  }
  window.addEventListener('officeProfileSettled',event=>syncVisualBootBranding(event.detail));
  function beginVisualBoot(mode){
    const run=++visualBootRun;
    let resolveReady;
    window.__appVisualReady=new Promise(resolve=>{resolveReady=resolve});
    overlay.classList.remove('is-leaving');
    overlay.innerHTML='<div class="login-gate-appboot" role="status" aria-live="polite">'
      +'<div id="loginGateAppBootMark" class="login-gate-appboot-mark" aria-hidden="true">BS</div>'
      +'<strong>Betreuungsbüro wird vorbereitet</strong>'
      +'<span class="login-gate-appboot-status">'
      +(mode==='online'?'Fall und Arbeitsbereich werden geladen …':'Lokaler Arbeitsbereich wird geladen …')
      +'</span><span class="login-gate-appboot-progress" aria-hidden="true"></span></div>';
    syncVisualBootBranding(window.officeProfile||null);
    return {
      run,resolveReady,
      officeReady:waitForBootEvent('officeProfileSettled',mode==='online'?7600:4200),
      overviewReady:waitForBootEvent('startTodayOverviewReady',mode==='online'?8200:4800)
    };
  }
  function waitForBootImages(){
    const images=Array.from(document.querySelectorAll(
      '#startTodayBrandLogo img,#workspaceBrandSource img,#heroLogo img'
    ));
    return Promise.all(images.map(img=>new Promise(resolve=>{
      if(img.complete){resolve();return}
      let timer=null;
      const done=()=>{clearTimeout(timer);img.removeEventListener('load',done);img.removeEventListener('error',done);resolve()};
      img.addEventListener('load',done,{once:true});
      img.addEventListener('error',done,{once:true});
      timer=setTimeout(done,900);
    })));
  }
  async function finishVisualBoot(boot,mode){
    const waits=[boot.officeReady,boot.overviewReady];
    if(mode==='online'){
      waits.unshift(Promise.resolve().then(()=>window.__onlineInitialCaseReady).catch(()=>null));
    }
    await Promise.race([
      Promise.allSettled(waits),
      new Promise(resolve=>setTimeout(resolve,mode==='online'?8500:5200))
    ]);
    await waitForBootImages();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(boot.run!==visualBootRun)return;
    await removeOverlay();
    try{boot.resolveReady({mode})}catch(_e){}
    try{window.dispatchEvent(new CustomEvent('appVisualReady',{detail:{mode}}))}catch(_e){}
  }

  function openPasswordChangeForm(){
    /* Einbettung ins einheitliche Einstellungsmenü: einPwEinbettHost als Wirt, sonst Modal. */
    const wirt=document.getElementById('einPwEinbettHost');
    /* Online abgeloest: aufgegangen im Bereich „Konto & Anmeldung". */
    if(!wirt&&!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('konto');
    if(!wirt)document.getElementById('modalTitle').textContent='Passwort ändern';
    (wirt||document.getElementById('modalBody')).innerHTML=`
      <div class="review-grid" style="grid-template-columns:1fr">
        <div class="review-field"><label>Aktuelles Passwort</label><input id="pwChangeCurrent" type="password"></div>
        <div class="review-field"><label>Neues Passwort (mind. 8 Zeichen)</label><input id="pwChangeNew" type="password"></div>
        <div class="review-field"><label>Neues Passwort bestätigen</label><input id="pwChangeConfirm" type="password"></div>
      </div>
      <div id="pwChangeError"></div>
      <div class="button-row"><button type="button" class="btn" id="pwChangeSubmit">Speichern</button></div>
    `;
    if(!wirt)document.getElementById('modal').classList.remove('hidden');
    document.getElementById('pwChangeSubmit').addEventListener('click',async()=>{
      const currentPassword=document.getElementById('pwChangeCurrent').value;
      const newPassword=document.getElementById('pwChangeNew').value;
      const confirm=document.getElementById('pwChangeConfirm').value;
      const errorBox=document.getElementById('pwChangeError');
      errorBox.innerHTML='';
      if(newPassword!==confirm){
        errorBox.innerHTML='<div class="login-gate-error">Die neuen Passwörter stimmen nicht überein.</div>';
        return;
      }
      try{
        const res=await fetch('/api/me/password',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword,newPassword})});
        const data=await res.json().catch(()=>({}));
        if(!res.ok){
          errorBox.innerHTML='<div class="login-gate-error"></div>';
          errorBox.firstChild.textContent=data.error||'Passwort konnte nicht geändert werden.';
          return;
        }
        toast('Passwort erfolgreich geändert.');
        /* Eingebettet (Konto & Anmeldung im Einstellungsmenü) NICHT das ganze Menü
           schließen - nur die Felder leeren (Review-Befund). */
        if(wirt){['pwChangeCurrent','pwChangeNew','pwChangeConfirm'].forEach(id=>{
          const f=document.getElementById(id);if(f)f.value='';});}
        else closeModal();
      }catch(_e){
        errorBox.innerHTML='<div class="login-gate-error">Server nicht erreichbar.</div>';
      }
    });
  }
  // Für das einheitliche Einstellungsmenü (Konto & Anmeldung) exportiert - dort rendert das
  // Formular über einPwEinbettHost eingebettet statt ins geteilte Modal.
  window.openPasswordChangeForm=openPasswordChangeForm;

  // Zielmodus ist jeweils der ANDERE als der aktuelle - Button nur anzeigen, wenn der Nutzer
  // wechseln darf (Admin oder allow_mode_switch) UND der Zielmodus fuer sein Konto ueberhaupt
  // freigeschaltet ist (sonst gaebe es nichts, wohin gewechselt werden koennte).
  function switchModeButtonHTML(user,mode){
    const canSwitch=!!(user.isAdmin||user.allowModeSwitch);
    if(!canSwitch)return'';
    const targetMode=mode==='online'?'local':'online';
    const targetAllowed=targetMode==='online'?user.allowOnline:user.allowLocal;
    if(!targetAllowed)return'';
    const label=targetMode==='online'?'Zu Online-Modus wechseln':'Zu Lokal-Modus wechseln';
    return `<button type="button" data-user-menu-mode-switch onclick="window.__switchMode('${targetMode}')">${label}</button>`;
  }

  function showBadge(user,mode){
    // Ein Nutzer-Menü pro Sidebar (Start- und Arbeitsbereich-Sidebar sind zwei getrennte DOM-
    // Bäume, siehe #startSidebar/#workspace .sidebar). Die endgueltige Position (ganz unten) wird
    // vom bereits bestehenden Sidebar-Sortierer uebernommen (siehe "v15770-sidebar-order", ORDER-
    // Eintrag "userMenu") - hier nur simples Einfuegen, keine eigene Positionierungslogik noetig.
    const html='<details class="ai-direct-menu no-print user-sidebar-menu" data-user-menu>'+
      '<summary><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg></span>'+
      '<strong data-user-menu-name></strong><span class="disclosure-arrow">▸</span>'+
      '<button type="button" class="summary-icon-btn" data-user-menu-newwindow title="Weiteres Fenster der Software öffnen" onclick="event.preventDefault();event.stopPropagation();window.__openNewAppWindow()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M4 16V6a2 2 0 0 1 2-2h10"></path></svg></button>'+
      '<button type="button" class="summary-icon-btn" data-user-menu-theme title="Darstellung wechseln" onclick="event.preventDefault();event.stopPropagation()"><span data-theme-icon aria-hidden="true"></span></button>'+
      /* Zahnrad-Schnellzugriff auf die Einstellungen (Nutzerwunsch 29.08.2026: "zwischen
         Darstellung wechseln und Logout"). Seit 30.08.2026 in allen Betriebsarten - das Menue
         ist ueberall der Standard (nur die Aussendienst-Datei verweigert mit eigenem Hinweis).
         Rechte: dieselbe menuSettings-Regel wie der Eintrag im Menuekoerper. */
      '<button type="button" class="summary-icon-btn" data-user-menu-settings-quick title="Einstellungen" onclick="event.preventDefault();event.stopPropagation();window.openEinstellungenApp&&window.openEinstellungenApp()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>'+
      '<button type="button" class="summary-icon-btn" data-user-menu-logout-quick title="Abmelden" onclick="event.preventDefault();event.stopPropagation();window.__performLogout()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg></button>'+
      '<span class="ai-status-indicator" data-user-menu-mode>•</span></summary>'+
      '<div class="ai-direct-body">'+
      /* Online entfällt der Eintrag ganz: „Einstellungen" in der Seitenleiste führt an
         dieselbe Stelle, und der Bereich „Nutzer & Rechte" steht dort in der Navigation.
         Niemand verliert dadurch Zugang - der Eintrag erschien nur für Admins, und für die
         gibt permissionValue() jedes Menürecht ohnehin frei. Lokal, wo es das
         Einstellungsmenü nicht gibt, bleibt das Admin-Panel der Weg. */
      /* Der fruehere lokale „Admin-Panel"-Eintrag entfaellt (30.08.2026): openAdminPanel leitet
         in ALLEN Betriebsarten ins Einstellungsmenue um - ein zweiter Eintrag mit demselben Ziel
         direkt ueber „Einstellungen" waere nur Verwirrung. Die Funktion window.__adminPanel.open
         bleibt fuer Alt-Aufrufer bestehen. */
      /* Nutzerwunsch 27.08. abends: Der Einstieg ins einheitliche Einstellungsmenü sitzt jetzt
         HIER statt als eigener Eintrag in der Seitenleiste. Er steht bewusst ganz oben - es ist
         der meistgenutzte Weg. Sein Recht bleibt menuSettings (siehe MENU_PERMISSION_RULES). */
      '<button type="button" data-user-menu-settings>Einstellungen</button>'+
      /* Schnellzugriff auf die KI-Direktverbindung (Nutzerwunsch 27.08. spät): lokal steht er
         als eigener Eintrag in der Einstellungen-Gruppe; online ist die Gruppe abgelöst, und
         ohne diesen Eintrag wäre der meistbenutzte Zugang zwei Klicks tief. Der Indikator
         data-ai-status ist DERSELBE Anker wie in der Leiste - updateAIMenuUI() findet ihn von
         selbst und zeigt „geprüft/Fehler/läuft" ohne eine Zeile neuen Code.
         Das Recht kommt ohne neue Regel: MENU_PERMISSION_RULES ordnet „KI-Direktverbindung"
         bereits per Beschriftung dem Recht menuSettingsAi zu. */
      /* Nutzerwunsch 27.08. spaet: GENAU der Aufbau wie im Lokal-Modus (dort ein aufklappbares
         Untermenue in der Einstellungen-Gruppe) - Anbieterwahl, die beiden Anbieter-Links, die
         Verbindungszeile und „Zugang konfigurieren". Dieselben Anker (data-ai-provider,
         data-ai-status, data-ai-status-label), also bedient updateAIMenuUI() beides ohne eine
         Zeile neuen Code. Der Punkt in der Kopfzeile bleibt der SERVERSTAND
         (data-ein-ki-status): online sagt „wie viele KI-Zugaenge eingerichtet sind" etwas,
         der Browser-Pruefstatus dagegen nicht (siehe EIN_STATUS.ki). */
      '<details class="ai-direct-menu no-print" data-user-menu-ki>'
        +'<summary><span>KI-Direktverbindung</span><span class="disclosure-arrow">▸</span>'
        +'<span class="ai-status-indicator" data-ein-ki-status title="Wird geprüft …">•</span></summary>'
        +'<div class="ai-direct-body">'
        +'<label>KI-Anbieter</label>'
        +'<select data-ai-provider onchange="setAIProvider(this.value)">'
        +'<option value="openai">ChatGPT (OpenAI)</option>'
        +'<option value="anthropic">Claude (Anthropic)</option>'
        +'<option value="gemini">Gemini (Google)</option>'
        +'<option value="poe">Poe</option>'
        +'<option value="langdock">Langdock</option>'
        +'<option value="deutschlandgpt">DeutschlandGPT</option>'
        +'<option value="ollama">Ollama (Self-hosted)</option>'
        +'</select>'
        +'<div class="ai-provider-links">'
        +'<button type="button" onclick="openAIProviderPage(\'access\')" title="API-Zugang beziehungsweise Anbieter-Konsole in einem neuen Tab öffnen">API-Zugang öffnen ↗</button>'
        +'<button type="button" onclick="openAIProviderPage(\'docs\')" title="Offizielle API-Dokumentation in einem neuen Tab öffnen">API-Dokumentation ↗</button>'
        +'</div>'
        +'<div class="ai-connection-line"><span class="ai-status-indicator" data-ai-status>•</span><span data-ai-status-label>Nicht eingerichtet</span></div>'
        +'<button type="button" data-user-menu-ki-open>Zugang konfigurieren</button>'
        +'</div></details>'+
      /* Demo: Passwortwechsel entfällt - die 20 Vorführkonten sind geteilt, der Server sperrt ihn. */
      (mode==='demo'?'':'<button type="button" data-user-menu-pw>Passwort ändern</button>')+
      /* „Meine Einstellungen" entfällt online (Nutzerwunsch): der Dialog ist restlos im
         Einstellungsmenü aufgegangen - seine Übersicht ist dort der Bereich „Woher kommt was",
         seine Karten stecken in den jeweiligen Fachbereichen. Lokal bleibt er der einzige Weg
         zu diesen Angaben und deshalb erhalten. */
      /* „Meine Einstellungen" entfaellt auch lokal (30.08.2026): openMySettings leitet ueberall
         ins Menue um - der Eintrag haette dasselbe Ziel wie „Einstellungen" eine Zeile darueber.
         Der klassische Dialog bleibt als window.openMySettingsKlassisch bestehen. */
      // Browser-Extension "Formular-Assistent" (Plan Abschnitt BR, Phase E1): persoenliche
      // API-Tokens fuer die Extension - nur im Online-Modus sinnvoll (Tokens authentifizieren
      // gegen die Server-Fassade /api/ext/*; der Lokal-Fallback der Extension laeuft ohne Server).
      (mode==='online'?'<button type="button" data-user-menu-ext-tokens>Erweiterungs-Zugänge</button>':'')+
      /* HIER haengt der Aussendienst-Block seinen Eintrag ein (data-ad-menu, Anker ist der
         Modus-Wechsler direkt darunter) - Reihenfolge nach Nutzervorgabe 30.08.2026:
         Einstellungen · KI · Passwort · Erweiterungs-Zugaenge · Aussendienst · Modus · Abmelden.
         Der Moduswechsel steht bewusst unten bei "Abmelden": er tauscht die ganze
         Arbeitsumgebung (offener Fall und Live-Sync sind danach weg) und ist der seltenste
         Eintrag - auf Platz 3 lag er im Klickweg der haeufigen Eintraege. */
      switchModeButtonHTML(user,mode)+
      '<button type="button" data-user-menu-logout>Abmelden</button>'+
      '</div></details>';
    let logoutPending=false;
    window.__performLogout=async()=>{
      if(logoutPending)return;logoutPending=true;
      try{
        const response=await fetch('/api/logout',{method:'POST',credentials:'same-origin'});
        if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Abmeldung fehlgeschlagen.');}
        try{sessionStorage.removeItem('betreuungsbuero.lastOpenCaseId')}catch(_e){}
        window.__currentUser=null;window.__officeCredentials=null;
        window.location.reload();
      }catch(error){logoutPending=false;toast(error.message||'Server nicht erreichbar. Bitte Abmeldung erneut versuchen.');}
    };
    // Weiteres Fenster der Software oeffnen (Nutzerwunsch, passend zur Multi-Window-Bearbeitungs-
    // sperre): unabhaengiges Fenster derselben URL (same-origin -> Session/localStorage geteilt).
    window.__openNewAppWindow=function(){
      try{
        var aw=(window.screen&&screen.availWidth)||1440, ah=(window.screen&&screen.availHeight)||900;
        var w=Math.min(1600,Math.round(aw*0.92)), h=Math.min(1000,Math.round(ah*0.92));
        var win=window.open(location.href,'betreuungfenster_'+Date.now(),'width='+w+',height='+h+',resizable=yes,scrollbars=yes');
        if(!win){try{alert('Das neue Fenster wurde vom Browser blockiert. Bitte erlauben Sie Pop-ups für diese Seite.');}catch(_e){}}
      }catch(_e){}
    };
    // Nutzerwunsch: Admins (immer) sowie einzelne per allow_mode_switch freigeschaltete Nutzer
    // sollen per Button im Nutzer-Menü zwischen Lokal- und Online-Modus wechseln koennen, ohne
    // sich neu anzumelden. Reload danach (wie beim Logout) statt komplexem In-Place-Zustandswechsel -
    // dadurch greift auch der bereits bestehende beforeunload-Schutz (siehe v15713RefreshDirty()
    // u.ae.) automatisch: ungesicherte Aenderungen loesen wie gewohnt die native Browser-
    // Verlassen-Warnung aus, ohne dass diese Logik hier dupliziert werden muss.
    window.__switchMode=async(targetMode)=>{
      let res,data;
      try{
        res=await fetch('/api/switch-mode',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:targetMode})});
        data=await res.json().catch(()=>({}));
      }catch(_e){toast('Server nicht erreichbar.');return}
      if(!res.ok){toast(data.error||'Moduswechsel fehlgeschlagen.');return}
      window.location.reload();
    };
    document.querySelectorAll('.sidebar-bottom').forEach(box=>{
      if(box.querySelector('[data-user-menu]'))return;
      box.insertAdjacentHTML('beforeend',html);
      const el=box.querySelector('[data-user-menu]');
      /* Die Leiste blendet ueber `.sidebar-bottom.nav-ready>*:not(.nav-ok)` alles aus, was der
         Sortierer noch nicht freigegeben hat. Lief der schon, bevor dieses Menue eingefuegt
         wurde, bliebe es unsichtbar - mit Platzbedarf, also als leerer Streifen. Deshalb
         setzen wir die Freigabe hier selbst; auf die Reihenfolge kommt es dann nicht mehr an. */
      el.classList.add('nav-ok');
      el.querySelector('[data-user-menu-name]').textContent=user.displayName||user.username;
      // Runder Punkt wie die uebrigen Sidebar-Indikatoren, mit Buchstabe statt reinem Punkt
      // ("O"/"L") - Farbe codiert zusaetzlich den Modus (Gruen=Online, Blau=Lokal), siehe
      // .mode-online/.mode-local weiter oben.
	      const modeEl=el.querySelector('[data-user-menu-mode]');
	      /* Demo (Nutzerentscheid 30.08.): eigener Buchstabe statt des irreführenden „L". */
	      modeEl.textContent=mode==='online'?'O':mode==='demo'?'D':'L';
	      modeEl.classList.add(mode==='online'?'mode-online':mode==='demo'?'mode-demo':'mode-local');
	      modeEl.title=mode==='online'?'Online-Modus':mode==='demo'?'Demo-Modus – Vorführbetrieb mit Online-Oberfläche':'Lokal-Modus';
	      // Das Nutzer-Menü wird erst nach der Anmeldung dynamisch erzeugt. Der Theme-Controller
	      // hat seine SVGs zu diesem Zeitpunkt bereits initial gesetzt; deshalb den neu eingefügten
	      // Platzhalter noch im selben Renderdurchlauf mit Sonne bzw. Mond befüllen.
	      if(window.AppTheme)window.AppTheme.apply();
	      el.querySelector('[data-user-menu-pw]')?.addEventListener('click',openPasswordChangeForm);
      el.querySelector('[data-user-menu-my-settings]')?.addEventListener('click',()=>{if(window.openMySettings)window.openMySettings()});
      el.querySelector('[data-user-menu-theme]')?.addEventListener('click',async(e)=>{
        e.preventDefault();
        e.stopPropagation();
        try{await window.AppTheme?.togglePreference({persist:true});}
        catch(err){toast(err?.message||'Darstellung konnte nicht gespeichert werden.');}
      });
      const extTokensBtn=el.querySelector('[data-user-menu-ext-tokens]');
      /* Online führt dieser Eintrag in den EINEN Bereich für die Erweiterung (Einstellungen ›
         Fachmodule › Browser-Erweiterung); lokal bleibt es der eigenständige Dialog. */
      if(extTokensBtn)extTokensBtn.addEventListener('click',()=>{
        if(!window.__adSnapshotId&&window.openEinstellungenApp)return window.openEinstellungenApp('erweiterung');
        if(window.__extTokens?.open)window.__extTokens.open();
      });
      const setBtn=el.querySelector('[data-user-menu-settings]');
      if(setBtn)setBtn.addEventListener('click',()=>{if(window.openEinstellungenApp)window.openEinstellungenApp();});
      const kiOeffnen=el.querySelector('[data-user-menu-ki-open]');
      if(kiOeffnen)kiOeffnen.addEventListener('click',()=>{
    /* AD-Rueckfall (latent: die AD-Datei baut heute kein Nutzer-Menue - falls je doch, darf
       der Knopf nicht im Menue-Verweigerungs-Toast enden). */
    if(window.__adSnapshotId&&typeof showAISettings==='function')return showAISettings();
    if(window.openEinstellungenApp)window.openEinstellungenApp('ki');
  });
      if(el.querySelector('[data-user-menu-ki]')){
        /* Sofort füllen - das Menü entsteht erst nach der Anmeldung, da sind die üblichen
           Anstöße (updateAIMenuUI, Statusabfrage) längst gelaufen. */
        try{if(typeof updateAIMenuUI==='function')updateAIMenuUI();}catch(_e){}
        try{if(window.__einKiIndikator)window.__einKiIndikator();}catch(_e){}
      }
      const adminBtn=el.querySelector('[data-user-menu-admin]');
      /* Seit 30.08.2026 wird der Eintrag in KEINEM Modus mehr gerendert (s. o.) - dieser
         Listener ist ein Sicherheitsnetz fuer den Fall, dass ihn eine andere Stelle je
         nachbaut. Die eigentliche Sicherung sitzt in openAdminPanel() selbst (leitet in
         allen Nicht-AD-Modi ins Einstellungsmenue um). */
      if(adminBtn)adminBtn.addEventListener('click',()=>{if(window.__adminPanel?.open)window.__adminPanel.open()});
      el.querySelector('[data-user-menu-logout]').addEventListener('click',()=>window.__performLogout());
    });
  }

  function revealStartPageIfNotInWorkspace(){
    // #startPage traegt jetzt bewusst "hidden" im statischen Markup (siehe Fix "Flash der
    // Startseite vor dem Login" - dieses Skript laeuft erst ganz am Ende der Datei, ohne die
    // fruehe Verdeckung waere die unverdeckte Startseite kurz sichtbar, bevor dieses Overlay
    // ueberhaupt eingefuegt wird). Sobald der Login-/Server-Status feststeht, muss sie wieder
    // sichtbar werden - ausser ein bereits geoeffneter Fall zeigt stattdessen #workspace.
    const startPage=document.getElementById('startPage'),workspace=document.getElementById('workspace');
    if(workspace&&!workspace.hidden)return;
    if(startPage)startPage.hidden=false;
  }

  /* Zentrale Betriebsarten-/Fähigkeitsschicht. Eine Außendienstdatei kann technisch
     wie der Lokalmodus starten; ihre Snapshot-Kennung hat deshalb immer Vorrang. */
  window.__runtimeMode=function(){
    if(window.__adSnapshotId)return 'fieldService';
    if(window.__demoModus)return 'demo';   /* Vorfuehrbetrieb (30.08.2026): Lokal-Mechanik + RAM-Ablage */
    return window.__appMode==='online'?'online':'local';
  };
  window.__runtimeCapabilities=function(){
    var mode=window.__runtimeMode();
    var recovery=!!(window.__recoveryState&&window.__recoveryState.active);
    return {
      mode:mode,
      recoveryMode:recovery,
      hasServer:mode==='online',
      hasDocumentStore:mode==='online'&&!recovery,
      hasMaintenance:mode==='online'&&!recovery,
      hasFieldSnapshot:mode==='fieldService',
      hasOfflineDocuments:mode==='fieldService',
      canRestoreSecurity:mode==='online',
      hasServerTemplates:!!document.querySelector('script[data-server-template]')
    };
  };
  window.__hasCapability=function(name){return !!window.__runtimeCapabilities()[name];};
  /* WO Rechte vergeben werden - je Betriebsart ein ANDERER Ort (30.08.2026). Vorher stand in
     drei nutzersichtbaren Hinweisen fest "Admin-Panel → Nutzer": online gibt es das Admin-Panel
     aber gar nicht mehr (der Bereich heisst dort "Personen"), und in der Datei ohne Server
     existiert ueberhaupt kein solcher Ort. Leerer Rueckgabewert = es gibt hier keinen Ort;
     die Aufrufer formulieren den Satz dann ohne Wegweiser. */
  window.__rechteVergabeOrt=function(){
    /* Bewusst OHNE __wieOnline(): dieser Helfer läuft auch in nackten Prüf-Welten. */
    if(window.__appMode==='online'||window.__demoModus)return 'Einstellungen → Personen';
    if(!window.__currentUser)return '';
    /* Seit dem Standard-Umbau (30.08.2026) ist das Admin-Panel in allen Betriebsarten ins
       Einstellungsmenue umgeleitet und „Personen" dort online-only - der lokale Weg fuehrt
       ueber die Online-Sitzung. */
    return 'Einstellungen → Personen (im Online-Modus)';
  };

  var recoveryPrepared=[];
  function recoveryEsc(value){
    return String(value==null?'':value).replace(/[&<>"']/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }
  async function recoveryApi(url,body){
    var options={credentials:'same-origin'};
    if(body!==undefined){
      options.method='POST';
      options.headers={'Content-Type':'application/json'};
      options.body=JSON.stringify(body);
    }
    var response=await fetch(url,options);
    var data=await response.json().catch(function(){return {};});
    if(!response.ok)throw new Error((data&&data.error)||('HTTP '+response.status));
    return data;
  }
  function recoveryGenerationOf(preview,envelope){
    var generation=(preview&&preview.generation)||{};
    return String(generation.generationId||(preview&&preview.generationId)||(envelope&&envelope.generationId)||'');
  }
  function recoveryStatusHtml(state){
    state=state||{};
    var rows=[
      ['Grund',state.reason||'Wiederherstellungsmodus aktiv'],
      ['Datenbank isoliert',state.databaseQuarantine?'ja':'nein'],
      ['Gespeicherter Schlüssel',state.storedEncryptionKeyId||'—'],
      ['Benötigter Schlüssel',state.targetEncryptionKeyId||'—'],
      ['Sicherheitsgeneration',state.securityGenerationId||'noch nicht eingelesen'],
      ['Zugangsdaten-Generation',state.credentialsGenerationId||'noch nicht eingelesen']
    ];
    return '<div style="display:grid;grid-template-columns:max-content minmax(0,1fr);gap:5px 12px;font-size:12px;margin:10px 0">'
      +rows.map(function(row){return '<b>'+recoveryEsc(row[0])+'</b><span style="word-break:break-word">'+recoveryEsc(row[1])+'</span>';}).join('')
      +'</div>';
  }
  function showRecoveryGate(user,state){
    window.__recoveryState=state||{active:true};
    recoveryPrepared=[];
    overlay.style.display='flex';
    overlay.innerHTML='<div class="login-gate-card" style="max-width:720px;width:min(720px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto">'
      +'<h1>Sicherheitswiederherstellung</h1>'
      +'<p class="login-gate-sub">Der Server befindet sich in einem isolierten Wiederherstellungsmodus. Normale Fälle, Dokumente, KI- und Versandfunktionen bleiben bis zur vollständigen Wiederherstellung und einem Serverneustart gesperrt.</p>'
      +recoveryStatusHtml(state)
      +(user&&user.isAdmin?'':'<div class="login-gate-error">Nur ein Administrator darf die Wiederherstellung ausführen.</div>')
      +(state&&state.pendingRestart
        ?'<div class="login-gate-error" style="background:#eef7f0;border-color:#9fcaa8;color:#1f5c33"><b>Wiederherstellung freigegeben.</b> Bitte den Server jetzt neu starten. Bis dahin bleibt die Anwendung absichtlich gesperrt.</div>'
        :((user&&user.isAdmin)?(
          '<div style="border-top:1px solid #dbe4ec;padding-top:12px;margin-top:10px">'
          +'<h2 style="font-size:15px;margin:0 0 6px">1. Verschlüsselte Abbilder prüfen und einlesen</h2>'
          +'<p class="login-gate-sub">Bitte <b>Sicherheit.json.enc</b> und <b>Zugangsdaten.json.enc</b> derselben Generation gemeinsam auswählen. Der Wiederherstellungsschlüssel wird nur für diesen Vorgang im Arbeitsspeicher gehalten.</p>'
          +'<div class="login-gate-field"><label for="recoveryFiles">Beide verschlüsselten Dateien</label><input id="recoveryFiles" type="file" multiple accept=".enc,.json,application/json"></div>'
          +'<div class="login-gate-field"><label for="recoveryKey">Extern verwahrter Wiederherstellungsschlüssel</label><input id="recoveryKey" type="password" autocomplete="off"></div>'
          +'<div class="login-gate-field"><label for="recoveryTokenDisposition">API-/WebDAV-Tokens</label><select id="recoveryTokenDisposition"><option value="discard" selected>Verwerfen und später neu ausstellen (empfohlen)</option><option value="restore">Vorhandene Tokens ausdrücklich wiederherstellen</option></select></div>'
          +'<label style="display:none;margin:8px 0;font-size:12px" id="recoveryTokenConfirmLabel"><input id="recoveryTokenConfirm" type="checkbox"> Ich bestätige ausdrücklich, dass alte Tokens wieder gültig werden sollen.</label>'
          +'<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="login-gate-submit" id="recoveryPreview">Vorschau prüfen</button><button type="button" class="login-gate-submit" id="recoveryCommit" disabled>Geprüfte Generation einlesen</button></div>'
          +'<div id="recoveryRestoreResult" style="font-size:12px;margin-top:9px"></div>'
          +'</div>'
          +'<div style="border-top:1px solid #dbe4ec;padding-top:12px;margin-top:14px">'
          +'<h2 style="font-size:15px;margin:0 0 6px">2. Wiederherstellung freigeben</h2>'
          +'<p class="login-gate-sub">Erst wenn beide Abbilder vollständig übernommen und vom Server als zusammengehörig bestätigt wurden, lässt sich die Isolation aufheben.</p>'
          +'<div class="login-gate-field"><label for="recoveryAdminPassword">Admin-Passwort zur zweiten Bestätigung</label><input id="recoveryAdminPassword" type="password" autocomplete="current-password"></div>'
          +'<button type="button" class="login-gate-submit" id="recoveryRelease" '+(state&&state.readyToRelease?'':'disabled')+'>Wiederherstellung freigeben</button>'
          +'<div id="recoveryReleaseResult" style="font-size:12px;margin-top:9px"></div>'
          +'</div>'
        ):'' ))
      +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button type="button" class="login-gate-forgot-link" id="recoveryRefresh">Status neu laden</button><button type="button" class="login-gate-forgot-link" id="recoveryLogout">Abmelden</button></div>'
      +'</div>';

    var refresh=overlay.querySelector('#recoveryRefresh');
    if(refresh)refresh.onclick=async function(){
      try{var data=await recoveryApi('/api/admin/recovery/status');showRecoveryGate(user,data.recovery||state);}
      catch(error){alert(error.message||error);}
    };
    var logout=overlay.querySelector('#recoveryLogout');
    if(logout)logout.onclick=async function(){
      try{await fetch('/api/logout',{method:'POST',credentials:'same-origin'});}catch(_e){}
      window.location.reload();
    };
    if(!(user&&user.isAdmin)||state&&state.pendingRestart)return;

    var disposition=overlay.querySelector('#recoveryTokenDisposition');
    var tokenLabel=overlay.querySelector('#recoveryTokenConfirmLabel');
    disposition.onchange=function(){
      tokenLabel.style.display=disposition.value==='restore'?'block':'none';
      recoveryPrepared=[];
      overlay.querySelector('#recoveryCommit').disabled=true;
    };
    overlay.querySelector('#recoveryPreview').onclick=async function(){
      var result=overlay.querySelector('#recoveryRestoreResult');
      var files=Array.from((overlay.querySelector('#recoveryFiles')||{}).files||[]);
      var key=String((overlay.querySelector('#recoveryKey')||{}).value||'');
      var tokenDisposition=disposition.value;
      recoveryPrepared=[];
      overlay.querySelector('#recoveryCommit').disabled=true;
      if(files.length!==2){result.innerHTML='<span style="color:#a63a3a">Bitte genau Sicherheit.json.enc und Zugangsdaten.json.enc gemeinsam auswählen.</span>';return;}
      if(key.length<16){result.innerHTML='<span style="color:#a63a3a">Der Wiederherstellungsschlüssel fehlt.</span>';return;}
      if(tokenDisposition==='restore'&&!overlay.querySelector('#recoveryTokenConfirm').checked){
        result.innerHTML='<span style="color:#a63a3a">Die Wiederherstellung alter Tokens benötigt die ausdrückliche Bestätigung.</span>';return;
      }
      result.textContent='Dateien und Prüfsummen werden serverseitig geprüft …';
      try{
        var seen={};
        for(var i=0;i<files.length;i++){
          var envelope=JSON.parse(await files[i].text());
          if(envelope.schema!=='security/3'&&envelope.schema!=='credentials/3'){
            throw new Error('Unbekanntes Sicherungsschema in '+files[i].name+'.');
          }
          if(seen[envelope.schema])throw new Error('Dasselbe Sicherungsschema wurde zweimal gewählt.');
          seen[envelope.schema]=true;
          var preview=await recoveryApi('/api/admin/restore-encrypted/preview',{
            envelope:envelope,recoveryKey:key,tokenDisposition:tokenDisposition
          });
          recoveryPrepared.push({
            envelope:envelope,
            previewToken:preview.previewToken,
            generationId:recoveryGenerationOf(preview,envelope),
            tokenDisposition:tokenDisposition,
            summary:preview.summary||preview.restoreReport||{}
          });
        }
        if(!seen['security/3']||!seen['credentials/3'])throw new Error('Es werden je ein Sicherheits- und ein Zugangsdatenabbild benötigt.');
        if(!recoveryPrepared[0].generationId||recoveryPrepared[0].generationId!==recoveryPrepared[1].generationId){
          throw new Error('Die beiden Dateien stammen nicht aus derselben Sicherungsgeneration.');
        }
        result.innerHTML='<span style="color:#1f6b3b"><b>Vorschau gültig.</b> Generation '+recoveryEsc(recoveryPrepared[0].generationId)+'; beide Dateien können jetzt atomar je Teilabbild eingelesen werden.</span>';
        overlay.querySelector('#recoveryCommit').disabled=false;
      }catch(error){
        recoveryPrepared=[];
        result.innerHTML='<span style="color:#a63a3a">'+recoveryEsc(error.message||error)+'</span>';
      }
    };
    overlay.querySelector('#recoveryCommit').onclick=async function(){
      var result=overlay.querySelector('#recoveryRestoreResult');
      var key=String((overlay.querySelector('#recoveryKey')||{}).value||'');
      var tokenDisposition=disposition.value;
      if(recoveryPrepared.length!==2||recoveryPrepared.some(function(item){return item.tokenDisposition!==tokenDisposition;})){
        result.innerHTML='<span style="color:#a63a3a">Die Auswahl hat sich seit der Vorschau geändert. Bitte erneut prüfen.</span>';return;
      }
      if(tokenDisposition==='restore'&&!overlay.querySelector('#recoveryTokenConfirm').checked){
        result.innerHTML='<span style="color:#a63a3a">Die Token-Bestätigung fehlt.</span>';return;
      }
      result.textContent='Geprüfte Generation wird eingelesen …';
      try{
        for(var i=0;i<recoveryPrepared.length;i++){
          var item=recoveryPrepared[i];
          await recoveryApi('/api/admin/restore-encrypted',{
            envelope:item.envelope,
            recoveryKey:key,
            previewToken:item.previewToken,
            confirm:true,
            tokenDisposition:tokenDisposition,
            ...(tokenDisposition==='restore'?{confirmTokens:true}:{})
          });
        }
        overlay.querySelector('#recoveryKey').value='';
        recoveryPrepared=[];
        var status=await recoveryApi('/api/admin/recovery/status');
        showRecoveryGate(user,status.recovery||state);
      }catch(error){
        result.innerHTML='<span style="color:#a63a3a">'+recoveryEsc(error.message||error)+' Die Isolation bleibt aktiv.</span>';
      }
    };
    var release=overlay.querySelector('#recoveryRelease');
    if(release)release.onclick=async function(){
      var result=overlay.querySelector('#recoveryReleaseResult');
      var adminPassword=String((overlay.querySelector('#recoveryAdminPassword')||{}).value||'');
      if(!adminPassword){result.innerHTML='<span style="color:#a63a3a">Bitte das Admin-Passwort eingeben.</span>';return;}
      if(!confirm('Wiederherstellung freigeben? Danach ist zwingend ein Serverneustart erforderlich.'))return;
      try{
        var data=await recoveryApi('/api/admin/recovery/release',{confirm:true,adminPassword:adminPassword});
        showRecoveryGate(user,data.recovery||Object.assign({},state,{pendingRestart:true,readyToRelease:false}));
      }catch(error){
        result.innerHTML='<span style="color:#a63a3a">'+recoveryEsc(error.message||error)+'</span>';
      }
    };
  }

  function onLoggedIn (user,mode,payload){
    /* Demo-Modus (Nutzerauftrag 30.08.2026): Die Vorfuehrung braucht die RAM-Wegwerf-Ablage,
       und die wird beim SEITENSTART getauscht (Block aussendienst-2a) - nicht nachtraeglich.
       Erster Anlauf setzt deshalb nur den Marker und laedt neu; nach dem Neuladen meldet
       /api/me wieder mode='demo', der Tausch ist aktiv, und demoBoot() uebernimmt. */
    if(mode==='demo'){
      if(!window.__demoSpeicherAktiv){
        try{window.sessionStorage.setItem('betreuungsbuero.demoBoot.v1','1');}catch(_e){}
        location.reload();
        return;
      }
      demoBoot(user);
      return;
    }
    window.__appMode=mode;
    window.__currentUser=user;
    window.__recoveryState=(payload&&payload.recovery)||null;
    if(window.AppTheme)window.AppTheme.loadUser(user);
    var recoveryActive=mode==='online'&&window.__recoveryState&&window.__recoveryState.active;
    // Im Recovery-Modus werden bewusst keinerlei KI-/Versand-Zugangsdaten in
    // den normalen Clientzustand übernommen.
    window.__officeCredentials=(mode==='online'&&!recoveryActive)
      /* aiBueroAnbieter MUSS mit (30.08.2026): daran erkennt die Oberflaeche, ob ein Schluessel
         vom Buero stammt - aiConfig allein sagt das nach dem Zusammenfuehren nicht mehr. */
      ?{aiConfig:(payload&&payload.aiConfig)||{},aiBueroAnbieter:(payload&&payload.aiBueroAnbieter)||[],sendCredentials:(payload&&payload.sendCredentials)||{},sendSources:(payload&&payload.sendSources)||{},smtpConfigured:!!(payload&&payload.smtpConfigured),credentialSources:(payload&&payload.credentialSources)||{}}
      :null;
    window.__localDefaults=(mode==='local')?((payload&&payload.localDefaults)||{}):null;
    if(recoveryActive){
      showRecoveryGate(user,window.__recoveryState);
      try{window.dispatchEvent(new CustomEvent('appRecoveryReady',{detail:{user:user,mode:mode,recovery:window.__recoveryState}}));}catch(_e){}
      return;
    }
    const visualBoot=beginVisualBoot(mode);
    revealStartPageIfNotInWorkspace();
    showBadge(user,mode);
    try{window.dispatchEvent(new CustomEvent('appLoginReady',{detail:{user:user,mode:mode}}));}catch(_e){}
    finishVisualBoot(visualBoot,mode);
  }


  /* Vorfuehr-Boot (Demo-Modus, 30.08.2026): Paket vom Server holen und in die RAM-Ablage
     einspielen - Buero-Musterstammdaten, fuenf Faelle samt Passfotos, Termine/Aufgaben,
     Fahrten/Rechnungen und das Muster-Adressbuch. Danach laeuft die App wie im Lokal-Modus;
     nur der Nutzerchat spricht echt mit dem Server (eigener Demo-Kreis). Neuladen = frisch. */
  async function demoBoot(user){
    /* Zweiter, unabhängiger Riegel (Nutzerentscheid 30.08.2026): Ohne Wegwerf-Speicher wird
       NICHT vorgeführt. Sonst landete das Vorführpaket im echten Browser-Profil und
       überschriebe die Bürodaten - genau das, was der Außendienst seit jeher verhindert. */
    if(window.__adSpeicherFehler||!window.__demoSpeicherAktiv){
      try{
        alert('Der Vorführbetrieb kann in diesem Browser nicht sicher starten.\n\n'
          +'Grund: '+(window.__adSpeicherFehler||'Der Wegwerf-Speicher wurde nicht eingerichtet.')+'\n\n'
          +'Ohne ihn würden die Vorführdaten in den echten Browser-Speicher geschrieben und Ihre '
          +'lokalen Bürodaten überschreiben. Bitte einen anderen Browser verwenden oder sich '
          +'normal anmelden.');
      }catch(_e){}
      try{if(window.__demoMarkerLoeschen)window.__demoMarkerLoeschen();}catch(_e){}
      try{showLoginForm();}catch(_e){}
      return;
    }
    window.__appMode='local';
    window.__demoModus=true;
    window.__currentUser=user;
    window.__recoveryState=null;
    window.__officeCredentials=null;
    window.__localDefaults={};
    if(window.AppTheme)window.AppTheme.loadUser(user);
    const visualBoot=beginVisualBoot('local');
    try{
      const res=await fetch('/api/demo/paket',{credentials:'same-origin'});
      if(!res.ok)throw new Error('Serverfehler '+res.status);
      const paket=await res.json();
      const b=(paket&&paket.buero)||{};
      const bueroLocal={
        officeProfile:b.officeProfile||{},
        officeBankAccounts:b.officeBankAccounts||[],
        officeEmployees:b.officeEmployees||[],
        mileageVehicles:b.mileageVehicles||[],
        mileageTrips:b.mileageTrips||[],
        invoiceEntries:b.invoiceEntries||[],
        kontaktmonitor:[],
        qualifikationen:b.qualifikationen||null
      };
      localStorage.setItem('betreuungsbuero.bueroLocal.v1',JSON.stringify(bueroLocal));
      localStorage.setItem('betreuungsbuero.bueroAdress.v1',JSON.stringify({contacts:b.bueroKontakte||[],merges:[]}));
      localStorage.setItem('betreuungsbuero.calendarEvents.v1',JSON.stringify(paket.kalender||[]));
      localStorage.setItem('betreuungsbuero.todos.v1',JSON.stringify(paket.aufgaben||[]));
      try{if(typeof loadBueroLocal==='function')window.bueroLocal=loadBueroLocal();}catch(_e){}
      /* Personenregister der Vorführung (Vertretungsplan, Betreuer-Spalten der
         Datenadministration): feste IDs, auf die der Vertretungs-Seed verweist. */
      try{
        window.bueroLocal.persons=[
          {id:'demo-pers-1',firstName:'Max',lastName:'Mustermensch',name:'Max Mustermensch',funktion:'Rechtlicher Betreuer',kennung:'MM1',art:'intern',istBetreuer:true,aktiv:true},
          {id:'demo-pers-2',firstName:'Mia',lastName:'Musterfrau',name:'Mia Musterfrau',funktion:'Rechtliche Betreuerin',kennung:'MF2',art:'intern',istBetreuer:true,aktiv:true},
          {id:'demo-pers-3',firstName:'Jan',lastName:'Beispielsohn',name:'Jan Beispielsohn',funktion:'Verwaltung',kennung:'JB3',art:'intern',istBetreuer:false,aktiv:true},
          {id:'demo-pers-ext-1',firstName:'',lastName:'RA Dr. Hofmann',name:'RA Dr. Hofmann',art:'extern',aktiv:true}
        ];
        if(typeof saveBueroLocal==='function')saveBueroLocal();
        /* Die Fallvorlagen tragen den Betreuer noch als NAMENSSCHLÜSSEL ('christoph zepp',
           verfremdet 'max mustermensch'), die Auswahlfelder arbeiten seit dem Personen-
           register mit IDs. Ohne Angleichung stünde in jeder Fallzeile „max mustermensch
           (nicht in Liste)" (adversariale Prüfrunde 30.08.). */
        (window.caseRegistry||[]).forEach(function(r){
          try{
            var cd=r.state&&r.state.caseData;if(!cd)return;
            if(String(cd.rechtlicherBetreuer||'').toLowerCase()==='max mustermensch')cd.rechtlicherBetreuer='demo-pers-1';
          }catch(_e2){}
        });
        if(typeof saveCaseRegistry==='function')saveCaseRegistry();
      }catch(_e){}
      /* Faelle in die Registry - Kennung wie die App selbst (Name+Az.). */
      const registry=(paket.faelle||[]).map(function(f){
        let kennung='';
        try{if(typeof window.caseIdentityOf==='function')kennung=window.caseIdentityOf(f.state)||'';}catch(_e){}
        /* Beschriftung mit DERSELBEN Funktion wie die Anwendung: updateActiveCaseSnapshot
           überschreibt entry.label beim Verlassen eines Falls mit caseLabelOf(state)
           („Vorname Nachname (Az.)"). Ohne das trug der Fallwechsler zwei Formate
           nebeneinander - je nachdem, ob ein Fall schon einmal offen war (Nutzerfund
           30.08.2026). */
        let beschriftung=f.label;
        try{if(typeof window.caseLabelOf==='function')beschriftung=window.caseLabelOf(f.state)||f.label;}catch(_e){}
        return {id:kennung||f.label,label:beschriftung,fileNumber:f.fileNumber||'',
                state:f.state,masterArchive:null,addressArchive:null,lastActiveAt:Date.now()};
      });
      window.caseRegistry=registry;
      try{if(typeof saveCaseRegistry==='function')saveCaseRegistry();}catch(_e){}
      /* Kontaktmonitor (adversariale Prüfrunde 30.08.): Das Paket liefert die office_json-Form
         {entries:[…]} mit den SERVER-Fallkennungen. Lokal erwartet kmStoreLoad() ein ARRAY,
         und der Abgleich läuft über die Registry-Kennung. Ohne beides fiel der ganze Bestand
         weg und alle fünf Fälle standen auf dem 90-Tage-Standard statt auf ihrem gepflegten
         Rhythmus. Verbindung ist das Fall-Label (beide Seiten durchlaufen dieselbe
         Verfremdung). Muss NACH dem Registry-Bau stehen. */
      try{
        const kmRoh=(b.kontaktmonitor&&Array.isArray(b.kontaktmonitor.entries))?b.kontaktmonitor.entries
                   :(Array.isArray(b.kontaktmonitor)?b.kontaktmonitor:[]);
        /* Zuordnung über den NACHNAMEN statt über das volle Label: Die Registry trägt
           „Vorname Nachname (Az.)", der Monitor-Bestand „Nachname, Vorname" - ein Vergleich
           ganzer Zeichenketten träfe nie. */
        const nachname=function(t){
          const roh=String(t||'').replace(/\s*\([^)]*\)\s*$/,'').trim();
          return (roh.indexOf(',')>=0?roh.split(',')[0]:roh.split(/\s+/).pop()).trim().toLowerCase();
        };
        const nachLabel=new Map(registry.map(function(r){return [nachname(r.label),r.id];}));
        window.bueroLocal.kontaktmonitor=kmRoh.map(function(e){
          const ziel=nachLabel.get(nachname(e&&e.caseLabel));
          return ziel?Object.assign({},e,{caseId:ziel}):e;
        });
        if(typeof saveBueroLocal==='function')saveBueroLocal();
      }catch(_e){}
      /* Online-Grundlage (Nutzerentscheid 30.08., 4. Runde): Die Modul-Fallwechsler (Adressbuch,
         Handkasse, Gesundheit, Genehmigungen, Wohnen, Fähigkeiten, Archiv-/Versand-Modale) lesen
         window.__onlineCaseCache und wechseln über __onlineCaseSync.open. Die Vorführung füllt
         den Cache aus der RAM-Registry und hängt open() auf switchToCase um - dieselbe Tür,
         durch die sonst der Server-Fall käme. __activeServerCaseId bleibt bewusst leer
         (daran hängen echte Server-Schreibwege). */
      try{
        window.__onlineCaseCache=new Map(registry.map(function(r){return [r.id,{label:r.label,fileNumber:r.fileNumber||'',data:r.state,loadedAt:Date.now()}];}));
        if(window.__onlineCaseSync)window.__onlineCaseSync.open=async function(id){
          const ziel=(window.caseRegistry||[]).find(function(r){return String(r.id)===String(id);});
          if(!ziel){try{toast('Vorführfall nicht gefunden.')}catch(_e){}return;}
          if(typeof window.switchToCase==='function')window.switchToCase(ziel.id);
        };
        /* Sidebar-Einträge Datenadministration/Fälle/Fallarchiv wie online zeigen - der
           appLoginReady-Zeichner überspringt die Demo (mode!=='online'). */
        if(window.__renderOnlineCasesPanel)setTimeout(function(){try{window.__renderOnlineCasesPanel();}catch(_e){}},600);
      }catch(_e){}
      window.__startWizardHadCaseAtBoot=true;
    }catch(fehler){
      try{alert('Das Vorführpaket konnte nicht geladen werden: '+(fehler&&fehler.message||fehler));}catch(_e){}
    }
    /* Die veröffentlichte Datei startet ohne Bürologo. Für die Vorführung wird die
       Mustermensch-Marke deshalb bei Bedarf neu angelegt und in bereits vorhandenen Ablegern
       aktualisiert (Hero, Tagesüberblick, Boot-Abdeckung). */
    try{
      var demoMarke='data:image/svg+xml;utf8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 240"><rect width="420" height="240" fill="#ffffff"/><rect x="14" y="14" width="10" height="212" fill="#c9d5de"/><text x="44" y="58" font-family="Helvetica,Arial,sans-serif" font-size="21" font-weight="bold" fill="#17435f">Max Mustermensch</text><text x="44" y="80" font-family="Helvetica,Arial,sans-serif" font-size="13" fill="#333333">Rechtliche Betreuungen</text><text x="44" y="98" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#555555">post@betreuungsbuero-mustermensch.de</text><rect x="30" y="116" width="366" height="36" fill="#1f4e78"/><text x="386" y="140" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="17" font-weight="bold" fill="#ffffff">Betreuungsbüro Mustermensch</text><text x="44" y="192" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#333333">Musterstraße 1</text><text x="44" y="210" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#333333">12345 Musterstadt</text><text x="386" y="192" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#333333">01234/567890</text><text x="386" y="210" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="#333333">eBO</text></svg>');
      /* appLoginReady lädt das lokale Büroprofil anschließend erneut. Die Marke deshalb auch
         dort ablegen, damit der normale Profilabgleich sie nicht als „fehlendes Logo" entfernt. */
      if(window.bueroLocal&&window.bueroLocal.officeProfile)window.bueroLocal.officeProfile.logoDataUrl=demoMarke;
      ['workspaceBrandSource','heroLogo'].forEach(function(id){
        var host=document.getElementById(id);if(!host)return;
        var img=host.querySelector('img');if(!img){img=document.createElement('img');host.replaceChildren(img);}
        img.src=demoMarke;img.alt='Betreuungsbüro Mustermensch';
      });
      document.querySelectorAll('#startTodayBrandLogo img,#loginGateAppBootMark img,.brand img').forEach(function(img){img.src=demoMarke;img.alt='Betreuungsbüro Mustermensch';});
    }catch(_marke){}
    revealStartPageIfNotInWorkspace();
    showBadge(user,'demo');
    try{window.dispatchEvent(new CustomEvent('appLoginReady',{detail:{user:user,mode:'local',demo:true}}));}catch(_e){}
    finishVisualBoot(visualBoot,'local');
    /* Ersten Fall oeffnen - wie der Aussendienst-Lader: das Zuruecksichern des (leeren)
       Vorzustands wird fuer diesen ersten Wechsel ausgesetzt. */
    setTimeout(function(){
      try{
        const erster=(window.caseRegistry||[])[0];
        if(erster&&typeof window.switchToCase==='function'){
          const sichern=window.updateActiveCaseSnapshot;
          try{window.updateActiveCaseSnapshot=function(){};window.switchToCase(erster.id);}
          finally{window.updateActiveCaseSnapshot=sichern;}
        }
      }catch(_e){}
    },400);
  }

  function onNoServer(){
    window.__appMode='local';
    window.__currentUser=null;
    window.__officeCredentials=null;
    const visualBoot=beginVisualBoot('local');
    revealStartPageIfNotInWorkspace();
    // War bisher vergessen: onLoggedIn() dispatcht appLoginReady (siehe dort), dieser reine
    // No-Server-Fallback-Pfad aber nicht - dadurch installierten sich Finanzen/Ausgangsrechnungen/
    // Fahrtkostennachweis/Betreuungsübersicht/etc. beim direkten Öffnen der Datei ohne laufenden
    // Server gar nicht erst. mode:'local' sorgt dafür, dass alle online-only-Rechteprüfungen in den
    // jeweiligen Listenern (z.B. installFinanceMenu, siehe dort) korrekt übersprungen werden.
    try{window.dispatchEvent(new CustomEvent('appLoginReady',{detail:{user:null,mode:'local'}}))}catch(_e){}
    finishVisualBoot(visualBoot,'local');
  }

  function showLoginForm(prefillError){
    /* Rueckkehr aus einer Demo-Sitzung (30.08.2026): Ohne Sitzung, aber mit aktivem
       RAM-Tausch, wuerde ein ECHTER Login jetzt im Wegwerf-Speicher landen und beim
       naechsten Neuladen alles verlieren. Deshalb: Marker loeschen, einmal neu laden -
       danach zeigt dieselbe Stelle das Formular mit echtem Speicher. */
    if(window.__demoSpeicherAktiv){
      try{if(window.__demoMarkerLoeschen)window.__demoMarkerLoeschen();}catch(_e){}
      location.reload();
      return;
    }
    let selectedMode='online';
    let selectedTheme=window.AppTheme?window.AppTheme.getState().preference:'light';
    let themeTouched=false;
    overlay.innerHTML=
      '<div class="login-gate-card">'+
        '<h1>Anmeldung</h1>'+
        '<p class="login-gate-sub">Bitte melde dich an und wähle den Modus. Bei falschem Modus für dein Konto erhältst du eine Fehlermeldung und kannst umschalten.</p>'+
        '<form id="loginGateForm">'+
          '<div class="login-gate-field"><label for="loginGateUsername">Nutzername</label><input id="loginGateUsername" type="text" autocomplete="username" required></div>'+
          '<div class="login-gate-field"><label for="loginGatePassword">Passwort</label><input id="loginGatePassword" type="password" autocomplete="current-password" required></div>'+
          '<div class="login-gate-mode-row">'+
            '<button type="button" class="login-gate-mode-btn" data-mode="local" aria-pressed="false">Lokal-Modus</button>'+
      /* Demo-Modus (30.08.2026): erscheint nur, wenn der Admin ihn eingeschaltet hat - die
         Login-Seite fragt das sitzungsfrei ueber /api/setup/state ab (siehe unten). */
      '<button type="button" class="login-gate-mode-btn" data-mode="demo" aria-pressed="false" style="display:none" data-login-demo-btn>Demo</button>'+
            '<button type="button" class="login-gate-mode-btn" data-mode="online" aria-pressed="true">Online-Modus</button>'+
          '</div>'+
          '<div class="login-gate-theme-label">Darstellung</div>'+
          '<div class="login-gate-mode-row login-gate-theme-row">'+
            '<button type="button" class="login-gate-mode-btn" data-login-theme="light" aria-pressed="'+String(selectedTheme==='light')+'">Hell</button>'+
            '<button type="button" class="login-gate-mode-btn" data-login-theme="dark" aria-pressed="'+String(selectedTheme==='dark')+'">Dunkel</button>'+
          '</div>'+
          '<button type="submit" class="login-gate-submit">Anmelden</button>'+
          '<div id="loginGateErrorBox"></div>'+
        '</form>'+
        '<div class="login-gate-forgot"><button type="button" id="loginGateForgotLink" class="login-gate-forgot-link">Passwort vergessen?</button></div>'+
      '</div>';
    const form=overlay.querySelector('#loginGateForm');
    const errorBox=overlay.querySelector('#loginGateErrorBox');
    const submitBtn=overlay.querySelector('.login-gate-submit');
    overlay.querySelectorAll('.login-gate-mode-btn[data-mode]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        selectedMode=btn.dataset.mode;
        overlay.querySelectorAll('.login-gate-mode-btn[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
      });
    });
    overlay.querySelectorAll('[data-login-theme]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        selectedTheme=btn.dataset.loginTheme;
        themeTouched=true;
        overlay.querySelectorAll('[data-login-theme]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
        window.AppTheme?.setPreference(selectedTheme,{persist:false});
      });
    });
    /* Demo-Modus (30.08.2026): Sichtbarkeit des dritten Knopfs kommt vom Server-Schalter.
       KEIN Kontenhinweis auf der Anmeldeseite (Nutzerauftrag 30.08. abends): Zugangsdaten
       gehören nicht auf eine öffentlich erreichbare Seite - sie stehen in den Einstellungen
       unter „Demo-Modus", also dort, wo sie ohnehin nur die Administration sieht. */
    (function(){
      const demoBtn=overlay.querySelector('[data-login-demo-btn]');
      if(!demoBtn)return;
      fetch('/api/setup/state',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(d=>{
        if(d&&d.demoErlaubt)demoBtn.style.display='';
      }).catch(()=>{});
    })();
    if(prefillError){
      errorBox.innerHTML='<div class="login-gate-error"></div>';
      errorBox.firstChild.textContent=prefillError;
    }
    overlay.querySelector('#loginGateForgotLink').addEventListener('click',()=>showForgotPasswordForm());
    form.addEventListener('submit',async(e)=>{
      e.preventDefault();
      const username=overlay.querySelector('#loginGateUsername').value.trim();
      const password=overlay.querySelector('#loginGatePassword').value;
      if(!username||!password)return;
      submitBtn.disabled=true;
      submitBtn.textContent='Anmelden…';
      errorBox.innerHTML='';
      try{
        const res=await fetch('/api/login',{
          method:'POST',
          credentials:'same-origin',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({username,password,mode:selectedMode})
        });
        const data=await res.json().catch(()=>({}));
        if(res.ok){
          if(themeTouched&&data.user){
            data.user.themePreference=selectedTheme;
            data.user.themeScheduleEnabled=false;
          }
          onLoggedIn(data.user,data.mode,data);
          if(themeTouched&&window.AppTheme){
            try{await window.AppTheme.save();}
            catch(err){toast(err?.message||'Darstellung konnte nicht gespeichert werden.');}
          }
        }else{
          errorBox.innerHTML='<div class="login-gate-error"></div>';
          errorBox.firstChild.textContent=data.error||'Anmeldung fehlgeschlagen.';
          submitBtn.disabled=false;
          submitBtn.textContent='Anmelden';
        }
      }catch(_networkError){
        errorBox.innerHTML='<div class="login-gate-error"></div>';
        errorBox.firstChild.textContent='Server nicht erreichbar. Bitte später erneut versuchen.';
        submitBtn.disabled=false;
        submitBtn.textContent='Anmelden';
      }
    });
  }

  // "Passwort vergessen": sendet nur den Nutzernamen, kein Passwort noetig - der Server legt
  // dazu einen als Warnung markierten Audit-Log-Eintrag an, den ein Admin im Admin-Panel sieht.
  // Kein tatsaechlicher Nachrichtenversand (die App hat keine eigene Mail-Infrastruktur fuer
  // Nutzerkonten), siehe server/routes/auth.js.
  function showForgotPasswordForm(){
    overlay.innerHTML=
      '<div class="login-gate-card">'+
        '<h1>Passwort vergessen</h1>'+
        '<p class="login-gate-sub">Bitte Nutzernamen eingeben. Der Admin wird benachrichtigt und kann das Passwort zurücksetzen.</p>'+
        '<form id="loginGateForgotForm">'+
          '<div class="login-gate-field"><label for="loginGateForgotUsername">Nutzername</label><input id="loginGateForgotUsername" type="text" autocomplete="username" required></div>'+
          '<button type="submit" class="login-gate-submit">Admin benachrichtigen</button>'+
          '<div id="loginGateForgotErrorBox"></div>'+
        '</form>'+
        '<div class="login-gate-forgot"><button type="button" id="loginGateBackLink" class="login-gate-forgot-link">Zurück zur Anmeldung</button></div>'+
      '</div>';
    const form=overlay.querySelector('#loginGateForgotForm');
    const errorBox=overlay.querySelector('#loginGateForgotErrorBox');
    const submitBtn=overlay.querySelector('.login-gate-submit');
    overlay.querySelector('#loginGateBackLink').addEventListener('click',()=>showLoginForm());
    form.addEventListener('submit',async(e)=>{
      e.preventDefault();
      const username=overlay.querySelector('#loginGateForgotUsername').value.trim();
      if(!username)return;
      submitBtn.disabled=true;
      submitBtn.textContent='Wird gesendet…';
      errorBox.innerHTML='';
      try{
        const res=await fetch('/api/forgot-password',{
          method:'POST',
          credentials:'same-origin',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({username})
        });
        const data=await res.json().catch(()=>({}));
        if(res.ok){
          errorBox.innerHTML='<div class="login-gate-error" style="background:#eef7f0;border-color:#9fcaa8;color:#1f5c33"></div>';
          errorBox.firstChild.textContent=data.message||'Falls dieser Nutzername existiert, wurde der Admin benachrichtigt.';
          form.querySelector('input').value='';
        }else{
          errorBox.innerHTML='<div class="login-gate-error"></div>';
          errorBox.firstChild.textContent=data.error||'Anfrage fehlgeschlagen.';
        }
      }catch(_networkError){
        errorBox.innerHTML='<div class="login-gate-error"></div>';
        errorBox.firstChild.textContent='Server nicht erreichbar. Bitte später erneut versuchen.';
      }finally{
        submitBtn.disabled=false;
        submitBtn.textContent='Admin benachrichtigen';
      }
    });
  }

  /* Aussendienst-Datei: kein Server, keine Anmeldung - direkt in den Lokalmodus. Ohne diese
     Abkuerzung liefe der Aufruf ins Leere und der Nutzer saehe erst nach dem Netzwerk-Zeitablauf
     etwas; unter file:// erzeugt er ausserdem eine irrefuehrende Fehlermeldung in der Konsole. */
  if(window.__adSnapshotId){
    onNoServer();
  }else{
  fetch('/api/me',{credentials:'same-origin'})
    .then(res=>res.json().then(data=>({status:res.status,data})))
    .then(({status,data})=>{
      if(status===200)onLoggedIn(data.user,data.mode,data);
      else showLoginForm();
    })
    .catch(()=>onNoServer());
  }
})();
