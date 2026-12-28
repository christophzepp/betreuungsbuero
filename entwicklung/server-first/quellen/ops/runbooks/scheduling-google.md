# Einzeltermine abgleichen und neue Serien in Google Calendar anlegen

Der Transport ergänzt CalDAV und OpenProject. Er bearbeitet nach ausdrücklicher Aktion einzelne Termine einer fest zugeordneten Google-Kalenderquelle und kann neue Serien anlegen. Vollständiger Kalenderabruf, automatische OAuth-Erstanmeldung und Google Tasks bleiben separate Restarbeiten.

## Konfiguration

Die Quelle verwendet `provider: "google"`, `kind: "event"` und in `remote` die unveränderte Google-Kalenderkennung. Die private Anbieterdatei enthält dazu:

```json
[{
  "provider": "google",
  "sourceId": "11111111-1111-4111-8111-111111111111",
  "calendarId": "team@example.invalid",
  "tokenFile": "/privater/dienstpfad/google-calendar-token.json"
}]
```

Die Kennungen im Beispiel sind erfunden. Unter Windows ist ein absoluter Windows-Pfad erforderlich. Die Tokendatei verwendet den bereits vorhandenen privaten OAuth-Zustand: `accessToken`, `expiresAt` (Millisekunden seit Unix-Epoche), `refreshToken`, `clientId`, `clientSecret`, `tokenUrl`. Googles Token-Endpunkt ist `https://oauth2.googleapis.com/token`. Eine vorherige Autorisierung mit passenden Calendar-Berechtigungen ist erforderlich. Weder Anmeldedaten noch Token gehören in die Aufgabenquelle, Protokolle oder das Repository. Unix-Dateirechte müssen auf das Dienstkonto begrenzt sein; Windows benötigt entsprechend geprüfte ACLs.

Abgelaufene Token werden unter einer Dateisperre erneuert. Eine erfolgreiche Erneuerung wird vor der Kalenderanfrage dauerhaft gespeichert; parallele oder fehlgeschlagene Erneuerung löst keine verdeckte Wiederholung einer Kalenderänderung aus. Die bestehende Netzwerkprüfung sperrt ungeprüfte private Ziele und Redirects. Kalenderanfragen gehen ausschließlich an `https://www.googleapis.com`.

## Übertragene Angaben und sichtbare Grenzen

Titel, Beschreibung, Ort, Datum/Uhrzeit und Sichtbarkeit werden übertragen. Beschreibungen werden als Text mit maskierten HTML-Zeichen ausgegeben. Ganztägige Termine behalten ihr einschließlich gemeintes lokales Enddatum; für Google wird der Folgetag als ausschließliche Grenze verwendet. Uhrzeitentermine enthalten den bereits fachlich geprüften Zeitpunkt und die IANA-Zeitzone. Doppeldeutige Ortszeiten benötigen weiterhin die ausdrückliche Auswahl „früher“ oder „später“.

Private Termine bleiben privat. Sonstige Termine folgen den bestehenden Sichtbarkeitsregeln des Google-Kalenders; sie werden nicht ausdrücklich als öffentlich markiert. Fall-/Kontaktverknüpfungen, Farben, Prioritäten und lokale Erledigung bleiben lokal. Erinnerungen laufen über den lokalen Erinnerungsdienst; der Transport legt keine zusätzlichen Google-Erinnerungen an.

Eine neue Serie darf ganztägig sein oder innerhalb eines Tages liegen. Sie darf keine Ausnahmen oder ausdrücklich später gewählte doppelte Ortszeiten bei Uhrzeitenterminen enthalten. Die Übertragung erhält Intervall und gegebenenfalls Anzahl oder Enddatum. Bei verlorener Antwort wird die Regel mit dem gefundenen Serieneintrag verglichen. Ein späteres Bearbeiten oder Löschen einer bestehenden Google-Serie bleibt gesperrt, weil deren Versionskennung allein keine zuverlässige Prüfung abweichender Einzeltermine ermöglicht.

Ausnahmen, Anhänge und Besprechungsadressen werden vor einem Anbieterzugriff abgewiesen. Ein bestehender Google-Termin mit Teilnehmern, Konferenzdaten oder anderen nicht unterstützten Eigenschaften wird nicht verändert. Importierte Termine ohne geprüfte externe Zuordnung werden nicht neu angelegt. Es gibt hier keinen Einladungsversand.

## Version, Ungewissheit und Löschen

Neue Termine erhalten eine feste Kennung aus ihrer lokalen UUID. Wiederholungen behalten diese Kennung. Die Anbieterantwort muss zusätzlich eine passende private Herkunftskennung und alle übertragenen Werte bestätigen. Ein Kennungskonflikt führt zunächst zu einer rein lesenden Prüfung; fremde oder abweichende Inhalte werden nicht übernommen.

Änderungen und Löschungen verwenden das ursprüngliche ETag als `If-Match`. Eine fremde Zwischenänderung erzeugt einen Konflikt und erhält den lokalen Entwurf. Nach Antwortverlust schreibt „Anbieterstand prüfen“ nichts: passende Werte bestätigen den Auftrag; eine unveränderte Ausgangsversion erlaubt einen späteren bedingten Versuch. Ein fehlender neu anzulegender Termin erlaubt nur die Wiederholung mit derselben Kennung.

Eine externe Löschung benötigt HTTP 204 oder einen passenden Löschvermerk beim anschließenden Lesen. Ein bloßer HTTP-404-Fehler bestätigt keine Löschung. Eine ausschließlich lokal abgebrochene, noch nie angelegte Aufgabe verursacht keinen Anbieteraufruf und kann später mit derselben Kennung erstmals angelegt werden. Ein bereits extern gelöschter Termin wird nicht still wiederhergestellt; dafür ist eine neue lokale Anlage erforderlich.

Für vollständig darstellbare einzelne Termine steht außerdem der [ausdrückliche Wertevergleich](scheduling-review.md) zur Verfügung. Er friert den gelesenen Stand ein und schreibt bei der Auswahl nur lokal.

Der Quittungsstatus des lokalen Auftrags ist vom externen Synchronisationszustand zu unterscheiden. Ungewisse Antworten bleiben sichtbar. Diese Implementierung ist keine Anbieterabnahme und keine vollständige bidirektionale Kalender-Synchronisierung.

## Quellen und technische Prüfung

Die [Google-Versionsregeln](https://developers.google.com/workspace/calendar/api/guides/version-resources) beschreiben bedingte Änderungen. Das [Anlegen von Terminen](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) erlaubt eine vorgegebene Kennung. Die [Terminreferenz](https://developers.google.com/workspace/calendar/api/v3/reference/events) beschreibt Datumsgrenzen, Sichtbarkeit und Löschvermerke. Die [OAuth-Anleitung](https://developers.google.com/identity/protocols/oauth2/web-server#offline) beschreibt Offline-Zugriff und Token-Erneuerung.

Lokale synthetische Prüfungen decken echten HTTP-Transport, Antwortverlust, Wiederaufnahme nach Neuaufbau des Dienstes, unveränderte Auftragskennung, konkurrierende Änderungen, Löschunsicherheit, fremde Kennungen, unzulässige Daten, Größenbegrenzung, Token-Rotation und die doppelte Ortszeit am Ende der Sommerzeit ab. Ein echtes Google-Konto wird dadurch nicht als eingerichtet oder geprüft ausgewiesen.
