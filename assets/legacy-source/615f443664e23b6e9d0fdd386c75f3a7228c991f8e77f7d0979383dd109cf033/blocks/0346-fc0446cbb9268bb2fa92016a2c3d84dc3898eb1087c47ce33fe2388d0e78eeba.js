
/* Eigenes Combobox-Panel fuer die langen, gruppierten Datenvorgaben in Vermoegen/Lebensunterhalt/
   Genehmigungen (Nutzerwunsch): das native <datalist>-Popup schneidet in Safari lange Eintraege ab
   und laesst sich nicht stylen. Dieses Panel zeigt vollen Text, nach Abschnitten gruppiert, filtert
   beim Tippen und laesst freie Eingabe zu. Ein Feld opted per data-combo="<key>" ein; die Auswahl
   schreibt den Wert ins Feld und feuert ein change-Event, sodass die bestehenden onchange-Handler
   (window.__vaField/__luField/__apField) unveraendert weiterlaufen. */
(function(){
  if(window.__finComboInit) return; window.__finComboInit=true;
  var DATA={"vaAssetCats": [["Geld- und Bankvermögen", ["Bargeld", "Anderkonto", "Basiskonto", "Baufinanzierungskonto", "Bausparkonto / Bausparvertrag", "Dispositionskonto", "Festgeldkonto", "Fondsdepot", "Gehaltskonto", "Genossenschaftsanteile", "Geschäftskonto", "Girokonto", "Jugendkonto", "Kreditkartenkonto", "P-Konto", "PayPal / Online-Konten mit Guthaben", "Prämiensparkonto", "Sparkonto", "Stundenkonto", "Tagesgeldkonto", "Treuhandkonto", "Vereinskonto", "Verrechnungskonto", "Währungskonto", "Wertpapierdepot"]], ["Wertpapier- und Beteiligungsvermögen", ["Aktien", "Anleihen", "Investmentfonds / ETFs", "Unternehmensbeteiligung", "Zertifikate"]], ["Versicherungen und Altersvorsorge mit Kapitalwert", ["Fondsgebundene Lebens-/Rentenversicherung", "Kapitallebensversicherung", "Private Unfallversicherung mit Sparanteil", "Rentenversicherung mit Rückkaufswert"]], ["Immobilienvermögen", ["Baugrundstück / Ackerland / Wald", "Eigenheim / Eigentumswohnung", "Erbbaurecht", "Mietshaus"]], ["Bewegliches Vermögen / Sachvermögen", ["Pkw / Motorrad / Wohnmobil / Anhänger / Boot", "Kunstgegenstände / Sammlungen (Münzen, Briefmarken etc.)", "Schmuck / Uhren", "Wertvolle Möbel / Haushaltsgeräte (sofern von Bedeutung)"]], ["Forderungen und Ansprüche", ["Nachlassforderungen (Erbansprüche, Pflichtteilsansprüche)", "Privatdarlehen an Dritte", "Rückzahlungsansprüche (z. B. aus Kautionen, Mietkaution)", "Steuererstattungsansprüche"]], ["Rechte mit Vermögenswert", ["Lizenz- und Urheberrechte", "Nießbrauchrecht", "Nutzungsrechte (z. B. an Grundstücken)", "Wohnrecht"]], ["Sonstige Vermögenswerte", ["Genossenschaftsanteile (z. B. Wohnungsgenossenschaft, Energiegenossenschaft)", "Guthaben aus Bonus-/Treueprogrammen (wenn nennenswert)"]]], "vaDebtCats": [["Wohnen & Energie", ["Gas / Fernwärme", "Mietschulden", "Nebenkosten / Betriebskosten", "Rundfunkbeitrag (ARD/ZDF/Deutschlandradio)", "Stromschulden", "Wasser / Abwasser"]], ["Öffentliche Kassen & Behörden", ["Bußgelder / Verwarnungen (Ordnungsamt, Polizei)", "Geldstrafen (Strafgericht)", "Gerichtskosten", "Rückforderungen Familienkasse (Kindergeld)", "Rückforderungen Jobcenter (SGB II)", "Rückforderungen Sozialamt (SGB XII / Eingliederungshilfe)", "Rückforderungen Unterhaltsvorschusskasse", "Steuerschulden (Finanzamt)"]], ["Banken & Kredite", ["Dispokredit / Kontoüberziehung", "Hypothekendarlehen / Immobilienkredit", "Kreditkartenschulden", "Ratenkredit (Konsumkredit)", "Überziehung von Versandhandels-/Kaufhauskarten (sofern bankähnlich)"]], ["Versicherungen & Gesundheit", ["Beitragsschulden gesetzliche Krankenkasse", "Beitragsschulden Pflegeversicherung", "Beitragsschulden private Krankenversicherung", "Rückforderungen von Kranken-/Renten-/Unfallversicherung"]], ["Konsum, Verträge & laufende Abos", ["Abos (Fitnessstudio, Streaming, Zeitungen etc.)", "Handyvertrag / Mobilfunk", "Internet / Festnetz / Pay-TV", "Kauf auf Raten (Möbel, Elektronik, etc.)", "Versandhandel / Online-Shop (z. B. Otto, Amazon, Klarna etc.)"]], ["Unterhalt & Familienrecht", ["Rückforderung Unterhaltsvorschuss (gegen den Unterhaltspflichtigen)", "Unterhaltsrückstände (Kindesunterhalt, Ehegattenunterhalt)"]], ["Private Schulden", ["Privatdarlehen von Angehörigen", "Privatdarlehen von Freunden/Bekannten", "Schulden bei Vermieter:innen außerhalb der „klassischen“ Miete (z. B. Schadenersatz)"]]], "luIncomeCats": [["Erwerbseinkommen", ["Aufwandsentschädigungen / Übungsleiterpauschale / Ehrenamtspauschale", "Lohn / Gehalt aus sozialversicherungspflichtiger Beschäftigung", "Minijob / geringfügige Beschäftigung", "Selbstständige / freiberufliche Tätigkeit", "Vermögenswirksame Leistungen", "Werkstattlohn (WfbM)"]], ["Renten & Pensionen", ["Gesetzliche Altersrente", "Rente wegen voller / teilweiser Erwerbsminderung", "Witwen- / Witwerrente", "Waisenrente", "Betriebsrente / Zusatzversorgung (z. B. VBL)", "Beamtenpension"]], ["Leistungen bei Arbeitslosigkeit & Reha", ["Arbeitslosengeld I", "Übergangsgeld (z. B. Reha-Maßnahmen)", "Kurzarbeitergeld"]], ["Grundsicherung & Sozialhilfe (SGB II / SGB XII / AsylbLG)", ["Bürgergeld (früher ALG II)", "Sozialhilfe – Hilfe zum Lebensunterhalt", "Grundsicherung im Alter und bei Erwerbsminderung", "Leistungen nach dem Asylbewerberleistungsgesetz", "Persönliches Budget (wenn als Geldleistung ausgezahlt)"]], ["Pflege- & Behinderungsbezogene Leistungen", ["Pflegegeld aus der Pflegeversicherung (Pflegegrad)", "Pflegegeld nach Sozialhilfe (SGB XII), z. B. bei häuslicher Pflege", "Blindengeld / Landesblindengeld", "Pflegezulagen / Pflegezuschläge (z. B. bei Pflegestufe/Pflegegrad)", "Geldleistungen aus der Eingliederungshilfe (z. B. Persönliches Budget)"]], ["Kranken-, Unfall- & Rentenversicherungsleistungen", ["Krankengeld (gesetzliche Krankenversicherung)", "Verletztengeld (Unfallversicherung / Berufsgenossenschaft)", "Unfallrente (gesetzliche Unfallversicherung, BG-Rente)", "Private Berufsunfähigkeitsrente", "Private Unfallrente", "Private Rentenversicherung (Leibrente)"]], ["Familienbezogene Leistungen", ["Kindergeld", "Kinderzuschlag", "Unterhaltsvorschuss", "Elterngeld", "Pflegegeld für Pflegekinder (bei Vormundschaften/Vollmachten relevant)"]], ["Unterhalt & sonstige regelmäßige Zuwendungen", ["Unterhaltszahlungen von Angehörigen (Eltern, Ex-Partner etc.)", "Regelmäßige freiwillige Zuwendungen / Taschengeld von Angehörigen", "Unterhalt nach Scheidung / Trennung"]], ["Einkünfte aus Vermögen", ["Mieteinnahmen / Pachteinnahmen", "Zinsen (Guthaben auf Spar- und Tagesgeldkonten)", "Dividenden / Erträge aus Fonds / ETFs / Aktien", "Einnahmen aus Vermietung/Verpachtung (z. B. Garagen, Ackerland)"]], ["Einmalige & besondere Einnahmen", ["Abfindungen (z. B. bei Beendigung eines Arbeitsverhältnisses)", "Gutschriften aus Bonusprogrammen, Cashback etc. (wenn nennenswert)", "Lotteriegewinne / einmalige Gewinne", "Schadenersatz- und Schmerzensgeldzahlungen (oft zweckbestimmt / privilegiert)", "Urlaubsgeld", "Weihnachtsgeld"]]], "luExpenseCats": [["Wohnen & Unterkunft", ["Heimkosten / Pflegesatz (stationäre Einrichtung)", "Heizung / Gas / Fernwärme", "Miete", "Mietkaution (Zahlung / Ansparung)", "Möblierungs-/Untermietzuschläge", "Nebenkosten / Betriebskosten (Hausgeld, Hausmeister, Müll etc.)", "Rundfunkbeitrag (GEZ)", "Strom", "Wasser / Abwasser"]], ["Gesundheit & Pflege", ["Eigenanteil ambulanter Pflegedienst", "Eigenanteil Pflegeheim / Tagespflege / Kurzzeitpflege", "Heil- und Hilfsmittel (Schuhe, Orthesen, Rollator etc.)", "Nicht verschreibungspflichtige Medikamente", "Pflegeprodukte (Inkontinenzmaterial, Pflegemittel)", "Therapie-/Behandlungskosten (Psychotherapie, Physio, Ergo etc., soweit selbst zu zahlen)", "Zahnersatz / Brille / Hörgeräte (Eigenanteil)", "Zuzahlungen bei Arzt-/Zahnarztbesuchen", "Zuzahlungen Medikamente (Rezeptgebühren)"]], ["Versicherungen & Vorsorge", ["Haftpflichtversicherung", "Hausratversicherung", "Kfz-Versicherung", "Krankenversicherung (gesetzlich / privat, falls selbst zu tragen)", "Lebens-/Rentenversicherung (Beiträge)", "Pflegeversicherung (falls selbst zu tragen)", "Rechtsschutzversicherung", "Unfallversicherung"]], ["Mobilität & Verkehr", ["Einzelfahrscheine / Taxi", "Fahrkarte ÖPNV / Deutschlandticket", "Fahrradreparaturen / E-Scooter / sonstige Mobilität", "Kfz-Kosten (Kraftstoff, Reparaturen, TÜV, Inspektion etc.)", "Kfz-Parkgebühren / Garage / Stellplatz", "Kfz-Steuer", "Wertmarke (mit Eigenbeteiligung)", "Wertmarke (ohne Eigenbeteiligung)"]], ["Kleidung & persönliche Ausstattung (sofern wiederkehrend)", ["Brillenfassungen / Schmuck (in einfachen Kategorien)", "Kleidung / Schuhe", "Taschen / Rucksäcke", "Winterbekleidung / Arbeitskleidung"]], ["Freizeit, Kultur & soziale Teilhabe, Kommunikation & Medien", ["Festnetz / Internet", "Freizeitangebote (Kino, Ausflüge, Schwimmbad etc.)", "Geschenke (für Angehörige, Freunde)", "Handyvertrag / Prepaid-Aufladung", "Hobbys (Basteln, Musik, Spiele, Bücher)", "Teilnahmebeiträge an Gruppenangeboten, Kursen, Begegnungsstätten", "TV-Kabel / Satellitengebühren / Streaming-Dienste", "Urlaub / Reisen (Fahrtkosten, Unterkunft, Verpflegung)", "Vereinsbeiträge (Sport, Musik, etc.)", "Zeitungen / Zeitschriften / Online-Abos"]], ["Unterhalt & familienbezogene Zahlungen", ["Taschengeldzahlungen an Angehörige (falls vereinbart)", "Unterhaltszahlungen an (Ex-)Partner:innen", "Unterhaltszahlungen an Kinder"]], ["Steuern & Abgaben, Betreuungsbezogene & verwaltungstechnische Kosten", ["Grundsteuer (bei Immobilieneigentum)", "Nachzahlungen Einkommensteuer", "Nachzahlungen Kirchensteuer / Solidaritätszuschlag", "Sonstige kommunale Abgaben / Gebühren (Straßenreinigung, Abfall bei Eigentum etc.)", "Aufwandsentschädigung / Vergütung Berufsbetreuer (soweit vom Vermögen gezahlt)", "Gerichtskosten im Betreuungsverfahren (falls nicht Staatskasse)", "Kontoführungsgebühren", "Portokosten / Kopierkosten / Verwaltungskosten"]], ["Schulden, Raten & laufende Verpflichtungen", ["Dispoausgleich", "Inkasso-Ratenzahlungen", "Kreditkartenraten", "Ratenkredite (Bankkredit, Konsumkredit)", "Ratenzahlung Versandhandel / Möbelhaus / Elektronikmarkt", "Rückzahlungsvereinbarungen mit Behörden (Jobcenter, Sozialamt, Familienkasse etc.)", "Unterhaltsrückstände (Ratenzahlungen)"]], ["Einmalige & besondere Ausgaben", ["Anschaffung PC/Tablet/Handy", "Bestattungsvorsorge / Bestattungskosten", "Erstausstattung Wohnung (Möbel, Haushaltsgeräte)", "Gerichtskosten / Anwaltskosten (z. B. in Familien- oder Strafsachen)", "Kosten für Ausweise / Pässe / Führerschein", "Renovierung / Schönheitsreparaturen", "Umzugskosten (Spedition, Transporter, Renovierung)"]]], "luStatus": [["Status / Stadium", ["Gerichtsvollzieher tätig", "Inkassobüro eingeschaltet", "Insolvenzverfahren anhängig / eröffnet", "Laufende Kosten", "Mahnbescheid / Vollstreckungsbescheid", "Mahnung(en)", "Offene Rechnung / Forderung", "Pfändung (Lohn, Konto, Sachen)", "Ratenzahlungsvereinbarung geschlossen", "Ratenzahlungsvereinbarung in Anbahnung"]]], "apCats": [["", ["Wohnungsauflösung / Kündigung Mietvertrag", "Größere Vermögensverfügung / Grundstücksgeschäft", "Freiheitsentziehende Unterbringung (§ 1831 BGB)", "Freiheitsentziehende Maßnahme (§ 1831 Abs. 4 BGB)", "Ärztliche Zwangsmaßnahme (§ 1832 BGB)", "Einwilligung in gefährliche Heilbehandlung / Operation (§ 1829 BGB)", "Erbausschlagung / Erbauseinandersetzung", "Darlehensaufnahme / Bürgschaft", "Heimvertrag / Wechsel der Wohnform", "Schenkung", "Prozessführung / Vergleich", "Sonstiges"]]]};
  window.__finComboData=DATA;
  var panel=null, activeInput=null, flat=[], activeIdx=-1;
  function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  function hi(t,q){ if(!q) return esc(t); var i=t.toLowerCase().indexOf(q.toLowerCase()); if(i<0) return esc(t);
    return esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+q.length))+'</mark>'+esc(t.slice(i+q.length)); }
  function ensurePanel(){
    if(panel) return panel;
    panel=document.createElement('div'); panel.className='fincombo-panel'; panel.setAttribute('role','listbox');
    document.body.appendChild(panel);
    panel.addEventListener('mousedown',function(e){ var o=e.target.closest('.fincombo-opt'); if(o){ e.preventDefault(); choose(o.getAttribute('data-v')); } });
    panel.addEventListener('mousemove',function(e){ var o=e.target.closest('.fincombo-opt'); if(o){ activeIdx=+o.getAttribute('data-i'); paint(); } });
    return panel;
  }
  /* v165 - ANZEIGEGRENZE. Gemessener Anlass (echtes Chrome, ohne Malen, also Untergrenzen):
     eine Liste mit 27.614 Postleitzahlen brauchte beim Oeffnen 142,9 ms, beim Tippen 107,8 ms, fuer
     das ganze Wort "45127" 243,6 ms - und paint() lief bei JEDER Mausbewegung ueber dem Panel ueber
     alle 27.615 Knoten (6,94 ms x ~120 Ereignisse/s = stehende Oberflaeche). Der HTML-String war
     2,17 MB, das Panel bis 953.976 px hoch. Auch die bereits im Einsatz befindlichen 5.200 Vorwahlen
     (ab_phoneArea / ba_phoneArea / sd_vorwahl_festnetz) waren davon betroffen: 32,6 ms beim Oeffnen.
     GEFILTERT WIRD WEITERHIN UEBER DIE GANZE LISTE - begrenzt ist nur, was gezeigt wird. Deshalb
     bleibt jeder Wert auffindbar, auch der letzte ("99998", "Zwoenitz").
     WICHTIG: der Leer-Zweig prueft die GESAMTZAHL der Treffer, nicht die Zahl der Sichtbaren -
     sonst meldete ein Feld mit 27.614 Treffern faelschlich "Kein Treffer". */
  var FINCOMBO_MAX=200;
  /* Ab dieser Listenlaenge oeffnet das Panel erst nach 2 getippten Zeichen. Die Schwelle liegt
     bewusst in einer LEEREN Bandbreite der tatsaechlichen Listengroessen (gemessen ueber alle 99
     Combobox-Schluessel): die laengste kuratierte Liste hat 197 Eintraege (Land), die naechstgroesse
     5.200 (Vorwahlen) - dazwischen existiert kein einziger Schluessel. 1.000 trennt damit sauber
     "vom Menschen gepflegte Auswahl" von "maschinellem Verzeichnis". Alle kuratierten Listen
     verhalten sich unveraendert; nur Vorwahl, PLZ und Ort warten auf zwei Zeichen - sonst saehe der
     Nutzer beim Antippen "01001, 01002, 01003 ...", was niemandem hilft. */
  var FINCOMBO_LANG=1000;
  var FINCOMBO_MIN_Q=2;
  function comboAnzahl(key){ var D=window.__finComboData||DATA, g=(key&&D[key])||[], n=0; for(var i=0;i<g.length;i++){ if(g[i]&&g[i][1]) n+=g[i][1].length; } return n; }
  function comboLang(key){ return comboAnzahl(key)>FINCOMBO_LANG; }
  function verbergen(){ if(panel){ panel.style.display='none'; panel.innerHTML=''; } flat=[]; activeIdx=-1; }
  function render(q){
    /* Listen koennen nach dem Start aus Excel oder aus der bueroweiten Vorschlagslistenpflege
       nachgeladen werden. Deshalb nie aus der eingefrorenen Startreferenz lesen, sondern aus
       demselben aktuellen Register wie comboHasAny()/comboAnzahl(). */
    var D=window.__finComboData||DATA;
    var groups=D[activeInput.getAttribute('data-combo')]||[]; flat=[]; var html=''; var gesamt=0;
    groups.forEach(function(g){
      var name=g[0], opts=(g[1]||[]).filter(function(o){return !q||String(o).toLowerCase().indexOf(q.toLowerCase())>=0;});
      gesamt+=opts.length;
      var rest=FINCOMBO_MAX-flat.length;
      if(!opts.length||rest<=0) return;
      if(opts.length>rest) opts=opts.slice(0,rest);
      html+='<div class="fincombo-group">';
      if(name) html+='<div class="fincombo-head">'+esc(name)+'</div>';
      opts.forEach(function(o){ var i=flat.length; flat.push(o);
        html+='<div class="fincombo-opt" data-i="'+i+'" data-v="'+esc(o).replace(/"/g,'&quot;')+'" role="option">'+hi(o,q)+'</div>'; });
      html+='</div>';
    });
    if(!gesamt) html='<div class="fincombo-empty">Kein Treffer \u2013 der eingegebene Text wird als eigener Wert \u00fcbernommen.</div>';
    else if(gesamt>flat.length) html+='<div class="fincombo-empty">'+flat.length+' von '+gesamt+' Treffern \u2013 weiter tippen, um einzugrenzen.</div>';
    panel.innerHTML=html; activeIdx=-1; paint();
  }
  function paint(){ var o=panel.querySelectorAll('.fincombo-opt'); for(var i=0;i<o.length;i++) o[i].classList.toggle('active', +o[i].getAttribute('data-i')===activeIdx); }
  function position(){
    if(!activeInput||!panel) return;
    if(!document.body.contains(activeInput)){ close(); return; }
    var r=activeInput.getBoundingClientRect();
    // Das Adressbuch scrollt das Formular getrennt von seinen dauerhaft sichtbaren Aktionen.
    // Vorschlaege bleiben deshalb innerhalb des Formulars und verdecken weder Fertig noch Navigation.
    var abForm=activeInput.closest('#addressbookModern .am-edit');
    if(abForm){
      var bounds=abForm.getBoundingClientRect(),view=window.visualViewport;
      var abTop=Math.max(bounds.top,view?view.offsetTop:0),abBottom=Math.min(bounds.bottom,view?view.offsetTop+view.height:innerHeight);
      var abBelow=abBottom-r.bottom-4,abAbove=r.top-abTop-4,abUp=abAbove>abBelow;
      if(r.bottom<abTop||r.top>abBottom||Math.max(abBelow,abAbove)<40){close();return;}
      var abWidth=Math.min(Math.max(r.width,280),bounds.width);
      panel.style.width=abWidth+'px';panel.style.left=Math.max(bounds.left,Math.min(r.left,bounds.right-abWidth))+'px';
      panel.style.maxHeight=Math.min(360,Math.max(abBelow,abAbove))+'px';
      panel.style.top=abUp?'auto':(r.bottom+4)+'px';panel.style.bottom=abUp?(innerHeight-r.top+4)+'px':'auto';
      return;
    }
    var w=Math.min(Math.max(r.width,360),580);
    var left=Math.max(8, Math.min(r.left, window.innerWidth-w-8));
    panel.style.width=w+'px'; panel.style.left=left+'px';
    var below=window.innerHeight-r.bottom, above=r.top;
    var mh=Math.max(160, Math.min(360, (below>240?below:above)-14));
    panel.style.maxHeight=mh+'px';
    if(below<240 && above>below){ panel.style.top='auto'; panel.style.bottom=(window.innerHeight-r.top+4)+'px'; }
    else { panel.style.bottom='auto'; panel.style.top=(r.bottom+4)+'px'; }
  }
  /* v162: hat ein Feld GAR KEINE hinterlegte Liste, wird kein Panel mehr geöffnet - statt eines
     leeren „Kein Treffer"-Kästchens (genau der Nutzerfund bei Titel/Nationalität/PLZ Gericht).
     Bisher löste das jedes Modul für sich: das Fall-Adressbuch setzte data-combo immer (leeres
     Kästchen sichtbar), das Büro-Adressbuch unterdrückte das Attribut, der Fallbeginn baute eine
     eigene Fallback-Kette - drei Notlösungen für dieselbe Wurzel. Ab hier entscheidet EINE Stelle.
     „Kein Treffer" beim Tippen bleibt erhalten: das ist eine echte Aussage über die Eingabe. */
  function comboHasAny(key){ var D=window.__finComboData||DATA, g=(key&&D[key])||[]; for(var i=0;i<g.length;i++){ if(g[i]&&g[i][1]&&g[i][1].length) return true; } return false; }
  function open(input){
    var key=(input&&input.getAttribute)?input.getAttribute('data-combo'):'';
    if(!comboHasAny(key)){ close(); return; }
    activeInput=input; ensurePanel();
    var lang=comboLang(key), wert=String(input.value==null?'':input.value);
    /* Lange Liste + weniger als zwei getippte Zeichen: gar nichts zeigen. Kurze Listen bleiben
       Zeile fuer Zeile beim alten Verhalten - auch das Rendern mit leerem Filter. */
    if(lang&&wert.trim().length<FINCOMBO_MIN_Q){ verbergen(); return; }
    render(lang?wert:''); panel.style.display='block'; position();
  }
  function close(){ if(panel) panel.style.display='none'; activeInput=null; flat=[]; activeIdx=-1; }
  function choose(v){ if(!activeInput) return; var el=activeInput; el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); close(); }
  function scrollTo(){ var el=panel.querySelector('.fincombo-opt[data-i="'+activeIdx+'"]'); if(el) el.scrollIntoView({block:'nearest'}); }
  /* v179: auch <textarea data-combo> - drei der sechs neu angeschlossenen Felder sind mehrzeilig
     (Qualifikation, Datei-Notiz, Kommentar). Bei langen Listen zeigt das Panel ohnehin erst ab
     dem zweiten getippten Zeichen etwas an und verdeckt im Feld darunter nichts. */
  var COMBO_SEL='input[data-combo],textarea[data-combo]';
  document.addEventListener('focusin',function(e){ var el=e.target; if(el&&el.matches&&el.matches(COMBO_SEL)) open(el); });
  document.addEventListener('click',function(e){ var el=e.target;
    if(el&&el.matches&&el.matches(COMBO_SEL)){ if(activeInput!==el||panel.style.display==='none') open(el); return; }
    if(panel && !panel.contains(el)) close();
  });
  document.addEventListener('input',function(e){
    if(activeInput && e.target===activeInput){
      var key=activeInput.getAttribute('data-combo');
      if(comboLang(key)&&String(activeInput.value==null?'':activeInput.value).trim().length<FINCOMBO_MIN_Q){ verbergen(); return; }
      render(activeInput.value);
      if(panel.style.display!=='block') panel.style.display='block';   // v165: nach dem 2. Zeichen wieder aufmachen
      position();
    }
  });
  document.addEventListener('keydown',function(e){
    if(!activeInput || !panel || panel.style.display==='none') return;
    if(e.key==='ArrowDown'){ activeIdx=Math.min(activeIdx+1,flat.length-1); paint(); scrollTo(); e.preventDefault(); }
    else if(e.key==='ArrowUp'){ activeIdx=Math.max(activeIdx-1,0); paint(); scrollTo(); e.preventDefault(); }
    else if(e.key==='Enter'){ if(activeIdx>=0){ choose(flat[activeIdx]); e.preventDefault(); } }
    else if(e.key==='Escape'){ close(); }
    else if(e.key==='Tab'){ close(); }
  });
  window.addEventListener('scroll',function(){ if(activeInput) position(); }, true);
  window.addEventListener('resize',function(){ if(activeInput) position(); });
})();
