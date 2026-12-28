# XJustiz im eBO

Stand 28.12.2026 · [Nachweismatrix](ebo-nachweise.md) · [Implementierung](../../server/src/modules/ebo/xjustiz.js) · [Tests](../../server/tests/ebo-xjustiz.test.cjs)

## Was in die Nachricht kommt

Für Dokumente erzeugt das Modul eine Datei `xjustiz_nachricht.xml` mit dem Nachrichtentyp `0005005`. `0005006` ist ausdrücklich auszuwählen und nur ohne weitere Anlagen zulässig. Grundlage sind [A16, A18 und A21 im EGVP-Katalog, S. 5–8](https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=5) und die [ERVB 2025, Nr. 2, 3 und 6](https://justiz.de/laender-bund-europa/elektronische_kommunikation/index.php).

`numberAttachments` nummeriert mehrere Dokumente vor dem Erstellen der XML-Datei. Der Stamm wird bei Bedarf gekürzt, damit der vollständige Name bis zu 90 Zeichen lang bleibt. `buildXJustiz` übernimmt diese endgültigen Namen unverändert und sperrt doppelte Namen auch bei abweichender Großschreibung. Zu `01_Antrag.pdf.pkcs7` gehört im selben Dokument `01_Antrag.pdf`. Dabei beschreibt Bestandteil `003` eine abgesetzte Signatur mit Bezug auf das Original `001`. Eine frühere Beschreibungsdatei kann im XML-Modul unter `xjustiz_nachricht_UUID.xml` als weitere Anlage referenziert werden. Das erlaubt keinen beliebigen XML-Upload im Postfach.

| Angaben aus [Anlage 5.1](https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf#page=14) | Zuordnung im Modul |
|---|---|
| Absender, Empfänger und Gericht | Name oder Gerichtscode im Kopf, Verweis auf die Empfängerinstanz mit Sachgebiet. Die SAFE-ID des Absenders bleibt Sache des Transports. |
| Aktenzeichen | Eigenes und fremdes Zeichen im Kopf. Bekannte Empfängerzeichen auch bei der Instanz. Für Einleitungen `neu`, sonst bei fehlendem Zeichen `unbekannt`. |
| Beteiligte | `participants` enthält Personen mit `lastName` und optional `firstName` oder Organisationen mit `organization`. Keine automatische Übernahme aus der Fallakte. |
| Weitere Verfahren | `relatedCases` enthält je Verfahren `reference` und entweder `authority` oder `courtCode` als zusätzliche Instanz. |
| Betreff | `subject` bleibt der Verfahrensgegenstand. `formatXJustizSubject` ergänzt für die Anzeige Sachgebiet und `eventCodes`. Unbekannte Codes bleiben sichtbar. |
| Eiligkeit und Vertraulichkeit | Der Kopf enthält auf Wunsch `priority` und `confidentialReason`. Ein Ereignis „Eilantrag“ ändert keine Priorität. Eine Klassifizierung als Verschlusssache ist im Ausgang nicht vorgesehen. |

Für den Ausgang gelten lokale Grenzen von 100 Beteiligten, 50 weiteren Verfahren, zehn verschiedenen Ereignissen und 255 Zeichen je Zusatztext. Empfangsseitig gibt es keine Versionssperre. Der Parser liest auch ältere Kopffelder, mehrfache Aktenzeichen und Verfahrensgegenstände. In jeder Akte sortiert er eindeutig nummerierte Dokumente und Teilakten nach Containerposition. Die XML-Schutzgrenzen liegen bei 8 MiB, 30.000 Elementen und 48 Verschachtelungsebenen. Die Metadaten allein belegen weder Identität noch wirksame Zustellung.

## Lokalen Schematest wiederholen

Die [amtlichen XSD-Pakete](https://xjustiz.justiz.de/XJustiz-Versionen/) vollständig entpacken und im Projektstamm beide Pfade setzen. Ohne die jeweilige Variable laufen nur die zugehörigen lokalen Funktionstests. `xmllint` arbeitet ohne Netzwerkzugriff.

```sh
EBO_XSD_362=/pfad/362/xjustiz_0005_nachrichten_3_2.xsd \
EBO_XSD_400=/pfad/400/xjustiz_0005_nachrichten_4_0.xsd \
node --test server/tests/ebo-xjustiz.test.cjs
```

Je Schema werden vier synthetische Nachrichten geprüft. Die Auswahl wechselt am 30.04.2027 nach Berliner Zeit von 3.6.2 auf 4.0.0. Typ-3-Codelisten haben eigene Stichtage, etwa [Ereignis 1.14](https://www.xrepository.de/details/urn:xoev-de:xjustiz:codeliste:gds.ereignis_1.14) und [1.15 ab 05.01.2027](https://www.xrepository.de/details/urn:xoev-de:xjustiz:codeliste:gds.ereignis_1.15). Vor Freigabe die Codelisten und Herstellerangaben aktualisieren sowie den Austausch mit einem unabhängigen Testpartner nachweisen. Die XSD-Prüfung läuft in der Testsuite. Der XML-Baustein prüft keine Signaturen.

## GDS-Geschäftsregeln auf dem Mac prüfen

Der [Offline-Test](../../server/scripts/qa-ebo-gds.cjs) prüft XJustiz 3.6.2. Er benötigt die installierten Server-Abhängigkeiten, Node.js und die Xcode Command Line Tools mit `clang`. Die beiden amtlichen ZIP-Dateien [XSD mit Nachlieferung vom August 2026](https://xjustiz.justiz.de/system/zip/XJustiz_3_6_2_Nachlieferung_ZVSTR_08_2026_XSD.zip) und [Schematron 3.6.2](https://xjustiz.justiz.de/system/zip/XJustiz_3_6_2_SCH.zip) unverändert außerhalb des Projekts speichern. Anschließend im Projektstamm ausführen und die Pfade anpassen.

```sh
node server/scripts/qa-ebo-gds.cjs \
  /pfad/XJustiz_3_6_2_Nachlieferung_ZVSTR_08_2026_XSD.zip \
  /pfad/XJustiz_3_6_2_SCH.zip \
  /pfad/qa/anforderungen/kette/Test.zip
```

Das dritte Argument ist optional und ausschließlich für ein synthetisches Paket mit `xjustiz_nachricht.xml` vorgesehen. Ohne Testpaket laufen die fünf eingebauten Kontrollfälle. Die zwei positiven Fälle prüfen eine gewöhnliche Nachricht und eine vertrauliche Nachricht mit Grund. Bei jeder der drei XSD-gültigen Gegenproben muss genau die zugehörige Regel anschlagen.

| Regel | Bewusst eingebauter Fehler |
|---|---|
| `SCH-GDS-0006` | Bei einem Schriftgutobjekt mit ausschließlich Metadaten fehlt der übergreifende Prozess im Nachrichtenkopf. |
| `SCH-GDS-0010` | Das Dokument enthält den Geheimhaltungsgrad VS-NfD, der Nachrichtenkopf enthält keinen Geheimhaltungsgrad. |
| `SCH-GDS-0011` | Ein vertrauliches Dokument ohne VS-NfD hat im Nachrichtenkopf keinen Vertraulichkeitsgrund. |

Der Test prüft die SHA-256-Werte beider Archive vor dem Entpacken. Das [Mac-Hilfsprogramm](../../server/scripts/qa-ebo-gds.m) prüft zusätzlich die Datei `xjustiz.gds_1_4.sch` vor der Auswertung. Bei geänderten Archiven müssen Herkunft, Inhalte, geprüfte Regelstruktur und Gegenproben neu geprüft werden. Der Test lädt keine Dateien herunter, startet keinen Server und entfernt sein temporäres Verzeichnis beim Beenden.

`xmllint` prüft zuerst die XML-Struktur gegen die XSD. Anschließend wertet macOS Foundation die drei unveränderten XPath-Ausdrücke im jeweiligen Regelkontext per XQuery aus. Ein fehlender oder mehrfacher Nachrichtenkopf, ein unerwartetes Ergebnis oder eine unbekannte Prüfsumme führt zu einem Fehlerstatus. Bei Erfolg erscheint für jede Probe eine OK-Zeile und bei Übergabe eines Pakets zusätzlich dessen SHA-256-Wert. Der Test deckt die drei Regeln des GDS 1.4 ab. Weitere Fachmodule, GDS-Regeln für 4.0.0, Signaturen und Transport erfordern eigene Prüfungen.
