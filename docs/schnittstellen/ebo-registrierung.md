# Eigenes eBO – Vorbereitung der Produktregistrierung

Arbeitsstand 28.12.2026 · [Bedienung und Alternativen](ebo.md) · Keine Voranfrage an die Justiz versandt, Antrag in Vorbereitung

Der [lokale Teststand](ebo-labor.md) belegt die interne Funktion. Für die Registrierung und die Erprobung mit anderen Teilnehmern bleiben die folgenden Schritte offen.

## Zuerst klären

Die Registrierung des **Produkts** für die EGVP-Infrastruktur und die Einrichtung eines **Postfachs** für eine bestimmte Person oder Organisation sind zwei getrennte Verfahren. Ein Produkt kann mehrere Installationen haben. Ob die hier geplante Verteilung und die verantwortliche Stelle die Teilnahmebedingungen erfüllen, muss das Projektbüro bestätigen. Der amtliche Einstieg sind die [Seite für Drittanwendungen](https://egvp.justiz.de/Drittprodukte/index.php), das [Antragsformular](https://egvp.justiz.de/Drittprodukte/EGVP_Registrierungsverfahren_Teilnahme_Drittprodukte_Antragsformular.doc) und die [technischen Anforderungen A1 bis A25](https://egvp.justiz.de/Drittprodukte/EGVP_Infrastruktur_Anforderungen_Teilnahme_von_Drittanwendungen.pdf).

Für das spätere Postfach müssen insbesondere Inhaber, Identitätsnachweis und sichere Anmeldung geklärt sein. Maßgeblich sind [§ 10 ERVV](https://www.gesetze-im-internet.de/ervv/__10.html), [§ 11 ERVV](https://www.gesetze-im-internet.de/ervv/__11.html) und die [eBO-Informationen der Justiz](https://egvp.justiz.de/buerger_organisationen/index.php). Eine als Text gespeicherte SAFE-ID erfüllt diese Voraussetzungen für sich genommen nicht.

## Eigene Registrierung und der Einsatz von Vibilia

Als eigenes Drittprodukt ist die Sende- und Empfangskomponente „Betreuungsbüro – eBO“ vorgesehen. Der genaue Produktumfang, die verantwortliche Stelle und der beantragte Release müssen vor der Einreichung eindeutig feststehen. Der [Nachweisplan A1–A25](ebo-nachweise.md) trennt vorhandene Bausteine von ausstehenden Prüfungen. Die 0.8.x-Vorschau verarbeitet lokale Pakete mit bis zu 1.000 Dateien und 200 MB. [SAFE und Abruf](ebo-safe.md) sowie der [OSCI-Transport](../../integrations/ebo-osci/README.md) wurden mit synthetischen Testdaten separat erprobt. Das Mailmodul bietet eine lokale Visitenkarte und einen druckbaren Prüfbericht. Eine vollständige Übermittlung an eine externe Gegenstelle ist noch nicht nachgewiesen.

Der [separate Java-Dienst für Vibilia](../../integrations/ebo-vibilia/README.md) bleibt eine zweite Option. Die Justiz unterscheidet eigene Drittprodukte und Fachanwendungen, die ein Drittprodukt einbinden. Die [Nutzungsbedingungen von LOGO](https://download.betreuung.de/vertragsunterlagen/governikus_nutzungsbedingungen.pdf#page=1) nennen die COM Vibilia REST Edition. Gleichzeitig besitzt [eBO.connect eine eigene Registrierungs-ID](https://egvp.justiz.de/Drittprodukte/EGVP_RegistrierungsID_eboconnect.pdf). Die Einordnung unseres Betriebsmodells ist mit dem Projektbüro abzustimmen. Produktkennung, SAFE-ID des Postfachs und Herstellerangaben in der Nachricht sind getrennte Angaben. Keine Kennungen anderer Produkte übernehmen.

Die [ältere Verfahrensbeschreibung](https://egvp.justiz.de/Drittprodukte/EGVP_Antragsverfahren_Teilnahme_von_Drittprodukten_V1_0_beschlossen.pdf#page=4) erwähnt natürliche und juristische Personen und beschreibt eine technische Vorprüfung. Die aktuell verlinkten Unterlagen bestätigen den früheren Ablauf nicht vollständig. Insbesondere vorläufige Kennung, Prüfbescheinigung, Prüfstelle, Kosten, Form der Unterschrift und Versionswechsel sind deshalb Gegenstand der Voranfrage.

Das [Projektbüro der BLK-AG IT-Standards](https://egvp.justiz.de/Ansprechpartner/index.php) ist für Rückfragen per E-Mail erreichbar. Das aktuelle Antragsformular selbst nennt für die förmliche Einreichung das EGVP-Postfach „Projektbüro EGVP“ mit der Nutzer-ID `safe-sp1-1385642473688-014790598`. Die postalische Alternative ist auf begründete Ausnahmefälle beschränkt. Empfänger vor Versand anhand des aktuellen Formulars und des Verzeichnisdienstes prüfen. Persönliche Antragsdaten, unterschriebene Fassungen und Steuerangaben gehören außerhalb der Quellcodeablage.

## Konkreter Zugang zum Testverfahren

Die [VHN-2-Spezifikation der Justiz](https://egvp.justiz.de/Drittprodukte/VHN_2_2_Spezifikation.zip) führt in Version 2.5 im Abschnitt zum Bezug der Teilnehmerzertifikate auf Seite 15 den VHN-2-Dienst als Empfänger des eBO-VHN-Zertifikats. Für **Test-VHN** nennt sie eine gesonderte Anfrage beim Projektbüro der BLK-AG IT-Standards unter `it-standards@justiz.de`. Für die Erprobung dort die Voraussetzungen für den Testzugang und das Verfahren zum Bezug des Test-VHN erfragen. Dieses Verfahren ersetzt weder die Produktregistrierung noch die Einrichtung eines echten Postfachs.

## Muster für eine Voranfrage an das Projektbüro EGVP

**Entwurf zur Freigabe durch den künftigen Hersteller**

Betreff · Teilnahme am OSCI-gestützten Rechtsverkehr mit einem selbst gehosteten eBO-Modul

Sehr geehrte Damen und Herren,

für die quelloffene Fachanwendung „Betreuungsbüro“ entwickeln wir ein eigenes eBO-Modul für die rechtliche Betreuung. Geplant sind ein selbst betriebener Büroserver mit Browseroberfläche und eine getrennte OSCI-Komponente auf Java-Basis. Die Fachanwendung steht unter der AGPL. Wir möchten die Voraussetzungen vor einem Registrierungsantrag klären.

1. Kann die für Entwicklung und Betrieb verantwortliche Stelle in der Rechtsform [ergänzen] als Herstellerin teilnehmen? Welche Anforderungen gelten für den Eigenbetrieb, die Weitergabe an andere Büros, abgeleitete Softwarestände und Versionswechsel?
2. Wie erhalten wir Zugang zu einem getrennten Testsystem mit SAFE-Testidentitäten, Intermediär und VHN2-Dienst? Welche Bedingungen und Kosten gelten für Test und Betrieb?
3. Welche Transportprofile, Schlüssel- und Anmeldeverfahren, Vertrauenslisten, Testfälle und Nachweise sind aktuell für ein eBO erforderlich? Wie werden Herstellerkennung und Testversion vor Abschluss der Registrierung angegeben?
4. Unter welchen Voraussetzungen kann ein bereits eingerichtetes eBO unter Erhalt der SAFE-ID übernommen werden? Welche Regeln gelten für die Übergangsphase und den gleichzeitigen Einsatz mehrerer Produkte?
5. Welche Unterlagen, Ansprechpartner für Störungen und Nachweise zur Wartung benötigen Sie für den Antrag? Welche Teile des Verfahrens ändern sich, wenn ein bereits registriertes Drittprodukt eingebunden wird?

Für Hinweise zum vorgesehenen Ablauf und zu den aktuellen technischen Unterlagen danken wir Ihnen.

Mit freundlichen Grüßen

[Verantwortliche Stelle, Ansprechpartner und dienstliche Kontaktdaten]

## Angaben für das Originalformular

| Bereich | Vorbereiten |
| --- | --- |
| Antragsteller | Firma oder verantwortliche Stelle, Rechtsform, Sitz, Postanschrift, Register- und Steuerangaben soweit einschlägig, Gegenstand, Vertretungsbefugnisse und Kontakt. Bei abweichendem Hersteller auch dessen Angaben. |
| Produkt | Arbeitstitel „Betreuungsbüro – eBO“. Den konkreten freigegebenen Versions- und Releasestand erst bei Antragstellung einsetzen. Die lokale Vorschau ist kein beantragter Stand. |
| Technik | Eigenentwicklung auf Basis der OSCI-Bibliothek. Kein EGVP Enterprise. Verwendung eigener Root-Zertifikate nach Festlegung der Vertrauenskette im Formular beantworten. Lokale Einmalzertifikate sind nur für Tests. |
| Betrieb | Die Auswahl zum Nutzersupport ist von der Mitwirkung bei Störungen zu trennen. Zuständigkeit für Störungen, Updates und Widerrufe festlegen. Verantwortliche Stelle muss Verpflichtungen einschließlich Einwilligungsverwaltung, Umgang mit Änderungen und zulässiger Adressierung anhand der aktuellen Originalfassung prüfen. |
| Versand des Antrags | Offizielles Formular neu laden, Angaben und Erklärungen durch die verantwortliche Person prüfen und freigeben lassen. Empfänger und Übermittlungsweg dem aktuellen Formular entnehmen. Keine echten Fallakten, Zugangsdaten, PINs oder privaten Schlüssel beilegen. |

## Entwicklung und Freigabe

| Schritt | Technische Arbeit | Nachweis vor dem nächsten Betriebsstand |
| --- | --- | --- |
| 1 · Zuständigkeit | Eigenes Produkt und Hostingmodell abklären. Verantwortliche für Schlüssel, Updates, Support und Datenschutz benennen. Abhängigkeiten und Nutzungsrechte prüfen. | Schriftliche Rückmeldung, Testverfahren und verbindliche Spezifikationsstände. Anderenfalls die Alternativen unten verfolgen. |
| 2 · Identität | Für jeden Postfachinhaber Anmeldung, Identifizierung, Einwilligungen und Berechtigungen abbilden. Rollen für Entwurf, Freigabe, Lesen und Vertretung trennen. Schlüssel an einen gesicherten Schlüsseldienst anbinden. Erneuerung, Sperrung, Verlust und Wiederherstellung testen. | Mit Testidentitäten sind Widerruf, Nutzerwechsel und unbefugte Vertretung zuverlässig gesperrt. Kein Schlüsselmaterial in Webspeicher, Protokoll, Büro-JSON oder Supportexport. |
| 3 · Verzeichnis | Den [SAFE-Standard](https://egvp.justiz.de/Drittprodukte/Standard_SAFE_Verzeichnisdienst.pdf) umsetzen. Nur zulässige Ziele anzeigen. Pro Versand einen Empfänger mit aktueller Rolle, Zertifikat, Gültigkeit, Sperrstatus und Intermediär prüfen. Gerichtskennziffern unterstützen nur die Vorauswahl. | Erneute Verzeichnisprüfung direkt vor Versand. Unklarer Adressat, ungültiges Zertifikat oder nicht erreichbares Verzeichnis sperren den Versand. |
| 4 · Versand | Freigegebene Dokumentfassung und Metadaten festschreiben, XJustiz und Dateiregeln prüfen. Den autorisierten [VHN2-Dienst](https://egvp.justiz.de/Drittprodukte/VHN_2_2_Spezifikation.zip) einbinden. Nutzdaten für den Empfänger und Gesamtauftrag für den Intermediär verschlüsseln. Signaturen und Nachweise getrennt behandeln. | Testversand über den vorgesehenen Intermediär. Anbieter, Version, Registrierungs-ID, SAFE-Zuordnung und tatsächliche Dokumente sind nachweisbar verbunden. Keine qualifizierte Signatur des EGVP-Containers. |
| 5 · Eingang | OSCI-Aufträge abrufen, entschlüsseln, Original und Nachweise dauerhaft sichern, prüfen und erst danach quittieren. Auch ältere Formate empfangen. Unlesbare Inhalte zur Nachbearbeitung erhalten, Störungen sichtbar melden. Prüfvermerk und eEB-Anforderung gesondert darstellen. | Testnachrichten kommen vollständig und genau einmal an. Erst nach geprüfter Sicherung aufräumen. Fristen, Bestätigung und eEB bleiben getrennte Vorgänge. |
| 6 · Betrieb | Gültige Mengen- und Formatvorgaben in jeder Schicht unterstützen, große Nachrichten streamen, Schadsoftwareprüfung und barrierearme Bedienung vorsehen. Aufbewahrung, Löschung, Benutzerwechsel, Wiederherstellung und Monitoring mit Ausfallmeldung festlegen. | Vollständige Prüfliste zu A1–A25, Leistungstests, Prüfprotokoll, bestätigte Produktregistrierung sowie betriebliche Freigabe vor Echtbetrieb. |

### Nachweise und Fehlerfälle

- Im Ausgang die fachliche XJustiz-ID getrennt von der OSCI-Transport-ID führen. Vor jeder Übergabe einen stabilen Auftrag samt Dokumentprüfsummen sichern. Bei Zeitüberschreitung den Status beim Dienst abgleichen. Bis dahin „Übermittlung unklar“ melden und automatischen Neuversand sperren.
- Erst nach Prüfung des signierten OSCI-Laufzettels eine Eingangsbestätigung mit `MessageId` und `Creation` ausgeben. Den Zeitpunkt `reception` für eine verfügbare Abholbestätigung gesondert ausweisen. Ein elektronisches Empfangsbekenntnis bedarf eines eigenen fachlichen Vorgangs. Weder eine importierte Datei noch das Öffnen einer Nachricht setzt diese Zustände.
- Parallelversuch mit getrennten Testpostfächern und abgestimmter Abrufzuständigkeit. Vor der Umschaltung offene Sendungen und Eingänge, Herkunftsnachweise, Verfügbarkeit früherer Schlüssel und Archivbestand abgleichen. Rückweg einüben. Bis zur Umstellung das bisherige System verbindlich weiter überwachen. Keine zweite abholende Instanz auf das Produktivpostfach schalten.

## Ersatzwege vorbereiten

**Entwurf für den bisherigen Anbieter oder einen Komponentenhersteller**

Wir möchten ein eBO in die selbst gehostete Fachanwendung „Betreuungsbüro“ integrieren. Können Sie für Ihre registrierte Produktversion eine freigegebene Schnittstelle für Empfängersuche, Entwurf, bestätigten Versand, Abruf, Originalexport, signierte Belege, Prüfvermerk und eEB bereitstellen? Welche Funktionen erfordern eine separate Benutzeroberfläche? Können wir ein vorhandenes Postfach mit unveränderter SAFE-ID und bisheriger Historie weiterführen? Bitte benennen Sie unterstützte Betriebsmodelle, Schlüsselhaltung, Berechtigungen, Datenschutzbedingungen, Lizenzkosten und technischen Support. Für die Erprobung benötigen wir eine Schnittstellenspezifikation, einen Testzugang und synthetische Exportmuster.

**Auswahlregel**
Bei Weg 2 ist zuerst die tatsächlich verwendete Software zu bestimmen. Bei Weg 3 sind die unterstützte registrierte Version und die Bedingungen für die Fachanwendung schriftlich zu bestätigen. Beide Wege müssen die gleichen Nachweise erbringen. Ein Pilot muss mindestens eine erfolgreiche Übermittlung, einen Fehler nach Übergabe, einen Eingangsabruf mit mehreren Anlagen und eine Wiederherstellung ohne Doppelsendung nachweisen. Die [Quellen und Kandidaten](ebo.md) sind getrennt aufgeführt.
