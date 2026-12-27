# Betreuungsbüro 0.7.13-beta.1

Diese Vorabversion enthält die Änderungen seit 0.7.12 einschließlich der Korrekturen für die Microsoft-Synchronisation. Das Update startet keine Bestandsbereinigung und verschiebt keine vorhandenen Dokumente in die Cloud.

## Vor dem Update

Eine vollständige, geprüfte Sicherung und den ursprünglichen Serverschlüssel getrennt aufbewahren. Für die Erprobung eine eigene Testinstanz mit eigenen Verbindungen verwenden. Sicherungskopien einer Produktivinstanz können noch gültige Zugänge enthalten. Vor einer Rückkehr zu 0.7.12 den dazugehörigen Sicherungsstand wiederherstellen.

## Stammdaten und Dokumente

- Die Vorbelegung verwendet die Qualifikation der zuständigen Betreuungsperson, die Angaben zum Wohnen und die Vermögensaufstellung. Eine manuelle Auswahl bleibt erhalten. Bei fehlenden Angaben die Vorschläge prüfen.
- Der Briefkopf unterstützt einen eigenen Text unter der Unterschrift. Das Land lässt sich separat ausblenden. Die PDF-Ausgabe übernimmt diese Auswahl.
- Beim Hochladen eines Bürologos bleiben offene Eingaben erhalten. Speicherfehler erscheinen im Formular. Logos bis 5 MiB sind möglich.
- Der Dokumenteneditor folgt dem allgemeinen Erscheinungsbild. Weißes Papier lässt sich im dunklen Modus gesondert auswählen. Auch Texteingaben und Mailfelder berücksichtigen das gewählte Design.
- PDF-Exporte erhalten Absätze und Textformatierungen. Weitere Korrekturen betreffen die Berechnung des Lebensunterhalts und das Adressbuch auf Geräten ohne native UUID-Funktion.

## Einstellungen und Betrieb

- Administratoren stellen die Zeitzone des Büros ein. Für Protokolle gilt die Bürozeit einschließlich der Zeitumstellung. Im CSV-Export bleibt zusätzlich die UTC-Zeit erhalten.
- Der KI-Dialog zeigt direkt an, ob ein Schlüssel gespeichert wurde. Ein fehlgeschlagener Test bleibt als Fehler sichtbar. Bei Ablehnung durch den Anbieter die Zugangsdaten und Berechtigungen prüfen. Die Anzeige enthält keine Schlüsselfragmente.
- Die Online-Vorgaben für Versandwege laden wieder. Dateinamen haben einen eigenen Einstellungsbereich. Rollen und Vorgaben sind auch auf schmalen Bildschirmen zugänglich.
- Eine neue Serverinstanz beginnt ohne Nutzer. Das erste Administratorkonto erhält die ID 1. Bestehende Konten behalten ihre Kennungen. Das alte technische Konto „Paketbau“ wird anhand seiner ursprünglichen Zugangsdaten erkannt. Echte gleichnamige Konten bleiben erhalten.
- Vorführdaten bleiben im Normalbetrieb unter anderem aus Diagnose, Benutzerverwaltung, Freigaben, Dateiansicht und Auswertungen ausgeschlossen.

## Kalender und Aufgaben

- Kalender und Aufgabenlisten zeigen Anbieter, Konto und Liste. Lokale Kalender und lokale Aufgaben einschließlich Fristen und Wiedervorlagen lassen sich pro Nutzer getrennt abschalten. Dafür vorab jeweils ein aktives Online-Ziel wählen. Bestehende Einträge bleiben erhalten.
- Im Kalender lassen sich die Tageszahlen für Aufgaben, Fristen und Wiedervorlagen öffnen. „Bürofristen“ ist eine gemeinsame interne Auswahl. Warnungen und die Freigabe von Fallangaben für externe Ziele werden gesondert verwaltet.
- Das Abhaken aus „Alle Fälle“ aktualisiert direkt den Status, ohne den geöffneten Fall zu wechseln. Die Übersicht zeigt Abruffehler bei Anhängen an und bietet einen erneuten Versuch an.
- Microsoft-Kalender und Aufgabenlisten werden seitenweise vollständig eingelesen. Unvollständige Antworten führen zu keinem Teilimport. Bei unklarer Bestätigung, möglicher Doppelübertragung oder geändertem Konto bleibt der Vorgang zur Prüfung stehen.
- Die Bereinigung alter Verknüpfungen beginnt mit einer Vorschau. Die Installation allein gibt keine Löschungen frei.

## Cloud als einzige Dokumentenablage

Unter **Einstellungen → Datei-Explorer → Ablage** kann der Administrator den lokalen Dateispeicher ausschalten. Dafür eine Verbindung zu OneDrive, Google Drive oder Nextcloud über HTTPS-WebDAV einrichten, auswählen und prüfen. Der Test schreibt, liest und entfernt ein zufälliges Testobjekt. Die Einstellung gilt für das gesamte Büro.

- Neue verwaltete Dateien werden verschlüsselt gespeichert und nach dem Schreiben kontrolliert. Der Dateiname beim Anbieter enthält keine Klarnamen. Bei einer Störung wird keine lokale Ersatzdatei angelegt. Bestehende Dateien bleiben an ihrem bisherigen Ort erreichbar.
- Die Auswahl betrifft den Dokumentenspeicher. Datenbank, Suchindex, technische Bürosicherungen und bewusst erstellte Downloads bleiben davon unabhängig. Direkt geöffnete externe Ordner sind weiterhin eigene Ablagen. Wer dort manuell hochlädt, verwendet die Freigaben des jeweiligen Anbieters.
- Die Beta unterstützt bis zu 64 MiB pro verwalteter Cloud-Datei und 128 MiB Cloud-Inhalt pro ZIP oder Übergabe. Das lokale Netzlaufwerk und der Versionsersatz unterstützen keine neuen Cloud-Schreibvorgänge. Eine geänderte Datei als neues Dokument hochladen. Cloud-Dateien im Papierkorb werden nur auf ausdrückliche Anforderung endgültig entfernt.
- Die Gesamtsicherung prüft die verschlüsselten Cloud-Originale. Bei fehlendem Zugriff bricht sie ab. Für die Wiederherstellung sind der ursprüngliche Serverschlüssel und die manuelle Rückübertragung der verschlüsselten Objekte erforderlich. Den Ordner `Betreuungsbuero-Ablage-v1` beim Anbieter unverändert lassen. Der [Betriebsleitfaden](https://github.com/christophzepp/betreuungsbuero/blob/beta-0.7.13.1/docs/architektur/server-first-2026-09/umsetzung/demo-cloud-sicherung-07.md) erläutert den Ablauf.

## Downloads

- `Betreuungsbuero_Dokumentenassistent_v0_7_13-beta_1.html` für die eigenständige Anwendung
- `compose.yaml` für den Server
- `betreuungsbuero.env.example` als Vorlage für eine neue Installation
- `SHA256SUMS.txt` zur Prüfung der Downloads

Die beiden Installationsdateien verweisen auf `ghcr.io/christophzepp/betreuungsbuero-beta:beta-0.7.13.1`. Wer bereits eine eigene `.env` verwendet, behält die vorhandenen Geheimnisse und Datenpfade. Für bestehende Installationen ist die jeweilige Vorgabe für `APP_IMAGE` maßgeblich.

Die Anbieterprüfungen liefen mit simulierten Antworten. Tests mit echten Konten sowie die unabhängige Geräteabnahme bleiben vor einer stabilen Freigabe offen.
