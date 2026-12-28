# Bankdaten in einen bereits verwendeten Bestand nachimportieren

Arbeitsstand 09.10.2026. Der bisherige Erstimport bleibt auf leere Bankziele beschränkt. Für einen verwendeten Bestand gibt es jetzt einen getrennten Vorschau- und Bestätigungsweg.

## Vorbereitung

Den neuen unveränderten SQLite-/Dokument-Snapshot zuerst in ein neues isoliertes AP10-Ziel importieren und vollständig vergleichen. Die Fallzuordnung muss die bereits verwendeten alten und neuen Fallkennungen beibehalten. Der Nachimport legt keine Fälle an und übernimmt keine Rechte oder Anmeldeinformationen.

`migrate:finance supplement-prepare` verlangt die bestehenden privaten Argumente `--source`, `--snapshot`, `--policy`, `--objects`, `--mapping`, `--output` sowie `--target` und `--base-care`. `--base-care` ist die Kennung des ursprünglichen AP15-Fallimports im verwendeten Ziel. Sie ist ausdrücklich **nicht** die Kennung des neu geprüften Quellenimports. Das Werkzeug prüft die unveränderte historische Fallzuordnung auf beiden Seiten.

Die neue private Ausgabedatei enthält die vollständige Vorschau und ihre `identity`. Die kurze Terminalausgabe nennt nur Prüfkennung und Anzahlen. Die Vorschau enthält vertrauliche Bankdaten und gehört in den geschützten Verwaltungsbereich.

## Übernahme

`migrate:finance supplement-apply` benötigt dieselben Quellenargumente, `--target`, `--preview` (die gespeicherte Vorschau), `--expect` (deren exakte Kennung) und eine neue `--output` für die Quittung. Die Quelle wird erneut vollständig geprüft. Geänderte Vorschau, Quelle oder Zieldaten verhindern die Übernahme. Bei einer späteren fachlichen Änderung im Ziel eine neue Vorschau erstellen und prüfen.

- Konten werden innerhalb des ursprünglich zugeordneten Falls anhand einer eindeutigen IBAN gefunden. Eine geänderte Listenposition ist zulässig. Mehrere Treffer, fehlende Konten oder andere Anbieterbindungen werden abgewiesen. Vorhandene Bezeichnungen, Zusatzfelder und neue manuelle Konten bleiben erhalten.
- Identische Buchungen mit derselben Anbieterkennung werden erkannt. Eine identische Kennung mit verändertem Inhalt ist ein Konflikt; es gibt kein automatisches Überschreiben. Weitere Buchungen werden mit exakten Dezimalbeträgen ergänzt.
- Neue historische Zahlungsaufträge werden als unveränderliche Historie übernommen. Ein abweichender Status eines bereits importierten historischen Auftrags benötigt eine eigene fachliche Klärung. Er ersetzt den früheren Nachweis nicht.
- Historische Freigaben starten keine Zahlung und keinen Dauerauftrag. Der Nachimport sendet nichts an eine Bank. Aktuelle Benutzerrechte und alle anderen Falldaten bleiben erhalten.
- Vorschau und Übernahme benötigen den Schemaeigentümer. Während der kurzen Zieldatentransaktion warten konkurrierende Schreiber. Daten, Ursprungsarchiv und Quittung werden gemeinsam dauerhaft gespeichert und vor der Bestätigung zurückgelesen.
- Bei einem Fehler erfolgt vollständiges Zurückrollen. Nach Antwortverlust kann dieselbe unveränderte Vorschau erneut angewendet werden; ihre Quittung verhindert doppelte Buchungen und weitere Revisionen. Für diesen Wiederholungsfall keine neue Vorschau erzeugen.

Die Integration prüft zwei tatsächlich unabhängig nach AP10 importierte und verglichene synthetische Quellen, spätere Zielbearbeitung, verschobene Konten, Buchungs-/Historienkonflikte, Rollback und CLI-Wiederholung. Reale Bank-/TAN-Verfahren und bankseitige unbefristete Daueraufträge sind davon getrennt.
