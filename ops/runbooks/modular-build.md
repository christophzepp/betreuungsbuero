# Modularer Build der Linie 0.8

AP-04 führt einen eigenen privaten npm-Workspace im Repository-Hauptverzeichnis ein. Der bestehende Server unter `server/` und seine Auslieferung bleiben eigenständig. Die übernommenen begrenzten Fachwege stammen aus AP-03; sie sind noch keine vollständige Fachmigration. Reale Geräteprüfungen, ADR-Freigabe und G1 bleiben eigenständige Voraussetzungen.

## Struktur und Regeln

- `apps/web`: SSR-Routen; `apps/server`: HTTP-Adapter und gesperrter, unkonfigurierter Startpunkt; `apps/worker`: Kompositionsgrenze für Fachaufträge.
- `apps/offline`: vorhandener HTTPS-Browserversuch; `apps/portable`: getrennter Dateibuild für verschlüsselte Gesundheitsnotiz-/Dokumentationsdateien; noch kein vollständiger Außendienst.
- `packages/contracts`: öffentliche Verträge; `domain`: reine Berichtsregel; `application`: Anwendungsfälle mit eigenen Ports; `persistence` und `pdf`: konkrete Adapter. `ui`, `offline`, `http-context` und `legacy` haben begrenzte Zuständigkeiten.
- `assets/fonts`: lokale Schrift mit Lizenz; `assets/templates`: spätere Vorlagenübernahme. `tests` enthält Integration, Browser und Architekturfehlerproben; `ops` die Betriebsschnittstellen und dieses Runbook.

Paketübergreifend gelten ausschließlich explizite `exports` und deklarierte, exakt versionierte Abhängigkeiten. Relative Privatimporte, unerlaubte Schichten, nicht überprüfte dynamische Importe sowie Paket- und Dateizyklen scheitern an `npm run check:architecture`. Typimporte zählen mit. `tools/architecture/policy.json` hält die erlaubte Richtung fest. Anwendungsdienste importieren keine konkreten Speicheradapter; Adapter erfüllen die Ports der Anwendung.

Neuer Anwendungscode wird in TypeScript in den Modulquellen gepflegt. Die übernommenen JavaScript-Ressourcen sind im Extraktionsnachweis bezeichnet. Die bestehende Haupt-HTML ist keine Eingabe des neuen Builds. Sicherheits-/Fehlerkorrekturen an der weiterhin unterstützten Altversion werden gesondert geprüft. Keine Migration eines ganzen Fachbereichs wird allein aus der Übernahme eines Technikversuchs abgeleitet.

## Prüfen und bauen

Referenzlaufzeiten sind Node 22.23.2 und 24.18.0, npm 11.16.0. `.node-version`, `engines`, exakte Paketversionen und Lockfile gehören zu den Build-Eingaben.

```sh
npm ci --include=dev
npm run audit:dependencies
npm run audit:production
npm run typecheck
npm run check:architecture
npm run check:review
npm run test:architecture
npm run verify:build
npm test
npm run verify:checkout
```

`verify:build` baut zweimal und verlangt identische Artefaktbytes. `test-results/build-manifest.json` enthält Git-Commit, konkrete Umgebung sowie Quell-, Lockfile-, Ressourcen- und Artefakthashes. Ein Commit allein bezeichnet bei lokalen Änderungen nicht den ganzen Stand; maßgeblich ist zusätzlich `sourceIdentity`.

`verify:checkout` kopiert nur die expliziten Build-Eingaben, erstellt daraus einen lokalen Prüfcommit und klont ihn frisch. Eine neue npm-Konfiguration und ein leerer Cache verhindern verdeckte lokale Abhängigkeiten. Typen, Importregeln, Reviewgrößen, Fehlerproben, zwei Builds und Fachtests müssen in diesem Checkout bestehen. Danach läuft der kompilierte Server mit neu installierten Produktionsabhängigkeiten in einem weiteren isolierten Verzeichnis: kein TypeScript-Lader, keine Testanmeldung, echte temporäre PostgreSQL-Speicherung und PDF-Erzeugung. Sämtliche Daten sind künstlich. Die Nachweise bleiben unter `test-results/clean-checkout`, die temporären Quellen und Datenbanken werden entfernt.

Für Browserprüfungen:

```sh
npx --no-install playwright install chromium webkit
npm run build
npm run test:browser
```

Die Startressourcen besitzen zunächst Budgets von 500 kB online, 300 kB offline und 350 kB für den separat geladenen Editor, unkomprimiert. Diese sind prüfbare Entwicklungsgrenzen für den übertragenen Umfang, keine zugesagten Leistungswerte des fertigen Produkts. Eine Erhöhung braucht eine ausdrücklich dokumentierte Änderung der Policy und neue Messergebnisse. Laufzeit-CDN-Verweise und Server-/Fixture-Daten in Browserpaketen sind Fehler.

## Artefakt und Start

`dist/runtime` enthält kompiliertes JavaScript, SSR-/Browser-Bundles, Paketmetadaten, Lockfile und lokale Ressourcen. Entwicklungswerkzeuge, synthetische Anmeldung und Datenbankfixtures werden nicht ausgeliefert.

```sh
cd dist/runtime
npm ci --omit=dev --ignore-scripts
npm start
```

Der Infrastrukturstart bindet nur `127.0.0.1:4180` (mit `PORT` änderbar). `/health/live` liefert 200; die Bereitschaft bleibt 503, solange die Installation nicht mit Authentifizierung und Diensten eingerichtet ist. Der exportierte HTTP-Adapter benötigt echte Dienste und eine explizite Authentifizierung. Die Testanmeldung existiert ausschließlich unter `tests/harness`. Der spätere Installations-/Releaseablauf folgt in AP-22/AP-30. Der Entwicklungsprüfstand `npm run demo` verwendet ausschließlich künstliche Daten und gehört nicht zum Auslieferungsartefakt.

## Review und Updates

`check:review` zählt hinzugefügte plus entfernte handgeschriebene Zeilen gegenüber dem festgehaltenen Extraktionsstand. Jede fachliche Einheit muss in `review-plan.json` zugeordnet sein und unter 500 Zeilen bleiben. Lockfile, Schrift und mechanisch übernommene Quellen werden separat über Hashes und Integrationsprüfungen nachgewiesen. Ein unbenannter unabhängiger Prüfer wird nicht durch den automatischen Test ersetzt; die Extraktionsfreigabe bleibt entsprechend offen.

Bei Sicherheitsupdates die betroffenen Versionen in allen beteiligten Paketen gemeinsam ändern und das Lockfile mit `npm install --package-lock-only --ignore-scripts` erneuern. Nach einer frischen Installation mit `npm ls --all` die Vollständigkeit des Paketbaums prüfen. `npm run audit:dependencies` umfasst die Entwicklungswerkzeuge einschließlich Vite, `npm run audit:production` prüft die Laufzeitabhängigkeiten separat. Beide Prüfungen benötigen Zugriff auf die npm-Registry. Anschließend die Prüfkette wiederholen. Keine erzwungenen Versionswechsel mit `npm audit fix --force`. Neue Referenzlaufzeiten werden durch neue vollständige Ergebnisse aufgenommen. Ergebnisse und Reviewbasis dürfen nur für tatsächlich geprüfte Änderungen fortgeschrieben werden.

Der neue Workflow `server-first-build.yml` ist vom bestehenden Release-Build getrennt. Aktivierung in einer Büroinstallation, Datenmigration und Veröffentlichung einer Version sind kein Bestandteil dieses Pakets.
