
/* ============================================================================
   AUSSENDIENST — EINSTELLUNGEN AUSDÜNNEN
   ----------------------------------------------------------------------------
   Regel: zeigen, was ohne Server wirkt; ausblenden, was den Server zwingend braucht
   und unterwegs nur Funktion vortäuscht.

   Der dringlichste Punkt ist NICHT die Optik: „Abmelden" muss weg. Die Außendienst-Datei
   hält ihren Stand im Arbeitsspeicher (Safari gibt `file://`-Seiten keinen Browserspeicher);
   ein Abmelden lädt neu und vernichtet damit die Arbeit eines ganzen Hausbesuchs. Das ist
   ein Datenverlust-Risiko, kein Schönheitsfehler.

   KI-Einträge hängen daran, ob beim Export ein KI-Zugang mitgegeben wurde — ohne Schlüssel
   führen sie ins Leere.
   ============================================================================ */
(function () {
  'use strict';
  if (!window.__adSnapshotId) return;   /* im Büro bleibt alles, wie es ist */

  /* Wurde ein KI-Zugang mitgegeben? Der Export befüllt diesen Block nur bei Auswahl. */
  var kiDabei = (function () {
    try {
      var n = document.getElementById('embeddedAIConfig');
      var t = String((n && n.textContent) || '').trim();
      return !!t && t !== '{}' && t !== 'null';
    } catch (_e) { return false; }
  })();

  /* Stabile Anker (eigene data-Attribute).
     Aufgeräumt am 30.08.2026 (Nutzerentscheid): Vorher standen hier NEUN einzelne
     data-user-menu-*-Einträge (Einstellungen, Admin, Passwort, Theme, Abmelden, …).
     Die AD-Datei baut das Nutzer-Menü aber gar nicht (onNoServer -> kein showBadge) -
     alle neun liefen ins Leere. Statt sie zu streichen und das Netz zu verlieren
     (läuft die Datei je NEBEN einer Server-Sitzung über http, entstünde das Menü
     doch - samt Abmelden, das ungesicherte Arbeit vernichtet), fällt jetzt die
     GANZE Karte: ein Anker deckt alle heutigen und künftigen Einträge ab. */
  var WEG_ATTR = [
    'data-user-menu',                /* das komplette Nutzer-Menü – deckt alle Einträge ab */
    'data-mail-settings-menu',       /* Mail-Konten        – Server */
    'data-map-settings-menu',        /* Karten-Schlüssel   – braucht Internet */
    'data-online-forms-menu',        /* Online-Formulare   – braucht Internet */
    'data-case-admin-menu',          /* Datenadministration – Server-Fallliste */
    'data-inbox-menu',               /* Posteingang – Nutzerentscheid 30.08.2026: unterwegs entbehrlich */
    'data-quali-menu',               /* Qualifikationsmanager – Nutzerentscheid 30.08.2026: dito */
    'data-dok-settings-menu',        /* Datei-Explorer-Einstellungen – reine Server-Verwaltung */
    'data-bank-settings-menu'        /* Banking-Einstellungen – reine Server-Verwaltung */
  ];

  /* Einträge der Einstellungsliste tragen keine eigenen Attribute — hier über die
     Beschriftung. Bewusst eng gefasst und auf die Seitenleiste beschränkt. */
  var WEG_TEXT = [
    'Fälle',                            /* Fallliste = zweiter Weg, den Fall zu wechseln */
    'Fallarchiv',                       /* archivierte Fälle liegen auf dem Server */
    'Online-Formulare',                 /* braucht Internet (Rückfall, falls ohne Anker) */
    'Datenadministration',              /* zweiter Weg, den Fall zu wechseln */
    'Export- und Versandkonten',        /* Versand läuft über den Server */
    'Kalender, Aufgaben & Kontakte',    /* CalDAV/Graph-Verbindungen */
    'Zu Online-Modus wechseln',
    'Zu Lokal-Modus wechseln'
  ];
  /* Ohne eingebetteten KI-Zugang faellt der KI-Eintrag der Seitenleiste weg.
     „Promptbibliothek" stand hier bis 30.08.2026 mit drin und konnte NIE greifen: Der einzige
     Knopf dieses Namens sitzt IM KI-Dialog, und der Durchgang unten laesst den Modal-Bereich
     bewusst unangetastet (sonst verschwaenden Schaltflaechen in Dialogen). Ein Eintrag, der
     bauartbedingt wirkungslos ist, gehoert nicht in die Liste - er verleitet dazu, spaeter die
     Modal-Ausnahme zu „reparieren" und dabei Kollateralschaden anzurichten. */
  var WEG_TEXT_OHNE_KI = ['KI-Direktverbindung'];

  /* Was ausdrücklich bleibt — steht hier, damit die Absicht dokumentiert und prüfbar ist.
     Zwei Einträge sind am 30.08.2026 herausgeflogen, weil die Liste von der Wirklichkeit
     abgedriftet war (sie erzwingt nichts, deshalb fiel es nie auf):
     • „Sicherung" — wird unterwegs an ZWEI Stellen bewusst ausgeblendet (Ausblend-CSS über
       data-backup-menu und der Kompat-Durchgang, der sie mit dem Grund
       'aussendienst-ohne-sicherung' markiert). Richtig so: Ein Sicherungs-ZIP im Feld erweckte
       den Eindruck, die Arbeit sei gesichert - der Rückweg ins Büro ist aber allein die
       Änderungsdatei über „Zwischenstand sichern".
     • „Dateinamen-Vorlagen" — ein Bedienelement dieses Namens gibt es nirgends; die echten
       Export-Vorlagen sitzen in der Karte „Export- und Versandkonten", und die steht in
       WEG_TEXT. Unterwegs werden keine Dateinamen bearbeitet; Exporte nutzen die mitgereisten
       Einstellungen weiter.
     Ein Test wacht seit dem 30.08. darüber, dass hier nichts steht, was anderswo entfernt wird
     (server/tests/aussendienst-aufraeumer.test.cjs). */
  var BLEIBT = ['Bürostammdaten', 'Systemdiagnose'];
  window.__adEinstellungenBleibt = BLEIBT;

  function text(el) {
    return String(el.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function wegDamit(el, grund) {
    if (el.getAttribute('data-ad-weg')) return false;
    el.setAttribute('data-ad-weg', grund);
    el.style.display = 'none';
    return true;
  }

  function durchgang() {
    try {
      /* Nach Attribut – überall, die Anker sind eindeutig. */
      WEG_ATTR.forEach(function (a) {
        var t = document.querySelectorAll('[' + a + ']');
        for (var i = 0; i < t.length; i++) wegDamit(t[i], 'server');
      });

      /* Nach Beschriftung.
         VORHER auf `#startSidebar, .sidebar-bottom, [data-user-menu]` eingeschränkt — und genau
         daran ist es gescheitert: Im Praxistest blieb der ganze Block wirkungslos, weil die
         Einstellungs-Einträge dort nicht liegen. Die Annahme über den Aufbau war der Fehler,
         nicht die Erkennung. Jetzt wird das ganze Dokument durchgesehen; ausgenommen ist nur
         der Modal-Bereich, damit Schaltflächen IN Dialogen unangetastet bleiben (dort steht
         z. B. „Zur Datenadministration →", das ohnehin anders heißt). */
      var knoepfe = document.querySelectorAll('button, a, summary');
      var labels = WEG_TEXT.concat(kiDabei ? [] : WEG_TEXT_OHNE_KI);
      {
        for (var k = 0; k < knoepfe.length; k++) {
          try { if (knoepfe[k].closest && knoepfe[k].closest('#modal')) continue; } catch (_e) {}
          var t2 = text(knoepfe[k]);
          /* Zähler-Badge am Ende abziehen: „Fälle 4" ist derselbe Eintrag wie „Fälle". */
          var kern = t2.replace(/\s*\d+\s*$/, '').trim();
          for (var l = 0; l < labels.length; l++) {
            var kurz = labels[l].length <= 12;
            if (kurz ? (kern === labels[l])
                     : (t2 === labels[l] || t2.indexOf(labels[l]) === 0)) {
              wegDamit(knoepfe[k], 'server');
              break;
            }
          }
        }
      }

      /* Icon „In neuem Fenster öffnen": Ein zweites Fenster der Außendienst-Datei bekäme
         seinen EIGENEN Arbeitsspeicher (Block 2a ersetzt localStorage) - es würde also
         nichts teilen und beim Schließen stillschweigend Arbeit verlieren. Unterwegs weg. */
      var solo = document.querySelectorAll('.mx-nav-solo,.mx-nav-mini[title="In neuem Fenster öffnen"]');
      for (var s2 = 0; s2 < solo.length; s2++) wegDamit(solo[s2], 'kein-zweitfenster');

      /* Diagnose: Beim ersten Anlauf lief der Block ins Leere, ohne dass man es sehen konnte.
         Die Bilanz macht das nachprüfbar (`window.__adEinstellungenBilanz` in der Konsole). */
      window.__adEinstellungenBilanz = { versteckt: document.querySelectorAll('[data-ad-weg]').length };
    } catch (e) { window.__adEinstellungenFehler = String((e && e.message) || e); }
  }

  /* Der frühere Erklärsatz IM Nutzer-Menü (hinweisSetzen) ist mit dem Menü selbst
     entfallen - er konnte ohnehin nie erscheinen, weil die AD-Datei das Menü nicht baut.
     Die Erklärung unterwegs leistet die „… Menüeinträge fehlt"-Schaltfläche der Leiste. */

  var laeuft = false;
  function anstossen() {
    if (laeuft) return;
    laeuft = true;
    setTimeout(function () { laeuft = false; durchgang(); }, 60);
  }
  window.__adEinstellungenLauf = durchgang;   /* für die Prüfung */

  try {
    new MutationObserver(anstossen).observe(document.documentElement, { childList: true, subtree: true });
  } catch (_e) {}
  setTimeout(durchgang, 400);
  setTimeout(durchgang, 1500);
})();
