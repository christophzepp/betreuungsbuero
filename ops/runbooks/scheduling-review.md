# Anbieterwerte ausdrücklich vergleichen und auswählen

Für unterstützte einzelne OpenProject-Aufgaben und Google-Termine bietet die Organisationsübersicht „Anbieterwerte vergleichen“. Die Aktion liest den Anbieterstand und speichert eine private Vorschau. Sie versendet keine Änderung. Andere Anbieter, Serien, gelöschte oder nicht vollständig darstellbare Fremdeinträge werden damit noch nicht aufgelöst.

Die Vorschau zeigt eigenen und fremden Titel, Beschreibung, Status, Priorität sowie Beginn, Fälligkeit, Uhrzeiten, Zeitzone, doppelte Ortszeit und Ort nebeneinander. Sie gilt 30 Minuten und ist an die Organisationsrevision gebunden. Je Benutzer können höchstens 100 nicht abgelaufene Vergleiche offen sein. Fall-/Kontaktverknüpfungen, Sichtbarkeit, Belege und lokale Erinnerungen werden vom Anbieter nicht übernommen.

- **Eigenen Stand behalten:** Die eigenen Angaben bleiben bestehen. Der bestätigte fremde Versionsstand wird als Ausgangsversion festgehalten. Erst „Änderung an Anbieter senden“ versucht anschließend die bedingte externe Änderung. Ein zwischenzeitlich erneut geänderter Anbieterstand führt wieder zu einem Konflikt.
- **Anbieterstand lokal übernehmen:** Nur die in dieser Vorschau gezeigten unterstützten Angaben werden lokal übernommen. Die Vorschau dokumentiert den beobachteten Anbieterzeitpunkt; sie verspricht keine dauerhafte Übereinstimmung mit späteren Fremdänderungen.
- **Ohne Auswahl zurück:** Der bestehende Eintrag bleibt unverändert.

Beide Entscheidungen sind lokale, wiederholbare Befehle mit eigener Quittung und vollständigem Vorher-/Nachher-Verlauf. Die Wiederholung derselben Entscheidung erzeugt keine zweite Änderung. Eine andere Entscheidung mit derselben Befehlskennung wird abgewiesen. Nach lokalem Änderungsstand, Ablauf oder gleichzeitiger Entscheidung muss erneut verglichen werden; eine alte Auswahl überschreibt keine neueren Daten.

Rechte werden beim Erzeugen, Lesen und Auswählen erneut geprüft, einschließlich der ursprünglichen Fallzuordnung der Vorschau. Ein nachträglich verschobener Eintrag macht alte Fallangaben nicht frei zugänglich. Eine bereits gesendete, verspätet zurückkehrende Anbieterantwort darf eine inzwischen ausdrücklich aufgelöste Auswahl nicht mehr ersetzen.

Die gemeinsame Sicherung enthält Vorschauen, Entscheidungen, Quittungen und Rechte. Ein Restore darf diese Daten erst nach der vorgesehenen Wiederherstellungsfreigabe produktiv verwenden. Abgelaufene Vorschauen werden nicht still gelöscht; ihre Aufbewahrung gehört zur gesonderten Retention-Regelung.

Das additive Schema wird im regulären Rechte-Upgrade installiert. Dafür sind Schema-Eigentümerrechte erforderlich; die eingeschränkte Laufzeitrolle erhält nur die vorgesehenen Funktionen und keinen direkten Zugriff auf die private Vorschautabelle. Bestehende Organisationsdaten werden dabei nicht umgeschrieben.

Technische Prüfungen: Rechteentzug einschließlich alter Fallzuordnung, Vorschauablauf, veraltete Revision, konkurrierende Auswahl, identische Wiederholung, veränderte Befehlskennung, verspätete Antworten, unveränderte geschützte Felder, native Bedienung mit/ohne JavaScript sowie Sicherung/Wiederherstellung. Die Anbieterprüfung verwendet synthetische Gegenstellen; die echte OpenProject-Einrichtung benötigt weiterhin ihre eigene Abnahme.

Beim Google-Vergleich werden ganztägige Endgrenzen zurück in das einschließlich gemeinte lokale Datum übertragen. Uhrzeitentermine müssen ohne Rundung mit derselben Minute und Zeitzone darstellbar sein; die genaue frühere/spätere Ortszeit wird geprüft und angezeigt. Gemischte Sommerzeit-Falten, Sekunden-/Untersekundenpräzision, verschiedene Start-/Endzeitzonen, zusätzliche Google-Erinnerungen, abweichende Sichtbarkeit oder reich formatierte Beschreibungen werden ausdrücklich abgewiesen. Unterstützte Beschreibungen bestehen aus Text, maskierten HTML-Zeichen und einfachen Zeilenumbrüchen; ursprüngliche Formatierung wird nicht still verworfen. Teilnehmer, Serien, Konferenzdaten und fremde Kennungen bleiben ausgeschlossen.
