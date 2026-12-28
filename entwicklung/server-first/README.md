# Quellnachtrag zur modularen Serverentwicklung für 0.8.3

**Entwicklungsstand vom 28. Dezember 2026.** Dieser Ordner gehört zum separaten
PostgreSQL-Projekt `betreuungsbuero-workspace@0.8.0-dev.1`. Für das Update des
Büroservers gilt die [Anleitung im Hauptverzeichnis](../../README.md).
Die hier enthaltenen Dateien dürfen weder in den laufenden SQLite-Server
kopiert noch als Migrationspaket ausgeführt werden.

## Änderungen gegenüber dem Nachtrag von 0.8.2

Die gemeinsame Fassung R85 umfasst 2.256 Build-Eingaben. Gegenüber den 2.119
Eingaben der vorherigen Fassung haben sich 222 Dateien geändert, 137 sind
neu hinzugekommen. Alle 359 Änderungen liegen in [quellen](quellen/).
Dort bleiben außerdem 27 unveränderte Dateien aus dem bisherigen Nachtrag
verfügbar. Damit lassen sich unter anderem die [Bauanleitung](quellen/ops/runbooks/modular-build.md)
und das unveränderte Lockfile direkt hier einsehen.

- Die direkte Navigation zum nächsten Fall prüft die Berechtigungen erneut
  und beendet noch offene Anfragen des zuvor geöffneten Falls.
- Die Banking-Zentrale kann nach eBO-Aktenkopien suchen. Fall-, Datei- und
  Bankrechte werden dabei getrennt geprüft. Das persönliche eBO-Postfach
  verwendet weiterhin den bisherigen Server.
- Die Kalenderübernahme berücksichtigt Serien und zeitgenaue Wiedervorlagen.
  Weitere Änderungen betreffen Sicherungen, portable Dokumente und Berichte.

## Eigenständige FinTS-Quellen

Unter [integrations/fints](quellen/integrations/fints/README.md) liegen Java-Quellen,
Tests, Maven-Konfiguration und Vorlagen zum Paketbau. Das Verzeichniswerkzeug
`release/directory.mjs` zählt bereits zu den 2.256 Build-Eingaben. Die weiteren
31 Dateien sind im Quellenverzeichnis separat erfasst. Der Java-Hauptcode
und die Maven-Konfiguration stimmen mit der offline geprüften Übergabe
überein. Bankverzeichnisse, JAR-Dateien und Zugangsdaten sind nicht enthalten.
Das Release aktiviert keinen neuen Bankzugang. Die Vorlagen unter
`integrations/fints/release` sind ausschließlich für den getrennten
Entwicklungsaufbau vorgesehen.

## Nachvollziehen

Für die Prüfung mit Node 22.23.2 oder 24.18.0 im Verzeichnis dieses
Nachtrags ausführen.

```sh
node pruefen.mjs
node pruefen.mjs --fints quellen
```

Der Prüfer vergleicht die enthaltenen Dateien mit [SHA256SUMS](SHA256SUMS),
berechnet beide Quellkennungen aus dem [Quellenverzeichnis](quellenverzeichnis.json)
und prüft die Zuordnung der älteren Nachweise. Dafür sind weder Netzwerk
noch Datenbank nötig. Für die Herkunft der Prüfsummen ist der zugehörige
Git-Stand maßgeblich.

Für einen vollständigen Aufbau ist eine getrennte Arbeitskopie des
modularen Quellstands aus **0.8.2** erforderlich. Wer mit R68 beginnt,
wendet zuerst den [vorherigen Nachtrag](https://github.com/christophzepp/betreuungsbuero/tree/v0.8.2/entwicklung/server-first)
an. Die frühere Quellkennung endet auf `117f7c0d`.

1. Mit `node pruefen.mjs --basis PFAD_ZUR_KOPIE` die 2.119 Eingaben prüfen.
2. Den vollständigen Inhalt von `quellen/` einschließlich des versteckten
   Verzeichnisses `.github` in die Kopie übernehmen. Die Verzeichnisstruktur
   beibehalten.
3. Mit `node pruefen.mjs --ziel PFAD_ZUR_KOPIE` die 2.256 Eingaben prüfen.
   `node pruefen.mjs --fints PFAD_ZUR_KOPIE` prüft zusätzlich die vollständige
   Auswahl der 32 FinTS-Dateien. Die Prüfung umfasst die verzeichneten Dateien.
   Für einen sauberen Build eine Kopie ohne fremde Zusätze verwenden.

Für die Projektquellen gilt die [AGPL ab Version 3](LICENSE).

## Aussagekraft der bisherigen Prüfungen

Der Doppelbuild der gemeinsamen Fassung ergab unter Node 24.18.0 auf macOS
1.718 identische Laufzeitdateien. In den gezielten Prüfungen bestanden
je 154 Tests mit Node 22 und 24. Die 66 ausgewählten Browserprüfungen liefen
mit Node 24. Der Speichergrenzwert von 250 MB wurde bei automatischer
Fallauswahl teilweise überschritten. Die vollständige Plattformprüfung,
der reale Bankzugriff und die unabhängige Geräteabnahme bleiben offen.

Die [npm-Prüfberichte](nachweise/npm/README.md) und die
[frühere Lastprobe](nachweise/lastprobe.json) stammen vom 27. Dezember 2026
und beziehen sich auf den vorherigen Nachtrag beziehungsweise dessen
Zwischenstand. Sie belegen keine neue Freigabe für diese Fassung.
