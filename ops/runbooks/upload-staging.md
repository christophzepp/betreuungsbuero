# Arbeitsdateien abgeschlossener Uploads

Ein Upload schreibt zunächst eine private Arbeitsdatei und verknüpft sie nach Größen-/Prüfsummenprüfung mit dem unveränderlichen Originalobjekt. Erst wenn Objekt und Objektverzeichnis dauerhaft synchronisiert sind, entfernt der Upload seine eigene zusätzliche Arbeitsdateiverknüpfung und synchronisiert das Arbeitsverzeichnis. Wiederholte Uploads derselben Version behalten damit ein Originalobjekt ohne zusätzliche fertige Arbeitskopien.

Fehler an jeder Speichergrenze einschließlich der abschließenden Bereinigung lassen den Vorgang unbestätigt und unter derselben Kennung wiederholbar. Bereits dauerhaft gespeicherte Objektbytes bleiben dabei erhalten. Fremde Arbeitsdateien, abgebrochene Übertragungen, verwaiste Objekte und alte bestätigte Dokumentversionen werden durch diesen Ablauf nicht gelöscht. Ihre separate Aufbewahrungs- und Bereinigungsregel bleibt ausdrücklich offen.

## Rein lesende Prüfung der Dokumentablage

Im modularen Projekt und im kompilierten Paket ist folgende Vorschau verfügbar.

```sh
npm run backup -- inspect-documents /privater/pfad/sicherung.json
```

Der Befehl liest `database` und `documents` der privaten Sicherungskonfiguration. Die lokale PostgreSQL-Verbindung benötigt explizit Host, Datenbank, Benutzer und Passwort. Verwende den Eigentümer der drei Tabellen für Fallversionen, Dateiübertragungen und Kommunikationsanhänge. Normale Anwendungszugänge erhalten keine Bestandsübersicht. Die Konfigurationsdatei benötigt unter Unix Rechte `0600` oder strenger, unter Windows eine entsprechend eingeschränkte ACL. Ein Sicherungsschlüssel ist für die Vorschau entbehrlich. Der Befehl liest die Datenbank in schreibgeschützten Transaktionen und legt keine Dateien an. Die Ausgabe enthält interne Objektkennungen und ist vertraulich zu behandeln.

Die Prüfung liest auch ältere Versionen, Vorläufer, archivierte oder in den Papierkorb verschobene Dateien. Sie vergleicht Größe und SHA-256 der gespeicherten Originale. Fallversionen, entsprechende Datei-Explorer-Einträge und Kommunikationsanhänge nutzen dieselbe Ablage. Das Büroverzeichnis hat einen eigenen Namensraum. Mehrere Einträge für dasselbe Objekt zählen bei `verified` nur einmal. Die Zuordnungsprüfung gilt auch beim Erstellen und beim Wiederherstellen der gemeinsamen Sicherung. Sie prüft insbesondere Chatübernahmen, Belegverweise, Termine einschließlich Ausnahmen, Betreuungsanhänge, Anmerkungen und importierte Versionen.

| Ergebnis | Bedeutung |
|---|---|
| `references.staged`, `reservedWithoutBytes` | Laufende oder unterbrochene Vormerkungen und die Teilmenge ohne abgelegtes Objekt. Eine Wiederaufnahme kann möglich sein. |
| `parts`, `inProgress` | Arbeitsdateien und vorläufig zurückgestellte Objekte. Jünger als 24 Stunden, zusätzliche harte Dateiverknüpfung oder passende Arbeitsdatei. |
| `unreferenced`, `unreferencedBytes` | Anzahl und Größe der übrigen Originalobjekte ohne aktuelle Datenbankzuordnung. |
| `suspects`, `truncated` | Relative Objektschlüssel, Größe und Änderungszeit der ersten 100 Prüffälle. Die Summen umfassen den ganzen Bestand. |
| `deletionAuthorized` | Immer falsch. Es gibt keinen Löschbefehl. |

Für eine belastbare Zuordnung die Vorschau bei angehaltenen Schreibdiensten wiederholen. Die Prüfung gleicht den Bestand am Anfang und Ende ab. Ein Abbruch mit `BACKUP_DOCUMENT_SCAN_CHANGED` bedeutet, dass sich Daten während des Laufs geändert haben. Die Altersschwelle von 24 Stunden ist nur eine Vorsichtsmaßnahme. Auch ein älteres Objekt kann zu einem wiederholbaren Auftrag gehören. Bei unklarer Zuordnung die betroffene Übernahme anhand der Auftragskennung prüfen. Eine Wiederholung mit den ursprünglichen Kennungen kann die Daten wieder zuordnen.

Bei fehlenden oder widersprüchlichen Verknüpfungen, beschädigten, gesperrten oder fehlenden Pflichtobjekten, unerwarteten Dateiformaten oder symbolischen Verknüpfungen liefert der Befehl keine Kandidatenliste. Den Fehler auf einer gesicherten Kopie untersuchen. Die Vorschau verändert weder Quarantäne noch Freigaben. Sie umfasst den Dokumentenspeicher. Die separate PDF-Artefaktablage und das Laufzeitpaket werden weiterhin im vollständigen Sicherungs- und Wiederherstellungslauf geprüft.
