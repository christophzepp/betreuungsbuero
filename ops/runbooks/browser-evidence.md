# An den geprüften Stand gebundene Browsernachweise

`npm run test:browser` verlangt einen aktuellen erfolgreichen Doppelbuild. Entweder `npm run verify:build` im Arbeitsstand oder der erfolgreiche `verify:checkout` mit anschließend bytegleich gebautem Arbeitsstand liefert den zugehörigen Nachweis.

Jeder Browserlauf schreibt seinen JSON-Bericht unter einer neuen zufälligen Kennung in `test-results/browser-runs/`. Der genaue Berichtspfad wird dem Reporter ausdrücklich vorgegeben; er hängt nicht vom Arbeitsverzeichnis einer zusätzlichen Konfiguration ab. Die zusammenfassende Datei `browser-run.json` wird bereits vor dem Start auf unbestätigt gesetzt. Ein fehlgeschlagener, unterbrochener oder fehlender Bericht kann keine alte Erfolgsmarkierung behalten.

Ein erfolgreicher Nachweis bindet die Prüfsumme der tatsächlichen Berichtsbytes, des Doppelbuild-Manifests und der vor/nach dem Lauf gleichen Produktionsdateien an die vor/nach dem Lauf gleichen Quellen. Zeitfenster, tatsächliche Zahl einzelner Testergebnisse, Fehler, Skips und Wiederholungen werden geprüft. Nur ein Aufruf ohne Auswahlparameter mit quellgebundener Standardkonfiguration gilt als vollständiger Standardlauf. Gezielte Prüfungen bleiben separat erkennbar.

Die Datei `browser-run.json` zusammen mit `browser.json`, Build-Manifest und übrigen Prüfprotokollen archivieren; im Nachweisindex `browserRunBound: true` setzen. Die Inventarzuordnung verlangt dann die passende Laufbindung. Alte Archive bleiben historische Nachweise ohne diese zusätzliche Bindung; sie werden nicht rückwirkend umgedeutet.
