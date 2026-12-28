# Betreuungsverlauf als Arbeitsmappe

Unter der Arbeitsmappenausgabe eines Falls gibt es zwei zusätzliche Downloads: mit Betreuungsverlauf sowie mit Finanzangaben und Betreuungsverlauf. Die bisherigen Downloads enthalten weiterhin nur ihren ausdrücklich gewählten Umfang.

Die Ergänzung liest alle verfügbaren Seiten der Fachfeldhistorien aus den 62 Betreuungsabschnitten. Sie enthält auch die gespeicherten Änderungen inzwischen gelöschter Einträge. Das Blatt „Betreuungsverlauf“ zeigt Bereich, Eintragskennung, Verlaufsnummer, Zugang, Zeitpunkt, Aktion, Herkunft sowie vorherigen und nachfolgenden Feldwert. Die Dokumentation hat eine eigene laufende Verlaufsnummer; diese ist ausdrücklich keine Fallrevision. Die gespeicherte Fallrevision steht gesondert im Kopf.

Lange Werte werden in fortlaufende Teile zerlegt. Die Reihenfolge, leere Zeichenfolgen, null, Nullbeträge, Wahrheitswerte, verschachtelte Werte und Sonderzeichen bleiben in der JSON-Darstellung erhalten. „Verlaufsnachweis“ enthält denselben vollständigen ausgewählten Verlauf als zusammensetzbares JSON. Beide Blätter dienen der Ansicht; sie werden nicht über den Fachfeldimport als Änderungen übernommen.

Alle aktuellen Fall- und Bereichsleserechte sind erforderlich. Die gemeinsame Ausgabe mit Finanzangaben benötigt zusätzlich Finanz- und Bankleserechte. Nach dem Erzeugen der Datei werden Fachstand, Dokumentationsbestand, ausgewählte Finanzangaben und vollständiger Verlauf erneut gelesen und verglichen. Änderungen oder Rechteentzug führen zum Abbruch ohne Download. Die Ausgabe schreibt keine Fachwerte, Quittungen oder Änderungsverläufe.

Die Grenzen sind 10.000 Verlaufsereignisse, 4 MiB Verlaufsdaten, 50.000 Zeilen je Zusatzblatt und insgesamt 8 MiB Arbeitsmappe. Bei Überschreitung entsteht keine abgeschnittene Ausgabe. Endlose, wiederholte oder unpassende Fortsetzungen werden zurückgewiesen.

Unbekannte Rohfelder, Dateiinhalte, Anhangs-/Bankauftragsereignisse und nicht gespeicherte historische Verläufe sind nicht Bestandteil dieser Ergänzung. Nicht registrierte Feldänderungen bleiben in der Datenbank und werden nicht durch den Export zusätzlich freigegeben. Die Ausgabe ersetzt keine Bürosicherung und ist keine vollständige Abnahme aller historischen Exportformate.

## Kalender- und Aufgabenverläufe

Die separate Kalender-/Aufgabenmappe liest jetzt ebenfalls alle Seiten der verfügbaren Verlaufsereignisse, auch oberhalb der bisherigen Abfragegröße von 100 Ereignissen je Eintrag. Die auswählbaren Quellen und bestehenden Leserechte bleiben maßgeblich. Die Ausgabe enthält weiterhin die gespeicherten Ereignisnummern, Aktionen und Zeitpunkte; vollständige frühere Aufgabenwerte, persönliche Erinnerungsquittungen und unveröffentlichte Fallverknüpfungen werden damit nicht ergänzt. Insgesamt gelten 10.000 Ereignisse oder 4 MiB Verlaufsdaten; ungültige Fortsetzungen, Paralleländerungen und Rechteentzug brechen den Download ab.

## Büroverläufe

Die ausgewählte Büroarbeitsmappe liest alle verfügbaren Seiten der Verlaufsmetadaten, auch oberhalb von 500 Ereignissen je Eintrag. Vorherige Feldwerte, gelöschte Büroeinträge und Nachweisdateien sind damit nicht zusätzlich enthalten. Aktuelle Einträge, Auswahl und Zugriffsrechte werden nach dem Erzeugen erneut geprüft; auch eine Änderung eines älteren Verlaufsereignisses bricht den Download ab. Für alle gewählten Bereiche zusammen gelten 10.000 Ereignisse oder 4 MiB Verlaufsdaten. Die übrigen Grenzen von 100 Einträgen je Bereich, 35 Vorlagenblättern und 8 MiB Ausgabe bleiben bestehen.
