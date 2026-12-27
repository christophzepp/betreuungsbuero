# Datenhaltung in 0.8.2

Im Online-Modus ist die SQLite-Datenbank des Servers für den Fallstand maßgeblich. Eine bestehende Online-Akte kann ohne Excel-Dateien geöffnet, bearbeitet und gesichert werden. Die Umstellung erfordert keinen Neuimport. Oberfläche und Server müssen zusammen aktualisiert werden.

## Ein- und Ausgabe

1. **Neuanlage** — Die Datenadministration nimmt ein Stammdatenblatt und ein Adressverzeichnis gemeinsam entgegen, direkt, im Ordner oder im ZIP. Die Anwendung erkennt die Reihenfolge, zeigt die erkannten Stammdaten zur Prüfung und sperrt während der Übernahme den Fallwechsel. Bei ähnlichen Akten kann man abbrechen oder eine weitere Akte anlegen. Der Server legt die Akte samt verknüpften Zeilen in einer Transaktion mit neuen Kennungen an. Bestehende Akten bleiben unverändert. Die geöffnete Arbeitsmappe wird anschließend verworfen.
2. **Wiederherstellung** — Liegt zusätzlich eine gültige Fall-JSON im Ordner oder ZIP, hat diese Vorrang. Dafür gelten die Regeln der JSON-Wiederherstellung. Eine Excel-Datei enthält nur die Felder, die sich in der Vorlage abbilden lassen.
3. **Lesbare Kopie** — Der Fallexport erzeugt die Arbeitsmappen und eine Fall-JSON. Der Arbeitsdatenexport bündelt berechtigte Fälle und Büroorganisation. Die offene Akte wird für die Ausgabe kopiert. Für andere Akten werden aktuelle Daten mit eigener Rechteprüfung abgerufen. Der Export wechselt die sichtbare Akte nicht. Jede Akte hat ihren eigenen Lesestand. Bei parallelen Änderungen gibt es keinen garantierten gemeinsamen Zeitpunkt für das ganze ZIP. Warnungen im Exportprotokoll prüfen.
4. **Fallübergabe** — Die serverseitige ZIP-Übergabe erzeugt einfache Tabellen mit Feld und Wert sowie Kontakten im Arbeitsspeicher. Für den erneuten Import als Excel-Paar die Vorlagen aus dem **Fallexport** verwenden. Die Übergabe behält eigene Dokumente und Anhänge bei.
5. **Technische Sicherung** — Für eine vollständige Wiederherstellung weiterhin die Serversicherung mit Datenbank, Dokumenten, Konfiguration und den erforderlichen Schlüsseln verwenden. Betrieb und Sicherung aktualisieren weiterhin die dafür benötigten JSON-Dateien und Fotos. Bestehende automatisch erzeugte Excel-Dateien bleiben als Altbestand erhalten und können veraltet sein. Sie dienen weder als Quelle für die Bearbeitung noch für eine neue Fallübergabe.

## Manueller Abgleich einer bestehenden Akte

Der [Excel-Abgleich](../releases/v0.8.2.md#excel-abgleich-für-bestehende-fälle) ist ein eigener, ausdrücklich gestarteter Vorgang. Er liest eine Stammdatenmappe oder ein Adressverzeichnis oder beide im Browser. Die Dateien werden weder in die geöffnete Akte eingehängt noch als künftige Datenquelle registriert. Die beiden Importwege zur Neuanlage und zur Wiederherstellung bleiben eigenständig.

- `GET /api/cases/:id/excel-compare` liefert die Vorschau aus Stammdaten, Kontakten und Betreuungsverlauf. Der Server bildet eine Revision über die Originaldaten der Akte einschließlich der Zeilenkennungen und Kontaktzuordnungen. Archive, Exporthistorie, Rechnungslegung und Promptvorlagen sind vom Vorschauinhalt ausgenommen.
- Die gemeinsame Vergleichslogik in `server/src/shared/excel-compare.js` vereinheitlicht unter anderem Datums- und Geldformate. Bei Listen zählen vorhandene IDs und fachliche Merkmale. Die Excel-Zeilennummer bestimmt keine Zuordnung. Zweifelhafte Treffer sind erst nach manueller Wahl vergleichbar. Fehlende Werte und nicht ausgewählte Zeilen bleiben erhalten.
- `POST /api/cases/:id/excel-compare` akzeptiert nur Fallkennung, Revision und ausgewählte Feldwerte bzw. neue Zeilen. Die Schreibtransaktion prüft Rechte, Fallzugriff, Bearbeitungssperre, Revision sowie Feld- und Zeilenregeln. Neue Kennungen vergibt der Server. Änderung und Protokolleintrag werden gemeinsam bestätigt oder zurückgenommen. Andere offene Fenster erhalten die bestätigten Änderungen gesammelt. Eine fehlende Bestätigung verlangt einen neuen Vergleich.
- Die KI ist optional. Der Prompt `excel.compare` stammt bei jedem Lauf aus der Promptbibliothek. Die Reihenfolge ist persönlich, Büro, Standard. Bis zu 60 Konflikte pro Lauf werden in Gruppen von zehn mit vorübergehender Nummer, Feldname und zwei Werten geprüft. Texte über 256 Zeichen werden ausgelassen. Die Anwendung validiert die Antworten und ordnet sie vorgegebenen deutschen Empfehlungen zu. Ein Abbruch verwirft ausstehende Antworten und stoppt die nächsten Gruppen. Bereits versandte Daten lassen sich nicht zurückholen.

## Prüfung der Module

Geprüft wurden die Excel-Aufrufe der ausgelieferten HTML-Anwendung, die Servermodule und ihre Speicher- und Exportwege. Die Tabelle gruppiert Module mit demselben Verhalten. Der Browserdurchlauf deckt die unten genannten Bedienwege ab.

| Bereich | Verhalten im Online-Modus |
| --- | --- |
| Anmeldung, Start, Fallauswahl, Stammdaten, Zuständigkeit | Fallwerte aus der Datenbank. Keine Initialisierung von Arbeitsmappen, keine erneute Übernahme einer älteren Browserkopie. Vor dem Wechsel offene Änderungen bestätigen lassen. |
| Fallübersicht, Suche, Kontaktmonitor, Posteingang | Berechtigte aktive Fälle in Gruppen von höchstens 24 laden. Die Übersicht enthält benötigte Stammdaten, Kontakte und Dokumentation. Berichte, Rechnungslegung, Passfoto und Archivdateien bleiben beim Vollabruf. |
| Aufgaben, Kalender, Fristen, Wiedervorlagen | Bestehende fallbezogene Aktionen und die Fristenschnellliste verwenden die Fallkennung. Ein vollständiger Abruf erfolgt beim Öffnen einer Akte zur Bearbeitung. |
| Adressbuch, Netzwerk, Falldokumentation | Eigene Datensätze mit Datenbankkennungen. Online keine Bindung an Excel-Zeilennummern, keine ausstehenden Excel-Schreibmarken. Der Export schreibt die Zeilen neu. |
| Wohnsituation, Fähigkeiten, Ziele, Entscheidungen, Gesundheit, Sozialleistungen, Lebensunterhalt | Werte der jeweiligen Akte. Die Ausgabe der Fachblätter bekommt die Daten der exportierten Akte ausdrücklich übergeben. Mehrstufige Aktionen mit Folgewirkungen können die vollständige Zielakte weiterhin vorübergehend öffnen. |
| Handkasse, Vermögensverzeichnis, Genehmigungen | Die Schnellerfassung für eine andere Akte hängt einen Eintrag direkt in SQLite an. Bei Handkasse und Genehmigungen werden auch die zugehörigen Vermerke gemeinsam gespeichert. Gleichlautende Wiederholung mit derselben Kennung erzeugt keinen zweiten Eintrag. |
| Berichte, Rechnungslegung, Dokumenteneditor, PDF, Vorlagen | Bearbeitung aus den Falldaten, Berichten und der Dokumentablage. Excel-Kontoauszüge bleiben als ausdrücklicher Belegimport möglich. |
| Büroorganisation, Betreuungsübersicht, Finanzen, Rechnungen, Fahrten, Qualitätsmanagement, Controlling | Büro- und Finanzdaten bleiben beim Server. Fachliche Importe und bewusst ausgelöste Ausgaben einschließlich CSV und ODS bleiben verfügbar. Der Nachtlauf schreibt keine Büroarbeitsmappe. |
| Notizen, E-Mail, Chat, KI, Integrationen, Synchronisation | Eigene Datenwege und Anhänge bleiben erhalten. Eine vom Benutzer ausgewählte XLSX-Datei ist weiterhin ein zulässiger Anhang. |
| Datei-Explorer, Cloud, Übergabe, Sicherung, Wiederherstellung | Keine automatische Excel-Erzeugung bei Start, Änderungen, Nachtlauf, erzwungener Aktualisierung oder Gesamtsicherung. Altdateien werden nicht gelöscht. |
| Einstellungen, Rollen, Vorschlagslisten | Büro- und Nutzervorgaben bleiben wirksam. Die Standardvorschläge werden beim Erstellen der Anwendung einmalig aus der leeren Vorlage gewonnen. Zur Laufzeit genügt der eingebettete Katalog. |
| Lokal, Demo, Außendienst | Lokale Akten behalten die bisherigen Arbeitsmappen und ihre Sicherung. Demo bleibt getrennt. Das verschlüsselte Außendienstpaket hat weiterhin seinen eigenen Übernahmeweg. |

## Technische Grenzen

- Die Datenbank enthält auch strukturierte JSON-Felder. Die Schnellerfassung ergänzt dort gezielt einen Abschnitt. Für zusammenhängende Änderungen mit weiteren Fachregeln bleibt das vollständige Laden der Akte möglich.
- `GET /api/cases/cross-case` liefert eine Übersicht für freigegebene Fälle. Beim tatsächlichen Öffnen prüft `GET /api/cases/:id/load` die Rechte erneut. Eine alte Übersicht darf keine gesperrte Akte öffnen oder als vollständige Akte zurückgeschrieben werden.
- Der Server ergänzt bei Echtzeitmeldungen für einen Fall die Kennung der Zielakte. Der Browser verwirft nach einem Wechsel verspätete Nachrichten zur früheren Akte. Wenn eine vollständige Aktualisierung bereits läuft, prüft er nach dem Abruf zusätzlich, ob dieselbe Akte noch geöffnet ist.
- `POST /api/cases/import-new` ist für Neuanlagen bestimmt. `POST /api/cases/:id/stammdaten/quick-entries` speichert Eintrag, gegebenenfalls Dokumentation und Protokoll gemeinsam. Bei fehlender Bestätigung in derselben Maske mit unveränderten Angaben erneut speichern.

## Reproduzierbare Prüfung

Mit installierten Serverabhängigkeiten und Playwright-Browsern im Verzeichnis `server/` ausführen.

```sh
node scripts/build-online-suggestions.cjs --check
node scripts/build-excel-compare.cjs --check
node scripts/qa-excel-compare-reader.cjs
node scripts/qa-excel-compare.cjs
QA_BROWSER=webkit node scripts/qa-excel-compare.cjs
node --test --test-concurrency=2 tests/*.test.js tests/*.test.cjs
node scripts/qa-database-first.cjs
QA_BROWSER=webkit node scripts/qa-database-first.cjs
QA_MODULES_ONLY=1 node scripts/qa-database-first.cjs
QA_BROWSER=webkit QA_MODULES_ONLY=1 node scripts/qa-database-first.cjs
QA_BULK_ONLY=1 node scripts/qa-database-first.cjs
QA_BULK_ONLY=1 QA_SLOW_START=1 node scripts/qa-database-first.cjs
QA_BROWSER=webkit QA_BULK_ONLY=1 QA_SLOW_START=1 node scripts/qa-database-first.cjs
node scripts/qa-cross-case-overview.cjs
node scripts/qa-case-persistence.cjs
node scripts/qa-document-picker-server.cjs
```

Der Vergleich nutzt zwei synthetische Akten, einen temporären Server und Chromium. Die Oberfläche vor dem Umbau und die neue Oberfläche liefen gegen denselben Servercode. Nach dem automatischen Start wurden A, B, A, B und A der Reihe nach aufgerufen. Gezählt wurde bis zum ersten ausdrücklichen Export.

| Beobachtung | Vorher | 0.8.2 |
| --- | ---: | ---: |
| Abrufe unter `/api/templates/` | 12 | 0 |
| Geöffnete Arbeitsmappen für Stammdaten und Adressen am Ende | 2 | 0 |
| Verfügbare Vorschläge für Beteiligte | 46 | 46 |
| Vollabrufe einschließlich Start | 3 | 6 |

Der zusätzliche Vollabruf beim erneuten Öffnen schützt vor veralteten Arbeitsständen und entzogenen Rechten. Die Messung belegt den entfallenen Excel-Aufwand und die geänderte Anzahl der Abrufe. Laufzeiten hängen auch von Datenumfang, Server und Verbindung ab.

Mit 60 synthetischen Akten in SQLite gab es beim Start einen Vollabruf und drei Gruppen mit 24, 24 und 11 Fällen. Bei einer künstlichen Verzögerung von 6,5 Sekunden für die erste Akte darf die Übersicht diese Akte kein zweites Mal anfordern. Die anderen 59 Fälle können bereits geladen werden. Ein separater Test mit simulierten Antworten prüft auch den Rechteentzug und verspätete Antworten.

Der Modultest ruft 24 Ansichten in Chromium und WebKit auf. Dabei werden sowohl Vorlagenabrufe als auch Zugriffe auf die Excel-Lesefunktionen erfasst. Der Test umfasst das Öffnen der Ansichten und erkennt Hintergrundzugriffe. Fachliche Eingaben und Sonderfälle werden separat geprüft.

Der Test mit echter SQLite-Datenbank prüft zusätzlich die drei Schnellmasken, eine absichtlich fehlende Speicherbestätigung, die Inhalte der Fachblätter, den ZIP-Download bei gleichzeitigem Fallwechsel, den erneuten Import, den Dublettenabbruch und den lokalen Betrieb. Er vergleicht vor und nach der Dateierstellung die Serverantworten für beide Akten sowie die Kontakt- und Dokumentationseinträge im Browser. Für diese Prüfungen sind keine Produktivdaten erforderlich.

## Prüfergebnis mit Excel-Abgleich

Im lokalen Gesamtlauf bestanden alle 2.328 Servertests ohne Auslassungen. Die sieben Prüfungen der eingebetteten Module und die lokalen Prüfsummen der vorbereiteten Dateien bestanden ebenfalls. Die geprüfte HTML-Datei trägt den SHA-256-Wert `15645cbe633f4ace4d9ec06085d8da968568548811c1f618da03b64516722775`.

Chromium und WebKit prüften synthetische Arbeitsmappen und unveränderte Leervorlagen. Die Tests umfassen die zwölf Blattarten einschließlich des Hinweises auf das geschützte Berichtsblatt, das Adressverzeichnis und die erneute Vorschau bereits übernommener Werte. Ein Durchlauf mit temporärer SQLite-Datenbank und zwei Fenstern prüfte die Aktenauswahl, ein einzelnes Adressverzeichnis mit abweichendem Aktenzeichen, seitenübergreifende Auswahl, Kontaktzuordnung, Abbruch, Versionskonflikt und die Übernahme einzelner Werte. Adresse und Kontakt erschienen in beiden Fenstern. Die gespeicherten Berichte blieben gleich.

Für den KI-Test wurde die Anbieterantwort simuliert. Die Prüfung kontrollierte die übermittelten Felder und die unveränderte Benutzerauswahl. Persönliche und büroweite Promptänderungen, Vorrang und Zurücksetzen wurden separat getestet. Die mobile Prüfung verwendete 390 Pixel Fensterbreite. Ein echter KI-Dienst, Produktivakten und physische Mobilgeräte waren nicht beteiligt.

## Frühere Prüfung der Datenbankumstellung vor dem Excel-Abgleich

Im abschließenden Serverlauf bestanden 2.296 Tests ohne Auslassungen. In Chromium und WebKit bestanden die Prüfungen mit 24 Modulaufrufen, der verzögerte Start mit 60 Akten und der Vergleich beider Akten beim Export. Ein früherer paralleler Lauf hatte einen abgebrochenen Rechnungslegungsprozess und ein früherer Browserlauf einen abweichenden Vergleich des geladenen Zustands. Die Ursachen dieser beiden Einzelbeobachtungen ließen sich nicht eindeutig nachweisen. Beim abschließenden Vergleich wurden die tatsächlichen Datenfelder und beide Serverantworten geprüft.

Die sechs Prüfungen der eingebetteten Module und die Prüfsummen der vorbereiteten Dateien bestanden. Die geprüfte HTML-Datei hat den SHA-256-Wert `3e20bf48327da63883d5d3197f4cf6cb28331e6311db3979529753381a0527ef`. Eine Messung auf dem Produktivserver und eine Erprobung auf realen Mobilgeräten waren nicht Teil dieses Durchlaufs.
