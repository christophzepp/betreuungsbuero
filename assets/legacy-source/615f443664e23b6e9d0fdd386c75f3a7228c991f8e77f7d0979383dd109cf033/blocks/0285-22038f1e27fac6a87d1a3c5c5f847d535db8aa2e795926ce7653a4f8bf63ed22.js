
/* Dateinamen-Vorlagen fuer ALLE Exporte (Nutzerwunsch): jeder bekannte Export-Dateiname laesst sich
   als "Editorform" (Bausteine wie JJMMTT NACHNAME VORNAME ...) anpassen - eigene Wahl (bueroLocal
   .fileNameTemplates) > Buero-Vorgabe (office_json ui_prefs.fileNameTemplates) > Standard. Greift am
   bestehenden zentralen a[download]-Interceptor: der von der jeweiligen Export-Stelle GEBAUTE
   Standardname wird per Katalog-Regex erkannt und nach der Vorlage neu zusammengesetzt (Passthrough,
   solange die Vorlage dem Standard entspricht - null Risiko fuer unveraenderte Nutzer). */
(function(){
  'use strict';
  function z2(v){return String(v).padStart(2,'0');}
  function dateVars(d,hm){
    d=d||new Date();
    var jj=String(d.getFullYear()).slice(2),mm=z2(d.getMonth()+1),tt=z2(d.getDate());
    var uhr=hm||(z2(d.getHours())+z2(d.getMinutes()));
    return {'JJMMTT':jj+mm+tt,'UHRZEIT':uhr,'JJMMTT-UHRZEIT':jj+mm+tt+' '+uhr,'JJJJ-MM-TT':d.getFullYear()+'-'+mm+'-'+tt,'JJJJMMTT':String(d.getFullYear())+mm+tt,'JAHR':String(d.getFullYear())};
  }
  function fromYYMMDD(s){var m=/^(\d{2})(\d{2})(\d{2})$/.exec(s||'');return m?new Date(2000+ +m[1],+m[2]-1,+m[3],12):null;}
  function fromISO(s){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');return m?new Date(+m[1],+m[2]-1,+m[3],12):null;}
  function personVars(demo){
    var p=null,care=null;
    try{var cd=(typeof window.__caseNameData==='function')?window.__caseNameData():null;if(cd){p={firstName:cd.firstName,lastName:cd.lastName};care={fileNumber:cd.fileNumber};}}catch(_e){}
    if(!p){try{p=(window.state&&window.state.caseData&&window.state.caseData.person)||null;care=(window.state&&window.state.caseData&&window.state.caseData.care)||null;}catch(_e){}}
    var vor=(p&&p.firstName)||'',nach=(p&&p.lastName)||'',az=(care&&care.fileNumber)||'';
    if(demo){vor=vor||'Erika';nach=nach||'Mustermann';az=az||'XVII 123/26';}
    var buero='';
    try{
      var op=(window.officeProfile)||(window.bueroLocal&&window.bueroLocal.officeProfile)||null;
      buero=(op&&(op.companyName||op.company||op.name))||((typeof OFFICE!=='undefined'&&OFFICE&&OFFICE.name)||'');
    }catch(_e){}
    if(demo)buero=buero||'Betreuungsbüro';
    return {'VORNAME':vor,'NACHNAME':nach,'NAME':[vor,nach].filter(Boolean).join(' '),'PERSON':[nach,vor].filter(Boolean).join(' '),'AZ':az,'BUERO':buero};
  }
  /* --- Mitarbeitende + rechtliche Betreuung (MITARBEITER / MITARBEITERKENNUNG / MITARBEITERMx / BETREUER) ---
     Der Interceptor laeuft SYNCHRON im a[download]-Klick, kann also nicht auf gatherPersons()
     warten. Quelle ist daher der Cache window.__qmPersons (fuellt der Qualifikationsmanager bzw.
     __qmRefreshPersons). Ist er kalt, wird er im Hintergrund geholt und greift ab dem naechsten
     Aufruf; BETREUER faellt derweil auf den lesbar gemachten Personen-Key zurueck. */
  function staffList(){try{return window.__qmPersons||[];}catch(_e){return [];}}
  function staffWarm(){
    try{
      if(staffList().length||staffWarm._busy)return;
      if(typeof window.__qmRefreshPersons!=='function')return;
      staffWarm._busy=true;
      Promise.resolve(window.__qmRefreshPersons()).catch(function(){}).then(function(){staffWarm._busy=false;});
    }catch(_e){staffWarm._busy=false;}
  }
  function kennungNr(v){var d=String(v==null?'':v).replace(/\D+/g,'');return d?String(parseInt(d,10)):'';}
  function staffByKennung(nr){
    var want=kennungNr(nr); if(!want)return null;
    var l=staffList();
    for(var i=0;i<l.length;i++){if(kennungNr(l[i].maKennung)===want)return l[i];}
    return null;
  }
  function staffByKey(key){
    var k=String(key||'').trim().toLowerCase(); if(!k)return null;
    var l=staffList();
    for(var i=0;i<l.length;i++){if(String(l[i].key||'').toLowerCase()===k)return l[i];}
    return null;
  }
  function titelFall(s){return String(s||'').split(/\s+/).filter(Boolean).map(function(w){return w.charAt(0).toUpperCase()+w.slice(1);}).join(' ');}
  function staffMxName(nr,demo){
    var p=staffByKennung(nr);
    if(p&&p.name)return p.name;
    /* Kein „/" im Platzhalter - der Dateinamen-Filter ersetzt es durch ein Leerzeichen. */
    return demo?('MA '+String(parseInt(nr,10))):'';
  }
  function staffVars(demo){
    staffWarm();
    var v={'MITARBEITER':'','MITARBEITERKENNUNG':'','BETREUER':''};
    try{var h=window.__qmExportPerson; if(h){v['MITARBEITER']=h.name||'';v['MITARBEITERKENNUNG']=h.maKennung||'';}}catch(_e){}
    try{
      var bk='';try{bk=(window.state&&window.state.caseData&&window.state.caseData.rechtlicherBetreuer)||'';}catch(_e2){}
      if(bk){var bp=staffByKey(bk);
        /* Personen-ID unaufloesbar (kalter Cache)? Dann bleibt der Baustein LEER - eine
           grossgeschriebene UUID im Dateinamen ist schlimmer als kein Baustein. Altwerte
           (Namensschluessel) werden weiter lesbar gemacht. (Audit 30.08.2026) */
        var istId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(bk));
        v['BETREUER']=(bp&&bp.name)||(istId?'':titelFall(bk));}
    }catch(_e){}
    if(demo){
      v['MITARBEITER']=v['MITARBEITER']||'Erika Mustermann';
      v['MITARBEITERKENNUNG']=v['MITARBEITERKENNUNG']||'MA 1';
      v['BETREUER']=v['BETREUER']||'Anna Beispiel';
    }
    return v;
  }
  /* Katalog: re erkennt den HEUTIGEN Standardnamen; std = Editorform; cap(m) liefert die aus dem
     Namen uebernommenen Teile (Datum/REST/...); demo = Beispielwerte fuer die graue Vorschau. */
  var DEFS=[
    /* --- Stammdaten & Übersichten --- */
    {id:'stammdatenXlsx',grp:'Stammdaten & Übersichten',label:'Stammdatenblatt (Excel)',std:'JJMMTT-UHRZEIT PERSON Stammdaten',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Stammdaten\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'adressverzeichnisXlsx',grp:'Stammdaten & Übersichten',label:'Adressverzeichnis (Excel)',std:'JJMMTT-UHRZEIT PERSON Adressverzeichnis',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Adressverzeichnis\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'betreuungsuebersichtPdf',grp:'Stammdaten & Übersichten',label:'Betreuungsübersicht (PDF)',std:'JJMMTT-UHRZEIT BUERO Betreuungsuebersicht',ext:'.pdf',re:/^(\d{6}) (\d{4}) Betreuungsübersicht(?! Archiv)(.*)\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'betreuungsuebersichtXlsx',grp:'Stammdaten & Übersichten',label:'Betreuungsübersicht (Excel)',std:'JJMMTT-UHRZEIT BUERO Betreuungsuebersicht',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Betreuungsübersicht(?! Archiv)(.*)\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'betreuungsuebersichtArchivPdf',grp:'Stammdaten & Übersichten',label:'Betreuungsübersicht Archiv (PDF)',std:'JJMMTT-UHRZEIT BUERO Betreuungsuebersicht Archiv',ext:'.pdf',re:/^(\d{6}) (\d{4}) Betreuungsübersicht Archiv(.*)\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'betreuungsuebersichtArchivXlsx',grp:'Stammdaten & Übersichten',label:'Betreuungsübersicht Archiv (Excel)',std:'JJMMTT-UHRZEIT BUERO Betreuungsuebersicht Archiv',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Betreuungsübersicht Archiv(.*)\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    /* --- Dokumente & Berichte --- */
    {id:'reportPdf',grp:'Dokumente & Berichte',label:'Dokument aus dem Editor (PDF – Berichte, Anträge …)',std:'JJMMTT-UHRZEIT PERSON DOKUMENT',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+)\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['DOKUMENT']=stripPerson(m[3]);return v;},demo:{'REST':'Amtsgericht Jahresbericht'}},
    {id:'reportZip',grp:'Dokumente & Berichte',label:'Dokument-Paket aus dem Editor (ZIP)',std:'JJMMTT-UHRZEIT PERSON DOKUMENT',ext:'.zip',re:/^(\d{6}) (\d{4}) (.+)\.zip$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['DOKUMENT']=stripPerson(m[3]);return v;},demo:{'REST':'Amtsgericht Jahresbericht'}},
    {id:'dokuPhoto',grp:'Dokumente & Berichte',label:'Anhang Falldokumentation',std:'JJMMTT-UHRZEIT NAME ORT',ext:'.jpg',re:/a^/,cap:function(m){return dateVars();},demo:{'ORT':'Amtsgericht'}},
    {id:'dokuEntryPdf',grp:'Dokumente & Berichte',label:'Dokumentationseintrag (PDF)',std:'JJMMTT-UHRZEIT NAME Dokumentationseintrag',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'dokuPhotosZip',grp:'Dokumente & Berichte',label:'Anlagen Dokumentationseintrag (ZIP)',std:'JJMMTT-UHRZEIT NAME Anlagen Dokumentationseintrag',ext:'.zip',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'dokuVisibleOverviewPdf',grp:'Dokumente & Berichte',label:'Falldokumentation Übersicht sichtbare Einträge (PDF)',std:'JJMMTT-UHRZEIT NAME Falldokumentation Uebersicht',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'dokuVisibleDetailsPdf',grp:'Dokumente & Berichte',label:'Falldokumentation Details sichtbare Einträge (PDF)',std:'JJMMTT-UHRZEIT NAME Falldokumentation Details',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'notfallInfoblattPdf',grp:'Dokumente & Berichte',label:'Notfall-Infoblatt (PDF)',std:'JJMMTT-UHRZEIT PERSON Notfall Infoblatt',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Notfall Infoblatt\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'posteingangZip',grp:'Dokumente & Berichte',label:'Posteingang-Dokumente (ZIP)',std:'JJMMTT-UHRZEIT Posteingang',ext:'.zip',re:/^Posteingang_(\d{4}-\d{2}-\d{2})\.zip$/,cap:function(m){return dateVars(fromISO(m[1]));},demo:{}},
    {id:'ordnerstrukturZip',grp:'Dokumente & Berichte',label:'Ordnerstruktur-Paket (ZIP)',std:'JJMMTT-UHRZEIT NAME Ordnerstruktur',ext:'.zip',re:/^(\d{6}) (\d{4}) Ordnerstruktur (.+)\.zip$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['REST']=m[3];return v;},demo:{'REST':'Mustermann Max'}},
    {id:'fallabschlussZip',grp:'Dokumente & Berichte',label:'Fallabschluss-Übergabepaket (ZIP)',std:'JJMMTT-UHRZEIT NAME Fallabschluss',ext:'.zip',re:/^Fallabschluss (.+)\.zip$/,cap:function(m){var v=dateVars();v['NAME']=m[1];return v;},demo:{}},
    /* --- Gesundheit --- */
    {id:'behandlungsverlaufPdf',grp:'Gesundheit',label:'Behandlungsverlauf (PDF)',std:'JJMMTT-UHRZEIT PERSON Behandlungsverlauf',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Behandlungsverlauf\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'gesundheitsunterlagenPdf',grp:'Gesundheit',label:'Gesundheitsunterlagen (PDF)',std:'JJMMTT-UHRZEIT PERSON Gesundheitsunterlagen',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Gesundheitsunterlagen\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    /* --- Fallakte --- */
    {id:'genehmigungenPdf',grp:'Fallakte',label:'Betreuungsgerichtliche Genehmigungen (PDF)',std:'JJMMTT-UHRZEIT NAME Genehmigungen',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Genehmigungen\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['NAME']=String(m[3]||'').trim();return v;},demo:{}},
    {id:'genehmigungenXlsx',grp:'Fallakte',label:'Betreuungsgerichtliche Genehmigungen (Excel)',std:'JJMMTT-UHRZEIT NAME Genehmigungen',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Genehmigungen\.xlsx$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['NAME']=String(m[3]||'').trim();return v;},demo:{}},
    {id:'bedarfeWillePdf',grp:'Fallakte',label:'Bedarfe & Wille (PDF)',std:'JJMMTT-UHRZEIT NAME Bedarfe und Wille',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) (?:Bedarfe und Wille|Ziel- und Entscheidungsplanung)\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['NAME']=String(m[3]||'').trim();return v;},demo:{}},
    /* --- Finanzen --- */
    {id:'rechnungslegungPdf',grp:'Finanzen',label:'Rechnungslegung (PDF)',std:'JJMMTT-UHRZEIT NAME Rechnungslegung',ext:'.pdf',re:/^(\d{6}) (\S+) Rechnungslegung\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'kassenbuchXlsx',grp:'Finanzen',label:'Kassenbuch (Excel)',std:'JJMMTT-UHRZEIT NAME Kassenbuch',ext:'.xlsx',re:/^(\d{6}) (\d{4})(.*) Kassenbuch\.xlsx$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['REST']=String(m[3]||'').trim();return v;},demo:{'REST':'Mustermann Max'}},
    {id:'buchungslistePdf',grp:'Finanzen',label:'Buchungsliste je Konto (PDF)',std:'JJMMTT-UHRZEIT Buchungsliste KONTO',ext:'.pdf',re:/^(\d{6}) (\S+) Buchungsliste Konto (\S+)\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]));v['KONTO']=m[3];return v;},demo:{'KONTO':'1234'}},
    {id:'belegePdf',grp:'Finanzen',label:'Belege je Konto (PDF)',std:'JJMMTT-UHRZEIT NAME Belege KONTO',ext:'.pdf',re:/^(\d{6}) (\S+) Belege Konto (\S+)\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]));v['KONTO']=m[3];return v;},demo:{'KONTO':'1234'}},
    {id:'belegGestempeltPdf',grp:'Finanzen',label:'Gestempelter Beleg (PDF)',std:'JJMMTT-UHRZEIT Beleg Stempel ORIGINAL',ext:'.pdf',re:/^Beleg_gestempelt_(.+)\.pdf$/,cap:function(m){var v=dateVars();v['ORIGINAL']=m[1];return v;},demo:{'ORIGINAL':'congstar_0000000000_2026_01_Monatsrechnung_0000000000'}},
    {id:'finBuchungslistePdf',grp:'Finanzen',label:'Buchungsliste Büro-Finanzen (PDF)',std:'JJMMTT-UHRZEIT BUERO Buchungsliste',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Buchungsliste\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'finBuchungslisteXlsx',grp:'Finanzen',label:'Buchungsliste Büro-Finanzen (Excel)',std:'JJMMTT-UHRZEIT BUERO Buchungsliste',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Buchungsliste\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'belegesammlungPdf',grp:'Finanzen',label:'Belegesammlung gestempelt (PDF)',std:'JJMMTT-UHRZEIT BUERO Belegesammlung Gestempelt',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Belegesammlung Gestempelt\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'belegesammlungXlsx',grp:'Finanzen',label:'Belegesammlung gestempelt (Excel)',std:'JJMMTT-UHRZEIT BUERO Belegesammlung Gestempelt',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Belegesammlung Gestempelt\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'controllingPdf',grp:'Finanzen',label:'Controlling Büro-Auslastung (PDF)',std:'JJMMTT-UHRZEIT BUERO Controlling',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Controlling\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'controllingXlsx',grp:'Finanzen',label:'Controlling Büro-Auslastung (Excel)',std:'JJMMTT-UHRZEIT BUERO Controlling',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Controlling\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'finanzenXlsx',grp:'Finanzen',label:'Finanzen-Gesamtexport (Excel)',std:'JJMMTT-UHRZEIT Finanzen BUERO',ext:'.xlsx',re:/^Finanzen_(\d{4}-\d{2}-\d{2})\.xlsx$/,cap:function(m){return dateVars(fromISO(m[1]));},demo:{}},
    {id:'ausgangsrechnungenPdf',grp:'Finanzen',label:'Ausgangsrechnungen (PDF)',std:'JJMMTT-UHRZEIT BUERO Ausgangsrechnungen',ext:'.pdf',re:/^(\d{6}) (\d{4}) Ausgangsrechnungen\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'ausgangsrechnungenXlsx',grp:'Finanzen',label:'Ausgangsrechnungen (Excel)',std:'JJMMTT-UHRZEIT BUERO Ausgangsrechnungen',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Ausgangsrechnungen\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'fahrtkostenFahrerPdf',grp:'Finanzen',label:'Fahrtkostennachweis (Fahrer) (PDF)',std:'JJMMTT-UHRZEIT FAHRER JAHR',ext:'.pdf',re:/^Fahrtkostennachweis_Fahrer_(.+)_(\d{4})\.pdf$/,cap:function(m){var v=dateVars();v['FAHRER']=String(m[1]).replace(/_/g,' ');v['JAHR']=m[2];return v;},demo:{'FAHRER':'Max Mustermann','JAHR':'2026'}},
    {id:'fahrtkostenFahrerXlsx',grp:'Finanzen',label:'Fahrtkostennachweis (Fahrer) (Excel)',std:'JJMMTT-UHRZEIT FAHRER JAHR',ext:'.xlsx',re:/^Fahrtkostennachweis_Fahrer_(.+)_(\d{4})\.xlsx$/,cap:function(m){var v=dateVars();v['FAHRER']=String(m[1]).replace(/_/g,' ');v['JAHR']=m[2];return v;},demo:{'FAHRER':'Max Mustermann','JAHR':'2026'}},
    {id:'fahrtkostenPdf',grp:'Finanzen',label:'Fahrtkostennachweis (Fahrzeug) (PDF)',std:'JJMMTT-UHRZEIT KENNZEICHEN JAHR',ext:'.pdf',re:/^Fahrtkostennachweis_(.+)_(\d{4})\.pdf$/,cap:function(m){var v=dateVars();v['KENNZEICHEN']=m[1];v['JAHR']=m[2];return v;},demo:{'KENNZEICHEN':'MZ-AB123'}},
    {id:'fahrtkostenXlsx',grp:'Finanzen',label:'Fahrtkostennachweis (Fahrzeug) (Excel)',std:'JJMMTT-UHRZEIT KENNZEICHEN JAHR',ext:'.xlsx',re:/^Fahrtkostennachweis_(.+)_(\d{4})\.xlsx$/,cap:function(m){var v=dateVars();v['KENNZEICHEN']=m[1];v['JAHR']=m[2];return v;},demo:{'KENNZEICHEN':'MZ-AB123'}},
    {id:'sepaXml',grp:'Finanzen',label:'SEPA-Überweisung (XML)',std:'JJMMTT-UHRZEIT NAME SEPA-Ueberweisung EMPFAENGER',ext:'.xml',re:/^SEPA-Ueberweisung_(.+)\.xml$/,cap:function(m){var v=dateVars();v['EMPFAENGER']=m[1];return v;},demo:{'EMPFAENGER':'Justizkasse Maint'}},
    /* --- Banking --- */
    {id:'bankingUmsaetzePdf',grp:'Banking',label:'Sichtbare Umsatzübersicht (PDF)',std:'JJMMTT-UHRZEIT NAME KONTO Umsatzübersicht',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    {id:'bankingUmsaetzeCsv',grp:'Banking',label:'Sichtbare Umsatzübersicht (CSV)',std:'JJMMTT-UHRZEIT NAME KONTO Umsatzübersicht',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    {id:'bankingUeberweisungenPdf',grp:'Banking',label:'Sichtbare Überweisungen (PDF)',std:'JJMMTT-UHRZEIT NAME KONTO Überweisungen',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    {id:'bankingUeberweisungenCsv',grp:'Banking',label:'Sichtbare Überweisungen (CSV)',std:'JJMMTT-UHRZEIT NAME KONTO Überweisungen',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    {id:'bankingIntervallePdf',grp:'Banking',label:'Sichtbare Intervall-Überweisungen (PDF)',std:'JJMMTT-UHRZEIT NAME KONTO Intervall-Überweisungen',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    {id:'bankingIntervalleCsv',grp:'Banking',label:'Sichtbare Intervall-Überweisungen (CSV)',std:'JJMMTT-UHRZEIT NAME KONTO Intervall-Überweisungen',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Girokonto'}},
    /* --- Büro-Banking --- */
    {id:'officeBankingUmsaetzePdf',grp:'Büro-Banking',label:'Sichtbare Umsatzübersicht (PDF)',std:'JJMMTT-UHRZEIT BUERO KONTO Umsatzübersicht',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    {id:'officeBankingUmsaetzeCsv',grp:'Büro-Banking',label:'Sichtbare Umsatzübersicht (CSV)',std:'JJMMTT-UHRZEIT BUERO KONTO Umsatzübersicht',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    {id:'officeBankingUeberweisungenPdf',grp:'Büro-Banking',label:'Sichtbare Überweisungen (PDF)',std:'JJMMTT-UHRZEIT BUERO KONTO Überweisungen',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    {id:'officeBankingUeberweisungenCsv',grp:'Büro-Banking',label:'Sichtbare Überweisungen (CSV)',std:'JJMMTT-UHRZEIT BUERO KONTO Überweisungen',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    {id:'officeBankingIntervallePdf',grp:'Büro-Banking',label:'Sichtbare Intervall-Überweisungen (PDF)',std:'JJMMTT-UHRZEIT BUERO KONTO Intervall-Überweisungen',ext:'.pdf',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    {id:'officeBankingIntervalleCsv',grp:'Büro-Banking',label:'Sichtbare Intervall-Überweisungen (CSV)',std:'JJMMTT-UHRZEIT BUERO KONTO Intervall-Überweisungen',ext:'.csv',re:/a^/,cap:function(){return dateVars();},demo:{'KONTO':'Geschäftskonto'}},
    /* --- Kalender & Aufgaben --- */
    {id:'kalenderIcs',grp:'Kalender & Aufgaben',label:'Kalender gesamt (ICS)',std:'JJMMTT-UHRZEIT BUERO Kalender',ext:'.ics',re:/^(\d{6}) (\d{4}) Kalender\.ics$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'aufgabenIcs',grp:'Kalender & Aufgaben',label:'Aufgaben gesamt (ICS)',std:'JJMMTT-UHRZEIT BUERO Aufgaben',ext:'.ics',re:/^(\d{6}) (\d{4}) Aufgaben\.ics$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'terminIcs',grp:'Kalender & Aufgaben',label:'Einzelner Termin (ICS)',std:'JJMMTT-UHRZEIT NAME TITEL',ext:'.ics',re:/^Termin_(\d{6})_(.+)\.ics$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]));v['TITEL']=m[2];return v;},demo:{'TITEL':'Anhörung'}},
    {id:'aufgabeIcs',grp:'Kalender & Aufgaben',label:'Einzelne Aufgabe (ICS)',std:'JJMMTT-UHRZEIT NAME TITEL',ext:'.ics',re:/^Aufgabe_(\d{6})_(.+)\.ics$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]));v['TITEL']=m[2];return v;},demo:{'TITEL':'Bericht schreiben'}},
    {id:'kalenderAufgabenJson',grp:'Kalender & Aufgaben',label:'Kalender & Aufgaben Sicherung (JSON)',std:'JJMMTT-UHRZEIT BUERO Kalender Aufgaben',ext:'.json',re:/^Kalender_Aufgaben_(\d{6})\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    /* --- E-Mail --- */
    {id:'emlMail',grp:'E-Mail',label:'E-Mail-Datei (.eml)',std:'JJMMTT-UHRZEIT ABSENDER TITEL',ext:'.eml',re:/^(.+)\.eml$/,cap:function(m){var v=dateVars();v['TITEL']=m[1];v['DOKUMENT']='E-Mail';return v;},demo:{ABSENDER:'Amtsgericht Simmern',TITEL:'Kostenbescheid Az XVII 123-26'}},
    {id:'mailAusdruckPdf',grp:'E-Mail',label:'E-Mail-Ausdruck (PDF)',std:'JJMMTT-UHRZEIT ABSENDER TITEL',ext:'.pdf',re:/^(.+) E-Mail-Ausdruck\.pdf$/,cap:function(m){var v=dateVars();v['TITEL']=m[1];v['DOKUMENT']='E-Mail-Ausdruck';return v;},demo:{ABSENDER:'Amtsgericht Simmern',TITEL:'Kostenbescheid Az XVII 123-26'}},
    /* --- Kontaktmonitor --- */
    {id:'kmContactsPdf',grp:'Kontaktmonitor',label:'Kontaktübersicht Fall (PDF)',std:'JJMMTT-UHRZEIT NAME Kontaktuebersicht',ext:'.pdf',re:/^(\d{6}) (\d{4}) (.+) Kontaktuebersicht\.pdf$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['NAME']=String(m[3]||'').trim();return v;},demo:{'NAME':'Mustermann Max'}},
    {id:'kmContactsXlsx',grp:'Kontaktmonitor',label:'Kontaktübersicht Fall (Excel)',std:'JJMMTT-UHRZEIT NAME Kontaktuebersicht',ext:'.xlsx',re:/^(\d{6}) (\d{4}) (.+) Kontaktuebersicht\.xlsx$/,cap:function(m){var v=dateVars(fromYYMMDD(m[1]),m[2]);v['NAME']=String(m[3]||'').trim();return v;},demo:{'NAME':'Mustermann Max'}},
    {id:'kmOverviewPdf',grp:'Kontaktmonitor',label:'Gesamtübersicht Kontakte (PDF)',std:'JJMMTT-UHRZEIT Kontaktmonitor Gesamtuebersicht',ext:'.pdf',re:/^(\d{6}) (\d{4}) Kontaktmonitor Gesamtuebersicht\.pdf$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'kmOverviewXlsx',grp:'Kontaktmonitor',label:'Gesamtübersicht Kontakte (Excel)',std:'JJMMTT-UHRZEIT Kontaktmonitor Gesamtuebersicht',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Kontaktmonitor Gesamtuebersicht\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    /* --- Qualifikationsmanagement --- */
    {id:'qualifikationenPdf',grp:'Qualifikationsmanagement',label:'Qualifikationen-Tabelle (PDF)',std:'JJMMTT-UHRZEIT BUERO Qualifikationen',ext:'.pdf',re:/^Qualifikationen\.pdf$/,cap:function(m){return dateVars();},demo:{}},
    {id:'qualifikationenXlsx',grp:'Qualifikationsmanagement',label:'Qualifikationen-Tabelle (Excel)',std:'JJMMTT-UHRZEIT BUERO Qualifikationen',ext:'.xlsx',re:/^Qualifikationen\.xlsx$/,cap:function(m){return dateVars();},demo:{}},
    {id:'qualifikationsprofilPdf',grp:'Qualifikationsmanagement',label:'Qualifikationsprofil je Mitarbeiter/in (PDF)',std:'JJMMTT-UHRZEIT Qualifikationsprofil MITARBEITER',ext:'.pdf',re:/^Qualifikationsprofil_(.+)\.pdf$/,cap:function(m){var v=dateVars();var nm=String(m[1]||'').replace(/_+/g,' ').trim();v['NAME']=nm;v['MITARBEITER']=nm;return v;},demo:{}},
    /* --- Datenschutz --- */
    {id:'datenschutzVerzeichnisPdf',grp:'Datenschutz',label:'Verzeichnis von Verarbeitungstätigkeiten (PDF)',std:'JJMMTT-UHRZEIT BUERO Verzeichnis von Verarbeitungstaetigkeiten',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'datenschutzVerzeichnisXlsx',grp:'Datenschutz',label:'Verzeichnis von Verarbeitungstätigkeiten (Excel)',std:'JJMMTT-UHRZEIT BUERO Verzeichnis von Verarbeitungstaetigkeiten',ext:'.xlsx',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'datenschutzTomPdf',grp:'Datenschutz',label:'Technische und organisatorische Maßnahmen (PDF)',std:'JJMMTT-UHRZEIT BUERO Technische und organisatorische Massnahmen',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    {id:'datenschutzOffenPdf',grp:'Datenschutz',label:'Datenschutz: offene Vorgänge (PDF)',std:'JJMMTT-UHRZEIT BUERO Datenschutz offene Vorgaenge',ext:'.pdf',re:/a^/,cap:function(m){return dateVars();},demo:{}},
    /* --- Adressbuch & Organisation --- */
    {id:'adressbuchVcf',grp:'Adressbuch & Organisation',label:'Adressbuch-Kontakte (vCard)',std:'JJMMTT-UHRZEIT BUERO Adressbuch Auswahl',ext:'.vcf',re:/^Adressbuch_(Auswahl_)?(\d{4}-\d{2}-\d{2})\.vcf$/,cap:function(m){var v=dateVars(fromISO(m[2]));v['REST']=m[1]?'Auswahl':'';return v;},demo:{'REST':'Auswahl'}},
    {id:'bueroAdressbuchXlsx',grp:'Adressbuch & Organisation',label:'Büro-Adressbuch (Excel)',std:'JJMMTT-UHRZEIT BUERO Adressbuch',ext:'.xlsx',re:/^(\d{6}) Büro-Adressbuch\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'bueroAdressbuchJson',grp:'Adressbuch & Organisation',label:'Büro-Adressbuch (JSON)',std:'JJMMTT-UHRZEIT BUERO Adressbuch',ext:'.json',re:/^(\d{6}) Büro-Adressbuch\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'bueroorgXlsx',grp:'Adressbuch & Organisation',label:'Betreuungsorganisation (Excel)',std:'JJMMTT-UHRZEIT BUERO Betreuungsorganisation',ext:'.xlsx',re:/^(\d{6}) Betreuungsorganisation\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'bueroorgOds',grp:'Adressbuch & Organisation',label:'Betreuungsorganisation (ODS)',std:'JJMMTT-UHRZEIT BUERO Betreuungsorganisation',ext:'.ods',re:/^(\d{6}) Betreuungsorganisation\.ods$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'bueroorgCsvZip',grp:'Adressbuch & Organisation',label:'Betreuungsorganisation CSV-Paket (ZIP)',std:'JJMMTT-UHRZEIT BUERO Betreuungsorganisation CSV',ext:'.zip',re:/^(\d{6}) Betreuungsorganisation CSV\.zip$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'bueroorgJson',grp:'Adressbuch & Organisation',label:'Betreuungsorganisation (JSON)',std:'JJMMTT-UHRZEIT BUERO Betreuungsorganisation',ext:'.json',re:/^(\d{6}) Betreuungsorganisation\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    /* --- Vorlagen & Software --- */
    {id:'vorlageStammdatenXlsx',grp:'Vorlagen & Software',label:'Blanko-Vorlage: Stammdaten (Excel)',std:'JJMMTT-UHRZEIT Stammdaten (Vorlage)',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Stammdaten \(Vorlage\)\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'vorlageAdressverzeichnisXlsx',grp:'Vorlagen & Software',label:'Blanko-Vorlage: Adressverzeichnis (Excel)',std:'JJMMTT-UHRZEIT Adressverzeichnis (Vorlage)',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Adressverzeichnis \(Vorlage\)\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'vorlageBueroorganisationXlsx',grp:'Vorlagen & Software',label:'Blanko-Vorlage: Betreuungsorganisation (Excel)',std:'JJMMTT-UHRZEIT Betreuungsorganisation (Vorlage)',ext:'.xlsx',re:/^(\d{6}) (\d{4}) Betreuungsorganisation \(Vorlage\)\.xlsx$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'excelAktualisiert',grp:'Vorlagen & Software',label:'Aktualisierte Quell-Excel',std:'JJMMTT-UHRZEIT NAME BASIS Aktualisiert',ext:'.xlsx',re:/^(.+)_aktualisiert_(.+)\.xlsx$/,cap:function(m){var v=dateVars();v['BASIS']=m[1];v['JJMMTT-UHRZEIT']=m[2];return v;},demo:{'BASIS':'Stammdaten'}},
    {id:'htmlOhneZugang',grp:'Vorlagen & Software',label:'Software-Datei ohne Zugangsdaten (HTML)',std:'JJMMTT-UHRZEIT BUERO Software',ext:'.html',re:/^Betreuungsbuero_Dokumentenassistent_v[0-9_]+_lokal\.html$/,cap:function(m){return dateVars();},demo:{}},
    {id:'htmlZugang',grp:'Vorlagen & Software',label:'Software-Datei mit Zugangsdaten (HTML)',std:'JJMMTT-UHRZEIT BUERO Software mit Zugangsdaten',ext:'.html',re:/^Betreuungsbuero_Dokumentenserver_mit_Zugangsdaten_(\d{6})\.html$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    /* --- Sicherungen --- */
    {id:'komplettsicherungZip',grp:'Sicherungen',label:'Komplettsicherung (ZIP)',std:'JJMMTT-UHRZEIT BUERO Komplettsicherung',ext:'.zip',re:/^(\d{6}) (\d{4}) Komplettsicherung\.zip$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
    {id:'onlineSicherungZip',grp:'Sicherungen',label:'Online-Sicherung (ZIP)',std:'JJMMTT-UHRZEIT PERSON Online-Sicherung',ext:'.zip',re:/^(\d{6}) (\d{4}) (.+) Online-Sicherung\.zip$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
	    {id:'fallSicherungZip',grp:'Sicherungen',label:'Fall-Sicherung (ZIP)',std:'JJMMTT-UHRZEIT PERSON Sicherung',ext:'.zip',re:/^(\d{6}) (\d{4}) (.+) Sicherung\.zip$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
	    {id:'fallSicherungJson',grp:'Sicherungen',label:'Fall-Sicherung (JSON)',std:'JJMMTT-UHRZEIT PERSON Sicherung',ext:'.json',re:/^(\d{6}) (\d{4}) (.+) Sicherung\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]),m[2]);},demo:{}},
	    {id:'aussendienstHtml',grp:'Sicherungen',label:'Außendienstdatei (HTML)',std:'JJMMTT-UHRZEIT Aussendienst',ext:'.html',re:/^(?:Aussendienst_(\d{6})-(\d{4})_\d+Fall(?:e)?|(\d{6}) (\d{4}) Aussendienst)\.html$/,cap:function(m){return dateVars(fromYYMMDD(m[1]||m[3]),m[2]||m[4]);},demo:{}},
	    {id:'aussendienstRueckgabeJson',grp:'Sicherungen',label:'Außendienst Rückgabedatei (JSON)',std:'JJMMTT-UHRZEIT Aussendienst Datenmigration',ext:'.json',re:/^(?:Aussendienst_Rueckgabe_[^_]+_(\d{6})-(\d{4})|(\d{6}) (\d{4}) Aussendienst Datenmigration)\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]||m[3]),m[2]||m[4]);},demo:{}},
	    {id:'betreuungsakteJson',grp:'Sicherungen',label:'Betreuungsakte (JSON)',std:'JJMMTT-UHRZEIT NAME Betreuungsakte',ext:'.json',re:/^(.+)_Betreuungsakte_(\d{4}-\d{2}-\d{2})\.json$/,cap:function(m){var v=dateVars(fromISO(m[2]));v['NAME']=String(m[1]).replace(/_/g,' ');return v;},demo:{}},
    {id:'zugangsdatenJson',grp:'Sicherungen',label:'Zugangsdaten (JSON)',std:'JJMMTT-UHRZEIT BUERO Zugangsdaten',ext:'.json',re:/^Zugangsdaten_(\d{6})\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    {id:'sicherheitJson',grp:'Sicherungen',label:'Sicherheit/Nutzerkonten (JSON)',std:'JJMMTT-UHRZEIT BUERO Sicherheit',ext:'.json',re:/^(\d{6}) Sicherheit\.json$/,cap:function(m){return dateVars(fromYYMMDD(m[1]));},demo:{}},
    /* --- System & Protokolle --- */
    {id:'kiPromptTxt',grp:'System & Protokolle',label:'KI-Prompt (Text)',std:'JJMMTT NAME KI-Prompt KI-MODUL',ext:'.txt',re:/^(?:(\d{6}) KI-Prompt (.+)|KI-Prompt_(.+))\.txt$/,cap:function(m){var v=dateVars(m[1]?fromYYMMDD(m[1]):null);v['KI-MODUL']=(m[2]||String(m[3]||'').replace(/_/g,' '));return v;},demo:{'REST':'Jahresbericht'}},
    /* --- Dokumente (Datei-Explorer) --- */
    {id:'dokAuswahlZip',grp:'Dokumente (Datei-Explorer)',label:'Explorer: Auswahl als ZIP',std:'Dokumente-Auswahl_JJJJ-MM-TT',ext:'.zip',re:/^Dokumente-Auswahl_(\d{4}-\d{2}-\d{2})\.zip$/,cap:function(m){return dateVars(fromISO(m[1]));},demo:{}},
    {id:'dokOrdnerZip',grp:'Dokumente (Datei-Explorer)',label:'Explorer: Ordner/Fallakte als ZIP',std:'Dokumente_REST_JJJJ-MM-TT',ext:'.zip',re:/^Dokumente_(.+)_(\d{4}-\d{2}-\d{2})\.zip$/,cap:function(m){var v=dateVars(fromISO(m[2]));v['REST']=m[1];return v;},demo:{'REST':'Post vom Gericht'}},
    {id:'dokEakte',grp:'Dokumente (Datei-Explorer)',label:'E-Akte (PDF-Sammelmappe)',std:'E-Akte_REST_JJJJ-MM-TT',ext:'.pdf',re:/^E-Akte_(.+)_(\d{4}-\d{2}-\d{2})\.pdf$/,cap:function(m){var v=dateVars(fromISO(m[2]));v['REST']=m[1];return v;},demo:{'REST':'Melanie Musterfrau'}},
    {id:'dokUebergabe',grp:'Dokumente (Datei-Explorer)',label:'Übergabeprotokoll Dokumentenbestand',std:'Uebergabeprotokoll_REST_JJJJ-MM-TT',ext:'.pdf',re:/^Uebergabeprotokoll_(.+)_(\d{4}-\d{2}-\d{2})\.pdf$/,cap:function(m){var v=dateVars(fromISO(m[2]));v['REST']=m[1];return v;},demo:{'REST':'Melanie Musterfrau'}},
    {id:'dokAnnotPdf',grp:'Dokumente (Datei-Explorer)',label:'Leseansicht: PDF mit Anmerkungen',std:'REST (mit Anmerkungen)',ext:'.pdf',re:/^(.+) \(mit Anmerkungen\)\.pdf$/,cap:function(m){var v=dateVars();v['REST']=m[1];return v;},demo:{'REST':'Bescheid Jobcenter'}},
    {id:'auditLogCsv',grp:'System & Protokolle',label:'Audit-Log (CSV)',std:'JJMMTT-UHRZEIT Audit-Log',ext:'.csv',re:/^Audit-Log_(\d{4}-\d{2}-\d{2})\.csv$/,cap:function(m){return dateVars(fromISO(m[1]));},demo:{}},
    {id:'systemdiagnoseTxt',grp:'System & Protokolle',label:'Systemdiagnose (Text)',std:'JJMMTT-UHRZEIT Systemdiagnose',ext:'.txt',re:/^(\d{8}) Systemdiagnose\.txt$/,cap:function(m){var s=m[1];return dateVars(new Date(+s.slice(0,4),+s.slice(4,6)-1,+s.slice(6,8),12));},demo:{}}
  ];
  function stripPerson(rest){
    try{
      var p=personVars(false);var pref=p['PERSON'];
      if(pref&&rest.indexOf(pref+' ')===0)return rest.slice(pref.length+1);
    }catch(_e){}
    return rest;
  }
  var TOKENS=['JJMMTT-UHRZEIT','JJJJ-MM-TT','JJJJMMTT','JJMMTT','UHRZEIT','JAHR','NACHNAME','VORNAME','PERSON','NAME','AZ','BUERO','ORT','EMPFAENGER','DOKUMENT','KONTO','KENNZEICHEN','TITEL','ORIGINAL','BASIS','REST','FAHRER','KONTAKTNAME','ABSENDER','KI-MODUL','MITARBEITER','MITARBEITERKENNUNG','BETREUER'];
  function render(tpl,vars,demo){
    var words=String(tpl||'').trim().split(/\s+/);
    var tokenList=TOKENS.slice().sort(function(a,b){return b.length-a.length;});
    var out=words.map(function(w){
      if(TOKENS.indexOf(w)>=0)return String(vars[w]||'');
      /* MITARBEITERM1, MITARBEITERM2 ... sind eine Familie und koennen nicht in TOKENS stehen. */
      var mx=/^MITARBEITERM(\d{1,3})$/.exec(w);
      if(mx)return staffMxName(mx[1],demo);
      var replaced=w;
      tokenList.forEach(function(tok){if(replaced.indexOf(tok)>=0)replaced=replaced.split(tok).join(String(vars[tok]||''));});
      if(replaced!==w)return replaced.replace(/__+/g,'_').replace(/^_+|_+$/g,'');
      return w;
    }).filter(Boolean).join(' ');
    return out.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
  }
  function defById(id){for(var i=0;i<DEFS.length;i++)if(DEFS[i].id===id)return DEFS[i];return null;}
  function effectiveTpl(id){
    var d=defById(id);if(!d)return '';
    /* Einheitliches Einstellungsmenue (online): das Buero kann eigene Vorlagen sperren. */
    try{if(!(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('dateinamen.eigeneVorlagenErlaubt'))){var own=window.bueroLocal&&window.bueroLocal.fileNameTemplates&&window.bueroLocal.fileNameTemplates[id];if(own&&String(own).trim())return String(own).trim();}}catch(_e){}
    try{var off=window.__uiPrefs&&window.__uiPrefs.fileNameTemplates&&window.__uiPrefs.fileNameTemplates[id];if(off&&String(off).trim())return String(off).trim();}catch(_e){}
    return d.std;
  }
  window.__exportRenameByTpl=function(name){
    try{
      var n=String(name==null?'':name);
      for(var i=0;i<DEFS.length;i++){
        var d=DEFS[i],m=d.re.exec(n);
        if(!m)continue;
        var tpl=effectiveTpl(d.id);
        if(tpl===d.std)return n; /* Standard unangetastet - exakt heutiges Verhalten */
        var vars=Object.assign(dateVars(),personVars(false),staffVars(false),d.cap?d.cap(m):{});
        var out=render(tpl,vars,false);
        return (out||n.slice(0,n.length-d.ext.length))+d.ext;
      }
      return n;
    }catch(_e){return name;}
  };
  function exampleName(id,tpl){
    var d=defById(id);if(!d)return '';
    var vars=Object.assign(dateVars(),personVars(true),staffVars(true),d.demo||{});
    var out=render(tpl!=null?tpl:effectiveTpl(id),vars,true)+d.ext;
    try{if(typeof window.__applyFileNameStyle==='function')out=window.__applyFileNameStyle(out);}catch(_e){}
    return out;
  }
  /* Wie exampleName, aber mit den ECHTEN Falldaten (nicht Demo) und ohne Endung - fuer Namen,
     die nicht ueber einen a[download] laufen (z. B. der Druck-Fenstertitel = PDF-Vorschlagsname). */
  window.__fnTplName=function(id,extraVars,dateObj){
    try{
      var d=defById(id);if(!d)return '';
      var vars=Object.assign(dateVars(dateObj||undefined),personVars(false),staffVars(false),extraVars||{});
      var out=render(effectiveTpl(id),vars,false);
      if(!out)return '';
      try{if(typeof window.__applyFileNameStyle==='function'){var st=window.__applyFileNameStyle(out+d.ext);out=st.slice(0,st.length-d.ext.length);}}catch(_e){}
      return out;
    }catch(_e){return '';}
  };
  window.__fnTplExample=exampleName;
  window.__fileNameStyleExample=function(style){
    try{
      var vars=Object.assign(dateVars(),personVars(true));
      var base=(vars['JJMMTT']+' '+vars['PERSON']+' Bericht').replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
      return (style==='underscore'?base.replace(/\s+/g,'_'):base)+'.pdf';
    }catch(_e){return style==='underscore'?'260117_Mustermann_Erika_Bericht.pdf':'260117 Mustermann Erika Bericht.pdf';}
  };
  /* ---- UI: zugeklappte Liste (fuer Einstellungen 'user' und Admin-Panel 'office') ---- */
  function escA(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
  function escT(v){return String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
  /* Tooltips für die Bausteinwörter der Editorform (Nutzerwunsch: jedes fette Wort erklärt sich per Maus-Hover). */
  var TOK_HELP={
    'JJMMTT':'Datum, kurz: Jahr-Monat-Tag je zweistellig – z. B. 260719 für den 19.07.2026.',
    'UHRZEIT':'Uhrzeit mit Stunde und Minute – z. B. 0239.',
    'JJMMTT-UHRZEIT':'Datum kurz + Uhrzeit (Stunde und Minute) – z. B. 260719 0239.',
    'JJJJ-MM-TT':'Datum im ISO-Format mit Bindestrichen – z. B. 2026-07-19.',
    'JJJJMMTT':'Datum achtstellig ohne Trennzeichen – z. B. 20260719.',
    'JAHR':'Nur die vierstellige Jahreszahl – z. B. 2026.',
    'NACHNAME':'Nachname der betreuten Person.',
    'VORNAME':'Vorname der betreuten Person.',
    'NAME':'Vor- und Nachname der betreuten Person (Vorname zuerst) – z. B. Erika Mustermann.',
    'PERSON':'Nach- und Vorname der betreuten Person (Nachname zuerst) – z. B. Mustermann Erika.',
    'AZ':'Aktenzeichen des Falls (aus den Stammdaten).',
    'BUERO':'Name Ihres Betreuungsbüros.',
    'ORT':'Aufnahmeort des Fotos aus den Bildmetadaten; falls leer: „Ort unbekannt".',
    'DOKUMENT':'Bezeichnung des Dokuments bzw. Berichts – nur bei bestimmten Dateitypen verfügbar.',
    'EMPFAENGER':'Name des Zahlungsempfängers – bei der SEPA-Überweisung.',
    'KONTO':'Letzte Ziffern der Kontonummer/IBAN – bei Buchungslisten und Belegen je Konto.',
    'KENNZEICHEN':'Kfz-Kennzeichen des Fahrzeugs – beim Fahrtkostennachweis.',
    'TITEL':'Titel des Termins bzw. der Aufgabe – bei einzelnen Kalender-/Aufgaben-Exporten.',
    'ORIGINAL':'Name der zugrunde liegenden Originaldatei – beim gestempelten Beleg.',
    'BASIS':'Ursprünglicher Dateiname der importierten Quell-Excel, die aktualisiert wurde.',
    'REST':'Zusatzbaustein, zum Beispiel „Auswahl" beim vCard-Export.',
    'FAHRER':'Name der Fahrerin bzw. des Fahrers – beim fahrerbezogenen Fahrtkostennachweis.',
    'KONTAKTNAME':'Name des Kontakts – beim Export einzelner Adressbuch-Kontakte (vCard).',
    'ABSENDER':'Absenderin bzw. Absender der E-Mail – beim Speichern oder Ausdruck einer E-Mail.',
    'KI-MODUL':'Name des KI-Bausteins, aus dem der Prompt stammt – bei gespeicherten KI-Prompts.',
    'MITARBEITER':'Name der Mitarbeiterin bzw. des Mitarbeiters, die oder der gerade exportiert wird – etwa beim Qualifikationsprofil aus dem Qualifikationsmanager.',
    'MITARBEITERKENNUNG':'Mitarbeiterkennung der exportierten Person, zum Beispiel „MA 1".',
    'MITARBEITERM1':'Feste Person über ihre Kennung: MITARBEITERM1 steht für die Person mit Kennung MA 1, MITARBEITERM2 für MA 2 und so weiter. Sinnvoll, wenn in einem Dokument immer dieselbe Person stehen soll.',
    'BETREUER':'Rechtliche Betreuerin bzw. rechtlicher Betreuer des aktuellen Falls – so wie in der Datenadministration hinterlegt.'
  };
  /* 28.08.2026: Die Bausteinwoerter standen als fett-gepunkteter FLIESSTEXT mit „ · " und „ / "
     dazwischen - eine Wortwand, in der man das gesuchte Wort nicht fand. Jetzt echte Chips, die
     das Raster umbricht; die Erklaerung bleibt am title. */
  function tokChip(name){
    return '<span class="fntpl-tok" title="'+escA(TOK_HELP[name]||'')+'" tabindex="0">'+escT(name)+'</span>';
  }
  /* Nach Bedeutung gruppiert statt in einer Reihe: Wer ein Datum sucht, schaut in die
     Datums-Zeile - vorher musste man 19 Woerter durchlesen. */
  function legendTokens(){
    function gruppe(titel,namen){
      return '<div class="fntpl-tokgruppe"><span class="fntpl-toklabel">'+escT(titel)+'</span>'
        +'<span class="fntpl-tokliste">'+namen.map(tokChip).join('')+'</span></div>';
    }
    return '<div class="fntpl-legende">'
      +gruppe('Datum und Zeit',['JJMMTT','UHRZEIT','JJMMTT-UHRZEIT','JJJJ-MM-TT','JJJJMMTT','JAHR'])
      +gruppe('Betreute Person',['NACHNAME','VORNAME','NAME','PERSON','AZ'])
      +gruppe('Büro und Bearbeitung',['BUERO','ORT','BETREUER','MITARBEITER','MITARBEITERKENNUNG','MITARBEITERM1'])
      +gruppe('Nur bei manchen Dateitypen',['DOKUMENT','EMPFAENGER','KONTO','KENNZEICHEN','TITEL','ORIGINAL','BASIS','FAHRER','KONTAKTNAME','ABSENDER','KI-MODUL'])
      +'</div>';
  }
  window.__exportNameDetailsHTML=function(scope){
    var grp='',rows='';
    var stored=(scope==='office')?((window.__uiPrefs&&window.__uiPrefs.fileNameTemplates)||{}):((window.bueroLocal&&window.bueroLocal.fileNameTemplates)||{});
    DEFS.forEach(function(d){
      if(d.grp!==grp){grp=d.grp;rows+='<div class="fntpl-gruppe">'+escT(grp)+'</div>';}
      var val=(scope==='office')?(stored[d.id]||''):effectiveTpl(d.id);
      var shown=(scope==='office')?(val||d.std):val;
      /* Feste Farben (#edf1f5, #9aa7b1, #fff …) sind Klassen gewichen - sie ignorierten den
         Dunkelmodus und passten nicht zum uebrigen Einstellungsmenue. */
      rows+='<div class="fntpl-zeile">'
        +'<div class="fntpl-zeile-kopf"><span class="fntpl-label">'+escT(d.label)+' <span class="fntpl-ext">'+escT(d.ext)+'</span></span>'
        +'<input data-fntpl="'+escA(scope)+':'+escA(d.id)+'" value="'+escA(shown)+'" placeholder="'+escA(d.std)+'" spellcheck="false" oninput="window.__fnTplPreview(this,\''+escA(scope)+'\',\''+escA(d.id)+'\')" onchange="window.__fnTplSave(this,\''+escA(scope)+'\',\''+escA(d.id)+'\')">'
        +'<button type="button" class="fntpl-std" title="Zurück auf Standard" onclick="window.__fnTplReset(this,\''+escA(scope)+'\',\''+escA(d.id)+'\')">Standard</button></div>'
        +'<div class="fntpl-bsp" data-fnex="'+escA(scope)+':'+escA(d.id)+'">→ '+escT(exampleName(d.id,shown))+'</div>'
        +'</div>';
    });
    /* Der Aufklapp-Titel sagt jetzt selbst, WESSEN Muster darin stehen - vorher hiess er in
       beiden Faellen gleich („Dateinamen im Einzelnen anpassen"), und die Zuordnung musste eine
       zweite Ueberschrift darueber leisten. Damit faellt eine ganze Schachtelungsebene weg. */
    var titel=(scope==='office')?'Büro-Vorgabe je Dokumentart':'Eigene Muster je Dokumentart';
    var hint=(scope==='office')
      ?'Gilt für alle, die kein eigenes Muster hinterlegt haben. Änderungen werden sofort gespeichert.'
      :'Ihre persönliche Wahl für diesen Browser – sie geht der Büro-Vorgabe vor. Änderungen werden sofort gespeichert.';
    /* Vorher stand alles in EINEM Absatz: Hinweis, Bausteinliste und drei Regeln hintereinander
       weg - dabei fehlte sogar das Leerzeichen zwischen „gespeichert." und „Bausteine". Jetzt
       drei getrennte Teile. */
    return '<details class="fntpl-panel" data-fntpl-details><summary>'+escT(titel)+' <span class="fntpl-anzahl">('+DEFS.length+' Dateitypen)</span></summary>'
      +'<p class="fntpl-hint">'+hint+'</p>'
      +'<div class="fntpl-bausteine"><div class="fntpl-bausteine-kopf">Bausteine – mit der Maus über ein Wort fahren zeigt die Erklärung</div>'
      +legendTokens()+'</div>'
      +'<ul class="fntpl-regeln"><li>Alle anderen Wörter erscheinen wörtlich im Dateinamen.</li>'
      +'<li>Leeres Feld oder „Standard" = Standardname.</li>'
      +'<li>Die graue Zeile darunter zeigt, wie die Datei beim aktuellen Fall hieße.</li></ul>'
      +rows+'</details>';
  };
  window.__fnTplPreview=function(input,scope,id){
    try{
      var d=defById(id);if(!d)return;
      var tpl=String(input.value||'').trim()||d.std;
      var ex=input.closest('div').parentNode.querySelector('[data-fnex="'+scope+':'+id+'"]');
      if(ex)ex.textContent='→ '+exampleName(id,tpl);
    }catch(_e){}
  };
  window.__fnTplReset=function(btn,scope,id){
    try{
      var d=defById(id);if(!d)return;
      var input=btn.parentNode.querySelector('input[data-fntpl]');
      if(input){input.value=d.std;window.__fnTplPreview(input,scope,id);window.__fnTplSave(input,scope,id);}
    }catch(_e){}
  };
  window.__fnTplSave=function(input,scope,id){
    var d=defById(id);if(!d)return;
    var val=String(input.value||'').trim();
    var store=(val===''||val===d.std)?null:val;
    if(scope==='office'){
      var data=Object.assign({},window.__uiPrefs||{});
      var t=Object.assign({},data.fileNameTemplates||{});
      if(store===null)delete t[id];else t[id]=store;
      data.fileNameTemplates=t;
      fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:data})})
        .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);window.__uiPrefs=data;if(typeof toast==='function')toast(store?'Büro-Vorgabe für „'+d.label+'" gespeichert.':'Büro-Vorgabe für „'+d.label+'" entfernt (Standard).');})
        .catch(function(e){if(typeof toast==='function')toast('Vorgabe konnte nicht gespeichert werden: '+(e.message||e));});
    }else{
      try{
        window.bueroLocal=window.bueroLocal||{};
        var mine=Object.assign({},window.bueroLocal.fileNameTemplates||{});
        if(store===null)delete mine[id];else mine[id]=store;
        window.bueroLocal.fileNameTemplates=mine;
        if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
        if(typeof toast==='function')toast(store?'Dateiname für „'+d.label+'" angepasst.':'Dateiname für „'+d.label+'" wieder auf Standard.');
      }catch(_e){}
    }
  };
  /* Admin-Karte: nach dem ui_prefs-Nachladen die Eingaben/Beispiele aktualisieren. */
  window.__fnTplAdminFill=function(){
    try{
      var t=(window.__uiPrefs&&window.__uiPrefs.fileNameTemplates)||{};
      document.querySelectorAll('input[data-fntpl^="office:"]').forEach(function(inp){
        var id=inp.getAttribute('data-fntpl').split(':')[1];var d=defById(id);if(!d)return;
        inp.value=t[id]||d.std;
        window.__fnTplPreview(inp,'office',id);
      });
    }catch(_e){}
  };
  /* ===== Betreff-Vorlagen (Nutzerwunsch 23.08.2026) ==================================
     Der Standardbetreff im Dokumenteninformationen-Dialog wird zum Betreff-Editor:
     Bausteine wie beim Dateinamen-Baukasten oben (hier zusätzlich per Klick einfügbar),
     dazu leichte Formatierung (**fett**, *kursiv*, __unterstrichen__) und eine
     Live-Vorschau mit den Daten des geöffneten Falls. Leeres Feld oder Standardmuster
     = bisheriger automatischer Betreff. Die Vorlage gilt je Dokument BÜROWEIT
     (ui_prefs.subjectTemplates); ohne Büro-Recht bzw. im Lokal-Modus wird sie für
     diesen Browser gespeichert (bueroLocal.subjectTemplates, geht der Büro-Vorgabe
     vor). Formatierung wirkt im Anschreiben-PDF; E-Mail, Fax, Protokoll und
     Export-Zusammenfassung erhalten den Klartext. Freidokument und Bürodokumente
     behalten ihr klassisches Betrefffeld (eigene Betreff-Quellen). */
  var BETREFF_STD='Betreuung NAME – DOKUMENT – Az. AZ';
  var BETREFF_TOKEN_LISTE=['NAME','VORNAME','NACHNAME','PERSON','GEBURTSDATUM','AZ','GERICHT','DOKUMENT','DATUM','JAHR','ZEITRAUM','BUERO','BETREUER'];
  var BETREFF_HILFE={
    'NAME':'Vor- und Nachname der betreuten Person – z. B. Erika Mustermann.',
    'VORNAME':'Vorname der betreuten Person.',
    'NACHNAME':'Nachname der betreuten Person.',
    'PERSON':'Nachname Vorname der betreuten Person.',
    'GEBURTSDATUM':'Geburtsdatum der betreuten Person, wie in den Stammdaten erfasst.',
    'AZ':'Aktenzeichen des Falls aus den Stammdaten. Ein Segment wie „Az. AZ“ fällt komplett weg, wenn kein Aktenzeichen erfasst ist.',
    'GERICHT':'Name des Betreuungsgerichts aus den Stammdaten – z. B. Amtsgericht Bingen am Rhein.',
    'DOKUMENT':'Titel des Dokuments – z. B. Jahresbericht mit Vermögenssorge.',
    'DATUM':'Heutiges Datum als TT.MM.JJJJ.',
    'JAHR':'Vierstellige Jahreszahl.',
    'ZEITRAUM':'Berichtszeitraum des Dokuments (von – bis), sofern erfasst.',
    'BUERO':'Name des Betreuungsbüros.',
    'BETREUER':'Rechtliche Betreuerin bzw. rechtlicher Betreuer des aktuellen Falls.'
  };
  function betreffDeDatum(iso){var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||''));return m?m[3]+'.'+m[2]+'.'+m[1]:String(iso||'').trim()}
  function betreffWerte(id,demo){
    var basis=Object.assign(dateVars(),personVars(!!demo),staffVars(!!demo));
    var p={},c={};
    try{p=(state.caseData&&state.caseData.person)||{};c=(state.caseData&&state.caseData.care)||{}}catch(_e){}
    var d=(typeof REPORTS!=='undefined')&&REPORTS.find(function(x){return x.id===id});
    var heute=new Date(),pad=function(n){return String(n).padStart(2,'0')};
    var zeitraum='';
    try{
      var meta=(state.reports&&state.reports[id]&&state.reports[id].meta)||{};
      var von=betreffDeDatum(meta.periodFrom),bis=betreffDeDatum(meta.periodTo);
      zeitraum=von&&bis?von+' – '+bis:(von||bis||'');
    }catch(_e){}
    var eigen={
      'GEBURTSDATUM':demo?'01.01.1950':String(p.birthDate||'').trim(),
      'GERICHT':demo?'Amtsgericht Musterstadt':String(c.courtName||'').trim(),
      'DOKUMENT':id==='free_document'?'Dokument':String((d&&d.title)||'Unterlagen'),
      'DATUM':pad(heute.getDate())+'.'+pad(heute.getMonth()+1)+'.'+heute.getFullYear(),
      'ZEITRAUM':demo?'01.01.2026 – 31.12.2026':zeitraum
    };
    return Object.assign({},basis,eigen);
  }
  /* Segmentweise Auflösung: Trenner ist " – ". Ein Segment, das Bausteine enthält, deren
     Werte ALLE leer sind, fällt mitsamt seinen Beiwörtern weg – so verschwindet
     „Az. AZ“ sauber, wenn der Fall kein Aktenzeichen hat (wie beim alten Standard). */
  function betreffAufloesen(tpl,id,demo){
    var werte=betreffWerte(id,demo);
    var reihenfolge=BETREFF_TOKEN_LISTE.slice().sort(function(a,b){return b.length-a.length});
    var segmente=String(tpl||'').split(/\s+–\s+/).map(function(seg){
      var hatte=false,voll=false,out=seg;
      reihenfolge.forEach(function(tok){
        if(out.indexOf(tok)<0)return;
        hatte=true;
        var wert=String(werte[tok]||'').trim();
        if(wert)voll=true;
        out=out.split(tok).join(wert);
      });
      if(hatte&&!voll)return '';
      return out.replace(/\s+/g,' ').trim();
    }).filter(Boolean);
    return segmente.join(' – ').replace(/\s+/g,' ').trim();
  }
  function betreffRuns(text){
    var runs=[],rest=String(text||'');
    var re=/(\*\*([^*]+)\*\*)|(__([^_]+)__)|(\*([^*]+)\*)/;
    while(rest){
      var m=re.exec(rest);
      if(!m){runs.push({t:rest});break}
      if(m.index>0)runs.push({t:rest.slice(0,m.index)});
      if(m[2]!=null)runs.push({t:m[2],fett:true});
      else if(m[4]!=null)runs.push({t:m[4],unter:true});
      else runs.push({t:m[6],kursiv:true});
      rest=rest.slice(m.index+m[0].length);
    }
    return runs.filter(function(r){return r.t});
  }
  function betreffKlartext(text){return betreffRuns(text).map(function(r){return r.t}).join('').replace(/\s+/g,' ').trim()}
  function betreffVorlageEffektiv(id){
    /* Einheitliches Einstellungsmenue (online): das Buero kann eigene Betreff-Bausteine sperren. */
    try{if(!(window.__eigeneWahlGesperrt&&window.__eigeneWahlGesperrt('betreff.eigeneErlaubt'))){var eigen=window.bueroLocal&&window.bueroLocal.subjectTemplates&&window.bueroLocal.subjectTemplates[id];if(eigen&&String(eigen).trim())return String(eigen).trim();}}catch(_e){}
    try{var buero=window.__uiPrefs&&window.__uiPrefs.subjectTemplates&&window.__uiPrefs.subjectTemplates[id];if(buero&&String(buero).trim())return String(buero).trim();}catch(_e){}
    return '';
  }
  function betreffOhneVorlage(id){return id==='free_document'}
  function betreffIstBuero(id){
    try{var rep=(typeof REPORTS!=='undefined')&&REPORTS.find(function(x){return x.id===id});return !!(rep&&rep.group==='buero')}catch(_e){return false}
  }
  window.__betreffVorlageEffektiv=betreffVorlageEffektiv;
  window.__betreffStandardVorlage=function(){return BETREFF_STD};
  window.__betreffRuns=betreffRuns;
  window.__betreffKlartext=betreffKlartext;
  window.__betreffAufloesenPlain=function(tpl,id,demo){return betreffKlartext(betreffAufloesen(tpl,id,demo))};
  window.__betreffMitFormat=function(id){
    var tpl=betreffVorlageEffektiv(id);
    if(!tpl||betreffOhneVorlage(id))return '';
    var s=betreffAufloesen(tpl,id,false);
    return /(\*\*[^*]+\*\*)|(__[^_]+__)|(\*[^*]+\*)/.test(s)?s:'';
  };
  /* Der automatische Standardbetreff folgt ab jetzt der Vorlage, wenn eine gesetzt ist.
     Der Büro-Wrapper weiter unten im Dokument fängt Bürodokumente vorher ab. */
  if(typeof defaultExportSubject==='function'&&!window.__betreffTplWrapped){
    window.__betreffTplWrapped=true;
    var betreffBasisDefault=defaultExportSubject;
    defaultExportSubject=function(id){
      try{
        if(!betreffOhneVorlage(id)){
          var tpl=betreffVorlageEffektiv(id);
          if(tpl){var s=betreffKlartext(betreffAufloesen(tpl,id,false));if(s)return s;}
        }
      }catch(_e){}
      return betreffBasisDefault(id);
    };
    try{window.defaultExportSubject=defaultExportSubject}catch(_e){}
  }
  window.__betreffTplSave=function(id,wert){
    var val=String(wert==null?'':wert).replace(/\s+/g,' ').trim();
    var store=(val===''||val===BETREFF_STD)?null:val;
    var persoenlich=function(hinweis){
      try{
        window.bueroLocal=window.bueroLocal||{};
        var mine=Object.assign({},window.bueroLocal.subjectTemplates||{});
        if(store===null)delete mine[id];else mine[id]=store;
        window.bueroLocal.subjectTemplates=mine;
        if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();
        if(hinweis&&typeof toast==='function')toast(hinweis);
      }catch(_e){}
    };
    if(window.__appMode==='online'){
      var data=Object.assign({},window.__uiPrefs||{});
      var t=Object.assign({},data.subjectTemplates||{});
      if(store===null)delete t[id];else t[id]=store;
      data.subjectTemplates=t;
      fetch('/api/office-json/ui_prefs',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({data:data})})
        .then(function(r){
          if(!r.ok)throw new Error('HTTP '+r.status);
          window.__uiPrefs=data;
          try{if(window.bueroLocal&&window.bueroLocal.subjectTemplates&&window.bueroLocal.subjectTemplates[id]){delete window.bueroLocal.subjectTemplates[id];if(typeof window.saveBueroLocal==='function')window.saveBueroLocal();}}catch(_e){}
        })
        .catch(function(){persoenlich('Ohne Büro-Recht gespeichert: Die Betreff-Vorlage gilt nur für diesen Browser.');});
    }else{
      persoenlich('');
    }
  };
  window.__betreffChipEinfuegen=function(tok,feldId){
    var inp=document.getElementById(feldId||'docExportSubject');if(!inp)return;
    var a=inp.selectionStart==null?inp.value.length:inp.selectionStart,b=inp.selectionEnd==null?a:inp.selectionEnd;
    var vor=inp.value.slice(0,a),nach=inp.value.slice(b);
    var einsatz=(vor&&!/\s$/.test(vor)?' ':'')+tok+(nach&&!/^\s/.test(nach)?' ':'');
    inp.value=vor+einsatz+nach;
    inp.focus();
    var pos=(vor+einsatz).length;
    try{inp.setSelectionRange(pos,pos)}catch(_e){}
    window.__betreffVorschau(inp);
  };
  window.__betreffFormat=function(marker,feldId){
    var inp=document.getElementById(feldId||'docExportSubject');if(!inp)return;
    var a=inp.selectionStart==null?inp.value.length:inp.selectionStart,b=inp.selectionEnd==null?a:inp.selectionEnd;
    var sel=inp.value.slice(a,b)||'Text';
    inp.value=inp.value.slice(0,a)+marker+sel+marker+inp.value.slice(b);
    inp.focus();
    try{inp.setSelectionRange(a+marker.length,a+marker.length+sel.length)}catch(_e){}
    window.__betreffVorschau(inp);
  };
  function betreffVorschauHTML(text,id){
    var demo=false;
    try{demo=!(typeof fullName==='function'&&fullName())}catch(_e){demo=true}
    var runs=betreffRuns(betreffAufloesen(text,id,demo));
    return '→ '+runs.map(function(r){
      var t=escT(r.t);
      if(r.fett)t='<b>'+t+'</b>';
      if(r.kursiv)t='<i>'+t+'</i>';
      if(r.unter)t='<u>'+t+'</u>';
      return t;
    }).join('');
  }
  window.__betreffVorschauHTML=betreffVorschauHTML;
  window.__betreffAufloesen=function(text,id,demo){return betreffAufloesen(text,id,demo)};
  window.__betreffVorschau=function(inp){
    try{
      var id=inp.getAttribute('data-betreff-id')||'';
      var ziel=document.getElementById(inp.getAttribute('data-betreff-vorschau')||'docBetreffVorschau');if(!ziel)return;
      var tpl=String(inp.value||'').trim();
      if(!tpl&&inp.getAttribute('data-betreff-leer')==='std')tpl=BETREFF_STD;
      if(!tpl){ziel.innerHTML='→ '+escT(typeof defaultExportSubject==='function'?defaultExportSubject(id):'');return}
      ziel.innerHTML=betreffVorschauHTML(tpl,id);
    }catch(_e){}
  };
  window.__betreffStandardSetzen=function(){
    var inp=document.getElementById('docExportSubject');if(!inp)return;
    var std=inp.getAttribute('data-betreff-std');
    inp.value=std==null?BETREFF_STD:std;
    window.__betreffVorschau(inp);
  };
  window.__betreffFixierungAufheben=function(id){
    try{
      ensureExportOptions();
      var eo=state.ui.exportOptions[id]||{};
      eo.subject='';
      state.ui.exportOptions[id]=eo;
      saveState();
      var note=document.getElementById('docBetreffFixiert');if(note)note.remove();
      var inp=document.getElementById('docExportSubject');if(inp)window.__betreffVorschau(inp);
      if(typeof toast==='function')toast('Der fest gespeicherte Betreff wurde aufgehoben – es gilt wieder die Vorlage.');
    }catch(_e){}
  };
  /* PDF-Betreffzeile mit Mischformatierung: Grundschrift bleibt die fette Betreffschrift
     des Anschreibens; *kursiv* wechselt auf die Kursivvariante, __unterstrichen__ zieht
     eine Linie. Rückgabe: y der letzten gezeichneten Zeile (eine Zeile = unverändert). */
  window.__betreffPdfZeile=async function(pdf,page,text,opt){
    var runs=betreffRuns(text);
    var size=opt.size||11,lh=opt.lineHeight||15,x0=opt.x,breite=opt.breite||495,farbe=opt.color,fett=opt.fett;
    var kursiv=fett;
    if(runs.some(function(r){return r.kursiv})){
      try{kursiv=await pdf.embedFont(PDFLib.StandardFonts.HelveticaBoldOblique)}catch(_e){kursiv=fett}
    }
    var x=x0,y=opt.y,zeilen=1;
    for(var i=0;i<runs.length;i++){
      var r=runs[i],font=r.kursiv?kursiv:fett;
      var teile=pdfSafeText(r.t).split(/(\s+)/);
      for(var j=0;j<teile.length;j++){
        var w=teile[j];if(!w)continue;
        var wBreite=font.widthOfTextAtSize(w,size);
        if(x+wBreite>x0+breite&&w.trim()){
          if(zeilen>=3)return y;
          x=x0;y-=lh;zeilen++;
        }
        if(w.trim()){
          page.drawText(w,{x:x,y:y,size:size,font:font,color:farbe});
          if(r.unter)page.drawLine({start:{x:x,y:y-1.5},end:{x:x+wBreite,y:y-1.5},thickness:.7,color:farbe});
        }else if(r.unter&&j>0&&j<teile.length-1){
          page.drawLine({start:{x:x,y:y-1.5},end:{x:x+wBreite,y:y-1.5},thickness:.7,color:farbe});
        }
        x+=wBreite;
      }
    }
    return y;
  };
  function betreffKnopfStil(){return 'border:1px solid #cdd9e3;background:#fff;border-radius:7px;padding:2px 8px;font-size:11.5px;color:#33566f;cursor:pointer'}
  function betreffWerkzeugHTML(feldId,ohneFormat){
    var stil=betreffKnopfStil(),arg='\',\''+escA(feldId||'docExportSubject');
    var chips=BETREFF_TOKEN_LISTE.map(function(tok){
      return '<button type="button" title="'+escA(BETREFF_HILFE[tok]||'')+'" onclick="window.__betreffChipEinfuegen(\''+tok+arg+'\')" style="'+stil+';font-family:ui-monospace,Menlo,monospace;font-size:10.5px;padding:2px 6px">'+escT(tok)+'</button>';
    }).join('');
    var format=ohneFormat?'':'<button type="button" title="Fett: markierten Text mit **…** umschließen" onclick="window.__betreffFormat(\'**'+arg+'\')" style="'+stil+';font-weight:800">F</button>'
      +'<button type="button" title="Kursiv: markierten Text mit *…* umschließen" onclick="window.__betreffFormat(\'*'+arg+'\')" style="'+stil+';font-style:italic">K</button>'
      +'<button type="button" title="Unterstrichen: markierten Text mit __…__ umschließen" onclick="window.__betreffFormat(\'__'+arg+'\')" style="'+stil+';text-decoration:underline">U</button>'
      +'<span style="width:1px;height:16px;background:#cdd9e3;margin:0 3px"></span>';
    return '<div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin:3px 0 6px">'+format+chips+'</div>';
  }
  window.__betreffWerkzeugHTML=betreffWerkzeugHTML;
  function betreffEditorEinbauen(id){
    var inp=document.getElementById('docExportSubject');if(!inp)return;
    var feld=inp.closest('.wide')||inp.parentElement;
    if(!feld||feld.getAttribute('data-betreff-editor'))return;
    feld.setAttribute('data-betreff-editor','1');
    var frei=(id==='free_document'),buero=betreffIstBuero(id);
    var modus=frei?'aufloesen':'vorlage';
    var stdTpl=buero?'':BETREFF_STD;
    var gespeichert={},fixiert='';
    try{gespeichert=(state.ui&&state.ui.exportOptions&&state.ui.exportOptions[id])||{}}catch(_e){}
    var wert;
    if(frei){
      wert=String(gespeichert.subjectMitFormat||'').trim()||String(gespeichert.subject||'').trim()||BETREFF_STD;
    }else{
      wert=betreffVorlageEffektiv(id)||stdTpl;
      fixiert=String(gespeichert.subject||'').trim();
    }
    var hinweis=frei
      ?'Bausteine erscheinen GROSS geschrieben und per Klick; sie werden beim Speichern mit den Falldaten aufgelöst und als Versand-Betreff dieses Freidokuments gespeichert. **fett**, *kursiv* und __unterstrichen__ wirken im Anschreiben – E-Mail, Fax und Protokoll erhalten den Klartext.'
      :buero
      ?'Bausteine erscheinen GROSS geschrieben und per Klick; alle anderen Wörter stehen wörtlich im Betreff. Die Vorlage bestimmt den Versand-Betreff (E-Mail, Protokoll), solange im Dokument kein eigener Betreff erfasst ist; der Betreff im Schreiben selbst kommt aus dem Dokumentfeld „Betreff“. Leer = automatischer Betreff. Gilt büroweit für dieses Dokument.'
      :'Bausteine erscheinen GROSS geschrieben und per Klick; alle anderen Wörter stehen wörtlich im Betreff. **fett**, *kursiv* und __unterstrichen__ wirken im Anschreiben – E-Mail, Fax und Protokoll erhalten den Klartext. Leer oder Standard = automatischer Betreff. Die Vorlage gilt büroweit für dieses Dokument.';
    var knopfStil=betreffKnopfStil();
    feld.innerHTML='<label for="docExportSubject">Standardbetreff</label>'
      +betreffWerkzeugHTML('docExportSubject',buero)
      +'<input id="docExportSubject" data-betreff-id="'+escA(id)+'" data-betreff-modus="'+modus+'"'+(frei||buero?'':' data-betreff-leer="std"')+' data-betreff-std="'+escA(frei?BETREFF_STD:stdTpl)+'" value="'+escA(wert)+'" placeholder="'+escA(stdTpl)+'" spellcheck="false" style="font-family:ui-monospace,Menlo,monospace" oninput="window.__betreffVorschau(this)">'
      +'<div id="docBetreffVorschau" style="margin-top:4px;font-size:12px;color:#5c6d78;overflow-wrap:anywhere"></div>'
      +'<div style="display:flex;gap:8px;align-items:flex-start;margin-top:6px;flex-wrap:wrap">'
        +'<button type="button" title="Zurück auf den automatischen Standardbetreff" onclick="window.__betreffStandardSetzen()" style="'+knopfStil+'">Standard</button>'
        +'<span style="flex:1;min-width:220px;font-size:11px;color:#8a97a1">'+hinweis+'</span>'
      +'</div>'
      +(fixiert&&!frei?'<div id="docBetreffFixiert" style="margin-top:6px;padding:7px 10px;border:1px solid #e3cf9d;background:#fdf6e0;border-radius:8px;font-size:11.5px;color:#7a6320">Für diesen Fall ist ein fester Betreff gespeichert und geht der Vorlage vor: „'+escT(fixiert)+'“ <button type="button" onclick="window.__betreffFixierungAufheben(\''+escA(id)+'\')" style="'+knopfStil+';margin-left:6px">Aufheben</button></div>':'');
    var neu=document.getElementById('docExportSubject');
    if(neu)window.__betreffVorschau(neu);
  }
  if(typeof window.showDocumentInfo==='function'&&!window.showDocumentInfo.__betreffEditor){
    var betreffAltShow=window.showDocumentInfo;
    var betreffNeuShow=function(id){
      betreffAltShow(id);
      try{betreffEditorEinbauen(id)}catch(_e){}
    };
    betreffNeuShow.__betreffEditor=true;
    window.showDocumentInfo=betreffNeuShow;
    try{showDocumentInfo=betreffNeuShow}catch(_e){}
  }
  window.__fnTplDefs=DEFS;window.__fnTplRender=render;window.__fnTplEffective=effectiveTpl;
})();
