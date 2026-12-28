# FinTS für Betreuungsbüro

Der Server startet für jede Benutzeraktion einen eigenen Java-Prozess. Dieser spricht über HTTPS direkt mit der Bank. Der Prozess öffnet keinen lokalen Netzwerkdienst. Der Bankzugang besteht nur während dieses Dialogs im Arbeitsspeicher. Bei einem neuen Dialog fragt HBCI4Java die Systemkennung sowie die Bank- und Benutzerdaten erneut an. Je nach Institut können mehrere Freigaben erforderlich sein.

## Banking-Zentrale

Über den Arbeitsplatz, die Fallfinanzen oder die Bürofinanzen zur **Banking-Zentrale** (`/banking`) gehen. Die Liste berücksichtigt die aktuellen Zugriffsrechte. Änderungen an einer Akte, an Konten oder Berechtigungen können eine neue Auswahl erfordern. Ohne Produktkennung können Sie gespeicherte Daten einsehen und prüfen.

1. **Konten** zeigt Fall- und Bürokonten mit Saldo und Stichtag. Suchen Sie nach Fall, IBAN, Bank oder Zugangsname. Über die Kennzahlen filtern Sie Konten mit offenen Aufgaben. Für einen Abruf den Berichtszeitraum wählen oder unter „Umsatzprüfung“ eine Lücke öffnen. Das Formular übernimmt den Zeitraum und begrenzt das Ende auf heute. Den Bankdialog je Konto einzeln bestätigen.
2. **Zugänge** gruppiert Konten derselben BLZ. Markieren Sie die passenden Konten und vergeben Sie einen persönlichen Namen. Eine leere Bezeichnung hebt die Zuordnung auf. Büro- und Fallkonten bleiben getrennt. Beim Verbinden kann die Bank weitere IBANs melden. Nur bereits sichtbare, verwaltbare Konten desselben Bereichs erhalten einen Zuordnungshinweis. Für jede IBAN ist eine eigene Bestätigung erforderlich. Der Zugangsname enthält keine Anmeldedaten.
3. **Zahlungen** sortiert ungeklärte Vorgänge nach vorne und filtert nach Auftragsstatus. Das Auftragsjournal dient der tatsächlichen Freigabe und Klärung. Ein eindeutiger Buchungstreffer kann die Ausführung belegen. Bei unklarer Übermittlung bleibt die Versandsperre auch bei einem Vermerk bestehen. Die Ergebnisse „Ausgeführt“, „Abgelehnt“ und „Zurückgegeben“ nur anhand eines überprüften Belegs vermerken. Die Änderung beeinflusst keine Tilgung. Besonders bei Sammelaufträgen jede Position einzeln mit dem Auszug abgleichen.
4. **Umsatzprüfung** zeigt offene Abrufzeiträume und die Summe der gespeicherten Buchungen je Konto. Anfangs- und Endsaldo dem Auszug entnehmen. Eine Abweichung ergibt sich aus Anfangssaldo plus Buchungen abzüglich Endsaldo. Für CSV und PDF umfasst „Gesamter Zeitraum“ sämtliche Seiten des gewählten Kontos. Große Ausgaben enthalten nummerierte PDF- oder CSV-Dateien in einem ZIP-Archiv. Es gelten höchstens 50.000 Buchungen, 16 Teile und 32 MiB für Eingabe und Ausgabe. Jeder Teil enthält bis zu 200 PDF-Seiten oder 24.989 Buchungen im CSV-Format. Bei Überschreitung den Zeitraum aufteilen. Es wird keine gekürzte Datei ausgeliefert.
5. **Banken** durchsucht das aktive Verzeichnis dieser Installation. Die zuletzt gemeldeten Kontofunktionen und eine gegebenenfalls gemeldete Archivgrenze erscheinen unter „Zugänge“. Die Prüfschritte für ein aktualisiertes Verzeichnis stehen in `DIRECTORY.md` im Paket.

### Warnhinweise richtig einordnen

- Bei „Warnschwellen“ Alter und Kontopuffer einstellen. Die Deckungsrechnung zieht offene Aufträge bis einschließlich heute plus sieben Tage vom letzten bekannten Saldo ab. Darin können Entwürfe und bereits im Saldo berücksichtigte, noch ungeklärte Zahlungen enthalten sein. Den verfügbaren Betrag immer mit der Bank abgleichen.
- Die Zentrale sucht im laufenden Monat nach Rente, Sozialleistungen, Miete und Strom. Bei je einer passenden Bewegung in beiden Vormonaten kann sie einen Hinweis ableiten. Pro Konto lassen sich eigene Erwartungen mit Suchtext, optionalem Betrag, Monat und Fälligkeit erfassen. Eine fehlende Übereinstimmung kann auch an einem anderen Buchungstext, Feiertagen oder unvollständigen Umsätzen liegen.
- Bei Ratenplänen zählen die in der Schuldenregulierung zugeordneten Zahlungen. Eine übermittelte Überweisung allein reduziert keine Schuld. Hinweise auf Rückgaben sowie fehlende Zeiträume oder Salden für die Rechnungslegung erfordern eine Prüfung anhand der Originalunterlagen.

## Im Programm

- **Fallfinanzen** enthalten je Bankkonto die Schaltfläche für Onlinebanking. Unter „Kontozuordnung“ den vorhandenen Eintrag wählen und die von der Bank bestätigte IBAN vergleichen. Für historische Umsätze Start und Ende einschließlich der beiden Grenztage eingeben. Gespeicherte Daten lassen sich ohne neuen Bankkontakt filtern.
- **Bürofinanzen** haben unter „Bürokonten“ einen eigenen Kontenbestand. Das Menü erfordert Büroorganisation, Bürofinanzen, Finanzansicht und Bankleserecht. Für Änderungen und Zahlungsaufträge gelten zusätzliche Rechte. Ein Bürokonto kann nicht gleichzeitig ein Fallkonto sein. Erst ausgewählte und bestätigte Umsätze werden Bürobuchungen. Anschließend die Zuordnung zu Rechnungen und Belegen prüfen. Ungeklärte Treffer werden vor der Übernahme angezeigt.
- **Import** verarbeitet gebuchte EUR-Umsätze aus CAMT.052, CAMT.053 und MT940. Im Büro ist ein verbundenes Konto erforderlich. Beim Vergleich mit FinTS bleiben Quellkennungen und Originalauszüge erhalten. Für gleich hohe Buchungen am selben Tag mit abweichenden Angaben fragt das Programm nach. „Diese Seite speichern“ exportiert die sichtbare Seite. Für alle Umsätze eines Zeitraums beide Datumsgrenzen angeben und „Gesamter Zeitraum“ wählen.
- **Zahlungen** können aus Rechnungstext oder einem vorhandenen OCR-Ergebnis vorbereitet werden. Jede Angabe mit dem Beleg vergleichen. In der Fallakte kann auch eine berechtigte Dokumentversion angegeben werden. In beiden Finanzbereichen lassen sich mehrere Empfänger erfassen. In der Voreinstellung entsteht je Zeile ein eigener Entwurf. Bis zu 100 Einzelentwürfe einschließlich Wiederholungen sind möglich. Eine monatliche Serie ab 31. Januar fällt im Februar auf dessen letzten Tag und im März wieder auf den 31. Vorhandene Aufträge bleiben unverändert.
- **SEPA-Sammelauftrag** bündelt auf ausdrückliche Auswahl 2 bis 50 Zahlungen von einer IBAN für heute. Kontrollieren Sie alle Empfänger, Einzelbeträge und die Gesamtsumme. HKCCM muss für Bank, Zugang und PIN/TAN-Verfahren freigegeben sein. Die Anwendung verlangt eine vollständige, eindeutige Empfängerprüfung und nutzt keinen Verzicht darauf. Bei Bankhinweis 3091 gibt es keine getrennte Bestätigung der Empfängerprüfung. Keine automatische Aufteilung oder Wiederholung. Bei unklarem Status alle Positionen vor einer weiteren Zahlung bei der Bank klären.
- **Zahlungsabgleich** zeigt einen eindeutigen Hinweis, wenn Betrag, Empfänger-IBAN und Ende-zu-Ende-Kennung übereinstimmen. Fehlt diese Kennung, kann ein passender Umsatz innerhalb von 14 Tagen ab Ausführungsdatum vorgeschlagen werden. Ein Hinweis erledigt keinen Auftrag und tilgt keine Schuld.
- **Schuldenregulierung** übernimmt Gläubiger, Zahlungsdaten und Raten in die Vorschau. Nach der Belastung in den gespeicherten Umsätzen „Schuld zuordnen oder Zuordnung prüfen“ wählen. Es können Teilbeträge zugeordnet werden. Bei einer Rückgabe die ursprüngliche Zuordnung mit Begründung zurücknehmen. Restschuld und Ratenende richten sich nach den tatsächlich zugeordneten Zahlungen. Die Falldokumentation unterscheidet Einreichung und Tilgung, soweit die Rechte es erlauben. Sie enthält keine Bankzugangsdaten.
- **Rechnungslegung** übernimmt die Handkasse sowie ausgewählte Konten und Belegversionen. Zeitraum, Anfangs- und Endsalden und Vollständigkeit mit den Auszügen abgleichen. Ein späterer Kontostand ersetzt keinen historischen Endsaldo. Für das Vermögensverzeichnis vorhandene Positionen je Konto abgleichen. Überziehungen werden als Schulden ausgewiesen. Erst danach den Stand mit bis zu 5.000 Bankbuchungen festschreiben. Spätere Abrufe verändern diesen Stand nicht.

## Bauen und prüfen

Mit JDK 21 und Maven 3.9 im Projektverzeichnis ausführen.

```sh
mvn -B -f integrations/fints/pom.xml package
```

Der erste Build lädt die Abhängigkeiten über Maven Central. Danach ist bei gefülltem lokalem Maven-Repository ein Offline-Build mit `mvn -o -f integrations/fints/pom.xml package` möglich. Die Tests verwenden ausschließlich synthetische Eingaben. Sie prüfen unter anderem die erste Synchronisierungsnachricht über einen speicherinternen Transport, Zahlungen und Daueraufträge mit simulierten Bankparametern und echter XML-Erzeugung, die Zuordnung von Buchungen und interaktive Freigaben. Sie ersetzen die Abnahme mit dem jeweiligen Institut nicht.

Die Auslieferung umfasst `target/fints.jar`, `target/lib/`, `target/blz.properties` und `target/COPYING`. Die Verzeichnisstruktur muss erhalten bleiben. Bankverzeichnis und Programmdateien müssen gemeinsam aktualisiert und vor Schreibzugriffen durch Anwendungsnutzer geschützt werden. Die [Quellen von HBCI4Java 4.1.19](https://repo.maven.apache.org/maven2/com/github/hbci4j/hbci4j-core/4.1.19/hbci4j-core-4.1.19-sources.jar) und die [Projektseite](https://github.com/hbci4j/hbci4java) dokumentieren die unter LGPL verfügbare Bibliothek.

Für reale Bankzugriffe braucht Betreuungsbüro eine eigene [FinTS-Produktregistrierung](https://www.fints.org/de/hersteller/produktregistrierung). Der Server gibt Produktkennung, Ziel und BLZ vor. Das Bankverzeichnis im Bibliothekspaket kann veraltete Adressen enthalten. Vor der ersten Anmeldung die HTTPS-Adresse mit den Angaben der Bank abgleichen und bei Bedarf im Server korrigieren oder den Zugang deaktivieren.

## Einrichtung im Server-First-Stand 0.8

Die Anbindung ist optional. Sie läuft auf dem eigenen 0.8-Server. Die 0.7-App, ein Hibiscus-Server und ein zusätzlicher Bankdienst sind dafür nicht erforderlich. Der 0.8-Server verarbeitet die eingegebenen Zugangsdaten im Arbeitsspeicher. Setzen Sie ihn nur auf einem vertrauenswürdigen System mit HTTPS ein. Deaktivieren Sie die Protokollierung von Formularinhalten, HTTP-Antworten und personenbezogenen Diagnosedaten auch in vorgeschalteten Diensten.

1. Die eigene Produktregistrierung für Betreuungsbüro abschließen. Die [Hinweise der Deutschen Kreditwirtschaft](https://www.fints.org/de/hersteller/faq-produktregistrierung) gelten auch beim Einsatz einer Programmbibliothek. Die Kennung darf nicht von einem anderen Produkt übernommen werden.
2. Den Server mit `npm run build` erstellen. Den Java-Adapter separat wie oben bauen oder das zugehörige Adapterpaket verwenden. Java 21 und die vier genannten Bestandteile des Adapters auf dem Server bereitstellen. Bei einem Container müssen die Pfade innerhalb des Containers existieren.
3. Bestehende 0.8-Datenbank vor dem Upgrade sichern. Mit den PostgreSQL-Verbindungsdaten der Eigentümerrolle und dem **Namen** der vorhandenen Anwendungsschreibrolle `npm run admin:identity -- upgrade-rights <Schreibrolle>` ausführen. Die spitzen Klammern samt Inhalt ersetzen. Die normale Neuinstallation legt die Tabellen bereits an. Auch ohne aktive FinTS-Konfiguration benötigt der neue Server das aktualisierte Schema.
4. In der privaten Installationsdatei den folgenden Schlüssel `fints` auf oberster Ebene ergänzen. Der Ausschnitt zeigt Platzhalter und ersetzt die übrige Installation nicht. Auf Unix-Systemen darf nur der Eigentümer die Datei lesen und schreiben. Bankbenutzerkennung, PIN und TAN gehören niemals in diese Datei.

```json
{
  "fints": {
    "java": "/opt/java-21/bin/java",
    "jar": "/opt/betreuungsbuero/fints/fints.jar",
    "productId": "EIGENE_PRODUKTKENNUNG",
    "endpoints": {}
  }
}
```

5. Das Verzeichnis `blz.properties` neben `fints.jar` liefert die Ziele. Das optionale Objekt `endpoints` kann einzelne achtstellige Bankleitzahlen auf die vom Institut bestätigte HTTPS-Adresse an Port 443 setzen. Eine leere Zeichenkette sperrt die jeweilige Bankleitzahl. Die optionale Hibiscus-Referenz unter `providers.bank` bleibt unverändert oder ist eine leere Zeichenkette. Ohne `fints` wird kein Java-Prozess gestartet. Im Demo-Modus ist der direkte Zugang gesperrt.
6. Den Anwendungsserver mit der üblichen Schreibrolle starten, z. B. über `npm run start:installed -- /absoluter/pfad/private-installation.json`. Aktive Dialoge sind an eine Sitzung und einen Serverprozess gebunden. Bei mehreren Instanzen die Anfragen derselben Sitzung an dieselbe Instanz leiten.
7. Zum Verbinden und Aktualisieren eines Kontos sind neben dem Fallzugriff die Rechte zum Bearbeiten der Finanzen, zum Einsehen von Bankdaten und zum Verwalten von Bankverbindungen erforderlich. Überweisungen und Änderungen an Bankdaueraufträgen erfordern zusätzlich das Zahlungsrecht. Für bereits gespeicherte Umsätze reicht die entsprechende Leseberechtigung.

## Konto einrichten und prüfen

Unter **Fallfinanzen → Bankkonten** ein Konto mit gültiger deutscher IBAN öffnen oder zuerst anlegen. Über **Konto direkt über FinTS verbinden** die angezeigte Bankadresse prüfen. Benutzerkennung, gegebenenfalls Kunden-ID und PIN im Formular eingeben. Die Bank kann eine zusätzliche Freigabe anfordern. Die von der Bank zurückgemeldete IBAN und den Fall vor der Zuordnung vergleichen. Die App speichert die Zuordnung und die abgerufenen Buchungen. Für jeden neuen Bankdialog müssen die Zugangsdaten erneut eingegeben werden.

Ein bestehendes Hibiscus-Konto behält seine Buchungen. Nach der Umstellung laufen neue Bankdialoge dieses Kontos über FinTS. Für ein früher über Hibiscus geführtes Fallkonto erlaubt die Umsatzansicht nach Prüfung der bisherigen Zuordnung den Rückwechsel. Dazu muss der frühere Zugang eingerichtet sein. Offene Aufträge und unbestätigte Bankvorgänge zuerst klären. Bei der Bank angelegte Daueraufträge laufen weiter. Das Büroarchiv enthält nur die ausdrücklich dem Büro zugeordneten Altdaten. Eine fehlende Zuordnung ist kein Nachweis für ein Bürokonto. Auch Konten mit einer durch Auszüge angelegten Kennung `file:<IBAN>` können über dieselbe IBAN verbunden werden. Den vorhandenen Kontoeintrag öffnen, damit alle Buchungen zusammenbleiben.

- **Umsätze** überträgt beide gewählten Datumsgrenzen an die Bank. Nur gebuchte Umsätze werden importiert. Die letzten 30 Tage sind vorausgewählt. Die App unterteilt den Zeitraum in Fenster von höchstens 90 Tagen, beginnend mit den neuesten Umsätzen. Sie verarbeitet je Abruf bis zu 112 Fenster und prüft das Zeitbudget von 120 Sekunden zwischen den Teilabrufen. Bei einer erkannten Archivgrenze oder einem vorzeitigen Ende die gemeldeten Lücken prüfen und den fehlenden Abschnitt gesondert abrufen. Welche früheren Zeiträume verfügbar sind, bestimmt die Bank. Auch eine erfolgreiche oder leere Antwort belegt keine lückenlose Historie. Große Abrufe bei Bedarf aufteilen. Pro Abgleich gelten höchstens 50.000 Buchungen und eine maximale Antwortgröße von 16 MiB. Der Import erfolgt in Transaktionen zu je höchstens 5.000 neuen Buchungen. Nach einer Unterbrechung kann derselbe Zeitraum erneut abgerufen werden.
- **Gespeicherte Umsätze** zeigt die neuesten Buchungen zuerst und filtert auf Wunsch nach dem Buchungsdatum, einschließlich beider Grenzen. Überlappungen mit Hibiscus werden einzeln zugeordnet. Bei gleichem Tag und Betrag, aber abweichenden Angaben fragt die App nach. Sie speichert die bestätigten Zuordnungen und behält die Originalbuchungen.
- **Überweisung** erstellt einen Entwurf. Nach der Prüfung und internen Freigabe folgt der Bankdialog mit einer gesonderten Bestätigung des Versands. Terminüberweisungen hängen von der Bank ab. Über **Wiederholung** lassen sich bis zu 100 lokale Entwürfe vorbereiten. Die Termine auch am Monatsende einzeln kontrollieren. Die App verschickt keine Serie automatisch.
- **Daueraufträge** liest die bei der Bank gespeicherten Aufträge. Je nach Kontorechten und Bank sind Anlegen, Ändern und Löschen möglich. Vor Änderungen oder Löschungen ruft die App den Bestand erneut ab. Bei fehlender Unterstützung die Überweisungsserie verwenden.
- **Unklarer Status** sperrt den erneuten Versand dieses Auftrags. Nach einem Abbruch oder einer ausbleibenden Bestätigung zunächst den Status bei der Bank klären. Keine Ersatzüberweisung anlegen, solange die erste Zahlung noch ausgeführt werden könnte. Das Ergebnis anschließend in den Zahlungsaufträgen oder im Bereich Daueraufträge dokumentieren.

### Abnahme vor dem Einsatz

Zunächst mit einem zum Lesen freigegebenen Testkonto die aktuelle und eine ältere Periode abrufen. Mit dem Kontoauszug vergleichen und ein überlappendes Zeitfenster wiederholen. Danach die bankseitig angebotenen Freigabearten mit der jeweiligen App bzw. dem TAN-Generator prüfen. Zahlungen und Daueraufträge erst in einem dafür zugelassenen Testzugang und mit ausdrücklicher Freigabe erproben. Bankverzeichnis, Freigaben, Empfängerprüfung, Umsatzhistorie und unterstützte Geschäftsvorfälle unterscheiden sich je Institut und Zugang. Der Adapter unterstützt deutsche EUR-Auftraggeberkonten mit FinTS 3.0 PIN/TAN und Einzelzeichnung. Es gibt keine Zusage für jedes Institut, jeden Kontotyp oder ein bestimmtes Gerät.

## Dialog und Sicherheitsgrenzen

Der Aufruf erfolgt ausschließlich durch `packages/persistence/fints-process.ts`. Die Serverkomponente prüft die Zieladresse und beschränkt die DNS-Auflösung der JVM auf die freigegebenen Adressen. HBCI4Java arbeitet mit einem Speicher-Passport, aktiviertem Zertifikatsabgleich und deaktivierten HTTP-Weiterleitungen. Zugangsdaten gehören ausschließlich in den privaten Eingabestrom. Sie dürfen weder als Befehlsargumente noch in Testprotokollen stehen.

Je eine UTF-8-JSON-Zeile übermittelt die Startanfrage und jede Antwort. Nach einer Rückfrage wartet der Prozess auf eine einzelne Antwort. Beendet wird der Dialog durch eine Ergebnis- oder Fehlerzeile. Die Datentypen stehen in `packages/application/fints-ports.ts`. Die Rückfrage `send` ist die Grenze vor dem verbindlichen Versand. Der Server darf sie erst nach Benutzerbestätigung, erneuter Rechteprüfung und dauerhafter Reservierung des Auftrags beantworten. Ein Institut kann auch ohne weitere TAN ausführen.

| Vorgang | Bankfunktion |
| --- | --- |
| Konto verbinden | Eindeutiger Abgleich der deutschen EUR-IBAN mit den Konten des angemeldeten Benutzers |
| Umsätze und Saldo | Gebuchte Umsätze als CAMT oder MT940, Saldo bei Verfügbarkeit |
| SEPA-Einzelüberweisung | HKCCS für heute, HKCSE für spätere Termine |
| SEPA-Sammelüberweisung | HKCCM für 2 bis 50 Empfänger am selben Tag |
| Bankdauerauftrag | HKCDB für den Bestand, HKCDE für Anlage, HKCDN für Änderung, HKCDL für Löschung |

Änderungen und Löschungen setzen einen erneuten Abruf und exakte Übereinstimmung mit der zuvor angezeigten Fassung voraus. Bei Änderungen werden Aufträge mit Aussetzungen oder spezieller Ausführungszeit gesperrt. Abweichende Empfängerdaten und nicht durchführbare Empfängerprüfungen, die HBCI4Java zur Rückfrage vorlegt, benötigen eine eigene Bestätigung. Der Prozess unterstützt die Auswahl von TAN-Verfahren und Medien, manuelle TAN, QR- und photoTAN sowie entkoppelte App-Freigaben. Für optisches chipTAN erzeugt er die fünf Balken im Arbeitsspeicher. Die Oberfläche darf die blinkende Grafik erst auf ausdrückliche Anforderung zeigen. Die beiden Markierungen müssen zu den äußeren Sensoren des TAN-Generators passen.

Eine Bankantwort ist kein Buchungsnachweis. Wenn nach dem verbindlichen Versand die Antwort ausbleibt, die Freigabe offenbleibt oder die Bank keinen eindeutigen Abschluss meldet, muss der Auftragsstatus bei der Bank geprüft werden. Der Server darf den Auftrag in diesem Fall keinesfalls automatisch wiederholen.
