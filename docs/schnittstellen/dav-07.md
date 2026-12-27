# Kalender, Aufgaben und Kontakte in 0.8 verbinden

Im Online-Modus unter **Einstellungen → Kalender, Aufgaben & Kontakte** das passende Konto hinzufügen. Für den ersten Test eine leere Liste und einen erfundenen Eintrag verwenden. Eine persönliche Verbindung bleibt bei der jeweiligen Person. Bei einer Büroverbindung vorher die Freigabe am Ziel prüfen.

## Nextcloud

1. In Nextcloud unter **Persönliche Einstellungen → Sicherheit** ein eigenes [App-Passwort](https://docs.nextcloud.com/server/stable/user_manual/en/files/access_webdav.html) erzeugen. Das Konto braucht Zugriff auf die gewünschten Kalender und Adressbücher. [Nextcloud Tasks](https://github.com/nextcloud/tasks) verwendet CalDAV-Aufgabenlisten.
2. **+ Nextcloud** wählen. HTTPS-Adresse einschließlich Unterordner, etwa `https://cloud.example.org/buero/`, Nextcloud-Benutzernamen und App-Passwort eintragen. Die Software ergänzt [`/remote.php/dav/`](https://docs.nextcloud.com/server/stable/admin_manual/issues/general_troubleshooting.html). Sie erkennt auch vollständige Nextcloud-DAV-Links mit diesem Pfad.
3. **Speichern und Listen wählen** prüft die Anmeldung. Gewünschte Kalender für Termine und Listen für Aufgaben getrennt markieren, dann **Übernehmen**. Eine Liste kann in beiden Bereichen auftauchen, wenn sie beide Typen unterstützt. Für einen reinen Aufgabenabgleich die Terminauswahl leer lassen. Ein neues DAV-Konto wählt keine Liste von selbst aus.
4. Bei **Kontakte** die Adressbücher wählen, automatischen oder manuellen Abgleich festlegen und mit **Übernehmen** speichern. **Jetzt synchronisieren** lädt neue Kontakte zuerst in die Import-Ablage. Dort die Übernahme prüfen. Der Export des Büroadressbuchs in ein externes Ziel ist eine eigene Aktion.
5. Die ausgewählten Ziele und die Vorgaben für neue Einträge prüfen. Für den Test einen Termin mit Uhrzeit und eine Aufgabe mit Datum anlegen und im jeweils richtigen Ziel kontrollieren. Die Aufgabe einmal erledigen und den Status auf beiden Seiten vergleichen. Einträge mit geänderter Version, Serien oder unklarer Zuordnung können eine Prüfung im Synchronisationsprotokoll erfordern.

## Weitere DAV-Server und OpenTodo

**+ CalDAV / CardDAV** erwartet die endgültige HTTPS-Adresse des gemeinsamen DAV-Dienstes. Der Dienst muss Kalender, Aufgabenlisten oder Adressbücher über DAV auffindbar machen. Ein normaler WebDAV-Dateiordner reicht dafür nicht aus. Bei einer fehlgeschlagenen Erkennung zuerst Adresse, Zertifikat, App-Passwort und Freigabe prüfen. Die Anmeldung folgt keinen HTTP-Weiterleitungen.

**+ OpenTodo** zeigt nur Aufgabenlisten. In [OpenTodo](https://open-todo.app/docs/caldav/) unter **Settings → Integrations → Calendars** CalDAV aktivieren und ein App-Passwort anlegen. Beim Erstellen die Darstellung als Aufgaben (VTODO) beibehalten. Bei der Auswahl „Events“ bietet OpenTodo ausschließlich Termine an. Ende-zu-Ende-verschlüsselte OpenTodo-Konten unterstützen CalDAV nicht. Mit der eigenen Serveradresse, Konto-E-Mail und dem App-Passwort verbinden. Die Software ergänzt `/dav/`. Gewünschte Listen auswählen und übernehmen.

In OpenTodo erscheint jedes Projekt als eigene Liste, ebenso der Posteingang. Ein eigenes ungeteiltes Testprojekt auswählen. Bei der Anmeldung das persönliche App-Passwort verwenden. Ein reguläres Anmeldepasswort oder ein REST-Token funktioniert laut [OpenTodo-Anleitung](https://github.com/OpenTodoApp/OpenTodo/blob/main/docs/caldav.md) für diesen Zugang nicht. Eine zusätzliche Übertragung derselben Aufgaben als Termine in OpenTodo kann doppelte Einträge im Arbeitskalender erzeugen.

## Super Productivity

Über **Super Productivity einrichten** das [Plugin und ein eigenes Aufgaben-Token](../../Super-Productivity-Plugin/README.md) beziehen. Das Plugin übernimmt sichtbare öffentliche Büroaufgaben in ein ausgewähltes Projekt. Der Zugang kann unter **Browser-Erweiterung** einzeln widerrufen werden. Als Alternative kann Super Productivity über [CalDAV Todo](https://super-productivity.com/docs/how-to/set-up-caldav/) direkt eine bereits vorhandene Aufgabenliste der Nextcloud abrufen. Eine Aufgabenliste nur über einen Weg ins gleiche Projekt importieren.

## Büroaufgaben mit vdirsyncer lesen

[vdirsyncer](https://vdirsyncer.pimutils.org/en/stable/tutorial.html) ist ein Synchronisationsprogramm. Für gemeinsam bearbeitete Kalender und Adressbücher dieselben CalDAV- und CardDAV-Sammlungen der Nextcloud in beiden Programmen auswählen. Je Programm ein eigenes App-Passwort verwenden.

Für eine **lokale Lesekopie der Büroaufgaben** gibt es einen direkten Zugang. Ein Administrator öffnet **Aufgaben-Feed (CalDAV) → Mit vdirsyncer lesen → Lesezugang für vdirsyncer anlegen**. Die angezeigte HTTPS-Adresse und das einmal angezeigte Passwort sicher übernehmen. Pro Gerät einen Zugang verwenden und bei Verlust in der Liste widerrufen.

Der Zugang liefert offene sowie in den letzten 14 Tagen aktualisierte erledigte Büroaufgaben einschließlich Fristen im Rahmen der Berechtigungen. Private Aufgaben und Demodaten bleiben ausgeschlossen. Fallbezogene Einträge erhalten neutrale Texte. Der Zugang erlaubt keine Änderungen am Bürobestand. Die lokale Lesekopie ist keine dauerhafte Sicherung.

Für einen ersten Versuch ein leeres privates Zielverzeichnis anlegen und das folgende [Konfigurationsbeispiel](https://vdirsyncer.pimutils.org/en/stable/config.html) in einer eigenen, nur für das Benutzerkonto lesbaren Datei speichern. Adresse und Passwort ersetzen. Bei einer bestehenden Konfiguration den Abschnitt `[general]` nur einmal verwenden.

```ini
[general]
status_path = "~/.local/state/vdirsyncer/"

[pair office]
a = "dav"
b = "local"
collections = null
partial_sync = "ignore"

[storage dav]
type = "caldav"
url = "https://buero.example.org/dav-feed/readonly/"
username = "buero"
password = "<Passwort des Lesezugangs>"
read_only = true
item_types = ["VTODO"]

[storage local]
type = "filesystem"
path = "~/.local/share/vdirsyncer/buero-aufgaben/"
fileext = ".ics"
```

Bei einer als `~/.config/vdirsyncer/buero.conf` angelegten Datei den Abruf wie folgt prüfen.

```sh
mkdir -p -m 700 ~/.local/share/vdirsyncer/buero-aufgaben
chmod 600 ~/.config/vdirsyncer/buero.conf
vdirsyncer -c ~/.config/vdirsyncer/buero.conf discover office
vdirsyncer -c ~/.config/vdirsyncer/buero.conf sync office
```

Nach einer Änderung in der Bürosoftware `sync office` erneut ausführen und die betreffende ICS-Datei prüfen. Beim Widerruf bleiben bereits abgerufene Kopien auf dem Gerät erhalten.

## Lokale Prüfungen ohne Produktivkonto

```sh
node --test server/tests/dav-connections.test.cjs
node --test server/tests/sp-plugin-*.test.cjs
node server/scripts/qa-dav-connections.cjs
node server/scripts/qa-sp-plugin.cjs
node server/scripts/qa-vdirsyncer.cjs
```

Die Browserprüfungen benötigen Playwright mit Chromium. Der Plugin-Test lädt die erzeugte ZIP-Datei von einer lokalen Testinstanz und simuliert das Plugin-API von Super Productivity. Der letzte Test startet eine lokale Testinstanz und benötigt das Programm `vdirsyncer` im Suchpfad oder den Pfad zur ausführbaren Datei über `VDIRSYNCER_BIN`.
