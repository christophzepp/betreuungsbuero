# COM Vibilia REST Edition im eigenen Serverbetrieb

Stand 28.12.2026 · Getrennter Docker-Test für das [eBO-Postfach im Mailmodul](../../docs/schnittstellen/ebo.md)

**Ergebnis.** Ein separater Java-Dienst lässt sich unter Docker Compose mit dem Büroserver verbinden. Das wurde unter Linux/ARM64 mit einem eigenen Testprogramm geprüft. Im Projekt befinden sich weder eine lizenzierte REST Edition noch ein Zugang zur Justiz. Im Mailmodul bleibt der Transport offline. Die normale Compose-Datei startet keinen eBO-Dienst.

## Was Karedo dokumentiert

[Karedo](https://www.karedo.io/) beschreibt Versand und Empfang in der Anwendung. Die [öffentliche Paketbeschreibung](https://www.npmjs.com/package/%40karedo-hq/agent-skills?activeTab=dependencies) und die [Update-Anleitung für ebo-java, Fassung 0.31.0](https://cdn.jsdelivr.net/npm/@karedo-hq/agent-skills@0.31.0/skills/update-ebo-java/SKILL.md) geben Einblick in den Betrieb. Die privaten Repositories, das vollständige Dockerfile und der REST-Vertrag lagen nicht vor.

| Öffentlicher Befund | Auswirkung auf unsere Umsetzung |
| --- | --- |
| Der getrennt versionierte Dienst übernimmt Haupt-JAR und zugehörige Bibliotheken aus derselben Auslieferung. Die JVM lädt sie über den Klassenpfad. | Eigener [Bauhelfer](IMAGE.md) mit begrenzter Dateiauswahl. Haupt-JAR im Container als `app.jar`, Bibliotheken in `lib/`. Einstiegsklasse und Argumente je nach Herstellervorgabe. |
| Die Datei `vibiliaRestEdition.properties` wird je Umgebung von außen bereitgestellt. Zertifikate, Zieladressen und das eBO-Szenario gehören zur Laufzeitkonfiguration. | Schreibgeschütztes separates Verzeichnis. Keine Schlüssel, Lizenzdaten oder Zugangsinformationen im Image oder im Browser. |
| Die in SAFE angegebene Clientidentität einschließlich Registrierungs-ID wird unabhängig vom Hersteller-Update gepflegt. | Eigene zulässige Identität und Registrierungsabdeckung schriftlich klären. Keine fremden Kennungen verwenden. |
| Compose dient lokalen Tests mit einem Testpostfach. Für Staging und Produktion beschreibt Karedo Amazon ECS. | Die Trennung lässt sich auf dem eigenen Server nachbilden. Für den Büroserver wählen wir Compose. Das ist unsere Betriebsentscheidung. |

Auch das [Justizprojekt zum digitalen Zugang zum Recht](https://www.zugang-zum-recht-projekte.de/produktentwicklung) beschreibt eine Integration von COM Vibilia REST. Daraus folgen keine Lizenzbedingungen für ein privates Betreuungsbüro. Die [EGVP-Produktliste](https://egvp.justiz.de/Drittprodukte/index.php) allein belegt keine Freigabe unserer Kombination.

## Was jetzt geprüft werden kann

1. **Nachrichtenpaket in der App.** Unter **E-Mail → eBO-Postfach → Ausgang → Übergabe prüfen** werden die gespeicherte Revision, Aktenrechte, Original-XML, Dokumentklassen, Referenzen, PDF- und TIFF-Merkmale, Signaturzuordnung und SHA-256-Prüfsummen abgeglichen. Der [Paketleser](../../server/src/modules/ebo/vibilia-package.js) lässt nachträgliche Belege aus und erzeugt keine neue XML. Im Browser erscheint ein druckbarer lokaler Bericht mit Nachrichtenangaben, Dateinamen, Prüfsummen, Formathinweisen und lokaler Adressprüfung. Die bisherige technische Vorprüfung liefert weiter eine kurze Zusammenfassung. Kein Registerabgleich, keine Signaturprüfung, kein Eintrag als versandt.
2. **Technische Verbindung.** [Compose](compose.yaml) legt ein [internes Netzwerk](https://docs.docker.com/reference/compose-file/networks/#internal) ohne veröffentlichte Ports für `ebo-vibilia` an. Die [optionale Ergänzung](compose.app.yaml) verbindet den Büroserver zusätzlich mit diesem Netz. Nur der manuell gestartete [Netztest](../../server/scripts/check-ebo-vibilia.cjs) öffnet eine TCP-Verbindung zum festen Dienstnamen. Er überträgt keine Nutzdaten und prüft weder TLS noch REST oder Postfachrechte. Es gibt keinen frei wählbaren Server im Browser.

### Reproduzierbarer Test ohne Herstellerdateien

Im Projektstamm mit Node.js, lokalem Docker-Socket und Docker Compose ausführen. Für den Docker-Test müssen die drei Testimages lokal verfügbar sein. Die Beispielversionen betreffen ausschließlich den Test. Vorab die Herkunft der Images prüfen.

```sh
node --test integrations/ebo-vibilia/build-image.test.cjs server/tests/ebo-vibilia-*.test.cjs
docker pull eclipse-temurin:21-jdk-jammy
docker pull eclipse-temurin:21-jre-jammy
docker pull node:24.18.0-bookworm-slim
node integrations/ebo-vibilia/smoke.cjs
```

Der [Docker-Test](smoke.cjs) baut aus [eigenem Java-Code](test-fixture/Fixture.java) zwei Test-JARs und anschließend das Image über den regulären Bauhelfer. In einem zufällig benannten Compose-Projekt startet der Test den Java-Dienst und einen Node-Container mit dem Netztest des Büroservers. Beide Testnetze sind intern. Es werden weder das Büro-Image noch dessen Konfiguration oder Daten geladen. Port 18443 gehört ausschließlich zum Testprogramm.

Geprüft werden das Laden der Bibliothek, die schreibgeschützte Konfiguration, das temporäre Datenverzeichnis, die Containerrechte, die Namensauflösung und der TCP-Verbindungsaufbau. Der Java-Test schlägt fehl, sobald er Nutzdaten erhält. Der Test entfernt seine Container, Netze, den eigenen Image-Tag und temporäre Dateien. Basisimages und Docker-Baucache bleiben erhalten.

### Vorbereitung nach Herstellerfreigabe

1. Lizenz für Eigenbetrieb und internen Image-Bau, genaue Ausgabe, Prüfsummen, Java-Version und Zielarchitektur bestätigen. Ein unterstütztes Herstellerimage bevorzugen, falls verfügbar, und dafür Einstiegspunkt und Mounts separat prüfen. Sonst den [lokalen Bau](IMAGE.md) mit freigegebenem Java-Basisimage und eigenem Versions-Tag verwenden.
2. Separates Testverzeichnis außerhalb des Projekts anlegen. `EBO_VIBILIA_CONFIG` enthält dessen absoluten Pfad, `EBO_VIBILIA_IMAGE` den Namen des lokal gebauten Images mit Tag. Die Konfiguration muss für UID 10001 lesbar sein. In `start.args` steht die vom Hersteller bestätigte [Java-Argumentliste](https://docs.oracle.com/en/java/javase/21/docs/specs/man/java.html#java-command-line-argument-files). Diese Datei kann den gestarteten Code bestimmen. Nur vertrauenswürdige Administratoren dürfen sie ändern. Geheimnisse gehören in geschützte Dateien und bleiben aus der Argumentliste. Keine produktiven Zertifikate oder Akten verwenden.
3. Die Zusammenführung im Projektstamm zunächst nur prüfen. Die drei Dummywerte im Beispiel ermöglichen die Prüfung ohne Einlesen der Büro-`.env`. Hiermit keine Instanz starten.

```sh
export EBO_VIBILIA_IMAGE="${LOCAL_IMAGE:?Lokaler Tag fehlt}"
export EBO_VIBILIA_CONFIG="${TEST_CONFIG_DIR:?Absoluter Testpfad fehlt}"
SESSION_SECRET=test ENCRYPTION_KEY=test SETUP_TOKEN=test \
  docker compose --env-file /dev/null -p ebo-konfigtest \
    -f compose.yaml -f integrations/ebo-vibilia/compose.yaml \
    -f integrations/ebo-vibilia/compose.app.yaml config --quiet
```

4. Den Dienst in einer getrennten Testinstallation mit eigenem Projektnamen, eigener Datenbank, eigenen Schlüsseln und Testidentitäten erproben. Der Bürocontainer muss den neuen Quellstand enthalten. Darin aus `/app/server` mit `node scripts/check-ebo-vibilia.cjs "$TEST_PORT"` den vom Hersteller bestätigten Port prüfen. Solange ausschließlich das interne Netz aktiviert ist, kann der Dienst keine externen Justizsysteme erreichen. Falls der Dienst solche Verbindungen bereits beim Start benötigt, ist vor diesem Schritt eine eigene Testnetzfreigabe erforderlich.

## Offene Arbeiten vor der ersten echten Testnachricht

- **Herstellerunterlagen.** Preis, Nutzungsrechte, Betriebsvorgaben, API-Version, Authentisierung, TLS-Vertrauen, Datenformat und Verhalten bei Wiederholungen klären. Keine URL, Ports, API-Pfade, JSON-Felder oder Schlüssel aus Vermutungen implementieren.
- **Betrieb.** Die Testkonfiguration nutzt flüchtigen Speicher und deaktiviert Docker-Protokolle. Vor einem Postfachbetrieb dauerhaften verschlüsselten Speicher, Datensicherung, Wiederanlauf, bereinigte Betriebsprotokolle und gezielte ausgehende Netzfreigaben mit Testdaten prüfen. Eine Freigabe des REST-Ports am Host ist dafür nicht erforderlich.
- **Versand.** Im Server das richtige Postfach an den berechtigten Benutzer binden. SAFE-Adressierung und Zertifikate über den freigegebenen Dienst prüfen. Eine explizite Freigabe an Paket, Kennungen und Revision binden. Bei unklarem Ausgang nach einem Timeout zuerst den Status ermitteln. Kein automatischer Doppelversand. Transportannahme und bestätigten Zugang getrennt ausweisen.
- **Eingang.** Nachrichten, Prüfvermerke und signierte Nachweise vollständig und wiederholbar abrufen. Erst nach dauerhaft gespeicherten Originalen eine etwaige Abholung bestätigen. Anlagen nur mit passenden Fallrechten ablegen. eEB-Anforderungen gesondert darstellen und nur nach ausdrücklicher Freigabe beantworten.
- **Bestehendes LOGO-Postfach.** Der [Mustervertrag von LOGO, Seite 9](https://download.betreuung.de/vertragsunterlagen/eBO.connect_cloud_Mustermietvertrag.pdf#page=9) schränkt die Nutzung desselben Postfachs in anderer Software während der Laufzeit ein. Maßgeblich sind der eigene Vertrag und eine etwaige schriftliche Zustimmung. Mit separater Testidentität beginnen. Die bisherige Anwendung bleibt für echte Post, Fristen und Belege zuständig. Für einen Wechsel die Übernahme der SAFE-ID, Zertifikate, Historie und Zuständigkeit für den Abruf vorab klären.
