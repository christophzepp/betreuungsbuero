# Isolierte eBO-Integration in Docker

Die [Compose-Datei](compose.yaml) startet den Büroserver mit eigener Datenbank, [Java-OSCI](../ebo-osci/LAB.md) und [EU DSS](../ebo-signatures/README.md). Sie verwendet ein internes Netz ohne veröffentlichte Ports, eigene Dienstgeheimnisse und zwei neue Volumes. Die Java-Dienste laufen mit schreibgeschütztem Dateisystem. Alle Testkennungen beginnen mit `DE.Test.`. Es gibt keinen Justiz-Endpunkt. Ausschließlich künstliche Daten verwenden. Das interne HTTP eignet sich nicht für ein ungeschütztes Netz.

## Vollständiger Testlauf

Im Projektstamm mit Node.js, OpenSSL, Docker und Compose v2 starten. Für den ersten Build werden die Images und öffentlichen Abhängigkeiten benötigt. Die Laufzeit benötigt keine externen Dienste. Für jeden Lauf einen eigenen Projektnamen und ein leeres Verzeichnis außerhalb des Projekts verwenden.

```sh
set -e
export EBO_LAB_DIR="$(mktemp -d)/labor"
export EBO_PROJECT="ebotest$(date +%s)"
node integrations/ebo-lab/init.cjs
ebotest() { docker compose -p "$EBO_PROJECT" -f integrations/ebo-lab/compose.yaml "$@"; }
ebotest build
ebotest up -d --wait --wait-timeout 120
export EBO_SAMPLE="$(node integrations/ebo-lab/sample.cjs)"
ebotest exec -T -e EBO_SAMPLE office node - < integrations/ebo-lab/smoke.cjs
unset EBO_SAMPLE
ebotest exec -T office node - < integrations/ebo-lab/eeb.cjs
ebotest stop
```

`init.cjs` erzeugt lokal Testverzeichnis, Schlüssel und Token. Das übergeordnete Verzeichnis privat halten. Die kurzlebige Signatur aus `sample.cjs` umfasst ein Test-PDF. Das Skript entfernt den privaten Wegwerfschlüssel vor der Übergabe. `smoke.cjs` legt in einer leeren Laborinstanz genau ein Testkonto an und prüft das öffentliche Zertifikat, den technischen Signaturbericht, beide simulierten OSCI-Laufzettel und den automatischen Eingang einschließlich erneuter Abrufsperre und Archivprüfsummen. `eeb.cjs` prüft Quittierung und Störungsmeldung bis zum jeweiligen OSCI-Testprotokoll. Die Instanz enthält anschließend Testdaten und einen laufenden Zeitplan, bis sie gestoppt wird.

## Wiederherstellung in ein zweites Projekt

Die folgenden Schritte setzen den erfolgreichen ersten Lauf und dessen gestoppte Quelle in derselben Shell voraus. Die privaten Konfigurationsdateien müssen unverändert verfügbar sein. Insbesondere `office.env` enthält das zur Entschlüsselung benötigte Geheimnis. Das Startskript darf es bei einer Wiederherstellung nicht neu erzeugen.

```sh
export EBO_CLONE="${EBO_PROJECT}restore"
eboclone() { docker compose -p "$EBO_CLONE" -f integrations/ebo-lab/compose.yaml "$@"; }
eboclone create --no-build --pull never
docker run --rm --network none \
  -v "${EBO_PROJECT}_state:/src/state:ro" -v "${EBO_PROJECT}_keys:/src/keys:ro" \
  -v "${EBO_CLONE}_state:/dst/state" -v "${EBO_CLONE}_keys:/dst/keys" \
  node:24.18.0-bookworm-slim sh -ec '
    test -z "$(find /dst/state /dst/keys ! -type d -print -quit)"
    cd /src
    tar cf /tmp/backup.tar state keys
    find state keys -type f -print0 | sort -z | xargs -0 sha256sum > /tmp/list
    tar xf /tmp/backup.tar -C /dst
    cd /dst
    sha256sum --check --quiet /tmp/list'
eboclone up -d --wait --wait-timeout 120 --no-build --pull never
eboclone exec -T -e EBO_RESTORE_TEST=1 office node - < integrations/ebo-lab/smoke.cjs
eboclone stop
```

Der Test prüft die Anmeldung am rückgesicherten Bestand, Fingerabdruck, Nachrichtenstand, Testkopie, Zeitplan, DSS-Bericht, Belegdateien und Dublettenschutz. Ergänzend prüft die [Datenbankprobe](../../docs/schnittstellen/ebo-recovery.md) beschädigte Sicherungen, falsche Schlüssel und Aktenverknüpfungen. Das Nachrichtenarchiv im Mailmodul dient der Einsicht. Für die Systemwiederherstellung werden Serverdaten, Datenträger und externe Geheimnisse gemeinsam benötigt.

Ein Produktivbetrieb hat andere Anforderungen an Netztrennung, TLS, Anmeldung, Berechtigungen, Schlüssel, Protokollierung und Wiederherstellung. Keine echte Postfachkennung und keinen echten Schlüssel in dieses Labor übernehmen.
