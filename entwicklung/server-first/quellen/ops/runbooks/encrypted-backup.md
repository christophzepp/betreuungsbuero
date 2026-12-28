# Verschlüsselte externe Sicherung und Schlüsselrettung

Arbeitsstand 09.10.2026. Die Befehle sind auch im kompilierten Programmpaket enthalten. Sie verändern keine produktive Installation von selbst. Der bisherige gemeinsame Datenbank-/Dateischnappschuss bleibt der Ausgangspunkt.

## Sicherung und Wiederherstellung

1. Mit `backup create` einen konsistenten lokalen Schnappschuss erstellen und mit `backup verify` prüfen. Dieser lokale Ausgangsstand bleibt unverschlüsselt und benötigt geschützten lokalen Speicher.
2. `backup seal` mit einer privaten JSON-Konfiguration ausführen: `archive` (lokaler Schnappschuss), `destination` (neues Verzeichnis auf getrenntem Sicherungsspeicher), `masterKeyFile` (getrennte private Schlüsseldatei). Dateinamen, Prüfsummen, Datenbank, Dokumente, Vorlagen und Programm werden verschlüsselt. Sichtbar bleiben Formatkennung, Zufallskennungen, Dateianzahl und Größen.
3. `backup verify-sealed` benötigt `archive` und `masterKeyFile`. Es entschlüsselt und prüft alle Dateien im Speicherstrom, ohne eine dauerhafte Klartextkopie anzulegen. Erst dieser vollständige Prüflauf bestätigt die externe Kopie.
4. Für eine Wiederherstellung `backup unseal` mit `archive`, neuer `destination` und `masterKeyFile` ausführen. Das Ergebnis nennt das vollständig geprüfte Unterverzeichnis `verified`. Fehler räumen ausschließlich die in diesem Aufruf neu angelegten Zieldateien auf.
5. Dieses Verzeichnis mit dem bestehenden `backup restore` in eine neue leere Datenbank und neue Dateiablage übernehmen. Die Wiederherstellung bleibt gesperrt, bis der separate Umstellungsplan geprüft ist. Es werden keine Nachrichten, Zahlungen oder anderen Folgeaktionen aktiviert.

AES-256-GCM authentifiziert jede Datei und den verschlüsselten Katalog. Ein zufälliges Salz und HKDF-SHA256 trennen den Sicherungsschlüssel vom Installationsschlüssel; Zufallsnonces und an Katalog/Dateiposition gebundene Zusatzdaten verhindern unbemerkte Austauschversuche. Der ursprüngliche signierte Dateikatalog wird zusätzlich geprüft. Die Umsetzung ersetzt kein unabhängiges Kryptografiereview.

## Getrennte Schlüsselrettung

`backup key-export` benötigt `masterKeyFile`, `recoveryPassphrase` und eine neue `destination`. Die Passphrase muss mindestens 20 UTF-8-Bytes lang sein; eine lange zufällig erzeugte Wortfolge getrennt aufbewahren. Scrypt mit festen Parametern (N=131072, r=8, p=1) schützt die verschlüsselte Schlüsselkopie. Passphrase und Installationsschlüssel werden nicht ausgegeben.

`backup key-recover` benötigt `recoveryFile`, `recoveryPassphrase` und eine neue `destination` für die Schlüsseldatei. Es überschreibt keine vorhandene Schlüsseldatei. Die private Konfiguration enthält die Passphrase und gehört ebenfalls in den geschützten Bereich; sie darf nicht gemeinsam mit dem Rettungspaket ungeschützt ausgelagert werden. Nach der Rettung immer eine tatsächlich vorhandene verschlüsselte Sicherung vollständig prüfen. Eine allein vorhandene Rettungsdatei beweist keine erfolgreiche Wiederherstellung.

## Aufbewahrung

Ein dediziertes Sicherungsverzeichnis enthält ausschließlich vollständig verschlüsselte Sicherungsunterverzeichnisse. `backup:retention plan` liest eine private Konfiguration mit `vault`, `masterKeyFile`, neuer `planFile` und `policy`:

- `minimumCopies`: mindestens zwei unterschiedliche Sicherungsstände bleiben geschützt; doppelte Kopien desselben Standes ersetzen keinen weiteren Wiederherstellungspunkt.
- `minimumAgeDays`: explizit vom Büro gewählte Mindestaufbewahrung, ohne stillen Standardwert.
- `protectedBackupIds`: zusätzlich geschützte Stände, etwa für offene Migrationen oder Rückwege.

Die Vorschau nennt die zu erhaltenden und zu entfernenden Verzeichnisse. `backup:retention apply <private-config> <approval>` benötigt den exakten Prüfwert der freigegebenen Vorschau. Nach spätestens einer Stunde verfällt sie. Vor jeder Ausführung werden alle Sicherungen erneut vollständig geprüft. Geänderte Bestände, beschädigte Kopien, unbekannte Einträge oder eine andere aktive Aufbewahrungsoperation blockieren die Löschung. Es gibt keinen automatisch gestarteten Löschauftrag. Nach einem Prozessabbruch bleibt eine Wartungssperre zur betrieblichen Klärung stehen.

Diese Regeln betreffen vollständige Sicherungskopien. Dokumentversionen, Änderungsprotokolle und Offlinekopien brauchen eigene fachliche Fristen und Abhängigkeitsprüfungen. Sie werden durch diesen Befehl nicht bereinigt. Windows-ACLs, reale Stromausfälle, Speicherausfälle und die getrennte Verwahrung der Rettungsunterlagen müssen am tatsächlichen System geprüft werden.

## Aufbewahrung ab R79

Vor einer Rotation die laufenden Rückwege und offenen Übergaben mit dem Büro abgleichen. In der privaten Konfiguration enthält `policy.offlineBackupIds` die betroffenen Sicherungskennungen. Ein leeres Array bedeutet, dass geprüft wurde und keine weitere Sicherung für Offlinearbeit gebraucht wird. Ohne Angabe oder bei `null` bleibt jede Sicherung geschützt. Die Vorschau meldet `offlineReviewRequired` und erteilt keine Freigabe. Der Server kann aus einer ausgeschalteten externen Kopie keine noch ausstehenden Eingaben ermitteln.

Die Vorschau verwendet Format 2. Alte Vorschauen neu erstellen. Änderungen der Aufbewahrungsregeln oder Sperren zwischen Vorschau und Aufruf führen zum Abbruch. Fehlende geschützte Kennungen, widersprüchliche Kopien desselben Stands und abweichende Prüfwerte der Installation blockieren ebenfalls. Auch Änderungen der betrieblichen Offlinevorgaben können den Installationsprüfwert verändern. Vor einer Rotation die betroffenen Bestände gesondert beurteilen.

Für jede Datei ohne bestätigte Datenbankreferenz prüft die Rotation den gesamten Katalog. Sie zählt eine identische Datei nur bei gleichem Pfad, gleicher Länge und gleichem Inhalt in verschiedenen sicher beibehaltenen Ständen. Fehlen die geforderten Kopien, bleibt die betroffene Sicherung erhalten. `fileHolds` nennt die Zahl der betroffenen Dateien je Sicherung. Dieser Befehl löscht keine Arbeitsdateien oder Dokumentversionen. Während der Rotation keine weiteren Schreiber auf dem Sicherungsspeicher zulassen.

## Rückweg vergleichen

Mit `npm run backup -- compare-sealed /privater/pfad/vergleich.json` zwei verschlüsselte Sicherungen vollständig prüfen und vergleichen. Für bereits geöffnete Sicherungen lautet der Befehl `compare`. Zulässige Felder sind `archive` für die ältere Sicherung, `latest` für den neueren Stand und `masterKeyFile` für die getrennte Schlüsseldatei. Beide Verzeichnisse müssen unabhängig und von derselben Installation sein.

Rückgabewert 0 bedeutet keine festgestellte Abweichung. Bei 2 müssen Änderungen an Daten, Berechtigungen, Dateien oder Laufzeit vor der Rückkehr abgeglichen werden. Bei 1 ist der Vergleich fehlgeschlagen. Die Prüfung hebt keine Quarantäne auf. Sie liefert Zähler und keine Namenslisten. Vor einer produktiven Rückkehr sind alle späteren Rechteentzüge und Zugänge separat zu prüfen.

Für die lokale Sicherung sind weiter ein Wartungsfenster und angehaltene Schreiber nötig. Die Sicherung nimmt die Lesesicht nach dem Sperren der Tabellen und vergleicht den Dateibestand vor und nach dem Kopieren. Unbekannte versteckte Dateien, veränderte Bestände und ungeprüfte Wiederherstellungsverzeichnisse blockieren den Abschluss. Nur bekannte temporäre Übertragungs- und PDF-Dateien sind ausgenommen.

## Dauer der Schreibsperre

Für die lokale PostgreSQL-Sicherung werden zwei eigene Datenbankverbindungen und zusätzlich ein freier Platz für `pg_dump` benötigt. Die erste Verbindung sperrt Schreibzugriffe. Die zweite erzeugt in dieser Zeit eine feste, nur lesbare Sicht. Die Sicherung erfasst zugehörige Dokumente, PDF-Dateien und Vorlagen, kontrolliert ihre Kopien und gibt danach die Schreibsperre frei. Die Tabellenprüfsummen und der Datenbankabzug verwenden dieselbe feste Sicht. Der Erstellungszeitpunkt im Manifest bezieht sich auf diesen Datenstand. Nachträglich bestätigte Änderungen gehören in die nächste Sicherung.

Während der gesamten Sicherung keine Schema-, Rechte- oder Dateiänderungen vornehmen. Die abschließende Dateiprüfung bleibt aktiv. Bei einer Abweichung gibt es keine fertige Sicherung. Das Wartungsfenster gilt auch dann, wenn die Datenbank bereits wieder Schreibzugriffe annehmen könnte.
