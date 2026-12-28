# Ressourcen der modularen Linie (AP-05)

`assets/resources/index.json` bezeichnet einen vollständigen Ressourcenstand durch SHA-256. Er erfasst 70 PDF-Vordrucke, vier DejaVu-Schriften, zwei eingebettete Bibliotheken, zehn OCR-Dateien, 184 Stylesheets, acht separate Office-Vorlagen und drei weitere eingebettete ZIP-Dokumentressourcen. Zwei schon vorher leere PDF-Blöcke bleiben ausdrücklich als `empty-in-original` erfasst.

## Quellen und Reproduktion

Der unveränderte Stand der bisherigen HTML liegt aufgeteilt unter `assets/legacy-source/<Quellhash>/`: ein Markupgerüst, 503 unveränderte Skript-/Stilblöcke und ihr geordnetes Manifest. Das Zusammenfügen stellt sämtliche 77.476.931 Bytes wieder her, einschließlich der ursprünglichen Reihenfolge, unbekannter Felder und Zeilenenden. Diese Referenz wird nie öffentlich ausgeliefert oder ins Laufzeitpaket kopiert. Insbesondere werden Konfigurations- und Datenblöcke nicht zu downloadbaren Ressourcen.

Die fachlich verwendbaren Dateien liegen getrennt unter `assets/resources/objects/`. URLs enthalten den vollständigen Inhaltshash. OCR verwendet einen gemeinsamen Hash für die Gruppe und behält darin die relativen Namen von Worker, Kernen und Sprachdateien. Frühere Indexfassungen verbleiben unter `assets/resources/manifests/`. Die alte HTML und der bisherige v0.7-Server werden durch diesen Build nicht geändert; ihr bisheriger Auslieferungspfad bleibt als Rückweg erhalten.

Der normale Build braucht nur die versionierten Modul- und Assetquellen, weder die ursprüngliche HTML noch `server/assets` noch Python. Er prüft jede Inventarprüfsumme, rekonstruiert die HTML zum Hashvergleich und vergleicht decodierte Ressourcen gegen die gespeicherten Ursprungsausschnitte. Neue oder geänderte generierte Dateien sind nur mit passendem Inventar und Bytevergleich aus der Grenze für handgeschriebene Reviewzeilen ausgenommen.

```sh
npm run verify:resources
npm run check:review
npm run verify:checkout
```

Ein bewusster erneuter Import aus dem alten Quellbestand wird getrennt von Verhaltensänderungen durchgeführt:

```sh
python3 tools/resources/extract.py
node --import tsx tools/resources/literals.ts
node --import tsx tools/resources/catalog.ts
npm run verify:resources
```

Die Extraktion liest den ausdrücklich angegebenen Repositorybestand. Sie führt keinen alten Anwendungscode aus. Vorhandene Referenzblöcke mit abweichenden Bytes werden zurückgewiesen. Neue Fachlogik gehört weiterhin in TypeScript-Module; Änderungen erfolgen nicht im generierten Inventar als verdeckter Ersatz für einen Quellwechsel. Quellen-/Lizenznachweise bei einer neuen Ressource ergänzen und die gesamte Prüfkette wiederholen. Referenzmanifest und Vorgängerartefakt aufbewahren; kein Release wird durch diese Befehle veröffentlicht.

## Auslieferung und Fehler

`/faelle/:caseId/vordrucke` prüft den aktuellen Fallzugriff und liefert eine native Auswahl. Erst der Download lädt einen Vordruck. Die bestehende Auszugsseite verlinkt den Einstieg. Keine alte Großdatei, OCR-Laufzeit oder Vorlagensammlung wird beim Einstieg geladen. Der neue HTTP-Pfad zerlegt keine HTML zur Laufzeit und verwendet `app-slim-delivery.js` nicht.

`/resources/<Hash>/<Dateiname>` ist ein angemeldeter, ausschließlich lesender Zugang zu den ausdrücklich indizierten Dateien. Dateigröße und SHA-256 werden vor dem Senden geprüft. Unbekannte URLs ergeben 404; fehlende, beschädigte oder aus dem Ressourcenverzeichnis herausführende Dateien ergeben 503 mit sichtbarer Meldung und `no-store`. Es gibt keine leere Ersatzdatei und keinen Rückfall auf die alte HTML. Erfolgreiche Antworten enthalten ETag, Dateityp und einen privaten unveränderlichen Cachevertrag.

Die Ressourcengruppe wird komplett mit dem kompilierten Artefakt geliefert, aber bedarfsweise übertragen. Offline-Vorlagenauswahl, portable Auslieferung, vollständige Fachmigration und Vorlagen-/Mappingwechsel sind AP-20/AP-24/AP-26/AP-30; dieser Schritt behauptet dafür keine Abnahme.

## Provenienz und Lizenzen

`assets/resources/licenses/` bewahrt Quellhinweise, Paketnachweise und die vorhandenen Lizenztexte. PDF-lib und Fontkit stimmen als Bibliotheksnutzlast bytegenau mit den gesperrten Paketen überein. Sechs Tesseract-Dateien stimmen mit den offiziellen 5.1.1-npm-Archiven überein. Für Sprachdaten und zahlreiche Vordrucke fehlen bereits im Altbestand vollständige Herkunfts-/Lizenzangaben. Fontkit deklariert MIT, liefert im installierten Paket aber keinen eigenständigen Lizenztext. Diese Lücken stehen ausdrücklich im Inventar und in `OCR-NOTICE.md`; sie sind keine bestätigte Weitergabefreigabe. Die unabhängige menschliche Extraktionsprüfung bleibt gesondert offen.
