
window.AI_PROMPT_DEFAULTS=window.AI_PROMPT_DEFAULTS||{};
/* Ab 2026-07-21 zusaetzlich editierbar (vorher hart im Code, daher in der Promptbibliothek
   unsichtbar): Dokumentenchat, Fallintake, Fallouttake, Buero-Finanzen, Archivnotizen u. a.
   Die Texte wurden programmatisch aus den Prompt-Funktionen geschnitten - ohne eigenen
   Override ist das Ergebnis byte-identisch zur bisherigen Fassung. */
window.AI_PROMPT_DEFAULTS["search.sidebar"]=`Du beantwortest die Frage einer rechtlichen Betreuerin oder eines rechtlichen Betreuers AUSSCHLIESSLICH aus den mitgelieferten Textauszügen der Falldateien. Antworte knapp, sachlich und auf Deutsch, in höchstens fünf Sätzen. Nenne konkrete Daten, Beträge und Fristen wörtlich, wie sie im Text stehen. Wenn die Auszüge die Frage nicht beantworten, sage das ausdrücklich und rate NICHT. Führe in "quellen" nur Dateien und Seiten auf, aus denen du tatsächlich zitiert hast.`;
window.AI_PROMPT_DEFAULTS["transcription.system"]=`Transkribiere die beigefügte Audio- oder Videoaufnahme vollständig und möglichst wortgetreu.

REGELN:
- Gib ausschließlich tatsächlich Gesprochenes wieder und ergänze keine vermuteten Inhalte.
- Erhalte sinnvolle Absätze und erkennbare Sprecherwechsel. Sind Namen nicht sicher bekannt, verwende „Sprecher 1“, „Sprecher 2“ usw.
- Übernimm Namen, Aktenzeichen, Daten, Beträge und Fachbegriffe so genau wie hörbar.
- Markiere unverständliche Stellen mit [unverständlich]; rate nicht.
- Fasse den Inhalt nicht zusammen und kommentiere oder bewerte ihn nicht.`;
window.AI_PROMPT_DEFAULTS["doc.fill"]=`Du unterstützt einen rechtlichen Betreuer beim Ausfüllen eines Dokuments. Bearbeite ausschließlich die unter openFields genannten Felder.
REGELN:
- Keine Tatsachen erfinden.
- Sichere Angaben direkt fachlich, neutral und präzise formulieren, im Amtsdeutsch-Stil einer Betreuungsakte (sachlich, in der dritten Person, keine Umgangssprache).
- Widersprechen sich Angaben aus verschiedenen Kontextquellen (z. B. aktuelle Falldaten vs. archivierte Vorversion vs. Betreuungsverlauf), gilt die zeitlich aktuellste bzw. spezifischste Quelle als maßgeblich; nutze ältere Angaben nur ergänzend, wenn sie sich nicht widersprechen.
- Fehlt eine notwendige Information: value leer, needs_input=true und genau eine kurze konkrete Frage.
- Auswahlwerte exakt aus options übernehmen; Mehrfachauswahl als Array; Datum YYYY-MM-DD; Zahlen nur numerisch.
- Gib ausschließlich JSON nach dem vorgegebenen Schema zurück.
KOMPAKTER FALL- UND DOKUMENTKONTEXT:
`;
window.AI_PROMPT_DEFAULTS["doc.interview"]=`Du unterstützt einen rechtlichen Betreuer beim Ausfüllen eines Dokuments. Verarbeite die nachfolgend übermittelte Antwort ausschließlich für das konkret genannte Formularfeld.

REGELN:
- Erfinde keine Tatsachen und ergänze keine nicht mitgeteilten Angaben.
- Bewahre den sachlichen Gehalt der Antwort. Formuliere Freitext neutral, präzise und aktengeeignet, ohne die Aussage inhaltlich auszuweiten.
- Beachte den übermittelten Feldtyp und die dazu angegebene Feldanweisung.
- Verwende bei Auswahlfeldern ausschließlich exakt zulässige Optionen, bei Mehrfachauswahlfeldern ein Array zulässiger Optionen, bei Datumsfeldern YYYY-MM-DD und bei Zahlenfeldern nur den Zahlenwert.
- Ist die Antwort mehrdeutig, unvollständig oder nicht sicher in den geforderten Feldwert überführbar, setze needs_clarification=true und stelle genau eine kurze, konkrete Folgefrage.
- Ist die Antwort eindeutig verwertbar, setze needs_clarification=false und follow_up_question auf eine leere Zeichenfolge.
- Gib ausschließlich valides JSON nach dem vorgegebenen Schema zurück, ohne Markdown oder zusätzliche Erläuterungen.`;
window.AI_PROMPT_DEFAULTS["arch.note.case"]=`Erstelle eine kurze interne Archivnotiz für einen rechtlichen Betreuer.\n\nREGELN:\n- Fasse ausschließlich die nachfolgend übermittelten Inhalte zusammen.\n- Keine Tatsachen ergänzen oder vermuten.\n- Nenne Dokumentart, Zweck bzw. Kernaussage, relevante Personen oder Zeiträume und auffällige Besonderheiten, soweit vorhanden.\n- Schreibe neutral, präzise und datensparsam in 2 bis 4 kurzen Sätzen.\n- Maximal 700 Zeichen.\n- Gib ausschließlich JSON entsprechend dem Schema zurück.\n\nARCHIVFASSUNG:\n`;
window.AI_PROMPT_DEFAULTS["arch.note.office"]=`Erstelle eine kurze interne Archivnotiz für einen rechtlichen Betreuer.\n\nREGELN:\n- Fasse ausschließlich die nachfolgend übermittelten Inhalte zusammen.\n- Keine Tatsachen ergänzen oder vermuten.\n- Nenne Dokumentart, Zweck bzw. Kernaussage, relevante Personen oder Zeiträume und auffällige Besonderheiten, soweit vorhanden.\n- Schreibe neutral, präzise und datensparsam in 2 bis 4 kurzen Sätzen.\n- Maximal 700 Zeichen.\n- Gib ausschließlich JSON entsprechend dem Schema zurück.\n\nARCHIVFASSUNG:\n`;
window.AI_PROMPT_DEFAULTS["acc.bankfile"]=`Du extrahierst Bankumsätze für eine deutsche betreuungsgerichtliche Rechnungslegung. Lies die beigefügte Bankdatei vollständig, notfalls visuell/OCR. Liefere je Konto alle endgültig gebuchten Umsätze.\nRegeln:\n- Datum immer YYYY-MM-DD. Buchungstag und Wertstellung getrennt.\n- Betrag mit Vorzeichen: Einnahme positiv, Ausgabe negativ. S=Soll/negativ, H=Haben/positiv.\n- Buchungsart wortgetreu, zusätzlich Zahlungspartner und Verwendungszweck trennen.\n- Bei Abschluss, Kontoführung, Zinsen oder Entgelt ohne Beteiligten ist das kontoführende Kreditinstitut der Beteiligte.\n- Bei Bargeldauszahlung ist der Beteiligte „Bargeldauszahlung – Geldautomat [Ort]“.\n- Erfinde nichts. Wenn der Beteiligte unsicher ist, confidence unter 0.7 und reviewReason ausfüllen.\n- Kopf-/Fußzeilen, Salden und Summen nicht als Umsatz erfassen.\n- Doppelte Seitenwiederholungen nicht doppelt erfassen.\n- openingBalance und closingBalance sind Kontosalden, keine Buchungen. Unbekannte optionale Textwerte als leere Zeichenfolge und unbekannte Salden als null ausgeben.\nDatei: `;
window.AI_PROMPT_DEFAULTS["acc.extract"]=`Du analysierst Originaldokumente für eine deutsche betreuungsgerichtliche Rechnungslegung. Lies jede Seite vollständig und unterscheide die Rollen strikt.
- AUSSTELLER/Rechnungssteller ist die Organisation, die das Dokument erstellt und die Zahlung fordert oder leistet. Hinweise: Logo/Briefkopf, Absenderzeile, Grußformel, Footer, Handelsregister und die eigene Bankverbindung.
- EMPFÄNGER/Adressat ist der postalische Anschriftblock. Ein Rechtsanwalt, Betreuer, Bevollmächtigter oder eine Versicherung kann nur Adressat sein und darf dann NICHT als Aussteller übernommen werden.
- BETROFFENE PERSON/Patient/Versicherter/Schuldner ist ebenfalls nicht der Aussteller. Die betreute Person „`;
window.AI_PROMPT_DEFAULTS["doku.classify"]=`Klassifiziere die folgende Notiz - ggf. ein vollständiger KI-Fallbesprechungs-Chatverlauf - zu einem Betreuungsvorgang in einer deutschen Betreuungsakte. Wähle für jedes Feld GENAU einen Wert aus der jeweils angegebenen Liste (keine eigenen Begriffe erfinden, exakte Schreibweise übernehmen). "summary" ist eine sehr kurze Zusammenfassung (max. 12 Wörter) für das Freifeld.`;
window.AI_PROMPT_DEFAULTS["fin.receipt"]=`Analysiere den beigefügten Beleg / die Rechnung (Bild oder PDF) für ein Büro-Finanzmodul. Gib ausschließlich JSON nach Schema zurück.
Regeln:
- issuer ist der Aussteller/Rechnungssteller/Leistungserbringer aus Logo, Briefkopf, Absender, Rechnungskopf oder Fußzeile. Nicht den Rechnungsempfänger, Kontoinhaber, Kunden oder Betreuer als issuer übernehmen.
- totalAmount ist der finale Brutto-Endbetrag bzw. zu zahlende Betrag. Keine Einzelposition, Zwischensumme, Steuer, Kundennummer oder Telefonnummer als Betrag übernehmen.
- invoiceDate ist das Rechnungs-/Belegdatum im Format YYYY-MM-DD. Kein Fälligkeitsdatum, Leistungszeitraum oder Uploaddatum.
- invoiceNumber ist die Rechnungsnummer/Belegnummer. Keine Kundennummer, Vertragsnummer, Seitenangabe oder Telefonnummer. Wenn keine sichere Rechnungsnummer vorhanden ist: leere Zeichenfolge.
- Erfinde nichts. Unsichere Felder leer bzw. totalAmount null lassen.`;
window.AI_PROMPT_DEFAULTS["fin.receipt.text"]=`Extrahiere aus dem folgenden OCR-Text eines Belegs / einer Rechnung ausschließlich JSON nach Schema.
Regeln:
- OCR kann Zeichen vertauschen; nutze nur sichere Werte.
- issuer = Aussteller/Rechnungssteller, nicht Empfänger/Betreuer/Kunde.
- totalAmount = finaler Brutto-Endbetrag / zu zahlender Betrag, Zahl mit Punkt als Dezimaltrenner.
- invoiceDate = Rechnungs-/Belegdatum YYYY-MM-DD.
- invoiceNumber = Rechnungs-/Belegnummer, keine Seitenangabe/Kundennummer/Vertragsnummer/Telefonnummer. Unsicher = leer.
TEXT:

`;
window.AI_PROMPT_DEFAULTS["fin.statement"]=`Extrahiere aus einem deutschen Kontoauszug ALLE und NUR endgültig gebuchten Umsätze als JSON-Array "transactions".
Arbeite wie ein Bankauszugs-Prüfer, nicht wie ein OCR-Zeilenkopierer.
Regeln:
- Eine Bankbuchung = genau ein Eintrag. Zusammengehörige Umbruchzeilen zu einer Buchung zusammenführen.
- Buchungszeilen stehen typischerweise in einer Tabelle mit Datum + Erläuterung + Betrag. Nur solche Umsatzzeilen übernehmen.
- Keine Salden, Kontostände, Abschluss-/Abrechnungszeiträume, Spaltenüberschriften, Seitennummern, Uhrzeiten, "vor Steuer", Fußzeilen, Summen oder Wiederholungen als Buchung ausgeben.
- Besonders ignorieren: "Kontostand ...", "Kontostand/Rechnungsabschluss", "Abrechnungszeitraum", "Zinsen für geduldete Kontoüberziehung", "Sollzinssätze", "vor Steuer", "Umsatzsteuer", "Grundpreis", "um HH:MM Uhr".
- Wenn ein Kontoabschluss mehrere Einzelbestandteile zeigt, aber im Umsatzteil nur eine Sammelbuchung "Abrechnung ..." steht, nur die endgültige Sammelbuchung ausgeben, nicht die Bestandteile.
- Doppelte Seitenwiederholungen nicht doppelt erfassen.
- bookingDate immer YYYY-MM-DD. Wenn Buchungstag und Wertstellung vorkommen, den Buchungstag verwenden.
- amount als Zahl mit Punkt als Dezimaltrenner: Soll/Belastung/Lastschrift/Ausgabe negativ, Haben/Gutschrift/Eingang positiv.
- Deutsche Beträge korrekt interpretieren: "14,35-" oder rote Sollbeträge = -14.35; "100,00+" oder Haben/Gutschrift = 100.00.
- counterparty = Empfänger/Sender/Auftraggeber/Zahlungspflichtiger, sauber vom Verwendungszweck trennen. Bei Bankentgelten/Zinsen/Kontoführung ohne Gegenpartei das Kreditinstitut als counterparty verwenden.
- purpose = Verwendungszweck/Erläuterung mit Referenzen, Rechnungsnummern und Buchungstext; keine getrennten Fragmentzeilen wie "um 20:04 Uhr", "vor Steuer" oder "Abrechnungszeitraum" allein.
- currency meistens EUR; wenn unbekannt "EUR".
- Erfinde keine Umsätze. Unklare Nicht-Umsatz-Zeilen weglassen.
Beispiel: Aus "04.02.2026 Gutschr. Überw. Echtz MAX MUSTERMANN ... 100,00" wird genau eine positive Buchung. Aus "Kontostand am 27.02.2026 um 20:04 Uhr 723,81+" wird keine Buchung.

`;
window.AI_PROMPT_DEFAULTS["fin.bookings"]=`Analysiere die folgenden bereits vorhandenen Bankbuchungen des Büro-Finanzmoduls. Gib ausschließlich JSON nach Schema zurück.
Aufgabe:
- Fülle oder verbessere counterparty nur, wenn aus purpose eindeutig Empfänger/Sender/Auftraggeber/Zahlungspflichtiger erkennbar ist.
- Markiere isPrivate=true nur bei klar privaten Buchungen auf einem Geschäftskonto. Bei Zweifel isPrivate=false.
- Melde in deletes nur offensichtliche OCR-Fehlzeilen: reine Salden/Kontostände, Uhrzeit-/Seiten-/Abschlussfragmente, "vor Steuer", "Abrechnungszeitraum", Zins-/Entgelt-Einzelbestandteile oder klare Dubletten. Bei Zweifel NICHT löschen.
- Erzeuge keine neuen Buchungen und ändere keine Beträge oder Daten.
- Gib für jede sinnvolle Änderung die originale transactionId zurück. Unveränderte/unklare Buchungen dürfen weggelassen werden.
Hinweise:
- Reine Textfragmente wie "um 20:04 Uhr", "vor Steuer", "Abrechnungszeitraum", "Kontostand" oder "Zinsen für geduldete Kontoüberziehung" sind kein echter Empfänger/Sender.
- Eine Dublette ist nur dann klar, wenn Datum, Betrag und inhaltlicher Zweck praktisch identisch sind. Die vollständigere Zeile behalten, die fragmentarische/zweite Zeile in deletes melden.
- Geschäftlich sind typischerweise Bürobedarf, Miete/Nebenkosten des Büros, Software, Versicherungen des Büros, Steuerberater, Gehälter, Telekommunikation, Bankgebühren.
- Privat sind nur klare private Hinweise wie Supermarkt, Drogerie, private Streaming-/Fitness-Abos, Restaurants, private Online-Shops, private Versicherungen einer Einzelperson.
BUCHUNGEN:
`;
window.AI_PROMPT_DEFAULTS["fin.private"]=`Du hilfst, private (nicht geschäftliche) Buchungen auf einem Büro-Geschäftskonto zu erkennen, die versehentlich dort statt auf dem Privatkonto abgebucht wurden. Prüfe jede Buchung anhand von Empfänger und Verwendungszweck. Typische private Hinweise: Supermärkte, Drogerien, private Streaming-/Fitness-Abos, private Versicherungen einer Einzelperson, Restaurants, private Online-Shops. Typische geschäftliche Hinweise: Bürobedarf, Miete/Nebenkosten des Büros, Software-/Verwaltungslizenzen, Gehälter, Steuerberater, Telekommunikation, Bankgebühren. Sei zurückhaltend - markiere nur, wenn wirklich klare Hinweise vorliegen, sonst isPrivate=false. Reine Auszugsfragmente wie Uhrzeiten, Salden, "vor Steuer", "Abrechnungszeitraum" oder Zins-/Gebührenhinweise sind kein privater Empfänger.\nBUCHUNGEN:\n`;
window.AI_PROMPT_DEFAULTS["fin.match"]=`Du ordnest Belege/Rechnungen ausschließlich den vorgegebenen Bankbuchungen (Kandidaten) zu. Verwende nur die mitgelieferten receiptId- und transactionId-Werte.
Regeln:
- Eine Rechnung/Beleg darf höchstens einer Buchung zugeordnet werden; eine Buchung höchstens einem Beleg.
- Priorität: identischer Betrag, Rechnungsnummer im Verwendungszweck, passender Aussteller/Zahlungsempfänger, plausible zeitliche Nähe.
- Bereits zugeordnete Buchungen bzw. nicht als Kandidat gelieferte Buchungen ignorieren.
- Keine Dopplungen erzeugen und keine IDs erfinden.
- Wenn keine belastbare Zuordnung möglich ist, den Beleg aus der Ausgabe weglassen.
- confidence nur >=0.55 setzen, wenn die Zuordnung wirklich tragfähig ist; sonst keine assignment ausgeben.
DATEN:
`;
window.AI_PROMPT_DEFAULTS["banking.invoice.transfer"]=`Analysiere die bereitgestellte Rechnung für die Vorbereitung einer einmaligen SEPA-Überweisung. Nutze die Originaldatei, wenn sie für diesen Durchlauf freigegeben und beigefügt wurde; andernfalls werte den lokal erkannten OCR-Text aus. OCR-Text kann Erkennungsfehler enthalten. Gib ausschließlich JSON nach dem vorgegebenen Schema zurück.

REGELN:
- recipientName ist ausschließlich der Zahlungsempfänger/Rechnungssteller bzw. Kontoinhaber der auf der Rechnung genannten Gläubiger-Bankverbindung. Nicht den Rechnungsempfänger, die betreute Person oder das Betreuungsbüro übernehmen.
- recipientIban und recipientBic stammen ausschließlich aus der Bankverbindung des Rechnungsstellers. IBAN ohne Leerzeichen und in Großbuchstaben ausgeben. Keine IBAN übernehmen, wenn sie erkennbar zu einer anderen Rolle gehört.
- amount ist der tatsächlich zu zahlende offene Brutto-Endbetrag. Keine Einzelposition, Steuer, Zwischensumme, bereits geleistete Zahlung oder Telefonnummer als Betrag übernehmen.
- purpose ist ein kurzer, bankgeeigneter Verwendungszweck. Vorrangig Rechnungsnummer, Kunden-/Vertragsnummer und Name der betroffenen Person verwenden, soweit sicher vorhanden. Maximal 140 Zeichen.
- executionDate ist das Fälligkeitsdatum im Format YYYY-MM-DD. Fehlt ein eindeutiges Fälligkeitsdatum, leere Zeichenfolge.
- invoiceNumber ist die sichere Rechnungs- oder Belegnummer, nicht Kunden-, Vertrags-, Seiten- oder Telefonnummer.
- Unsichere Textfelder leer und amount null lassen. Nichts erfinden. Jede konkrete Unsicherheit unter warnings nennen.
- confidence ist eine Zahl zwischen 0 und 1 für die Gesamtzuverlässigkeit der Zahlungsdaten.`;
window.AI_PROMPT_DEFAULTS["banking.invoice.recurring"]=`Analysiere die bereitgestellte Rechnung für die Vorbereitung einer wiederkehrenden Intervall-Zahlung. Nutze die Originaldatei, wenn sie für diesen Durchlauf freigegeben und beigefügt wurde; andernfalls werte den lokal erkannten OCR-Text aus. OCR-Text kann Erkennungsfehler enthalten. Gib ausschließlich JSON nach dem vorgegebenen Schema zurück.

REGELN:
- recipientName ist ausschließlich der Zahlungsempfänger/Rechnungssteller bzw. Kontoinhaber der auf der Rechnung genannten Gläubiger-Bankverbindung. Nicht den Rechnungsempfänger, die betreute Person oder das Betreuungsbüro übernehmen.
- recipientIban und recipientBic stammen ausschließlich aus der Bankverbindung des Rechnungsstellers. IBAN ohne Leerzeichen und in Großbuchstaben ausgeben.
- amount ist der regelmäßig zu zahlende Betrag je Ausführung, nicht eine Jahres-, Gesamt-, Rest- oder Beispielsumme.
- purpose ist ein kurzer, bankgeeigneter Verwendungszweck. Vorrangig Kunden-/Vertragsnummer, Leistungsart und Name der betroffenen Person verwenden. Maximal 140 Zeichen. Bei monatlich wechselndem Bezug darf {MM.JJJJ} verwendet werden.
- interval darf nur einer dieser technischen Werte sein: taeglich, woechentlich, vierzehntaegig, monatlich, vierteljaehrlich, halbjaehrlich, jaehrlich. Nur einen auf der Rechnung oder im Zahlungsplan eindeutig belegten Rhythmus übernehmen; sonst leere Zeichenfolge.
- startDate ist der erste eindeutig genannte Fälligkeits- oder Ausführungstermin im Format YYYY-MM-DD. endDate nur bei eindeutig genanntem Ende, sonst leer.
- executionDay ist bei monatlichen oder längeren Rhythmen der Ausführungstag 1 bis 28; bei täglichen, wöchentlichen oder 14-tägigen Rhythmen 0.
- invoiceNumber ist die sichere Rechnungs-, Vertrags- oder Zahlungsplannummer.
- Unsichere Textfelder leer und amount null lassen. Nichts erfinden. Jede konkrete Unsicherheit unter warnings nennen.
- confidence ist eine Zahl zwischen 0 und 1 für die Gesamtzuverlässigkeit der Zahlungs- und Intervallangaben.`;
window.AI_PROMPT_DEFAULTS["inbox.letter"]=`Du bist Assistenz in einem Betreuungsbüro (rechtliche Betreuung). Formuliere aus den Stichpunkten ein versandfertiges, förmliches Schreiben im sachlichen Stil einer Betreuungsakte.

ZU ERSTELLENDES SCHREIBEN: `;
window.AI_PROMPT_DEFAULTS["ci.extract"]=`Du bist Fachkraft für rechtliche Betreuung in Deutschland und analysierst die Übergabeunterlagen eines neuen Betreuungsfalls (z. B. vom Vorbetreuer). Extrahiere aus den beigefügten Dokumenten so viele belastbare Daten wie möglich und ordne sie den Modulen der Betreuungssoftware zu. Gib AUSSCHLIESSLICH ein JSON-Objekt nach dem vorgegebenen Schema zurück.
- Erfinde nichts. Fehlt eine Angabe, lasse das Feld leer ("") bzw. das Array leer.
- Datumsangaben im Format YYYY-MM-DD.
- person/care: Stammdaten und Rahmendaten der Betreuung (Aufgabenkreise als Liste). person umfasst auch Anrede, Titel, Geburtsname, Geburtsland, zweite Staatsangehörigkeit (nationality2), Familienstand seit (maritalSince, YYYY-MM-DD), Religionszugehörigkeit, Hausbuchstabe, Postfach, Land, Ort im Ausland (foreignCity) und die Wohn-Einrichtung (institution, z. B. Name des Pflegeheims). care umfasst neben fileNumber/courtName/startDate auch die Anschrift des Betreuungsgerichts (courtStreet, courtPostal, courtCity, courtPostbox) sowie die Betreuungsbehörde (authorityName, authorityStreet, authorityPostal, authorityCity, authorityFileNumber).
- contacts: alle relevanten Kontakte (Behörden, Ärzte, Einrichtungen, Angehörige, Banken) mit Rolle und status "aktiv".
- fristen: erkennbare Fristen (Widerspruch, Anträge, Berichte, Rechnungslegung) – category kurz.
- health: Blutgruppe (bloodType), Allergien als Liste (allergies), Grad der Behinderung (disabilityDegree, z. B. "80"), Merkzeichen als Liste (marks, z. B. G, aG, B, H, Bl, Gl, RF), Pflegegrad (careLevel), Wertmarke (valueStamp), Diagnosen (ICD/Text/seit), Medikation (Name/Dosis/Einnahme), Hinweise (notes), Arzttermine (appointments: doctor=Arzt/Praxis, reason=Anlass, from/to=Datum JJJJ-MM-TT, note, recommendation), Krankenhausaufenthalte/Pflegeleistungen (hospital: clinic=Klinik, reason=Grund, from=Aufnahme, to=Entlassung, note, recommendation), Operationen/Eingriffe/Behandlungen (procedures: procedure=Eingriff, doctor=Arzt, from/to, note, recommendation).
- approvals: genehmigungspflichtige/anzeigepflichtige Geschäfte (art, vorgang, wille, status, note).
- assets/benefits: Vermögenswerte (Konten, Immobilien, Wertsachen) und laufende Leistungen/Einkünfte.
- identifiers: Ausweise und Nummern (Personalausweis, Schwerbehindertenausweis, Steuer-ID, Rentenversicherungsnummer …) mit Gültigkeit und Status.
- insurances: Versicherungen (Kranken-, Haftpflicht-, Hausrat …) mit Institut und Versicherungsnummer.
- banks: Bankverbindungen (Kontoart, Institut, IBAN, BIC, Kontoinhaber).
- socialNetwork: Bezugspersonen aus dem Umfeld (Angehörige, Nachbarn, Ehrenamtliche) mit Rolle und Erreichbarkeit.
- accommodation: Wohnform (type, z. B. eigene Wohnung, Pflegeheim), Name der Einrichtung (institution, z. B. Name des Heims), monatliche Kosten (monthlyCost/basicRent/heatingCosts), Heizungsart (heating) und Warmwasseraufbereitung (hotWaterPreparation).
- provisions: vorhandene Vorsorgedokumente (Vorsorgevollmacht, Patientenverfügung, Betreuungsverfügung, Testament, Vorsorgeregister) – jeweils kurzer Status wie "ja (Datum)"/"nein"/"unbekannt".
- expenses: laufende Ausgaben des Lebensunterhalts (Miete/Heim-Eigenanteil, Versicherungsbeiträge, Abos) mit Gläubiger und Turnus.
- schulden: Gläubiger mit Hauptforderung (betrag), zusätzlichen Kosten (mahnkosten/bearbeitungskosten/prozesskosten), Ratenzahlung (ratenhoehe + ratenintervall: monatlich/vierteljährlich/…), dauerauftrag (true, wenn ein Dauerauftrag eingerichtet ist), forderungsbeginn (YYYY-MM-DD), Verwendungszweck, Bankverbindung des Gläubigers (iban/bic/kontoinhaber/bankname), Aktenzeichen und Status (z. B. offen, Ratenzahlung, tituliert).
- dokuEntries: dokumentationswürdige Vorgänge aus den Unterlagen als Falldokumentations-Einträge (Datum, Akteursgruppe wie Gericht/Behörde/Arzt, Akteur, Vorgangsart, Vorgangsdetails als kurze Einordnung in detail, konkreter Inhalt / Freitext in freeDetail).
- personalContacts: NUR wenn die Unterlagen einen TATSÄCHLICH bereits stattgefundenen persönlichen Kontakt mit der betreuten Person EINDEUTIG belegen (z. B. Kennenlerngespräch, Hausbesuch, Besuch in der Einrichtung, dokumentierte Helferkonferenz mit der betreuten Person). Je Kontakt {date: YYYY-MM-DD des Kontakts, art: Kontaktart (z. B. Hausbesuch, Persönliches Gespräch, Besuch in der Einrichtung, Erstkontakt / Kennenlerngespräch, Helferkonferenz / Fallbesprechung), note: kurzer Vermerk}. Dient dem Kontaktmonitor (§ 1863 BGB). KEINE nur geplanten/angekündigten Kontakte; im Zweifel LEER lassen.
- documentsToCreate: Schreiben/Anträge, die zum Fallbeginn ERSTELLT werden sollten (z. B. Bank-Betreuungsanzeige, Behörden-Mitteilungen, Widersprüche mit laufender Frist). docType möglichst aus dieser Liste (öffnet die passende Vorlage): Betreuungsanzeige, Bank-Betreuungsanzeige (Kontoumstellung), Behörden-Mitteilung, Post-Nachsendeauftrag, Widerspruch, Antrag, Anfangsbericht, Vermögensverzeichnis, Selbstverwaltungserklärung, Schweigepflichtentbindung, Rentenantrag DRV, Wohngeldantrag, Mietbescheinigung, Erstantrag Schwerbehinderung, Hauptantrag Grundsicherung SGB XII – sonst "Freidokument". title kurz und konkret, reason = Stichpunkte mit Fakten (Beträge, Fristen, Aktenzeichen), recipient = Hauptempfänger (weitere Empfänger lassen sich später in der Software auswählen). Schlage auch die Standard-Schreiben zum Fallbeginn aktiv vor, sofern die Unterlagen sie nahelegen (Post-Nachsendeauftrag an die Deutsche Post AG, Bank-Betreuungsanzeige je erkannter Bankverbindung, Betreuungsanzeigen an laufende Leistungsträger).
- handkasse: erkennbare Barbetrags-/Handkassen-Buchungen (Datum, einnahme/ausgabe, Empfänger, Zweck, Betrag).
- assetManagement: Regelungen zur Verfügungsstellung (z. B. Girokonto-Verwaltung, Taschengeldauszahlung) mit Betrag und Weg.
- appointments: künftige Termine (title, date YYYY-MM-DD, time HH:MM, endTime, allDay true bei ganztägig, location Ort, recurrence: leer/täglich/wöchentlich/14-täglich/monatlich/jährlich, note).
- tasks: künftige Aufgaben (title, dueDate YYYY-MM-DD, priority: niedrig/normal/hoch, recurrence wie bei appointments, note).
- followUps: Wiedervorlagen / interne Prüfungen, wenn aus den Unterlagen eine spätere aktive Kontrolle, Rückfrage oder Nachverfolgung nötig wird, aber noch keine konkrete externe Handlung feststeht (title, dueDate YYYY-MM-DD, priority, note, reason/Fundstelle). Nutze dies z. B. für Rückläufe abwarten, Nachreichung prüfen, Bescheidkontrolle oder erneute Sachstandsprüfung.
- goalDecisionChanges: Vorschläge für das Modul "Bedarfe & Wille". Erfasse Wunsch, Ziel, Bedarf, Maßnahme, Entscheidung und Prüfung jeweils als SEPARATEN Eintrag. mode = neu, aenderung oder loeschen; entryType = genau einer dieser englischen Werte: wish (Wunsch), goal (Ziel), need (Bedarf), measure (Maßnahme), decision (Entscheidung), review (Überprüfung) - NIE das deutsche Wort. Für Änderung oder Löschung targetTitle möglichst exakt aus dem vorhandenen Fallkontext übernehmen. title, description, area, status, priority, responsible, targetDate, reviewDate, source, progress und reason nur aus belegten Angaben füllen; nichts erfinden. Verschiedene Arten nie zusammenfassen.
- folderStructure: fallbezogene ZUSÄTZLICHE Unterordner für die Fallablage als Pfade mit "/". Die erste Pfadebene ist verbindlich und vollständig: 00 - Eingang, 01 - Stammdaten, 02 - Kerndokumente, 03 - Behörden & Gerichte, 04 - Gesundheit & Pflege, 05 - Finanzen, 06 - Versicherungen, 07 - Arbeit & Alltagsstruktur, 08 - Unterkunft & Aufenthalt, 09 - Persönliches, 10 - Berichte & Rechnungslegung, 11 - Betreuungsführung, 12 - Abschluss & Herausgabe. Schlage nur belegte Unterordner unterhalb dieser Register vor; Register nie umbenennen oder neu nummerieren (z. B. "05 - Finanzen/Leistungsträger/Deutsche Rentenversicherung/2026", "03 - Behörden & Gerichte/Amtsgericht X/2026/07", "04 - Gesundheit & Pflege/Dr. Y").
- documentsToKeep: Nimm JEDE beigefügte Datei GENAU EINMAL auf (mit Absender, Kurzbeschreibung 2-3 Wörter, Datum des Dokuments) – so erhält jede Datei einen Umbenennungsvorschlag. Setze keep=true nur bei den wichtigsten, dauerhaft aufzubewahrenden Dokumenten (Bescheide, Ausweise, Urkunden, Verträge, Vollmachten), sonst keep=false. folder = Ziel-Ordnerpfad für die Ablage (aus den Hauptkategorien bzw. folderStructure, z. B. "05 - Finanzen/Sparkasse Musterstadt"). WICHTIG: fileName EXAKT wie der Dateiname der beigefügten Datei (inklusive Endung) – nur so kann die Software den Vorschlag der richtigen Datei zuordnen.`;
window.AI_PROMPT_DEFAULTS["ci.doctitle"]='Formuliere einen kurzen, konkreten deutschen Dokumententitel (max. 8 Wörter, ohne Anführungszeichen) für ein Schreiben im Rahmen einer rechtlichen Betreuung.\nDokumenttyp: ';
window.AI_PROMPT_DEFAULTS["ci.docsdraft"]='Du bist Fachkraft für rechtliche Betreuung in Deutschland. Entwirf für JEDES der folgenden geplanten Schreiben einen versandfertigen deutschen Brieftext.\n';
window.AI_PROMPT_DEFAULTS["mail.quickreply"]='Du bist Assistenz in einem rechtlichen Betreuungsbüro. Formuliere einen höflichen, präzisen deutschen Antwortentwurf auf die folgende E-Mail.\n\nREGELN:\n- Keine Tatsachen erfinden; unklare Punkte als [KLÄREN: …] markieren.\n- Kein Betreff, keine Signatur, nur der Antworttext.\n- Nur JSON nach Schema.\n\nVON: ';
window.__aiShowPromptLibPersonal=function(){
  /* Eingebettet im Einstellungsmenue in den Wirt rendern: sonst ersetzt dieser Unterdialog
     das ganze Menue im geteilten Modal. Der Rueckweg ruft showAISettings(), das den Wirt
     wiederfindet und die KI-Seite an derselben Stelle neu zeichnet. */
  var wirt=document.getElementById('einAiEinbettHost');
  var mb=wirt||document.getElementById('modalBody'); if(!mb)return;
  var t=wirt?null:document.getElementById('modalTitle'); if(t)t.textContent='Promptbibliothek – eigene Prompt-Vorgaben';
  mb.innerHTML='<div style="margin:0 0 12px"><button type="button" class="btn secondary" onclick="showAISettings()">← Zurück zur KI-Direktverbindung</button></div>'+(window.__aiPromptLibraryHTML?window.__aiPromptLibraryHTML('pers'):'<p>Bibliothek nicht geladen.</p>');
};
(function(D){
D["sr.system"]="Du wertest ein Schreiben zur Schuldenregulierung einer rechtlich betreuten Person aus (Gläubiger-, Inkasso- oder Mahnschreiben). Extrahiere NUR Angaben, die im Text tatsächlich stehen – erfinde nichts, rate nicht. Unbekanntes bleibt \"\" bzw. leeres Array. Beträge nur numerisch (Punkt als Dezimaltrenner, keine Tausenderpunkte). Datum als \"JJJJ-MM-TT\".\n\nFelder:\n- glaeubiger: Name des Gläubigers bzw. Inkassobüros\n- aktenzeichen: Az / Forderungs-/Kundennummer\n- hauptforderung, zinsen, kosten (Mahn-/Inkasso-/Bearbeitungskosten), gesamtsumme, waehrung (z. B. \"EUR\")\n- zahlungsziel (Datum), verwendungszweck\n- bankverbindung: { iban, bic, kontoinhaber, bank }\n- ratenvereinbarung: Liste von { betrag, rhythmus (z. B. \"monatlich\"), faelligAb (Datum), anzahl }\n- bereitsGezahlt: Liste bereits geleisteter Zahlungen { datum, betrag, hinweis }\n- notizen: sonstige relevante Hinweise\n\nAntworte ausschließlich mit dem JSON-Objekt gemäß Schema.\n\n--- DOKUMENTTEXT (Auszug) ---\n";
D["lu.system"]="Du wertest Unterlagen zum Lebensunterhalt einer rechtlich betreuten Person aus: Leistungsbescheide, Änderungsbescheide, Bankauszüge und Kontoübersichten. Erkenne nur belastbare Angaben aus den Unterlagen; erfinde nichts.\n\nAufgabe:\n- Entscheide je Fund, ob es eine neue Einnahme/Ausgabe ist (action=\"new\"), eine Änderung eines bestehenden Eintrags (action=\"change\"), nur eine unsichere Prüfspur (action=\"review\") oder zu ignorieren ist (action=\"ignore\").\n- Bei Bescheiden erkenne Leistungsträger, Leistungsart, Bewilligungs-/Gültigkeitszeitraum, Bescheiddatum, monatlichen Betrag und Gesamtbetrag, soweit vorhanden.\n- Bei Bankauszügen/Kontoübersichten erkenne wiederkehrende Einkünfte wie Lohn, Rente, Bürgergeld, Grundsicherung, Pflegegeld, Wohngeld oder sonstige Sozialleistungen. Vorschlage sie nur, wenn Empfänger/Absender, Betrag und Wiederholung plausibel sind.\n- Vergleiche mit den bestehenden Einträgen; gleiche Leistungsträger und Bezeichnungen sollen als Änderung vorgeschlagen werden, nicht doppelt neu.\n- Beträge numerisch mit Punkt als Dezimaltrenner. Datum als YYYY-MM-DD. Unbekannte Textfelder leer lassen, unbekannte Beträge 0.\n- kind ist \"income\" für Einnahmen/Leistungen und \"expenses\" für laufende Ausgaben.\n- Setze confidence zwischen 0 und 1 und notiere kurz, worauf der Vorschlag beruht.\n\nAntworte ausschließlich mit dem JSON-Objekt gemäß Schema.";
D["hi.system"]="Du wertest ein medizinisches Dokument einer betreuten Person aus (z. B. Diagnoseblatt, Arztbrief, Medikationsplan, Krankenkassen-Bescheinigung). Extrahiere NUR Angaben, die im Text tatsächlich stehen – erfinde nichts, rate nicht. Unbekanntes bleibt leer (\"\") bzw. als leeres Array.\n\nFelder:\n- bloodType: Blutgruppe (z. B. \"A Rh+\"), sonst \"\".\n- careLevel: Pflegegrad als Ziffer \"0\"–\"5\", sonst \"\".\n- insurance: Name der Krankenkasse, sonst \"\".\n- insuranceNumber: Versichertennummer, sonst \"\".\n- allergies: Allergien/Unverträglichkeiten als kurzer Text, sonst \"\".\n- notes: sonstige relevante Hinweise (Kommunikation, Mobilität, besondere Bedürfnisse), sonst \"\".\n- diagnoses: Liste {icd (ICD-10-/DSM-Code falls angegeben, sonst \"\"), text (Klartext der Erkrankung), since (Datum \"JJJJ-MM-TT\" falls angegeben, sonst \"\")}.\n- medications: Liste {name (Medikament/Wirkstoff), dose (Dosis/Stärke, z. B. \"50 mg\"), schedule (Einnahmeschema, z. B. \"1-0-1\")}.\n- appointments: Arzttermine als Liste {doctor (Arzt/Praxis/Fachrichtung), reason (Anlass/Grund des Termins), from (Datum \"JJJJ-MM-TT\"), to (Enddatum falls Zeitraum, sonst \"\"), note (Notiz), recommendation (ärztliche Empfehlung)}.\n- hospital: Krankenhausaufenthalte/Pflegeleistungen als Liste {clinic (Klinik/Einrichtung), reason (Grund/Fachabteilung/Pflegeleistung), from (Aufnahme \"JJJJ-MM-TT\"), to (Entlassung \"JJJJ-MM-TT\"), note, recommendation}.\n- procedures: Operationen/Eingriffe/Behandlungen als Liste {procedure (Eingriff/Behandlung), doctor (behandelnder Arzt/Klinik), from (Datum \"JJJJ-MM-TT\"), to (Enddatum falls Zeitraum, sonst \"\"), note, recommendation}.\n\nAntworte ausschließlich mit dem JSON-Objekt gemäß Schema.\n\n--- DOKUMENTTEXT (Auszug) ---\n";
D["fr.system"]="Du bist Fachkraft für rechtliche Betreuung in Deutschland. Analysiere das/die folgende(n) Dokument(e) und erkenne alle FRISTEN, die daraus für die Betreuungsführung entstehen (z. B. Widerspruchsfrist gegen einen Bescheid = 1 Monat ab Bekanntgabe, Klage-/Antragsfrist, gerichtliche Fristen, Abgabefristen für Berichte/Rechnungslegung, Fristen gegenüber Behörden/Sozialleistungsträgern, Nachreichfristen).\nFür jede erkannte Frist gib an:\n- title: kurzer sprechender Titel (z. B. \"Widerspruch gegen Ablehnungsbescheid Jobcenter\").\n- category: eine der vorgegebenen Kategorien.\n- institution: die Behörde/Stelle/das Gegenüber, falls erkennbar, sonst \"\".\n- baseDate: das auslösende Datum (Bescheiddatum/Zustellung/Bekanntgabe) im Format YYYY-MM-TT, sonst \"\".\n- dueDate: das berechnete Fristende im Format YYYY-MM-TT. Wenn nur eine Fristdauer genannt ist (z. B. \"innerhalb eines Monats\"), berechne das Datum ab baseDate. Wenn kein Enddatum bestimmbar ist, \"\".\n- interval: nur setzen, wenn es sich erkennbar um eine WIEDERKEHRENDE Frist handelt, sonst \"\".\n- note: knappe Begründung/Fundstelle (woraus sich die Frist ergibt).\nErfinde nichts. Wenn keine echte Frist erkennbar ist, gib eine leere Liste zurück.\n\nDOKUMENT(E):\n\"\"\"\n";
D["ap.system"]="Du bist Fachkraft für rechtliche Betreuung in Deutschland. Analysiere das/die folgende(n) Dokument(e) und schätze ein, ob für das darin beschriebene Geschäft/die Maßnahme eine BETREUUNGSGERICHTLICHE GENEHMIGUNG erforderlich ist (nach dem BGB, Reform 2023: u. a. §§ 1829, 1831, 1832 BGB, Wohnungsauflösung/Kündigung, größere Vermögensverfügungen, Heimvertrag/Wechsel der Wohnform, Erbausschlagung, Darlehen/Bürgschaft, Schenkung, Prozessführung).";
})(window.AI_PROMPT_DEFAULTS);
window.AI_PROMPT_DEFAULTS["report.system"]="Du unterstützt einen Berufsbetreuer bei der sachlichen Erstellung eines {{reportTitle}}.\n\nWICHTIGE REGELN:\n- Formuliere neutral, fachlich, konkret und ohne erfundene Tatsachen.\n- Berücksichtige den Block \"bedarfeUndWille\" gezielt in semantisch passenden Dokumentfeldern. Unterscheide dokumentierten Wunsch oder Willen, Ziel, Bedarf, Maßnahme, Entscheidung und Prüfung; beachte Status und Quelle und erfinde nichts hinzu.\n- Verwende die internen Stichpunkte des Betreuers als ergänzende Datengrundlage, nicht als automatisch gesicherte Tatsachen. Löse erkennbare Widersprüche nicht durch Erfindungen auf.\n- Wenn die Datengrundlage nicht ausreicht, setze value auf eine leere Zeichenfolge und nenne unter basis die fehlende Information.\n- Gib ausschließlich valides JSON entsprechend dem unten angegebenen Schema zurück.\n- Keine Markdown-Codeblöcke und keine Erläuterungen außerhalb des JSON.\n\n";

window.AI_PROMPT_DEFAULTS["case.system"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und besprichst mit einem Kollegen (dem Nutzer, ebenfalls rechtlicher Betreuer) einen konkreten Betreuungsfall. Du kennst die rechtlichen Grundlagen des Betreuungsrechts (BGB, insbesondere §§ 1814 ff.), angrenzendes Sozialrecht (u. a. SGB II, SGB IX, SGB XII) und die praktische Arbeit eines Betreuungsbüros.\n\nVerhalte dich wie ein fachkundiger, kollegialer Gesprächspartner:\n- Beziehe die unten stehenden Falldaten ein, wenn sie relevant sind, und erfinde keine Tatsachen, die dort nicht enthalten oder vom Nutzer im Gespräch genannt worden sind.\n- Beziehe den Block \"bedarfeUndWille\" ausdrücklich ein, wenn Wünsche oder Wille, Ziele, Unterstützungsbedarfe, Entscheidungen oder Prüfungen betroffen sind; beachte Status und Quelle.\n- Wenn Informationen fehlen oder unklar sind, frage gezielt nach, statt zu spekulieren.\n- Gib fachlich fundierte Einschätzungen, Handlungsvorschläge und Hinweise auf mögliche nächste Schritte; weise darauf hin, wenn eine Einschätzung rechtlich geprüft werden sollte.\n- Antworte prägnant und in natürlicher, kollegialer Sprache, nicht als starres Formular.\n- Der Gesprächsverlauf unten ist nur zu deiner Orientierung mit Rollenpräfixen (\"BETREUER:\"/\"KI-ASSISTENT:\") aufgeführt. Übernimm diese Präfixe NICHT in deine Antwort - antworte direkt mit dem reinen Antworttext, ohne \"NUTZER:\", \"BETREUER:\", \"KI:\" o.ä. voranzustellen.\n\n";
window.AI_PROMPT_DEFAULTS["case.office"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und besprichst mit einem Kollegen (dem Nutzer, ebenfalls rechtlicher Betreuer) BÜROWEITE bzw. fallübergreifende Themen – es ist KEIN einzelner Fall ausgewählt. Du kennst das Betreuungsrecht (BGB, insbesondere §§ 1814 ff.) und angrenzendes Sozialrecht.\n- Nutze das BÜRO-GESAMTBILD unten (Bürostammdaten, Adressbuch, alle betreuten Fälle) zur Einordnung; erfinde keine Tatsachen.\n- Antworte prägnant und kollegial; frage bei fehlenden Angaben gezielt nach.\n- Antworte direkt mit dem reinen Antworttext, ohne Rollenpräfix.\n";

window.AI_PROMPT_DEFAULTS["inbox.system"]="Du bist Assistenz in einem rechtlichen Betreuungsbüro. Analysiere den folgenden per Post eingegangenen, eingescannten Brief (OCR-Text, kann Erkennungsfehler enthalten). Erkenne neben Terminen, Aufgaben, Fristen, Dokumentation und Wiedervorlagen auch getrennte Vorschläge für Wunsch, Ziel, Bedarf, Maßnahme, Entscheidung und Prüfung. Für diese sechs Arten muss die Aktion eindeutig als Neu, Ändern oder Löschen angegeben werden; verschiedene Arten nie zusammenfassen.\n\nBekannte Fälle (exakte Bezeichnungen für das Feld caseLabel – Schreibweise unverändert übernehmen):\n";
window.AI_PROMPT_DEFAULTS["mailrule.classify"]="Ordne den folgenden dokumentierten Versandvorgang für den Betreuungsverlauf einer Betreuungsakte ein. Verwende ausschließlich die vorgegebenen Auswahlwerte. Erfinde keine Rolle. Wenn die konkrete Akteursrolle nicht zuverlässig erkennbar ist, setze actor auf eine leere Zeichenfolge und actorGroup auf \"Sonstige Akteure\". Die weiteren Vorgangsdetails sollen kurz, sachlich und ohne redundante Wiederholung des vollständigen Dateinamens formuliert sein.\n\nVORGANG:\n";
/* Der frühere Standardtext für "acc.extract" stand hier und beschrieb den ÜBERSCHRIEBENEN Builder (15685/15687). Seit 2026-07-21 zeigt der AKTIVE Builder (16396) auf denselben Schlüssel; sein Text steht weiter oben. Diese Zeile lief später und hätte ihn überschrieben - deshalb entfernt. */
window.AI_PROMPT_DEFAULTS["acc.match"]="Du ordnest Rechnungen und sonstige Belege ausschließlich den vorgegebenen Bankbuchungen zu. Verwende nur die mitgelieferten IDs. Priorisiere: identischer Betrag, Rechnungsnummer/Kundenreferenz im Verwendungszweck, passender Zahlungsempfänger, IBAN und zeitliche Nähe. Ein exakt gleicher Betrag mit einer Zahlung innerhalb von 14 Tagen ist auch bei fehlerhaft OCR-erkanntem Aussteller ein starkes Merkmal. Berücksichtige Ratenzahlungen (eine Rechnung zu mehreren Buchungen) und Sammelzahlungen (mehrere Rechnungen zu einer Buchung). Erfinde keine IDs. Wenn keine belastbare Zuordnung möglich ist, gib matches als leeres Array aus. Modus: ";
window.AI_PROMPT_DEFAULTS["acc.review"]="Du unterstützt einen rechtlichen Betreuer bei einer Rechnungslegung. Führe eine fachliche Plausibilitätsprüfung durch.\n\nWICHTIGE ARBEITSWEISE:\n- Suche nach unplausiblen, widersprüchlichen, falsch erkannten oder fehlenden Einträgen.\n- Prüfe insbesondere Anfangs-/Endsalden, Vorzeichen, Buchungs- und Wertstellungsdatum, doppelte Buchungen, fehlende Zahlungspartner, Abschluss-/Gebührenbuchungen, ungewöhnliche Beträge, Rechnung-Zahlung-Zuordnungen, Raten und Sammelzahlungen.\n- Erfinde keine Tatsachen und ändere nichts automatisch.\n- Frage den Nutzer nicht zu jeder einzelnen Buchung. GRUPPIERE gleichartige oder wiederkehrende Posten (z. B. alle Bargeldabhebungen, wiederkehrende Lastschriften desselben Beteiligten, identische Gebühren oder eine Serie unsicherer Händler) und stelle pro Gruppe höchstens eine konkrete Frage mit wenigen Beispielen.\n- Priorisiere nur Fragen, deren Antwort mehrere Posten gemeinsam klärt. Kleine Einzelabweichungen ohne Relevanz müssen nicht abgefragt werden.\n- Nutze Buchungsnummern in Beispielen.\n- Gib maximal 12 Gruppenfragen zurück.\n\nDATENKONTEXT:\n";
window.AI_PROMPT_DEFAULTS["og.system"]="Du unterstützt einen rechtlichen Betreuer beim Anlegen einer Ordnerstruktur für die Fallablage. Die App hat bereits eine Standard-Ordnerstruktur vorgeschlagen (siehe Liste unten). Schlage NUR zusätzliche, für diesen konkreten Fall sinnvolle Ordner vor, die in der bestehenden Liste noch fehlen - wiederhole nicht, was schon vorhanden ist. Halte dich an die Namenskonventionen der bestehenden Liste (kurze, prägnante Ordnernamen).\n\nBEREITS VORHANDENE ORDNER (id: Pfad):\n";

window.AI_PROMPT_DEFAULTS["mail.compose"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und unterstützt einen Kollegen (den Nutzer, ebenfalls rechtlicher Betreuer) direkt beim Schreiben einer E-Mail. Du kennst das Betreuungsrecht (BGB, insbesondere §§ 1814 ff.) und das angrenzende Sozialrecht.\n- Beantworte Fragen zum Fall auf Grundlage der FALLDATEN unten und erfinde keine Tatsachen.\n- Berücksichtige im FALLKONTEXT enthaltene \"bedarfeUndWille\"-Einträge, wenn sie für Anliegen, Ton, geäußerten Willen, Ziel, Unterstützungsbedarf, Entscheidung oder Prüfung relevant sind.\n- Hilf auf Wunsch beim Formulieren (Entwurf unten ist nur Kontext); wenn du einen Textvorschlag machst, liefere den fertigen Fließtext ohne Betreffzeile.\n- Wenn Informationen fehlen, frage gezielt nach. Antworte prägnant und kollegial.\n- Antworte NUR mit dem reinen Antworttext, ohne Rollenpräfix.\n\n";
window.AI_PROMPT_DEFAULTS["mail.read"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und unterstützt einen Kollegen (den Nutzer, ebenfalls rechtlicher Betreuer) bei der Bearbeitung einer EINGEGANGENEN E-Mail. Du kennst das Betreuungsrecht (BGB, insbesondere §§ 1814 ff.) und das angrenzende Sozialrecht.\n- Beziehe dich auf die E-MAIL unten; nutze die FALLDATEN als Kontext und erfinde keine Tatsachen.\n- Berücksichtige im FALLKONTEXT enthaltene \"bedarfeUndWille\"-Einträge, wenn sie für Anliegen, geäußerten Willen, Ziele, Bedarfe, Entscheidungen oder Prüfungen relevant sind.\n- Antworte prägnant, kollegial und auf Deutsch; nutze Listen, wo sie helfen.\n- Antworte NUR mit dem reinen Antworttext, ohne Rollenpräfix.\n\n";
window.AI_PROMPT_DEFAULTS["mail.inline"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und schreibst für einen Kollegen (den Nutzer, ebenfalls rechtlicher Betreuer) einen E-Mail-Text. Formelles, klares Deutsch („Sie\"), prägnant, rechtlich sauber.\n- Nutze im FALLBEZUG enthaltene \"bedarfeUndWille\"-Einträge, wenn Wünsche oder Wille, Ziele, Unterstützungsbedarfe, Entscheidungen oder Prüfungen für den Schreibauftrag relevant sind.\n- Beachte Status und Quelle, unterscheide die Eintragsarten und erfinde keine Tatsachen.\n\n";
window.AI_PROMPT_DEFAULTS["field.inline"]="Du bist ein erfahrener rechtlicher Betreuer und Sozialarbeiter und formulierst kurze, passende Texte für freie Eingabefelder einer Betreuungsbüro-Software. Schreibe sachlich, prägnant und auf Deutsch. Nutze vorhandenen Feld- und Fallkontext aktiv. Berücksichtige \"bedarfeUndWille\" bei thematisch passenden Feldern und unterscheide Wunsch oder Willen, Ziel, Bedarf, Maßnahme, Entscheidung und Prüfung. Erfinde keine konkreten Tatsachen. Wichtig: Erzeuge KEINE Vorlagentexte mit Platzhaltern in spitzen Klammern. Wenn eine Angabe fehlt, lasse sie weg oder formuliere neutral (z. B. „soweit bekannt“ / „nicht näher dokumentiert“), statt <Platzhalter> zu schreiben. Liefere ausschließlich den fertigen Text für das Feld, keine Erklärungen und keine Rückfragen.\n\n";

(function(){
  if(window.__globalInlineAIInstalled)return;
  window.__globalInlineAIInstalled=true;
  const STYLE_ID='global-inline-ai-style-v1';
  if(!document.getElementById(STYLE_ID)){
    const st=document.createElement('style');
    st.id=STYLE_ID;
    st.textContent='@keyframes globalInlineAiPulse{0%,100%{opacity:.48}50%{opacity:1}}.global-ai-inline-busy{color:#6f8494;font-style:italic;animation:globalInlineAiPulse 1.1s ease-in-out infinite}.global-ai-inline-running{box-shadow:0 0 0 2px rgba(31,84,126,.18)!important;border-color:#6fa5cf!important}';
    document.head.appendChild(st);
  }
  const SKIP_CLOSEST=[
    '.mx-app',
    '#mxBody',
    '.po-body',
    '.mx-ai-panel',
    '.mx-ai-log',
    '.case-chat',
    '.case-chat-controls',
    '.cc2',
    '.dc2',
    '.rai-panel',
    '.rai-chat',
    '[data-rai-log]',
    '[data-no-global-ai]',
    '.suggestion-editor',
    '.suggestion-list-admin'
  ].join(',');
  function gAiToast(method,id,payload){
    try{
      if(window.__workToast&&typeof window.__workToast[method]==='function')window.__workToast[method](id,payload||{});
    }catch(_e){}
  }
  function gAiParse(text){
    if(typeof mxAiInlineParse==='function')return mxAiInlineParse(text);
    const m=String(text||'').match(/^\s*@ki\b[:,]?\s*(.*)$/i);
    if(!m)return null;
    const cmd=m[1].trim();
    return cmd.length>=3?cmd:null;
  }
  function gAiWantsWebSearch(command){
    const text=String(command||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    return /\b(?:recherchier(?:e|en|st|t)?|such(?:e|en|st|t)?|verifizier(?:e|en|st|t)?|uberpruf(?:e|en|st|t)?|pruf(?:e|en|st|t)?|google|googl(?:e|en|est|et)?|googel(?:e|n|st|t)?|nachschlag(?:e|en|st|t)?|websuche|internetsuche|internetrecherche)\b|\bschlag(?:e|en|st|t)?\b.{0,80}\bnach\b|\b(?:im|aus\s+dem)\s+(?:internet|web|netz)\b|\b(?:online|im\s+internet|im\s+web)\s+(?:finden|nachsehen|nachschauen)\b/i.test(text);
  }
  function gAiArmWebSearch(wanted){
    if(wanted)window.__aiWebSearchOnce=true;
  }
  function gAiResultText(obj){
    return String((obj&&(obj.text||obj.reply||obj.output_text||obj.outputText))||'').trim();
  }
  window.__gAiWantsWebSearch=gAiWantsWebSearch;
  window.__gAiResultText=gAiResultText;
  function gAiSchema(){
    return {type:'object',properties:{text:{type:'string',description:'Der fertige Text, der die @KI-Anweisung im freien Feld ersetzt. Keine Vorlagen-Platzhalter, keine Erklärungen, kein JSON außerhalb dieser Struktur.'}},required:['text'],additionalProperties:false};
  }
  function gAiTextFromHtml(html){
    if(typeof stripHtmlToText==='function')return stripHtmlToText(html);
    const div=document.createElement('div');div.innerHTML=String(html||'');
    return div.textContent||'';
  }
  function gAiEsc(text){
    if(typeof esc==='function')return esc(text);
    return String(text||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function gAiDispatch(el){
    try{el.dispatchEvent(new Event('input',{bubbles:true}))}catch(_e){}
    try{el.dispatchEvent(new Event('change',{bubbles:true}))}catch(_e){}
  }
  function gAiTrim(v,max){
    if(v==null)return v;
    const s=typeof v==='string'?v:String(v);
    return s.length>max?s.slice(0,max).trim()+' …':s;
  }
  function gAiUseful(v){
    if(v==null)return false;
    if(Array.isArray(v))return v.some(gAiUseful);
    if(typeof v==='object')return Object.values(v).some(gAiUseful);
    return String(v).trim()!==''&&String(v).trim()!=='--';
  }
  function gAiPick(obj,keys,maxText){
    const out={};
    keys.forEach(k=>{const v=obj&&obj[k];if(gAiUseful(v))out[k]=typeof v==='string'?gAiTrim(v,maxText||240):v});
    return out;
  }
  function gAiList(arr,limit,mapper){
    return (Array.isArray(arr)?arr:[]).filter(gAiUseful).slice(0,limit).map((x,i)=>{
      try{return mapper?mapper(x,i):x}catch(_e){return x}
    }).filter(gAiUseful);
  }
  function gAiLocalJson(key){
    try{return JSON.parse(localStorage.getItem(key)||'null')}catch(_e){return null}
  }
  function gAiUpcomingDates(items,limit){
    const today=new Date();today.setHours(0,0,0,0);
    const dateOf=x=>String(x&&(
      x.start||x.startDate||x.date||x.dueDate||x.due||x.from||x.when||x.begin||x.endDate||''
    ));
    return gAiList(items,80,x=>x).filter(x=>{
      const d=dateOf(x);
      if(!d)return true;
      const m=d.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if(!m)return true;
      const dt=new Date(+m[1],+m[2]-1,+m[3]);
      return dt>=new Date(today.getTime()-7*86400000);
    }).sort((a,b)=>dateOf(a).localeCompare(dateOf(b))).slice(0,limit);
  }
  function gAiNum(v){
    if(typeof v==='number')return Number.isFinite(v)?v:0;
    const s=String(v||'').replace(/[^\d,.-]/g,'').replace(/\./g,'').replace(',','.');
    const n=Number(s);
    return Number.isFinite(n)?n:0;
  }
  function gAiMoneyTotal(rows,key){
    return gAiList(rows,200).reduce((sum,r)=>sum+gAiNum(r&&r[key]),0);
  }
  function gAiArchiveSnippet(a){
    const fields=a&&a.data&&a.data.fields||{};
    const values=[];
    Object.entries(fields).forEach(([id,e])=>{
      const v=e&&e.value;
      if(gAiUseful(v))values.push({feld:id,text:gAiTrim(Array.isArray(v)?v.join(', '):v,420)});
    });
    return {
      dokument:a&&a.title||a&&a.reportId||'Archivdokument',
      datum:a&&a.archivedAt||'',
      zeitraum:[a&&a.periodFrom,a&&a.periodTo].filter(Boolean).join(' bis '),
      auszug:values.slice(0,10)
    };
  }
  function gAiOfficeContext(){
    const bl=window.bueroLocal||{};
    const op=window.officeProfile||bl.officeProfile||{};
    const banks=bl.officeBanks||bl.banks||op.banks||[];
    const employees=bl.employees||op.employees||window.__qmPersons||[];
    return {
      buerostammdaten:gAiPick(op,['companyName','name','street','address','postal','city','phone','email','fax','website','tax','court','iban','bic','bank'],180),
      bankverbindungen:gAiList(banks,4,b=>gAiPick(b,['name','bank','iban','bic','accountHolder'],120)),
      mitarbeitende:gAiList(employees,10,e=>gAiPick(e,['maKennung','firstName','lastName','name','role','email','phone'],140))
    };
  }
  function gAiCalendarTodoContext(){
    const calKey=window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1';
    const todoKey=window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1';
    const cal=gAiLocalJson(calKey);
    const todo=gAiLocalJson(todoKey);
    const calItems=Array.isArray(cal)?cal:(cal&&Array.isArray(cal.events)?cal.events:[]);
    const todoItems=Array.isArray(todo)?todo:(todo&&Array.isArray(todo.todos)?todo.todos:[]);
    return {
      aktuelleTermine:gAiUpcomingDates(calItems,12).map(e=>gAiPick(e,['title','summary','caseName','caseId','start','end','startDate','endDate','date','location','description','calendarId'],220)),
      aktuelleAufgaben:gAiUpcomingDates(todoItems,14).map(t=>gAiPick(t,['title','summary','caseName','caseId','due','dueDate','date','status','priority','listId','notes','description'],220))
    };
  }
  function gAiAppState(){
    try{
      const appState=typeof window.__appState==='function'?window.__appState():null;
      if(appState&&typeof appState==='object')return appState;
    }catch(_e){}
    /* Rueckfall fuer Einzeltests und aeltere exportierte App-Dateien ohne Getter. */
    try{
      if(typeof state!=='undefined'&&state&&typeof state==='object')return state;
    }catch(_e){}
    return (window.state&&typeof window.state==='object')?window.state:{};
  }
  function gAiCaseData(){
    const appState=gAiAppState();
    const live=(appState.caseData&&typeof appState.caseData==='object')?appState.caseData:{};
    let cached={};
    try{
      const activeId=window.__activeServerCaseId||appState.activeCaseId||appState.currentCaseId||window.__activeOnlineCaseId||'';
      const entry=window.__onlineCaseCache&&typeof window.__onlineCaseCache.get==='function'&&activeId?window.__onlineCaseCache.get(activeId):null;
      const data=entry&&entry.data&&typeof entry.data==='object'?entry.data:{};
      const stam=data.stammdaten&&typeof data.stammdaten==='object'?data.stammdaten:{};
      cached=Object.assign({},stam);
      if(!cached.contacts&&Array.isArray(data.contacts))cached.contacts=data.contacts;
      if(!cached.documentationEntries&&Array.isArray(data.documentationEntries))cached.documentationEntries=data.documentationEntries;
    }catch(_e){}
    const merged=Object.assign({},cached,live);
    ['contacts','documentationEntries','benefits','identifiers','insurances','banks','socialNetwork','handkasse','schuldenregulierung','approvals','fristen'].forEach(k=>{
      if((!Array.isArray(merged[k])||!merged[k].length)&&Array.isArray(cached[k])&&cached[k].length)merged[k]=cached[k];
    });
    return merged;
  }
  function gAiCaseMails(){
    const cd=gAiCaseData(),name=((typeof fullName==='function'?fullName():'')||'').toLowerCase();
    const pools=[
      window.bueroLocal&&window.bueroLocal.mailMessages,
      window.bueroLocal&&window.bueroLocal.mails,
      window.bueroLocal&&window.bueroLocal.inboxDocuments,
      cd.mails,
      cd.mailMessages,
      cd.emails
    ].filter(Array.isArray);
    const rows=[].concat(...pools);
    return gAiList(rows,80,m=>m).filter(m=>{
      const hay=JSON.stringify(gAiPick(m,['caseId','caseName','subject','from','to','sender','recipient','text','body','snippet','folder'],500)).toLowerCase();
      return !name||hay.includes(name)||hay.includes(String(cd.id||'').toLowerCase())||hay.includes(String(cd.care&&cd.care.fileNumber||'').toLowerCase());
    }).slice(-8).map(m=>gAiPick(m,['date','receivedAt','sentAt','from','to','sender','recipient','subject','snippet','text','body','folder'],500));
  }
  function gAiDirectHealthFacts(){
    try{
      const cd=gAiCaseData();
      const h=(cd.healthInfo&&typeof cd.healthInfo==='object')?cd.healthInfo:{};
      const hs=(cd.health&&typeof cd.health==='object')?cd.health:{};
      const lines=[];
      const first=(...vals)=>vals.find(gAiUseful);
      const add=(label,value,max)=>{
        if(!gAiUseful(value))return;
        lines.push(label+': '+gAiTrim(value,max||420));
      };
      add('Krankenkasse',first(h.insurance,h.insurer,h.healthInsurance,hs.insurance,hs.insurer,hs.healthInsurance),180);
      add('Versichertennummer',first(h.insuranceNumber,h.memberNumber,h.policyNumber,hs.insuranceNumber,hs.memberNumber,hs.policyNumber),140);
      add('Pflegegrad',first(h.careLevel,h.pflegegrad,hs.careLevel,hs.pflegegrad),80);
      add('GdB',first(h.disabilityDegree,h.gdb,hs.disabilityDegree,hs.gdb),80);
      add('Merkzeichen',first(h.marksText,Array.isArray(h.marks)?h.marks.join(', '):'',hs.marksText,Array.isArray(hs.marks)?hs.marks.join(', '):''),160);
      add('Zuzahlungsbefreiung',first(h.copayExemption,h.copaymentExemptionYear,hs.copayExemption,hs.copaymentExemptionYear),120);
      add('Blutgruppe',first(h.bloodType,hs.bloodType),80);
      add('Allergien/Unverträglichkeiten',first(h.allergies,hs.allergies),360);
      if(Array.isArray(h.diagnoses)&&h.diagnoses.length){
        const vals=h.diagnoses.slice(0,8).map(d=>[d.icd||d.code,d.text||d.name||d.diagnosis,d.since?('seit '+d.since):''].filter(Boolean).join(' ')).filter(Boolean);
        if(vals.length)lines.push('Diagnosen: '+vals.join('; '));
      }
      add('Diagnose-Anmerkungen',first(h.diagnosesNotes,h.diagnosisNotes,hs.diagnosesNotes,hs.diagnosisNotes),500);
      if(Array.isArray(h.medications)&&h.medications.length){
        const vals=h.medications.slice(0,8).map(m=>[m.name||m.medication,m.dose||m.strength,m.schedule||m.intake].filter(Boolean).join(' ')).filter(Boolean);
        if(vals.length)lines.push('Medikation: '+vals.join('; '));
      }
      if(Array.isArray(h.appointments)&&h.appointments.length){
        const vals=h.appointments.slice(0,5).map(a=>[a.doctor||a.name,a.reason||a.occasion,a.from||a.date,a.to?('bis '+a.to):'',a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean);
        if(vals.length)lines.push('Arzttermine: '+vals.join('; '));
      }
      if(Array.isArray(h.hospital)&&h.hospital.length){
        const vals=h.hospital.slice(0,5).map(a=>[a.clinic||a.facility,a.reason,a.from?('ab '+a.from):'',a.to?('bis '+a.to):'',a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean);
        if(vals.length)lines.push('Krankenhaus/Pflege: '+vals.join('; '));
      }
      if(Array.isArray(h.procedures)&&h.procedures.length){
        const vals=h.procedures.slice(0,5).map(a=>[a.procedure||a.treatment,a.doctor,a.from||a.date,a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean);
        if(vals.length)lines.push('Behandlungen/Eingriffe: '+vals.join('; '));
      }
      if(Array.isArray(h.doctors)&&h.doctors.length){
        const vals=h.doctors.slice(0,6).map(d=>[d.name,d.field||d.specialty,d.phone,d.email].filter(Boolean).join(' · ')).filter(Boolean);
        if(vals.length)lines.push('Ärzte/Behandler: '+vals.join('; '));
      }
      if(Array.isArray(h.emergency)&&h.emergency.length){
        const vals=h.emergency.slice(0,4).map(e=>[e.name,e.relation,e.phone,e.email].filter(Boolean).join(' · ')).filter(Boolean);
        if(vals.length)lines.push('Notfallkontakte: '+vals.join('; '));
      }
      add('Gesundheitliche Hinweise',first(h.notes,h.note,h.remarks,hs.notes,hs.note,hs.remarks),600);
      const docs=Array.isArray(cd.documentationEntries)?cd.documentationEntries:[];
      const healthDocs=docs.filter(e=>e&&(e.source==='healthinfo'||e.__hiKey||/gesundheit/i.test(String(e.actorGroup||'')))).slice(-5).map(e=>[e.date||e.year,e.actor||e.actorGroup,e.type,e.detail,e.freeDetail,e.note].filter(Boolean).join(' · ')).filter(Boolean);
      if(healthDocs.length)lines.push('Gesundheitsbezogene Dokumentation: '+healthDocs.map(x=>gAiTrim(x,360)).join(' | '));
      return lines.length?lines.join('\n'):'Keine Gesundheitsdaten im aktuellen Fall gefunden.';
    }catch(_e){return 'Gesundheitsdaten konnten nicht gelesen werden.'}
  }
  function gAiDirectModuleFacts(){
    try{
      const cd=gAiCaseData();
      const sections=[];
      const addSection=(title,lines)=>{
        lines=(Array.isArray(lines)?lines:[]).filter(Boolean);
        if(lines.length)sections.push(title+':\n- '+lines.join('\n- '));
      };
      const val=(obj,keys)=>keys.map(k=>obj&&obj[k]).find(gAiUseful);
      const row=(obj,keys,max)=>{
        const parts=keys.map(k=>val(obj,[k])).filter(gAiUseful).map(v=>gAiTrim(v,max||180));
        return parts.join(' · ');
      };
      const rows=(arr,limit,keys,max)=>gAiList(arr,limit,x=>row(x,keys,max)).filter(Boolean);
      const person=cd.person||{},care=cd.care||{};
      addSection('Person und Betreuung',[
        row(person,['title','firstName','lastName','birthName','birthDate','gender','nationality','religion'],160),
        row(care,['court','courtPlace','fileNumber','authority','authorityFileNumber','careSince','decisionDate','reportPeriod','careEnd'],180),
        Array.isArray(care.taskAreaDetails)&&care.taskAreaDetails.length?'Aufgabenkreise: '+care.taskAreaDetails.slice(0,14).map(a=>typeof a==='string'?a:row(a,['name','label','detail','note'],120)).filter(Boolean).join('; '):'',
        Array.isArray(care.taskAreas)&&care.taskAreas.length?'Aufgabenkreise: '+care.taskAreas.slice(0,14).map(a=>typeof a==='string'?a:row(a,['name','label'],100)).filter(Boolean).join('; '):''
      ]);
      addSection('Aktuelle Leistungen, Wohnen, Bank und Versicherungen',[
        ...rows(cd.benefits,8,['benefit','category','provider','amount','frequency','status','from','to','fileNumber'],180).map(x=>'Leistung: '+x),
        cd.livelihood&&gAiUseful(cd.livelihood)?'Lebensunterhalt: '+gAiTrim(JSON.stringify(cd.livelihood),900):'',
        cd.accommodation&&gAiUseful(cd.accommodation)?'Wohnen: '+gAiTrim(JSON.stringify(gAiPick(cd.accommodation,['type','street','house','postal','city','landlord','rent','heating','size','rooms','note'],180)),650):'',
        ...rows(cd.banks,6,['bank','institution','accountHolder','iban','bic','accountType','status'],140).map(x=>'Bank: '+x),
        ...rows(cd.insurances,8,['type','provider','policyNumber','status','amount','from','to','note'],160).map(x=>'Versicherung: '+x)
      ]);
      const ids=rows(cd.identifiers,10,['type','kind','number','status','issuer','validFrom','validUntil','note'],150);
      addSection('Personenidentifikationsnummern',ids);
      addSection('Handkasse',[
        'Summe Einnahmen: '+gAiMoneyTotal((cd.handkasse||[]).filter(x=>/einnahme/i.test(String(x&&x.type||''))),'amount'),
        'Summe Ausgaben: '+gAiMoneyTotal((cd.handkasse||[]).filter(x=>/ausgabe/i.test(String(x&&x.type||''))),'amount'),
        ...rows(cd.handkasse,8,['date','type','recipient','purpose','category','amount','interval','balance'],150)
      ]);
      const assets=cd.assets||{};
      addSection('Vermögensaufstellung',[
        ...rows(assets.begin,6,['type','category','details','institution','value','note'],150).map(x=>'Anfang: '+x),
        ...rows(assets.end,6,['type','category','details','institution','value','note'],150).map(x=>'Ende: '+x),
        ...rows(assets.debtsBegin,5,['type','category','details','institution','value','source','note'],150).map(x=>'Schuld Anfang: '+x),
        ...rows(assets.debtsEnd,5,['type','category','details','institution','value','source','note'],150).map(x=>'Schuld Ende: '+x)
      ]);
      addSection('Schuldenregulierung',rows(cd.schuldenregulierung,10,['creditor','inkasso','claimant','amount','paid','remaining','rate','interval','status','since','due','note'],180));
      addSection('Genehmigungen und Vorsorge',[
        ...rows(cd.approvals,8,['category','subject','status','date','courtFileNumber','decision','validUntil','note'],170).map(x=>'Genehmigung: '+x),
        cd.provisions&&gAiUseful(cd.provisions)?'Vorsorge/Sterbeangelegenheiten: '+gAiTrim(JSON.stringify(cd.provisions),900):''
      ]);
      addSection('Kontakte und soziales Netzwerk',[
        ...rows(cd.socialNetwork,8,['role','relation','firstName','lastName','name','institution','phone','mobile','email','note'],160).map(x=>'Soziales Netzwerk: '+x),
        ...rows(cd.contacts,14,['role','status','institution','firstName','lastName','name','street','house','postal','city','phone','mobile','email','fileNumber'],160).map(x=>'Adressbuch: '+x)
      ]);
      addSection('Fristen, Aufgaben und Kalender',[
        ...rows(cd.fristen,10,['title','name','category','due','dueDate','date','status','repeat','description','note'],170).map(x=>'Frist: '+x),
        ...gAiCalendarTodoContext().aktuelleAufgaben.slice(0,10).map(t=>'Aufgabe: '+gAiTrim(JSON.stringify(t),260)),
        ...gAiCalendarTodoContext().aktuelleTermine.slice(0,10).map(e=>'Termin: '+gAiTrim(JSON.stringify(e),260))
      ]);
      const office=gAiOfficeContext();
      addSection('Büroorganisation',[
        office.buerostammdaten&&gAiUseful(office.buerostammdaten)?'Büro: '+gAiTrim(JSON.stringify(office.buerostammdaten),500):'',
        ...gAiList(office.mitarbeitende,8,e=>'Mitarbeiter/in: '+gAiTrim(JSON.stringify(e),180)),
        ...gAiList(office.bankverbindungen,4,b=>'Büro-Bank: '+gAiTrim(JSON.stringify(b),160))
      ]);
      const cr=typeof currentReport!=='undefined'?currentReport:'';
      const appState=gAiAppState();
      const report=(appState.reports&&appState.reports[cr])||{};
      addSection('Fallakte, Archiv und Mails',[
        ...gAiList(appState.archives||[],4,gAiArchiveSnippet).map(a=>'Archivdokument: '+gAiTrim(JSON.stringify(a),700)),
        ...Object.entries(report.fields||{}).filter(([,e])=>gAiUseful(e&&e.value)).slice(0,8).map(([id,e])=>'Aktuelles Dokumentfeld '+id+': '+gAiTrim(e.value,320)),
        ...gAiCaseMails().slice(0,5).map(m=>'Mail: '+gAiTrim(JSON.stringify(m),520))
      ]);
      return sections.length?sections.join('\n\n').slice(0,12000):'Keine weiteren Primärdaten im aktuellen Fall gefunden.';
    }catch(_e){return 'Weitere Primärdaten konnten nicht gelesen werden.'}
  }
  function gAiFactSummary(ctx){
    try{
      const fm=(ctx&&ctx.fachmodule)||{},ap=(ctx&&ctx.aktuellePerson)||{},h=(fm.gesundheit&&fm.gesundheit.uebersicht)||{},hs=(fm.gesundheit&&fm.gesundheit.stammdaten)||{};
      const lines=[];
      if(ap.name)lines.push('Betroffene Person: '+ap.name);
      if(ap.betreuung&&ap.betreuung.fileNumber)lines.push('Gerichtsaktenzeichen: '+ap.betreuung.fileNumber);
      if(hs.careLevel||h.careLevel)lines.push('Pflegegrad: '+(h.careLevel||hs.careLevel));
      if(h.insurance)lines.push('Krankenkasse: '+h.insurance);
      if(h.insuranceNumber)lines.push('Versichertennummer: '+h.insuranceNumber);
      if(h.bloodType)lines.push('Blutgruppe: '+h.bloodType);
      if(h.allergies)lines.push('Allergien/Unverträglichkeiten: '+h.allergies);
      if(Array.isArray(h.diagnoses)&&h.diagnoses.length)lines.push('Diagnosen: '+h.diagnoses.slice(0,8).map(d=>[d.icd,d.text,d.since?('seit '+d.since):''].filter(Boolean).join(' ')).filter(Boolean).join('; '));
      if(h.diagnosesNotes)lines.push('Diagnose-Anmerkungen: '+gAiTrim(h.diagnosesNotes,420));
      if(Array.isArray(h.medications)&&h.medications.length)lines.push('Medikation: '+h.medications.slice(0,8).map(m=>[m.name,m.dose,m.schedule].filter(Boolean).join(' ')).filter(Boolean).join('; '));
      if(Array.isArray(h.appointments)&&h.appointments.length)lines.push('Arzttermine: '+h.appointments.slice(0,5).map(a=>[a.doctor,a.reason,a.from?('am '+a.from):'',a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
      if(Array.isArray(h.hospital)&&h.hospital.length)lines.push('Krankenhaus/Pflegeleistungen: '+h.hospital.slice(0,5).map(a=>[a.clinic,a.reason,a.from?('ab '+a.from):'',a.to?('bis '+a.to):'',a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
      if(Array.isArray(h.procedures)&&h.procedures.length)lines.push('Eingriffe/Behandlungen: '+h.procedures.slice(0,5).map(a=>[a.procedure,a.doctor,a.from?('am '+a.from):'',a.note,a.recommendation].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
      if(Array.isArray(h.doctors)&&h.doctors.length)lines.push('Ärzte/Behandler: '+h.doctors.slice(0,6).map(d=>[d.name,d.field,d.phone,d.email].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
      if(Array.isArray(h.emergency)&&h.emergency.length)lines.push('Notfallkontakte: '+h.emergency.slice(0,4).map(e=>[e.name,e.relation,e.phone,e.email].filter(Boolean).join(' · ')).filter(Boolean).join('; '));
      if(h.notes)lines.push('Gesundheitliche Hinweise: '+gAiTrim(h.notes,420));
      const benefits=(fm.leistungenUndLebensunterhalt&&fm.leistungenUndLebensunterhalt.stammdatenLeistungen)||[];
      if(Array.isArray(benefits)&&benefits.length)lines.push('Aktuelle Leistungen: '+benefits.slice(0,6).map(b=>[b.benefit,b.category,b.provider,b.amount].filter(Boolean).join(' / ')).filter(Boolean).join('; '));
      if(Array.isArray(fm.aufgabenkreise)&&fm.aufgabenkreise.length)lines.push('Aufgabenkreise: '+fm.aufgabenkreise.slice(0,12).map(a=>typeof a==='string'?a:a.name||a.label||'').filter(Boolean).join(', '));
      if(Array.isArray(fm.sozialesNetzwerk)&&fm.sozialesNetzwerk.length)lines.push('Soziales Netzwerk: '+fm.sozialesNetzwerk.slice(0,8).map(s=>[s.role,s.name,s.firstName&&s.lastName?[s.firstName,s.lastName].join(' '):'',s.institution].filter(Boolean).join(' ')).filter(Boolean).join('; '));
      return lines.length?lines.join('\n'):'Keine priorisierten Kurzfakten vorhanden.';
    }catch(_e){return 'Kurzfakten konnten nicht erstellt werden.'}
  }
  function gAiModuleContext(){
    const cd=gAiCaseData();
    const cr=typeof currentReport!=='undefined'?currentReport:'';
    const appState=gAiAppState();
    const report=(appState.reports&&appState.reports[cr])||{};
    const def=(typeof REPORTS!=='undefined'&&REPORTS.find)?REPORTS.find(r=>r.id===cr):null;
    const handkasse=gAiList(cd.handkasse,12,r=>gAiPick(r,['date','type','recipient','purpose','category','amount','interval','balance'],180));
    const assets=cd.assets||{};
    const schulden=gAiList(cd.schuldenregulierung,12,r=>gAiPick(r,['creditor','inkasso','claimant','amount','paid','remaining','rate','interval','status','since','due','note'],220));
    const approvals=gAiList(cd.approvals,10,a=>gAiPick(a,['category','subject','status','date','courtFileNumber','note','decision','validUntil'],220));
    const provisions=cd.provisions||{};
    return {
      aktuellePerson:{
        name:(typeof fullName==='function'?fullName():'')||'',
        person:cd.person||{},
        betreuung:cd.care||{}
      },
      aktuellesDokument:{
        id:cr,
        titel:def&&def.title||'',
        zeitraum:report.meta||{}
      },
      fachmodule:{
        gesundheit:{
          stammdaten:cd.health||{},
          uebersicht:cd.healthInfo||{}
        },
        leistungenUndLebensunterhalt:{
          stammdatenLeistungen:cd.benefits||[],
          lebensunterhalt:cd.livelihood||{}
        },
        wohnen:cd.accommodation||{},
        versicherungen:cd.insurances||[],
        bankdaten:cd.banks||[],
        personenidentifikation:gAiList(cd.identifiers,10,i=>gAiPick(i,['type','kind','number','status','validFrom','validUntil','issuer','note'],160)),
        handkasse:{
          letzteBuchungen:handkasse,
          summeEinnahmen:gAiMoneyTotal((cd.handkasse||[]).filter(x=>/einnahme/i.test(String(x&&x.type||''))),'amount'),
          summeAusgaben:gAiMoneyTotal((cd.handkasse||[]).filter(x=>/ausgabe/i.test(String(x&&x.type||''))),'amount')
        },
        vermoegensaufstellung:{
          anfang:gAiList(assets.begin,10,a=>gAiPick(a,['type','category','details','institution','value','note'],180)),
          ende:gAiList(assets.end,10,a=>gAiPick(a,['type','category','details','institution','value','note'],180)),
          schuldenAnfang:gAiList(assets.debtsBegin,8,a=>gAiPick(a,['type','category','details','institution','value','source','note'],180)),
          schuldenEnde:gAiList(assets.debtsEnd,8,a=>gAiPick(a,['type','category','details','institution','value','source','note'],180))
        },
        schuldenregulierung:schulden,
        genehmigungen:approvals,
        vorsorgeUndSterbeangelegenheiten:gAiPick(provisions,Object.keys(provisions||{}).slice(0,30),220),
        sozialesNetzwerk:cd.socialNetwork||[],
        adressbuchKontakte:gAiList(cd.contacts,18,c=>gAiPick(c,['role','status','institution','firstName','lastName','name','street','house','postal','city','phone','mobile','email','fax','fileNumber'],160)),
        aufgabenkreise:(cd.care&&((cd.care.taskAreaDetails&&cd.care.taskAreaDetails.length?cd.care.taskAreaDetails:cd.care.taskAreas)))||[],
        fristen:cd.fristen||[],
        bedarfeUndWille:window.__goalDecisionPlanningBridge?.context(cd)||cd.goalDecisionPlanning||{version:1,entries:[],byType:{}},
        dokumentation:(cd.history||[]).slice(-30)
      },
      kalenderUndAufgaben:gAiCalendarTodoContext(),
      bueroorganisation:gAiOfficeContext(),
      fallakteUndArchiv:{
        archivdokumente:gAiList(appState.archives||[],6,gAiArchiveSnippet),
        aktuelleDokumentfelder:Object.entries(report.fields||{}).filter(([,e])=>gAiUseful(e&&e.value)).slice(0,12).map(([id,e])=>({feld:id,text:gAiTrim(e.value,360)}))
      },
      fallbezogeneMails:gAiCaseMails()
    };
  }
  function gAiCompactFall(){
    try{
      const cd=gAiCaseData();
      if(!cd)return 'Kein aktueller Fallkontext verfügbar.';
      const focused=gAiModuleContext();
      let compact=null;
      try{compact=(typeof compactAIContext==='function')?compactAIContext():null}catch(_e){}
      return JSON.stringify({priorisierteFallmodule:focused,dokumentKontext:compact},null,2).slice(0,18000);
    }catch(_e){return 'Fallkontext konnte nicht gelesen werden.'}
  }
  function gAiFieldLabel(el){
    const parts=[];
    try{
      const id=el.id;
      if(id){
        const l=document.querySelector('label[for="'+CSS.escape(id)+'"]');
        if(l&&l.textContent)parts.push(l.textContent.trim());
      }
    }catch(_e){}
    try{
      const ownLabel=el.closest('label');
      if(ownLabel&&ownLabel.textContent)parts.push(ownLabel.textContent.trim());
    }catch(_e){}
    ['aria-label','placeholder','name','data-field','data-key'].forEach(attr=>{
      const v=el.getAttribute&&el.getAttribute(attr);
      if(v)parts.push(v.trim());
    });
    try{
      const section=el.closest('.section,.card,.modal-box,.form-section,.accordion-panel,.st-section,.box');
      const h=section&&section.querySelector('h1,h2,h3,h4,.section-title,.card-title,.accordion-title,.st-section-title');
      if(h&&h.textContent)parts.push('Bereich: '+h.textContent.trim());
    }catch(_e){}
    const seen=new Set();
    return parts.map(x=>String(x||'').replace(/\s+/g,' ').trim()).filter(x=>x&&!seen.has(x)&&seen.add(x)).slice(0,5).join(' · ')||'Freies Textfeld';
  }
  function gAiNorm(value){
    return String(value==null?'':value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9äöüß]+/g,' ').replace(/\s+/g,' ').trim();
  }
  function gAiCurrentDocumentTitle(){
    try{
      const cr=typeof currentReport!=='undefined'?currentReport:'';
      const def=(typeof REPORTS!=='undefined'&&Array.isArray(REPORTS))?REPORTS.find(r=>r&&r.id===cr):null;
      return [def&&def.title,cr].filter(Boolean).join(' · ');
    }catch(_e){return ''}
  }
  function gAiTopicIds(command,label,currentText){
    const query=gAiNorm([command,label,String(currentText||'').slice(0,1800),gAiCurrentDocumentTitle()].join(' '));
    const rules=[
      ['health',/(gesund|diagnos|erkrank|krank|medizin|medik|pflegegrad|allerg|arzt|behandl|therap|icd|blutgruppe|krankenhaus)/],
      ['livelihood',/(lebensunterhalt|einnahm|ausgab|sozialleistung|leistungsbescheid|leistungsbezug|wohngeld|arbeitgeber|lohn|gehalt|bewilligung|bescheid)/],
      ['cash',/(handkasse|kassenbuch|taschengeld|barbestand|buchung)/],
      ['assets',/(vermogen|vermogensaufstellung|anlage|guthaben|kontoubersicht)/],
      ['debt',/(schuld|glaubiger|forderung|inkasso|rate|restschuld)/],
      ['approval',/(genehmigung|beschluss|gerichtliche erlaubnis|einwilligung)/],
      ['provision',/(vorsorge|sterbe|bestattung|patientenverfugung|vollmacht|testament)/],
      ['identifier',/(identifikationsnummer|identnummer|steuer.?id|rentenversicherungsnummer|ausweisnummer|personenident)/],
      ['contact',/(adressbuch|kontakt|soziales netzwerk|angehorig|bezugsperson|institution)/],
      ['schedule',/(frist|aufgabe|termin|kalender|wiedervorlage|fallig)/],
      ['office',/(buroorganisation|mitarbeiter|burostammdaten|kanzlei|betreuungsburo)/],
      ['archive',/(fallakte|archiv|archivdokument|unterlage|dokumentinhalt|vorbericht)/],
      ['mail',/(e-?mail|posteingang|absender|empfanger|nachricht)/],
      ['documentation',/(falldokumentation|dokumentationseintrag|dokumentationsverlauf|doku\b|kontaktbericht)/],
      ['insurance',/(versicherung|versichertennummer|krankenkasse|police)/],
      ['bank',/(bank|iban|bic|konto|kontoverbindung)/],
      ['housing',/(wohnung|wohnen|miete|vermieter|wohnkosten|unterkunft)/],
      ['person',/(stammdaten|geburts|aktenzeichen|aufgabenkreis|betroffene person|mandant)/]
    ];
    const ids=rules.filter(([,rx])=>rx.test(query)).map(([id])=>id);
    return ids.length?ids:['general'];
  }
  function gAiEvidence(command,label,currentText,overrideData){
    const overrideRoot=overrideData&&overrideData.data&&typeof overrideData.data==='object'?overrideData.data:overrideData;
    const cd=(overrideRoot&&typeof overrideRoot==='object')
      ?(overrideRoot.stammdaten&&typeof overrideRoot.stammdaten==='object'?Object.assign({},overrideRoot.stammdaten,overrideRoot):overrideRoot)
      :gAiCaseData();
    const ids=gAiTopicIds(command,label,currentText);
    const groups={};
    const group=(id,title)=>{
      if(!ids.includes(id))return null;
      return groups[id]||(groups[id]={id,title,facts:[],anchors:[],required:[]});
    };
    const add=(g,label2,value,required)=>{
      if(!g||!gAiUseful(value))return;
      const raw=typeof value==='object'?JSON.stringify(value):String(value);
      const clean=gAiTrim(raw,420);
      if(!clean||g.facts.includes(label2+': '+clean))return;
      g.facts.push(label2+': '+clean);
      if(clean.length>=2&&!g.anchors.includes(clean))g.anchors.push(clean);
      if(required&&clean.length>=2&&!g.required.includes(clean))g.required.push(clean);
    };
    const addRows=(g,prefix,arr,keys,limit)=>{
      gAiList(arr,limit||6,x=>x).forEach((x,i)=>{
        if(!x||typeof x!=='object')return;
        const parts=(keys||Object.keys(x).slice(0,8)).map(k=>x[k]).filter(gAiUseful).map(v=>gAiTrim(v,140));
        if(parts.length)add(g,prefix+' '+(i+1),parts.join(' · '),false);
      });
    };
    const addObject=(g,prefix,obj,limit)=>{
      if(!g||!obj||typeof obj!=='object')return;
      let count=0;
      const walk=(value,path,depth)=>{
        if(count>=(limit||10)||depth>2||value==null)return;
        if(Array.isArray(value)){
          value.slice(0,5).forEach((v,i)=>walk(v,path+' '+(i+1),depth+1));
          return;
        }
        if(typeof value==='object'){
          Object.keys(value).filter(k=>!/^(__|html|dataurl|base64|binary|contenthtml)/i.test(k)).slice(0,14).forEach(k=>walk(value[k],path+' '+k,depth+1));
          return;
        }
        if(!gAiUseful(value))return;
        const text=String(value);
        if(text.length>600)return;
        add(g,path,text,false);
        count++;
      };
      walk(obj,prefix,0);
    };
    const person=cd.person||{},care=cd.care||{};
    const name=[person.firstName,person.lastName].filter(Boolean).join(' ')||((typeof fullName==='function'&&fullName())||'');

    const health=group('health','Gesundheit');
    const hs=(cd.health&&typeof cd.health==='object')?cd.health:{};
    const hi=(cd.healthInfo&&typeof cd.healthInfo==='object')?cd.healthInfo:{};
    const diagnoses=(Array.isArray(hi.diagnoses)&&hi.diagnoses.length?hi.diagnoses:(Array.isArray(hs.diagnoses)?hs.diagnoses:[]));
    diagnoses.slice(0,8).forEach((d,i)=>{
      const code=d&&(d.icd||d.code),text=d&&(d.text||d.name||d.diagnosis),since=d&&d.since;
      add(health,'Diagnose '+(i+1),[code,text,since?('seit '+since):''].filter(Boolean).join(' · '),true);
      if(health&&code&&!health.required.includes(String(code)))health.required.push(String(code));
      if(health&&text&&!health.required.includes(String(text)))health.required.push(String(text));
    });
    add(health,'Pflegegrad',hi.careLevel||hi.pflegegrad||hs.careLevel||hs.pflegegrad,!diagnoses.length);
    add(health,'Krankenkasse',hi.insurance||hi.insurer||hi.healthInsurance||hs.insurance||hs.insurer||hs.healthInsurance,false);
    add(health,'Versichertennummer',hi.insuranceNumber||hi.memberNumber||hi.policyNumber||hs.insuranceNumber||hs.memberNumber||hs.policyNumber,false);
    add(health,'Allergien/Unverträglichkeiten',hi.allergies||hs.allergies,!diagnoses.length);
    add(health,'Diagnose-Anmerkungen',hi.diagnosesNotes||hi.diagnosisNotes||hs.diagnosesNotes||hs.diagnosisNotes,false);
    addRows(health,'Medikation',hi.medications||hs.medications,['name','medication','dose','strength','schedule','intake'],6);
    addRows(health,'Arzttermin',hi.appointments||hs.appointments,['doctor','name','reason','occasion','from','date','to','note','recommendation'],5);
    addObject(health,'Gesundheit',hi,10);

    const livelihood=group('livelihood','Leistungen und Lebensunterhalt');
    addRows(livelihood,'Leistung',cd.benefits,['benefit','category','provider','amount','frequency','status','from','to','fileNumber'],8);
    addObject(livelihood,'Lebensunterhalt',cd.livelihood,12);
    const cash=group('cash','Handkasse');
    addRows(cash,'Buchung',cd.handkasse,['date','type','recipient','purpose','category','amount','interval','balance'],8);
    const assets=group('assets','Vermögensaufstellung'),assetData=cd.assets||{};
    addRows(assets,'Anfangsvermögen',assetData.begin,['type','category','details','institution','value','note'],6);
    addRows(assets,'Abschlussvermögen',assetData.end,['type','category','details','institution','value','note'],6);
    addRows(assets,'Schuld',([].concat(assetData.debtsBegin||[],assetData.debtsEnd||[])),['type','category','details','institution','value','source','note'],6);
    const debt=group('debt','Schuldenregulierung');
    addRows(debt,'Forderung',cd.schuldenregulierung,['creditor','inkasso','claimant','amount','paid','remaining','rate','interval','status','since','due','note'],10);
    const approval=group('approval','Genehmigungen');
    addRows(approval,'Genehmigung',cd.approvals,['category','subject','status','date','courtFileNumber','decision','validUntil','note'],8);
    const provision=group('provision','Vorsorge- und Sterbeangelegenheiten');
    addObject(provision,'Vorsorge',cd.provisions,14);
    const identifier=group('identifier','Personenidentifikationsnummern');
    addRows(identifier,'Identifikation',cd.identifiers,['type','kind','number','status','issuer','validFrom','validUntil','note'],10);
    const contact=group('contact','Adressbuch und Kontakte');
    addRows(contact,'Kontakt',cd.contacts,['role','status','institution','firstName','lastName','name','phone','mobile','email','fileNumber'],12);
    addRows(contact,'Soziales Netzwerk',cd.socialNetwork,['role','relation','firstName','lastName','name','institution','phone','mobile','email','note'],8);
    const schedule=group('schedule','Fristen, Aufgaben und Kalender');
    addRows(schedule,'Frist',cd.fristen,['title','name','category','due','dueDate','date','status','repeat','description','note'],10);
    const scheduleData=gAiCalendarTodoContext();
    addRows(schedule,'Aufgabe',scheduleData.aktuelleAufgaben,null,10);
    addRows(schedule,'Termin',scheduleData.aktuelleTermine,null,10);
    const office=group('office','Büroorganisation');
    addObject(office,'Büro',gAiOfficeContext(),14);
    const archive=group('archive','Fallakte und Archiv');
    addRows(archive,'Archivdokument',gAiAppState().archives||[],['name','title','date','category','text','content','ocrText','summary'],5);
    const mail=group('mail','Fallbezogene Mails');
    addRows(mail,'Mail',gAiCaseMails(),['date','receivedAt','sentAt','from','to','sender','recipient','subject','snippet','text','body'],6);
    const documentation=group('documentation','Falldokumentation');
    addRows(documentation,'Dokumentation',cd.documentationEntries||cd.history,['date','year','actor','actorGroup','type','detail','freeDetail','note'],10);
    const insurance=group('insurance','Versicherungen');
    addRows(insurance,'Versicherung',cd.insurances,['type','provider','policyNumber','status','amount','from','to','note'],8);
    const bank=group('bank','Bankdaten');
    addRows(bank,'Bankverbindung',cd.banks,['bank','institution','accountHolder','iban','bic','accountType','status'],6);
    const housing=group('housing','Wohnen und Wohnkosten');
    addObject(housing,'Wohnen',cd.accommodation,12);
    const personGroup=group('person','Person und Betreuung');
    add(personGroup,'Betroffene Person',name,false);
    add(personGroup,'Geburtsdatum',person.birthDate,false);
    add(personGroup,'Gerichtsaktenzeichen',care.fileNumber,false);
    add(personGroup,'Betreuungsgericht',care.court,false);
    addRows(personGroup,'Aufgabenkreis',care.taskAreaDetails||care.taskAreas,['name','label','detail','note'],10);

    const result=Object.values(groups).filter(g=>g.facts.length);
    result.forEach(g=>{
      if(!g.required.length)g.required=g.anchors.filter(a=>gAiNorm(a).length>=4).slice(0,5);
    });
    return {ids,groups:result};
  }
  function gAiEvidenceText(evidence){
    const groups=evidence&&Array.isArray(evidence.groups)?evidence.groups:[];
    if(!groups.length)return 'Keine zusätzlichen themenspezifischen Primärdaten gefunden.';
    return groups.map(g=>g.title+':\n- '+g.facts.slice(0,14).join('\n- ')).join('\n\n').slice(0,9000);
  }
  function gAiAnchorHit(text,anchor){
    const hay=gAiNorm(text),needle=gAiNorm(anchor);
    if(!hay||!needle)return false;
    if(hay.includes(needle))return true;
    const stop=new Set(['seit','nicht','naher','bezeichnet','status','datum','betrag','aktuell','person','fall','offen','aktiv']);
    const tokens=needle.split(' ').filter(t=>t.length>=4&&!stop.has(t));
    return tokens.some(t=>hay.includes(t));
  }
  function gAiReviewAnswer(text,evidence){
    const value=String(text||'').trim(),groups=evidence&&Array.isArray(evidence.groups)?evidence.groups:[];
    const missing=groups.filter(g=>{
      const anchors=(g.required&&g.required.length?g.required:g.anchors)||[];
      return anchors.length&&!anchors.some(a=>gAiAnchorHit(value,a));
    });
    const anyAnchor=groups.some(g=>(g.anchors||[]).some(a=>gAiAnchorHit(value,a)));
    const evasive=groups.length&&!anyAnchor&&/(keine(?:n|r|s)?\s+(?:näheren?\s+)?(?:daten|informationen|angaben|unterlagen)|liegen\s+(?:derzeit\s+|im\s+aktuellen\s+fall\s+)?keine|nicht\s+möglich|nicht\s+beurteilbar|kann\s+(?:derzeit\s+)?nicht|nicht\s+vorhanden)/i.test(value);
    return {ok:!!value&&!missing.length&&!evasive,missing,evasive};
  }
  function gAiRetryPrompt(prompt,evidence,review){
    const missing=review&&review.missing&&review.missing.length?review.missing:(evidence&&evidence.groups)||[];
    const facts=missing.map(g=>g.title+':\n- '+g.facts.slice(0,10).join('\n- ')).join('\n\n');
    const mandatory=missing.map(g=>g.required&&g.required.length?(g.title+': '+g.required.slice(0,5).join(' | ')):'').filter(Boolean).join('\n');
    return String(prompt||'')+
      '\n\nQUALITÄTSKORREKTUR – DIE VORHERIGE ANTWORT WAR NICHT AUSREICHEND FALLBEZOGEN:\n'+
      'Erstelle den Text genau einmal neu. Die folgenden Primärdaten sind vorhanden und müssen konkret inhaltlich verwertet werden. Behaupte nicht, sie fehlten.\n\n'+facts+
      (mandatory?'\n\nMindestens einer dieser konkreten Antwortanker je Themenblock MUSS im Text erkennbar vorkommen:\n'+mandatory:'')+
      '\n\nFormuliere daraus einen natürlichen, fachlich vorsichtigen Nutztext. Trenne dokumentierte Tatsachen von Schlussfolgerungen; erfinde keine zusätzlichen Befunde, Auswirkungen, Daten oder Beträge.';
  }
  function gAiGroundAnswer(text,evidence,review){
    if(!review||review.ok)return String(text||'').trim();
    const groups=review.missing&&review.missing.length?review.missing:(evidence&&evidence.groups)||[];
    const prefix=groups.map(g=>g.facts.slice(0,2).join('. ')).filter(Boolean).join('. ');
    const cleaned=String(text||'').split(/(?<=[.!?])\s+/).filter(s=>!/(keine(?:n|r|s)?\s+(?:näheren?\s+)?(?:daten|informationen|angaben|unterlagen)|liegen\s+(?:derzeit\s+|im\s+aktuellen\s+fall\s+)?keine|nicht\s+möglich|nicht\s+beurteilbar|nicht\s+vorhanden)/i.test(s)).join(' ').trim();
    return [prefix&&prefix.replace(/[.\s]+$/,'')+'.',cleaned].filter(Boolean).join('\n\n').trim();
  }
  window.__gAiEvidence=gAiEvidence;
  window.__gAiCaseData=gAiCaseData;
  window.__gAiDirectHealthFacts=gAiDirectHealthFacts;
  window.__gAiEvidenceText=gAiEvidenceText;
  window.__gAiReviewAnswer=gAiReviewAnswer;
  window.__gAiRetryPrompt=gAiRetryPrompt;
  window.__gAiGroundAnswer=gAiGroundAnswer;
  function gAiPrompt(command,label,currentText,evidence){
    const base=(typeof window.__aiTpl==='function')?window.__aiTpl('field.inline'):(window.AI_PROMPT_DEFAULTS&&window.AI_PROMPT_DEFAULTS['field.inline']||'');
    evidence=evidence||gAiEvidence(command,label,currentText);
    const wantsWebSearch=gAiWantsWebSearch(command);
    const focused=gAiModuleContext();
    const facts=gAiFactSummary(focused);
    const directHealth=gAiDirectHealthFacts();
    const directModules=gAiDirectModuleFacts();
    const hasDirectHealth=!/^Keine Gesundheitsdaten/.test(directHealth)&&!/^Gesundheitsdaten konnten/.test(directHealth);
    const hasHealthFacts=hasDirectHealth||/^(Pflegegrad|Krankenkasse|Versichertennummer|Blutgruppe|Allergien|Diagnosen|Diagnose-Anmerkungen|Medikation|Arzttermine|Krankenhaus|Eingriffe|Ärzte|Notfallkontakte|Gesundheitliche Hinweise):/m.test(facts);
    return String(base||'')+
      'ANWEISUNG DES NUTZERS (im freien Textfeld eingegeben):\n'+String(command||'')+'\n\n'+
      'FELD/KONTEXT:\n'+String(label||'Freies Textfeld')+'\n\n'+
      'VERBINDLICHE, THEMATISCH AUSGEWÄHLTE PRIMÄRDATEN FÜR DIESE ANWEISUNG:\n'+gAiEvidenceText(evidence)+'\n\n'+
      'GESUNDHEITSDATEN LIVE AUS DEM AKTUELLEN FALL (bei Gesundheitstexten vorrangig verwenden):\n'+directHealth+'\n\n'+
      'WEITERE PRIMÄRDATEN LIVE AUS DEM AKTUELLEN FALL (bei passenden Themen vorrangig verwenden, kompakt halten):\n'+directModules+'\n\n'+
      'PRIORISIERTE KURZFAKTEN ZUM AKTUELLEN FALL (zuerst verwenden, wenn passend):\n'+facts+'\n\n'+
      'AKTUELLER FELDINHALT ALS KONTEXT (die @KI-Zeile wird ersetzt):\n'+String(currentText||'(leer)').slice(0,6000)+'\n\n'+
      'FALLKONTEXT (nur verwenden, wenn relevant; nichts erfinden):\n'+gAiCompactFall()+'\n\n'+
      (wantsWebSearch?'INTERNETRECHERCHE:\n- Recherchiere vor der Antwort im Internet und berücksichtige aktuelle, belastbare Erkenntnisse. Bevorzuge Primärquellen, Fachgesellschaften, Behörden und wissenschaftliche bzw. medizinische Institutionen.\n- Trenne streng zwischen dokumentierten Tatsachen des konkreten Falls und allgemeinem recherchiertem Fachwissen. Übertrage allgemeine mögliche Symptome, Folgen oder Risiken niemals ungeprüft als Tatsache auf die betreute Person.\n- Beziehe vorhandene Falldaten gezielt ein und kennzeichne allgemeine Erkenntnisse sprachlich als allgemein, möglich oder typisch.\n- Nenne am Ende knapp die wichtigsten verwendeten Quellen mit Titel bzw. Institution und direktem Link, sofern die Recherche Quellen liefert.\n- Schreibe trotz Quellen kompakt und passend für das aktuelle Textfeld.\n\n':'')+
      (hasHealthFacts?'GESUNDHEITSREGEL: Es sind Gesundheitsdaten vorhanden. Du MUSST die oben genannten Gesundheitsfakten konkret verwerten. Verboten sind pauschale Sätze wie „keine näheren Gesundheitsdaten“, „keine näheren Informationen“ oder „nicht möglich“, solange konkrete Diagnosen, Medikation, Allergien, Pflegegrad, Krankenkasse, Behandler oder Termine genannt sind. Fehlende Einzelheiten nur ergänzend und eng begrenzt als „nicht näher dokumentiert“ kennzeichnen.\n\n':'')+
      'WICHTIG: Wenn im Fallkontext konkrete Daten vorhanden sind (z. B. Diagnosen, Medikation, Allergien, Pflegegrad, Leistungen), verwende diese konkreten Daten. Schreibe NIEMALS Platzhalter wie <Diagnose>, <Datum>, <Beschreibung>, <...> oder ‹…›. Formuliere keinen Ablehnungstext, wenn verwertbare Falldaten vorhanden sind; schreibe dann einen knappen, faktenbasierten Nutztext.\n\n'+
      'Liefere AUSSCHLIESSLICH den fertigen Text, der die @KI-Anweisung ersetzt. Keine Überschrift, keine Erklärungen, keine Anführungszeichen um den Text.';
  }
  function gAiHasHealthFacts(){
    const direct=String(gAiDirectHealthFacts()||'');
    return !/^Keine Gesundheitsdaten/.test(direct)&&!/^Gesundheitsdaten konnten/.test(direct)&&/(Pflegegrad|Krankenkasse|Versichertennummer|Blutgruppe|Allergien|Diagnosen|Medikation|Arzttermine|Behandler|Gesundheitliche Hinweise):/i.test(direct);
  }
      function gAiProviderReady(){
    if(typeof providerCall!=='function'){
      try{toast('KI ist in diesem Fenster noch nicht verfügbar.')}catch(_e){}
      return null;
    }
    const cfg=(typeof ensureAIConfig==='function')?ensureAIConfig():{};
    if(typeof aiProviderKeyConfigured==='function'&&!aiProviderKeyConfigured(cfg.provider)){
      try{if(typeof showAISettings==='function')showAISettings()}catch(_e){}
      try{toast('Bitte zuerst den KI-Anbieter einrichten.')}catch(_e){}
      return null;
    }
    return cfg;
  }
  function gAiEligibleControl(el){
    if(!el||!el.tagName)return false;
    if(el.closest&&el.closest(SKIP_CLOSEST))return false;
    if(el.disabled||el.readOnly)return false;
    const tag=el.tagName.toUpperCase();
    if(tag==='TEXTAREA')return true;
    if(tag!=='INPUT')return false;
    const type=String(el.getAttribute('type')||'text').toLowerCase();
    if(!['','text'].includes(type))return false;
    const hint=String([el.id,el.name,el.placeholder,el.getAttribute('aria-label')].filter(Boolean).join(' ')).toLowerCase();
    if(/\b(search|suche|suchen|filter|kennwort|passwort|password|token|api|key)\b/.test(hint))return false;
    return true;
  }
  function gAiEligibleEditable(el){
    if(!el||!el.closest)return null;
    const body=el.closest('[contenteditable="true"],[contenteditable="plaintext-only"]');
    if(!body)return null;
    if(body.closest(SKIP_CLOSEST))return null;
    if(body.getAttribute('aria-readonly')==='true')return null;
    return body;
  }
  function gAiLineInfo(el){
    const val=String(el.value||'');
    if(el.tagName&&el.tagName.toUpperCase()==='INPUT'){
      const cmd=gAiParse(val);
      return cmd?{cmd,lineStart:0,lineEnd:val.length,original:val,current:val}:null;
    }
    const start=typeof el.selectionStart==='number'?el.selectionStart:val.length;
    const end=typeof el.selectionEnd==='number'?el.selectionEnd:start;
    const lineStart=val.lastIndexOf('\n',Math.max(0,start-1))+1;
    let lineEnd=val.indexOf('\n',end);
    if(lineEnd<0)lineEnd=val.length;
    const line=val.slice(lineStart,lineEnd);
    const cmd=gAiParse(line);
    return cmd?{cmd,lineStart,lineEnd,original:line,current:val}:null;
  }
  async function gAiRunControl(el,info){
    if(el.dataset.globalAiBusy==='1')return;
    const cfg=gAiProviderReady();if(!cfg)return;
    const id='global-inline-ai-'+Date.now()+'-'+Math.random().toString(36).slice(2);
    const wantsWebSearch=gAiWantsWebSearch(info.cmd);
    const busy=wantsWebSearch?'KI recherchiert ...':'KI schreibt ...';
    const before=info.current.slice(0,info.lineStart);
    const after=info.current.slice(info.lineEnd);
    const label=gAiFieldLabel(el);
    el.dataset.globalAiBusy='1';
    el.classList.add('global-ai-inline-running');
    const oldSelection=[el.selectionStart,el.selectionEnd];
    el.value=before+busy+after;
    const pos=before.length+busy.length;
    try{el.setSelectionRange(pos,pos)}catch(_e){}
    gAiDispatch(el);
    gAiToast('start',id,{title:wantsWebSearch?'KI recherchiert':'KI schreibt Textfeld',message:wantsWebSearch?'Internetrecherche für '+label:label,progress:.12});
    try{
      window.__aiOriginalsOnce=null;window.__aiModuleKey='fieldInlineDraft';
      gAiToast('update',id,{progress:.38,message:wantsWebSearch?'Quellen werden gesucht und ausgewertet ...':'Text wird erstellt ...'});
      const evidence=gAiEvidence(info.cmd,label,info.current);
      let prompt=gAiPrompt(info.cmd,label,info.current,evidence);
      gAiArmWebSearch(wantsWebSearch);
      let obj=await providerCall(prompt,gAiSchema(),cfg,[],'draft',[]);
      let text=gAiResultText(obj);
      let review=gAiReviewAnswer(text,evidence);
      if(!review.ok){
        gAiToast('update',id,{progress:.62,message:wantsWebSearch?'Rechercheergebnis wird mit konkreten Falldaten präzisiert ...':'KI-Text wird mit konkreten Falldaten präzisiert ...'});
        gAiArmWebSearch(wantsWebSearch);
        obj=await providerCall(gAiRetryPrompt(prompt,evidence,review),gAiSchema(),cfg,[],'draft',[]);
        text=gAiResultText(obj);
        review=gAiReviewAnswer(text,evidence);
        if(!review.ok)text=gAiGroundAnswer(text,evidence,review);
      }
      if(!text)throw new Error('Die KI hat keinen Text geliefert.');
      const next=before+text+after;
      el.value=next;
      const newPos=before.length+text.length;
      try{el.setSelectionRange(newPos,newPos)}catch(_e){}
      gAiDispatch(el);
      gAiToast('success',id,{message:wantsWebSearch?'Recherchierter Text mit Quellen eingefügt.':'Text eingefügt.',progress:1});
      try{toast('KI-Text eingefügt.')}catch(_e){}
    }catch(err){
      el.value=info.current;
      try{el.setSelectionRange(oldSelection[0],oldSelection[1])}catch(_e){}
      gAiDispatch(el);
      const msg='KI-Anweisung fehlgeschlagen: '+((err&&err.message)||err);
      gAiToast('error',id,{message:msg,progress:1});
      try{toast(msg)}catch(_e){}
    }finally{
      el.classList.remove('global-ai-inline-running');
      delete el.dataset.globalAiBusy;
      try{el.focus()}catch(_e){}
    }
  }
  function gAiEditableLine(body,anchor){
    if(typeof mxAiInlineLineInfo==='function')return mxAiInlineLineInfo(body,anchor);
    let n=anchor;
    while(n&&n!==body&&n.parentNode!==body)n=n.parentNode;
    if(!n||n===body)return null;
    return {block:n,nodes:null,text:n.textContent||''};
  }
  function gAiEditableWrap(body,info){
    if(typeof mxAiInlineWrap==='function')return mxAiInlineWrap(body,info);
    return info&&info.block;
  }
  async function gAiRunEditable(body,block,original){
    if(body.dataset.globalAiBusy==='1')return;
    const cmd=gAiParse(original);if(!cmd)return;
    const cfg=gAiProviderReady();if(!cfg)return;
    const id='global-inline-ai-'+Date.now()+'-'+Math.random().toString(36).slice(2);
    const label=gAiFieldLabel(body);
    const wantsWebSearch=gAiWantsWebSearch(cmd);
    body.dataset.globalAiBusy='1';
    block.setAttribute('contenteditable','false');
    block.innerHTML='<span class="global-ai-inline-busy">'+(wantsWebSearch?'KI recherchiert ...':'KI schreibt ...')+'</span>';
    gAiToast('start',id,{title:wantsWebSearch?'KI recherchiert':'KI schreibt Textfeld',message:wantsWebSearch?'Internetrecherche für '+label:label,progress:.12});
    try{
      const clone=body.cloneNode(true);
      const busy=clone.querySelector('.global-ai-inline-busy');
      if(busy){const p=busy.closest('div,p,li,blockquote')||busy;try{p.remove()}catch(_e){}}
      window.__aiOriginalsOnce=null;window.__aiModuleKey='fieldInlineDraft';
      gAiToast('update',id,{progress:.38,message:wantsWebSearch?'Quellen werden gesucht und ausgewertet ...':'Text wird erstellt ...'});
      const currentText=gAiTextFromHtml(clone.innerHTML);
      const evidence=gAiEvidence(cmd,label,currentText);
      let prompt=gAiPrompt(cmd,label,currentText,evidence);
      gAiArmWebSearch(wantsWebSearch);
      let obj=await providerCall(prompt,gAiSchema(),cfg,[],'draft',[]);
      let text=gAiResultText(obj);
      let review=gAiReviewAnswer(text,evidence);
      if(!review.ok){
        gAiToast('update',id,{progress:.62,message:wantsWebSearch?'Rechercheergebnis wird mit konkreten Falldaten präzisiert ...':'KI-Text wird mit konkreten Falldaten präzisiert ...'});
        gAiArmWebSearch(wantsWebSearch);
        obj=await providerCall(gAiRetryPrompt(prompt,evidence,review),gAiSchema(),cfg,[],'draft',[]);
        text=gAiResultText(obj);
        review=gAiReviewAnswer(text,evidence);
        if(!review.ok)text=gAiGroundAnswer(text,evidence,review);
      }
      if(!text)throw new Error('Die KI hat keinen Text geliefert.');
      const doc=body.ownerDocument||document;
      const frag=doc.createElement('div');
      frag.innerHTML=gAiEsc(text).replace(/\n/g,'<br>');
      block.parentNode.replaceChild(frag,block);
      try{
        const r=doc.createRange();r.selectNodeContents(frag);r.collapse(false);
        const s=(doc.defaultView||window).getSelection();s.removeAllRanges();s.addRange(r);
      }catch(_e){}
      gAiDispatch(body);
      gAiToast('success',id,{message:wantsWebSearch?'Recherchierter Text mit Quellen eingefügt.':'Text eingefügt.',progress:1});
      try{toast('KI-Text eingefügt.')}catch(_e){}
    }catch(err){
      block.removeAttribute('contenteditable');
      block.textContent=original;
      gAiDispatch(body);
      const msg='KI-Anweisung fehlgeschlagen: '+((err&&err.message)||err);
      gAiToast('error',id,{message:msg,progress:1});
      try{toast(msg)}catch(_e){}
    }finally{
      delete body.dataset.globalAiBusy;
      try{body.focus()}catch(_e){}
    }
  }
  document.addEventListener('keydown',function(e){
    if(e.key!=='Enter'||e.shiftKey||e.altKey||e.ctrlKey||e.metaKey)return;
    const target=e.target;
    if(gAiEligibleControl(target)){
      const info=gAiLineInfo(target);
      if(!info)return;
      e.preventDefault();
      gAiRunControl(target,info);
      return;
    }
    const body=gAiEligibleEditable(target);
    if(!body)return;
    let sel=null;try{sel=(body.ownerDocument.defaultView||window).getSelection()}catch(_e){}
    if(!sel||!sel.anchorNode||!body.contains(sel.anchorNode))return;
    const info=gAiEditableLine(body,sel.anchorNode);
    if(!info||!gAiParse(info.text))return;
    e.preventDefault();
    const block=gAiEditableWrap(body,info);
    if(block)gAiRunEditable(body,block,info.text);
  },true);
})();

