# Sicherheitsupdates im 0.8-Entwicklungsprojekt

Am 27.12.2026 meldete npm für die geprüfte Fassung von `betreuungsbuero-workspace@0.8.0-dev.1` **0 von zuvor 14 betroffenen Paketen**. Die bisherige Standardprüfung mit `--omit=dev` ließ Entwicklungswerkzeuge wie Vite außen vor. `npm run audit:dependencies` bezieht diese jetzt ausdrücklich ein. Die separate Prüfung der Produktionsabhängigkeiten ist als `npm run audit:production` verfügbar.

| Einstufung | Vorher | Nachher |
|---|---:|---:|
| Kritisch | 1 | 0 |
| Hoch | 8 | 0 |
| Mittel | 5 | 0 |
| Niedrig und Hinweise | 0 | 0 |

Die [Versionsliste](versions.json) ordnet die 14 Meldungen den 16 betroffenen Einträgen im Lockfile zu. Für `semver` wurden beide eingebetteten 6.x-Kopien und die 7.x-Version aktualisiert. Die [vollständige Prüfung](full.json), die [Produktionsprüfung](production.json) und die [Prüfung des erzeugten Laufzeitpakets](runtime-audit.json) zeigen jeweils null Befunde. Die Ergebnisse sind eine Momentaufnahme der npm-Datenbank für diesen Paketstand.

## Funktionsprüfung

Die Installation mit `npm ci --include=dev` und die Prüfung des vollständigen Baums mit `npm ls --all` waren erfolgreich. Alle acht betroffenen Paketdateien und das Lockfile stimmen überein. Unter macOS weist npm separat darauf hin, dass für die unveränderte optionale Abhängigkeit `fsevents@2.3.3` keine ausdrückliche Freigabe für Installationsskripte vorliegt. Die Skriptfreigaben blieben unverändert.

Der aktualisierte Client überschritt zunächst das Budget von 500.000 Byte. Der Build bündelt deshalb die statischen Betreuungskataloge in einem gemeinsamen Datenblock. Der ausgelieferte Katalog wurde gegen alle 62 Bereiche mit 527 Feldern, den Verknüpfungen und fünf Berichtskennungen geprüft. Die 499.384 Byte für Client und Startskript lassen 616 Byte Reserve. Die Grenzwerte gelten unverändert.

Unter Node 22.23.2 und 24.18.0 erzeugten je zwei aufeinanderfolgende Builds für dieselben Quellen jeweils 1.604 bytegleiche Artefakte. Die Artefakte stimmen auch zwischen beiden Node-Versionen überein. Das separat installierte Laufzeitpaket startete unter beiden Versionen ohne Entwicklungsabhängigkeiten.

| Prüfungen auf macOS mit lokalen Testdiensten und synthetischen Daten | Bestanden |
|---|---:|
| Node 22, Architektur | 15 von 15 |
| Node 22, vollständige Integrationssuite im frischen Checkout | 734 von 734 |
| Node 24, ausgewählte Tests für Formulare, Berichte, Kommunikation und Katalogdaten | 46 von 46 |
| Chromium mit JavaScript | 92 von 92 |
| Chromium ohne JavaScript | 83 von 83 |
| Mobiles WebKit | 92 von 92 |

Die [Prüfergebnisse](checks.json) enthalten die Quell- und Artefakthashes sowie die Auswahl der 34 Browser-Testdateien. Der Schwerpunkt lag auf der Navigation, der Anzeige und Bearbeitung von HTML, den Betreuungsformularen, den Importen und der Kommunikation. Ein vollständiger Browserlauf und eine Prüfung auf physischen Mobilgeräten waren nicht Teil dieser Auswahl.

## Wiederholung

```sh
npm ci --include=dev
npm ls --all
npm run audit:dependencies
npm run audit:production
npm run verify:build
npm audit --prefix dist/runtime --omit=dev
```

Die [Bauanleitung](../../quellen/ops/runbooks/modular-build.md) beschreibt die vollständigen Integrations- und Browserprüfungen. Weder die 0.7-Installation noch ein Produktivserver sind Ziel dieses Updates.
