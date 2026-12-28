# Historische Dokumentanmerkungen übernehmen

Dieser Nachimport setzt einen bereits bestätigten AP19-Dateiimport voraus. Er liest dessen unveränderten Quellenbestand; er öffnet keine alte Live-Datenbank. Die ursprünglichen Anmerkungskennungen, Autorenangaben, Zusatzfelder und Zeitangaben bleiben im Quellenarchiv erhalten. Eine zusätzliche stabile Zielkennung bindet jede übernommene Anmerkung an genau eine importierte Dateiversion.

Die frühere Anwendung speicherte Anmerkungen nur an der Datei, nicht an einer unveränderlichen Version. Deshalb gibt es keine automatische Zuordnung zur neuesten Fassung. Die Vorschau muss für jede ausgewählte Anmerkung die richtige Version, den historischen Zugang und den Zeitstempel ausdrücklich festlegen. Die originalen Versionskennungen und SHA-256-Werte stehen im bestätigten Dateiimportplan.

## Vorschau

Eine private JSON-Konfiguration enthält ausschließlich `host`, `port`, `user`, `password`, `database` und gegebenenfalls `ssl` für die Ziel-Datenbank. Erforderlich ist deren Eigentümerrolle; die Webrolle ist gesperrt. Der Datenbanklistener muss lokal liegen. Konfiguration, Zuordnung, Vorschau und Ergebnis gehören außerhalb des öffentlichen Programmverzeichnisses. Auf POSIX wird Modus 0600 verlangt; die realen Windows-Dateirechte sind gesondert zu prüfen.

Die Zuordnungsdatei hat dieses Format mit echten, zuvor geprüften Kennungen:

```json
{
  "version": 1,
  "bindings": [
    {
      "legacyId": "ursprüngliche-anmerkungskennung",
      "versionId": "UUID-der-passenden-importierten-Version",
      "actor": "zugeordneter-historischer-Zugang",
      "createdAt": "2026-01-01T12:00:00.000Z"
    }
  ]
}
```

`createdAt` ist eine gültige UTC-Zeit einschließlich drei Millisekundenstellen. Mehrdeutige alte Zeitangaben werden nicht automatisch umgerechnet. Ein Stapel umfasst höchstens 1000 Anmerkungen und 8 MiB Vorschau. Nicht ausgewählte Originalkennungen stehen in `unselectedLegacyIds`; diese Liste sagt nicht, ob eine Kennung in einem früheren Stapel bereits übernommen wurde.

```
npm run migrate:annotations -- prepare EIGENTUEMER.json DATEIIMPORT-SHA256 ZUORDNUNG.json NEUE-VORSCHAU.json
```

Die Vorschau schreibt keine Fachdaten. Sie enthält die Ausgangsrevision, die vollständigen Zielanmerkungen, ursprüngliche Autorenangaben, Prüfsummen der Originalzeilen und einen eigenen SHA-256-Wert. Datei und Version müssen noch vorhanden und freigegeben sein. Normale Kommentare, Flächen und Zeichnungen werden anhand ihrer ursprünglichen Prozentkoordinaten, Farben und Stricharten übertragen. Auch Zeichnungen aus den früheren Formwerkzeugen bleiben Punktfolgen.

Alte Unterschriftsbilder enthielten keine eindeutige relative Höhe. Für sie muss in der Bindung zusätzlich `geometry` mit `type: "signature"`, `x`, `y`, `width`, `height`, `color` und begrenztem PNG-`dataUrl` ausdrücklich festgelegt werden. Eine Änderung der Anmerkungsart ist verboten. Eine ausdrücklich korrigierte Geometrie derselben Art ist auch bei beschädigten Altkoordinaten möglich; `manualGeometry` weist sie im Prüfplan aus. Der ursprüngliche Datensatz bleibt unverändert nachprüfbar. Die Übernahme ist keine neue Signaturfreigabe.

## Bestätigen und nachprüfen

Vor der echten Übernahme eine gemeinsame Sicherung erstellen. Im Büro die Schreibruhe herstellen, die vollständige Vorschau kontrollieren und genau ihren Hash verwenden:

```
npm run migrate:annotations -- apply EIGENTUEMER.json NEUE-VORSCHAU.json VORSCHAU-SHA256 NEUES-ERGEBNIS.json
```

Im gebauten Paket lautet der Einstieg `node ops/file-annotation-import-main.js`. Geprüfte Originalquellen und Versionen werden innerhalb der gesperrten Transaktion erneut verglichen. Änderungen seit der Vorschau, bestehende Anmerkungskennungen oder falsche Zielversionen brechen die gesamte Übernahme ab. Neue Anmerkungen, Historie, Ereignisse, Revision und Importbeleg werden gemeinsam bestätigt. Es werden keine Rechte erteilt, keine Dokumentbytes verändert und keine vorhandenen Anmerkungen überschrieben.

Nach Antwortverlust dieselbe Vorschau mit demselben Hash und einer neuen Ergebnisdatei wiederholen. Ein schon bestätigter Import wird nur wiedererkannt; später bearbeitete oder entfernte Anmerkungen werden dadurch nicht zurückgesetzt. Vorhandene Vorschau-/Ergebnisdateien werden nie überschrieben. Auch ein Fehlversuch kann eine leere reservierte Ergebnisdatei hinterlassen; für einen neuen Versuch einen neuen Ausgabepfad wählen.

Anschließend die alten Originalversionen öffnen, Text und Positionen vergleichen und die gemeinsame Sicherung erneuern. Das neue Importjournal und die Anmerkungshistorie sind Bestandteil der Datenbanksicherung. Ein echter Büro-Cutover oder eine unabhängige visuelle Abnahme ist durch den automatisierten synthetischen Test nicht bestätigt.
