# Büroaufgaben und Dateizugriff

## Super Productivity

Der modulare Build enthält unter `build/sp-plugin-package/betreuungsbuero-sp.zip` ein eigenständiges Plugin. Vor der Installation den Paketwert mit `manifest.json` im selben Ordner vergleichen. Für die Erprobung ein separates Projekt mit synthetischen Aufgaben verwenden. Das frühere Synchronisationsplugin für dieses Projekt deaktivieren.

1. Im Büro unter **Schnittstellenzugänge** einen befristeten Zugang für **sp-plugin** mit **schedule:read** für die benötigten Fälle einrichten. Für den Rückweg ist zusätzlich **schedule:write** nötig. Die genaue HTTPS-Herkunft der verwendeten Anwendung eintragen. Anfragen mit unbekannter Herkunft bleiben gesperrt.
2. In Super Productivity das ZIP als lokales Plugin installieren. Über **Büroaufgaben** die HTTPS-Adresse des eigenen Servers, den Zugang, die Fallkennung und das gewünschte Zielprojekt angeben. Der Zugang bleibt im geöffneten Dialog.
3. Den Zeitraum auswählen. Die Liste enthält offene, öffentliche Einzelaufgaben im Zeitraum und solche ohne Fälligkeit. Serien, Konflikte, Fristen und Wiedervorlagen bleiben im Büro. Auf Folgeseiten können weitere passende Aufgaben stehen.
4. Über **In Projekt übernehmen** gelangen Titel und Fälligkeit in das Projekt und damit gegebenenfalls in dessen Synchronisationsdienst. Für die Zuordnung speichert das Plugin die Projektaufgabenkennung und Prüfsummen. Eine fehlende oder widersprüchliche Zuordnung erfordert eine manuelle Prüfung.
5. Nach Erledigung im Projekt die Liste erneut öffnen und **Im Büro als erledigt bestätigen** wählen. Änderungen am Projekt oder im Büro können eine neue Prüfung erfordern. Bei unklarer Rückmeldung erst die beiden Bestände vergleichen. Das Entfernen eines Eintrags löscht keine Daten der jeweils anderen Seite.

Der technische Nachweis verwendet die gepackte Anwendung mit einer simulierten Host-Schnittstelle und getrennt den echten modularen HTTP-Dienst. Die konkrete Host-Version und ihre Herkunftsregeln müssen am Gerät erprobt werden.

## WebDAV

Der Bereich `/dav/v2/{Fall-UUID}/` oder `/dav/v2/office/` ist über einen **webdav**-Zugang und **documents:read** zugänglich. Die Freigabe muss den Bereich umfassen. `PROPFIND` mit `Depth: 0` beschreibt das Objekt, mit `Depth: 1` die direkten Kinder eines Ordners. Der Server liefert einen festen Satz an Eigenschaften. Clients folgen den zurückgegebenen UUID-Pfaden. Die Anzeige verwendet die sichtbaren Dateinamen. Es gelten höchstens 32 Pfadebenen und 1.000 sichtbare Katalogeinträge je Ordner. Ein übergroßer Ordner liefert einen Fehler. Die Auflistung enthält nur Ordner und gespeicherte Dateiversionen.

Für den Abruf funktionieren `GET` und `HEAD`. Ein bedingtes `PUT` auf bestehende Dateimetadaten erfordert **documents:write**, eine stabile Versions-UUID als `Idempotency-Key`, die Länge und die vorherige ETag als `If-Match` beziehungsweise `If-None-Match: *` beim ersten Inhalt. Verschieben, Löschen, Sperren und neue Ordner über WebDAV bleiben gesperrt. Die Einbindung als allgemeines Netzlaufwerk ist damit weiterhin eingeschränkt.

Einzelne Downloads lassen sich fortsetzen. Die bisherige starke ETag mit dem gewünschten Bytebereich senden, zum Beispiel `Range: bytes=65536-` und `If-Range: "Versions-UUID"`. Bei 206 erst den Beginn des zurückgegebenen Bereichs prüfen und dann anhängen. Bei 200 die vollständige Datei ersetzen. Wer eine geänderte Fassung grundsätzlich ablehnt, verwendet `If-Match` und bricht bei 412 ab. 416 bedeutet, dass der angeforderte Bereich außerhalb der Datei liegt. `HEAD` liefert die Gesamtgröße. Mehrfachbereiche führen zum vollständigen Abruf. Auch beim Teilabruf wird die gesamte gespeicherte Datei auf Integrität geprüft.

### Eigenschaften für den Ordnerabgleich

Eine leere PROPFIND-Anfrage oder `DAV:allprop` liefert die verfügbaren Eigenschaften. `DAV:propname` nennt die Namen ohne Werte. Über `DAV:prop` können Clients bis zu 48 unterschiedliche Eigenschaften anfordern. Bei Dateien mit gespeicherter Fassung sind Größe in Bytes, Änderungszeit in GMT und Inhaltstyp der heruntergeladenen Datei zusätzlich zu Anzeigename, Ressourcentyp und ETag verfügbar. Die ETag bindet den Inhalt an die Fassung. Der abgeleitete Zeitpunkt dient der Anzeige. Unbekannte oder nicht verfügbare Eigenschaften stehen in einem eigenen Block mit Status 404 innerhalb der Antwort 207.

Pro Anfrage gilt weiterhin eine Grenze von 4.096 Bytes. Der Server akzeptiert für die Eigenschaftsauswahl UTF-8 und einfache, leere Eigenschaftselemente mit Namensraum. Nicht unterstützte XML-Konstruktionen, eingebettete Werte und ungültige Zuordnungen werden abgewiesen. Ordnerlisten enthalten weiterhin nur freigegebene Einträge. Die Anmeldung und Schreibregeln bleiben unverändert.
