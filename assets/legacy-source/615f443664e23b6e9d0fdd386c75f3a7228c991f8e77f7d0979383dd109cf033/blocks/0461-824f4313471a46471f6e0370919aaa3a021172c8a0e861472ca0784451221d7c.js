
(function(){
'use strict';
var NS=window.__exAblage=window.__exAblage||{};
NS.version='export-ablage-v1';
NS.stand={};                    /* fileId -> Serverantwort der letzten Statusabfrage */
NS.letzterFehler='';            /* fuer die Diagnose sichtbar, nie still */

function E(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
function T(s){try{if(typeof toast==='function')toast(s);}catch(_e){}}
function online(){return window.__appMode==='online';}
function fallId(){return String(window.__activeServerCaseId||'');}
function gr(n){var v=Number(n)||0;if(v>=1048576)return (v/1048576).toFixed(2).replace('.',',')+' MB';if(v>=1024)return (v/1024).toFixed(1).replace('.',',')+' KB';return v+' B';}
function jetzt(){return new Date().toISOString();}
function repNow(){try{return (typeof currentReport!=='undefined')?String(currentReport||''):'';}catch(_e){return '';}}
function modeNow(){try{return (typeof activeExportMode!=='undefined')?String(activeExportMode||''):'';}catch(_e){return '';}}
function hist(){try{return (typeof phase4History==='function')?phase4History():((window.state&&window.state.ui&&window.state.ui.exportHistory)||[]);}catch(_e){return [];}}
function find(id){try{return (typeof phase4Find==='function')?phase4Find(id):hist().find(function(x){return x&&x.id===id;});}catch(_e){return null;}}
function speichern(){try{if(typeof saveState==='function')saveState();}catch(_e){}}

/* ---------------------------------------------------------------------------------------
   1) Ausgangsspeicher - die Bytes des zuletzt erzeugten PDF.
   Das ist KEINE Nachweis-Registry: hier wird nichts behauptet, nichts gebunden und nichts
   entwertet. Es ist ein einzelnes Feld mit den Bytes, das genau einmal verbraucht werden
   kann. Die Behauptung "gespeichert" entsteht erst aus der Serverantwort.
--------------------------------------------------------------------------------------- */
if(typeof window.downloadPdfBytes==='function' && !window.__exAblageDlWrap){
  var _exOrigDl=window.downloadPdfBytes;
  window.downloadPdfBytes=function(bytes,name){
    try{
      window.__exAusgang={bytes:bytes,name:String(name||''),reportId:repNow(),exportMode:modeNow(),at:Date.now(),verbraucht:false};
    }catch(_e){}
    return _exOrigDl.apply(this,arguments);
  };
  try{downloadPdfBytes=window.downloadPdfBytes;}catch(_e){}
  window.__exAblageDlWrap=true;
}

/* Base64 aus Uint8Array/ArrayBuffer - in 32-KB-Haeppchen, sonst sprengt String.fromCharCode
   bei grossen PDF den Aufrufstapel. */
function b64Von(bytes){
  var u=(bytes instanceof Uint8Array)?bytes:new Uint8Array(bytes&&bytes.buffer?bytes.buffer:bytes||[]);
  var s='',N=0x8000;
  for(var i=0;i<u.length;i+=N)s+=String.fromCharCode.apply(null,u.subarray(i,i+N));
  return btoa(s);
}
function jahrVon(iso){var m=/^(\d{4})/.exec(String(iso||''));return m?m[1]:String(new Date().getFullYear());}

/* Die drei Tore. Gibt {ok:true,ausgang} oder {ok:false,grund:'...'} zurueck - der Grund
   wird am Eintrag vermerkt, damit ein fehlender Verweis erklaerbar ist statt raetselhaft. */
NS.tore=function(entry,ausgang){
  if(!entry||!entry.id)return {ok:false,grund:'kein_eintrag'};
  if(entry.__buero)return {ok:false,grund:'buerodokument'};
  if(!ausgang||!ausgang.bytes||!ausgang.bytes.length)return {ok:false,grund:'keine_datei_erzeugt'};
  if(ausgang.verbraucht)return {ok:false,grund:'bytes_bereits_verwendet'};
  if(Date.now()-(ausgang.at||0)>30000)return {ok:false,grund:'zu_alt'};
  var eName=String(entry.filename||'');
  var aName=String(ausgang.name||'');
  if(!eName||!aName||eName!==aName)return {ok:false,grund:'dateiname_ungleich'};
  var eRep=String(entry.reportId||''),aRep=String(ausgang.reportId||'');
  if(eRep&&aRep&&eRep!==aRep)return {ok:false,grund:'dokument_gewechselt'};
  return {ok:true,ausgang:ausgang};
};

/* ---------------------------------------------------------------------------------------
   2) Ablegen + Verweis setzen. Laeuft NACH dem Anlegen des Eintrags, greift den Eintrag
   aber vor dem Schreiben ueber seine Kennung NEU ab: ist er inzwischen weg (geloescht oder
   von einem anderen Fenster zusammengefuehrt), wird nichts geschrieben - die Datei liegt
   trotzdem im Speicher, es geht also nichts verloren.
--------------------------------------------------------------------------------------- */
NS.ablegen=async function(entry){
  var grund='';
  try{
    if(!online()){grund='kein_server';}
    else if(!fallId()){grund='kein_fall';}
    var tor=grund?{ok:false,grund:grund}:NS.tore(entry,window.__exAusgang);
    if(!tor.ok){
      try{ if(entry&&!entry.__buero&&!entry.exportRef){entry.exportRefGrund=tor.grund;speichern();} }catch(_e){}
      /* BEFUND 2: Der Grund muss AUCH dann am Eintrag stehen, wenn schon ein Verweis daran
         haengt. Sonst bleibt ein fehlgeschlagener ZWEITER Export unsichtbar - die Zeile meldet
         weiter gruen "unveraendert", und zwar fuer den ALTEN Stand, obwohl die letzte Ausgabe
         gar nicht abgelegt wurde. NS.verweisSetzen loescht den Grund bei Erfolg wieder. */
      try{ if(entry&&!entry.__buero&&entry.exportRef&&entry.exportRef.fileId){entry.exportRefGrund=tor.grund;speichern();} }catch(_e){}
      return null;
    }
    var a=window.__exAusgang;
    a.verbraucht=true;                                  /* Tor 1 sofort schliessen */
    var eintragId=String(entry.id||'');
    var eintragReport=String(entry.reportId||'');
    var koerper={
      area:'case',caseId:fallId(),historyId:eintragId,
      fileName:a.name,mimeType:'application/pdf',
      pages:Number(entry.pages)||0,jahr:jahrVon(entry.createdAt),
      reportId:a.reportId,exportMode:a.exportMode,herkunft:'export',
      dataBase64:b64Von(a.bytes)
    };
    var r=await fetch('/api/documents/export-ablage',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(koerper)});
    if(r.status===404){NS.letzterFehler='Route fehlt (Server-Neustart steht aus)';var e0=find(eintragId);if(e0){e0.exportRefGrund='server_ohne_route';speichern();}return null;}
    var d=null;try{d=await r.json();}catch(_e){}
    if(!r.ok||!d||!d.fileId){
      NS.letzterFehler=(d&&d.error)||('HTTP '+r.status);
      var e1=find(eintragId);if(e1){e1.exportRefGrund='ablage_abgelehnt';e1.exportRefFehler=NS.letzterFehler;speichern();}
      return null;
    }
    /* Eintrag NEU abgreifen - er kann inzwischen verschwunden sein. */
    var ziel=find(eintragId);
    if(!ziel){NS.letzterFehler='Historieneintrag war beim Eintragen des Verweises nicht mehr da - die Datei liegt trotzdem im Speicher ('+d.name+').';console.warn('[Export-Ablage] '+NS.letzterFehler);return d;}
    if(String(ziel.reportId||'')!==eintragReport){NS.letzterFehler='Der Historieneintrag beschreibt inzwischen ein anderes Dokument - kein Verweis gesetzt. Die Datei liegt im Speicher ('+d.name+').';ziel.exportRefGrund='dokument_gewechselt';speichern();console.warn('[Export-Ablage] '+NS.letzterFehler);return d;}
    /* BEFUND 1: Tor 3 (Identitaet) wurde bisher NUR VOR dem Hochladen geprueft. Nach der
       Serverantwort wurde nur noch die reportId nachgeprueft, nicht der Dateiname. Im
       Zwei-Fenster-Fall aendert eine Zusammenfuehrung den Eintrag WAEHREND des Hochladens
       (Druckausgabe: filename verliert die Endung, exportMode wird 'print') - danach trug
       der Eintrag einen Verweis auf eine Datei, die nicht zu seiner Beschreibung passt.
       Der Dateiname wird deshalb NACH der Antwort erneut gegen den Namen der tatsaechlich
       geschriebenen Datei geprueft. Passt er nicht, bleibt der Eintrag ohne Verweis und
       mit vollstaendigem Schnappschuss; die Datei liegt trotzdem im Speicher. */
    if(String(ziel.filename||'')!==String(a.name||'')){NS.letzterFehler='Der Historieneintrag beschreibt inzwischen eine andere Ausgabe ("'+String(ziel.filename||'')+'" statt "'+String(a.name||'')+'") - kein Verweis gesetzt. Die Datei liegt trotzdem im Speicher ('+d.name+').';ziel.exportRefGrund='dateiname_ungleich';speichern();console.warn('[Export-Ablage] '+NS.letzterFehler);return d;}
    NS.verweisSetzen(ziel,d,'export',a);   /* v177: a = window.__exAusgang, der Vermerk ueber die tatsaechlich heruntergeladene Datei - dieselbe Quelle, gegen die oben schon der Dateiname geprueft wurde. */
    speichern();
    try{if(document.getElementById('phase4HistoryList')&&typeof phase4RefreshHistory==='function')phase4RefreshHistory();}catch(_e){}
    return d;
  }catch(err){
    NS.letzterFehler=(err&&err.message)||String(err);
    try{var e2=find(entry&&entry.id);if(e2){e2.exportRefGrund='ablage_fehlgeschlagen';e2.exportRefFehler=NS.letzterFehler;speichern();}}catch(_e){}
    console.warn('[Export-Ablage] Ablage fehlgeschlagen:',err);
    return null;
  }
};

/* Der Verweis. Alles, was die abgelegte Datei betrifft, hat AUSSCHLIESSLICH der Server
   geliefert. reportId und exportMode beschreiben die AUSGABE - und kommen seit v177 aus
   dem Vermerk ueber die tatsaechlich geschriebene Datei (window.__exAusgang), nicht mehr
   aus dem Historieneintrag. Der konnte sich waehrend des Hochladens geaendert haben
   (Zwei-Fenster-Betrieb) - dann zeigte der Verweis auf eine Briefkopfversion und nannte
   sie "Druckausgabe". Ohne solchen Vermerk (Schnappschuss-Weg: die PDF wird aus dem
   Eintrag rekonstruiert, der Eintrag IST dort die Wahrheit) gilt weiterhin der Eintrag.
   Frueherer Verweis wandert in die Liste - ein erneuter Export desselben Vorgangs
   verdeckt den alten Stand nicht, er reiht ihn ein. */
NS.verweisSetzen=function(eintrag,d,herkunft,ausgabeV177){
  /* v177: ausgabeV177 = der Vermerk ueber die WIRKLICH geschriebene Datei. Fehlt er, bleibt es beim Eintrag - siehe Kopfzeile. */
  var aus177=ausgabeV177||null;
  var alt=eintrag.exportRef;
  if(alt&&alt.fileId&&alt.fileId!==d.fileId){
    eintrag.exportRefHistorie=Array.isArray(eintrag.exportRefHistorie)?eintrag.exportRefHistorie:[];
    eintrag.exportRefHistorie.unshift(alt);
    if(eintrag.exportRefHistorie.length>20)eintrag.exportRefHistorie.length=20;
  }
  eintrag.exportRef={
    fileId:String(d.fileId||''),sha256:String(d.sha256||''),size:Number(d.size)||0,
    pages:Number(d.pages)||0,dateiname:String(d.name||''),ordnerPfad:String(d.ordnerPfad||''),
    area:String(d.area||'case'),caseId:String(d.caseId||''),
    gespeichertAm:String(d.gespeichertAm||jetzt()),
    herkunft:String(d.herkunft||herkunft||'export'),
    reportId:String((aus177&&aus177.reportId)||eintrag.reportId||''),exportMode:String((aus177&&aus177.exportMode)||eintrag.exportMode||''),
    belegVom:'server'
  };
  delete eintrag.exportRefGrund;
  delete eintrag.exportRefFehler;
  eintrag.updatedAt=jetzt();
  NS.schnappschussReduzieren(eintrag);
};

/* SCHRITT 4 - und zwar erst hier, wenn die Ablage nachweislich gegriffen hat.
   GEMESSEN am Fall Bastuck (16 Eintraege, 6.027.774 B Schnappschuss):
       caseData          5.917.105 B   98,2 %   <- der komplette Falldatensatz zum Exportzeit-
                                                   punkt, inklusive Passfoto und Betreuerausweis
                                                   als Base64. Das ist NICHT das Dokument.
       document             71.446 B    1,2 %   <- der Feldsatz des Dokuments
       sonstiges            39.223 B    0,6 %
   Weg kommt, was die zweite Kopie ausmacht: caseData, documentOptions, exportOptions.
   BLEIBEN muss document - nicht aus Vorsicht, sondern weil zwei vorhandene Mechanismen
   davon leben: die Vorgangs-Zusammenfuehrung vergleicht ueber
   documentJsonSnapshot.document.fields (vorgangFeldsatz, Block #87 - IIFE-lokal, nicht
   austauschbar), und "Versendete Fassung ansehen" faellt darauf zurueck, wenn die Datei
   einmal fehlen sollte. 4,5 KB Feldsatz statt 456 KB Falldatensatz - dieselbe Wirkung wie
   ein voelliges Streichen, ohne eine bestehende Mechanik zu brechen.
   Wer den Feldsatz AUCH streichen will, entfernt hier die Zeile mit dem Kommentar
   ">>> Feldsatz bleibt <<<" - dann legt ein zweiter Export desselben Dokuments allerdings
   einen zweiten Eintrag an, statt den Vorgang fortzuschreiben. */
NS.schnappschussReduzieren=function(eintrag){
  var s=eintrag&&eintrag.documentJsonSnapshot;
  if(!s||s.schnappschussReduziert)return 0;
  var vorher=0;try{vorher=JSON.stringify(s).length;}catch(_e){vorher=0;}
  try{delete s.caseData;}catch(_e){}
  try{delete s.documentOptions;}catch(_e){}
  try{delete s.exportOptions;}catch(_e){}
  /* >>> Feldsatz bleibt <<< (s.document wird bewusst NICHT entfernt) */
  s.schnappschussReduziert=true;
  s.reduziertAm=jetzt();
  var nachher=0;try{nachher=JSON.stringify(s).length;}catch(_e){nachher=0;}
  return Math.max(0,vorher-nachher);
};

/* Der Wrapper am Anlegen des Historieneintrags. Laeuft NACH Block #87 (Schnappschuss +
   Zusammenfuehrung) und bekommt deshalb den ueberlebenden Eintrag - bei einer
   Zusammenfuehrung also den fortgeschriebenen alten, nicht den weggeworfenen neuen. */
if(typeof window.phase4CreateHistory==='function' && !window.__exAblageHistWrap){
  var _exVorher=window.phase4CreateHistory;
  window.phase4CreateHistory=function(eo,d,result){
    var entry=_exVorher.apply(this,arguments);
    try{ NS.ablegen(entry); }catch(_e){}
    return entry;
  };
  try{phase4CreateHistory=window.phase4CreateHistory;}catch(_e){}
  window.__exAblageHistWrap=true;
}

/* ---------------------------------------------------------------------------------------
   3) Zustand: unveraendert / veraendert / fehlt. Entschieden vom Server.
--------------------------------------------------------------------------------------- */
NS.statusAbfragen=async function(refs){
  var liste=(refs||[]).filter(function(x){return x&&x.fileId;});
  if(!liste.length||!online())return {};
  try{
    var r=await fetch('/api/documents/export-ablage/status',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:liste})});
    if(!r.ok)return {};
    var d=await r.json();
    var tJetzt=Date.now();(d.items||[]).forEach(function(x){try{x.__gemessenAm=tJetzt;}catch(_e2){}NS.stand[x.fileId]=x;});
    return NS.stand;
  }catch(_e){return {};}
};
NS.standText=function(x){
  if(!x)return {klasse:'pruefe',text:'wird geprüft …',hinweis:''};
  if(x.stand==='unveraendert')return {klasse:'unveraendert',text:'unverändert',hinweis:'Der Inhalt der abgelegten Datei stimmt mit der Prüfsumme am Eintrag überein.'};
  if(x.stand==='veraendert')return {klasse:'veraendert',text:'verändert',hinweis:x.grund==='keine_pruefsumme_am_eintrag'?'Am Eintrag steht keine Prüfsumme – der Inhalt lässt sich nicht bestätigen.':'Die Datei im Speicher hat einen anderen Inhalt als die, die hinausging.'};
  var g={geloescht:'Die Datei ist im Dokumentenspeicher nicht mehr vorhanden.',
         papierkorb:'Die Datei liegt im Papierkorb des Dokumentenspeichers.',
         blob_weg:'Der Datenbankeintrag ist da, der Inhalt liegt aber nicht mehr am Speicherort.',
         nicht_zugeordnet:'Der Server ordnet diese Datei nicht diesem Historieneintrag zu.',
         kein_zugriff:'Keine Berechtigung für die Fallakte dieser Datei.',
         keine_kennung:'Am Eintrag steht keine Dateikennung.'}[x.grund]||'Die Datei ist nicht auffindbar.';
  return {klasse:'fehlt',text:'fehlt',hinweis:g};
};
NS.grundText=function(g){
  return {kein_server:'Kein Serverbetrieb (lokaler Modus) – die Datei konnte nicht abgelegt werden.',
    kein_fall:'Kein Fall am Server geöffnet – die Datei konnte nicht abgelegt werden.',
    server_ohne_route:'Der Server kennt die Ablage-Route noch nicht (Neustart steht aus).',
    ablage_abgelehnt:'Der Server hat die Ablage abgelehnt.',
    ablage_fehlgeschlagen:'Die Ablage ist fehlgeschlagen (Netz/Server).',
    keine_datei_erzeugt:'Für diesen Vorgang ist keine PDF-Datei entstanden (z. B. Druckausgabe oder ZIP-Paket).',
    bytes_bereits_verwendet:'Die Bytes dieses Exports gehören bereits zu einem anderen Eintrag.',
    zu_alt:'Zwischen Export und Historieneintrag lagen mehr als 30 Sekunden.',
    dateiname_ungleich:'Der Dateiname des Eintrags passt nicht zur erzeugten Datei.',
    dokument_gewechselt:'Zwischen Export und Historieneintrag wurde das Dokument gewechselt.',
    buerodokument:'Bürodokument – wird nicht in der Fall-Exporthistorie geführt.',
    kein_eintrag:'Kein Historieneintrag.'}[g]||'';
};

/* ---------------------------------------------------------------------------------------
   4) SCHRITT 3 des Auftrags: der Knopf oeffnet die ECHTE abgelegte Datei.
   Reihenfolge, jede Stufe mit eigener, sichtbarer Meldung - kein stilles Nichts:
     a) Verweis vorhanden und Datei unveraendert/veraendert -> Datei oeffnen (bei
        "veraendert" mit ausdruecklicher Warnung VOR dem Oeffnen).
     b) Verweis vorhanden, Datei fehlt -> sagen warum, dann Rueckfall auf den Schnappschuss.
     c) kein Verweis -> Schnappschuss wie bisher (Rekonstruktion, als solche benannt).
--------------------------------------------------------------------------------------- */
NS.dateiUrl=function(ref,download){
  return '/api/documents/files/'+encodeURIComponent(ref.fileId)+(download?'?download=1':'');
};
/* ---------------------------------------------------------------------------------------
   BEFUND 3 - warum der Knopf "nichts gemacht" haben kann. Zwei Fehler, beide OHNE echten
   Browser belegbar, beide behoben:
   (a) window.open( url, '_blank', 'noopener' ) gibt nach HTML-Standard IMMER null zurueck,
       wenn 'noopener' gesetzt ist (window-open-Schritte: bei noopener wird null geliefert).
       Der bisherige Rueckfall  if(!f) window.location.href = url  lief deshalb NICHT nur bei
       blockiertem Popup, sondern IMMER - er hat die 69-MB-Anwendung verlassen, obwohl das
       Fenster laengst offen war. Beim Schnappschuss-Weg war es dieselbe Zeile mit einer
       blob:-URL, dort waere die Anwendung ersatzlos weg gewesen.
   (b) Vor dem Oeffnen stand seit der letzten Nachbesserung ein await (Statusabfrage). Damit
       ist die Nutzergeste erloschen; Safari blockt dann zuverlaessig - und (a) fuehrte ins
       Leere. Genau das sieht aus wie "der Knopf macht nichts".
   Jetzt: KEIN 'noopener' mehr (damit gibt es einen echten Handle; der opener wird
   stattdessen sofort selbst gekappt), NIE mehr ein Sprung des Hauptfensters, und der Regelfall
   entscheidet OHNE await, weil der Zustand aus der Listenpruefung noch frisch vorliegt.
   Ist das Fenster wirklich blockiert, bekommt der Nutzer die Datei als Download und eine
   Meldung, die sagt was los ist - statt eines stillen Nichts.
--------------------------------------------------------------------------------------- */
NS.ersatzDownload=function(url,name){
  try{
    var a=document.createElement('a');
    a.href=url;a.rel='noopener';
    /* Leerer download-Wert: der zentrale a[download]-Interceptor steigt bei !n sofort aus
       und laesst diesen Notweg unangetastet. Nur der Blob-Weg braucht einen Namen - dort
       zusaetzlich __dlNoPick, damit der Ordner-Picker den Notweg nicht verschluckt. */
    if(name){a.setAttribute('download',String(name));a.__dlNoPick=true;}else a.setAttribute('download','');
    (document.body||document.documentElement).appendChild(a);
    a.click();
    setTimeout(function(){try{a.remove();}catch(_e2){}},0);
    T('Das Anzeigefenster wurde vom Browser blockiert (Popup-Blocker) \u2013 die Datei wird stattdessen heruntergeladen. Werden Popups f\u00fcr diese Seite erlaubt, \u00f6ffnet sie wieder direkt.');
    return true;
  }catch(_e){}
  T('Die Datei konnte weder ge\u00f6ffnet noch heruntergeladen werden.');
  return false;
};
NS.zeigen=function(url,name){
  var f=null;
  try{f=window.open(url,'_blank');}catch(_e){f=null;}
  try{if(f)f.opener=null;}catch(_e){}
  if(f)return true;
  return NS.ersatzDownload(url,name);
};
NS.STAND_FRISCH_MS=20000;
/* NUR eine GUTE Nachricht darf aus dem Gedaechtnis kommen. "fehlt" und "veraendert" werden
   IMMER frisch nachgemessen: eine Warnung oder ein Rueckfall auf den Schnappschuss wegen
   einer ueberholten Meldung waere schlimmer als der eingesparte await. Gemessen in
   EXA/t_e2e Fall 4: Datei geloescht, danach auf der Platte wiederhergestellt - der
   gemerkte Stand sagte weiter "fehlt". Schlimmster Fall in der Gegenrichtung: die Datei
   verschwindet in den letzten 20 s, dann zeigt der neue Tab einen Serverfehler. */
NS.standFrisch=function(fileId){
  var x=NS.stand[fileId];
  if(!x||!x.__gemessenAm)return null;
  if(x.stand!=='unveraendert')return null;
  return (Date.now()-x.__gemessenAm<=NS.STAND_FRISCH_MS)?x:null;
};
NS.oeffnen=async function(historyId,opts){
  opts=opts||{};
  var e=find(historyId);
  if(!e)return T('Der Historieneintrag wurde nicht gefunden.');
  var ref=e.exportRef;
  if(!ref||!ref.fileId){
    var g=NS.grundText(e.exportRefGrund);
    if(!opts.stillOhneVerweis)T('Zu diesem Vorgang liegt keine abgelegte Datei vor.'+(g?' '+g:'')+' Es wird die gespeicherte Fassung neu erzeugt.');
    return NS.schnappschussOeffnen(historyId);
  }
  /* Regelfall: die Listenpruefung (pruefeSichtbare) hat den Zustand gerade eben beim Server
     geholt - dann wird OHNE await entschieden und geoeffnet, die Nutzergeste bleibt erhalten.
     Nur wenn nichts Frisches vorliegt, wird nachgefragt. "Pruefsumme neu pruefen" erzwingt
     jederzeit eine frische Messung. Bewusst abgewogen: 20 s Alter statt eines Popups, das
     der Browser wegwirft. */
  var st=NS.standFrisch(ref.fileId);
  if(!st){
    delete NS.stand[ref.fileId];
    await NS.statusAbfragen([{fileId:ref.fileId,sha256:ref.sha256,historyId:e.id}]);
    st=NS.stand[ref.fileId];
  }
  var b=NS.standText(st);
  if(b.klasse==='fehlt'){
    T('Die abgelegte Datei ist nicht abrufbar: '+b.hinweis+' Es wird die gespeicherte Fassung neu erzeugt.');
    return NS.schnappschussOeffnen(historyId);
  }
  if(b.klasse==='veraendert'){
    if(!confirm('Achtung: Die Datei im Dokumentenspeicher hat einen anderen Inhalt als die, die hinausging.\n\n'+b.hinweis+'\n\nTrotzdem \u00f6ffnen?'))return;
  }
  NS.zeigen(NS.dateiUrl(ref,false),'');
};
/* Rueckfall: aus dem Feldsatz des Schnappschusses eine PDF erzeugen - genau der Weg, den
   "Versendete Fassung ansehen" bisher immer ging (phase3ComponentBytes type:'archive'). */
NS.schnappschussOeffnen=async function(historyId){
  var e=find(historyId);
  var f=e&&e.documentJsonSnapshot&&e.documentJsonSnapshot.document;
  if(!f)return T('F\u00fcr diesen Vorgang ist weder eine abgelegte Datei noch eine gespeicherte Fassung vorhanden.');
  try{
    var fn=window.phase3ComponentBytes;
    if(typeof fn!=='function')throw new Error('phase3ComponentBytes fehlt');
    var cfg={};try{if(typeof window.phase3Config==='function')cfg=window.phase3Config(e.reportId)||{};}catch(_e){cfg={};}
    var bytes=await fn({id:'exa:'+e.id,type:'archive',reportId:String(e.reportId||''),data:f,label:String(e.documentTitle||'Dokument'),enabled:true},cfg);
    if(!bytes)throw new Error('keine PDF-Bytes');
    var url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    NS.zeigen(url,String(e.filename||e.documentTitle||'Dokument').replace(/\.(pdf|zip)$/i,'')+' (aus Schnappschuss).pdf');
    setTimeout(function(){try{URL.revokeObjectURL(url);}catch(_e){}},120000);
  }catch(err){T('Die gespeicherte Fassung konnte nicht als PDF erzeugt werden: '+((err&&err.message)||err));}
};
/* "Arbeitsstand bearbeiten": zum Dokument im Editor - ausdruecklich getrennt vom Oeffnen
   der abgelegten Datei, damit niemand glaubt, er aendere die Fassung, die hinausging. */
NS.bearbeiten=function(historyId){
  var e=find(historyId);
  if(!e)return T('Der Historieneintrag wurde nicht gefunden.');
  var rid=String(e.reportId||'');
  if(!rid)return T('Zu diesem Vorgang ist kein Dokument hinterlegt.');
  if(e.sentAt||['sent','printed'].indexOf(String(e.status||''))>=0)
    T('Dieses Dokument wurde bereits ausgegeben. Änderungen betreffen nur den Arbeitsstand; die abgelegte Datei bleibt unverändert.');
  try{
    var fn=window.openReport||((typeof openReport==='function')?openReport:null);
    if(typeof fn!=='function')throw new Error('openReport fehlt');
    if(typeof enterWorkspace==='function')enterWorkspace();
    if(typeof closeModal==='function')closeModal();
    fn(rid);
  }catch(_e){T('Das Dokument konnte nicht geöffnet werden.');}
};
NS.imExplorer=async function(historyId){
  var e=find(historyId),ref=e&&e.exportRef;
  if(!ref||!ref.fileId)return T('Zu diesem Vorgang liegt keine abgelegte Datei vor.');
  try{
    if(typeof window.__dokOpenCaseFile==='function')return await window.__dokOpenCaseFile(ref.caseId||fallId(),ref.fileId);
    throw new Error('Leseansicht nicht verfügbar');
  }catch(_e){ return NS.oeffnen(historyId); }
};

/* Fallübersicht: "Versendete Fassung ansehen" oeffnet ab jetzt die ECHTE Datei, wenn es
   eine gibt. Der Knopf traegt dieselbe Kennung wie bisher (export-<id> bzw. export-<index>),
   deshalb wird die Historien-Kennung aus dem Eintrag herausgeloest. */
if(window.__caseOverview&&typeof window.__caseOverview.viewSentVersion==='function'&&!window.__exAblageCovWrap){
  var _exCovAlt=window.__caseOverview.viewSentVersion;
  window.__caseOverview.viewSentVersion=function(id){
    try{
      var roh=String(id||'').replace(/^.*?export-/,'');
      var e=find(roh);
      if(e&&e.exportRef&&e.exportRef.fileId)return NS.oeffnen(e.id,{stillOhneVerweis:true});
    }catch(_e){}
    return _exCovAlt.apply(this,arguments);
  };
  window.__exAblageCovWrap=true;
}

/* ---------------------------------------------------------------------------------------
   5) Anzeige in der Export- und Versandhistorie.
--------------------------------------------------------------------------------------- */
NS.zeileHtml=function(id){
  var e=find(id);
  if(!e)return '';
  var ref=e.exportRef;
  if(!ref||!ref.fileId){
    var g=NS.grundText(e.exportRefGrund);
    return '<div class="exa-zeile" data-exa-entry="'+E(id)+'">'
      +'<span class="exa-chip ohne">keine abgelegte Datei</span> '
      +(g?E(g):'Für diesen Vorgang ist keine Datei im Dokumentenspeicher hinterlegt.')
      +' <span class="exa-pfad">Der Dokument-Schnappschuss am Eintrag bleibt deshalb vollständig erhalten.</span>'
      +'<div style="margin-top:6px">'
      +'<button class="exa-btn" onclick="window.__exAblage.schnappschussOeffnen(\''+E(id)+'\')">Gespeicherte Fassung ansehen</button>'
      +'<button class="exa-btn" onclick="window.__exAblage.bearbeiten(\''+E(id)+'\')">Arbeitsstand bearbeiten</button>'
      +'</div></div>';
  }
  var st=NS.stand[ref.fileId];
  var b=NS.standText(st);
  var herk=ref.herkunft==='schnappschuss'?' <span class="exa-chip ohne" title="Diese Datei wurde nachträglich aus dem gespeicherten Dokument-Schnappschuss erzeugt – sie ist eine Rekonstruktion, nicht die ursprünglich ausgegebene Datei.">aus Schnappschuss erzeugt</span>':'';
  var alt=(Array.isArray(e.exportRefHistorie)&&e.exportRefHistorie.length)?' <span class="exa-pfad">· '+e.exportRefHistorie.length+' frühere(r) Stand/Stände abgelegt</span>':'';
  /* BEFUND 2: Ein spaeterer Ablageversuch, der fehlgeschlagen ist, darf nicht unsichtbar
     bleiben, nur weil noch ein aelterer Verweis am Eintrag haengt. Zwei Stufen: ein echter
     Fehlschlag (Server/Netz/Route/Recht) wird als Fehler gezeigt, eine Ausgabe ohne neue
     Datei (Druck, ZIP, bereits verbrauchte Bytes) als sachlicher Hinweis. */
  var sp='',g2=NS.grundText(e.exportRefGrund);
  if(e.exportRefGrund&&g2){
    var schwer=['ablage_abgelehnt','ablage_fehlgeschlagen','server_ohne_route','kein_server','kein_fall'].indexOf(String(e.exportRefGrund))>=0;
    sp='<div class="'+(schwer?'exa-fehl':'exa-info')+'">'
      +(schwer?'<strong>Die letzte Ausgabe dieses Vorgangs wurde NICHT abgelegt.</strong> ':'<strong>Hinweis:</strong> F\u00fcr die letzte Ausgabe dieses Vorgangs ist keine neue Datei entstanden. ')
      +E(g2)+' Der Verweis unten geh\u00f6rt zum zuvor abgelegten Stand; der Dokument-Schnappschuss dieses Vorgangs bleibt deshalb vollst\u00e4ndig.'
      +'</div>';
  }
  return '<div class="exa-zeile" data-exa-entry="'+E(id)+'" data-exa-file="'+E(ref.fileId)+'" data-exa-sha="'+E(ref.sha256)+'">'
    +sp+'<strong>Im Dokumentenspeicher:</strong> <span class="exa-chip '+b.klasse+'" title="'+E(b.hinweis)+'">'+E(b.text)+'</span>'+herk+alt+'<br>'
    +E(ref.dateiname)+' <span class="exa-pfad">· '+E(ref.ordnerPfad||'')+' · '+gr(ref.size)+(ref.pages?' · '+ref.pages+' Seiten':'')+'</span><br>'
    +'<span class="exa-pfad">SHA-256 '+E(String(ref.sha256||'').slice(0,16))+'… · abgelegt '+E(new Date(ref.gespeichertAm||Date.now()).toLocaleString('de-DE'))+'</span><br>'
    +'<div style="margin-top:6px">'
    +'<button class="exa-btn" onclick="window.__exAblage.oeffnen(\''+E(id)+'\')">Abgelegte Datei öffnen</button>'
    +'<button class="exa-btn" onclick="window.__exAblage.bearbeiten(\''+E(id)+'\')">Arbeitsstand bearbeiten</button>'
    +'<button class="exa-btn" onclick="window.__exAblage.imExplorer(\''+E(id)+'\')">Im Datei-Explorer</button>'
    +'<button class="exa-btn" onclick="window.__exAblage.pruefeEinen(\''+E(id)+'\')">Prüfsumme neu prüfen</button>'
    +'</div></div>';
};
NS.pruefeSichtbare=async function(){
  var els=Array.prototype.slice.call(document.querySelectorAll('.exa-zeile[data-exa-file]'));
  if(!els.length)return;
  var refs=els.map(function(el){return {fileId:el.getAttribute('data-exa-file'),sha256:el.getAttribute('data-exa-sha'),historyId:el.getAttribute('data-exa-entry')};});
  await NS.statusAbfragen(refs);
  els.forEach(function(el){
    var b=NS.standText(NS.stand[el.getAttribute('data-exa-file')]);
    var chip=el.querySelector('.exa-chip');
    if(chip){chip.className='exa-chip '+b.klasse;chip.textContent=b.text;chip.setAttribute('title',b.hinweis);}
  });
};
NS.pruefeEinen=async function(id){
  var e=find(id),ref=e&&e.exportRef;
  if(!ref||!ref.fileId)return;
  delete NS.stand[ref.fileId];
  await NS.statusAbfragen([{fileId:ref.fileId,sha256:ref.sha256,historyId:e.id}]);
  var b=NS.standText(NS.stand[ref.fileId]);
  T('Prüfung: '+b.text+' – '+b.hinweis);
  try{if(typeof phase4RefreshHistory==='function')phase4RefreshHistory();}catch(_e){}
  setTimeout(function(){NS.pruefeSichtbare();},0);
};
if(typeof window.phase4HistoryHTML==='function'&&!window.__exAblageHtmlWrap){
  var _exHtmlAlt=window.phase4HistoryHTML;
  window.phase4HistoryHTML=function(){
    var s=_exHtmlAlt.apply(this,arguments);
    if(!s||s.indexOf('phase4-history-actions')<0)return s;
    var neu=s.replace(/<div class="phase4-history-actions">([\s\S]*?phase4Delete\('([^']+)'\))/g,function(all,rest,id){
      return NS.zeileHtml(id)+'<div class="phase4-history-actions">'+rest;
    });
    setTimeout(function(){NS.pruefeSichtbare();},0);
    return neu;
  };
  try{phase4HistoryHTML=window.phase4HistoryHTML;}catch(_e){}
  window.__exAblageHtmlWrap=true;
}
/* Der JSON-Knopf darf nicht still den ARBEITSSTAND ausgeben, wenn der Schnappschuss
   reduziert wurde - sonst sieht ein Ausdruck wie die versendete Fassung aus, ohne es zu
   sein. snapshotForEntry faellt genau darauf zurueck. */
if(typeof window.phase4DownloadDocumentJson==='function'&&!window.__exAblageJsonWrap){
  var _exJsonAlt=window.phase4DownloadDocumentJson;
  window.phase4DownloadDocumentJson=function(id){
    try{
      var e=find(id);
      var s=e&&e.documentJsonSnapshot;
      if(e&&s&&s.schnappschussReduziert){
        T('Hinweis: Der Falldatensatz zum Exportzeitpunkt wurde ausgelagert – die JSON enthält den Feldsatz des Dokuments, nicht mehr die vollständigen Falldaten. Die ausgegebene Datei selbst liegt im Dokumentenspeicher.');
      }
    }catch(_e){}
    return _exJsonAlt.apply(this,arguments);
  };
  try{phase4DownloadDocumentJson=window.phase4DownloadDocumentJson;}catch(_e){}
  window.__exAblageJsonWrap=true;
}

/* ---------------------------------------------------------------------------------------
   6) SCHRITT 5 des Auftrags: der Bestand. Nichts geschieht von selbst - der Nutzer sieht
   zuerst Fall, Anzahl, Megabyte und WAS passiert, und loest es dann aus.
   Aus jedem Schnappschuss wird eine echte PDF (derselbe Weg wie "Versendete Fassung
   ansehen"), sie wird abgelegt, der Eintrag bekommt Verweis + Pruefsumme, und erst danach
   wird der Falldatensatz aus dem Schnappschuss entfernt. Geloescht wird nichts, wofuer es
   nicht vorher eine Datei gibt.
   EHRLICH BENANNT: die Schnappschuesse sind Dokument-JSON, keine fertigen PDF. Die erzeugte
   Datei ist deshalb eine REKONSTRUKTION aus den gespeicherten Feldern - sie traegt den
   Zusatz "(aus Schnappschuss)" im Namen und die Herkunft im Verweis, und die Anzeige weist
   sie als solche aus. Es waere unredlich, sie wie die urspruenglich ausgegebene Datei
   aussehen zu lassen; die gibt es nicht mehr, sie wurde nie gespeichert.
--------------------------------------------------------------------------------------- */
NS.bestandLaden=async function(){
  var r=await fetch('/api/documents/export-ablage/bestand',{credentials:'same-origin'});
  if(r.status===404)throw new Error('Der Server kennt diese Auswertung noch nicht – bitte den Server einmal neu starten.');
  if(!r.ok)throw new Error('HTTP '+r.status);
  return await r.json();
};
NS.bestandZahlenLokal=function(){
  var h=hist(),n=0,bytes=0,mitVerweis=0;
  h.forEach(function(e){
    if(e&&e.documentJsonSnapshot&&!e.documentJsonSnapshot.schnappschussReduziert){n++;try{bytes+=JSON.stringify(e.documentJsonSnapshot).length;}catch(_e){}}
    if(e&&e.exportRef&&e.exportRef.fileId)mitVerweis++;
  });
  var gesamt=0;try{gesamt=JSON.stringify(h).length;}catch(_e){}
  return {eintraege:h.length,offen:n,bytes:bytes,gesamt:gesamt,mitVerweis:mitVerweis};
};
NS.bestandDialog=async function(){
  var body=document.getElementById('modalBody'),titel=document.getElementById('modalTitle');
  if(!body)return T('Dialog nicht verfügbar.');
  if(titel)titel.textContent='Dokument-Schnappschüsse in den Dokumentenspeicher auslagern';
  body.innerHTML='<p style="margin-top:0;color:#5c6d78">Bestand wird ermittelt …</p>';
  try{document.getElementById('modal').classList.remove('hidden');}catch(_e){}
  var d=null;
  try{d=await NS.bestandLaden();}catch(err){body.innerHTML='<div class="exa-warn">'+E((err&&err.message)||err)+'</div><div class="button-row"><button class="btn secondary" onclick="closeModal()">Schließen</button></div>';return;}
  var aktiv=fallId();
  var zeilen=(d.faelle||[]).map(function(f){
    var istAktiv=String(f.caseId)===aktiv;
    return '<tr>'
      +'<td>'+E(f.label||f.caseId)+(istAktiv?' <span class="exa-chip unveraendert">geöffnet</span>':'')+'</td>'
      +'<td class="exa-num">'+f.eintraege+'</td>'
      +'<td class="exa-num">'+f.mitSchnappschuss+'</td>'
      +'<td class="exa-num">'+gr(f.schnappschussBytes)+'</td>'
      +'<td class="exa-num">'+gr(f.blobBytes)+'</td>'
      +'<td class="exa-num">'+gr(Math.max(0,f.blobBytes-f.schnappschussBytes))+'</td>'
      +'<td>'+(istAktiv
          ?(f.mitSchnappschuss?'<button class="exa-btn" onclick="window.__exAblage.bestandAuslagern()">Jetzt auslagern</button>':'nichts zu tun')
          :'<button class="exa-btn" onclick="window.__exAblage.fallOeffnen(\''+E(f.caseId)+'\',\''+E(f.label||'')+'\')">Fall öffnen</button>')
      +'</td></tr>';
  }).join('');
  body.innerHTML=
    '<p style="margin-top:0;color:#5c6d78">In der Export- und Versandhistorie liegt zu jedem Vorgang ein <strong>Dokument-Schnappschuss</strong>. Er enthält neben dem Feldsatz des Dokuments den <strong>kompletten Falldatensatz zum Exportzeitpunkt</strong> – einschließlich Passfoto und Betreuerausweis als Base64. Dieser Falldatensatz macht den Löwenanteil aus und wird bei <em>jedem</em> Öffnen des Falls mit übertragen.</p>'
    +'<div class="exa-warn"><strong>Was genau passiert – in dieser Reihenfolge, je Eintrag:</strong><br>'
    +'1. Aus dem gespeicherten Feldsatz wird eine PDF erzeugt (derselbe Weg wie „Versendete Fassung ansehen“).<br>'
    +'2. Diese PDF wird im Dokumentenspeicher abgelegt: <strong>Dokumentenausgang/&lt;Jahr&gt;</strong>, Name mit dem Zusatz <em>(aus Schnappschuss)</em>.<br>'
    +'3. Der Eintrag bekommt Dateikennung, SHA-256-Prüfsumme, Größe und Seitenzahl.<br>'
    +'4. <strong>Erst danach</strong> wird der Falldatensatz aus dem Schnappschuss entfernt. Der Feldsatz des Dokuments <strong>bleibt</strong> – die Vorgangs-Zusammenführung und der Rückfallweg brauchen ihn.<br>'
    +'Schlägt einer der Schritte 1–3 fehl, bleibt der Schnappschuss dieses Eintrags <strong>unverändert vollständig</strong> stehen. Gelöscht wird nichts, wofür es keine Datei gibt.</div>'
    +'<p style="font-size:12.5px;color:#7a8892;margin:0 0 8px">Die erzeugte PDF ist eine <strong>Rekonstruktion aus den gespeicherten Feldern</strong>, nicht die Datei, die damals ausgegeben wurde – die wurde nie gespeichert. Sie ist im Eintrag und im Dokumentenspeicher als solche gekennzeichnet.</p>'
    +'<table class="exa-tab"><thead><tr><th>Fall</th><th class="exa-num">Einträge</th><th class="exa-num">mit Schnappschuss</th><th class="exa-num">Schnappschüsse</th><th class="exa-num">Falldatensatz gesamt</th><th class="exa-num">danach etwa</th><th></th></tr></thead><tbody>'
    +(zeilen||'<tr><td colspan="7">Keine Fälle mit Export- und Versandhistorie.</td></tr>')
    +'</tbody></table>'
    +'<div id="exaLauf" style="margin-top:12px"></div>'
    +'<div class="button-row" style="margin-top:12px"><button class="btn secondary" onclick="closeModal()">Schließen</button></div>';
};
NS.fallOeffnen=function(caseId,label){
  try{
    if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function'){
      window.__onlineCaseSync.open(caseId,label).then(function(){try{closeModal();}catch(_e){}setTimeout(function(){NS.bestandDialog();},1200);});
      return;
    }
  }catch(_e){}
  T('Bitte den Fall über die Fallliste öffnen und dann erneut hier auslagern.');
};
/* MINDESTPRUEFUNG DER REKONSTRUKTION (Hinweis der Fachpruefung).
   bestandAuslagern hat bisher ALLES mit bytes.length>0 akzeptiert. Der Archivweg faellt fuer
   Berichte ohne amtliche Vorlage auf createGenericReportPdf zurueck - daraus kann eine
   gueltige, aber inhaltsarme PDF entstehen. Ein Eintrag zu viel mit Schnappschuss ist
   allemal besser als ein Bericht, der durch eine leere Seite ersetzt wurde: im Zweifel wird
   NICHT ausgelagert, der Schnappschuss bleibt vollstaendig, die Zeile im Protokoll sagt warum.
   Drei Pruefungen:
     1. Der gespeicherte Feldsatz muss ueberhaupt einen ausgefuellten Wert enthalten - sonst
        kann die Rekonstruktion gar nichts enthalten. Reine Datenpruefung, immer gueltig.
     2. Ist das Ergebnis erkennbar eine echte PDF (%PDF-1.) und kleiner als 1200 B, ist es
        praktisch eine leere Seite.
     3. Gegenprobe: dasselbe Dokument wird EINMAL je reportId mit LEEREM Feldsatz erzeugt.
        Ist die echte Rekonstruktion nicht nennenswert groesser als diese Leerfassung, sind
        die Felder nachweislich nicht angekommen.
   2 und 3 greifen nur bei erkennbaren PDF-Bytes - wer phase3ComponentBytes ersetzt, wird
   nicht an einer PDF-Heuristik gemessen, sondern nur an Pruefung 1. */
NS.leerReferenz={};
NS.leerLaenge=async function(reportId,label,cfg){
  var k=String(reportId||'');
  if(Object.prototype.hasOwnProperty.call(NS.leerReferenz,k))return NS.leerReferenz[k];
  var n=-1;
  try{
    var fn=window.phase3ComponentBytes;
    if(typeof fn==='function'){
      var b=await fn({id:'exa-leer:'+k,type:'archive',reportId:k,data:{fields:{},meta:{}},label:label,enabled:true},cfg||{});
      n=(b&&b.length)||-1;
    }
  }catch(_e){n=-1;}
  NS.leerReferenz[k]=n;
  return n;
};
function exaIstPdf(bytes){
  try{
    var u=(bytes instanceof Uint8Array)?bytes:new Uint8Array(bytes||[]);
    var s='';for(var i=0;i<8&&i<u.length;i++)s+=String.fromCharCode(u[i]);
    return s.indexOf('%PDF-1.')===0;
  }catch(_e){return false;}
}
NS.rekoTaugt=function(bytes,felder,leerLen){
  var n=(bytes&&bytes.length)||0;
  if(!n)return {ok:false,grund:'die Erzeugung lieferte keine Bytes'};
  var werte=0;
  try{
    var f=(felder&&felder.fields)||{};
    Object.keys(f).forEach(function(k){
      var v=f[k]&&f[k].value;
      if(v===0||v===false){werte++;return;}
      if(Array.isArray(v)){if(v.length)werte++;return;}
      if(v&&typeof v==='object'){if(Object.keys(v).length)werte++;return;}
      if(v!==null&&v!==undefined&&String(v).trim()!=='')werte++;
    });
  }catch(_e){}
  if(!werte)return {ok:false,grund:'der gespeicherte Feldsatz enthaelt keinen einzigen ausgefuellten Wert'};
  if(exaIstPdf(bytes)){
    if(n<1200)return {ok:false,grund:'die erzeugte PDF ist mit '+n+' B praktisch eine leere Seite'};
    if(leerLen>0&&(n-leerLen)<64)return {ok:false,grund:'die erzeugte PDF ist nicht groesser als eine voellig leere Fassung desselben Dokuments ('+n+' B gegen '+leerLen+' B) - der Feldinhalt ist nicht angekommen'};
  }
  return {ok:true,grund:''};
};
NS.bestandAuslagern=async function(){
  var el=document.getElementById('exaLauf');
  var vorher=NS.bestandZahlenLokal();
  if(!vorher.offen)return T('Es gibt in diesem Fall keinen Schnappschuss mehr auszulagern.');
  if(!confirm('Für '+vorher.offen+' Einträge dieses Falls wird je eine PDF erzeugt, abgelegt und mit Prüfsumme verknüpft.\n\nDanach wird der Falldatensatz aus dem Schnappschuss entfernt – nur bei den Einträgen, bei denen alle Schritte geklappt haben.\n\nJetzt ausführen?'))return;
  /* BEFUND 4, zweiter Riegel: was gerade noch als Feldaenderung anstand, wird JETZT sauber
     geschrieben - mit dem ECHTEN Arbeitsstand, bevor der erste Tausch beginnt. Der
     confirm()-Dialog darueber verzehrt genau die 600 ms, die ein geplanter Reportsync
     braucht. Der Riegel in flushReportSync traegt auch ohne diesen Schritt; er sorgt nur
     dafuer, dass die anstehende echte Aenderung nicht bis nach dem Lauf warten muss. */
  try{if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();}catch(_e0){}
  var h=hist().slice(),ok=0,fehl=0,protokoll=[];
  for(var i=0;i<h.length;i++){
    var e=h[i];
    if(!e||!e.documentJsonSnapshot||e.documentJsonSnapshot.schnappschussReduziert)continue;
    if(el)el.innerHTML='<p style="color:#5c6d78">Eintrag '+(i+1)+' von '+h.length+' … '+E(String(e.documentTitle||''))+'</p>';
    try{
      var felder=e.documentJsonSnapshot.document;
      if(!felder)throw new Error('kein Feldsatz im Schnappschuss');
      var fn=window.phase3ComponentBytes;
      if(typeof fn!=='function')throw new Error('phase3ComponentBytes fehlt');
      var cfg={};try{if(typeof window.phase3Config==='function')cfg=window.phase3Config(e.reportId)||{};}catch(_e2){cfg={};}
      var bytes=await fn({id:'exa-alt:'+e.id,type:'archive',reportId:String(e.reportId||''),data:felder,label:String(e.documentTitle||'Dokument'),enabled:true},cfg);
      if(!bytes||!bytes.length)throw new Error('keine PDF-Bytes');
      var taugt=NS.rekoTaugt(bytes,felder,await NS.leerLaenge(String(e.reportId||''),String(e.documentTitle||'Dokument'),cfg));
      if(!taugt.ok)throw new Error('Rekonstruktion nicht brauchbar - '+taugt.grund);
      var basis=String(e.filename||e.documentTitle||'Dokument').replace(/\.(pdf|zip)$/i,'');
      var name=basis+' (aus Schnappschuss).pdf';
      var r=await fetch('/api/documents/export-ablage',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({area:'case',caseId:fallId(),historyId:String(e.id||''),fileName:name,mimeType:'application/pdf',
          pages:Number(e.pages)||0,jahr:jahrVon(e.createdAt),reportId:String(e.reportId||''),exportMode:String(e.exportMode||''),
          herkunft:'schnappschuss',dataBase64:b64Von(bytes)})});
      var d=null;try{d=await r.json();}catch(_e3){}
      if(!r.ok||!d||!d.fileId)throw new Error((d&&d.error)||('HTTP '+r.status));
      var ziel=find(e.id)||e;
      NS.verweisSetzen(ziel,d,'schnappschuss');
      ok++;protokoll.push('OK  '+String(e.documentTitle||'')+'  ->  '+d.name+'  ('+gr(d.size)+', SHA '+String(d.sha256).slice(0,12)+'…)');
    }catch(err){
      fehl++;protokoll.push('BLEIBT STEHEN  '+String(e.documentTitle||'')+'  –  '+((err&&err.message)||err));
    }
  }
  speichern();
  try{if(window.__onlineRealtime&&typeof window.__onlineRealtime.flush==='function')await window.__onlineRealtime.flush();}catch(_e){}
  var nachher=NS.bestandZahlenLokal();
  var serverText='';
  try{
    var b2=await NS.bestandLaden();
    var f2=(b2.faelle||[]).filter(function(x){return String(x.caseId)===fallId();})[0];
    if(f2)serverText='<br>Am Server gemessen: Falldatensatz jetzt <strong>'+gr(f2.blobBytes)+'</strong>, davon Schnappschüsse <strong>'+gr(f2.schnappschussBytes)+'</strong>.';
  }catch(_e){serverText='<br><em>Die Server-Nachmessung ist erst nach der nächsten Übertragung aussagekräftig.</em>';}
  if(el)el.innerHTML='<div class="exa-warn"><strong>Fertig.</strong> '+ok+' ausgelagert, '+fehl+' unverändert stehen geblieben.<br>'
    +'Vorher: '+vorher.offen+' Schnappschüsse, '+gr(vorher.bytes)+' · Historie gesamt '+gr(vorher.gesamt)+'<br>'
    +'Nachher: '+nachher.offen+' Schnappschüsse, '+gr(nachher.bytes)+' · Historie gesamt '+gr(nachher.gesamt)
    +' <strong>(−'+gr(Math.max(0,vorher.gesamt-nachher.gesamt))+')</strong>'+serverText+'</div>'
    +'<pre style="max-height:220px;overflow:auto;background:#f6f8fa;border:1px solid #e2e9ee;border-radius:8px;padding:9px;font-size:11px">'+E(protokoll.join('\n'))+'</pre>';
  T('Auslagerung abgeschlossen: '+ok+' Einträge verweisen jetzt auf eine echte Datei.');
};
window.__exAblageBestand=function(){return NS.bestandDialog();};

/* Einstieg: in der Export- und Versandhistorie oben eine Zeile mit dem Knopf. */
if(typeof window.showExportHistory==='function'&&!window.__exAblageEinstieg){
  var _exShowAlt=window.showExportHistory;
  window.showExportHistory=function(){
    var r=_exShowAlt.apply(this,arguments);
    try{
      var b=document.getElementById('modalBody');
      if(b&&!b.querySelector('#exaEinstieg')){
        var div=document.createElement('div');
        div.id='exaEinstieg';
        div.className='exa-zeile';
        div.style.margin='0 0 10px';
        /* v182: Der Knopf "Alte Schnappschüsse auslagern …" stand hier. Er war die einmalige
           Nachholung für Einträge aus der Zeit vor dieser Mechanik; der Bestand ist ausgelagert,
           und beim geplanten frischen Start im Büro gibt es keine Altlasten mehr. Der Weg selbst
           bleibt: __exAblage.bestandDialog() in der Browser-Konsole. */
        div.innerHTML='<strong>Exporte im Dokumentenspeicher.</strong> Jeder Export wird beim Erstellen zusätzlich als Datei abgelegt (<span class="exa-pfad">Dokumentenausgang/&lt;Jahr&gt;</span>) und hier mit Prüfsumme nachgewiesen.';
        b.insertBefore(div,b.firstChild);
      }
      setTimeout(function(){NS.pruefeSichtbare();},0);
    }catch(_e){}
    return r;
  };
  try{showExportHistory=window.showExportHistory;}catch(_e){}
  window.__exAblageEinstieg=true;
}
console.info('export-ablage-v1 aktiv: Exporte landen serverseitig im Dokumentenspeicher, der Historieneintrag trägt Verweis + SHA-256.');
/* v195: Export-/Versandhistorie wie Archiv einzeln/sammeltauglich einklappbar. */
(function(){
  var phase4ExpandedV195={};
  function phase4HistoryKeyV195(item,index){
    if(item.dataset.phase4HistoryId)return item.dataset.phase4HistoryId;
    var all=item.querySelectorAll('[onclick]'),i,raw,m;
    for(i=0;i<all.length;i++){
      raw=all[i].getAttribute('onclick')||'';
      m=raw.match(/(?:phase4Delete|phase4Copy)\('([^']+)'\)/);
      if(m)return m[1];
    }
    return 'history-'+index;
  }
  function phase4SetItemExpandedV195(item,expanded){
    var details=item.querySelector('.phase4-history-details-v195');
    var head=item.querySelector('.phase4-history-collapsible-head-v195');
    var toggle=item.querySelector('.phase4-history-toggle-v195');
    if(!details||!head||!toggle)return;
    details.hidden=!expanded;
    item.classList.toggle('phase4-history-collapsed-v195',!expanded);
    head.setAttribute('aria-expanded',String(!!expanded));
    toggle.innerHTML='<span aria-hidden="true">'+(expanded?'▾':'▸')+'</span><span>'+(expanded?'Details ausblenden':'Details anzeigen')+'</span>';
  }
  function phase4InstallHistoryCollapseV195(){
    var list=document.getElementById('phase4HistoryList'),controls,cards,count;
    if(!list)return;
    controls=document.getElementById('phase4HistoryControlsV195');
    if(!controls){
      controls=document.createElement('div');
      controls.id='phase4HistoryControlsV195';
      controls.className='phase4-history-controls-v195';
      controls.innerHTML='<div class="phase4-history-control-buttons-v195"><button class="phase4-history-control-v195" type="button" onclick="phase4SetAllHistoryExpandedV195(true)">Alle aufklappen</button><button class="phase4-history-control-v195" type="button" onclick="phase4SetAllHistoryExpandedV195(false)">Alle zuklappen</button></div><div class="phase4-history-count-v195"></div>';
      list.parentNode.insertBefore(controls,list);
    }
    cards=Array.prototype.slice.call(list.querySelectorAll('.phase4-history-item'));
    cards.forEach(function(item,index){
      var key,head,toggle,details,children;
      if(item.dataset.phase4CollapseV195==='1')return;
      key=phase4HistoryKeyV195(item,index);
      head=item.querySelector('.phase4-history-head');
      if(!head)return;
      item.dataset.phase4CollapseV195='1';
      item.dataset.phase4HistoryKeyV195=key;
      head.classList.add('phase4-history-collapsible-head-v195');
      head.setAttribute('role','button');
      head.tabIndex=0;
      toggle=document.createElement('span');
      toggle.className='phase4-history-toggle-v195';
      var status=head.querySelector('.phase4-status');
      if(status)head.insertBefore(toggle,status);else head.appendChild(toggle);
      details=document.createElement('div');
      details.className='phase4-history-details-v195';
      details.id='phase4HistoryDetailsV195_'+index;
      children=Array.prototype.slice.call(item.children);
      children.forEach(function(node){if(node!==head)details.appendChild(node);});
      item.appendChild(details);
      head.setAttribute('aria-controls',details.id);
      function toggleItem(){
        var next=details.hidden;
        if(next)phase4ExpandedV195[key]=true;else delete phase4ExpandedV195[key];
        phase4SetItemExpandedV195(item,next);
      }
      head.addEventListener('click',toggleItem);
      head.addEventListener('keydown',function(event){
        if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleItem();}
      });
      phase4SetItemExpandedV195(item,!!phase4ExpandedV195[key]);
    });
    count=controls.querySelector('.phase4-history-count-v195');
    if(count)count.textContent=cards.length+' '+(cards.length===1?'Vorgang':'Vorgänge');
  }
  window.phase4SetAllHistoryExpandedV195=function(expanded){
    var list=document.getElementById('phase4HistoryList');
    if(!list)return;
    Array.prototype.slice.call(list.querySelectorAll('.phase4-history-item[data-phase4-collapse-v195="1"]')).forEach(function(item){
      var key=item.dataset.phase4HistoryKeyV195;
      if(key){if(expanded)phase4ExpandedV195[key]=true;else delete phase4ExpandedV195[key];}
      phase4SetItemExpandedV195(item,!!expanded);
    });
  };
  if(typeof window.phase4RefreshHistory==='function'&&!window.__phase4HistoryRefreshCollapseV195){
    var phase4RefreshHistoryBaseV195=window.phase4RefreshHistory;
    window.phase4RefreshHistory=function(){
      var result=phase4RefreshHistoryBaseV195.apply(this,arguments);
      phase4InstallHistoryCollapseV195();
      return result;
    };
    try{phase4RefreshHistory=window.phase4RefreshHistory;}catch(_error){}
    window.__phase4HistoryRefreshCollapseV195=true;
  }
  if(typeof window.showExportHistory==='function'&&!window.__phase4HistoryShowCollapseV195){
    var showExportHistoryBaseV195=window.showExportHistory;
    window.showExportHistory=function(){
      var result=showExportHistoryBaseV195.apply(this,arguments);
      phase4InstallHistoryCollapseV195();
      return result;
    };
    try{showExportHistory=window.showExportHistory;}catch(_error){}
    window.__phase4HistoryShowCollapseV195=true;
  }
  // Quell-ID statt Titel: gleichnamige Schreiben bleiben eindeutig. Vor dem Öffnen
  // prüfen, damit veraltete Kontaktverknüpfungen keine fremde Karte anzeigen.
  window.phase4OpenHistoryEntry=function(id){
    if(typeof id!=='string'||!id||!phase4History().some(function(entry){return String(entry.id)===id;})){
      throw new Error('Dieser Versandeintrag ist im zugehörigen Fall nicht mehr vorhanden. Bitte den Kommunikationsverlauf neu laden.');
    }
    window.showExportHistory();
    document.getElementById('phase4FilterStatus').value='all';
    document.getElementById('phase4FilterChannel').value='all';
    document.getElementById('phase4FilterSearch').value='';
    window.phase4RefreshHistory();
    var card=Array.from(document.querySelectorAll('#phase4HistoryList [data-phase4-history-id]')).find(function(el){return el.dataset.phase4HistoryId===id;});
    if(!card)throw new Error('Der Versandeintrag konnte nicht angezeigt werden. Bitte erneut öffnen.');
    phase4ExpandedV195[id]=true;
    phase4SetItemExpandedV195(card,true);
    card.classList.add('phase4-history-target-v1');
    window.__mobileOpenHistoryEntry?.(id);
    // Fallauswahl und Mobilansicht werden nachträglich aufgebaut. Bis zur ersten
    // Nutzeraktion den Zielausschnitt bei Größenänderungen der Liste nachführen.
    var list=card.closest('#phase4HistoryList'),navigation=new AbortController();
    var resize=new ResizeObserver(function(){
      if(!card.isConnected||!list.clientHeight){stop();return;}
      card.scrollIntoView({block:'start',behavior:'instant'});
    });
    function stop(){resize.disconnect();navigation.abort();}
    ['pointerdown','keydown','wheel','touchstart'].forEach(function(type){
      document.addEventListener(type,stop,{capture:true,passive:true,signal:navigation.signal});
    });
    resize.observe(list);resize.observe(card);
    requestAnimationFrame(function(){
      if(card.isConnected&&!navigation.signal.aborted)card.querySelector('.phase4-history-head')?.focus({preventScroll:true});
    });
  };
  window.phase4InstallHistoryCollapseV195=phase4InstallHistoryCollapseV195;
  setTimeout(phase4InstallHistoryCollapseV195,0);
})();

})();
