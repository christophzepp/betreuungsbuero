# Jahresberichte auf Originalpositionen

Unter „PDF-Ausgaben“ stehen zwei zusätzliche Ausgaben zur Verfügung: „Jahresbericht mit Vermögenssorge – Originalpositionen“ (sechs Seiten) und „Jahresbericht ohne Vermögenssorge – Originalpositionen“ (fünf Seiten). Die bisherigen Originale mit Anlage bleiben erhalten.

Die Ausgaben enthalten 132 beziehungsweise 49 Eingabefelder. Alle 72 beziehungsweise 32 gedruckten Auswahlkästchen außerhalb des gerichtlichen Verfügungsfeldes sind ausdrücklich auswählbar. Das Verfügungsfeld bleibt unverändert. Leere Antworten bleiben leer; Texte und Beträge wählen keine Kästchen. Beträge und Summen werden als ausdrücklich eingegebener Text übernommen, nicht berechnet.

Jahresbericht und Aufwandspauschale haben getrennte Unterschriften. Jede kann leer bleiben, eine Namenswiedergabe oder ein ausdrücklich ausgewähltes Bild enthalten. Eine Unterschrift wird nie auf das andere Feld übertragen. Die Auswahl bleibt auch beim Prüfen des aktuellen Fallstands erhalten. Bankangaben und Unterschrift stellen keinen Antrag. Antrag, Verzicht und gegebenenfalls Auszahlung aus der Staatskasse müssen ausdrücklich ausgewählt werden; gleichzeitiger Verzicht und Auszahlungsantrag werden zurückgewiesen. Es gibt keinen Versand und keine Buchung.

Die historischen Vordrucke und ihre gedruckten Hinweise werden unverändert erhalten. Die Software bestätigt weder aktuelle rechtliche Eignung noch einen Anspruch auf Aufwandspauschale. Die Verwendung und tatsächliche Beifügung von Nachweisen müssen geprüft werden.

## Archivierte Angaben

Ein archivierter Bericht kann über den vorhandenen Datenstand gewählt werden. Bekannte Text- und Auswahlfelder werden übernommen. Nichtleere Angaben ohne eindeutige Originalposition brechen die Ausgabe ab. Insbesondere sind die alten Auswahlwerte „Angehörige“/„sonstige“ bei der Versorgung und „vierteljährlich“/„nach Bedarf“ bei der Kontakthäufigkeit auf denselben freien Kästchen abgebildet gewesen. Verwenden Sie nun „Weitere Versorgung (Text)“ beziehungsweise „Sonstiger Abstand (Text)“ und die zugehörige ausdrückliche Bezeichnung. Im Bericht ohne Vermögenssorge haben „nein“ und „nicht einschlägig“ zur Wohnraumaufgabe kein gedrucktes Ziel und werden nicht als erfolgreich ausgegeben.

Die historischen Sammelfelder `housing_costs` (Heim-, Unterbringungs- oder Mietkosten) und `housing_cost_carrier` (Kostenträger der Unterkunft) werden ebenfalls zurückgewiesen. Sie belegen weder eine konkrete Miete noch eine Rentenüberleitung. Dafür stehen jetzt ausdrücklich benannte einzelne Miet-, Heimpflege- und Rentenüberleitungsfelder zur Verfügung.

Historische Tabellenfelder wie `assets_detail` und `income_detail` sind noch nicht automatisch in die neuen einzelnen Finanzfelder umgesetzt. Befüllte Tabellen werden zurückgewiesen, nicht abgeschnitten. Für diese Bestände steht die ursprüngliche Ausgabe mit vollständiger Anlage weiterhin zur Verfügung. Diese Erweiterung ist daher keine Bestätigung vollständiger Alt-/Neugleichheit oder des Abschlusses aller AP20-Reste.

## Technischer Ablauf

Berechtigter Formular- oder API-Aufruf → Eingabeprüfung → unveränderlicher Ausgabestand → dauerhafter Auftrag → hashgeprüftes Original → versionsgebundene PDF-Datei. Die optionale API-Eigenschaft `additionalSignatures.allowance` ist ausschließlich für Vorlagen mit diesem zusätzlichen Feld zulässig. Die vorhandene `signature` gehört beim Jahresbericht ausschließlich zum Bericht. Unbekannte Zusatzunterschriften, überlange Texte und falsche Originaldateien werden zurückgewiesen.
