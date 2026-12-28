# Lokale Signaturprüfung für das eBO-Labor

Der Java-21-Dienst verwendet [EU DSS](https://ec.europa.eu/digital-building-blocks/DSS/webapp-demo/doc/dss-documentation.html) 6.5.2. Er untersucht eingebettete PDF-Signaturen (PAdES) und zugeordnete abgesetzte CMS-Signaturen (CAdES). Die Prüfung wird pro gespeicherter Datei ausdrücklich ausgelöst. Die isolierte [Compose-Umgebung](../ebo-lab/README.md) erlaubt nur synthetische Dokumente. Der Dienst benötigt keinen externen Abruf.

## Testen und starten

Im Verzeichnis `integrations/ebo-signatures` mit JDK 21 und Maven ausführen.

```sh
mvn -B -ntp test
docker build -t ebo-lab-dss:local .
```

Die Tests erstellen kurzlebige Testschlüssel und signieren Dokumente selbst. Sie prüfen unter anderem gültige und veränderte signierte Daten, abweichende Bezugsdateien, signierte PDF-Vorfassungen, fehlende Signaturen und den HTTP-Zugriff. Das reguläre Image übernimmt nur Laufzeitklassen und -bibliotheken. Der optionale Offline-Build benötigt diese bereits in `target/classes` und `target/lib`.

## Schnittstelle und Auslegung

- `GET /health` meldet den lokalen Modus. `POST /inspect` auf Port 8092 verlangt ein anwendungseigenes Bearer-Token aus `EBO_DSS_TOKEN_FILE`. Ohne Angabe von `EBO_DSS_BIND` lauscht der Dienst nur auf 127.0.0.1. Internes HTTP ausschließlich im isolierten Netz betreiben.
- `Content-Length` gibt die Gesamtgröße, `X-Document-Bytes` die Länge des Dokuments an. Direkt anschließend folgen gegebenenfalls die Signaturbytes. Gesamtgrenze 200.000.000 Bytes, davon höchstens 16.777.216 für eine abgesetzte Signatur. Die Antwort ist auf 2.000.000 Bytes begrenzt.
- [Der Büroserver](../../server/src/modules/ebo/signatures.js) vergleicht Dokument- und Signaturprüfsumme sowie Modus und speichert das Ergebnis am jeweiligen Nachrichtenstand. Ein technischer Fehler liefert kein positives Prüfergebnis. Personenbezogene Berichte wie die Dokumente selbst schützen.
- `integrity` bezieht sich auf die signierten Daten. Ein Dokument kann danach geändert worden sein. Das DSS-Gesamtergebnis separat beachten. Bei intakter Testsignatur ohne Vertrauenskette ist beispielsweise `INDETERMINATE` möglich.
- `qesVerified` bleibt immer `false`. Auch ein in der Laufzeitüberwachung hinterlegtes Zertifikat erteilt kein Vertrauen. Für eine belastbare Bewertung fehlen insbesondere abgesicherte Vertrauenslisten, Zertifikatsketten, historische Sperr- und Zeitinformationen, qualifizierte Eigenschaften sowie abgestimmte Regeln und Gegenproben mit anerkannten Referenzfällen. Der Dienst erstellt keine Signaturen für Benutzer.
