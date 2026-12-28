# Betreuungsbüro 0.8 mit FinTS

Dieses Paket aktualisiert eine bestehende **Server-First-Installation 0.8** mit PostgreSQL, Benutzerverwaltung, Rollen und eingerichtetem HTTPS-Zugang. Die frühere HTML-/SQLite-Anwendung hat einen eigenen Auslieferungsweg. Ihre Daten müssen vor dem Wechsel mit den vorgesehenen Migrationswerkzeugen in 0.8 übernommen werden. Das Paket führt keine automatische Migration dieses Altbestands durch.

Die Anleitung zu Konten, historischen Umsätzen und den Übergaben an die Fachmodule steht in [fints/README.md](fints/README.md). Der Adapter und die Zahlungsfunktionen sind optional. Für den produktiven Bankzugang ist die eigene [FinTS-Produktkennung](https://www.fints.org/de/hersteller/produktregistrierung) erforderlich.

## Banking-Zentrale und Betrieb

Nach dem Upgrade im Arbeitsplatz „Banking-Zentrale“ öffnen. Mit einem eingeschränkten Benutzer die sichtbaren Fälle und die Trennung von Büro- und Fallkonten prüfen. Für einen Wechsel von Hibiscus zuerst den bisherigen Saldo, die Anzahl der Buchungen und offene Zahlungen festhalten. Erst eine bekannte IBAN verbinden, einen überlappenden Zeitraum abrufen und Buchungen, Salden, Zuordnungen und Berichte mit dem vorherigen Stand abgleichen. Einen neuen Bankenkatalog nach [DIRECTORY.md](DIRECTORY.md) außerhalb des unveränderten Pakets prüfen und einbinden.

Die reproduzierbare [Docker-Probe im Quellcode](https://github.com/christophzepp/betreuungsbuero/tree/server-first-v0.8.3-rc.1/integrations/fints/release/qa) verwendet ausschließlich Testdaten. Vor dem produktiven Umstieg zusätzlich eine eigene Sicherung prüfen, auf ein leeres isoliertes Ziel zurückspielen und Datenbank, Dokumente, Berechtigungen und Bankumsätze vergleichen. Den wiederhergestellten Stand bis zur kontrollierten Umstellung gesperrt lassen.

## Vor dem Wechsel

1. Datenbank, Dokumente, Artefakte, Konfiguration und bisherigen Hauptschlüssel zusammen sichern. Ausstehende Bankfreigaben und unbestätigte Aufträge prüfen. Den bisherigen Server und Worker vor dem Schemawechsel geordnet anhalten.
2. Paket entpacken und im Paketverzeichnis `sha256sum --check --quiet SHA256SUMS` ausführen. Für einen lokalen Bau `docker build -t betreuungsbuero-server-first:local .` verwenden. Alternativ `BANKING_IMAGE` auf das zum selben Tag gehörige Image setzen und dieses laden. Nur das entpackte Paket als Docker-Bauverzeichnis verwenden. Private Dateien und Daten liegen außerhalb davon.
3. In der vorhandenen 0.8-Datenbank die Rechte und Funktionen aktualisieren. Dafür als Datenbank-Eigentümer die vorhandenen PostgreSQL-Umgebungsvariablen und eine private Passwortdatei verwenden. Das Beispiel für Linux erwartet absolute Pfade in `PGPASSFILE` und den Namen der Anwendungsrolle in `WRITER_ROLE`.

```sh
docker run --rm --network host --user "$(id -u):$(id -g)" \
  -e PGHOST -e PGPORT -e PGUSER -e PGDATABASE -e PGPASSFILE=/run/private/pgpass \
  -v "$PGPASSFILE:/run/private/pgpass:ro" \
  "${BANKING_IMAGE:-betreuungsbuero-server-first:local}" \
  node ops/identity-admin.js upgrade-rights "$WRITER_ROLE"
```

Der Server verwendet danach ausschließlich die Anwendungsschreibrolle. Der Worker hat seine eigene Jobrolle. Auch ohne aktive FinTS-Verbindung ist das Schema-Upgrade erforderlich.

## Betrieb mit Docker Compose

Die Vorlage ist für einen Linux-Host mit vorhandenem HTTPS-Reverse-Proxy ausgelegt. Der Server lauscht auf 127.0.0.1. Einen festen freien Port in der Installationsdatei wählen. Der Proxy muss den Host der eingetragenen öffentlichen HTTPS-Origin unverändert weiterreichen. Kein Protokollieren von Formularinhalten oder Antwortdaten. Laufende Bankdialoge benötigen denselben Serverprozess.

- `PRIVATE_DIR` enthält die vorhandene `installation.json` und `master.key`. Normale Dateien ohne Symlinks und mit Modus 0400 oder 0600 verwenden. Eigentümer müssen zur Laufzeit-UID passen. Auf dem Host `APP_UID` und `APP_GID` setzen, voreingestellt ist jeweils 1000.
- `DATA_DIR` enthält die vorhandenen Verzeichnisse `documents`, `artifacts` und bei Einsatz des Workers `folders`. Zugriffsrechte der Laufzeit-UID prüfen.
- In `installation.json` die Pfade `/run/private/master.key`, `/var/lib/buero/documents` und `/var/lib/buero/artifacts` verwenden. Installationskennung und bisherigen Schlüssel beibehalten. Für FinTS den Block aus `fints/README.md` samt eigener Produktkennung übernehmen. Java liegt unter `/opt/java-21/bin/java`, der Adapter unter `/opt/betreuungsbuero/fints/fints.jar`. Bank-PIN und TAN gehören weder in Dateien noch in Umgebungsvariablen.
- `docker compose config --quiet` prüft die Angaben. `docker compose up -d server` startet den Server. Wenn noch kein Worker die versionierten PDFs verarbeitet, die vorhandene `worker.json` im privaten Verzeichnis mit `artifacts` und `folders` unter `/var/lib/buero/` bereitstellen. Dann `docker compose --profile worker up -d` verwenden.
- Für den Betrieb ohne Container im Verzeichnis `runtime` mit Node 24.18.0 und npm 11.16.0 `npm ci --omit=dev --ignore-scripts` ausführen, Java 21 installieren und Pfade anpassen. `node ops/server-main.js /absoluter/pfad/installation.json` startet den installierten Server.

## Abnahme und Rückkehr

Zunächst Anmeldung und Rechte, getrennte Büro- und Fallkonten und einen kurzen, bekannten Zeitraum prüfen. Diesen Zeitraum erneut abrufen, Anzahl und Salden gegen den Bankauszug kontrollieren und einen historischen Bericht mit Beleg testen. Eine Zahlungsfreigabe löst eine echte Bankaktion aus. Bei unbestätigtem Ergebnis zuerst den Bankstatus klären. Bei Rückkehr zum vorigen Stand die zusammengehörige Sicherung wiederherstellen und alle seitdem übermittelten Bankaktionen abgleichen.

## Auslieferung aus dem Quellcode

`.github/workflows/server-first-release.yml` baut Server und Java-Adapter, prüft die Banking-Tests und erstellt ein Archiv mit Prüfsummen. Eine manuelle Ausführung erzeugt nur das Testartefakt. Ein eigener Tag wie `server-first-v0.8.3-rc.1` erzeugt das zugehörige Vorabrelease und ein separates GHCR-Image für Linux amd64 und arm64. Der bisherige Stable-Tag bleibt unberührt. Zum Paket gehören die Lizenz im Stammverzeichnis, die Ressourcenlizenzen der Laufzeit, `fints/COPYING` sowie der Adapter- und HBCI4Java-Quellcode. Der Anwendungsquellcode ist der Stand des jeweiligen Git-Tags.
