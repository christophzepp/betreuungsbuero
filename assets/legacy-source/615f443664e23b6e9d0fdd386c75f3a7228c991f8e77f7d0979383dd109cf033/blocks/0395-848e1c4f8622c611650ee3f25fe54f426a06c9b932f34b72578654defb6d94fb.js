
(function(){
  // ============ Zentrale Prompt-Bibliothek (Registry + Override + UI) ============
  // Metadaten aller bearbeitbaren System-Prompts. Standardtexte in AI_PROMPT_DEFAULTS
  // (weiter unten, wird beim Verdrahten der Prompt-Funktionen befuellt).
  var LIB = window.AI_PROMPT_LIBRARY = [
    {id:'case.system', group:'KI-Fallbesprechung', name:'Fall-Chat – Systemrolle (Einzelfall)', where:'KI-Fallbesprechung, Modus „Nur dieser Fall"', func:'Leitet die KI-Antworten im Fall-Chat; kennt die kompakten Falldaten', model:'gewähltes Chat-Modell'},
    {id:'case.office', group:'KI-Fallbesprechung', name:'Fall-Chat – Systemrolle (büroweit / alle Fälle)', where:'KI-Fallbesprechung, Fall-Switcher „Büroweit"/„Alle Fälle"', func:'Systemrolle bei büroweitem Chat mit Büro-Gesamtbild', model:'gewähltes Chat-Modell'},
    {id:'mail.compose', group:'E-Mail', name:'Mail verfassen – Assistent', where:'E-Mail → Verfassen → KI-Assistent', func:'Hilft beim Formulieren/Verbessern eines Mailentwurfs', model:'gewähltes Chat-Modell'},
    {id:'mail.read', group:'E-Mail', name:'Mail lesen/beantworten – Assistent', where:'E-Mail → Nachricht öffnen → KI-Assistent', func:'Fasst zusammen, schlägt Antwort/Aufgaben vor', model:'gewähltes Chat-Modell'},
    {id:'mail.inline', group:'E-Mail', name:'Inline-@KI im Mailtext', where:'E-Mail-Editor → „@KI …"-Befehl im Text', func:'Führt einen Inline-Schreibbefehl direkt im Text aus', model:'gewähltes Chat-Modell'},
    {id:'field.inline', group:'Allgemein', name:'Inline-@KI in Textfeldern', where:'Freie Textfelder → „@KI …" + Eingabetaste', func:'Ersetzt den @KI-Befehl direkt im Feld durch einen generierten Text', model:'gewähltes Chat-Modell'},
    {id:'mailrule.classify', group:'E-Mail', name:'Systemversand – Ereignis-Klassifikation', where:'Automatischer Mail-/Ereignisversand', func:'Ordnet ausgehende Ereignisse einer Kategorie zu', model:'schnelles Modell'},
    {id:'inbox.system', group:'Posteingang', name:'Posteingang – Dokumentanalyse', where:'Posteingang → KI-Analyse eines Dokuments', func:'Erkennt Stammdaten/Termine/Aufgaben/Wiedervorlagen u. schlägt Übernahmen vor', model:'gewähltes Analyse-Modell'},
    {id:'sr.system', group:'Schuldenregulierung', name:'Schuldenregulierung – Auswertung', where:'Fallakte → Schuldenregulierung → KI-Auslesen', func:'Extrahiert Gläubiger-/Forderungsdaten aus Schreiben', model:'gewähltes Analyse-Modell'},
    {id:'lu.system', group:'Lebensunterhalt', name:'Lebensunterhalt – Bescheid/Kontoauszug auswerten', where:'Fallakte → Lebensunterhalt → Bescheide/Kontoauszüge auswerten', func:'Erkennt neue Leistungen, Änderungen und wiederkehrende Einkünfte aus Bescheiden, Bankauszügen und Kontoübersichten', model:'gewähltes Analyse-Modell'},
    {id:'hi.system', group:'Gesundheit', name:'Gesundheit – Dokumentauswertung', where:'Gesundheit → KI-Auslesen (Arztbrief, Medikationsplan …)', func:'Extrahiert Diagnosen/Medikamente/Termine', model:'gewähltes Analyse-Modell'},
    {id:'fr.system', group:'Fristen', name:'Fristen – Erkennung', where:'Fristen → KI-Fristerkennung aus Dokumenten', func:'Erkennt Fristen samt Fristbeginn/-ende', model:'gewähltes Analyse-Modell'},
    {id:'ap.system', group:'Genehmigungen', name:'Genehmigungspflicht – Einschätzung', where:'Genehmigungen → KI-Einschätzung', func:'Schätzt betreuungsgerichtliche Genehmigungspflicht ein', model:'gewähltes Analyse-Modell'},
    /* KORREKTUR 2026-07-21: stand als „Betreuungsübersicht – Generator" in der Bibliothek, baut aber
       nachweislich die ORDNERSTRUKTUR (ogAiPrompt -> __ogRequestAiSuggestions, Fallintake Schritt
       „Ordnerstruktur"): der Standardtext beginnt mit „… beim Anlegen einer Ordnerstruktur für die
       Fallablage" und es werden vorhandene Ordner + parentId angehängt. Nur Metadaten geändert -
       id und Standardtext bleiben unberührt, damit bestehende Overrides weiter greifen. */
    {id:'og.system', group:'Fallintake', name:'Fallintake – Ordnerstruktur-Vorschlag', where:'Fallbeginn (Intake) → Schritt „Ordnerstruktur" → KI-Vorschläge', func:'Schlägt passende Ablageordner vor (parentId, Ordnername, Begründung)', model:'gewähltes Modell'},
    {id:'report.system', group:'Berichte & Rechnungslegung', name:'Berichte/Rechnungslegung – Doku-Generator', where:'Falldokumentation → Bericht/Rechnungslegung erstellen', func:'Erzeugt Berichtstexte aus Falldaten', model:'gewähltes Modell'},
    {id:'acc.extract', group:'Rechnungslegung', name:'Rechnungslegung – Belegauswertung', where:'Rechnungslegung → KI-Beleganalyse', func:'Extrahiert Buchungen/Belege', model:'gewähltes Analyse-Modell'},
    {id:'acc.match', group:'Rechnungslegung', name:'Rechnungslegung – Abgleich', where:'Rechnungslegung → KI-Abgleich Buchung/Beleg', func:'Ordnet Belege den Buchungen zu', model:'gewähltes Analyse-Modell'},
    {id:'acc.review', group:'Rechnungslegung', name:'Rechnungslegung – Prüfung', where:'Rechnungslegung → KI-Plausibilitätsprüfung', func:'Prüft die Rechnungslegung auf Auffälligkeiten', model:'gewähltes Modell'},
    // Dokumente-Modul (D5, 2026-07-25): KI-Suche im Dokumentenspeicher - Standard wird beim
    // Laden des Dokumente-Blocks per __aiTplReg registriert (dokumente-modul-v1).
    // 2026-07-26 nachgetragen: existierten laengst (registerPrompt im Planungsmodul), fehlten aber
    // in dieser Liste - dadurch in der Promptbibliothek unsichtbar und nicht ueberschreibbar.
    {id:'planning.smart', group:'Bedarfe & Wille', name:'SMART-Ziel formulieren', where:'Fallakte → Bedarfe & Wille → SMART-Assistent', func:'Formt einen Wunsch/Bedarf in ein spezifisches, messbares, attraktives, realistisches und terminiertes Ziel um', model:'gewähltes Chat-Modell'},
    {id:'planning.decision', group:'Bedarfe & Wille', name:'Unterstützte Entscheidungsfindung strukturieren', where:'Fallakte → Bedarfe & Wille → Unterstützte Entscheidungsfindung', func:'Gliedert Frage, Wille, Optionen, Unterstützungsbedarf und Ergebnis nach § 1821 BGB', model:'gewähltes Chat-Modell'},
    {id:'planning.document.extract', group:'Bedarfe & Wille', name:'Einträge aus Dokument erkennen', where:'Fallakte → Bedarfe & Wille → Aus Dokument erkennen', func:'Liest Wünsche, Ziele, Bedarfe, Maßnahmen, Entscheidungen und Überprüfungen aus einem Dokument', model:'gewähltes Chat-Modell'},
    {id:'search.sidebar', group:'Suche', name:'KI-Suche in der Seitenleiste (@ki)', where:'Seitenleiste → Suchfeld → „@ki <Frage>"', func:'Beantwortet eine Frage in natürlicher Sprache aus den Dateien des Falls und nennt die Fundstellen', model:'gewähltes Chat-Modell'},
    {id:'transcription.system', group:'Transkription', name:'Audio-/Video-Transkription – Hauptanweisung', where:'Fallübersicht → Schnellaktionen → Transkript → Transkribieren', func:'Steuert die wortgetreue Transkription, Sprecherwechsel und den Umgang mit unverständlichen Stellen', model:'gewählter Transkriptionsdienst (OpenAI oder Gemini)'},
    {id:'dok.suche', group:'Dokumente', name:'Dokumente – KI-Suche (Antwort mit Quellen)', where:'Dokumente → Suchleiste „KI-Antwort"', func:'Beantwortet Fragen aus den indexierten Dokumenttexten mit Quellenangaben', model:'gewähltes Modell'},
    {id:'dok.analyse', group:'Dokumente', name:'Dokumente – KI-Analyse einer Datei', where:'Dokumente → „…"-Menü einer Datei → KI-Analyse', func:'Zusammenfassung, wichtige Punkte und Fristen aus dem indexierten Text einer Datei', model:'gewähltes Modell'},
    {id:'dok.chat', group:'Dokumente', name:'Datei-Explorer – KI-Chat der Leseansicht', where:'Datei-Explorer → Leseansicht → KI-Assistent', func:'Beantwortet Folgefragen über alle in der Leseansicht aktivierten Dokumente', model:'gewähltes Chat-Modell'},
    {id:'doc.fill', group:'Dokumentenchat', name:'Dokument ausfüllen – Hauptanweisung', where:'Dokument öffnen → KI füllt offene Felder', func:'Der zentrale Prompt zum Ausfüllen von Formularfeldern', model:'gewähltes Modell'},
    {id:'doc.interview', group:'Dokumentenchat', name:'Dokument ausfüllen – Rückfrage-Runde', where:'Dokument → KI-Rückfrage beantworten', func:'Verarbeitet die Antwort auf eine Rückfrage der KI', model:'gewähltes Modell'},
    {id:'arch.note.case', group:'Archivnotizen', name:'Archivnotiz – Fallakte', where:'Fallakte → Archiv → Notiz per KI', func:'Fasst eine Archivfassung als interne Notiz zusammen', model:'gewähltes Modell'},
    {id:'arch.note.office', group:'Archivnotizen', name:'Archivnotiz – Büro-Dokumente', where:'Büroorganisation → Archiv → Notiz per KI', func:'Wie Fallakte, aber für büroweite Dokumente', model:'gewähltes Modell'},
    {id:'acc.bankfile', group:'Rechnungslegung', name:'Rechnungslegung – Bankdatei auslesen', where:'Rechnungslegung → Kontoauszug/Bankdatei einlesen', func:'Liest Bankumsätze aus der Originaldatei', model:'gewähltes Analyse-Modell'},
    {id:'doku.classify', group:'Falldokumentation', name:'Falldokumentation – Vorgang klassifizieren', where:'Falldokumentation → Notiz/Chatverlauf per KI einordnen', func:'Ordnet Text einem Betreuungsvorgang zu', model:'gewähltes Modell'},
    {id:'fin.receipt', group:'Finanzen (Büro)', name:'Beleg/Rechnung erkennen (Originaldatei)', where:'Büro-Finanzen → Belege → KI-erkennen', func:'Liest Aussteller, Betrag, Datum, Rechnungsnummer aus Bild/PDF', model:'gewähltes Analyse-Modell'},
    {id:'fin.receipt.text', group:'Finanzen (Büro)', name:'Beleg/Rechnung erkennen (Text-Rückfall)', where:'Büro-Finanzen → Belege → KI-erkennen, wenn die Originaldatei scheitert', func:'Gleiche Felder, aber nur aus dem OCR-Text', model:'gewähltes Analyse-Modell'},
    {id:'fin.statement', group:'Finanzen (Büro)', name:'Kontoauszug – Buchungen extrahieren', where:'Büro-Finanzen → Kontoauszüge → KI-erkennen', func:'Zerlegt den Auszugstext in einzelne Buchungen', model:'gewähltes Analyse-Modell'},
    {id:'fin.bookings', group:'Finanzen (Büro)', name:'Buchungsliste – Gesamtanalyse', where:'Büro-Finanzen → Buchungen → KI-Analyse (Gesamt)', func:'Verbessert Empfänger/Sender und schlägt private Buchungen vor', model:'gewähltes Analyse-Modell'},
    {id:'fin.private', group:'Finanzen (Büro)', name:'Private Buchungen erkennen', where:'Büro-Finanzen → Buchungen → private Abbuchungen markieren', func:'Findet private Ausgaben auf dem Geschäftskonto', model:'gewähltes Modell'},
    {id:'fin.match', group:'Finanzen (Büro)', name:'Belege ↔ Buchungen zuordnen', where:'Büro-Finanzen → Belege den Bankbuchungen zuordnen', func:'Ordnet Belege den passenden Buchungen zu', model:'gewähltes Modell'},
    {id:'banking.invoice.transfer', group:'Banking', name:'Rechnung → Überweisungsentwurf', where:'Banken & Zahlungsverkehr → Überweisungen → Neue Überweisung aus Rechnung', func:'Extrahiert Zahlungsdaten aus einer Rechnung und bereitet einen einmaligen Überweisungsentwurf vor', model:'gewähltes Analyse-Modell'},
    {id:'banking.invoice.recurring', group:'Banking', name:'Rechnung → Intervall-Zahlung', where:'Banken & Zahlungsverkehr → Intervall-Zahlungen → Neue Intervall-Zahlung aus Rechnung', func:'Extrahiert Zahlungs- und Intervallangaben aus einer Rechnung und bereitet eine Intervall-Zahlung vor', model:'gewähltes Analyse-Modell'},
    {id:'inbox.letter', group:'Posteingang', name:'Posteingang – Schreiben entwerfen', where:'Posteingang → Antwortschreiben aus Stichpunkten', func:'Formuliert ein förmliches Schreiben', model:'gewähltes Modell'},
    {id:'ci.extract', group:'Fallintake', name:'Fallintake – Übergabeunterlagen auswerten', where:'Fallbeginn (Intake) → KI-Analyse der Unterlagen', func:'Der Hauptprompt: erkennt Stammdaten, Vermögen, Kontakte, Termine, Aufgaben und Wiedervorlagen', model:'gewähltes Analyse-Modell'},
    {id:'ci.doctitle', group:'Fallintake', name:'Fallintake – Dokumenttitel vorschlagen', where:'Fallbeginn/Fallabschluss → Titel eines Dokuments', func:'Schlägt einen kurzen Dokumenttitel vor (max. 8 Wörter)', model:'schnelles Modell'},
    {id:'ci.docsdraft', group:'Fallouttake', name:'Fallabschluss – Brieftexte entwerfen', where:'Fallabschluss (Outtake) → geplante Schreiben per KI entwerfen', func:'Entwirft die Texte aller geplanten Schlussschreiben', model:'gewähltes Modell'},
    {id:'mail.quickreply', group:'E-Mail', name:'Mail – Antwortentwurf (Schnellaktion)', where:'E-Mail → Nachricht → „KI-Antwort"', func:'Entwirft direkt eine Antwort auf die Nachricht', model:'gewähltes Modell'},
  ];
  var DEF = window.AI_PROMPT_DEFAULTS = window.AI_PROMPT_DEFAULTS || {}; // id -> Standard-Anweisung (beim Verdrahten gesetzt)
  /* Nutzerfrage 2026-07-21 „manche Prompts sind abgeschnitten?": Sie sind es NICHT. Der editierbare
     Teil endet dort, wo die Software zur Laufzeit die LEBENDEN DATEN anhaengt (Dokumenttext, Fall-
     liste, JSON-Kontext …). Das ist Absicht - diese Daten duerfen nicht mit-editiert werden, sonst
     stuende im Prompt ein alter Fall. Damit die Anzeige nicht mehr wie ein Abbruch mitten im Satz
     wirkt, steht der angehaengte Teil jetzt als Hinweis unter dem Feld. Quelle je Eintrag ist die
     jeweilige Prompt-Funktion (Zeilennummer im Kommentar). */
  var TAIL = {
    'doc.fill':'die offenen Felder, den Falldatenkontext und ggf. hochgeladene Unterlagen',
    'doc.interview':'die Rückfrage, deine Antwort und den Felderstand',
    'arch.note.case':'den Inhalt der zu archivierenden Fassung',
    'arch.note.office':'den Inhalt der zu archivierenden Fassung',
    'acc.bankfile':'die beigefügte Bankdatei',
    'acc.extract':'den Namen der betreuten Person und die auszuwertenden Originaldokumente',
    'doku.classify':'die Notiz bzw. den Chatverlauf und die zulässigen Feldwerte',
    'fin.receipt':'die Belegdatei selbst (Bild oder PDF)',
    'fin.receipt.text':'den OCR-Text des Belegs (max. 12.000 Zeichen)',
    'fin.statement':'die Originaldatei des Kontoauszugs plus OCR-Text als Zusatzkontext',
    'fin.bookings':'die Buchungen im aktuellen Filter als JSON',
    'fin.private':'die zu prüfenden Buchungen als JSON',
    'fin.match':'die Belege und die Buchungskandidaten als JSON',
    'banking.invoice.transfer':'den Dateinamen und den lokal erkannten OCR-Text; je nach Einstellung oder fallweiser Freigabe zusätzlich die Originalrechnung als Bild oder PDF',
    'banking.invoice.recurring':'den Dateinamen und den lokal erkannten OCR-Text; je nach Einstellung oder fallweiser Freigabe zusätzlich die Originalrechnung als Bild oder PDF',
    'inbox.letter':'deine Stichpunkte und den Fallbezug',
    'ci.extract':'die hochgeladenen Unterlagen bzw. deren OCR-Text',
    'ci.doctitle':'den Dokumenttyp und den Dokumentinhalt',
    'ci.docsdraft':'die Liste der geplanten Schreiben und den Fallkontext',
    'mail.quickreply':'die Originalnachricht (max. 6.000 Zeichen)',
    'case.system':      'die Schnellaktions-Referenz und die kompakten Falldaten des offenen Falls',           /* 6933 */
    'case.office':      'die Schnellaktions-Referenz und das Bueroweite Gesamtbild aller Faelle',              /* 6932 */
    'mail.compose':     '„FALLBEZUG: …" mit dem gewaehlten Fall und dem bisherigen Mailentwurf',               /* 59197 */
    'mail.read':        '„FALLBEZUG: …" mit dem gewaehlten Fall und der geoeffneten Nachricht',                /* 60338 */
    'mail.inline':      '„ANWEISUNG DES NUTZERS …" mit dem @KI-Befehl und dem umgebenden Mailtext',            /* 59338 */
    'mailrule.classify':'den Vorgang als JSON (Dokumenttitel, Dateiname, Empfaenger …)',                       /* 22090 */
    'inbox.system':     'die Liste der bekannten Faelle und danach den OCR-Text des Dokuments',                /* 38073 */
    'sr.system':        'den Dokumenttext (max. 12.000 Zeichen)',                                              /* 47882 */
    'lu.system':        'den aktuellen Fall, bestehende Lebensunterhalts-Eintraege und die OCR-/Dateitexte',    /* 50081 */
    'hi.system':        'den Dokumenttext (max. 8.000 Zeichen)',                                               /* 48487 */
    'fr.system':        'den Dokumenttext (max. 16.000 Zeichen)',                                              /* 49403 */
    'ap.system':        'die konkrete Fragestellung des Betreuers und den Dokumenttext',                       /* 50154 */
    'og.system':        'die bereits vorhandenen Ordner (id: Pfad), den Fallkontext als JSON und die Schlussanweisung zu parentId/Ordnername/Begruendung', /* 33592 */
    'report.system':    'Verlauf, Falldokumentation und offene Rueckfragen des gewaehlten Berichts',           /* 4330 */
    'acc.extract':      'den Namen der betreuten Person und die auszuwertenden Originaldokumente',             /* 15687 */
    'acc.match':        'den Abgleichmodus und die Buchungen/Belege als JSON',                                 /* 15890 */
    'acc.review':       'den Datenkontext der Rechnungslegung als JSON',                                       /* 15982 */
    'transcription.system':'die gewählte Sprache sowie optional eingegebene Namen und Fachbegriffe',
    'dok.suche':        'die FRAGE des Nutzers + die nummerierten Textauszüge (Datei, Seite, Text) aus der Volltextsuche',
    'dok.analyse':      'der DATEINAME + der indexierte DOKUMENTTEXT (je Seite) der gewählten Datei',
    'dok.chat':         'Ordnerbezug, Liste und Seitentexte aller in der Leseansicht aktivierten Dokumente sowie den bisherigen Gesprächsverlauf'
  };
  /* Platzhalter, die INNERHALB des Textes ersetzt werden (nicht angehaengt) - beim Bearbeiten
     stehenlassen, sonst fehlt die Einsetzung. */
  var PLACEHOLDERS = {
    'report.system':'{{reportTitle}} → Titel des jeweiligen Berichts'   /* 4330 */
  };
  
  // ---------------- Override-Speicher ----------------
  function ovBuero(){ try{return (window.__uiPrefs&&window.__uiPrefs.aiPromptOverrides)||{};}catch(_e){return {};} }
  function ovPers(){ try{return (window.bueroLocal&&window.bueroLocal.aiPromptOverrides)||{};}catch(_e){return {};} }
  var LEGACY_PROMPT_OVERRIDES = {
    'doc.interview':'Du unterstützt einen rechtlichen Betreuer beim Ausfüllen des Dokuments „'
  };
  function usableOverride(id,value){
    return typeof value==='string'&&value.trim()&&value.trim()!==LEGACY_PROMPT_OVERRIDES[id];
  }
  // __aiTpl(id): persönlicher Override > büroweiter Override > Software-Standard
  window.__aiTpl=function(id){
    try{ var p=ovPers()[id]; if(usableOverride(id,p))return p; }catch(_e){}
    try{ var b=ovBuero()[id]; if(usableOverride(id,b))return b; }catch(_e){}
    return DEF[id]!=null?DEF[id]:'';
  };
  window.__aiTplDefault=function(id){ return DEF[id]!=null?DEF[id]:''; };
  window.__aiTplGet=function(id,scope){ var o=(scope==='pers')?ovPers():ovBuero(); return usableOverride(id,o[id])?o[id]:''; };
  window.__aiTplHasOverride=function(id){ return !!(usableOverride(id,ovPers()[id])||usableOverride(id,ovBuero()[id])); };
  // Standard registrieren (aus der Prompt-Funktion beim Verdrahten)
  window.__aiTplReg=function(id,def){ if(DEF[id]==null)DEF[id]=def; return window.__aiTpl(id); };

  function putBueroOverride(map){
    try{
      var pref=Object.assign({},window.__uiPrefs||{});
      pref.aiPromptOverrides=map;
      window.__uiPrefs=pref;
      return fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:pref})})
        .then(function(r){if(r.ok){window.__uiPrefs=pref;return true;}throw 0;});
    }catch(_e){ return Promise.reject(_e); }
  }
  // scope: 'buero' | 'pers'
  window.__aiTplSave=function(id,text,scope){
    text=String(text==null?'':text);
    if(scope==='pers'){
      try{ if(!window.bueroLocal.aiPromptOverrides)window.bueroLocal.aiPromptOverrides={}; if(text.trim())window.bueroLocal.aiPromptOverrides[id]=text; else delete window.bueroLocal.aiPromptOverrides[id]; if(window.saveBueroLocal)window.saveBueroLocal(); }catch(_e){}
      if(typeof toast==='function')toast(text.trim()?'Persönlicher Prompt gespeichert.':'Persönlicher Prompt zurückgesetzt.');
      return Promise.resolve(true);
    }
    var map=Object.assign({},ovBuero()); if(text.trim())map[id]=text; else delete map[id];
    return putBueroOverride(map).then(function(){ if(typeof toast==='function')toast(text.trim()?'Büroweiter Prompt gespeichert.':'Büroweiter Prompt zurückgesetzt.'); return true; })
      .catch(function(){ if(typeof toast==='function')toast('Speichern fehlgeschlagen (nur Admin darf büroweite Prompts ändern).'); return false; });
  };
  window.__aiTplReset=function(id,scope){ return window.__aiTplSave(id,'',scope); };

  // ---------------- UI ----------------
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  // scope: 'buero' (Admin) | 'pers' (Direktverbindung, persönlich)
  window.__aiPromptLibraryHTML=function(scope){
    scope=(scope==='pers')?'pers':'buero';
    var groups={}; var order=[];
    LIB.forEach(function(e){ if(!groups[e.group]){groups[e.group]=[];order.push(e.group);} groups[e.group].push(e); });
    var scopeLbl = scope==='pers' ? 'persönlich (nur für dich)' : 'büroweit (für alle im Büro)';
    var h = '<div class="aipl" data-scope="'+scope+'">';
    h += '<div class="aipl-intro">Bearbeite die System-Prompts der KI-Funktionen. Änderungen wirken <b>'+scopeLbl+'</b>. '
      + (scope==='pers'?'Deine persönliche Fassung hat Vorrang vor der büroweiten Vorgabe.':'')
      + ' Leeres Feld + Speichern = Software-Standard.</div>';
    // ---- Schnellprompts ----
    h += '<div class="aipl-grp"><button type="button" class="aipl-ghead" onclick="window.__aiplToggleGroup(this)"><span class="aipl-chev">▸</span>Schnellprompts (Chat-Chips) <small>'+ (window.__aiPromptPresets?(window.__aiPromptPresets('case').length+window.__aiPromptPresets('mail').length+window.__aiPromptPresets('mailRead').length+window.__aiPromptPresets('dokRead').length):0) +' Einträge</small></button>'
      + '<div class="aipl-gbody" hidden>'+window.__aiPromptQuickManagerHTML()+'</div></div>';
    // ---- System-Prompts je Gruppe ----
    order.forEach(function(g){
      var items=groups[g];
      h += '<div class="aipl-grp"><button type="button" class="aipl-ghead" onclick="window.__aiplToggleGroup(this)"><span class="aipl-chev">▸</span>'+esc(g)+' <small>'+items.length+' Prompt'+(items.length>1?'s':'')+'</small></button><div class="aipl-gbody" hidden>';
      items.forEach(function(e){
        var over=window.__aiTplHasOverride(e.id);
        h += '<div class="aipl-item" data-id="'+esc(e.id)+'">'
          + '<button type="button" class="aipl-ihead" onclick="window.__aiplToggleItem(this)"><span class="aipl-chev">▸</span>'
          + '<span class="aipl-iname">'+esc(e.name)+(over?' <span class="aipl-badge">geändert</span>':'')+'</span>'
          + '<span class="aipl-imeta">'+esc(e.where)+'</span></button>'
          + '<div class="aipl-ibody" hidden>'
          + '<div class="aipl-metarow"><span><b>Ort:</b> '+esc(e.where)+'</span><span><b>Funktion:</b> '+esc(e.func)+'</span><span><b>Modell:</b> '+esc(e.model)+'</span></div>'
          + '<textarea class="aipl-ta" id="aiplTa_'+scope+'_'+esc(e.id)+'" spellcheck="false" placeholder="(Software-Standard – zum Überschreiben hier tippen)">'+esc(window.__aiTplGet(e.id,scope)||window.__aiTplDefault(e.id))+'</textarea>'
          + (PLACEHOLDERS[e.id]?'<div class="aipl-note"><b>Platzhalter im Text:</b> '+esc(PLACEHOLDERS[e.id])+' – bitte stehen lassen.</div>':'')
          + (TAIL[e.id]?'<div class="aipl-note"><b>Danach hängt die Software automatisch an:</b> '+esc(TAIL[e.id])+'. Dieser Teil ist bewusst nicht bearbeitbar – er wird bei jedem Aufruf neu aus den aktuellen Daten gebaut.</div>':'')
          + '<div class="aipl-actions"><button type="button" class="aipl-btn primary" onclick="window.__aiplSave(\''+esc(e.id)+'\',\''+scope+'\')">Speichern</button>'
          + '<button type="button" class="aipl-btn" onclick="window.__aiplLoadDefault(\''+esc(e.id)+'\',\''+scope+'\')">Standard einfügen</button>'
          + '<button type="button" class="aipl-btn danger" onclick="window.__aiplReset(\''+esc(e.id)+'\',\''+scope+'\')">Auf Standard zurücksetzen</button></div>'
          + '</div></div>';
      });
      h += '</div></div>';
    });
    h += '</div>';
    return h;
  };
  // Schnellprompt-Verwaltung (nutzt vorhandenes __aiPrompt*-System, büroweit)
  window.__aiPromptQuickManagerHTML=function(){
    var kinds=[['case','KI-Fallbesprechung'],['mail','Mail verfassen'],['mailRead','Mail lesen/beantworten'],['dokRead','Datei-Explorer · Leseansicht']];
    var h='<div class="aiplq-intro">Schnellprompts erscheinen als anklickbare Chips im jeweiligen Chat. Software-Standards (<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" style="vertical-align:-2px"><rect x="4.5" y="11" width="15" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg>) bleiben erhalten; eigene lassen sich hinzufügen, sortieren, löschen. Speicherung büroweit.</div>';
    kinds.forEach(function(k){
      var list=(window.__aiPromptPresets?window.__aiPromptPresets(k[0]):[])||[];
      h+='<div class="aiplq-block"><div class="aiplq-title">'+esc(k[1])+'</div><div class="aiplq-list" id="aiplq_'+k[0]+'">'+list.map(function(t,i){
        var cur=(window.__aiPromptIsCurated?window.__aiPromptIsCurated(k[0],t):false);
        return '<div class="aiplq-row"><span class="aiplq-txt">'+esc(t)+'</span>'
          +'<button type="button" class="aipl-mini" title="Nach oben" '+(i===0?'disabled':'')+' onclick="window.__aiPromptMove(\''+k[0]+'\','+i+',-1);window.__aiplRefreshQuick(\''+k[0]+'\')">↑</button>'
          +'<button type="button" class="aipl-mini" title="Nach unten" '+(i===list.length-1?'disabled':'')+' onclick="window.__aiPromptMove(\''+k[0]+'\','+i+',1);window.__aiplRefreshQuick(\''+k[0]+'\')">↓</button>'
          +(cur?'<span class="aiplq-lock" title="Software-Standard"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" style="vertical-align:-2px"><rect x="4.5" y="11" width="15" height="9" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg></span>':'<button type="button" class="aipl-mini danger" title="Löschen" onclick="window.__aiPromptDelete(\''+k[0]+'\','+i+');window.__aiplRefreshQuick(\''+k[0]+'\')">×</button>')
          +'</div>';
      }).join('')+'</div>'
      +'<div class="aiplq-add"><input type="text" id="aiplqNew_'+k[0]+'" placeholder="Neuen Schnellprompt für „'+esc(k[1])+'" …"><button type="button" class="aipl-btn" onclick="window.__aiplQuickAdd(\''+k[0]+'\')">Hinzufügen</button></div></div>';
    });
    return h;
  };
  window.__aiplRefreshQuick=function(kind){
    try{ var box=document.getElementById('aiplq_'+kind); if(!box)return; var wrap=box.closest('.aiplq-block'); if(wrap){ var tmp=document.createElement('div'); tmp.innerHTML=window.__aiPromptQuickManagerHTML(); /* re-render just this block */ } }catch(_e){}
    // einfach die gesamte Schnellprompt-Sektion neu rendern:
    document.querySelectorAll('.aipl-gbody').forEach(function(b){ if(b.querySelector('.aiplq-block')){ b.innerHTML=window.__aiPromptQuickManagerHTML(); } });
  };
  window.__aiplQuickAdd=function(kind){
    var inp=document.getElementById('aiplqNew_'+kind); var t=inp?String(inp.value||'').trim():''; if(!t)return;
    var l=(window.__aiPromptPresets?window.__aiPromptPresets(kind):[]).slice(); if(l.indexOf(t)<0)l.push(t);
    if(window.__aiPromptSaveList)window.__aiPromptSaveList(kind,l);
    if(inp)inp.value=''; window.__aiplRefreshQuick(kind);
  };
  window.__aiplToggleGroup=function(btn){ var b=btn.nextElementSibling; if(!b)return; b.hidden=!b.hidden; var c=btn.querySelector('.aipl-chev'); if(c)c.textContent=b.hidden?'▸':'▾'; };
  window.__aiplToggleItem=function(btn){ var b=btn.nextElementSibling; if(!b)return; b.hidden=!b.hidden; var c=btn.querySelector('.aipl-chev'); if(c)c.textContent=b.hidden?'▸':'▾'; };
  window.__aiplLoadDefault=function(id,scope){ var ta=document.getElementById('aiplTa_'+scope+'_'+id); if(ta)ta.value=window.__aiTplDefault(id); };
  window.__aiplSave=function(id,scope){ var ta=document.getElementById('aiplTa_'+scope+'_'+id); if(!ta)return; var v=ta.value; if(String(v||'').trim()===String(window.__aiTplDefault(id)||'').trim())v=''; window.__aiTplSave(id,v,scope==='pers'?'pers':'buero').then(function(){ window.__aiplMarkBadge(id); }); };
  window.__aiplReset=function(id,scope){ var ta=document.getElementById('aiplTa_'+scope+'_'+id); window.__aiTplReset(id,scope==='pers'?'pers':'buero').then(function(ok){ if(ok!==false&&ta)ta.value=window.__aiTplDefault(id); window.__aiplMarkBadge(id); }); };
  window.__aiplMarkBadge=function(id){ try{ document.querySelectorAll('.aipl-item[data-id="'+id+'"] .aipl-iname').forEach(function(n){ var b=n.querySelector('.aipl-badge'); var has=window.__aiTplHasOverride(id); if(has&&!b){ n.insertAdjacentHTML('beforeend',' <span class="aipl-badge">geändert</span>'); } else if(!has&&b){ b.remove(); } }); }catch(_e){} };
})();
