# Erinnerungsdienst (AP11/AP17)

Der Dienst ermittelt fällige Erinnerungen für ausdrücklich eingerichtete Benutzer. Er nutzt die gleichen Kalender-, Aufgaben-, Fall- und Quellberechtigungen wie die Anwendung. Bei regulären Erinnerungen versendet er eine kurze E-Mail mit Anmeldelink und Zeitpunkt. Kritische Hinweise enthalten einen neutralen Text und den Weg zur Organisationsübersicht. Titel, Beschreibung, Fallname und Anhänge bleiben im Büro.

## Einrichtung durch die Administration

Bei einer bestehenden modularen Installation zuerst den Erinnerungsdienst anhalten. Vor dem Neustart der Anwendung als Datenbankeigentümer `npm run admin:identity -- upgrade-rights SCHREIBERROLLE` ausführen. Das ergänzt die Berechtigungen für regionale Warnpläne und die Ermittlung der aktuellen Zuständigkeit. Bei einer Neuinstallation wird das direkt eingerichtet. Für den Erinnerungsdienst auch bei einem Upgrade den folgenden Installationsschritt wiederholen. Bis dahin verweigert der neue Dienst die Übernahme von E-Mails aus einer älteren Warteschlange.

1. Eine private Installationsdatei mit `database` (Datenbankeigentümer) und `writerRole` (installierte eingeschränkte Schreiberrolle) vorbereiten. `REMINDER_WORKER_CONFIG` auf diese Datei setzen und `npm run worker:reminders -- install` ausführen. Die additive Installation verändert keine vorhandenen Termine und ist wiederholbar.
2. Danach eine separate private Betriebsdatei verwenden: `database` enthält ausschließlich die eingeschränkte Schreiberrolle, `mailConfigFile` den absoluten Pfad der privaten E-Mail-Konfiguration. Eigentümer-Zugangsdaten nicht für den laufenden Dienst verwenden.
3. Die E-Mail-Konfiguration enthält `smtp`, `from`, `origin` und `subscriptions`. `smtp` folgt dem vorhandenen SMTP-Vertrag (TLS/STARTTLS, optional `tokenFile` für OAuth-Zugriff); `origin` ist der HTTPS-Ursprung der eigenen Installation. Jeder Eintrag in `subscriptions` enthält `actor` (interne Benutzerkennung), `to` (ausdrücklich gewähltes Postfach) und `catchupHours` (1 bis 8760). Benutzer und zuständiges Büro stimmen Empfänger und Nachholzeitraum ab. Es gibt keine automatisch ausgewählten Empfänger oder externen Kalenderzugänge.
4. Für eine kontrollierte Einzelprüfung `npm run worker:reminders -- once`, für den laufenden Dienst `npm run worker:reminders -- run`. Die Ausführung verwendet die private Betriebsdatei aus `REMINDER_WORKER_CONFIG`. Der Supervisor unterstützt dafür `kind: "reminders"` und `configFile`.

Auf Unix müssen beide Dateien nur dem Dienstkonto zugänglich sein (0600). Für Windows die private Zugriffsregel des Dienstkontos einrichten. Konfiguration und OAuth-Dateien in die gemeinsame verschlüsselte Sicherung aufnehmen; die Warteschlange und Versandbestätigungen liegen in PostgreSQL und gehören zur Datenbanksicherung.

## Termine, Fristen und Bürofristen

Das Formular schlägt für neue Ganztagstermine 09 Uhr am Vortag vor, für Uhrzeitentermine 09 Uhr am selben Tag, höchstens bis zum Terminbeginn. Ein ganzer Tag Vorlauf bei einem Ganztagstermin meint den vorherigen Kalendertag in der angegebenen Zeitzone. Bei Terminen mit Uhrzeit wird der eingestellte Minutenvorlauf vom tatsächlichen Zeitpunkt abgezogen.

Für neue Fristen sieht das Formular Warnungen um 08 Uhr sieben Tage und einen Tag vor der Fälligkeit sowie am Fälligkeitstag vor. Uhrzeit, Vorwarntage, Büroarbeitstage, Feiertagsregion und zusätzliche freie Tage sind je Frist einstellbar. Eine Vorwarnung an einem freien Tag wird zusätzlich am letzten Büroarbeitstag davor ausgegeben. Die ursprüngliche Warnung und die Fälligkeit bleiben erhalten. Ein einzelner Minutenvorlauf hat Vorrang. Bestehende Fristen erhalten keinen automatischen Warnplan.

Zur Auswahl stehen ausschließlich selbst eingetragene freie Tage, die bundesweiten Feiertage oder ein Bundesland mit den bundesweiten und landesweit geltenden Terminen. Die Berechnung verwendet wiederkehrende Regeln, abgeglichen mit der [Feiertagsübersicht 2027 der Deutschen Bundesbank](https://www.bundesbank.de/resource/blob/749314/d727f4a4d67d280c9d80b52c0f275e9c/472B63F073F071307366337C94F8C870/feiertage-in-deutschland-1-data.pdf#page=1). Gemeindespezifische Feiertage, einmalige Sondertage und Betriebsschließungen bitte zusätzlich eintragen. Das Büro sollte die Einstellung jährlich prüfen. Die Berechnung ist keine historische Feiertagsdatenbank.

## Zuständigkeit und tägliche Übersicht

Für neue Fristen ist im Formular „Zuständige Person und aktive Vertretung“ ausgewählt. Bei gemeinsamen Fallfristen gilt die aktuelle Fallzuordnung. Vorrang hat die als Betreuer eingetragene Person. Fehlt diese Zuordnung, gilt die Eigentümerin oder der Eigentümer der Akte, ansonsten die Person, die den Eintrag angelegt hat. Private oder falllose Fristen bleiben im Warnplan bei der anlegenden Person. Die Zuordnung verleiht keine Leserechte. Beide Personen benötigen weiterhin ihre jeweiligen Fall-, Quellen- und Kalenderrechte.

Die eingetragene Vertretung kann im Warnplan zusätzlich durch ein Anfangs- und Enddatum begrenzt werden. Beide Tage zählen mit. Bei zwei leeren Feldern gilt die Zuordnung bis zum Widerruf. Beim Verschicken müssen sowohl der Warnzeitpunkt als auch der aktuelle Tag in den Zeitraum fallen. Vor dem Versand kontrolliert der Dienst erneut die Zuordnung, das aktive Konto und die Rechte. Für den E-Mail-Versand benötigen beide Personen ein eigenes eingerichtetes Abonnement. Bei bestehenden Plänen ohne Empfängerregel bleibt der bisherige Empfängerkreis erhalten, bis das Büro die neue Regel im Formular auswählt.

Die Startseite zeigt bis zu fünf Warnungen, zuerst die kritischen. Die Organisationsansicht zeigt die Gesamtsummen und blättert in Gruppen von 30 Warnungen. Zusätzlich zu heutigen Vorwarnungen bleiben fällige und überfällige offene Fristen sichtbar, unabhängig vom angezeigten Kalenderzeitraum. Maßgeblich sind die aktivierten Quellen. Für kritische Fristen mit zugeordneten Empfängern ist ab dem Tag nach Fälligkeit täglich zur gewählten Ortszeit ein zusätzlicher neutraler E-Mail-Hinweis vorgesehen. Der Dienst erzeugt bei Ausfällen keine nachträgliche Serie täglicher Überfälligkeitsmeldungen. Der normale Nachholzeitraum für geplante Vorwarnungen gilt weiter.

„Bürofristen“ zeigt gemeinsam markierte Fristen im Rahmen der Fall- und Quellenrechte. Berechtigte sehen, wer welche Warnung bestätigt hat. Eine Bestätigung gilt nur für die bestätigende Person und den jeweiligen Zeitpunkt. Die Frist bleibt offen. Die Markierung steuert weder die Warnstufe noch die Zustellung. Beides erzeugt keine externe Kalenderkopie.

## Was bestätigt wird

Vor dem Netzwerkzugriff liegt die Erinnerung dauerhaft in der Datenbank. Zwei Worker dürfen nicht denselben Vorgang gleichzeitig übernehmen. Vor jeder Übernahme werden aktuelle Rechte, Quellenauswahl, Bestätigung und unveränderter Terminstand erneut geprüft. Eine nachträgliche Änderung während des Netzwerkzugriffs kann einen bereits begonnenen SMTP-Versand nicht zurückholen; deshalb enthält die Nachricht keine Fachtexte.

Nach SMTP-Annahme wird `accepted` gespeichert. Das bestätigt die Annahme durch den Mailserver, nicht den Eingang im Postfach. Bei einer verlorenen Antwort ist eine doppelte E-Mail möglich; Wiederholungen behalten dieselbe Message-ID. Ein abgebrochener Worker gibt seinen Vorgang nach zwei Minuten zur erneuten Prüfung frei. Fehlversuche werden mit zunehmendem Abstand (höchstens eine Stunde) wiederholt. Eine Aufgabe oder Erinnerung wird dadurch niemals fachlich bestätigt oder erledigt.

Bei Änderungen des Erinnerungszeitpunkts entsteht ein neuer Versandvorgang; eine reine Textänderung verschickt eine bereits angenommene Erinnerung nicht erneut. Ein neues Empfängerpostfach ist ein neuer Versandweg und kann im gewählten Nachholzeitraum erneut erinnern. Alte Versandbestätigungen bleiben nachvollziehbar. Bestehende unbestätigte Vorgänge werden unabhängig von einem später abgelaufenen Nachholzeitraum erneut geprüft.

## Betrieb und Grenzen

Bei ungeklärten Zeitumstellungen meldet der Dienst die Anzahl unter `timeIssues`. Gültige Warnungen werden weiter bearbeitet. Der Fortschritt der betroffenen Suche bleibt bis zur Korrektur offen. Prüfe die betroffene Serie in der Organisationsansicht und wiederhole den Lauf innerhalb des Nachholzeitraums.

Der erste Lauf bearbeitet den explizit gewählten Nachholzeitraum. War ein zuvor betriebener Dienst länger unterbrochen, meldet er `missedWindow`; ältere, noch nie vorgemerkte Erinnerungen müssen gesondert geprüft werden. Bereits gespeicherte Vorgänge gehen dadurch nicht verloren. Quellen oder Berechtigungen, die beim Vormerken fehlten, werden bei einem späteren Lauf nur innerhalb dieses Zeitraums erneut untersucht.

`once` liefert bei Rückstand, Fehlern oder einer Zeitlücke Exitcode 2. Der laufende Dienst meldet einen Rückstand über die Prozessaufsicht als eingeschränkten Zustand; die AP28-Überwachung kann darüber alarmieren. Ein vollständiger Ausfall des Servers benötigt weiterhin eine unabhängige Überwachung außerhalb dieses Servers. Pro Durchlauf werden höchstens 100 ausstehende Nachrichten je Empfänger abgearbeitet; größere Rückstände bleiben sichtbar gespeichert.

Diese Funktion ist E-Mail-Zustellung. Browser-Push und vollständige Google-/Microsoft-/Vikunja-/OpenProject-Synchronisierung werden damit nicht als erledigt ausgewiesen. Lokale Tests verwenden ausschließlich synthetische Postfächer und SMTP-Testserver; sie sind keine Bestätigung echter Postfachzustellung.
