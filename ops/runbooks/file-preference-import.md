# Persönliche Dokumenteinstellungen aus dem Altbestand

Der Nachimport liest den unveränderten Quellenplan eines bereits bestätigten Dateiimports. Er übernimmt ausdrücklich zugeordnete Benutzer und Bereiche: Listen-/Kachelansicht, Sortierung, Favoriten, Reihenfolge zuletzt geöffneter Dateien und aufgeklappte Ordner. Die ursprünglichen `doc_user_prefs`-Zeilen bleiben unverändert erhalten.

Für jede alte Benutzerkennung sind der aktuelle Zugang und die gewünschten Bereiche anzugeben. Ein Bereich lautet `office` oder die UUID des Falls. Die Person braucht dort bereits Leserechte. Der Nachimport erteilt keine Rechte und verändert weder Dokumente noch gemeinsame Dateirevisionen. Bestehende persönliche Einstellungen werden nicht überschrieben; der Zielbereich muss noch unverändert sein.

Eine private Zuordnungsdatei enthält beispielsweise:

```json
{
  "version": 1,
  "users": [{
    "legacyUserId": "42",
    "actor": "lesezugang",
    "scopes": ["office"],
    "omitReferences": {}
  }]
}
```

Nicht mehr vorhandene alte Dateien führen zunächst zum Abbruch. Soll ein solcher Verweis ausdrücklich ausgelassen werden, enthält `omitReferences` dessen ursprüngliche Dateikennung als Schlüssel und eine nicht leere Begründung als Wert. Vorschau und Quellenarchiv behalten diese Entscheidung nachvollziehbar. Nicht ausgewählte Benutzer stehen in `unselectedUsers`; nicht darstellbare alte Abschnittszustände, nicht verfügbare oder nicht ausgewählte Verweise und ausdrückliche Auslassungen stehen in `retainedOnly`. Die Vorschau ersetzt deren Prüfung nicht.

## Prüfen und übernehmen

Wie beim Dateiimport ist eine private lokale Datenbankkonfiguration mit Eigentümerzugang nötig. Konfiguration und Zuordnung liegen außerhalb öffentlich erreichbarer Verzeichnisse; auf POSIX ist Modus 0600 erforderlich. Reale Windows-Dateirechte werden gesondert geprüft. Eine gemeinsame Sicherung vor der Übernahme und Schreibruhe im Büro ermöglichen einen nachvollziehbaren Wechsel.

```
npm run migrate:file-preferences -- prepare EIGENTUEMER.json DATEIIMPORT-SHA256 ZUORDNUNG.json NEUE-VORSCHAU.json
npm run migrate:file-preferences -- apply EIGENTUEMER.json NEUE-VORSCHAU.json VORSCHAU-SHA256 NEUES-ERGEBNIS.json
```

Im installierten Paket lautet der Einstieg `node ops/file-preference-import-main.js`. Die Vorschau liest nur. Bei der Übernahme werden Quelle, Rechte, gemeinsame Dateirevision und unveränderte persönliche Zielbereiche erneut geprüft. Alle persönlichen Änderungen und ihr Importbeleg werden zusammen bestätigt oder vollständig zurückgenommen. Die Webrolle kann den Eigentümerimport nicht ausführen oder sein privates Quellenarchiv lesen.

Nach Antwortverlust dieselbe Vorschau mit ihrem Hash und einem neuen Ergebnispfad wiederholen. Ein bestätigter Import wird wiedererkannt und setzt spätere persönliche Bearbeitung nicht zurück. Auch dabei gelten aktuelle Rechte. Vorhandene Ausgabedateien werden nie überschrieben; ein Fehlversuch kann eine leere reservierte Datei hinterlassen.

## Bedeutung und Grenzen

Das Altprogramm behandelte Ordner ohne Schließmarkierung als offen. Diese Vorgabe wird für alle importierten, aktuell sichtbaren Ordner im ausgewählten Bereich übernommen. Mehr als 100 offene Ordner je Bereich brechen ab; es wird nicht still gekürzt. Historische Oberflächenabschnitte wie `sek:bereich` haben keinen entsprechenden neuen Ordner und bleiben im Quellenbestand ausgewiesen.

Je Benutzer gelten höchstens zwölf Favoriten und zehn zuletzt geöffnete Dateien, pro Stapel 100 Benutzer mit jeweils höchstens 100 Bereichen und 4 MiB Vorschau. Alte Öffnungszeitpunkte waren nicht vorhanden: Die Reihenfolge bleibt erhalten, neue Zeitpunkte bezeichnen den Import, nicht historische Öffnungen. Alte Namen und Zusatzangaben bleiben im Quellenarchiv; die aktuelle Oberfläche verwendet die Namen der tatsächlich zugeordneten Dateien. Ein ausschließlich im alten Browser verbliebener lokaler Fallback ist nicht Bestandteil der serverseitigen Quelle.

Die gemeinsame Sicherung enthält persönliche Zustände, Quittungen, ursprünglichen Dateiimport und Nachimportbeleg. Die automatischen Prüfungen decken atomaren Abbruch, Paralleländerung, Rechteentzug, Wiederholung nach Neustart und Wiederherstellung sowie die kompilierte CLI ab. Sie bestätigen keine reale Bürozuordnung oder unabhängige Geräteabnahme.

Bei mehr als 100 historisch aufgeklappten Ordnern verwendet die Vorschau nun die kompakte persönliche Voreinstellung „alle aufgeklappt“ und nennt die ausdrücklich geschlossenen Ordner. Höchstens 100 solcher Ausnahmen sind möglich. Auch später angelegte freigegebene Ordner erscheinen damit offen, entsprechend der historischen Standardansicht. Diese Umstellung ist vor der Übernahme im privaten Vorschauplan sichtbar. Sind sowohl mehr als 100 offene als auch mehr als 100 geschlossene Einzelzustände vorhanden, wird die Übernahme weiterhin vollständig abgewiesen; nichts wird still gekürzt. Ältere bereits bestätigte Pläne und Wiederholungen bleiben erhalten.
