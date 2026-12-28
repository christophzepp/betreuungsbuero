
(function(){
  'use strict';
  const STORAGE_KEY='bb_suggestion_registry_v1';
  const OFFICE_KEY='suggestion_registry';
  const defaults={fields:{}};
  let overrides={version:1,fields:{}},loaded=false,loadedMode='',adopted=false,collecting=false,lastCheck=null,selectedKey='',query='',category='all',drag=null,collapsed={};
  const LABELS={
    vaAssetCats:['Vermögen','Vermögensart'],vaDebtCats:['Vermögen','Schuldenart / Kategorie'],luIncomeCats:['Lebensunterhalt','Einnahmenart'],luExpenseCats:['Lebensunterhalt','Ausgabenart'],luStatus:['Schulden','Status / Stadium'],apCats:['Genehmigungen','Art des Geschäfts'],
    doku_actorGroup:['Falldokumentation','Akteursgruppe'],doku_actor:['Falldokumentation','Akteursdetails'],doku_type:['Falldokumentation','Vorgangsart'],doku_detail:['Falldokumentation','Vorgangsdetails'],doku_contactType:['Falldokumentation','Kontaktart'],
    /* v166 - EINDEUTIGE BESCHRIFTUNGEN. Der Katalog fuehrte dieselbe Beschriftung mehrfach: „PLZ"
       dreimal (Stammdaten, Fall-Adressbuch, Buero-Adressbuch), „Ort" dreimal, dazu Status, Rolle,
       Anrede, Titel und die drei Vorwahl-Felder. Das Buero sah drei gleich benannte Eintraege und
       konnte nicht erkennen, welcher zu welchem Eingabefeld gehoert - dieselbe Mehrdeutigkeit, die
       v164 bei den Ausweisfeldern abgeraeumt hat, und dort ist auch die Loesung entlehnt: die
       BESCHRIFTUNG nennt den Ort. Der Bereich heisst jetzt „Fall-Adressbuch" statt „Adressbuch" -
       das ist die Bezeichnung, die die Oberflaeche ohnehin ueberall benutzt, und sie steht sauber
       neben „Buero-Adressbuch". */
    ab_status:['Fall-Adressbuch','Status (Fall-Adressbuch)'],ab_role:['Fall-Adressbuch','Rolle (Fall-Adressbuch)'],ab_salutation:['Fall-Adressbuch','Anrede (Fall-Adressbuch)'],ab_title:['Fall-Adressbuch','Titel (Fall-Adressbuch)'],ab_houseLetter:['Fall-Adressbuch','Hausnummer-Zusatz (Fall-Adressbuch)'],ab_plz:['Fall-Adressbuch','PLZ (Fall-Adressbuch)'],ab_ort:['Fall-Adressbuch','Ort (Fall-Adressbuch)'],ab_phoneArea:['Fall-Adressbuch','Vorwahl (Fall-Adressbuch)'],ab_mobileArea:['Fall-Adressbuch','Vorwahl Mobil (Fall-Adressbuch)'],ab_faxArea:['Fall-Adressbuch','Vorwahl Fax (Fall-Adressbuch)'],
    ba_status:['Büro-Adressbuch','Status (Büro-Adressbuch)'],ba_role:['Büro-Adressbuch','Rolle (Büro-Adressbuch)'],ba_salutation:['Büro-Adressbuch','Anrede (Büro-Adressbuch)'],ba_title:['Büro-Adressbuch','Titel (Büro-Adressbuch)'],ba_houseLetter:['Büro-Adressbuch','Hausnummer-Zusatz (Büro-Adressbuch)'],ba_postal:['Büro-Adressbuch','PLZ (Büro-Adressbuch)'],ba_city:['Büro-Adressbuch','Ort (Büro-Adressbuch)'],ba_institution:['Büro-Adressbuch','Institution (Büro-Adressbuch)'],ba_phoneArea:['Büro-Adressbuch','Vorwahl (Büro-Adressbuch)'],ba_mobileArea:['Büro-Adressbuch','Vorwahl Mobil (Büro-Adressbuch)'],ba_faxArea:['Büro-Adressbuch','Vorwahl Fax (Büro-Adressbuch)'],
    office_jobTitle:['Büroorganisation','Funktion / Berufsbezeichnung'],hiFach:['Gesundheit','Fachrichtung'],luFreq:['Lebensunterhalt','Frequenz'],
    provision_types_v156:['Stammdaten','Vorsorge- und Sterbeangelegenheiten – Dokumentart'],
    /* v179 (#223) */
    km_art:['Kontaktmonitor','Art des Kontakts'],km_notiz:['Kontaktmonitor','Notiz zum Kontakt'],
    qm_fbTitle:['Qualifikationsmanager','Titel der Fortbildung'],qm_qual:['Qualifikationsmanager','Qualifikation / Berufsabschluss'],qm_sonder:['Qualifikationsmanager','Sonderaufgaben'],
    dok_wvNotiz:['Datei-Explorer','Wiedervorlage – Notiz'],dok_dateiNotiz:['Datei-Explorer','Notiz zur Datei'],dok_kommentar:['Datei-Explorer','Kommentar (Leseansicht)'],
    gdp_area:['Bedarfe & Wille','Lebensbereich'],gdp_status:['Bedarfe & Wille','Status'],gdp_priority:['Bedarfe & Wille','Priorität'],
    /* v164: Die vier Felder der Ausweistabelle stehen unter dem Schluessel, den das Eingabefeld
       wirklich abfragt (data-combo="sd_idart" usw.) - siehe ALT_NEU weiter unten. Die Beschriftung
       nennt den Ort: Stammdaten, Tabelle "Personenidentifikationsnummern". Bei der Statusspalte
       haengt die gueltige Liste von der Ausweisart derselben Zeile ab (identifiersStatusKeyV160),
       deshalb drei getrennte Eintraege statt eines mehrdeutigen "Status". */
    sd_idart:['Stammdaten','Personenidentifikationsnummern – Art'],
    sd_idstatus:['Stammdaten','Personenidentifikationsnummern – Status (allgemeine Ausweise)'],
    sd_aufenthaltsstatus:['Stammdaten','Personenidentifikationsnummern – Status (Aufenthaltstitel/Duldung)'],
    sd_beitragsstatus:['Stammdaten','Personenidentifikationsnummern – Status (Beitragsservice/Sozialverwaltung)']
  };
  const SD_LABELS={anrede:'Anrede',titel:'Titel',geschlecht:'Geschlecht',familienstand:'Familienstand',nationalitaet:'Nationalität',land:'Land',ort:'Ort (Stammdaten)',plz:'PLZ (Stammdaten)',hausnummer:'Hausnummer (alle Anschriften)',hausbuchstabe:'Hausnummer-Zusatz (Stammdaten/Wohnen)',institution:'Institution / Einrichtung',wohneinrichtung:'Wohnen – Einrichtung',blutgruppe:'Blutgruppe',religion:'Religion',merkzeichen:'Merkzeichen',gdb:'GdB',pflegegrad:'Pflegegrad',wertmarke:'Wertmarke',unterkunftsart:'Unterkunftsart',heizung:'Heizung',warmwasser:'Warmwasser',benefits_kategorie:'Leistungs-Kategorie',sgb_grundlage:'SGB-Grundlage',sgb_leistung:'SGB-Leistung',aufenthaltsstatus:'Aufenthaltsstatus',beitragsstatus:'Beitragsstatus',versicherungsart:'Versicherungsart',kontoart:'Kontoart',verfuegungsart:'Verfügungsart',verfuegungsweg:'Verfügungsweg',vorsorgestatus:'Vorsorgestatus',aufgabenkreis:'Aufgabenkreis',rolle:'Rolle',rollendetail:'Rollendetail',status_sozialesnetzwerk:'Status soziales Netzwerk',vorwahl_festnetz:'Vorwahl Festnetz',vorwahl_mobil:'Vorwahl Mobil'};
  function esc2(s){return (window.esc?window.esc(s==null?'':String(s)):String(s==null?'':s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])))}
  function att2(s){return (window.escAttr?window.escAttr(s==null?'':String(s)):esc2(s).replace(/"/g,'&quot;'))}
  function nid(){return 'g_'+Math.random().toString(36).slice(2,9)}
  function uniq(vals){const seen=new Set(),out=[];(vals||[]).forEach(v=>{v=String(v==null?'':v).trim();const k=v.toLowerCase();if(v&&!seen.has(k)){seen.add(k);out.push(v)}});return out}
  function groupsFrom(raw,source){
    return (raw||[]).map((g,i)=>{
      const label=Array.isArray(g)?String(g[0]||''):(g&&String(g.label||g.name||''));
      const vals=Array.isArray(g)?g[1]:(g&&g.items);
      return {id:(g&&g.id)||nid(),label,order:i*10,items:uniq((vals||[]).map(x=>typeof x==='object'?x.value:x)).map((v,j)=>({value:v,source:source||'software',order:j*10,favorite:false,hidden:false}))};
    }).filter(g=>g.items.length||g.label);
  }
  function labelFor(key){
    if(LABELS[key])return {category:LABELS[key][0],label:LABELS[key][1]};
    if(key.startsWith('sd_'))return {category:'Stammdaten',label:SD_LABELS[key.slice(3)]||key.slice(3)};
    if(key.startsWith('ci_'))return {category:'Fallbeginn / Außendienst',label:key.slice(3)};
    if(key.startsWith('ba_'))return {category:'Büro-Adressbuch',label:key.slice(3)};
    return {category:'Sonstige',label:key};
  }
  /* v164 - DIE VIER DOPPELT GEFUEHRTEN FELDER, gemessener Befund vom 27.07.:
     Art / Status / Aufenthaltsstatus / Beitragsstatus der Tabelle "Personenidentifikationsnummern"
     standen ZWEIMAL im Pflegekatalog - einmal unter dem Schluessel, den das Eingabefeld wirklich
     abfragt (sd_idart ...), einmal unter dem Basisschluessel (idart ...). apply() schrieb erst den
     einen und stempelte ihn in der naechsten Zeile mit dem anderen zu. Bei zwei der vier Paare war
     die Beschriftung identisch - der Nutzer konnte den wirksamen Eintrag nicht erkennen. Wer den
     toten pflegte, bekam "Vorschlagslisten gespeichert.", der Wert stand danach wirklich am Server,
     und das Feld zeigte weiter die Softwarevorgabe. Genau die Nutzeraussage "im Admin gepflegt, im
     Feld falsch".
     Ab hier gibt es je Feld GENAU EINEN Eintrag: den mit dem FELDSCHLUESSEL (sd_*) - dieselbe Bauart
     wie bei allen uebrigen Stammdatenfeldern. Die Basisschluessel sind nur noch Veroeffentlichungs-
     ziele fuer window.__stammdatenSuggestions (die typabhaengige Statusliste der Ausweistabelle liest
     von dort) - exakt die Bauart, die __dokuSuggestions seit jeher hat und die als einzige die
     Server-Runde immer ueberlebt hat.
     entdoppeln() raeumt vorhandene Buerostaende um: der bisher WIRKSAME Eintrag (Basisschluessel)
     gewinnt und zieht auf den Feldschluessel um; ein nur unter sd_* gepflegter (bisher toter) Stand
     bleibt stehen und wird damit erstmals wirksam. Es geht nichts verloren, was je gewirkt hat. */
  const ID_PUBLISH=['idart','idstatus','aufenthaltsstatus','beitragsstatus'];
  /* v165 - EINE LISTE UEBERALL (Nutzerentscheidung). Bis v164 schrieb apply() nur die vier
     ID_PUBLISH-Schluessel nach window.__stammdatenSuggestions zurueck. Folge: kuerzte oder
     ergaenzte ein Buero die PLZ- oder Ortsliste im Admin-Panel, folgte der POSTEINGANG NICHT -
     er liest inboxDatenSheetOpts('plz') und haette weiter die ungekuerzte Fassung angeboten.
     Genau die Ungleichheit, die der Nutzer gemeldet hat, nur in Gegenrichtung.
     Diese beiden werden NUR veroeffentlicht, nicht in die Anzeigetabelle gespiegelt: ein
     data['plz'] wuerde 27.614 Werte ein zweites Mal in __finComboData legen UND ueber
     registerFinCombo() einen zweiten Katalogeintrag „plz" neben „sd_plz" erzeugen - genau der
     Doppeleintrag, den v164 abgeraeumt hat. Ein leeres Ergebnis schreibt nichts: sonst haette ein
     Aussetzer beim Einsammeln dem Posteingang die Liste weggenommen. */
  const SD_PUBLISH=['plz','ort','anrede','titel','geschlecht','familienstand','nationalitaet','land','religion','sgb_grundlage','sgb_leistung'];   /* v170: alle Schluessel, die der Posteingang ueber inboxDatenSheetOpts() abfragt - sonst erreicht eine Buero-Pflege ihn dort nicht und ein absichtliches Leeren bleibt wirkungslos. MUSS deckungsgleich mit own in registerStammdaten() bleiben. */
  /* v166 - DIE RUECKKOPPLUNG, gemessen am 27.07. (px/x2_abplz, px/x1_rueckkopplung, px/z1_speicher).
     plz und ort wurden in SD_PUBLISH aufgenommen, aber NICHT in die Ausschlussliste own von
     registerStammdaten() - und ebenso wenig bei registerAddressbook()/baComboReg(), die ihre
     SOFTWAREVORGABE fuer ab_plz/ab_ort/ba_postal/ba_city aus demselben Kanal lesen. Folge: apply()
     schrieb window.__stammdatenSuggestions.plz, und der naechste Einsammel-Durchlauf machte genau
     diese eigene Ausgabe zur neuen Softwarevorgabe. Drei gemessene Auswirkungen, eine Ursache:
       a) Kuerzt das Buero sd_plz um fuenf Werte, schrumpfen ab_plz und ba_postal STILL mit
          (27614 -> 27609/27610), obwohl sie keinen Buero-Override haben und nie angefasst wurden.
       b) reset('sd_plz') stellt die volle Liste in derselben Sitzung nicht wieder her (3 bleibt 3).
       c) Der Text „Neuer Vorschlag" aus einem frischen sd_plz-Eintrag wanderte in die Vorgabe von
          ab_plz/ba_postal; der naechste „Eintrag +" dort erzeugte ihn ein ZWEITES Mal in derselben
          Ueberkategorie - doppelter Wert, packe() gibt auf, 6.541.153 Bytes Datensatz.
     Ab hier gibt es EINE unveraenderliche Momentaufnahme der Softwarevorgabe. Sie entsteht beim
     Laden dieses Bausteins: Block 100 legt window.__stammdatenSuggestions an, Block 192 haengt die
     Volllisten an - beide laufen vorher, ein apply() hat noch keines stattgefunden. Nachgezogen
     wird nur, solange noch nichts drinsteht; einmal genommen, nie wieder aus dem
     Veroeffentlichungskanal gelesen. ALLE DREI Leser nehmen sie: registerStammdaten (hier),
     registerAddressbook (hier) und baComboReg (Buero-Adressbuch, ueber die window-Kopie).
     Die gewollte Wirkung bleibt unberuehrt: apply() veroeffentlicht weiter nach
     window.__stammdatenSuggestions, und genau daraus liest der Posteingang. */
  const SD_SOFT={};
  function sdSoftSichern(){
    try{
      const s=window.__stammdatenSuggestions||{};
      SD_PUBLISH.forEach(function(k){
        if(SD_SOFT[k]&&SD_SOFT[k].length)return;
        SD_SOFT[k]=(Array.isArray(s[k])&&s[k].length)?s[k].slice():(SD_SOFT[k]||[]);
      });
      window.__stammdatenSuggestSoftware=SD_SOFT;
    }catch(_e){}
  }
  sdSoftSichern();
  const ALT_NEU={idart:'sd_idart',idstatus:'sd_idstatus',aufenthaltsstatus:'sd_aufenthaltsstatus',beitragsstatus:'sd_beitragsstatus'};
  /* v164: dieselbe Klasse, andere Richtung - hier ist der ci_-Eintrag der TOTE. Der Fallbeginn legt
     seine Rueckfallliste an, bevor die gdp_*-Listen existieren; seine Dublettensperre greift deshalb
     nicht. Der wirksame Eintrag ist gdp_* (Bedarfe & Wille) - der bleibt, der ci_-Eintrag verschwindet
     aus dem Pflegekatalog. Die Rueckfallliste selbst bleibt in der Anzeigetabelle stehen, damit der
     Fallbeginn auch ohne gepflegte gdp_*-Liste etwas anbietet. */
  /* v165: dieselbe Klasse, zweiter Fund (gemessen 27.07., r4_tote_ci): dokuakteur/dokudetail/
     dokukontakt. Der Fallbeginn fragt Combobox-Schluessel ausschliesslich ueber ciComboKey(<semanti-
     scher Name>) an; diese drei Namen kommen in KEINER Felddefinition vor - der Katalogeintrag wurde
     also von keinem Feld je gelesen. Die Werte sind zu 100 % deckungsgleich mit den lebendigen
     Eintraegen doku_actor / doku_detail / doku_contactType (100/112/26 gemeinsame Werte), weshalb
     man den falschen pflegt, ohne es zu merken: gespeichert wird, am Server steht es, das Feld zeigt
     es nie. Ursache dort: dokuEnsureSuggestionDefaultsV161 liest die fest verdrahtete Software-
     vorgabe __suggestionDefaultsV1.ci.dokuakteur, nicht die gepflegte Liste. */
  const TOT_CI={ci_gdp_area:'gdp_area',ci_gdp_status:'gdp_status',ci_gdp_priority:'gdp_priority',ci_dokuakteur:'doku_actor',ci_dokudetail:'doku_detail',ci_dokukontakt:'doku_contactType'};
  /* v165: entdoppeln() hat den Verlierer bisher STUMM verworfen (gemessen: r9_umzug). Funktional geht
     nichts verloren - die verworfenen Werte wurden von keinem Eingabefeld je gelesen. Der Nutzer hat
     sie aber von Hand eingetragen und erfaehrt sonst nie, dass sie weg sind. Deshalb: EINE dezente
     Meldung, die die betroffenen Werte beim Namen nennt und den Grund sagt. Nicht wiederholen -
     entdoppeln() laeuft bei jedem apply(), der Datensatz ist danach aber schon bereinigt; die
     Signaturklammer faengt den Rest (z. B. denselben Altstand nochmal aus save()). */
  let letzteVerwerfung='';
  function werteVon(f){try{return (f&&f.groups||[]).flatMap(g=>((g&&g.items)||[]).map(i=>String((i&&i.value)==null?'':i.value))).filter(v=>v!=='')}catch(_e){return []}}
  function meldeVerworfen(liste){
    try{
      if(!liste.length)return;
      const sig=JSON.stringify(liste.map(v=>[v.verlierer,v.werte]));
      if(sig===letzteVerwerfung)return; letzteVerwerfung=sig;
      const teile=liste.map(v=>'\u201e'+v.label+'\u201c ('+v.verlierer+'): '+v.werte.length+' Wert'+(v.werte.length===1?'':'e')+' \u2013 '+v.werte.slice(0,5).join(', ')+(v.werte.length>5?' \u2026':''));
      const text='Doppelt gef\u00fchrte Vorschlagsliste bereinigt. Verworfen: '+teile.join(' \u00b7 ')
        +'. Diese Eintr\u00e4ge standen zwar im Pflegekatalog, wurden aber von keinem Eingabefeld abgefragt \u2013 die Werte haben in der Oberfl\u00e4che nie gewirkt. Erhalten bleibt jeweils der Stand, den das Feld tats\u00e4chlich anzeigt.';
      try{console.warn('[Vorschlagslisten] '+text)}catch(_e){}
      try{
        if(typeof toast==='function')toast(text);
        else setTimeout(function(){try{if(typeof toast==='function')toast(text)}catch(_e2){}},1500);
      }catch(_e){}
    }catch(_e){}
  }
  function entdoppeln(felder){
    if(!felder||typeof felder!=='object')return felder;
    const verworfen=[];
    Object.keys(ALT_NEU).forEach(alt=>{
      if(!felder[alt])return;
      const neu=ALT_NEU[alt],meta=labelFor(neu);
      if(felder[alt]&&felder[alt].__delta)felder[alt]=entpacke(alt,felder[alt]);   // v165
      if(felder[neu]&&felder[neu].__delta)felder[neu]=entpacke(neu,felder[neu]);
      /* Verlierer ist hier der Feldschluessel-Eintrag: der Basisschluessel war der WIRKSAME. */
      const verlust=felder[neu]?werteVon(felder[neu]):[];
      if(verlust.length)verworfen.push({verlierer:neu,label:meta.label,werte:verlust});
      try{const f=clone(felder[alt]);f.key=neu;f.label=meta.label;f.category=meta.category;felder[neu]=f;delete felder[alt];}catch(_e){}
    });
    /* v164: bei den ci_gdp_-Paaren ist die Vorfahrt umgekehrt - der WIRKSAME Eintrag ist gdp_*, der
       bleibt unangetastet. Nur wenn dort nichts gepflegt ist, zieht eine (bisher wirkungslose)
       Pflege des ci_-Eintrags dorthin um und wird damit erstmals wirksam. */
    Object.keys(TOT_CI).forEach(alt=>{
      if(!felder[alt])return;
      const neu=TOT_CI[alt],meta=labelFor(neu);
      if(felder[alt]&&felder[alt].__delta)felder[alt]=entpacke(alt,felder[alt]);   // v165
      if(felder[neu]&&felder[neu].__delta)felder[neu]=entpacke(neu,felder[neu]);
      /* Verlierer ist hier der ci_-Eintrag - aber nur, wenn der lebendige Schluessel schon gepflegt
         ist. Ist er es nicht, zieht die Pflege um und wird erstmals wirksam: kein Verlust. */
      if(felder[neu]){const verlust=werteVon(felder[alt]);if(verlust.length)verworfen.push({verlierer:alt,label:labelFor(alt).label+' (Fallbeginn)',werte:verlust});}
      try{if(!felder[neu]){const f=clone(felder[alt]);f.key=neu;f.label=meta.label;f.category=meta.category;felder[neu]=f;}delete felder[alt];}catch(_e){}
    });
    meldeVerworfen(verworfen);
    return felder;
  }
  /* v163: Standardvorgaben werden AKTUALISIERT statt nur einmalig eingesammelt. Grund: mehrere
     Modul-Listen sind dynamisch - ba_role und ba_institution wachsen mit dem Kontaktbestand des
     Büros, ab_plz/ab_ort/ba_postal/ba_city füllen sich erst mit der importierten Excel-Mappe.
     Würde nur der beim Seitenstart noch leere Stand als Standardvorgabe festgehalten, stempelte
     apply() ihn anschließend über die inzwischen gefüllte Liste - derselbe Fehler wie die Wurzel,
     nur in der Gegenrichtung. Drei Sperren halten das Aktualisieren harmlos:
       1. Existiert ein Büro-Override, bleibt die zuerst gesehene Softwarevorgabe unangetastet -
          sie ist der Stand, auf den „Zurücksetzen" zurückfällt, und darf nie durch einen Wert
          ersetzt werden, der selbst schon aus dem Büro-Override stammt.
       2. Eine LEERE Liste überschreibt nie eine gefüllte: ein Baustein, der gerade keine Daten
          hat, darf nichts wegnehmen.
       3. Inhaltsgleiche Wiederholung ändert gar nichts - die Gruppen-Kennungen bleiben stabil
          (sonst ginge bei jedem Durchlauf der Auf-/Zuklapp-Zustand im Admin-Panel verloren). */
  function sigOf(groups){try{return JSON.stringify((groups||[]).map(g=>[String(g.label||''),(g.items||[]).map(i=>i.value)]))}catch(_e){return ''}}
  function hatWerte(groups){return (groups||[]).some(g=>(g.items||[]).length)}
  /* v165 - EINSAMMELN. Regel 3 unten ("inhaltsgleiche Wiederholung aendert gar nichts") hat bisher
     ERST gegriffen, nachdem groupsFrom() die vollstaendige Eintragsliste als Objekte aufgebaut hatte -
     bei 27.614 Postleitzahlen also 27.614 Objekte je Durchlauf, nur um sie danach zu verwerfen.
     Gemessen: collectDefaults() 11,3 -> 48,8 ms. Deshalb vorher eine billige Kennung UEBER DIE ROHEN
     Eingabedaten: sind sie Zeichen fuer Zeichen dieselben wie beim letzten Mal und haben sich
     Beschriftung und Kategorie nicht geaendert, ist der Durchlauf nachweislich folgenlos - genau der
     Fall, den Regel 3 danach ohnehin abgefangen haette. Die Kennungen liegen BEWUSST neben den
     Feldern in einer eigenen Tabelle und nicht am Feldobjekt: sonst wanderten sie ueber clone() in
     den Buero-Override und von dort in den Datensatz am Server. */
  const rohSigs=new Map();
  function rohSig(raw){
    try{
      let s='';
      for(let n=0;n<(raw||[]).length;n++){
        const g=raw[n];
        const label=Array.isArray(g)?String(g[0]==null?'':g[0]):String(((g&&(g.label||g.name))||''));
        const vals=(Array.isArray(g)?g[1]:(g&&g.items))||[];
        s+=label+'\u0002'+vals.length+'\u0002';
        for(let i=0;i<vals.length;i++){const v=vals[i];s+=(v&&typeof v==='object'?v.value:v)+'\u0001';}
        s+='\u0003';
      }
      return s;
    }catch(_e){return null}
  }
  function register(key,label,category,groups,source){
    if(!key)return;
    if(ALT_NEU[key]||TOT_CI[key])return;   // v164: kein zweiter Eintrag fuer dasselbe Feld
    const alt=defaults.fields[key];
    /* v166: eine bereits eingesammelte Vorgabe wird NICHT neu gestempelt, sobald das Buero das Feld
       pflegt - sonst schriebe ein spaeterer Einsammel-Durchlauf ueber die Grundlage, gegen die der
       Buerostand gerechnet ist.
       v168 - AUSNAHME, gemessen (pk/k1_spaet, pu/u7_scharf B): traegt die eingesammelte Vorgabe
       KEINEN EINZIGEN WERT, ist sie keine Grundlage, sondern ein Aussetzer. Genau so entsteht sie,
       wenn der Baustein mit den langen Listen (Block 192, PLZ/Ort) erst nach dem ersten
       Einsammel-Durchlauf fertig wird: die Vorgabe wird leer angelegt, und die frueh zurueckkehrende
       Zeile hat sie fuer den REST DER SITZUNG eingefroren - das Stammdaten-Eingabefeld eines
       gepflegten Feldes blieb dauerhaft leer, obwohl SD_SOFT die Liste laengst wieder fuehrt.
       Ab hier greift die Sperre nur bei einer Vorgabe, die auch Werte hat. Eine Vorgabe, die
       zulaessig leer ist (ba_institution), aendert sich dadurch nicht: der Durchlauf laeuft dann
       zwar weiter, findet aber dieselbe leere Liste und laesst alles stehen. */
    if(alt&&(overrides.fields||{})[key]&&hatWerte(alt.groups))return;
    const meta=labelFor(key);
    const lbl=label||(alt&&alt.label)||meta.label, kat=category||(alt&&alt.category)||meta.category;
    const roh=rohSig(groups);
    if(alt&&roh!==null&&rohSigs.get(key)===roh&&alt.label===lbl&&alt.category===kat)return;   // v165
    const neu={key,label:lbl,category:kat,groups:groupsFrom(groups,source||'software'),sortMode:(alt&&alt.sortMode)||'default'};
    if(alt){
      if(!hatWerte(neu.groups)&&hatWerte(alt.groups))return;
      if(alt.label===neu.label&&alt.category===neu.category&&sigOf(alt.groups)===sigOf(neu.groups)){if(roh!==null)rohSigs.set(key,roh);return;}
    }
    defaults.fields[key]=neu;
    if(roh!==null)rohSigs.set(key,roh);else rohSigs.delete(key);
    if(!selectedKey)selectedKey=key;
  }
  /* v163: rein laufzeitabgeleitete Schlüssel gehören NICHT in den Pflegekatalog. ci_calAccount,
     ci_taskAccount sowie die ci_evlist__ - und ci_tklist__ -Schlüssel sind keine kuratierbaren
     Vorschlagslisten, sondern
     der aktuelle Bestand an Kalender- und Aufgabenkonten. Stünden sie im Admin-Panel, könnte ein
     Büro sie „pflegen" - und hätte dort dauerhaft eine veraltete Kontoliste. */
  const RUNTIME_KEYS=/^ci_(evlist__|tklist__|calAccount$|taskAccount$)/;
  function registerFinCombo(){
    const data=window.__finComboData||{};
    Object.keys(data).forEach(k=>{if(!RUNTIME_KEYS.test(k))register(k,null,null,data[k],'software')});
  }
  function registerStammdaten(){
    const s=window.__stammdatenSuggestions||{};
    /* v166: plz/ort dazu. Was apply() veroeffentlicht, darf hier nicht wieder hereinkommen -
       sonst ist die eigene Ausgabe die naechste Softwarevorgabe. Die beiden werden stattdessen
       aus der Momentaufnahme registriert (siehe SD_SOFT); registerFinCombo() weiter oben liefert
       fuer sie denselben Rohinhalt und faellt deshalb in die billige Kennungspruefung. */
    /* sd_wohneinrichtung wird vor diesem Schritt bereits aus Basiskatalog + konkreten
       wohnbezogenen Namen materialisiert und von registerFinCombo() registriert. Eine zweite
       Registrierung nur aus der statischen Stammdatenliste würde die konkreten Namen wieder
       entfernen. Deshalb gehört der dynamisch zusammengeführte Schlüssel ebenfalls zu own. */
    const own=new Set(['idart','idstatus','aufenthaltsstatus','beitragsstatus','plz','ort','anrede','titel','geschlecht','familienstand','nationalitaet','land','religion','sgb_grundlage','sgb_leistung','wohneinrichtung']);   /* v170: deckungsgleich mit SD_PUBLISH zuzüglich dynamisch materialisierter Wohnliste. */
    Object.keys(s).forEach(k=>{if(!own.has(k))register('sd_'+k,null,'Stammdaten',[['',s[k]]],'excel')});
    SD_PUBLISH.forEach(k=>register('sd_'+k,null,'Stammdaten',[['',SD_SOFT[k]||[]]],'excel'));   // v166
  }
  function registerDoku(){
    const map={actorGroup:'Akteursgruppe',actor:'Akteursdetails',type:'Vorgangsart',detail:'Vorgangsdetails',contactType:'Kontaktart'};
    const d=window.__dokuSuggestions||{};
    Object.keys(map).forEach(k=>register('doku_'+k,map[k],'Falldokumentation',[['',d[k]&&d[k].length?d[k]:[]]],(d[k]&&d[k].length)?'excel':'software'));
  }
  function registerAddressbook(){
    try{
      if(typeof ADDRESSBOOK_CATEGORIES!=='undefined'){
        const vals={status:[],role:[],salutation:[]};
        ADDRESSBOOK_CATEGORIES.forEach(c=>{vals.status.push(...(c.status||[]));vals.role.push(...(c.rolle||[]));vals.salutation.push(...(c.anrede||[]));});
        /* v166: Beschriftung und Bereich kommen ab hier AUSSCHLIESSLICH aus LABELS (null/null ->
           labelFor()). Vorher standen sie doppelt - hier und in LABELS - und die Aufrufstelle
           gewann; genau so entsteht die naechste Mehrdeutigkeit. */
        register('ab_status',null,null,[['',vals.status]],'software');
        register('ab_role',null,null,[['',vals.role]],'software');
        register('ab_salutation',null,null,[['',vals.salutation]],'software');
      }
      if(typeof ADDRESSBOOK_TITEL!=='undefined')register('ab_title',null,null,[['',ADDRESSBOOK_TITEL]],'software');
      if(typeof ADDRESSBOOK_HAUSBUCHSTABE!=='undefined')register('ab_houseLetter',null,null,[['',ADDRESSBOOK_HAUSBUCHSTABE]],'software');
      if(typeof ADDRESSBOOK_FESTNETZVORWAHL!=='undefined'){register('ab_phoneArea',null,null,[['',ADDRESSBOOK_FESTNETZVORWAHL]],'software');register('ab_faxArea',null,null,[['',ADDRESSBOOK_FESTNETZVORWAHL]],'software');}
      if(typeof ADDRESSBOOK_MOBILVORWAHL!=='undefined')register('ab_mobileArea',null,null,[['',ADDRESSBOOK_MOBILVORWAHL]],'software');
      /* v162: ab_plz/ab_ort standen zwar in der Beschriftungstabelle LABELS, wurden aber nie
         registriert - die beiden Felder des Fall-Adressbuchs waren im Admin-Panel schlicht nicht
         vorhanden und damit nicht pflegbar. Quelle wie im Fall: die Stammdaten-Wertelisten. */
      /* v166: NICHT mehr aus window.__stammdatenSuggestions - das ist der Veroeffentlichungskanal
         von apply(). Quelle ist die Momentaufnahme SD_SOFT. Damit bleiben die beiden Felder des
         Fall-Adressbuchs unberuehrt, wenn das Buero sd_plz/sd_ort kuerzt oder ergaenzt. */
      register('ab_plz',null,null,[['',SD_SOFT.plz||[]]],'software');
      register('ab_ort',null,null,[['',SD_SOFT.ort||[]]],'software');
    }catch(_e){}
  }
  function registerStaticLists(){
    const defs=window.__suggestionDefaultsV1||{};
    register('office_jobTitle','Funktion / Berufsbezeichnung','Büroorganisation',[['',defs.officeJobTitle||[]]],'software');
    /* v179 (#223): sechs Felder aus Qualifikationsmanager und Datei-Explorer. Gruppen kommen
       fertig aus den Standardinhalten - Beschriftung und Bereich stehen in LABELS. */
    register('km_art','Art des Kontakts','Kontaktmonitor',defs.kmArt||[],'software');
    register('km_notiz','Notiz zum Kontakt','Kontaktmonitor',defs.kmNotiz||[],'software');
    register('qm_fbTitle','Titel der Fortbildung','Qualifikationsmanager',defs.qmFbTitle||[],'software');
    register('qm_qual','Qualifikation / Berufsabschluss','Qualifikationsmanager',defs.qmQual||[],'software');
    register('qm_sonder','Sonderaufgaben','Qualifikationsmanager',defs.qmSonder||[],'software');
    register('dok_wvNotiz','Wiedervorlage – Notiz','Datei-Explorer',defs.dokWvNotiz||[],'software');
    register('dok_dateiNotiz','Notiz zur Datei','Datei-Explorer',defs.dokDateiNotiz||[],'software');
    register('dok_kommentar','Kommentar (Leseansicht)','Datei-Explorer',defs.dokKommentar||[],'software');
    register('luFreq','Frequenz','Lebensunterhalt',[['',defs.freq||[]]],'software');
    /* v164: unter dem Feldschluessel - siehe ALT_NEU. Beschriftung/Kategorie kommen aus LABELS. */
    ID_PUBLISH.forEach(k=>{const m=labelFor('sd_'+k);register('sd_'+k,m.label,m.category,[['',defs[k]||[]]],'software');});
    register('gdp_area','Lebensbereich','Bedarfe & Wille',[['',['Persönliche Wünsche','Gesundheit & Pflege','Wohnen','Finanzen & Vermögen','Arbeit, Bildung & Teilhabe','Soziales Umfeld','Behörden & Recht','Vorsorge','Alltag & Selbstständigkeit','Sonstiges']]],'software');
    register('gdp_status','Status','Bedarfe & Wille',[['',['Entwurf','Offen','In Bearbeitung','Zur Entscheidung','Zur Prüfung','Zurückgestellt','Erreicht','Abgeschlossen','Verworfen']]],'software');
    register('gdp_priority','Priorität','Bedarfe & Wille',[['',['Niedrig','Normal','Hoch','Dringend']]],'software');
    /* v163: über window. - siehe materializeDynamicCombos. */
    try{if(typeof window.hiFachOptions==='function')register('hiFach','Fachrichtung','Gesundheit',[['',window.hiFachOptions()||[]]],'software');}catch(_e){}
  }
  function materializeDynamicCombos(){
    try{if(typeof window.__stammdatenSyncFinCombo==='function')window.__stammdatenSyncFinCombo();}catch(_e){}
    /* v163: über window. - die beiden Funktionen liegen in fremden IIFEs und sind im Scope dieses
       Bausteins nicht sichtbar. Die alten typeof-Prüfungen liefen deshalb immer ins Leere. */
    try{if(typeof window.baComboReg==='function')window.baComboReg();}catch(_e){}
    try{if(typeof window.ciRegisterCombos==='function')window.ciRegisterCombos();}catch(_e){}
  }
  /* v163 - DIE WURZEL, strukturell behoben. Gemessener Befund: window.__finComboData war
     GLEICHZEITIG (a) der Veröffentlichungskanal, über den die Modul-Bausteine ihre Softwarevorgaben
     schreiben, damit die Registry sie einsammeln kann, und (b) die Nachschlagetabelle, aus der die
     Comboboxen lesen. Jeder Einsammel-Durchlauf hat den Anzeigezustand deshalb ZWANGSLÄUFIG
     zerstört - die Vorrangregel mayOverwrite() ist genau während dieses Durchlaufs abgeschaltet
     (collecting=true) und konnte per Konstruktion nicht greifen. Drei Stellen sammeln ohne
     anschließendes apply(): selfCheck(), fields(), renderAdmin(). Deshalb stand 1,5 s nach dem
     Login wieder die Softwarevorgabe im Feld, obwohl der Server den Bürostand hielt.
     Ab hier sind es ZWEI Objekte:
       window.__finComboSoftware  = Einsammel-Speicher (Softwarevorgaben der Module)
       window.__finComboData      = reine Anzeigetabelle - dort schreibt ausschließlich apply()
     Während des Durchlaufs zeigt window.__finComboData auf den Einsammel-Speicher; die
     Anzeigetabelle bleibt unberührt liegen und wird danach unverändert zurückgesetzt. Damit kann
     kein Einsammel-Durchlauf die Anzeige mehr berühren, egal wer ihn auslöst. Genau das ist der
     Grund, warum punktuelle Reparaturen (apply() hinten anhängen) zehnmal nicht gehalten haben:
     sie mussten an JEDER heutigen und künftigen Aufrufstelle wiederholt werden. */
  function collectDefaults(){
    if(collecting)return;
    const anzeige=window.__finComboData=window.__finComboData||{};
    const puffer=window.__finComboSoftware=window.__finComboSoftware||{};
    /* Softwarestand nachziehen: Schlüssel OHNE Büro-Override stehen in der Anzeigetabelle noch
       unverfälscht (apply() schreibt für sie genau die Softwarevorgabe hin). Schlüssel MIT
       Override werden NIE aus der Anzeige zurückgelesen - sonst wäre die Trennung wieder offen. */
    try{const ovr=(overrides&&overrides.fields)||{};Object.keys(anzeige).forEach(k=>{if(!ovr[k])puffer[k]=anzeige[k];});}catch(_e){}
    collecting=true;
    try{
      sdSoftSichern();   // v166: sichern, BEVOR materializeDynamicCombos() baComboReg() aufruft
      window.__finComboData=puffer;
      materializeDynamicCombos();
      try{if(typeof window.__dokuEnsureSuggestionDefaults==='function')window.__dokuEnsureSuggestionDefaults();}catch(_e){}
      registerFinCombo();registerStammdaten();registerDoku();registerAddressbook();registerStaticLists();
    }finally{
      /* Ersetzt ein Baustein window.__finComboData durch ein neues Objekt, wird sein Inhalt in den
         Einsammel-Speicher übernommen - verloren geht nichts, die Anzeige bleibt trotzdem unberührt. */
      try{const p=window.__finComboData;if(p&&p!==puffer)Object.keys(p).forEach(k=>{puffer[k]=p[k];});}catch(_e){}
      /* Nicht katalogisierte Schlüssel (siehe RUNTIME_KEYS) an die Anzeigetabelle durchreichen.
         Das ist per Konstruktion gefahrlos: apply() schreibt ausschließlich katalogisierte
         Schlüssel, ein nicht katalogisierter kann also nie einen Büro-Override tragen. Ohne diese
         Zeile bliebe die Kontoliste des Fallbeginns im Einsammel-Speicher stecken. */
      try{const ov=(overrides&&overrides.fields)||{};Object.keys(puffer).forEach(k=>{if(!defaults.fields[k]&&!ov[k])anzeige[k]=puffer[k];});}catch(_e){}
      window.__finComboData=anzeige;collecting=false;
    }
  }
  /* Bleibt unverändert - ist durch die Trennung aber kein Loch mehr: Schreibvorgänge während des
     Durchlaufs landen im Einsammel-Speicher, nicht in der Anzeigetabelle. */
  function mayOverwrite(key){return collecting||!(overrides.fields&&overrides.fields[key]);}
  function clone(x){return JSON.parse(JSON.stringify(x||{}))}
  /* v165 - SPEICHERWEG. Gemessener Anlass: ensureOverride() klont die KOMPLETTE Softwarevorgabe in
     den Buero-Override. Ergaenzte jemand EINEN Wert bei "PLZ", ging ein PUT-Koerper von 2.336.351
     Bytes (2,23 MB) an den Server; bei allen sechs PLZ/Ort-Feldern 9,45 MB. Der ganze Live-Datensatz
     ist heute 33.872 Bytes. suggestion_registry wird bei JEDEM Login JEDES Nutzers komplett geladen,
     und die Gesamtsicherung waere von 0,03 MB auf 25,63 MB gewachsen.
     Ab hier wird nur noch die ABWEICHUNG gespeichert. Je Ueberkategorie:
       weg   - Werte, die aus der Softwarevorgabe entfernt wurden
       neu   - zusaetzlich eingetragene Werte
       flag  - geaenderte Eigenschaften vorhandener Werte (Favorit / ausgeblendet / Herkunft)
       folge - die Reihenfolge, und NUR wenn sie von der natuerlichen abweicht (also nach Ziehen)
       voll  - eine Ueberkategorie, die es in der Vorgabe gar nicht gibt: die steht ganz drin
     Die Reihenfolgezahlen (order) werden bewusst NICHT mitgeschrieben: mutate() normiert sie bei
     jeder Aenderung ohnehin auf i*10, sie ergeben sich also aus der Position. Ohne das waere schon
     das Loeschen des ERSTEN Eintrags eine Vollkopie gewesen (alle folgenden order-Werte verschieben
     sich um eins).
     SICHERHEITSNETZ: verpacken() baut jeden Kurz-Datensatz sofort wieder aus und vergleicht ihn
     Zeichen fuer Zeichen mit dem Original. Passt er nicht exakt, wird der VOLLE Datensatz
     gespeichert. Ein Fehler in dieser Mechanik kann deshalb keine Daten verlieren - schlimmstenfalls
     entsteht wieder der alte, grosse Datensatz.
     BESTANDSDATEN: Datensaetze ohne __delta sind Volllisten und werden unveraendert weiterbenutzt.
     Entfaltet wird faul - genau dann, wenn ein Feld gelesen oder geaendert wird, und nur wenn die
     Softwarevorgabe dazu schon eingesammelt ist. Damit haengt nichts an einer Reihenfolge beim
     Programmstart. */
  function kanon(x){try{return JSON.stringify(x,function(k,v){
      if(v&&typeof v==='object'&&!Array.isArray(v)){const o={};Object.keys(v).sort().forEach(function(n){o[n]=v[n]});return o;}
      return v;});}catch(_e){return 'unvergleichbar-'+Math.random()}}
  function itemRein(i){return {value:String((i&&i.value)==null?'':i.value),source:(i&&i.source)||'software',favorite:!!(i&&i.favorite),hidden:!!(i&&i.hidden)}}
  /* v167 - DER BASIS-NACHWEIS. Gemessener Anlass (pq/q5_verstummen): ein KURZ-Datensatz ist ein
     UNTERSCHIED zur Softwarevorgabe - das ist die Erfindung, die die 2,23 MB beseitigt hat, und sie
     bleibt. Fehlt die Vorgabe beim Auspacken, weil der Baustein, der sie anlegt, bei diesem Start
     nicht durchgelaufen ist, packt sich der Unterschied aber voellig legitim auf LEER aus:
     „5 Werte geloescht" ergibt gegen eine leere Grundlage nichts. Das Buero hat nie „leer" gesagt,
     das Feld verstummt trotzdem - ueberall, ohne eine einzige Meldung. Gemessen waren fuenf von
     sieben normalen Buerozustaenden betroffen (geloescht, ausgeblendet, favorisiert, alphabetisch
     sortiert, und „nur das Nachbarfeld gepflegt"); ohne Buerostand trat es nie auf. Getroffen wurde
     also ausgerechnet das Buero, das sich gekuemmert hat.
     Die Unterscheidung aus v166 („gibt es einen Buero-Override, ist leer eine Aussage") traegt das
     nicht: auch ein Override, der nur „5 Werte geloescht" bedeutet, wird ohne Grundlage zu nichts.
     Deshalb haelt der Datensatz ab hier je Ueberkategorie fest, wogegen gerechnet wurde: die ANZAHL
     (basisAnz) und einen kurzen FINGERABDRUCK (basisFp) der Softwarevorgabe zum Zeitpunkt des
     Speicherns. Beim Auspacken wird geprueft:
       - Grundlage da, Fingerabdruck gleich -> das Ergebnis gilt, auch wenn es leer ist. Genau so
         bleibt „das Buero leert eine Liste absichtlich" eine Aussage, die ueberall wirkt.
       - Grundlage da, Fingerabdruck anders -> eine neue Programmfassung hat die Liste geaendert
         (mehr Postleitzahlen o. ae.). Das ist LEGITIM und darf die Buero-Pflege NICHT kosten:
         weg/neu/flag/folge sind wertbasiert, sie ueberleben eine gewachsene Vorgabe. Der
         Unterschied wird also ganz normal angewandt; eine Konsolenzeile nennt es einmal je Feld.
         (Der Fingerabdruck sperrt bewusst nicht - sonst verloere jedes Programm-Update die Pflege.)
       - Grundlage FEHLT - die Vorgabe fuehrt keinen einzigen Wert, obwohl der Datensatz gegen eine
         gefuellte gerechnet wurde -> es wird NICHTS ausgepackt und NICHTS veroeffentlicht. Das Feld
         behaelt, was es hat, der Posteingang seine Rueckfallliste. Der Datensatz bleibt unangetastet
         gepackt liegen und packt sich aus, sobald die Vorgabe wieder da ist (Heilung, gemessen).
     Dieselbe Haltung wie beim Dateinachweis: lieber keine Aussage als eine falsche. Ein stumm
     leeres Feld in einer Gerichtsakte ist eine falsche Aussage.
     ALTBESTAND ohne basisAnz (vor v167 gespeichert) wird nur verworfen, wenn er die Grundlage
     nachweislich braucht und sie leer ist - „weg" und „flag" setzen voraus, dass die Vorgabe Werte
     hatte. Ein Datensatz, der nur ERGAENZT, bleibt gueltig; das ist der Fall eines Feldes, dessen
     Softwareliste zulaessig leer ist (ba_institution waechst erst mit dem Kontaktbestand). */
  function fpr166(werte){
    let h=0x811c9dc5;
    for(let n=0;n<werte.length;n++){
      const s=String(werte[n]);
      for(let i=0;i<s.length;i++){h=(Math.imul(h^s.charCodeAt(i),0x01000193))>>>0;}
      h=(Math.imul(h^10,0x01000193))>>>0;
    }
    return werte.length+'-'+(h>>>0).toString(36);
  }
  const unsicher166={},basisGewandelt166={};
  function basisTraegt166(g,b){
    const ist=(b&&b.items&&b.items.length)||0;
    if(ist>0)return true;                                   // Grundlage da
    if(Number.isFinite(g&&g.basisAnz))return g.basisAnz===0; // ab v167: war sie damals auch leer?
    const brauchtWerte=(((g&&g.weg)||[]).length>0)||!!(g&&g.flag&&Object.keys(g.flag).length);
    return !brauchtWerte;                                    // Altbestand: nur was sie braucht
  }
  /* v168 - LEER DURCH TEILMENGE. Gemessener Anlass (pu/u7_scharf, pu/u3_update Abschnitt 4): das
     Buero streicht 01001…01005; eine spaetere Programmfassung kuerzt die PLZ-Liste auf genau diese
     fuenf - oder auf drei davon. Der Unterschied „diese fuenf weg" packt sich dann auf NICHTS aus:
     Feld 0, Kanal 0, Posteingang 0, ohne eine einzige Meldung - und die Marke
     __stammdatenSuggestLeer behauptet ausdruecklich, das Buero habe „leer" gesagt. Bei kurzen
     kuratierten Listen ist das kein Kunstgriff: sd_anrede fuehrt Herr, Frau, Divers, Firma,
     Eheleute; das Buero streicht die ersten drei, die naechste Fassung kuerzt die Liste auf eben
     diese drei -> Feld 0.
     basisTraegt166() sieht das nicht: es fragt nur, ob die Vorgabe IRGENDEINEN Wert fuehrt (ist>0).
     Gleichzeitig muss die Gegenseite stehen bleiben: ein Buero DARF eine Liste absichtlich leeren,
     und dann gilt leer ueberall (pq/q4_leeren). Beide Faelle rechnen gegen eine gefuellte
     Grundlage - „basisAnz>0" allein trennt sie also NICHT.
     UNTERSCHIEDEN WIRD AN DER ZAHL, DIE IM DATENSATZ SCHON STEHT - kein neues Feld, kein Byte mehr:
         Werte zum Zeitpunkt des Speicherns = basisAnz - weg.length + neu.length
     War das schon 0, hat das Buero die Gruppe wirklich leer gemacht; leer ist der Wille und gilt
     (u7_scharf C Weg 2: sd_anrede fuenfmal loeschen; u8_sperre C: weg = alle Werte). War es
     groesser 0, hat das Buero eine GEFUELLTE Liste hinterlassen - kommt jetzt trotzdem nichts
     heraus, hat nicht das Buero gesprochen, sondern die Vorgabe sich gewandelt. Dann wird nichts
     ausgepackt und nichts veroeffentlicht, genau wie bei fehlender Grundlage: lieber keine Aussage
     als eine falsche.
     ALTBESTAND ohne basisAnz kann diese Rechnung nicht fuehren. Dort gilt leer nur dann als
     Aussage, wenn die Vorgabe fuer diese Gruppe ueberhaupt Werte fuehrt - dann hat das Buero sie
     wirklich alle entfernt; fuehrt sie keine, ist leer ein Aussetzer. Das schliesst nebenbei drei
     der vier Altbestandsklassen, die die Handwerkspruefung gemeldet hat (nur sortMode, nur folge,
     nur folgeV liefen auf 0 Werte und heilten nicht mehr). Der vierte Fall („nur ergaenzt") bleibt
     bewusst offen - er ist von einem Feld mit zulaessig leerer Softwareliste (ba_institution)
     nicht unterscheidbar. */
  const ohneBasisGrund168={};
  /* ENTSCHEIDUNG DES NUTZERS 27.07.2026 - BITTE NICHT ALS FEHLER "REPARIEREN".
     Ein Pruefstand (pm/m2_leeren) meldet vier Zeilen "Update hebt den Willen auf": Das Buero
     loescht alle 16 Titel, eine spaetere Programmfassung bringt 500 neue - und das Feld fuellt
     sich wieder. Das ist GEWOLLT. Die beiden Gesten bedeuten Verschiedenes:
       alle EINTRAEGE loeschen   = "diese 16 Titel will ich nicht"  -> eine spaetere Fassung mit
                                   anderen Titeln ist davon nicht betroffen
       die UEBERKATEGORIE loeschen = "dieses Feld ist leer"          -> haelt auch ueber Updates
                                   hinweg (m2_leeren C-F sind gruen)
     Wer das angleicht, nimmt dem Buero die Moeglichkeit, gezielt einzelne Werte abzuwaehlen,
     ohne das Feld dauerhaft stillzulegen. Der Pruefstand irrt, nicht der Code. */
  function leerIstWille168(g,b){
    if(Number.isFinite(g&&g.basisAnz))
      return (g.basisAnz-(((g&&g.weg)||[]).length)+(((g&&g.neu)||[]).length))<=0;
    return (((b&&b.items&&b.items.length)||0)>0);
  }
  /* v168 - DIE BRUECKE ZUR SOFTWAREVORGABE HAELT JETZT EINEN NAMEN AUS. Gemessener Anlass
     (pu/u5_umbenannt, im Browser nachstellbar): Admin -> Vorschlagslisten -> „PLZ (Stammdaten)",
     in das leere Feld ueber der Liste einen Namen schreiben, speichern - winzig. Seite neu laden,
     „Eintrag +", speichern - 2,23 MB, und dabei bleibt es bei jedem weiteren Speichern.
     URSACHE: packe() ordnete die Ueberkategorie der Vorgabe erst ueber die id zu, dann ueber die
     Beschriftung. Die id der Softwarevorgabe ist nid()='g_'+Math.random() und damit JE SITZUNG
     NEU - sie kann ueber Sitzungen hinweg nie treffen. Bleibt die Beschriftung; die ist bei sd_plz
     leer, und sobald das Buero dort einen Namen eintraegt, greift keiner der beiden Wege mehr:
     die Gruppe wird als e.voll mit allen 27.614 Eintraegen abgelegt. Der Datensatz traegt dabei
     weiter __delta - jede Pruefung, die nur KURZ/VOLL zaehlt, sieht ihn als KURZ. Genau daran ist
     er bisher durchgerutscht.
     AB HIER merkt sich der Baustein die HERKUNFT je Ueberkategorie: Gruppen-Id -> Stelle in der
     Vorgabe samt deren Beschriftung. Die Gruppen-Id steht im gespeicherten Datensatz und traegt
     deshalb ueber Sitzungen; UMBENENNEN aendert sie nicht, also haelt die Zuordnung. Gefuellt wird
     die Herkunft ueberall dort, wo die Zuordnung noch sicher ist: beim Auspacken (aus
     basis/basisLabel), beim ersten Anfassen eines Feldes (ensureOverride - da stimmen id oder
     Beschriftung noch, also VOR dem Umbenennen) und beim Packen selbst.
     ZULETZT die WERTE-UEBERDECKUNG - fuer Bestandsdatensaetze, deren Gruppe schon vor dieser
     Fassung umbenannt wurde und die deshalb keine Herkunft mehr haben: eine Gruppe, die
     mindestens die Haelfte einer Vorgabegruppe fuehrt UND selbst mindestens zur Haelfte daraus
     besteht, stammt von ihr. Diese Stufe laeuft nur, wenn alle anderen versagt haben, und sie kann
     nichts kosten - verpacken() baut jeden Kurz-Datensatz sofort wieder aus und vergleicht ihn
     Zeichen fuer Zeichen; passt er nicht, wird der volle gespeichert. */
  const herkunft168={};
  function merkeHerkunft168(key,gid,i,label){
    if(!key||gid===undefined||gid===null||gid==='')return;
    if(!(i>=0))return;
    herkunft168[key+'\u0001'+String(gid)]={i:i,label:String(label==null?'':label)};
  }
  function herkunftIndex168(key,gid,d){
    if(gid===undefined||gid===null||gid==='')return -1;
    const m=herkunft168[key+'\u0001'+String(gid)];
    if(!m||!d||!Array.isArray(d.groups))return -1;
    if(d.groups[m.i]&&String(d.groups[m.i].label||'')===m.label)return m.i;
    for(let n=0;n<d.groups.length;n++)if(String(d.groups[n].label||'')===m.label)return n;
    return d.groups[m.i]?m.i:-1;
  }
  function merkeAusStand168(key){
    try{
      const d=defaults.fields[key],o=overrides.fields[key];
      if(!d||!o||o.__delta||!Array.isArray(d.groups)||!Array.isArray(o.groups))return;
      const belegt={},offen=[];
      o.groups.forEach(function(g){const h=herkunftIndex168(key,g.id,d);if(h>=0)belegt[h]=1;else offen.push(g);});
      offen.forEach(function(g){
        let bi=-1;
        for(let n=0;n<d.groups.length;n++){if(!belegt[n]&&d.groups[n]&&d.groups[n].id===g.id){bi=n;break;}}
        if(bi<0)for(let n=0;n<d.groups.length;n++){if(!belegt[n]&&d.groups[n]&&String(d.groups[n].label||'')===String(g.label||'')){bi=n;break;}}
        if(bi<0)return;
        belegt[bi]=1;merkeHerkunft168(key,g.id,bi,d.groups[bi].label);
      });
    }catch(_e){}
  }
  function ueberdeckung168(d,belegt,werte){
    if(!werte.length)return -1;
    const drin=new Set(werte);
    let best=-1,bestN=0;
    for(let n=0;n<d.groups.length;n++){
      if(belegt[n]||!d.groups[n])continue;
      const it=d.groups[n].items||[];
      if(!it.length)continue;
      let t=0;for(let m=0;m<it.length;m++)if(drin.has(String(it[m].value)))t++;
      if(t>bestN){bestN=t;best=n;}
    }
    if(best<0)return -1;
    const bl=((d.groups[best].items)||[]).length;
    return (bestN*2>=bl&&bestN*2>=werte.length)?best:-1;
  }
  /* v167: WELCHE Werte muss man nennen, damit aus der natuerlichen die gespeicherte Reihenfolge
     wird? Genau die, die NICHT in der laengsten aufsteigenden Teilfolge liegen - alle uebrigen
     stehen in beiden Listen in derselben relativen Reihenfolge und ergeben sich von selbst.
     Das ist die kleinstmoegliche Nennung, und sie trifft beide gemessenen Menschenwege:
       - einen Eintrag ein Feld hoch schieben  -> 2 Nennungen statt 27.614
       - einen Eintrag ganz nach vorn ziehen   -> 1 Nennung statt 27.614
     Patience-Verfahren, n log n; laeuft nur beim Speichern und nur, wenn die Reihenfolge ueberhaupt
     abweicht. */
  function verschoben167(natuerlich,werte){
    const pos=new Map();natuerlich.forEach(function(v,n){pos.set(v,n)});
    const a=werte.map(function(v){const p=pos.get(v);return p===undefined?-1:p});
    const tail=[],tailIdx=[],prev=new Array(a.length).fill(-1);
    for(let i=0;i<a.length;i++){
      if(a[i]<0)continue;                       // steht in der Vorgabe nicht - muss genannt werden
      let lo=0,hi=tail.length;
      while(lo<hi){const mid=(lo+hi)>>1;if(tail[mid]<a[i])lo=mid+1;else hi=mid;}
      tail[lo]=a[i];tailIdx[lo]=i;prev[i]=lo>0?tailIdx[lo-1]:-1;
    }
    const bleibt=new Set();
    let k=tail.length?tailIdx[tail.length-1]:-1;
    while(k>=0){bleibt.add(k);k=prev[k];}
    const vs=[];
    for(let i=0;i<werte.length;i++)if(!bleibt.has(i))vs.push([werte[i],i]);
    return vs;
  }
  function packe(key,f){
    const d=defaults.fields[key];
    if(!f||f.__delta)return f;
    if(!d||!Array.isArray(d.groups)||!d.groups.length)return f;      // keine Vorgabe -> voll speichern
    const kurz={__delta:1,key:f.key||key,label:f.label,category:f.category,sortMode:f.sortMode,groups:[]};
    const belegt={};
    for(const g of (f.groups||[])){
      const werte=(g.items||[]).map(function(i){return String(i.value)});
      if(new Set(werte).size!==werte.length)return f;                // gleicher Wert doppelt -> nicht wertbasiert zusammensetzbar
      /* Zuordnung zur Vorgabe, vier Stufen (v168 - siehe herkunft168):
           1. die GEMERKTE HERKUNFT der Gruppen-Id - sie haelt auch ueber eine Umbenennung,
           2. die id (gilt nur innerhalb dieser Sitzung),
           3. die Beschriftung,
           4. die WERTE-UEBERDECKUNG (nur fuer Altbestand, dessen Gruppe schon umbenannt war).
         Gespeichert wird aber IMMER die Stelle - nur die traegt ueber Sitzungen. */
      let bi2=-1;
      const hi168=herkunftIndex168(key,g.id,d);
      if(hi168>=0&&!belegt[hi168])bi2=hi168;
      if(bi2<0)for(let n=0;n<d.groups.length;n++){if(!belegt[n]&&d.groups[n]&&d.groups[n].id===g.id){bi2=n;break;}}
      if(bi2<0)for(let n=0;n<d.groups.length;n++){if(!belegt[n]&&d.groups[n]&&String(d.groups[n].label||'')===String(g.label||'')){bi2=n;break;}}
      if(bi2<0)bi2=ueberdeckung168(d,belegt,werte);
      const b=bi2>=0?d.groups[bi2]:null;
      if(bi2>=0){belegt[bi2]=1;merkeHerkunft168(key,g.id,bi2,d.groups[bi2].label);}
      const e={id:g.id,label:g.label,order:g.order};
      if(b){e.basis=bi2;e.basisLabel=String(b.label||'');}
      if(!b){e.voll=(g.items||[]).map(function(i){return Object.assign({},i)});kurz.groups.push(e);continue;}
      const bw=(b.items||[]).map(function(i){return String(i.value)});
      if(new Set(bw).size!==bw.length)return f;
      e.basisAnz=bw.length;e.basisFp=fpr166(bw);   // v167: wogegen dieser Unterschied gerechnet ist
      const bi={};(b.items||[]).forEach(function(i){bi[String(i.value)]=i});
      const drin=new Set(werte);
      const weg=bw.filter(function(v){return !drin.has(v)});
      const neu=(g.items||[]).filter(function(i){return bi[String(i.value)]===undefined}).map(itemRein);
      const flag={};
      (g.items||[]).forEach(function(i){const b2=bi[String(i.value)];if(!b2)return;
        const a=itemRein(i),c=itemRein(b2);
        if(a.source!==c.source||a.favorite!==c.favorite||a.hidden!==c.hidden)flag[a.value]={source:a.source,favorite:a.favorite,hidden:a.hidden};});
      const natuerlich=bw.filter(function(v){return drin.has(v)}).concat(neu.map(function(i){return i.value}));
      /* v167 - DIE REIHENFOLGE SPARSAM. Eine einzige Umsortierung (Pfeil hoch/runter oder Ziehen
         innerhalb der Liste) schrieb bisher die GANZE Reihenfolge mit: gemessen 221.142 Bytes fuer
         das Verschieben EINES Eintrags in der PLZ-Liste. Verschoben ist aber nur das betroffene
         Fenster - beim Zug von Platz 5 auf Platz 0 genau sechs Werte. Gespeichert wird deshalb nur,
         WAS von der natuerlichen Reihenfolge abweicht: [Wert, Zielplatz].
         Zurueckgebaut wird, indem genau diese Werte aus der natuerlichen Liste genommen und in
         aufsteigender Platzfolge wieder eingesetzt werden. Das ergibt die Reihenfolge exakt: die
         nicht genannten Werte stehen in beiden Listen an derselben Stelle, ihre Reihenfolge
         untereinander ist also dieselbe; wird danach Platz 0, 1, 2 ... der Reihe nach besetzt, ist
         der Anfang der Liste nach jedem Schritt fertig.
         Die volle Liste bleibt als Form erhalten - Altbestand liest sich unveraendert, und sie wird
         weiterhin genommen, wenn sie kuerzer ausfaellt (etwa bei einer vollstaendigen Umkehrung).
         Ein Fehler hier kann nichts kosten: verpacken() baut jeden Kurz-Datensatz sofort wieder aus
         und vergleicht ihn Zeichen fuer Zeichen; passt er nicht, wird der volle gespeichert. */
      if(natuerlich.join('\u0001')!==werte.join('\u0001')){
        const vs=verschoben167(natuerlich,werte);
        if(vs.length&&vs.length*2<werte.length)e.folgeV=vs;else e.folge=werte;
      }
      if(weg.length)e.weg=weg;
      if(neu.length)e.neu=neu;
      if(Object.keys(flag).length)e.flag=flag;
      kurz.groups.push(e);
    }
    return kurz;
  }
  function entpacke(key,k){
    if(!k||!k.__delta)return k;
    const d=defaults.fields[key];
    if(!d)return k;                                  // Vorgabe noch nicht eingesammelt - spaeter erneut
    let ohneBasis167=false,anders167=false;          // v167: siehe basisTraegt166
    delete ohneBasisGrund168[key];                   // v168: der Grund wird je Lauf neu bestimmt
    const f={key:k.key||key,label:k.label,category:k.category,sortMode:k.sortMode,groups:[]};
    (k.groups||[]).forEach(function(g){
      let items;
      if(g.voll)items=(g.voll||[]).map(function(i){return Object.assign({},i)});
      else{
        /* NUR ueber Stelle + Beschriftung, nie ueber die id (siehe oben). Aendert eine kuenftige
           Programmfassung die Vorgabe, wird zuerst nach der Beschriftung gesucht und erst danach
           auf die gemerkte Stelle zurueckgefallen. */
        let b=null;
        if(Number.isInteger(g.basis)&&d.groups[g.basis]&&String(d.groups[g.basis].label||'')===String(g.basisLabel||''))b=d.groups[g.basis];
        if(!b&&g.basisLabel!==undefined)for(let n=0;n<d.groups.length;n++){if(String(d.groups[n].label||'')===String(g.basisLabel||'')){b=d.groups[n];break;}}
        if(!b&&Number.isInteger(g.basis)){
          /* v169: Rueckfall auf die reine Stelle NUR mit Plausibilitaetsnachweis. Entfernt eine
             kuenftige Programmfassung eine Ueberkategorie aus der MITTE, zeigt g.basis sonst auf
             eine FREMDE Gruppe und die eigenen Werte stuenden unter deren Ueberschrift. Geprueft
             wird gegen das, was ohnehin im Datensatz steht: Fingerabdruck, sonst Anzahl. Passt
             nichts, gilt "keine Grundlage" - dann wird NICHTS veroeffentlicht statt etwas
             Falschem. Altbestand ohne beides bleibt unveraendert (fehlend ist keine Abweichung). */
          const kand169=d.groups[g.basis]||null;
          const w169=kand169?(kand169.items||[]).map(function(i){return String(i.value)}):null;
          if(kand169&&(g.basisFp?fpr166(w169)===g.basisFp
                                :(!Number.isFinite(g.basisAnz)||w169.length===g.basisAnz)))b=kand169;
        }
        if(b)merkeHerkunft168(key,g.id,d.groups.indexOf(b),b.label);   // v168: Herkunft merken
        /* v167: traegt die Grundlage ueberhaupt? Wenn nicht, wird unten NICHTS zurueckgegeben. */
        if(!basisTraegt166(g,b)){ohneBasis167=true;ohneBasisGrund168[key]='fehlt';return;}
        if(g.basisFp&&b&&fpr166((b.items||[]).map(function(i){return String(i.value)}))!==g.basisFp)anders167=true;
        const weg=new Set((g.weg||[]).map(String));
        items=(((b&&b.items)||[]).filter(function(i){return !weg.has(String(i.value))})).map(itemRein);
        (g.neu||[]).forEach(function(i){items.push(itemRein(i))});
        if(g.flag)items.forEach(function(i){const fl=g.flag[i.value];if(fl){i.source=fl.source;i.favorite=!!fl.favorite;i.hidden=!!fl.hidden;}});
        if(Array.isArray(g.folgeV)&&g.folgeV.length){
          /* v167: nur die abweichenden Plaetze - siehe packe(). Erst die genannten Werte
             herausnehmen, dann in aufsteigender Platzfolge wieder einsetzen. */
          const zw=new Map();g.folgeV.forEach(function(p){zw.set(String(p&&p[0]),Number(p&&p[1]))});
          const rest=[],rein=[];
          items.forEach(function(i){(zw.has(String(i.value))?rein:rest).push(i)});
          rein.sort(function(a,b){return zw.get(String(a.value))-zw.get(String(b.value))});
          rein.forEach(function(i){const n=zw.get(String(i.value));rest.splice(Math.max(0,Math.min(rest.length,n)),0,i)});
          items=rest;
        }
        else if(Array.isArray(g.folge)){
          const nach={};items.forEach(function(i){nach[i.value]=i});
          const sortiert=[];g.folge.forEach(function(v){const s=String(v);if(nach[s]){sortiert.push(nach[s]);delete nach[s];}});
          Object.keys(nach).forEach(function(v){sortiert.push(nach[v])});
          items=sortiert;
        }
        /* v168 - LEER DURCH TEILMENGE, siehe leerIstWille168(). Bis hierher konnte der Unterschied
           gegen eine GEFUELLTE Vorgabe gerechnet worden sein und sich trotzdem auf nichts
           auspacken. Das ist keine Aussage des Bueros, sondern eine gewandelte Vorgabe. */
        if(!items.length&&!leerIstWille168(g,b)){ohneBasis167=true;ohneBasisGrund168[key]='leer';return;}
      }
      items.forEach(function(i,n){i.order=n*10});
      f.groups.push({id:g.id,label:g.label,order:g.order,items:items});
    });
    /* v167: lieber keine Aussage als eine falsche. Der gepackte Datensatz bleibt unangetastet
       liegen - er packt sich aus, sobald die Softwarevorgabe wieder da ist. */
    if(ohneBasis167)return k;
    if(anders167&&!basisGewandelt166[key]){
      basisGewandelt166[key]=1;
      try{console.info('[Vorschlagslisten] '+key+': Die Softwarevorgabe hat sich seit dem Speichern geändert. Der büroweit gepflegte Unterschied wird auf die neue Vorgabe angewandt.')}catch(_e){}
    }
    return f;
  }
  function verpacken(felder){
    const raus={};
    Object.keys(felder||{}).forEach(function(k){
      const voll=felder[k];let nimm=voll;
      try{
        const kurz=packe(k,voll);
        if(kurz!==voll&&kanon(entpacke(k,JSON.parse(JSON.stringify(kurz))))===kanon(voll))nimm=kurz;
      }catch(_e){}
      raus[k]=nimm;
    });
    return raus;
  }
  function entfalten(felder){const r={};Object.keys(felder||{}).forEach(function(k){r[k]=entpacke(k,felder[k])});return r;}
  /* v166: Beschriftung und Bereich gehoeren dem PROGRAMM, nicht dem Buerostand. Ein Override
     traegt sie nur mit, weil ensureOverride() ihn aus der Vorgabe geklont hat. Benennt eine neue
     Programmfassung ein Feld um (v164 die Ausweisfelder, v166 PLZ/Ort und die Adressbuecher),
     zeigte der Katalog fuer bereits GEPFLEGTE Felder weiter den alten Namen - und damit genau die
     Mehrdeutigkeit, die die Umbenennung beseitigen soll, ausgerechnet bei den Feldern, um die sich
     das Buero gekuemmert hat. register() kommt an diese Felder nicht heran (es kehrt bei
     vorhandenem Override frueh zurueck), deshalb hier. Die WERTE bleiben unangetastet. */
  function benennung166(key,o){
    try{
      const d=defaults.fields[key];
      if(!d||!o)return o;
      if(d.label&&o.label!==d.label)o.label=d.label;
      if(d.category&&o.category!==d.category)o.category=d.category;
    }catch(_e){}
    return o;
  }
  function field(key){
    const o=overrides.fields[key];
    if(o&&o.__delta){
      const v=entpacke(key,o);
      /* v167: bleibt der Datensatz gepackt, fehlt die Grundlage. Dann wird er NICHT halb ausgepackt
         (das ergaebe eine leere Liste, die niemand so gemeint hat), sondern liegen gelassen: das
         Feld zeigt die Softwarevorgabe, und veroeffentliche166() schweigt. */
      if(v===o){unsicher166[key]=true;return defaults.fields[key]||null;}
      overrides.fields[key]=v;if(unsicher166[key])unsicher166[key]=false;
      return benennung166(key,overrides.fields[key]);
    }
    if(unsicher166[key])unsicher166[key]=false;
    return o?benennung166(key,o):defaults.fields[key];
  }
  function ensureOverride(key){if(overrides.fields[key]&&overrides.fields[key].__delta)overrides.fields[key]=entpacke(key,overrides.fields[key]);   // v165: vor jeder Aenderung entfalten
    if(!overrides.fields[key]){const f=defaults.fields[key];overrides.fields[key]=f?clone(f):{key,label:key,category:'Sonstige',groups:[],sortMode:'custom'};}
    merkeAusStand168(key);   // v168: Herkunft festhalten, SOLANGE id/Beschriftung noch stimmen
    return overrides.fields[key]}
  function sortGroupsForMode(groups,mode,includeHidden){
    groups=clone(groups||[]);
    groups.forEach((g,gi)=>{g.__idx=gi;g.items=(g.items||[]).map((it,ii)=>({...it,__idx:ii})).filter(i=>includeHidden||!i.hidden);if(mode==='alpha')g.items.sort((a,b)=>String(a.value||'').localeCompare(String(b.value||''),'de',{sensitivity:'base'}));else g.items.sort((a,b)=>(a.order||0)-(b.order||0));});
    groups=groups.filter(g=>(g.items||[]).length||g.label);
    if(mode==='alpha')groups.sort((a,b)=>String(a.label||'').localeCompare(String(b.label||''),'de',{sensitivity:'base'}));
    else groups.sort((a,b)=>(a.order||0)-(b.order||0));
    return groups;
  }
  function effectiveGroups(key){
    const f=field(key);if(!f)return [];
    const mode=f.sortMode||'custom';
    let groups=sortGroupsForMode(f.groups||[],mode,false).filter(g=>g.items.length);
    const fav=uniq(groups.flatMap(g=>(g.items||[]).filter(i=>i.favorite).map(i=>i.value))).map((v,i)=>({value:v,source:'office',favorite:true,order:i*10}));
    if(fav.length)groups.unshift({id:'__fav',label:'Favoriten',order:-1000,items:fav});
    return groups;
  }
  /* v165 - ZWISCHENSPEICHER FUER DIE ANZEIGEWERTE. apply() laeuft bei jedem Modul-Render und jedem
     Fallwechsel; jeder Durchlauf baute die Werte ALLER Katalogschluessel neu auf, inklusive des
     Klons in sortGroupsForMode(). Mit den langen Listen (11 Schluessel ueber 1.000 Werten, zusammen
     rund 127.000 Eintraege) waren das 121,1 ms je Durchlauf statt 22,4 ms.
     Die Werte aendern sich aber nur an drei Stellen: wenn jemand im Admin-Panel etwas anfasst
     (mutate/reset), wenn ein Buerostand geladen oder gespeichert wird - dann zeigt der Zaehler weiter -,
     oder wenn ein Feldobjekt ausgetauscht wird (neue Softwarevorgabe, Umzug, entfalteter
     Kurz-Datensatz). Der letzte Fall braucht keinen Zaehler: das Objekt ist dann ein anderes, und
     genau darauf prueft der Zwischenspeicher zuerst. */
  let aenderungsZaehler=0;
  const comboCache=new Map(),flachCache=new Map();
  function comboFor(key){
    const f=field(key),mode=(f&&f.sortMode)||'custom',c=comboCache.get(key);
    if(c&&c.f===f&&c.gen===aenderungsZaehler&&c.mode===mode)return c.v;
    const v=effectiveGroups(key).map(g=>[g.label,(g.items||[]).map(i=>i.value)]);
    comboCache.set(key,{f:f,gen:aenderungsZaehler,mode:mode,v:v});
    return v;
  }
  function flachFor(key){
    const f=field(key),mode=(f&&f.sortMode)||'custom',c=flachCache.get(key);
    if(c&&c.f===f&&c.gen===aenderungsZaehler&&c.mode===mode)return c.v;
    const v=comboFor(key).reduce((a,g)=>a.concat(g[1]||[]),[]);
    flachCache.set(key,{f:f,gen:aenderungsZaehler,mode:mode,v:v});
    return v;
  }
  function etwasGeaendert(){aenderungsZaehler++;}
  function apply(){
    /* Ruft ein Baustein während des Einsammel-Durchlaufs apply() (z. B. hiEnsureCombos), würde
       hier in den Einsammel-Speicher geschrieben. Der auslösende äußere apply() veröffentlicht
       unmittelbar danach ohnehin den vollständigen Stand. */
    if(collecting)return;
    entdoppeln(overrides.fields);   // v164: Altstaende auf den Feldschluessel umziehen
    collectDefaults();
    const data=window.__finComboData=window.__finComboData||{};
    /* v162: auch Schlüssel berücksichtigen, die NUR als Büro-Override existieren. Sonst verschwindet
       eine gepflegte Liste still, sobald der Laufzeit-Baustein, aus dem der Schlüssel ursprünglich
       abgeleitet wurde, ihn nicht mehr anlegt. */
    Object.keys({...defaults.fields,...(overrides.fields||{})}).forEach(key=>{data[key]=comboFor(key);});   // v165
    const dokuMap={actorGroup:'doku_actorGroup',actor:'doku_actor',type:'doku_type',detail:'doku_detail',contactType:'doku_contactType'};
    window.__dokuSuggestions=window.__dokuSuggestions||{};
    Object.keys(dokuMap).forEach(k=>{window.__dokuSuggestions[k]=flachFor(dokuMap[k]).slice();});   // v165 (slice: der Zwischenspeicher darf von aussen nicht veraendert werden)
    window.__stammdatenSuggestions=window.__stammdatenSuggestions||{};
    /* v164: WAR DIE STELLE. Vorher wurde hier data['sd_'+k] mit den Werten des ANDEREN Schluessels
       ueberschrieben - unmittelbar nachdem die Schleife darueber es korrekt aus dem Feldschluessel
       gefuellt hatte. Jetzt wird nur noch veroeffentlicht, geschrieben wird die Anzeigetabelle
       ausschliesslich von der Schleife oben. */
    /* v166 - EIN WEG FUER BEIDE LISTEN. Vorher hatte SD_PUBLISH den Waechter if(vals.length) und
       ID_PUBLISH gar keinen. Gemessene Folge (px/z6_leer): leert ein Buero sd_plz VOLLSTAENDIG,
       verstummt das Stammdaten-Feld, der Posteingang bot aber weiter alle 27.614 Postleitzahlen an
       - ein Buero konnte eine Liste nicht auf „nichts" setzen. Eine bewusst geleerte Liste ist
       eine Aussage und soll ueberall gelten.
       Den Waechter ersatzlos zu streichen reicht dafuer NICHT, und zwar aus zwei Gruenden:
       (1) Leer heisst nicht immer „gewollt": ist die Softwarevorgabe noch nicht eingesammelt oder
           ein Baustein nicht geladen, waere das Veroeffentlichen einer leeren Liste ein Aussetzer,
           der ein Feld still stumm schaltet. Unterschieden wird an der einzigen Stelle, an der man
           es sicher ablesen kann: GIBT ES FUER DAS FELD EINEN BUERO-OVERRIDE, ist leer eine
           Aussage; gibt es keinen, wird nichts veroeffentlicht - der bisherige Schutz bleibt.
       (2) inboxDatenSheetOpts() prueft s[key].length und faellt bei einer leeren Liste auf die
           eingebaute Rueckfallliste INBOX_DATEN_FALLBACK zurueck - es haette die Aussage also gar
           nicht gesehen. Deshalb die Marke window.__stammdatenSuggestLeer, die der Posteingang
           ausliest (Block 192). Gesetzt wird sie ausschliesslich hier. */
    const leer166=window.__stammdatenSuggestLeer=window.__stammdatenSuggestLeer||{};
    const veroeffentliche166=function(k){
      const fk='sd_'+k;
      const vals=flachFor(fk).slice();   // ruft field() - danach steht unsicher166[fk] fest
      /* v167: „leer ist eine Aussage" gilt nur, wenn der Buero-Datensatz auch AUSPACKBAR war.
         Fehlt die Grundlage, ist leer kein Wille, sondern ein Aussetzer: dann wird nichts
         veroeffentlicht, und eine frueher gesetzte Marke wird ausdruecklich zurueckgenommen -
         sonst zeigte der Posteingang weiter „nichts", obwohl niemand das gesagt hat. */
      const kuratiert=!!(overrides&&overrides.fields&&overrides.fields[fk])&&!unsicher166[fk];
      if(!vals.length&&!kuratiert){if(leer166[k])leer166[k]=false;return null;}
      window.__stammdatenSuggestions[k]=vals;
      leer166[k]=!vals.length;
      return vals;
    };
    SD_PUBLISH.forEach(k=>{veroeffentliche166(k);});
    ID_PUBLISH.forEach(k=>{
      const vals=veroeffentliche166(k);
      if(vals===null)return;
      /* v164: Spiegel in der Anzeigetabelle - der Basisschluessel fuehrte vor v162 dieselbe Liste,
         und aus __finComboData soll kein Schluessel verschwinden. Ein Katalogeintrag wird daraus
         nicht: register() weist ihn ab, fields() filtert ihn. Er kann also nie wieder ein zweiter
         pflegbarer Eintrag werden - und weil hier NUR der Basisschluessel geschrieben wird, kann er
         auch den Feldschluessel nicht mehr zustempeln. */
      data[k]=vals.length?[['',vals]]:[];
    });
  }
  /* v164 - Befund 3: GESCHEITERTES LADEN WAR STUMM. Gemessen: GET scheitert beim Login, das Feld
     zeigt die Softwarevorgabe - nach 6 s unveraendert, nach 15 min unveraendert, keine Meldung,
     keine Konsolenzeile, kein weiterer Versuch. Der Nutzer haelt seine Pflege fuer verloren.
     Drei Dinge: ein gestaffelter Wiederholversuch (15 s / 1 min / 5 min, danach Schluss - kein
     Dauerfeuer gegen einen Server, der nicht antwortet), EINE dezente Meldung je Stoerung (keine
     Wiederholung bei jedem Versuch, das waere Laerm), und eine Konsolenzeile fuer die Fehlersuche.
     Kommt der Stand spaeter doch, wird ein offenes Admin-Panel neu gezeichnet - sonst bliebe die
     Sperre stehen, obwohl sie nicht mehr noetig ist. */
  let ladeFehler='',ladeVersuche=0,ladeTimer=0,ladeGemeldet=false;
  const LADE_WARTE=[15000,60000,300000];
  function ladeMeldung(text){try{if(typeof toast==='function')toast(text);}catch(_e){}}
  function ladenGelungen(mode){
    const warGestoert=!!ladeFehler;
    ladeFehler='';ladeVersuche=0;ladeGemeldet=false;
    if(ladeTimer){try{clearTimeout(ladeTimer)}catch(_e){}ladeTimer=0;}
    loaded=true;loadedMode=mode;
    if(warGestoert){
      try{console.info('[Vorschlagslisten] Büroweiter Stand nachgeladen.')}catch(_e){}
      ladeMeldung('Die büroweit gepflegten Vorschlagslisten sind jetzt geladen.');
      try{const b=document.getElementById('adminTabBody');if(b&&String(b.innerHTML).indexOf('sreg-shell')>=0)b.innerHTML=adminHTML();}catch(_e){}
    }
  }
  function ladenGescheitert(fehler){
    ladeFehler=fehler||'unbekannter Fehler';
    try{console.warn('[Vorschlagslisten] Büroweiter Stand NICHT geladen ('+ladeFehler+'). Die Felder zeigen die Softwarevorgabe; Bearbeiten und Speichern sind gesperrt.')}catch(_e){}
    if(!ladeGemeldet){ladeGemeldet=true;ladeMeldung('Die büroweit gepflegten Vorschlagslisten konnten nicht geladen werden ('+ladeFehler+'). Die Felder zeigen vorerst die Softwarevorgabe – es wird automatisch erneut versucht.');}
    if(ladeTimer||ladeVersuche>=LADE_WARTE.length)return;
    const warte=LADE_WARTE[ladeVersuche++];
    ladeTimer=setTimeout(function(){ladeTimer=0;try{load(true)}catch(_e){}},warte);
  }
  /* v162 - GEMESSENE URSACHE Nr. 1: der Ladeweg lief im Online-Betrieb NIE. Der Selbststart lag auf
     setTimeout(...,0) und damit VOR dem Login; window.__appMode war da noch undefined, also wurde der
     localStorage-Zweig genommen - dabei aber loaded=true gesetzt. Die Wächterzeile „if(loaded)return"
     machte danach jeden weiteren load() zum No-Op, auch den aus renderAdmin(). Ergebnis:
     GET /api/office-json/suggestion_registry wurde in keinem Lebenslauf der App je gerufen; das
     Admin-Panel zeigte die Softwarevorgabe und meldete „Standardvorgabe", obwohl der Server einen
     angepassten Stand hielt. Fix: „geladen" merkt sich jetzt den MODUS und wird nur nach einem
     erfolgreichen Holen gesetzt - ein zu früher Aufruf blockiert den späteren nicht mehr. */
  async function load(force){
    if(adopted&&!force)return;
    const mode=(window.__appMode==='online')?'online':'local';
    if(loaded&&loadedMode===mode&&!force)return;
    let ok=false,fehler='';   // v164: der Grund wird gebraucht - fuer Meldung und Konsole
    try{
      if(mode==='online'){
        const r=await fetch('/api/office-json/'+OFFICE_KEY,{credentials:'same-origin'});
        if(r.ok){const d=await r.json();if(d&&d.data&&typeof d.data==='object')overrides={version:1,fields:{},...d.data};ok=true;}
        /* v163: 404 heißt „geladen, leer" - ein frisches Büro ohne Datensatz galt sonst dauerhaft
           als ungeladen und setzte bei jedem Öffnen des Admin-Panels einen neuen GET ab. */
        else if(r.status===404){ok=true;}
        else fehler='Server meldet '+r.status;   // v164
      }else{
        const raw=localStorage.getItem(STORAGE_KEY);if(raw)overrides={version:1,fields:{},...JSON.parse(raw)};
        else if(window.bueroLocal&&window.bueroLocal.suggestionRegistry)overrides={version:1,fields:{},...window.bueroLocal.suggestionRegistry};
        ok=true;
      }
    }catch(e){fehler=String((e&&e.message)||e||'Netzwerkfehler');}
    if(ok)ladenGelungen(mode);else ladenGescheitert(fehler);   // v164: war vorher stumm
    etwasGeaendert();apply();   // v165
  }
  function adopt(data){
    if(data&&typeof data==='object')overrides={version:1,fields:{},...data};
    // v162: der Außendienst-Schnappschuss ist die Wahrheit; ein späterer load() darf ihn nicht ersetzen.
    loaded=true;adopted=true;loadedMode=(window.__appMode==='online')?'online':'local';
    etwasGeaendert();apply();   // v165
  }
  /* v162 - GEMESSENE URSACHE Nr. 2 (der eigentliche Datenverlust): Speichern ERSETZTE den ganzen
     büroweiten Datensatz - der PUT schreibt data_json komplett. Weil overrides mangels Ladeweg leer
     startete, löschte der erste Speichern-Klick einer Sitzung alle früher gepflegten Felder. Das ist
     wörtlich das gemeldete „war doch gefüllt, ist wieder leer". Beleg aus der Live-Datenbank: der
     Datensatz enthielt zuletzt genau 6 Felder aus EINER Sitzung. Fix: vor dem Schreiben den aktuellen
     Stand holen und die eigenen Änderungen darüberlegen - ein Feld, das diese Sitzung nicht angefasst
     hat, bleibt unangetastet. */
  /* v163: liefert jetzt {ok, fields, fehler} statt eines nackten Objekts. Der Unterschied ist
     entscheidend: „kein Datensatz vorhanden" (frisches Büro, 404) ist ein BESTÄTIGTER leerer Stand
     und darf gespeichert werden; „ich konnte nicht nachsehen" (Netzfehler, 403, kaputtes JSON) ist
     KEIN bestätigter Stand - dann muss das Speichern abbrechen. Vorher wurde beides zu {} und der
     PUT ersetzte den ganzen büroweiten Datensatz: die Ergänzungen anderer Nutzer waren still weg. */
  async function readStored(){
    if(window.__appMode==='online'){
      try{
        const r=await fetch('/api/office-json/'+OFFICE_KEY,{credentials:'same-origin'});
        if(r.ok){
          const d=await r.json();
          const f=(d&&d.data&&d.data.fields&&typeof d.data.fields==='object')?d.data.fields:{};
          return {ok:true,fields:f};
        }
        if(r.status===404)return {ok:true,fields:{}};   // noch kein Datensatz - bestätigt leer
        return {ok:false,fehler:'Server meldet '+r.status};
      }catch(e){return {ok:false,fehler:String((e&&e.message)||e||'Netzwerkfehler')}}
    }
    try{
      const raw=localStorage.getItem(STORAGE_KEY);
      if(raw){const d=JSON.parse(raw);return {ok:true,fields:(d&&d.fields&&typeof d.fields==='object')?d.fields:{}};}
      if(window.bueroLocal&&window.bueroLocal.suggestionRegistry&&window.bueroLocal.suggestionRegistry.fields)return {ok:true,fields:window.bueroLocal.suggestionRegistry.fields};
      return {ok:true,fields:{}};                        // noch nichts hinterlegt - bestätigt leer
    }catch(e){return {ok:false,fehler:String((e&&e.message)||e||'Speicher nicht lesbar')}}
  }
  async function save(){
    try{
      /* v164 - GEMESSENE LUECKE des v163-Netzes: readStored() schuetzt nur Felder, die diese Sitzung
         NICHT angefasst hat. Fuer ein ANGEFASSTES Feld baut ensureOverride() den Override aus der
         Softwarevorgabe - wenn load() gescheitert ist, ist das eben NICHT der Buerostand, und der
         Merge stempelt die fremde Pflege dieses Feldes um. Gemessen: nach einem Netz-Aussetzer beim
         Login ueberlebte sd_warmwasser (unberuehrt), sd_titel (angefasst) verlor beide Buerowerte.
         Deshalb gilt ab hier: ohne geladenen Buerostand wird nicht gespeichert. Ein fehlgeschlagenes
         Speichern ist harmlos - ein stilles Loeschen fremder Pflege nicht. */
      if(!loaded){
        toast('Nicht gespeichert: Der büroweite Stand der Vorschlagslisten wurde in dieser Sitzung nie geladen. Es wurde nichts geändert - bitte die Verbindung prüfen, das Admin-Panel erneut öffnen und dann speichern.');
        return;
      }
      /* v163: ohne bestätigten Vorstand wird NICHT geschrieben. Ein fehlgeschlagenes Speichern ist
         harmlos - der Nutzer sieht die Meldung und versucht es erneut. Ein stilles Löschen fremder
         Felder ist es nicht. */
      const stand=await readStored();
      if(!stand||!stand.ok){
        toast('Nicht gespeichert: Der aktuelle büroweite Stand ließ sich nicht lesen ('+((stand&&stand.fehler)||'unbekannter Fehler')+'). Es wurde nichts geändert - bitte Verbindung prüfen und erneut speichern.');
        return;
      }
      /* v165: der fremde Stand kann Kurz-Datensaetze enthalten - erst entfalten, dann zusammenlegen,
         dann als Abweichung wieder einpacken. Im Speicher bleiben die VOLLEN Felder stehen. */
      const volleFelder=entdoppeln({...entfalten(stand.fields||{}),...(overrides.fields||{})});   // v164/v165
      const payload={version:1,fields:verpacken(volleFelder)};
      if(window.__appMode==='online'){
        const r=await fetch('/api/office-json/'+OFFICE_KEY,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:payload})});
        if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'Speichern fehlgeschlagen.');}
      }else{
        localStorage.setItem(STORAGE_KEY,JSON.stringify(payload));
        try{window.bueroLocal=window.bueroLocal||{};window.bueroLocal.suggestionRegistry=payload;if(typeof saveBueroLocal==='function')saveBueroLocal();}catch(_e){}
      }
      overrides={version:1,fields:volleFelder};etwasGeaendert();apply();toast('Vorschlagslisten gespeichert.');   // v165: im Speicher voll, am Server kurz
    }catch(e){toast(String(e&&e.message||e||'Speichern fehlgeschlagen.'))}
  }
  function fields(){
    collectDefaults();
    // v162: Katalog = Standardvorgaben UND büroweit gepflegte Schlüssel (siehe apply()).
    const keys=[...new Set([...Object.keys(defaults.fields),...Object.keys(overrides.fields||{})])].filter(k=>!ALT_NEU[k]&&!TOT_CI[k]);   // v164
    const list=keys.map(k=>({...(field(k)||{key:k,label:k,category:'Sonstige',groups:[]}),key:k,custom:!!(overrides.fields||{})[k]}));
    return list.sort((a,b)=>(a.category+a.label).localeCompare(b.category+b.label,'de',{sensitivity:'base'}));
  }
  function renderAdmin(body){
    return load().then(()=>{collectDefaults();if(!selectedKey||!defaults.fields[selectedKey])selectedKey=(fields()[0]||{}).key||'';body.innerHTML=adminHTML();});
  }
  function cats(){return ['all',...new Set(fields().map(f=>f.category))];}
  function adminHTML(){
    const q=query.toLowerCase(),list=fields().filter(f=>(category==='all'||f.category===category)&&(!q||(f.label+' '+f.category+' '+f.key).toLowerCase().includes(q)));
    /* v162: Selbstprüfung sichtbar machen - genau die Frage, an der die Software wiederholt
       gescheitert ist: sucht ein Feld einen Schlüssel, den der Katalog nicht kennt? */
    let hinweis162='';
    try{
      const p=selfCheck();
      const kurz=a=>esc2(a.slice(0,8).join(', '))+(a.length>8?' …':'');
      if(p.unbekannt.length||p.leer.length||!p.geladen)hinweis162='<div class="sreg-note" style="margin-bottom:10px">Selbstprüfung: '
        +(p.geladen?'':'<b>büroweiter Stand nicht geladen</b> · ')   // v164
        +(p.unbekannt.length?('<b>'+p.unbekannt.length+' Feld-Schlüssel ohne Katalogeintrag</b> ('+kurz(p.unbekannt)+') · '):'')
        +p.leer.length+' Katalogfelder ohne Einträge ('+kurz(p.leer)+').</div>';
    }catch(_e){}
    /* v164: Solange der bueroweite Stand nicht geladen ist, zeigt das Panel die Softwarevorgabe.
       Ohne Hinweis liest sich das wie "das Buero hat hier nichts gepflegt" - der Nutzer pflegt dann
       auf einer falschen Grundlage. Deshalb: sagen, was Sache ist, und das Bearbeiten sperren. */
    const hinweis164=loaded?'':`<div class="sreg-note" style="margin-bottom:10px;border-left:3px solid #d08b1f;padding-left:10px"><b>Der büroweite Stand konnte nicht geladen werden.</b>${ladeFehler?' ('+esc2(ladeFehler)+')':''} Angezeigt wird die Softwarevorgabe der Anwendung – nicht das, was Ihr Büro gepflegt hat. Bearbeiten und Speichern sind gesperrt, damit nichts überschrieben wird. <button type="button" class="btn light sreg-mini" onclick="window.__suggestionRegistry.load(true)">Erneut versuchen</button></div>`;
    return `${hinweis164}${hinweis162}<div class="sreg-shell"><div class="sreg-left"><div class="sreg-search"><input placeholder="Feld suchen …" value="${att2(query)}" oninput="window.__suggestionRegistry.setQuery(this.value)"><select onchange="window.__suggestionRegistry.setCategory(this.value)">${cats().map(c=>`<option value="${att2(c)}" ${c===category?'selected':''}>${esc2(c==='all'?'Alle Bereiche':c)}</option>`).join('')}</select></div><div class="sreg-list">${list.map(f=>`<button type="button" class="sreg-field ${f.key===selectedKey?'active':''}" onclick="window.__suggestionRegistry.select('${att2(f.key)}')">${esc2(f.label)}${f.custom?' *':''}<small>${esc2(f.category)} · ${esc2(f.key)}</small></button>`).join('')||'<p style="padding:10px;color:#7c8b98">Keine Felder gefunden.</p>'}</div></div><div class="sreg-panel">${fieldHTML(selectedKey)}</div></div>`;
  }
  /* v165 - ZEILENGRENZE IM PFLEGEPANEL. Gemessen im echten Chrome mit der echten itemHTML-Zeile
     (1.223 Zeichen je Eintrag, zwei Kaestchen und ein Ziehgriff):
        200 Eintraege     0,23 MB     12 ms     2.200 Knoten
      5.200 (Vorwahl)     6,05 MB    350 ms    57.200 Knoten   <- schon heute im Einsatz
     10.602 (Ort)        12,33 MB    686 ms   116.622 Knoten
     27.614 (PLZ)        32,18 MB  1.598 ms   303.754 Knoten
     Und rerender() laeuft bei JEDEM Haekchen, jeder Sortierumstellung, jedem Tastenanschlag.
     Deshalb: eine Suche INNERHALB des Feldes plus eine Zeilengrenze, im selben Geist wie das
     Vorschlagspanel (fin-combo-v1 v165). GEFILTERT WIRD UEBER ALLE EINTRAEGE, gezeigt wird ein
     Ausschnitt - was man sucht, findet man.
     Das Suchfeld steht BEWUSST ausserhalb des neu gezeichneten Bereichs: setItemQuery() tauscht nur
     den Inhalt von #sregGroups aus. Damit behaelt das Eingabefeld Fokus und Schreibmarke (die
     Feldsuche links macht das ueber rerender() und verliert beides bei jedem Zeichen), und es laeuft
     weder selfCheck() noch apply() mit. */
  var SREG_MAX=200;
  var itemQuery='';
  function fieldHTML(key){
    const f=field(key);if(!f)return '<p>Kein Feld ausgewählt.</p>';
    const custom=!!overrides.fields[key],mode=f.sortMode||'custom';
    const anzahl=(f.groups||[]).reduce((n,g)=>n+((g&&g.items)||[]).length,0);
    const suche=anzahl>SREG_MAX
      ? `<span class="sreg-find"><label for="sregFind">In diesen ${anzahl} Einträgen suchen:</label><input id="sregFind" type="search" placeholder="Wert suchen …" value="${att2(itemQuery)}" oninput="window.__suggestionRegistry.setItemQuery('${att2(key)}',this.value)"></span>`
      : '';
    return `<div class="sreg-head"><div><h4>${esc2(f.label)}</h4><div style="font-size:12px;color:#7c8b98">${esc2(f.category)} · ${esc2(key)} · ${!loaded?'<b>Bürostand nicht geladen</b>':(custom?'angepasst':'Standardvorgabe')}</div></div><div class="sreg-actions"><select class="sreg-sort" title="Sortierung" onchange="window.__suggestionRegistry.setSortMode('${att2(key)}',this.value)"><option value="default" ${mode==='default'?'selected':''}>Standardvorgabe</option><option value="alpha" ${mode==='alpha'?'selected':''}>Alphabetisch</option><option value="custom" ${mode==='custom'?'selected':''}>Benutzerdefiniert</option></select><button class="btn light sreg-mini" ${loaded?'':'disabled title="Der büroweite Stand ist nicht geladen."'} onclick="window.__suggestionRegistry.addGroup('${att2(key)}')">Überkategorie +</button><button class="btn sreg-mini" ${loaded?'':'disabled title="Der büroweite Stand ist nicht geladen."'} onclick="window.__suggestionRegistry.save()">Speichern</button></div></div><div class="sreg-text-actions"><span class="sreg-note">Ausgeblendete Standardwerte bleiben updatefähig erhalten.</span><button type="button" class="sreg-link" onclick="window.__suggestionRegistry.expandAll('${att2(key)}')">Alle ausklappen</button><button type="button" class="sreg-link" onclick="window.__suggestionRegistry.collapseAll('${att2(key)}')">Alle einklappen</button>${suche}</div><div id="sregGroups">${groupsHTML(key)}</div>`;
  }
  function groupsHTML(key){
    const f=field(key);if(!f)return '';
    const groups=sortGroupsForMode(f.groups||[],f.sortMode||'custom',true);
    return groups.map((g,gi)=>groupHTML(key,g,gi,groups.length)).join('')||'<p style="color:#7c8b98">Keine Vorschläge hinterlegt.</p>';
  }
  /* Nur den Listenbereich neu zeichnen - kein rerender(), kein apply(), kein Fokusverlust. */
  function setItemQuery(key,v){
    itemQuery=String(v==null?'':v);
    try{const box=document.getElementById('sregGroups');if(box)box.innerHTML=groupsHTML(key);}catch(_e){}
  }

  function groupHTML(key,g,gi,total){
    const mode=(field(key)||{}).sortMode||'custom';
    /* alle = die vollstaendige, sortierte Liste. Sie bleibt massgeblich fuer die Auf-/Ab-Knoepfe:
       __di ist die ECHTE Position im Feld, nicht die Position im Ausschnitt - sonst waere beim
       ersten sichtbaren Eintrag "nach oben" gesperrt, obwohl darueber noch tausend stehen. */
    const alle=(g.items||[]).sort((a,b)=>mode==='alpha'?String(a.value||'').localeCompare(String(b.value||''),'de',{sensitivity:'base'}):(a.order||0)-(b.order||0));
    alle.forEach((it,i)=>{it.__di=i});
    const q=String(itemQuery||'').trim().toLowerCase();
    const treffer=q?alle.filter(it=>String(it.value||'').toLowerCase().indexOf(q)>=0):alle;
    const items=treffer.slice(0,SREG_MAX);
    /* Die Stellenangaben, mit denen die Knoepfe arbeiten (it.__idx = Platz im gespeicherten Feld),
       haengen NICHT am Ausschnitt. Aendern, Loeschen, Favorit, Ausblenden, Ziehen und Auf/Ab treffen
       deshalb auch dann den richtigen Eintrag, wenn nur ein Ausschnitt zu sehen ist. */
    const rest=q&&!treffer.length
      ? '<p class="sreg-note" style="margin:2px 0">Kein Eintrag enthält „'+esc2(itemQuery)+'“. Der Wert lässt sich über „Eintrag +“ ergänzen.</p>'
      : (treffer.length>items.length
        ? '<p class="sreg-note" style="margin:2px 0">'+items.length+' von '+treffer.length+(q?' Treffern':' Einträgen')+' angezeigt – '+(q?'weiter tippen, um einzugrenzen.':'oben suchen, um einen bestimmten Wert zu finden.')+'</p>'
        : '');
    const gid=g.id||String(gi),isCollapsed=!!collapsed[key+'::'+gid];
    const srcGi=Number.isInteger(g.__idx)?g.__idx:gi,manual=mode!=='alpha';
    return `<div class="sreg-group ${isCollapsed?'collapsed':''}" ondragover="window.__suggestionRegistry.allowGroupDrop(event,this)" ondragleave="this.classList.remove('drag-over')" ondrop="this.classList.remove('drag-over');window.__suggestionRegistry.dropGroup('${att2(key)}',${srcGi})"><div class="sreg-group-head"><div class="sreg-grip" draggable="${manual?'true':'false'}" title="${manual?'Überkategorie ziehen':'Alphabetische Sortierung aktiv'}" ondragstart="window.__suggestionRegistry.dragGroup(event,'${att2(key)}',${srcGi})">☰</div><button type="button" class="sreg-toggle" title="${isCollapsed?'Ausklappen':'Einklappen'}" onclick="window.__suggestionRegistry.toggleGroup('${att2(key)}','${att2(gid)}')">${isCollapsed?'▸':'▾'}</button><input value="${att2(g.label||'')}" placeholder="Überkategorie" onchange="window.__suggestionRegistry.renameGroup('${att2(key)}',${srcGi},this.value)"><div class="sreg-group-actions"><button class="btn light sreg-mini" ${(!manual||gi<=0)?'disabled':''} onclick="window.__suggestionRegistry.moveGroup('${att2(key)}',${srcGi},-1)">↑</button><button class="btn light sreg-mini" ${(!manual||gi>=total-1)?'disabled':''} onclick="window.__suggestionRegistry.moveGroup('${att2(key)}',${srcGi},1)">↓</button><button class="btn light sreg-mini" onclick="window.__suggestionRegistry.addItem('${att2(key)}',${srcGi})">Eintrag +</button><button class="btn danger sreg-mini" onclick="window.__suggestionRegistry.removeGroup('${att2(key)}',${srcGi})">×</button></div></div><div class="sreg-items">${items.map((it,ii)=>itemHTML(key,srcGi,it,Number.isInteger(it.__idx)?it.__idx:ii,alle.length,it.__di,manual)).join('')}${rest}</div></div>`;
  }

  function itemHTML(key,gi,it,ii,total,di,manual){
    return `<div class="sreg-item" draggable="${manual?'true':'false'}" ondragstart="event.stopPropagation();window.__suggestionRegistry.dragItem('${att2(key)}',${gi},${ii})" ondragover="event.preventDefault();event.stopPropagation();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="event.stopPropagation();this.classList.remove('drag-over');window.__suggestionRegistry.dropItem('${att2(key)}',${gi},${ii})"><div class="sreg-grip">☰</div><input value="${att2(it.value||'')}" onchange="window.__suggestionRegistry.setItem('${att2(key)}',${gi},${ii},this.value)"><div class="sreg-item-actions"><label class="sreg-chip"><input type="checkbox" ${it.favorite?'checked':''} onchange="window.__suggestionRegistry.itemFlag('${att2(key)}',${gi},${ii},'favorite',this.checked)">Favorit</label><label class="sreg-chip"><input type="checkbox" ${it.hidden?'checked':''} onchange="window.__suggestionRegistry.itemFlag('${att2(key)}',${gi},${ii},'hidden',this.checked)">Ausblenden</label><button class="btn light sreg-mini" ${(!manual||di<=0)?'disabled':''} onclick="window.__suggestionRegistry.moveItem('${att2(key)}',${gi},${ii},-1)">↑</button><button class="btn light sreg-mini" ${(!manual||di>=total-1)?'disabled':''} onclick="window.__suggestionRegistry.moveItem('${att2(key)}',${gi},${ii},1)">↓</button><button class="btn danger sreg-mini" onclick="window.__suggestionRegistry.removeItem('${att2(key)}',${gi},${ii})">×</button></div></div>`;
  }
  function rerender(){const body=document.getElementById('adminTabBody');if(body)body.innerHTML=adminHTML();apply();}
  function resequence(arr){(arr||[]).forEach((x,i)=>x.order=i*10)}
  /* v164: die einzige Engstelle fuer JEDE Aenderung (Ueberkategorie, Eintrag, Favorit, Ausblenden,
     Sortierung, Ziehen). Ohne geladenen Buerostand wuerde ensureOverride() den Override aus der
     Softwarevorgabe bauen - genau der Weg, auf dem fremde Pflege still verschwand. */
  function mutate(key,fn){
    if(!loaded){toast('Nicht geändert: Der büroweite Stand ist nicht geladen. Angezeigt wird die Softwarevorgabe - eine Änderung daran würde die Pflege Ihres Büros überschreiben.');return;}
    /* v167: ein Datensatz, dessen Grundlage fehlt, laesst sich nicht aufloesen - und damit auch
       nicht aendern, ohne ihn zu zerstoeren. ensureOverride() wuerde ihn hier entfalten und mit
       einer leeren Liste ueberschreiben. Lieber nicht aendern als die Pflege verlieren. */
    if(overrides.fields[key]&&overrides.fields[key].__delta&&entpacke(key,overrides.fields[key])===overrides.fields[key]){
      /* v168: zwei verschiedene Lagen, zwei verschiedene Saetze. „Seite neu laden" hilft nur bei
         der ersten; bei der zweiten ist die Vorgabe da, sie fuehrt nur die gestrichenen Werte nicht
         mehr - da hilft ausschliesslich Zuruecksetzen. */
      toast(ohneBasisGrund168[key]==='leer'
        ? 'Nicht geändert: Der büroweit gepflegte Stand dieses Feldes streicht Werte, die die heutige Softwarevorgabe nicht mehr führt - aufgelöst bliebe die Liste leer, und das hat niemand so gesagt. Es wurde nichts geändert, die Pflege bleibt gespeichert. Über „Zurücksetzen" lässt sich das Feld neu aufsetzen.'
        : 'Nicht geändert: Die Softwarevorgabe für dieses Feld ist gerade nicht verfügbar; der büroweit gepflegte Stand lässt sich deshalb nicht auflösen. Es wurde nichts geändert - bitte die Seite neu laden und erneut versuchen.');
      return;
    }
    const f=ensureOverride(key);fn(f);resequence(f.groups);f.groups.forEach(g=>resequence(g.items));f.sortMode=f.sortMode||'custom';etwasGeaendert();rerender();   // v165
  }
  function flatGroup(f,gi){return (f.groups||[]).sort((a,b)=>(a.order||0)-(b.order||0))[gi]}
  function select(k){selectedKey=k;itemQuery='';rerender()}   // v165: die Wertsuche gilt je Feld
  function setQuery(v){query=v;rerender()}
  function setCategory(v){category=v;rerender()}
  function addGroup(k){mutate(k,f=>f.groups.push({id:nid(),label:'Neue Überkategorie',order:f.groups.length*10,items:[]}))}
  function removeGroup(k,gi){mutate(k,f=>{const g=flatGroup(f,gi);f.groups=f.groups.filter(x=>x!==g)})}
  function renameGroup(k,gi,v){mutate(k,f=>{flatGroup(f,gi).label=v})}
  function moveGroup(k,gi,d){mutate(k,f=>{f.groups.sort((a,b)=>(a.order||0)-(b.order||0));const ni=Math.max(0,Math.min(f.groups.length-1,gi+d));const x=f.groups.splice(gi,1)[0];f.groups.splice(ni,0,x)})}
  /* v166 - ZWEITE URSACHE DER 6,24 MB (gemessen pw/k2_knopfweg). packe() kann einen Wert, der in
     derselben Ueberkategorie ZWEIMAL steht, nicht wertbasiert zusammensetzen und gibt auf; das
     Sicherheitsnetz speichert dann den VOLLEN Datensatz - bei PLZ 2.336.444 Bytes fuer EIN Feld.
     Der feste Text „Neuer Vorschlag" machte das zum Zwei-Klick-Weg: zweimal „Eintrag +" auf
     demselben Feld genuegte, ohne dass der Nutzer etwas Falsches getan haette. Derselbe Sprung
     entsteht, wenn ein Eintrag auf einen schon vorhandenen Wert umbenannt wird.
     Ein doppelter Wert ist ausserdem fuer sich falsch: er stuende in der Auswahlliste zweimal.
     Jede Softwarevorgabe wird von groupsFrom() ueber uniq() ohnehin entdoppelt - nur der
     Buero-Override kannte diese Regel bisher nicht.
     DESHALB wird die Dublette dort verhindert, wo sie entsteht, statt sie im Speicherformat
     abzubilden. Die Alternative - packe() doppelte Werte tragen zu lassen - haette Vielfachheiten
     UND die Zuordnung der Eigenschaften (Favorit/ausgeblendet) je Kopie mitfuehren muessen; beides
     ist wertbasiert nicht eindeutig, das Format waere gewachsen und der Datensatz schwerer
     nachvollziehbar - fuer einen Zustand, den es in einer Vorschlagsliste gar nicht geben soll.
     Bestandsdatensaetze mit vorhandenen Dubletten bleiben lesbar; sie werden weiterhin voll
     gespeichert (Sicherheitsnetz), es geht nichts verloren. */
  function freierName166(items){
    const da=new Set((items||[]).map(function(i){return String((i&&i.value)==null?'':i.value).trim().toLowerCase()}));
    if(!da.has('neuer vorschlag'))return 'Neuer Vorschlag';
    for(let n=2;n<100000;n++){if(!da.has('neuer vorschlag '+n))return 'Neuer Vorschlag '+n;}
    return 'Neuer Vorschlag '+Date.now();
  }
  function schonDrin166(k,gi,ii,v){
    const t=String(v==null?'':v).trim().toLowerCase();
    if(!t)return false;
    const f=field(k);if(!f)return false;
    /* NICHT flatGroup(): das sortiert die Gruppen der Softwarevorgabe an Ort und Stelle. */
    const gs=((f.groups)||[]).slice().sort(function(a,b){return (a.order||0)-(b.order||0)});
    const g=gs[gi];if(!g)return false;
    return (g.items||[]).some(function(it,n){return n!==ii&&String((it&&it.value)==null?'':it.value).trim().toLowerCase()===t});
  }
  function addItem(k,gi){mutate(k,f=>{const g=flatGroup(f,gi);g.items.push({value:freierName166(g.items),source:'office',favorite:false,hidden:false,order:g.items.length*10})})}
  function removeItem(k,gi,ii){mutate(k,f=>{flatGroup(f,gi).items.splice(ii,1)})}
  function setItem(k,gi,ii,v){
    if(schonDrin166(k,gi,ii,v)){toast('\u201e'+v+'\u201c steht in dieser \u00dcberkategorie bereits. Ein Wert kann in einer Vorschlagsliste nur einmal vorkommen \u2013 die \u00c4nderung wurde nicht \u00fcbernommen.');rerender();return;}
    mutate(k,f=>{flatGroup(f,gi).items[ii].value=v});
  }
  function itemFlag(k,gi,ii,flag,v){mutate(k,f=>{flatGroup(f,gi).items[ii][flag]=!!v})}
  function moveItem(k,gi,ii,d){mutate(k,f=>{const items=flatGroup(f,gi).items;const ni=Math.max(0,Math.min(items.length-1,ii+d));const x=items.splice(ii,1)[0];items.splice(ni,0,x)})}
  function setSortMode(k,v){mutate(k,f=>{f.sortMode=(v==='alpha'||v==='custom')?v:'default'})}
  function alpha(k){setSortMode(k,'alpha')}
  function custom(k){setSortMode(k,'custom')}
  function reset(k){
    if(!loaded){toast('Nicht zurückgesetzt: Der büroweite Stand ist nicht geladen.');return;}   // v164
    if(confirm('Dieses Feld auf die Standardvorgabe zurücksetzen?')){delete overrides.fields[k];etwasGeaendert();rerender();}   // v165
  }
  function dragGroup(ev,k,gi){drag={type:'group',key:k,gi};try{ev.dataTransfer.effectAllowed='move';ev.dataTransfer.setData('text/plain','sreg-group:'+k+':'+gi)}catch(_e){}}
  function allowGroupDrop(ev,el){if(!drag||drag.type!=='group')return;ev.preventDefault();try{ev.dataTransfer.dropEffect='move'}catch(_e){}if(el)el.classList.add('drag-over')}
  function dropGroup(k,gi){if(!drag||drag.type!=='group'||drag.key!==k)return;mutate(k,f=>{f.groups.sort((a,b)=>(a.order||0)-(b.order||0));const x=f.groups.splice(drag.gi,1)[0];f.groups.splice(gi,0,x)});drag=null}
  function dragItem(k,gi,ii){drag={type:'item',key:k,gi,ii}}
  /* v167 - DIE DRITTE URSACHE DER 2,23 MB (gemessen pq/q1_knopfweg D1/D2 und pq/q2_ziehen).
     addItem (freierName166) und setItem (schonDrin166) sperren die Dublette seit v166 - dropItem
     nicht. Das Ziehen einer Zeile aus einer Ueberkategorie in eine andere, in der derselbe Wert
     schon steht, erzeugte ihn ein zweites Mal. Folge, beides gemessen: packe() kann zwei gleiche
     Werte wertbasiert nicht zusammensetzen und gibt auf, das Sicherheitsnetz speichert den VOLLEN
     Datensatz (2.336.424 B), UND der Wert steht danach zweimal in der Auswahlliste - auch nach dem
     Neuladen. Bei vier Katalogfeldern gibt es die zweite Ueberkategorie ab Werk (luExpenseCats,
     luIncomeCats, vaDebtCats, vaAssetCats); dort genuegt EINE Geste, ohne vorher etwas anzulegen.
     Gesperrt wird nur der Wechsel der Ueberkategorie. INNERHALB derselben Ueberkategorie ist das
     Ziehen eine reine Umsortierung und bleibt frei - dort kann keine Dublette entstehen. */
  function dropItem(k,gi,ii){
    if(!drag||drag.type!=='item'||drag.key!==k)return;
    const d=drag;drag=null;
    if(d.gi!==gi){
      /* NICHT flatGroup(): das sortiert die Gruppen der Softwarevorgabe an Ort und Stelle. */
      const f=field(k),gs=((f&&f.groups)||[]).slice().sort(function(a,b){return (a.order||0)-(b.order||0)});
      const von=gs[d.gi],ziel=gs[gi];
      const it=von&&(von.items||[])[d.ii];
      const wert=String((it&&it.value)==null?'':it.value),t=wert.trim().toLowerCase();
      if(t&&ziel&&(ziel.items||[]).some(function(x){return String((x&&x.value)==null?'':x.value).trim().toLowerCase()===t})){
        toast('\u201e'+wert+'\u201c steht in der \u00dcberkategorie \u201e'+(ziel.label||'ohne Namen')+'\u201c bereits. Ein Wert kann in einer Vorschlagsliste nur einmal vorkommen \u2013 der Eintrag wurde nicht verschoben.');
        rerender();return;
      }
    }
    mutate(k,f=>{const from=flatGroup(f,d.gi).items,to=flatGroup(f,gi).items,x=from.splice(d.ii,1)[0];to.splice(ii,0,x)});
  }
  function toggleGroup(k,gid){const ck=k+'::'+gid;collapsed[ck]=!collapsed[ck];rerender()}
  function collapseAll(k){const f=field(k);(f&&f.groups||[]).forEach((g,i)=>{collapsed[k+'::'+(g.id||String(i))]=true});rerender()}
  function expandAll(k){Object.keys(collapsed).filter(x=>x.indexOf(k+'::')===0).forEach(x=>delete collapsed[x]);rerender()}
  /* v162 - SELBSTPRÜFUNG gegen die Wiederkehr. Sie beantwortet genau die Frage, an der die Software
     wiederholt gescheitert ist: „Sucht ein Feld einen Schlüssel, den der Katalog nicht kennt?" Quelle
     sind die deklarierten Schlüssel der Stammdaten-Zuordnungstabelle plus alle data-combo-Felder, die
     gerade im Dokument stehen. Ausgabe: Entwicklerkonsole (nur bei Befund, nur bei Änderung) und eine
     Zeile im Admin-Tab. Bewusst KEINE Meldung, die den Nutzer im Arbeitsalltag stört. */
  /* v163: DEKLARIERTE Gesamtliste. Quellen, alle statisch und unabhängig davon, was gerade auf dem
     Bildschirm steht:
       - LABELS: jeder dort benannte Schlüssel ist ein Versprechen der Software, dieses Feld zu
         bedienen (genau hier standen die 11 ba_* und hiFach, die trotzdem nie entstanden)
       - SD_LABELS: die Stammdaten-Felder, als sd_<name>
       - window.__stammdatenComboKeys: die Zuordnungstabelle des Stammdaten-Bausteins
       - window.__comboKeyDemand: Feldtabellen, die Module selbst anmelden (z. B. BA_COMBO des
         Büro-Adressbuchs). Das ist der Weg für jedes künftige Modul - eintragen, fertig.
     Das aktuelle DOM kommt weiterhin dazu, kann aber nur ERGÄNZEN, nie ersetzen.
     Laufzeitschlüssel (Kalenderkonten) sind ausgenommen - sie gehören bewusst nicht in den
     Pflegekatalog, ihr Fehlen dort ist kein Befund. */
  function selfCheckKeys(){
    const s=new Set();
    try{Object.keys(LABELS).forEach(k=>s.add(k));}catch(_e){}
    try{Object.keys(SD_LABELS).forEach(k=>s.add('sd_'+k));}catch(_e){}
    try{(window.__stammdatenComboKeys||[]).forEach(k=>k&&s.add(k));}catch(_e){}
    try{const d=window.__comboKeyDemand||{};Object.keys(d).forEach(m=>(d[m]||[]).forEach(k=>{if(k)s.add(k)}));}catch(_e){}
    try{document.querySelectorAll('input[data-combo],textarea[data-combo]').forEach(el=>{const k=el.getAttribute('data-combo');if(k)s.add(k);});}catch(_e){}   /* v179: mehrzeilige Felder zaehlen mit */
    [...s].forEach(k=>{if(RUNTIME_KEYS.test(k))s.delete(k)});
    return s;
  }
  function selfCheck(){
    collectDefaults();
    const data=window.__finComboData||{};
    const gefuellt=k=>Array.isArray(data[k])&&data[k].some(g=>g&&Array.isArray(g[1])&&g[1].length);
    const bekannt=k=>!!(defaults.fields[k]||(overrides.fields||{})[k]);
    const gefragt=selfCheckKeys();
    const unbekannt=[...gefragt].filter(k=>!bekannt(k)).sort();
    const leer=[...gefragt].filter(k=>bekannt(k)&&!gefuellt(k)).sort();
    const sig=JSON.stringify([unbekannt,leer,loaded]);   // v164: Ladezustand gehoert dazu
    if(sig!==lastCheck){
      lastCheck=sig;
      /* v164: der wichtigste Befund zuerst - ist der bueroweite Stand ueberhaupt geladen? Steht er
         nicht, sind ALLE Felder auf Softwarevorgabe, und keine Katalogpruefung der Welt zeigt das an. */
      if(!loaded)console.warn('[Vorschlagslisten] Büroweiter Stand NICHT geladen'+(ladeFehler?' ('+ladeFehler+')':'')+' - alle Felder zeigen die Softwarevorgabe, Bearbeiten ist gesperrt.');
      if(unbekannt.length)console.warn('[Vorschlagslisten] '+unbekannt.length+' Feld-Schlüssel sind dem Katalog UNBEKANNT (im Admin-Panel nicht pflegbar): '+unbekannt.join(', '));
      if(leer.length)console.info('[Vorschlagslisten] '+leer.length+' Katalogfelder ohne Einträge (Combobox bleibt stumm): '+leer.join(', '));
    }
    return {unbekannt,leer,gefragt:gefragt.size,geladen:loaded,ladeFehler:ladeFehler||''};   // v164
  }
  window.__suggestionRegistry={load,save,apply,adopt,renderAdmin,register,select,setQuery,setItemQuery,setCategory,addGroup,removeGroup,renameGroup,moveGroup,addItem,removeItem,setItem,itemFlag,moveItem,setSortMode,alpha,custom,reset,dragGroup,allowGroupDrop,dropGroup,dragItem,dropItem,toggleGroup,collapseAll,expandAll,mayOverwrite,selfCheck,selfCheckKeys};
  /* v162: Standardvorgaben sofort bereitstellen (damit die Comboboxen auch vor dem Login tragen), den
     büroweiten Stand aber erst holen, wenn der Modus feststeht - siehe load(). Der Replay-Baustein
     ganz oben in der Datei stellt appLoginReady auch spät registrierten Listenern zu. Der Nachzügler
     nach 5 s ist die Rückfallebene für Betriebsarten ohne Login (z. B. Außendienst-Schnappschuss). */
  setTimeout(function(){apply();},0);
  window.addEventListener('appLoginReady',function(){load().then(function(){setTimeout(selfCheck,1500);});});
  setTimeout(function(){if(!loaded)load();},5000);
  const oldBuild=window.__buildStammdatenSuggestions;
  if(typeof oldBuild==='function')window.__buildStammdatenSuggestions=async function(){const r=await oldBuild.apply(this,arguments);apply();return r};
  const oldDoku=window.dokuBuildSuggestions;
  if(typeof oldDoku==='function')window.dokuBuildSuggestions=async function(){const r=await oldDoku.apply(this,arguments);apply();return r};
})();
