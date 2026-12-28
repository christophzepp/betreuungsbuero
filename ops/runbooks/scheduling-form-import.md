# Lokale Ganztagstermine und Aufgaben aus dem alten Formular

Für den Kalenderimport kann die Datei zu `--schedule-policy` zusätzlich eine Liste `legacyFormIds` enthalten. Jede Kennung setzt sich aus Tabellenname und ursprünglicher ID zusammen. Das folgende Beispiel verwendet synthetische Kennungen.

```json
{
  "version": 1,
  "actors": {"91": "legacy-local-91"},
  "values": {},
  "attachments": {},
  "legacyFormIds": ["calendar_events:1", "todos:1"]
}
```

Wähle ausschließlich lokale Zeilen, die mit dem alten Formular aus Block 0293 gespeichert wurden. Die Auswahl ist Bestandteil der Vorschau und ihrer Prüfsumme. Sie muss bei der Übernahme identisch sein. Doppelte, fehlende und bereits unter `values` zugeordnete Kennungen werden abgewiesen. Dasselbe gilt für verbundene Kalenderkonten.

Ein Termin vom 29. März 2026 mit `start_at` gleich `2026-03-29T00:00:00` und `end_at` gleich `2026-03-30T00:00:00` belegt im neuen Kalender nur den 29. März. Die alte Form speicherte das Ende exklusiv. Für eine Aufgabe bleibt der 30. März als Fälligkeit erhalten. Die Berechnung verwendet Kalendertage und bleibt beim Wechsel zur Sommerzeit stabil. Reine Datumsangaben ohne Uhrzeit behalten außerhalb der Liste die bisherige inklusive Bedeutung.

Ein fehlendes `count` bei einer Regel mit `freq`, `interval` und `until` bedeutet keine Begrenzung durch die Anzahl. Das Enddatum gilt weiterhin. Serien am Monatsende ab Tag 29 und jährlich am Schalttag können im alten Kalender andere Folgetage haben. Die Formularübernahme verlangt dafür einen ausdrücklich geprüften Zielwert unter `values`. Prüfe vorab die betroffenen Termine und Fälligkeiten. Dasselbe gilt für Uhrzeiten abseits von Mitternacht, Zeitzonen und Erinnerungen.

Bei wiederkehrenden Aufgaben müssen Start und Fälligkeit für diese Übernahme auf denselben Tag fallen. Die alte Anwendung berechnet die nächste Aufgabe ab der Fälligkeit. Der neue Kalender verwendet den Starttag. Bei fehlenden oder verschiedenen Tagen ist eine Einzelzuordnung nötig. Die ursprünglichen Quelldaten bleiben im Importarchiv erhalten.

## Einzelzuordnung prüfen

Die Prüfungen für Monatsende, Schalttag und wiederkehrende Aufgaben gelten auch für reine Datumsangaben außerhalb von `legacyFormIds` und für Regeln mit `count`. Bei `SCHEDULING_IMPORT_EXPLICIT_RECURRENCE_MAPPING` vergleiche die tatsächlichen Folgetermine mit dem geplanten Ziel. Eine monatliche Serie ab dem 31. Januar 2026 kann im alten Kalender am 3. März weitergehen. Im neuen Kalender wäre der 31. März der nächste Termin.

Der Import übernimmt `normal` und `high` direkt. Bei fehlender oder leerer Priorität gilt weiterhin `normal`. Andere Werte wie `low` führen zu `SCHEDULING_IMPORT_EXPLICIT_PRIORITY_MAPPING`. Lege die Zielpriorität für jede betroffene Zeile ausdrücklich fest.

Entferne für eine Einzelzuordnung die betreffende Kennung aus `legacyFormIds` und hinterlege unter derselben Kennung in `values` den vollständigen geprüften Zieleintrag. Beachte dabei insbesondere Sichtbarkeit, Fallbezug und Anhänge. Prüfe die Benutzerzuordnung in `actors`. Eine Einzelzuordnung erteilt keine Zugriffsrechte.

Die Vorschau prüft die aktiven Erinnerungen und späteren Zeitumstellungen bei begrenzten Serien bis zum Ende. Bei mehr als 10.000 Vorkommen muss die Serie geteilt werden. Bei unbegrenzten Serien umfasst die Vorprüfung ab dem Beginn achtmal 366 Tage. Die Anzeige und der Erinnerungsdienst prüfen später angeforderte Zeiträume erneut.

In `Europe/Berlin` existiert der 29. März 2026 um 02:30 Uhr nicht. Wähle für die Erinnerung eine gültige Ortszeit. Ein späterer Serientermin mit nicht existierender Ortszeit wird übersprungen und verbraucht keinen Zähler. Am 25. Oktober 2026 kommt 02:30 Uhr zweimal vor. Wähle für `disambiguation` ausdrücklich `earlier` oder `later`. Erzeuge nach jeder Änderung eine neue Vorschau und verwende für die Übernahme deren Prüfsumme.
