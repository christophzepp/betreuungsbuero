# Synthetische Kapazitätsprofile

Der Prüflauf erzeugt ausschließlich einen neuen, isolierten PostgreSQL-Testbestand. Er verwendet dieselben Anwendungsdienste, Rechteprüfungen und den regulären Hintergrunddienst wie die Fachprüfungen; er verbindet sich nicht mit einer Büroinstallation. Ein vorhandener Ergebnisbericht wird nicht überschrieben.

```sh
node --import tsx tools/test-lab/capacity-profiles.ts typical /privater/pfad/typical.json
node --import tsx tools/test-lab/capacity-profiles.ts large /privater/pfad/large.json
node --import tsx tools/test-lab/capacity-profiles.ts reserve /privater/pfad/reserve.json
```

`typical` enthält 2.000 Fälle, 200.000 Dokumentmetadaten und zehn gleichzeitige Nutzer. `large` konzentriert 50.000 zusätzliche Einträge auf den ersten Fall, bei insgesamt gleicher Fall-/Dokumentzahl. `reserve` verdoppelt Fälle, Metadaten und gleichzeitige Nutzer. Jeder Fall enthält zusätzlich 16 KiB unverändert zu erhaltende synthetische Altdaten. Die reguläre Poolgrenze bleibt acht Verbindungen.

Geprüft werden vollständige, doppelfreie Fortsetzung des ersten Falls, Fall-/Dokumentsuche, begrenzte Listen, abgewiesener fremder Zugang und 200 beziehungsweise 400 dauerhafte Änderungen. Die Warteschlangengrenze bleibt wirksam. Nur eine Überlastantwort wird mit unveränderter Vorgangskennung, Basisrevision und Inhalt höchstens 60 Sekunden lang wiederholt. Alle daraus entstandenen Hintergrundaufträge müssen erfolgreich abschließen. Nach geordnetem Datenbankneustart müssen Fall-/Dokument-/Quittungs-/Audit-/Outboxzahlen und alle bestätigten Notiztexte exakt übereinstimmen; unbekannte Altdaten bleiben erhalten.

Der Bericht bindet die Messung an die Quellidentität vor und nach dem Lauf und nennt Prozessor, RAM, Betriebssystem, Node, vorhandene Systemlast, Datenbankgröße, Dauerhaftigkeitseinstellungen, Prozessspeicher, Ereignisschleifenverzögerung und Laufzeitquantile. Fehler bleiben als fehlgeschlagener Bericht sichtbar. Zugangsdaten und Fallinhalte werden nicht ausgegeben.

Diese Messung umfasst Anwendungsdienste und PostgreSQL mit Dokumentmetadaten, keine echten Scan-Dateimengen. Sie ist keine bestätigte Mindesthardware, keine unabhängige Geräteabnahme und kein 72-Stunden-Dauerlauf. HTTP/Browser, Binärdateimix, parallele Sicherung, PDF/OCR, Anbieterabgleich, physischer Ausfall, RPO/RTO und die vollständige Mischlast bleiben gesonderte Prüfungen. Andere auf demselben Rechner laufende Prozesse beeinflussen die Zahlen.

Die Dateiliste begrenzt ihre beiden disjunkten Quellen – gespeicherte Metadaten und noch nicht projizierte Originaldokumente – jeweils nach Filter und aktueller Rechteprüfung, bevor sie die nächste gemeinsame Seite bildet. Fortsetzungen verwenden den nativen UUID-Vergleich. Für feststehenden Bestand gehen dadurch weder Einträge verloren noch werden Originale doppelt gezeigt. Gleichzeitige fachliche Änderungen können die nächste Seite verändern; ein eingefrorener Gesamtexport verwendet weiterhin seinen eigenen Versionsnachweis.

Die Fallrechteprüfung nutzt ebenfalls den nativen UUID-Index. Ungültige, nichtkanonische Bereiche bleiben abgewiesen. Bestehende Installationen übernehmen diese reine Abfrageoptimierung über die vorhandene Eigentümeraktion `node ops/identity-admin.js upgrade-rights SCHREIBERROLLE` im installierten Laufzeitverzeichnis. Verbindungsdaten werden wie bei der regulären Installation bereitgestellt. Die Aktion erhält Funktionsrechte und Daten und ist wiederholbar; eine Auswahl im Browser ersetzt das Schema-Upgrade nicht.
