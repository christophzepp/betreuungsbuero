# Elektronisches Empfangsbekenntnis im eBO

Stand 28.12.2026 · [XJustiz](ebo-xjustiz.md) · [Vorbereitung](../../server/src/modules/ebo/eeb.js) · [HTTP-Routen](../../server/src/modules/ebo/eeb-routes.js)

**Das Postfach bereitet die Antwort lokal vor.** Es versendet, signiert und bestätigt nichts automatisch. Wer auf welchem Weg eine Zustellung bestätigen muss, ist im konkreten Verfahren zu prüfen. Für den in [§ 173 Abs. 2 und 3 ZPO](https://www.gesetze-im-internet.de/zpo/__173.html) genannten Personenkreis ist der vom Gericht bereitgestellte strukturierte Datensatz zu verwenden, sofern er vorliegt. Eine Antwort ohne diesen Datensatz und die Berechnung von Fristen sind hier nicht vorgesehen.

## Eine Anforderung bearbeiten

1. Den Eingang importieren. Die Originalnachricht, die anfordernde Stelle, das Aktenzeichen und die betroffenen Dokumente prüfen. Unter **eEB bearbeiten** zeigt das Postfach die Anforderung und das eigene Absenderprofil.
2. **Empfang bestätigen** öffnet ein leeres Datumsfeld. Das zutreffende Empfangsdatum selbst eintragen. Das Postfach übernimmt weder Import- noch Lesedatum. Es sperrt künftige Tage und Daten vor dem erkennbaren Erstellungstag der Anforderung.
3. Alternativ **Störung melden** wählen. Die möglichen Gründe sind fehlende Verfahrensbeteiligung (1), unklarer oder unvollständiger Inhalt (2) und fehlgeschlagene Zertifikatsprüfung (3). Eine einzeilige Erläuterung bis 500 Zeichen ist optional. Bei fehlenden referenzierten Dateien bleibt die Empfangsbestätigung gesperrt. Prüfen, ob schon die ursprüngliche Sendung oder nur der lokale Export unvollständig war.
4. Eine berechtigte Vertretung bei Bedarf ausdrücklich angeben. Die Entscheidung und die eigene Berechtigung bestätigen. Erst die abschließende Aktion legt die Antwort im Ausgang ab. Je Postfachnutzer und ursprünglicher XJustiz-ID ist lokal genau eine Entscheidung möglich. Sie lässt sich hier weder ändern noch durch einen erneuten Import ersetzen.
5. Die Antwort über **Vorbereitetes eEB öffnen** prüfen. **Zum Eingang** führt zurück. Der ZIP-Download enthält ausschließlich die XML-Antwort. Die Übermittlung an das Gericht und die Prüfung des Versandnachweises stehen gesondert aus.

## Daten und Prüfungen

Der [Parser](../../server/src/modules/ebo/xjustiz.js) erkennt in `0005005` die Dokumente mit `ruecksendungEEB.erforderlich` gleich `true` oder `1`. Fehlt im XML selbst der Dateiverweis eines markierten Dokuments oder ist ein Aktenzeichen mehrdeutig, bleibt jede Antwort gesperrt. Fehlen lediglich die referenzierten Dateien im Export, lässt sich die vollständige Sendung später gesondert importieren. Eine vorbereitete Antwort sperrt weitere Entscheidungen auch über eine zweite Kopie desselben Eingangs. Für simulierte Zustellungen ist das Bearbeiten gesperrt.

`GET /api/ebo/messages/:id/eeb` liest das gespeicherte Original für die Vorschau. `POST` am selben Pfad verlangt `revision`, `profileRevision`, `confirm: true` und genau eine Entscheidung. Das ist entweder `receivedOn` im Format `YYYY-MM-DD` oder `reasonCode` als Zeichenkette mit optionalem `reason`. `representative` ist ein optionaler Wahrheitswert. Der Server prüft Postfachzugehörigkeit, Senderecht, zugriffsabhängige Fallrechte, Original-XML und gespeicherten SHA-256-Wert. Bei Bestätigung prüft er zusätzlich Größe und Hash jeder referenzierten Datei. Die Antwort und der Rückverweis werden zusammen gespeichert.

Die Antwort `nachricht.eeb.zuruecklaufend.2200007` hat eine neue UUID. Die eigene XJustiz-ID der Anforderung steht genau einmal als `fremdeNachrichtenID` im Empfängerblock. Der Antwortkopf übernimmt den Empfänger aus der anfordernden Stelle und vertauscht die Aktenzeichen. Das Fachmodul enthält entweder `empfangsbestaetigung` oder `stoerungsmeldung` sowie die Angabe zur Vertretung. Grunddaten, ursprüngliche Dokumente und SAFE-IDs werden nicht in die XML-Antwort übernommen. Eine im Import gefundene SAFE-ID bleibt als ungeprüfte Adressangabe außerhalb der XML-Datei. Die Integritätsprüfung belegt weder die Herkunft des Imports noch die Berechtigung einer Vertretung.

## Lokale Prüfung wiederholen

Im Projektstamm mit installierten Server-Abhängigkeiten ausführen. Die HTTP-Tests nutzen eine temporäre Datenbank und synthetische Eingänge.

```sh
node --test server/tests/ebo-eeb*.test.cjs
node server/scripts/qa-ebo-eeb.cjs /pfad/zu/neuem-testordner
```

Die [Browserprobe](../../server/scripts/qa-ebo-eeb.cjs) erzeugt `eEB-Anforderung.zip` mit einer Test-PDF und `eEB-Unvollstaendig.zip` mit fehlender PDF. Auf einer isolierten Testinstanz mit eingerichtetem Absenderprofil den ersten Import mit dem Datum 30.04.2026 bestätigen und beim zweiten eine Störung mit Grund 2 melden. Für Playwright steht `runEebFlow(page, folder)` mit geöffnetem Postfachdialog zur Verfügung. Die Funktion prüft beide ZIP-Downloads, den Bezug zur ursprünglichen UUID und die Navigation in beide Richtungen. Der optionale Ausgabeordner muss bereits vorhanden sein.

Für die amtlichen Gegenprüfungen beide [XSD-Pakete](https://xjustiz.justiz.de/XJustiz-Versionen/) und das [Schematron-Paket](https://xjustiz.justiz.de/system/zip/XJustiz_3_6_2_SCH.zip) getrennt außerhalb des Projekts entpacken. Das [ZIP mit den amtlichen Beispielen](https://xjustiz.justiz.de/system/zip/Testfaelle_XJustiz-Version_3_5_1_und-3_6_2_hinlaufendes-eEB.zip) von der [eEB-Werkzeugseite](https://xjustiz.justiz.de/Tools_Anwendungen/index.php) unverändert lassen. Die Pfade anpassen und `xmllint` bereitstellen.

```sh
EBO_XSD_362=/pfad/362/xjustiz_0005_nachrichten_3_2.xsd \
EBO_XSD_400=/pfad/400/xjustiz_0005_nachrichten_4_0.xsd \
EBO_EEB_FIXTURES=/pfad/Testfaelle_XJustiz-Version_3_5_1_und-3_6_2_hinlaufendes-eEB.zip \
EBO_EEB_SCH=/pfad/sch/xjustiz.eeb_1_1.sch \
node --test server/tests/ebo-eeb*.test.cjs
```

- Die Fach-XSD `xjustiz_2200_eeb_3_1.xsd` liegt jeweils neben dem angegebenen Basisschema. Die Tests erzeugen Bestätigungen, Vertretungsfälle und alle drei Störungen für 3.6.2 und 4.0.0. Maßgeblich für die Version ist der Erstellungszeitpunkt der Antwort. Der Wechsel erfolgt am 30.04.2027 nach Berliner Zeit.
- Die amtlichen Eingänge 3.5.1 und 3.6.2 verweisen jeweils auf vier Dateien, die dem Beispielarchiv fehlen. Der Test erwartet eine gesperrte Bestätigung und eine zulässige Störungsmeldung.
- Die Prüfung von `SCH-EEB-0001` führt den amtlichen XPath-Ausdruck am Empfängerblock aus. Als Gegenprobe entfernt sie die Bezugs-ID. Das XML besteht dann weiterhin die XSD-Prüfung, verletzt aber die Geschäftsregel. Die Tests prüfen vorab die SHA-256-Werte der Regeldatei und des Beispielarchivs. Bei neuen Ausgaben sind Inhalt und Regelstruktur vor einer Anpassung zu prüfen.

Ohne die jeweiligen Umgebungsvariablen entfallen die betreffenden amtlichen Vergleichstests. Diese Prüfungen laufen außerhalb des normalen Imports. Ein unabhängiger Übermittlungstest steht aus.
