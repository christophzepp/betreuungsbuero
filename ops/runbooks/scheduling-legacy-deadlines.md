# Fristen und Warnbestätigungen aus dem Altbestand

## Vor der Übernahme

AP17 braucht dieselbe geprüfte, konsistente AP10-Kopie und dieselbe Fallzuordnung wie der Fallimport. In der Vorschau stehen aktive Fristen als `case-fristen` mit einer stabilen Kennung aus Quellstand, alter Fallkennung und alter Fristkennung. Abgeschlossene Fristen und archivierte Fälle bleiben im alten Fallbestand. Für die Organisation entstehen nur lokale, fallgebundene Fristen. Die Berechtigungen der Betreuungssoftware gelten weiterhin. Die Übernahme erteilt keine Kalenderrechte.

Die Datei zu `--schedule-policy` verbindet die früheren Nutzer mit den bereits geprüften lokalen oder Online-Zugängen des Fallimports. Eine individuelle Zuständigkeit geht vor dem bisherigen Fallinhaber. Ist diese Zuordnung unklar oder fehlt das Fallrecht, stoppt die Übernahme. Prüfe vor Freigabe den zuständigen Zugang, die Vertretung und die Freigabe für lokale Aufgaben im Ziel.

Zeitzone und Arbeitskalender stammen aus `office_json[system_time]` und `calendar_reminder_settings`. Die bisherige Region `BUND` entspricht `DE`. Fehlt einer dieser Datensätze, muss das Büro die fehlenden Angaben ausdrücklich bestätigen. Dazu dient das optionale Objekt `deadlineOffice`. Es kann vorhandene Vorgaben nicht überschreiben. Das folgende Beispiel enthält synthetische Angaben.

```json
{
  "version": 1,
  "actors": {"91": "legacy-local-91"},
  "values": {},
  "attachments": {},
  "deadlineOffice": {
    "timeZone": "Europe/Berlin",
    "region": "DE",
    "workingDays": [1, 2, 3, 4, 5],
    "holidays": []
  }
}
```

Der moderne Warnplan übernimmt die eingetragenen Vorläufe, Uhrzeit und Kritisch-Markierung. Er berücksichtigt die Büroarbeitstage und Schließtage. Die Fälligkeit bleibt unverändert. Fristen aus dem älteren Modell mit `remindDays` behalten ihren einzelnen Vorlauf und den Fälligkeitstag um 08 Uhr. Dieses Modell hatte keine zusätzliche Warnung am vorherigen Arbeitstag. Bestätigungen werden genau dem ursprünglichen Fall, der Frist, Fälligkeit, Warnzeit und Person zugeordnet. Ihre ursprüngliche Bestätigungszeit steht im Archiv. Eine Bestätigung erledigt die Frist nicht.

## Vor der Freigabe klären

* Ungültige oder doppelte Kennungen, unbekannte Zuständigkeiten, fehlende Fälligkeiten, widersprüchliche Warnzeiten und doppelte Bestätigungen sperren die Übernahme. Dasselbe gilt für eine lokale Uhrzeit, die beim Wechsel der Zeitzone fehlt oder zweimal vorkommt.
* Fristen mit Uhrzeit, Serie, unbestätigter Erledigung oder vorhandener Aufgaben- oder Terminkopie benötigen einen gesonderten Abgleich. Bei parallelen Aufgaben vom Typ Frist im selben Fall stoppt die Vorschau ebenfalls. Kopien nicht durch Ändern der Kennung erzwingen.
* Nicht unterstützte Feiertagsregionen, zusätzlich geöffnete Sondertage und Warnpläne mit mehr als zwölf Vorläufen müssen fachlich geprüft werden. Dasselbe gilt für Bestätigungen, die keiner aktiven Warnung entsprechen.
* Bei eindeutig zugeordneten externen Einträgen mit Status `held` oder `review` bleibt ein Konflikt sichtbar. Die betroffene externe Quelle wird deaktiviert und schreibgeschützt. Unklare Verknüpfungen und ausstehende Aktionen verhindern den Import. Erst nach unabhängigem Vergleich mit dem Anbieter über die weitere Synchronisation entscheiden.

Die Vorschau enthält sensible Fachdaten. Sie gehört in die geschützte Prüfumgebung. `apply` vergleicht Quellstand, Fallbestand und Vorschau erneut. Fristen, Bestätigungen und Konfliktstatus werden zusammen geschrieben. Eine Wiederholung derselben Vorschau legt keine weiteren Einträge an. Der Import ist für eine leere Zielorganisation vorgesehen. Für bereits übernommene Daten wird eine gesonderte Bereinigung benötigt.
