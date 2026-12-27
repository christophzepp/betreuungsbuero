# Betreuungsbüro Sync für Super Productivity

## Einrichten

1. Im Betreuungsbüro online unter **Einstellungen → Kalender, Aufgaben & Kontakte → Super Productivity einrichten** die Plugin-Karte öffnen. Sie ist auch unter **Browser-Erweiterung** erreichbar.
2. **Plugin herunterladen (ZIP)** wählen. Die ZIP-Datei enthält bereits den ausführbaren Einstieg. In Super Productivity ab Version 20.4 unter **Einstellungen → Plugins** direkt die ZIP auswählen und das Plugin aktivieren. Den Quellordner aus GitHub bitte nicht als ZIP packen. Erst der Büroserver verbindet die beiden JavaScript-Dateien.
3. Im Büro **Aufgaben-Token erstellen** wählen. Das persönliche Token erscheint einmal. Ein früheres allgemeines Erweiterungs-Token für dieses Plugin in der Liste widerrufen. Den Zugang für die eigentliche Browser-Erweiterung dabei bestehen lassen.
4. In Super Productivity ein separates, ungeteiltes Projekt anlegen. Über **Büro-Sync** die HTTPS-Adresse des eigenen Büros, das Aufgaben-Token und das Zielprojekt eingeben. **Prüfen und verbinden** fragt die Aufgabenliste ab und importiert offene Einträge. Vor dem ersten Abgleich die Freigabe und die Synchronisation des Zielprojekts prüfen.
5. Mit einer erfundenen Büroaufgabe prüfen, ob Datum und Erledigung auf beiden Seiten ankommen. Bei bereits synchronisiertem Projekt nur einen Rechner für diesen Abgleich einrichten. Ein parallel eingerichteter Feed oder mehrere unabhängige Importe können Dubletten erzeugen.

Die App muss den Büroserver über HTTPS mit gültigem Zertifikat erreichen können. Ohne erreichbaren Server bleiben die bisherigen SP-Aufgaben erhalten. Das Plugin prüft den Zugang erneut bei jeder Abfrage. In den Plugin-Einstellungen lässt er sich aktualisieren und trennen. Im Büro kann das Token jederzeit widerrufen werden. Bereits angelegte Kopien bleiben dabei im Projekt.

## Was wird übertragen?

- Jede Minute, nach Aufgabenänderungen und über **Büro-Sync** werden sichtbare öffentliche Aufgaben geprüft. Private Büroaufgaben bleiben ausgeschlossen. Die Software prüft die aktuellen Fallrechte bei jedem Lese- und Schreibvorgang. Bei abgeschalteten lokalen Aufgaben nimmt sie nur externe Verbindungen auf.
- Bei einer lokalen Aufgabe ohne Fallbezug werden Titel, Datum und Erledigung abgeglichen. Eigene Büroänderungen haben bei zwischenzeitlich geänderten Versionen Vorrang. Eine im Büro erledigte Aufgabe wird in Super Productivity ebenfalls abgehakt. Der Rückweg unterstützt das Abhaken. Zum Wiederöffnen die Büroansicht nutzen.
- Aufgaben mit Fallbezug erhalten einen neutralen Titel. Bei ihnen und bei Aufgaben aus anderen Diensten wird nur das Abhaken zurückgemeldet. Fristen, Wiedervorlagen, Serien und Aufgaben ohne Schreibrecht sind mit 🔒 gekennzeichnet und bleiben schreibgeschützt. Keine Beschreibungen, Anhänge oder Falldokumente werden übertragen.
- Offene Aufgaben werden neu angelegt. In den letzten 14 Tagen erledigte Aufgaben aktualisieren vorhandene Kopien. Verschobene oder archivierte Kopien werden nicht automatisch neu angelegt. Neue Aufgaben, private Notizen und Löschungen aus Super Productivity gehen nie an das Büro.
- Das Token ist auf den Aufgabenabgleich beschränkt. Es liegt im gerätelokalen [Secret-Speicher von Super Productivity](https://github.com/super-productivity/super-productivity/blob/master/docs/plugin-development.md#secret-storage). Dieser Speicher wird nicht synchronisiert und ist lokal nicht gesondert verschlüsselt. Den Zugriff auf das Geräteprofil schützen. Das Plugin speichert im synchronisierten Plugin-Speicher nur Zuordnungen und Versionskennungen. Das Zielprojekt selbst unterliegt den Synchronisationseinstellungen von Super Productivity.

## Alternative mit CalDAV

Wenn nur eine vorhandene Aufgabenliste benötigt wird, lässt sich direkt in Super Productivity [CalDAV Todo einrichten](https://super-productivity.com/docs/how-to/set-up-caldav/). Für Nextcloud die Konto-URL und den Listennamen verwenden. Für den Büro-Feed gilt der Listenname **Betreuungsbüro Aufgaben**. Der Büro-Feed unterstützt nur die Erledigt-Rückmeldung zu gewöhnlichen Aufgaben. Das ZIP wird in diesem Fall nicht benötigt.
