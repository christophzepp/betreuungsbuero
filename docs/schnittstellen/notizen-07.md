# Schreiben, Notizen sichern und von Hand importieren in 0.8

## Editor für alle Module wählen

Unter **Einstellungen → Darstellung & Bedienung → Texteditor für alle Module** einmal **Rich-Text** oder **Markdown** wählen. Mobil ist die Wahl auch im Benutzermenü verfügbar. Die Anwendung bestätigt die Speicherung. Die Wahl gehört zum eigenen Konto und wird bei der Anmeldung auf einem anderen Gerät übernommen. Sie gilt im lokalen und im Online-Modus. Ohne Server bleibt sie in diesem Browser, im Demomodus nur in der laufenden Demo.

Ohne persönliche Wahl öffnen sich die bisherigen Eingabefelder wie gewohnt. Neu angelegte Aktennotizen starten dann in Markdown. In einzelnen längeren Texten kann man die Ansicht für die aktuelle Bearbeitung wechseln. Die zentrale Vorgabe bleibt dabei unverändert.

| Arbeitsbereich | Verhalten beim Speichern |
| --- | --- |
| Falldokumentation und Schnellnotiz | Formatierung und lesbarer Text bleiben zusammen gespeichert. Rohnotizen werden getrennt geführt. Alte Klartexte bleiben beim bloßen Öffnen unverändert. |
| Freidokument, Briefe, E-Mails und Signaturen | Die bisherigen HTML-Felder bleiben erhalten. Markdown wird bei der Eingabe in formatierten Inhalt umgesetzt. Für eingebettete Bilder, Tabellen, Signaturen und besondere Formate stehen geschützte Marken. Zum Ändern dieser Elemente auf Rich-Text wechseln. |
| Mehrzeilige Berichtsfelder | Die Anwendung hält die Formatierung ergänzend zum Feldwert vor. Die eigene Berichtsdruckansicht verwendet sie, wenn sie zum aktuellen Text passt. Amtliche PDF-Formularfelder bleiben an die Vorgaben des jeweiligen Formulars gebunden. |
| Kalender, Aufgaben, Fristen, Wiedervorlagen, Adressbuch und weitere reine Textfelder | Der gewählte Editor liefert lesbaren Klartext mit Absätzen und Listenzeichen. Fettdruck und Kursivschrift gehen beim Speichern in diesen Feldern verloren. |
| Chat | Die gewählte Eingabeart gilt auch für Nachrichten. Enter sendet, Umschalt+Enter bricht die Zeile um. Der vorhandene Nachrichtenkanal erhält Text. |

Titel, Geldbeträge, Kontodaten, Datumslisten, Vorlagen für technische Anweisungen, Auswahlwerte, Erkennungsdaten und schreibgeschützte Felder behalten ihre spezialisierten Eingaben. Eingefügtes HTML wird im Markdown-Editor als Text behandelt. Falls eine vorhandene E-Mail fremde Bilder oder nicht sicher konvertierbare Inhalte enthält, bleibt die Rich-Text-Ansicht mit einem Hinweis geöffnet.

## Persönliche Notizsicherung einrichten

Zuerst mit einer erfundenen Aktennotiz und einem privaten Ziel prüfen. Im Online-Modus **Einstellungen → Notizsicherung** öffnen. Das Konto braucht Rechte für eigene Zugangsdaten, Fallansicht und Fallbearbeitung. Für jede Übertragung wird zusätzlich das aktuelle Schreibrecht an der konkreten Akte geprüft. Die Anwendung speichert die persönlichen Zugangsdaten verschlüsselt auf dem Büroserver.

### Nextcloud Notes

1. Die Notes-App mit der [Notes-API ab Version 1.2](https://github.com/nextcloud/notes/blob/main/docs/api/v1.md) aktivieren. Den Ordner für Notizen und die Kategorie `Betreuungsbuero` einschließlich übergeordneter Freigaben prüfen. Die API weist Freigaben eines leeren Ziels nicht zuverlässig aus.
2. Unter **Nextcloud Notes** die HTTPS-Basisadresse der Nextcloud eintragen, beispielsweise `https://cloud.example.org/buero`. Benutzernamen und eigenes App-Passwort hinzufügen. Diese Verbindung ist unabhängig von der [Auswahl der DAV-Listen](dav-07.md).
3. **Verbindung testen** und **Speichern** wählen. Der Kontostandard für Sicherungen ist die Kategorie `Betreuungsbuero`. Für einzelne Fälle lassen sich andere Kategorien auswählen.

Eine Notiz erhält in Nextcloud einen neutralen Titel mit einer zufälligen Zuordnung. Der Abgleich prüft Inhalt und Version vor dem Aktualisieren und liest das Ergebnis zurück. Bitte die Zuordnung im Titel erhalten.

### Joplin

1. In Joplin Desktop ein privates Notizbuch anlegen und den Web Clipper aktivieren. Port und Token dort ablesen. Die Anbindung verwendet die [Joplin Data API](https://joplinapp.org/help/api/references/rest_api/).
2. Die Adresse muss **vom Büroserver** erreichbar sein. Bei einer gemeinsamen lokalen Installation ist das meist `http://127.0.0.1:41184`. HTTP wird ausschließlich auf dem eigenen Rechner an den Clipper-Ports 41184 bis 41194 akzeptiert. In Docker zeigt diese Adresse in den Container. Ein Clipper auf dem Arbeitsplatz-PC ist dort über diese Adresse unerreichbar. Den Clipper nicht öffentlich freigeben. Bei getrennten Geräten einen geschützten HTTPS-Zugang im eigenen Netz verwenden und die Protokollierung von Token-URLs vermeiden.
3. Token eintragen, **Notizbücher laden** wählen, ein privates Ziel auswählen, testen und speichern. Joplin Desktop muss für die Sicherung laufen.

Joplin legt für jede neue Fassung eine eigene Notiz an. Ein erneuter Versuch mit demselben Inhalt und derselben Zuordnung prüft die vorhandene Fassung. Die Büroanwendung überschreibt dort keine vorhandene Fassung.

### Private Netzadressen

Für einen internen HTTPS-Dienst kann die Administration in der Serverumgebung `NOTE_BACKUP_LAN_HOSTS` setzen, z. B. `cloud.intern,notizen.intern:8443`. Nur konkrete Hostnamen und gegebenenfalls den vom Standard abweichenden Port angeben. Ein gültiges Zertifikat bleibt nötig. Änderungen der Containerumgebung erfordern eine Neuerstellung des Anwendungscontainers. Diese Einstellung gilt für die Notizdienste einschließlich des manuellen Abrufs.

## Ein privates Notizbuch mit einer Fallakte verbinden

1. Den gewünschten Fall öffnen und in **Falldokumentation → Notizbücher** den Dienst **Joplin** oder **Nextcloud Notes** wählen. Die persönliche Zuordnung ist je Dienst und Fall getrennt. Auch beide Dienste lassen sich parallel nutzen.
2. **Ordner laden** wählen. Bei Joplin ein vorhandenes privates Notizbuch auswählen. Bei Nextcloud eine bestehende Kategorie auswählen oder unter **Oder neue private Kategorie** zum Beispiel `Büro/Fall 017` eintragen. Das Zeichen `/` trennt Unterordner. Die Liste enthält Kategorien mit Notizen. Eine neue Kategorie entsteht bei der ersten Sicherung. Bei einem leeren Ordner den exakten Pfad eintragen.
3. Ordner und Fall prüfen, **Mit Fall verbinden** wählen und bestätigen. Die Zuordnung allein überträgt keinen Notiztext. Erst die Freigabe einer Aktennotiz startet deren Sicherung.

Für jeden Fall empfiehlt sich ein eigener privater Ordner mit neutralem Kürzel. Pro Person und Dienst darf ein Ordner nur einem Fall zugeordnet sein. Der Kontostandard bleibt für Sicherungen ohne Fallzuordnung verfügbar, solange ihn kein Fall exklusiv beansprucht. Ein bereits für Sicherungen anderer Fälle verwendeter Standardordner lässt sich keinem einzelnen Fall zuweisen. Ältere externe Kopien können auch nach dem Lösen einer Verknüpfung noch im Ordner liegen. Vor einer neuen Zuordnung den Inhalt prüfen.

**Ordner wechseln** und **Zuordnung lösen** beenden die bisherigen Sicherungsverknüpfungen und Automatiken für diesen Fall, diesen Dienst und das eigene Konto. Vorhandene externe Notizen bleiben am alten Ort. Nach einem Wechsel die gewünschten Sicherungen einzeln erneut freigeben. Änderungen von Serveradresse, Benutzernamen oder Joplin-Standardnotizbuch sowie das Trennen des Dienstes lösen alle persönlichen Zuordnungen dieses Dienstes. Das Erneuern eines Passworts oder Tokens am selben Ziel erhält sie.

Joplin identifiziert ein Notizbuch anhand seiner Kennung. Nextcloud verwendet den Kategoriepfad. Nach einer Umbenennung in Nextcloud bitte vor der nächsten Sicherung den neuen Pfad auswählen. Ein alter Pfad kann bei der nächsten Neuanlage erneut entstehen. Die [Notes-API](https://github.com/nextcloud/notes/blob/main/docs/api/v1.md) meldet den Freigabestatus leerer Ordner und übergeordneter Pfade nicht zuverlässig. Die Freigaben deshalb vorab in Nextcloud prüfen.

## Eine externe Notiz von Hand übernehmen

1. In der gewünschten Akte unter **Falldokumentation → Notizbücher** den verbundenen Dienst öffnen. Über **Notizen laden** erscheint die Liste der Titel und Änderungszeiten aus dem gewählten Ordner. Unterordner werden getrennt behandelt.
2. **Notiz auswählen** und **Vorschau** wählen. Erst jetzt wird der einzelne Text abgerufen. Der Server prüft erneut die Fallrechte und die Zuordnung zum Ordner. Der Import ist auf Markdown-Text bis 1 MiB beschränkt. Eingebettete Medien und lokale Dateiverweise werden abgewiesen. Joplin-Aufgaben und Konfliktfassungen bleiben außen vor.
3. Nach der Prüfung **Als neuen Eintrag übernehmen** wählen. Der Titel wird zum Vorgang. Inhalt, Datum und Kontaktart im Entwurf prüfen und erst dann **Speichern** wählen. Die Anwendung prüft im geladenen Fall auf gleiche Inhalte und bereits übernommene Fassungen. Beim Speichern prüft der Server zusätzlich, ob die Fassung aus diesem persönlichen Dienstkonto inzwischen bereits übernommen wurde, etwa aus einem zweiten Fenster. Eine geänderte Fassung derselben Quelle kann nach Bestätigung als weiterer Eintrag übernommen werden.

Für andere Programme unter **Notizbücher → Datei** eine einzelne UTF-8-Datei mit der Endung `.md`, `.markdown` oder `.txt` bis 1 MiB wählen. Die Vorschau entsteht auf dem Gerät. Anschließend den Entwurf wie oben prüfen und speichern. Für diesen Weg ist kein externes Notizkonto erforderlich.

**Der manuelle Import erstellt eine unabhängige Kopie.** Die Vorschau verändert die Akte nicht. Änderungen und Löschungen beim Anbieter werden nie automatisch in die Akte übernommen. Die Herkunftsmerkmale zur Erkennung von Wiederholungen enthalten weder Zugangsdaten noch eine Anbieteradresse. Die verschlüsselten persönlichen Ordnerzuordnungen sind Teil der SQLite-Vollsicherung und werden bei einer Fallübergabe ausgelassen.

## Eine Aktennotiz sichern

1. Die Notiz speichern und in **Falldokumentation** öffnen. Über **Notizen** lässt sich die Liste eingrenzen.
2. **Notiz sichern** öffnen. Ziel, Titel und den vollständigen Markdown-Text in der Vorschau prüfen. Der Text selbst kann personenbezogene Angaben enthalten. Der Server fügt keine Stammdaten, Aktenzeichen, Kontaktfelder, Rohnotizen oder Anhänge hinzu. Er erlaubt höchstens 1 MiB pro Text und sperrt eingebettete Medien sowie lokale Dateilinks.
3. Für eine Einzelkopie **Jetzt sichern** wählen. Für laufende Aktualisierungen vorher **Meine späteren Änderungen automatisch sichern** aktivieren. Die Freigabe gilt nur für diesen Eintrag und dieses Ziel. Die Hintergrundprüfung läuft alle 30 Sekunden. Änderungen einer anderen Person pausieren die Automatik. Der letzte bestätigte Zeitpunkt steht beim Ziel.
4. Eine unbestätigte Übertragung zuerst beim Anbieter prüfen. **Jetzt sichern** gleicht den vorhandenen Stand ab. Bei einem Konflikt beide Fassungen vergleichen. **Zuordnung lösen** beendet nach Bestätigung die bisherige Verknüpfung. Erst ein neuer Klick auf **Jetzt sichern** erstellt eine separate Kopie.

Die Sicherung läuft ausschließlich von der Büroanwendung zum Ziel. Ein Löschen im Büro entfernt keine externe Kopie. Ebenso bleiben Kopien beim Trennen eines Kontos oder Beenden der Automatik erhalten. Für die Wiederherstellung einzelner Texte die geprüfte Fassung manuell als neue Notiz übernehmen. Für Datenbank, Dokumente, Fallrechte und übrige Bürodaten bleibt die Gesamtsicherung erforderlich.

## Prüfung im Entwicklungsprojekt

```sh
npm ci --prefix server/frontend/notes --ignore-scripts
node server/scripts/build-notes.cjs --check
node --test server/tests/notes-*.test.cjs server/tests/text-editor-user-prefs.test.cjs
node server/scripts/qa-rich-adapter.cjs
node server/scripts/qa-global-editor.cjs
node server/scripts/qa-notes.cjs
node server/scripts/qa-notebooks.cjs
```

Der Browsercode ist in der 0.8-HTML eingebettet. Nach Änderungen an den Editorquellen mit `node server/scripts/build-notes.cjs` neu bauen. Die Browserprüfungen benötigen Playwright mit Chromium und WebKit. Die automatisierten Anbietertests verwenden synthetische Antworten.
