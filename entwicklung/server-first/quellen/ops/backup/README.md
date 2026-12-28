Gemeinsame PostgreSQL-/Dokument-/Vorlagen-Sicherung: `npm run backup -- create <private-konfiguration.json>`.

Die Sicherung verwendet einen gesperrten Datenbankschnappschuss, prüft alle bestätigten Datei-/PDF-Referenzen und authentifiziert ihr vollständiges Manifest mit einem getrennt aufbewahrten Schlüssel. Betriebsvoraussetzungen, Konfigurationsfelder und Grenzen stehen in [AP02/AP09 – Sicherungsweg](../../docs/architektur/server-first-2026-09/umsetzung/ap02-09-sicherungsweg.md).

Die Bestandswerkzeuge bleiben unter `server/tools`. Externe Verschlüsselung, beide Betriebsprofile, Retention und Alarmierung gehören weiterhin zu AP28.

Mit `npm run backup -- inspect-documents <private-konfiguration.json>` können Betreiber die [Dokumentablage einschließlich historischer Verknüpfungen und abgebrochener Übernahmen prüfen](../runbooks/upload-staging.md). Die Vorschau ist rein lesend.

### Parallelität und Abbruch

Die Dateiübertragung von Programmdateien sowie das Prüfen, Ver- und Entpacken der Sicherung arbeiten mit höchstens vier Dateien je Verarbeitungsschritt. Die Nummern im verschlüsselten Katalog folgen der sortierten Dateiliste. Ein Fehler stoppt die Vergabe weiterer Dateien. Begonnene Arbeiten laufen bis zum Schließen der Dateien, bevor die temporäre Ablage entfernt oder der Schlüssel im Arbeitsspeicher gelöscht wird. Die Prüfung umfasst die vollständigen Dateiinhalte und die Zuordnung zum authentifizierten Manifest. Für die Rücksicherung gelten weiterhin ein leeres Ziel und die Quarantäne vor der gesonderten Freigabe.
