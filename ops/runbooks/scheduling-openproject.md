# OpenProject-Aufgaben übertragen

Dieser Transport ergänzt die vorhandenen CalDAV-Quellen. Er überträgt nach ausdrücklicher Aktion einzelne freigegebene Aufgaben und prüft einen ungewissen Versand rein lesend. Er ist kein vollständiger Import, kein Hintergrundabgleich und keine Abnahme einer konkreten OpenProject-Installation.

## Einrichtung

Die Aufgabenquelle verwendet `provider: "openproject"`, `kind: "task"` und die numerische Projektkennung als Text in `remote`. In der bestehenden privaten Anbieterdatei kommt ein eigener Eintrag hinzu; diese Datei liegt außerhalb des Repositorys und darf auf Unix nur vom Dienstkonto gelesen werden. Ein Beispiel mit ausschließlich erfundenen Werten:

```json
[{
  "provider": "openproject",
  "sourceId": "11111111-1111-4111-8111-111111111111",
  "baseUrl": "https://projekt.example.invalid",
  "authorization": "Basic NUR_EIN_BEISPIEL",
  "projectId": 7,
  "typeId": 3,
  "identityField": 42,
  "statuses": {"open": 1, "done": 8, "cancelled": 9},
  "priorities": {"normal": 2, "high": 5}
}]
```

Projekt, Aufgabentyp, Status und Priorität müssen in der konkreten Installation zusammenpassen und durch den API-Benutzer schreibbar sein. Die Zahlen sind keine allgemeingültigen OpenProject-Standardwerte. Der API-Schlüssel wird nach dem dort konfigurierten Authentifizierungsverfahren als Authorization-Header hinterlegt, bei API-Key/Basic mit Benutzername `apikey`. Zugangsdaten niemals in die Aufgabenquelle oder ins Protokoll schreiben.

`identityField` bezeichnet ein eigens vorgesehenes, filterbares einzeiliges Text-Zusatzfeld, das im Projekt und Aufgabentyp aktiviert ist. Es enthält ausschließlich die lokale Aufgaben-UUID. Die Leseberechtigung muss alle durch diesen Benutzer angelegten Aufgaben umfassen. Das Feld und seine Werte dürfen nicht anderweitig wiederverwendet werden. Der Transport verlangt eine eindeutige, vollständige Abfrage und vergleicht den zurückgegebenen Wert anschließend exakt. Fehlende Filterunterstützung, unvollständige oder mehrdeutige Antworten führen zu keiner bestätigten Übernahme.

Erlaubt ist ein HTTPS-Ursprung ohne Unterpfad. Private Zielnetze erfordern zusätzlich die ausdrückliche bestehende Anbieter-Netzfreigabe; Redirects und ungeprüfte DNS-Ziele werden nicht verfolgt. HTTP ist nur für ausdrücklich freigegebene lokale Testziele vorgesehen.

## Wirkung und Fehlerfälle

- Übertragen werden Titel, Markdown-Beschreibung, Beginn/Fälligkeit als Kalendertage, Status und Priorität. Automatische Terminplanung wird für diese Aufgabe abgeschaltet. Lokale Fall-/Kontaktzuordnung, Farbe, Erinnerung und Historie bleiben lokal; sie werden nicht als OpenProject-Felder ausgegeben.
- Private Aufgaben, Serien, Ausnahmen, Anhänge, Orts-/Besprechungsangaben und andere Eintragsarten werden vor dem ersten Anbieterzugriff abgewiesen. Die lokalen Angaben bleiben erhalten.
- Neue Aufgaben werden vor der Anlage anhand des Zusatzfelds gesucht. Nach Antwortverlust erfolgt keine automatische Wiederholung der Anlage. „Anbieterstand prüfen“ sucht nur lesend; bei fehlendem Treffer bleibt der Ausgang ungewiss. Ein vorhandener exakter Treffer bestätigt die Anlage ohne weitere Schreiboperation. Dies ist keine anbieterseitige Idempotenzgarantie.
- Änderungen verwenden die zuvor bestätigte `lockVersion`. Eine andere Version oder HTTP 409 erzeugt einen Konflikt und erhält den lokalen Entwurf. Nach einem ungewissen Änderungsauftrag ist nur dann eine bedingte Wiederholung zulässig, wenn die ursprüngliche Version noch vorliegt.
- Löschen wird abgewiesen, weil OpenProject damit auch Unteraufgaben und Zeitbuchungen entfernen kann. Stattdessen kann der Benutzer ausdrücklich den Status „abgebrochen“ setzen und diesen übertragen. Es gibt keinen versteckten DELETE-Aufruf.
- Eine lokale Quittung für den Versandauftrag allein beweist keinen externen Erfolg. Entscheidend bleibt der sichtbare Synchronisationszustand. Für unterstützte Einzelaufgaben ist der [ausdrückliche Wertevergleich](scheduling-review.md) verfügbar. Vollständiger Providerabruf, OAuth, Discovery und Push sind gesonderte Restarbeiten.

## Vertragsgrundlage und Prüfung

Grundlage sind die offiziellen [Work-Package-Endpunkte](https://www.openproject.org/docs/api/endpoints/work-packages/) und die [API-Einführung](https://www.openproject.org/docs/api/introduction/). Die API-Schreibweise `customField42` ergibt sich aus dem [Eigenschaftskonverter](https://github.com/opf/openproject/blob/2bb9b51f5a71261df7723af1d39ffc255430162f/lib/api/utilities/property_name_converter.rb) und dem [Filterrepräsentierer](https://github.com/opf/openproject/blob/2bb9b51f5a71261df7723af1d39ffc255430162f/lib/api/v3/queries/filters/query_filter_instance_representer.rb). Textsuche verwendet `~`; anschließend erfolgt ein exakter lokaler Vergleich. [Offizieller Textfiltertest](https://github.com/opf/openproject/blob/2bb9b51f5a71261df7723af1d39ffc255430162f/spec/models/queries/work_packages/filter/custom_fields/contains_text_custom_field_filter_spec.rb).

Die lokalen Tests verwenden einen echten HTTP-Server mit synthetischen Aufgaben und die echte Anwendungs-/Datenbankschicht: verlorene Antwort, Wiederaufnahme ohne zweite Anlage, Status/Priorität, konkurrierende Änderung, uneindeutige/fremde Kennungen, falsche/zu große Antworten und private Konfigurationsdateien. Sie ersetzen keine Praxisprüfung mit einem ausgewählten OpenProject-Server.
