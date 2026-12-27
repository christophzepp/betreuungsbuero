# PDF-Kopie mit Anmerkungen

Gespeicherte Anmerkungen sind über die Dateiseite als separate PDF-Kopie ausgebbar. Zuerst eigene Änderungen speichern, anschließend „Gespeicherten Anmerkungsstand als PDF-Kopie beauftragen“. Der Auftrag hält die Originalversion, den vollständigen aktiven Anmerkungsstand, Benutzer und Zeit fest. Die Statusseite bietet nach Bestätigung PDF, Snapshot und Prüfnachweis zum Herunterladen. Spätere Änderungen verändern diese Ausgabe nicht. Ohne JavaScript ist derselbe Ablauf über normale Formulare möglich.

Das Original bleibt unverändert. Die Kopie enthält farbige Flächen, Pins, Zeichnungen und ausdrücklich gespeicherte Unterschriftsbilder sowie einen vollständigen Kommentar-Anhang. Markierungen sind keine Schwärzungen. Das Umschreiben zur Kopie bestätigt keine digitale Signatur des Originals. Die üblichen PDF-Aktionsschlüssel und der Namensbaum werden entfernt. Dies ist keine vollständige Bereinigung sämtlicher eingebetteter Objekte; die Ausgabe ist eine Kopie zur Ansicht und Weitergabe.

Grenzen: höchstens 25 MB Original, 100 Originalseiten, 1000 aktive Anmerkungen und 2 MB Snapshot. Die fertige Ausgabe bleibt auf 25 MB und 200 Seiten begrenzt. Historische ungültige Positionen, fehlende Seiten, nicht darstellbare Zeichen oder beschädigte Unterschriftsbilder führen zum sichtbaren Fehler, nicht zu einem stillen Weglassen. Das Original und die Anmerkungen bleiben dann erhalten.

## Bestehende Installation

Mit Datenbankeigentümer ausführen:

```
npm run admin:identity -- upgrade-rights SCHREIBERROLLE
npm run admin:identity -- upgrade-file-exports SCHREIBERROLLE WORKERROLLE
```

Der erste Schritt installiert die zusätzlichen Tabellen und freigegebenen Funktionen für den Schreiber; der zweite gibt der angegebenen Workerrolle nur Lesen und die durch Job-Lease geschützte Bestätigungsfunktion. Beide Schritte sind wiederholbar. Eine bestehende Ausgabe wird weder ersetzt noch gelöscht. Server und Worker verwenden dasselbe `artifacts`-Verzeichnis; Dokumentdateien bleiben im gesonderten `documents`-Verzeichnis. Der installierte Server stellt diese Zuordnung selbst her. Der vorhandene AP11-Worker verarbeitet die neuen PDF-Aufträge mit seiner bestehenden Begrenzung und Wiederaufnahme.

Die Kopien nutzen den eigenen Namensraum `file-annotations-v1` unter `artifacts`. Identische Exportkennungen in anderen PDF-Bereichen kollidieren dadurch nicht. Renderer, Schrift, Sperrdatei und Originalbytes werden nach Prüfsumme aufbewahrt. Die gemeinsame Sicherung kontrolliert und enthält diese Objekte sowie die Datenbank-Snapshots und Rollenrechte. Der Unterordner darf nicht separat bereinigt werden.

Ein operatorseitiger, lesender Wiederholungstest verwendet dieselbe Node-Version und die eingefrorenen Ressourcen:

```
npm run verify:pdf -- ARTEFAKTVERZEICHNIS EXPORTKENNUNG --annotations
```

Der Test erzeugt die Ausgabe erneut im begrenzten Unterprozess und vergleicht Prüfsumme, Größe und Seitenzahl. Er überschreibt keine bestehende PDF-Datei. Ein alter Worker ohne gültige Lease kann keinen neuen bestätigten Stand veröffentlichen. Bei Antwortverlust dieselbe Exportkennung wiederholen; ein Konflikt erfordert die erneute Prüfung des aktuellen Anmerkungsstands.
