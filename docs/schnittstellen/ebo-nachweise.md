# EGVP-Nachweise für das eigene eBO-Drittprodukt

Betreuungsbüro 0.8.x · Stand 28.12.2026 · [Produktregistrierung](ebo-registrierung.md) · [Postfach](ebo.md)

Grundlage ist der [Anforderungskatalog der Justiz, Version 1.8 vom 20.04.2022][s1]. Für den Testlauf die geltenden Profile, Übergangsfristen und Testzugänge mit dem [Projektbüro](https://egvp.justiz.de/Ansprechpartner/index.php) klären. Der [Java-Prototyp][java] arbeitet lokal. Die Verbindung des Postfachs mit SAFE, Intermediär und VHN2-Dienst steht aus. Keine Zeile belegt bereits eine Freigabe.

## Ergebnisse und offene Nachweise

Die Tabelle unterscheidet den Stand im Mailmodul von simulierten Abläufen in der Entwicklungsumgebung. Die letzte Spalte verweist auf lokale Belege. Für den amtlichen Nachweis fehlen weiterhin Testzugang und unabhängige Gegenstellen. Im Büro bleibt das bisherige Postfach für Eingang, Versand und Fristen zuständig.

| Nr. | Abschnitt und Seite | Vorgabe | Lokaler Stand | Nachweis im Testsystem oder beim Projektbüro | Lokaler Beleg |
|---|---|---|---|---|---|
| A1 | [2.1 S. 3][s3] | **Muss** vorhandene Infrastruktur ohne Umbau oder Mehrkosten für den Betreiberverbund nutzen | Getrennter OSCI-Baustein ohne voreingestellte Zieladresse, Testdienst im Speicher | Standardzugang zu Verzeichnis und Intermediär demonstrieren und Betreiberaufwand bestätigen lassen | [Testtransport][mem] |
| A2 | [2.1 S. 3][s3] | **Muss** störungsfrei zugreifen. Mindestens 15 Minuten Abstand sind empfohlen | Abrufkoordinator mit 15-Minuten-Abstand ab Versuch, Sperre über Neustarts und Schutz vor parallelem Abruf | Abrufzeiten bei Normalbetrieb, Ausfall und Neustart protokollieren | [SQLite-Abruf][sqlite] |
| A3 | [2.2 S. 4][s4] | **Muss** adressierte OSCI-Nachrichten empfangen | Simulierter Abruf mit Adressprüfung, verschlüsselter Sicherung vor Quittung und Wiederanlauf. Separater OSCI-Empfang im Labor | Fremdprodukt sendet Testfall. Abruf und Anzeige beim adressierten Nutzer zeigen | [Abruf][pickup] und [Empfang][delivery] |
| A4 | [2.2 S. 4][s4] | **Muss** OSCI-konform verschlüsseln | OSCI-Bibliothek verschlüsselt Anlagen, Projekt und äußeren Auftrag mit Testschlüsseln | Partner entschlüsselt Nachricht und vergleicht Anlagen bytegenau | [OSCI][osci] und [Test][probe] |
| A5 | [2.2 S. 4][s4] | **Muss** Fremdnachrichten entschlüsseln | Erneutes Einlesen und Entschlüsseln durch den vorgesehenen Leser. Unberechtigte Testschlüssel scheitern | Partner sendet verschlüsselt. Inhalt vergleichen und Zugriff mit fremdem Schlüssel ausschließen | [Empfang][delivery] |
| A6 | [2.3 S. 4][s4] | **Muss** Versand auf registrierte SAFE-Identitäten beschränken. Bei Justiz-SAFE Registrierung ohne Umgehung ermöglichen | Lokale Bestätigung und aktive identifizierte Testidentität erforderlich. Produktivversand gesperrt | Testidentität registrieren und Versand ohne Registrierung sperren | [Verzeichnistest][dtest] |
| A7 | [2.3 S. 4][s4] | **Muss** bei Justiz-SAFE Name, Straße, Hausnummer, PLZ und Ort erheben und veröffentlichen | Alle fünf Felder im Profil. Änderung entwertet lokale Bestätigung. Widerruf entfernt die Karte. Keine Veröffentlichung | Pflichtfeldprüfung und Vollständigkeit des veröffentlichten Testeintrags belegen | [Visitenkarte][card] und [API-Test][rtest] |
| A8 | [2.4 S. 4][s4] | **Muss** geltende Grenzen bereits beim Erstellen erzwingen | Grenzen bei Upload und Paketbildung einschließlich erzeugter XML. Überschreitungen zurückgewiesen | Jeweils eine Anlage und ein Byte über dem zulässigen Wert ablehnen | [Grenztest][large] und [Binärtest][utest] |
| A9 | [2.4 S. 5][s5] | **Muss** den gesamten zulässigen Umfang verarbeiten | 1.000 Dateien und 200.000.000 Bytes gemeinsam über die HTTP-Schnittstelle vorbereitet, exportiert, wieder importiert und alle Prüfsummen verglichen. Separater OSCI-Volllasttest erfolgreich | Jeweilige Höchstzahl und Höchstgröße in beiden Richtungen vollständig verarbeiten | [Grenztest][large] und [Java][java] |
| A10 | [2.4 S. 5][s5] | **Bezugsregel** für A8/A9 gilt die aktuelle ERV-Bekanntmachung für Zahl und Größe der Anlagen | [ERVB 2025 Nr. 3][ervb] für Anlagen. Verpackung getrennt gezählt. XML einbezogen | Fundstelle und Zählweise dokumentieren. Gleiche Anlagen mit unterschiedlich großem Transportumschlag prüfen | [Grenzwerte][bounds] |
| A11 | [2.5 S. 5][s5] | **Muss** mit Partnern mit getrennten Rollen zusammenarbeiten | Getrennte Rollen für Sender, Autor, Empfänger und Leser. Hin- und Rückrichtung mit derselben OSCI-Bibliothek | Hin- und Rückweg mit getrenntem Autor und Sender sowie Leser und Empfänger prüfen | [Rollentest][probe] |
| A12 | [2.5 S. 5][s5] | **Muss** einschlägige Formatvorgaben beachten | PDF-Strukturprüfung, Hinweise auf aktive Inhalte, TIFF-Verzeichnisse und ausdrückliche Bestätigung zur Ergänzung. Sichtprüfung, Druckbarkeit und vollständige Formatkonformität offen | Gültige und unzulässige Beispieldateien gegen geltende Vorgaben prüfen | [Formate][formats] und [API-Test][rtest] |
| A13 | [2.5 S. 5][s5] | **Muss** mehrere Gerichte oder Staatsanwaltschaften pro Sendeaktion ausschließen | Genau ein Adressfeld. API lehnt Mehrfachfelder ab. Getrennte Prüfung einer einzelnen Ziel-ID vor simulierter Übergabe | Mehrfachadressierung über Oberfläche und Schnittstelle verhindern | [Entwurf][draft] und [Test][dtest] |
| A14 | [2.5 S. 5][s5] | **Muss** unmittelbar vor jedem Versand die Postfachregistrierung in SAFE prüfen | Frischer Abgleich beider IDs am gespeicherten Testausgang. Rechte, Revision und XJustiz-Stichtage erneut geprüft. Entzug, falsche Zuordnung oder unvollständige Auskunft sperren die Übergabe | Nach Vorbereitung Registrierung entziehen. Versand und Wiederholung müssen scheitern | [Abgleich][directory] und [Übergabe](../../server/src/modules/ebo/handover.js) |
| A15 | [2.5 S. 5][s5] | **Muss** qualifizierte elektronische Signatur der Gesamtnachricht ausschließen | Kein Angebot einer qualifizierten Gesamtsignatur. Nur technische Testsignaturen am Transport. Qualifikation von Zertifikaten bleibt zu prüfen | Signaturumfang im Transport prüfen und von Dokumentensignaturen unterscheiden | [Test][probe] |
| A16 | [2.5 S. 5–6][s5] | **Muss** XJustiz-Dateinamen mit höchstens 90 Zeichen inklusive Endungen einhalten | Zeichenregeln und Längenprüfung einschließlich Nummer und Signaturendung. Mehrere Dokumente werden fortlaufend nummeriert | 90/91 Zeichen, Umlaute, ß, Ziffern, Unterstrich, Minus, unzulässige Zeichen und Punkte nur als Endungstrenner prüfen | [XJustiz-Test][xtest] |
| A17 | [2.5 S. 6][s6] | **Muss** freien Nachrichtentext in beiden Containern ausschließen | Beide Inhaltscontainer sind auf Dateien beschränkt. Zusätzlicher Text und verschachtelte Inhalte im Test abgelehnt | Beide Container beim Partner auslesen und auf zusätzlichen Nachrichtentext prüfen | [Empfang][delivery] |
| A18 | [2.5 S. 6][s6] | **Muss** doppelte Dateinamen sperren. Abgesetzte Signaturen **sollen** den Dokumentnamen übernehmen | Namenskollisionen nach Bereinigung und Zuordnung der abgesetzten Signatur im selben Dokument geprüft. Im Postfach bleibt die Signatur ungeprüft | Namenskollisionen auch nach Bereinigung und Zuordnung der Signaturdatei testen | [Paket][package] und [Java][files] |
| A19 | [2.5 S. 6][s6] | **Muss** auf sicherem Übermittlungsweg VHN oder VHN2 beifügen | VHN-2-Schema, Abgleich aller Dokumentprüfwerte und abgesetzte CMS-Testsignatur gegen vorgegebenes Testzertifikat | Test-VHN2 beziehen, Herkunft und Signatur beim Partner prüfen. Fehlenden Nachweis erkennen | [VHN][vhn] und [Signatur][cms] |
| A20 | [2.5 S. 6][s6] | **Muss** nach vollständiger Umstellung für alle Nachrichten VHN2 nutzen | Testaufträge des Rollenmodells verwenden ausschließlich VHN 2. Fehlender oder falscher Nachweis sperrt den Test. Kein Anschluss an den [Dienst][spec] | Umstellungsstand bestätigen lassen und VHN2 für alle betroffenen Sendefälle belegen | [Empfang][delivery] |
| A21 | [2.5 S. 6–8][s6] und [5.1 S. 14–15][s14] | **Muss** genau eine aktuelle Beschreibungsdatei mit Pflichtangaben mitsenden und ältere Versionen entgegennehmen | Schriftgut oder Basisnachricht, Metadaten, Reihenfolge, Signaturbezug, ältere Kopffelder und Schemawechsel. Spezialnachrichten und vollständiger Aktenversand offen | Prüffälle unten mit gültigen Schemata und Partnerprodukt nachweisen | [XJustiz](ebo-xjustiz.md) |
| A22 | [2.5 S. 8][s8] | **Muss** dem Absender die Eingangsbestätigung aus dem vom OSCI-Manager signierten Laufzettel bereitstellen | Signierte OSCI-Testantwort mit Zuordnung zur erwarteten OSCI-ID und Eingangszeit. Lokale Kommandozeile und Testprotokoll | Signatur prüfen und angezeigte `MessageId` und `Creation` mit Laufzettel vergleichen. XJustiz-ID getrennt führen | [Laufzettel][receipt] und [Test][probe] |
| A23 | [2.5 S. 8][s8] | **Empfohlen** Abholung bestätigen. Falls angeboten, alle drei Angaben aus dem signierten Laufzettel beziehen | Abholzeit nur nach simulierter Abholung. Vertauschte Zuordnung, ungültige Zeiten und manipulierte Antworten abgelehnt | Vor und nach Abholung vergleichen. `MessageId`, `Creation` und `reception` beim Absender nachweisen | [Prüfer][receipt] und [Abgleich][ctest] |
| A24 | [2.5 S. 8][s8] und [5.2 ab S. 15][s15] | **Muss** dem Empfänger die Pflichtinhalte des Prüfvermerks bereitstellen | Druckbarer lokaler Prüfbericht mit Metadaten, Anlagen und Signaturhinweisen. Getrennte technische Prüfung von Laufzettel und abgesetzten Dokumentensignaturen mit Testzertifikaten. Amtliche Herkunft und qualifizierte Signaturprüfung offen | Feldvergleich mit Anlage 5.2 für Herkunft, IDs, Zeiten, Aktenzeichen, Anlagen und Signaturergebnisse. Optionale Felder markieren | [Bericht][report] und [Protokoll][cli] |
| A25 | [2.5 S. 8–9][s8] | **Muss** zwei Container und die vorgeschriebene Verschlüsselung verwenden | Zwei getrennte Container mit innerer Verschlüsselung des Projekts und äußerer Verschlüsselung für den Intermediär. Alte Profile und Fremdprodukte offen | Container und Verschlüsselung je Rolle prüfen. Unterstützte Empfangsprofile mit der BLK abgleichen | [OSCI][osci] und [Test][probe] |

## Lokale Prüfung am 28.12.2026

**Mailmodul.** Mit Node.js 24.18.0 und beiden [amtlichen XSD-Paketen](https://xjustiz.justiz.de/XJustiz-Versionen/) bestanden alle 147 eBO-Tests. Der [größere Testlauf](ebo-labor.md) umfasste 336 bestandene Tests einschließlich dieser 147. Chromium und WebKit haben eine synthetische Nachricht in einer eigenen temporären Datenbank vorbereitet, heruntergeladen und erneut importiert. Die XML der Testpakete wurde separat mit dem Schema 3.6.2 und den drei [GDS-Regeln für 3.6.2](ebo-xjustiz.md) geprüft. Zwei gültige und drei absichtlich fehlerhafte Kontrollnachrichten bestanden die Gegenprüfung. Die [Bedienung](ebo.md) beschreibt den Weg zum Bericht. Die [SAFE- und Abrufdokumentation](ebo-safe.md) trennt die nutzbare lokale Eingabe von den isolierten Testdiensten.

**Lasttest.** Ein Paket aus 999 synthetischen PDF-Dateien und einer XML-Datei durchlief die HTTP-Schnittstelle mit genau 200.000.000 Bytes Nutzdaten. Der Test lehnt die 1.001. Datei und ein zusätzliches Byte ab. Die lokale Zählweise verwendet dezimale MB und berücksichtigt die XJustiz-Datei vorsorglich als Anlage. Das archivierte ZIP- oder EML-Original hat ein eigenes technisches Limit von 300.000.000 Bytes. Die Prüfung dieses Limits betrifft den Binärleser und das Entpacken. Das ist keine zusätzliche zulässige Anlagengröße. Der Lasttest benötigt rund 2 GB temporären Plattenplatz und erreichte in den Läufen bis zu knapp 2 GiB Arbeitsspeicher einschließlich Testclient. Betrieb unter paralleler Last, Reverse-Proxy-Grenzen und Speicherbedarf auf dem Zielserver separat prüfen.

**Testtransport.** Der [Java-Aufbau][java] verwendet Testzertifikate, einen eigenen Testmanager und keine externe Gegenstelle. Der Büroserver ruft den ergänzenden [HTTP-Testdienst](../../integrations/ebo-osci/LAB.md) ausschließlich in einer eigens konfigurierten Testinstanz auf. 35 Java-Tests liefen erfolgreich. In einem weiteren Versuch wurde ein Paket mit 999 PDF-Dateien und einer XJustiz-Datei von zusammen genau 200.000.000 Bytes lokal signiert, verschlüsselt, entschlüsselt und bytegenau verglichen. Die Obergrenze für den Java-Heap lag bei 2.560 MiB. Das ist ein Laborlauf mit derselben OSCI-Bibliothek auf beiden Seiten. Der [CMS-Prüfer](../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/DocumentSignatures.java) vergleicht abgesetzte Dokumentensignaturen mit unabhängig vorgegebenen Testzertifikaten. Er prüft keine qualifizierte Signatur. Die [Auswertung][cli] vergleicht die JSON-Ausgabe dieses Tests mit der ursprünglichen ZIP-Datei aus dem Mailmodul. Sie prüft Testkennzeichnung, IDs, Zeiten, sechs verschiedene Zertifikatfingerabdrücke sowie Größen und Prüfsummen einschließlich mehrfach vorhandener Dateien. Das JSON ist kein signierter Beleg. Die Anwendung nimmt daraus keinen Versandstatus an.

Zur Wiederholung aus dem Projektstamm beide Variablen auf die entpackten Schemadateien setzen. Den großen Lasttest nur in einer Entwicklungsumgebung starten.

```sh
test -f "${EBO_XSD_362:?Pfad zum Schema für 3.6.2 fehlt}" &&
test -f "${EBO_XSD_400:?Pfad zum Schema für 4.0.0 fehlt}" &&
node --test --test-concurrency=1 server/tests/ebo-*.test.cjs
node server/scripts/qa-ebo-limits.cjs
```

Das im [Java-Testablauf][java] erläuterte Demo-Protokoll muss zur selben synthetischen ZIP-Datei gehören. Die lokale Auswertung erstellt eine druckbare HTML-Datei.

```sh
node server/scripts/qa-ebo-report.cjs Test.zip probe.json > Testprotokoll.html
```

**Vor dem ersten externen Test** die Produkt- und Herstellerbezeichnungen der [XJustiz-Ausgabe][xml] mit dem beantragten Produkt, der Softwareversion und den Vorgaben der Justiz abgleichen. Der Stand im Paketmanifest ist kein registrierter Release. Testkennungen erst nach Zuteilung verwenden. Je Lauf Produktversion, Gegenstelle, Testfall, Ergebnis und sichere Ablage der Originalnachweise dokumentieren.

## Prüfbericht nach A24

| Felder nach [Anlage 5.2][s15] | Lokal verfügbar | Für den amtlichen Vermerk offen |
|---|---|---|
| 1–2 | Prüfzeit in Berliner Zeit und Erläuterung im Bericht | Abnahmetest für Darstellung und Druck |
| 3–4 | Getrenntes OSCI-Testprotokoll mit simulierter Eingangszeit | Verifizierter Laufzettel und Übermittlungsweg aus dem autorisierten VHN |
| 5–8 | Ungeprüfte Namen und IDs aus XML bzw. Profil, OSCI-ID nur im Testprotokoll | Absender und Adresse aus bestätigtem VHN oder Visitenkarte, Empfänger aus SAFE und echte OSCI-ID |
| 9–11 | Aktenzeichen, Reihenfolge, Dateinamen und Endungen. Abgesetzte Signaturen werden nicht als Dokument gezählt | Vergleich der Darstellung mit Fremdnachrichten |
| 12–17 | Hinweise auf fehlende Bezugsdateien und spätere PDF-Daten. [DSS offline](../../integrations/ebo-signatures/README.md) prüft auf Anforderung PAdES und abgesetzte CAdES im Labor und berichtet die Integrität der signierten Daten | Qualifizierte Prüfung mit Vertrauenskette und Sperrstatus, Signierer, Berufsmerkmal, Zeit, Ergebnis, Seriennummer und Format. Gesonderte Behandlung von Containersignaturen |

## Ergänzende Prüffälle

**A21** · Für eine Sendung mit Dokumenten die Datei `xjustiz_nachricht.xml` genau einmal übernehmen oder erzeugen. Historische Datensätze durch UUID im Namen unterscheiden. Ohne spezielle Fachnachricht für Schriftgut `0005005` verwenden. `0005006` ist nur ohne weitere Anlagen zulässig. Schriftstücke als `Type.GDS.Dokument` und bei Aktenversand die Akte als `Type.GDS.Akte` abbilden. Bei fachlich nicht sinnvoll befüllbaren Pflichtfeldern soll der Schriftgutknoten leer bleiben.

Absender, Empfänger, Sachgebiet und Empfängeraktenzeichen einschließlich `neu` und `unbekannt` testen. Priorität und Vertraulichkeit sind ab Freigabe des Standards anzubieten und zu übertragen. Die zusätzlichen Metadaten nach § 2 Abs. 3 ERVV sollen enthalten sein. Ein angezeigter Betreff soll Sachgebiet, Ereignis und Verfahrensgegenstand nutzen. Im Empfang eine ältere Version ohne Zurückweisung wegen ihres Versionsstands prüfen.

**A25** · `project_coco` enthält Anlagen und XJustiz und wird für den Empfänger verschlüsselt. `vhn_coco` enthält VHN-XML und Signatur ohne innere Empfängerverschlüsselung. Die äußere Nachricht ist für den Intermediär verschlüsselt. Laut [Übergangsregel S. 9][s9] muss das bisherige Profil bis zur Abkündigung empfangen werden. Empfang im neuen Profil wird ab eBO-Einführung und Freigabe empfohlen und ist für den eBO-Gegentest erforderlich.

[java]: ../../integrations/ebo-osci/README.md
[api]: ../../server/src/modules/ebo/routes.js
[draft]: ../../server/src/modules/ebo/exchange.js
[import]: ../../server/src/modules/ebo/bundle.js
[package]: ../../server/src/modules/ebo/vibilia-package.js
[xml]: ../../server/src/modules/ebo/xjustiz.js
[xtest]: ../../server/tests/ebo-xjustiz.test.cjs
[rtest]: ../../server/tests/ebo-routes.test.cjs
[ptest]: ../../server/tests/ebo-vibilia-package.test.cjs
[osci]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/OsciProject.java
[files]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/ProjectFiles.java
[vhn]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/VhnContainer.java
[mem]: ../../integrations/ebo-osci/src/test/java/de/betreuungsbuero/ebo/MemoryTransport.java
[probe]: ../../integrations/ebo-osci/src/test/java/de/betreuungsbuero/ebo/OsciProbeTest.java
[spec]: https://egvp.justiz.de/Drittprodukte/VHN_2_2_Spezifikation.zip
[s1]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=1
[s3]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=3
[s4]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=4
[s5]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=5
[s6]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=6
[s8]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=8
[s9]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=9
[s14]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=14
[s15]: https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=15
[card]: ../../server/src/modules/ebo/safe.js
[directory]: ../../server/src/modules/ebo/safe-directory.js
[dtest]: ../../server/tests/ebo-safe.test.cjs
[sqlite]: ../../server/tests/ebo-pickup-store.test.cjs
[pickup]: ../../server/tests/ebo-pickup.test.cjs
[large]: ../../server/scripts/qa-ebo-limits.cjs
[bounds]: ../../server/src/modules/ebo/limits.js
[formats]: ../../server/src/modules/ebo/formats.js
[report]: ../../server/src/modules/ebo/report.js
[utest]: ../../server/tests/ebo-upload.test.cjs
[ctest]: ../../server/tests/ebo-report.test.cjs
[cli]: ../../server/scripts/qa-ebo-report.cjs
[receipt]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/OsciReceipt.java
[delivery]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/OsciDelivery.java
[cms]: ../../integrations/ebo-osci/src/main/java/de/betreuungsbuero/ebo/VhnSignature.java
[ervb]: https://justiz.de/laender-bund-europa/elektronische_kommunikation/bundesanzeiger_29_07_2025.pdf
