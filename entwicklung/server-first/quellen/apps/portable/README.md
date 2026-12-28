# Portabler Dateistart

Der isolierte Build erzeugt `app.html` mit hashgebundener CSP und eigenem Manifest. Einzeldateien für Gesundheitsnotiz und Dokumentation sowie verschlüsselte Formularentwürfe für Fachbereiche und Fallverwaltung lassen sich lokal öffnen. Das Programm enthält keine Falldaten, keine Vorlagen und keine Zugangsdaten. Es verwendet weder Netzwerkzugriffe noch eine Browserdatenbank.

Für den Transport lassen sich bis zu zehn vorhandene Arbeitsdateien desselben Büros und Nutzers in einem Paket prüfen und zusammenstellen. BBPACK2 ergänzt bis zu zehn verschlüsselte Anhänge, die jeweils einer konkreten Arbeitsdatei zugeordnet werden. Die Vorprüfung vergleicht unmittelbar aufeinanderfolgende Paketfassungen einschließlich der Zuordnungen. BBPACK1 bleibt lesbar. Ein individueller Rückimport und eine ausdrückliche Serverübertragung bleiben erforderlich. Die separat geladene PDF-Erweiterung prüft die Ressourcen und erstellt lokale Arbeitskopien. Bei Formularentwürfen sind die Felder einzeln zu wählen.

Der [Betriebsablauf](../../ops/runbooks/portable-work.md) erläutert die Grenzen der Version, die Prüfung vor dem Programmwechsel, die manuelle Transkriptübernahme und die erforderlichen unabhängigen Gerätetests.
