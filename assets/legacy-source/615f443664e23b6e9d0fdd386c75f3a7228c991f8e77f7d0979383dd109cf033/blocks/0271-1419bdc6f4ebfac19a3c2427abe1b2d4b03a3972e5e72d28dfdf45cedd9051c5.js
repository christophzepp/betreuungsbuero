
(function(){
  function globalServiceSettingsDirty(){
    const el=document.getElementById('globalSimpleFaxUsername');
    if(!el||typeof getExportGlobal!=='function')return false;
    const g=getExportGlobal();
    const val=id=>document.getElementById(id)?.value||'';
    const cur={
      simpleFaxUsername:val('globalSimpleFaxUsername'),simpleFaxPassword:val('globalSimpleFaxPassword'),
      simpleFaxLoginUrl:val('globalSimpleFaxLoginUrl'),simpleFaxInboxUrl:val('globalSimpleFaxInboxUrl'),
      simpleFaxComposeUrl:val('globalSimpleFaxComposeUrl'),eboUsername:val('globalEboUsername'),
      eboPassword:val('globalEboPassword'),eboLoginUrl:val('globalEboLoginUrl'),eboInboxUrl:val('globalEboInboxUrl')
    };
    return Object.keys(cur).some(k=>(g[k]||'')!==cur[k]);
  }
  document.addEventListener('keydown',function(e){
    if(e.key!=='Escape')return;
    const modal=document.getElementById('modal');
    if(!modal||modal.classList.contains('hidden'))return;
    const body=document.getElementById('modalBody');
    const title=document.getElementById('modalTitle')?.textContent.trim()||'';

    if(body?.querySelector('.case-chat-shell')){e.preventDefault();closeCaseChat();return}

    /* Falldokumentation (Modulansicht .fd-shell und Eintragsformular): Escape geht an die Fassade des
       Doku-Blocks – Schutzabfrage, Formular-Abbruch, Bildansicht/Menü, sonst Schließen (immer nur die
       oberste Ebene). Muss VOR dem Adressbuch-Zweig stehen, weil das Formular dessen Rasterklasse nutzt. */
    if(body?.querySelector('.fd-shell,.doku-entry-form-shell-v170')&&typeof window.__dokuEscape==='function'){e.preventDefault();window.__dokuEscape();return}

    /* Kontakte, die bereits gespeichert wurden (auch wenn noch nicht ins Adressverzeichnis-Excel
       übernommen), liegen weiterhin im Fallzustand vor und lassen sich jederzeit über die
       Sicherung in der Seitenleiste (Datensicherung als JSON/Adressverzeichnis-Excel) sichern.
       Das Adressbuch ist daher immer per ESC schließbar. */
    if(body?.querySelector('.addressbook-list, .addressbook-editor-grid')){
      e.preventDefault();
      closeModal();return;
    }

    if(title==='Export- und Versandkonten'){
      e.preventDefault();
      if(globalServiceSettingsDirty()){toast('Bitte zuerst die Export- und Versandkonten speichern oder die Änderungen verwerfen.');return}
      closeModal();return;
    }

    /* Export erfolgt über das Sicherungsmenü, nicht über diese Ansicht - offene Excel-Übernahmen
       gehen beim Schließen daher nicht verloren. Immer per ESC schließbar. */
    if(title==='Export- und Versandhistorie'){e.preventDefault();closeModal();return}

    /* Archiv speichert jede Aktion (Stern, Löschen, Übernehmen) sofort, es gibt keinen
       ungespeicherten Entwurfszustand – daher hier immer schließbar. */
    if(title==='Archivierte Formulare'){e.preventDefault();closeModal();return}

    /* Duplikate-/Zusammenführen-Menü: ESC kehrt ins ADRESSBUCH zurück (schließt nur das Merge-Menü, nicht
       das ganze Adressbuch). Ein weiteres ESC im Adressbuch schließt dann wie überall alles. */
    if(title==='Duplikate & Kontakte zusammenführen'){e.preventDefault();window.__baBack=null;if(typeof window.showImportedAddressbook==='function')window.showImportedAddressbook();else closeModal();return}

    /* E-Mail-Postfach (Nutzerwunsch): Escape schließt in den Untermenüs nur bis zur Hauptansicht
       (Liste); erst auf der Hauptansicht wird das Postfach geschlossen. */
    if(title==='E-Mail'){e.preventDefault();if(typeof window.__mxEsc==='function'&&window.__mxEsc())return;closeModal();return}

    /* Alle übrigen Dialoge (Dokumenteninformationen/Export- und Sendemenüs je Dokument,
       Bestätigungsdialoge nach dem Export, KI-Direktverbindung usw.) sind jederzeit
       unproblematisch per ESC schließbar. */
    e.preventDefault();
    closeModal();
  });
})();
