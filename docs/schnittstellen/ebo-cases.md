# Fallzuordnung, Fristen und Wiedervorlagen im eBO-Postfach

## Eingehende Nachrichten zuordnen

Beim ersten Import prüft der Büroserver die strukturierten Angaben der XJustiz-Nachricht. Er ordnet einen Eingang nur dann zu, wenn genau eine passende aktive Akte übrig bleibt und der angemeldete Benutzer sie lesen und bearbeiten darf. Das Postfach zeigt die verwendete Zuordnungsregel an.

| Hinweis im Eingang | Prüfung |
| --- | --- |
| Eigenes Aktenzeichen | Das Empfängerzeichen des Eingangs stimmt vollständig mit einer gespeicherten Aktennummer überein. |
| Gericht und Aktenzeichen | Das Absenderzeichen stimmt mit der Aktennummer überein und die Gerichtsbezeichnung mit dem Gericht der Akte. Ein vorhandener Gerichtscode wird über die lokale Gerichtsliste aufgelöst. |
| Bezug auf ein vorbereitetes Paket | Die Nachrichten-ID passt zu einem eigenen vorbereiteten Paket mit bearbeitbarer Akte. Die Gegenstelle muss über SAFE-ID, Gerichtskennung oder übereinstimmenden Namen passen. Vorhandene widersprüchliche Kennungen verhindern die Zuordnung. |

Der Abgleich ignoriert Großschreibung, überzählige Zwischenräume und Leerzeichen am Schrägstrich. Er berücksichtigt die Aktennummer der Fallliste und der Betreuungsstammdaten. Namen von Betreuten, Betreff, freie Texte, Dateinamen und Textfragmente lösen keine Zuordnung aus. Die Angaben aus dem Import sind ungeprüft. Ein passender Bezug belegt weder die Identität des Absenders noch eine Zustellung.

Bei widersprüchlichen Treffern, einem abweichenden bekannten Empfänger, einer an ein Gericht gerichteten Nachricht, fehlenden Anlagen oder einem Testeingang bleibt die automatische Zuordnung aus. Auch archivierte und nicht zugängliche Akten mit gleicher Nummer zählen bei der Eindeutigkeitsprüfung. Die Oberfläche nennt keine fremden Akten und erklärt einen fehlenden Treffer nur allgemein.

Bereits importierte freie Eingänge lassen sich mit **Automatisch zuordnen** erneut prüfen. Eine vorhandene Zuordnung bleibt bei einem erneuten Import erhalten. Änderungen an der Fallzuordnung erfolgen über die Fallauswahl und **Zuordnen**. Nach der Ablage von Anlagen, einer verknüpften eEB-Antwort oder dem Anlegen von Fristen oder Wiedervorlagen schützt die App die bestehenden Bezüge vor einem Fallwechsel. Die reine Fallzuordnung kopiert keine Anlagen in die Akte.

## Frist oder Wiedervorlage anlegen

1. Einen zugeordneten Eingang oder ein vorbereitetes Paket öffnen. Die Fallakte und das Schriftstück prüfen.
2. **Fristen und Wiedervorlagen** öffnen. Bereits verknüpfte Einträge samt Erledigungsstatus sind hier sichtbar, soweit die Rechte dies erlauben.
3. **Frist anlegen** oder **Wiedervorlage anlegen** auswählen. Einen knappen Titel und den geprüften Termin eingeben. Die Uhrzeit ist optional. Bei einer Frist zusätzlich die Vorwarnungen und deren Uhrzeit wählen. Am Fristtag muss die Erinnerung spätestens zur Frist erfolgen.
4. Speichern und die angezeigte Akte, den Titel und den Termin ausdrücklich bestätigen. Abbrechen verwirft den Speichervorgang.

Der Import berechnet keine Frist. Die Eingabefelder für Datum und Titel starten leer. In Labornachrichten ist die Funktion gesperrt. Der Titel wird für weitere Berechtigte sichtbar. Die App übernimmt keinen Nachrichtenbetreff, Text oder Anhang automatisch in den Kalender oder eine Aufgabe.

- Eine Frist verwendet die vorhandene Fristenverwaltung mit lokaler Kalenderverknüpfung, Aktenvermerk und Erinnerungsdienst. Zuständig ist zunächst die anlegende Person. Vorbelegt sind sieben Tage vorher, der Vortag und der Fristtag um 08:00 Uhr. Für Hinweise gelten die vorhandenen Kalender- und Benachrichtigungseinstellungen.
- Eine Wiedervorlage ist eine lokale Aufgabe vom Typ `followup`. Die Aufgabenverwaltung dient dem Bearbeiten und Erledigen.
- Beide Aktionen setzen Schreibrecht in der aktiven Akte voraus. Eine Frist benötigt zusätzlich die Menürechte für Kalender und Fristen, eine Wiedervorlage das Aufgabenrecht. Ist das jeweilige lokale Speicherziel deaktiviert, wird die Anlage blockiert. Die Aktion aus dem Postfach erzeugt keinen externen Synchronisierungsauftrag.

## Technische Einbindung

Der modulinterne HTTP-Zugriff erfordert die Online-Sitzung, die eBO-Benutzerkennung und die aktuelle Nachrichtenrevision. Alle Pfade sind relativ zu `/api/ebo`.

| Methode und Pfad | Wirkung |
| --- | --- |
| `POST /messages/:id/match` | Prüft einen freien Eingang anhand von `revision` und liefert `matched` und `message`. |
| `GET /messages/:id/plan?revision=…` | Liefert die zugehörigen Einträge, Aktenanzeige, Berechtigungen und verfügbaren lokalen Ziele. |
| `POST /messages/:id/plan` | Benötigt `caseId`, `revision`, `kind` mit `deadline` oder `followup`, `title`, `dueDate` im Format YYYY-MM-DD und `confirm: true`. `dueTime` ist optional. Für Fristen sind `warningDays` und `warningTime` möglich. Zeitangaben verwenden HH:MM. |

Die Transaktion prüft den aktuellen Zugriff, die Aktenbindung und gegebenenfalls die Bearbeitungssperre erneut. Die lokale Nachrichten-ID bleibt an der Frist oder Aufgabe als Quellenbezug erhalten. Gleiche Art, gleicher normalisierter Titel, gleiches Datum und gleiche Zeit an derselben Nachricht ergeben einen vorhandenen Eintrag. Auch erledigte Einträge werden bei einer Wiederholung nicht neu angelegt. Änderungen an Vorwarnungen einer vorhandenen Frist erfolgen in der Fristenverwaltung.

Eine **portable Fallsicherung** enthält die fachlichen Einträge und deren Verknüpfungen. Das private eBO-Postfach ist davon getrennt. Für die Wiederherstellung der Nachrichten wird die vollständige Serversicherung mit den zugehörigen Schlüsseln benötigt. Bei einem Wechsel auf eine Installation mit anderen Benutzerkonten die Zuständigkeiten prüfen.

Die automatisierten Tests laufen in einem eigenen temporären Verzeichnis mit synthetischen Konten und Akten. Der Wiederherstellungstest verwendet eine zweite Datenbank.

```sh
node --test server/tests/ebo-cases.test.cjs
```
