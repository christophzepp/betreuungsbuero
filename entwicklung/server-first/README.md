# Quellnachtrag für die modulare Serverentwicklung vom 27. Dezember 2026

Dieser Ordner dokumentiert die Änderungen am gesonderten PostgreSQL-Projekt
`betreuungsbuero-workspace@0.8.0-dev.1`. Wer das GitHub-Release installieren
möchte, verwendet die Installationsanleitung im Hauptverzeichnis des Releases.
Der Nachtrag setzt einen vollständigen Entwicklungsstand R68 voraus und lässt
sich allein weder bauen noch als Serverupdate einspielen. Niemals in das
Installationsverzeichnis der laufenden Anwendung kopieren.

## Änderungen seit R68

Der Vergleich der Build-Eingaben mit dem letzten belegten Stand vom
13. Oktober 2026 ergibt 42 geänderte und zwei neue Dateien. Alle 44 liegen
unter [quellen](quellen/). Für den Querverweis zur PDF-Ausgabe liegt dort
auch die unveränderte Anleitung `ops/runbooks/file-annotation-export.md`.

- Die Terminübernahme berücksichtigt Ganztagstermine und verschobene Serien.
  Berichtsdaten und die monatliche Berechnung von Einnahmen, Ausgaben und
  getilgten Raten wurden korrigiert.
- Die Ablage von Dateiversion, Chat-Anhang und zugehörigen Verläufen erfolgt
  gemeinsam in einer Transaktion. Weitere Korrekturen betreffen verschachtelte
  PDF-Vorlagen und gleichzeitige Prüfungen gespeicherter Zugangsdaten.
- Die Lastprobe startet den Hintergrunddienst und behandelt vorübergehende
  Ablehnungen durch die Warteschlange. Die Kapazitätsgrenze blieb bestehen.
- Aktualisierte Abhängigkeiten, eine getrennte npm-Prüfung der Produktionspakete
  und ein gemeinsamer Katalog für die Betreuungsformulare ergänzen den Build.

Der Nachtrag enthält keine Fallakten, Laufzeitdatenbanken, externen Vordrucke
oder installierten Pakete. Das [Quellenverzeichnis](quellenverzeichnis.json)
nennt die Dateipfade, Bytezahlen und SHA-256-Werte der benötigten Eingaben.
Die unveränderten Eingaben müssen in der Entwicklungsumgebung vorliegen.
Für die Projektquellen gilt die [AGPL ab Version 3](LICENSE).

## Nachvollziehen

Im Verzeichnis dieses Nachtrags mit Node 22.23.2 oder 24.18.0 ausführen.

```sh
node pruefen.mjs
```

Diese Prüfung vergleicht die Dateien mit [SHA256SUMS](SHA256SUMS), berechnet
die Quellidentitäten aus den Verzeichniseinträgen und prüft die Zuordnung der
Nachweise. Sie benötigt weder Netz noch Datenbank. Die Prüfsummen belegen
die Übereinstimmung innerhalb dieses Pakets. Die Herkunft ergibt sich aus
dem zugehörigen Git-Stand.

Wer die vollständige Basis besitzt, kann zuerst eine getrennte Arbeitskopie
mit `node pruefen.mjs --basis PFAD_ZUR_KOPIE` prüfen. Anschließend den Inhalt
von `quellen/` mit den jeweiligen Unterverzeichnissen in diese Kopie übernehmen.
`node pruefen.mjs --ziel PFAD_ZUR_KOPIE` prüft die 2.119 verzeichneten
Zieldateien. Zusätzliche Dateien bleiben dabei unberücksichtigt.
Die [Bauanleitung](quellen/ops/runbooks/modular-build.md) beschreibt die
weiteren Schritte im vollständigen Entwicklungsprojekt. Die vorhandenen
Prüfberichte ersetzen keine Freigabe zur Migration von Bestandsdaten.

## Stand der Prüfungen

Die [npm-Prüfberichte](nachweise/npm/README.md) dokumentieren zum Prüfzeitpunkt
null von zuvor 14 gemeldeten Paketen. Unter macOS waren 734 Integrationsprüfungen
und 15 Architekturprüfungen unter Node 22 sowie 46 ausgewählte Tests unter Node 24
erfolgreich. Hinzu kamen 267 ausgewählte Browserprüfungen. Beide Node-Versionen
erzeugten dieselben 1.604 Build-Dateien. Die [Ergebnisse](nachweise/npm/checks.json)
gehören zu der im Quellenverzeichnis angegebenen Zielfassung. Die unabhängige
Abnahme auf echten Mobilgeräten ist darin nicht enthalten.

Die [Kennzahlen der Lastprobe](nachweise/lastprobe.json) stammen aus einem
früheren Zwischenstand desselben Tages. Der Quelltext der Probe stimmt mit
dem Nachtrag überein. Unter beiden Node-Versionen blieben nach dem Neustart
je 200 Schreibvorgänge nachweisbar. Der Versuch mit 2.000 künstlichen Fällen
ohne Dokumente erlaubt keine Aussage zur erforderlichen Bürohardware.
