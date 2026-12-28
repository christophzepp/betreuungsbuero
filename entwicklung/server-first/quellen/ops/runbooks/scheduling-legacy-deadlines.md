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

## Fristen mit vorgegebener Uhrzeit

Eine ausdrücklich gesetzte `dueTime` im Format `HH:mm` wird als `endTime` am Fälligkeitstag in der Bürozeitzone übernommen. Eine leere Zeit lässt die Frist auf dem Kalendertag. `allDay` beschreibt bei Fristen den Tagesbezug. Die Uhrzeit ist ein einzelner Fälligkeitszeitpunkt. Ein Zeitblock entsteht nur auf ausdrücklichen Wunsch. Die Warnzeit bleibt unabhängig. Bei frühen Fristzeiten den Warnplan prüfen.

Die Ansichten für Fristen und Aufgaben in der Arbeitsmappe führen die Uhrzeit getrennt. iCalendar und CalDAV verwenden für einzelne Fristen `VTODO` mit `DUE` als Datum oder als genauem UTC-Zeitpunkt. Bei einem früheren Beginndatum beginnt der Zeitraum um Mitternacht in der gewählten Zeitzone. Eine beim Anbieter veränderte Fälligkeit bleibt im Vergleich geschützt. Die Darstellung in einem externen Arbeitskalender als freier Termin bedarf einer separaten Freigabe und Geräteprüfung.

## Vor der Freigabe klären

* Ungültige oder doppelte Kennungen, unbekannte Zuständigkeiten, fehlende Fälligkeiten, widersprüchliche Warnzeiten und doppelte Bestätigungen sperren die Übernahme. Dasselbe gilt für eine lokale Uhrzeit, die beim Wechsel der Zeitzone fehlt oder zweimal vorkommt.
* Fristen mit Serie, unbestätigter Erledigung oder vorhandener Aufgaben- oder Terminkopie benötigen einen gesonderten Abgleich. Bei parallelen Aufgaben vom Typ Frist im selben Fall stoppt die Vorschau ebenfalls. Kopien nicht durch Ändern der Kennung erzwingen.
* Nicht unterstützte Feiertagsregionen, zusätzlich geöffnete Sondertage und Warnpläne mit mehr als zwölf Vorläufen müssen fachlich geprüft werden. Dasselbe gilt für Bestätigungen, die keiner aktiven Warnung entsprechen.
* Bei eindeutig zugeordneten externen Einträgen mit Status `held` oder `review` bleibt ein Konflikt sichtbar. Die betroffene externe Quelle wird deaktiviert und schreibgeschützt. Unklare Verknüpfungen und ausstehende Aktionen verhindern den Import. Erst nach unabhängigem Vergleich mit dem Anbieter über die weitere Synchronisation entscheiden.

Die Vorschau enthält sensible Fachdaten. Sie gehört in die geschützte Prüfumgebung. `apply` vergleicht Quellstand, Fallbestand und Vorschau erneut. Fristen, Bestätigungen und Konfliktstatus werden zusammen geschrieben. Eine Wiederholung derselben Vorschau legt keine weiteren Einträge an. Der Import ist für eine leere Zielorganisation vorgesehen. Für bereits übernommene Daten wird eine gesonderte Bereinigung benötigt.

## Fristenserien mit Uhrzeit

Für eine Serie den Beginn als Kalendertag eintragen und die Uhrzeit ausschließlich bei der Fälligkeit angeben. Ein Enddatum oder eine Anzahl begrenzt die Serie. Die iCalendar-Datei und der ausdrücklich ausgelöste Versand an eine CalDAV-Aufgabenliste verwenden dieselbe Kennung. Der Tagesbeginn um Mitternacht verankert die Wiederholung im Kalender. Es entsteht kein Belegttermin. Interne Fristwarnungen bleiben im Büro.

Bei der Zeitumstellung kann sich die Dauer zwischen Tagesbeginn und Fälligkeit ändern. Der Export ergänzt betroffene Vorkommen als Ausnahmen mit exaktem UTC-Zeitpunkt. Die Zuordnung bezieht sich weiterhin auf den ursprünglichen Beginn. Verschiebungen, Erledigungen und Streichungen haben Vorrang. Grundlage sind [RFC 5545 zur Fälligkeit](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.2.3) und [die Regeln zur Dauer einer Serie](https://www.rfc-editor.org/rfc/rfc5545#section-3.8.5.3).

Der Versand bricht vor der ersten Schreibanfrage ab, wenn der Tagesbeginn uneindeutig ist oder die Fälligkeit nicht danach liegt. Das betrifft zum Beispiel Mitternacht am selben Tag. Ebenfalls ausgeschlossen sind ein offenes Serienende, mehr als 2.000 Vorkommen, die spätere doppelte Ortszeit als erste Fälligkeit, abweichende Zeitwahl bei einer Ausnahme, gemischte Fälligkeitsarten, einzelne Minutenerinnerungen in einer offenen Serie und Ausgaben über 1 MiB. Es gilt zusätzlich die bestehende Grenze für die Zeitzonenausgabe. In solchen Fällen die Fristen einzeln prüfen. Eine verlorene Antwort zuerst mit dem Anbieter abgleichen. Externe Änderungen an einer Serie lassen sich weiterhin nur beim Anbieter prüfen.
