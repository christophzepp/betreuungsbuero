# Technische Wiederherstellungsprobe für das eBO-Postfach

Die [lokale Speicherprobe](../../server/scripts/qa-ebo-recovery.cjs) legt einen isolierten Bürobestand mit zufälligem Testschlüssel an. Sie arbeitet ausschließlich mit synthetischen Daten und startet weder Büroserver noch Hintergrundabruf. Zum Start im Projektstamm werden die Server-Abhängigkeiten einschließlich `pdf-lib` und das lokale Programm `openssl` benötigt.

```sh
node server/scripts/qa-ebo-recovery.cjs
```

Das Skript erzeugt dafür in einem privaten temporären Verzeichnis eine neue SQLite-Datenbank, eine kleine PDF, eine Aktenablage und eine getrennte Abrufdatei. Ein kurzlebiges öffentliches Testzertifikat wird lokal erzeugt. Den zugehörigen privaten Schlüssel verwirft OpenSSL. Das Skript entfernt den Testbestand am Ende. Die Fallrechte-Migration kann beim Aufbau der noch leeren Datenbank darauf hinweisen, dass noch kein Admin-Konto besteht. Erst danach legt das Skript die Testkonten an.

## Ablauf und Grenzen

1. Die Anwendung speichert Profile, Postfacheinstellungen, Entwurf, festgeschriebene Ausgänge, ZIP-Import mit Original, Anlagen, Zusatzbeleg und Prüfbericht. Ein lokaler Testabruf erstellt eine eigene Eingangskopie. Ein weiterer Auftrag wartet auf Wiederholung.
2. Der Test legt ein Dokument in der Testakte ab, erzeugt eine Frist und eine Wiedervorlage. Er prüft die verschlüsselte Nachrichtenzuordnung und die Verweise auf Akte, Dokument und Planung.
3. Die SQLite-Backup-API erzeugt bei aktiver WAL-Datei einen eigenständigen Sicherungsstand. Die Testquelle wird anschließend verändert und geschlossen. Eine zweite SQLite-Datei wird aus der Sicherung wiederhergestellt und unabhängig geöffnet. Die zusätzlich abgelegte Akten-PDF wird separat kopiert, wiederhergestellt und per SHA-256 verglichen.
4. Vor und nach der Rücksicherung prüft das Skript die SQLite-Integrität und Fremdschlüssel. Es entschlüsselt jede Zeile der fünf Tabellen `ebo_profiles`, `ebo_control`, `ebo_messages`, `ebo_files` und `ebo_jobs` mit der vorgesehenen Datensatzbindung. Die Vergleichswerte umfassen die verschlüsselten und entschlüsselten Nutzdaten, Dateigrößen, SHA-256, Aufgabenstatus, Verweise und dokumentbezogenen Prüfberichte. Zusätzliche unbekannte eBO-Tabellen verhindern eine unvollständige Erfolgsmeldung.
5. Der [separate Abrufspeicher](../../server/src/modules/ebo/pickup-store.js) hat eine eigene SQLite-Sicherung. Der Test stellt die Abrufsperre, ein bereits quittiertes und ein noch offenes Exemplar einschließlich Original, Nutzdaten und Belegdaten wieder her. Eine erst nach der Sicherung in der Quelle erteilte Quittung darf im Sicherungsstand noch nicht vorhanden sein. Die offene Quittung wird anschließend ausschließlich in der Testkopie abgeschlossen.

Die gespeicherten Testbelege und der Prüfbericht sind synthetische Speicherbeispiele. Die Probe wertet deren Zuordnung und unveränderte Bytes aus. Die technische OSCI-Signaturprüfung läuft getrennt im [OSCI-Labor](../../integrations/ebo-osci/LAB.md). Es erfolgen keine Prüfung einer qES, keine Freigabe und keine Zustellung.

## Ausschließlich lesende Prüfung einer vorhandenen Kopie

Der angegebene absolute Pfad muss auf eine bereits abgetrennte, konsistente SQLite-Sicherung der Büro-Datenbank zeigen. Dafür eine SQLite-Sicherung oder einen sauber wiederhergestellten Sicherungsstand verwenden. Das Kopieren nur der Hauptdatei einer laufenden WAL-Datenbank kann bestätigte Änderungen auslassen. Der zur Sicherung gehörende `ENCRYPTION_KEY` muss über die geschützte Prozessumgebung bereitstehen. Der Prüfer liest keine `.env` und nimmt keinen Schlüssel als Kommandozeilenargument entgegen.

```sh
node server/scripts/qa-ebo-recovery.cjs --verify-copy /absoluter/Pfad/zur/Sicherung.sqlite3
```

Der Prüfer lehnt den konfigurierten Datenbankpfad, symbolische Dateiverweise, zusätzliche harte Links und vorhandene WAL-, SHM- oder Journaldateien ab. Er übernimmt die Quelldatei in einen privaten temporären Ordner und öffnet ausschließlich diese Arbeitskopie mit SQLite `readonly` und `query_only`. Auf der Arbeitskopie laufen keine Migrationen. Erfolg liefert Exitcode 0 und eine JSON-Zusammenfassung mit Anzahlen ohne Dokumentinhalt, Namen oder Schlüssel. Bei einem Fehler endet der Prüfer mit Exitcode 1.

Die Einzelprüfung kann ohne unabhängigen Vergleichsstand keine vollständig fehlenden Nachrichten nachweisen. Auch eine falsche Schlüsselzuordnung lässt sich nur an vorhandenen verschlüsselten Zeilen erkennen. Das Werkzeug prüft innerhalb der Büro-Datenbank die Verweise auf die Dokumentablage. Es greift in diesem Modus weder auf externe Dokumentdateien noch auf Cloud-Speicher oder die separate Abrufdatei zu. Für eine vollständige Wiederherstellung müssen die zugehörigen Dokumente, Schlüssel, gegebenenfalls Abrufdateien und die übrige Instanz ebenfalls gesichert und getestet werden.

## Ergebnis vom 28.12.2026

Der synthetische Durchlauf bestätigte zwei Profile, eine Postfachkonfiguration mit öffentlichem Testzertifikat, fünf Nachrichten und elf Dateien einschließlich ZIP-Original und Zusatzbeleg. Er bestätigte außerdem einen Prüfbericht, zwei Aufträge mit den Zuständen `collected` und `retry`, eine Testkopie, eine Aktenablage, eine Wiedervorlage, eine Frist und zwei Einträge des getrennten Abrufspeichers. Alle 15 Negativprüfungen erkannten die vorgesehenen Abweichungen. Dazu gehörten unpassende Schlüssel, beschädigte verschlüsselte Zeilen, fehlende Dateien, veränderte Auftrags- und Aufgabenstände, falsche Dokumentverweise und unzulässige Eingaben des Kopienprüfers.
