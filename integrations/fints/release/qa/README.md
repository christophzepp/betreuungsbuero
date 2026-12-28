# Auslieferung von 0.8 in Docker prüfen

Die Probe installiert den erzeugten Server und Worker mit einer vorübergehenden PostgreSQL-16-Datenbank. Sie verwendet synthetische Daten. Es wird keine Bank kontaktiert, keine Zahlung beauftragt und keine Sicherung produktiver Daten eingelesen.

## Ausführung

Im Stammverzeichnis des Quellstands werden Node 24.18.0, die mit `npm ci --include=dev` installierten Entwicklungsabhängigkeiten und eine lokale Docker Engine mit Unix-Socket benötigt. Der lokale Docker-Builder muss auf lokal erstellte Images zugreifen können. Das fertige Paket muss als `dist/banking-0.8` vorliegen. Basisimages und npm-Pakete werden gegebenenfalls beim Imagebau geladen.

```sh
node --import tsx integrations/fints/release/qa/docker-smoke.mjs
```

Dieser Lauf erstellt das Ausgangsschema aus dem aktuellen Quellstand. Für den Umstieg von einem früheren 0.8-Stand kann ein zweiter vertrauenswürdiger Quellstand mit bereits installierten Entwicklungsabhängigkeiten als zweites Argument angegeben werden. Die Probe führt dessen Test-Hilfen aus. Im folgenden Beispiel liegt dieser Stand in `../banking08`.

```sh
node --import tsx integrations/fints/release/qa/docker-smoke.mjs dist/banking-0.8 ../banking08
```

Nur für eine Vergleichsmessung mit einem älteren Paket ohne Banking-Zentrale kann man die dort noch fehlenden Prüfungen mit `--legacy` überspringen.

```sh
node --import tsx integrations/fints/release/qa/docker-smoke.mjs ../banking08/dist/banking-0.8 ../banking08 --legacy
```

## Umfang

1. Docker baut das geprüfte Paket und ein temporäres Hilfsimage für die mitgelieferte Backup-CLI mit `pg_dump` und `pg_restore` aus PostgreSQL 16. Die Probe legt eine leere Datenbank und eine getrennte leere Zieldatenbank an. Die Ausgangsdaten umfassen einen Testzugang, einen Fall, ein Hibiscus-Konto und einen Umsatz aus 2004.
2. Die Probe entzieht der Anwendungsrolle gezielt ein Recht, wendet das ausgelieferte `upgrade-rights` zweimal an und kontrolliert die Rechte. Server und Worker laufen anschließend mit getrennten Datenbankrollen.
3. Ein nur intern erreichbarer HTTPS-Testproxy verwendet das Testzertifikat aus dem Repository. Die Probe prüft Anmeldung, Sitzung, CSRF, Wiederholung einer Änderung, Büro- und Fallfinanzen, Banking-Zentrale sowie Büroarchiv. Sie richtet über die Oberfläche ein Bürokonto ein und prüft die Trennung beider Bereiche, einen historischen Zeitraum, CSV-Export und die Sperre bei falscher Bereichsangabe. Der Worker muss die beiden Aufträge zum Fall abgeschlossen haben.
4. Nach dem Anhalten von Server und Worker sichert die Probe Datenbank und Laufzeitdateien. Ein temporäres Dateiverzeichnis für die Sicherung wird aus `SHA256SUMS` des Pakets erzeugt. Die Probe prüft die Sicherung, stellt sie in der leeren Zieldatenbank und einem separaten Ordner wieder her und vergleicht den Fallumsatz sowie das Bürokonto. Beide Quarantänemarker müssen zur Sicherung gehören. Die Anwendung muss den Start aus dem gesperrten Stand verweigern. Es erfolgt keine Aktivierung.

Jeder Lauf erzeugt zufällige Zugangsdaten, eigene Container und ein eigenes Volume mit einem eindeutigen Präfix `sf-qa-`. Die Datenbank liegt im Arbeitsspeicher. Nur ihr zufälliger Port auf `127.0.0.1` wird für die Testvorbereitung veröffentlicht. Der Lauf bindet keine Verzeichnisse einer bestehenden Installation ein. Der Aufräumschritt entfernt die eigenen Container, das Volume und die beiden temporären Image-Tags. Bei einem harten Abbruch können Reste des Laufs zurückbleiben.

Der Rückgabewert 0 bestätigt alle angeforderten Prüfungen. Die Probe deckt keine Live-Freigabe mit TAN und keinen produktiven Wechsel der Installation ab.
