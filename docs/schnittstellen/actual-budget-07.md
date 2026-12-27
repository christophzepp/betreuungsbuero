# Actual Budget mit dem Lebensunterhalt vergleichen

Im **Online-Modus** zeigt **Lebensunterhalt → Actual Budget** die Einnahmen, Ausgaben und den verbleibenden Betrag aus einem Euro-Budget neben dem Monatsplan der geöffneten Akte. Auf dem Handy steht **Actual Budget** unter den weiteren Lebensunterhaltsaktionen. Der Abruf erfolgt auf Knopfdruck. Planwerte, Buchungen und Bankverbindungen bleiben unverändert.

## Einrichten

1. In Actual unter **Einstellungen → Allgemein → Sicherheit** einen persönlichen API-Schlüssel für genau **ein** Budget erstellen. Zusätzliche Bankrechte werden für diesen Vergleich nicht benötigt. Für jede Akte ein eigenes Euro-Budget verwenden.
2. In der Bürosoftware die passende aktive Akte öffnen. Unter **Lebensunterhalt → Actual Budget** die direkte Serveradresse und den API-Schlüssel eintragen. Bei einem Ende-zu-Ende-verschlüsselten Budget zusätzlich dessen Verschlüsselungspasswort angeben.
3. **Verbindung prüfen** lädt bereits eine temporäre Kopie des vollständigen Budgets auf den Büroserver. Den angezeigten Budgetnamen, den Fall und die Währung prüfen. Nur bei Übereinstimmung innerhalb von fünf Minuten **Euro-Budget verbinden** wählen. Eine von Actual gemeldete Fremdwährung sperrt den Vergleich. Bei fehlender Währungsangabe ist die eigene Prüfung entscheidend.
4. **Vergleichsmonat** wählen und **Monat vergleichen** anklicken. Über **Kategorien zuordnen** lassen sich mehrere Actual-Kategorien einem Planposten zuweisen. Die Vorschau schlägt eindeutige Namensübereinstimmungen vor. **Zuordnung für diesen Fall speichern** merkt sich die Auswahl für den eigenen Zugang.

Die Verbindung ist persönlich. Eine Vertretung kann mit eigenen Rechten und eigenem Schlüssel dasselbe Budget mit demselben Fall verbinden. Der Server sperrt eine Zuordnung dieses Budgets zu einer zweiten Akte. Vor dem Wechsel auf ein anderes Budget müssen weitere persönliche Verbindungen zum alten Budget in diesem Fall getrennt werden.

## Auswertung lesen

* Der Vergleich nutzt immer den **aktuellen Monatsplan** der Akte, auch für frühere Monate. Im laufenden Monat zählen Buchungen bis einschließlich heute in der Bürozeitzone. Der angezeigte Plan gilt für den ganzen Monat. **Verfügbar** ist die Differenz aus Einnahmen und Ausgaben im Zeitraum und kein Kontostand.
* **Abweichung** bedeutet gebucht minus geplant. Bei geplanten 595 Euro und 600 Euro Ausgaben sind das 5 Euro Mehrausgaben. Offene Planbeträge und fehlende Zuordnungen werden kenntlich gemacht. Für nicht zugeordnete Kategorien gibt es einen eigenen Ausweis.
* Berücksichtigt werden Budgetkonten einschließlich unbestätigter Buchungen. Anfangsbestände, Umbuchungen und Konten außerhalb des Budgets bleiben außen vor. Aufteilungen zählen mit ihren Einzelbeträgen. Unstimmige Aufteilungen stoppen die Auswertung. Bei fehlender Kategorie entscheidet das Vorzeichen. Erstattungen sollten in Actual derselben Ausgabenkategorie zugeordnet sein, damit sie die Ausgabe mindern.
* **Mögliche regelmäßige Zahlungen** setzt in jedem der drei Vormonate genau eine gleichgerichtete Zahlung für dasselbe Konto, denselben Zahlungspartner und dieselbe Kategorie voraus. Größter und kleinster Betrag dürfen höchstens um zehn Prozent des mittleren Betrags auseinanderliegen. Die Vergleichszeile zeigt die Zahlungen dieser Richtung. Eine Erstattung vermindert die Gesamtausgaben separat. Eine bisher fehlende Zahlung ist ein Prüfhinweis, insbesondere im laufenden Monat.

Über **Zugang ändern** lässt sich ein Schlüssel erneuern oder ein umbenanntes Budget erneut prüfen. **Verbindung trennen → Jetzt trennen** entfernt den persönlichen Zugang und die Zuordnung der Kategorien im Büro. Das Budget bleibt bei Actual. Einen nicht mehr benötigten Schlüssel auch in Actual widerrufen.

## Betrieb

* Erforderlich sind eine aktive Online-Berechtigung, Bearbeitungsrechte für die Akte sowie die Rechte `viewCases`, `editCases`, `viewFinance`, `viewBankData`, `manageCredentials` und `manageBankConnections`. Im Demo- und Lokalmodus ist die Anbindung deaktiviert.
* Der **Büroserver** muss den Actual-Server direkt erreichen. HTTPS mit gültigem Zertifikat verwenden. Weiterleitungen werden abgelehnt. Interne Adressen in der Serverumgebung einzeln freigeben, zum Beispiel `ACTUAL_LAN_HOSTS=budget.intern,budget2.intern:8443`. Bei eigener Zertifizierungsstelle kann `NODE_EXTRA_CA_CERTS` auf die für den Server lesbare Zertifikatsdatei verweisen. Nach Änderungen den Dienst neu starten oder den Container mit der aktualisierten Umgebung neu erstellen.
* HTTP ist nur am ausdrücklich freigegebenen lokalen Rechner möglich, beispielsweise mit `ACTUAL_LAN_HOSTS=127.0.0.1:5006` und `http://127.0.0.1:5006`. Im Container bezeichnet diese Adresse den Container selbst.
* Der Abruf nutzt einen eigenen Prozess je Budget. Er lässt nur Abfragen für die Prüfung und das Lesen zu. Die ausgehende Synchronisationsanfrage enthält keine Änderungsnachrichten. Fallname und Monatsplan werden nicht an Actual übertragen. Pro Serverprozess sind zwei Abrufe gleichzeitig möglich, mit jeweils 60 Sekunden Laufzeit, höchstens 96 MiB für den Budgetdownload und 32 MiB pro sonstiger Antwort.
* Für das temporäre Arbeitsverzeichnis des Servers geschützten Speicher mit ausreichend Platz verwenden. Auch verschlüsselte Budgets werden dort zum Lesen entschlüsselt. Nach Abschluss, Fehler oder Abbruch räumt die Anwendung die Arbeitskopie auf. Nach einem harten Systemausfall können Verzeichnisse mit dem Präfix `bb-actual-` zurückbleiben. Diese bei gestopptem Dienst prüfen und bereinigen.
* Der Büroserver speichert die bestätigten Zugangsdaten und Kategorienzuordnungen verschlüsselt in der SQLite-Datenbank. Sie sind Teil der Datenbankvollsicherung und werden bei einer Fallübergabe ausgelassen. Die Budgetkopie und die Vergleichsergebnisse werden nicht in die Akte übernommen. Das Originalbudget separat in Actual sichern.

## Technische Prüfung

Verwendet werden die [Actual-API](https://actualbudget.org/docs/api/) und die [API-Referenz](https://actualbudget.org/docs/api/reference/). Getestet mit dem offiziellen Client und Sync-Server in Version 26.12.0. Für die Browserprüfung einen separaten Testserver als Paket installieren und Playwright mit Chromium und WebKit bereitstellen. Das Skript startet und beendet den Server selbst mit synthetischen Testdaten auf einer lokalen Adresse.

```sh
node server/scripts/build-actual.cjs --check
node --test server/tests/actual-*.test.cjs
ACTUAL_TEST_BIN=/pfad/zum/test/node_modules/@actual-app/sync-server/build/bin/actual-server.js node server/scripts/qa-actual.cjs
```

Nach Änderungen an `server/frontend/actual-budget.js` oder `server/frontend/actual-budget.css` mit `node server/scripts/build-actual.cjs` die eingebettete 0.8-Oberfläche neu bauen.
