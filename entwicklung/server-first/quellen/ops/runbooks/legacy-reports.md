# Alte Berichte übernehmen und Zeiträume bestätigen

Die Schritte betreffen den modularen PostgreSQL-Stand. Die ursprüngliche SQLite-Kopie und ihr Prüfarchiv bleiben unverändert.

## Vor der Übernahme

1. Im AP10-Prüflauf die tatsächlich vorhandenen Berichtsformen und Feldtypen je Quelle prüfen. Die Importbeschreibung darf nur geprüfte Strukturen enthalten. Den vollständigen Abgleich des Archivs abwarten.
2. In der AP15-Vorschau die Berichte eines Falls aus den Stammdaten und der separaten Berichtstabelle vergleichen. Über die geprüfte Quellkennung und Fallzuordnung werden identische Fassungen zusammengeführt. Getrennte Felder und Metadaten können sich ergänzen. Zwei unterschiedliche Stände derselben Zelle, widersprüchliche Zeiträume, doppelte Tabellenzeilen und eingeschleuste Herkunftsangaben stoppen den Import. Bei einem Konflikt beide Originale sichern, die Arbeitskopie fachlich klären und den Abgleich wiederholen.
3. Die neue Vorschau anhand ihrer eigenen Kennung freigeben. Eine vorherige Prüfung eines anderen Stands gilt dafür nicht. Die Eingaben verbleiben außerdem in den archivierten Quelldaten. Bei einer bereits befüllten Datenbank den Import abbrechen und die vorhandene Zuordnung prüfen.

Anfangsbericht, beide Jahresberichte, Schlussbericht und Genehmigungsdokument gehen in die jeweiligen Berichtsfelder. Unverpackte Texte und Zahlen in bekannten Feldern werden als bestehende manuelle Werte geschützt. Ein ausdrücklich leer gespeicherter Wert bleibt leer. Die Datumsangaben werden als Kalendertag in ISO-Schreibweise übernommen. Unbekannte zusätzliche Felder bleiben erhalten. Bei einem unbekannten Bericht aus einer separaten Tabellenzeile bleibt nur der archivierte Quellbeleg verfügbar.

Für Betreuungsverlängerung, Betreuungsvorschlag, Todesmitteilung an das Gericht und Bestattungsverfügung stehen jetzt auch ursprünglich getrennt gespeicherte Formulare unter der PDF-Quelle „Fallbericht“ bereit. Der Import berechtigt nicht zur Unterschrift oder zum Versand. Feldzuordnung und Druckbild vor Verwendung am Original prüfen.

## Im Formular

* Beim Anfangsbericht bestimmt der spätere Tag aus Beginn und Übernahme die Untergrenze. Die Obergrenze ist der heutige Bürotag oder ein früheres Betreuungsende.
* Für beide Jahresberichte sind ein festes Jahr, ein vollständig datierter Zeitraum und ein wiederkehrender Zeitraum wie „01.07. – 30.06.“ möglich. Ohne Vorgabe gilt das Betreuungsjahr. Ein März–Februar-Zyklus schließt den Schalttag ein. Eine ausdrücklich datierte Grenze bleibt maßgeblich. Alle Vorschläge sind auf die Betreuung begrenzt.
* Beim Schlussbericht wird die Betreuung bis zum hinterlegten Ende vorgeschlagen. Vor Bestätigung den Anschluss an den letzten tatsächlich versandten Bericht prüfen. Ein früherer Versand wird aus den archivierten Feldern nicht abgeleitet.
* „Beide Datumsfelder durch Vorschlag ersetzen“ speichert beide Grenzen gemeinsam. Eigene Eingaben vorher speichern. Bei geänderten Stammdaten oder anderem Tagesbezug erneut vergleichen. Danach die Textvorschläge prüfen und gegebenenfalls übernehmen. Ohne eindeutige Grundlage oder Leserecht für die Stammdaten erscheint kein Zeitraumvorschlag.
* Beim Genehmigungsdokument die zugehörige Genehmigung ausdrücklich auswählen. Ein alter Bezug bleibt nach Vergabe einer neuen internen Kennung verwendbar, solange er eindeutig ist. Fehlt die Quelle, bleibt der Bericht bearbeitbar und die Vorbelegung wird gesperrt. Die interne Arbeitsnotiz ist keine geprüfte Begründung.

## Lokale Prüfung

Mit eingerichteter Testumgebung aus dem Projektstamm ausführen. Die Datenbanktests verwenden kurzlebige Testdatenbanken. Die Browserprüfung setzt einen aktuellen Build voraus.

```sh
node --import tsx --test --test-concurrency=1 tests/ap15-legacy-reports.test.ts tests/ap15-import.test.ts tests/ap15-report-compatibility.test.ts tests/ap15-reports.test.ts tests/ap20-text-documents.test.ts
node_modules/.bin/playwright test tests/ap15-reports.browser.ts
```

Der Test der vier Formulare endet beim gespeicherten PDF-Auftrag. Die endgültige Druck- und Signaturprüfung und der Abgleich mit den Bürooriginalen stehen gesondert aus.
