# Vorführbetrieb und Cloud-Dateien in Version 0.7

## Einrichtung und Trennung

Bei einer leeren Datenbank führt der Aufruf von `/setup` zur Ersteinrichtung. Der erste Administrator erhält die Nutzer-ID 1. Das Vorführpaket wird in einem eigenen temporären Verzeichnis gebaut. Beim Einschalten über die Einstellungen entstehen die Chatkonten der Vorführung mit eigener Kennzeichnung. Im normalen Betrieb bleiben sie aus den Nutzer-, Personen- und Fallzuordnungslisten ausgeblendet. Vorführkonten erhalten keine Büroereignisse und können keine Bearbeitungssperre in einer echten Akte übernehmen.

Die Anwendung trennt alte Vorführfälle anhand der fünf festen Fallkennungen. Für übernommene Rechnungen und Fahrten gibt es zusätzlich die Kennungen aus dem Vorführpaket. Ein echter Fall mit gleichem Namen und eigener Kennung bleibt verfügbar. Diese Filter entfernen keine alten Akten oder Dateien aus der Datenbank oder vom Datenträger. Ein vollständiges technisches Abbild kann deshalb weiterhin historische Daten enthalten.

Beim Start wird der technische Altzugang „Paketbau“ nur bei übereinstimmendem Namen und ursprünglichem technischen Kennwort behandelt. Bei vorhandenem aktivem Online-Administrator werden Zuständigkeiten übernommen und das technische Konto entfernt. Fehlt ein solcher Administrator, wird das technische Konto gesperrt. Dann muss über die bestehende Kontowiederherstellung ein berechtigter Online-Administrator eingerichtet werden. Der Vorführschalter reaktiviert das gesperrte Konto nicht. Bestehende Konten behalten ihre Nummern und die Ersteinrichtung bleibt gesperrt.

## Fallabbilder und Übergabe im Cloud-Betrieb

Ist der lokale Dateispeicher abgeschaltet, beendet der Dienst auch bereits vorgemerkte Arbeiten an lokalen Fallabbildern. Die automatischen Läufe und die Vorbereitung der Gesamtsicherung erzeugen dann keine neuen lokalen Stammdaten- oder Adresstabellen, Fall-JSON-Dateien oder Passfotos. Vorhandene lokale Abbilder bleiben unverändert und werden im Statusdienst ausgeblendet. Der technische Bereich für Büro-, Kalender- und Sicherheitsabbilder bleibt lokal aktiv und benötigt weiterhin den eingerichteten Wiederherstellungsschlüssel. Auch die Datenbank und bereits vorhandene lokale Dateien können personenbezogene Daten enthalten.

Für die Fallübergabe erzeugt der Dienst die aktuellen Tabellen, die Fallsicherung und gegebenenfalls das aktuelle Foto direkt im Arbeitsspeicher. Er setzt dabei keine Versionsmarke für lokale Dateien. Nach erneutem Einschalten der lokalen Ablage ermittelt der nächste Prüflauf, welche Fallabbilder neu erstellt oder aktualisiert werden müssen.

## Gesamtsicherung und Cloud-Wiederherstellung

`server/tools/gesamt-backup.sh` ermittelt den zusätzlichen Platzbedarf der Cloud-Dateien und liest die zu sichernden Dokumente samt ihren jeweiligen Verbindungen aus der konsistenten SQLite-Kopie. Das gilt auch für Papierkorbeinträge und ältere Speicherziele. Die Sicherung enthält nur die von der Anwendung registrierten Dokumente, keine sonstigen Dateien der Anbieter.

Der Hilfsprozess `server/tools/cloud-backup.js` ruft die verschlüsselten Objekte einzeln ab. Er prüft die Bindung an die Dokument-ID, die Authentizität, die Größe und den SHA-256-Wert des entschlüsselten Inhalts im Arbeitsspeicher. Unter `cloud-wiederherstellung/` landen ausschließlich die ursprünglichen verschlüsselten Dateien `<Dokument-ID>.bb`. Sie gehören zum Manifest und werden vor Veröffentlichung erneut offline gegen die SQLite-Kopie geprüft. Der Hilfsprozess startet weder Server noch Migrationen.

**Den ursprünglichen ENCRYPTION_KEY getrennt von der Sicherung geschützt aufbewahren.** Der Schlüssel wird beim Sichern und zur späteren Entschlüsselung benötigt. Für WebDAV ist HTTPS ohne Weiterleitung erforderlich. Bei OneDrive und Google Drive muss beim Abruf ein gültiger Zugriff vorliegen. Vor einem Lauf gegebenenfalls in der Anwendung auf die Verbindung zugreifen und eine abgelaufene Anmeldung erneuern. Der Sicherungsprozess selbst erneuert keine Token und schreibt nichts zum Anbieter zurück. Bei fehlendem Zugriff, mehrdeutiger Zuordnung oder beschädigten Inhalten stoppt die neue Sicherung mit Status 64. Das gilt auch bei gesetztem `--allow-missing-recovery-images`. Keine Datenbankverweise oder Dateien löschen, um die Prüfung zu umgehen.

### Wiederherstellung prüfen

Nach Prüfung des Manifests die Cloud-Dateien in einer isolierten Umgebung mit der passenden Serverversion und dem ursprünglichen Schlüssel erneut offline prüfen. Im folgenden Beispiel bezeichnet `SICHERUNG` den Ordner der geprüften Gesamtsicherung. Das Prüfwerkzeug benötigt die installierten Serverabhängigkeiten.

```bash
DB="$SICHERUNG/datenbank/betreuungsbuero.sqlite3"
ANZAHL=$(sqlite3 -readonly "$DB" "SELECT count(*) FROM doc_files WHERE cloud_mount_id IS NOT '';")
node server/tools/cloud-backup.js verify "$DB" "$SICHERUNG/cloud-wiederherstellung" "$ANZAHL"
```

Dieser Aufruf ist für Generationen mit mindestens einer Cloud-Datei vorgesehen. Ein Erfolg meldet die bestätigte Anzahl als `CLOUD_VERIFIED`. Die normale Rücksicherung lädt keine Objekte automatisch zu einem Anbieter hoch. Bei Verlust des externen Bestands die Zuordnung anhand von `doc_files.id` und `doc_files.cloud_mount_id` in der geprüften Kopie ermitteln. Die geprüften verschlüsselten Originale unter demselben Namen je Verbindung im Ordner `Betreuungsbuero-Ablage-v1` bereitstellen. Bereits vorhandene abweichende Dateien vorab klären. Vor Wiederaufnahme des Betriebs die Anbieteranmeldung und den Abruf in der wiederhergestellten Instanz prüfen.

Die automatischen Tests verwenden künstliche Daten und simulierte Antworten für WebDAV, OneDrive und Google Drive. Ein realer Anbieterzugriff und die Rückübertragung zu einem echten Konto wurden dabei nicht durchgeführt.
