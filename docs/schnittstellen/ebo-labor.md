# eBO im Mailmodul – die zwölf Aufgaben aus Arbeitsschritt 1

Betreuungsbüro 0.8.x · 28.12.2026 · [Bedienung](ebo.md) · [A1 bis A25](ebo-nachweise.md) · [Registrierung](ebo-registrierung.md)

**Der lokale Testbetrieb ist abgeschlossen.** Für echte Justizpost bleibt die bestehende Postfachsoftware zuständig. In der Online-Anwendung unter **E-Mail → eBO-Postfach → Betrieb** sind die eingerichteten Dienste erkennbar. Ohne die ausdrückliche Laborkonfiguration gibt es keinen OSCI-Testtransport. Alle Testdaten sind künstlich. Keine Nachricht hat eine externe Gegenstelle erreicht.

## Ergebnisse und offene Arbeiten

| Aufgabe | Umsetzung | Prüfung | Vor Echtbetrieb |
|---|---|---|---|
| [1 · Java-OSCI direkt anbinden](../../integrations/ebo-osci/LAB.md) | Der Büroserver übergibt das vorbereitete ZIP an den Java-Dienst. Er prüft Nachrichtenkennung, Zeitfolge, Rollen, Dateigrößen, Prüfsummen und Antwortauthentisierung. | Beide signierten Testlaufzettel stehen im Archiv. Fehlende oder veränderte Belege führen zu keiner Erfolgsmeldung. | Externer Intermediär, autorisierter VHN2 und vertrauenswürdige Gegenstellen. |
| [2 · Eigener OSCI-Container](../../integrations/ebo-lab/README.md) | Ein separater Java-21-Container läuft im privaten Netz. Er verwendet kurzlebige Testidentitäten und ein eigenes Dienstgeheimnis. | Start, Bereitschaftsprüfung und Verarbeitung mit schreibgeschütztem Dateisystem bestanden. Keine Ports am Host veröffentlicht. | Schlüsselbetrieb, abgesicherte Verbindungen und Überwachung auf dem Zielserver. |
| [3 · Post automatisch abrufen](ebo-safe.md) | Unter Betrieb lässt sich ein Intervall von 15 bis 1.440 Minuten einstellen. In der Testinstanz übernimmt der Server eigene geprüfte Ausgangskopien. | Automatischer Eingang, erneuter manueller Abruf innerhalb der Sperrzeit, Neustart und Schutz vor Doppelimport geprüft. | Echte eingehende Nachrichten abrufen, entschlüsseln, dauerhaft sichern und erst dann quittieren. |
| [4 · Zertifikate und Ablaufwarnungen](../../server/src/modules/ebo/control.js) | Öffentliche X.509-Zertifikate lassen sich als PEM oder DER erfassen, prüfen, exportieren und entfernen. Die Oberfläche warnt 30 und 7 Tage vor Ablauf. | Noch ungültige, abgelaufene, doppelte und fehlerhafte Zertifikate geprüft. Ein privater Schlüssel wird als Eingabe abgelehnt. | Geschützte private Schlüssel, Freigaben, Erneuerung, Sperrung und Wiederanlauf. |
| [5 · Qualifizierte Signaturprüfung vorbereiten](../../integrations/ebo-signatures/README.md) | EU DSS prüft lokal eingebettete PDF-Signaturen und abgesetzte Signaturen. Der Bericht hält die Integrität der signierten Daten und das gesonderte Prüfergebnis fest. | 12 Java-Tests mit signierten und veränderten Dateien. Eine intakte Signatur kann sich auf eine ältere PDF-Fassung beziehen. Die Qualifikation bleibt offen. | Vertrauenslisten, Zertifikatsketten, historische Sperr- und Zeitinformationen sowie Referenzfälle für die qES. |
| [6 · Eingänge automatisch einer Akte zuordnen](ebo-cases.md) | Der Import gleicht strukturierte Aktenzeichen und Gerichtsangaben mit aktiven, zugänglichen Betreuungsakten ab. Es muss genau einen zulässigen Treffer geben. | Eindeutige Zuordnung, widersprüchliche Angaben, Mehrfachtreffer, fehlende Rechte und erneute Prüfung durchgespielt. | Trefferquote mit autorisierten Fremdnachrichten prüfen und die manuelle Klärung im Büro festlegen. |
| [7 · Elektronisches Empfangsbekenntnis](ebo-eeb.md) | Eine berechtigte Person entscheidet ausdrücklich über Empfangsdatum oder Störung. Das Postfach erstellt die XJustiz-Antwort 2200007 und bindet sie an den Eingang. | Beide Varianten im Browser und im OSCI-Container geprüft. Schemata 3.6.2 und 4.0.0, amtliche Beispiele und die eEB-Regel SCH-EEB-0001 einbezogen. | Transport mit echter Gegenstelle, Rückbezug, Vertretungsrechte und Nachweise im Justiztest abgleichen. |
| [8 · Fristen und Wiedervorlagen](ebo-cases.md) | Aus zugeordneten Eingängen entstehen nach Bestätigung Fristen mit Kalender, Vorwarnung und Aktenvermerk oder Wiedervorlagen in den Aufgaben. Das Datum trägt die bearbeitende Person ein. | Abbruch, Dublettenschutz, Berechtigungen, Nachprüfung und mobile Ansicht getestet. Eigene OSCI-Testkopien erzeugen keine Frist. | Zuständigkeiten, Vertretung, Fristenkontrolle und Eskalation im Büro erproben. |
| [9 · Status und Wiederholungen](../../server/tests/ebo-lab.test.cjs) | Bei vorübergehendem Ausfall folgen bis zu drei Wiederholungen nach 1, 5 und 15 Minuten ab Fehlermeldung. Bei unklarem Ausgang stoppt die Automatik. | 35 Tests zur Warteschlange, darunter späte Antworten, Berechtigungsentzug, beschädigte Aufträge und Neustart. Andere Nachrichten bleiben bearbeitbar. | Statusabgleich und Wiederanlauf mit einer echten Gegenstelle vor jeder möglichen Doppelzustellung prüfen. |
| [10 · Archiv und Wiederherstellung](ebo-recovery.md) | Der ZIP-Export enthält Dateien, Prüfsummen und verfügbare technische Belege. Für die Systemwiederherstellung werden Serverbestand, Laufzeitdaten und zugehörige Geheimnisse benötigt. | Rücksicherung unter neuem Docker-Projektnamen. Acht Dateien stimmten per SHA-256 überein. Anmeldung, Belege und Zeitplan blieben erhalten. Die separate Datenbankprobe umfasste 15 Negativfälle. | Aufbewahrungs- und Löschregeln, Schlüsselverwahrung sowie eine Wiederanlaufprobe auf dem Zielsystem. |
| [11 · Serverbetrieb mit Docker simulieren](../../integrations/ebo-lab/README.md) | Büroserver, OSCI und DSS liefen zusammen im isolierten Docker Desktop des MacBooks. Das Projekt nutzte neue Volumes und synthetische Daten. | Alle drei Dienste waren nach Wiederherstellung betriebsbereit. Die Anwendung öffnete die wiederhergestellte Nachricht ohne doppelten Eingang. | Auf dem vorgesehenen Büroserver Netz, Speicher, TLS, Last, Ausfälle, Benachrichtigungen und Sicherung prüfen. |
| [12 · Speicher bei paralleler Last begrenzen](ebo-parallel.md) | Der Server überträgt ZIP-Dateien als Datenstrom und begrenzt die gleichzeitig verarbeiteten Binärdaten. Bei Überlast meldet er kontrolliert, dass ein neuer Versuch nötig ist. | 24 Importe mit jeweils einer Wiederholung bei sechs parallelen Clients. Separater Grenztest mit 1.000 Dateien und 200.000.000 Bytes bestanden. Ein Byte oder eine Datei darüber wurde abgewiesen. | Parallelbetrieb mit großen Fremdnachrichten auf der Zielhardware messen. Das interne Datenbudget ist keine Obergrenze für den gesamten Arbeitsspeicher. |

## Reihenfolge für den Echtbetrieb

1. **Hersteller und Registrierung klären** – Rechtsform des Betreuungsbüros Zepp ergänzen und mit dem Projektbüro die Herstellerverantwortung sowie die Anforderung an den Nutzersupport klären. Der Entwurf sieht keinen eigenen Nutzersupport vor. Voranfrage und Antrag sind unversandt.
2. **Testzugang und Identität beschaffen** – Testpostfächer, SAFE-Zugang, Intermediär und VHN2 abstimmen. Für das bestehende LOGO-Postfach zuerst Inhaberschaft, SAFE-ID, mögliche Übernahme, Zugriff und Altbestand klären.
3. **Echte Sende- und Empfangsstrecke bauen** – Verzeichnisabfrage, sichere Anmeldung, private Schlüssel und autorisierten Herkunftsnachweis einbinden. Nachrichten extern übermitteln, echte Eingänge sichern, quittieren und Status sowie Laufzettel unabhängig verifizieren. Bei Bedarf die registrierte Anbieterkomponente als Alternative prüfen.
4. **Vertrauen und Nachweise prüfen** – qES-Bewertung mit belastbaren Vertrauensdaten, vollständige Format- und Sicherheitsprüfungen, amtlichen Prüfvermerk und Gegenproben mit Fremdprodukten abschließen. Für A1–A25 die aktuellen Nachweise mit der Justiz abstimmen und die Produktregistrierung abschließen.
5. **Betrieb und Umstellung freigeben** – Die freigegebene Version auf dem vorgesehenen Server testen. Berechtigungen, Ersatzverfahren, Fristenkontrolle, Überwachung und Rücksicherung verantwortlichen Personen zuordnen. LOGO bis zum abgestimmten Wechsel weiter kontrollieren. Offene Vorgänge einzeln abgleichen und Doppelabrufe vermeiden.

Die Justiz beschreibt die [Registrierung von Drittprodukten](https://egvp.justiz.de/Drittprodukte/index.php) und die [Einrichtung eines eBO](https://egvp.justiz.de/buerger_organisationen/index.php) getrennt. Weder ein Testergebnis noch eine fachliche Registrierung allein schafft eine betriebsbereite Postfachidentität. Die [EU-DSS-Dokumentation](https://ec.europa.eu/digital-building-blocks/DSS/webapp-demo/doc/dss-documentation.html) erläutert die Vertrauensprüfung.

## Umfang und Wiederholung der Tests

336 Node-Tests bestanden, davon 147 im eBO-Modul. Dazu kamen 35 Java-Tests im OSCI-Modul und 12 im DSS-Modul. Es gab in diesen Läufen keine übersprungenen Tests. Chromium und WebKit prüften den Ablauf mit synthetischen Konten, die Fallbearbeitung und die beiden lokalen Java-Dienste. Beide Browser liefen auf dem MacBook. Kleine Ansichten wurden durch die Fenstergröße simuliert.

Vor dem Node-Test die in [XJustiz](ebo-xjustiz.md) und [eEB](ebo-eeb.md) beschriebenen lokalen Quellen für `EBO_XSD_362`, `EBO_XSD_400`, `EBO_EEB_FIXTURES` und `EBO_EEB_SCH` bereitstellen. Ohne die Dateien werden die betreffenden Prüfungen nicht registriert. Die Testzahl kann sich mit den übrigen Modulen ändern. Die folgenden Befehle setzen installierte Entwicklungsabhängigkeiten und Playwright-Browser voraus.

```sh
node server/scripts/build-ebo.cjs --check
node server/scripts/build-document-picker.cjs --check
node --test --test-concurrency=1 server/tests/{ebo-*,*mail*,backup-data-portable,backup-table-registry,backup-restore-atomic,backup-preflight,verify-portable-recovery-revision,case-portrait,*calendar*,*frist*}.test.* integrations/ebo-vibilia/*.test.cjs
node server/scripts/qa-ebo-recovery.cjs
node server/scripts/qa-ebo-parallel.cjs
node server/scripts/qa-ebo-limits.cjs
for engine in chromium webkit; do
  QA_ENGINE="$engine" node server/scripts/qa-ebo.cjs
  QA_ENGINE="$engine" node server/scripts/qa-ebo-cases.cjs .
done
(cd integrations/ebo-osci && mvn -B -ntp test)
(cd integrations/ebo-signatures && mvn -B -ntp test)
```

Die [Docker-Anleitung](../../integrations/ebo-lab/README.md) enthält den vollständigen Lauf mit separatem Büroserver und Rücksicherung. Für den zusätzlichen Browserlauf in einer eigenen temporären Büroinstanz die gebauten Java-Dienste mit den Testdateien aus `init.cjs` lokal an 127.0.0.1 auf Port 8091 und 8092 starten. Der OSCI-Dienst benötigt den [besonderen Labor-Build](../../integrations/ebo-osci/LAB.md). DSS wird mit `java -cp 'target/classes:target/lib/*' de.betreuungsbuero.ebo.SignatureService` im DSS-Projekt gestartet, nachdem `mvn compile dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=target/lib` die Bibliotheken bereitgelegt hat.

```sh
export EBO_LAB=isolated-test EBO_LAB_HOST=127.0.0.1 EBO_DSS_HOST=127.0.0.1
export EBO_LAB_TOKEN_FILE="$EBO_LAB_DIR/osci.token" EBO_DSS_TOKEN_FILE="$EBO_LAB_DIR/dss.token"
export EBO_LAB_DIRECTORY="$EBO_LAB_DIR/directory.json"
# Beide Java-Dienste mit diesen Testgeheimnissen lokal starten.
QA_ENGINE=chromium QA_EBO_LAB=1 node server/scripts/qa-ebo.cjs
QA_ENGINE=webkit QA_EBO_LAB=1 node server/scripts/qa-ebo.cjs
```

Den zusätzlichen Lauf in einer eigenen Shell mit temporären Pfaden durchführen und die beiden Dienste anschließend beenden. Im normalen Büroserver sind diese Umgebungsvariablen nicht erforderlich.
