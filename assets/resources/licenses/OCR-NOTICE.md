# OCR-Bestand: Herkunft und Grenzen

Übernommen am 28.09.2026 aus `server/assets/ocr`, ohne Änderung der Bytes.

- Tesseract.js 5.1.1: Bibliothek und Worker sind bytegleich zu `https://registry.npmjs.org/tesseract.js/-/tesseract.js-5.1.1.tgz`. Lizenz und gebündelte Fremdhinweise liegen als `tesseract-LICENSE.md`, `tesseract-tesseract.min.js.LICENSE.txt` und `tesseract-worker.min.js.LICENSE.txt` bei.
- Tesseract.js-core 5.1.1: Alle vier WASM-JavaScript-Dateien sind bytegleich zu `https://registry.npmjs.org/tesseract.js-core/-/tesseract.js-core-5.1.1.tgz`. `core-LICENSE` enthält die vorgelagerten Lizenzhinweise.
- PDF.js / Worker 3.11.174: Am 09.10.2026 gegen das Originalpaket `pdfjs-dist` bytegenau geprüft. Die Paketintegrität wurde vor dem Entpacken mit SHA-512 geprüft. Der originale vollständige Apache-2.0-Lizenztext liegt als `pdfjs-3.11.174-LICENSE` bei.
- `deu.traineddata.gz` und `eng.traineddata.gz`: Am 09.10.2026 bytegenau den Originalpaketen `@tesseract.js-data/deu` und `@tesseract.js-data/eng`, jeweils 1.0.0, Variante `4.0.0`, zugeordnet. Die entpackten Modellbytes stimmen zusätzlich mit Tesseract `tessdata` am Commit `590567f20dc044f6948a8e2c61afc714c360ad0e` überein. Dessen `COPYING` ist als `tessdata-4.0.0-COPYING` beigelegt und erklärt diese Daten als Apache-2.0. Der vollständige Apache-2.0-Text liegt ebenfalls bei. Das ursprüngliche Beschaffungsdatum bleibt unbekannt; der neue Abruf belegt keine frühere Beschaffung.

Der erste Byteabgleich steht in `ocr-upstream.json`, die vier ergänzten Zuordnungen mit Paketintegrität, Originaladressen und Zeitpunkten in `upstream-2026-10-09.json`. Damit sind alle zehn OCR-Dateien zugeordnet. Der gruppierte Hashpfad erhält die vorhandenen relativen Beziehungen zwischen Worker, vier Kernen und zwei Sprachdateien. Keine dieser Dateien wird beim Einstieg einer migrierten Fachroute geladen.

## Weitere Bestandslücken

`@pdf-lib/fontkit` 1.1.1 deklariert MIT in seinem Paketmanifest; das installierte Paket enthält keinen eigenständigen Lizenztext. `fontkit-package.json` bewahrt diese Angabe. Die Bibliotheksbytes einschließlich vorhandener Kommentare bleiben erhalten. Fehlende Hinweise werden nicht durch erfundene Lizenztexte ersetzt.

Die amtlichen Vordrucke besitzen teils Quellenangaben im bisherigen Katalog, aber nicht durchgehend verifizierte Herkunft, Beschaffungsdatum oder Lizenzfreigabe. `VORDRUCKE.md` bewahrt den bisherigen Stand; das Ressourceninventar kennzeichnet diese offenen Zuordnungen je Eintrag. Eine rechtliche Freigabe zur Veröffentlichung wird daraus nicht abgeleitet.
