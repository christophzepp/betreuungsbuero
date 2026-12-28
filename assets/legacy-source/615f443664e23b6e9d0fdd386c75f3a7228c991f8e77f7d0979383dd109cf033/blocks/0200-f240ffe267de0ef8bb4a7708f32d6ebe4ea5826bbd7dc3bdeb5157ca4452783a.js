
/* Version 1.60 – Auswahlhilfen für Stammdatenfelder mit Excel-Datenvorgaben.
   Statt endloser <select>-Listen (bei bis zu 27636 Einträgen unbrauchbar) oder reiner
   Vervollständigung nur ab dem ersten Buchstaben (native <datalist> matcht in Safari/Firefox
   nur Präfixe) wird ein durchsuchbares Dropdown eingeblendet: Tippen an beliebiger Stelle im
   Begriff filtert die aus der geladenen Excel-Datei (Blatt "Daten") gelesenen, tatsächlich
   gültigen Werte. Freitext bleibt weiterhin möglich, es wird nichts erzwungen. */
(function(){
  'use strict';

  /* Jede x14:dataValidation im Stammdatenblatt referenziert eine Zellspanne im Blatt "Daten".
     Diese Tabelle ordnet die (bereits bekannten) Zieladressen den semantischen Schlüsseln zu,
     die die Formularfelder weiter unten verwenden. Die eigentlichen Werte werden nicht
     hartkodiert, sondern bei jedem Import frisch aus der Excel-Datei gelesen. */
  const SUGGEST_SQREF_GROUPS_V160=[
    [['D14','R84:R101'],'plz'],
    [['E14','B18:B19','S84:S101'],'ort'],
    [['G6:H6','M84:M101'],'nationalitaet'],
    [['D10','H14','L84:L101'],'land'],
    [['K14','R14','V84:V111','AA84:AA101'],'vorwahl_festnetz'],
    [['N14','X84:X101'],'vorwahl_mobil'],
    [['B14','P84:P101'],'hausnummer'],
    [['C14','Q84:Q101'],'hausbuchstabe'],
    [['E6','E84:E101'],'titel'],
    [['F6'],'geschlecht'],
    [['I6'],'familienstand'],
    [['D6','D84:D101'],'anrede'],
    [['K6','N84:N101'],'religion'],
    [['A28'],'pflegegrad'],
    [['B28'],'gdb'],
    [['C28:I29'],'merkzeichen'],
    [['D44'],'aufenthaltsstatus'],
    [['B32:B37'],'sgb_grundlage'],
    [['A60:A64','A56:A59'],'kontoart'],
    [['A67','A62'],'verfuegungsart'],
    [['C67','C62'],'verfuegungsweg'],
    [['C32:C37'],'sgb_leistung'],
    [['A52:A56','A52:A53'],'versicherungsart'],
    [['D47:D48'],'beitragsstatus'],
    [['B75:B79','B69:B73'],'vorsorgestatus'],
    [['A84:A101','A77:A78'],'status_sozialesnetzwerk'],
    [['B23:J23'],'aufgabenkreis'],
    [['C84:C101','C78'],'rollendetail'],
    [['B84:B101','B78'],'rolle'],
    [['A71','A65'],'unterkunftsart'],
    [['F71','F65'],'heizung'],
    [['K28'],'wertmarke'],
    [['G71','G65'],'warmwasser']
  ];
  // v161 - Fund: die o.g. sqref-Anker (A71/F71/G71/A60:A64/A67/C67/A52:A56/B75:B79/A84:A101/
  // C84:C101/B84:B101) waren gegenüber der TATSÄCHLICH aktuellen Stammdaten-Vorlage veraltet -
  // die Vorsorge-/Versicherungs-/Konto-/Wohn-/Soziales-Netzwerk-Abschnitte liegen inzwischen
  // mehrere Zeilen weiter oben (per echter Nutzerdatei zeilenweise verifiziert, u.a. Label
  // "Unterkunftsart" jetzt bei A64, Eingabezelle A65 statt A71). Betraf nicht nur "Wohnen"
  // (Nutzerbeispiel), sondern auch Konto-/Versicherungs-/Vorsorge-/Vermögensverwaltungs-/
  // Soziales-Netzwerk-Vorschlagslisten. Beide Zeilenstände (alt UND neu) bleiben als Token
  // erhalten, damit sowohl ältere bereits eingelesene Dateien als auch die aktuelle Vorlage
  // funktionieren - kostet nichts, da nur EIN Token treffen muss.

  /* Werte, die in Excel als Dropdown-Option existieren, aber im Kontext dieses Feldes nicht
     sinnvoll sind (z.B. "Zustimmung ab" ist eine Vermögensverwaltungs-Verfügungsart, die hier
     nicht als Vorschlag auftauchen soll - Nutzerwunsch). */
  const STAMMDATEN_SUGGEST_EXCLUDE_V160={verfuegungsart:['Zustimmung ab']};
  /* Vorschlagslisten ohne eigene Excel-Validierung (z.B. weil die Spalte "Kategorie" bei
     Leistungsbezug in der Vorlage keine eigene Dropdown-Validierung hat). Bleiben über
     stammdatenBuildSuggestions() hinweg erhalten, da sie unabhängig vom geladenen Archiv sind. */
  // Fallback-Vorschlagslisten für die Standard-Verwaltungskategorien. Sie greifen, wenn die
  // Excel-Vorlage für das jeweilige Feld KEINE (oder leere) Datenvorgabe liefert (Nutzerfund: bei
  // manchen Vorlagen bleiben Merkzeichen/Unterkunftsart/Heizung/Warmwasser/Versicherung/Kontoart/
  // Verfügungsart/Bereitstellung/Status ohne Vorschläge). Liefert die Excel Werte, gewinnen diese.
  const SUGGESTION_DEFAULTS_V1=window.__suggestionDefaultsV1=window.__suggestionDefaultsV1||{
    /* Berufsbezeichnungen - bewusst NICHT die Rollennamen (Nutzerbefund 30.08.2026: die alte
       Liste "Verwaltung/Buchhaltung/…" war fast deckungsgleich mit den Rollen und liess beide
       Felder gleich aussehen). Eigene Eingaben bleiben moeglich. */
    officeJobTitle:['Berufsbetreuer/in','Verwaltungsfachkraft','Betreuungsassistenz','Buchhalter/in','Auszubildende/r','Studentische Hilfskraft','Praktikant/in','Bürokraft'],
    /* v180 (#223, Nachtrag): Kontaktmonitor. Die Arten sind zugleich das Erkennungsmerkmal fuer
       § 1863-Kontakte - siehe kmArten() im Kontaktmonitor: Katalog UND eingebaute Liste gelten. */
    kmArt:[["Persönlicher Kontakt",["Hausbesuch","Persönliches Gespräch","Besuch in der Einrichtung","Besuch im Krankenhaus","Begleitung zu einem Termin"]],["Kontakt aus der Ferne",["Telefonischer Kontakt","Videogespräch","Schriftlicher Kontakt"]],["Im Umfeld",["Angehörigen-/Betreuungsgespräch","Helferkonferenz / Fallbesprechung","Gespräch mit der Einrichtung","Gespräch mit der Pflege"]],["Ohne Zustandekommen",["Kontaktversuch – nicht angetroffen","Kontakt abgelehnt","Termin abgesagt"]]],
    kmNotiz:[["Verlauf",["Person wohlauf, keine Auffälligkeiten","Person in guter Verfassung angetroffen","Zustand unverändert","Verschlechterung des Zustands","Gespräch in ruhiger Atmosphäre"]],["Themen",["Wohnsituation besprochen","Finanzielle Situation besprochen","Gesundheitliche Versorgung besprochen","Wünsche und Ziele besprochen","Anstehende Termine besprochen","Post gesichtet und mitgenommen"]],["Ergebnis",["Keine Maßnahmen erforderlich","Antrag wird veranlasst","Rücksprache mit dem Arzt vereinbart","Rücksprache mit der Einrichtung vereinbart","Folgetermin vereinbart"]],["Besonderheiten",["Person nicht angetroffen","Gespräch nicht möglich","Angehörige waren anwesend","Betreuungsbedarf neu eingeschätzt"]]],
    /* v179 (#223): Standardinhalte der sechs neu angeschlossenen Felder. GRUPPIERT abgelegt -
       register() nimmt die Gruppen direkt entgegen. Das Buero kann im Admin-Panel alles davon
       aendern; freie Eingabe im Feld bleibt in jedem Fall moeglich. */
    qmFbTitle:[["Pflicht & Sachkunde",["Sachkundelehrgang nach § 23 BtOG","Sachkunde – Auffrischung","Registrierung als beruflicher Betreuer – Nachweise"]],["Recht",["Betreuungsrecht – Grundlagen","Betreuungsrecht – aktuelle Rechtsprechung","Reform des Betreuungsrechts","Unterbringung und freiheitsentziehende Maßnahmen (§ 1831 BGB)","Genehmigungspflichten und Kommunikation mit dem Betreuungsgericht","Erb- und Familienrecht in der Betreuung","Sozialrecht SGB II und SGB XII","Sozialrecht SGB IX – Eingliederungshilfe","Schuldnerberatung und Verbraucherinsolvenz","Datenschutz in der rechtlichen Betreuung"]],["Vermögen & Vergütung",["Vermögenssorge und Rechnungslegung","Vergütungsrecht (VBVG)","Vermögensverzeichnis und Sperrvermerke","Steuerliche Grundlagen in der Betreuung"]],["Gesundheit & Pflege",["Ärztliche Zwangsmaßnahmen und Einwilligungsfähigkeit","Patientenverfügung und Vorsorgevollmacht","Pflegeversicherung und Pflegegrade","Psychiatrische Krankheitsbilder","Demenz – Grundlagen und Umgang","Sucht- und Abhängigkeitserkrankungen","Palliativversorgung und Sterbebegleitung"]],["Person & Methodik",["Gesprächsführung und Deeskalation","Umgang mit herausforderndem Verhalten","Unterstützte Entscheidungsfindung und Selbstbestimmung","Dokumentation und Aktenführung","Zeit- und Selbstmanagement in der Betreuung"]]],
    qmQual:[["Soziale Berufe",["Sozialarbeiter/in (B.A.)","Sozialarbeiter/in (M.A.)","Sozialpädagoge/Sozialpädagogin (B.A.)","Diplom-Sozialpädagoge/-pädagogin (FH)","Heilerziehungspfleger/in","Erzieher/in","Heilpädagoge/Heilpädagogin"]],["Recht & Verwaltung",["Volljurist/in (2. Staatsexamen)","Diplom-Jurist/in","Rechtsanwalt/Rechtsanwältin","Rechtsfachwirt/in","Rechtsanwaltsfachangestellte/r","Verwaltungsfachangestellte/r","Diplom-Verwaltungswirt/in (FH)"]],["Wirtschaft & Büro",["Betriebswirt/in (B.A.)","Bankkaufmann/Bankkauffrau","Kaufmann/Kauffrau für Büromanagement","Steuerfachangestellte/r","Buchhalter/in","Bilanzbuchhalter/in"]],["Gesundheit & Pflege",["Pflegefachkraft","Gesundheits- und Krankenpfleger/in","Altenpfleger/in","Psychologe/Psychologin (M.Sc.)","Ergotherapeut/in"]],["Betreuungsspezifisch",["Sachkundenachweis nach § 23 BtOG","Registrierte/r beruflicher Betreuer/in","Zertifizierte/r Berufsbetreuer/in"]]],
    qmSonder:[["Büroablauf",["Telefon","Empfang","Post","Aktenführung","Termine/Kalender","Fristenkontrolle","Wiedervorlagen"]],["Finanzen",["Banksachen","Buchhaltung","Kassenführung / Handkasse","Vergütungsanträge","Rechnungslegung"]],["Fachliche Schwerpunkte",["Berichte","Vermögensverzeichnisse","Schuldenregulierung","Anträge auf Sozialleistungen","Wohnungsangelegenheiten","Gesundheitsangelegenheiten"]],["Technik & Organisation",["EDV/IT","Datenschutz","Dokumentenablage","Datensicherung","Fahrdienst","Einarbeitung neuer Mitarbeitender","Qualitätsmanagement"]]],
    dokWvNotiz:[["Nachfassen",["Rückmeldung abwarten","Rückmeldung des Gerichts abwarten","Rückmeldung der Behörde abwarten","Erinnerung schicken","Telefonisch nachfassen"]],["Prüfen",["Frist prüfen","Fristverlängerung prüfen","Bescheid prüfen","Zahlungseingang prüfen","Rechnung prüfen","Widerspruch prüfen"]],["Nachreichen / einholen",["Unterlagen nachreichen","Beleg nachreichen","Genehmigung einholen","Unterschrift einholen","Vollmacht einholen"]],["Zum Termin vorlegen",["Vor dem nächsten Hausbesuch vorlegen","Zum Jahresbericht vorlegen","Zur Rechnungslegung vorlegen","Vor Ablauf der Betreuung vorlegen"]]],
    dokDateiNotiz:[["Bearbeitungsstand",["Original liegt in der Papierakte","Original angefordert","nur Kopie","beglaubigte Abschrift","Entwurf","unterschriebene Fassung"]],["Qualität",["schlecht lesbar","unvollständig – Seiten fehlen","doppelt vorhanden","falsch einsortiert – korrigiert"]],["Herkunft",["per Post eingegangen","per E-Mail eingegangen","per Fax eingegangen","vom Gericht übersandt","von der Einrichtung übergeben","beim Hausbesuch übernommen"]],["Verwendung",["Anlage zum Jahresbericht","Anlage zur Rechnungslegung","Anlage zum Vergütungsantrag","für die Herausgabe nach § 1872 BGB vorgesehen"]]],
    dokKommentar:[["Prüfvermerk",["geprüft","sachlich richtig","rechnerisch richtig","stimmt mit dem Kontoauszug überein","weicht ab – siehe Notiz"]],["Rückfragen",["unklar – Rückfrage nötig","unleserlich","Betrag prüfen","Datum prüfen","Empfänger unklar"]],["Zuordnung",["gehört zu diesem Vorgang","gehört nicht zu diesem Fall","Doppelbeleg","bereits verbucht"]],["Erledigung",["erledigt","zur Wiedervorlage","an das Gericht weitergeleitet","Kopie an die betreute Person"]]],
    freq:['einmalig','täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'],
    idart:['Personalausweis','Reisepass','Aufenthaltstitel','Aufenthaltsgestattung','Duldung','Schwerbehindertenausweis','Steuerliche Identifikationsnummer','Rentenversicherungsnummer','Krankenversichertennummer','Sozialversicherungsnummer','Schwerbehindertenrechtliches Geschäftszeichen','Kunden-/Mitgliedsnummer','Aktenzeichen / Geschäftszeichen','Sonstige Nummer'],
    idstatus:['aktiv','gültig','in Beantragung','verlängert','abgelaufen','entzogen','gesperrt','verloren / gestohlen','inaktiv'],
    aufenthaltsstatus:['Deutsche Staatsangehörigkeit','Aufenthaltserlaubnis','Niederlassungserlaubnis','Aufenthaltsgestattung','Duldung','EU-Freizügigkeit','Asylberechtigt','Unbekannt'],
    beitragsstatus:['Pflichtversichert','Freiwillig versichert','Familienversichert','Privat versichert','Beitragsfrei','Befreit'],
    gdb:['20','30','40','50','60','70','80','90','100'],
    merkzeichen:['G','aG','B','H','Bl','Gl','RF','1.Kl','TBl','EB','VB','Kriegsbeschädigt'],
    ci:{
      anrede:['Herr','Frau','Divers','Firma','Eheleute'],
      titel:['Dr.','Prof.','Prof. Dr.','Dr. h.c.','Dipl.-Ing.','Dr. med.'],
      geschlecht:['männlich','weiblich','divers','ohne Angabe','unbekannt'],
      familienstand:['ledig','verheiratet','eingetragene Lebenspartnerschaft','aufgehobene Lebenspartnerschaft','getrennt lebend','getrennt','geschieden','verwitwet'],
      nationalitaet:['deutsch','türkisch','polnisch','italienisch','rumänisch','ukrainisch','russisch','syrisch','griechisch','kroatisch','serbisch','bosnisch','spanisch','französisch','niederländisch','österreichisch','schweizerisch','britisch','portugiesisch','bulgarisch','ungarisch','tschechisch','afghanisch','irakisch','iranisch','marokkanisch','staatenlos','ungeklärt'],
      land:['Deutschland','Türkei','Polen','Italien','Rumänien','Ukraine','Russische Föderation','Syrien','Griechenland','Kroatien','Serbien','Bosnien und Herzegowina','Spanien','Frankreich','Niederlande','Österreich','Schweiz','Vereinigtes Königreich','Portugal','Bulgarien','Ungarn','Tschechien','Afghanistan','Irak','Iran','Marokko','Kasachstan','Luxemburg','USA'],
      religion:['römisch-katholisch','evangelisch','evangelisch (protestantisch)','evangelisch-freikirchlich','orthodox','orthodox (christlich-orthodox)','muslimisch','islamisch','jüdisch','buddhistisch','hinduistisch','konfessionslos','ohne Religionszugehörigkeit / konfessionslos','ohne Angabe'],
      blutgruppe:['A+','A-','B+','B-','AB+','AB-','0+','0-','unbekannt'],
      gdb:['20','30','40','50','60','70','80','90','100'],
      pflegegrad:['1','2','3','4','5'],
      wertmarke:['ja','nein','beantragt'],
      merkzeichen:['G','aG','B','H','Bl','Gl','RF','1.Kl','TBl','EB','VB','Kriegsbeschädigt'],
      aufgabenkreis:['Vermögenssorge','Gesundheitssorge','Aufenthaltsbestimmung','Wohnungsangelegenheiten','Vertretung gegenüber Behörden, Versicherungen, Renten- und Sozialleistungsträgern','Post- und Fernmeldeangelegenheiten','Geltendmachung von Ansprüchen auf Sozialleistungen','Heim- und Pflegeangelegenheiten','Wohnungsauflösung','Vertretung gegenüber Gerichten','Alle Angelegenheiten'],
      kontaktrolle:['Betreuungsgericht (Amtsgericht)','Betreuungsbehörde','Richter:in','Rechtspfleger:in','Verfahrenspfleger:in','Gerichtsvollzieher:in','Staatsanwaltschaft','Polizei / Ordnungsamt','Krankenkasse / Pflegekasse','Rentenversicherung / DRV','Zusatzversorgung','Sozialamt / Hilfe zur Pflege','Grundsicherungsamt','Jobcenter / Agentur für Arbeit','Wohngeldstelle','Familienkasse','Versorgungsamt / Schwerbehindertenrecht','Integrationsamt','Ausländerbehörde','Bürgerbüro / Meldebehörde','Finanzamt','Bank / Sparkasse','Versicherung','Schuldnerberatung','Steuerberatung','Hausärzt:in','Fachärzt:innen','Psychiater:in / Psychotherapeut:in','Krankenhaus / Klinik','Medizinischer Dienst','Apotheke','Sanitätshaus','Ambulanter Pflegedienst','Stationäre Pflegeeinrichtung / Wohnheim','Pflegeeinrichtung','Tagespflege','Pflegeberatung / Pflegestützpunkt','Sozialdienst Klinik/Einrichtung','Hospiz- / Palliativdienst','Vermieter / Hausverwaltung','Wohnheim / Einrichtung','Energie- / Telefon- / Internet-Dienstleister','Rundfunkbeitrag','Umzugsunternehmen','Entrümpelung / Haushaltsauflösung','Schlüsseldienst','Arbeitgeber:in / Ausbildungsbetrieb','Schule / Bildungsträger','Werkstatt für behinderte Menschen','Integrationsfachdienst','Reha-Träger','Rechtsanwält:in / Notar:in','Inkassounternehmen / Gläubiger','Betreuungsverein','Bestattungsunternehmen','Friedhofsverwaltung','Standesamt','Nachlassgericht','Angehörige','Bevollmächtigte:r / Vorsorgebevollmächtigte:r','Ehrenamtliche Begleitung','Sonstige'],
      kontaktstatus:['aktiv','inaktiv'],
      rollendetail:['Ehepartner:in','Tochter','Sohn','Mutter','Vater','Schwester','Bruder','Enkelkind','Nichte','Neffe','Nachbar:in','Freund:in','Ehrenamtliche Begleitung'],
      fristkategorie:['Widerspruch','Antrag','Bericht','Anfangsbericht','Vermögensverzeichnis','Rechnungslegung','Anhörung','Stellungnahme','Weiterbewilligung','Kündigungsfrist','Sonstige'],
      genehmigungsart:['Genehmigungspflichtiges Geschäft','Anzeigepflichtiges Geschäft','Einwilligungsvorbehalt','Sonstiges'],
      genehmigungsstatus:['offen','beantragt','genehmigt','abgelehnt','erledigt'],
      idart:['Personalausweis','Reisepass','Aufenthaltstitel','Aufenthaltsgestattung','Duldung','Schwerbehindertenausweis','Steuerliche Identifikationsnummer','Rentenversicherungsnummer','Krankenversichertennummer','Sozialversicherungsnummer','Schwerbehindertenrechtliches Geschäftszeichen','Kunden-/Mitgliedsnummer','Aktenzeichen / Geschäftszeichen','Sonstige Nummer'],
      idstatus:['aktiv','gültig','in Beantragung','verlängert','abgelaufen','entzogen','gesperrt','verloren / gestohlen','inaktiv'],
      aufenthaltsstatus:['Deutsche Staatsangehörigkeit','Aufenthaltserlaubnis','Niederlassungserlaubnis','Aufenthaltsgestattung','Duldung','EU-Freizügigkeit','Asylberechtigt','Unbekannt'],
      beitragsstatus:['Pflichtversichert','Freiwillig versichert','Familienversichert','Privat versichert','Beitragsfrei','Befreit'],
      turnus:['monatlich','vierteljährlich','halbjährlich','jährlich','einmalig','wöchentlich'],
      srstatus:['offen','Ratenzahlung','tituliert','gestundet','bestritten','erledigt'],
      ratenintervall:['täglich','wöchentlich','14-tägig','monatlich','vierteljährlich','halbjährlich','jährlich'],
      dokugruppe:['Betroffene Person / unmittelbares Umfeld','Gerichte, Betreuungsbehörden & Justiz','Sozialleistungsträger & öffentliche Stellen','Gesundheit, Pflege & Rehabilitation','Wohnen, Energie & Kommunikation','Finanzen, Vermögen & Schulden','Arbeit, Bildung & Teilhabe','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstige Akteure'],
      dokuart:['Alltagsorganisation & praktische Unterstützung','Anträge, Verfahren & Rechtliches','Arbeit, Beschäftigung, Bildung & Teilhabe','Beratung, Abstimmung & Hilfeplanung','Betreuungsspezifischer Vorgang','Dokumenten- und Aktenbearbeitung','Finanzen, Vermögen & Schulden','Gesundheit, Pflege & Rehabilitation','Kommunikation & Kontakt','Kontrolle, Prüfung & Nachverfolgung','Wohnen, Aufenthalt & Unterbringung','Vorsorge, Nachlass & Sterbeangelegenheiten','Büroorganisation / interne Bearbeitung','Sonstiger Vorgang'],
      dokuakteur:['Betreute Person','Betreutes Paar','Familie / Angehörige','Ehepartner:in / Lebenspartner:in','Partnerperson','Eltern','Kinder','Geschwister','Enkel / Enkelin','Nachbar:in','Freund:in / Bekannte:r','Vertrauensperson','Bevollmächtigte:r / Vorsorgebevollmächtigte:r','Betreuungsgericht (Amtsgericht)','Betreuungsbehörde','Richter:in','Rechtspfleger:in','Verfahrenspfleger:in','Sachverständige:r','Gerichtsvollzieher:in','Staatsanwaltschaft','Polizei','Ordnungsamt','Justizvollzugsanstalt','Rechtsanwält:in / Notar:in','Jobcenter','Agentur für Arbeit','Sozialamt / Hilfe zur Pflege','Grundsicherungsamt','Wohngeldstelle','Familienkasse','Rentenversicherung / DRV','Versorgungsamt / Schwerbehindertenrecht','Integrationsamt','Ausländerbehörde','Bürgerbüro / Meldebehörde','Wohnungsamt','Kfz-Zulassungsstelle','Führerscheinstelle','Finanzamt','Krankenkasse / Pflegekasse','Hausärzt:in','Fachärzt:innen','Psychiater:in / Psychotherapeut:in','Therapeut:innen (Physio / Ergo / Logo)','Krankenhaus, Klinik, Psychiatrie','Sozialpsychiatrischer Dienst','Medizinischer Dienst','Apotheke','Sanitätshaus','Rettungsdienst / Krankentransport','Ambulanter Pflegedienst','Stationäre Pflegeeinrichtung / Wohnheim','Pflegeeinrichtung','Tagespflege','Pflegeberatung / Pflegestützpunkt','Sozialdienst Klinik/Einrichtung','Eingliederungshilfe / Assistenzdienst','Hospiz- / Palliativdienst','Vermieter:in / Wohnungsunternehmen / Hausverwaltung','Wohnheim / Einrichtung','Energieversorger','Wasser- / Abwasserbetrieb','Telefon- / Internet-Dienstleister','Rundfunkbeitrag','Abfallwirtschaft','Umzugsunternehmen','Entrümpelung / Haushaltsauflösung','Schlüsseldienst','Handwerker:in / Reparaturdienst','Bank / Sparkasse','Versicherung','Zusatzversorgung','Inkassounternehmen / Gläubiger','Schuldnerberatung','Steuerberatung','Finanzdienstleister / Vermögensverwaltung','Bestattungsvorsorge / Sterbegeldversicherung','Arbeitgeber:in / Ausbildungsbetrieb','Schule / Bildungsträger','Werkstatt für behinderte Menschen','Tagesstruktur / Beschäftigungsträger','Integrationsfachdienst','Reha-Träger','Teilhabeassistenz / Schulbegleitung','Bestattungsunternehmen','Friedhofsverwaltung','Standesamt','Nachlassgericht','Erb:innen / Nachlassbeteiligte','Vorsorgeregister / Vorsorgedokumente','Betreuungsbüro / Sachbearbeitung','Berufsbetreuer:in','Mitarbeitende / Vertretung','Buchhaltung / Büroservice','Externe Dienstleister','Betreuungsverein','Ehrenamtliche Begleitung','Sonstige','Unbekannt / noch zu klären'],
      dokudetail:['Telefonat geführt','Rückruf erbeten','Rückruf erfolgt','Nachricht hinterlassen','E-Mail eingegangen','E-Mail gesendet','Brief eingegangen','Brief versendet','Fax eingegangen','Fax versendet','eBO-Nachricht eingegangen','eBO-Nachricht versendet','beA-Nachricht eingegangen','beA-Nachricht versendet','Gespräch geführt','Krisengespräch geführt','Hausbesuch durchgeführt','Einrichtungsbesuch durchgeführt','Helferkonferenz / Fallbesprechung durchgeführt','Termin vereinbart','Termin wahrgenommen','Termin abgesagt','Antrag vorbereitet','Antrag gestellt','Weiterbewilligungsantrag gestellt','Kostenübernahme beantragt','Unterlagen angefordert','Unterlagen eingereicht','Rückfrage beantwortet','Bescheid erhalten','Bewilligung erhalten','Ablehnung erhalten','Widerspruch eingelegt','Klage / gerichtlicher Antrag eingereicht','Stellungnahme abgegeben','Anhörung wahrgenommen','Genehmigung beantragt','Genehmigung erhalten','Frist notiert','Dokument geprüft','Dokument abgelegt','Dokument versendet','Formular ausgefüllt','Unterlagen sortiert','Akteneinsicht beantragt','Akteneinsicht genommen','Scan / OCR ausgewertet','KI-Auswertung geprüft','Zahlung veranlasst','Zahlung geprüft','Rechnung geprüft','Mahnung geprüft','Kontoauszug geprüft','Dauerauftrag eingerichtet','Dauerauftrag geändert','Bargeld / Taschengeld verwaltet','Vermögensverzeichnis aktualisiert','Schuldenstand geklärt','Ratenzahlung vereinbart','Ratenzahlung geprüft','Forderung bestritten','Arzttermin vereinbart','Arzttermin wahrgenommen','Krankenhausaufnahme','Krankenhausentlassung','Sozialbericht / Entlassplan angefordert','Pflegegrad beantragt','Pflegegradbescheid geprüft','Pflegeberatung kontaktiert','Medikamentenplan aktualisiert','Schweigepflichtentbindung eingeholt','Hilfsmittel beantragt','Hilfsmittelrezept weitergeleitet','Reha / Therapie geklärt','Mietangelegenheit geklärt','Wohnungsbesichtigung durchgeführt','Wohnungsübergabe durchgeführt','Umzug organisiert','Kündigung erhalten','Kündigung geprüft','Kündigung versendet','Nebenkostenabrechnung geprüft','Energieversorgung geklärt','Rundfunkbeitrag geklärt','Reparatur / Handwerker organisiert','Unterbringung / Heimaufnahme geklärt','Fallbesprechung durchgeführt','Bericht vorbereitet','Anfangsbericht erstellt','Jahresbericht erstellt','Rechnungslegung vorbereitet','Aktennotiz erstellt','Wiedervorlage angelegt','Aufgabe angelegt','Kalendereintrag angelegt','Bestattungsvorsorge geklärt','Patientenverfügung geprüft','Vorsorgevollmacht geprüft','Standesamt informiert','Nachlassgericht informiert','Sterbefallmeldung veranlasst','Nachlassangelegenheit geklärt','Sonstiger Vorgang'],
      dokukontakt:['persönlich','persönlich (Betreuungsbüro)','persönlich (Hausbesuch)','persönlich (Einrichtung / Klinik)','persönlich (Gericht / Behörde)','Vor-Ort-Termin','Behördentermin','Gerichtstermin','Helferkonferenz / Fallbesprechung','Video- / Online-Termin','telefonisch','Rückruf','Sprachnachricht / Mailbox','Messenger / Chat','Schriftlich (Brief)','Schriftlich (Fax)','Schriftlich (Brief, Fax)','Schriftlich (E-Mail)','E-Mail','eBO','beA / besonderes elektronisches Anwaltspostfach','Postzustellungsurkunde / förmliche Zustellung','Aktenvermerk / intern','Dokumentenversand','über Dritte','Sonstiges'],
      dokumenttyp:['Freidokument','Betreuungsanzeige','Bank-Betreuungsanzeige (Kontoumstellung)','Behörden-Mitteilung','Post-Nachsendeauftrag','Widerspruch','Antrag','Anfangsbericht','Vermögensverzeichnis','Selbstverwaltungserklärung','Schweigepflichtentbindung','Rentenantrag DRV','Wohngeldantrag','Mietbescheinigung','Erstantrag Schwerbehinderung','Hauptantrag Grundsicherung SGB XII'],
      hkart:['einnahme','ausgabe'],
      recur:['keine','täglich','wöchentlich','14-täglich','monatlich','jährlich'],
      priority:['niedrig','normal','hoch']
    }
  };
  [
    'Kalendereintrag verstrichen','Aufgabe erledigt','Frist erledigt','Bericht versendet',
    'Genehmigung angelegt','Genehmigung bearbeitet','Überweisung angelegt',
    'Bareinzahlung gebucht','Barauszahlung gebucht'
  ].forEach(function(v){
    var list=SUGGESTION_DEFAULTS_V1.ci.dokudetail;
    if(list.indexOf(v)<0)list.push(v);
  });
  const STAMMDATEN_SUGGEST_STATIC_V160={
    /* v162 - KERN DES FEHLERS „Feld mit Vorschlagsliste ist leer": STAMMDATEN_SUGGEST_MAP_V160 weiter
       unten verdrahtet Felder auf semantische Schlüssel (titel, nationalitaet, plz, ort, land, anrede,
       religion, geschlecht, familienstand, vorwahl_*). Werte dafür sollten AUSSCHLIESSLICH aus der
       Excel-Datenprüfung kommen - die Vorlage liefert aber seit Langem keine x14:dataValidations mehr
       (in Stammdaten_blank.xlsx: 0 in allen 11 Blättern). Ergebnis: der Schlüssel
       sd_<key> entstand nie, deshalb kannte ihn auch der Admin-Katalog nicht, deshalb war das Feld im
       Admin-Panel nicht einmal anlegbar - und blieb in der Oberfläche stumm („Kein Treffer"). Diese
       Tabelle ist die deklarierte Quelle: was hier steht, existiert als Schlüssel, ist im Admin-Panel
       pflegbar und wird von einem Excel-Import weiterhin überstimmt ({...STATIC,...suggestions}).
       Werte bewusst aus bereits im Haus vorhandenen, kuratierten Listen - nichts erfunden. */
    anrede:SUGGESTION_DEFAULTS_V1.ci.anrede,
    titel:((window.__addressbookRefLists||{}).titel||SUGGESTION_DEFAULTS_V1.ci.titel),
    geschlecht:SUGGESTION_DEFAULTS_V1.ci.geschlecht,
    familienstand:SUGGESTION_DEFAULTS_V1.ci.familienstand,
    nationalitaet:SUGGESTION_DEFAULTS_V1.ci.nationalitaet,
    land:SUGGESTION_DEFAULTS_V1.ci.land,
    religion:SUGGESTION_DEFAULTS_V1.ci.religion,
    vorwahl_festnetz:((window.__addressbookRefLists||{}).vorwahl_festnetz||[]),
    vorwahl_mobil:((window.__addressbookRefLists||{}).vorwahl_mobil||[]),
    /* v256: Die aktuelle Blankvorlage enthält die kanonischen Hausnummern weiterhin im Datenblatt
       (Daten!AB2:AB501 = 1 bis 500), aber ohne x14-Verknüpfung erreicht der Importparser sie nicht.
       Deshalb sind Hausnummer und Hausbuchstabe hier first-class Softwarevorgaben. Damit existieren
       sd_hausnummer/sd_hausbuchstabe bei jedem Start, sind im serverseitigen Bürokatalog pflegbar
       und können von sämtlichen Anschriftenmasken über denselben wirksamen Schlüssel gelesen werden. */
    hausnummer:Array.from({length:500},(_,i)=>String(i+1)),
    hausbuchstabe:((window.__addressbookRefLists||{}).hausbuchstabe||[]),
    /* Allgemeiner, serverseitig pflegbarer Katalog für Einrichtungen in Fallstammdaten,
       Wohnen und sozialem Netzwerk. Konkrete Namen werden aus dem Fallbestand ergänzt; die
       Büro-Adressbuch-Liste ba_institution bleibt bewusst nur bei echten Bürokontakten. */
    institution:[],
    /* Eigener wohnfachlicher Katalog. Er enthält bewusst nur geeignete Einrichtungs- und
       Wohnformbezeichnungen – keine Gerichte, Banken, Arztpraxen, Leistungsträger oder
       Vermieter. Konkrete, bereits gespeicherte Einrichtungsnamen werden weiter unten
       ergänzt; über suggestion_registry bleibt die Liste büroweit pflegbar. */
    wohneinrichtung:[
      'Ambulant betreute Wohnform',
      'Betreutes Einzelwohnen',
      'Betreutes Wohnen',
      'Besondere Wohnform / Eingliederungshilfe',
      'Frauenhaus / Schutzunterkunft',
      'Forensische Einrichtung / Maßregelvollzug',
      'Justizvollzugsanstalt',
      'Krankenhaus / Klinik',
      'Kurzzeitpflegeeinrichtung',
      'Notunterkunft / Obdachlosenunterkunft',
      'Pflegeheim / stationäre Pflegeeinrichtung',
      'Psychiatrische Einrichtung',
      'Rehabilitations- / Therapieeinrichtung',
      'Seniorenheim',
      'Wohnheim',
      'Wohngruppe / Wohngemeinschaft'
    ],
    blutgruppe:SUGGESTION_DEFAULTS_V1.ci.blutgruppe,
    /* v165: PLZ und Ort stehen hier weiterhin LEER - aber nicht mehr, weil sie leer bleiben sollen.
       Der Nutzer hat widersprochen („PLZ Gericht soll ebenso alle Postleitzahlen enthalten als
       Vorschlag wie die anderen Postleitzahlen-Felder auch!"). Gefüllt werden sie am Ende von
       inbox-script-v1 aus INBOX_DATEN_FALLBACK - der Konstante, aus der auch der Posteingang liest.
       Sie hier zu wiederholen wäre eine zweite Kopie und ein zweiter Pflegeort; die Konstante ist
       von diesem Baustein aus ohnehin nicht erreichbar (anderer Block, läuft später).
       Die Schlüssel bleiben deklariert, damit die Felder im Admin-Panel erscheinen und ein Büro
       dort kürzen oder eigene Gerichts-/Behördenorte ergänzen kann. */
    plz:[],
    ort:[],
    benefits_kategorie:['Leistung nach dem SGB','Wohngeld','Arbeitgeber','Sonstiges'],
    // sgb_grundlage/sgb_leistung HABEN eine Excel-Datenprüfung (01 - Stammdaten B32:B37 → Daten!A102:A108
    // bzw. C32:C37 → Daten!A172:A233), landeten aber nur dann in __stammdatenSuggestions, wenn in DERSELBEN
    // Sitzung eine Mappe über importMaster gelesen wurde – die Vorschläge überleben kein Neuladen. Ohne
    // Import blieben „Leistung"/„Rechtsgrundlage" daher überall leer (Nutzerfund im Posteingang; im
    // Stammdaten-Menü genauso). Werte 1:1 aus Vorlagen/Stammdaten-Vorlage.xlsx ausgelesen (inkl. der dort
    // enthaltenen SGB-Zwischenüberschriften), damit Fallback und Excel-Import identisch sind. Ein Import
    // gewinnt weiterhin: window.__stammdatenSuggestions={...STATIC,...suggestions}.
    sgb_grundlage:['II (2) - Bürgergeld, Grundsicherung für Arbeitsuchende','III (3) - Arbeitsförderung','V (5) - Gesetzliche Krankenversicherung','VI (6) - Gesetzliche Rentenversicherung','VIII (8) - Kinder- und Jugendhilfe','IX (9) - Rehabilitation und Teilhabe von Menschen mit Behinderungen','XII (12) - Sozialhilfe'],
    sgb_leistung:['SGB II','Bürgergeld','Regelbedarf','Mehrbedarf','Bedarf für Unterkunft und Heizung','Einmalbedarf','Leistungen für Bildung und Teilhabe','Leistungen für Eingliederung in Arbeit','Leistungen zur Teilhabe','SGB III','Arbeitslosengeld I','Teilarbeitslosengeld','Kurzarbeitergeld','Übergangsgeld','Insolvenzgeld','Berufsberatung / Vermittlungsleistungen','Leistungen zur Förderung der beruflichen Ausbildung','Leistungen zur beruflichen Weiterbildung','Leistungen zur Teilhabe am Arbeitsleben','Eingliederungszuschüsse an Arbeitgeber','Gründungszuschuss / Einstiegsgeld','SGB V','Förderung in Tageseinrichtungen und Kindertagespflege','Förderung von Kindern in Tageseinrichtungen und in Tagespflege','Angebote der Jugendarbeit und Jugendsozialarbeit','Hilfen zur Erziehung','Sozialpädagogische Familienhilfe','Erziehungsbeistand / Betreuungshelfer','Vollzeitpflege (Pflegefamilie)','Heimerziehung / sonstige betreute Wohnformen','Eingliederungshilfe für seelisch behinderte Kinder und Jugendliche','Hilfe für junge Volljährige (bis 21/27 Jahre)','Wirtschaftliche Jugendhilfe (Kostenübernahme für o.g. Hilfen)','SGB VI (Renten)','Altersrente','Erwerbsminderungsrente','Hinterbliebenenrente','Grundsicherung im Alter','Betriebliche Altersvorsorge / Betriebsrente','Riesterrente','sonstige Renten','SGB IX','Leistungen zur medizinischen Rehabilitation','Leistungen zur Teilhabe am Arbeitsleben (allgemein)','Leistungen zur Teilhabe an Bildung (schulische/hochschulische/berufliche Bildung)','Leistungen zur Sozialen Teilhabe (Wohnen, Freizeit, Mobilität, Assistenz)','Unterhaltssichernde und andere ergänzende Leistungen (z.B. Übergangsgeld, Reisekosten)','Eingliederungshilfe (Teil 2 SGB IX)','Leistungen zur medizinischen Rehabilitation im Rahmen der Eingliederungshilfe','Leistungen zur Teilhabe am Arbeitsleben (z.B. Budget für Arbeit, Budget für Ausbildung, WfbM)','Leistungen zur Teilhabe an Bildung (Schulbegleitung, besondere Ausbildungsstätten)','Leistungen zur Sozialen Teilhabe (Assistenzleistungen, Unterstütztes Wohnen, Freizeitbegleitung)','Persönliches Budget','SGB XII','Hilfe zum Lebensunterhalt','Grundsicherung im Alter und bei Erwerbsminderung','Hilfen zur Gesundheit','Eingliederungshilfe für Menschen mit Behinderungen','Hilfe zur Pflege','Hilfe zur Überwindung besonderer sozialer Schwierigkeiten','Hilfe in anderen Lebenslagen','Einmalige Leistungen / Beihilfen in besonderen Lebenslagen'],
    merkzeichen:SUGGESTION_DEFAULTS_V1.merkzeichen,
    unterkunftsart:['Eigene Wohnung (zur Miete)','Eigentumswohnung / Eigenheim','Wohnheim','Pflegeheim','Seniorenheim','Betreutes Wohnen','Wohngemeinschaft','Bei Angehörigen','Klinik / Krankenhaus','Forensik / Maßregelvollzug','Justizvollzugsanstalt','Obdachlos / ohne festen Wohnsitz'],
    heizung:['Zentralheizung','Gasheizung','Ölheizung','Fernwärme','Nachtspeicherheizung (Strom)','Wärmepumpe','Holz- / Pelletheizung','Kohleofen','Etagenheizung'],
    warmwasser:['Zentral (über Heizung)','Durchlauferhitzer','Warmwasserboiler','Gastherme','Solarthermie'],
    versicherungsart:['Krankenversicherung','Pflegeversicherung','Rentenversicherung','Haftpflichtversicherung','Hausratversicherung','Unfallversicherung','Rechtsschutzversicherung','Sterbegeldversicherung','Lebensversicherung','Kfz-Versicherung','Berufsunfähigkeitsversicherung'],
    kontoart:['Girokonto','Basiskonto','Pfändungsschutzkonto (P-Konto)','Sparkonto / Sparbuch','Tagesgeldkonto','Festgeldkonto','Anderkonto','Bausparvertrag','Wertpapierdepot','Verrechnungskonto'],
    verfuegungsart:['Taschengeld','Wochengeld','Monatsgeld','Barbetrag','Bekleidungsgeld'],
    verfuegungsweg:['Barauszahlung','Überweisung','Dauerauftrag','Bar an die Einrichtung','Bar an die betreute Person','per Scheck','über das Pflegepersonal'],
    status_sozialesnetzwerk:['Aktiv','Beendet','Verstorben','Kontakt abgebrochen','Unbekannt verzogen'],
    vorsorgestatus:['Vorhanden','Nicht vorhanden','In Vorbereitung','Hinterlegt','Beim Notar hinterlegt','Im Zentralen Vorsorgeregister eingetragen','Widerrufen','Unbekannt'],
    pflegegrad:['Pflegegrad 1','Pflegegrad 2','Pflegegrad 3','Pflegegrad 4','Pflegegrad 5','Kein Pflegegrad','Antrag gestellt'],
    gdb:SUGGESTION_DEFAULTS_V1.gdb,
    wertmarke:['Vorhanden','Nicht vorhanden','Beantragt','Eigenanteil gezahlt','Unentgeltlich (Befreiung)'],
    idart:SUGGESTION_DEFAULTS_V1.idart,
    idstatus:SUGGESTION_DEFAULTS_V1.idstatus,
    aufenthaltsstatus:SUGGESTION_DEFAULTS_V1.aufenthaltsstatus,
    beitragsstatus:SUGGESTION_DEFAULTS_V1.beitragsstatus,
    aufgabenkreis:['Aufenthaltsbestimmung','Entscheidung über die Unterbringung','Entscheidung über freiheitsentziehende Maßnahmen','Gesundheitssorge','Heimangelegenheiten','Organisation der ambulanten Versorgung','Post- und Fernmeldeangelegenheiten','Vermögenssorge','Vertretung gegenüber Institutionen','Wohnungsangelegenheiten','Behördenangelegenheiten','Sozialleistungsangelegenheiten','Rentenangelegenheiten','Schuldenregulierung','Geltendmachung von Ansprüchen','Erbschaftsangelegenheiten'],
    rolle:['Angehörige/r','Ehepartner/in','Kind','Elternteil','Geschwister','Enkelkind','Sonstige/r Verwandte/r','Bevollmächtigte/r','Gesetzliche/r Betreuer/in','Freund/in','Bekannte/r','Nachbar/in','Arzt/Ärztin','Pflegedienst','Einrichtung / Heim','Bezugsperson (Einrichtung)','Sozialdienst','Rechtsanwalt/Rechtsanwältin','Notar/in','Behörde','Vermieter/in','Kontaktperson','Sonstige'],
    rollendetail:['Sohn','Tochter','Ehefrau','Ehemann','Lebenspartner/in','Mutter','Vater','Bruder','Schwester','Enkel','Enkelin','Nichte','Neffe','Cousin','Cousine','Schwiegersohn','Schwiegertochter','Schwager','Schwägerin','Hausarzt','Facharzt','Betreuer/in','Heimleitung','Wohnbereichsleitung','Bezugspflegekraft']
  };
  window.__stammdatenSuggestions={...STAMMDATEN_SUGGEST_STATIC_V160};

  async function stammdatenBuildSuggestions(){
    try{
      if(!parsedMasterArchive?.archive)return;
      const stSh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('01 - Stammdaten'));
      const datenSh=parsedMasterArchive.sheets.find(x=>norm(x.name)===norm('Daten'));
      if(!stSh?.path||!datenSh)return;
      const source=await parsedMasterArchive.archive.read(stSh.path);if(!source)return;
      const text=new TextDecoder('utf-8').decode(source);
      const block=/<x14:dataValidations[\s\S]*?<\/x14:dataValidations>/.exec(text);
      if(!block)return;
      const pairs=[...block[0].matchAll(/<x14:dataValidation[^>]*>[\s\S]*?<xm:f>([^<]+)<\/xm:f>[\s\S]*?<xm:sqref>([^<]+)<\/xm:sqref>/g)];
      const datenRows=await XLSX.sheet(parsedMasterArchive,datenSh);
      const valueCache={};
      function valuesForFormula(formula){
        if(valueCache[formula])return valueCache[formula];
        const fm=/Daten!\$([A-Z]+)\$(\d+):\$([A-Z]+)\$(\d+)/.exec(formula);
        if(!fm){valueCache[formula]=[];return valueCache[formula]}
        const colIdx=colLettersToNumberV160(fm[1])-1,startRow=+fm[2]-1,endRow=+fm[4]-1;
        const vals=[];
        for(let r=startRow;r<=endRow&&r<datenRows.length;r++){
          const v=datenRows[r]?.[colIdx];
          if(v!==undefined&&v!==null&&String(v).trim())vals.push(String(v).trim());
        }
        valueCache[formula]=vals;
        return vals;
      }
      const bySqref={};
      for(const [,formula,sqref] of pairs)bySqref[sqref.trim()]=valuesForFormula(formula.trim());
      const suggestions={};
      for(const [tokens,key] of SUGGEST_SQREF_GROUPS_V160){
        for(const [sqref,vals] of Object.entries(bySqref)){
          const sqrefTokens=sqref.split(/\s+/);
          if(tokens.some(t=>sqrefTokens.includes(t)))suggestions[key]=(suggestions[key]||[]).concat(vals);
        }
      }
      for(const key of Object.keys(suggestions)){
        suggestions[key]=[...new Set(suggestions[key])];
        if(STAMMDATEN_SUGGEST_EXCLUDE_V160[key])suggestions[key]=suggestions[key].filter(v=>!STAMMDATEN_SUGGEST_EXCLUDE_V160[key].includes(v));
      }
      // Leere Excel-Ergebnisse verwerfen, damit für diese Felder die statische Fallback-Liste greift
      // (sonst würde ein leeres Array die Fallback-Werte überschreiben → „Kein Treffer").
      for(const key of Object.keys(suggestions)){if(!Array.isArray(suggestions[key])||!suggestions[key].length)delete suggestions[key];}
      window.__stammdatenSuggestions={...STAMMDATEN_SUGGEST_STATIC_V160,...suggestions};
      stammdatenSyncFinCombo();
      /* v165 - GEMESSENE LUECKE (r2_excelrunde, 4 ROT): die Zeile darueber ERSETZT das ganze Objekt.
         Die typabhaengige Statusbox der Ausweistabelle (identifiersStatusKeyV160) liest aus
         window.__stammdatenSuggestions[idart|idstatus|aufenthaltsstatus|beitragsstatus] - und genau
         diese vier Schluessel veroeffentlicht ausschliesslich registry.apply(). Nach einem Import der
         Stammdaten-Vorlage standen dort deshalb wieder die Softwarevorgaben, und NICHTS holte den
         Buerostand zurueck: kein Zeitgeber, kein Feldanfassen, kein Modul-, Fall- oder Tabwechsel,
         nicht einmal das Admin-Panel (load() kehrt frueh zurueck) - nur ein apply().
         stammdatenSyncFinCombo() allein genuegt nicht: es schreibt die ANZEIGETABELLE
         (__finComboData), nicht den Veroeffentlichungskanal. Die Trennung der beiden bleibt heil -
         apply() ist die einzige Stelle, die die Anzeigetabelle bauartgemaess beschreiben DARF, und
         waehrend eines Einsammel-Durchlaufs kehrt es von selbst frueh zurueck (if(collecting)return).
         Der frisch importierte Excel-Stand geht nicht verloren: collectDefaults()/registerStammdaten()
         nimmt ihn als neue Softwarevorgabe auf; ein Buero-Override behaelt Vorrang. */
      try{const R=window.__suggestionRegistry;if(R&&typeof R.apply==='function')R.apply();}catch(_e){}
    }catch(error){console.warn('Auswahllisten aus der Excel-Datei konnten nicht geladen werden.',error)}
  }
  // Nutzerwunsch: für die Stammdaten-Felder das neue Combobox-Panel (fincombo) statt der schlichten
  // Vorschlagsbox nutzen. Dazu die Excel-Wertelisten unter „sd_<key>" in den fincombo-Datenspeicher
  // spiegeln (Format [[Gruppenname, [Werte]]] – leerer Gruppenname = keine Überschrift).
  function institutionValuesV256(base){
    const out=[],seen=new Set(),add=v=>{v=String(v==null?'':v).trim();const n=v.toLocaleLowerCase('de');if(v&&!seen.has(n)){seen.add(n);out.push(v)}};
    (base||[]).forEach(add);
    const addCase=cd=>{if(!cd||typeof cd!=='object')return;add(cd.person?.institution);add(cd.accommodation?.institution);add(cd.accommodation?.currentResidence?.institution);(cd.socialNetwork||[]).forEach(x=>add(x?.institution));(cd.contacts||[]).forEach(x=>add(x?.institution));(cd.benefits||[]).forEach(x=>add(x?.provider));(cd.insurances||[]).forEach(x=>add(x?.institution));(cd.banks||[]).forEach(x=>{add(x?.institution);add(x?.bankName)});(cd.fristen||[]).forEach(x=>add(x?.institution));(cd.livelihood?.income||[]).forEach(x=>add(x?.provider));['begin','end','debtsBegin','debtsEnd'].forEach(k=>(cd.assets?.[k]||[]).forEach(x=>add(x?.institution)));};
    try{addCase(state?.caseData)}catch(_e){}
    try{for(const entry of (window.__onlineCaseCache?.values?.()||[])){const cd=entry?.state?.caseData||entry?.caseData||entry?.state||entry;addCase(cd)}}catch(_e){}
    try{((typeof window.__baWideRows==='function'&&window.__baWideRows())||[]).forEach(x=>add(x?.institution))}catch(_e){}
    return out.sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));
  }
  function residentialInstitutionValuesV258(base){
    const out=[],seen=new Set(),add=v=>{v=String(v==null?'':v).trim();const n=v.toLocaleLowerCase('de');if(v&&!seen.has(n)){seen.add(n);out.push(v)}};
    (base||[]).forEach(add);
    const active=row=>{const status=String(row?.status||'').trim().toLocaleLowerCase('de');return !status||['aktiv','active','beabsichtigt','geplant','vorhanden'].includes(status)};
    /* Nur Rollen/Details, die die Institution tatsächlich als aktuellen Wohn- oder
       Unterbringungsort qualifizieren. Vermieter/Hausverwaltung reichen bewusst nicht aus:
       deren Name ist keine Wohneinrichtung und gehört daher nicht in dieses Feld. Ebenso
       werden allgemeine Krankenhaus-/Reha-Kontakte nicht allein wegen ihrer medizinischen
       Rolle zu einem Aufenthaltsort; nach tatsächlicher Übernahme stehen sie als gespeicherte
       currentResidence.institution automatisch im Katalog. */
    const residential=row=>{
      const role=String(row?.role||'').trim(),category=String(row?._category||row?.category||'').trim();
      const description=[role,row?.detail,row?.roleDetail,row?.contactClass].filter(Boolean).join(' ');
      /* Einrichtungsträger ist im zentralen Unterkunftskatalog bereits eine eindeutige
         Wohnrolle. Büro-Kontakte speichern derzeit nicht immer eine _category; die eindeutige
         Rolle muss deshalb auch ohne dieses zusätzliche Merkmal genügen. */
      const explicitlyResidential=/einrichtungstr[aä]ger|station[aä]re pflegeeinrichtung\s*\/\s*wohnheim|wohnheim\s*\/\s*einrichtung|einrichtung\s*\/\s*heim|pflegeheim|pflegeeinrichtung|seniorenheim|heimleitung|wohnbereichsleitung|bezugspflege|betreutes wohnen|besondere wohnform|wohngruppe|wohngemeinschaft|station[aä]re unterbringung|geschlossene wohnform/i.test(description);
      const accommodationProvider=/^unterkunft$/i.test(category)&&/einrichtungstr[aä]ger|wohnheim|pflegeheim|pflegeeinrichtung|seniorenheim|betreutes wohnen|besondere wohnform|wohngruppe|station[aä]re unterbringung/i.test(description);
      const inpatientCare=/^(station[aä]re pflege|kurzzeitpflege|nachtpflege)$/i.test(role);
      return explicitlyResidential||accommodationProvider||inpatientCare;
    };
    const addRows=rows=>(Array.isArray(rows)?rows:[]).forEach(row=>{if(row&&active(row)&&residential(row))add(row.institution)});
    const addCase=cd=>{
      if(!cd||typeof cd!=='object')return;
      add(cd.accommodation?.institution);
      add(cd.accommodation?.currentResidence?.institution);
      addRows(cd.contacts);
      addRows(cd.socialNetwork);
    };
    try{addCase(state?.caseData)}catch(_e){}
    try{
      const registry=window.caseRegistry||[];
      for(const entry of (Array.isArray(registry)?registry:Object.values(registry))){addCase(entry?.state?.caseData||entry?.caseData||entry?.state||entry)}
    }catch(_e){}
    try{
      for(const entry of (window.__onlineCaseCache?.values?.()||[])){
        const cd=entry?.data?.stammdaten||entry?.state?.caseData||entry?.caseData||entry?.state||entry;
        addCase(cd);addRows(entry?.data?.contacts);
      }
    }catch(_e){}
    try{addRows((typeof window.__baWideRows==='function'&&window.__baWideRows())||[])}catch(_e){}
    return out.sort((a,b)=>a.localeCompare(b,'de',{sensitivity:'base'}));
  }
  function stammdatenSyncFinCombo(){
    try{
      if(!window.__finComboData)return;
      const s=window.__stammdatenSuggestions||{};
      /* v162 VORRANGREGEL (gemessener Befund: ein im Admin gepflegter Wert war nach dem nächsten
         Fall-Render wieder die Softwarevorgabe). Diese Funktion schrieb bedingungslos. Während die
         Registry ihre Standardvorgaben einsammelt (mayOverwrite -> collecting) bleibt das Schreiben
         erlaubt - genau dafür ist der Durchlauf da. Danach gilt: Büro-Override schlägt Vorgabe.
         Vorbild ist der doku_*-Pfad (ensureCombo = nur-wenn-leer), der deshalb als einziger die
         Server-Runde überlebt hat. */
      const R=window.__suggestionRegistry;
      const darf=k=>!(R&&typeof R.mayOverwrite==='function')||R.mayOverwrite(k);
      for(const key of Object.keys(s)){
        if(!darf('sd_'+key))continue;
        const vals=key==='institution'?institutionValuesV256(s[key]):key==='wohneinrichtung'?residentialInstitutionValuesV258(s[key]):(s[key]||[]);
        window.__finComboData['sd_'+key]=vals.length?[['',vals]]:[];
      }
    }catch(_e){}
  }
  window.__stammdatenSyncFinCombo=stammdatenSyncFinCombo;
  window.__buildStammdatenSuggestions=stammdatenBuildSuggestions;
  function colLettersToNumberV160(ref){let n=0;for(const ch of String(ref||'').toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n}

  function stammdatenFilterSuggest(list,query){
    const q=norm(query);
    if(!q)return list.slice(0,20);
    return list.filter(v=>norm(v).includes(q)).slice(0,20);
  }
  /* Eine einzige, wiederverwendete Box für alle Felder (statt pro Feld eine eigene) – sonst
     würde bei jedem Neu-Rendern von #caseReview eine weitere, verwaiste Box im <body> hängen
     bleiben, da die zugehörigen alten Eingabefelder beim nächsten Render ersetzt werden. */
  let stammdatenSuggestBoxV160=null,stammdatenSuggestActiveEl=null;
  function stammdatenSuggestBox(){
    if(stammdatenSuggestBoxV160)return stammdatenSuggestBoxV160;
    const box=document.createElement('div');
    box.className='stammdaten-suggest-box';
    box.style.display='none';
    document.body.appendChild(box);
    box.addEventListener('mousedown',e=>{
      const item=e.target.closest('.stammdaten-suggest-item');if(!item||!stammdatenSuggestActiveEl)return;
      e.preventDefault();
      const el=stammdatenSuggestActiveEl;
      el.value=item.textContent;
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
      box.style.display='none';
    });
    window.addEventListener('scroll',()=>{if(box.style.display!=='none'&&stammdatenSuggestActiveEl)stammdatenSuggestPosition(box,stammdatenSuggestActiveEl)},true);
    stammdatenSuggestBoxV160=box;
    return box;
  }
  function stammdatenSuggestPosition(box,el){
    const r=el.getBoundingClientRect();
    box.style.left=`${r.left+window.scrollX}px`;
    box.style.top=`${r.bottom+window.scrollY+2}px`;
    box.style.width=`${Math.max(r.width,160)}px`;
  }
  function attachStammdatenSuggest(el,key){
    if(!el||el.dataset.suggestAttached)return;
    el.dataset.suggestAttached='1';
    el.setAttribute('autocomplete','off');
    function render(){
      const resolvedKey=typeof key==='function'?key(el):key;
      const list=resolvedKey?(window.__stammdatenSuggestions?.[resolvedKey]||[]):[];
      const box=stammdatenSuggestBox();
      if(!list.length){box.style.display='none';return}
      const matches=stammdatenFilterSuggest(list,el.value);
      if(!matches.length){box.style.display='none';return}
      stammdatenSuggestActiveEl=el;
      box.innerHTML=matches.map(v=>`<div class="stammdaten-suggest-item">${esc(v)}</div>`).join('');
      stammdatenSuggestPosition(box,el);
      box.style.display='block';
    }
    el.addEventListener('focus',render);
    el.addEventListener('input',render);
    el.addEventListener('blur',()=>setTimeout(()=>{
      if(stammdatenSuggestActiveEl===el){stammdatenSuggestBox().style.display='none';stammdatenSuggestActiveEl=null}
    },150));
  }

  /* Personenidentifikationsnummern: welche Status-Vorschläge sinnvoll sind, hängt vom Typ
     (Spalte "Art") derselben Tabellenzeile ab - z.B. "Aufenthaltstitel" hat andere gültige
     Status-Werte als "Beitragsservice"/"Sozialverwaltungsstelle". Bundespersonalausweis,
     Steuer-Id und RV-Nummer haben in der Vorlage keine eigene Status-Validierung. */
  function identifiersStatusKeyV160(el){
    const type=norm(el.closest('tr')?.querySelector('[data-array-prop-v156="type"]')?.value||'');
    if(type.includes('aufenthaltstitel')||type.includes('aufenthaltsgestattung')||type.includes('duldung'))return 'aufenthaltsstatus';
    if(type.includes('beitragsservice')||type.includes('sozialverwaltungsstelle'))return 'beitragsstatus';
    return 'idstatus';
  }
  const STAMMDATEN_SUGGEST_MAP_V160=[
    ['[data-casepath="person.salutation"]','anrede'],
    ['[data-casepath="person.title"]','titel'],
    ['[data-casepath="person.gender"]','geschlecht'],
    ['[data-casepath="person.maritalStatus"]','familienstand'],
    ['[data-casepath="person.nationality"]','nationalitaet'],
    ['[data-casepath="person.nationality2"]','nationalitaet'],
    ['[data-casepath="person.country"]','land'],
    ['[data-casepath="person.birthCountry"]','land'],
    ['[data-casepath="person.birthPlace"]','ort'],
    ['[data-casepath="person.houseNumber"]','hausnummer'],
    ['[data-casepath="person.institution"]','institution'],
    ['[data-casepath="person.houseLetter"]','hausbuchstabe'],
    ['[data-casepath="person.city"]','ort'],
    ['[data-casepath="person.postalCode"]','plz'],
    ['[data-casepath="person.religion"]','religion'],
    ['[data-casepath="care.authorityCity"]','ort'],
    ['[data-casepath="care.courtCity"]','ort'],
    ['[data-casepath="care.courtPostal"]','plz'],
    ['[data-casepath="care.authorityPostal"]','plz'],
    ['[data-mark-index-v156]','merkzeichen'],
    ['[data-casepath="health.disabilityDegree"]','gdb'],
    ['[data-casepath="health.careLevel"]','pflegegrad'],
    ['[data-casepath="health.valueStamp"]','wertmarke'],
    ['[data-casepath="accommodation.type"]','unterkunftsart'],
    ['[data-casepath="accommodation.heating"]','heizung'],
    ['[data-casepath="accommodation.hotWaterPreparation"]','warmwasser'],
    ['[data-array-path-v156="benefits"][data-array-prop-v156="category"]','benefits_kategorie'],
    ['[data-array-path-v156="benefits"][data-array-prop-v156="basis"]','sgb_grundlage'],
    ['[data-array-path-v156="benefits"][data-array-prop-v156="benefitName"]','sgb_leistung'],
    ['[data-array-path-v156="benefits"][data-array-prop-v156="provider"]','institution'],
    ['[data-array-path-v156="identifiers"][data-array-prop-v156="type"]','idart'],
    ['[data-array-path-v156="identifiers"][data-array-prop-v156="status"]',identifiersStatusKeyV160],
    ['[data-array-path-v156="insurances"][data-array-prop-v156="type"]','versicherungsart'],
    ['[data-array-path-v156="insurances"][data-array-prop-v156="institution"]','institution'],
    ['[data-array-path-v156="banks"][data-array-prop-v156="type"]','kontoart'],
    ['[data-array-path-v156="banks"][data-array-prop-v156="institution"]','institution'],
    ['[data-array-path-v156="assetManagement"][data-array-prop-v156="type"]','verfuegungsart'],
    ['[data-array-path-v156="assetManagement"][data-array-prop-v156="method"]','verfuegungsweg'],
    ['[data-casepath^="provisions."][data-casepath$=".status"]','vorsorgestatus'],
    ['.task-area-row input[type="text"]','aufgabenkreis'],
    ['#snRole','rolle'],['#snDetail','rollendetail'],['#snRelationshipCode','rollendetail'],['#snTitle','titel'],
    ['#snNationality','nationalitaet'],['#snBirthCountry','land'],['#snReligion','religion'],
    ['#snBirthPlace','ort'],['#snCity','ort'],['#snPostal','plz'],['#snStatus','status_sozialesnetzwerk'],
    ['#snPhoneArea','vorwahl_festnetz'],['#snMobileArea','vorwahl_mobil'],['#snFaxArea','vorwahl_festnetz'],
    // Nutzerfund: der Kontaktdaten-Editor der betroffenen Person ("Kontaktdaten der betroffenen Person
    // bearbeiten", personContactEditorHTML/pc*-Feld-IDs) hatte trotz identischer Excel-Datenvorgaben
    // (Land/Ort/PLZ/Vorwahlen) bisher keine einzige Vorschlagsliste - im Gegensatz zum inhaltlich
    // gleichartigen Soziales-Netzwerk-Editor (#sn*) direkt darüber in dieser Liste.
    ['#pcCountry','land'],['#pcCity','ort'],['#pcPostal','plz'],
    ['#pcLandlineArea','vorwahl_festnetz'],['#pcMobileArea','vorwahl_mobil'],['#pcFaxArea','vorwahl_festnetz']
  ];
  function enhanceStammdatenSuggestions(root){
    root=root||document;
    stammdatenSyncFinCombo();
    for(const [selector,key] of STAMMDATEN_SUGGEST_MAP_V160){
      root.querySelectorAll(selector).forEach(el=>{
        if(typeof key==='function'){
          // Dynamischer Schlüssel (Identifikationsnummern-Status je Zeile) -> klassische Vorschlagsbox.
          attachStammdatenSuggest(el,key);
        }else{
          // Nutzerwunsch: für alle übrigen Stammdaten-Felder das neue Combobox-Panel (fincombo).
          el.setAttribute('data-combo','sd_'+key);
          el.setAttribute('autocomplete','off');
        }
      });
    }
  }
  window.enhanceStammdatenSuggestions=enhanceStammdatenSuggestions;
  /* v162: welche Combobox-Schlüssel dieser Baustein ÜBERHAUPT anfragt. Das stand bisher nur implizit
     in der Zuordnungstabelle - die Registry konnte deshalb nicht bemerken, dass ein Feld einen
     Schlüssel sucht, den der Katalog gar nicht kennt. Genau diese Blindstelle ist der Grund, warum
     derselbe Fehler wiederholt zurückkam. window.__suggestionRegistry.selfCheck() liest das hier. */
  window.__stammdatenComboKeys=[...new Set(STAMMDATEN_SUGGEST_MAP_V160.filter(e=>typeof e[1]!=='function').map(e=>'sd_'+e[1]).concat('sd_wohneinrichtung'))];
  // Auch im Online-Modus aufrufbar machen (loadBlankTemplatesIntoArchives): dort wurde bisher nur
  // dokuBuildSuggestions() aufgebaut, NICHT die Stammdaten-Feldvorschläge - dadurch fehlten online
  // die Excel-Wertelisten (Ort/PLZ/Nationalität/Anrede/… – gemeldeter „nicht mehr alle Felder"-Fund).
  window.__buildStammdatenSuggestions=stammdatenBuildSuggestions;

  const oldRenderCaseReviewSuggestV160=window.renderCaseReview;
  if(typeof oldRenderCaseReviewSuggestV160==='function'){
    window.renderCaseReview=function(){
      const r=oldRenderCaseReviewSuggestV160.apply(this,arguments);
      setTimeout(()=>enhanceStammdatenSuggestions(document.getElementById('caseReview')),0);
      return r;
    };
    try{renderCaseReview=window.renderCaseReview}catch(_e){}
  }
  // Nutzerfund: „Merkzeichen hinzufügen" (und jedes andere renderCaseReview) klappte zuvor alle
  // manuell zugeklappten Cluster wieder auf und verschob die Seite – weil die <details> beim
  // Neu-Rendern auf ihren Default (open) zurücksprangen. Fix: vor jedem Re-Render den Auf-/Zu-Zustand
  // je Cluster sichern; clusterV156 liest ihn dann aus window.__masterClusterOpen.
  const oldRenderCaseReviewClusterSnap=window.renderCaseReview;
  if(typeof oldRenderCaseReviewClusterSnap==='function'){
    window.renderCaseReview=function(){
      try{const map=window.__masterClusterOpen=window.__masterClusterOpen||{};document.querySelectorAll('#caseReview details.master-cluster-v156[data-cluster-key]').forEach(d=>{map[d.getAttribute('data-cluster-key')]=d.open;});}catch(_e){}
      return oldRenderCaseReviewClusterSnap.apply(this,arguments);
    };
    try{renderCaseReview=window.renderCaseReview}catch(_e){}
  }
  const oldOpenSocialNetworkEditorSuggestV160=window.openSocialNetworkEditor;
  if(typeof oldOpenSocialNetworkEditorSuggestV160==='function'){
    window.openSocialNetworkEditor=function(){
      const r=oldOpenSocialNetworkEditorSuggestV160.apply(this,arguments);
      setTimeout(()=>enhanceStammdatenSuggestions(document.getElementById('modalBody')),0);
      return r;
    };
  }
  // Nutzerfund: openPersonContactEditor() ("Kontaktdaten der betroffenen Person bearbeiten") wurde
  // bisher nirgends mit enhanceStammdatenSuggestions() verdrahtet - exakt dasselbe, bereits etablierte
  // Nachruest-Muster wie beim Soziales-Netzwerk-Editor direkt darüber.
  const oldOpenPersonContactEditorSuggestV160=window.openPersonContactEditor;
  if(typeof oldOpenPersonContactEditorSuggestV160==='function'){
    window.openPersonContactEditor=function(){
      const r=oldOpenPersonContactEditorSuggestV160.apply(this,arguments);
      setTimeout(()=>enhanceStammdatenSuggestions(document.getElementById('modalBody')),0);
      return r;
    };
  }
  const oldImportMasterSuggestV160=window.importMaster;
  if(typeof oldImportMasterSuggestV160==='function'){
    window.importMaster=async function(){
      const r=await oldImportMasterSuggestV160.apply(this,arguments);
      await stammdatenBuildSuggestions();
      return r;
    };
    try{importMaster=window.importMaster}catch(_e){}
  }
})();
