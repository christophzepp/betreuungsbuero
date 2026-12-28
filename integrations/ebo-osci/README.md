# OSCI 1.2 für eBO-Inhaltsdaten

Das Maven-Modul kapselt XJustiz-Daten und PDF- oder TIFF-Anlagen im verschlüsselten OSCI-Inhaltscontainer `project_coco`. Es nutzt die [von der KoSIT verlinkte OSCI-Bibliothek](https://www.xoev.de/osci-xta/standard-osci-transport-1-2/osci-hilfsmittel/osci-transport-1-2-bibliothek-23210) von Governikus, Version `de.osci:osci-bibliothek:2.7.0`. Das reguläre Bibliotheks-JAR enthält keinen Dienst. Für synthetische Tests des Büroservers gibt es zusätzlich einen getrennt zu startenden [LAB-Dienst](LAB.md) mit interner HTTP-Schnittstelle. Er verwendet ausschließlich Testidentitäten und hat keine externe Gegenstelle.

## Java-Schnittstelle

`de.betreuungsbuero.ebo.OsciProject` in `src/main` stellt zwei statische Methoden bereit.

- `encrypt(Map<String, byte[]> documents, X509Certificate recipient)` prüft die Dateiliste und die zeitliche Gültigkeit des Zertifikats. Die Bibliothek verschlüsselt jede Anlage sowie den Container mit AES-256-GCM und verpackt den Containerschlüssel mit RSA-OAEP für den Empfänger. Das Ergebnis ist ein `EncryptedDataOSCI` zum Einfügen in eine OSCI-Nachricht.
- `decrypt(EncryptedDataOSCI encrypted, Decrypter recipient)` erwartet den von der OSCI-Bibliothek **aus einer Nachricht erneut eingelesenen** Container mitsamt den referenzierten MIME-Anlagen. Der Aufrufer übergibt die Entschlüsselungskomponente aus der OSCI-Schnittstelle `de.osci.osci12.extinterfaces.crypto`. Die Methode prüft Verschlüsselungsprofil, Containerkennung und Dateiliste und gibt die entschlüsselten Dateien als `Map<String, byte[]>` zurück.

Das lokale Profil umfasst genau eine `xjustiz_nachricht.xml`. Typ `0005005` enthält mindestens eine PDF- oder TIFF-Anlage. Typ `0005006` enthält ausschließlich die Basisnachricht. Das rücklaufende eEB `2200007` erfordert hier zwei unterschiedliche Nachrichten-UUIDs, die Referenz beim Empfänger und genau eine Antwort mit Datum oder Störungscode 1, 2 oder 3. Beide Typen kommen ohne zusätzliche Dateien aus. Für PDF, TIF und TIFF können abgesetzte Signaturdateien mit der Endung `.p7s` oder `.pkcs7` beigefügt werden. Die Bezugsdatei muss im selben Dokument stehen und in der Schreibweise einschließlich der Endung übereinstimmen. Das Modul prüft die XJustiz-Zuordnung der Bestandteile `001` und `003`. Die Signatur des Dokuments selbst wird damit nicht geprüft. Die Dateinamen müssen mit den XML-Referenzen übereinstimmen. Es gelten Projektgrenzen von 1.000 Dateien und insgesamt 200.000.000 Bytes einschließlich der XML-Datei, davon höchstens 8 MiB XML. Namen werden nach Unicode NFC normalisiert. Der Baustein prüft weder die Dokumentinhalte noch alle Regeln von XSD und Schematron.

Die spätere Anwendung muss vor dem Aufruf Empfänger, SAFE-Zuordnung, Zertifikatskette und Sperrstatus prüfen. Beim Eingang muss sie die Transportnachricht und ihre Nachweise validieren und das passende Inhaltsobjekt auswählen. Die Methode zur Entschlüsselung ist auf das oben beschriebene lokale Profil begrenzt. Sie deckt weitere zulässige Nachrichtentypen und Anlagen im Rechtsverkehr noch nicht ab.

## Zweiter Inhaltscontainer für VHN 2

`VhnContainer.create(project, xml, signature)` verpackt die extern bereitgestellten Originalbytes von `vhn.xml` und `vhn.xml.p7s` in einen separaten `ContentContainer` mit der Kennung `vhn_coco`. Beide Anlagen bleiben im inneren Auftrag unverschlüsselt. Damit sind insbesondere die Absenderinformationen im geöffneten Auftrag sichtbar. Die Verschlüsselung des äußeren Transportauftrags bleibt bestehen. Für beide VHN-Dateien gilt hier ein lokales Limit von jeweils 1 MiB.

Beim Erstellen muss `project` dieselben unveränderten Dateien enthalten, die an `OsciProject.encrypt` gehen. Beim Lesen erhält `VhnContainer.read(container, project)` das Ergebnis von `OsciProject.decrypt`. Die Methode gibt die beiden Originaldateien als `UnverifiedVhn` zurück. Das Modul stellt selbst keinen VHN aus.

Grundlage ist die [VHN-2-Spezifikation der Justiz](https://egvp.justiz.de/Drittprodukte/index.php), Version 2.5 vom 10.12.2026, Abschnitte C, D, F und G. Das Schema `src/main/resources/de/betreuungsbuero/ebo/vhn.xsd` stammt unverändert aus dem zugehörigen Archiv `VHN_2_V2_5_Spezifikation`. Das lokale Profil akzeptiert die XML-Version `VHN Version="2.0"` der amtlichen Beispieldatei. Beim Erstellen und Lesen wird die XML-Datei ohne externe Schema- oder DTD-Zugriffe geprüft. Für jede Datei aus `project_coco`, einschließlich `xjustiz_nachricht.xml`, muss ein passender Base64-Prüfwert vorhanden sein. Das Schema erlaubt SHA-256, SHA-384 und SHA-512. Alle Einträge müssen denselben Algorithmus verwenden. Da der VHN keine Dateinamen nennt, zählt der Vergleich identische Inhalte mehrfach und ist unabhängig von der Reihenfolge. Abweichungen führen zum Abbruch.

**Der Abgleich allein belegt keine Herkunft.** Die Methoden von `VhnContainer` prüfen das Dateipaar und den Dokumentbezug. Für die zusätzliche kryptografische Prüfung verwendet `VhnSignature.verify` Bouncy Castle CMS 1.87. Das lokale Prüfprofil erwartet genau einen Signierer, abgesetzte CMS-Daten, SHA-256 mit RSA sowie ein unabhängig übergebenes, aktuell gültiges Signaturzertifikat. Ein in der Nachricht mitgeliefertes Zertifikat reicht nicht als Vertrauensgrundlage. Weitere Signaturprofile, die Vertrauensliste der Justiz, Sperrstatus, SAFE-Identität, Rollen, Übermittlungsweg und Herstellerregistrierung sind offen.

## Eingangsprüfung und Laufzettel

- `OsciDelivery.open(order, pins, reader)` liest einen inneren, signierten OSCI-Zustellungsauftrag. Die Anwendung gibt die Zertifikate für Transportabsender, Adressat, optionalen Autor und CMS-Signierer unabhängig vor. Der Leser benötigt sein eigenes Entschlüsselungsmodul. Das lokale Profil verlangt einen verschlüsselten Projektcontainer mit genau einem Leser, einen unverschlüsselten VHN-Container und ausschließlich Dateianlagen. Eine erwartete technische Autorensignatur wird im Projektcontainer zusätzlich geprüft.
- `OsciReceipt.verify(response, manager, expectedMessageId)` erwartet den inneren MIME-Umschlag einer signierten Zustellungsantwort oder Laufzettelabholantwort, das unabhängig festgelegte X.509-Signaturzertifikat des Intermediärs und die erwartete OSCI-ID. Die Methode prüft Struktur, Signaturabdeckung, Bibliothekssignatur, Zertifikatszuordnung und Rückmeldung. Nur genau ein Laufzettel, einfache Zeitstempel und ein einzelner Erfolgscode `0800` oder `0801` werden akzeptiert. Die OSCI-Bibliothek gibt Zeitstempel sekundengenau zurück. Eine fehlende `Reception` bedeutet, dass die Abholung hier nicht bestätigt ist.
- `OsciInspection.check` verbindet beide Prüfungen über die OSCI-ID. Die Ausgabe enthält Zeitangaben, technische Zertifikatszuordnungen, Dateinamen und Größen sowie, soweit im unterstützten XML vorhanden, die getrennte XJustiz-ID und Aktenzeichen. Das sind Teilangaben für A24. Ein vollständiger Prüfvermerk einschließlich qualifizierter Signaturen und Onlineprüfungen fehlt.

Dieser Archivprüfer bewertet Zertifikate zum Aufrufzeitpunkt. Er führt keine historische Vertrauensprüfung, keine Sperrlistenabfrage und keine Live-Prüfung einer Dialogsequenz durch. Die Archivprüfung belegt auch keine Fristwahrung und löst kein elektronisches Empfangsbekenntnis aus.

### Abgesetzte Dokumentensignaturen als Teil von A24

`DocumentSignatures.verify(documents, pinsBySignatureName)` prüft die Dateiliste und die XJustiz-Bezüge des vollständigen Pakets. Anschließend prüft Bouncy Castle jede abgesetzte Signatur gegen die unveränderten Bytes ihrer PDF-, TIF- oder TIFF-Bezugsdatei. Pro Signaturdatei muss die Anwendung ein unabhängig bestimmtes X.509-Zertifikat vorgeben. Die Schlüssel der Zuordnung sind die vollständigen NFC-Dateinamen wie `01_Plan.pdf.p7s`. Fehlende oder zusätzliche Vorgaben, abweichende Dokumente und ungültige Signaturen brechen die gesamte Prüfung ab. Eine leere Ergebnisliste bedeutet, dass es keine abgesetzten Signaturen im Paket gibt.

Der Dokumentensignierer ist eine eigenständige Rolle. Der Prüfer übernimmt weder den VHN-Testsignierer noch OSCI-Zertifikate oder eingebettete Zertifikate automatisch. Für jede technisch bestätigte Signatur liefert `Verified` die Bezugsdatei, die Signaturdatei, SHA-256 der Dokumentbytes und das geprüfte Zertifikat. `OsciInspection.checkWithDocumentSignatures(order, pins, reader, response, manager, documentSigners)` ergänzt den Laufzettelbefund um diese Ergebnisse aus demselben entschlüsselten Auftrag. Das bisherige `check` führt diese Zusatzprüfung nicht aus.

Das lokale Profil erwartet je Datei höchstens 1 MiB binäres CMS SignedData, abgesetzten Inhalt vom Typ `data`, genau einen primären Signierer, SHA-256 und RSA. Es prüft die aktuelle zeitliche Gültigkeit sowie eine gegebenenfalls eingeschränkte Schlüsselnutzung des vorgegebenen Zertifikats. **Eine qualifizierte elektronische Signatur (qES) wird damit nicht festgestellt.** Vertrauensketten, Vertrauenslisten, Sperrstatus, qualifizierte Zeitstempel, Gegensignaturen, historische Gültigkeit sowie eingebettete PDF-Signaturen sind nicht Gegenstand dieser Prüfung. Das Ergebnis gilt ausschließlich für die konkret geprüften Dokumentbytes.

### Lokale Kommandozeile

Im Modulverzeichnis die Laufzeitabhängigkeiten auflösen. Beim ersten Aufruf benötigt Maven Zugriff auf das konfigurierte Artefaktverzeichnis. Nach dem Aufbau des Caches kann Maven offline mit `-o` arbeiten.

```sh
mvn package org.apache.maven.plugins:maven-dependency-plugin:3.9.0:build-classpath \
  -DincludeScope=runtime -Dmdep.outputFile=target/classpath.txt
java -cp "target/classes:$(cat target/classpath.txt)" de.betreuungsbuero.ebo.ReceiptCli \
  antwort.mime manager.cer OSCI-MESSAGE-ID
```

Der lokale Prüfer liest maximal 2 MiB MIME-Daten und genau ein Zertifikat im PEM- oder DER-Format bis 64 KiB. Er erwartet die bereits entpackte innere OSCI-Antwort einschließlich MIME-Kopf. Die OSCI-ID stammt aus dem eigenen Versandvorgang. Fehler liefern Exitcode 1 ohne Ergebnis auf der Standardausgabe. Bei Erfolg liefert Exitcode 0 ein JSON-Objekt mit `messageId`, `creation` und `reception` in UTC. Ohne bestätigte Abholung ist `reception` gleich `null`.

## Bauen und offline prüfen

JDK 21 mit `keytool` und Maven 3.9 werden benötigt. Im Modulverzeichnis lädt der erste Lauf die Abhängigkeiten über Maven und baut die Bibliothek. Der Test selbst richtet keine Netzwerkverbindung ein.

```sh
mvn package
```

Danach laufen der mitgelieferte Musterfall und alternativ ein entpacktes Testpaket aus der Anwendung mit dem lokalen Maven-Cache offline.

```sh
mvn -o test
mvn -o -Debo.probe.dir="/absoluter/Pfad/zum/entpackten/Testpaket" test
```

Nur synthetische Daten verwenden. Das Verzeichnis muss die XML-Datei und die dazugehörigen Anlagen direkt enthalten. Der Test liest keine Unterordner, folgt keinen Dateiverweisen und öffnet keine Pfade aus dem XML.

## Separates Demo-Protokoll für A22 bis A24

Das Mailmodul erzeugt aus synthetischen Testdaten eine ZIP-Datei. Eine entpackte Kopie dient als Eingabe. Das Ziel muss ein neuer absoluter Dateipfad in einem vorhandenen Verzeichnis sein. Der Test überschreibt keine vorhandenen Protokolle. Der reguläre Testlauf erzeugt kein JSON.

```sh
mvn -o test '-Dtest=OsciProbeTest#demoReport' -Debo.demo=true \
  -Debo.probe.dir="/absoluter/Pfad/zur/entpackten/Kopie" \
  -Debo.report="/absoluter/Pfad/zum/neuen/probe.json" -DargLine=-Xmx384m
```

Der Zusatztest übergibt den Auftrag an die lokale OSCI-Teststrecke. Die OSCI-Bibliothek signiert, verschlüsselt, entschlüsselt und prüft die synthetischen Nachrichten. Der Test prüft zunächst die signierte Managerantwort ohne Abholung. Nach dem bytegenauen Vergleich aller empfangenen Dateien erzeugt der Test-Intermediär die signierte Laufzettelabholantwort. Die Eingangsdaten werden gegen die erste Antwort abgeglichen. Der Test wertet beide Antworten und die gelesenen Dateien aus.

| JSON-Feld | Bedeutung |
| --- | --- |
| `demo`, `sent` | Im Test immer `true` und `false` |
| `messageId` | Eigene Test-ID mit Präfix `OSCI-DEMO-` aus der geprüften Managerantwort |
| `xjustizId` | UUID der entschlüsselten XJustiz-Datei |
| `creation`, `reception` | UTC-Zeitpunkte aus dem geprüften Laufzettel. Bei sekundengenauer Auflösung können sie identisch sein |
| `files` | Je Datei einschließlich XJustiz die Länge in Bytes und SHA-256 als Hexwert. Beim Vergleich mit dem ZIP gleiche Werte mehrfach zählen |
| `roles` | SHA-256 der sechs getrennten DER-Testzertifikate für `originator`, `author`, `addressee`, `reader`, `manager` und `vhnSigner` |

Das JSON enthält keine Dateinamen, Aktenzeichen oder Inhalte. Es ist ein unbeglaubigtes Testprotokoll und darf keinen Versandstatus ändern. Die IDs und Fingerabdrücke sind ausschließlich für synthetische Eingaben bestimmt.

## Testablauf und Befund

1. Für die JUnit-Probe erstellt das JDK für Absender, Vermittler, Empfänger, Autor, Leser und den VHN-Testsignierer sechs getrennte selbstsignierte Einmalzertifikate. Der VHN-Testsignierer ist durch sein vorgegebenes Zertifikat ausschließlich für den jeweiligen lokalen Testlauf autorisiert. Eine Autorisierung durch die Justiz liegt nicht vor. Die zufälligen Test-PINs gelangen über die jeweilige Prozessumgebung an `keytool`. Die temporären PKCS#12-Dateien werden nach dem Laden entfernt.
2. Der erste Test serialisiert einen `StoreDelivery`-Auftrag in einen Arbeitsspeicherpuffer und liest ihn über `StoredMessage.loadMessage` neu ein. Dieser Zwischenstand enthält sichtbare Metadaten und den zweiten Container. Nur der Test setzt synthetische VHN-Daten ein. Er meldet ausdrücklich keinen sicheren Übermittlungsweg und verwendet den Text `TESTDATEN – KEINE SIGNATUR` als Platzhalter in der Signaturdatei.
3. Der zweite Test prüft zusätzlich den äußeren Umschlag. Der Aufruf `StoreDelivery.send` nutzt ausschließlich den Testadapter `MemoryTransport` und die lokale URN `urn:offline:intermediaer`. Die Bibliothek signiert den Auftrag und verschlüsselt ihn für den Vermittler. Der Adapter schreibt nur in den Arbeitsspeicher und beendet den Dialog mit dem erwarteten Fehler `NoResponse`. Er gibt keine Eingangsbestätigung aus.
4. Der Test liest den selbst erzeugten binären MIME-Umschlag mit `MIMEParser`, `EncryptedDataBuilder` und `SymCipherInputStream` der OSCI-Bibliothek. Er öffnet ihn mit dem Testschlüssel des Vermittlers, vergleicht alle Bytes mit der mitgeschriebenen inneren Nachricht und prüft die technische Signatur mit `StoredMessage.loadMessageCheckingSignature` sowie das Absenderzertifikat gegen die Testidentität.
5. In beiden Durchläufen weist die Bibliothek das Absender- und das Vermittlerzertifikat beim Öffnen des Inhalts zurück. Für den Empfänger vergleicht der Test alle Dateinamen und jedes Byte mit dem Original. Auch beide Dateien in `vhn_coco` werden bytegenau verglichen. Drei weitere Tests prüfen den Abbruch bei fehlender Anlage, zusätzlicher Anlage und XML mit Dokumenttypdeklaration.
6. Weitere Tests prüfen alle drei Hashalgorithmen, identische Anlagen, abweichende Dokumente beim Schreiben und Lesen, unerwartete Container, doppelte Anlagen, fehlende Signaturbytes und falsche oder unsichere XML-Strukturen.
7. Der Rollentest transportiert denselben synthetischen Datensatz in beiden Richtungen mit getrennten Rollen. Ein Testautor signiert nur den inneren Projektcontainer technisch. Der Testsignierer erzeugt zusätzlich eine abgesetzte CMS-Signatur über das synthetische VHN-XML mit ausdrücklich verneintem sicherem Übermittlungsweg. Der Leser entschlüsselt die Dateien. Die reine Empfängerrolle genügt hier nicht.
8. `OfflineManager` liegt ausschließlich in den Testquellen im Paket der OSCI-Nachrichtentypen, da die Bibliothek die Konstruktoren für Managerantworten paketintern hält. Er erzeugt über die Bibliothek signierte Antworten. Fehlende Signatur, geänderte Signaturbytes, manipulierte IDs und Zeiten, fehlerhafte Zuordnung, Rückmeldung und Zeitfolge führen im Test zum Abbruch. Die Testantworten entstehen lokal und getrennt vom Netzwerktransport.
9. `ProjectLimitsTest` prüft 1.000 Dateien mit zusammen 200.000.000 Bytes und die Überschreitungen um eine Datei oder ein Byte sowie XML- und Namensgrenzen bei der Paketannahme.
10. Am 28.12.2026 durchliefen 999 synthetische PDF-Dateien und die zugehörige XJustiz-Datei mit 619.177 Bytes als gemeinsames Paket von genau 200.000.000 Bytes den vollständigen lokalen Test `demoReport`. Der einzelne JUnit-Lauf mit `-Xms64m -Xmx2560m -XX:+ExitOnOutOfMemoryError` benötigte 45,06 Sekunden. Die PDFs hatten zwei unterschiedliche Größen und teils identische Inhalte. Ein unabhängiger Vergleich des JSON mit den Eingabedateien bestätigte alle 1.000 Längen und SHA-256-Werte einschließlich ihrer Häufigkeiten, die XJustiz-ID, das Präfix der OSCI-Test-ID, die Zeitfolge, sechs verschiedene Zertifikatsfingerabdrücke sowie `demo=true` und `sent=false`. Dieser Einzellauf erlaubt keine Aussage über Parallelbetrieb oder Dauerlast.

Für vier zusätzliche Tests erzeugt das JDK ein siebtes Einmalzertifikat nur für den Dokumentensignierer. Der lokale Ende-zu-Ende-Test prüft jeweils eine Datei mit der Endung `.p7s` und eine mit `.pkcs7` für drei unterschiedliche synthetische Dokumentinhalte. Alle sechs Befunde werden mit dem separaten Prüfer und den erwarteten SHA-256-Werten abgeglichen. Die Negativtests erfassen geänderte Bytes, vertauschte Dokumente, falsche Zertifikate, fehlende und zusätzliche Vorgaben, falschen CMS-Typ, eingebetteten Inhalt, mehrere primäre Signierer und die Größenbegrenzung.

Am 28.12.2026 bestanden mit Corretto 21.0.13.1 und Maven 3.9.11 alle 35 Tests einschließlich des ausdrücklich aktivierten Protokolltests mit einem synthetischen Testexport des Mailmoduls. Im gewöhnlichen Testlauf sind 34 Tests aktiv. Sieben davon prüfen den isolierten HTTP-Dienst über die lokale Loopback-Adresse. Das Protokoll aus einem entpackten Testexport des Mailmoduls wurde zusätzlich anhand der beiden ZIP-Dateieinträge, der SHA-256-Prüfsummen und der XJustiz-ID abgeglichen. In einem zweiten Durchlauf mit `-Xmx384m` für die Test-JVM bestanden Transport und Protokollprüfung mit einer synthetisch vergrößerten Anlage von 16.778.443 Bytes und 4.266 Bytes XJustiz. Die Heap-Obergrenze ist kein Messwert für den gesamten Speicherverbrauch. Das Modul lässt sich separat bauen. Die Testidentitäten, der Speichertransport und das Lesen des äußeren Testumschlags verbleiben in `src/test`.

## Zuordnung der lokalen Nachweise

| Anforderung | Lokal geprüft | Offen |
| --- | --- | --- |
| A3–A5, A11 | Empfang des gespeicherten Zustellungsauftrags, Entschlüsselung, getrennte Rollen in beiden Richtungen | Nachrichtenabruf und unabhängiges Fremdprodukt |
| A8–A10 | Paketgrenzen einschließlich XJustiz und darüberliegende Werte, verschlüsselter lokaler Transport der Maximalgröße | Parallelbetrieb und weitere zulässige Formate |
| A15, A17, A25 | Technische Signaturen, Ablehnung von Freitext und verschachtelten Inhalten, zwei Container, Rollenzuordnung | Einordnung von Signaturzertifikaten als qualifiziert sowie weitere Profile mit Partnern |
| A16, A18, A21 | Dateinamen, Bezugsdatei und Pakettransport für PDF, TIFF und ihre abgesetzten Signaturen sowie Basisnachricht | Weitere Signaturprofile und Fremdformate erproben |
| A19 | Dokumentabgleich und abgesetzte CMS-Testsignatur gegen vorgegebenes Zertifikat | Autorisierter VHN-Dienst und Onlineprüfungen |
| A22, A23 | Signierte OSCI-Testantworten vor und nach einer angenommenen Abholung, Ablehnung manipulierter Antworten, lokale CLI | Echte Managerantwort und Darstellung im Postfach |
| A24 | Gemeinsame Prüfung von Auftrag und Laufzettel mit getrennten IDs, optional technische Prüfung abgesetzter CMS-Dokumentensignaturen | qES-Prüfung, vollständiger Prüfvermerk und Bereitstellung im Postfach |

## Offene Schritte zum Betrieb

Die technischen Testsignaturen stellen keinen autorisierten Herkunftsnachweis dar. Die Rollentests verwenden dieselbe Bibliothek auf beiden Seiten. Ein Fremdprodukt und der tatsächliche Abruf einer adressierten Nachricht wurden nicht erprobt. Die Beispiele `PKCS12Decrypter` und `PKCS12Signer` der Bibliothek dienen nur dem Test. Für die eigene [Teilnahme an der EGVP-Infrastruktur](https://egvp.justiz.de/Drittprodukte/index.php) bleiben insbesondere SAFE-Registrierung und Identitätsprüfung, Verzeichnisabfrage, Schlüsselverwaltung, autorisierte VHN-2-Erstellung und -Prüfung, Anbindung an einen Intermediär, Nachrichtenabruf, Prüfung der Laufzettel im echten Dialog und das Registrierungsverfahren für das Produkt offen. Der lokale Test belegt weder eine Zulassung noch eine Zustellung.
