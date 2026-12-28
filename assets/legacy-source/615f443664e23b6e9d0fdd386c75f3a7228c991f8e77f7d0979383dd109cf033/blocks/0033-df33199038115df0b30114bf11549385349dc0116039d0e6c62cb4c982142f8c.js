
// Setzt die Klasse "app-mode-online" auf <html>, sobald der Modus nach dem Login feststeht -
// wird ausschließlich von der obigen v165-nocase-usermenu-fix-Regel gebraucht, um den Online-Modus
// von der dort urspruenglich nur fuer den Lokal-Modus gedachten Sidebar-Reduktion auszunehmen.
// Nutzerentscheid 30.08.2026: Die Vorführung ZEIGT den Online-Modus - sie bekommt die Klasse
// mit. Sichtbarste Folge: der Datei-Einlese-Assistent der Startseite (step-grid) entfällt
// in der Demo genau wie im Online-Betrieb.
window.addEventListener('appLoginReady',(e)=>{
  document.documentElement.classList.toggle('app-mode-online', e.detail?.mode==='online'||e.detail?.demo===true);
});
/* Der Anzeige-Helfer window.__wieOnline() steht bewusst im ERSTEN Skriptblock der Datei
   (app-login-ready-replay-script-v1) - er wird auch aus Blöcken oberhalb dieser Stelle
   gerufen, und eine Definition erst hier wäre eine Reihenfolge-Zeitbombe. */
