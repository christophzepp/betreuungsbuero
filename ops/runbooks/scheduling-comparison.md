# Termine abstimmen und Bearbeitungszeit reservieren

Diese Funktionen betreffen das modulare PostgreSQL-Projekt. Vor einem Update die vollständige Sicherung prüfen, die Anwendung und alle Kalenderdienste anhalten und als Datenbankeigentümer das bestehende Kommando `npm run admin:identity -- upgrade-rights SCHREIBERROLLE` mit der installierten Schreiberrolle ausführen. Die Aktualisierung ergänzt die Verknüpfung am Termin, schützt sie vor gewöhnlichen Änderungen und erweitert die vorhandene lokale Konfliktauswahl. Die [Anleitung zum Erinnerungsdienst](scheduling-reminders.md) gilt weiterhin. Die Aktualisierung selbst erzeugt weder Termine noch Anbieteranfragen.

## Kalenderabgleich

1. Im betreffenden Einzeltermin oder der Aufgabe **Anbieterwerte vergleichen** öffnen. Prüfen, ob Konto und Ziel stimmen. Ein unbestätigter, gelöschter oder unerreichbarer CalDAV-Eintrag lässt den lokalen Stand unverändert. Bei fehlender Zuordnung oder ungeklärter Freigabe den Eintrag beim Anbieter prüfen.
2. Beide Stände vergleichen. Bei offenen Terminen lassen sich Zeit und Ort gemeinsam oder einzeln übernehmen. Die Zeit umfasst Anfang, Ende, Zeitzone, Ganztagsangabe und die Auswahl bei doppelter Ortszeit. Bei Aufgaben und Wiedervorlagen lässt sich allein der Erledigungsstand übernehmen. Titel und Freitexte bleiben bei allen Teilauswahlen erhalten. Verschobene oder abgehakte Fristen ausschließlich intern bearbeiten. Die Vorschau zeigt solche externen Vorschläge und sperrt ihre Übernahme.
3. Der vollständige Anbieterstand ist eine ausdrückliche Auswahl. Die Vorschau gilt höchstens 30 Minuten und nur für den angezeigten lokalen Bearbeitungsstand. Sie kann Änderungen beim Anbieter seit ihrer Erstellung noch nicht zeigen. Bei Unsicherheit neu vergleichen.
4. Eine Teilauswahl oder **Eigenen Stand behalten** merkt die lokale Fassung für den gesonderten Versand vor. Vor dem Versand auch alle übrigen lokalen Werte und den Freigabekreis prüfen. Der Anbieter erhält beim Senden die vollständige unterstützte Fassung. Wenn die externe Version inzwischen abweicht, erneut vergleichen. Bei einer offenen Zuordnung keine neue Kopie anlegen.

Der CalDAV-Vergleich unterstützt einzelne VEVENT- und VTODO-Objekte mit passender UID, eindeutiger starker Version, bekannten Eigenschaften und passender Sichtbarkeit. Ganztägige Termine verwenden das exklusive externe Ende. Uhrzeiten in UTC werden in der vorhandenen Zeitzone geprüft. Unbekannte Zusatzfelder, veränderte Warnungen, Serien, Gäste und Einladungen blockieren die Übernahme. Beim Ersetzen oder Entfernen eines bekannten Objekts überprüft die Anwendung zuerst Version, UID und Hinweise auf Gäste. Danach gilt weiter die Versionsbedingung beim Schreiben. Die Ermittlung der Kalenderfreigaben beim Anbieter und die Rückübertragung externer Serienausnahmen sind noch offen.

## Zeit blocken

Bei einer offenen einzelnen Aufgabe, Frist oder Wiedervorlage **Zeit blocken** öffnen. Kalender, Tag, Uhrzeit und Dauer wählen. Vorgeschlagen werden 30 Minuten. Pro Block sind 1 bis 1.440 ganze Minuten ohne Wechsel der Zeitverschiebung möglich. Die Auswahl bestätigen und **Zeitblock anlegen** drücken. Das Formular öffnet danach den Kalendertag des Termins. Der neutrale Titel lautet „Bearbeitungszeit“. Fallzuordnung und Sichtbarkeit gelten auch für den Termin. Der Termin erhält keine Texte, Anhänge oder Warnungen der Aufgabe.

Den angelegten Termin im Kalender über **Zeitblock verschieben** oder **Zeit freigeben** jeweils ausdrücklich bestätigen. Ein bereits verbundener Anbieter erhält Änderungen erst nach dem gesonderten Versand. Die Fälligkeit bleibt unverändert. Der Abschluss der Aufgabe erhält den Termin. Ein ungültiger oder bereits veränderter Stand erfordert ein erneutes Öffnen des Kalenders. Unklare Änderungen an einem externen Zeitblock vor einer weiteren Bearbeitung direkt beim Anbieter prüfen.

## Interne Prüfung

```sh
node --import tsx --test --test-concurrency=1 tests/ap17-*.test.ts tests/ap01-23-organization-rights.test.ts
```

Die Tests verwenden temporäre Datenbanken, lokale Dienste und simulierte Antworten. Eine unabhängige Abnahme mit echten Kalendern und Geräten steht aus.
