# Optionales lokales Image für COM Vibilia REST Edition

Der Bauhelfer erwartet eine bereits rechtmäßig bezogene, entpackte Java-Auslieferung der **REST Edition** außerhalb des Projekts. Er enthält keine Herstellerdateien, Testzugänge, Schlüssel oder Lizenzdaten. Die [Justiz beschreibt die Integration dieser REST-Schnittstelle](https://www.zugang-zum-recht-projekte.de/produktentwicklung). Der hier verwendete Dateiaufbau ist ein lokaler Vorschlag für die Betreuungssoftware. Eine Freigabe für eine konkrete Ausgabe, Java-Version, Linux oder ARM64 steht aus.

Vor Verwendung müssen Lizenz und Herstellerunterlagen die geplante lokale Nutzung, das Verpacken in ein Image und die gewählte Laufzeit abdecken. Herkunft und Prüfsummen der Java-Dateien sowie die benötigten Lizenzhinweise sind anhand der Auslieferung zu prüfen. Das Basisimage muss vertrauenswürdig sein, `java` im Suchpfad bereitstellen und darf keine unerwarteten `ONBUILD`-Aktionen oder geerbten Startoptionen enthalten.

## Vorprüfung

Im Verzeichnis `integrations/ebo-vibilia` mit der Node-Version des Projekts ausführen. Die Shell-Variablen im Beispiel stehen für lokale Werte. Die Haupt-JAR muss direkt im Quellverzeichnis liegen. Ein optionaler Ordner `lib/` darf nur direkt enthaltene JAR-Dateien umfassen. Andere Dateien im Wurzelverzeichnis werden ausgelassen. Benötigt die Auslieferung zusätzliche Ressourcen, ein anderes Layout oder einen anderen Dateinamen zur Laufzeit, muss der Bauhelfer vor dem Einsatz angepasst werden.

```sh
node build-image.cjs --help
node build-image.cjs \
  --source "${VENDOR_DIR:?Pfad zur Auslieferung fehlt}" \
  --jar "${MAIN_JAR:?Dateiname der Haupt-JAR fehlt}" \
  --java-image "${JAVA_BASE:?Java-Image mit SHA-256-Digest fehlt}" \
  --tag "${LOCAL_IMAGE:?Lokaler Image-Name mit Tag fehlt}"
```

`JAVA_BASE` hat die Form `repository@sha256:<64 hexadezimale Kleinbuchstaben oder Ziffern>`. Auch ein Tag vor dem Digest ist zulässig. `LOCAL_IMAGE` erhält einen eindeutigen lokalen Namen mit Tag. Ohne `--build` prüft das Skript Optionen, Dateinamen, Dateityp und ZIP-Kopfbytes. Es startet weder Docker noch Java. Die Prüfung belegt keine Echtheit, Lauffähigkeit oder Vollständigkeit der JARs.

## Bewusster lokaler Bau

Erst mit zusätzlichem `--build` am Ende des Befehls erzeugt der Helfer ein Image mit dem angegebenen Tag. Ein bestehender gleichnamiger Tag kann dadurch neu zugeordnet werden. Optional legt `--platform linux/amd64` oder `--platform linux/arm64` die Zielarchitektur fest. Ohne Angabe verwendet Docker die Standardplattform des lokalen Builders. Eine technisch mögliche Auswahl belegt keine Herstellerunterstützung.

Der Helfer verwendet den lokalen Docker-Unix-Socket unter `/var/run/docker.sock` oder den explizit in `DOCKER_HOST` angegebenen lokalen `unix://`-Socket. Die Auswahl eines anderen Builders oder Kontexts über Umgebungsvariablen wird verworfen. Der temporäre Baukontext enthält nur Dockerfile, Filterregeln, Haupt-JAR, Bibliotheken und ein leeres Datenverzeichnis. Er wird nach Abschluss und bei regulären Fehlern entfernt. Docker behält das Image und gegebenenfalls seinen Bau-Cache. Der Helfer veröffentlicht kein Image und startet keinen Container.

Der Aufruf verwendet `--pull=false` und `--network=none`. Die [Netzwerkregel für den Bau](https://docs.docker.com/reference/cli/docker/buildx/build/#network) betrifft die Ausführung von `RUN`-Schritten. Docker kann zur Auflösung des Basisimages eine Registry kontaktieren. Für vollständig getrennten Betrieb die geprüfte Basis vorher lokal bereitstellen und Netzwerkzugriff außerhalb des Bauprozesses sperren.

BuildKit kann `InvalidDefaultArgInFrom` melden. Für `JAVA_BASE_IMAGE` ist bewusst kein Standardimage hinterlegt. Der Bauhelfer setzt den geprüften Wert per `--build-arg`. Im Bauprotokoll den tatsächlich aufgelösten Digest kontrollieren.

## Übergabe an Compose

Der Compose-Dienst `ebo-vibilia` verwendet den lokal gebauten Image-Namen mit Tag. Die Laufzeitdaten liegen getrennt vom Image.

| Funktion | Vereinbarung |
| --- | --- |
| Arbeitsverzeichnis | `/opt/vibilia` |
| Haupt-JAR | `/opt/vibilia/app.jar` |
| Bibliotheken | `/opt/vibilia/lib/` |
| Benutzer und Gruppe | `10001:10001` |
| Konfiguration | `/opt/vibilia/config` als schreibgeschützter Mount |
| Veränderliche Daten | `/var/lib/vibilia` als eigener, für UID 10001 beschreibbarer Datenträger |
| Einstiegspunkt | `java` ohne vordefinierte Argumente |

Das Image bereitet ein leeres Datenverzeichnis mit Modus `0700` für UID und GID 10001 vor. [Bereits befüllte Volumes](https://docs.docker.com/engine/storage/volumes/#mounting-a-volume-over-existing-data) und eingebundene Host-Verzeichnisse behalten ihre eigenen Zugriffsrechte. Vor dem Start ist die Schreibberechtigung des Dienstes zu prüfen.

Compose muss die vollständige Java-Argumentliste für die lizenzierte Ausgabe liefern. Nur wenn die Herstelleranleitung diesen Start vorsieht, gehören `-jar` und `/opt/vibilia/app.jar` in die Liste. Java-Optionen dürfen nicht versehentlich als Anwendungsargumente hinter die JAR geraten. Weder Konfigurationspfade noch Datenverzeichnis werden automatisch von Java erkannt. Die wirksamen Einstellungen sind anhand der konkreten Ausgabe zu prüfen. Geheimnisse gehören in geschützte Laufzeitdateien außerhalb des Repositories und außerhalb der Argumentliste. Das Image legt keinen Port, API-Pfad oder Dienstzugang fest. Der Compose-Dienst bleibt intern ohne Portfreigabe zum Host.

## Test ohne Docker

```sh
node --test build-image.test.cjs
```

Die Tests verwenden temporäre, synthetische Dateien und einen simulierten Bauaufruf. Sie prüfen insbesondere die Dateiauswahl, unsichere Eingaben und das Entfernen des Baukontexts. Der [separate Docker-Test](README.md) baut ein echtes Testimage mit einem eigenen Java-Programm.
