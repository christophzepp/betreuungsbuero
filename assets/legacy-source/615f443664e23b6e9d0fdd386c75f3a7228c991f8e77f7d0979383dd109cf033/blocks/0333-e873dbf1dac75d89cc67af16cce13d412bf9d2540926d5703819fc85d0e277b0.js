
(function(){
'use strict';
/* Nutzerwunsch: Start-/Arbeitsseite im ONLINE-Modus mit eigenen Texten (Beschreibung, Überschrift
   des Stammdaten-Abschnitts, Untertitel, Datenschutz-Hinweis). Der LOKAL-Modus bleibt vollständig
   unverändert - die Original-Texte stehen weiter statisch im HTML und werden nur im Online-Modus
   ueberschrieben. Der Untertitel (#caseReviewIntro) wird bei jedem Stammdaten-Rendern neu gesetzt
   (siehe caseHasData()-Weiche in renderCaseReview) - dessen Online-Variante ist dort bereits
   eingebaut; hier wird zusaetzlich der Ausgangszustand (noch kein Fall geladen) gesetzt. */
const HERO='Fälle werden zentral auf dem Server verwaltet: Ein Fall wird über die Datenadministration geladen, Stammdaten und Adressverzeichnis werden geprüft und anschließend alle Formulare (z. B. Anfangsbericht, Jahresberichte, Rechnungslegung, Schlussbericht, Vergütungsantrag) in einer gemeinsamen Anwendung bearbeitet – mehrere berechtigte Nutzer können gleichzeitig arbeiten, Änderungen werden laufend synchronisiert und gespeichert. Für die Büroorganisation stehen Kalender, Aufgabenverwaltung, ein Fallarchiv und eine automatisch erstellte Betreuungsübersicht fürs Gericht bereit. Die Finanzverwaltung erfasst laufende Einnahmen und Ausgaben, Ausgangsrechnungen und Fahrtkostenerstattungen und erzeugt geprüfte PDF-Exporte für die Rechnungslegung. Optional unterstützt eine direkte KI-Verbindung offene Formularfragen, die Fallbesprechung sowie die automatische Erkennung von Rechnungen, Belegen und Kontoauszügen. Bei geeigneter Konfiguration, sorgfältiger Auswahl des Dienstes und Beachtung der datenschutzrechtlichen Anforderungen ist auch ein DSGVO-konformer Einsatz möglich.';
const HEADING='Stammdaten kontrollieren und bearbeiten';
const PRIVACY='Hinweis: Fall- und Büroorganisationsdaten (Kalender, Aufgaben, Finanzen, Bürostammdaten u. a.) werden im Online-Modus zentral auf dem Server gespeichert und stehen allen berechtigten Nutzern zur Verfügung. Änderungen werden laufend gespeichert; ein automatisches Löschen beim Schließen findet – anders als im Lokal-Modus – nicht statt.';
const INTRO_EMPTY='Laden Sie über die Datenadministration einen Fall ein, um die Stammdaten hier zu kontrollieren und zu bearbeiten.';
/* Demo-Modus (Nutzerentscheid 30.08.2026, „Demo zeigt Online"): Überschrift und Hero laufen
   mit - aber Datenschutz-Hinweis und Leerzustand bekommen EIGENE, ehrliche Sätze. Der
   Online-Wortlaut („wird zentral auf dem Server gespeichert") wäre in der Vorführung eine
   falsche Auskunft: dort bleibt alles im Wegwerf-Speicher des Tabs. */
const PRIVACY_DEMO='Hinweis: Im Demo-Modus bleiben sämtliche Änderungen nur im Arbeitsspeicher dieses Browser-Tabs. Beim Abmelden oder Neuladen ist der Ausgangsstand wiederhergestellt – gespeichert oder versendet wird nichts.';
const INTRO_EMPTY_DEMO='Öffnen Sie über den Fallwechsler oben links einen der fünf Vorführfälle, um die Stammdaten hier zu kontrollieren und zu bearbeiten.';
/* Der Online-Hero verspricht zentrale Serverspeicherung und laufende Synchronisation - in
   der Vorführung falsch (flushStammdatenSync/flushReportSync steigen bei !online aus).
   Der Absatz ist derzeit ausgeblendet, steht aber im DOM und reist in jeden Schnappschuss. */
const HERO_DEMO='Ein Vorführbetrieb zum gefahrlosen Kennenlernen: Fünf fiktive Betreuungsfälle mit Stammdaten, Terminen, Aufgaben, Fristen, Dokumenten, Übungspostfach und Finanzdaten stehen bereit; alle Formulare (Anfangsbericht, Jahresberichte, Rechnungslegung, Schlussbericht, Vergütungsantrag), die Büroorganisation und die PDF-Exporte lassen sich ausprobieren. Sämtliche Änderungen bleiben nur im Arbeitsspeicher dieses Browser-Tabs – nach dem Abmelden oder Neuladen ist der Ausgangsstand wiederhergestellt; gespeichert, synchronisiert oder versendet wird nichts. Das E-Mail-Postfach ist eine Attrappe ohne echten Versand. Nur der Nutzerchat ist echt: Wer sich in einem weiteren Fenster mit einem anderen Demo-Konto anmeldet (Demo1 bis Demo20), kann sich gegenseitig schreiben.';
function apply(){
  if(window.__appMode!=='online'&&!window.__demoModus)return;
  const demo=!!window.__demoModus;
  const hero=document.getElementById('startHeroDesc');if(hero)hero.textContent=demo?HERO_DEMO:HERO;
  const head=document.querySelector('#caseReviewHeading .case-review-heading-desktop');if(head)head.textContent=HEADING;
  const priv=document.getElementById('startPrivacyHint');if(priv)priv.textContent=demo?PRIVACY_DEMO:PRIVACY;
  // Ausgangs-Untertitel nur setzen, solange noch kein Fall geladen ist (sonst hat renderCaseReview
  // bereits die passende Online-/Demo-Variante gesetzt).
  const intro=document.getElementById('caseReviewIntro');
  if(intro&&!(typeof caseHasData==='function'&&caseHasData()))intro.textContent=demo?INTRO_EMPTY_DEMO:INTRO_EMPTY;
}
window.addEventListener('appLoginReady',apply);
// Falls appLoginReady bereits gefeuert hat, bevor dieser Block lief: direkt anwenden (idempotent).
if(window.__appMode)apply();
})();
