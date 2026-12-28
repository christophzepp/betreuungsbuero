# FinTS-Bankverzeichnis offline aktualisieren

`directory.mjs` verwendet die Standardbibliothek von Node.js 22 oder 24. Es liest zwei lokale Dateien und stellt keine Netzwerkverbindung her. Verwenden Sie ausschließlich Bankverzeichnisse aus einer verifizierten Quelle. An die HTTPS-Ziele gehen später die Zugangsdaten. Das Werkzeug prüft Struktur und Änderungen, die Echtheit der Gegenstelle und die Freischaltung einzelner Bankfunktionen kann es offline nicht bestätigen.

## Vorbereiten

Prüfen Sie zuerst das unveränderte Release mit `check.mjs`. Arbeiten Sie mit einer separaten Betriebskopie der Datei `fints/blz.properties`. Legen Sie die Kopie als `blz.properties` in einem Verzeichnis ab, das ausschließlich der Betreiber ändern kann. Unter Unix darf das Verzeichnis weder für die Gruppe noch für andere beschreibbar sein. Der Anwendungsdienst benötigt Leserechte. Verwenden Sie reguläre Dateien bis 4.000.000 Byte in UTF-8 ohne symbolische Links.

Beim Betrieb ohne Container muss die aktive Datei neben der verwendeten `fints.jar` liegen. Dafür kann das komplette Verzeichnis `fints/` in das Betriebsverzeichnis kopiert werden. Bei Docker die geprüfte Betriebskopie als schreibgeschützte Datei am Pfad `/opt/betreuungsbuero/fints/blz.properties` des Servercontainers einbinden. Änderungen am Paket selbst würden die Prüfsummen ungültig machen.

## Vorschau

Im entpackten Release ausführen. Die Pfade sind Beispiele. Für eine Datei im Format der mitgelieferten Bibliothek genügt dieser Aufruf.

```sh
node directory.mjs --current /srv/banking/blz.properties --input /srv/import/aktuell.properties
```

Pro Zeile erwartet das Werkzeug eine achtstellige BLZ, ein Gleichheitszeichen und durch `|` getrennte Felder. Es wertet den Namen im ersten Feld, den Ort im zweiten und die vollständige HTTPS-Adresse im sechsten Feld aus. Kommentare dürfen mit `#` oder `!` beginnen.

Für CSV geben Sie vier Spaltennummern ab 1 in der Reihenfolge **BLZ, Name, Ort, HTTPS-Adresse** an. Im folgenden Beispiel hat die Datei die Kopfzeile `Ort;BLZ;Name;Adresse`.

```sh
node directory.mjs --current /srv/banking/blz.properties --input /srv/import/aktuell.csv \
  --columns 2,3,1,4 --separator ';' --header
```

`--header` überspringt die erste belegte Zeile. Lassen Sie die Option bei Dateien ohne Kopfzeile weg. Zulässig sind Semikolon als Standard, Komma oder ein Tabulator. Um ein Trennzeichen in einem Textfeld zu verwenden, setzen Sie den Text in doppelte Anführungszeichen. Ein enthaltenes Anführungszeichen wird verdoppelt. Jede Zeile muss gleich viele Spalten enthalten. Mehrzeilige Felder werden abgewiesen. Diese freie Zuordnung setzt kein offizielles CSV-Schema voraus.

**Der Import ersetzt das Verzeichnis vollständig.** Fehlende BLZ und Einträge mit leerer HTTPS-Adresse entfallen. Die Datei enthält anschließend nur die für diesen Adapter benötigten Felder. Der Ort kann leer sein. Doppelte BLZ, eine leere Zielliste oder ungültige Adressen brechen die Vorschau ab. Ziele benötigen einen DNS-Namen und HTTPS an Port 443 ohne Zugangsdaten, Suchparameter oder Fragment. Zulässig sind einfache Pfade mit Buchstaben, Ziffern, Schrägstrichen, Punkten, Tilde, Unterstrichen oder Bindestrichen.

Die JSON-Ausgabe enthält `currentCount`, `newCount` und die vollständige Änderungsliste `changes`. Prüfen Sie unter `before` und `after` jeweils Name, Ort, Host und den **gesamten Pfad**. `added` kennzeichnet neue Zugänge, `removed` entfernte Zugänge, `endpoint` geänderte Ziele und `label` reine Namens- oder Ortsänderungen. Vergleichen Sie neue und geänderte Zieladressen mit den unabhängigen Angaben der Institute. Gesonderte Einträge in `fints.endpoints` der privaten Serverkonfiguration bleiben vorrangig und werden von diesem Werkzeug weder gelesen noch verändert.

## Aktivieren und zurücknehmen

Nur nach abgeschlossener Prüfung denselben Aufruf um `--activate` und den 64-stelligen Wert `confirmation` aus der Vorschau ergänzen. Diesen Wert manuell übernehmen. Eine geänderte Quelldatei, Spaltenauswahl oder Ausgangsdatei erfordert eine neue Vorschau.

```sh
node directory.mjs --current /srv/banking/blz.properties --input /srv/import/aktuell.csv \
  --columns 2,3,1,4 --separator ';' --header --activate HIER_DEN_PRÜFWERT_EINSETZEN
```

Das Werkzeug legt eine Sicherung im selben Verzeichnis an und ersetzt die Zieldatei durch Umbenennen. Die JSON-Quittung enthält den Sicherungspfad `backup`, die Prüfsummen `previous` und `output` sowie die neue Anzahl `count`. Die Anwendung liest die Datei beim Start ein. Starten Sie den Server neu. Bei einem einzelnen Docker-Dateimount erzeugen Sie den Servercontainer neu, damit er die ersetzte Datei verwendet.

Zur Rückkehr die Sicherung als `--input` ohne CSV-Optionen verwenden und die Änderung wieder prüfen und bestätigen. Das stellt die früheren Zuordnungen für den Adapter her. Für die bytegenaue ursprüngliche Datei bewahren Sie die Sicherung unverändert auf. Bei einem abgebrochenen Schreibvorgang vor erneutem Start den Dateistand und laufende Prozesse prüfen. Eine verwaiste Datei `blz.properties.lock` blockiert weitere Aktivierungen.
