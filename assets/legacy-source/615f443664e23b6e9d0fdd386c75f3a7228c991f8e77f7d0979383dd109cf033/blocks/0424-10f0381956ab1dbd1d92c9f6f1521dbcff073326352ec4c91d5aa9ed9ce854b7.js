
/* ============================================================================
   AUSSENDIENST — NUR EIN FALLWECHSLER
   ----------------------------------------------------------------------------
   Unterwegs soll der Fall AUSSCHLIESSLICH über die Leiste unten gewechselt werden.
   Jedes Modul bringt aber seinen eigenen Fall-Wähler mit (Falldokumentation, Aufgaben,
   Fristen, Kontaktmonitor, Handkasse, Gesundheit …) — im Stress beim Klienten ist das
   eine Fehlerquelle: Man ändert den Fall im Modul und schreibt anschließend in die
   falsche Akte.

   ERKANNT WIRD STRUKTURELL, nicht über eine Liste von Element-Kennungen: Ein Auswahlfeld
   gilt als Fall-Wähler, wenn mindestens eine seiner Optionen eine bekannte Fall-Kennung
   trägt oder die Beschriftung eines mitgereisten Falls zeigt. Eine gepflegte Kennungsliste
   wäre in dieser Anwendung schon nach dem nächsten Modul veraltet.

   BEHANDLUNG: Das Feld wird auf den aktiven Fall gestellt, ausgeblendet und durch den
   Fallnamen als Text ersetzt. Bewusst NICHT gelöscht — Modulcode liest teilweise
   `feld.value`; ein entferntes Feld würde Folgefehler auslösen.
   ============================================================================ */
(function () {
  'use strict';
  if (!window.__adSnapshotId) return;   /* nur in der Außendienst-Datei */

  var HINWEIS = 'Im Außendienst wird der Fall nur unten in der Leiste gewechselt.';

  function reg() { return window.caseRegistry || []; }

  function aktiverFall() {
    var id = String(window.__adFallAktuell || '');
    if (id) return id;
    var r = reg()[0];
    return r ? String(r.id || '') : '';
  }
  function beschriftung(id) {
    var t = reg().find(function (e) { return e && String(e.id) === String(id); });
    return (t && t.label) || 'Aktueller Fall';
  }

  /* Ist das ein Fall-Wähler? */
  function istFallWahl(sel) {
    var r = reg();
    if (!r.length || !sel.options || !sel.options.length) return false;
    var ids = {}, namen = {};
    r.forEach(function (e) {
      if (e && e.id) ids[String(e.id)] = 1;
      if (e && e.label) namen[String(e.label).trim().toLowerCase()] = 1;
    });
    for (var i = 0; i < sel.options.length; i++) {
      var v = String(sel.options[i].value || '').trim();
      var t = String(sel.options[i].textContent || '').trim().toLowerCase();
      if (v && ids[v]) return true;
      if (t && namen[t]) return true;
      /* Bereichsfilter tragen KEINE Fall-Kennung als Wert, sondern Platzhalter wie `self`
         oder `__all__` (Fristen, Kontaktmonitor). Sie waren deshalb durchgerutscht — erkannt
         wird jetzt die Beschriftung. „Alle Fälle (büroweit)" zählt mit, deshalb kein Gleichheits-
         vergleich, sondern Anfang. */
      if (/^aktueller fall/.test(t) || /^alle fälle/.test(t) || /\(aktueller fall\)/.test(t)) return true;
    }
    return false;
  }

  /* Welche Option steht für „der aktuelle Fall"? Erst die echte Kennung, sonst der Platzhalter. */
  function optionFuerAktiven(sel, aktiv) {
    var i, o;
    for (i = 0; i < sel.options.length; i++) if (String(sel.options[i].value) === aktiv) return sel.options[i];
    for (i = 0; i < sel.options.length; i++) {
      o = sel.options[i];
      if (/^aktueller fall/.test(String(o.textContent || '').trim().toLowerCase())) return o;
    }
    return null;
  }

  function festsetzen(sel) {
    if (sel.getAttribute('data-ad-fallfest')) return false;
    /* Der Wähler der Leiste ist genau der, der bleiben soll. */
    if (sel.id === 'adFallWahl') return false;
    if (!istFallWahl(sel)) return false;

    var aktiv = aktiverFall();
    /* Auf den aktiven Fall stellen, BEVOR das Feld stillgelegt wird. Nur wenn nötig, sonst
       löst jedes Neuzeichnen wieder ein Ereignis aus und das Modul zeichnet endlos neu. */
    var treffer = optionFuerAktiven(sel, aktiv);
    if (treffer && String(sel.value) !== String(treffer.value)) {
      sel.value = treffer.value;
      try { sel.dispatchEvent(new Event('change', { bubbles: true })); } catch (_e) {}
    }

    sel.setAttribute('data-ad-fallfest', '1');
    sel.setAttribute('aria-hidden', 'true');
    sel.style.display = 'none';
    sel.disabled = true;

    var schild = document.createElement('span');
    schild.className = 'ad-fallfest';
    schild.setAttribute('data-ad-fallfest-schild', '1');
    schild.textContent = beschriftung(aktiv);
    schild.title = HINWEIS;
    try { sel.parentNode.insertBefore(schild, sel.nextSibling); } catch (_e) {}
    return true;
  }

  /* Die Kurzlisten in der Seitenleiste (Aufgaben, Kalender) haben einen EIGENEN Umschalter
     „Alle / Dieser Fall" — Vorgabe ist `all`. Unterwegs zeigte die Leiste damit die Aufgaben
     ALLER mitgereisten Fälle, während das Modul daneben nur den aktuellen zeigte. Beides auf
     den aktuellen Fall stellen und den Umschalter entfernen. */
  var miniGesetzt = false;
  function miniAufFallStellen() {
    if (miniGesetzt || typeof window.__miniScopeToggle !== 'function') return;
    miniGesetzt = true;
    try { window.__miniScopeToggle('todo', 'case'); } catch (_e) {}
    try { window.__miniScopeToggle('calendar', 'case'); } catch (_e) {}
  }

  var laeuft = false;
  function durchgang() {
    laeuft = false;
    try {
      var alle = document.querySelectorAll('select:not([data-ad-fallfest])');
      for (var i = 0; i < alle.length; i++) festsetzen(alle[i]);

      miniAufFallStellen();
      var um = document.querySelectorAll('.mini-scope-toggle:not([data-ad-fallfest])');
      for (var u = 0; u < um.length; u++) {
        um[u].setAttribute('data-ad-fallfest', '1');
        um[u].style.display = 'none';
      }
    } catch (_e) {}
  }
  function anstossen() {
    if (laeuft) return;
    laeuft = true;
    setTimeout(durchgang, 60);   /* zusammenfassen: Modale bauen ihr Innenleben stückweise auf */
  }

  window.__adFallSperreLauf = durchgang;   /* für die Prüfung */

  /* Module zeichnen ihre Inhalte erst beim Öffnen — ein einmaliger Lauf reicht nicht. */
  try {
    new MutationObserver(anstossen).observe(document.documentElement, { childList: true, subtree: true });
  } catch (_e) {}
  setTimeout(durchgang, 400);
  setTimeout(durchgang, 1500);
})();
