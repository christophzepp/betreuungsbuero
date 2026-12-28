# eBO unter paralleler Last

Am 28.12.2026 liefen drei aufeinanderfolgende Messungen auf macOS mit Apple Silicon und Node.js 24.18.0. Der Test startet die eBO-HTTP-Routen auf der Loopback-Adresse mit zwei synthetischen Konten, zufälligem Testtoken und eigener verschlüsselter Nachrichtenablage in einer temporären SQLite-Datenbank. Er entfernt die Testdaten am Ende.

```sh
node --max-old-space-size=256 server/scripts/qa-ebo-parallel.cjs
```

## Ergebnis

Pro Lauf hat der Test 24 verschiedene ZIP-Nachrichten in vier Gruppen zu je sechs parallelen Aufträgen übertragen. Pro Auftrag folgt ein identischer Wiederholungsversuch. Die 24 Originalübertragungen umfassten zusammen 12.676.680 Byte. Alle 24 Wiederholungen verwiesen auf die jeweils bereits gespeicherte Nachricht.

| Lauf | Dauer der 24 Paare | 95. Perzentil je Paar | Zusätzliche HTTP 429 im Lastteil | Maximales RSS im gesamten Test |
| --- | ---: | ---: | ---: | ---: |
| 1 | 247 ms | 62 ms | 8 | 217 MiB |
| 2 | 260 ms | 83 ms | 5 | 226 MiB |
| 3 | 241 ms | 64 ms | 4 | 233 MiB |

Der Testclient wiederholt nur abgewiesene Importe nach HTTP 429 mit kurzer, ansteigender Wartezeit. Diese Wartezeit zählt zur Messung. Die Werte hängen von Auslastung und zeitlicher Überlappung ab. Der maximale Speicherwert umfasst Server und Testclient im selben Prozess. Das Reservierungsbudget von 320.000.000 Byte ist eine interne Rechengröße. Entschlüsselung, SQLite, Datenkopien und Laufzeit benötigen zusätzlichen Speicher.

## Zusätzlich geprüfte Zustände

- Ein nach vier Byte angehaltener Upload belegt die Importreservierung von 200.000.000 Byte. Weitere 120.000.000 Byte lassen sich reservieren, ein Byte mehr wird abgewiesen. Währenddessen erhalten acht konkurrierende Importe HTTP 429. Acht kleine Entwürfe und acht Listenabrufe gelingen.
- Bei vollständig reserviertem Budget bleibt der Nachrichtenkopf abrufbar, die angeforderte Originaldatei erhält HTTP 429. Nach Freigabe liefern acht parallele Downloads bytegleiche Originale.
- Von acht Änderungen derselben Revision gelingt genau eine. Die übrigen sieben erhalten HTTP 409. Dasselbe ZIP in einem anderen Postfach bekommt eine eigene interne ID, der Zugriff auf die erste Nachricht scheitert.
- Nach Erfolg, fehlerhaftem Import und Abbruch der Verbindung steht jeweils das gesamte Budget wieder zur Verfügung. Auch eine doppelt aufgerufene Freigabe erhöht das Budget nicht. Der erneute Import nach dem Abbruch gelingt ohne verwaiste Nachricht.
- Am Ende stimmen die Zahl der Nachrichten und zugehörigen Dateidatensätze. SQLite meldet eine intakte Datenbank ohne Fremdschlüsselfehler.

Die Messung betrifft einen lokalen Serverprozess mit vorhandenen eBO-Routen und künstlicher Sitzung. Ein externer Postfachanbieter, der OSCI-Transport, mehrere Serverprozesse und echte Zugänge sind nicht beteiligt. Den separaten Grenztest mit großen Einzelübertragungen enthält `server/scripts/qa-ebo-limits.cjs`.
