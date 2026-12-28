
/* ============================================================================
   AUSSENDIENST-MODUS · Etappe 2a — Speicher im Arbeitsspeicher (läuft GANZ FRÜH)
   ----------------------------------------------------------------------------
   Steht bewusst VOR dem Hauptskript: muss wirken, bevor `state=loadState()` und
   `loadBueroLocal()` zum ersten Mal lesen.

   WARUM KEIN BROWSERSPEICHER (Befund aus dem Praxistest 2026-07-21):
   Beim ersten Öffnen einer echten Außendienst-Datei brach die Einrichtung mit
   „The quota has been exceeded" ab — bei EINEM Fall. Die Messung an der
   Datenbank zeigt: der größte Fall hat 268 kB, der zweitgrößte 220 kB. Das ist
   weit unter jedem üblichen Limit. Zwei Ursachen kommen zusammen: Safari
   beschränkt den Speicher für `file://`-Seiten drastisch (teils auf null), und
   die mitkopierten Excel-Arbeitsmappen liegen als Base64 im Zustand.

   Beides ist mit Bordmitteln nicht zu umgehen — also wird der Browserspeicher
   in dieser Datei GAR NICHT benutzt. `localStorage` und `sessionStorage` werden
   durch gleichwertige Ablagen im Arbeitsspeicher ersetzt: synchron, ohne
   Mengenbegrenzung, auf jedem Rechner verfügbar. Die Anwendung merkt davon
   nichts, sie ruft weiter dieselben Methoden auf.

   Der Preis: Arbeitsspeicher überlebt kein Neuladen. Genau dagegen richten sich
   die Sicherungen in Block 2b (Warnung beim Schließen, Zwischenstand sichern,
   und wenn möglich eine Zweitschrift in IndexedDB).
   In der Büro-Datei passiert hier NICHTS.
   ========================================================================== */
(function(){
  'use strict';
  var kennung='';
  try{
    var node=document.getElementById('embeddedFieldData');
    var roh=node?String(node.textContent||'').trim():'';
    if(roh&&roh!=='{}'){
      var d=JSON.parse(roh);
      if(d&&d.kopf&&d.kopf.snapshotId)kennung=String(d.kopf.snapshotId);
      if(d&&d.kopf&&typeof d.kopf==='object')var kopf=d.kopf;   /* var: gehostet, unten gelesen */
    }
  }catch(_e){}

  window.__adSnapshotId=kennung;
  /* Nacharbeit 06.09.2026 P2 (Fund 12): AD-Kopf zur Laufzeit (ersteller = Identität in der Außendienst-
     Datei für den Fallbezug der Briefkopf-Anpassung, bkEigenBefund). In der Büro-Datei null. */
  window.__adKopf=(typeof kopf==='object'&&kopf)?kopf:null;
  /* Demo-Modus (Nutzerauftrag 30.08.2026): Auch die Vorfuehrung arbeitet mit der RAM-Ablage -
     Aenderungen verschwinden beim Neuladen, der echte Browser-Speicher des Bueros bleibt
     unberuehrt. Der Marker liegt im ECHTEN sessionStorage und wird VOR dem Tausch gelesen;
     der Loesch-Helfer behaelt eine Referenz auf das echte Objekt, damit die Login-Seite den
     Marker nach dem Abmelden entfernen kann (danach ein Neuladen -> echter Speicher). */
  var demoBoot=false;
  try{demoBoot=window.sessionStorage.getItem('betreuungsbuero.demoBoot.v1')==='1';}catch(_e){}
  if(demoBoot){
    /* __demoSpeicherAktiv wird NICHT mehr hier gesetzt, sondern erst nach geglücktem Tausch
       (ganz unten). Vorher war es ein fail-OPEN-Riegel: Schlug der Tausch fehl, hielt das
       Login-Gate die Vorführung trotzdem für vorbereitet und demoBoot schrieb das Paket in
       den ECHTEN Browser-Speicher - über die Bürostammdaten, das Adressbuch, Termine und
       Aufgaben des Büros. Der Außendienst riegelt an derselben Stelle fail-CLOSED
       (Nutzerentscheid 30.08.2026: „Start verweigern"). */
    try{
      var echtesSession=window.sessionStorage;
      /* Der ECHTE Sitzungsspeicher (nicht die Wegwerf-Ablage) - ein weiteres Fenster über
         window.open erbt ihn, ein Abmelden leert ihn. Genau das richtige Gedächtnis für
         „einmal pro Anmeldung" (Nutzerwunsch 30.08.2026 zur Willkommensnachricht). */
      window.__demoEchtesSession=echtesSession;
      window.__demoMarkerLoeschen=function(){try{echtesSession.removeItem('betreuungsbuero.demoBoot.v1');echtesSession.removeItem('betreuungsbuero.demoIntroGesehen.v1');}catch(_e){}};
    }catch(_e){}
    /* Zweitschriften/Backups (IndexedDB) haben in der Wegwerf-Vorfuehrung nichts verloren -
       typeof indexedDB === 'undefined' ist der Zustand, den die Leser bereits behandeln. */
    try{Object.defineProperty(window,'indexedDB',{value:undefined,configurable:true});}catch(_e){}
  }
  if(!kennung&&!demoBoot)return;            /* normale Büro-Datei: unverändert lassen */

  function ablage(){
    var m=Object.create(null);
    var api={
      getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null;},
      setItem:function(k,v){m[String(k)]=String(v);},
      removeItem:function(k){delete m[String(k)];},
      clear:function(){Object.keys(m).forEach(function(k){delete m[k];});},
      key:function(i){return Object.keys(m)[i]||null;}
    };
    try{Object.defineProperty(api,'length',{get:function(){return Object.keys(m).length;}});}catch(_e){}
    api.__daten=m;
    return api;
  }

  var lokal=ablage(), sitzung=ablage();
  window.__adSpeicher=lokal;

  function ersetzen(name,neu){
    try{
      Object.defineProperty(window,name,{value:neu,configurable:true,writable:true});
      return window[name]===neu;
    }catch(_e){}
    /* Rückfall: geht das Ersetzen nicht, wenigstens die Methoden umbiegen. */
    try{
      var z=window[name];
      ['getItem','setItem','removeItem','clear','key'].forEach(function(f){
        Object.defineProperty(z,f,{value:neu[f].bind(neu),configurable:true});
      });
      return true;
    }catch(e){ return false; }
  }

  var okL=ersetzen('localStorage',lokal);
  var okS=ersetzen('sessionStorage',sitzung);
  if(!okL)window.__adSpeicherFehler='localStorage konnte nicht ersetzt werden';
  else if(!okS)window.__adSpeicherFehler='sessionStorage konnte nicht ersetzt werden';
  /* Erst JETZT, und nur bei vollständigem Erfolg: Die Vorführung darf sich ausschliesslich
     dann für vorbereitet halten, wenn wirklich beide Speicher im Arbeitsspeicher liegen. */
  if(demoBoot&&okL&&okS)window.__demoSpeicherAktiv=true;
})();
