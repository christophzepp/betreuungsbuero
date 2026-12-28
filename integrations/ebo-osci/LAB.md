# OSCI im isolierten eBO-Labor

Der LAB-Dienst verarbeitet ausschließlich synthetische Testpakete. Er kann keinen Auftrag an ein Postfach oder einen Intermediär senden. Einziger Transportadapter ist der lokale Arbeitsspeicher mit der URN des Testvermittlers. Die reguläre Bibliothek enthält den LAB-Dienst nicht. Der besondere Build übernimmt die für den Laborbetrieb ausgewählten Klassen aus den Testquellen. Die Laufzeit benötigt Java 21 und fünf Bibliotheken. Maven, JUnit, private Schlüssel und Zugangsdaten gehören nicht ins Image.

## Build und Betrieb

Im Modulverzeichnis kann der mehrstufige Build mit Zugang zum öffentlichen Maven-Artefaktverzeichnis laufen.

    docker build -t ebo-lab-osci:local .

Mit vorhandenem Maven-Cache, JDK 21, Maven 3.9.11 und lokalem Basisimage `eclipse-temurin:21-jre-jammy` ist der alternative Build vollständig offline möglich.

    sh build-lab.sh -o
    docker build --network=none --pull=false -f Dockerfile.offline -t ebo-lab-osci:local .

Das Skript räumt das lokale Maven-Zielverzeichnis auf. Laufzeitdateien entstehen in `target/lab/classes` und `target/lab/lib`. Der Dienst lässt sich auch direkt auf dem Entwicklungsrechner starten.

    export EBO_LAB_TOKEN_FILE=/absoluter/Pfad/zum/Testtoken
    java -Xms32m -Xmx2560m -XX:+ExitOnOutOfMemoryError -cp 'target/lab/classes:target/lab/lib/*' de.betreuungsbuero.ebo.LabServer

- `EBO_LAB_BIND` ist standardmäßig `127.0.0.1`. Die einzige weitere Bindung `0.0.0.0` ist für das interne Containernetz vorgesehen. `EBO_LAB_PORT` ist standardmäßig 8091. Zulässig sind Ports 1024 bis 65535.
- `EBO_LAB_TOKEN_FILE` ist zwingend ein absoluter Pfad zu einer regulären Datei ohne symbolischen Verweis. Sie enthält ein eigenes zufälliges Testtoken mit 32 bis 256 ASCII-Zeichen aus der Bearer-Zeichenmenge und höchstens zwei abschließenden Gleichheitszeichen. Ein abschließender Zeilenumbruch ist erlaubt. Kein Token als Kommandozeilenargument, im Build oder im Protokoll. Die Datei wird beim Start gelesen. Nach einem Wechsel beide Dienste neu starten.
- Nur im abgeschotteten LAB-Netz mit dem Büroserver einsetzen. Keine Host-Portfreigabe und kein Internetzugang. Das interne HTTP ist unverschlüsselt. Der gemeinsame Bearer-Token ersetzt keine Transportverschlüsselung. Der Dienst kann echte Dokumente nicht zuverlässig von Testdaten unterscheiden.
- Das Image läuft als UID/GID 10001. Der Token muss für diese Identität lesbar sein. Schreibgeschütztes Root-Dateisystem und ein flüchtiges beschreibbares `/tmp` für JVM und Bibliothek vorsehen. Der eingebaute Healthcheck fragt nur die Loopback-Adresse ohne Proxy oder Weiterleitungen ab.
- Die sechs selbstsignierten RSA-Testzertifikate entstehen beim Start im Arbeitsspeicher. Vor Ablauf nach einem Tag wird bei der nächsten Anfrage der gesamte Satz erneuert. Für den VHN-Testsignierer gilt die Autorisierung ausschließlich in diesem lokalen Testprozess. Das synthetische VHN-XML verneint einen sicheren Übermittlungsweg. Es erfolgt kein Kontakt zu SAFE oder zur Justiz.

## HTTP-Vertrag

`GET /health` antwortet bei Bereitschaft ohne Authentisierung mit HTTP 200 und den drei JSON-Feldern ok und demo auf true sowie sent auf false.

`POST /roundtrip` erfordert Authorization mit Bearer und dem Testtoken, `Content-Type application/zip` sowie eine feste `Content-Length`. Der unveränderte ZIP-Bytestrom des Büroservers muss dem unkomprimierten UTF-8-Profil von `bundle.js` entsprechen. Der Leser prüft lokale und zentrale Einträge, Reihenfolge, Versatz, CRC-32, Größen, Namen, Endmarke, XJustiz-Zuordnungen und eine kanonische Nachrichten-UUID. Er akzeptiert ausschließlich STORED ohne Zusatzfelder, Kommentare und eingebettete Pfade. Bis zu 201.000.000 ZIP-Bytes und maximal 1.000 Nutzdateien mit zusammen 200.000.000 Bytes einschließlich der XML sind möglich. Eine vollständige XSD- und Schematron-Prüfung ist nicht Teil dieser Schnittstelle.

Der Büroserver schickt zusätzlich eine einmalige Zufallskennung im Header `X-Ebo-Nonce`. Bei erfolgreicher Antwort prüft er `X-Ebo-Mac` (HMAC-SHA-256 über die Kennung, einen Zeilenumbruch und die unveränderten Antwortbytes mit dem vollständigen Bearer-Wert als Schlüssel). Fehlt dieser Beleg oder weicht er ab, bleibt der Ausgang unklar. Eine automatische Wiederholung ist gesperrt. Die Absicherung innerhalb des Labors ersetzt keine unabhängige Prüfung der Identität des Intermediärs.

Ein erfolgreicher Lauf liefert HTTP 200 mit den [Feldern des Demo-Protokolls](README.md#separates-demo-protokoll-für-a22-bis-a24) und zusätzlich einem Objekt `evidence`. Die drei Binärwerte sind Base64-kodiert. `storeSha256` und `pickupSha256` enthalten die zugehörigen SHA-256-Prüfsummen in hexadezimaler Form.

| Feld | Inhalt |
| --- | --- |
| store | Geprüfte signierte MIME-Antwort auf den lokalen Zustellungsauftrag mit Creation ohne Reception |
| pickup | Geprüfte signierte MIME-Antwort der simulierten Laufzettelabfrage mit derselben OSCI-ID und Creation sowie Reception |
| manager | Öffentliches DER-Testzertifikat des lokalen Vermittlers. Sein SHA-256-Wert entspricht `roles.manager` |

Der Dienst vergleicht alle zurückgelesenen Dateien bytegenau. Der Empfang wird nur innerhalb des Tests simuliert. Die Belege enthalten technische Zertifikats- und Dialogdaten. Das mitgelieferte Zertifikat ist keine unabhängige Vertrauensquelle. Die Antwort ist kein Zustellnachweis, keine qES-Prüfung und kein elektronisches Empfangsbekenntnis. Der Dienst führt keine dauerhafte Warteschlange. Eine erneute Anfrage erzeugt eine neue OSCI-Test-ID.

Die interne Fehlerantwort enthält `demo=true`, `sent=false` und einen festen Fehlercode ohne Dokumente oder Zugangsdaten. HTTP 400, 401, 404, 405, 411, 413, 415 und 422 kennzeichnen Anfragefehler. HTTP 500 meldet eine gescheiterte interne Prüfung. Ein zweiter paralleler Auftrag erhält HTTP 503 mit `Retry-After` von zwei Sekunden. Die Statusabfrage bleibt verfügbar. Der HTTP-Server kann ungültige HTTP-Anfragen bereits vor dem Handler abweisen.

## Lokale Ergebnisse vom 28.12.2026

Sieben JUnit-Tests prüfen die HTTP-Schnittstelle einschließlich nachträglicher Signaturprüfung beider Antworten, fehlerhafter Eingaben, abweichender ZIP-Verzeichnisse, Authentisierung, paralleler Aufträge, Größenangaben und beider eEB-Varianten. Der isolierte Lauf ohne JUnit im Klassenpfad verarbeitete den unveränderten Testexport des Mailmoduls zweimal mit 512 MiB maximalem Heap. Auch die vom XJustiz-Generator erzeugte Basisnachricht und beide eEB-Varianten durchliefen den HTTP-Dienst.

Ein separater lokaler Lauf mit 2 GiB maximalem Java-Heap verarbeitete 999 synthetische PDFs und die XJustiz-Datei mit zusammen 200.000.000 Bytes im 200.105.814 Bytes großen ZIP in rund 27 Sekunden. Alle Dateigrößen und Prüfsummen wurden unabhängig abgeglichen. Die lokale `ReceiptCli` prüfte beide zurückgelieferten MIME-Antworten in getrennten JVMs erneut. Anschließend verarbeitete derselbe Dienst ein weiteres kleines Testpaket. Diese Einzelergebnisse belegen weder ein generelles Speicherlimit des Prozesses noch die Leistung unter Dauerlast.
