
(function(){
'use strict';
/* Nutzerwunsch: Datumsfelder in der Büroorganisation sollen dieselbe Kalenderauswahl bekommen, die
   an anderer Stelle der App bereits genutzt wird (z.B. Selbstverwaltungserklärung
   "Rechnungslegungszeitraum von/bis", SCHEMAS.self_management, renderField()-Zeile ~4259) - dort
   ein einfaches natives <input type="date">, KEIN Icon-Overlay. Genau dieses, bereits etablierte
   Muster wird hier repliziert (siehe auch AI-Interview-Kommentar "Gespeichert wird YYYY-MM-DD" fuer
   Schema-Datumsfelder - natives type=date mit ISO-Wert ist an mehreren Stellen dieser App bereits
   Konvention, nicht nur die TT.MM.JJJJ-Freitextfelder). Speicherformat der Büroorganisation-Module
   bleibt deutsch (reDatum/datum als "TT.MM.JJJJ"-String, siehe DB-Schema/Export) - die Umwandlung
   ISO<->deutsch passiert nur an der Formular-Grenze (Befuellen/Auslesen), nicht in der Datenhaltung.
   Als globaler Helfer umgesetzt, da Finanzen/Ausgangsrechnungen/Fahrtkostennachweis (drei
   unabhaengige Skriptbloecke) dieselbe Eingabe-UI brauchen. */
window.__germanDateToIso=function(german){
  const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(german||'').trim());
  return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:'';
};
window.__isoToGermanDate=function(iso){
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||'').trim());
  return m?`${m[3]}.${m[2]}.${m[1]}`:'';
};
window.__dateFieldHTML=function(id,value){
  return `<input type="date" id="${id}" value="${window.__germanDateToIso(value)}">`;
};
window.__dateFieldValue=function(id){
  const el=document.getElementById(id);
  return el?window.__isoToGermanDate(el.value):'';
};
})();
