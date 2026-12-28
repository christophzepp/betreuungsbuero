
'use strict';
/* Fassungsnummer, Nutzerentscheid 31.08.2026: Die Software ist unveroeffentlicht, die Zaehlung
   beginnt deshalb bei 0.7 statt bei 1.59.00. Es haengt nichts daran ausser der Anzeige - die
   Nummer wird nirgends verglichen, nur gezeigt (Systemdiagnose, Supportbericht), in den Zustand
   gestempelt und als Dateiname der App-Kopie verwendet.
   Der Dateiname der Auslieferung wurde am selben Tag mitgezogen (…_v159_00.html ->
   …_v0_7.html): 132 Dateien mit 296 Fundstellen - Prüfstände, Serverkonfiguration, Packskript
   und Notizen. APP_FILE in server/index.js bleibt der eine Ort, an dem der Name steht.
   Der Fenstertitel traegt die Nummer jetzt direkt aus dem <title> im Kopf der Datei. Die 44
   historischen document.title.replace(/v1\.…/)-Aufrufe verlangen allesamt ein "v1." und greifen
   bei "v0.7" nicht mehr - sie laufen wirkungslos mit, statt die Nummer wieder hochzusetzen. */
const APP_VERSION='0.7.12';
const STORAGE_KEY='betreuungsbuero_dokumentenassistent_v02';
/* SIGNATURE_DATA (die fest einkodierte Unterschrift, ~240 KB Personenbezug in JEDER Programmkopie)
   wurde ENTFERNT (Nutzerentscheidung 2026-07-17): abgelöst durch das Unterschriften-System
   (__sigStore). Alt-Werte 'builtin'/true aus Bestandsdokumenten sind STILLGELEGT und bedeuten
   „Freilassen" bzw. bei der Dokumentende-Unterschrift „Bereich freilassen" (Nutzerentscheidung:
   alle Dokumente werden neu kuratiert). Das Original liegt als outputs/Unterschrift_hinterlegt.png
   bereit zum Hochladen ins Unterschriften-System. */
/* Nur Platzhalter/Anfangswerte - die echten Bueroangaben kommen aus den Buerostammdaten
   (Buero -> Stammdaten). applyOfficeBranding() ueberschreibt diese Eigenschaften beim
   Anmelden aus dem Bueroprofil; alle Briefkopf-Funktionen lesen OFFICE erst zur Aufrufzeit.
   Personenbezogene Klartextdaten wurden hier am 2026-07-27 entfernt. */
const OFFICE={name:'Muster-Betreuungsbüro',degree:'',address:'Musterstraße 1, 12345 Musterstadt',phone:'0151 0000000',email:'info@example.de',bank:'Musterbank',iban:'DE89370400440532013000',bic:'MUSTDEFFXXX',tax:'00/000/00000'};
// Name mit angehaengtem akademischem Grad fuer Fuss-/Kopfzeilen (Nutzerwunsch Abschnitt BC:
// Studienabschluesse sollen aus den Buerostammdaten kommen statt hartkodiert zu sein).
function officeNameWithDegree(){return OFFICE.name+(OFFICE.degree?` (${OFFICE.degree})`:'')}
function documentSignatureLabel(fallback){return typeof window.__briefkopfSignaturText==='function'?window.__briefkopfSignaturText({reportId:typeof currentReport==='string'?currentReport:undefined}):String(fallback==null?officeNameWithDegree():fallback)}

const COURT_ADDRESS_FALLBACKS={
  'amtsgericht frankenthal':{street:'Bahnhofstraße 33',postal:'67227',city:'Frankenthal (Pfalz)',source:'amtliche Fallback-Anschrift'},
  'amtsgericht frankenthal pfalz':{street:'Bahnhofstraße 33',postal:'67227',city:'Frankenthal (Pfalz)',source:'amtliche Fallback-Anschrift'},
  'amtsgericht lahnstein':{street:'Bahnhofstraße 25',postal:'56112',city:'Lahnstein',source:'amtliche Fallback-Anschrift'}
};

const SOURCE_LABELS={master:'S',manual:'M',ai:'KI',previous:'V',planning:'BW',empty:'-'}, SOURCE_TITLES={master:'aus Stammdaten',manual:'manuell eingegeben',ai:'durch KI-Import',previous:'aus Vorbericht',planning:'aus Bedarfe & Wille synchronisiert',empty:'noch leer'};

const REPORTS=[
  {id:'free_document',title:'Freidokument',icon:'F',group:'freetext',template:'Freies Schreiben',templateDate:'interne dynamische Vorlage',pages:'dynamisch',author:'Betreuungsbüro',authority:'keine amtliche Originalvorlage',sourceUrl:'',sourceLabel:''},
  {id:'initial',title:'Anfangsbericht',icon:'A',group:'reports',template:'Anfangsbericht.pdf',templateDate:'regionaler Vordruck, Stand nicht eindeutig ausgewiesen',pages:'4 Seiten',author:'Justizverwaltung / Betreuungsgericht',authority:'zuständiges Amtsgericht – Betreuungsgericht',sourceUrl:'https://www.justiz.bayern.de/gerichte-und-behoerden/amtsgerichte/ingolstadt/antraege_formulare.php',sourceLabel:'Beispiel einer offiziellen Formularsammlung der Justiz'},
  {id:'annual_assets',title:'Jahresbericht mit Vermögenssorge',icon:'J+',group:'reports',template:'2023-03-01-Jahresbericht-Neu-mit-Vermoegenssorge.pdf',templateDate:'01.03.2023',pages:'3 Seiten',author:'Amtsgericht Mainz',authority:'Amtsgericht Mainz – Betreuungsgericht',sourceUrl:'https://www.die-mainzer-betreuungsvereine.de/wp-content/uploads/go-x/u/a8e16d07-992a-450b-bbf9-dec43e643863/2023-03-01-Jahresbericht-Neu-mit-Vermoegenssorge.pdf',sourceLabel:'Veröffentlichte Originalvorlage'},
  {id:'annual_noassets',title:'Jahresbericht ohne Vermögenssorge',icon:'J-',group:'reports',template:'2023-03-01-Jahresbericht-Neu-ohne-Vermoegenssorge.pdf',templateDate:'01.03.2023',pages:'3 Seiten',author:'Amtsgericht Mainz',authority:'Amtsgericht Mainz – Betreuungsgericht',sourceUrl:'https://www.die-mainzer-betreuungsvereine.de/wp-content/uploads/go-x/u/f8b317c2-fda8-4703-a305-b87c9c246667/2023-03-01-Jahresbericht-Neu-ohne-Vermoegenssorge.pdf',sourceLabel:'Veröffentlichte Originalvorlage'},
  {id:'closing',title:'Schlussbericht',icon:'S',group:'reports',template:'Schlussbericht.pdf',templateDate:'regionaler Vordruck, Stand nicht eindeutig ausgewiesen',pages:'2 Seiten',author:'Justizverwaltung / Betreuungsgericht',authority:'zuständiges Amtsgericht – Betreuungsgericht',sourceUrl:'https://www.justiz.bayern.de/gerichte-und-behoerden/amtsgerichte/ingolstadt/antraege_formulare.php',sourceLabel:'Beispiel einer offiziellen Formularsammlung der Justiz'},
  {id:'court_approval',title:'Betreuungsgerichtliche Genehmigung',icon:'G',group:'reports',template:'--',templateDate:'--',pages:'dynamisch',author:'Betreuungsbüro',authority:'Betreuungsgericht',sourceUrl:'',sourceLabel:''},
  {id:'accounting',title:'Rechnungslegung',icon:'R',group:'finance',template:'VS 14 – Abrechnung über die Verwaltung des Vermögens',templateDate:'04/2005',pages:'4 Seiten',author:'Oberlandesgericht Koblenz',authority:'Oberlandesgericht Koblenz',sourceUrl:'https://skfm.de/images/pdf/downloads/Abrechnung_Verm%C3%B6gen_VS_14.pdf',sourceLabel:'Veröffentlichte Fassung des Vordrucks'},
  {id:'remuneration',title:'Betreuervergütung',icon:'€',group:'finance',template:'Eigene dynamische Arbeitsvorlage',templateDate:'gültige Berechnungslogik ab 01.01.2026',pages:'dynamisch',author:'Betreuungsbüro',authority:'keine amtliche Originalvorlage; interne Arbeitsvorlage',sourceUrl:'',sourceLabel:''},
  {id:'self_management',title:'Selbstverwaltungserklärung',icon:'SV',group:'finance',template:'Selbstverwaltungserklärung zur Vermögensverwaltung',templateDate:'nach Betreuungsrechtsreform ab 01.01.2023',pages:'3 Seiten',author:'Landesjustizverwaltungen / Betreuungsgerichte',authority:'Justizverwaltung; Grundlage § 1865 Abs. 3 BGB',sourceUrl:'https://www.mv-justiz.de/static/MVJ/Zentrale%20Formulare/Amtsgerichte/Betreuung/Landeseinheitliche%20Formulare/F_4449%20Selbstverwaltungserkla%CC%88rung%20gem.%20%C2%A7%201865%20BGB_ausfu%CC%88llbar.pdf',sourceLabel:'Landeseinheitlicher Justizvordruck Mecklenburg-Vorpommern'},
  {id:'discharge',title:'Entlastungserklärung',icon:'E',group:'closingdocs',template:'Verzichts- und Entlastungserklärung nach § 1872 BGB',templateDate:'nach Betreuungsrechtsreform ab 01.01.2023',pages:'1 Seite',author:'Landesjustizverwaltung / Betreuungsgericht',authority:'Justizverwaltung; Grundlage §§ 1872 und 1873 BGB',sourceUrl:'https://www.mv-justiz.de/gerichte-und-staatsanwaltschaften/ordentliche-gerichte/amtsgericht-wismar/Formulare/',sourceLabel:'Offizielle Formularsammlung der Justiz Mecklenburg-Vorpommern'},
  {id:'rent_certificate',title:'Mietbescheinigung',icon:'M',group:'housing',template:'Mietbescheinigung',templateDate:'Stand der eingebundenen Arbeitsvorlage nicht ausgewiesen',pages:'1 Seite',author:'Betreuungsbüro auf Grundlage üblicher Vermieterbescheinigungen',authority:'keine bundesweit einheitliche amtliche Vorlage',sourceUrl:'',sourceLabel:''},
  {id:'rent_certificate_jc',title:'Mietbescheinigung Jobcenter',icon:'JC',group:'housing',template:'Mietbescheinigung einschließlich Heizkostenprüfung',templateDate:'Stand der eingebundenen Arbeitsvorlage nicht ausgewiesen',pages:'4 Seiten',author:'Jobcenter / kommunaler Leistungsträger',authority:'zuständiges Jobcenter; regionaler Vordruck',sourceUrl:'https://www.arbeitsagentur.de/arbeitslos-arbeit-finden/buergergeld',sourceLabel:'Bundesagentur für Arbeit – Bürgergeld'},
  {id:'citizen_benefit_initial',title:'Bürgergeld – Hauptantrag',icon:'HA',group:'social',template:'Jobcenter-Hauptantrag Bürgergeld (HA)',templateDate:'04/2026',pages:'8 Seiten',author:'Bundesagentur für Arbeit',authority:'Bundesagentur für Arbeit / Jobcenter',sourceUrl:'https://www.arbeitsagentur.de/datei/antrag-sgb2_ba042689.pdf',sourceLabel:'Offizieller Hauptantrag Bürgergeld'},
  {id:'citizen_benefit_continuation',title:'Bürgergeld – Weiterbewilligungsantrag',icon:'WBA',group:'social',template:'Jobcenter-Weiterbewilligungsantrag Bürgergeld (WBA)',templateDate:'04/2026',pages:'6 Seiten',author:'Bundesagentur für Arbeit',authority:'Bundesagentur für Arbeit / Jobcenter',sourceUrl:'https://www.arbeitsagentur.de/datei/weiterbewilligungsantrag-sgb2_ba042699.pdf',sourceLabel:'Offizieller Weiterbewilligungsantrag Bürgergeld'},
  {id:'advance_directive',title:'Patientenverfügung',icon:'PV',group:'vorsorge',template:'Textbausteine und Hinweise zur Patientenverfügung',templateDate:'Stand der eingebundenen Fassung',pages:'8 Seiten',author:'Bundesministerium der Justiz',authority:'Bundesministerium der Justiz (BMJ)',sourceUrl:'https://www.bmj.de/DE/Service/Formulare/Formulare_node.html',sourceLabel:'BMJ – Formulare und Muster'},
  {id:'power_of_attorney',title:'Vorsorgevollmacht',icon:'VV',group:'vorsorge',template:'Vollmacht',templateDate:'Januar 2023',pages:'4 Seiten',author:'Bundesministerium der Justiz',authority:'Bundesministerium der Justiz (BMJ)',sourceUrl:'https://www.bmj.de/DE/Service/Formulare/Formulare_node.html',sourceLabel:'BMJ – Formulare und Muster'},
  {id:'funeral_directive',title:'Totenfürsorgeverfügung',icon:'TF',group:'vorsorge',template:'Muster Totenfürsorgeverfügung Rheinland-Pfalz',templateDate:'17.03.2026',pages:'2 Seiten',author:'Ministerium für Wissenschaft und Gesundheit Rheinland-Pfalz',authority:'Land Rheinland-Pfalz',sourceUrl:'https://mwwg.rlp.de/fileadmin/15/Abteilung_2_Gesundheit/Bestattungsgesetz/Muster_Totenfuersorgeverfuegung_17.03.2026.pdf',sourceLabel:'Offizielles Muster Rheinland-Pfalz'},
  {id:'child_benefit_application',title:'Kindergeld – Antrag',icon:'KG',group:'family',template:'kg1-antrag-kindergeld_ba036550.pdf',templateDate:'September 2025',pages:'2 Antragsseiten plus Hinweise',author:'Familienkasse der Bundesagentur für Arbeit',authority:'Bundesagentur für Arbeit – Familienkasse',sourceUrl:'https://www.arbeitsagentur.de/datei/kg1-antrag-kindergeld_ba036550.pdf',sourceLabel:'Offizieller Antrag KG 1'},
  {id:'child_benefit_child_annex',title:'Kindergeld – Anlage Kind',icon:'AnK',group:'family',template:'kg1-anlagekind_ba033765.pdf',templateDate:'September 2025',pages:'4 Seiten',author:'Familienkasse der Bundesagentur für Arbeit',authority:'Bundesagentur für Arbeit – Familienkasse',sourceUrl:'https://www.arbeitsagentur.de/datei/kg1-anlagekind_ba033765.pdf',sourceLabel:'Offizielle Anlage Kind KG 1 AnK'},
  {id:'child_benefit_diversion',title:'Kindergeld – Abzweigungsantrag',icon:'KG↪',group:'family',template:'antraganteiligeskindergeld_ba031880.pdf (KG 11e)',templateDate:'Juli 2022',pages:'2 Seiten',author:'Familienkasse der Bundesagentur für Arbeit',authority:'Bundesagentur für Arbeit – Familienkasse',sourceUrl:'https://www.arbeitsagentur.de/datei/antraganteiligeskindergeld_ba031880.pdf',sourceLabel:'Offizieller Abzweigungsantrag KG 11e'}
];
const REPORT_GROUPS=[
  {id:'freetext',title:'Freitext'},
  {id:'reports',title:'Berichte an das Betreuungsgericht'},
  {id:'finance',title:'Vermögen, Vergütung und Rechnungslegung'},
  {id:'closingdocs',title:'Beendigung und Entlastung'},
  {id:'housing',title:'Wohnen und Mietkosten'},
  {id:'social',title:'Sozialleistungen und Jobcenter'},
  {id:'family',title:'Familie und Kindergeld'},
  {id:'vorsorge',title:'Vorsorge und persönliche Verfügungen'}
];

const COMMON_CONTACT_FIELDS=[
  {id:'last_contact',label:'Letzter persönlicher Kontakt',type:'date',required:true},
  {id:'contact_frequency',label:'Abstände der Kontakte',type:'select',options:['','täglich','wöchentlich','monatlich','vierteljährlich','nach Bedarf','gemeinsamer Hausstand'],required:true},
  {id:'contact_description',label:'Gestaltung der Kontakte und Besprechung der Angelegenheiten',type:'textarea',ai:true,required:true,min:80,full:true,aliases:['kontakte','angelegenheiten besprechen']}
];
const GOAL_FIELDS=[
  {id:'goals',label:'Ziele der Betreuung',type:'textarea',ai:true,required:true,min:80,full:true,aliases:['betreuungsziele','ziele']},
  {id:'measures',label:'Ergriffene und geplante Maßnahmen',type:'textarea',ai:true,required:true,min:80,full:true,aliases:['maßnahmen','massnahmen']},
  {id:'against_will',label:'Handeln gegen den Willen der betreuten Person',type:'textarea',ai:true,min:40,full:true,aliases:['gegen den willen']}
];
const PERSPECTIVE_FIELDS=[
  {id:'discussed',label:'Wurde der Bericht mit der betreuten Person besprochen?',type:'select',options:['','ja','nein'],required:true},
  {id:'discussed_date',label:'Besprochen am',type:'date'},
  {id:'discussed_reason',label:'Falls nein: Begründung',type:'text'},
  {id:'view_contacts',label:'Sichtweise der betreuten Person zu den persönlichen Kontakten',type:'textarea',ai:true,min:50,full:true,aliases:['sichtweise kontakte']},
  {id:'view_goals',label:'Sichtweise zu Betreuungszielen und Maßnahmen',type:'textarea',ai:true,min:50,full:true,aliases:['sichtweise ziele','sichtweise maßnahmen']},
  {id:'view_need',label:'Hält die betreute Person die Betreuung weiterhin für erforderlich?',type:'textarea',ai:true,min:40,full:true,aliases:['betreuung erforderlich']}
];

const SCHEMAS={
free_document:{sections:[{title:'Texteditor',fields:[{id:'free_subject',label:'Standardbetreff für E-Mail und Versand',type:'text',full:true,required:false},{id:'free_reference',label:'Betreff des Schreibens',type:'text',full:true,required:false},{id:'free_text',label:'Dokumenttext',type:'richtext',full:true,required:true,ai:true}]}]},
court_approval:{sections:[
 {title:'1. Vorgang und Genehmigung',fields:[
  /* Kuratierung 12.08.2026: Pflichtfelder ergänzt (vorher 0 required) und Rechtsgrundlage
     nach der Reform 2023 als Auswahl - Beschluss/Umsetzung bleiben optional, weil der Antrag
     der Genehmigung zeitlich vorausgeht. */
  {id:'ca_art',label:'Art der gerichtlichen Genehmigung',type:'text',full:true,required:true,sourcePath:'derived.approvalArt'},
  {id:'ca_rechtsgrundlage',label:'Rechtsgrundlage',type:'select',options:['','Ärztliche Maßnahme (§ 1829 BGB)','Freiheitsentziehende Unterbringung / Maßnahme (§§ 1831, 1832 BGB)','Aufgabe von Wohnraum (§ 1833 BGB)','Vermögensangelegenheit (§§ 1848 ff. BGB)','Sonstige Genehmigung']},
  {id:'ca_vorgang',label:'Vorgang / konkrete Maßnahme',type:'textarea',full:true,required:true,ai:true,sourcePath:'derived.approvalVorgang'},
  {id:'ca_wille',label:'Wille der betroffenen Person',type:'select',options:['','Einwilligung','Widerstand','Beratungsbedarf','Einwilligung nach Beratung','Widerstand nach Beratung'],sourcePath:'derived.approvalWille'},
  {id:'ca_beschluss',label:'Beschluss des Gerichts am',type:'date'},
  {id:'ca_umsetzung',label:'Umsetzung / Vollzug am',type:'date'}
 ]},
 {title:'2. Sachverhalt und Begründung',fields:[
  {id:'ca_begruendung',label:'Fachliche Darstellung des Sachverhalts und der Begründung',type:'textarea',full:true,tall:true,required:true,ai:true,min:40,sourcePath:'derived.approvalDocDefault'}
 ]},
 {title:'3. Ergänzende Angaben',fields:[
  {id:'ca_ergaenzung',label:'Weitere ergänzende Angaben (optional)',type:'textarea',full:true,ai:true}
 ]}
]},
initial:{sections:[
 {title:'1. Persönliche Situation - A. Wohnsituation',fields:[
  {id:'registered_address',label:'Meldeanschrift',type:'text',required:true,sourcePath:'person.address'},
  /* Kuratierung 12.08.2026: Aufenthaltsort kam faelschlich ebenfalls aus person.address und
     doppelte damit nur die Meldeanschrift - die Einrichtung aus den Stammdaten ist der
     fachlich richtige Vorschlag (MASTER_FIELD_PATHS kannte das bereits, der Schema-Pfad
     gewann aber die Aufloesung). */
  {id:'current_residence',label:'Derzeitiger Aufenthaltsort',type:'text',required:true,sourcePath:'person.institution'},
  {id:'residence_type',label:'Art des Aufenthalts',type:'checks',options:['eigene Häuslichkeit','Krankenhaus','Reha- oder Therapieeinrichtung','sonstige Unterkunft','Heim/Einrichtung','geschlossene Abteilung'],required:true,full:true},
  {id:'planned_housing_changes',label:'Geplante Veränderungen',type:'textarea',ai:true,min:30,full:true},
  {id:'housing_notes',label:'Bemerkungen zur Wohnsituation',type:'textarea',ai:true,min:30,full:true}
 ]},
 {title:'1. Persönliche Situation - B. Gesundheit und Versorgung',fields:[
  {id:'treating_doctors',label:'Behandelnde Ärztinnen und Ärzte',type:'textarea',sourcePath:'derived.doctors',full:true},
  {id:'severe_diseases',label:'Schwerwiegende Krankheiten',type:'textarea',ai:true,min:30,full:true},
  {id:'treatment_care',label:'Behandlungen und Pflege',type:'textarea',ai:true,min:40,full:true},
  {id:'resources',label:'Fähigkeiten und Ressourcen',type:'textarea',ai:true,required:true,min:60,full:true},
  {id:'impairments',label:'Beeinträchtigungen und Schwierigkeiten',type:'textarea',ai:true,required:true,min:60,full:true},
  {id:'care_level',label:'Pflegegrad',type:'text',sourcePath:'health.careLevel',combo:'sd_pflegegrad'},
  {id:'care_allowance',label:'Pflegegeld',type:'select',options:['','bewilligt','beantragt','nicht beantragt','nicht einschlägig']},
  {id:'health_notes',label:'Bemerkungen',type:'textarea',ai:true,min:30,full:true}
 ]},
 {title:'1. Persönliche Situation - C. Soziale Situation',fields:[
  {id:'relatives',label:'Angehörige, möglichst mit Anschriften',type:'textarea',sourcePath:'derived.relatives',full:true},
  {id:'family_situation',label:'Familiäre Situation und Kontakte',type:'textarea',ai:true,min:50,full:true},
  {id:'social_contacts',label:'Weitere soziale Kontakte und wichtige Bezugspersonen',type:'textarea',ai:true,min:50,full:true},
  {id:'relationship',label:'Verhältnis zwischen Betreuer und betreuter Person',type:'textarea',ai:true,required:true,min:50,full:true},
  {id:'social_notes',label:'Bemerkungen',type:'textarea',ai:true,min:30,full:true}
 ]},
 {title:'1. Persönliche Situation - D. Aktuelle Lebenslage und Arbeit',fields:[
  {id:'employment_status',label:'Arbeits- oder Beschäftigungssituation',type:'select',options:['','Arbeitsverhältnis','Beschäftigungsangebot / Tagesstruktur','arbeitslos','erwerbsgemindert','Rente','sonstiges']},
  {id:'employer_occupation',label:'Arbeitgeber / Beschäftigung',type:'text'},
  {id:'daily_life',label:'Gestaltung der Alltagssituation',type:'textarea',ai:true,required:true,min:60,full:true}
 ]},
 {title:'2. Ziele der Betreuung und Maßnahmen',fields:[...GOAL_FIELDS,
  {id:'special_matters',label:'Besondere Angelegenheiten, die zu regeln sein werden',type:'textarea',ai:true,min:50,full:true},
  {id:'goal_notes',label:'Bemerkungen',type:'textarea',ai:true,min:30,full:true}
 ]},
 {title:'3. Wünsche der betreuten Person',fields:[
  {id:'can_express_wishes',label:'Kann die betreute Person persönliche Wünsche äußern?',type:'select',options:['','ja','nein','bedingt'],required:true},
  {id:'wishes_care',label:'Wünsche und Erwartungen hinsichtlich der Betreuung',type:'textarea',ai:true,required:true,min:50,full:true},
  {id:'wishes_assets',label:'Wünsche und Erwartungen hinsichtlich der Vermögensverwaltung',type:'textarea',ai:true,min:40,full:true},
  {id:'desired_outcome',label:'Was soll aus Sicht der betreuten Person erreicht werden?',type:'textarea',ai:true,min:50,full:true},
  {id:'prevent_outcome',label:'Was soll aus Sicht der betreuten Person verhindert werden?',type:'textarea',ai:true,min:40,full:true},
  {id:'unfulfillable_wishes',label:'Nicht erfüllbare Wünsche und Gründe',type:'textarea',ai:true,min:40,full:true},
  {id:'self_managed_assets',label:'Welchen Teil des Vermögens verwaltet die betreute Person selbst?',type:'textarea',ai:true,min:25,full:true},
  {id:'first_contact',label:'Erster persönlicher Kontakt',type:'date',required:true},
  {id:'contact_count',label:'Zahl der Kontakte seitdem',type:'number'},
  {id:'future_contacts',label:'Geplante zeitliche Abstände weiterer Kontakte',type:'text',required:true},
  {id:'can_initiate_contact',label:'Kann die betreute Person selbst Kontakt aufnehmen?',type:'select',options:['','ja','nein','bedingt'],required:true},
  {id:'contact_limit_reason',label:'Falls nein/bedingt: Begründung',type:'text'},
  {id:'contact_notes',label:'Bemerkungen',type:'textarea',ai:true,min:30,full:true}
 ]}
]},
annual_assets:{sections:[
 {title:'A. Persönliche Verhältnisse',fields:[
  {id:'residence',label:'Ständiger Aufenthalt',type:'text',required:true,sourcePath:'person.address'},
  {id:'home_placement',label:'Heimunterbringung',type:'select',options:['','ja','nein'],required:true},
  {id:'closed_unit',label:'Geschlossene Abteilung',type:'select',options:['','ja','nein'],required:true},
  {id:'care_providers',label:'Wer versorgt die betreute Person?',type:'checks',options:['versorgt sich selbst','ambulante Pflegedienste','Betreuer/in','Personal des Heims / der Einrichtung','Angehörige','sonstige'],required:true},
  {id:'personal_impression',label:'Persönlicher Eindruck',type:'textarea',ai:true,required:true,min:80,full:true,aliases:['persönlicher eindruck']},
  {id:'condition_change',label:'Entwicklung des Zustands',type:'select',options:['','gebessert','nicht verändert','verschlechtert'],required:true},
  {id:'care_need',label:'Bewertung der weiteren Betreuung',type:'select',options:['','weiter erforderlich','kann aufgehoben werden','Aufgabenbereiche sollten geändert werden'],required:true},
  {id:'care_need_reason',label:'Begründung',type:'textarea',ai:true,required:true,min:60,full:true},
  ...COMMON_CONTACT_FIELDS
 ]},
 {title:'B. Wirtschaftliche Verhältnisse',fields:[
  {id:'assets_detail',label:'Aktueller Stand des Vermögens und der Schulden',type:'assetTable',full:true},
  {id:'custody_cash_control',label:'Kontrolle eines Verwahrgeldkontos',type:'checks',options:['regelmäßige Einsicht in Verwendungsnachweise','Vorlage von Kopien','bestimmungsgemäße Verwendung bestätigt']},
  {id:'income_detail',label:'Monatliche Einkünfte',type:'incomeTable',full:true},
  {id:'housing_costs',label:'Heim-, Unterbringungs- oder Mietkosten pro Monat',type:'number',sourcePath:'accommodation.monthlyCost'},
  {id:'housing_cost_carrier',label:'Kostenträger der Unterkunft',type:'text'},
  {id:'acquisitions',label:'Im Berichtszeitraum erworbene oder geerbte Sachen und Rechte',type:'textarea',ai:true,min:30,full:true},
  {id:'legal_activities',label:'Genehmigungs- oder anzeigepflichtige Tätigkeiten als gesetzlicher Vertreter',type:'textarea',ai:true,min:40,full:true}
 ]},
 {title:'C. Tätigkeit des Betreuers',fields:[...GOAL_FIELDS,
  {id:'other_report',label:'Sonstige berichtenswerte Entwicklungen',type:'textarea',ai:true,required:true,min:80,full:true},
  ...PERSPECTIVE_FIELDS
 ]}
]},
annual_noassets:{sections:[
 {title:'Bericht über die persönlichen Verhältnisse',fields:[
  {id:'residence',label:'Ständiger Aufenthalt',type:'text',required:true,sourcePath:'person.address'},
  {id:'home_placement',label:'Heimunterbringung',type:'select',options:['','ja','nein'],required:true},
  {id:'closed_unit',label:'Geschlossene Abteilung',type:'select',options:['','ja','nein'],required:true},
  {id:'housing_relinquished',label:'Selbst genutzter Wohnraum wurde aufgegeben',type:'select',options:['','ja','nein','nicht einschlägig']},
  {id:'care_providers',label:'Wer versorgt die betreute Person?',type:'checks',options:['versorgt sich selbst','ambulante Pflegedienste','Betreuer/in','Personal des Heims / der Einrichtung','Angehörige','sonstige'],required:true},
  {id:'personal_impression',label:'Persönlicher Eindruck',type:'textarea',ai:true,required:true,min:80,full:true},
  {id:'condition_change',label:'Entwicklung des Zustands',type:'select',options:['','gebessert','nicht verändert','verschlechtert'],required:true},
  {id:'care_need',label:'Bewertung der weiteren Betreuung',type:'select',options:['','weiter erforderlich','kann aufgehoben werden','Aufgabenbereiche sollten geändert werden'],required:true},
  {id:'care_need_reason',label:'Begründung',type:'textarea',ai:true,required:true,min:60,full:true},
  ...COMMON_CONTACT_FIELDS,
  {id:'approx_assets',label:'Ungefährer Vermögensstand (sofern Vermögensverwaltung nicht zum Aufgabenkreis gehört)',type:'number',sourcePath:'derived.totalAssets'}
 ]},
 {title:'Ziele, Maßnahmen und weitere Entwicklungen',fields:[...GOAL_FIELDS,
  {id:'other_report',label:'Was ist sonst zu berichten?',type:'textarea',ai:true,required:true,min:100,full:true,tall:true},
  ...PERSPECTIVE_FIELDS
 ]}
]},
accounting:{sections:[
 {title:'Rechnungszeitraum und Vermögensübersicht',fields:[
  {id:'asset_comparison',label:'Vermögenswerte zu Beginn und am Ende des Rechnungszeitraums',type:'assetComparison',full:true},
  {id:'asset_explanations',label:'Erläuterungen zur Vermögensaufstellung',type:'textarea',ai:true,min:40,full:true}
 ]},
 {title:'Einnahmen und Ausgaben',fields:[
  {id:'transactions',label:'Einzelaufstellung Einnahmen und Ausgaben',type:'transactionTable',full:true},
  {id:'monthly_income',label:'Monatliche Einkünfte',type:'incomeTable',full:true},
  {id:'monthly_allowance',label:'Monatliches Taschen- bzw. Verfügungsgeld',type:'number'}
 ]},
 {title:'Persönliche Verhältnisse',fields:[
  {id:'personal_circumstances',label:'Unterbringung, besondere Vorkommnisse, Tätigkeit und Gesundheitszustand',type:'textarea',ai:true,required:true,min:100,full:true,tall:true}
 ]}
]},
closing:{sections:[
 {title:'1. Veränderungen seit dem letzten Jahresbericht',fields:[
  {id:'end_reason',label:'Grund der Beendigung / des Schlussberichts',type:'select',options:['','Tod der betreuten Person','Aufhebung der Betreuung','Betreuerwechsel','Zuständigkeitswechsel','sonstiger Grund'],required:true},
  {id:'changes_since_last',label:'Änderungen der persönlichen Verhältnisse seit dem letzten Jahresbericht',type:'textarea',ai:true,required:true,min:80,full:true,aliases:['änderungen seit letztem jahresbericht']}
 ]},
 {title:'2. Erben',fields:[
  {id:'possible_heirs',label:'Nur bei Tod: mögliche Erben mit Vorname, Name und Anschrift',type:'textarea',ai:true,min:40,full:true}
 ]},
 {title:'3. Herausgabe von Unterlagen',fields:[
  {id:'documents_status',label:'Status der Herausgabe',type:'select',options:['','herausgegeben','noch nicht herausgegeben','keine Unterlagen vorhanden'],required:true},
  {id:'documents_date',label:'Herausgegeben am',type:'date'},
  {id:'documents_recipient',label:'Empfänger/in mit Anschrift',type:'textarea',full:true},
  {id:'documents_pending_reason',label:'Grund der noch nicht erfolgten Herausgabe',type:'textarea',full:true}
 ]},
 {title:'4. Herausgabe des verwalteten Vermögens',fields:[
  {id:'assets_managed',label:'Wurde Vermögen verwaltet?',type:'select',options:['','ja','nein'],required:true},
  {id:'assets_handover_status',label:'Status der Herausgabe des Vermögens',type:'select',options:['','herausgegeben','noch nicht herausgegeben','nicht einschlägig']},
  {id:'assets_handover_date',label:'Herausgegeben am',type:'date'},
  {id:'assets_recipient',label:'Empfänger/in mit Anschrift',type:'textarea',full:true},
  {id:'assets_pending_reason',label:'Grund der noch nicht erfolgten Herausgabe',type:'textarea',full:true}
 ]},
 {title:'5. Anlagen',fields:[
  {id:'attachments',label:'Beigefügte Unterlagen',type:'checks',options:['Betreuerausweis','Schlussrechnung','Vermögensaufstellung','Belegliste','sonstige']},
  {id:'attachments_other',label:'Sonstige Anlage',type:'text'}
 ]}
]},
remuneration:{sections:[
 {title:'Vergütungsgrundlagen',fields:[
  {id:'rem_stage',label:'Vergütungsstufe',type:'select',options:['','1','2'],required:true},
  {id:'rem_request_type',label:'Antragsart',type:'select',options:['','Erstantrag / Änderung','Folgeantrag'],required:true},
  {id:'rem_continuous',label:'Dauervergütung',type:'select',options:['','ja','nein']},
  /* Kuratierung 12.08.2026: ohne Abrechnungsabschnitte gibt es keinen Vergütungsantrag.
     rem_stage bleibt bewusst zweistufig - die REM_RATES bilden die VBVG-Tabellen B und C ab. */
  {id:'rem_sections',label:'Abrechnungsabschnitte',type:'remunerationTable',full:true,required:true}
 ]}
]},
self_management:{sections:[
 {title:'Betreuungsverfahren und Zeitraum',fields:[
  {id:'sm_period_from',label:'Rechnungslegungszeitraum von',type:'date',required:true},{id:'sm_period_to',label:'bis',type:'date',required:true},
  {id:'sm_scope',label:'Umfang der Selbstverwaltung',type:'checks',options:['sämtliche Einnahmen und Ausgaben selbst veranlasst','Konto vollständig selbst verwaltet','Konto teilweise selbst verwaltet','sämtliche Barabhebungen selbst veranlasst und verwendet'],required:true,full:true}
 ]},
 {title:'Kontodaten und einzelne Verfügungen',fields:[
  {id:'sm_bank',label:'Geldinstitut, Bezeichnung und Ort',type:'text',combo:'sd_institution'},{id:'sm_iban',label:'IBAN',type:'text'},{id:'sm_bic',label:'BIC bei ausländischer Bankverbindung',type:'text'},
  {id:'sm_transactions',label:'Bei teilweiser Selbstverwaltung: selbst vorgenommene Überweisungen, Lastschriften und Abbuchungen',type:'textarea',ai:true,min:30,full:true}
 ]},
 {title:'Erklärung des Betreuers',fields:[
  {id:'sm_discussed',label:'Selbstverwaltungserklärung wurde besprochen und Angaben werden bestätigt',type:'select',options:['','ja','nein'],required:true},
  {id:'sm_assets_care_needed',label:'Vermögenssorge ist trotz Selbstverwaltung weiterhin notwendig',type:'select',options:['','ja','nein'],required:true},
  {id:'sm_no_signature_reason',label:'Grund, falls die betreute Person nicht unterschreiben kann',type:'textarea',ai:true,min:30,full:true},
  {id:'sm_hearing',label:'Persönliche Anhörung möglich?',type:'select',options:['','ja','nein']},{id:'sm_hearing_reason',label:'Falls nein: Begründung',type:'textarea',full:true}
 ]}
]},
discharge:{sections:[
 {title:'Entlastungserklärung',fields:[
  {id:'dis_period_from',label:'Betreuungszeitraum von',type:'date',required:true},{id:'dis_period_to',label:'bis',type:'date',required:true},
  {id:'dis_waiver',label:'Verzicht auf förmliche Schlussabrechnung und gerichtliche Überprüfung',type:'select',options:['','ja','nein'],required:true},
  {id:'dis_release',label:'Entlastung des ehemaligen Betreuers wird erteilt',type:'select',options:['','ja','nein'],required:true},
  {id:'dis_notes',label:'Ergänzende Hinweise oder Einschränkungen',type:'textarea',ai:true,min:30,full:true}
 ]}
]},
rent_certificate:{sections:[
 {title:'Mieter und Wohnung',fields:[
  {id:'rent_tenant',label:'Mieter/in',type:'text',required:true,sourcePath:'person.fullName'},{id:'rent_address',label:'Wohnung: PLZ, Ort, Straße, Hausnummer',type:'text',required:true,sourcePath:'person.address'},
  {id:'rent_floor',label:'Etage / Lage',type:'text'},{id:'rent_status',label:'Nutzungsart',type:'select',options:['','Hauptmieter','Untermieter','Nutzungsberechtigter'],required:true},{id:'rent_furnished',label:'Möblierung',type:'select',options:['','leer','teilmöbliert','vollmöbliert']}
 ]},
 {title:'Mietkosten',fields:[
  /* Kuratierung 12.08.2026: Mietwerte sichtbar aus den Stammdaten vorbelegen (bisher wirkte nur
     die unsichtbare MASTER_FIELD_PATHS-Tabelle fuer rent_basic; rent_extra kam aus der ID-Heuristik). */
  {id:'rent_basic_since',label:'Grundmiete gilt seit',type:'date'},{id:'rent_basic',label:'Monatliche Grundmiete',type:'number',required:true,sourcePath:'accommodation.basicRent'},{id:'rent_extra_since',label:'Neben- und Heizkosten gelten seit',type:'date'},{id:'rent_extra',label:'Monatliche Neben- und Heizkosten',type:'number',required:true},
  {id:'rent_cost_details',label:'Aufschlüsselung der Neben-, Heiz- und sonstigen Wohnkosten',type:'textarea',full:true}
 ]},
 {title:'Angaben über die Wohnung',fields:[
  {id:'rent_first_ready',label:'Erstmals bezugsfertig am',type:'date'},{id:'rent_year',label:'Baujahr',type:'number'},{id:'rent_movein',label:'Einzug am',type:'date'},{id:'rent_size',label:'Wohnfläche in m²',type:'number'},{id:'rent_rooms',label:'Anzahl Räume',type:'number'},{id:'rent_kitchens',label:'Anzahl Küchen',type:'number'},{id:'rent_baths',label:'Anzahl Bäder',type:'number'},{id:'rent_heating',label:'Beheizung und Energieart',type:'textarea',full:true},{id:'rent_people',label:'Anzahl Bewohner',type:'number'}
 ]},
 {title:'Vermieter',fields:[{id:'landlord_name',label:'Name des Vermieters',type:'text'},{id:'landlord_address',label:'Anschrift',type:'textarea',full:true},{id:'landlord_phone',label:'Telefon',type:'text'},{id:'landlord_bank',label:'Bankverbindung',type:'textarea',full:true}]}
]},
rent_certificate_jc:{sections:[
 {title:'1. Angaben zum Mieter',fields:[
  {id:'jc_tenant',label:'Name und Vorname',type:'text',required:true,sourcePath:'person.fullName'},{id:'jc_household',label:'Weitere Haushaltsangehörige',type:'textarea',full:true},{id:'jc_people',label:'Anzahl der Bewohner',type:'number'},{id:'jc_address',label:'Anschrift',type:'text',required:true,sourcePath:'person.address'},{id:'jc_movein',label:'Wohnungseinzug / Bezugstermin',type:'date'},{id:'jc_tenant_type',label:'Mietverhältnis',type:'select',options:['','Hauptmieter','Untermieter']},{id:'jc_related',label:'Verwandtschaft zwischen Mieter und Vermieter?',type:'select',options:['','ja','nein']},{id:'jc_relation',label:'Art des Verwandtschaftsverhältnisses',type:'text'}
 ]},
 {title:'2. Angaben zur Wohnung',fields:[
  {id:'jc_year',label:'Baujahr',type:'number'},{id:'jc_first_ready',label:'Erstmalig bezugsfertig',type:'date'},{id:'jc_modernized',label:'Modernisierung: Zeitpunkt und Maßnahme',type:'textarea',full:true},{id:'jc_rooms',label:'Räume insgesamt',type:'number'},{id:'jc_size',label:'Wohnfläche m²',type:'number'},{id:'jc_commercial',label:'Gewerblich genutzte Fläche m²',type:'number'},{id:'jc_sublet',label:'Untervermietete Fläche m²',type:'number'},{id:'jc_kitchen',label:'Küche vorhanden?',type:'select',options:['','ja','nein']},{id:'jc_bath',label:'Bad vorhanden?',type:'select',options:['','ja','nein']},{id:'jc_furnished',label:'Möblierung',type:'select',options:['','keine','teilmöbliert','vollmöbliert']},{id:'jc_heating',label:'Art der Heizung und Warmwasserbereitung',type:'textarea',full:true}
 ]},
 {title:'3. Wohnungskosten',fields:[
  /* Kuratierung 12.08.2026: Stammdaten-Pfade sichtbar am Feld (Panel zaehlt nur Schema-Pfade;
     die MASTER_FIELD_PATHS-Tabelle deckte dieselben Felder bereits unsichtbar ab). */
  {id:'jc_basic',label:'Monatliche Grundmiete',type:'number',required:true,sourcePath:'accommodation.basicRent'},{id:'jc_commercial_fee',label:'Zuschläge gewerbliche/berufliche Nutzung',type:'number'},{id:'jc_sublet_fee',label:'Untermietzuschlag',type:'number'},{id:'jc_utilities',label:'Nebenkosten',type:'number',sourcePath:'accommodation.serviceCosts'},{id:'jc_heating_cost',label:'Heizkosten',type:'number',sourcePath:'accommodation.heatingCosts'},{id:'jc_heating_consumption',label:'Jährlicher Heizkostenverbrauch l/kWh',type:'number'},{id:'jc_parking',label:'Garage / Stellplatz',type:'number'},{id:'jc_other_costs',label:'Sonstige Kosten',type:'textarea',full:true},{id:'jc_total',label:'Gesamte Mietkosten',type:'number',required:true,sourcePath:'accommodation.totalHousingCost'}
 ]},
 {title:'4. Allgemeines und Vermieter',fields:[
  {id:'jc_billing_date',label:'Jährliche Neben- und Heizkostenabrechnung zum',type:'text'},{id:'jc_rent_since',label:'Miete wird entrichtet seit',type:'date'},{id:'jc_arrears',label:'Mietschulden in Euro',type:'number'},{id:'jc_services_reduction',label:'Mietminderung wegen Sach- und Dienstleistungen',type:'number'},{id:'jc_landlord',label:'Vermieter: Name, Anschrift und Telefon',type:'textarea',full:true}
 ]},
 {title:'Ergänzende Heizkostenangaben',fields:[
  {id:'jc_property_type',label:'Gebäudeart',type:'select',options:['','Einfamilienhaus','Mehrfamilienhaus']},{id:'jc_location',label:'Lage der Wohnung im Haus',type:'text'},{id:'jc_ceiling',label:'Raumhöhe',type:'select',options:['','bis 2,5 m','über 2,5 m']},{id:'jc_heating_age',label:'Alter der Heizung',type:'text'},{id:'jc_energy_certificate',label:'Energieausweis vorhanden?',type:'select',options:['','ja','nein']},{id:'jc_insulation',label:'Fensterisolierung und Wärmedämmung',type:'textarea',full:true},{id:'jc_children',label:'Kinder unter 15 Jahren im Haushalt?',type:'select',options:['','ja','nein']},{id:'jc_health_need',label:'Gesundheitsbedingt erhöhter Heizbedarf?',type:'select',options:['','ja','nein']},{id:'jc_previous_consumption',label:'Vorheriger Heizverbrauch',type:'text'}
 ]}
]},

citizen_benefit_initial:{sections:[
 {title:'A. Persönliche Daten der antragstellenden Person',fields:[
  {id:'ha_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},
  {id:'ha_last_name',label:'Nachname',type:'text',required:true,sourcePath:'person.lastName'},
  {id:'ha_birth_date',label:'Geburtsdatum',type:'text',required:true,sourcePath:'person.birthDate'},
  {id:'ha_birth_name',label:'Geburtsname / früherer Name',type:'text'},
  {id:'ha_birth_place',label:'Geburtsort',type:'text',sourcePath:'person.birthPlace',combo:'sd_ort'},
  {id:'ha_birth_country',label:'Geburtsland',type:'text',combo:'sd_land'},
  {id:'ha_nationality',label:'Staatsangehörigkeit',type:'text',sourcePath:'person.nationality',combo:'sd_nationalitaet'},
  {id:'ha_gender',label:'Geschlecht',type:'select',options:['','männlich','weiblich','divers','keine Angabe']},
  {id:'ha_street',label:'Straße',type:'text',sourcePath:'person.streetOnly'},
  {id:'ha_house_no',label:'Hausnummer',type:'text',sourcePath:'person.houseNumber',combo:'sd_hausnummer'},
  {id:'ha_postal',label:'Postleitzahl',type:'text',sourcePath:'person.postalCode',combo:'sd_plz'},
  {id:'ha_city',label:'Wohnort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
  {id:'ha_postbox',label:'Postfachanschrift',type:'text'},
  {id:'ha_phone',label:'Telefon (freiwillig)',type:'text',sourcePath:'person.phone'},
  {id:'ha_no_fixed_home',label:'Kein fester Wohnsitz?',type:'select',options:['','ja','nein']},
  {id:'ha_living_with',label:'Gegebenenfalls wohnhaft bei (Person / Einrichtung und Anschrift)',type:'textarea',full:true}
 ]},
 {title:'Bankverbindung und Identifikationsnummern',fields:[
  {id:'ha_account_holder',label:'Kontoinhaberin / Kontoinhaber',type:'text',sourcePath:'person.fullName'},
  {id:'ha_iban',label:'IBAN',type:'text'},
  {id:'ha_no_account_reason',label:'Falls keine Bankverbindung: Begründung',type:'textarea',full:true},
  {id:'ha_social_security_status',label:'Renten-/Sozialversicherungsnummer',type:'text'},
  {id:'ha_tax_id',label:'Steuerliche Identifikationsnummer',type:'text'},
  {id:'ha_legal_rep',label:'Gesetzliche Betreuung, Bevollmächtigung oder Vormund vorhanden?',type:'select',options:['','ja','nein']},
  {id:'ha_residence_permit',label:'Gültiger Aufenthaltstitel?',type:'select',options:['','ja','nein']}
 ]},
 {title:'B. Nationalität und Aufenthaltsrecht',fields:[
  {id:'ha_asylum_benefits',label:'Leistungen nach dem Asylbewerberleistungsgesetz?',type:'select',options:['','ja','nein']},
  {id:'ha_asylum_until',label:'Asylbewerberleistungen bis',type:'date'},
  {id:'ha_azr',label:'Ausländerzentralregistriernummer',type:'text'},
  {id:'ha_commitment',label:'Verpflichtungserklärung zur Kostenübernahme vorhanden?',type:'select',options:['','ja','nein']},
  {id:'ha_national_id',label:'Nationale Personenidentifikationsnummer des Herkunftslandes',type:'text'}
 ]},
 {title:'C. Antragstellung',fields:[
  {id:'ha_start_type',label:'Bürgergeld beantragt',type:'select',options:['','ab sofort','ab einem späteren Zeitpunkt'],required:true},
  {id:'ha_start_date',label:'Späterer Zeitpunkt',type:'date'},
  {id:'ha_entry_date',label:'Einreise nach Deutschland (falls zuvor im Ausland gelebt)',type:'date'}
 ]},
 {title:'D. Aktuelle Lebenssituation',fields:[
  {id:'ha_marital_status',label:'Familienstand',type:'select',options:['','ledig','verheiratet','verwitwet','eingetragene Lebenspartnerschaft','dauernd getrennt lebend','geschieden','aufgehobene Lebenspartnerschaft'],required:true},
  {id:'ha_marital_since',label:'Getrennt / geschieden / aufgehoben seit',type:'date'},
  {id:'ha_employable',label:'Erwerbsfähig (mindestens 3 Stunden täglich)?',type:'select',options:['','ja','nein']},
  {id:'ha_single_parent',label:'Alleinerziehend?',type:'select',options:['','ja','nein']},
  {id:'ha_pregnant',label:'Schwanger?',type:'select',options:['','ja','nein']},
  {id:'ha_due_date',label:'Voraussichtlicher Entbindungstermin',type:'date'},
  {id:'ha_under25_parent_outside',label:'Unter 25 und mindestens ein Elternteil außerhalb der Bedarfsgemeinschaft?',type:'select',options:['','ja','nein']},
  {id:'ha_education',label:'Schule, Studium oder Ausbildung?',type:'select',options:['','ja','nein']},
  {id:'ha_books_cost',label:'Kosten für Schulbücher / Arbeitshefte?',type:'select',options:['','ja','nein']},
  {id:'ha_away_training',label:'Während Ausbildung auswärts untergebracht?',type:'select',options:['','ja','nein']},
  {id:'ha_other_benefits',label:'Andere beantragte oder beabsichtigte Leistungen',type:'checks',options:['BAföG','BAB','Wohngeld','Arbeitslosengeld','Rente','Krankengeld','Kindergeld','Kinderzuschlag','Sonstiges'],full:true},
  {id:'ha_expensive_diet',label:'Medizinisch notwendige kostenaufwändige Ernährung?',type:'select',options:['','ja','nein']},
  {id:'ha_disability',label:'Behinderung vorhanden?',type:'select',options:['','ja','nein']},
  {id:'ha_participation',label:'Leistungen zur Teilhabe am Arbeitsleben / Eingliederungshilfe?',type:'select',options:['','ja','nein']},
  {id:'ha_special_need',label:'Unabweisbarer besonderer Bedarf?',type:'select',options:['','ja','nein']},
  {id:'ha_institution',label:'Derzeit oder demnächst in stationärer Einrichtung?',type:'select',options:['','ja','nein']},
  {id:'ha_institution_type',label:'Art der stationären Einrichtung',type:'text',combo:'sd_unterkunftsart'},
  {id:'ha_institution_period',label:'Voraussichtliche Dauer des Aufenthalts',type:'text'}
 ]},
 {title:'E. Bisherige Lebenssituation',fields:[
  {id:'ha_previous_benefits',label:'In den letzten drei Jahren Bürgergeld oder Sozialhilfe beantragt / bezogen?',type:'select',options:['','ja','nein']},
  {id:'ha_previous_benefit_details',label:'Art, Zeitraum und Leistungsträger',type:'textarea',full:true},
  {id:'ha_employment_history',label:'Beschäftigungen der letzten fünf Jahre',type:'textarea',full:true},
  {id:'ha_wage_claims',label:'Ausstehende Lohnansprüche?',type:'select',options:['','ja','nein']},
  {id:'ha_wage_claim_details',label:'Arbeitgeber und Anschrift bei Lohnansprüchen',type:'textarea',full:true},
  {id:'ha_self_employed_history',label:'In den letzten fünf Jahren selbständig / freiberuflich tätig?',type:'select',options:['','ja','nein']},
  {id:'ha_replacement_benefits',label:'Entgeltersatzleistungen und Zeitraum',type:'textarea',full:true},
  {id:'ha_service',label:'Wehrdienst oder freiwilliger Dienst geleistet?',type:'select',options:['','ja','nein']},
  {id:'ha_cared_relatives',label:'Angehörige gepflegt?',type:'select',options:['','ja','nein']},
  {id:'ha_livelihood',label:'Wie wurde der Lebensunterhalt in den letzten fünf Jahren bestritten?',type:'textarea',ai:true,min:40,full:true},
  {id:'ha_third_party_claim',label:'Anspruch gegenüber Dritten, z. B. Schadensersatz oder Erbschaft?',type:'select',options:['','ja','nein']},
  {id:'ha_accident',label:'Unfall oder gesundheitlicher Schaden durch Dritte?',type:'select',options:['','ja','nein']}
 ]},
 {title:'F. Kranken- und Pflegeversicherung',fields:[
  {id:'ha_statutory_insurance',label:'Gesetzlich familien- oder pflichtversichert?',type:'select',options:['','ja','nein']},
  {id:'ha_health_insurer',label:'Krankenkasse',type:'text',sourcePath:'health.insurer',combo:'sd_institution'},
  {id:'ha_private_insurance',label:'Privat, freiwillig gesetzlich oder nicht versichert?',type:'select',options:['','ja','nein']}
 ]},
 {title:'G. Wohnsituation und Bedarfsgemeinschaft',fields:[
  {id:'ha_lives_alone',label:'Wohnt die antragstellende Person allein?',type:'select',options:['','ja','nein']},
  {id:'ha_household_members',label:'Zusammenwohnende Personen und Verhältnis',type:'textarea',full:true},
  {id:'ha_housing_needs',label:'Bedarfe für Unterkunft und Heizung?',type:'select',options:['','ja','nein']}
 ]},
 {title:'H. Anlagen und I. Unterschrift',fields:[
  {id:'ha_attachments',label:'Beigefügte Anlagen / Nachweise',type:'checks',options:['Anlage VM','Kontoauszüge der letzten drei Monate','Anlage EK','Anlage EKS','Anlage KDU','Betreuerausweis / Vollmacht','weitere Anlagen'],full:true},
  {id:'ha_attachments_other',label:'Weitere Anlagen',type:'textarea',full:true},
  {id:'ha_applicant_date',label:'Datum antragstellende Person',type:'date'},
  {id:'ha_guardian_date',label:'Datum Betreuer/in / Vormund',type:'date'}
 ]}
]},
citizen_benefit_continuation:{sections:[
 {title:'A. Persönliche Daten der antragstellenden Person',fields:[
  {id:'wba_period_end',label:'Ende des laufenden Bewilligungszeitraums (MM.JJJJ)',type:'text',required:true},
  {id:'wba_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},
  {id:'wba_last_name',label:'Nachname',type:'text',required:true,sourcePath:'person.lastName'},
  {id:'wba_birth_date',label:'Geburtsdatum',type:'text',required:true,sourcePath:'person.birthDate'},
  {id:'wba_bg_number',label:'Nummer der Bedarfsgemeinschaft',type:'text'}
 ]},
 {title:'B. Wohnsituation',fields:[
  {id:'wba_street',label:'Straße',type:'text',sourcePath:'person.streetOnly'},
  {id:'wba_house_no',label:'Hausnummer',type:'text',sourcePath:'person.houseNumber',combo:'sd_hausnummer'},
  {id:'wba_postal',label:'Postleitzahl',type:'text',sourcePath:'person.postalCode',combo:'sd_plz'},
  {id:'wba_city',label:'Wohnort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
  {id:'wba_lives_alone',label:'Wohnen Sie allein?',type:'select',options:['','ja','nein'],required:true},
  {id:'wba_household_members',label:'Mit welchen Personen wohnen Sie zusammen?',type:'officialTable',tableKey:'household',full:true,hint:'Bis zu 7 Personen entsprechend der amtlichen WBA-Tabelle.'},
  {id:'wba_housing_needs',label:'Entstehen Bedarfe für Unterkunft und Heizung?',type:'select',options:['','ja','nein'],required:true},
  {id:'wba_housing_type',label:'Wohnsituation',type:'select',options:['','Miete / sonstiges Wohnverhältnis','Eigentum']}
 ]},
 {title:'C. Unterkunft und Heizung bei Miete / sonstigem Wohnverhältnis',fields:[
  {id:'wba_basic_rent',label:'Grundmiete monatlich in Euro',type:'number',sourcePath:'accommodation.basicRent'},
  {id:'wba_service_costs',label:'Nebenkosten ohne Heizkosten monatlich in Euro',type:'number',sourcePath:'accommodation.serviceCosts'},
  {id:'wba_heating_costs',label:'Heizkosten monatlich in Euro',type:'number',sourcePath:'accommodation.heatingCosts'},
  {id:'wba_other_housing_costs',label:'Sonstige Wohnkosten monatlich in Euro',type:'number'},
  {id:'wba_inclusive_rent',label:'Pauschalmiete / Inklusivmiete monatlich in Euro',type:'number'}
 ]},
 {title:'D. Unterkunft und Heizung bei Wohneigentum',fields:[
  {id:'wba_owner_area',label:'Genutzte Wohnfläche in m²',type:'number'},
  {id:'wba_owner_costs',label:'Welche Bedarfe entstehen für das Wohneigentum?',type:'checks',options:['Schuldzinsen ohne Tilgungsraten','Nebenkosten ohne Heizkosten','Heizkosten'],full:true,hint:'Aktuelle Nachweise mit jeweiliger Fälligkeit beifügen.'}
 ]},
 {title:'E. Einkommensverhältnisse der Bedarfsgemeinschaft',fields:[
  {id:'wba_employment_income',label:'Einkommen aus Erwerbstätigkeit?',type:'select',options:['','ja','nein']},
  {id:'wba_employment_details',label:'Einkommen aus Erwerbstätigkeit',type:'officialTable',tableKey:'employment',full:true,hint:'Bis zu 4 Personen / Beschäftigungsverhältnisse entsprechend der amtlichen WBA-Tabelle.'},
  {id:'wba_deductions_changed',label:'Werbungskosten / Absetzungen geändert?',type:'select',options:['','ja','nein']},
  {id:'wba_deductions_details',label:'Geänderte Werbungskosten / Absetzungen',type:'officialTable',tableKey:'deductions',full:true,hint:'Bis zu 4 Änderungen entsprechend der amtlichen WBA-Tabelle.'},
  {id:'wba_self_employed',label:'Selbständige oder freiberufliche Tätigkeit?',type:'select',options:['','ja','nein']},
  {id:'wba_allowances',label:'Aufwandsentschädigungen / Aufwandspauschalen?',type:'select',options:['','ja','nein']},
  {id:'wba_allowances_details',label:'Aufwandsentschädigungen / Aufwandspauschalen',type:'officialTable',tableKey:'allowances',full:true,hint:'Bis zu 2 Einträge entsprechend der amtlichen WBA-Tabelle.'},
  {id:'wba_social_income',label:'Einkommen von Sozialleistungsträgern?',type:'select',options:['','ja','nein']},
  {id:'wba_social_income_details',label:'Einkommen von Sozialleistungsträgern',type:'officialTable',tableKey:'socialIncome',full:true,hint:'Bis zu 4 Leistungsarten entsprechend der amtlichen WBA-Tabelle.'},
  {id:'wba_other_income',label:'Andere Einnahmen?',type:'select',options:['','ja','nein']},
  {id:'wba_other_income_details',label:'Art der anderen Einnahmen',type:'textarea',full:true}
 ]},
 {title:'F. Weitere Änderungen',fields:[
  {id:'wba_foreseeable_changes',label:'Absehbare Änderungen der Lebenssituation',type:'checks',options:['Familienstand','Umzug innerhalb der nächsten 6 Monate','Ein- oder Auszug von Personen','Kranken- oder Pflegeversicherung','Erwerbsfähigkeit / gesundheitliche Lage','Ausbildung / Studium','Sonstige Änderungen'],full:true},
  {id:'wba_foreseeable_details',label:'Erläuterungen zu absehbaren Änderungen',type:'textarea',ai:true,min:30,full:true},
  {id:'wba_third_party_claim',label:'Anspruch gegenüber Dritten?',type:'select',options:['','ja','nein']},
  {id:'wba_accident',label:'Unfall oder gesundheitlicher Schaden durch Dritte?',type:'select',options:['','ja','nein']},
  {id:'wba_unreported_changes',label:'Weitere bislang nicht mitgeteilte Änderungen?',type:'select',options:['','ja','nein']},
  {id:'wba_unreported_details',label:'Bislang nicht mitgeteilte Änderungen',type:'officialTable',tableKey:'unreportedChanges',full:true,hint:'Bis zu 4 Änderungen entsprechend der amtlichen WBA-Tabelle.'}
 ]},
 {title:'G. Anlagen und H. Unterschrift',fields:[
  {id:'wba_attachments',label:'Beigefügte Anlagen / Nachweise',type:'checks',options:['Kontoauszüge der letzten drei Monate','Anlage EKS','Verdienstabrechnungen','Nachweise Unterkunft und Heizung','Nachweise Sozialleistungen','weitere Anlagen'],full:true},
  {id:'wba_attachments_other',label:'Weitere Anlagen',type:'textarea',full:true},
  {id:'wba_applicant_date',label:'Datum antragstellende Person',type:'date'},
  {id:'wba_guardian_date',label:'Datum Betreuer/in / Vormund',type:'date'}
 ]}
]},
advance_directive:{sections:[
 {title:'1. Person, Motivation und Werte',fields:[
  /* Kuratierung 12.08.2026: Die verfuegende Person stand bisher nirgends im Dokument -
     ohne Name/Geburtsdatum/Anschrift ist eine Patientenverfuegung nicht zuordenbar. */
  {id:'ad_person_name',label:'Name der verfügenden Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'ad_person_birth',label:'Geburtsdatum',type:'date',sourcePath:'person.birthDate'},
  {id:'ad_person_address',label:'Anschrift',type:'text',required:true,full:true,sourcePath:'person.address'},
  {id:'ad_motivation',label:'Motivation, Wünsche, Werte und Lebensbild',type:'textarea',ai:true,required:true,min:100,full:true,tall:true},{id:'ad_experiences',label:'Erfahrungen und Befürchtungen zu Krankheit, Leiden und Sterben; bekannte Erkrankungen',type:'textarea',ai:true,min:80,full:true}
 ]},
 {title:'2. Situationen, in denen die Verfügung gelten soll',fields:[
  {id:'ad_situations',label:'Geltungssituationen',type:'checks',options:['unabwendbarer unmittelbarer Sterbeprozess','Endstadium einer unheilbaren tödlichen Erkrankung','unwiederbringlicher Verlust der Einsichts- und Kommunikationsfähigkeit durch Gehirnschädigung','weit fortgeschrittener Hirnabbauprozess mit fehlender natürlicher Nahrungsaufnahme','eigene ergänzende Situation'],required:true,full:true},{id:'ad_situation_other',label:'Eigene ergänzende Beschreibung',type:'textarea',full:true}
 ]},
 {title:'3. Ärztliche und pflegerische Maßnahmen',fields:[
  {id:'ad_general_treatment',label:'Grundentscheidung zu lebenserhaltenden Maßnahmen',type:'select',options:['','lebenserhaltende Maßnahmen unterlassen/einstellen, palliativ behandeln','alle medizinisch indizierten Maßnahmen durchführen'],required:true},
  {id:'ad_pain',label:'Schmerz- und Symptombehandlung',type:'select',options:['','fachgerecht einschließlich bewusstseinsdämpfender Mittel wenn erforderlich','fachgerecht ohne bewusstseinsdämpfende Mittel']},
  {id:'ad_nutrition',label:'Künstliche Ernährung',type:'select',options:['','beginnen/weiterführen','unterlassen/einstellen']},{id:'ad_fluids',label:'Künstliche Flüssigkeitszufuhr',type:'select',options:['','beginnen/weiterführen','unterlassen/einstellen']},{id:'ad_ventilation',label:'Künstliche Beatmung',type:'select',options:['','durchführen','nicht durchführen/einstellen']},{id:'ad_dialysis',label:'Dialyse',type:'select',options:['','durchführen','nicht durchführen/einstellen']},{id:'ad_antibiotics',label:'Antibiotika',type:'select',options:['','zulassen','nur zur Beschwerdelinderung']},{id:'ad_blood',label:'Blut oder Blutbestandteile',type:'select',options:['','zulassen','nicht gestatten']},{id:'ad_circulation',label:'Kreislaufstabilisierende Medikamente',type:'select',options:['','zulassen','nicht gestatten']},{id:'ad_resuscitation',label:'Wiederbelebung',type:'select',options:['','durchführen','unterlassen']},{id:'ad_organs',label:'Organspende',type:'select',options:['','Zustimmung laut Organspendeausweis','Ablehnung']},{id:'ad_organ_priority',label:'Bei Konflikt zwischen Organspende und Patientenverfügung',type:'select',options:['','Organspende geht vor','Patientenverfügung geht vor']}
 ]},
 {title:'4. Aufenthalt und Begleitung',fields:[
  {id:'ad_stay',label:'Gewünschter Aufenthaltsort und Versorgung',type:'checks',options:['vertraute Umgebung','Hospiz','Pflegeeinrichtung','Krankenhaus','Palliativteam'],full:true},{id:'ad_companions',label:'Begleitpersonen und spirituelle Begleitung',type:'textarea',full:true},{id:'ad_stay_notes',label:'Persönliche Ergänzungen zur Unterbringung und Begleitung',type:'textarea',ai:true,min:50,full:true}
 ]},
 {title:'5. Vertrauenspersonen und weitere Verfügungen',fields:[
  {id:'ad_hearing_person',label:'Person, die vor Entscheidungen angehört werden soll',type:'textarea',full:true},{id:'ad_excluded_person',label:'Personen, die nicht angehört werden sollen',type:'textarea',full:true},{id:'ad_power',label:'Vorsorgevollmacht vorhanden?',type:'select',options:['','ja','nein']},{id:'ad_authorized_person',label:'Bevollmächtigte Person',type:'textarea',full:true},{id:'ad_care_directive',label:'Betreuungsverfügung vorhanden?',type:'select',options:['','ja','nein']},{id:'ad_desired_carer',label:'Gewünschte Betreuungsperson',type:'textarea',full:true}
 ]},
 {title:'6. Aufklärung, Unterschrift und Hinterlegung',fields:[
  {id:'ad_medical_advice',label:'Ärztliche Beratung / Aufklärung',type:'select',options:['','darauf verzichtet','ärztlich beraten und aufgeklärt']},{id:'ad_supported_by',label:'Bei der Erstellung unterstützt durch',type:'textarea',full:true},{id:'ad_storage',label:'Aufbewahrungsorte der Originale und Kopien',type:'textarea',full:true},{id:'ad_witness',label:'Optionale Zeugin / optionaler Zeuge',type:'textarea',full:true}
 ]}
]},
power_of_attorney:{sections:[
 {title:'Vollmachtgeber und bevollmächtigte Person',fields:[
  {id:'poa_grantor',label:'Vollmachtgeber/in',type:'text',required:true,sourcePath:'person.fullName'},{id:'poa_grantor_birth',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},{id:'poa_grantor_birthplace',label:'Geburtsort',type:'text',sourcePath:'person.birthPlace',combo:'sd_ort'},{id:'poa_grantor_address',label:'Adresse',type:'text',sourcePath:'person.address'},{id:'poa_grantor_contact',label:'Telefon, Telefax, E-Mail',type:'text'},
  {id:'poa_agent',label:'Bevollmächtigte Person: Name und Vorname',type:'text',required:true},{id:'poa_agent_birth',label:'Geburtsdatum / Geburtsort',type:'text'},{id:'poa_agent_address',label:'Adresse',type:'textarea',full:true},{id:'poa_agent_contact',label:'Telefon, Telefax, E-Mail',type:'text'}
 ]},
 {title:'1. Gesundheitssorge und Pflegebedürftigkeit',fields:[
  {id:'poa_health_general',label:'Gesundheitssorge und Pflege',type:'select',options:['','ja','nein'],required:true},{id:'poa_risky_treatment',label:'Einwilligung/Ablehnung besonders riskanter Behandlungen nach § 1829 BGB',type:'select',options:['','ja','nein']},{id:'poa_records',label:'Krankenunterlagen und Schweigepflichtentbindung',type:'select',options:['','ja','nein']},{id:'poa_detention',label:'Freiheitsentziehende Unterbringung',type:'select',options:['','ja','nein']},{id:'poa_restraints',label:'Freiheitsentziehende Maßnahmen',type:'select',options:['','ja','nein']},{id:'poa_coercion',label:'Ärztliche Zwangsmaßnahmen',type:'select',options:['','ja','nein']},{id:'poa_hospital_transport',label:'Verbringung zu stationärem Aufenthalt bei möglicher Zwangsmaßnahme',type:'select',options:['','ja','nein']}
 ]},
 {title:'2. Aufenthalt und Wohnungsangelegenheiten',fields:[
  {id:'poa_residence',label:'Aufenthalt bestimmen',type:'select',options:['','ja','nein']},{id:'poa_current_lease',label:'Rechte und Pflichten aus bestehendem Mietvertrag, Kündigung, Haushaltsauflösung',type:'select',options:['','ja','nein']},{id:'poa_new_lease',label:'Neuen Wohnungsmietvertrag abschließen und kündigen',type:'select',options:['','ja','nein']},{id:'poa_care_contract',label:'Wohn- und Betreuungsvertrag abschließen und kündigen',type:'select',options:['','ja','nein']}
 ]},
 {title:'3. Behörden und 4. Vermögenssorge',fields:[
  {id:'poa_authorities',label:'Vertretung bei Behörden, Versicherungen, Renten- und Sozialleistungsträgern',type:'select',options:['','ja','nein']},{id:'poa_assets',label:'Vermögen verwalten und Rechtsgeschäfte vornehmen',type:'select',options:['','ja','nein']},{id:'poa_disposals',label:'Über Vermögensgegenstände verfügen',type:'select',options:['','ja','nein']},{id:'poa_payments',label:'Zahlungen und Wertgegenstände annehmen',type:'select',options:['','ja','nein']},{id:'poa_liabilities',label:'Verbindlichkeiten eingehen',type:'select',options:['','ja','nein']},{id:'poa_bank',label:'Vertretung bei Konten, Depots und Safes',type:'select',options:['','ja','nein']},{id:'poa_gifts',label:'Rechtlich zulässige Schenkungen',type:'select',options:['','ja','nein']},{id:'poa_exclusions',label:'Ausgeschlossene Geschäfte',type:'textarea',full:true}
 ]},
 {title:'5. bis 10. Weitere Regelungen',fields:[
  {id:'poa_post',label:'Post und Fernmeldeverkehr',type:'select',options:['','ja','nein']},{id:'poa_court',label:'Vertretung vor Gericht',type:'select',options:['','ja','nein']},{id:'poa_subpower',label:'Untervollmacht erteilen',type:'select',options:['','ja','nein']},{id:'poa_care_nomination',label:'Bevollmächtigte Person soll gegebenenfalls als Betreuer/in bestellt werden',type:'select',options:['','ja','nein']},{id:'poa_after_death',label:'Geltung über den Tod hinaus',type:'select',options:['','ja','nein']},{id:'poa_other',label:'Weitere Regelungen',type:'textarea',full:true}
 ]}
]},
/* 24.08.2026: Schema an die RLP-Totenfuersorgeverfuegung angeglichen. Der Vordruck laesst genau
   eine von fuenf Bestattungsarten zu, jede mit eigener Detailzeile, und benennt drei Personen mit
   je vier Angaben. Die frueheren Sammel-Freitexte liessen sich darauf nicht abbilden. */
funeral_directive:{sections:[
 {title:'1. Verfügende Person',fields:[
  {id:'fd_name',label:'Vorname und Name',type:'text',required:true,sourcePath:'person.fullName'},{id:'fd_birth',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},{id:'fd_street',label:'Straße und Hausnummer',type:'text',sourcePath:'person.street'},{id:'fd_postal_city',label:'Postleitzahl und Ort',type:'text',sourcePath:'person.postalCity'}
 ]},
 {title:'2. Gewünschte Bestattungsart',fields:[
  {id:'fd_burial_type',label:'Gewählte Bestattungsart',type:'select',required:true,hint:'Der Vordruck lässt genau eine Form zu. Die Einäscherung selbst ist im Vordrucktext bereits erklärt.',options:['','Flussbestattung','Ausbringung der Asche außerhalb von Friedhöfen','Aushändigung der Urne an bestimmte Personen zur privaten Aufbewahrung','Aushändigung von Teilen der Asche zur würdevollen Weiterverarbeitung','Tuchbestattung']},
  {id:'fd_river',label:'Flussbestattung: Rhein, Mosel, Lahn oder Saar',type:'text',full:true},
  {id:'fd_scatter_place',label:'Ausbringung der Asche: an folgender Stelle',type:'text',full:true},
  {id:'fd_urn_division',label:'Urnenaushändigung: Teilung der Asche',type:'select',options:['','mit Teilungsmöglichkeit','ohne Teilungsmöglichkeit']},
  {id:'fd_urn_processing',label:'Weiterverarbeitung zu',type:'text',full:true,hint:'Zum Beispiel Schmuckstück, künstlicher Edelstein, Keramik oder Gemälde.'},
  {id:'fd_partial_processing',label:'Aushändigung von Ascheteilen: Weiterverarbeitung zu',type:'text',full:true},
  {id:'fd_remaining_ashes',label:'Verbleibende Asche: Bestattung',type:'text',full:true,hint:'Zum Beispiel auf dem Friedhof oder im Begräbniswald.'}
 ]},
 {title:'3. Bestimmte Person für die Totenfürsorge',fields:[
  {id:'fd_primary_name',label:'Vorname und Name',type:'text',required:true},{id:'fd_primary_birth',label:'Geburtsdatum',type:'text'},{id:'fd_primary_street',label:'Straße und Hausnummer',type:'text'},{id:'fd_primary_postal_city',label:'Postleitzahl und Ort',type:'text'}
 ]},
 {title:'4. Ersatzperson',fields:[
  {id:'fd_substitute_name',label:'Vorname und Name',type:'text',hint:'Falls die zuvor bestimmte Person den Wunsch nicht umsetzen will oder kann.'},{id:'fd_substitute_birth',label:'Geburtsdatum',type:'text'},{id:'fd_substitute_street',label:'Straße und Hausnummer',type:'text'},{id:'fd_substitute_postal_city',label:'Postleitzahl und Ort',type:'text'}
 ]},
 {title:'5. Empfänger des Erinnerungsstücks',fields:[
  {id:'fd_memorial_name',label:'Vorname und Name',type:'text'},{id:'fd_memorial_birth',label:'Geburtsdatum',type:'text'},{id:'fd_memorial_street',label:'Straße und Hausnummer',type:'text'},{id:'fd_memorial_postal_city',label:'Postleitzahl und Ort',type:'text'}
 ]}
]},
child_benefit_application:{sections:[
 {title:'1. Angaben zur antragstellenden Person',fields:[
  {id:'kg_number',label:'Kindergeld-Nr. (falls vorhanden)',type:'text'},{id:'kg_attachments_count',label:'Anzahl beigefügter Anlagen Kind',type:'number'},{id:'kg_tax_id',label:'Steuerliche Identifikationsnummer',type:'text',sourcePath:'person.taxId'},{id:'kg_phone',label:'Telefonische Rückfrage tagsüber',type:'text',sourcePath:'person.phone'},
  {id:'kg_last_name',label:'Familienname',type:'text',required:true,sourcePath:'person.lastName'},{id:'kg_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},{id:'kg_title',label:'Titel',type:'text',sourcePath:'person.title',combo:'sd_titel'},{id:'kg_birth_name',label:'Geburtsname / frühere Familiennamen',type:'text'},
  {id:'kg_birth_date',label:'Geburtsdatum',type:'text',required:true,sourcePath:'person.birthDate'},{id:'kg_birth_place',label:'Geburtsort',type:'text',sourcePath:'person.birthPlace',combo:'sd_ort'},{id:'kg_gender',label:'Geschlecht',type:'select',options:['','männlich','weiblich','divers','keine Angabe']},{id:'kg_nationality',label:'Staatsangehörigkeit',type:'text',sourcePath:'person.nationality',combo:'sd_nationalitaet'},
  {id:'kg_address',label:'Anschrift (Straße, Hausnummer, PLZ, Ort, Staat)',type:'text',required:true,sourcePath:'person.address'},{id:'kg_marital_status',label:'Familienstand',type:'select',options:['','ledig','verheiratet','eingetragene Lebenspartnerschaft','geschieden','aufgehobene Lebenspartnerschaft','verwitwet','dauernd getrennt lebend']},{id:'kg_marital_since',label:'Familienstand seit',type:'text'}
 ]},
 {title:'2. Ehe-/Lebenspartner oder anderer Eltern-/Stiefelternteil im gemeinsamen Haushalt',fields:[
  {id:'kg_partner_tax_id',label:'Steuerliche Identifikationsnummer',type:'text'},{id:'kg_partner_name',label:'Familienname, Vorname und Titel',type:'text'},{id:'kg_partner_birth',label:'Geburtsdatum',type:'text'},{id:'kg_partner_nationality',label:'Staatsangehörigkeit',type:'text',combo:'sd_nationalitaet'},{id:'kg_partner_gender',label:'Geschlecht',type:'select',options:['','männlich','weiblich','divers','keine Angabe']},{id:'kg_partner_birth_name',label:'Geburtsname / frühere Familiennamen',type:'text'},{id:'kg_partner_address',label:'Abweichende Anschrift',type:'textarea',full:true}
 ]},
 {title:'3. Zahlungsweg',fields:[
  {id:'kg_iban',label:'IBAN',type:'text',sourcePath:'banks.0.iban'},{id:'kg_bic',label:'BIC',type:'text',sourcePath:'banks.0.bic'},{id:'kg_bank',label:'Bank / Finanzinstitut',type:'text',sourcePath:'banks.0.bankName',combo:'sd_institution'},{id:'kg_account_holder_type',label:'Kontoinhaber/in',type:'select',options:['','antragstellende Person','andere Person']},{id:'kg_account_holder',label:'Abweichende Kontoinhaberin / abweichender Kontoinhaber',type:'text'}
 ]},
 {title:'4. Zustellung des Bescheids',fields:[
  {id:'kg_recipient_name',label:'Bescheid soll an folgende Person gehen',type:'text'},{id:'kg_recipient_address',label:'Anschrift der empfangsbevollmächtigten Person',type:'textarea',full:true}
 ]},
 {title:'5. Kinder, für die bereits Kindergeld bezogen wird',fields:[
  {id:'kg_children_current',label:'Kinder mit bereits bestehendem Kindergeldbezug',type:'officialTable',tableKey:'kgCurrentChildren',full:true,ai:true,hint:'Die amtliche Vorlage bietet fünf Zeilen.'}
 ]},
 {title:'6. Weitere eigene Kinder, für die eine andere Person Kindergeld bezieht',fields:[
  {id:'kg_children_other',label:'Weitere eigene Kinder mit Kindergeldbezug durch eine andere Person',type:'officialTable',tableKey:'kgOtherChildren',full:true,ai:true,hint:'Die amtliche Vorlage bietet vier Zeilen.'},
  {id:'kg_signature_date',label:'Datum der Unterschrift der antragstellenden Person',type:'date',required:true},
  {id:'kg_consent_partner',label:'Einverständnis der unter Punkt 2 genannten Person',type:'select',options:['','ja','nein','nicht erforderlich']},
  {id:'kg_partner_consent_date',label:'Datum der Einverständniserklärung',type:'date'},
  {id:'kg_notes',label:'Ergänzende Angaben / benötigte Anlagen',type:'textarea',full:true,ai:true}
 ]}
]},
child_benefit_child_annex:{sections:[
 {title:'Kopfdaten',fields:[
  {id:'kgan_applicant_name',label:'Familienname und Vorname der antragstellenden Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'kgan_kindergeld_number',label:'Kindergeld-Nr.',type:'text'},
  {id:'kgan_application_date',label:'Datum des Kindergeldantrags',type:'date'},
  {id:'kgan_sequence_number',label:'Laufende Nummer der Anlage Kind',type:'number'}
 ]},
 {title:'1. Angaben zum Kind',fields:[
  {id:'kgan_child_tax_id',label:'Steuerliche Identifikationsnummer des Kindes',type:'text',required:true},
  {id:'kgan_child_last_name',label:'Familienname des Kindes',type:'text',required:true},
  {id:'kgan_child_title',label:'Titel',type:'text',combo:'sd_titel'},
  {id:'kgan_child_first_name',label:'Vorname des Kindes',type:'text',required:true},
  {id:'kgan_child_birth_name',label:'Geburtsname',type:'text'},
  {id:'kgan_child_birth_date',label:'Geburtsdatum',type:'date',required:true},
  {id:'kgan_child_birth_place',label:'Geburtsort',type:'text',combo:'sd_ort'},
  {id:'kgan_child_gender',label:'Geschlecht',type:'select',options:['','männlich','weiblich','divers','keine Angabe']},
  {id:'kgan_child_nationality',label:'Staatsangehörigkeit',type:'text',combo:'sd_nationalitaet'},
  {id:'kgan_child_other_address',label:'Abweichende Anschrift des Kindes',type:'textarea',full:true},
  {id:'kgan_child_other_address_reason',label:'Grund der abweichenden Anschrift',type:'textarea',full:true,ai:true,min:30}
 ]},
 {title:'2. Kindschaftsverhältnis',fields:[
  {id:'kgan_relation_applicant',label:'Kindschaftsverhältnis zur antragstellenden Person',type:'select',options:['','leibliches Kind','Adoptivkind','Pflegekind','Stiefkind','Enkelkind'],required:true},
  {id:'kgan_relation_partner',label:'Kindschaftsverhältnis zum Ehe-/Lebenspartner',type:'select',options:['','leibliches Kind','Adoptivkind','Pflegekind','Stiefkind','Enkelkind','nicht zutreffend']},
  {id:'kgan_relation_other',label:'Kindschaftsverhältnis zu einer anderen Person',type:'select',options:['','leibliches Kind','Adoptivkind','Pflegekind','Stiefkind','Enkelkind','nicht zutreffend']},
  {id:'kgan_other_person_last_name',label:'Andere Person – Familienname',type:'text'},
  {id:'kgan_other_person_first_name',label:'Andere Person – Vorname',type:'text'},
  {id:'kgan_other_person_birth_date',label:'Andere Person – Geburtsdatum',type:'date'},
  {id:'kgan_other_person_address',label:'Andere Person – letzte bekannte Anschrift',type:'textarea',full:true},
  {id:'kgan_other_person_nationality',label:'Andere Person – Staatsangehörigkeit',type:'text',combo:'sd_nationalitaet'},
  {id:'kgan_other_person_notes',label:'Zusatzangaben zur anderen Person',type:'textarea',full:true}
 ]},
 {title:'3. Angaben für ein volljähriges Kind',fields:[
  {id:'kgan_adult_evidence',label:'Nachweise zu Punkt 3.1 bis 3.3',type:'select',options:['','sind beigefügt','liegen bereits vor','werden nachgereicht','nicht zutreffend']},
  {id:'kgan_adult_status',label:'Situation des volljährigen Kindes',type:'checks',options:['Schul-, Hochschul- oder Berufsausbildung','sonstige Ausbildungsmaßnahme','Ausbildungsplatzmangel','Freiwilligendienst','Übergangszeit bis vier Monate','arbeitsuchend und ohne Beschäftigung'],full:true},
  {id:'kgan_adult_period_from',label:'Zeitraum ab/von',type:'date'},
  {id:'kgan_adult_period_to',label:'Zeitraum bis',type:'date'},
  {id:'kgan_adult_education_name',label:'Bezeichnung der Ausbildung / Maßnahme',type:'textarea',full:true},
  {id:'kgan_completed_training',label:'Berufsausbildung oder Studium bereits abgeschlossen bzw. kurz vor Abschluss',type:'select',options:['','ja','nein','nicht zutreffend']},
  {id:'kgan_degree',label:'Berufs-/Studienabschluss einschließlich Fach',type:'text'},
  {id:'kgan_degree_end',label:'Ausbildungsende',type:'date'},
  {id:'kgan_career_goal',label:'Abweichendes Berufsziel',type:'text'},
  {id:'kgan_employed',label:'Kind war/ist/wird erwerbstätig sein',type:'select',options:['','ja','nein','nicht zutreffend']},
  {id:'kgan_employment_type',label:'Art der Erwerbstätigkeit',type:'checks',options:['Minijob','andere Erwerbstätigkeit','weitere Erwerbstätigkeit'],full:true},
  {id:'kgan_employment_period',label:'Zeitraum der Erwerbstätigkeit',type:'text'},
  {id:'kgan_employer_1',label:'Dienstherr / Arbeitgeber 1 – Name und Anschrift',type:'textarea',full:true},
  {id:'kgan_employer_2',label:'Dienstherr / Arbeitgeber 2 – Name und Anschrift',type:'textarea',full:true},
  {id:'kgan_weekly_hours',label:'Regelmäßige wöchentliche Arbeitszeit in Stunden',type:'number'},
  {id:'kgan_disability',label:'Behinderung vor Vollendung des 25. Lebensjahres eingetreten',type:'select',options:['','ja','nein','nicht zutreffend']}
 ]},
 {title:'4. Bereits beantragtes oder bezogenes Kindergeld',fields:[
  {id:'kgan_prior_benefit',label:'Für dieses Kind bereits Kindergeld beantragt oder erhalten',type:'select',options:['','ja','nein'],required:true},
  {id:'kgan_prior_recipient',label:'Name der antragstellenden/kindergeldbeziehenden Person',type:'text'},
  {id:'kgan_prior_recipient_birth',label:'Geburtsdatum dieser Person',type:'date'},
  {id:'kgan_prior_period',label:'Zeitraum (ab/von bis)',type:'text'},
  {id:'kgan_prior_office',label:'Familienkasse und Anschrift',type:'textarea',full:true},
  {id:'kgan_prior_number',label:'Kindergeldnummer',type:'text'}
 ]},
 {title:'5. Tätigkeit im öffentlichen Dienst',fields:[
  {id:'kgan_public_service',label:'Tätigkeit im öffentlichen Dienst',type:'select',options:['','ja','nein'],required:true},
  {id:'kgan_federal_institution',label:'Beschäftigung in einer Einrichtung des Bundes',type:'select',options:['','ja','nein','nicht zutreffend']},
  {id:'kgan_ba_jobcenter',label:'Beschäftigung bei Bundesagentur für Arbeit oder Jobcenter',type:'select',options:['','ja','nein','nicht zutreffend']},
  {id:'kgan_public_person',label:'Betreffende Person – Name',type:'text'},
  {id:'kgan_public_person_birth',label:'Betreffende Person – Geburtsdatum',type:'date'}
 ]},
 {title:'6. Kindbezogene Leistung aus dem Ausland',fields:[
  {id:'kgan_foreign_benefit',label:'Anspruch auf kindbezogene Geldleistung außerhalb Deutschlands / zwischenstaatlicher Stelle',type:'select',options:['','ja','nein'],required:true},
  {id:'kgan_foreign_recipient',label:'Beziehende Person – Name',type:'text'},
  {id:'kgan_foreign_recipient_birth',label:'Beziehende Person – Geburtsdatum',type:'date'},
  {id:'kgan_foreign_benefit_type',label:'Leistung',type:'text'},
  {id:'kgan_foreign_amount',label:'Monatlicher Betrag in Euro',type:'number'},
  {id:'kgan_foreign_period',label:'Zeitraum',type:'text'},
  {id:'kgan_foreign_office',label:'Leistende Stelle und Anschrift',type:'textarea',full:true},
  {id:'kgan_foreign_reference',label:'Aktenzeichen',type:'text'}
 ]},
 {title:'7. Auslandstätigkeit in den letzten fünf Jahren',fields:[
  {id:'kgan_work_abroad',label:'Außerhalb Deutschlands als Arbeitnehmer/in, Selbständige/r oder Entwicklungshelfer/in tätig',type:'select',options:['','ja','nein']},
  {id:'kgan_foreign_state_service',label:'In Deutschland für einen anderen Staat oder NATO-Streitkräfte tätig',type:'select',options:['','ja','nein']},
  {id:'kgan_seconded',label:'In Deutschland durch Arbeitgeber mit Sitz im Ausland beschäftigt',type:'select',options:['','ja','nein']},
  {id:'kgan_work_person',label:'Beschäftigte Person – Name',type:'text'},
  {id:'kgan_work_period',label:'Zeitraum',type:'text'},
  {id:'kgan_work_employer',label:'Dienstherr / Arbeitgeber / Unternehmen / Einrichtung',type:'textarea',full:true},
  {id:'kgan_work_employer_address',label:'Anschrift des Dienstherrn / Arbeitgebers',type:'textarea',full:true},
  {id:'kgan_work_country',label:'Ort / Land der Erwerbstätigkeit',type:'text'}
 ]},
 {title:'Erklärung und Unterschrift',fields:[
  {id:'kgan_declaration_confirmed',label:'Richtigkeit und Vollständigkeit der Angaben bestätigt',type:'select',options:['','ja','nein'],required:true},
  {id:'kgan_signature_date',label:'Datum',type:'date'}
 ]}
]},
child_benefit_diversion:{sections:[
 {title:'Angaben der antragstellenden Person',fields:[
  {id:'kga_kindergeld_number',label:'Kindergeld-Nr.',type:'text'},{id:'kga_tax_id',label:'Steuerliche Identifikationsnummer',type:'text',required:true,sourcePath:'person.taxId'},{id:'kga_phone',label:'Telefonische Rückfrage tagsüber',type:'text',sourcePath:'person.phone'},
  {id:'kga_last_name',label:'Familienname',type:'text',required:true,sourcePath:'person.lastName'},{id:'kga_first_name',label:'Vorname',type:'text',required:true,sourcePath:'person.firstName'},{id:'kga_birth',label:'Geburtsdatum',type:'text',required:true,sourcePath:'person.birthDate'},{id:'kga_address',label:'Anschrift',type:'text',required:true,sourcePath:'person.address'},
  {id:'kga_own_flat',label:'Eigene Wohnung und eigene Versorgung',type:'select',options:['','ja','nein']},{id:'kga_same_house_separate_flat',label:'Im selben Haus wie kindergeldbeziehende Person, aber eigene Wohnung',type:'select',options:['','ja','nein']}
 ]},
 {title:'Zahlungsweg',fields:[
  {id:'kga_iban',label:'IBAN',type:'text',sourcePath:'banks.0.iban'},{id:'kga_bic',label:'BIC',type:'text',sourcePath:'banks.0.bic'},{id:'kga_bank',label:'Bank / Finanzinstitut',type:'text',sourcePath:'banks.0.bankName',combo:'sd_institution'},{id:'kga_account_holder',label:'Kontoinhaber/in',type:'text',sourcePath:'banks.0.accountHolder'}
 ]},
 {title:'Anspruchsvoraussetzungen',fields:[
  {id:'kga_eligibility',label:'Erfüllte Voraussetzung',type:'checks',options:['Schulausbildung','Berufsausbildung','Studium','Ausbildungsplatzsuche','Freiwilligendienst','arbeitsuchend und ohne Beschäftigung','Übergangszeit bis vier Monate','Behinderung – außerstande, sich selbst zu unterhalten'],full:true,required:true},{id:'kga_evidence',label:'Nachweise',type:'select',options:['','beigefügt','liegen bereits vor','werden nachgereicht']}
 ]},
 {title:'Eltern und bisheriger Kindergeldbezug',fields:[
  {id:'kga_father',label:'Vater: Name, Geburtsdatum und Anschrift',type:'textarea',full:true},{id:'kga_mother',label:'Mutter: Name, Geburtsdatum und Anschrift',type:'textarea',full:true},{id:'kga_current_recipient',label:'Kindergeld bezieht derzeit',type:'select',options:['','Vater','Mutter','sonstige Person']},{id:'kga_other_recipient',label:'Sonstige kindergeldbeziehende Person',type:'text'},{id:'kga_family_office',label:'Familienkasse',type:'text'},{id:'kga_current_kg_number',label:'Kindergeld-Nr. bei der Familienkasse',type:'text'}
 ]},
 {title:'Unterhaltsleistungen',fields:[
  {id:'kga_father_support',label:'Unterhalt durch den Vater',type:'select',options:['','kein Unterhalt','Unterhalt wird geleistet']},{id:'kga_father_support_amount',label:'Monatlicher Unterhalt des Vaters in Euro',type:'number'},{id:'kga_mother_support',label:'Unterhalt durch die Mutter',type:'select',options:['','kein Unterhalt','Unterhalt wird geleistet']},{id:'kga_mother_support_amount',label:'Monatlicher Unterhalt der Mutter in Euro',type:'number'},{id:'kga_signature_date',label:'Datum der Unterschrift',type:'date',required:true},{id:'kga_reason',label:'Ergänzende Begründung für ein Anschreiben',type:'textarea',full:true,ai:true,min:40}
 ]}
]}
};

let state=loadState()||newState();
normalizeState();
let currentReport='initial';
let parsedMasterArchive=null;
let parsedAddressArchive=null;
/* Gemeinsamer Lesezugang fuer spaetere Skriptbausteine. `state` bleibt absichtlich die
   kanonische lexikalische Bindung; der Getter liefert auch nach Fallwechseln das aktuelle Objekt. */
window.__appState=function(){return state;};

function newState(){return {version:APP_VERSION,updatedAt:new Date().toISOString(),caseData:{person:{},care:{taskAreas:[],taskAreaDetails:[],remStage:'',assetStatus:'',housingCategory:''},health:{},benefits:[],identifiers:[],insurances:[],banks:[],budget:{},accommodation:{},provisions:{},socialNetwork:[],contacts:[],contactMerges:[],handkasse:[],healthInfo:{},approvals:[],fristen:[],assets:{begin:[],end:[],debtsBegin:[],debtsEnd:[]},livelihood:{income:[],expenses:[]},schuldenregulierung:[],history:[],derived:{}},reports:{},archives:[],files:{},ui:{}}}
function normalizeState(){const fresh=newState();state=state&&typeof state==='object'?state:fresh;state.caseData=state.caseData||fresh.caseData;for(const k of ['person','care','health','budget','accommodation','provisions','derived','healthInfo'])state.caseData[k]=state.caseData[k]||{};for(const k of ['benefits','identifiers','insurances','banks','socialNetwork','contacts','contactMerges','history','handkasse','approvals','fristen','schuldenregulierung'])state.caseData[k]=Array.isArray(state.caseData[k])?state.caseData[k]:[];
// Umkehrbares Kontakt-Zusammenführen: ausgelagerte (zusammengeführte) Kontakte tragen __merged und
// dürfen NIE in der Arbeitsliste stehen (sonst Phantom-Duplikate in Berichten/Excel/Empfängern) –
// ihre Volldaten liegen in contactMerges und werden über „Trennen" wiederhergestellt. Reload-/Sync-Schutz.
if(state.caseData.contacts.some(c=>c&&c.__merged))state.caseData.contacts=state.caseData.contacts.filter(c=>!(c&&c.__merged));
const care=state.caseData.care;care.taskAreas=Array.isArray(care.taskAreas)?care.taskAreas:[];care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:care.taskAreas.map(name=>({name,consentReservation:false}));care.taskAreaDetails=care.taskAreaDetails.map(x=>typeof x==='string'?{name:x,consentReservation:false}:{name:String(x?.name||'').trim(),consentReservation:!!x?.consentReservation}).filter(x=>x.name);care.taskAreas=care.taskAreaDetails.map(x=>x.name);state.caseData.assets=state.caseData.assets||fresh.caseData.assets;for(const k of ['begin','end','debtsBegin','debtsEnd'])state.caseData.assets[k]=Array.isArray(state.caseData.assets[k])?state.caseData.assets[k]:[];state.caseData.livelihood=state.caseData.livelihood||fresh.caseData.livelihood;for(const k of ['income','expenses'])state.caseData.livelihood[k]=Array.isArray(state.caseData.livelihood[k])?state.caseData.livelihood[k]:[];state.reports=state.reports||{};state.archives=Array.isArray(state.archives)?state.archives:[];state.files=state.files||{};state.ui=state.ui||{};state.ui.documentOptions=state.ui.documentOptions||{};state.ui.exportOptions=state.ui.exportOptions||{};state.ui.exportGlobal=state.ui.exportGlobal||{};}
function ensureState(){normalizeState();REPORTS.forEach(r=>{if(!state.reports[r.id])state.reports[r.id]={fields:{},meta:{createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}};state.reports[r.id].fields=state.reports[r.id].fields||{};state.reports[r.id].meta=state.reports[r.id].meta||{};});if(typeof migrateWbaStructuredFields==='function')migrateWbaStructuredFields();}
/* Online-Falldaten liegen vollständig auf dem Server. Eine zweite Vollkopie im localStorage ist
   nicht nur unnötig, sondern überschreitet mit Dokumentarchiven schnell Safaris Speichergrenze.
   Lokal bleiben deshalb ausschließlich die beiden installationsbezogenen UI-Bereiche erhalten;
   der aktive Fall wird nach dem Login über seine Server-ID wieder geöffnet. */
function stateForBrowserStorage(){
  if(window.__appMode!=='online')return state;
  const compact=newState(),ui=state&&state.ui||{};
  compact.updatedAt=state.updatedAt;
  compact.ui={caseLoaded:false};
  for(const key of ['aiDirect','exportGlobal']){
    if(!Object.prototype.hasOwnProperty.call(ui,key))continue;
    try{compact.ui[key]=JSON.parse(JSON.stringify(ui[key]))}
    catch(_e){compact.ui[key]=ui[key]}
  }
  return compact;
}
function saveState(){state.updatedAt=new Date().toISOString();
  const online=window.__appMode==='online';
  const browserState=stateForBrowserStorage();
  const payload=JSON.stringify(browserState);
  try{localStorage.setItem(STORAGE_KEY,payload);window.__saveStateFehlerGezeigt=false;}
  catch(e){
    /* Safari kann das Verkleinern eines bereits an der Quote liegenden Werts ablehnen. Im
       Online-Modus darf die alte Fallkopie entfernt werden, weil die kanonischen Falldaten auf
       dem Server liegen. Anschließend den kompakten Installationsdatensatz erneut schreiben. */
    if(online){
      try{
        localStorage.removeItem(STORAGE_KEY);
        localStorage.setItem(STORAGE_KEY,payload);
        window.__saveStateFehlerGezeigt=false;
        updateNavStatus();
        return;
      }catch(retryError){e=retryError}
    }
    /* #220 (2026-07-26): Voller Browser-Speicher schlug bisher STILL fehl (nur console.warn) -
       stundenlange Arbeit konnte unbemerkt ungespeichert bleiben. Jetzt: deutliche, aber nicht
       spammende Warnung (einmal je Fehlerserie) mit konkretem Auswegshinweis. Online-Modus ist
       weniger betroffen (Server-Sync laeuft getrennt), lokal ist es kritisch. */
    console.warn(e);
    if(!window.__saveStateFehlerGezeigt){
      window.__saveStateFehlerGezeigt=true;
      const msg='ACHTUNG: Der Browser-Speicher ist voll - Änderungen können LOKAL nicht mehr gesichert werden!'
        +(online?' (Die Server-Speicherung läuft getrennt. Bitte zusätzlich den Speicherstatus der Falldaten beachten.)'
             :' Bitte JETZT eine Sicherung herunterladen (Menü „Sicherung") und alte Fälle/Anlagen aufräumen - sonst ist die Arbeit beim Neuladen weg.');
      try{if(typeof toast==='function')toast(msg);}catch(_e){}
      try{alert(msg);}catch(_e){}
    }
    if(!online)throw e;
  }
  updateNavStatus();}
function loadState(){try{const raw=localStorage.getItem(STORAGE_KEY);return raw?JSON.parse(raw):null}catch(e){return null}}
function toastStack(){
  let stack=document.getElementById('toastStack');
  if(!stack){
    stack=document.createElement('div');
    stack.id='toastStack';
    stack.className='toast-stack';
    (document.body||document.documentElement).appendChild(stack);
    const legacy=document.getElementById('toast');
    if(legacy)legacy.classList.add('hidden');
  }
  return stack;
}
function toastText(value,fallback){
  if(value==null||value==='')return fallback||'';
  if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')return String(value);
  if(typeof value==='object'){
    for(const key of ['message','msg','text','label','status','title','detail']){
      if(value[key]!=null&&value[key]!=='')return toastText(value[key],fallback);
    }
    const parts=[];
    if(value.current!=null&&value.total!=null)parts.push(String(value.current)+'/'+String(value.total));
    if(value.phase)parts.push(String(value.phase));
    return parts.join(' · ')||fallback||'Vorgang läuft';
  }
  return String(value);
}
function toast(msg,opts){
  try{if(window.__soloMode&&/im Hintergrund geladen|von \d+ F(?:ä|ae)llen|Fall\s+[„"][\s\S]{0,80}geladen/i.test(String(msg||'')))return;}catch(_e){}
  opts=opts||{};
  msg=toastText(msg,'');
  try{
    if((opts.aiCost||/(^|\b)(KI|AI|OCR)(\b|[-\s])|Analyse|auswert/i.test(String((opts.title||'')+' '+(msg||''))))&&window.__aiUsageLineFresh){
      const cost=window.__aiUsageLineFresh(90000);
      if(cost&&!/Tokens|€/.test(String(msg||'')))msg=String(msg||'')+' · '+cost;
    }
  }catch(_e){}
  const stack=toastStack();
  const el=document.createElement('div');
  el.className='toast'+(opts.type?' '+opts.type:'');
  el.innerHTML=opts.title?`<div class="toast-title">${esc(opts.title)}</div><div class="toast-msg">${esc(msg)}</div>`:esc(msg);
  stack.appendChild(el);
  const duration=Number(opts.duration)|| (opts.type==='error'||opts.error?12000:3500);
  clearTimeout(el.__t);
  el.__t=setTimeout(()=>{el.remove();},duration);
  return el;
}
const workToastStore=new Map();
function workToast(id,opts){
  opts=opts||{};
  id=String(id||'app');
  const stack=toastStack();
  let rec=workToastStore.get(id),el=rec&&rec.el;
  if(!el||!el.isConnected){
    el=document.createElement('div');
    el.className='toast work-toast';
    el.innerHTML='<div class="toast-title"></div><div class="toast-msg"></div><div class="toast-progress-track"><div class="toast-progress-bar"></div></div>';
    stack.appendChild(el);
    rec={el,t:null};
    workToastStore.set(id,rec);
  }
  if(rec.t){clearTimeout(rec.t);rec.t=null;}
  const type=opts.type||'';
  el.className='toast work-toast'+(type?' '+type:'');
  el.querySelector('.toast-title').textContent=toastText(opts.title,'Vorgang läuft');
  let msgText=toastText(opts.message||opts.msg||opts.text,'Bitte warten …');
  try{
    if((opts.aiCost||/(^|\b)(KI|AI|OCR)(\b|[-\s])|Analyse|auswert/i.test(String((opts.title||'')+' '+msgText)))&&window.__aiUsageLineFresh){
      const cost=window.__aiUsageLineFresh(90000);
      if(cost&&!/Tokens|€/.test(String(msgText)))msgText=String(msgText)+' · '+cost;
    }
  }catch(_e){}
  el.querySelector('.toast-msg').textContent=msgText;
  const bar=el.querySelector('.toast-progress-bar');
  const progress=opts.progress!==undefined?Number(opts.progress):(opts.current!==undefined&&opts.total?Number(opts.current)/Number(opts.total):null);
  if(progress===null||Number.isNaN(progress)){
    bar.style.width='18%';
    bar.style.opacity='.8';
  }else{
    bar.style.width=Math.max(0,Math.min(100,Math.round(progress*100)))+'%';
    bar.style.opacity='1';
  }
  if(type==='ok'||type==='success'||opts.done){
    bar.style.width='100%';
    rec.t=setTimeout(()=>{el.remove();workToastStore.delete(id);},Number(opts.duration)||1800);
  }else if(type==='error'){
    rec.t=setTimeout(()=>{el.remove();workToastStore.delete(id);},Number(opts.duration)||12000);
  }
  return el;
}
window.__workToast={
  start:(id,o)=>workToast(id,o),
  update:(id,o)=>workToast(id,o),
  success:(id,message,o)=>workToast(id,{...(o||{}),type:'ok',done:true,message:message||'Abgeschlossen.'}),
  error:(id,message,o)=>workToast(id,{...(o||{}),type:'error',message:message||'Fehlgeschlagen.'}),
  /* Warnform (Sicherungs-Relevanz): Vorgang lief durch, aber mit Luecke - amber (.work-toast.warn),
     bleibt wie ein Fehler laenger stehen, statt nach 1,8 s wie ein Erfolg zu verschwinden. */
  warn:(id,message,o)=>workToast(id,{...(o||{}),type:'warn',done:true,duration:Number((o||{}).duration)||12000,message:message||'Mit Warnung abgeschlossen.'}),
  close:(id)=>{const rec=workToastStore.get(String(id));if(rec&&rec.el)rec.el.remove();workToastStore.delete(String(id));}
};
function norm(v){return String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function cleanTown(v){return String(v??'').replace(/,\s*(Stadt|Kreis|Landkreis|Gemeinde|Landeshauptstadt|Universitätsstadt)$/i,'').trim()}
function fmtDEDate(v){if(v===null||v===undefined||v==='')return'';if(typeof v==='number'){const d=new Date(Date.UTC(1899,11,30)+Math.round(v*86400000));return `${String(d.getUTCDate()).padStart(2,'0')}.${String(d.getUTCMonth()+1).padStart(2,'0')}.${d.getUTCFullYear()}`;}const s=String(v).trim();const iso=/^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);if(iso)return `${iso[3].padStart(2,'0')}.${iso[2].padStart(2,'0')}.${iso[1]}`;return s}
function todayDE(){const d=new Date();return `${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')}.${d.getFullYear()}`}
function valueAt(path){const d=state.caseData||{},p=d.person||{},care=d.care||{},banks=d.banks||[];/* Formulareditor (24.08.2026): Vorbefuellung aus Betreuer-, Buero- und Datumswerten. caseData kennt
   diese Zweige nicht - betreuer.* laeuft ueber den globalen Stammwert-Resolver der Koordinatenkarten
   (__stammwertV262), buero.* ueber OFFICE. Namensraeume kollidieren mit keinem caseData-Schluessel. */
try{
  if(path==='datum.heute')return window.__stammwertV262?window.__stammwertV262('datum'):'';
  if(path==='datum.ortDatum')return window.__stammwertV262?window.__stammwertV262('ortDatum'):'';
  if(String(path).indexOf('betreuer.')===0&&window.__stammwertV262){
    const bKey={name:'betreuerName',anschrift:'betreuerAnschrift',strasse:'betreuerStrasse',plzOrt:'betreuerPlzOrt',telefon:'betreuerTelefon'}[String(path).slice(9)];
    if(bKey)return window.__stammwertV262(bKey);
  }
  if(String(path).indexOf('buero.')===0&&typeof OFFICE!=='undefined'){
    const oKey=String(path).slice(6);
    if(oKey==='name')return OFFICE.name||'';
    if(oKey==='anschrift')return OFFICE.address||'';
    if(oKey==='telefon')return OFFICE.phone||'';
    if(oKey==='mail')return OFFICE.email||'';
  }
  /* Wohnen (v255/v260-Modul): fertige Texte des Wohnen-Moduls - identisch zu den Berichtsfeldern. */
  if(String(path).indexOf('wohnen.')===0&&window.__housingV255){
    const H=window.__housingV255,wKey=String(path).slice(7);
    if(wKey==='aktuell')return H.currentResidence()||'';
    if(wKey==='meldeadresse')return H.address(H.registeredParts(),false)||'';
    if(wKey==='art'){const art=H.residenceType();return Array.isArray(art)?art.join(', '):(art||'');}
    if(wKey==='verlauf')return H.notesForPeriod('','')||'';
  }
  /* Bedarfe & Wille: Bullet-Bloecke je Eintragstyp + Berichtsnotizen (Bridge-Textform). */
  if(String(path).indexOf('bw.')===0&&window.__goalDecisionPlanningBridge){
    const B=window.__goalDecisionPlanningBridge,bwKey=String(path).slice(3);
    const typMap={wuensche:['wish','Wünsche'],ziele:['goal','Ziele'],bedarfe:['need','Bedarfe'],massnahmen:['measure','Maßnahmen'],entscheidungen:['decision','Entscheidungen'],pruefungen:['review','Überprüfungen']};
    if(typMap[bwKey]&&B.composeByType)return B.composeByType(d,typMap[bwKey][0],typMap[bwKey][1])||'';
    if(bwKey==='berichtsnotizen'&&B.composeProfileReportFields)return B.composeProfileReportFields().goal_notes||'';
  }
  /* Faehigkeiten (functionalProfile): dieselben Compose-Texte wie die Berichtsfelder. */
  if(String(path).indexOf('faehigkeiten.')===0&&window.__goalDecisionPlanningBridge&&window.__goalDecisionPlanningBridge.composeProfileReportFields){
    const F=window.__goalDecisionPlanningBridge.composeProfileReportFields(),fKey=String(path).slice(13);
    if(fKey==='ressourcen')return F.resources||'';
    if(fKey==='einschraenkungen')return F.impairments||'';
    if(fKey==='alltag')return F.daily_life||'';
    if(fKey==='willensaeusserung')return F.can_express_wishes||'';
  }
  /* Finanzen: abgeleitete Summen deutsch formatiert (roh waeren es unformatierte Zahlen). */
  if(String(path).indexOf('finanzen.')===0){
    const finKey=String(path).slice(9);
    const dQuelle={vermoegen:'totalAssets',einnahmenMonat:'incomeMonthly',ausgabenMonat:'expensesMonthly'}[finKey];
    if(dQuelle){
      const n=Number(d.derived?.[dQuelle]);
      return Number.isFinite(n)&&n!==0?new Intl.NumberFormat('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' EUR':'';
    }
  }
  /* Haushalt: Personenzeilen der im gemeinsamen Haushalt lebenden Kontakte. */
  if(path==='kontakte.haushalt')return (d.derived?.household||[]).map(w=>typeof masterPersonLine==='function'?masterPersonLine(w):'').filter(Boolean).join('\n');
}catch(_e){}
if(path==='person.fullName')return fullName();if(path==='person.streetOnly')return p.street||'';if(path==='person.houseNumber')return p.house||p.houseNumber||'';if(path==='person.postalCode')return p.postal||p.postalCode||'';if(path==='person.street')return [p.street,[p.house||p.houseNumber,p.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ');if(path==='person.postalCity')return [p.postal||p.postalCode,p.city||p.foreignCity].filter(Boolean).join(' ');if(path==='person.phone')return p.phone||p.mobile||'';if(path==='care.court')return care.courtName||'';if(path==='care.courtAddress')return[care.courtName,care.courtStreet||(care.courtPostbox?`Postfach ${care.courtPostbox}`:''),[care.courtPostal,care.courtCity].filter(Boolean).join(' ')].filter(Boolean).join('\n');if(path==='care.courtPostalAddress')return[care.courtStreet||(care.courtPostbox?`Postfach ${care.courtPostbox}`:''),[care.courtPostal,care.courtCity].filter(Boolean).join(' ')].filter(Boolean).join('\n');if(path==='banks.0.bankName')return banks[0]?.bankName||banks[0]?.institution||'';if(path==='banks.0.accountHolder')return banks[0]?.accountHolder||fullName();return path.split('.').reduce((o,k)=>o&&o[k]!==undefined?o[k]:undefined,d)}
function setPath(obj,path,val){const parts=path.split('.');let cur=obj;parts.slice(0,-1).forEach(k=>{if(!cur[k]||typeof cur[k]!=='object')cur[k]={};cur=cur[k]});cur[parts.at(-1)]=val}
function fullName(){return [state.caseData.person.firstName,state.caseData.person.lastName].filter(Boolean).join(' ')}
/* Fall-Daten global lesbar machen: `state` ist eine let-Bindung dieses Skripts und NICHT window.state –
   separate <script>-Bausteine (z. B. die Dateinamen-Engine) konnten den geladenen Fall daher nicht sehen. */
window.__caseNameData=function(){try{var p=(state&&state.caseData&&state.caseData.person)||{};var c=(state&&state.caseData&&state.caseData.care)||{};var loaded=(state&&state.ui&&state.ui.caseLoaded);if(!loaded&&!(p.firstName||p.lastName))return null;return {firstName:p.firstName||'',lastName:p.lastName||'',fileNumber:c.fileNumber||''};}catch(_e){return null;}};
function caseHasData(){const ui=state.ui||{};const identity=!!(fullName()||state.caseData?.care?.fileNumber);return !!(ui.caseLoaded&&identity)}
/* Nutzerwunsch Runde 17 (Reinladeassistent): einmaliger, deterministischer Schnappschuss direkt
   beim Skriptstart (weit vor Login-Abschluss/appMode-Aufloesung) - haelt fest, ob beim Oeffnen
   dieses Browser-Tabs bereits ein Fall aus localStorage wiederhergestellt wurde. Nur wenn das NICHT
   der Fall ist, greift der Reinladeassistent (buildStartNav) ueberhaupt - ein bereits vorhandener
   Fall soll wie bisher sofort in der vollen Ansicht erscheinen, ohne "Weiter" klicken zu muessen. */
window.__startWizardHadCaseAtBoot=caseHasData();

/* XLSX-Leser ohne Server und ohne externe Bibliothek */
const XLSX={
 xml(bytes){return new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes),'application/xml')},
 children(el,name){return Array.from(el.getElementsByTagNameNS('*',name))},text(el){return el?el.textContent||'':''},
 async inflateRaw(bytes){if(typeof DecompressionStream==='undefined')throw new Error('Dieser Browser unterstützt die lokale XLSX-Dekomprimierung nicht. Bitte aktuellen Chrome, Edge, Firefox oder Safari verwenden.');const ds=new DecompressionStream('deflate-raw');return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer())},
 open(buffer){const dv=new DataView(buffer),len=buffer.byteLength;let eocd=-1;for(let i=len-22;i>=Math.max(0,len-65557);i--){if(dv.getUint32(i,true)===0x06054b50){eocd=i;break}}if(eocd<0)throw new Error('Kein lesbares XLSX-/ZIP-Dokument.');const total=dv.getUint16(eocd+10,true),cdOffset=dv.getUint32(eocd+16,true),entries={};let pos=cdOffset;for(let n=0;n<total;n++){if(dv.getUint32(pos,true)!==0x02014b50)throw new Error('Ungültiges ZIP-Verzeichnis.');const flags=dv.getUint16(pos+8,true),method=dv.getUint16(pos+10,true),compSize=dv.getUint32(pos+20,true),nameLen=dv.getUint16(pos+28,true),extraLen=dv.getUint16(pos+30,true),commentLen=dv.getUint16(pos+32,true),localOffset=dv.getUint32(pos+42,true);const name=new TextDecoder((flags&0x800)?'utf-8':'utf-8').decode(new Uint8Array(buffer,pos+46,nameLen));entries[name]={method,compSize,localOffset};pos+=46+nameLen+extraLen+commentLen}return {buffer,dv,entries,read:async(name)=>{const e=entries[name];if(!e)return null;const o=e.localOffset;if(dv.getUint32(o,true)!==0x04034b50)throw new Error('Ungültiger ZIP-Eintrag.');const nl=dv.getUint16(o+26,true),xl=dv.getUint16(o+28,true),start=o+30+nl+xl,packed=new Uint8Array(buffer,start,e.compSize);if(e.method===0)return packed.slice();if(e.method===8)return await XLSX.inflateRaw(packed);throw new Error('Nicht unterstützte ZIP-Kompression')}}},
 normalize(base,target){if(target.startsWith('/'))return target.slice(1);const stack=base.split('/');stack.pop();for(const p of target.split('/')){if(p==='..')stack.pop();else if(p!=='.'&&p)stack.push(p)}return stack.join('/')},
 async workbook(file){const archive=this.open(await file.arrayBuffer()),wbB=await archive.read('xl/workbook.xml'),relB=await archive.read('xl/_rels/workbook.xml.rels');if(!wbB||!relB)throw new Error('Arbeitsmappe ohne workbook.xml.');const wb=this.xml(wbB),rels=this.xml(relB),relMap={};this.children(rels,'Relationship').forEach(r=>relMap[r.getAttribute('Id')]=this.normalize('xl/workbook.xml',r.getAttribute('Target')||''));const sheets=[];this.children(wb,'sheet').forEach(s=>{const rid=s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||s.getAttribute('r:id');sheets.push({name:s.getAttribute('name')||'',path:relMap[rid]})});let shared=[];const ss=await archive.read('xl/sharedStrings.xml');if(ss){const root=this.xml(ss);shared=this.children(root,'si').map(si=>this.children(si,'t').map(t=>this.text(t)).join(''))}return {archive,sheets,shared}},
 col(ref){let n=0;for(const ch of (ref.match(/[A-Z]+/i)||[''])[0].toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n-1},row(ref){const m=ref.match(/\d+/);return m?parseInt(m[0],10):0},
 async sheet(book,nameOrObj){const sh=typeof nameOrObj==='string'?book.sheets.find(s=>norm(s.name)===norm(nameOrObj)):nameOrObj;if(!sh)return[];const b=await book.archive.read(sh.path);if(!b)return[];const doc=this.xml(b),rows=[];this.children(doc,'c').forEach(c=>{const ref=c.getAttribute('r')||'',r=this.row(ref)-1,col=this.col(ref),t=c.getAttribute('t')||'';let val='';const v=this.children(c,'v')[0],inline=this.children(c,'is')[0];if(t==='s'&&v)val=book.shared[parseInt(this.text(v),10)]??'';else if(t==='inlineStr'&&inline)val=this.children(inline,'t').map(x=>this.text(x)).join('');else if(t==='b'&&v)val=this.text(v)==='1';else if(v){const raw=this.text(v);if(t==='str'||t==='e')val=raw;else{const num=Number(raw);val=Number.isFinite(num)?num:raw}}if(!rows[r])rows[r]=[];rows[r][col]=val});return rows.map(r=>r||[])},
 header(rows,labels){const req=labels.map(norm);for(let r=0;r<rows.length;r++){const nv=(rows[r]||[]).map(norm);if(req.every(x=>nv.includes(x)))return {r,row:rows[r],norm:nv}}return null},
 findCell(rows,term){const n=norm(term);for(let r=0;r<rows.length;r++)for(let c=0;c<(rows[r]||[]).length;c++)if(norm(rows[r][c]).includes(n))return {r,c,row:rows[r]};return null}
};

async function classifyWorkbook(file){const b=await XLSX.workbook(file),names=b.sheets.map(s=>norm(s.name));return {book:b,isMaster:names.some(n=>n.includes('stammdaten'))&&names.some(n=>n.includes('betreuungsverlauf')),isAddress:names.some(n=>n.includes('adress'))&&!names.some(n=>n.includes('betreuungsverlauf'))}}
async function importMaster(file,prebook){setImportStatus('Stammdatenblatt wird gelesen ...');const book=prebook||await XLSX.workbook(file);const get=async part=>{const s=book.sheets.find(x=>norm(x.name).includes(norm(part)));return s?await XLSX.sheet(book,s):[]};const master=await get('stammdaten'),history=await get('betreuungsverlauf'),assets=await get('vermogensaufstellung'),life=await get('lebensunterhalt'),reporting=await get('berichterstattung'),planning=await get('bedarfe & wille');extractMaster(master,history,assets,life,reporting,planning);state.files.master=file.name;state.ui=state.ui||{};state.ui.caseLoaded=true;parsedMasterArchive=book;saveState();renderCaseReview();setImportStatus(`Stammdatenblatt „${file.name}“ erfolgreich eingelesen.`, 'ok');}
async function importAddress(file,prebook){setImportStatus('Adressverzeichnis wird gelesen ...');const book=prebook||await XLSX.workbook(file),sheet=book.sheets.find(x=>norm(x.name).includes('adress'));if(!sheet)throw new Error('Kein Adressverzeichnis erkannt.');const rows=await XLSX.sheet(book,sheet);extractAddresses(rows);state.files.address=file.name;parsedAddressArchive=book;matchCourtAddress();saveState();renderCaseReview();setImportStatus(`Adressverzeichnis „${file.name}“ erfolgreich eingelesen.`, 'ok');}
async function handleFolderFiles(files){
  const list=[...files];
  const zipFile=list.find(f=>/\.zip$/i.test(f.name));
  if(zipFile)return importBackupZip(zipFile);
  const xs=list.filter(f=>/\.xls(x|m)$/i.test(f.name));
  // Nutzerwunsch: "Gesamtsicherung (Ordner/ZIP) öffnen" reimportiert jetzt auch Zugangsdaten (JSON)
  // und Kalender & Aufgaben (JSON) - beide muessen per Dateiname VOR der generischen JSON-Erkennung
  // herausgefiltert werden, sonst wuerde eine von ihnen faelschlich als Fall-Datensicherung an
  // importProject() gehen (bzw. die eigentliche Datensicherung uebersehen, je nach Array-Reihenfolge).
  const jsonFiles=list.filter(f=>/\.json$/i.test(f.name));
  const credentialsJsonFile=jsonFiles.find(f=>/zugangsdaten/i.test(f.name));
  const calendarTodoJsonFile=jsonFiles.find(f=>/kalender.*aufgaben/i.test(f.name));
  const bueroJsonFile=jsonFiles.find(f=>/betreuungsorganisation/i.test(f.name));
  // Die Sicherheits-JSON ist eine eigenständige büroweite Datei (nur online restaurierbar) und darf im
  // Lokal-Modus NICHT als Fall-Datensicherung an importProject() gehen.
  const jsonFile=jsonFiles.find(f=>f!==credentialsJsonFile&&f!==calendarTodoJsonFile&&f!==bueroJsonFile&&!/sicherheit/i.test(f.name));
  if(!xs.length&&!jsonFiles.length){setImportStatus('Im Ordner wurden keine XLSX-, JSON- oder ZIP-Dateien gefunden.','bad');return}
  const bueroLocalActive=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  let master=null,address=null,buero=null;
  for(const f of xs){
    try{
      const c=await classifyWorkbook(f);
      if(c.isMaster&&!master)master={file:f,book:c.book};
      else if(c.isAddress&&!address)address={file:f,book:c.book};
      // Nutzerwunsch Runde 10: die Ordnerauswahl soll die kombinierte Buerverwaltung-Excel automatisch
      // erkennen wie Stammdaten/Adressverzeichnis - nur im Lokal-Modus relevant (Online-Modus hat
      // keinen Import-Zielpfad fuer diese Datei, siehe buero-local-mode-script-v1).
      else if(bueroLocalActive&&!buero&&await window.__classifyBueroverwaltungWorkbook(c.book))buero={file:f,book:c.book};
    }catch(e){console.warn(f.name,e)}
  }
  // Die JSON-Datensicherung zuerst einlesen: importProject() setzt bei einem noch nicht geladenen
  // Fall parsedMasterArchive zurück; würde sie erst NACH dem Excel-Import laufen, ginge die gerade
  // hergestellte Stammdaten-Anbindung sofort wieder verloren.
  let jsonImported=false;
  if(jsonFile){try{jsonImported=(await importProject(jsonFile))!==false}catch(e){console.warn(e)}}
  if(master)await importMaster(master.file,master.book);
  if(address)await importAddress(address.file,address.book);
  let bueroImported=false;
  if(buero){try{await window.__importBueroverwaltungWorkbook(buero.file,buero.book);bueroImported=true}catch(e){console.warn(e)}}
  if(bueroJsonFile&&window.__dataAdmin?.importBueroJsonText){
    try{await window.__dataAdmin.importBueroJsonText(await bueroJsonFile.text());bueroImported=true}catch(e){console.warn(e)}
  }
  let credImported=false;
  if(credentialsJsonFile&&typeof window.importCredentialsJSON==='function'){try{await window.importCredentialsJSON(credentialsJsonFile);credImported=true}catch(e){console.warn(e)}}
  let calTodoImported=false;
  if(calendarTodoJsonFile&&typeof window.importCalendarTodoJSON==='function'){try{await window.importCalendarTodoJSON(calendarTodoJsonFile);calTodoImported=true}catch(e){console.warn(e)}}
  const parts=[master?'Stammdaten erkannt.':'Stammdaten fehlen.',address?'Adressverzeichnis erkannt.':'Adressverzeichnis fehlt.'];
  if(jsonFile)parts.push(jsonImported?'Datensicherung übernommen.':'Datensicherung konnte nicht übernommen werden.');
  if(buero||bueroJsonFile)parts.push(bueroImported?'Büroorganisation übernommen.':'Büroorganisation konnte nicht übernommen werden.');
  if(credentialsJsonFile)parts.push(credImported?'Zugangsdaten übernommen.':'Zugangsdaten konnten nicht übernommen werden.');
  if(calendarTodoJsonFile)parts.push(calTodoImported?'Kalender & Aufgaben übernommen.':'Kalender & Aufgaben konnten nicht übernommen werden.');
  setImportStatus(`Ordnersuche abgeschlossen. ${parts.join(' ')}`,(master&&address)?'ok':'warn');
}
async function importBackupZip(file){
  setImportStatus('ZIP-Datei wird gelesen ...');
  let archive;
  try{archive=XLSX.open(await file.arrayBuffer())}
  catch(e){setImportStatus('Die ausgewählte Datei ist kein lesbares ZIP-Archiv.','bad');return}
  /* Die "Komplettsicherung" (Sicherung -> Alle Fälle als ZIP sichern) legt jede Datei in einem
     eigenen, nach Fallnamen benannten Unterordner ab (z.B. "Max Mustermann (.../Stammdaten.xlsx").
     Solche Einträge wurden bisher komplett ignoriert (nur Dateien OHNE "/" im Pfad wurden
     berücksichtigt), wodurch der Reimport einer eigenen Komplettsicherung fälschlich meldete, es
     seien gar keine Dateien enthalten. Ein Ordner pro Fall lässt sich zuverlässig 1:1 einem Fall
     zuordnen (keine Namens-Heuristik wie beim Ordner-Import nötig, der Ordnername IST der Fall). */
  const allNames=Object.keys(archive.entries);
  const folders=[...new Set(allNames.filter(n=>n.includes('/')).map(n=>n.slice(0,n.indexOf('/'))))].filter(f=>f!=='Büroorganisation'&&f!=='csv');
  const offBoBase=n=>{const i=n.lastIndexOf('/');return i<0?n:n.slice(i+1);};
  const offAtRootOrBuero=n=>!n.includes('/')||/^Büroorganisation\/[^/]+$/.test(n);
  const bueroLocalActive=!!(window.isBueroLocalMode&&window.isBueroLocalMode());
  // Nutzerwunsch Runde 10: die Gesamtsicherung-ZIP (downloadAllCasesZip) legt Buerverwaltung.xlsx
  // IMMER auf oberster Ebene ab (kein Fallordner-Präfix), unabhängig davon, ob die ZIP zusätzlich
  // Fallordner enthält - daher hier VOR der Fallordner-Weiche geprüft, statt in nur einem der beiden
  // sich sonst gegenseitig ausschließenden Zweige (Einzelfall/Mehrfall) darunter.
  let bueroImportedRoot=false;
  if(bueroLocalActive){
    const rootBoJsonName=allNames.find(n=>offAtRootOrBuero(n)&&/betreuungsorganisation.*\.json$/i.test(offBoBase(n)));
    if(rootBoJsonName&&window.__dataAdmin?.importBueroJsonText){
      const bytes=await archive.read(rootBoJsonName);
      if(bytes){try{await window.__dataAdmin.importBueroJsonText(new TextDecoder('utf-8').decode(bytes));bueroImportedRoot=true}catch(e){console.warn(rootBoJsonName,e)}}
    }
    const rootXlsxNames=allNames.filter(n=>offAtRootOrBuero(n)&&/\.xls(x|m)$/i.test(n));
    for(const name of bueroImportedRoot?[]:rootXlsxNames){
      const bytes=await archive.read(name);if(!bytes)continue;
      const asFile=new File([bytes],name,{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      try{
        const book=await XLSX.workbook(asFile);
        if(await window.__classifyBueroverwaltungWorkbook(book)){
          await window.__importBueroverwaltungWorkbook(asFile,book);
          bueroImportedRoot=true;
          break;
        }
      }catch(e){console.warn(name,e)}
    }
  }
  // Nutzerwunsch: "Gesamtsicherung (Ordner/ZIP) öffnen" reimportiert jetzt auch Zugangsdaten (JSON)
  // und Kalender & Aufgaben (JSON) - downloadAllCasesZip() legt beide IMMER auf oberster ZIP-Ebene ab
  // (kein Fallordner-Präfix), unabhängig davon ob die ZIP zusätzlich Fallordner enthält - daher wie
  // Buerverwaltung.xlsx oben VOR der Fallordner-Weiche geprüft.
  let credImportedRoot=false,calTodoImportedRoot=false;
  const rootJsonNames=allNames.filter(n=>offAtRootOrBuero(n)&&/\.json$/i.test(n));
  const credRootName=rootJsonNames.find(n=>/zugangsdaten/i.test(offBoBase(n)));
  const calTodoRootName=rootJsonNames.find(n=>/kalender.*aufgaben/i.test(offBoBase(n)));
  if(credRootName&&typeof window.importCredentialsJSON==='function'){
    const bytes=await archive.read(credRootName);
    if(bytes){const asFile=new File([bytes],credRootName,{type:'application/json'});try{await window.importCredentialsJSON(asFile);credImportedRoot=true}catch(e){console.warn(e)}}
  }
  if(calTodoRootName&&typeof window.importCalendarTodoJSON==='function'){
    const bytes=await archive.read(calTodoRootName);
    if(bytes){const asFile=new File([bytes],calTodoRootName,{type:'application/json'});try{await window.importCalendarTodoJSON(asFile);calTodoImportedRoot=true}catch(e){console.warn(e)}}
  }
  if(folders.length)return importMultiCaseBackupZip(archive,folders,bueroImportedRoot,credImportedRoot,calTodoImportedRoot);
  const names=allNames.filter(n=>!n.includes('/'));
  const jsonName=names.find(n=>/\.json$/i.test(n)&&n!==credRootName&&n!==calTodoRootName&&!/betreuungsorganisation/i.test(n));
  // Nutzerwunsch Runde 16: ODS/CSV-Varianten von Stammdaten/Adressverzeichnis werden jetzt ebenfalls
  // erkannt (Priorität XLSX > ODS > CSV), siehe classifyMasterAddressCandidates.
  const dataNames=names.filter(n=>/\.(xls(x|m)|ods|csv)$/i.test(n));
  const dataFiles=[];
  for(const name of dataNames){
    const bytes=await archive.read(name);if(!bytes)continue;
    const type=/\.xls(x|m)$/i.test(name)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':(/\.ods$/i.test(name)?'application/vnd.oasis.opendocument.spreadsheet':'text/csv');
    dataFiles.push(new File([bytes],name,{type}));
  }
  const candidates=await classifyMasterAddressCandidates(dataFiles);
  const master=candidates.find(c=>c.isMaster)||null;
  const address=candidates.find(c=>c.isAddress)||null;
  let jsonImported=false;
  if(jsonName){
    const bytes=await archive.read(jsonName);
    if(bytes){const asFile=new File([bytes],jsonName,{type:'application/json'});try{jsonImported=(await importProject(asFile))!==false}catch(e){console.warn(e)}}
  }
  if(master)await importMasterCandidate(master);
  if(address)await importAddressCandidate(address);
  const parts=[master?'Stammdaten erkannt.':'Stammdaten fehlen.',address?'Adressverzeichnis erkannt.':'Adressverzeichnis fehlt.',jsonName?(jsonImported?'Datensicherung übernommen.':'Datensicherung konnte nicht übernommen werden.'):'Keine Datensicherung im ZIP enthalten.'];
  if(bueroImportedRoot)parts.push('Büroorganisation übernommen.');
  if(credImportedRoot)parts.push('Zugangsdaten übernommen.');
  if(calTodoImportedRoot)parts.push('Kalender & Aufgaben übernommen.');
  setImportStatus(`ZIP-Import abgeschlossen. ${parts.join(' ')}`,(master&&address)?'ok':'warn');
  toast('ZIP-Datei wurde eingelesen.');
}
async function importMultiCaseBackupZip(archive,folders,bueroImportedRoot,credImportedRoot,calTodoImportedRoot){
  let importedCount=0;
  const notes=[];
  for(const folder of folders){
    const prefix=folder+'/';
    const names=Object.keys(archive.entries).filter(n=>n.startsWith(prefix)&&!n.slice(prefix.length).includes('/'));
    const jsonName=names.find(n=>/\.json$/i.test(n));
    const dataNames=names.filter(n=>/\.(xls(x|m)|ods|csv)$/i.test(n));
    const dataFiles=[];
    for(const name of dataNames){
      const bytes=await archive.read(name);if(!bytes)continue;
      const bareName=name.slice(prefix.length);
      const type=/\.xls(x|m)$/i.test(bareName)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':(/\.ods$/i.test(bareName)?'application/vnd.oasis.opendocument.spreadsheet':'text/csv');
      dataFiles.push(new File([bytes],bareName,{type}));
    }
    const candidates=await classifyMasterAddressCandidates(dataFiles);
    const master=candidates.find(c=>c.isMaster)||null;
    const address=candidates.find(c=>c.isAddress)||null;
    let jsonImported=false;
    if(jsonName){
      const bytes=await archive.read(jsonName);
      if(bytes){const asFile=new File([bytes],jsonName.slice(prefix.length),{type:'application/json'});try{jsonImported=(await importProject(asFile))!==false}catch(e){console.warn(e)}}
    }
    try{
      if(master)await importMasterCandidate(master);
      if(address)await importAddressCandidate(address);
      if(master||address||jsonImported)importedCount++;else notes.push(`„${folder}“: keine lesbaren Dateien gefunden`);
      // Vorher wurde der Hinweis nur ausgegeben, wenn ZUSÄTZLICH ein Stammdatenblatt gefunden wurde
      // (master&&!address) - fehlte in einem Fallordner NUR die Adressverzeichnis-Datei (z.B. weil nur
      // eine Datensicherung.json vorlag), blieb das komplett unerwähnt: der Fall zählte als erfolgreich
      // eingelesen, obwohl das Adressbuch für genau diesen Fall leer/veraltet blieb (echter, vom Nutzer
      // gemeldeter Bug - "Adressbuch – nicht geladen" trotz "X Fälle eingelesen" ohne jeden Hinweis).
      if(!address)notes.push(`„${folder}“: kein passendes Adressverzeichnis gefunden`);
      // Zusätzlicher, tieferer Teil desselben Bugs: importProject() (JSON-Import) ersetzt state.files
      // vollständig durch den Stand der DATENSICHERUNG (siehe dortiges "state=obj") - war zum
      // Sicherungszeitpunkt einmal ein Adressverzeichnis geladen, bleibt state.files.address dadurch
      // eine wahrheitswertig positive Zeichenkette, selbst wenn die JSON-Datei selbst leere/keine
      // Kontakte enthielt UND in diesem ZIP-Fallordner kein frisches Adressverzeichnis gefunden wurde
      // (address===null oben). Der "Adressverzeichnis"-Importbutton zeigte dadurch fälschlich grün/
      // "erledigt", obwohl das tatsächliche Adressbuch (state.caseData.contacts) nachweislich leer war -
      // exakt der vom Nutzer per Screenshot gemeldete Widerspruch. Hier korrigiert, indem der veraltete
      // Dateiname zurückgesetzt wird, sobald real KEIN Adressverzeichnis für diesen Fall vorliegt.
      if(!address&&jsonImported&&!(state.caseData?.contacts||[]).length)state.files.address='';
    }catch(error){console.warn(error);notes.push(`„${folder}“ konnte nicht eingelesen werden`)}
  }
  setImportStatus(`${importedCount} Fälle aus der ZIP-Datei eingelesen.${bueroImportedRoot?' Büroorganisation übernommen.':''}${credImportedRoot?' Zugangsdaten übernommen.':''}${calTodoImportedRoot?' Kalender & Aufgaben übernommen.':''}${notes.length?' Hinweis: '+notes.join('; ')+'.':''}`,notes.length?'warn':'ok');
  toast(`${importedCount} Fälle wurden aus der ZIP-Datei eingelesen.`);
  // Der obige state.files.address-Reset (letzter Fallordner) macht sich sonst erst beim nächsten
  // Import/Speichern in den Import-Buttons bemerkbar - hier sofort nachziehen.
  try{if(typeof updateStartImportRowState==='function')updateStartImportRowState()}catch(_e){}
}
async function chooseFolderPicker(){
  if(window.showDirectoryPicker){
    try{
      const dir=await window.showDirectoryPicker(),files=[];
      for await(const [name,h] of dir.entries())if(h.kind==='file'&&/\.(xlsx|xlsm|ods|csv|json|zip)$/i.test(name))files.push(await h.getFile());
      if(files.length)return handleFolderFiles(files);
      return;
    }catch(e){if(e.name!=='AbortError')console.warn(e);return}
  }
  document.getElementById('folderFiles').click();
}
function chooseZipPicker(){
  document.getElementById('folderOrZipFiles').click();
}
function setImportStatus(text,type=''){const el=document.getElementById('importStatus');el.textContent=text;el.className='status-line'+(type?' '+type:'')}

function extractMaster(master,history,assets,life,reporting,planning){const d=state.caseData;
 const cell=(header,row,label)=>{const index=header?.norm.indexOf(norm(label));return index>=0?(row?.[index]??''):''},text=value=>String(value??'').trim(),phone=(country,area,number)=>{const parts=[text(country),text(area),text(number)].filter(Boolean);return parts.length>1?`${parts.slice(0,-1).join(' ')}/${parts.at(-1)}`:(parts[0]||'')},genderFromSalutation=value=>/frau/i.test(value||'')?'weiblich':/herr/i.test(value||'')?'männlich':'';
 const pH=XLSX.header(master,['Vorname','Nachname']);if(pH){const v=master[pH.r+1]||[];Object.assign(d.person,{firstName:text(cell(pH,v,'Vorname')),lastName:text(cell(pH,v,'Nachname')),birthName:text(cell(pH,v,'Geburtsanme')||cell(pH,v,'Geburtsname')),salutation:text(cell(pH,v,'Anrede')),title:text(cell(pH,v,'Titel')),gender:text(cell(pH,v,'Geschlecht')),nationality:text(cell(pH,v,'Nationalität 1')),nationality2:text(cell(pH,v,'Nationalität 2')),maritalStatus:text(cell(pH,v,'Familienstand')),maritalSince:fmtDEDate(cell(pH,v,'Familienstand seit…')||cell(pH,v,'Familienstand seit')),religion:text(cell(pH,v,'Religionszugehörigkeit'))})}
 const bH=XLSX.header(master,['Geburtsdatum','Geburtsort']);if(bH){const v=master[bH.r+1]||[];d.person.birthDate=fmtDEDate(cell(bH,v,'Geburtsdatum'));d.person.birthPlace=text(cell(bH,v,'Geburtsort'));d.person.birthCountry=text(cell(bH,v,'Geburtsland'))}
 const aH=XLSX.header(master,['Straße','Hausnummer','PLZ','Ort']);if(aH){const v=master[aH.r+1]||[];Object.assign(d.person,{street:text(cell(aH,v,'Straße')),house:text(cell(aH,v,'Hausnummer')),houseLetter:text(cell(aH,v,'Hausbuchstabe')),postal:text(cell(aH,v,'PLZ')),city:cleanTown(cell(aH,v,'Ort')),postbox:text(cell(aH,v,'Postfach')),foreignCity:text(cell(aH,v,'Ort (Ausland)')),country:text(cell(aH,v,'Land')),institution:text(cell(aH,v,'Institution')),phoneCountryCode:text(cell(aH,v,'Ländervorwahl')),phoneAreaCode:text(cell(aH,v,'Vorwahl Telefon')),phoneNumber:text(cell(aH,v,'Telefon')),mobileAreaCode:text(cell(aH,v,'Vorwahl Mobil')),mobileNumber:text(cell(aH,v,'Mobil')),email:text(cell(aH,v,'Mail')),faxAreaCode:text(cell(aH,v,'Vorwahl Fax')),faxNumber:text(cell(aH,v,'Fax'))});d.person.phone=phone(d.person.phoneCountryCode,d.person.phoneAreaCode,d.person.phoneNumber);d.person.mobile=phone('',d.person.mobileAreaCode,d.person.mobileNumber);d.person.fax=phone('',d.person.faxAreaCode,d.person.faxNumber);const streetLine=[d.person.street,[d.person.house,d.person.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),cityLine=[d.person.postal,d.person.city||d.person.foreignCity].filter(Boolean).join(' '),country=/^deutschland$/i.test(d.person.country)?'':d.person.country;d.person.address=[streetLine||(/^\d+$/.test(d.person.postbox)?`Postfach ${d.person.postbox}`:d.person.postbox),cityLine,country].filter(Boolean).join(', ')}
 const careH=XLSX.header(master,['Behörde','Ort','Aktenzeichen']);if(careH){for(let r=careH.r+1;r<Math.min(master.length,careH.r+5);r++){const row=master[r]||[],kind=norm(cell(careH,row,'Behörde'));if(!kind)continue;const target=kind.includes('gericht')?'court':'authority',city=cleanTown(cell(careH,row,'Ort'));if(target==='court'){Object.assign(d.care,{courtCity:city,fileNumber:text(cell(careH,row,'Aktenzeichen')),preliminaryOrderDate:fmtDEDate(cell(careH,row,'eA vom…')),officeHandoverDate:fmtDEDate(cell(careH,row,'Übergabe an Geschäftsstelle am…')),orderDate:fmtDEDate(cell(careH,row,'Beschluss vom…')),startDate:fmtDEDate(cell(careH,row,'Betreuung seit…')),reportPeriod:text(cell(careH,row,'Berichtzeitraum')),endDate:fmtDEDate(cell(careH,row,'Betreuungsende am…'))});d.care.courtName=city?`Amtsgericht ${city}`:''}else{d.care.authorityCity=city;d.care.authorityFileNumber=text(cell(careH,row,'Aktenzeichen'));d.care.authorityName=city?`Betreuungsbehörde ${city}`:'Betreuungsbehörde'}}}
 const task=XLSX.findCell(master,'Umfang der Betreuung');if(task){const areaRow=master[task.r+1]||[],consentRow=master[task.r+2]||[],details=[];for(let c=task.c+1;c<Math.max(areaRow.length,consentRow.length);c++){const name=text(areaRow[c]);if(!name)continue;details.push({name,consentReservation:!!text(consentRow[c])})}d.care.taskAreaDetails=details;d.care.taskAreas=details.map(x=>x.name)}
 const healthH=XLSX.header(master,['Pflegegrad','GdB']);if(healthH){const v=master[healthH.r+1]||[],marks=[];for(let index=1;index<=7;index++){const mark=text(cell(healthH,v,`Merkzeichen ${index}`));if(mark)marks.push(mark)}Object.assign(d.health,{careLevel:cell(healthH,v,'Pflegegrad')||'',disabilityDegree:cell(healthH,v,'GdB')||'',marks,marksText:marks.join(', '),copayExemption:text(cell(healthH,v,'Zuzahlungsbefreiung')),valueMark:text(cell(healthH,v,'Wertmarke'))})}
 const benefitH=XLSX.header(master,['Leistungsbezug','Art der Leistung','Leistungsträger']);d.benefits=[];if(benefitH){for(let r=benefitH.r+1;r<Math.min(master.length,benefitH.r+12);r++){const row=master[r]||[],entry={type:text(cell(benefitH,row,'Leistungsbezug')),basis:text(cell(benefitH,row,'Antragsberechtigungsgrundlage')),benefit:text(cell(benefitH,row,'Art der Leistung')),from:fmtDEDate(cell(benefitH,row,'Antragsstellung am…')),to:fmtDEDate(cell(benefitH,row,'Laufzeit bis…')),provider:text(cell(benefitH,row,'Leistungsträger')),fileNumber:text(cell(benefitH,row,'Aktenzeichen'))};if(entry.type||entry.benefit||entry.provider||entry.fileNumber)d.benefits.push(entry)}}
 const idH=XLSX.header(master,['Art','Nummer','Laufzeit bis','Status']);d.identifiers=[];if(idH){for(let r=idH.r+1;r<Math.min(master.length,idH.r+12);r++){const row=master[r]||[],entry={type:text(cell(idH,row,'Art')),number:text(cell(idH,row,'Nummer')),validUntil:fmtDEDate(cell(idH,row,'Laufzeit bis')),status:text(cell(idH,row,'Status'))};if(entry.type)d.identifiers.push(entry)}}const identifier=pattern=>d.identifiers.find(item=>pattern.test(norm(item.type)))||{};d.person.taxId=identifier(/steuer id/).number||'';d.person.pensionInsuranceNumber=identifier(/rv nummer|rentenversicherung/).number||'';d.person.idCardNumber=identifier(/personalausweis/).number||'';d.person.idCardValidUntil=identifier(/personalausweis/).validUntil||'';d.person.idCardStatus=identifier(/personalausweis/).status||'';d.person.residencePermitNumber=identifier(/aufenthaltstitel/).number||'';d.person.residencePermitValidUntil=identifier(/aufenthaltstitel/).validUntil||'';d.person.residencePermitStatus=identifier(/aufenthaltstitel/).status||'';d.person.contributionNumber=identifier(/beitragsservice/).number||'';d.person.contributionStatus=identifier(/beitragsservice/).status||'';d.person.socialOfficeNumber=identifier(/sozialverwaltungsstelle/).number||'';
 const insuranceH=XLSX.header(master,['Versicherung','Institutionsname','Versicherungsnummer']);d.insurances=[];if(insuranceH){for(let r=insuranceH.r+1;r<Math.min(master.length,insuranceH.r+10);r++){const row=master[r]||[],entry={type:text(cell(insuranceH,row,'Versicherung')),institution:text(cell(insuranceH,row,'Institutionsname')),number:text(cell(insuranceH,row,'Versicherungsnummer'))};if(entry.type||entry.institution||entry.number)d.insurances.push(entry)}}const healthInsurance=d.insurances.find(item=>/gesundheit|kranken/.test(norm(item.type)));d.health.insurer=healthInsurance?.institution||'';d.health.insuranceNumber=healthInsurance?.number||'';d.health.insuranceType=healthInsurance?.type||'';
 const bankH=XLSX.header(master,['Kontoart','Institutionsname','IBAN','BIC']);d.banks=[];if(bankH){for(let r=bankH.r+1;r<Math.min(master.length,bankH.r+10);r++){const row=master[r]||[],institution=text(cell(bankH,row,'Institutionsname')),entry={type:text(cell(bankH,row,'Kontoart')),institution,bankName:institution,iban:text(cell(bankH,row,'IBAN')),bic:text(cell(bankH,row,'BIC')),accountHolder:fullName()};if(entry.type||entry.institution||entry.iban)d.banks.push(entry)}}
 const budgetH=XLSX.header(master,['Taschengeld-/Wochengeld-/Monatsgeld','Betrag in €','Verfügungsstellung via…']);d.budget={};if(budgetH){const row=master[budgetH.r+1]||[];d.budget={type:text(cell(budgetH,row,'Taschengeld-/Wochengeld-/Monatsgeld')),amount:Number(cell(budgetH,row,'Betrag in €'))||'',method:text(cell(budgetH,row,'Verfügungsstellung via…'))}}
 const housingH=XLSX.header(master,['Unterkunftsart','Miete / Unterbringungskosten monatlich in €']);d.accommodation={};if(housingH){const row=master[housingH.r+1]||[],num=label=>{const value=Number(cell(housingH,row,label));return Number.isFinite(value)&&value!==0?value:''};Object.assign(d.accommodation,{type:text(cell(housingH,row,'Unterkunftsart')),monthlyCost:num('Miete / Unterbringungskosten monatlich in €'),basicRent:num('Miete / Unterbringungskosten monatlich in €'),serviceCosts:num('Nebenkosten in €'),electricityCosts:num('Nebenkosten Strom in €'),gasCosts:num('Nebenkosten Gas in €'),heatingType:text(cell(housingH,row,'Heizung')),hotWater:text(cell(housingH,row,'Warmwasseraufbereitung'))});d.accommodation.heatingCosts=d.accommodation.gasCosts;d.accommodation.totalHousingCost=sum([d.accommodation.basicRent,d.accommodation.serviceCosts,d.accommodation.electricityCosts,d.accommodation.gasCosts])}
 const provH=XLSX.header(master,['Art','Status','Aktenzeichen']);d.provisions={};if(provH){for(let r=provH.r+1;r<Math.min(master.length,provH.r+20);r++){const row=master[r]||[],kind=text(cell(provH,row,'Art'));if(!kind)break;const key=provisionKey(kind);if(key)d.provisions[key]={label:kind,status:text(cell(provH,row,'Status')),fileNumber:text(cell(provH,row,'Aktenzeichen'))}}}
 const socialH=XLSX.header(master,['Status','Rolle','Rollendetail','Vorname','Nachname']);d.socialNetwork=[];if(socialH){for(let r=socialH.r+1;r<master.length;r++){const row=master[r]||[],get=label=>cell(socialH,row,label),status=text(get('Status')),role=text(get('Rolle')),detail=text(get('Rollendetail')),salutation=text(get('Anrede')),firstName=text(get('Vorname')),lastName=text(get('Nachname')),institution=text(get('Institution'));if(!status&&!role&&!detail&&!firstName&&!lastName&&!institution)continue;const entry={status,role,detail,salutation,title:text(get('Titel')),firstName,lastName,institution,birthName:text(get('Geburtsname')),birthDate:fmtDEDate(get('Geburtsdatum')),birthPlace:text(get('Geburtsort')),birthCountry:text(get('Geburtsland')),nationality:text(get('Staatsangehörigkeit')),religion:text(get('Religionszugehörigkeit')),street:text(get('Straße')),house:text(get('Hausnummer')),houseLetter:text(get('Hausbuchstabe')),postal:text(get('PLZ')),city:cleanTown(get('Ort')),postbox:text(get('Postfach')),foreignAddress:text(get('Auslandsadresse')),phone:phone('',get('Vorwahl Telefon'),get('Telefon')),mobile:phone('',get('Vorwahl Mobil'),get('Mobil')),email:text(get('Mail')),fax:phone('',get('Vorwahl Fax'),get('Fax')),fileNumber:text(get('Aktenzeichen')),reference:text(get('Vorgangsnummer')),iban:text(get('Bankverbindung (IBAN)')),bic:text(get('Bankverbindung (BIC)')),bankName:text(get('Bankname')),gender:genderFromSalutation(salutation)};entry.fullName=[entry.title,entry.firstName,entry.lastName].filter(Boolean).join(' ');entry.address=[[entry.street,[entry.house,entry.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[entry.postal,entry.city].filter(Boolean).join(' '),entry.foreignAddress].filter(Boolean).join(', ');d.socialNetwork.push(entry)}}
 d.history=[];if(history.length){const h=XLSX.header(history,['Vorgangsart','Vorgangsdetails']);if(h){for(let r=h.r+1;r<history.length;r++){const row=history[r]||[];if(row[0])d.history.push({year:String(row[0]||'').slice(-4),date:(/^\d{2}\.\d{2}\.\d{4}$/.test(String(row[0]))?String(row[0]):''),actorGroup:row[1]||'',actor:row[2]||'',type:row[3]||'',detail:row[4]||'',note:row[5]||'',contact:row[6]||''})}}}
 d.assets=parseAssets(assets);d.livelihood=parseLivelihood(life);d.goalDecisionPlanning=parseGoalDecisionPlanning(planning);d.promptHints=parsePromptHints(reporting);deriveCaseData();matchCourtAddress();seedAllReports();}
function parseAssets(rows){const out={begin:[],end:[],debtsBegin:[],debtsEnd:[]};let catB='',catE='',debt=false;for(let i=0;i<rows.length;i++){const r=rows[i]||[],a=String(r[0]||''),f=String(r[5]||'');if(norm(a).includes('schuldenart'))debt=true;if(a&&isEmpty(r[3])&& !/gesamt|summe|stichtag|vermögensart|schuldenart/i.test(a))catB=a;if(f&&isEmpty(r[8])&&!/gesamt|summe|stichtag|vermögensart|schuldenart/i.test(f))catE=f;const vb=Number(r[3]),ve=Number(r[8]);if(Number.isFinite(vb)&&vb!==0&&!/gesamt|summe|reinvermögen/i.test(a)) (debt?out.debtsBegin:out.begin).push({category:catB,details:r[1]||'',institution:r[2]||'',amount:vb});if(Number.isFinite(ve)&&ve!==0&&!/gesamt|summe|reinvermögen/i.test(f)) (debt?out.debtsEnd:out.end).push({category:catE,details:r[6]||'',institution:r[7]||'',amount:ve});}return out}
function parseLivelihood(rows){const out={income:[],expenses:[]};let ci='',ce='';for(let i=0;i<rows.length;i++){const r=rows[i]||[];if(r[0]&&typeof r[0]==='string'&&!r[1]&&!/einkommen insgesamt|zur verfügung|nr\./i.test(r[0]))ci=r[0];if(r[7]&&typeof r[7]==='string'&&!r[8]&&!/ausgaben insgesamt|nr\./i.test(r[7]))ce=r[7];if(r[1]&&Number(r[5]))out.income.push({category:ci,description:r[1],provider:r[2]||'',frequency:r[3]||'',total:Number(r[4])||0,monthly:Number(r[5])||0});if(r[8]&&Number(r[12])!==0)out.expenses.push({category:ce,description:r[8],creditor:r[9]||'',frequency:r[10]||'',total:Number(r[11])||0,monthly:Number(r[12])||0,status:r[13]||''})}return out}
function parseGoalDecisionPlanning(rows){
 const store={version:3,records:[],reportSelections:[],functionalProfile:{version:1,assessments:[],dailyLife:{},wishExpression:{},updatedAt:'',history:[]}};
 if(!Array.isArray(rows)||!rows.length)return store;
 const headerRow=rows.findIndex(row=>Array.isArray(row)&&row.some(value=>norm(value)==='id')&&row.some(value=>norm(value)==='art')&&row.some(value=>norm(value)==='titel'));
 if(headerRow<0)return store;
 const labels=(rows[headerRow]||[]).map(value=>norm(value));
 const at=(row,label)=>{const index=labels.indexOf(norm(label));return index>=0?row[index]:''};
 const str=value=>String(value??'').trim();
 const yes=value=>/^(1|true|ja|j|x)$/i.test(str(value));
 const json=(value,fallback)=>{try{const parsed=JSON.parse(str(value));return parsed==null?fallback:parsed}catch(_e){return fallback}};
 const date=value=>{if(value instanceof Date&&!isNaN(value.getTime()))return value.toISOString().slice(0,10);const raw=str(value);if(!raw)return '';if(/^\d+(\.\d+)?$/.test(raw)){const parsed=new Date(Date.UTC(1899,11,30)+Number(raw)*86400000);return isNaN(parsed.getTime())?'':parsed.toISOString().slice(0,10)}let match=raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);if(match)return `${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`;match=raw.match(/^(\d{4})-(\d{2})-(\d{2})/);return match?`${match[1]}-${match[2]}-${match[3]}`:raw};
 const finite=(value,fallback=0)=>{const number=Number(value);return Number.isFinite(number)?number:fallback};
 const typeMap={wunsch:'wish',ziel:'goal',bedarf:'need',massnahme:'measure','maßnahme':'measure',entscheidung:'decision',prufung:'review'};
 for(let index=headerRow+1;index<rows.length;index++){
  const row=rows[index]||[],base=json(at(row,'Technische Zusatzdaten (JSON)'),{}),typeRaw=norm(at(row,'Art')||base.type);
  if(typeRaw==='profil'||base.__kind==='functionalProfile'){
   const fp=base.functionalProfile||base.profile||{};
   store.functionalProfile={version:1,assessments:Array.isArray(fp.assessments)?fp.assessments:[],dailyLife:fp.dailyLife&&typeof fp.dailyLife==='object'?fp.dailyLife:{},wishExpression:fp.wishExpression&&typeof fp.wishExpression==='object'?fp.wishExpression:{},updatedAt:str(fp.updatedAt),history:Array.isArray(fp.history)?fp.history:[]};
   continue;
  }
  const id=str(at(row,'ID'))||str(base.id);
  if(!id&&!str(at(row,'Titel')))continue;
  const record={...base,id:id||`gdp-import-${index}`,type:typeMap[typeRaw]||str(base.type)||'need',title:str(at(row,'Titel'))||str(base.title),area:str(at(row,'Lebensbereich'))||str(base.area),status:str(at(row,'Status'))||str(base.status),description:str(at(row,'Beschreibung'))||str(base.description||base.statement),priority:str(at(row,'Priorität'))||str(base.priority),responsible:str(at(row,'Verantwortlich'))||str(base.responsible),targetDate:date(at(row,'Zieldatum'))||str(base.targetDate),reviewDate:date(at(row,'Prüftermin / Wiedervorlage'))||str(base.reviewDate),source:str(at(row,'Quelle'))||str(base.source),progress:finite(at(row,'Fortschritt (%)'),finite(base.progress)),favorite:yes(at(row,'Favorit'))||!!base.favorite,createdAt:str(at(row,'Erstellt am'))||str(base.createdAt),updatedAt:str(at(row,'Geändert am'))||str(base.updatedAt),parentId:str(at(row,'Übergeordneter Eintrag'))||str(base.parentId),links:json(at(row,'Schnellzugriffe (JSON)'),Array.isArray(base.links)?base.links:[]),linkedEntries:json(at(row,'Verknüpfte Folgeeinträge (JSON)'),Array.isArray(base.linkedEntries)?base.linkedEntries:[]),history:json(at(row,'Änderungsverlauf (JSON)'),Array.isArray(base.history)?base.history:[]),sourceReference:str(at(row,'Fundstelle / Beleg'))||str(base.sourceReference),confidence:finite(at(row,'Konfidenz'),finite(base.confidence))};
  record.statement=record.description;
  record.smart={...(base.smart||{}),formulation:str(at(row,'SMART-Gesamtformulierung'))||str(base.smart&&base.smart.formulation),specific:str(at(row,'SMART - Spezifisch'))||str(base.smart&&base.smart.specific),measurable:str(at(row,'SMART - Messbar'))||str(base.smart&&base.smart.measurable),attractive:str(at(row,'SMART - Attraktiv'))||str(base.smart&&base.smart.attractive),realistic:str(at(row,'SMART - Realistisch'))||str(base.smart&&base.smart.realistic),timeBound:str(at(row,'SMART - Terminiert'))||str(base.smart&&base.smart.timeBound)};
  record.decision={...(base.decision||{}),question:str(at(row,'Entscheidungsfrage'))||str(base.decision&&base.decision.question),will:str(at(row,'Geäußerter Wille'))||str(base.decision&&base.decision.will),options:str(at(row,'Erörterte Optionen'))||str(base.decision&&base.decision.options),support:str(at(row,'Erforderliche Unterstützung'))||str(base.decision&&base.decision.support),result:str(at(row,'Ergebnis'))||str(base.decision&&base.decision.result),reasoning:str(at(row,'Begründung'))||str(base.decision&&base.decision.reasoning),decisionDate:date(at(row,'Entscheidungsdatum'))||str(base.decision&&base.decision.decisionDate)};
  store.records.push(record);
  if(yes(at(row,'Für Berichte ausgewählt')))store.reportSelections.push(record.id);
 }
 return store;
}
function parsePromptHints(rows){const out={};for(let r=0;r<rows.length;r++){const q=rows[r]?.[0],p=rows[r+1]?.[0]==='Prompt:'?rows[r+1]?.[1]:null;if(q&&p)out[norm(q)]={question:q,prompt:p}}return out}
function deriveCaseData(){const d=state.caseData,active=value=>!value.status||norm(value.status)==='aktiv',network=(d.socialNetwork||[]).filter(active),allContacts=[...(d.contacts||[]).filter(active),...network],roleText=value=>norm([value.role,value.detail,value.institution].filter(Boolean).join(' ')),family=network.filter(value=>/familie|angehor|mutter|vater|eltern|sohn|tochter|kind|ehe|lebenspartner|geschwister|bruder|schwester/.test(roleText(value))),children=family.filter(value=>/sohn|tochter|\bkind\b/.test(roleText(value))),parents=family.filter(value=>/mutter|vater|eltern/.test(roleText(value))),personStreet=norm([d.person?.street,d.person?.house].filter(Boolean).join(' ')),personCity=norm([d.person?.postal,d.person?.city].filter(Boolean).join(' ')),sameHousehold=network.filter(value=>{const sameAddress=personStreet&&personCity&&norm([value.street,value.house].filter(Boolean).join(' '))===personStreet&&norm([value.postal,value.city].filter(Boolean).join(' '))===personCity;return sameAddress||/gemeinsamer haushalt|ehepartner|lebenspartner/.test(roleText(value))});
 d.derived.doctors=allContacts.filter(value=>/medizin|arzt|arztin|psychiater|heilkunde|therapeut|klinik/.test(roleText(value))).map(formatContact).filter(Boolean).join('\n');
 d.derived.relatives=family.map(value=>[value.role&&value.detail?`${value.role} (${value.detail})`:value.role,formatContact(value)].filter(Boolean).join(': ')).join('\n');
 d.derived.socialContacts=network.filter(value=>!family.includes(value)).map(formatContact).filter(Boolean).join('\n');
 const providerLines=[];if(d.person?.institution)providerLines.push([d.person.institution,d.person.address].filter(Boolean).join(' – '));providerLines.push(...allContacts.filter(value=>/pflege|wohnheim|pflegeheim|einrichtung|peer|bezug|alltagsbegleitung|sozialdienst|betreuungsdienst/.test(roleText(value))).map(formatContact));d.derived.careProviders=[...new Set(providerLines.filter(Boolean))].join('\n');
 d.derived.children=children.map(value=>({...value,name:[value.firstName,value.lastName].filter(Boolean).join(' '),relationship:value.detail||'Kind'}));d.derived.singleChild=d.derived.children.length===1?d.derived.children[0]:null;d.derived.parents=parents;d.derived.household=sameHousehold;
 d.derived.totalAssets=sum((d.assets?.end||[]).map(x=>x.amount))-sum((d.assets?.debtsEnd||[]).map(x=>x.amount));d.derived.incomeMonthly=sum((d.livelihood?.income||[]).map(x=>x.monthly));d.derived.expensesMonthly=sum((d.livelihood?.expenses||[]).map(x=>x.monthly));d.derived.primaryBank=(d.banks||[])[0]||{};
 d.derived.benefitSummary=(d.benefits||[]).map(value=>[value.benefit||value.type,value.provider,value.fileNumber].filter(Boolean).join(' – ')).filter(Boolean).join('\n');d.derived.insuranceSummary=(d.insurances||[]).map(value=>[value.type,value.institution,value.number].filter(Boolean).join(' – ')).filter(Boolean).join('\n');
 d.derived.isInstitutional=/stationar|heim|wohnheim|einrichtung|therapie|reha|krankenhaus/.test(norm([d.accommodation?.type,d.person?.institution].filter(Boolean).join(' ')));d.derived.isStatutoryInsured=(d.insurances||[]).some(value=>/gesetzlich/.test(norm(value.type)))?true:(d.insurances||[]).some(value=>/privat/.test(norm(value.type)))?false:null;
 d.derived.employment=(d.livelihood?.income||[]).filter(value=>/erwerb|lohn|gehalt|arbeit/.test(norm([value.category,value.description].join(' ')))).map(value=>[value.description,value.provider].filter(Boolean).join(' – ')).join('\n');d.derived.personalCircumstances=[d.accommodation?.type,d.person?.institution,d.health?.careLevel?`Pflegegrad ${d.health.careLevel}`:'',d.health?.disabilityDegree?`GdB ${d.health.disabilityDegree}`:'',d.health?.marksText?`Merkzeichen ${d.health.marksText}`:''].filter(Boolean).join('; ');
 // Betreuungsgerichtliche Genehmigungen (Nutzerwunsch): Aggregat für Berichte + Vorbelegung des
 // Dokuments „Betreuungsgerichtliche Genehmigung" aus dem jüngsten Vorgang.
 (function(){const aps=(d.approvals||[]),de=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso||'');return m?`${m[3]}.${m[2]}.${m[1]}`:''},stMap={erwogen:'erwogen',beantragt:'beantragt',genehmigt:'genehmigt',abgelehnt:'abgelehnt',erledigt:'erledigt / vollzogen',nicht_erforderlich:'nicht erforderlich'};
  d.derived.approvalsSummary=aps.map(a=>{const parts=[a.category,a.matter].filter(Boolean).join(': '),meta=[stMap[a.status]||a.status,a.wille?`Wille: ${a.wille}`:'',a.decisionDate?`Beschluss ${de(a.decisionDate)}`:'',a.umsetzungDate?`Umsetzung ${de(a.umsetzungDate)}`:''].filter(Boolean).join(' · ');return ['• '+(parts||'(ohne Angabe)'),meta].filter(Boolean).join(' — ');}).filter(Boolean).join('\n');
  const latest=aps.slice().sort((x,y)=>String(y.date||'').localeCompare(String(x.date||'')))[0]||null;
  d.derived.approvalArt=latest?(latest.category||''):'';d.derived.approvalVorgang=latest?(latest.matter||''):'';d.derived.approvalWille=latest?(latest.wille||''):'';
  const nm=((typeof fullName==='function'?fullName():'')||'der betroffenen Person');
  d.derived.approvalDocDefault=`Als bestellte rechtliche Betreuerin bzw. bestellter rechtlicher Betreuer von ${nm} lege ich dem zuständigen Betreuungsgericht den nachstehenden genehmigungspflichtigen Vorgang zur Entscheidung vor. Der Vorgang betrifft den mir übertragenen Aufgabenkreis. Der Wille der betroffenen Person wurde ermittelt und ist bei der Entscheidung zu berücksichtigen. Zur Begründung wird im Einzelnen ausgeführt:`;
 })();
}
function sum(a){return a.reduce((s,x)=>s+(Number(x)||0),0)}
function formatContact(x){return [[x.title,x.firstName,x.lastName].filter(Boolean).join(' ')||x.institution,[`${x.street||''} ${x.house||''}`.trim(),x.postbox?`Postfach ${x.postbox}`:'',`${x.postal||''} ${x.city||''}`.trim()].filter(Boolean).join(', '),x.phone||'',x.email||''].filter(Boolean).join(' - ')}

function extractAddresses(rows){const h=XLSX.header(rows,['Status','Rolle','Institution','PLZ','Ort']);if(!h)throw new Error('Spalten des Adressverzeichnisses wurden nicht erkannt.');const idx=n=>h.norm.indexOf(norm(n)),get=(row,n)=>{const i=idx(n);return i>=0?row[i]:''};state.caseData.contacts=[];for(let r=h.r+1;r<rows.length;r++){const row=rows[r]||[];if(norm(get(row,'Status'))!=='aktiv')continue;const rec={status:get(row,'Status')||'',role:get(row,'Rolle')||'',salutation:get(row,'Anrede')||'',title:get(row,'Titel')||'',firstName:get(row,'Vorname')||'',lastName:get(row,'Nachname')||'',institution:get(row,'Institution')||'',street:get(row,'Straße')||'',house:String(get(row,'Hausnummer')??''),houseLetter:String(get(row,'Hausbuchstabe')??''),postal:String(get(row,'PLZ')??''),city:cleanTown(get(row,'Ort')||''),postbox:String(get(row,'Postfach')??''),phone:[get(row,'Vorwahl Telefon'),get(row,'Telefon')].filter(Boolean).join('/'),mobile:[get(row,'Vorwahl Mobil'),get(row,'Mobil')].filter(Boolean).join('/'),email:get(row,'Mail')||'',fax:[get(row,'Vorwahl Fax'),get(row,'Fax')].filter(Boolean).join('/'),fileNumber:String(get(row,'Aktenzeichen')||''),clientFirstName:String(get(row,'Vorname der betreuten Person')||''),clientLastName:String(get(row,'Nachname der betreuten Person')||''),courtNameRef:String(get(row,'Amtsgericht')||''),courtFileNumberRef:String(get(row,'Aktenzeichen Amtsgericht')||'')};const _abIdv=String(get(row,'ID')||'').trim();if(_abIdv)rec.id=_abIdv;if(rec.role||rec.institution||rec.courtNameRef)state.caseData.contacts.push(rec)}deriveCaseData();}
function refreshCourtCompleteness(){const c=state.caseData.care;c.courtAddressComplete=!!((c.courtStreet||c.courtPostbox)&&c.courtPostal&&c.courtCity)}
function matchCourtAddress(){const d=state.caseData,candidates=(d.contacts||[]).filter(x=>norm(x.role).includes('betreuungsgericht')||norm(x.institution).includes('amtsgericht')||norm(x.courtNameRef).includes('amtsgericht'));let c=null,contactHasAddressLine=false;if(candidates.length){const targetFile=norm(d.care.fileNumber),targetName=norm(fullName()),targetCourt=norm(d.care.courtName),targetCity=norm(d.care.courtCity);const score=x=>{let s=0;if(targetFile&&(norm(x.fileNumber)===targetFile||norm(x.courtFileNumberRef)===targetFile))s+=100;if(targetName&&norm([x.clientFirstName,x.clientLastName].filter(Boolean).join(' '))===targetName)s+=35;if(targetCourt&&(norm(x.institution)===targetCourt||norm(x.courtNameRef)===targetCourt))s+=30;if(targetCity&&norm(x.city)===targetCity)s+=20;if(norm(x.role).includes('betreuungsgericht'))s+=15;return s};c=[...candidates].sort((a,b)=>score(b)-score(a))[0];if(c){d.care.courtName=c.institution||c.courtNameRef||d.care.courtName;const street=[c.street,[c.house,c.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' ').trim();contactHasAddressLine=!!(street||c.postbox);if(street)d.care.courtStreet=street;else if(d.care.courtAddressSource==='Adressverzeichnis')d.care.courtStreet='';if(c.postbox)d.care.courtPostbox=c.postbox;if(c.postal)d.care.courtPostal=c.postal;if(c.city)d.care.courtCity=c.city;d.care.courtAddressSource='Adressverzeichnis'}}const key=norm(d.care.courtName),fallback=COURT_ADDRESS_FALLBACKS[key];if(fallback&&(!c||!contactHasAddressLine)){d.care.courtStreet=fallback.street;d.care.courtPostbox='';d.care.courtPostal=fallback.postal;d.care.courtCity=fallback.city;d.care.courtAddressSource=fallback.source}refreshCourtCompleteness();}

function syncTaskAreas(){const care=state.caseData.care;care.taskAreaDetails=(care.taskAreaDetails||[]).map(x=>({name:String(x.name||'').trim(),consentReservation:!!x.consentReservation})).filter(x=>x.name);care.taskAreas=care.taskAreaDetails.map(x=>x.name)}
function updateTaskArea(index,prop,value){const care=state.caseData.care;care.taskAreaDetails=Array.isArray(care.taskAreaDetails)?care.taskAreaDetails:[];while(care.taskAreaDetails.length<=index)care.taskAreaDetails.push({name:'',consentReservation:false});care.taskAreaDetails[index][prop]=prop==='consentReservation'?!!value:String(value||'');syncTaskAreas();seedAllReports();saveState();updateCaseHeader()}
function addTaskArea(){state.caseData.care.taskAreaDetails=state.caseData.care.taskAreaDetails||[];state.caseData.care.taskAreaDetails.push({name:'',consentReservation:false});renderCaseReview();saveState()}
function removeTaskArea(index){state.caseData.care.taskAreaDetails.splice(index,1);syncTaskAreas();renderCaseReview();seedAllReports();saveState()}
function renderTaskAreasReview(){const rows=state.caseData.care.taskAreaDetails||[];return `<div class="review-block" style="grid-column:1/-1"><h4>Aufgabenkreise</h4><div class="task-area-list"><div class="task-area-head"><span>Aufgabenkreis</span><span style="text-align:center">Einwilligungsvorbehalt</span><span></span></div>${rows.length?rows.map((x,i)=>`<div class="task-area-row"><input type="text" value="${escAttr(String(x.name||'').replace(/\u200B/g,''))}" oninput="updateTaskArea(${i},'name',this.value.replace(/\u200B/g,''))"><label class="task-area-consent" title="Einwilligungsvorbehalt für diesen Aufgabenkreis"><input type="checkbox" ${x.consentReservation?'checked':''} onchange="updateTaskArea(${i},'consentReservation',this.checked)"></label><button class="task-area-remove" type="button" onclick="removeTaskArea(${i})" title="Zeile entfernen">×</button></div>`).join(''):`<div class="task-area-row"><span class="review-summary">Keine Aufgabenkreise erkannt.</span><span></span><span></span></div>`}</div><button class="task-area-add" type="button" onclick="addTaskArea()">Aufgabenkreis hinzufügen</button></div>`}
function provisionKey(label){const n=norm(label);if(n.includes('patientenverfugung'))return'patientenverfuegung';if(n.includes('betreuungsverfugung'))return'betreuungsverfuegung';if(n.includes('vorsorgevollmacht'))return'vorsorgevollmacht';if(n==='testament'||n.includes('testament'))return'testament';if(n.includes('zentrales vorsorgeregister'))return'vorsorgeregister';if(n.includes('bestattungsinstitut'))return'bestattungsinstitut';if(n.includes('organspende'))return'organspende';if(n.includes('totenfursorge'))return'totenfuersorge';return''}
function caseReviewPlaceholder(path){
 const p=String(path||'');
 if(p==='care.reportPeriod')return'01.01. - 31.12.';
 if(p.startsWith('provisions.'))return'Nicht erkannt';
 return'--';
}
function normalizeDayMonthPeriodPart(value,fallback){
  const m=String(value||'').trim().match(/^(\d{1,2})\.(\d{1,2})\.?$/);
  if(!m)return fallback;
  const day=Math.max(1,Math.min(31,parseInt(m[1],10)||1));
  const month=Math.max(1,Math.min(12,parseInt(m[2],10)||1));
  const max=[31,29,31,30,31,30,31,31,30,31,30,31][month-1];
  return String(Math.min(day,max)).padStart(2,'0')+'.'+String(month).padStart(2,'0')+'.';
}
function caseReportPeriodParts(value){
  const m=String(value||'').match(/(\d{1,2}\.\d{1,2}\.?)\s*(?:-|–|bis)\s*(\d{1,2}\.\d{1,2}\.?)/i);
  return {from:normalizeDayMonthPeriodPart(m&&m[1],'01.01.'),to:normalizeDayMonthPeriodPart(m&&m[2],'31.12.')};
}
function setCaseReviewInputValue(input,value){
  if(!input)return;
  input.value=value;
  input.dispatchEvent(new Event('input',{bubbles:true}));
}
window.__caseReportPeriodFull=function(btn){
  const field=btn&&btn.closest&&btn.closest('.review-field');
  setCaseReviewInputValue(field&&field.querySelector('[data-casepath="care.reportPeriod"]'),'01.01. - 31.12.');
};
window.__caseReportPeriodApply=function(btn){
  const field=btn&&btn.closest&&btn.closest('.review-field');
  if(!field)return;
  const from=normalizeDayMonthPeriodPart(field.querySelector('[data-period-part="from"]')?.value,'01.01.');
  const to=normalizeDayMonthPeriodPart(field.querySelector('[data-period-part="to"]')?.value,'31.12.');
  const fromEl=field.querySelector('[data-period-part="from"]'),toEl=field.querySelector('[data-period-part="to"]');
  if(fromEl)fromEl.value=from;if(toEl)toEl.value=to;
  setCaseReviewInputValue(field.querySelector('[data-casepath="care.reportPeriod"]'),from+' - '+to);
};
/* Verguetungsangaben (25.08.2026): remStage/assetStatus/housingCategory tragen EXAKT die Codes
   des Verguetungsantrags (1/2, M/NM, S/A), damit zwischen Stammdaten, Antrag und Controlling
   nirgends uebersetzt werden muss. Auswahl statt Freitext, weil ein Tippfehler die Satzsuche
   ueber REM_RATES still ins Leere laufen liesse. Global, weil die Stammdatenmaske in zwei
   Generationen existiert (klassische Feldliste und master-field-v156-Raster). */
window.__careVerguetungsAuswahl={
  'care.remStage':[['','--'],['1','1'],['2','2']],
  'care.assetStatus':[['','--'],['M','mittellos'],['NM','nicht mittellos']],
  'care.housingCategory':[['','--'],['S','stationär'],['A','andere Wohnform']]
};
/* Excel-Spiegel der Vergütungsangaben (25.08.2026): in der Stammdaten-Excel stehen KLARTEXTE
   („mittellos“, „stationär“, …), im Datenmodell die Antrags-Codes (1/2, M/NM, S/A). Spaltenliste
   und BEIDE Übersetzungsrichtungen leben bewusst an genau dieser einen Stelle und schöpfen ihre
   Zuordnung ausschließlich aus __careVerguetungsAuswahl — eine zweite Tabelle liefe bei der
   nächsten Auswahl-Änderung unbemerkt auseinander. Export (stammdatenApplyEdits), Import
   (extractMaster-Override v156) und der v255-Spalten-Nachrüster greifen alle hierauf zu. */
window.__careVerguetungSpalten=[
  ['care.remStage','Vergütungsstufe'],
  ['care.assetStatus','Vermögensstatus'],
  ['care.housingCategory','Wohnform (Vergütung)']
];
window.__careVerguetungFinde=function(path,wert){
  /* Eigene Normierung statt norm(): der Vergleich muss in jedem Block identisch ausfallen,
     egal welche norm-Variante dort gerade im Geltungsbereich liegt. */
  const gleich=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const s=String(wert==null?'':wert).trim();
  if(!s||s==='--')return{leer:true};
  const liste=(window.__careVerguetungsAuswahl||{})[path]||[];
  const treffer=liste.find(o=>o[0]&&gleich(o[0])===gleich(s))||liste.find(o=>o[0]&&gleich(o[1])===gleich(s));
  return treffer?{code:treffer[0],text:treffer[1]}:{unbekannt:s};
};
/* Hinübersetzung (Export): Code -> Klartext. Ein unbekannter Altbestand wird unverändert in die
   Excel geschrieben statt still verworfen — sichtbar Falsches ist reparierbar, Gelöschtes nicht. */
window.__careVerguetungCodeZuText=function(path,wert){
  const e=window.__careVerguetungFinde(path,wert);
  return e.leer?'':(e.text??e.unbekannt);
};
/* Rückübersetzung (Import): Klartext ODER Code (groß/klein egal) -> Code. Leer bleibt '' —
   Unbekanntes liefert null (verwerfen, nie raten; der Aufrufer lässt dann den Bestand stehen). */
window.__careVerguetungTextZuCode=function(path,wert){
  const e=window.__careVerguetungFinde(path,wert);
  return e.leer?'':(e.code??null);
};
function caseReviewAuswahlHTML(path,label,value,cls){
  const opts=(window.__careVerguetungsAuswahl||{})[path]||[];
  const cur=String(value==null?'':value);
  return `<div class="${cls}"><label>${esc(label)}</label><select data-casepath="${escAttr(path)}">${opts.map(o=>`<option value="${escAttr(o[0])}"${o[0]===cur?' selected':''}>${esc(o[1])}</option>`).join('')}</select></div>`;
}
function caseReviewFieldHTML(path,label){
  const v=valueAt(path),placeholder=caseReviewPlaceholder(path);
  if((window.__careVerguetungsAuswahl||{})[path])return caseReviewAuswahlHTML(path,label,v,'review-field');
  if(path==='care.reportPeriod'){
    const parts=caseReportPeriodParts(v);
    return `<div class="review-field"><label>${esc(label)}</label><div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center"><input data-casepath="${path}" value="${escAttr(v||'')}" placeholder="${escAttr(placeholder)}" inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\.\\s*-\\s*\\d{2}\\.\\d{2}\\."><button type="button" class="btn light" style="padding:7px 10px" onclick="window.__caseReportPeriodFull(this)">Ganzes Jahr</button></div><details style="margin-top:5px"><summary style="cursor:pointer;color:#1f4e78;font-size:12px;font-weight:700">Zeitraum wählen</summary><div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;margin-top:6px;align-items:center"><input data-period-part="from" value="${escAttr(parts.from)}" placeholder="01.01." inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\."><input data-period-part="to" value="${escAttr(parts.to)}" placeholder="31.12." inputmode="numeric" pattern="\\d{2}\\.\\d{2}\\."><button type="button" class="btn light" style="padding:7px 10px" onclick="window.__caseReportPeriodApply(this)">Übernehmen</button></div></details></div>`;
  }
  return `<div class="review-field"><label>${esc(label)}</label><input data-casepath="${path}" value="${escAttr(v||'')}" placeholder="${escAttr(placeholder)}"></div>`;
}
/* ===== Passfoto der betreuten Person (2026-07-18) =====
   Gespeichert als komprimierte JPEG-DataURL in caseData.person.photo - dadurch automatisch in
   Online-Sync, lokalem Speicher, Datensicherung.json und allen Fall-Sicherungen enthalten.
   (In die Stammdaten-EXCEL wird es nicht eingebettet; die Sicherungs-ZIPs legen es als Datei ab.) */
window.__caseFotoGet=function(){try{return String(state.caseData?.person?.photo||'');}catch(_e){return '';}};
window.__caseFotoBytes=function(){
  const d=window.__caseFotoGet();const b64=(d.split(',')[1]||'');if(!b64)return null;
  try{const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;}catch(_e){return null;}
};
window.__caseFotoName=function(){
  if(!window.__caseFotoGet())return '';
  const p=state.caseData?.person||{};const heute=new Date();const z=v=>String(v).padStart(2,'0');
  const stamp=String(heute.getFullYear()).slice(2)+z(heute.getMonth()+1)+z(heute.getDate());
  return (stamp+' '+(p.lastName||'')+' '+(p.firstName||'')+' Passfoto').replace(/\s+/g,' ').trim()+'.jpg';
};
/* Anlagen-Zeile fuer die Export-Manager: links Dateiname im file-display-Feld (gleiche Groesse wie
   die anderen Felder), rechts der Button - Zeilenklasse je Manager-Generation als Parameter. */
/* ---------- D57: eigene Anlagen-Zeile für den Datei-Explorer ----------
   Links das gewohnte Anzeigefeld (was bereits übernommen wurde), rechts der Knopf. Die
   Zeilenklasse kommt vom Aufrufer, weil die Anlagen-Bereiche in mehreren Bauformen existieren. */
window.__dokExplorerZeile=function(cls){
  var q=function(v){return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  var namen=(window.__dokExplorerNamen||[]);
  var txt=namen.length?namen.join(', '):'Noch keine Datei aus dem Datei-Explorer gewählt';
  return '<div class="'+q(cls)+'"><div class="file-display" title="'+q(txt)+'">'+q(txt)+'</div>'
    +'<button type="button" class="btn light" title="Datei aus dem Datei-Explorer der Software übernehmen" onclick="window.__dokDateiNeben(this,\'Als Anlage zum Export übernehmen\')">Aus Datei-Explorer</button></div>';
};
/* ---------- D57: Betreuerausweis ----------
   Gab es bisher NICHT - „Betreuerausweis" kam nur als Text in Formular-Checklisten vor. Die Datei
   liegt im Browser des jeweiligen Nutzers (jeder Betreuer hat seinen eigenen Ausweis und braucht
   ihn beim Export ohne Serverrunde). Bilder werden verkleinert, PDF bleibt unverändert. */
/* D62: Der Betreuerausweis liegt wie das Passfoto in der Fallakte (person.betreuerausweis).
   Damit ist er Teil der Fall-JSON, des Server-Syncs und jeder Sicherung. Bilder werden verkleinert,
   PDF bleibt unveraendert. */
window.__betreuerausweisGet=function(){try{return String(state.caseData?.person?.betreuerausweis||'');}catch(_e){return '';}};
window.__betreuerausweisTyp=function(){
  var m=/^data:([^;,]+)[;,]/.exec(window.__betreuerausweisGet());
  return m?String(m[1]):'';
};
window.__betreuerausweisName=function(){
  if(!window.__betreuerausweisGet())return '';
  var typ=window.__betreuerausweisTyp();
  var endung=/pdf/i.test(typ)?'pdf':(/png/i.test(typ)?'png':(/webp/i.test(typ)?'webp':'jpg'));
  var p=(state.caseData&&state.caseData.person)||{};
  var h=new Date(),z=function(v){return String(v).padStart(2,'0');};
  var stamp=String(h.getFullYear()).slice(2)+z(h.getMonth()+1)+z(h.getDate());
  return (stamp+' '+(p.lastName||'')+' '+(p.firstName||'')+' Betreuerausweis').replace(/\s+/g,' ').trim()+'.'+endung;
};
window.__betreuerausweisSet=function(input){
  var f=input&&input.files&&input.files[0];
  try{if(input)input.value='';}catch(_e){}
  if(!f)return;
  return window.__betreuerausweisAusDatei(f);
};
/* D70: nimmt eine Datei direkt entgegen – genutzt vom Feld in den Stammdaten UND vom
   Fallbeginn, wo die markierte Bestellungsurkunde derselbe Ausweis ist. */
window.__betreuerausweisAusDatei=function(f){
  if(!f)return;
  var istBild=/^image\//i.test(f.type||''),istPdf=/pdf/i.test(f.type||'')||/\.pdf$/i.test(f.name||'');
  if(!istBild&&!istPdf){toast('Bitte ein Bild (JPG/PNG) oder eine PDF wählen.');return;}
  var sichern=function(dataUrl){
    try{
      ensureState();state.caseData.person=state.caseData.person||{};
      state.caseData.person.betreuerausweis=dataUrl;
      saveState();
      toast('Betreuerausweis gespeichert ('+Math.round(dataUrl.length*0.75/1024)+' KB).');
      try{renderCaseReview();}catch(_e){}
    }catch(e){console.error(e);toast('Der Betreuerausweis konnte nicht gespeichert werden.');}
  };
  var rd=new FileReader();
  rd.onload=function(){
    if(istPdf){sichern(String(rd.result||''));return;}
    var img=new Image();
    img.onload=function(){
      try{
        var w=img.width,h=img.height,sc=Math.min(1,1400/w,1400/h);
        var c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*sc));c.height=Math.max(1,Math.round(h*sc));
        var cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,c.width,c.height);cx.drawImage(img,0,0,c.width,c.height);
        sichern(c.toDataURL('image/jpeg',0.85));
      }catch(e){toast('Der Ausweis konnte nicht verarbeitet werden.');}
    };
    img.onerror=function(){toast('Die Bilddatei konnte nicht gelesen werden.');};
    img.src=String(rd.result||'');
  };
  rd.readAsDataURL(f);
};
window.__betreuerausweisClear=function(){
  if(!confirm('Betreuerausweis wirklich entfernen?'))return;
  try{
    ensureState();
    if(state.caseData&&state.caseData.person)delete state.caseData.person.betreuerausweis;
    saveState();toast('Betreuerausweis entfernt.');
    try{renderCaseReview();}catch(_e){}
  }catch(_e){}
};
window.__betreuerausweisBytes=function(){
  var d=window.__betreuerausweisGet();var b64=(d.split(',')[1]||'');if(!b64)return null;
  try{var bin=atob(b64),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;}catch(_e){return null;}
};
window.__attachBetreuerausweis=function(){
  if(!window.__betreuerausweisGet()){toast('Kein Betreuerausweis in den Stammdaten hinterlegt.');return;}
  try{
    var u=window.__betreuerausweisBytes();if(!u){toast('Der Betreuerausweis konnte nicht gelesen werden.');return;}
    var nm=window.__betreuerausweisName();
    var f=new File([u],nm,{type:window.__betreuerausweisTyp()||'application/octet-stream'});
    if(typeof window.addDocumentAttachments==='function'){window.addDocumentAttachments({files:[f],value:''});toast('Betreuerausweis als Anlage beigefügt.');}
  }catch(e){console.error(e);toast('Betreuerausweis-Anlage fehlgeschlagen.');}
};
window.__ausweisSourceRow=function(cls){
  var nm=window.__betreuerausweisName();
  var q=function(v){return String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  /* D59: Hinterlegt wird in den Stammdaten (neben dem Passfoto) - hier nur noch beifügen. */
  var rechts=nm
    ?'<button type="button" class="btn light" onclick="window.__attachBetreuerausweis()">Betreuerausweis beifügen</button>'
    :'<button type="button" class="btn light" disabled title="In den Stammdaten neben dem Passfoto hinterlegen">Betreuerausweis beifügen</button>';
  return '<div class="'+q(cls)+'"><div class="file-display" title="'+q(nm)+'">'+(nm?q(nm):'Kein Betreuerausweis hinterlegt')+'</div>'+rechts+'</div>';
};
window.__caseFotoSourceRow=function(cls){
  const nm=window.__caseFotoName();
  const q=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  return '<div class="'+q(cls)+'"><div class="file-display" title="'+q(nm)+'">'+(nm?q(nm):'Kein Passfoto in den Stammdaten hinterlegt')+'</div><button type="button" class="btn light" onclick="window.__attachCaseFoto()">Passfoto beif\u00fcgen</button></div>';
};
window.__caseFotoSet=function(input){
  const f=input&&input.files&&input.files[0];
  try{if(input)input.value='';}catch(_e){}
  if(!f)return;
  if(!/^image\//i.test(f.type||'')){toast('Bitte eine Bilddatei wählen (JPG/PNG).');return;}
  const rd=new FileReader();
  rd.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      try{
        // Verkleinern auf max. 600x800 (Passfoto-Format), immer als JPEG speichern.
        const maxW=600,maxH=800;
        let w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
        const sc=Math.min(1,maxW/w,maxH/h);
        w=Math.max(1,Math.round(w*sc));h=Math.max(1,Math.round(h*sc));
        const cv=document.createElement('canvas');cv.width=w;cv.height=h;
        const cx=cv.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(img,0,0,w,h);
        const url=cv.toDataURL('image/jpeg',0.85);
        ensureState();state.caseData.person=state.caseData.person||{};
        state.caseData.person.photo=url;
        saveState();
        toast('Passfoto gespeichert ('+Math.round(url.length*0.75/1024)+' KB).');
        try{renderCaseReview();}catch(_e){}
        try{updateCaseHeader();}catch(_e){}
      }catch(e){console.error(e);toast('Passfoto konnte nicht verarbeitet werden.');}
    };
    img.onerror=()=>toast('Bild konnte nicht gelesen werden.');
    img.src=String(rd.result||'');
  };
  rd.readAsDataURL(f);
};
window.__caseFotoClear=function(){
  if(!confirm('Passfoto wirklich entfernen?'))return;
  try{ensureState();if(state.caseData&&state.caseData.person)delete state.caseData.person.photo;saveState();toast('Passfoto entfernt.');renderCaseReview();try{updateCaseHeader();}catch(_e2){}}catch(_e){}
};
// Passfoto als Export-Anlage (Quelle im Anlagen-Manager des Exportmenüs).
window.__attachCaseFoto=function(){
  const d=window.__caseFotoGet();
  if(!d){toast('Kein Passfoto in den Stammdaten hinterlegt (Stammdaten → Passfoto).');return;}
  try{
    const u=window.__caseFotoBytes();if(!u){toast('Passfoto konnte nicht gelesen werden.');return;}
    const nm=window.__caseFotoName();
    const f=new File([u],nm,{type:'image/jpeg'});
    if(typeof window.addDocumentAttachments==='function'){window.addDocumentAttachments({files:[f],value:''});toast('Passfoto als Anlage beigefügt.');}
  }catch(e){console.error(e);toast('Passfoto-Anlage fehlgeschlagen.');}
};
// Großansicht per Klick (Kachel im Person-Cluster + Mini in der Fall-Kopfzeile).
window.__caseFotoZoom=function(){
  const d=window.__caseFotoGet();if(!d)return;
  const ov=document.createElement('div');
  ov.style.cssText='position:fixed;inset:0;z-index:2147483400;background:rgba(10,18,28,.82);display:flex;align-items:center;justify-content:center;padding:30px;cursor:zoom-out';
  const img=document.createElement('img');
  img.src=d;img.alt='Passfoto';
  img.style.cssText='max-width:92vw;max-height:92vh;border-radius:10px;box-shadow:0 18px 60px rgba(0,0,0,.55);background:#fff';
  ov.appendChild(img);
  ov.addEventListener('click',()=>{try{document.body.removeChild(ov);}catch(_e){}});
  document.body.appendChild(ov);
};
// Foto oben rechts im Person-Cluster: belegt Spalte 3 über drei Zeilen, die Felder ordnen sich
// daneben zweispaltig an (CSS-Grid-Auto-Placement) und laufen darunter wieder dreispaltig weiter.
function fotoTopV156(){
  const d=window.__caseFotoGet();
  return `<div style="grid-column:3;grid-row:1/span 3;display:flex;align-items:flex-start;justify-content:center">
    <div ${d?`onclick="window.__caseFotoZoom()" title="Zum Vergrößern klicken"`:''} style="width:116px;height:154px;border:1px solid #c9d6e2;border-radius:8px;background:#f4f8fb;display:flex;align-items:center;justify-content:center;overflow:hidden;${d?'cursor:zoom-in;':''}margin-top:4px">${d?`<img src="${d}" alt="Passfoto" style="width:100%;height:100%;object-fit:cover">`:'<span style="font-size:11px;color:#8794a1;text-align:center;padding:6px">Kein Passfoto<br>hinterlegt</span>'}</div>
  </div>`;
}
/* D59: Betreuerausweis in derselben Zeile wie das Passfoto (Nutzerwunsch). Er gehoert aber zum
   BETREUER, nicht zum Fall - einmal hinterlegt, gilt er in allen Faellen. Genau das sagt der
   Hinweistext, damit niemand ihn fuer eine Fall-Eigenschaft haelt. */
/* D66: Haengt die Ausweis-Steuerung in den Kasten „Betreuungsverfahren". Der Block wird ueber
   seine Ueberschrift gefunden – dasselbe Muster wie bei den Gerichtsadress-Knoepfen. */
var __ausweisMo=null;
window.__ausweisBlockEinhaengen=function(){
  try{
    var bloecke=[].slice.call(document.querySelectorAll('#caseReview .review-block'));
    var block=null;
    for(var i=0;i<bloecke.length;i++){
      var h=bloecke[i].querySelector('h4');
      if(h&&String(h.textContent||'').trim()==='Betreuungsverfahren'){block=bloecke[i];break;}
    }
    if(!block)return;
    /* D71: Kennung statt innerHTML-Vergleich – innerHTML wird vom Browser normalisiert und
       stimmt nie mit dem erzeugten String ueberein (das war die Endlosschleife). */
    var nm=(typeof window.__betreuerausweisName==='function')?String(window.__betreuerausweisName()||''):'';
    var kennung='a:'+nm;
    var vorhanden=block.querySelector('.ausweis-zeile');
    if(vorhanden&&vorhanden.getAttribute('data-stand')===kennung)return;
    var html=(typeof betreuerausweisTeilV156==='function')?betreuerausweisTeilV156():'';
    /* D71: waehrend des eigenen Eingriffs nicht beobachten */
    try{if(__ausweisMo)__ausweisMo.disconnect();}catch(_e){}
    try{
      if(!vorhanden){
        vorhanden=document.createElement('div');
        vorhanden.className='ausweis-zeile';
        vorhanden.style.cssText='display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)';
        block.appendChild(vorhanden);
      }
      vorhanden.setAttribute('data-stand',kennung);
      vorhanden.innerHTML=html;
    }finally{
      try{
        var wurzel=document.getElementById('caseReview');
        if(__ausweisMo&&wurzel)__ausweisMo.observe(wurzel,{childList:true,subtree:true});
      }catch(_e){}
    }
  }catch(_e){}
};
window.__ausweisBeobachter=function(){
  try{
    if(window.__ausweisBeobachterLaeuft)return;
    var wurzel=document.getElementById('caseReview');
    if(!wurzel){setTimeout(window.__ausweisBeobachter,600);return;}
    window.__ausweisBeobachterLaeuft=true;
    if(typeof MutationObserver==='function'){
      __ausweisMo=new MutationObserver(function(){window.__ausweisBlockEinhaengen();});
      __ausweisMo.observe(wurzel,{childList:true,subtree:true});
    }
    window.__ausweisBlockEinhaengen();
  }catch(_e){}
};
try{
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){window.__ausweisBeobachter();});
  else window.__ausweisBeobachter();
}catch(_e){}
/* Verguetungsangaben aus dem Antrag uebernehmen (25.08.2026).
   Die drei Fallfelder sind neu - jeder Bestandsfall hat sie leer, obwohl die Angaben seit Jahren
   im Verguetungsantrag stehen. Diese Zeile erscheint deshalb NUR dann, wenn (a) die Fallfelder
   leer sind und (b) der Antrag etwas hergibt. Sie ist ein ANGEBOT, keine Automatik: das stille
   Zurueckschreiben von Formularwerten in die Stammdaten waere eine Datenaenderung, die niemand
   angestossen hat. Ohne Uebernahme wertet das Controlling denselben Antrag ohnehin aus - die
   Uebernahme macht die Angabe nur dauerhaft und im Fall sichtbar. */
function verguetungsUebernahmeV261(){
  if(typeof window.__caseVerguetungsprofil!=='function')return '';
  let p=null;
  try{p=window.__caseVerguetungsprofil(state.caseData,state.reports)}catch(_e){return ''}
  if(!p||p.quelle!=='antrag')return '';
  const STUFE={'1':'Stufe 1','2':'Stufe 2'},VERM={M:'mittellos',NM:'nicht mittellos'},WOHN={S:'stationär',A:'andere Wohnform'};
  const teile=[STUFE[p.remStage],VERM[p.assetStatus],WOHN[p.housingCategory]].filter(Boolean);
  if(!teile.length)return '';
  const e=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  return `<span style="font-weight:700;font-size:12.5px;color:#1f4e78">Vergütungsangaben</span>
    <span style="font-size:11.5px;color:#33506b">Im Vergütungsantrag steht: <strong>${e(teile.join(' · '))}</strong></span>
    <button type="button" class="btn light" style="padding:5px 12px;font-size:12px" onclick="window.__caseVerguetungUebernehmen()">In die Stammdaten übernehmen</button>
    <span style="font-size:10.5px;color:#647582">Danach zählt der Fall im Controlling mit diesen Angaben – und der nächste Vergütungsantrag wird damit vorbelegt.</span>`;
}
window.__caseVerguetungUebernehmen=function(){
  let p=null;
  try{p=window.__caseVerguetungsprofil(state.caseData,state.reports)}catch(_e){p=null}
  if(!p||p.quelle!=='antrag'){toast('Im Vergütungsantrag stehen keine übernehmbaren Angaben.');return}
  /* Nur setzen, was der Antrag wirklich hergibt - eine leere Angabe zu "uebernehmen" hiesse,
     eine Luecke als gepflegten Wert auszugeben. */
  if(p.remStage)setPath(state.caseData,'care.remStage',p.remStage);
  if(p.assetStatus)setPath(state.caseData,'care.assetStatus',p.assetStatus);
  if(p.housingCategory)setPath(state.caseData,'care.housingCategory',p.housingCategory);
  deriveCaseData();saveState();renderCaseReview();updateCaseHeader();
  toast('Vergütungsangaben in die Stammdaten übernommen.');
};
function betreuerausweisTeilV156(){
  const nm=(typeof window.__betreuerausweisName==='function')?window.__betreuerausweisName():'';
  const e=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  /* D66: eigene Zeile im Verfahrenskasten. */
  return `<span style="font-weight:700;font-size:12.5px;color:#1f4e78">Betreuerausweis</span>
    <label class="btn light" style="display:inline-flex;align-items:center;padding:5px 12px;font-size:12px">${nm?'Ersetzen':'Ausweis hochladen'}<input type="file" accept="image/*,.pdf" hidden onchange="window.__betreuerausweisSet(this)"></label>
    ${nm?`<button type="button" style="padding:5px 12px;font-size:12px;background:transparent;border:1px solid #ddb0b0;color:#a03030;border-radius:8px;cursor:pointer" onclick="window.__betreuerausweisClear()">Entfernen</button>`:''}
    ${nm?`<span style="font-size:11px;color:#33506b;font-weight:600">${e(nm)}</span>`:''}
    <span class="mobile-desktop-context-note-v173" style="font-size:10.5px;color:#647582">Bild oder PDF; wird wie das Passfoto in der Fallakte gespeichert und erscheint im Datei-Explorer unter „02 - Kerndokumente".</span>`;
}
function fotoRowV156(){
  const d=window.__caseFotoGet();
  return `<div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">
    <span style="font-weight:700;font-size:12.5px;color:#1f4e78">Passfoto</span>
    <label class="btn light" style="display:inline-flex;align-items:center;padding:5px 12px;font-size:12px">${d?'Ersetzen':'Foto hochladen'}<input type="file" accept="image/*" hidden onchange="window.__caseFotoSet(this)"></label>
    ${d?'<button type="button" style="padding:5px 12px;font-size:12px;background:transparent;border:1px solid #ddb0b0;color:#a03030;border-radius:8px;cursor:pointer" onclick="window.__caseFotoClear()">Entfernen</button>':''}
    <span class="mobile-desktop-context-note-v173" style="font-size:10.5px;color:#647582">Wird verkleinert gespeichert, wandert in alle Fall-Sicherungen; im Exportmenü als Anlage beifügbar.</span>
  </div>`;
}
function renderCaseReview(){const d=state.caseData;deriveCaseData();syncTaskAreas();const groups=[
 {title:'Person und Geburt',fields:[['person.firstName','Vorname'],['person.lastName','Nachname'],['person.birthName','Geburtsname'],['person.salutation','Anrede'],['person.title','Titel'],['person.gender','Geschlecht'],['person.birthDate','Geburtsdatum'],['person.birthPlace','Geburtsort'],['person.birthCountry','Geburtsland'],['person.nationality','Nationalität'],['person.nationality2','Weitere Nationalität'],['person.maritalStatus','Familienstand'],['person.maritalSince','Familienstand seit'],['person.religion','Religionszugehörigkeit']]},
 {title:'Anschrift und Kontakt',fields:[['person.street','Straße'],['person.house','Hausnummer'],['person.houseLetter','Hausbuchstabe'],['person.postal','PLZ'],['person.city','Ort'],['person.postbox','Postfach'],['person.country','Land'],['person.institution','Einrichtung / Institution'],['person.phone','Telefon'],['person.mobile','Mobil'],['person.email','E-Mail'],['person.fax','Fax']]},
 {title:'Betreuungsverfahren',fields:[['care.authorityName','Betreuungsbehörde'],['care.authorityFileNumber','Aktenzeichen Behörde'],['care.courtName','Betreuungsgericht'],['care.courtStreet','Straße Gericht'],['care.courtPostbox','Postfach Gericht'],['care.courtPostal','PLZ Gericht'],['care.courtCity','Ort Gericht'],['care.fileNumber','Aktenzeichen Gericht'],['care.preliminaryOrderDate','Einstweilige Anordnung'],['care.officeHandoverDate','Übergabe Geschäftsstelle'],['care.orderDate','Beschlussdatum'],['care.startDate','Betreuungsbeginn'],['care.takeoverDate','Übernahme der Betreuung'],['care.reportPeriod','Regelmäßiger Berichtszeitraum'],['care.reviewDate','Gerichtl. Überprüfung bis'],['care.endDate','Betreuungsende'],['care.homePlacement','Heimunterbringung / betreutes Wohnen'],['care.remStage','Vergütungsstufe'],['care.assetStatus','Vermögensstatus'],['care.housingCategory','Wohnform (Vergütung)'],['care.nextAccountingDue','Nächste Abrechnung fällig am']]},
 {title:'Gesundheit und Wohnen',fields:[['health.careLevel','Pflegegrad'],['health.disabilityDegree','GdB'],['health.marksText','Merkzeichen'],['health.copayExemption','Zuzahlungsbefreiung'],['health.valueMark','Wertmarke'],['health.insurer','Krankenversicherung'],['health.insuranceNumber','Versicherungsnummer'],['accommodation.type','Unterkunftsart'],['accommodation.basicRent','Miete / Unterbringungskosten'],['accommodation.serviceCosts','Nebenkosten'],['accommodation.electricityCosts','Stromkosten'],['accommodation.gasCosts','Gas-/Heizkosten'],['accommodation.heatingType','Heizung'],['accommodation.hotWater','Warmwasser']]},
 {title:'Kennungen, Bank und Vorsorge',fields:[['person.idCardNumber','Personalausweis'],['person.residencePermitNumber','Aufenthaltstitel'],['person.taxId','Steuer-ID'],['person.pensionInsuranceNumber','Rentenversicherungsnummer'],['person.contributionNumber','Beitragsnummer'],['person.socialOfficeNumber','Sozialverwaltungsstelle'],['banks.0.institution','Erste Bank'],['banks.0.iban','Erste IBAN'],['banks.0.bic','Erster BIC'],['budget.type','Verfügungsbudget'],['budget.amount','Betrag'],['budget.method','Bereitstellung'],['provisions.patientenverfuegung.status','Patientenverfügung'],['provisions.vorsorgevollmacht.status','Vorsorgevollmacht'],['provisions.betreuungsverfuegung.status','Betreuungsverfügung'],['provisions.testament.status','Testament'],['provisions.vorsorgeregister.status','Zentrales Vorsorgeregister'],['provisions.bestattungsinstitut.status','Bestattungsinstitut']]}
 ];document.getElementById('caseReview').innerHTML=groups.map(g=>`<div class="review-block"><h4>${esc(g.title)}</h4>${g.fields.map(([p,l])=>caseReviewFieldHTML(p,l)).join('')}${g.title==='Betreuungsverfahren'&&d.care.courtAddressSource?`<div class="court-source">Adressquelle: ${esc(d.care.courtAddressSource)}</div>`:''}${g.title==='Betreuungsverfahren'?`<div class="ausweis-zeile" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid #e5ecf3">${typeof betreuerausweisTeilV156==='function'?betreuerausweisTeilV156():''}</div>`:''}${g.title==='Betreuungsverfahren'&&typeof verguetungsUebernahmeV261==='function'?(v=>v?`<div class="verguetung-zeile" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid #e5ecf3">${v}</div>`:'')(verguetungsUebernahmeV261()):''}</div>`).join('')+renderTaskAreasReview();document.querySelectorAll('[data-casepath]').forEach(el=>el.addEventListener('input',()=>{setPath(state.caseData,el.dataset.casepath,el.value);if(el.dataset.casepath.startsWith('care.court'))refreshCourtCompleteness();deriveCaseData();seedAllReports();saveState();updateCaseHeader()}));const warnings=[];if(!fullName())warnings.push('Name der betreuten Person fehlt.');if(!d.care.fileNumber)warnings.push('Aktenzeichen fehlt.');if(!d.care.courtName)warnings.push('Betreuungsgericht fehlt.');if(d.care.courtName&&!d.care.courtAddressComplete)warnings.push('Die vollständige Postanschrift des Betreuungsgerichts konnte nicht vollständig ermittelt werden. Bitte Straße/Postfach prüfen oder ergänzen.');if(!state.files.address)warnings.push('Kein separates Adressverzeichnis geladen.');if(!(window.bueroLocal&&window.bueroLocal.officeProfile&&window.bueroLocal.officeProfile.companyName))warnings.push('Keine Bürostammdaten geladen.');if(!(window.__startWizardDone&&window.__startWizardDone.backup))warnings.push('Keine Datensicherung geladen.');document.getElementById('reviewWarnings').innerHTML=warnings.length?`<div class="status-line warn"><strong>Prüfhinweise:</strong><br>${warnings.map(esc).join('<br>')}</div>`:`<div class="status-line ok">Die zentralen Stammdaten sind vorhanden. Bitte dennoch kurz kontrollieren.</div>`;updateCaseHeader();}
function updateCaseHeader(){const birth=String(state.caseData.person.birthDate||'').trim();const nameBase=fullName()||'Unbenannter Fall';const name=birth?`${nameBase} (*${birth})`:nameBase;// Az. und "seit" teilen sich eine Zeile (Nutzerwunsch: Seitenleisten-Kopf kompakter).
  const azSeit=[state.caseData.care.fileNumber?`Az. ${state.caseData.care.fileNumber}`:'',state.caseData.care.startDate?`seit ${state.caseData.care.startDate}`:''].filter(Boolean).map(esc).join(' · ');
  const meta=[state.caseData.care.courtName?esc(state.caseData.care.courtName):'',azSeit].filter(Boolean).join('<br>');const mini=document.getElementById('miniName');if(mini)mini.textContent=name;const mm=document.getElementById('miniMeta');if(mm)mm.innerHTML=meta;const sm=document.getElementById('startMiniName');if(sm)sm.textContent=name;const smm=document.getElementById('startMiniMeta');if(smm)smm.innerHTML=meta;
  // Passfoto-Mini (Variante A, 2026-07-18): Foto aus person.photo, sonst Initialen; ohne Fall versteckt.
  try{
    const foto=String(state.caseData.person.photo||'');
    const hasFoto=/^data:image\//.test(foto);
    const ini=((String(state.caseData.person.firstName||'').trim().charAt(0))+(String(state.caseData.person.lastName||'').trim().charAt(0))).toUpperCase();
    const setF=el=>{
      if(!el)return;
      if(hasFoto){el.hidden=false;el.innerHTML='<img alt="Passfoto">';el.querySelector('img').src=foto;el.style.cursor='zoom-in';el.title='Zum Vergrößern klicken';el.onclick=window.__caseFotoZoom||null;}
      else if(ini){el.hidden=false;el.textContent=ini;el.style.cursor='default';el.title='';el.onclick=null;}
      else{el.hidden=true;el.innerHTML='';}
    };
    setF(document.getElementById('miniFoto'));
    setF(document.getElementById('startMiniFoto'));
  }catch(_e){}
  buildStartNav()}

function seedAllReports(){ensureState();if(window.__srSyncMirrors)window.__srSyncMirrors();else if(window.__srSyncToAssets)window.__srSyncToAssets();REPORTS.forEach(r=>seedReport(r.id));saveState()}
function sourcePathValue(path){return valueAt(path)}
const MASTER_FIELD_PATHS={
 initial:{current_residence:'person.institution',social_contacts:'derived.socialContacts',employer_occupation:'derived.employment'},
 annual_assets:{care_providers:'derived.careProviders',legal_activities:'derived.approvalsSummary'},annual_noassets:{care_providers:'derived.careProviders'},
 accounting:{monthly_allowance:'budget.amount',personal_circumstances:'derived.personalCircumstances'},
 self_management:{sm_bank:'banks.0.institution',sm_iban:'banks.0.iban',sm_bic:'banks.0.bic'},
 discharge:{dis_period_from:'care.startDate',dis_period_to:'care.endDate'},
 rent_certificate:{rent_basic:'accommodation.basicRent'},
 rent_certificate_jc:{jc_basic:'accommodation.basicRent',jc_utilities:'accommodation.serviceCosts',jc_heating_cost:'accommodation.heatingCosts',jc_total:'accommodation.totalHousingCost'},
 citizen_benefit_initial:{ha_birth_name:'person.birthName',ha_birth_country:'person.birthCountry',ha_gender:'person.gender',ha_postbox:'person.postbox',ha_social_security_status:'person.pensionInsuranceNumber',ha_tax_id:'person.taxId',ha_marital_status:'person.maritalStatus',ha_marital_since:'person.maritalSince',ha_iban:'banks.0.iban'},
 citizen_benefit_continuation:{wba_basic_rent:'accommodation.basicRent',wba_service_costs:'accommodation.serviceCosts',wba_heating_costs:'accommodation.heatingCosts',wba_other_housing_costs:'accommodation.electricityCosts'},
 power_of_attorney:{poa_grantor_contact:'derived.personContact'},
 child_benefit_application:{kg_birth_name:'person.birthName',kg_gender:'person.gender',kg_marital_status:'person.maritalStatus',kg_marital_since:'person.maritalSince'},
 child_benefit_diversion:{kga_father:'derived.father',kga_mother:'derived.mother'},
 pension_application:{drv_insurance_number:'person.pensionInsuranceNumber',drv_title:'person.title',drv_birth_name:'person.birthName',drv_birth_country:'person.birthCountry',drv_country:'person.country',drv_phone:'person.phone',drv_fax:'person.fax',drv_tax_id:'person.taxId',drv_iban:'banks.0.iban',drv_bank_name:'banks.0.institution',drv_health_insurer:'health.insurer',drv_pdf_vers_titel_1:'person.title',drv_pdf_vers_gn_1:'person.birthName',drv_pdf_aw_geschlecht:'person.gender',drv_pdf_vers_gl_1:'person.birthCountry',drv_pdf_vers_land_1:'person.country',drv_pdf_tel_1:'person.phone',drv_pdf_fax_1:'person.fax',drv_pdf_iban_1:'banks.0.iban',drv_pdf_bank_name_1:'banks.0.institution',drv_pdf_vers_kkmeld_1:'health.insurer'}
};
function masterBenefit(pattern){return (state.caseData.benefits||[]).find(item=>pattern.test(norm([item.type,item.basis,item.benefit,item.provider].join(' '))))}
function masterAddress(value){if(!value)return'';return value.address||[[value.street,[value.house,value.houseLetter].filter(Boolean).join('')].filter(Boolean).join(' '),[value.postal,value.city].filter(Boolean).join(' '),value.foreignAddress].filter(Boolean).join(', ')}
function masterPersonLine(value){if(!value)return'';return [[value.title,value.firstName,value.lastName].filter(Boolean).join(' '),value.birthDate?`geb. ${value.birthDate}`:'',masterAddress(value)].filter(Boolean).join(', ')}
function masterResidenceType(){const value=norm([state.caseData.accommodation?.type,state.caseData.person?.institution].filter(Boolean).join(' '));if(!value)return[];if(/krankenhaus|klinik/.test(value))return['Krankenhaus'];if(/reha|therapie/.test(value))return['Reha- oder Therapieeinrichtung'];if(/geschlossen/.test(value))return['geschlossene Abteilung'];if(/heim|stationar|einrichtung|wohnheim/.test(value))return['Heim/Einrichtung'];if(/wohnung|haus|ambulant|eigene/.test(value))return['eigene Häuslichkeit'];return['sonstige Unterkunft']}
function masterHousingDetails(){const a=state.caseData.accommodation||{},parts=[];if(a.serviceCosts)parts.push(`Nebenkosten ${a.serviceCosts} EUR`);if(a.electricityCosts)parts.push(`Strom ${a.electricityCosts} EUR`);if(a.gasCosts)parts.push(`Gas/Heizung ${a.gasCosts} EUR`);if(a.heatingType)parts.push(`Heizung: ${a.heatingType}`);if(a.hotWater)parts.push(`Warmwasser: ${a.hotWater}`);return parts.join('; ')}
function masterAutoValue(reportId,field){const d=state.caseData,id=field.id,path=field.sourcePath||MASTER_FIELD_PATHS[reportId]?.[id];if(path){const value=sourcePathValue(path);if(!isEmpty(value)){if(id==='current_residence'&&d.person?.institution)return[d.person.institution,d.person.address].filter(Boolean).join(', ');return value}}
 const household=d.derived?.household||[],singleChild=d.derived?.singleChild,parents=d.derived?.parents||[],bank=d.banks?.[0]||{},budget=d.budget||{},accommodation=d.accommodation||{},benefits=d.benefits||[],income=d.livelihood?.income||[];
 switch(id){
  case'residence_type':return masterResidenceType();case'home_placement':return accommodation.type?/heim|stationar|einrichtung|wohnheim/i.test(accommodation.type)?'ja':'nein':'';case'care_providers':return d.derived?.careProviders||'';case'employment_status':return d.derived?.employment||'';case'self_managed_assets':return budget.type||budget.amount||budget.method?[budget.type,budget.amount?`${budget.amount} EUR`:'' ,budget.method].filter(Boolean).join(' – '):'';
  case'rent_extra':return sum([accommodation.serviceCosts,accommodation.electricityCosts,accommodation.heatingCosts])||'';case'rent_cost_details':case'jc_other_costs':return masterHousingDetails();case'rent_heating':case'jc_heating':return[accommodation.heatingType,accommodation.hotWater&&`Warmwasser: ${accommodation.hotWater}`].filter(Boolean).join('; ');
  case'jc_household':return household.map(value=>masterPersonLine(value)).join('\n');case'jc_people':return household.length?household.length+1:'';case'jc_children':{const children=household.filter(value=>/sohn|tochter|\bkind\b/.test(norm([value.role,value.detail].join(' '))));return children.length?'ja':''}case'wba_household_members':return household.map(value=>({firstName:value.firstName||'',lastName:value.lastName||'',birthDate:value.birthDate||'',relationship:value.detail||value.role||''}));case'wba_lives_alone':case'ha_lives_alone':return household.length?'nein':'';case'ha_household_members':return household.map(masterPersonLine).join('\n');
  case'wba_housing_needs':case'ha_housing_needs':return accommodation.type||accommodation.totalHousingCost?'ja':'';case'wba_housing_type':return accommodation.type?/eigentum|eigenheim/.test(norm(accommodation.type))?'Eigentum':'Miete / sonstiges Wohnverhältnis':'';
  case'wba_bg_number':{const item=masterBenefit(/burgergeld|sgb ii/);return item?.fileNumber?.replace(/^\s*BG[- ]?Nummer\s*:\s*/i,'')||''}case'wba_period_end':{const item=masterBenefit(/burgergeld|sgb ii/),match=String(item?.to||'').match(/^(\d{2})\.(\d{2})\.(\d{4})$/);return match?`${match[2]}.${match[3]}`:(item?.to||'')}case'wba_social_income':return income.length?'ja':'';case'wba_social_income_details':return income.slice(0,4).map(value=>({person:fullName(),incomeType:value.description||value.category||'',provider:value.provider||'',amount:value.monthly||''}));case'wba_employment_income':return d.derived?.employment?'ja':'';case'wba_employment_details':return income.filter(value=>/erwerb|lohn|gehalt|arbeit/.test(norm([value.category,value.description].join(' ')))).slice(0,4).map(value=>({person:fullName(),employer:value.provider||'',amount:value.monthly||''}));
  case'ha_no_fixed_home':return d.person?.address?'nein':'';case'ha_living_with':return d.person?.institution?[d.person.institution,d.person.address].filter(Boolean).join(', '):'';case'ha_institution':return accommodation.type||d.person?.institution?d.derived?.isInstitutional?'ja':'nein':'';case'ha_institution_type':return d.derived?.isInstitutional?[accommodation.type,d.person?.institution].filter(Boolean).join(' – '):'';case'ha_disability':return d.health?.disabilityDegree||d.health?.marksText?'ja':'';case'ha_health_insurer':return d.health?.insurer||'';case'ha_statutory_insurance':return d.derived?.isStatutoryInsured===true?'ja':d.derived?.isStatutoryInsured===false?'nein':'';case'ha_previous_benefits':return benefits.length?'ja':'';case'ha_previous_benefit_details':case'ha_livelihood':return d.derived?.benefitSummary||'';case'ha_other_benefits':return benefits.filter(value=>!/burgergeld|sgb ii/.test(norm([value.basis,value.benefit].join(' ')))).map(value=>[value.benefit,value.provider,value.fileNumber].filter(Boolean).join(' – ')).join('\n');case'ha_asylum_benefits':{const item=masterBenefit(/asyl/);return item?'ja':''}case'ha_asylum_until':return masterBenefit(/asyl/)?.to||'';
  case'sm_period_from':case'sm_period_to':{const report=state.reports?.[reportId];return id.endsWith('from')?report?.meta?.periodFrom||'':report?.meta?.periodTo||''}case'sm_scope':return budget.type||budget.method?[/freiverfugung|teil/.test(norm(budget.type))?'Konto teilweise selbst verwaltet':'',/bar|taschengeld|woch|monat/.test(norm([budget.type,budget.method].join(' ')))?'sämtliche Barabhebungen selbst veranlasst und verwendet':''].filter(Boolean):[];case'sm_assets_care_needed':return(d.care?.taskAreas||[]).some(value=>/vermogenssorge/.test(norm(value)))?'ja':'';
  case'poa_grantor_contact':return[d.person?.phone,d.person?.mobile,d.person?.fax,d.person?.email].filter(Boolean).join(', ');
  case'kg_account_holder_type':return bank.iban?'antragstellende Person':'';case'kg_bank':return bank.institution||'';
  case'kgan_child_first_name':return singleChild?.firstName||'';case'kgan_child_last_name':return singleChild?.lastName||'';case'kgan_child_title':return singleChild?.title||'';case'kgan_child_birth_name':return singleChild?.birthName||'';case'kgan_child_birth_date':return singleChild?.birthDate||'';case'kgan_child_birth_place':return singleChild?.birthPlace||'';case'kgan_child_gender':return singleChild?.gender||'';case'kgan_child_nationality':return singleChild?.nationality||'';case'kgan_child_other_address':return singleChild?.address&&norm(singleChild.address)!==norm(d.person?.address)?singleChild.address:'';
  case'kga_father':return masterPersonLine(parents.find(value=>/vater/.test(norm([value.role,value.detail].join(' ')))));case'kga_mother':return masterPersonLine(parents.find(value=>/mutter/.test(norm([value.role,value.detail].join(' ')))));
  case'drv_pdf_aw_stand_1':case'drv_marital_status':return /verheiratet|lebenspartnerschaft/.test(norm(d.person?.maritalStatus))&&!/geschieden|aufgehoben|getrennt|verwitwet/.test(norm(d.person?.maritalStatus))?'verheiratet / in Lebenspartnerschaft':d.person?.maritalStatus?'nicht verheiratet / nicht in Lebenspartnerschaft':'';case'drv_pdf_aw_kto_d_1':case'drv_payment_country':return bank.iban?/^DE/i.test(bank.iban.replace(/\s/g,''))?'Konto in Deutschland':'Konto außerhalb Deutschlands':'';case'drv_pdf_aw_schwerbehinderung_1':return d.health?.disabilityDegree?'ja':'';case'drv_pdf_aw_schwerbehinderung_2':return d.health?.disabilityDegree?'Schwerbehinderung festgestellt':'';case'drv_disability_status':return d.health?.disabilityDegree?'festgestellt':'';case'drv_other_benefits_details':return d.derived?.benefitSummary||'';case'drv_care_insurance':return[d.health?.insurer,d.health?.insuranceNumber].filter(Boolean).join(' – ');
  default:return'';
 }
}
function seedReport(reportId){const schema=SCHEMAS[reportId];if(!schema)return;const report=state.reports[reportId],d=state.caseData;if(!report.meta.periodFrom&&d.care.reportPeriod){const y=new Date().getFullYear(),m=d.care.reportPeriod.match(/(\d{2}\.\d{2})\.?\s*-\s*(\d{2}\.\d{2})/);if(m){report.meta.periodFrom=`${m[1]}.${y-1}`;report.meta.periodTo=`${m[2]}.${y}`}}
 for(const section of schema.sections)for(const field of section.fields){if(isEmpty(report.fields[field.id]?.value)&&!report.fields[field.id]?.cleared){const val=masterAutoValue(reportId,field);if(!isEmpty(val))setReportValue(reportId,field.id,clone(val),'master',true,false,true)}}
 if(reportId==='annual_assets'){seedIfEmpty(reportId,'assets_detail',[...(d.assets.end||[]).map(x=>({...x,type:'Vermögen'})),...(d.assets.debtsEnd||[]).map(x=>({...x,type:'Schuld'}))],'master');seedIfEmpty(reportId,'income_detail',(d.livelihood.income||[]).map(x=>({type:x.description,provider:x.provider,amount:x.monthly})),'master')}
 if(reportId==='accounting'){const cats=['Grundstücke','Bewegliches Vermögen','Wertpapiere','Sparguthaben','Girokonten','Beteiligungen','Bargeld','Forderungen','Sonstiges','Schulden'],rows=cats.map(c=>({category:c,begin:0,end:0}));mergeAssets(rows,d.assets.begin,'begin');mergeAssets(rows,d.assets.end,'end');mergeAssets(rows,d.assets.debtsBegin,'begin',true);mergeAssets(rows,d.assets.debtsEnd,'end',true);seedIfEmpty(reportId,'asset_comparison',rows,'master');seedIfEmpty(reportId,'monthly_income',(d.livelihood.income||[]).map(x=>({type:x.description,provider:x.provider,amount:x.monthly})),'master');seedIfEmpty(reportId,'monthly_allowance',d.budget?.amount||'','master');seedIfEmpty(reportId,'personal_circumstances',d.derived?.personalCircumstances||'','master')}
 if(reportId==='remuneration'){
  /* Nutzerbefund 25.08.2026: Der Vermoegensstatus wurde NIE vorbelegt - geraten wurde bisher nur
     die Wohnform, und zwar aus der Unterkunftsart. Die Stammdatenfelder tragen dieselben Codes
     wie der Antrag und gehen deshalb vor; die accommodation-Heuristik bleibt nur Rueckfall.
     seedIfEmpty schreibt ausschliesslich in leere, nicht bewusst geleerte Felder - es wird also
     nie ueberschrieben, was schon dasteht. */
  const careStatus=String(d.care.assetStatus||'').trim().toUpperCase(),careHousing=String(d.care.housingCategory||'').trim().toUpperCase(),careStage=String(d.care.remStage||'').trim();
  const status=(careStatus==='M'||careStatus==='NM')?careStatus:'';
  const housing=(careHousing==='S'||careHousing==='A')?careHousing:(d.care._remunerationPrefill?.housingCategory?.mode==='manual'?'':window.__remunerationPrefillRules?.housing(d).value||'');
  const rows=Array.from({length:8},(_,index)=>index?{from:'',to:'',status:'',housing:'',duration:'AUTO'}:{from:report.meta.periodFrom||d.care.startDate||'',to:report.meta.periodTo||'',status,housing,duration:'AUTO'});
  seedIfEmpty(reportId,'rem_sections',rows,'master');
  if(careStage==='1'||careStage==='2')seedIfEmpty(reportId,'rem_stage',careStage,'master');
 }
 if(reportId==='free_document'&&typeof defaultExportSubject==='function')seedIfEmpty(reportId,'free_subject',defaultExportSubject(reportId),'master');
 try{window.__goalDecisionPlanningBridge?.seedReport(reportId,{save:false})}catch(error){console.warn('Bedarfe & Wille konnten nicht in das Dokument übernommen werden.',error)}
 try{window.__housingReportSyncV259?.sync(reportId,{save:false})}catch(error){console.warn('Wohnverlauf konnte nicht in das Dokument übernommen werden.',error)}
}
function mergeAssets(rows,assets,key,debt=false){for(const x of assets||[]){let target=debt?rows.find(r=>r.category==='Schulden'):rows.find(r=>norm(x.category).includes(norm(r.category).split(' ')[0]));if(!target)target=rows.find(r=>r.category==='Sonstiges');target[key]=(Number(target[key])||0)+(Number(x.amount)||0)}}
function seedIfEmpty(reportId,id,val,source){if(isEmpty(state.reports[reportId].fields[id]?.value)&&!state.reports[reportId].fields[id]?.cleared&&!isEmpty(val))setReportValue(reportId,id,clone(val),source,true,false,true)}
function clone(x){return JSON.parse(JSON.stringify(x))}
function getReportValue(id,reportId=currentReport){return state.reports[reportId]?.fields[id]?.value}

function enterWorkspace(){ensureState();seedAllReports();const startPage=document.getElementById('startPage');const workspace=document.getElementById('workspace');startPage.classList.add('hidden');startPage.hidden=true;workspace.classList.remove('hidden');workspace.hidden=false;setOnlyActiveNavGroup(currentReport);buildNav();updateCaseHeader();openReport(currentReport)}
function goStart(){/* Härtung Cross-Case (2026-07-20): beim Wegnavigieren einen offenen Gesundheits-Fallwechsel garantiert zurückschalten – closeModal deckt nur das Modal-Schließen ab, nicht das Wegnavigieren. No-op ohne aktiven Switch (hiReturnCaseId=null) und während eines laufenden Switch (hiSwitching-Guard). */try{window.__hiRestoreOriginCase&&window.__hiRestoreOriginCase();}catch(_e){}try{window.__moduleCaseSwitchRestore&&window.__moduleCaseSwitchRestore();}catch(_e){}const workspace=document.getElementById('workspace');const startPage=document.getElementById('startPage');workspace.classList.add('hidden');workspace.hidden=true;startPage.classList.remove('hidden');startPage.hidden=false;renderCaseReview()}
function deleteAllContents(){if(!confirm('Möchten Sie wirklich alle lokal gespeicherten Stammdaten, Formulare, Archive, Büroorganisationsdaten (Kalender, Aufgaben, Finanzen, Bürostammdaten u. a.) und Einstellungen löschen?'))return;try{localStorage.removeItem(STORAGE_KEY)}catch(e){console.warn(e)}
  // Nutzerwunsch Runde 17: "Alle Inhalte löschen" räumt jetzt auch die von Fällen unabhängige
  // Büroorganisation (Kalender/Aufgaben/Finanzen/Bürostammdaten u.a., siehe buero-local-mode-script-v1
  // bzw. calendar-todo-script-v1) mit auf - vorher überstand dieser eigene, bewusst vom
  // Fall-Lebenszyklus entkoppelte Datenbereich einen "Alles löschen"-Klick unverändert.
  try{localStorage.removeItem(window.BUERO_LOCAL_KEY||'betreuungsbuero.bueroLocal.v1')}catch(e){console.warn(e)}
  try{localStorage.removeItem(window.CAL_STORAGE_KEY||'betreuungsbuero.calendarEvents.v1')}catch(e){console.warn(e)}
  try{localStorage.removeItem(window.TODO_STORAGE_KEY||'betreuungsbuero.todos.v1')}catch(e){console.warn(e)}
  try{if(typeof window.loadBueroLocal==='function')window.bueroLocal=window.loadBueroLocal()}catch(e){console.warn(e)}
  try{window.__officeProfile?.refreshCache?.()}catch(e){console.warn(e)}
  try{if(typeof window.scheduleMiniRender==='function')window.scheduleMiniRender()}catch(e){console.warn(e)}
  state=newState();normalizeState();ensureState();state.ui.caseLoaded=false;currentReport='initial';try{window.__briefkopfInvalidieren?.();}catch(_e){}parsedMasterArchive=null;parsedAddressArchive=null;window.__startWizardHadCaseAtBoot=false;window.__startWizardConfirmed=false;window.__startWizardDone={buero:false,backup:false,credentials:false,calendarTodo:false};['masterFile','addressFile','bueroFileStart','folderFiles','folderOrZipFiles','projectFileStart','projectFile','credentialsFileStart','calendarTodoFileImport','aiJsonFile','previousReportFile'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});document.getElementById('workspace').classList.add('hidden');document.getElementById('startPage').classList.remove('hidden');setImportStatus('Alle Inhalte wurden gelöscht. Noch keine Dateien eingelesen. Alle Daten bleiben lokal in diesem Browser.');renderCaseReview();buildStartNav();updateCaseHeader();toast('Alle lokal gespeicherten Inhalte wurden gelöscht.')}
function activeReportGroup(reportId=currentReport){return REPORTS.find(r=>r.id===reportId)?.group||''}
function setOnlyActiveNavGroup(reportId=currentReport){
  state.ui=state.ui||{};state.ui.navGroups={};
  const activeGroup=activeReportGroup(reportId);
  REPORT_GROUPS.forEach(g=>state.ui.navGroups[g.id]=g.id!==activeGroup);
}
function navGroupsHTML(activeId='',forStart=false){
  state.ui=state.ui||{};state.ui.navGroups=state.ui.navGroups||{};
  const activeGroup=activeReportGroup(activeId);
  return REPORT_GROUPS.map(g=>{
    const collapsed=state.ui.navGroups[g.id]===undefined ? (g.id!==activeGroup) : !!state.ui.navGroups[g.id];
    const items=REPORTS.filter(r=>r.group===g.id).map(r=>{
      const pct=reportCompletion(r.id);
      return `<div class="nav-doc-row"><button type="button" data-report="${r.id}" class="${activeId===r.id?'active':''}"><span>${esc(r.icon)}</span><span>${esc(r.title)}</span><span class="status-dot">${pct}%</span></button><button type="button" class="nav-doc-info" data-doc-info="${r.id}" title="Dokumenteninformationen anzeigen" aria-label="Informationen zu ${escAttr(r.title)}"><span aria-hidden="true">ⓘ</span></button></div>`
    }).join('');
    return `<div class="nav-group ${collapsed?'collapsed':''}" data-navgroup="${g.id}"><button type="button" class="nav-group-toggle" data-group-toggle="${g.id}" aria-expanded="${String(!collapsed)}"><span class="chev">▼</span><span>${esc(g.title)}</span></button><div class="nav-group-items">${items}</div></div>`
  }).join('')
}
function wireNavContainer(nav,forStart=false){
  if(!nav)return;
  nav.onclick=e=>{
    const infoBtn=e.target.closest('button[data-doc-info]');
    if(infoBtn&&nav.contains(infoBtn)){
      e.preventDefault();e.stopPropagation();showDocumentInfo(infoBtn.dataset.docInfo);return;
    }
    const reportBtn=e.target.closest('button[data-report]');
    if(reportBtn&&nav.contains(reportBtn)){
      e.preventDefault();e.stopPropagation();
      const id=reportBtn.dataset.report;
      if(forStart)openReportFromStart(id);else openReport(id);
      return;
    }
    const groupBtn=e.target.closest('button[data-group-toggle]');
    if(groupBtn&&nav.contains(groupBtn)){
      e.preventDefault();e.stopPropagation();toggleNavGroup(groupBtn.dataset.groupToggle);
    }
  };
}
function ensureDocumentOptions(){
  state.ui=state.ui||{};state.ui.documentOptions=state.ui.documentOptions||{};
}
/* signatureId – DREI Zustände, nicht zwei. Das alte Modell kannte nur „eigene Unterschrift ja/nein",
   und „nein" hieß: gar kein Unterschriftsbereich. Für „freilassen für die echte Unterschrift nach dem
   Druck" (Nutzerwunsch) braucht es aber einen DRITTEN Fall – Bereich vorhanden, nur ohne Bild:
     'none'            → kein eigener Unterschriftsbereich (= das alte ownSignature:false)
     'blank'           → Bereich bleibt FREI: Linie/Platz zum eigenhändigen Unterschreiben, kein Bild
     'defer'           → eine hinterlegte Unterschrift wird erst beim Erstellen ausgewählt
     'builtin' | <id>  → die fest hinterlegte bzw. eine hochgeladene Unterschrift wird eingesetzt
   RÜCKWÄRTSKOMPATIBEL: ältere Dokumente haben nur ownSignature → true wird 'builtin', false wird 'none'
   (NICHT 'blank' – sonst bekämen bestehende Dokumente plötzlich eine Unterschriftszeile).
   Abgeleitet, damit die vielen bestehenden Verbraucher unverändert laufen:
     ownSignature    = es wird wirklich ein BILD eingesetzt (steuert exportHasOwnSignature, Dateinamens-„s")
     signatureBlank  = Platz freihalten */
function getDocumentOptions(id){
  ensureDocumentOptions();
  const saved=state.ui.documentOptions[id]||{};
  // Der Antrag enthält sein fachlich erforderliches Unterschriftsfeld bereits im Formular. Deshalb
  // werden am Dokumentende weder ein weiterer eigener noch fremde Unterschriftsbereiche ergänzt.
  // Die einmalige Migration korrigiert auch bereits gespeicherte Stände mit dem früheren Standard.
  if(id==='care_application_person'&&!state.ui.careApplicationNoDocumentEndSignatureDefaultMigrated){
    saved.signatureId='none';
    saved.ownSignature=false;
    saved.foreignSignatures=0;
    state.ui.documentOptions[id]=saved;
    state.ui.careApplicationNoDocumentEndSignatureDefaultMigrated=true;
    queueMicrotask(()=>{try{saveState()}catch(_error){}});
  }
  // Ein neuer, eigener Migrationsschlüssel ist hier absichtlich nötig: Frühere Korrekturen teilten
  // sich bereits einen gesetzten Schalter und erreichten deshalb bestehende lokale Dokumentstände
  // nicht zuverlässig. Ein vorhandener Altwert (zum Beispiel „Freilassen") wird genau einmal auf
  // den fachlichen Standard dieses Dokuments umgestellt. Danach kann der Nutzer die Auswahl wieder
  // normal ändern; sie wird nicht bei jedem Öffnen zwangsweise überschrieben.
  if(id==='care_application_zepp'&&!state.ui.careApplicationCaregiverSignatureDefaultV225Migrated){
    saved.signatureId='caregiver';
    saved.ownSignature=true;
    state.ui.documentOptions[id]=saved;
    state.ui.careApplicationCaregiverSignatureDefaultV225Migrated=true;
    queueMicrotask(()=>{try{saveState()}catch(_error){}});
  }
  // Alt-Werte stillgelegt (Nutzerentscheidung: Neu-Kuratierung): das frühere 'builtin' und das noch
  // ältere boolesche „eigene Unterschrift: ja" bedeuten jetzt „Bereich freilassen" ('blank') – die
  // Unterschriftszeile bleibt sichtbar, nur ohne das entfernte einkodierte Bild.
  const defaultSignatureId=id==='care_change_zepp'?'caregiver':(id==='care_application_person'||id==='care_change_person')?'none':id==='free_document'?'defer':(saved.ownSignature!==false?'blank':'none');
  let signatureId=(typeof saved.signatureId==='string'&&saved.signatureId!=='')?saved.signatureId:defaultSignatureId;
  if(signatureId==='builtin')signatureId='blank';
  const deferredSignatureId=signatureId==='defer'?String(window.__deferredSignatureChoices?.[id]||''):'';
  const effectiveSignatureId=deferredSignatureId||signatureId;
  return {
    signatureId,
    signatureBlank:effectiveSignatureId==='blank'||effectiveSignatureId==='defer',
    ownSignature:!['none','blank','defer'].includes(effectiveSignatureId),
    foreignSignatures:Math.max(0,Math.min(10,Number(saved.foreignSignatures)||0)),
    combinedLetterStyle:saved.combinedLetterStyle==='print'?'print':'letterhead',
    combinedFormStyle:id==='care_application_person'?'print':(saved.combinedFormStyle==='letterhead'?'letterhead':'print')
  };
}
/* Die für ein Dokument GEWÄHLTE Unterschrift als data:-URL; '' = freilassen. EINE Quelle für Ansicht,
   Druck und alle PDF-Wege – vorher las jede Stelle stur die fest einkodierte SIGNATURE_DATA.
   Ohne id gilt das gerade offene Dokument (alle Aufrufer arbeiten am aktuellen Report). */
function docSignatureDataUrl(id){
  try{
    const reportId=id||currentReport,o=getDocumentOptions(reportId);
    const signatureId=o.signatureId==='defer'?String(window.__deferredSignatureChoices?.[reportId]||''):o.signatureId;
    if(window.__sigStore&&window.__sigStore.resolve)return window.__sigStore.resolve(signatureId);
    // Ohne Store keine Auflösung möglich (die fest einkodierte SIGNATURE_DATA ist entfernt) → leer.
    return '';
  }catch(_e){return ''}
}
function ensureExportOptions(){
  state.ui=state.ui||{};state.ui.exportOptions=state.ui.exportOptions||{};state.ui.exportGlobal=state.ui.exportGlobal||{};
}
function defaultExportSubject(id){
  const d=REPORTS.find(x=>x.id===id);
  // Beim Freidokument ist der Katalogtitel "Freidokument" nur ein interner Platzhalter und kein
  // sinnvoller Betreff-Bestandteil, da der eigentliche Inhalt frei gewählt wird.
  const title=id==='free_document'?'Dokument':(d?.title||'Unterlagen');
  return `Betreuung ${fullName()||''} – ${title}${state.caseData?.care?.fileNumber?` – Az. ${state.caseData.care.fileNumber}`:''}`.replace(/\s+/g,' ').trim();
}
function defaultExportBody(id){
  const d=REPORTS.find(x=>x.id===id);
  if(id==='court_approval'){
    return `Sehr geehrte Damen und Herren,

in der oben genannten Betreuungssache lege ich Ihnen den nachstehenden genehmigungspflichtigen Vorgang mit der Bitte um betreuungsgerichtliche Genehmigung vor. Die maßgeblichen Umstände des Sachverhalts sowie der ermittelte Wille der betroffenen Person sind in der beigefügten Darstellung ausgeführt.

Mit freundlichen Grüßen
${OFFICE.name}`;
  }
  if(id==='free_document'){
    return `Sehr geehrte Damen und Herren,

anliegend übersende ich das Dokument in der oben genannten Betreuungssache zur Kenntnisnahme und gegebenenfalls weiteren Veranlassung.

Mit freundlichen Grüßen
${OFFICE.name}`;
  }
  return `Sehr geehrte Damen und Herren,

anliegend übersende ich ${d?.title?`das Dokument „${d.title}“`:'die Unterlagen'} in der oben genannten Betreuungssache zur weiteren Veranlassung.

Mit freundlichen Grüßen
${OFFICE.name}`;
}
/* Export-Standardwerte je Dokument (Kuratierung 22.08.2026): amtliche Anträge gehen an die
   zuständige Behörde als "Anschreiben + Formular", Briefe als Briefkopfversion mit Empfänger-
   auswahl beim Export, persönliche Verfügungen als Druckansicht. Gespeicherte Werte gehen vor. */
const DOC_EXPORT_DEFAULTS_V260={"housing_benefit_application":{"recipientType":"authority","defaultMode":"combined"},"housing_entitlement_application":{"recipientType":"authority","defaultMode":"combined"},"rent_certificate_jc":{"recipientType":"authority","defaultMode":"combined"},"disability_change_application":{"recipientType":"authority","defaultMode":"combined"},"disability_initial_application":{"recipientType":"authority","defaultMode":"combined"},"pension_application":{"recipientType":"authority","defaultMode":"combined"},"drv_confidentiality_release":{"recipientType":"authority","defaultMode":"combined"},"sgb12_continuation_application":{"recipientType":"authority","defaultMode":"combined"},"sgb12_initial_application":{"recipientType":"authority","defaultMode":"combined"},"sgb12_social_assistance_application":{"recipientType":"authority","defaultMode":"combined"},"sgb12_asset_declaration":{"recipientType":"authority","defaultMode":"combined"},"sgb12_social_assistance_short":{"recipientType":"authority","defaultMode":"combined"},"sgb9_confidentiality_release":{"recipientType":"authority","defaultMode":"combined"},"sgb9_initial_application":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_uf":{"recipientType":"authority","defaultMode":"combined"},"sgb2_withdrawal":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_vm":{"recipientType":"authority","defaultMode":"combined"},"sgb2_income_certificate":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_ek":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_se":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_sv":{"recipientType":"authority","defaultMode":"combined"},"sgb2_employment_certificate":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_uh1":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_uh2":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_uh3":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_ki":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_hg":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_wep":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_meb":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_kdu":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_bb":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_ve":{"recipientType":"authority","defaultMode":"combined"},"sgb2_annex_eks":{"recipientType":"authority","defaultMode":"combined"},"citizen_benefit_initial":{"recipientType":"authority","defaultMode":"combined"},"citizen_benefit_continuation":{"recipientType":"authority","defaultMode":"combined"},"alg1_health_questionnaire":{"recipientType":"authority","defaultMode":"combined"},"alg1_initial_application":{"recipientType":"authority","defaultMode":"combined"},"child_benefit_application":{"recipientType":"authority","defaultMode":"combined"},"child_benefit_child_annex":{"recipientType":"authority","defaultMode":"combined"},"child_benefit_diversion":{"recipientType":"authority","defaultMode":"combined"},"maintenance_advance_application":{"recipientType":"authority","defaultMode":"combined"},"naturalization_application":{"recipientType":"authority","defaultMode":"combined"},"broadcast_registration":{"recipientType":"authority","defaultMode":"combined"},"broadcast_change_notice":{"recipientType":"authority","defaultMode":"combined"},"broadcast_exemption_application":{"recipientType":"authority","defaultMode":"combined"},"care_register_application":{"recipientType":"authority","defaultMode":"combined"},"letter_file_handover":{"recipientType":"export","defaultMode":"letterhead"},"letter_care_end":{"recipientType":"export","defaultMode":"letterhead"},"letter_death_notice":{"recipientType":"export","defaultMode":"letterhead"},"letter_sgb12_informal":{"recipientType":"export","defaultMode":"letterhead"},"letter_sgb9_informal":{"recipientType":"export","defaultMode":"letterhead"},"letter_sgb2_informal":{"recipientType":"export","defaultMode":"letterhead"},"letter_alg1_employment_certificate":{"recipientType":"export","defaultMode":"letterhead"},"letter_information_notice":{"recipientType":"export","defaultMode":"letterhead"},"letter_benefit_notice":{"recipientType":"export","defaultMode":"letterhead"},"letter_gkv_claims":{"recipientType":"export","defaultMode":"letterhead"},"letter_gkv_membership":{"recipientType":"export","defaultMode":"letterhead"},"letter_bank_registration":{"recipientType":"export","defaultMode":"letterhead"},"rent_certificate":{"recipientType":"export","defaultMode":"combined"},"rent_offer_certificate":{"recipientType":"export","defaultMode":"combined"},"funeral_directive":{"recipientType":"export","defaultMode":"print"},"power_of_attorney":{"recipientType":"export","defaultMode":"print"},"care_directive":{"recipientType":"export","defaultMode":"print"},"advance_directive":{"recipientType":"export","defaultMode":"print"}};
/* Dokumente ohne eingebettete Amtsvorlage: die Ausgabeart "Originalvorlage" wird im
   Dokumenteninformationen-Dialog ausgegraut statt anklickbar angeboten (Nutzerwunsch
   23.08.2026, zunächst für die Bürodokumente/Serienbriefe). */
/* Dokumente, deren eingebettete PDF kein ausfuellbares Formular ist. Fuer sie wird die Ausgabeart
   "Originalvorlage" dauerhaft ausgegraut statt als "noch nicht freigegeben" gefuehrt - es gibt
   nichts, was noch zugeordnet werden koennte (Nutzerentscheid 24.08.2026):
   - advance_directive: eingebettet ist die Broschuere "Textbausteine Patientenverfuegung" des
     Bundesjustizministeriums, reiner Fliesstext ohne eine einzige Ausfuelllinie.
   - remuneration_pdf: ein Ausdruck des bueroeigenen Verguetungsrechners mit eigenem Briefkopf und
     eigener Bankverbindung, dessen Spalten nichts mit den Dokumentenfeldern zu tun haben. */
const DOK_OHNE_AMTSVORDRUCK=['advance_directive','remuneration_pdf'];
function dokOhneOriginalvorlage(id){
  /* Die Rechnungslegung war am 23.08.2026 ausgenommen, weil als "Vorlage" eine ausgefuellte
     19-seitige Fremdabrechnung eingebettet war. Seit der Vorlagenrunde vom selben Tag liegt der
     echte zweiseitige Blankovordruck bei, deshalb ist sie wieder regulaer freigegeben. */
  if(DOK_OHNE_AMTSVORDRUCK.includes(id))return true;
  try{const d=REPORTS.find(x=>x.id===id);return !!(d&&d.group==='buero')}catch(_e){return false}
}
function getExportOptions(id){
  ensureExportOptions();
  const saved=state.ui.exportOptions[id]||{};
  const withoutOriginal=['care_application_person','care_application_zepp','care_change_person','care_change_zepp'].includes(id)||dokOhneOriginalvorlage(id);
  const withoutLetterhead=id==='care_application_person'||id==='care_change_person';
  const savedDefaultMode=String(saved.defaultMode||'');
  return {
    print:saved.print!==false,
    letterhead:withoutLetterhead?false:saved.letterhead!==false,
    original:withoutOriginal?false:!!saved.original,
    combined:saved.combined!==false,
    defaultMode:withoutLetterhead?(['print','combined'].includes(savedDefaultMode)?savedDefaultMode:'print'):(savedDefaultMode||(DOC_EXPORT_DEFAULTS_V260[id]||{}).defaultMode||'print'),
    recipientType:saved.recipientType||(DOC_EXPORT_DEFAULTS_V260[id]||{}).recipientType||'court',
    recipientEmail:saved.recipientEmail||'',
    recipientFax:saved.recipientFax||'',
    subject:saved.subject||defaultExportSubject(id),
    subjectMitFormat:(saved.subjectMitFormat&&typeof window.__betreffKlartext==='function'&&window.__betreffKlartext(saved.subjectMitFormat)===String(saved.subject||''))?saved.subjectMitFormat:(saved.subject?'':(typeof window.__betreffMitFormat==='function'?window.__betreffMitFormat(id):'')),
    body:saved.body||defaultExportBody(id),
    originalTemplateReady:withoutOriginal?false:!!OFFICIAL_PDF_TEMPLATES[id]?.ready
  };
}
function readEmbeddedSimpleFaxConfig(){
  try{return JSON.parse(document.getElementById('embeddedSimpleFaxConfig')?.textContent||'{}')}catch(e){return {}}
}
function readEmbeddedEboConfig(){
  try{return JSON.parse(document.getElementById('embeddedEboConfig')?.textContent||'{}')}catch(e){return {}}
}
function getExportGlobal(){
  ensureExportOptions();
  const e=readEmbeddedSimpleFaxConfig(),b=readEmbeddedEboConfig(),g=state.ui.exportGlobal;
  return {
    simpleFaxUsername:g.simpleFaxUsername??e.username??'',
    simpleFaxPassword:g.simpleFaxPassword??e.password??'',
    simpleFaxLoginUrl:g.simpleFaxLoginUrl||e.loginUrl||'https://simple-fax.de/login',
    simpleFaxInboxUrl:g.simpleFaxInboxUrl||e.inboxUrl||'https://simple-fax.de/app/pinnwand',
    simpleFaxComposeUrl:g.simpleFaxComposeUrl||e.composeUrl||'https://simple-fax.de/app/versandbox?task=neuesfax',
    eboUsername:g.eboUsername??b.username??'',
    eboPassword:g.eboPassword??b.password??'',
    eboLoginUrl:g.eboLoginUrl||b.loginUrl||'https://app.ebo-connect.de/',
    eboInboxUrl:g.eboInboxUrl||b.inboxUrl||'https://app.ebo-connect.de/safeIds/DE.Justiz.76004e85-734a-4aca-a138-9a5094a7b58f.9a5d/ordner/f10f6820-1610-49af-8926-41a12e4414d2',
    mailClient:g.mailClient||'mailto'
  };
}
/* Sammelansicht ueber alle Dokumente. Bis hierher liess sich nur Dialog fuer Dialog nachsehen,
   ob ein Vordruck einen Stand, eine Belegquelle und eine Zuordnung hat - Luecken fielen dadurch
   jahrelang nicht auf (das eingebettete Vermoegensverzeichnis war elf Jahre veraltet). */
/* Ein gesperrter Originalexport ist nicht immer eine Luecke - bei diesen Dokumenten ist es eine
   Entscheidung. Sie duerfen in der Uebersicht nicht als offener Befund erscheinen, sonst ruft sie
   staendig Alarm und wird nicht mehr gelesen. */
const DOK_BEWUSSTE_FESTLEGUNG={
  care_application_person:'eigene Bürovorlage, Originalexport bewusst stillgelegt',
  care_application_zepp:'eigene Bürovorlage, Originalexport bewusst stillgelegt',
  care_change_person:'eigene Bürovorlage, Originalexport bewusst stillgelegt',
  care_change_zepp:'eigene Bürovorlage, Originalexport bewusst stillgelegt',
  power_of_attorney:'Formularfelder der Quellvorlage unbeschriftet – Druckfassung verwenden',
  accounting:'behält den eigenen Ausdruck'
};
function vorlagenBefund(d){
  const festlegung=DOK_BEWUSSTE_FESTLEGUNG[d.id];
  /* Nur fremde Amtsvordrucke brauchen Stand und Belegquelle. Eigene Buerodokumente tragen unter
     Vorlage '--' und werden nicht angemahnt. */
  const eigeneVorlage=!d.template||d.template==='--';
  const amtlich=d.templateKind==='pdf'&&!eigeneVorlage&&!dokOhneOriginalvorlage(d.id)&&!festlegung;
  const luecken=[];
  if(!d.templateDate&&!eigeneVorlage)luecken.push('Stand fehlt');
  if(amtlich&&!d.sourceUrl)luecken.push('Belegquelle fehlt');
  const cfg=(typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[d.id])||null;
  if(amtlich&&cfg&&!cfg.ready)luecken.push('Original nicht freigegeben');
  if(luecken.length)return {art:'luecke',text:luecken.join(', ')};
  if(festlegung)return {art:'festlegung',text:festlegung};
  return {art:'ok',text:'vollständig'};
}
function zeigeVorlagenuebersicht(nurLuecken){
  const zeilen=REPORTS.map(d=>({d,befund:vorlagenBefund(d)}));
  const mitLuecken=zeilen.filter(z=>z.befund.art==='luecke').length;
  const festlegungen=zeilen.filter(z=>z.befund.art==='festlegung').length;
  const freigegeben=zeilen.filter(z=>OFFICIAL_PDF_TEMPLATES[z.d.id]?.ready).length;
  const sichtbar=nurLuecken?zeilen.filter(z=>z.befund.art==='luecke'):zeilen;
  const kopf=['Dokument','Stand','Übernahme der Angaben','Belegquelle','Befund'];
  const zelle='padding:5px 8px;border-bottom:1px solid rgba(128,128,128,.25);vertical-align:top;font-size:12px';
  const tabelle=`<table style="width:100%;border-collapse:collapse">
    <thead><tr>${kopf.map(k=>`<th style="${zelle};text-align:left;font-weight:600">${esc(k)}</th>`).join('')}</tr></thead>
    <tbody>${sichtbar.map(({d,befund})=>`<tr>
      <td style="${zelle}"><strong>${esc(d.title)}</strong><br><small style="opacity:.7">${esc(d.groupLabel||'')}</small></td>
      <td style="${zelle}">${esc(d.templateDate||'—')}</td>
      <td style="${zelle}">${esc(dokUebernahmeart(d.id))}</td>
      <td style="${zelle}">${d.sourceUrl?`<a href="${escAttr(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">Beleg ↗</a>`:'—'}</td>
      <td style="${zelle}">${befund.art==='luecke'?`<span style="color:#b23">${esc(befund.text)}</span>`:befund.art==='festlegung'?`<span style="opacity:.75">${esc(befund.text)}</span>`:'<span style="opacity:.55">vollständig</span>'}</td>
    </tr>`).join('')}</tbody></table>`;
  document.getElementById('modalTitle').textContent='Vorlagenübersicht';
  document.getElementById('modalBody').innerHTML=`
    <div class="doc-info-note"><strong>${REPORTS.length} Dokumente</strong> · ${freigegeben} Originalvorlagen freigegeben · ${festlegungen} bewusst festgelegt · <strong>${mitLuecken} mit offenem Befund</strong>.
    Ein offener Befund heißt nicht zwingend, dass etwas falsch ist: bei regional unterschiedlichen Vordrucken gibt es schlicht keinen bundesweiten Stand. Er heißt: hier hat noch niemand nachgesehen.</div>
    <div class="button-row" style="margin:10px 0">
      <button type="button" class="btn ${nurLuecken?'secondary':''}" onclick="zeigeVorlagenuebersicht(false)">Alle anzeigen</button>
      <button type="button" class="btn ${nurLuecken?'':'secondary'}" onclick="zeigeVorlagenuebersicht(true)">Nur offene Befunde (${mitLuecken})</button>
    </div>
    <div style="max-height:52vh;overflow:auto">${tabelle}</div>
    <div class="doc-info-actions"><button type="button" class="btn secondary" onclick="closeModal()">Schließen</button></div>`;
  document.getElementById('modal').classList.remove('hidden');
}
try{window.zeigeVorlagenuebersicht=zeigeVorlagenuebersicht}catch(_error){}

/* Der Dialog soll sagen, WIE ein Dokument auf seine Vorlage kommt - die drei Verfahren
   unterscheiden sich fuer die Arbeit deutlich. */
function dokUebernahmeart(id){
  const cfg=(typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[id])||null;
  if(DOK_ORIGINAL_HINWEIS[id]?.uebernahme)return DOK_ORIGINAL_HINWEIS[id].uebernahme;
  if(dokOhneOriginalvorlage(id))return 'Kein ausfüllbarer Amtsvordruck – der Dokumentenserver erzeugt ein eigenes Layout.';
  if(!cfg)return 'Der Dokumentenserver erzeugt ein eigenes Layout.';
  if(cfg.mode==='asset-coordinate')return 'Die Kategoriesummen werden direkt in den Vordruck geschrieben, die Einzelposten folgen auf Detailseiten.';
  if(cfg.mode==='flat'||cfg.mode==='flat-overlay')return 'Alle Angaben werden direkt in den amtlichen Vordruck geschrieben.';
  if(cfg.mode==='generated')return 'Eigenständig aufgebautes Layout ohne Rückgriff auf eine fremde Vorlage.';
  if(!cfg.ready)return 'Für diesen Vordruck ist noch keine Zuordnung hinterlegt.';
  return 'Der Vordruck hat eigene Formularfelder; die Angaben werden dort eingetragen.';
}
/* Ausdrueckliche Auskunft statt "noch nicht freigegeben", wo die Sperre eine Entscheidung ist. */
const DOK_ORIGINAL_HINWEIS={
  accounting:{
    original:'Die Rechnungslegung behält ihren eigenen Ausdruck; der amtliche Blankovordruck liegt als Referenz bei.',
    uebernahme:'Das Rechnungslegungsmodul erzeugt seinen eigenen Ausdruck; der Blankovordruck dient als Referenz.'
  }
};
function dokUmfangText(id,pages){
  const grund=pages||'nicht ausgewiesen';
  if(dokOhneOriginalvorlage(id))return `${grund} in der eingebetteten Fassung – ausgegeben wird ein eigenes Layout`;
  /* Ein Beiblatt entsteht nur auf dem koordinatenbasierten Weg (Modus 'flat'). Vordrucke mit
     eigenen Formularfeldern und der Vermoegensverzeichnis-Pfad erzeugen keins. */
  const cfg=(typeof OFFICIAL_PDF_TEMPLATES!=='undefined'&&OFFICIAL_PDF_TEMPLATES[id])||null;
  return cfg&&cfg.mode==='flat'?`${grund} · dazu ein Beiblatt, wenn Angaben länger sind als die Zeilen des Vordrucks`:grund;
}
function saveDocumentInfoOptions(id){
  // Auswahl statt Checkbox (Nutzerwunsch). Fehlt der Wähler (z. B. Store noch nicht geladen), bleibt
  // die bisherige Auswahl unangetastet – NICHT still auf „freilassen" zurückfallen.
  const pick=document.getElementById('docSignaturePick')?.value;
  const signatureId=(typeof pick==='string'&&pick!=='')?pick:getDocumentOptions(id).signatureId;
  const foreign=Math.max(0,Math.min(10,parseInt(document.getElementById('docForeignSignatures')?.value||'0',10)||0));
  const combinedLetterStyle=document.getElementById('docCombinedLetterStyle')?.value==='print'?'print':'letterhead';
  const combinedFormStyle=id==='care_application_person'?'print':(document.getElementById('docCombinedFormStyle')?.value==='letterhead'?'letterhead':'print');
  const letterSignatureId=document.getElementById('docLetterSignaturePick')?.value;
  if(signatureId==='defer'&&window.__deferredSignatureChoices)delete window.__deferredSignatureChoices[id];
  ensureDocumentOptions();
  state.ui.documentOptions[id]={signatureId,ownSignature:!['none','blank','defer'].includes(signatureId),foreignSignatures:foreign,combinedLetterStyle,combinedFormStyle};
  if(typeof letterSignatureId==='string'){
    state.ui.phase3=state.ui.phase3||{};
    state.ui.phase3[id]={...(state.ui.phase3[id]||{}),letterSignatureId,letterSignature:letterSignatureId!=='none'};
  }
  ensureExportOptions();
  const modes=['print','letterhead','original','combined'];
  const eo=getExportOptions(id);
  modes.forEach(m=>eo[m]=!!document.getElementById(`docExport_${m}`)?.checked);
  eo.defaultMode=document.getElementById('docExportDefault')?.value||'print';
  if(!eo[eo.defaultMode])eo.defaultMode=modes.find(m=>eo[m])||'print';
  eo.recipientType=document.getElementById('docRecipientType')?.value||'court';
  eo.recipientEmail=document.getElementById('docRecipientEmail')?.value.trim()||'';
  eo.recipientFax=document.getElementById('docRecipientFax')?.value.trim()||'';
  const betreffFeld=document.getElementById('docExportSubject');
  if(betreffFeld&&betreffFeld.getAttribute('data-betreff-modus')==='aufloesen'){
    /* Freidokument: Bausteine werden beim Speichern mit den Falldaten aufgelöst; der Klartext
       wird wie bisher als Versand-Betreff dieses Falls gespeichert, die Marker-Fassung
       zusätzlich für das formatierte Anschreiben. */
    const betreffRoh=String(betreffFeld.value||'').trim();
    let betreffVoll=betreffRoh;
    try{if(typeof window.__betreffAufloesen==='function')betreffVoll=window.__betreffAufloesen(betreffRoh,id,false)}catch(_e){}
    const betreffKlar=typeof window.__betreffKlartext==='function'?window.__betreffKlartext(betreffVoll):betreffVoll;
    eo.subject=betreffKlar||defaultExportSubject(id);
    eo.subjectMitFormat=(betreffKlar&&betreffVoll!==betreffKlar)?betreffVoll:'';
  }else if(betreffFeld&&betreffFeld.getAttribute('data-betreff-id')){
    /* Betreff-Editor: das Feld enthält die VORLAGE (Bausteine + Formatmarker), nicht den
       fertigen Betreff. Die Vorlage wird je Dokument gespeichert; ein früher für diesen Fall
       fest gespeicherter Betreff bleibt unangetastet (Hinweis mit „Aufheben“ im Dialog). */
    try{window.__betreffTplSave&&window.__betreffTplSave(id,betreffFeld.value)}catch(_e){}
    eo.subject=String((state.ui.exportOptions[id]||{}).subject||'');
    eo.subjectMitFormat='';
  }else{
    eo.subject=betreffFeld?.value.trim()||defaultExportSubject(id);
  }
  eo.body=document.getElementById('docExportBody')?.value.trim()||defaultExportBody(id);
  if(id==='free_document'){
    const oldSubject=state.reports?.[id]?.fields?.free_subject||{};
    state.reports[id].fields.free_subject={...oldSubject,value:eo.subject,source:'manual',reviewed:true,updatedAt:new Date().toISOString()};
  }
  state.ui.exportOptions[id]=eo;
  saveState();
  closeModal();
  if(currentReport===id)renderReport();
  toast('Dokument- und Exporteinstellungen gespeichert.');
}
/* Nutzerwunsch 13.08.2026: Im Dokumenteninformationen-Dialog laedt ein Klick auf den
   Vorlagen-Dateinamen die unausgefuellte Original-PDF-Vorlage herunter (nur wenn sie als
   Base64 eingebettet ist - fuer docx-/dynamische Vorlagen bleibt der Name reiner Text). */
window.__downloadDocTemplate=async function(id){
  try{
    const cfg=OFFICIAL_PDF_TEMPLATES[id];
    if(!cfg||!cfg.elementId){toast('Für dieses Dokument ist keine Original-PDF-Vorlage eingebettet.');return}
    const bytes=await embeddedPdfBytes(cfg.elementId);
    const d=REPORTS.find(x=>x.id===id);
    let name=String(cfg.fileName||(d&&d.template)||'Vorlage.pdf').trim();
    if(!/\.pdf$/i.test(name))name+='.pdf';
    downloadPdfBytes(bytes,name);
    toast('Original-PDF-Vorlage wird heruntergeladen.');
  }catch(e){console.warn('Vorlagen-Download fehlgeschlagen',e);if(typeof toast==='function')toast('Die Original-PDF-Vorlage konnte nicht bereitgestellt werden.')}
};
function showDocumentInfo(id){
  const d=REPORTS.find(x=>x.id===id);if(!d)return;
  const options=getDocumentOptions(id),eo=getExportOptions(id);
    const originalUnavailable=['care_application_person','care_application_zepp','care_change_person','care_change_zepp'].includes(id)||dokOhneOriginalvorlage(id);
  const letterheadUnavailable=id==='care_application_person'||id==='care_change_person';
  const letterSignatureOptions=phase3Config(id);
  const tplCfg=OFFICIAL_PDF_TEMPLATES[id];
  const tplEl=tplCfg&&tplCfg.elementId?document.getElementById(tplCfg.elementId):null;
  const tplDownloadable=!!(tplEl&&(tplEl.textContent.trim()||tplEl.hasAttribute('data-server-template')))||!!(tplCfg&&String(tplCfg.elementId||'').indexOf('customtpl:')===0);
  const source=d.sourceUrl?`<a class="btn secondary doc-info-link" href="${escAttr(d.sourceUrl)}" target="_blank" rel="noopener noreferrer">Originalquelle / Informationsseite öffnen ↗</a>`:'';
  /* Nach jedem Vorlagenwechsel die wichtigste Kontrolle: sitzt jede Angabe an ihrer Stelle? */
  const positionsprobe=(typeof OFFICIAL_COORDINATE_MAPS!=='undefined'&&OFFICIAL_COORDINATE_MAPS[id])?`<button type="button" class="btn secondary doc-info-link" onclick="downloadCoordinateTestPdf('${escAttr(id)}')" title="Erzeugt den Vordruck mit den aktuellen Angaben, um die Positionen zu prüfen">Positionen im Vordruck prüfen</button>`:'';
  document.getElementById('modalTitle').textContent=`Dokumenteninformationen: ${d.title}`;
  document.getElementById('modalBody').innerHTML=`<span class="doc-info-badge">Vorlageninformation</span><dl class="doc-info-grid"><dt>Dokument</dt><dd>${esc(d.title)}</dd><dt>Vorlage / Dateiname</dt><dd>${tplDownloadable?`<button type="button" class="doc-info-template-download" onclick="window.__downloadDocTemplate('${escAttr(id)}')" title="Original-PDF-Vorlage unausgefüllt herunterladen"><span>${esc(d.template||'—')}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="3" x2="12" y2="15"/></svg></button>`:esc(d.template||'—')}</dd><dt>Stand</dt><dd>${esc(d.templateDate||'nicht ausgewiesen')}</dd><dt>Umfang</dt><dd>${esc(dokUmfangText(id,d.pages))}</dd><dt>Urheber der Vorlage</dt><dd>${esc(d.author||'nicht eindeutig ermittelbar')}</dd><dt>Zuständige Stelle</dt><dd>${esc(d.authority||'—')}</dd><dt>Übernahme der Angaben</dt><dd>${esc(dokUebernahmeart(id))}</dd></dl><div class="doc-info-note"><strong>Hinweis zur Arbeitsfassung:</strong> Das im Dokumentenserver bearbeitete Formular ist eine digitale Arbeitsfassung, die sich in Aufbau und Inhalt an der genannten Vorlage orientiert. Maßgeblich bleiben die Anforderungen der jeweils zuständigen Behörde beziehungsweise des Gerichts.</div>${source}${positionsprobe}
  <div class="export-options-card"><h3>Dokumentbezogene Export- und Versandvorgaben</h3>
    <div class="export-mode-grid">
      <label class="export-mode-check"><input id="docExport_print" type="checkbox" ${eo.print?'checked':''}><span><strong>Druckansicht</strong><small>Browserdruck, Papier oder als PDF speichern.</small></span></label>
      <label class="export-mode-check"><input id="docExport_letterhead" type="checkbox" ${eo.letterhead?'checked':''} ${letterheadUnavailable?'disabled':''}><span><strong>Briefkopfversion</strong><small>${letterheadUnavailable?'Für dieses Dokument nicht verfügbar.':'Dokumentinhalt im Geschäftsbrief-Layout des Betreuungsbüros.'}</small></span></label>
      <label class="export-mode-check"><input id="docExport_original" type="checkbox" ${eo.original?'checked':''} ${originalUnavailable||!OFFICIAL_PDF_TEMPLATES[id]?.ready?'disabled':''}><span><strong>Originalvorlage ${!originalUnavailable&&OFFICIAL_PDF_TEMPLATES[id]?.ready?'<span class="template-status">eingebettet</span>':''}</strong><small>${DOK_ORIGINAL_HINWEIS[id]?.original||(originalUnavailable?'Für dieses Dokument nicht verfügbar.':(OFFICIAL_PDF_TEMPLATES[id]?.ready?'Amtliche PDF ist lokal eingebettet und kann direkt erzeugt werden.':'Amtliche PDF ist eingebettet; die technische Zuordnung ist noch nicht freigegeben.'))}</small></span></label>
      <label class="export-mode-check"><input id="docExport_combined" type="checkbox" ${eo.combined?'checked':''}><span><strong>Anschreiben + Formular</strong><small>Kurzes Anschreiben auf Briefkopf, anschließend das Formular.</small></span></label>
    </div>
    <div class="export-config-grid">
      <div><label for="docExportDefault">Standardausgabe</label><select id="docExportDefault"><option value="print" ${eo.defaultMode==='print'?'selected':''}>Druckansicht</option><option value="letterhead" ${eo.defaultMode==='letterhead'?'selected':''} ${letterheadUnavailable?'disabled':''}>Briefkopfversion</option><option value="original" ${eo.defaultMode==='original'?'selected':''} ${originalUnavailable?'disabled':''}>Originalvorlage</option><option value="combined" ${eo.defaultMode==='combined'?'selected':''}>Anschreiben + Formular</option></select></div>
      <div><label for="docRecipientType">Standardempfänger</label><select id="docRecipientType"><option value="court" ${eo.recipientType==='court'?'selected':''}>Betreuungsgericht</option><option value="authority" ${eo.recipientType==='authority'?'selected':''}>zuständige Behörde</option><option value="manual" ${eo.recipientType==='manual'?'selected':''}>manuell festlegen</option><option value="export" ${eo.recipientType==='export'?'selected':''}>beim Export auswählen</option></select></div>
      <div><label for="docRecipientEmail">E-Mail des Empfängers</label><input id="docRecipientEmail" type="email" value="${escAttr(eo.recipientEmail)}" placeholder="optional"></div>
      <div><label for="docRecipientFax">Faxnummer des Empfängers</label><input id="docRecipientFax" value="${escAttr(eo.recipientFax)}" placeholder="optional"></div>
      <div class="wide"><label for="docExportSubject">Standardbetreff</label><input id="docExportSubject" value="${escAttr(eo.subject)}"></div>
      <div class="wide"><label for="docExportBody">Standardtext für Anschreiben und E-Mail</label><textarea id="docExportBody">${esc(eo.body)}</textarea></div>
    </div>
  </div>
  <div class="doc-options-card"><h3>Stil bei „Anschreiben + Formular"</h3><div class="doc-option-row"><label for="docCombinedLetterStyle">Anschreiben<small>Ausgabestil des Anschreibens innerhalb der kombinierten Ausgabe.</small></label><div class="doc-option-control"><select id="docCombinedLetterStyle"><option value="letterhead" ${options.combinedLetterStyle==='letterhead'?'selected':''}>Briefkopf</option><option value="print" ${options.combinedLetterStyle==='print'?'selected':''}>Druckversion</option></select></div></div><div class="doc-option-row"><label for="docCombinedFormStyle">Dokument<small>Ausgabestil des eigentlichen Dokuments innerhalb der kombinierten Ausgabe.</small></label><div class="doc-option-control"><select id="docCombinedFormStyle"><option value="print" ${options.combinedFormStyle==='print'?'selected':''}>Druckversion</option><option value="letterhead" ${options.combinedFormStyle==='letterhead'?'selected':''} ${letterheadUnavailable?'disabled':''}>Briefkopf</option></select></div></div></div>
  <div class="doc-options-card"><h3>Unterschrift im Anschreiben</h3><div class="doc-option-row"><label for="docLetterSignaturePick">Anschreiben<small>Diese Auswahl gilt ausschließlich für das vorgeschaltete Anschreiben der Ausgabe „Anschreiben + Formular“ und ist unabhängig von den Unterschriften im eigentlichen Dokument.</small></label><div class="doc-option-control">${letterSignaturePickerHTML(letterSignatureOptions.letterSignatureId,'docLetterSignaturePick')}</div></div></div>
  <div class="doc-options-card"><h3>Unterschriften im Dokument</h3><div class="doc-option-row"><label for="docSignaturePick">Eigene Unterschrift<small id="docSignatureExplanation"></small></label><div class="doc-option-control">${(window.__sigStore&&window.__sigStore.pickerHTML)?window.__sigStore.pickerHTML(options.signatureId,'window.__documentSignatureChoiceChanged&&window.__documentSignatureChoiceChanged(this.value)','','docSignaturePick',{blankValue:'blank',withNone:true,withDeferred:true,withCaregiver:true}):`<input id="docSignaturePick" type="hidden" value="${escAttr(options.signatureId)}"><span style="font-size:12px;color:#7d8b97">Unterschriften werden geladen …</span>`}</div></div><div class="doc-option-row"><label for="docForeignSignatures">Fremde Unterschriften<small>Erzeugt die gewählte Anzahl leerer Unterschriftsbereiche am Dokumentende.</small></label><div class="doc-option-control"><input id="docForeignSignatures" type="number" min="0" max="10" step="1" value="${options.foreignSignatures}"></div></div></div>
  <div class="doc-info-actions"><button type="button" class="btn light" onclick="zeigeVorlagenuebersicht(false)" title="Stand, Belegquelle und Zuordnung aller Dokumente auf einen Blick">Alle Vorlagen im Überblick</button><button type="button" class="btn secondary" onclick="closeModal()">Abbrechen</button><button type="button" class="btn" onclick="saveDocumentInfoOptions('${escAttr(id)}')">Speichern</button></div>`;
  document.getElementById('modal').classList.remove('hidden');
  window.__refreshDocumentSignatureExplanation?.(options.signatureId);
}
function toggleNavGroup(id){
  state.ui=state.ui||{};state.ui.navGroups=state.ui.navGroups||{};
  const nodes=[...document.querySelectorAll(`[data-navgroup="${CSS.escape(id)}"]`)];
  const first=nodes[0];if(!first)return;
  const willCollapse=!first.classList.contains('collapsed');
  state.ui.navGroups[id]=willCollapse;
  nodes.forEach(x=>{x.classList.toggle('collapsed',willCollapse);const b=x.querySelector('[data-group-toggle]');if(b)b.setAttribute('aria-expanded',String(!willCollapse))});
  saveState();
}
function navSearchHTML(){
  return `<div class="nav-search-wrap">
    <div class="nav-search-box">
      <span class="nav-search-icon" aria-hidden="true">⌕</span>
      <input class="nav-search-input" data-nav-search type="search" autocomplete="off" spellcheck="false" placeholder="Fälle, Dokumente, Dateien, @KI" aria-label="Fälle, Dokumente und Dateien durchsuchen; mit @ki eine Frage in natürlicher Sprache stellen">
      <button type="button" class="nav-search-clear hidden" data-nav-search-clear title="Suche löschen" aria-label="Suche löschen">×</button>
    </div>
  </div>
  <div class="nav-search-results hidden" data-nav-search-results></div>`;
}
function normalizeNavSearchText(v){
  return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim();
}
const NAV_SEARCH_SYNONYMS={
  kind:['kindergeld','familie','kinder','anlage kind','familienkasse'],
  miete:['mietbescheinigung','wohnung','unterkunft','wohnraum','vermieter'],
  wohnen:['wohnung','unterkunft','miete','wohnraum','heim'],
  geld:['vermoegen','rechnung','rechnungslegung','verguetung','einkommen','finanzen'],
  vermoegen:['geld','konto','konten','rechnungslegung','finanzen','schulden'],
  bericht:['jahresbericht','anfangsbericht','schlussbericht','gericht','betreuungsbericht'],
  gericht:['betreuungsgericht','amtsgericht','bericht','antrag','genehmigung'],
  vollmacht:['vorsorgevollmacht','betreuungsverfuegung','patientenverfuegung'],
  gesundheit:['arzt','patientenverfuegung','pflege','behinderung'],
  sozial:['buergergeld','sgb','jobcenter','leistung','grundsicherung'],
  betreuer:['betreuung','betreuerwechsel','bestellung','verguetung'],
  wechsel:['betreuerwechsel','uebernahme','abgabe'],
  ende:['schlussbericht','beendigung','entlastung'],
  tod:['totenfuersorge','beerdigung','bestattung'],
  arbeitslos:['buergergeld','jobcenter','sgb ii'],
  jobcenter:['buergergeld','sgb ii','weiterbewilligung'],
  pflege:['pflegegrad','heim','gesundheit','versorgung']
};
function navSearchTerms(q){
  const base=normalizeNavSearchText(q).split(/\s+/).filter(Boolean),out=new Set(base);
  base.forEach(t=>(NAV_SEARCH_SYNONYMS[t]||[]).forEach(x=>normalizeNavSearchText(x).split(/\s+/).forEach(y=>out.add(y))));
  return [...out];
}
function levenshteinNav(a,b){
  if(a===b)return 0;if(!a.length)return b.length;if(!b.length)return a.length;
  const row=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const tmp=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=tmp}}
  return row[b.length];
}
function navDocumentSearchIndex(r){
  const group=REPORT_GROUPS.find(g=>g.id===r.group)?.title||'';
  const fields=(SCHEMAS[r.id]?.sections||[]).flatMap(s=>[s.title,...(s.fields||[]).flatMap(f=>[f.label,...(f.options||[])])]);
  const extras=[r.searchTerms,r.keywords,r.aliases].flat().filter(Boolean);
  return normalizeNavSearchText([r.title,group,r.template,r.author,r.authority,r.pages,...fields,...extras].join(' '));
}
function scoreNavDocument(r,query){
  const q=normalizeNavSearchText(query),terms=navSearchTerms(query),title=normalizeNavSearchText(r.title),index=navDocumentSearchIndex(r);
  if(!q)return 0;
  let score=0;
  if(title===q)score+=120;
  if(title.startsWith(q))score+=75;
  if(title.includes(q))score+=55;
  if(index.includes(q))score+=38;
  const words=index.split(' ');
  for(const t of terms){
    if(!t)continue;
    if(title.split(' ').includes(t))score+=24;
    else if(title.includes(t))score+=15;
    if(index.includes(t))score+=9;
    if(t.length>=4){
      const best=words.reduce((m,w)=>Math.min(m,levenshteinNav(t,w)),99);
      if(best===1)score+=7;
      else if(best===2&&t.length>=6)score+=3;
    }
  }
  const original=normalizeNavSearchText(query).split(' ').filter(Boolean);
  if(original.length&&original.every(t=>index.includes(t)))score+=22;
  return score;
}
/* Trefferzeile - bis 2026-07-26 lag dieses Markup inline in renderNavSearch und war dadurch nur
   fuer Dokumentvorlagen verwendbar. Jetzt eine Funktion fuer alle drei Kategorien. */
function navHitHTML(o){
  const rechts=o.rechts?'<span class="status-dot">'+esc(String(o.rechts))+'</span>':'';
  const zweit=o.unter?'<small>'+esc(String(o.unter))+'</small>':'';
  return '<div class="nav-search-hit"><button type="button" '+(o.attr||'')+' class="'+(o.aktiv?'active':'')+'">'
    +'<span>'+(o.icon||'')+'</span><span class="nav-search-hit-title"><strong>'+esc(String(o.titel||''))+'</strong>'+zweit+'</span>'
    +rechts+'</button>'+(o.info||'')+'</div>';
}
function navSearchAbschnitt(titel,inhalt){
  if(!inhalt)return '';
  return '<div class="nav-search-summary">'+esc(titel)+'</div>'+inhalt;
}
/* Laufnummer gegen Wettlauf: eine langsame Antwort zu einer aelteren Eingabe darf die aktuelle
   Trefferliste nicht ueberschreiben. */
let navSearchLauf=0;
let navFaelleCache={zeit:0,liste:[]};

function renderNavSearch(nav,query,forStart=false){
  const results=nav.querySelector('[data-nav-search-results]'),groups=nav.querySelector('.nav-groups-root'),clear=nav.querySelector('[data-nav-search-clear]');
  const q=String(query||'').trim();
  clear?.classList.toggle('hidden',!q);
  if(!q){navSearchLauf++;results?.classList.add('hidden');if(results)results.innerHTML='';groups?.classList.remove('hidden');return}
  groups?.classList.add('hidden');results?.classList.remove('hidden');
  if(!results)return;
  const lauf=++navSearchLauf;
  /* KI-Modus: "@ki <Frage>" - beantwortet die Frage aus den Dateien des Falls, mit Quellen. */
  if(/^@ki\b/i.test(q)){
    const frage=q.replace(/^@ki\b[:\s]*/i,'').trim();
    if(!frage){results.innerHTML='<div class="nav-search-empty">Frage nach <strong>@ki</strong> eingeben, z. B. <em>@ki Wann läuft der Mietvertrag aus?</em></div>';return}
    results.innerHTML='<div class="nav-search-summary">KI-Suche</div><div class="nav-search-empty">Durchsucht die Dateien und formuliert eine Antwort …</div>';
    navSearchKi(nav,frage,lauf);
    return;
  }
  const hits=REPORTS.map(r=>({r,score:scoreNavDocument(r,q)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.r.title.localeCompare(b.r.title,'de')).slice(0,12);
  /* Kein frueher Ausstieg mehr: auch ohne Modultreffer koennen Faelle/Dateien folgen. */
  const modulHtml=hits.map(({r})=>{
    const group=REPORT_GROUPS.find(g=>g.id===r.group)?.title||'';
    return navHitHTML({titel:r.title,unter:group,icon:r.icon,rechts:reportCompletion(r.id)+'%',
      aktiv:currentReport===r.id,attr:'data-report="'+r.id+'"',
      info:'<button type="button" class="nav-doc-info" data-doc-info="'+r.id+'" title="Infos zum Dokument">ⓘ</button>'});
  }).join('');
  results.innerHTML=navSearchAbschnitt(hits.length?('Dokumentvorlagen ('+hits.length+')'):'',modulHtml)
    +'<div data-nav-search-extra><div class="nav-search-empty">Fälle und Dateien werden gesucht …</div></div>';
  navSearchExtras(nav,q,lauf);
  return;
}

function wireNavSearch(nav,forStart=false){
  const input=nav?.querySelector('[data-nav-search]'),clear=nav?.querySelector('[data-nav-search-clear]');if(!input)return;
  input.addEventListener('input',()=>renderNavSearch(nav,input.value,forStart));
  input.addEventListener('keydown',e=>{if(e.key==='Escape'){input.value='';renderNavSearch(nav,'',forStart);input.blur()}else if(e.key==='Enter'){const first=nav.querySelector('[data-nav-search-results] [data-report],[data-nav-search-results] [data-nav-case],[data-nav-search-results] [data-nav-file]');if(first){e.preventDefault();first.click()}}});
  /* Fall- und Dateitreffer (2026-07-26): delegiert, weil die Zeilen asynchron nachwachsen. */
  nav.addEventListener('click',ev=>{
    const fall=ev.target&&ev.target.closest&&ev.target.closest('[data-nav-case]');
    if(fall){
      ev.preventDefault();
      const id=fall.getAttribute('data-nav-case'),label=fall.getAttribute('data-nav-case-label')||'';
      try{
        if(window.__onlineCaseSync&&typeof window.__onlineCaseSync.open==='function')window.__onlineCaseSync.open(id,label);
        else if(typeof window.switchToCase==='function')window.switchToCase(id);
      }catch(_e){}
      return;
    }
    const datei=ev.target&&ev.target.closest&&ev.target.closest('[data-nav-file]');
    if(datei){
      ev.preventDefault();
      try{
        if(typeof window.openDokumenteModal==='function')window.openDokumenteModal();
        const id=datei.getAttribute('data-nav-file');
        setTimeout(()=>{try{if(window.__dok&&typeof window.__dok.oeffne==='function')window.__dok.oeffne(id);}catch(_e){}},400);
      }catch(_e){}
    }
  });
  clear?.addEventListener('click',()=>{input.value='';renderNavSearch(nav,'',forStart);input.focus()});
}
/* Faelle und Dateien nachladen. Bewusst NACH der synchronen Modulanzeige, damit die Suche sich
   beim Tippen nicht traege anfuehlt. Fehler einzelner Quellen duerfen die Liste nicht leeren. */
async function navSearchExtras(nav,q,lauf){
  const results=nav.querySelector('[data-nav-search-results]');
  if(!results)return;
  const nq=normalizeNavSearchText(q);
  let faelle=[],dateien=[],hinweis='';
  /* --- Faelle (respektiert die Fallrechte, weil /api/cases seit 2026-07-26 filtert) --- */
  try{
    if(window.__demoModus){
      /* Vorführung: dieselbe Fallsuche, gespeist aus der RAM-Registry (Öffnen läuft über die
         umgehängte __onlineCaseSync.open-Brücke, s. demoBoot). */
      faelle=(window.caseRegistry||[]).map(r=>({id:r.id,label:r.label,fileNumber:r.fileNumber||''})).filter(c=>{
        const heu=normalizeNavSearchText([c.label,c.fileNumber].filter(Boolean).join(' '));
        return heu.includes(nq);
      }).slice(0,8);
    }else if(window.__appMode==='online'){
      const jetzt=Date.now();
      if(jetzt-navFaelleCache.zeit>60000){
        const r=await fetch('/api/cases',{credentials:'same-origin'});
        if(r.ok){navFaelleCache={zeit:jetzt,liste:((await r.json()).cases)||[]};}
      }
      faelle=navFaelleCache.liste.filter(c=>{
        const heu=normalizeNavSearchText([c.label,c.fileNumber].filter(Boolean).join(' '));
        return heu.includes(nq);
      }).slice(0,8);
    }
  }catch(_e){/* Fallliste ist optional */}
  /* --- Dateien (FTS5-Volltext des Dokumentenspeichers) --- */
  try{
    /* Demo: seit der Explorer-Attrappe gibt es Beispieldateien - die Namenssuche beantwortet
       __dokDemoFetch. Der frühere Satz „keine Falldateien hinterlegt" widersprach dem
       Explorer daneben (adversariale Prüfrunde 30.08.). */
    if(window.__wieOnline()){
      const cid=String(window.__activeServerCaseId||'');
      const rufe=[fetch('/api/documents/search?area=office&q='+encodeURIComponent(q)+'&limit=6',{credentials:'same-origin'})];
      if(cid)rufe.unshift(fetch('/api/documents/search?area=case&caseId='+encodeURIComponent(cid)+'&q='+encodeURIComponent(q)+'&limit=8',{credentials:'same-origin'}));
      const antworten=await Promise.all(rufe.map(p=>p.then(r=>r.ok?r.json():null).catch(()=>null)));
      const gesehen=new Set();
      for(const a of antworten){
        if(!a)continue;
        const namensTreffer=(a.nameHits||[]);
        const textTreffer=(a.hits||[]).map(x=>Object.assign({},x.file,{__seite:x.page,__schnipsel:x.snippet}));
        for(const h of namensTreffer.concat(textTreffer)){
          if(!h||!h.id||gesehen.has(h.id))continue;
          gesehen.add(h.id);
          dateien.push(h);
        }
      }
      dateien=dateien.slice(0,10);
      const wartend=(antworten.find(a=>a&&(a.skipped||[]).length)||{}).skipped||[];
      if(wartend.length)hinweis='<div class="nav-search-empty">'+wartend.length+' Datei(en) noch ohne Texterkennung - deren Inhalt ist noch nicht durchsuchbar.</div>';
    }
  }catch(_e){/* Dateisuche ist optional */}
  if(lauf!==navSearchLauf)return;                 /* Eingabe hat sich weiterbewegt */
  const ziel=results.querySelector('[data-nav-search-extra]');
  if(!ziel)return;
  const fHtml=faelle.map(c=>navHitHTML({titel:c.label||'Fall',unter:c.fileNumber?('Az. '+c.fileNumber):'',
    icon:'📁',attr:'data-nav-case="'+escAttr(c.id)+'" data-nav-case-label="'+escAttr(c.label||'')+'"'})).join('');
  const dHtml=dateien.map(d=>navHitHTML({titel:d.name||'Datei',
    unter:(d.__seite?('Seite '+d.__seite+' · '):'')+(d.__schnipsel?String(d.__schnipsel).replace(/\[\[|\]\]/g,'').slice(0,70):(d.folderName||'Datei-Explorer')),
    icon:'📄',attr:'data-nav-file="'+escAttr(d.id)+'"'})).join('');
  const leer=!fHtml&&!dHtml&&!results.querySelector('[data-report]');
  ziel.innerHTML=navSearchAbschnitt(faelle.length?('Fälle ('+faelle.length+')'):'',fHtml)
    +navSearchAbschnitt(dateien.length?('Dateien ('+dateien.length+')'):'',dHtml)
    +hinweis
    +(leer?'<div class="nav-search-empty">Nichts gefunden.<br>Mit <strong>@ki</strong> davor kannst du auch in natürlicher Sprache fragen.</div>':'');
}

/* Standardtext des Suchleisten-Prompts. Wie bei DOK_SUCHE_STD eine Modulkonstante, die per
   __aiTplReg registriert wird - AI_PROMPT_DEFAULTS wird fuer diese Prompts NICHT verwendet. */
const NAV_KI_STD='Du beantwortest die Frage einer rechtlichen Betreuerin oder eines rechtlichen Betreuers AUSSCHLIESSLICH aus den mitgelieferten Textauszügen der Falldateien. '
  +'Antworte knapp, sachlich und auf Deutsch, in höchstens fünf Sätzen. Nenne konkrete Daten, Beträge und Fristen wörtlich, wie sie im Text stehen. '
  +'Wenn die Auszüge die Frage nicht beantworten, sage das ausdrücklich und rate NICHT. Führe in "quellen" nur Dateien und Seiten auf, aus denen du tatsächlich zitiert hast.';

/* Demo-Modus (Nutzerentscheid 30.08.2026): Die Vorführung zeigt den Online-Modus - die
   KI-Suche antwortet dort aus vorbereiteten Antworten zu den fünf Demofällen, ganz ohne
   Server und ohne echte KI-Verbindung. Jede Antwort ist als Vorführ-Antwort gekennzeichnet. */
function navKiDemoAntwort(frage){
  const f=String(frage||'').toLowerCase();
  const faelle=[
    [/jahresbericht|bericht|frist|gericht/,'Für Margarete Auerbach hat das Amtsgericht Musterstadt an den Jahresbericht nebst Rechnungslegung erinnert (Az. 7 XVII 214/19); die Frist steht im Gerichtsschreiben im Postfach. Für Halina Nowak liegt bereits eine Eingangsbestätigung ohne Beanstandungen vor.',[['Erinnerung_Jahresbericht_Auerbach.pdf',1],['Eingangsbestaetigung_Nowak.pdf',1]]],
    [/miete|nebenkosten|wohnung|vermieter/,'Halina Nowak hat nach der Nebenkostenabrechnung gefragt - die Nachzahlung erscheint ihr hoch. Die Wohnbau Musterstadt eG bietet eine Belegeinsicht in ihrer Geschäftsstelle an; ein gemeinsamer Termin zur Durchsicht ist bereits angefragt. Die Miete beträgt laut Intervall-Zahlung 612,00 Euro monatlich.',[['Nebenkostenabrechnung_Nowak.pdf',2]]],
    [/medik|depot|arzt|gesundheit|therapie/,'Emre Kilic erhält seine Depotmedikation in der Gemeinschaftspraxis Dr. Steinbach; der nächste Termin ist bestätigt, die ambulante Soziotherapie bewilligt. Für Dieter Rothenberg wird die Vitamin-B-Substitution nach gebesserten Laborwerten drei Monate fortgesetzt.',[['Terminbestaetigung_Kilic.pdf',1],['Laborbericht_Rothenberg.pdf',1]]],
    [/konto|kontostand|saldo|geld|bank|verm/,'Die Betreuungskonten führen aktuell etwa folgende Salden: Auerbach rund 12.408 Euro, Weidmann rund 3.541 Euro, Nowak rund 2.197 Euro, Rothenberg rund 918 Euro und Kilic rund 413 Euro. Details und Umsätze zeigt das Banking-Modul.',[['Kontoauszug_Auerbach.pdf',1]]],
    [/rothenberg|wohnform|wohngruppe|gesamtplan/,'Dieter Rothenberg lebt im Wohnverbund Am Lindenhof und nimmt zuverlässig am Alltagstraining teil. Das Sozialamt lädt zur Gesamtplankonferenz; die Teilnahme ist bestätigt. Der Beschluss über die Verlängerung der Betreuung liegt in der Fallakte.',[['Beschluss_Verlaengerung.pdf',1]]]
  ];
  const treffer=faelle.find(e=>e[0].test(f));
  const antwort=treffer?treffer[1]:'Die KI-Suche beantwortet Fragen aus den Falldateien. In der Vorführung stehen vorbereitete Antworten zu Beispielthemen bereit - fragen Sie etwa nach dem Jahresbericht, der Nebenkostenabrechnung, der Medikation oder den Kontoständen.';
  const quellen=(treffer?treffer[2]:[]).map(x=>'<li>'+esc(x[0])+' · Seite '+x[1]+'</li>').join('');
  return '<div class="nav-search-kiantwort" style="padding:10px 12px;line-height:1.5;font-size:13px">'
    +esc(antwort)
    +(quellen?('<div style="margin-top:8px;color:#7b8b99;font-size:11.5px">Quellen:<ul style="margin:4px 0 0 16px;padding:0">'+quellen+'</ul></div>'):'')
    +'<div style="margin-top:8px;color:#8a97a1;font-size:11px">Vorführbetrieb: vorbereitete Antwort ohne echte KI-Verbindung.</div>'
    +'</div>';
}
/* @ki: Frage in natuerlicher Sprache. Nutzt dieselbe Mechanik wie die Dokumentensuche -
   Volltextfundstellen holen, an die KI geben, Antwort MIT Quellen anzeigen. */
async function navSearchKi(nav,frage,lauf){
  const results=nav.querySelector('[data-nav-search-results]');
  if(!results)return;
  const zeige=(html)=>{if(lauf===navSearchLauf&&results)results.innerHTML='<div class="nav-search-summary">KI-Suche</div>'+html;};
  try{
    if(window.__demoModus){zeige(navKiDemoAntwort(frage));return}
    if(window.__appMode!=='online'){zeige('<div class="nav-search-empty">Die KI-Suche steht nur im Online-Modus zur Verfügung.</div>');return}
    if(typeof providerCall!=='function'){zeige('<div class="nav-search-empty">Der KI-Baustein ist nicht geladen.</div>');return}
    /* Echte Pruefung statt 'if(!c)': ensureAIConfig liefert immer ein Objekt, der alte Zweig war tot. */
    if(!(window.__aiVerbindungBereit?window.__aiVerbindungBereit():true)){zeige('<div class="nav-search-empty">Keine KI-Verbindung eingerichtet - die Einrichtung wurde geöffnet.</div>');return}
    const c=(typeof ensureAIConfig==='function')?ensureAIConfig():null;
    const cid=String(window.__activeServerCaseId||'');
    const url='/api/documents/search?'+(cid?('area=case&caseId='+encodeURIComponent(cid)):'area=office')
      +'&q='+encodeURIComponent(frage)+'&voll=1&limit=30';
    const r=await fetch(url,{credentials:'same-origin'});
    const s=r.ok?await r.json():null;
    const treffer=(s&&s.hits)||[];
    if(!treffer.length){zeige('<div class="nav-search-empty">In den Dateien wurde nichts Passendes gefunden.</div>');return}
    const teile=treffer.slice(0,8).map(h=>'--- '+((h.file&&h.file.name)||'Datei')+' (Seite '+(h.page||1)+') ---\n'+String(h.text||h.snippet||'').slice(0,3500));
    const kopf=(window.__aiTplReg?window.__aiTplReg('search.sidebar',NAV_KI_STD):NAV_KI_STD)||NAV_KI_STD;
    const prompt=kopf+'\n\nFRAGE:\n'+frage+'\n\nTEXTAUSZÜGE:\n'+teile.join('\n\n');
    const schema={type:'object',additionalProperties:false,required:['antwort','quellen'],properties:{
      antwort:{type:'string'},
      quellen:{type:'array',items:{type:'object',additionalProperties:false,required:['datei','seite'],
        properties:{datei:{type:'string'},seite:{type:'integer'}}}}}};
    window.__aiModuleKey='navSuche';
    const obj=await providerCall(prompt,schema,c,[]);
    if(lauf!==navSearchLauf)return;
    const quellen=((obj&&obj.quellen)||[]).map(x=>'<li>'+esc(String(x.datei||''))+(x.seite?(' · Seite '+esc(String(x.seite))):'')+'</li>').join('');
    zeige('<div class="nav-search-kiantwort" style="padding:10px 12px;line-height:1.5;font-size:13px">'
      +esc(String((obj&&obj.antwort)||'Keine Antwort erhalten.')).replace(/\n/g,'<br>')
      +(quellen?('<div style="margin-top:8px;color:#7b8b99;font-size:11.5px">Quellen:<ul style="margin:4px 0 0 16px;padding:0">'+quellen+'</ul></div>'):'')
      +'</div>');
  }catch(e){
    zeige('<div class="nav-search-empty">KI-Suche fehlgeschlagen: '+esc(String((e&&e.message)||e)).slice(0,200)+'</div>');
  }
}

function buildNav(){
  const nav=document.getElementById('nav');
  nav.innerHTML=`${navSearchHTML()}<div class="nav-label">Falldaten</div><button type="button" onclick="window.openDashboard()"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg></span><span>Dashboard</span></button><button type="button" data-go-start><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span><span>Stammdaten</span></button><button type="button" onclick="openCaseChat()"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></span><span>KI-Fallbesprechung</span></button><div class="nav-label">Dokumente</div><div class="nav-groups-root">`+navGroupsHTML(currentReport,false)+`</div>`;
  wireNavContainer(nav,false);wireNavSearch(nav,false);
  const home=nav.querySelector('[data-go-start]');if(home)home.addEventListener('click',goStart);
  updateNavStatus();
}
function buildStartNav(){
  const nav=document.getElementById('startNav'),start=document.getElementById('startPage'),sidebar=document.getElementById('startSidebar'),hasCase=caseHasData();
  // Nutzerwunsch Runde 17 (Reinladeassistent, nur Lokal-Modus): statt nach dem ersten erfolgreichen
  // Stammdaten-/Datensicherungs-Import sofort auf die volle Ansicht (Sidebar-Navigation, Dokumente)
  // zu wechseln, bleibt die Anwendung auf der reduzierten "1. Dateien einlesen"-Ansicht, bis der
  // Nutzer explizit "Weiter" klickt (window.__startWizardNext). Betrifft NUR den Fall, dass die
  // Sitzung tatsaechlich leer gestartet ist (kein Fall aus localStorage wiederhergestellt, siehe
  // window.__startWizardHadCaseAtBoot) - ein bereits vorhandener Fall erscheint weiterhin sofort in
  // der vollen Ansicht. Im Online-Modus (kein "1. Dateien einlesen"-Assistent, Fallwechsel ueber
  // Falladministration) gilt unveraendert das alte Verhalten, um dortige Ablaeufe nicht zu stoeren.
  const isLocalMode=!window.__wieOnline();
  const wizardApplies=isLocalMode&&!window.__startWizardHadCaseAtBoot;
  // Nicht strikt an caseHasData() (= ausgefuellter Name/Aktenzeichen) koppeln - bei einem
  // Mehrfall-Import kann der zuletzt aktive Fall durchaus noch ohne Namen dastehen, waere sonst
  // trotz erfolgreichem "Weiter"-Klick weiterhin auf der reduzierten Ansicht gefangen. Siehe
  // startWizardReady() (gleiche Signal-Definition wie fuer den "Weiter"-Button selbst).
  const revealSignal=typeof startWizardReady==='function'?startWizardReady():hasCase;
  const reveal=wizardApplies?(revealSignal&&!!window.__startWizardConfirmed):hasCase;
  if(start)start.classList.toggle('no-case',!reveal);
  // Die Sidebar bleibt jetzt IMMER im DOM (nicht mehr per hidden-Attribut entfernt) - ohne Fall
  // reduziert sie sich per CSS (siehe v165-nocase-usermenu-fix) auf eine schlanke Leiste mit nur
  // dem Nutzer-Menü, damit ein Logout auch ohne geladenen Fall moeglich bleibt.
  if(sidebar){sidebar.hidden=false;sidebar.removeAttribute('aria-hidden')}
  if(typeof updateStartImportRowState==='function')updateStartImportRowState();
  if(!nav)return;syncStartBrand();
  if(!reveal){nav.innerHTML='';const n=document.getElementById('startMiniName');if(n)n.textContent='';const m=document.getElementById('startMiniMeta');if(m)m.textContent='';return}
  // Bugfund: #startMiniName/#startMiniMeta werden normalerweise von updateCaseHeader() gesetzt, das am
  // eigenen Ende buildStartNav() aufruft - wird buildStartNav() aber waehrend !reveal aufgerufen (z. B.
  // bei jedem Import waehrend des Reinladeassistenten-Schritts "1. Dateien einlesen"), setzt der obige
  // Zweig beide Felder sofort wieder auf ''. Wechselt reveal anschliessend ueber einen ANDEREN Aufrufer
  // als updateCaseHeader() auf true (z. B. ein Import-Pfad, der buildStartNav() direkt statt
  // updateCaseHeader() aufruft - etwa die eigenstaendige Buerorganisation-Dateiauswahl, die mit
  // Stammdaten/der Kopfzeile gar nichts zu tun hat), blieb die Kopfzeile trotz vollstaendig sichtbarer
  // Navigation dauerhaft leer (vom Nutzer per Screenshot bestaetigt, auch nach dem expliziten
  // "Weiter"-Klick). Hier direkt in buildStartNav() selbst nachgezogen statt sich auf einen bestimmten
  // Aufrufer zu verlassen - sobald reveal=true ist, MUSS die Kopfzeile immer mit der Navigation
  // konsistent sein, unabhaengig davon, wer buildStartNav() ausgeloest hat.
  {
    const birthForMini=String(state.caseData.person.birthDate||'').trim();
    const nameBaseForMini=fullName()||'Unbenannter Fall';
    const nameForMini=birthForMini?`${nameBaseForMini} (*${birthForMini})`:nameBaseForMini;
    // Az. + "seit" teilen sich eine Zeile (identisch zu updateCaseHeader).
    const azSeitForMini=[state.caseData.care.fileNumber?`Az. ${state.caseData.care.fileNumber}`:'',state.caseData.care.startDate?`seit ${state.caseData.care.startDate}`:''].filter(Boolean).map(esc).join(' · ');
    const metaForMini=[state.caseData.care.courtName?esc(state.caseData.care.courtName):'',azSeitForMini].filter(Boolean).join('<br>');
    const nForMini=document.getElementById('startMiniName');if(nForMini)nForMini.textContent=nameForMini;
    const mForMini=document.getElementById('startMiniMeta');if(mForMini)mForMini.innerHTML=metaForMini;
  }
  state.ui=state.ui||{};state.ui.navGroups=state.ui.navGroups||{};REPORT_GROUPS.forEach(g=>state.ui.navGroups[g.id]=true);
  nav.innerHTML=`${navSearchHTML()}<div class="nav-label">Falldaten</div><button type="button" onclick="window.openDashboard()"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg></span><span>Dashboard</span></button><button class="active" type="button" data-go-start><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></span><span>Stammdaten</span></button><button type="button" onclick="openCaseChat()"><span class="nav-icon-svg"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg></span><span>KI-Fallbesprechung</span></button><div class="nav-label">Dokumente</div><div class="nav-groups-root">`+navGroupsHTML('',true)+`</div>`;
  wireNavContainer(nav,true);wireNavSearch(nav,true);
  const home=nav.querySelector('[data-go-start]');if(home)home.addEventListener('click',goStart);
}
function openReportFromStart(id){
  if(!caseHasData()){toast('Bitte zuerst Stammdaten laden.');return}
  currentReport=id;setOnlyActiveNavGroup(id);saveState();enterWorkspace();
}
function updateNavStatus(){if(!document.getElementById('nav'))return;REPORTS.forEach(r=>{const btn=document.querySelector(`[data-report="${r.id}"]`);if(!btn)return;btn.querySelector('.status-dot').textContent=`${reportCompletion(r.id)}%`})}
function reportCompletion(id){const fields=allSchemaFields(id).filter(f=>f.required),filled=fields.filter(f=>!isEmpty(getReportValue(f.id,id))).length;return fields.length?Math.round(filled/fields.length*100):0}
function openReport(id){if(!REPORTS.some(r=>r.id===id))return;currentReport=id;ensureState();seedReport(id);setOnlyActiveNavGroup(id);saveState();buildNav();document.querySelectorAll('[data-report]').forEach(b=>b.classList.toggle('active',b.dataset.report===id));const topTitle=document.getElementById('topTitle');if(topTitle)topTitle.textContent=REPORTS.find(r=>r.id===id)?.title||id;renderReport()}
function allSchemaFields(id){return (SCHEMAS[id]?.sections||[]).flatMap(s=>s.fields)}
function schemaField(id,reportId=currentReport){return allSchemaFields(reportId).find(f=>f.id===id)}

function renderReport(){if(window.__accountingMobile?.beforeRender())return;const def=REPORTS.find(r=>r.id===currentReport),report=state.reports[currentReport];const issues=validateReport(currentReport);document.getElementById('reportContainer').innerHTML=`<article class="paper" id="printArea">${renderReportHeader(def,report)}${renderIssues(issues)}${SCHEMAS[currentReport].sections.map(s=>renderSection(s)).join('')}${renderSignature()}</article>`;bindReportInputs();if(currentReport==='accounting')updateAccountingTotals();if(currentReport==='remuneration')updateRemuneration();}
/* Briefkopf-Editor P3 (06.09.2026): Absenderzeile und Bürokasten des Bildschirmkopfs kommen aus der
   Briefkopf-Karte (Helfer im Block unified-document-print-layout-v230); Rückfall = bisheriges Markup.
   Die drei Empfänger-Wrapper (Adressbuch, Export, manuell) rufen dieselben Helfer. */
function bkSenderLineHTML(){try{if(typeof window.__briefkopfSenderLineHTML==='function'){const s=window.__briefkopfSenderLineHTML({reportId:currentReport});if(s)return s}}catch(_e){}return `${esc(OFFICE.name)} · ${esc(OFFICE.address)}`}
function bkReportBoxHTML(c,p){try{if(typeof window.__briefkopfReportBoxHTML==='function')return window.__briefkopfReportBoxHTML(c,p)}catch(_e){}return `<div class="office-box"><div class="box"><strong>${esc(OFFICE.name)}</strong><br>${esc(OFFICE.address)}<br>${esc(OFFICE.phone)} · ${esc(OFFICE.email)}<br><br><strong>Az.:</strong> ${esc((c||{}).fileNumber||'')}<br><strong>Betreuung:</strong> ${esc(fullName())}<br><strong>geb.:</strong> ${esc((p||{}).birthDate||'')}</div></div>`}
function renderReportHeader(def,report){const c=state.caseData.care,p=state.caseData.person;return `<div class="report-head"><div class="letter-address"><div class="sender-line">${bkSenderLineHTML()}</div><div class="recipient"><input data-casebind="care.courtName" value="${escAttr(c.courtName||'')}" placeholder="Amtsgericht / Betreuungsgericht"><input data-casebind="care.courtStreet" value="${escAttr(c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''))}" placeholder="Straße / Postfach"><input data-casebind="care.courtPostalCity" value="${escAttr([c.courtPostal,c.courtCity].filter(Boolean).join(' '))}" placeholder="PLZ Ort"></div></div>${bkReportBoxHTML(c,p)}</div><h1 class="report-title">${esc(def.title)}</h1>${def.id==='free_document'||def.id==='care_application_person'||def.id==='care_application_zepp'||def.id==='care_change_person'||def.id==='care_change_zepp'||def.id==='letter_care_notice'||def.title==='Freidokument'?'':`<div class="report-subtitle">Berichtszeitraum: <input class="inline-period" data-meta="periodFrom" value="${escAttr(report.meta.periodFrom||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"> bis <input class="inline-period" data-meta="periodTo" value="${escAttr(report.meta.periodTo||'')}" placeholder="TT.MM.JJJJ" style="width:92px;border:0;border-bottom:1px solid #667;background:transparent;text-align:center"></div>`}`}
function renderIssues(issues){
  if(currentReport==='accounting'&&typeof window.accRunPlausibility==='function'){
    let accountingIssues=[];try{accountingIssues=window.accRunPlausibility(false)||[]}catch(_){accountingIssues=[]}
    const bad=accountingIssues.filter(x=>x.severity==='bad').length, warn=accountingIssues.filter(x=>x.severity==='warn').length, info=accountingIssues.filter(x=>x.severity==='info').length;
    const generic=Array.isArray(issues)?issues:[], total=accountingIssues.length+generic.length;
    if(total){
      const cls=(bad||generic.length)?'bad':'warn';
      const parts=[];if(bad)parts.push(`${bad} Fehler`);if(warn)parts.push(`${warn} Warnungen`);if(info)parts.push(`${info} Hinweise`);if(generic.length)parts.push(`${generic.length} allgemeine Prüfhinweise`);
      return `<div class="issues no-print ${cls}"><h3>Plausibilitätsprüfung: ${total} Prüfhinweis(e)</h3><p>${esc(parts.join(' · '))}</p><ul><li><span class="issue-link" onclick="if(window.accStep)window.accStep(6)">Gebündelte Details in Schritt 6 „Prüfung & Ausgabe“ anzeigen</span></li></ul></div>`;
    }
    return `<div class="issues no-print ok"><h3>Plausibilitätsprüfung ohne Auffälligkeiten</h3>Alle Pflichtfelder, Kontensalden, Buchungen und Belegzuordnungen sind derzeit plausibel.</div>`;
  }
  return `<div class="issues no-print ${issues.length?'':'ok'}"><h3>${issues.length?`${issues.length} Prüfhinweis(e)`:'Plausibilitätsprüfung ohne Auffälligkeiten'}</h3>${issues.length?`<ul>${issues.map(x=>`<li><span class="issue-link" onclick="focusField('${x.id}')">${esc(x.message)}</span></li>`).join('')}</ul>`:'Alle Pflichtfelder und grundlegenden Abhängigkeiten sind derzeit plausibel.'}</div>`
}
function renderSection(s){return `<section class="section"><h2>${esc(s.title)}</h2><div class="section-body"><div class="field-grid">${s.fields.map(renderField).join('')}</div></div></section>`}
function fieldSupportsPromptNotes(f){return f.promptNotes!==false&&(f.type==='textarea'||!!f.ai)}
function renderAssetTable(f,v){const rows=Array.isArray(v)?v:[];return `<table class="data-table"><thead><tr><th>Art</th><th>Kategorie / Details</th><th>Institut</th><th>Betrag EUR</th><th class="no-print"></th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td><select data-table="${f.id}" data-row="${i}" data-col="type" onchange="updateTableCell(this);renderReport()"><option ${r.type==='Vermögen'?'selected':''}>Vermögen</option><option ${r.type==='Schuld'?'selected':''}>Schuld</option></select></td><td><input data-combo="${r.type==='Schuld'?'vaDebtCats':'vaAssetCats'}" autocomplete="off" data-table="${f.id}" data-row="${i}" data-col="category" value="${escAttr([r.category,r.details].filter(Boolean).join(' - '))}"></td><td><input data-combo="sd_institution" autocomplete="off" data-table="${f.id}" data-row="${i}" data-col="institution" value="${escAttr(r.institution||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="amount" value="${escAttr(r.amount||'')}"></td><td class="no-print"><button type="button" onclick="removeTableRow('${f.id}',${i})">×</button></td></tr>`).join('')}</tbody></table><div class="table-actions no-print"><button type="button" onclick="addTableRow('${f.id}',{type:'Vermögen',category:'',institution:'',amount:''})">Zeile ergänzen</button></div><div class="calc-box"><span>Vermögen: ${money(sum(rows.filter(x=>x.type!=='Schuld').map(x=>x.amount)))}</span><span>Schulden: ${money(sum(rows.filter(x=>x.type==='Schuld').map(x=>x.amount)))}</span></div>`}
function renderIncomeTable(f,v){const rows=Array.isArray(v)?v:[];return `<table class="data-table"><thead><tr><th>Art der Einkünfte</th><th>Auszahlende Stelle</th><th>monatlich EUR</th><th class="no-print"></th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td><input data-combo="luIncomeCats" autocomplete="off" data-table="${f.id}" data-row="${i}" data-col="type" value="${escAttr(r.type||'')}"></td><td><input data-combo="sd_institution" autocomplete="off" data-table="${f.id}" data-row="${i}" data-col="provider" value="${escAttr(r.provider||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="amount" value="${escAttr(r.amount||'')}"></td><td class="no-print"><button type="button" onclick="removeTableRow('${f.id}',${i})">×</button></td></tr>`).join('')}</tbody></table><div class="table-actions no-print"><button type="button" onclick="addTableRow('${f.id}',{type:'',provider:'',amount:''})">Zeile ergänzen</button></div><div class="calc-box"><span>Monatliche Summe: ${money(sum(rows.map(x=>x.amount)))}</span></div>`}
function renderAssetComparison(f,v){const rows=Array.isArray(v)?v:[];return `<table class="data-table"><thead><tr><th>Vermögensart</th><th>zu Beginn EUR</th><th>am Ende EUR</th><th class="no-print"></th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td><input data-combo="vaAssetCats" autocomplete="off" data-table="${f.id}" data-row="${i}" data-col="category" value="${escAttr(r.category||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="begin" value="${escAttr(r.begin||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="end" value="${escAttr(r.end||'')}"></td><td class="no-print"><button type="button" onclick="removeTableRow('${f.id}',${i})">×</button></td></tr>`).join('')}</tbody></table><div class="table-actions no-print"><button type="button" onclick="addTableRow('${f.id}',{category:'',begin:'',end:''})">Vermögensart ergänzen</button></div><div id="accountingTotals" class="calc-box"></div>`}
function renderTransactions(f,v){const rows=Array.isArray(v)?v:[];const nextNumber=rows.length+1;return `<table class="data-table"><thead><tr><th>Beleg-Nr.</th><th>Datum</th><th>Bezeichnung / Einzahler / Empfänger</th><th>Einnahme EUR</th><th>Ausgabe EUR</th><th class="no-print"></th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td><input data-table="${f.id}" data-row="${i}" data-col="number" value="${escAttr(r.number||'')}"></td><td><input data-table="${f.id}" data-row="${i}" data-col="date" value="${escAttr(r.date||'')}"></td><td><input data-table="${f.id}" data-row="${i}" data-col="description" value="${escAttr(r.description||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="income" value="${escAttr(r.income||'')}"></td><td><input type="number" step="0.01" data-table="${f.id}" data-row="${i}" data-col="expense" value="${escAttr(r.expense||'')}"></td><td class="no-print"><button type="button" onclick="removeTableRow('${f.id}',${i})">×</button></td></tr>`).join('')}</tbody></table><div class="table-actions no-print"><button type="button" onclick="addTableRow('${f.id}',{number:${nextNumber},date:'',description:'',income:'',expense:''})">Buchungszeile ergänzen</button></div><div id="transactionTotals" class="calc-box"></div>`}
const OFFICIAL_STRUCTURED_TABLES={
  household:{maxRows:7,addLabel:'Person ergänzen',columns:[
    {key:'firstName',label:'Vorname',type:'text'},{key:'lastName',label:'Nachname',type:'text'},{key:'birthDate',label:'Geburtsdatum',type:'date'},{key:'relationship',label:'Verwandtschaftsverhältnis',type:'text'}
  ]},
  employment:{maxRows:4,addLabel:'Beschäftigung ergänzen',columns:[
    {key:'person',label:'Name der Person',type:'text'},{key:'employer',label:'Arbeitgeber/in',type:'text'},{key:'amount',label:'monatlich EUR',type:'number'}
  ]},
  deductions:{maxRows:4,addLabel:'Absetzung ergänzen',columns:[
    {key:'person',label:'Name der Person',type:'text'},{key:'type',label:'Art der Absetzung',type:'text'},{key:'amount',label:'monatlich EUR',type:'number'},{key:'changeDate',label:'Tag der Änderung',type:'date'}
  ]},
  allowances:{maxRows:2,addLabel:'Tätigkeit ergänzen',columns:[
    {key:'person',label:'Name der Person',type:'text'},{key:'activity',label:'Art der Tätigkeit',type:'text'},{key:'paymentDate',label:'Zahlungseingang',type:'date'}
  ]},
  socialIncome:{maxRows:4,addLabel:'Sozialleistung ergänzen',columns:[
    {key:'person',label:'Name der Person',type:'text'},{key:'incomeType',label:'Leistungs-/Einkommensart',type:'text',combo:'luIncomeCats'},{key:'provider',label:'Auszahlende Stelle',type:'text',combo:'sd_institution'},{key:'amount',label:'monatlich EUR',type:'number'}
  ]},
  unreportedChanges:{maxRows:4,addLabel:'Änderung ergänzen',columns:[
    {key:'person',label:'Name der Person',type:'text'},{key:'changeType',label:'Art der Änderung',type:'text'},{key:'changeDate',label:'Tag der Änderung',type:'date'}
  ]},
  kgCurrentChildren:{maxRows:5,addLabel:'Kind ergänzen',columns:[
    {key:'name',label:'Vorname / abweichender Familienname',type:'text'},{key:'birthDate',label:'Geburtsdatum',type:'date'},{key:'gender',label:'Geschlecht',type:'text',combo:'sd_geschlecht'},{key:'familyOffice',label:'Familienkasse / Kindergeldnummer',type:'text'}
  ]},
  kgOtherChildren:{maxRows:4,addLabel:'Kind ergänzen',columns:[
    {key:'name',label:'Vorname / abweichender Familienname',type:'text'},{key:'birthDate',label:'Geburtsdatum',type:'date'},{key:'gender',label:'Geschlecht',type:'text',combo:'sd_geschlecht'},{key:'recipient',label:'Kindergeldbeziehende Person',type:'text'},{key:'familyOffice',label:'Familienkasse / Kindergeldnummer',type:'text'}
  ]}
};
function parseLegacyOfficialTable(value,def){
  const lines=String(value||'').split(/\r?\n+/).map(x=>x.trim()).filter(Boolean),cols=def?.columns||[];
  return lines.map(line=>{const parts=line.split(/\s*[;|]\s*/);const row={};cols.forEach((c,i)=>row[c.key]=parts[i]||'');row._legacy=true;return row});
}
function officialStructuredRows(value,def){if(Array.isArray(value))return value;if(typeof value==='string'&&value.trim())return parseLegacyOfficialTable(value,def);return []}
function officialTableControl(fieldId,rowIndex,col,row){
  const type=col.type||'text',value=row?.[col.key]??'',step=type==='number'?' step="0.01"':'';
  return `<input type="${type}"${step}${col.combo?` data-combo="${escAttr(col.combo)}" autocomplete="off"`:''} data-table="${fieldId}" data-row="${rowIndex}" data-col="${col.key}" value="${escAttr(value)}">`;
}
function renderOfficialStructuredTable(f,v){
  const def=OFFICIAL_STRUCTURED_TABLES[f.tableKey];if(!def)return '<div class="export-warning">Unbekannte Tabellenkonfiguration.</div>';
  const rows=officialStructuredRows(v,def),shown=rows.length?rows:[{}],used=rows.filter(r=>!isEmpty(r)).length,atLimit=rows.length>=def.maxRows,legacy=rows.some(r=>r?._legacy);
  return `${legacy?'<div class="official-table-legacy no-print">Ein älterer Freitexteintrag wurde zeilenweise übernommen. Bitte die Spalten prüfen und gegebenenfalls korrigieren.</div>':''}<div class="official-table-wrap"><table class="data-table"><thead><tr>${def.columns.map(c=>`<th>${esc(c.label)}</th>`).join('')}<th class="no-print"></th></tr></thead><tbody>${shown.map((r,i)=>`<tr>${def.columns.map(c=>`<td>${officialTableControl(f.id,i,c,r)}</td>`).join('')}<td class="no-print"><button type="button" onclick="removeTableRow('${f.id}',${i})" ${rows.length?'':'disabled'} title="Zeile entfernen">×</button></td></tr>`).join('')}</tbody></table></div><div class="official-table-footer no-print"><span class="official-table-capacity ${atLimit?'limit':''}">${used}/${def.maxRows} belegte Zeilen${atLimit?' – Kapazität der amtlichen Vorlage erreicht':''}</span><div class="table-actions"><button type="button" onclick="addOfficialTableRow('${f.id}','${f.tableKey}')" ${atLimit?'disabled':''}>${esc(def.addLabel||'Zeile ergänzen')}</button></div></div>`;
}
function addOfficialTableRow(id,tableKey){const def=OFFICIAL_STRUCTURED_TABLES[tableKey];let arr=officialStructuredRows(getReportValue(id),def).map(r=>{const x={...r};delete x._legacy;return x});if(arr.length>=def.maxRows){toast(`Die amtliche Vorlage bietet höchstens ${def.maxRows} Zeilen.`);return}arr.push({});setReportValue(currentReport,id,arr,'manual',true,true)}
function migrateWbaStructuredFields(){
  const r=state.reports?.citizen_benefit_continuation;if(!r?.fields)return;
  const keys={wba_household_members:'household',wba_employment_details:'employment',wba_deductions_details:'deductions',wba_allowances_details:'allowances',wba_social_income_details:'socialIncome',wba_unreported_details:'unreportedChanges'};
  for(const [id,key] of Object.entries(keys)){const e=r.fields[id];if(e&&typeof e.value==='string'&&e.value.trim()){e.value=parseLegacyOfficialTable(e.value,OFFICIAL_STRUCTURED_TABLES[key]);e.updatedAt=new Date().toISOString()}}
}

const REM_RATES={'1|NM|S|EARLY':233,'1|NM|S|LATE':115,'1|NM|A|EARLY':325,'1|NM|A|LATE':192,'1|M|S|EARLY':208,'1|M|S|LATE':98,'1|M|A|EARLY':247,'1|M|A|LATE':144,'2|NM|S|EARLY':305,'2|NM|S|LATE':155,'2|NM|A|EARLY':427,'2|NM|A|LATE':250,'2|M|S|EARLY':275,'2|M|S|LATE':130,'2|M|A|EARLY':324,'2|M|A|LATE':190};
/* Der Controlling-Reiter liegt in einem eigenen IIFE-Block und braucht dieselbe Satztabelle.
   Sie wird hier NUR sichtbar gemacht - ein zweites Zahlenwerk waere die schlimmere Loesung,
   weil eine VBVG-Aenderung dann an zwei Stellen nachzuziehen waere. Nur lesen, nie schreiben. */
window.__remRates=REM_RATES;
/* Verguetungsprofil eines Falls (25.08.2026, Vorarbeit Controlling-Reiter): die Fallfelder haben
   Vorrang, sonst wird aus dem bereits ausgefuellten Verguetungsantrag zurueckgelesen - Altfaelle
   haben die Stammdatenfelder noch nicht, tragen die Angaben aber seit Jahren im Antrag.
   Bewusst OHNE Zugriff auf `state` und ohne DOM: bewertet werden auch FREMDE Faelle, die nie
   geladen sind. Wirft nie - eine kaputte Fallakte darf die Auswertung nicht abreissen lassen.
   Es werden nur die vier Dimensionen geliefert, NIE Euro-Betraege: die VBVG-Saetze stehen
   ausschliesslich in REM_RATES. */
window.__caseVerguetungsprofil=function(caseData,reports){
  const leer={remStage:'',assetStatus:'',housingCategory:'',quelle:''};
  try{
    const txt=v=>(v===undefined||v===null)?'':String(v).trim();
    const stufeOk=v=>(v==='1'||v==='2')?v:'';
    const statusOk=v=>(v==='M'||v==='NM')?v:'';
    const wohnOk=v=>(v==='S'||v==='A')?v:'';
    const care=(caseData&&caseData.care)||{};
    const fall={remStage:stufeOk(txt(care.remStage)),assetStatus:statusOk(txt(care.assetStatus).toUpperCase()),housingCategory:wohnOk(txt(care.housingCategory).toUpperCase())};
    /* Bewusst alles-oder-nichts: `quelle` ist EIN Kennzeichen fuer den ganzen Datensatz. Wuerden
       einzelne Luecken aus dem Antrag nachgefuellt, behauptete die Anzeige 'aus dem Fall' fuer
       Werte, die dort nie standen. Sobald ein Fallfeld gepflegt ist, gilt der Fall. */
    if(fall.remStage||fall.assetStatus||fall.housingCategory)return {remStage:fall.remStage,assetStatus:fall.assetStatus,housingCategory:fall.housingCategory,quelle:'fall'};
    const felder=(reports&&reports.remuneration&&reports.remuneration.fields)||{};
    const stufe=stufeOk(txt(felder.rem_stage&&felder.rem_stage.value));
    /* Gleichlauf mit der Serverauswertung (Befund Review 25.08., Nachtrag): Das Programm belegt
       rem_sections beim Seeden selbst vor und RAET dabei die Wohnform aus der Unterkunftsart.
       Solche Zeilen tragen die Herkunft 'master'. Wuerden sie hier gelesen, boete die Fallakte an,
       eine GERATENE Angabe in die Stammdaten zu uebernehmen - und machte damit aus einer Vermutung
       einen gepflegten Wert, den das Controlling danach als bestaetigt zaehlt. Genau diese
       Waescherei soll die Bedingung verhindern. Von Hand gesetzte Werte ('manual', 'ai',
       'previous') und Datenstaende ganz ohne Herkunftsfeld zaehlen unveraendert weiter, weil nur
       das ausdrueckliche 'master' anspricht. Diese Regel MUSS zeichengleich mit
       antragProfile() in server/src/modules/controlling/routes.js bleiben. */
    const abschnitte=(felder.rem_sections)||{};
    const zeilen=(abschnitte.source!=='master'&&Array.isArray(abschnitte.value))?abschnitte.value:[];
    /* Die LETZTE befuellte Abrechnungszeile gilt: Vermoegensstatus und Wohnform wechseln innerhalb
       einer Abrechnungsperiode, der aktuelle Stand steht deshalb unten in der Tabelle. */
    let letzte=null;
    for(const zeile of zeilen)if(zeile&&typeof zeile==='object'&&(txt(zeile.status)||txt(zeile.housing)))letzte=zeile;
    const status=letzte?statusOk(txt(letzte.status).toUpperCase()):'';
    const wohnform=letzte?wohnOk(txt(letzte.housing).toUpperCase()):'';
    if(!stufe&&!status&&!wohnform)return leer;
    return {remStage:stufe,assetStatus:status,housingCategory:wohnform,quelle:'antrag'};
  }catch(_e){return leer;}
};
function renderRemunerationTable(f,v){const rows=Array.isArray(v)?v:Array.from({length:8},()=>({}));return `<table class="data-table"><thead><tr><th>Nr.</th><th>von</th><th>bis</th><th>Vermögensstatus</th><th>Wohnform</th><th>Dauer</th><th>Faktor</th><th>Satz</th><th>Betrag</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${i+1}</td><td><input data-table="${f.id}" data-row="${i}" data-col="from" value="${escAttr(r.from||'')}"></td><td><input data-table="${f.id}" data-row="${i}" data-col="to" value="${escAttr(r.to||'')}"></td><td><select data-table="${f.id}" data-row="${i}" data-col="status"><option value=""></option><option value="M" ${r.status==='M'?'selected':''}>mittellos</option><option value="NM" ${r.status==='NM'?'selected':''}>nicht mittellos</option></select></td><td><select data-table="${f.id}" data-row="${i}" data-col="housing"><option value=""></option><option value="S" ${r.housing==='S'?'selected':''}>stationär</option><option value="A" ${r.housing==='A'?'selected':''}>andere Wohnform</option></select></td><td><select data-table="${f.id}" data-row="${i}" data-col="duration"><option value="AUTO" ${r.duration==='AUTO'?'selected':''}>automatisch</option><option value="EARLY" ${r.duration==='EARLY'?'selected':''}>Monate 1-12</option><option value="LATE" ${r.duration==='LATE'?'selected':''}>ab Monat 13</option></select></td><td data-rem="factor-${i}"></td><td data-rem="rate-${i}"></td><td data-rem="amount-${i}"></td></tr>`).join('')}</tbody></table><div id="remTotal" class="calc-box"></div><div class="no-print" style="margin-top:10px"><button type="button" class="btn light" onclick="window.__remGenDeadlines()">Antragsfristen automatisch erzeugen</button><span class="hint" style="display:block;margin-top:4px">Legt quartalsweise Vergütungs-Antragsfristen ab Betreuungsbeginn in Fristen &amp; Kalender an (bereits vorhandene werden übersprungen).</span></div>`}
function money(v){return Number(v||0).toLocaleString('de-DE',{minimumFractionDigits:2,maximumFractionDigits:2})+' EUR'}
/* HINWEIS: Diese frühe Fassung ist WIRKUNGSLOS – weiter unten (~4765) steht eine zweite, gleichnamige
   Funktionsdeklaration im selben globalen Scope, die diese überschreibt. Sie bleibt nur als Rückfall
   stehen, falls der spätere Block einmal entfällt; deshalb hier ebenfalls die GEWÄHLTE Unterschrift
   statt der fest einkodierten (sonst liefe sie bei einem solchen Umbau still auf die alte zurück). */
function updateTableCell(el){const id=el.dataset.table,row=Number(el.dataset.row),col=el.dataset.col,entry=state.reports[currentReport].fields[id]||{value:[]};const arr=Array.isArray(entry.value)?clone(entry.value):[];while(arr.length<=row)arr.push({});arr[row][col]=el.type==='number'?(el.value===''?'':Number(el.value)):el.value;setReportValue(currentReport,id,arr,'manual',true,false);if(currentReport==='accounting')updateAccountingTotals();if(currentReport==='remuneration')updateRemuneration();}
function addTableRow(id,obj){const arr=clone(getReportValue(id)||[]);arr.push(obj);setReportValue(currentReport,id,arr,'manual',true,true)}
function removeTableRow(id,i){const arr=clone(getReportValue(id)||[]);arr.splice(i,1);setReportValue(currentReport,id,arr,'manual',true,true)}
function updateAccountingTotals(){const a=getReportValue('asset_comparison')||[],t=getReportValue('transactions')||[];const ab=sum(a.filter(x=>norm(x.category)!=='schulden').map(x=>x.begin))-sum(a.filter(x=>norm(x.category)==='schulden').map(x=>x.begin)),ae=sum(a.filter(x=>norm(x.category)!=='schulden').map(x=>x.end))-sum(a.filter(x=>norm(x.category)==='schulden').map(x=>x.end)),inc=sum(t.map(x=>x.income)),exp=sum(t.map(x=>x.expense));const e=document.getElementById('accountingTotals'),tr=document.getElementById('transactionTotals');if(e)e.innerHTML=`<span>Reinvermögen Beginn: ${money(ab)}</span><span>Reinvermögen Ende: ${money(ae)}</span>`;if(tr)tr.innerHTML=`<span>Einnahmen: ${money(inc)}</span><span>Ausgaben: ${money(exp)}</span><span>Saldo: ${money(inc-exp)}</span>`}
function parseDateDE(s){const m=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(String(s||'').trim());if(!m)return null;const d=new Date(+m[3],+m[2]-1,+m[1],12);return d.getDate()==+m[1]&&d.getMonth()==+m[2]-1?d:null}
function daysInMonth(y,m){return new Date(y,m+1,0,12).getDate()}
function monthBoundary(start,n){let m=start.getMonth()+n,y=start.getFullYear()+Math.floor(m/12);m=((m%12)+12)%12;const day=start.getDate(),dim=daysInMonth(y,m);return day<=dim?new Date(y,m,day,12):new Date(y,m+1,1,12)}
function monthFactor(from,to){const s=parseDateDE(from),e=parseDateDE(to);if(!s||!e||e<s)return null;const ex=new Date(e.getFullYear(),e.getMonth(),e.getDate()+1,12);let full=0;while(full<600&&monthBoundary(s,full+1)<=ex)full++;const rem=Math.round((ex-monthBoundary(s,full))/86400000);return full+Math.max(0,rem)/30}
function remDuration(r){if(r.duration&&r.duration!=='AUTO')return r.duration;const care=parseDateDE(state.caseData.care.startDate),s=parseDateDE(r.from),e=parseDateDE(r.to);if(!care||!s||!e)return'';const late=monthBoundary(care,12),ex=new Date(e.getFullYear(),e.getMonth(),e.getDate()+1,12);if(ex<=late)return'EARLY';if(s>=late)return'LATE';return'CROSS'}
/* V1.59.2 (Rechenkern-Audit A6/A7) - gemeinsamer Rechenkern fuer den Vergütungsantrag.
   A6: Ein Abrechnungsabschnitt, der die Grenze zwischen den ersten zwoelf Betreuungsmonaten und
       dem Zeitraum ab Monat 13 ueberschreitet, bekam von remDuration 'CROSS'. Fuer 'CROSS' gibt
       es keinen Eintrag in REM_RATES -> rate undefined -> amount null -> `total+=amount||0`.
       Der Abschnitt fiel also STILL aus der Summe: gemessen 0,00 EUR fuer vier Monate Betreuung.
       remunerationTotal() rechnete dieselbe Formel ohne DOM und ohne jede Warnung und speiste
       pushRemunerationInvoice -> automatische Ausgangsrechnung ueber 0,00 EUR. Betroffen war
       JEDER Fall juenger als 13 Monate, weil der Assistent genau solche Zeitraeume vorbelegt.
       Jetzt wird der Abschnitt an der Jahresgrenze der Betreuung aufgetrennt und mit beiden
       Saetzen gerechnet. Ist die Auftrennung nicht eindeutig (Betreuungsbeginn fehlt, Satz fuer
       einen Teil fehlt), liefert die Funktion einen FEHLER - eine stille Null waere die
       schlechteste aller Antworten.
   A7: Die Zeilenbetraege wurden gerundet ANGEZEIGT, der Gesamtbetrag aber aus den ungerundeten
       Werten gebildet (810 Kombinationen mit 1-Cent-Abweichung, z. B. 6,53 + 6,53 + 88,20 =
       101,26 bei ausgewiesenen 101,27 EUR). In einem Gerichtsdokument muss die Zeilensumme
       aufgehen: jede Zeile wird auf Cent gerundet, die Summe aus den GERUNDETEN Zeilen. */
function remFmtDEV1592(d){return String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+d.getFullYear()}
function remCareStartV1592(){try{return parseDateDE(state&&state.caseData&&state.caseData.care&&state.caseData.care.startDate)}catch(_e){return null}}
function remRowAmountV1592(r,stage){
  const out={dur:'',factor:null,rate:null,amount:null,parts:[],error:''};
  if(!r||typeof r!=='object')return out;
  const leerV1592=!String(r.from||'').trim()&&!String(r.to||'').trim();
  const factor=monthFactor(r.from,r.to);out.factor=factor;
  let dur='';try{dur=remDuration(r)}catch(_e){dur=''}
  out.dur=dur;
  if(factor==null){if(!leerV1592)out.error='Zeitraum unvollständig oder unlogisch – von/bis als TT.MM.JJJJ eintragen, „bis“ darf nicht vor „von“ liegen.';return out}
  if(dur!=='CROSS'){
    const rate=REM_RATES[`${stage}|${r.status}|${r.housing}|${dur}`];
    if(!rate){out.error=dur?'Kein Vergütungssatz für diese Kombination hinterlegt – bitte Stufe, Vermögensstatus und Wohnform der Zeile vervollständigen.':'Dauer nicht bestimmbar – Betreuungsbeginn fehlt in den Stammdaten (oder „Dauer“ von Hand wählen).';return out}
    out.rate=rate;out.amount=Math.round(factor*rate*100)/100;
    out.parts=[{from:r.from,to:r.to,dur:dur,factor:factor,rate:rate,amount:out.amount}];
    return out;
  }
  const careV1592=remCareStartV1592();
  if(!careV1592){out.error='Der Abschnitt überschreitet den 13. Betreuungsmonat, der Betreuungsbeginn fehlt aber in den Stammdaten – bitte eintragen oder die Zeile von Hand teilen.';return out}
  const grenzeV1592=monthBoundary(careV1592,12);
  const vorGrenzeV1592=new Date(grenzeV1592.getFullYear(),grenzeV1592.getMonth(),grenzeV1592.getDate()-1,12);
  const bis1=remFmtDEV1592(vorGrenzeV1592),ab2=remFmtDEV1592(grenzeV1592);
  const f1=monthFactor(r.from,bis1),f2=monthFactor(ab2,r.to);
  const rate1=REM_RATES[`${stage}|${r.status}|${r.housing}|EARLY`],rate2=REM_RATES[`${stage}|${r.status}|${r.housing}|LATE`];
  if(f1==null||f2==null||!rate1||!rate2){out.error='Der Abschnitt überschreitet den 13. Betreuungsmonat und lässt sich nicht eindeutig auftrennen – bitte Stufe/Vermögensstatus/Wohnform prüfen oder die Zeile von Hand teilen.';return out}
  const a1=Math.round(f1*rate1*100)/100,a2=Math.round(f2*rate2*100)/100;
  out.parts=[{from:r.from,to:bis1,dur:'EARLY',factor:f1,rate:rate1,amount:a1},{from:ab2,to:r.to,dur:'LATE',factor:f2,rate:rate2,amount:a2}];
  out.factor=f1+f2;out.amount=Math.round((a1+a2)*100)/100;
  return out;
}
function remTotalsV1592(rows,stage){
  const list=Array.isArray(rows)?rows:[];let total=0;const zeilen=[],fehler=[];
  list.forEach((r,i)=>{const z=remRowAmountV1592(r,stage);zeilen.push(z);if(z.error)fehler.push({index:i,error:z.error});else if(z.amount!=null)total+=z.amount});
  return {zeilen:zeilen,fehler:fehler,total:Math.round(total*100)/100};
}
function updateRemuneration(){
  const rows=getReportValue('rem_sections')||[],stage=getReportValue('rem_stage')||'';
  const ergV1592=remTotalsV1592(rows,stage);
  ergV1592.zeilen.forEach((z,i)=>{
    const fe=document.querySelector(`[data-rem="factor-${i}"]`),re=document.querySelector(`[data-rem="rate-${i}"]`),ae=document.querySelector(`[data-rem="amount-${i}"]`);
    if(fe)fe.textContent=z.factor==null?'':z.factor.toLocaleString('de-DE',{maximumFractionDigits:2});
    if(re){
      re.textContent=z.error?'bitte prüfen':(z.parts.length>1?`${money(z.parts[0].rate)} → ${money(z.parts[1].rate)}`:(z.rate?money(z.rate):''));
      re.title=z.error||(z.parts.length>1?`An der Grenze zum 13. Betreuungsmonat geteilt: ${z.parts[0].from}–${z.parts[0].to} zu ${money(z.parts[0].rate)} = ${money(z.parts[0].amount)}; ${z.parts[1].from}–${z.parts[1].to} zu ${money(z.parts[1].rate)} = ${money(z.parts[1].amount)}.`:'');
    }
    if(ae)ae.textContent=z.amount==null?'':money(z.amount);
  });
  const e=document.getElementById('remTotal');
  if(e){
    if(ergV1592.fehler.length)e.innerHTML=`<span style="color:#b3261e;font-weight:600">Gesamtbetrag nicht berechenbar – ${ergV1592.fehler.length} Zeile(n) unklar. Es wird KEINE Ausgangsrechnung erzeugt.</span>`+ergV1592.fehler.map(f=>`<span style="color:#b3261e">Zeile ${f.index+1}: ${esc(f.error)}</span>`).join('')+`<span>Summe der berechenbaren Zeilen: ${money(ergV1592.total)} (unvollständig)</span>`;
    else e.innerHTML=`<span>Gesamtbetrag: ${money(ergV1592.total)}</span>`;
  }
}
/* Vergütungsantrags-Fristenautomatik (Nutzerwunsch): quartalsweise Antragsfristen ab
   Betreuungsbeginn in Fristen & Kalender schreiben (routing:'both' → frReconcile legt den
   Kalendereintrag automatisch an). Fenster: aktueller/leicht überfälliger Zeitraum bis ~1 Jahr
   voraus, damit nicht die gesamte Historie erzeugt wird. Idempotent über __frFindFrist. */
// Reine Rechenfunktion (Nutzerwunsch): quartalsweise Vergütungs-Antragsfristen aus dem Betreuungsbeginn –
// wiederverwendbar für Fall-Anlage, Fallintake und Posteingang (deterministische Standardfristen).
window.__remDeadlinesFor=function(caseData){
  var care=(caseData&&caseData.care)||{};
  var court=String(care.courtName||'Betreuungsgericht').trim();
  var src={startDate:care.startDate,nextAccountingDue:care.nextAccountingDue,preliminaryOrderDate:care.preliminaryOrderDate,reviewDate:care.reviewDate};
  var list=(typeof window.__caseDeadlines==='function')?window.__caseDeadlines(src):[];
  return list.filter(function(d){return d.cat==='verguetung';}).map(function(d){return {title:d.label,dueDate:d.dueIso,category:d.cat,institution:court,interval:d.interval||'quarterly',routing:'both',priority:'normal',remindDays:d.remindDays||0,note:d.note||'',derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate};});
};
window.__startDeadlinesFor=function(caseData){
  var care=(caseData&&caseData.care)||{};
  var court=String(care.courtName||'Betreuungsgericht').trim();
  var src={startDate:care.startDate,nextAccountingDue:care.nextAccountingDue,preliminaryOrderDate:care.preliminaryOrderDate,reviewDate:care.reviewDate};
  var list=(typeof window.__caseDeadlines==='function')?window.__caseDeadlines(src):[];
  return list.filter(function(d){return d.cat!=='verguetung';}).map(function(d){return {title:d.label,dueDate:d.dueIso,category:d.cat,institution:court,interval:d.interval||'',routing:'both',priority:'normal',remindDays:d.remindDays||30,note:d.note||'',derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate};});
};
window.__startGenDeadlines=function(){
  var start=(typeof parseDateDE==='function')?parseDateDE(state.caseData&&state.caseData.care&&state.caseData.care.startDate):null;
  if(!start||typeof window.__frAddFromInbox!=='function')return;
  var list=window.__startDeadlinesFor(state.caseData),added=0;
  list.forEach(function(d){
    if(typeof window.__frFindFrist==='function'&&window.__frFindFrist(d))return;
    window.__frAddFromInbox({title:d.title,category:d.category,institution:d.institution,dueDate:d.dueDate,derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate,interval:d.interval||'',routing:'both',priority:'normal',remindDays:d.remindDays||30,note:'Automatisch beim Fallbeginn erzeugt. '+d.note});
    added++;
  });
  if(added){try{if(window.__refreshFristenIndicator)window.__refreshFristenIndicator();}catch(_e){}toast(added+' gesetzliche Frist'+(added===1?'':'en')+' eingetragen.');}
};
window.__remGenDeadlines=function(){
  var start=(typeof parseDateDE==='function')?parseDateDE(state.caseData.care.startDate):null;
  if(!start){toast('Bitte zuerst den Betreuungsbeginn in den Stammdaten erfassen – daraus werden die Vergütungsperioden berechnet.');return;}
  if(typeof window.__frAddFromInbox!=='function'){toast('Das Fristenmodul ist nicht verfügbar.');return;}
  var list=window.__remDeadlinesFor(state.caseData),added=0,skipped=0;
  list.forEach(function(d){
    if(typeof window.__frFindFrist==='function'&&window.__frFindFrist(d)){skipped++;return;}
    window.__frAddFromInbox({title:d.title,category:d.category,institution:d.institution,dueDate:d.dueDate,derivedKey:d.derivedKey,derivedDueDate:d.derivedDueDate,interval:d.interval||'quarterly',routing:'both',priority:'normal',remindDays:0,note:'Automatisch aus dem Vergütungsmodul erzeugt ('+d.note+')'});
    added++;
  });
  try{if(window.__refreshFristenIndicator)window.__refreshFristenIndicator();}catch(_e){}
  if(added)toast(added+' Vergütungs-Antragsfrist'+(added===1?'':'en')+' in Fristen & Kalender eingetragen'+(skipped?(' ('+skipped+' bereits vorhanden)'):'')+'.');
  else if(skipped)toast('Alle Antragsfristen dieses Zeitraums sind bereits eingetragen.');
  else toast('Für den aktuellen Zeitraum wurden keine Antragsfristen ermittelt (Betreuungsbeginn prüfen).');
};

function validateReport(id){const issues=[],report=state.reports[id];for(const f of allSchemaFields(id)){const v=report.fields[f.id]?.value;if(f.required&&isEmpty(v))issues.push({id:f.id,message:`Pflichtangabe „${f.label}“ fehlt.`});if(f.min&&!isEmpty(v)&&String(v).trim().length<f.min)issues.push({id:f.id,message:`„${f.label}“ ist sehr kurz (${String(v).trim().length}/${f.min} Zeichen).`})}
 const v=x=>getReportValue(x,id);if(['annual_assets','annual_noassets'].includes(id)){if(v('discussed')==='ja'&&!v('discussed_date'))issues.push({id:'discussed_date',message:'Bei „Bericht besprochen: ja“ fehlt das Datum.'});if(v('discussed')==='nein'&&!v('discussed_reason'))issues.push({id:'discussed_reason',message:'Bei „Bericht besprochen: nein“ fehlt die Begründung.'});if(v('care_need')&&v('care_need')!=='weiter erforderlich'&&!v('care_need_reason'))issues.push({id:'care_need_reason',message:'Die abweichende Bewertung der Betreuung benötigt eine Begründung.'})}
 if(id==='initial'&&['nein','bedingt'].includes(v('can_initiate_contact'))&&!v('contact_limit_reason'))issues.push({id:'contact_limit_reason',message:'Zur eingeschränkten Kontaktaufnahme fehlt eine Begründung.'});
 if(id==='closing'){if(v('end_reason')!=='Tod der betreuten Person'&&v('possible_heirs'))issues.push({id:'possible_heirs',message:'Erben sind eingetragen, obwohl als Beendigungsgrund nicht der Tod ausgewählt ist.'});if(v('documents_status')==='herausgegeben'&&(!v('documents_date')||!v('documents_recipient')))issues.push({id:'documents_recipient',message:'Zur Herausgabe der Unterlagen fehlen Datum oder Empfänger.'});if(v('assets_managed')==='nein'&&(v('assets_recipient')||v('assets_handover_date')))issues.push({id:'assets_managed',message:'Es sind Angaben zur Vermögensherausgabe vorhanden, obwohl kein Vermögen verwaltet wurde.'})}
 return issues}
function renderValidationOnly(){const old=document.querySelector('.issues');if(old)old.outerHTML=renderIssues(validateReport(currentReport));updateNavStatus()}
function focusField(id){const e=document.getElementById(`field_${id}`)||document.querySelector(`[data-wrap="${id}"] input, [data-wrap="${id}"] textarea, [data-wrap="${id}"] select`);if(e){e.scrollIntoView({behavior:'smooth',block:'center'});e.focus?.()}}

function archiveCurrent(){if(!window.__reportSwapDepth?.[currentReport])window.__housingReportSyncV259?.sync(currentReport,{save:false});const data=clone(state.reports[currentReport]);state.archives.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),reportId:currentReport,title:REPORTS.find(x=>x.id===currentReport).title,archivedAt:new Date().toISOString(),periodFrom:data.meta.periodFrom||'',periodTo:data.meta.periodTo||'',data});saveState();toast('Der aktuelle Berichtsstand wurde als Vorbericht archiviert.')}
function latestArchiveFor(reportId){const candidates=state.archives.filter(a=>a.reportId===reportId||(['annual_assets','annual_noassets'].includes(reportId)&&['annual_assets','annual_noassets'].includes(a.reportId)));return candidates.sort((a,b)=>new Date(b.archivedAt)-new Date(a.archivedAt))[0]}
function inheritPrevious(showToast=false){let source;if(currentReport==='closing')source=latestArchiveFor('annual_assets')||latestArchiveFor('annual_noassets');else if(currentReport==='accounting')source=latestArchiveFor('accounting');else source=latestArchiveFor(currentReport);if(!source){if(showToast)toast('Es wurde noch kein geeigneter Vorbericht archiviert.');return}const mapping={
 initial:{},
 annual_assets:{residence:'residence',home_placement:'home_placement',closed_unit:'closed_unit',care_providers:'care_providers',personal_impression:'personal_impression',contact_frequency:'contact_frequency',contact_description:'contact_description',goals:'goals',measures:'measures'},
 annual_noassets:{residence:'residence',home_placement:'home_placement',closed_unit:'closed_unit',care_providers:'care_providers',personal_impression:'personal_impression',contact_frequency:'contact_frequency',contact_description:'contact_description',goals:'goals',measures:'measures'},
 accounting:{asset_comparison:'asset_comparison',monthly_income:'monthly_income'},
 closing:{changes_since_last:'other_report'}
 }[currentReport]||{};let count=0;for(const [target,src] of Object.entries(mapping)){const sourceEntry=source.data.fields[src]||{},managed=sourceEntry.managedParts?.housingTimelineV259;let val=currentReport==='closing'&&src==='other_report'&&managed?managed.base:sourceEntry.value;if(target==='care_providers'&&managed)val=managed.base||[];else if(target==='care_providers'&&!managed)val=[];if(!isEmpty(val)){setReportValue(currentReport,target,clone(val),'previous',true,false);count++}}
 if(currentReport==='accounting'){const arr=clone(source.data.fields.asset_comparison?.value||[]).map(x=>({category:x.category,begin:x.end,end:''}));if(arr.length){setReportValue(currentReport,'asset_comparison',arr,'previous',true,false);count++}}
 window.__housingReportSyncV259?.sync(currentReport,{save:false});saveState();renderReport();if(showToast)toast(count?`${count} Angabe(n) aus dem Vorbericht übernommen.`:'Im Vorbericht wurden keine zuordenbaren Angaben gefunden.')}

function aiSupportedField(f){return !!f&&['textarea','text','select','checks','date','number'].includes(f.type)}
function aiFieldInstruction(f){if(!f)return '';if(f.type==='select')return `Zulässige Auswahl: ${(f.options||[]).filter(Boolean).join(' | ')}. Umgangssprachliche, sinngleiche Antworten sind erlaubt und werden passend zugeordnet.`;if(f.type==='checks')return `Eine oder mehrere zulässige Optionen auswählen: ${(f.options||[]).filter(Boolean).join(' | ')}. Mehrere Antworten dürfen umgangssprachlich, durch Komma oder mit „und“ verbunden angegeben werden.`;if(f.type==='date')return 'Datumsangaben dürfen frei formuliert werden, z. B. „gestern“, „2.1.2026“, „02.01.2026“, „2026-01-02“ oder „2. Januar 2026“. Gespeichert wird YYYY-MM-DD.';if(f.type==='number')return 'Zahlen dürfen mit Einheit oder kurzer Erläuterung eingegeben werden, z. B. „ca. 420 Euro“, „1.250,50 €“ oder „ungefähr 3“. Gespeichert wird nur der Zahlenwert.';return 'Freie Texteingabe.'}
function isoLocalDate(d){if(!(d instanceof Date)||Number.isNaN(d.getTime()))return '';const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');return `${y}-${m}-${day}`}
function validDateParts(y,m,d){const dt=new Date(Number(y),Number(m)-1,Number(d));return dt.getFullYear()===Number(y)&&dt.getMonth()===Number(m)-1&&dt.getDate()===Number(d)?isoLocalDate(dt):''}
function normalizeFlexibleDate(value){let v=String(value??'').trim().toLowerCase();if(!v)return '';v=v.replace(/^(am|zum|der|den)\s+/,'').replace(/[,.]$/,'').trim();const today=new Date();today.setHours(12,0,0,0);const rel={'heute':0,'gestern':-1,'vorgestern':-2,'morgen':1,'übermorgen':2,'uebermorgen':2};if(Object.prototype.hasOwnProperty.call(rel,v)){const d=new Date(today);d.setDate(d.getDate()+rel[v]);return isoLocalDate(d)}let m=v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);if(m)return validDateParts(m[1],m[2],m[3]);m=v.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/);if(m){let y=Number(m[3]);if(y<100)y+=y<70?2000:1900;return validDateParts(y,m[2],m[1])}const months={januar:1,jan:1,februar:2,feb:2,märz:3,maerz:3,mrz:3,april:4,apr:4,mai:5,juni:6,jun:6,juli:7,jul:7,august:8,aug:8,september:9,sep:9,sept:9,oktober:10,okt:10,november:11,nov:11,dezember:12,dez:12};m=v.match(/^(\d{1,2})\.?\s+([a-zäöü]+)\s+(\d{2}|\d{4})$/i);if(m&&months[m[2]]){let y=Number(m[3]);if(y<100)y+=y<70?2000:1900;return validDateParts(y,months[m[2]],m[1])}return ''}
function normalizeFlexibleNumber(value){let v=String(value??'').trim();if(!v)return '';const match=v.match(/-?\d[\d.\s]*(?:,\d+)?|-?\d+(?:[.,]\d+)?/);if(!match)return '';let n=match[0].replace(/\s/g,'');if(n.includes(',')&&n.includes('.'))n=n.lastIndexOf(',')>n.lastIndexOf('.')?n.replace(/\./g,'').replace(',','.'):n.replace(/,/g,'');else if(n.includes(','))n=n.replace(',','.');else if((n.match(/\./g)||[]).length>1)n=n.replace(/\./g,'');return /^-?\d+(?:\.\d+)?$/.test(n)?n:''}
function normalizeAIFieldValue(f,value){
  if(f?.type==='checks'){
    const opts=(f.options||[]).filter(Boolean),raw=Array.isArray(value)?value:String(value??'').split(/[,;\n]|\s+und\s+/i),selected=[];
    for(const part0 of raw){const part=String(part0??'').trim();if(!part)continue;const n=norm(part);let match=opts.find(o=>norm(o)===n);if(!match)match=opts.find(o=>norm(o).includes(n)||n.includes(norm(o)));if(match&&!selected.includes(match))selected.push(match)}
    return selected.length?{ok:true,value:selected}:{ok:false,value:[]};
  }
  let v=String(value??'').trim();if(!v)return {ok:false,value:''};
  if(f.type==='select'){const opts=(f.options||[]).filter(Boolean);const exact=opts.find(o=>String(o)===v);if(exact)return {ok:true,value:exact};const n=norm(v),match=opts.find(o=>norm(o)===n);if(match)return {ok:true,value:match};const yes=/^(ja|j|yes|stimmt|zutreffend|trifft zu|auf jeden fall|klar|natürlich|natuerlich)$/i.test(v),no=/^(nein|n|no|nicht|trifft nicht zu|unzutreffend|auf keinen fall)$/i.test(v);const yn=opts.find(o=>yes&&norm(o)==='ja'||no&&norm(o)==='nein');return yn?{ok:true,value:yn}:{ok:false,value:v}}
  if(f.type==='date'){const d=normalizeFlexibleDate(v);return d?{ok:true,value:d}:{ok:false,value:v}}
  if(f.type==='number'){const n=normalizeFlexibleNumber(v);return n?{ok:true,value:n}:{ok:false,value:v}}
  return {ok:true,value:v}
}
function openQuestions(){const issues=validateReport(currentReport),ids=new Set(issues.map(x=>x.id));return allSchemaFields(currentReport).filter(f=>aiSupportedField(f)&&(ids.has(f.id)||isEmpty(getReportValue(f.id))))}
// KI-Kontext (Nutzerwunsch): Namens-Varianten des offenen Falls fuer die Termin-/Aufgaben-Zuordnung
// im Kalender-Modul (window.__calendarTodoPromptContext, siehe calendar-todo-script-v1). Die dortige
// Zuordnung matcht Fall-Label UND Titel-Nennungen gegen diese Varianten.
function promptCalendarTodoHints(){
  const p=state.caseData?.person||{};
  const hints=[];
  const fn=(typeof fullName==='function'?fullName():'')||[p.firstName,p.lastName].filter(Boolean).join(' ');
  if(fn)hints.push(fn);
  if(p.lastName&&p.firstName)hints.push(`${p.lastName}, ${p.firstName}`);
  return hints;
}
function createPrompt(){const def=REPORTS.find(r=>r.id===currentReport),questions=openQuestions(),report=state.reports[currentReport],year=(report.meta.periodTo||'').match(/\d{4}/)?.[0];const history=(state.caseData.history||[]).filter(x=>!year||String(x.year)===year).slice(-200);const dokuEntries=(state.caseData.documentationEntries||[]).filter(x=>!year||String(x.year)===year).slice(-200);const prior=latestArchiveFor(currentReport)||(['annual_assets','annual_noassets'].includes(currentReport)?latestArchiveFor(currentReport):null);const notes=Object.fromEntries(allSchemaFields(currentReport).filter(fieldSupportsPromptNotes).map(f=>[f.id,report.fields[f.id]?.promptNotes||'']).filter(([,v])=>String(v).trim()));const schema={reportType:currentReport,fields:Object.fromEntries(questions.map(f=>[f.id,{value:'vollständiger Formulierungstext',confidence:'hoch|mittel|niedrig',basis:['konkrete Datengrundlage']}]))};return window.__aiTpl('report.system').replace(/\{\{reportTitle\}\}/g,function(){return def.title;}) + `FALLSTAMMDATEN:\n${JSON.stringify(promptCaseContext(),null,2)}\n\nVORGÄNGE IM BERICHTSZEITRAUM:\n${JSON.stringify(history,null,2)}\n\nFALLDOKUMENTATION IM BERICHTSZEITRAUM:\n${JSON.stringify(dokuEntries,null,2)}\n\nPERSÖNLICHE KONTAKTE (§ 1863 BGB) — aus dem Kontaktmonitor abgeleitet (nutze dies für den Abschnitt „Persönliche Kontakte zur betreuten Person": nenne Anzahl im Berichtszeitraum, Daten und Art der Kontakte sowie ob der gesetzlich gebotene persönliche Kontakt regelmäßig stattfand):\n${JSON.stringify((typeof window.__kmContactsSummary==='function')?window.__kmContactsSummary((state.caseData&&state.caseData.documentationEntries)||[],{year:year,from:report.meta.periodFrom,to:report.meta.periodTo}):{},null,2)}\n\nTERMINE UND OFFENE AUFGABEN ZUM FALL (aus der Kalender-/Aufgabenverwaltung; nur ergänzende Orientierung, z. B. für anstehende Begutachtungen oder Fristen):\n${JSON.stringify(typeof window.__calendarTodoPromptContext==='function'?window.__calendarTodoPromptContext(promptCalendarTodoHints()):{},null,2)}\n\nBEREITS VORHANDENE ANGABEN IM AKTUELLEN BERICHT:\n${JSON.stringify(Object.fromEntries(Object.entries(report.fields).filter(([k,e])=>!isEmpty(e.value)).map(([k,e])=>[k,e.value])),null,2)}\n\nINTERNE STICHPUNKTE UND ZUSATZINFORMATIONEN DES BETREUERS:\n${JSON.stringify(notes,null,2)}\n\nLETZTER ARCHIVIERTER VORBERICHT:\n${JSON.stringify(prior?Object.fromEntries(Object.entries(prior.data.fields).map(([k,e])=>[k,e.value])):{},null,2)}\n\nOFFENE FRAGEN UND FELD-IDs:\n${questions.map(f=>`- ${f.id}: ${f.label} [Typ: ${f.type}]${aiFieldInstruction(f)?`\n  ${aiFieldInstruction(f)}`:''}${notes[f.id]?`\n  Stichpunkte: ${notes[f.id]}`:''}`).join('\n')||'- Keine offenen KI-Felder.'}\n\nERWARTETES JSON-SCHEMA:\n${JSON.stringify(schema,null,2)}`}
function promptCaseContext(){
  /* VOLLBILD statt kuratiertem Teilbild (Nutzerentscheid 2026-07-17, „Sind den Chats alle Daten
     bekannt?"): ALLE Falldaten-Sektionen automatisch – auch künftig neue, ohne diese Liste zu pflegen.
     Bewusst draußen bleiben nur die beiden LANGTEXT-Listen documentationEntries und history: die
     reichen die Aufrufer gezielt an (createPrompt: im Berichtszeitraum; KI-Fallbesprechung: Button
     „Falldaten laden"), sonst stünden sie doppelt im Prompt. contactMerges ist reine
     Zusammenführungs-Buchhaltung; Kontakte gehen vollständig, aber ohne Laufzeit-/Excel-Felder mit. */
  const d=state.caseData||{};
  const {documentationEntries,history,contactMerges,contacts,goalDecisionPlanning,...rest}=d;
  const kontakte=(Array.isArray(contacts)?contacts:[]).filter(c=>c&&!c.__merged).map(c=>{const {_row,_pendingWrite,_category,key,__merged,__mergedInto,...k}=c;return k;});
  const bedarfeUndWille=window.__goalDecisionPlanningBridge?.context(d)||goalDecisionPlanning||{version:1,entries:[],byType:{}};
  return {...rest,person:{...(d.person||{}),name:fullName()},kontakte,bedarfeUndWille};
}
function showPrompt(){const p=createPrompt();document.getElementById('modalTitle').textContent='Strukturierter KI-Prompt';document.getElementById('modalBody').innerHTML=`<p>Der Prompt enthält nur lokal geladene Angaben. Prüfe vor einer Übermittlung an einen KI-Dienst, ob dies mit deinen Datenschutz- und Vertraulichkeitsanforderungen vereinbar ist.</p><textarea id="promptText"></textarea><div class="button-row"><button class="btn" onclick="copyPrompt()">In Zwischenablage kopieren</button><button class="btn light" onclick="downloadText('KI-Prompt_${safeName(fullName())}_${currentReport}.txt',document.getElementById('promptText').value)">Als TXT speichern</button></div>`;document.getElementById('promptText').value=p;document.getElementById('modal').classList.remove('hidden')}
async function copyPrompt(){try{await navigator.clipboard.writeText(document.getElementById('promptText').value);toast('Prompt kopiert.')}catch(e){document.getElementById('promptText').select();document.execCommand('copy');toast('Prompt kopiert.')}}
function closeModal(){document.getElementById('modal').classList.add('hidden');document.getElementById('modalBody')?.removeAttribute('data-v15721-export');if(window.__finUnmountFooterLinks)window.__finUnmountFooterLinks()}
function downloadText(name,text,type='text/plain'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;
  /* D54: Ohne appendChild laeuft der Klick nicht ueber document - Dateinamen-Interceptor und
     Export-Ablage saehen ihn nie. Gleiches Muster wie an den uebrigen Download-Stellen. */
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function importAIJSON(file){try{const obj=JSON.parse(await file.text()),payload=obj.fields||obj;let count=0,unknown=[];const fields=allSchemaFields(currentReport),map=new Map();fields.forEach(f=>{map.set(norm(f.id),f.id);map.set(norm(f.label),f.id);(f.aliases||[]).forEach(a=>map.set(norm(a),f.id))});for(const [key,raw] of Object.entries(payload)){const id=map.get(norm(key));if(!id){unknown.push(key);continue}const value=raw&&typeof raw==='object'&&'value'in raw?raw.value:raw;if(value!==undefined){setReportValue(currentReport,id,value,'ai',false,false);count++}}saveState();renderReport();toast(`${count} KI-Angabe(n) übernommen${unknown.length?`, ${unknown.length} nicht zugeordnet`:''}.`)}catch(e){toast('KI-JSON konnte nicht gelesen werden: '+e.message)}}
function reviewAllAI(){let count=0;for(const e of Object.values(state.reports[currentReport].fields))if(e.source==='ai'&&!e.reviewed){e.reviewed=true;count++}saveState();renderReport();toast(count?`${count} KI-Angabe(n) als geprüft markiert.`:'Keine ungeprüften KI-Angaben vorhanden.')}


function normalizeImportedReportData(raw){const source=raw?.data?.fields?raw.data:raw,fields=source?.fields||source;if(!fields||typeof fields!=='object')return null;const normalized={fields:{},meta:clone(source.meta||{})};for(const [id,v] of Object.entries(fields)){if(v&&typeof v==='object'&&('value'in v||'source'in v)){normalized.fields[id]={value:clone(v.value),source:v.source||'previous',reviewed:v.reviewed!==false,promptNotes:v.promptNotes||'',updatedAt:v.updatedAt||new Date().toISOString()}}else normalized.fields[id]={value:clone(v),source:'previous',reviewed:true,promptNotes:'',updatedAt:new Date().toISOString()}}return normalized}
async function importPreviousReport(file){try{const obj=JSON.parse(await file.text());let reportId=currentReport,data=null,title='Manuell geladener Vorbericht';if(obj.caseData&&obj.reports){let target=currentReport;if(currentReport==='closing')target=obj.reports.annual_assets?'annual_assets':obj.reports.annual_noassets?'annual_noassets':currentReport;const archives=(obj.archives||[]).filter(a=>a.reportId===target||(['annual_assets','annual_noassets'].includes(target)&&['annual_assets','annual_noassets'].includes(a.reportId))).sort((a,b)=>new Date(b.archivedAt||0)-new Date(a.archivedAt||0));if(archives[0]){reportId=archives[0].reportId;data=normalizeImportedReportData(archives[0]);title=archives[0].title||title}else if(obj.reports[target]){reportId=target;data=normalizeImportedReportData(obj.reports[target]);title=REPORTS.find(r=>r.id===target)?.title||title}}else{reportId=obj.reportId||currentReport;data=normalizeImportedReportData(obj);title=obj.title||title}if(!data||!Object.keys(data.fields).length)throw new Error('In der Datei wurden keine Berichtsfelder erkannt.');state.archives.push({id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),reportId,title,archivedAt:new Date().toISOString(),periodFrom:data.meta.periodFrom||'',periodTo:data.meta.periodTo||'',sourceFile:file.name,data});saveState();inheritPrevious(true);toast(`Vorbericht „${file.name}“ wurde geladen und archiviert.`)}catch(e){toast('Vorbericht konnte nicht gelesen werden: '+e.message)}}

function exportProject(){const copy=clone(state);copy.exportedAt=new Date().toISOString();downloadText(`${safeName(fullName()||'Fall')}_Betreuungsakte_${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(copy,null,2),'application/json')}
async function importProject(file){try{const obj=JSON.parse(await file.text());if(!obj.caseData||!obj.reports)throw new Error('Keine gültige Projektsicherung.');state=obj;normalizeState();ensureState();state.ui=state.ui||{};state.ui.caseLoaded=!!(fullName()||state.caseData?.care?.fileNumber);saveState();renderCaseReview();setImportStatus(`Datensicherung „${file.name}“ geladen.`,'ok');toast('Datensicherung geladen.')}catch(e){setImportStatus('Datensicherung konnte nicht geladen werden: '+e.message,'bad')}}

const OFFICIAL_TEMPLATE_REGISTRY={
  citizen_benefit_initial:{elementId:'tpl_ha',fileName:'Hauptantrag_Buergergeld_HA_04-2026.pdf',title:'Hauptantrag Bürgergeld',version:'04/2026',pages:8,authority:'Bundesagentur für Arbeit / Jobcenter',mappingVersion:1,status:'in-progress',tested:false,ready:true,mode:'acroform'},
  citizen_benefit_continuation:{elementId:'tpl_v159_citizen_benefit_continuation',fileName:'Weiterbewilligungsantrag_WBA_04-2026.pdf',title:'Weiterbewilligungsantrag Bürgergeld',version:'04/2026',pages:6,authority:'Bundesagentur für Arbeit / Jobcenter',mappingVersion:4,status:'validated-mapping',tested:true,ready:true,mode:'acroform',pdfFieldCount:136},
  child_benefit_application:{elementId:'tpl_kg1',fileName:'Kindergeldantrag_KG1_09-2025.pdf',title:'Kindergeldantrag KG 1',version:'09/2025',pages:5,authority:'Familienkasse',mappingVersion:1,status:'coordinate-map-ready',tested:false,ready:true,mode:'flat',note:'Browserkompatibel abgeflachte PDF-Vorlage; die beiden Antragsseiten werden koordinatenbasiert befüllt, Vorblatt und Hinweise bleiben unverändert enthalten.'},
  child_benefit_child_annex:{elementId:'tpl_kgan',fileName:'Anlage_Kind_KG1_AnK_09-2025.pdf',title:'Anlage Kind KG 1 AnK',version:'09/2025',pages:4,authority:'Familienkasse',mappingVersion:4,status:'visually-tested',tested:true,ready:true,mode:'flat',note:'Alle vier Seiten wurden nach der Neukalibrierung erneut vollständig kontrolliert. Textfelder, Auswahlkreuze, Mehrzeilenfelder und der Unterschriftsbereich sind visuell geprüft; die Vorlage gilt als praxiserprobt.'},
  child_benefit_diversion:{elementId:'tpl_kg11e',fileName:'Abzweigungsantrag_KG11e_07-2022.pdf',title:'Abzweigungsantrag KG 11e',version:'07/2022',pages:2,authority:'Familienkasse',mappingVersion:1,status:'coordinate-map-ready',tested:true,ready:true,mode:'flat',note:'Flache PDF-Vorlage mit geprüfter koordinatenbasierter Text- und Kreuzzuordnung.'}
};
const OFFICIAL_PDF_TEMPLATES=OFFICIAL_TEMPLATE_REGISTRY;
const WBA_PDF_FIELD_INVENTORY=[{"name":"txtfWBAZeitraum","type":"Tx","options":[]},{"name":"txtfPersonVorname","type":"Tx","options":[]},{"name":"txtfPersonNachname","type":"Tx","options":[]},{"name":"datePersonGebDatum","type":"Tx","options":[]},{"name":"txtfBGNr","type":"Tx","options":[]},{"name":"txtfPersonStr","type":"Tx","options":[]},{"name":"txtfPersonHausNr","type":"Tx","options":[]},{"name":"txtfPersonPlz","type":"Tx","options":[]},{"name":"txtfPersonOrt","type":"Tx","options":[]},{"name":"rbtnWohnsituation","type":"Btn","options":["ja - weiter mit 11","nein"]},{"name":"txtfWohnenVornameZ2","type":"Tx","options":[]},{"name":"txtfWohnenNameZ2","type":"Tx","options":[]},{"name":"dateWohnenGebZ2","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ2","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ3","type":"Tx","options":[]},{"name":"txtfWohnenNameZ3","type":"Tx","options":[]},{"name":"dateWohnenGebZ3","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ3","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ4","type":"Tx","options":[]},{"name":"txtfWohnenNameZ4","type":"Tx","options":[]},{"name":"dateWohnenGebZ4","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ4","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ5","type":"Tx","options":[]},{"name":"txtfWohnenNameZ5","type":"Tx","options":[]},{"name":"dateWohnenGebZ5","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ5","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ6","type":"Tx","options":[]},{"name":"txtfWohnenNameZ6","type":"Tx","options":[]},{"name":"dateWohnenGebZ6","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ6","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ7","type":"Tx","options":[]},{"name":"txtfWohnenNameZ7","type":"Tx","options":[]},{"name":"dateWohnenGebZ7","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ7","type":"Tx","options":[]},{"name":"txtfWohnenVornameZ8","type":"Tx","options":[]},{"name":"txtfWohnenNameZ8","type":"Tx","options":[]},{"name":"dateWohnenGebZ8","type":"Tx","options":[]},{"name":"txtfWohnenVerwandtZ8","type":"Tx","options":[]},{"name":"rbtnBedarfUnterkunft","type":"Btn","options":["ja","nein - weiter mit Abschnitt E"]},{"name":"chbxWohnenMiete","type":"Btn","options":[]},{"name":"chbxWohnenEigentum","type":"Btn","options":[]},{"name":"chbxBedarfGrundmiete","type":"Btn","options":[]},{"name":"numfBedarfGrundmiete","type":"Tx","options":[]},{"name":"chbxBedarfNebenkosten","type":"Btn","options":[]},{"name":"numfBedarfNebenkosten","type":"Tx","options":[]},{"name":"chbxBedarfHeizkosten","type":"Btn","options":[]},{"name":"numfBedarfHeizkosten","type":"Tx","options":[]},{"name":"chbxBedarfSonstiges","type":"Btn","options":[]},{"name":"numfBedarfSonstiges","type":"Tx","options":[]},{"name":"chbxBedarfPauschalmiete","type":"Btn","options":[]},{"name":"numfBedarfPauschalmiete","type":"Tx","options":[]},{"name":"numfEigentumWohnflaeche","type":"Tx","options":[]},{"name":"chbxEigentumZinsen","type":"Btn","options":[]},{"name":"chbxEigentumNebenkosten","type":"Btn","options":[]},{"name":"chbxEigentumHeizkosten","type":"Btn","options":[]},{"name":"rbtnBGEinkommen","type":"Btn","options":["ja, fuellen Sie die nachfolgende Tabelle aus und fuegen Sie Verdienstabrechnungen bei","nein"]},{"name":"txtfEinkNameZ2","type":"Tx","options":[]},{"name":"txtfEinkAGZ2","type":"Tx","options":[]},{"name":"numfEinkEuroZ2","type":"Tx","options":[]},{"name":"txtfEinkNameZ3","type":"Tx","options":[]},{"name":"txtfEinkAGZ3","type":"Tx","options":[]},{"name":"numfEinkEuroZ3","type":"Tx","options":[]},{"name":"txtfEinkNameZ4","type":"Tx","options":[]},{"name":"txtfEinkAGZ4","type":"Tx","options":[]},{"name":"numfEinkEuroZ4","type":"Tx","options":[]},{"name":"txtfEinkNameZ5","type":"Tx","options":[]},{"name":"txtfEinkAGZ5","type":"Tx","options":[]},{"name":"numfEinkEuroZ5","type":"Tx","options":[]},{"name":"rbtnAusgaben","type":"Btn","options":["ja, fuellen Sie die nachfolgende Tabelle aus und fuegen Sie aktuelle Nachweise bei","nein"]},{"name":"txtfAusgabenNameZ2","type":"Tx","options":[]},{"name":"txtfAusgabenArtZ2","type":"Tx","options":[]},{"name":"numfAusgabenEuroZ2","type":"Tx","options":[]},{"name":"dateAusgabenAenderungZ2","type":"Tx","options":[]},{"name":"txtfAusgabenNameZ3","type":"Tx","options":[]},{"name":"numfAusgabenEuroZ3","type":"Tx","options":[]},{"name":"dateAusgabenAenderungZ3","type":"Tx","options":[]},{"name":"txtfAusgabenNameZ4","type":"Tx","options":[]},{"name":"numfAusgabenEuroZ4","type":"Tx","options":[]},{"name":"dateAusgabenAenderungZ4","type":"Tx","options":[]},{"name":"txtfAusgabenNameZ5","type":"Tx","options":[]},{"name":"numfAusgabenEuroZ5","type":"Tx","options":[]},{"name":"dateAusgabenAenderungZ5","type":"Tx","options":[]},{"name":"rbtnBGEinkommenFreiberuf","type":"Btn","options":["ja, fuellen Sie auch die Anlage EKS aus","nein"]},{"name":"rbtnBGEinkommenEhrenamt","type":"Btn","options":["ja, fuellen Sie die nachfolgende Tabelle aus und fuegen Sie aktuelle Nachweise ueber die konkrete Taetigkeit, Art und Hoehe der Leistung und den Zahlungseingang bei","nein"]},{"name":"txtfAufwandNameZ2","type":"Tx","options":[]},{"name":"txtfAufwandArtZ2","type":"Tx","options":[]},{"name":"dateAufwandZahlungZ2","type":"Tx","options":[]},{"name":"txtfAufwandNameZ3","type":"Tx","options":[]},{"name":"txtfAufwandArtZ3","type":"Tx","options":[]},{"name":"dateAufwandZahlungZ3","type":"Tx","options":[]},{"name":"rbtnBGEinkommenSozial","type":"Btn","options":["ja, fuellen Sie die nachfolgende Tabelle aus und fuegen Sie aktuelle Nachweise bei","nein"]},{"name":"txtfEKSozialNameZ2","type":"Tx","options":[]},{"name":"txtfEKSozialArtZ2","type":"Tx","options":[]},{"name":"txtfEKSozialStelleZ2","type":"Tx","options":[]},{"name":"numfEKSozialEuroZ2","type":"Tx","options":[]},{"name":"txtfEKSozialNameZ3","type":"Tx","options":[]},{"name":"txtfEKSozialArtZ3","type":"Tx","options":[]},{"name":"txtfEKSozialStelleZ3","type":"Tx","options":[]},{"name":"numfEKSozialEuroZ3","type":"Tx","options":[]},{"name":"txtfEKSozialNameZ4","type":"Tx","options":[]},{"name":"txtfEKSozialArtZ4","type":"Tx","options":[]},{"name":"txtfEKSozialStelleZ4","type":"Tx","options":[]},{"name":"numfEKSozialEuroZ4","type":"Tx","options":[]},{"name":"txtfEKSozialNameZ5","type":"Tx","options":[]},{"name":"txtfEKSozialArtZ5","type":"Tx","options":[]},{"name":"txtfEKSozialStelleZ5","type":"Tx","options":[]},{"name":"numfEKSozialEuroZ5","type":"Tx","options":[]},{"name":"rbtnBGEinkommenAndere","type":"Btn","options":["ja","nein"]},{"name":"txtfBGEinkommenAndere","type":"Tx","options":[]},{"name":"chbxAenderungFamilie","type":"Btn","options":[]},{"name":"chbxAenderungUmzug","type":"Btn","options":[]},{"name":"chbxAenderungAuzug","type":"Btn","options":[]},{"name":"chbxAenderungKV","type":"Btn","options":[]},{"name":"chbxAenderungErwerb","type":"Btn","options":[]},{"name":"chbxAenderungSonstiges","type":"Btn","options":[]},{"name":"txtfAenderungSonstiges","type":"Tx","options":[]},{"name":"rbtnBGAenderungAnspruch","type":"Btn","options":["ja, fuegen Sie einen Nachweis ueber den Anspruch bei","nein"]},{"name":"rbtnBGAenderungUnfall","type":"Btn","options":["ja, fuellen Sie auch die Anlage UF aus","nein"]},{"name":"rbtnAenderungVergangen","type":"Btn","options":["ja, fuellen Sie die nachfolgende Tabelle aus und fuegen Sie aktuelle Nachweise bei","nein"]},{"name":"txtfAenderungNameZ2","type":"Tx","options":[]},{"name":"txtfAenderungArtZ2","type":"Tx","options":[]},{"name":"dateAenderungTagZ2","type":"Tx","options":[]},{"name":"txtfAenderungNameZ3","type":"Tx","options":[]},{"name":"txtfAenderungArtZ3","type":"Tx","options":[]},{"name":"dateAenderungTagZ3","type":"Tx","options":[]},{"name":"txtfAenderungNameZ4","type":"Tx","options":[]},{"name":"txtfAenderungArtZ4","type":"Tx","options":[]},{"name":"dateAenderungTagZ4","type":"Tx","options":[]},{"name":"txtfAenderungNameZ5","type":"Tx","options":[]},{"name":"txtfAenderungArtZ5","type":"Tx","options":[]},{"name":"dateAenderungTagZ5","type":"Tx","options":[]},{"name":"dateUnterschriftPerson","type":"Tx","options":[]},{"name":"dateUnterschriftBetreuer","type":"Tx","options":[]},{"name":"txtfAusgabenArtZ3","type":"Tx","options":[]},{"name":"txtfAusgabenArtZ4","type":"Tx","options":[]},{"name":"txtfAusgabenArtZ5","type":"Tx","options":[]}];
const OFFICIAL_FIELD_MAPS={
  citizen_benefit_initial:{
    ha_first_name:'txtfPersonVorname',ha_last_name:'txtfPersonNachname',ha_birth_date:'datePersonGebDatum',ha_birth_name:'txtfPersonGebName',ha_birth_place:'txtfPersonGebOrt',ha_birth_country:'txtfPersonGebLand',ha_nationality:'txtfPersonStaat',ha_street:'txtfPersonStr',ha_house_no:'txtfPersonHausNr',ha_postal:'txtfPersonPlz',ha_city:'txtfPersonOrt',ha_postbox:'txtfPersonPostfach',ha_phone:'txtfPersonTel',ha_living_with:'txtareaWohnhaft',ha_account_holder:'txtfKonto',ha_iban:'txtfKontoIBAN',ha_no_account_reason:'txtareaKontoGrund',ha_social_security_status:'txtfRVNr',ha_tax_id:'numfStIDNr',ha_asylum_until:'dateAsylbLG',ha_azr:'txtfAZRNr',ha_national_id:'txtfNatIDNr',ha_start_date:'dateBUEGSpaeter',ha_entry_date:'dateEinreise',ha_marital_since:'dateGetrennt',ha_due_date:'dateEntbindung',ha_institution_type:'txtfStationaerArt',ha_health_insurer:'txtfKVName',ha_applicant_date:'dateUnterschriftPerson',ha_guardian_date:'dateUnterschriftBetreuer'
  },
  citizen_benefit_continuation:{
    wba_period_end:'txtfWBAZeitraum',wba_first_name:'txtfPersonVorname',wba_last_name:'txtfPersonNachname',wba_birth_date:'datePersonGebDatum',wba_bg_number:'txtfBGNr',wba_street:'txtfPersonStr',wba_house_no:'txtfPersonHausNr',wba_postal:'txtfPersonPlz',wba_city:'txtfPersonOrt',wba_basic_rent:'numfBedarfGrundmiete',wba_service_costs:'numfBedarfNebenkosten',wba_heating_costs:'numfBedarfHeizkosten',wba_other_housing_costs:'numfBedarfSonstiges',wba_inclusive_rent:'numfBedarfPauschalmiete',wba_owner_area:'numfEigentumWohnflaeche',wba_other_income_details:'txtfBGEinkommenAndere',wba_foreseeable_details:'txtfAenderungSonstiges',wba_applicant_date:'dateUnterschriftPerson',wba_guardian_date:'dateUnterschriftBetreuer'
  }
};
const OFFICIAL_RADIO_MAPS={
  citizen_benefit_initial:{ha_no_fixed_home:['rbtnWohnsitz'],ha_legal_rep:['rbtnBetreuer'],ha_residence_permit:['rbtnAufenthalt'],ha_asylum_benefits:['rbtnAsylbLG'],ha_commitment:['rbtnKostenUebernahme'],ha_employable:['rtbnErwerbsfaehig'],ha_single_parent:['rbtnAlleinerziehend'],ha_pregnant:['rbtnSchwanger'],ha_under25_parent_outside:['rbtnElternAusserhalb'],ha_education:['rbtnSchueler'],ha_books_cost:['rbtnKostenBuecher'],ha_away_training:['rbtnAusbildungUneterkunft'],ha_expensive_diet:['rbtnMEB'],ha_disability:['rbtnBehinderung'],ha_participation:['rbtnLeistungTeilhabe'],ha_special_need:['rbtnBB'],ha_institution:['rbtnStationaer'],ha_previous_benefits:['rbtnBUEGSozialhilfe'],ha_wage_claims:['rbtnLohnanspruch'],ha_self_employed_history:['rbtnSelbststaendig'],ha_service:['rbtnDienst'],ha_cared_relatives:['rbtnPflege'],ha_third_party_claim:['rbtnAnspruchDritte'],ha_accident:['rbtnUnfall'],ha_statutory_insurance:['rbtnKVGesetzlich'],ha_private_insurance:['rbtnKVAndere'],ha_lives_alone:['rbtnWohnsituation'],ha_housing_needs:['rbtnKdU']},
  citizen_benefit_continuation:{wba_lives_alone:['rbtnWohnsituation'],wba_housing_needs:['rbtnBedarfUnterkunft'],wba_employment_income:['rbtnBGEinkommen'],wba_deductions_changed:['rbtnAusgaben'],wba_self_employed:['rbtnBGEinkommenFreiberuf'],wba_allowances:['rbtnBGEinkommenEhrenamt'],wba_social_income:['rbtnBGEinkommenSozial'],wba_other_income:['rbtnBGEinkommenAndere'],wba_third_party_claim:['rbtnBGAenderungAnspruch'],wba_accident:['rbtnBGAenderungUnfall'],wba_unreported_changes:['rbtnAenderungVergangen']}
};
const OFFICIAL_CHECK_MAPS={
  citizen_benefit_initial:{
    ha_gender:{'männlich':'chbxMaennlich','weiblich':'chbxWeiblich','divers':'chbxDivers','keine Angabe':'chbxKeineAngabe'},
    ha_start_type:{'ab sofort':'chbxBUEGSofort','ab einem späteren Zeitpunkt':'chbxBUEGSpaeter'},
    ha_marital_status:{'ledig':'chbxFamStandLedig','verheiratet':'chbxFamStandVerheiratet','verwitwet':'chbxFamStandVerwitwet','eingetragene Lebenspartnerschaft':'chbxFamStandEingetragen','dauernd getrennt lebend':'chbxFamStandGetrennt','geschieden':'chbxFamStandGeschieden','aufgehobene Lebenspartnerschaft':'chbxFamStandAufgehoben'},
    ha_other_benefits:{'BAföG':'chbxLeistungBafoeg','BAB':'chbxLeistungBAB','Wohngeld':'chbxLeistungWohngeld','Arbeitslosengeld':'chbxLeistungArbeitslosengeld','Rente':'chbxLeistungRente','Krankengeld':'chbxLeistungKRG','Kindergeld':'chbxLeistungKG','Kinderzuschlag':'chbxLeistungKIZ','Sonstiges':'chbxLeistungSonstiges'}
  },
  citizen_benefit_continuation:{
    wba_housing_type:{'Miete / sonstiges Wohnverhältnis':'chbxWohnenMiete','Eigentum':'chbxWohnenEigentum'},
    wba_owner_costs:{'Schuldzinsen ohne Tilgungsraten':'chbxEigentumZinsen','Nebenkosten ohne Heizkosten':'chbxEigentumNebenkosten','Heizkosten':'chbxEigentumHeizkosten'},
    wba_foreseeable_changes:{'Familienstand':'chbxAenderungFamilie','Umzug innerhalb der nächsten 6 Monate':'chbxAenderungUmzug','Ein- oder Auszug von Personen':'chbxAenderungAuzug','Kranken- oder Pflegeversicherung':'chbxAenderungKV','Erwerbsfähigkeit / gesundheitliche Lage':'chbxAenderungErwerb','Ausbildung / Studium':'chbxAenderungSonstiges','Sonstige Änderungen':'chbxAenderungSonstiges'}
  }
};
const OFFICIAL_TABLE_MAPS={
  citizen_benefit_continuation:{
    wba_household_members:{maxRows:7,columns:{firstName:['txtfWohnenVornameZ2','txtfWohnenVornameZ3','txtfWohnenVornameZ4','txtfWohnenVornameZ5','txtfWohnenVornameZ6','txtfWohnenVornameZ7','txtfWohnenVornameZ8'],lastName:['txtfWohnenNameZ2','txtfWohnenNameZ3','txtfWohnenNameZ4','txtfWohnenNameZ5','txtfWohnenNameZ6','txtfWohnenNameZ7','txtfWohnenNameZ8'],birthDate:['dateWohnenGebZ2','dateWohnenGebZ3','dateWohnenGebZ4','dateWohnenGebZ5','dateWohnenGebZ6','dateWohnenGebZ7','dateWohnenGebZ8'],relationship:['txtfWohnenVerwandtZ2','txtfWohnenVerwandtZ3','txtfWohnenVerwandtZ4','txtfWohnenVerwandtZ5','txtfWohnenVerwandtZ6','txtfWohnenVerwandtZ7','txtfWohnenVerwandtZ8']}},
    wba_employment_details:{maxRows:4,columns:{person:['txtfEinkNameZ2','txtfEinkNameZ3','txtfEinkNameZ4','txtfEinkNameZ5'],employer:['txtfEinkAGZ2','txtfEinkAGZ3','txtfEinkAGZ4','txtfEinkAGZ5'],amount:['numfEinkEuroZ2','numfEinkEuroZ3','numfEinkEuroZ4','numfEinkEuroZ5']}},
    wba_deductions_details:{maxRows:4,columns:{person:['txtfAusgabenNameZ2','txtfAusgabenNameZ3','txtfAusgabenNameZ4','txtfAusgabenNameZ5'],type:['txtfAusgabenArtZ2','txtfAusgabenArtZ3','txtfAusgabenArtZ4','txtfAusgabenArtZ5'],amount:['numfAusgabenEuroZ2','numfAusgabenEuroZ3','numfAusgabenEuroZ4','numfAusgabenEuroZ5'],changeDate:['dateAusgabenAenderungZ2','dateAusgabenAenderungZ3','dateAusgabenAenderungZ4','dateAusgabenAenderungZ5']}},
    wba_allowances_details:{maxRows:2,columns:{person:['txtfAufwandNameZ2','txtfAufwandNameZ3'],activity:['txtfAufwandArtZ2','txtfAufwandArtZ3'],paymentDate:['dateAufwandZahlungZ2','dateAufwandZahlungZ3']}},
    wba_social_income_details:{maxRows:4,columns:{person:['txtfEKSozialNameZ2','txtfEKSozialNameZ3','txtfEKSozialNameZ4','txtfEKSozialNameZ5'],incomeType:['txtfEKSozialArtZ2','txtfEKSozialArtZ3','txtfEKSozialArtZ4','txtfEKSozialArtZ5'],provider:['txtfEKSozialStelleZ2','txtfEKSozialStelleZ3','txtfEKSozialStelleZ4','txtfEKSozialStelleZ5'],amount:['numfEKSozialEuroZ2','numfEKSozialEuroZ3','numfEKSozialEuroZ4','numfEKSozialEuroZ5']}},
    wba_unreported_details:{maxRows:4,columns:{person:['txtfAenderungNameZ2','txtfAenderungNameZ3','txtfAenderungNameZ4','txtfAenderungNameZ5'],changeType:['txtfAenderungArtZ2','txtfAenderungArtZ3','txtfAenderungArtZ4','txtfAenderungArtZ5'],changeDate:['dateAenderungTagZ2','dateAenderungTagZ3','dateAenderungTagZ4','dateAenderungTagZ5']}}
  }
};
const OFFICIAL_DERIVED_CHECKS={
  citizen_benefit_continuation:[
    {appId:'wba_basic_rent',pdfName:'chbxBedarfGrundmiete'},{appId:'wba_service_costs',pdfName:'chbxBedarfNebenkosten'},{appId:'wba_heating_costs',pdfName:'chbxBedarfHeizkosten'},{appId:'wba_other_housing_costs',pdfName:'chbxBedarfSonstiges'},{appId:'wba_inclusive_rent',pdfName:'chbxBedarfPauschalmiete'}
  ]
};
function officialTableRowsForExport(reportId,appId){const map=OFFICIAL_TABLE_MAPS[reportId]?.[appId],field=schemaField(appId,reportId),def=OFFICIAL_STRUCTURED_TABLES[field?.tableKey];return officialStructuredRows(reportFieldValue(reportId,appId),def).filter(r=>!isEmpty(r)).slice(0,map?.maxRows||Infinity)}
function fillOfficialTables(form,reportId,log){for(const [appId,map] of Object.entries(OFFICIAL_TABLE_MAPS[reportId]||{})){const rows=officialTableRowsForExport(reportId,appId);for(let i=0;i<rows.length;i++)for(const [col,names] of Object.entries(map.columns||{})){const pdfName=names[i];if(pdfName)setPdfText(form,pdfName,rows[i]?.[col],log)}}}


const OFFICIAL_COORDINATE_MAPS={
  /* Bericht ueber die Fuehrung der Betreuung, mit Vermoegensuebersicht (Justiz RLP, Stand 04.12.2024), 6 Seiten, 596x842. Leerer Briefkopf. Der Vordruck hat keine freie Zeilenliste, sondern vorgedruckte Kategorien - deshalb werden Vermoegens- und Einkuenftezeilen ueber die Kategorie zugeordnet ('zeilen'), mit einer Auffangzeile '*'. Passt eine Angabe in keine Zeile und ist die Auffangzeile belegt, bricht der Export mit Hinweis ab. Seite 6 (Aufwandspauschale) betrifft ehrenamtliche Betreuer und wird nicht befuellt. */
  /* Bericht ueber die Fuehrung der Betreuung, mit Vermoegensuebersicht (Justiz RLP, Stand 04.12.2024), 6 Seiten, 596x842. Leerer Briefkopf. Der Vordruck hat keine freie Zeilenliste, sondern vorgedruckte Kategorien - deshalb werden Vermoegens- und Einkuenftezeilen ueber die Kategorie zugeordnet ('zeilen'), mit einer Auffangzeile '*'. Passt eine Angabe in keine Zeile und ist die Auffangzeile belegt, bricht der Export mit Hinweis ab. Seite 6 (Aufwandspauschale) betrifft ehrenamtliche Betreuer und wird nicht befuellt. */
  /* Bericht ueber die Fuehrung der Betreuung, mit Vermoegensuebersicht (Justiz RLP, Stand 04.12.2024), 6 Seiten, 596x842. Leerer Briefkopf. Der Vordruck hat keine freie Zeilenliste, sondern vorgedruckte Kategorien - deshalb werden Vermoegens- und Einkuenftezeilen ueber die Kategorie zugeordnet ('zeilen'), mit einer Auffangzeile '*'. Passt eine Angabe in keine Zeile und ist die Auffangzeile belegt, bricht der Export mit Hinweis ab. Seite 6 (Aufwandspauschale) betrifft ehrenamtliche Betreuer und wird nicht befuellt. */
  annual_assets:{"text":{"stamm.betreuerName":{"page":0,"x":75,"y":812.5,"width":215,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":75,"y":784.8,"width":215,"size":9},"stamm.betreuerTelefon":{"page":0,"x":75,"y":748,"width":215,"size":9},"stamm.gerichtOrt":{"page":0,"x":143,"y":672,"width":75,"size":9},"stamm.gerichtStrasse":{"page":0,"x":75,"y":652,"width":129,"size":9},"stamm.gerichtPlzOrt":{"page":0,"x":75,"y":631.5,"width":129,"size":9},"stamm.aktenzeichen":{"page":0,"x":98,"y":580.5,"width":94,"size":9},"stamm.personName":{"page":0,"x":146,"y":566.5,"width":236,"size":9},"stamm.personGeburtsdatum":{"page":0,"x":441,"y":566.5,"width":62,"size":9,"transform":"date"},"residence":{"page":0,"x":111,"y":478,"width":386,"size":10,"maxLines":2,"lineHeight":28.5},"personal_impression":{"page":0,"x":111,"y":256,"width":380,"size":10,"maxLines":4,"lineHeight":27.8},"care_need_reason":{"page":1,"x":111,"y":495.1,"width":380,"size":10,"maxLines":3,"lineHeight":27.8},"last_contact":{"page":1,"x":433,"y":377.3,"width":92,"size":9,"transform":"date"},"contact_description":{"page":1,"x":111,"y":235.6,"width":380,"size":10,"maxLines":7,"lineHeight":28.3},"housing_cost_carrier":{"page":3,"x":315,"y":475.6,"width":137,"size":9},"housing_costs":{"page":3,"x":441,"y":336.1,"width":75,"size":8,"transform":"money"},"acquisitions":{"page":3,"x":126,"y":132.8,"width":374,"size":9},"legal_activities":{"page":3,"x":111,"y":41.3,"width":384,"size":9},"goals":{"page":4,"x":111,"y":750.1,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"measures":{"page":4,"x":111,"y":680.3,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"against_will":{"page":4,"x":111,"y":610.6,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"other_report":{"page":4,"x":111,"y":534.8,"width":380,"size":10,"maxLines":3,"lineHeight":27.8},"discussed_date":{"page":4,"x":166,"y":444.8,"width":116,"size":9,"transform":"date"},"discussed_reason":{"page":4,"x":188,"y":417.1,"width":314,"size":9},"view_contacts":{"page":4,"x":111,"y":347.3,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"view_goals":{"page":4,"x":111,"y":277.6,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"view_need":{"page":4,"x":111,"y":207.8,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"stamm.ortDatum":{"page":4,"x":75,"y":72.8,"width":189,"size":9}},"checks":{"home_placement":{"ja":{"page":0,"x":207,"y":407.3},"nein":{"page":0,"x":236.3,"y":407.3}},"closed_unit":{"ja":{"page":0,"x":422.3,"y":407.3},"nein":{"page":0,"x":451.5,"y":407.3}},"care_providers":{"versorgt sich selbst":{"page":0,"x":108.8,"y":358.5},"ambulante Pflegedienste":{"page":0,"x":274.5,"y":358.5},"Betreuer/in":{"page":0,"x":108.8,"y":344.3},"Personal des Heims / der Einrichtung":{"page":0,"x":274.5,"y":344.3},"Angehörige":{"page":0,"x":108.8,"y":315.8},"sonstige":{"page":0,"x":108.8,"y":315.8}},"condition_change":{"gebessert":{"page":0,"x":108.8,"y":127.5},"nicht verändert":{"page":0,"x":199.5,"y":127.5},"verschlechtert":{"page":0,"x":313.5,"y":127.5}},"care_need":{"weiter erforderlich":{"page":1,"x":108.8,"y":577.5},"kann aufgehoben werden":{"page":1,"x":108.8,"y":563.3},"Aufgabenbereiche sollten geändert werden":{"page":1,"x":108.8,"y":549}},"contact_frequency":{"monatlich":{"page":1,"x":108.8,"y":318},"wöchentlich":{"page":1,"x":198,"y":318},"täglich":{"page":1,"x":297,"y":318},"gemeinsamer Hausstand":{"page":1,"x":371.3,"y":318},"vierteljährlich":{"page":1,"x":108.8,"y":303.8},"nach Bedarf":{"page":1,"x":108.8,"y":303.8}},"custody_cash_control":{"regelmäßige Einsicht in Verwendungsnachweise":{"page":2,"x":141.8,"y":345},"Vorlage von Kopien":{"page":2,"x":141.8,"y":303},"bestimmungsgemäße Verwendung bestätigt":{"page":2,"x":141.8,"y":261}},"discussed":{"ja":{"page":4,"x":108.8,"y":442.5},"nein":{"page":4,"x":108.8,"y":414.8}}},"tables":{"assets_detail":{"page":2,"zuordnenNach":["category","type"],"columns":{"category":{"x":197,"width":126,"size":8},"institution":{"x":342,"width":88,"size":8},"amount":{"x":467,"width":52,"size":8,"transform":"money"}},"zeilen":{"Grundbesitz":{"y":758.3,"spalten":{"institution":false,"amount":{"x":450,"width":52}}},"Girokonto":{"y":702},"Sparkonto":{"y":681},"Depotkonto":{"y":660},"weitere Konten":{"y":639},"Lebensversicherung":{"y":618,"spalten":{"category":{"x":283,"width":44}}},"Rückkaufswert Lebensversicherung":{"y":618,"spalten":{"category":{"x":283,"width":44}}},"Genossenschaftsanteile":{"y":597,"spalten":{"category":{"x":271,"width":54}}},"Mietkaution":{"y":576},"Sterbegeld":{"y":555,"spalten":{"category":false,"institution":{"x":350,"width":82}}},"Bestattungsvorsorge":{"y":513,"spalten":{"category":{"x":252,"width":75}}},"Bargeld":{"y":450,"spalten":{"category":false,"institution":false,"amount":{"x":456,"width":53}}},"Verwahrgeldkonto":{"y":387,"spalten":{"category":{"x":200,"width":126},"institution":{"x":347,"width":92},"amount":{"x":466,"width":53}}},"Schulden":{"y":178.5,"spalten":{"institution":false,"category":{"x":175,"width":258},"amount":{"x":450,"width":62}}},"*":{"y":429,"spalten":{"category":{"x":138,"width":181},"institution":{"x":340,"width":91}}},"Vermögen":{"y":429,"spalten":{"category":{"x":138,"width":181},"institution":{"x":340,"width":91}}},"Schuld":{"y":178.5,"spalten":{"institution":false,"category":{"x":175,"width":258},"amount":{"x":450,"width":62}}}}},"income_detail":{"page":3,"zuordnenNach":["type"],"columns":{"provider":{"x":223,"width":190,"size":8},"amount":{"x":441,"width":75,"size":8,"transform":"money"}},"zeilen":{"Rente":{"y":761.3},"Rente(n)/Pension":{"y":761.3},"Pension":{"y":761.3},"Krankengeld":{"y":740.3},"Lohn":{"y":719.3},"Gehalt":{"y":719.3},"Lohn/Gehalt":{"y":719.3},"Miete":{"y":698.3},"Pacht":{"y":698.3},"Miete/Pacht":{"y":698.3},"Sozialleistungen":{"y":677.3},"Pflegegeld":{"y":656.3},"Barbetrag":{"y":614.3},"Monatlicher Barbetrag vom Kostenträger":{"y":614.3},"Sonstiges":{"y":635.3},"*":{"y":593.3}}}}},
  /* Totenfuersorgeverfuegung des Ministeriums fuer Wissenschaft und Gesundheit Rheinland-Pfalz, 2 Seiten, 595x842. Die Schrift des Vordrucks laesst sich nicht dekodieren; Linien wurden ueber die Wiederholung gleicher Glyphen gemessen, die Ankreuzkaestchen und Auswahlkreise am gerenderten Seitenbild. Die Unterschriftszeile bleibt fuer die eigenhaendige Unterschrift frei. */
  funeral_directive:{"text":{"fd_name":{"page":0,"x":186,"y":704.8,"width":272,"size":10},"fd_birth":{"page":0,"x":144,"y":682.3,"width":314,"size":10},"fd_street":{"page":0,"x":186,"y":659.8,"width":274,"size":10},"fd_postal_city":{"page":0,"x":182,"y":637.3,"width":278,"size":10},"fd_river":{"page":0,"x":109,"y":481.3,"width":373,"size":10},"fd_scatter_place":{"page":0,"x":109,"y":421.9,"width":373,"size":10},"fd_urn_processing":{"page":0,"x":109,"y":313.6,"width":351,"size":10},"fd_partial_processing":{"page":0,"x":109,"y":205.5,"width":351,"size":10},"fd_remaining_ashes":{"page":0,"x":109,"y":146,"width":362,"size":10},"fd_primary_name":{"page":1,"x":165,"y":695.4,"width":278,"size":10},"fd_primary_birth":{"page":1,"x":144,"y":673,"width":299,"size":10},"fd_primary_street":{"page":1,"x":189,"y":650.4,"width":251,"size":10},"fd_primary_postal_city":{"page":1,"x":181,"y":628,"width":263,"size":10},"fd_substitute_name":{"page":1,"x":165,"y":546,"width":278,"size":10},"fd_substitute_birth":{"page":1,"x":144,"y":523.5,"width":299,"size":10},"fd_substitute_street":{"page":1,"x":188,"y":501,"width":252,"size":10},"fd_substitute_postal_city":{"page":1,"x":181,"y":478.5,"width":263,"size":10},"fd_memorial_name":{"page":1,"x":165,"y":396.6,"width":278,"size":10},"fd_memorial_birth":{"page":1,"x":144,"y":374,"width":299,"size":10},"fd_memorial_street":{"page":1,"x":187,"y":351.6,"width":256,"size":10},"fd_memorial_postal_city":{"page":1,"x":177,"y":329,"width":265,"size":10},"stamm.ortDatum":{"page":1,"x":73,"y":144.2,"width":363,"size":9}},"checks":{"fd_burial_type":{"Flussbestattung":{"page":0,"x":69.6,"y":514.3},"Ausbringung der Asche außerhalb von Friedhöfen":{"page":0,"x":69.6,"y":456},"Aushändigung der Urne an bestimmte Personen zur privaten Aufbewahrung":{"page":0,"x":69.6,"y":371.8},"Aushändigung von Teilen der Asche zur würdevollen Weiterverarbeitung":{"page":0,"x":69.6,"y":241.5},"Tuchbestattung":{"page":0,"x":69.6,"y":96.7}},"fd_urn_division":{"mit Teilungsmöglichkeit":{"page":0,"x":106.7,"y":351},"ohne Teilungsmöglichkeit":{"page":0,"x":106.7,"y":287}},"fd_signature_declarant":{"true":null}}},
  /* Anfangsbericht F 4389 (Ordentliche Gerichtsbarkeit Brandenburg, Stand 02/2026), 5 Seiten, 596x842. Leerer Briefkopf, deshalb kommen Absender und Gericht aus den Stammdaten. Die Vorlage fragt zusaetzlich nach Vermoegensstand, Besprechbarkeit, persoenlicher Anhoerung und Aenderungen des Aufgabenkreises - dafuer gibt es im Dokument noch keine Felder. Der Beruf/Arbeitgeber wird auf die Zeile des Arbeitsverhaeltnisses geschrieben; das Kaestchen 'bereits festgestellter Pflegegrad' bleibt frei, weil der Pflegegrad selbst als Text daneben steht. */
  initial:{"text":{"stamm.betreuerName":{"page":0,"x":71,"y":804.3,"width":215,"size":9},"stamm.betreuerTelefon":{"page":0,"x":71,"y":753.5,"width":215,"size":9},"stamm.gerichtOrt":{"page":0,"x":132,"y":685.4,"width":110,"size":9},"stamm.gerichtStrasse":{"page":0,"x":71,"y":666.4,"width":171,"size":9},"stamm.gerichtPlzOrt":{"page":0,"x":71,"y":647.4,"width":171,"size":9},"stamm.aktenzeichen":{"page":0,"x":90,"y":603.1,"width":116,"size":9},"stamm.personName":{"page":0,"x":141,"y":574.4,"width":242,"size":9},"stamm.personGeburtsdatum":{"page":0,"x":449,"y":574.4,"width":80,"size":9,"transform":"date"},"stamm.uebernahmeDatum":{"page":0,"x":308,"y":536.5,"width":215,"size":9,"transform":"date"},"registered_address":{"page":0,"x":254,"y":453.8,"width":269,"size":10},"current_residence":{"page":0,"x":206,"y":417.1,"width":318,"size":10},"planned_housing_changes":{"page":0,"x":74,"y":287,"width":456,"size":10,"maxLines":4,"lineHeight":19},"housing_notes":{"page":0,"x":74,"y":179.3,"width":456,"size":10,"maxLines":4,"lineHeight":19},"treating_doctors":{"page":1,"x":74,"y":733.4,"width":456,"size":10,"maxLines":2,"lineHeight":18.9},"severe_diseases":{"page":1,"x":74,"y":664,"width":456,"size":10,"maxLines":2,"lineHeight":19},"treatment_care":{"page":1,"x":74,"y":588,"width":456,"size":10,"maxLines":2,"lineHeight":19},"resources":{"page":1,"x":74,"y":518.4,"width":456,"size":10,"maxLines":2,"lineHeight":19},"impairments":{"page":1,"x":74,"y":448.9,"width":456,"size":10,"maxLines":2,"lineHeight":19},"care_level":{"page":1,"x":305,"y":398.2,"width":11,"size":8},"health_notes":{"page":1,"x":74,"y":352.8,"width":456,"size":10,"maxLines":2,"lineHeight":19},"relatives":{"page":1,"x":74,"y":228.8,"width":456,"size":10,"maxLines":3,"lineHeight":19},"family_situation":{"page":1,"x":74,"y":152.9,"width":456,"size":10,"maxLines":2,"lineHeight":18.9},"social_contacts":{"page":1,"x":74,"y":75.9,"width":456,"size":10,"maxLines":2,"lineHeight":19},"relationship":{"page":2,"x":74,"y":772.8,"width":456,"size":10,"maxLines":2,"lineHeight":19},"social_notes":{"page":2,"x":74,"y":703.3,"width":456,"size":10,"maxLines":2,"lineHeight":19.1},"employer_occupation":{"page":2,"x":332,"y":618,"width":190,"size":9},"daily_life":{"page":2,"x":74,"y":548.4,"width":456,"size":10,"maxLines":1},"goals":{"page":2,"x":74,"y":465.2,"width":456,"size":10,"maxLines":4,"lineHeight":18.97},"measures":{"page":2,"x":74,"y":357.7,"width":456,"size":10,"maxLines":4,"lineHeight":19},"special_matters":{"page":2,"x":74,"y":250.2,"width":456,"size":10,"maxLines":4,"lineHeight":19},"goal_notes":{"page":2,"x":74,"y":142.6,"width":456,"size":10,"maxLines":2,"lineHeight":19},"wishes_care":{"page":3,"x":74,"y":732.4,"width":456,"size":10,"maxLines":2,"lineHeight":19},"wishes_assets":{"page":3,"x":74,"y":643.8,"width":456,"size":10,"maxLines":2,"lineHeight":19},"desired_outcome":{"page":3,"x":74,"y":574.2,"width":456,"size":10,"maxLines":2,"lineHeight":19},"prevent_outcome":{"page":3,"x":74,"y":504.7,"width":456,"size":10,"maxLines":2,"lineHeight":19},"unfulfillable_wishes":{"page":3,"x":74,"y":416.1,"width":456,"size":10,"maxLines":3,"lineHeight":18.95},"self_managed_assets":{"page":3,"x":74,"y":327.6,"width":456,"size":10,"maxLines":2,"lineHeight":19},"first_contact":{"page":3,"x":265,"y":258,"width":74,"size":9,"transform":"date"},"contact_count":{"page":3,"x":298,"y":239,"width":74,"size":9},"future_contacts":{"page":3,"x":392,"y":220,"width":130,"size":9},"contact_limit_reason":{"page":3,"x":173,"y":155.4,"width":191,"size":9},"contact_notes":{"page":3,"x":74,"y":110,"width":456,"size":10,"maxLines":1},"stamm.ortDatum":{"page":4,"x":71,"y":281.7,"width":193,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":71,"y":779.7,"width":355,"size":9}},"checks":{"residence_type":{"eigene Häuslichkeit":{"page":0,"x":104.5,"y":400.9},"Krankenhaus":{"page":0,"x":104.5,"y":386.9},"Reha- oder Therapieeinrichtung":{"page":0,"x":104.5,"y":373.1},"sonstige Unterkunft":{"page":0,"x":104.5,"y":359.2},"Heim/Einrichtung":{"page":0,"x":104.5,"y":345.3},"geschlossene Abteilung":{"page":0,"x":104.5,"y":331.4}},"care_allowance":{"bewilligt":{"page":1,"x":319.2,"y":395.9},"beantragt":{"page":1,"x":319.2,"y":395.9},"nicht beantragt":null,"nicht einschlägig":null},"employment_status":{"Arbeitsverhältnis":{"page":2,"x":71.5,"y":615.7},"Beschäftigungsangebot / Tagesstruktur":{"page":2,"x":71.5,"y":596.7},"arbeitslos":null,"erwerbsgemindert":null,"Rente":null,"sonstiges":null},"can_express_wishes":{"ja":{"page":3,"x":312.4,"y":775.6},"nein":{"page":3,"x":342.4,"y":775.6},"bedingt":{"page":3,"x":384.7,"y":775.6}},"can_initiate_contact":{"ja":{"page":3,"x":71.5,"y":153.1},"nein":{"page":3,"x":101.5,"y":153.1},"bedingt":null}}},
  /* Betreuungsanregung (Justiz RLP, Stand 05.12.2024), 4 Seiten, 595x842. Leerer Briefkopf, Absender und Gericht kommen aus den Stammdaten. Die Ankreuzkaestchen sind Sonderzeichen am Zeilenanfang bei x=70,8. 'schlage ich die unten genannte Person vor' teilt sich das Kaestchen mit dem Antragsteller-Vorschlag; unterschieden wird ueber die Namenszeile darunter. */
  care_suggestion:{"text":{"stamm.betreuerName":{"page":0,"x":112,"y":741.5,"width":166,"size":9},"stamm.betreuerTelefon":{"page":0,"x":370,"y":698.2,"width":117,"size":8},"stamm.ortDatum":{"page":0,"x":370,"y":719.9,"width":117,"size":8},"stamm.gerichtOrt":{"page":0,"x":139,"y":633.3,"width":78,"size":9},"stamm.gerichtStrasse":{"page":0,"x":73,"y":589.9,"width":133,"size":9},"stamm.gerichtPlzOrt":{"page":0,"x":73,"y":568.3,"width":133,"size":9},"sug_person":{"page":0,"x":73,"y":394,"width":396,"size":10},"sug_birthname":{"page":0,"x":73,"y":352,"width":396,"size":10},"sug_address":{"page":0,"x":73,"y":309.8,"width":396,"size":10},"sug_residence":{"page":0,"x":73,"y":267.8,"width":396,"size":10},"sug_contact":{"page":0,"x":73,"y":225.7,"width":396,"size":10},"sug_proposal_person":{"page":1,"x":73,"y":525,"width":401,"size":10},"sug_reason_personality":{"page":1,"x":260,"y":275.7,"width":248,"size":9},"sug_reason_assets":{"page":1,"x":332,"y":232.3,"width":187,"size":9},"sug_doctor":{"page":1,"x":73,"y":124.1,"width":401,"size":10},"sug_spouse":{"page":2,"x":156,"y":633.3,"width":336,"size":9},"sug_parents":{"page":2,"x":134,"y":611.7,"width":358,"size":9},"sug_children":{"page":2,"x":128,"y":589.9,"width":358,"size":9},"sug_siblings":{"page":2,"x":156,"y":526.2,"width":330,"size":9},"sug_relatives_except":{"page":2,"x":213,"y":405.6,"width":276,"size":9},"stamm.betreuerStrasse":{"page":0,"x":117,"y":719.9,"width":166,"size":9},"stamm.betreuerPlzOrt":{"page":0,"x":123,"y":698.2,"width":160,"size":9}},"checks":{"sug_urgent":{"Bestellung eines vorläufigen Betreuers / einer vorläufigen Betreuerin":{"page":0,"x":70.8,"y":456.5}},"sug_scopes":{"die Gesundheitssorge":{"page":0,"x":70.8,"y":118.8},"die Aufenthaltsbestimmung":{"page":0,"x":70.8,"y":97.2},"die Entscheidung über unterbringungsähnliche Maßnahmen":{"page":0,"x":70.8,"y":75.5},"die Entscheidung über die geschlossene Unterbringung":{"page":1,"x":70.8,"y":760.9},"die Vermögenssorge":{"page":1,"x":70.8,"y":739.2},"die Wohnungsangelegenheiten":{"page":1,"x":70.8,"y":717.6},"die Entgegennahme, das Öffnen und das Anhalten der Post":{"page":1,"x":70.8,"y":695.9},"Vertretung gegenüber Ämtern, Behörden, Sozialversicherungsträgern und Dritten":{"page":1,"x":70.8,"y":674.3}},"sug_proposal_type":{"schlage ich den/die Antragsteller/in vor":{"page":1,"x":70.8,"y":566},"schlage ich die unten genannte Person vor":{"page":1,"x":70.8,"y":566},"überlasse ich die Auswahl dem Gericht":{"page":1,"x":70.8,"y":438.6}},"sug_proposal_informed":{"Die vorgeschlagene Person ist über den Vorschlag informiert und damit einverstanden.":{"page":1,"x":70.8,"y":460.2}},"sug_reasons":{"Bewegungsunfähigkeit":{"page":1,"x":70.8,"y":338.4},"Verwirrtheitszuständen":{"page":1,"x":70.8,"y":316.7},"sonstiger körperlicher/geistiger Behinderung":{"page":1,"x":70.8,"y":295.1},"Persönlichkeitsveränderung":{"page":1,"x":70.8,"y":273.4},"Auffälligkeiten im Umgang mit Vermögen":{"page":1,"x":70.8,"y":230}},"sug_report":{"soll vom Gericht eingeholt werden.":{"page":2,"x":70.8,"y":739.2},"liegt dem Antrag bei.":{"page":2,"x":70.8,"y":717.6},"werde ich nachreichen.":{"page":2,"x":70.8,"y":695.9}},"sug_relatives_agree":{"Die genannten Angehörigen sind mit einer Betreuung und der Person des Betreuers einverstanden.":{"page":2,"x":70.8,"y":438.5}},"sug_person_view":{"hat keine Kenntnis von dieser Anregung.":{"page":2,"x":70.8,"y":338.4},"hat Kenntnis von dieser Anregung und ihr zugestimmt.":{"page":2,"x":70.8,"y":316.7},"hat Kenntnis von dieser Anregung und ihr nicht zugestimmt.":{"page":2,"x":70.8,"y":295.1},"kann sich zu dieser Anregung nicht äußern.":{"page":2,"x":70.8,"y":273.4}},"sug_communication":{"ist möglich.":{"page":2,"x":70.8,"y":208.4},"ist bedingt möglich.":{"page":2,"x":70.8,"y":186.8},"ist nicht möglich.":{"page":2,"x":70.8,"y":165.1}}}},
  /* Bericht ueber die Fuehrung der Betreuung, ohne Vermoegensuebersicht (Justiz RLP, Stand 04.12.2024), 5 Seiten, 596x842. Leerer Briefkopf, deshalb werden Gericht und Absender aus den Stammdaten gesetzt. Der Vordruck fragt zusaetzlich nach Hausarzt, weiterem Arzt, Orientierung und Verstaendigung - dafuer gibt es im Dokument noch keine Felder, die Zeilen bleiben leer. Seite 5 (Aufwandspauschale) betrifft ehrenamtliche Betreuer und wird nicht befuellt. */
  annual_noassets:{"text":{"stamm.betreuerName":{"page":0,"x":75,"y":812.5,"width":215,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":75,"y":784.8,"width":215,"size":9},"stamm.betreuerTelefon":{"page":0,"x":75,"y":748,"width":215,"size":9},"stamm.gerichtOrt":{"page":0,"x":143,"y":672,"width":86,"size":9},"stamm.gerichtStrasse":{"page":0,"x":75,"y":652,"width":142,"size":9},"stamm.gerichtPlzOrt":{"page":0,"x":75,"y":631.5,"width":142,"size":9},"stamm.aktenzeichen":{"page":0,"x":98,"y":580.5,"width":96,"size":9},"stamm.personName":{"page":0,"x":146,"y":566.5,"width":226,"size":9},"stamm.personGeburtsdatum":{"page":0,"x":441,"y":566.5,"width":86,"size":9,"transform":"date"},"stamm.ortDatum":{"page":3,"x":75,"y":363,"width":190,"size":9},"residence":{"page":0,"x":111,"y":492,"width":386,"size":10,"maxLines":2,"lineHeight":28.5},"personal_impression":{"page":0,"x":111,"y":214,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"care_need_reason":{"page":1,"x":111,"y":516,"width":380,"size":10,"maxLines":3,"lineHeight":27.8},"last_contact":{"page":1,"x":433,"y":412.5,"width":97,"size":9,"transform":"date"},"contact_description":{"page":1,"x":111,"y":271,"width":380,"size":10,"maxLines":8,"lineHeight":28.4},"approx_assets":{"page":2,"x":315,"y":763.5,"width":97,"size":9,"transform":"money"},"goals":{"page":2,"x":111,"y":715.8,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"measures":{"page":2,"x":111,"y":646,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"against_will":{"page":2,"x":111,"y":576.3,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"other_report":{"page":2,"x":111,"y":500.5,"width":380,"size":10,"maxLines":8,"lineHeight":27.8},"discussed_date":{"page":3,"x":166,"y":763.5,"width":118,"size":9,"transform":"date"},"discussed_reason":{"page":3,"x":188,"y":735.8,"width":316,"size":9},"view_contacts":{"page":3,"x":111,"y":666.3,"width":380,"size":10,"maxLines":2,"lineHeight":27.8},"view_goals":{"page":3,"x":111,"y":596.5,"width":380,"size":10,"maxLines":2,"lineHeight":27.7},"view_need":{"page":3,"x":111,"y":526.8,"width":380,"size":10,"maxLines":2,"lineHeight":27.8}},"checks":{"home_placement":{"ja":{"page":0,"x":207,"y":421.5},"nein":{"page":0,"x":236.3,"y":421.5}},"closed_unit":{"ja":{"page":0,"x":422.3,"y":421.5},"nein":{"page":0,"x":451.5,"y":421.5}},"housing_relinquished":{"ja":{"page":0,"x":108.8,"y":393.8},"nein":null,"nicht einschlägig":null},"care_providers":{"versorgt sich selbst":{"page":0,"x":108.8,"y":316.5},"ambulante Pflegedienste":{"page":0,"x":274.5,"y":316.5},"Betreuer/in":{"page":0,"x":108.8,"y":302.3},"Personal des Heims / der Einrichtung":{"page":0,"x":274.5,"y":302.3},"Angehörige":{"page":0,"x":108.8,"y":273.8},"sonstige":{"page":0,"x":108.8,"y":273.8}},"condition_change":{"gebessert":{"page":0,"x":108.8,"y":141},"nicht verändert":{"page":0,"x":199.5,"y":141},"verschlechtert":{"page":0,"x":313.5,"y":141}},"care_need":{"weiter erforderlich":{"page":1,"x":108.8,"y":598.5},"kann aufgehoben werden":{"page":1,"x":108.8,"y":584.3},"Aufgabenbereiche sollten geändert werden":{"page":1,"x":108.8,"y":570}},"contact_frequency":{"monatlich":{"page":1,"x":108.8,"y":353.3},"wöchentlich":{"page":1,"x":198,"y":353.3},"täglich":{"page":1,"x":297.8,"y":353.3},"gemeinsamer Hausstand":{"page":1,"x":371.3,"y":353.3},"vierteljährlich":{"page":1,"x":108.8,"y":339},"nach Bedarf":{"page":1,"x":108.8,"y":339}},"discussed":{"ja":{"page":3,"x":108.8,"y":761.3},"nein":{"page":3,"x":108.8,"y":733.5}}}},
  /* Schlussbericht d. Betreuer/in (AG Bad Duerkheim, F_583_I1763), 2 Seiten, 596x842. Der Vordruck hat kein Feld fuer den Beendigungsgrund - er wird rechts neben die Aktenzeichenzeile geschrieben. 'keine Unterlagen vorhanden' und 'nicht einschlaegig' teilen sich das Kaestchen mit der jeweils gleichbedeutenden Nachbaroption, weil der Vordruck dafuer kein eigenes hat. Ebenso teilen sich Vermoegensaufstellung, Belegliste und sonstige das dritte Anlagenkaestchen; die Bezeichnung traegt das Feld 'Weitere Anlagen' auf der Linie daneben. Der Briefkopf des Gerichts ist eingedruckt und wird nicht ueberschrieben. */
  closing:{"text":{"end_reason":{"page":0,"x":230,"y":600.8,"width":300,"size":9,"prefix":"Grund der Beendigung: "},"changes_since_last":{"page":0,"x":108,"y":493,"width":398,"size":10,"maxLines":2,"lineHeight":27.8},"possible_heirs":{"page":0,"x":108,"y":367.5,"width":398,"size":10,"maxLines":2,"lineHeight":27.7},"documents_date":{"page":0,"x":140,"y":256.5,"width":110,"size":9,"transform":"date"},"documents_recipient":{"page":0,"x":108,"y":194.5,"width":398,"size":10},"documents_pending_reason":{"page":0,"x":108,"y":131.5,"width":398,"size":10},"assets_handover_date":{"page":1,"x":153,"y":738,"width":110,"size":9,"transform":"date"},"assets_recipient":{"page":1,"x":123,"y":676,"width":358,"size":10},"assets_pending_reason":{"page":1,"x":123,"y":585.5,"width":358,"size":10},"attachments_other":{"page":1,"x":375,"y":502,"width":88,"size":8},"stamm.betreuerName":{"page":0,"x":75,"y":812.3,"width":215,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":75,"y":784.5,"width":215,"size":9},"stamm.betreuerTelefon":{"page":0,"x":75,"y":747.8,"width":215,"size":9},"stamm.aktenzeichen":{"page":0,"x":98,"y":603,"width":98,"size":10},"stamm.personName":{"page":0,"x":146,"y":589,"width":242,"size":10},"stamm.personGeburtsdatum":{"page":0,"x":443,"y":589,"width":64,"size":9,"transform":"date"},"stamm.ortDatum":{"page":1,"x":75,"y":377.5,"width":183,"size":9}},"checks":{"documents_status":{"herausgegeben":{"page":0,"x":105.8,"y":255},"noch nicht herausgegeben":{"page":0,"x":105.8,"y":157.5},"keine Unterlagen vorhanden":{"page":0,"x":105.8,"y":157.5}},"assets_managed":{"ja":{"page":1,"x":118.5,"y":778.5},"nein":{"page":1,"x":118.5,"y":549}},"assets_handover_status":{"herausgegeben":{"page":1,"x":118.5,"y":736.5},"noch nicht herausgegeben":{"page":1,"x":118.5,"y":612},"nicht einschlägig":{"page":1,"x":118.5,"y":549}},"attachments":{"Betreuerausweis":{"page":1,"x":105.8,"y":500.3},"Schlussrechnung":{"page":1,"x":230.3,"y":500.3},"Vermögensaufstellung":{"page":1,"x":357.8,"y":500.3},"Belegliste":{"page":1,"x":357.8,"y":500.3},"sonstige":{"page":1,"x":357.8,"y":500.3}}}},
  /* Anregung zur Erweiterung des Aufgabenkreises, 4 Seiten, 595x842. Die Seiten 3 und 4 sind das aerztliche Gutachten und werden nicht vom Buero ausgefuellt. */
  care_extension:{"text":{"ext_name":{"page":0,"x":69,"y":451,"width":250,"size":10},"ext_birth":{"page":0,"x":69,"y":433.9,"width":200,"size":10,"transform":"date"},"ext_address":{"page":0,"x":69,"y":416.7,"width":440,"size":10},"ext_scope_extra1":{"page":0,"x":103,"y":114.5,"width":293,"size":10},"ext_scope_extra2":{"page":0,"x":103,"y":95.7,"width":293,"size":10},"ext_scope_extra3":{"page":0,"x":103,"y":76.5,"width":293,"size":10},"ext_extend_months":{"page":1,"x":115,"y":762.8,"width":86,"size":10},"ext_extend_years":{"page":1,"x":115,"y":744.1,"width":86,"size":10},"ext_doctor":{"page":1,"x":80,"y":613.5,"width":250,"size":10},"ext_report_date":{"page":1,"x":360,"y":612.8,"width":130,"size":10,"transform":"date"},"ext_reference":{"page":0,"x":330,"y":451,"width":180,"size":10,"prefix":"Az. "},"stamm.betreuerName":{"page":0,"x":138,"y":746,"width":162,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":138,"y":728,"width":162,"size":9},"stamm.betreuerTelefon":{"page":0,"x":138,"y":691,"width":162,"size":9},"stamm.gerichtStrasse":{"page":0,"x":67,"y":582,"width":168,"size":10},"stamm.gerichtPlzOrt":{"page":0,"x":67,"y":542,"width":168,"size":10},"stamm.ortDatum":{"page":0,"x":350,"y":752,"width":150,"size":9}},"checks":{"ext_request_type":{"Erweiterung des Aufgabenkreises":{"page":0,"x":65.3,"y":365.1},"Verlängerung der Betreuung":{"page":0,"x":65.3,"y":351.6}},"ext_scopes":{"die Gesundheitssorge":{"page":0,"x":65,"y":216.5},"die Aufenthaltsbestimmung":{"page":0,"x":65,"y":204},"die Entscheidung über unterbringungsähnliche Maßnahmen":{"page":0,"x":65,"y":191.5},"die Entscheidung über die geschlossene Unterbringung":{"page":0,"x":65,"y":179.1},"die Vermögenssorge":{"page":0,"x":65,"y":166.3},"die Wohnungsangelegenheiten":{"page":0,"x":65,"y":153.6},"die Entgegennahme, das Öffnen und das Anhalten der Post":{"page":0,"x":65,"y":141.1},"die Rechts-, Antrags- und Behördenangelegenheiten":{"page":0,"x":65,"y":129.1}},"ext_extend_seven":{"7 Jahre":{"page":1,"x":77.5,"y":723.7}},"ext_report_basis":{"beiliegendes oder bereits vorliegendes fachärztliches Zeugnis / Gutachten":{"page":1,"x":42,"y":662}},"ext_attest_status":{"Ein entsprechendes Attest wird nachgereicht.":{"page":1,"x":41.7,"y":594.3},"Ein entsprechendes ärztliches Attest habe ich angefordert und wird Ihnen vom Arzt direkt übersandt.":{"page":1,"x":41.7,"y":582.5},"Ein ärztliches Attest soll vom Gericht eingeholt werden.":{"page":1,"x":41.5,"y":557.3}},"ext_person_view":{"ist mit dieser Vorgehensweise einverstanden.":{"page":1,"x":76.1,"y":477.4},"ist mit dieser Vorgehensweise nicht einverstanden.":{"page":1,"x":76.1,"y":464.7},"kann sich zu dieser Anregung nicht äußern.":{"page":1,"x":76.1,"y":452.9},"hat keine Kenntnis von der Anregung.":{"page":1,"x":76.1,"y":440.2}}}},
  /* Mitteilung ueber den Tod d. Betreuten, 1 Seite, 595x842 */
  death_notice_court:{"text":{"death_name":{"page":0,"x":74,"y":427.5,"width":440,"size":10},"death_birth":{"page":0,"x":74,"y":410.4,"width":200,"size":10,"transform":"date"},"death_address":{"page":0,"x":74,"y":393.4,"width":440,"size":10},"death_reference":{"page":0,"x":218,"y":363.6,"width":196,"size":10},"death_date":{"page":0,"x":397,"y":257,"width":66,"size":9,"transform":"date"},"stamm.betreuerName":{"page":0,"x":144,"y":747,"width":162,"size":9},"stamm.betreuerAnschrift":{"page":0,"x":144,"y":729,"width":162,"size":9},"stamm.betreuerTelefon":{"page":0,"x":144,"y":692,"width":162,"size":9},"stamm.gerichtStrasse":{"page":0,"x":72,"y":583,"width":170,"size":10},"stamm.gerichtPlzOrt":{"page":0,"x":72,"y":543,"width":170,"size":10},"stamm.ortDatum":{"page":0,"x":356,"y":752,"width":150,"size":9}}},
  child_benefit_application:{
    text:{
      kg_number:{page:1,x:60,y:795,width:205,size:8.5},
      kg_phone:{page:1,x:402,y:710,width:165,size:8.5},
      kg_attachments_count:{page:1,x:300,y:651,width:60,size:9},
      kg_tax_id:{page:1,x:59,y:575,width:215,size:7.5,font:'courier',transform:'digits',charStep:11.1},
      kg_last_name:{page:1,x:59,y:533,width:380,size:8.5},
      kg_title:{page:1,x:450,y:533,width:115,size:8.5},
      kg_first_name:{page:1,x:59,y:502,width:300,size:8.5},
      kg_birth_name:{page:1,x:370,y:502,width:195,size:8.2},
      kg_birth_date:{page:1,x:59,y:470,width:70,size:8.5,transform:'date'},
      kg_birth_place:{page:1,x:136,y:470,width:175,size:8.5},
      kg_gender:{page:1,x:320,y:470,width:42,size:7.5},
      kg_nationality:{page:1,x:370,y:470,width:195,size:8.2},
      kg_address:{page:1,x:59,y:421,width:505,size:8.3,maxLines:2,lineHeight:9.5},
      kg_marital_since:{page:1,x:157,y:368,width:85,size:8.2,transform:'date'},
      kg_partner_tax_id:{page:1,x:59,y:297,width:215,size:7.5,font:'courier',transform:'digits',charStep:11.1},
      kg_partner_name:{page:1,x:59,y:254,width:190,size:8.2},
      kg_partner_birth:{page:1,x:59,y:222,width:70,size:8.2,transform:'date'},
      kg_partner_nationality:{page:1,x:136,y:222,width:175,size:8.2},
      kg_partner_gender:{page:1,x:320,y:222,width:42,size:7.5},
      kg_partner_birth_name:{page:1,x:370,y:222,width:195,size:8.0},
      kg_partner_address:{page:1,x:59,y:188,width:505,size:8.0,maxLines:2,lineHeight:9},
      kg_iban:{page:1,x:59,y:121,width:475,size:7,font:'courier',transform:'compact',charStep:10.25},
      kg_bic:{page:1,x:59,y:88,width:150,size:7.4,font:'courier',transform:'compact',charStep:10.4},
      kg_bank:{page:1,x:218,y:88,width:347,size:8.2},
      kg_account_holder:{page:1,x:221,y:46,width:344,size:8.2},
      kg_recipient_name:{page:2,x:49,y:737,width:515,size:8.5},
      kg_recipient_address:{page:2,x:49,y:704,width:515,size:8.2,maxLines:2,lineHeight:9.5},
      kg_signature_date:{page:2,x:49,y:136,width:130,size:8.5,transform:'date'},
      kg_partner_consent_date:{page:2,x:49,y:70,width:130,size:8.5,transform:'date'}
    },
    checks:{
      kg_marital_status:{
        'ledig':{page:1,x:61,y:365},'verheiratet':{page:1,x:253,y:380},'eingetragene Lebenspartnerschaft':{page:1,x:352,y:380},
        'geschieden':{page:1,x:253,y:365},'aufgehobene Lebenspartnerschaft':{page:1,x:352,y:365},
        'verwitwet':{page:1,x:253,y:350},'dauernd getrennt lebend':{page:1,x:352,y:350}
      },
      kg_account_holder_type:{'antragstellende Person':{page:1,x:61,y:61},'andere Person':{page:1,x:61,y:47}},
      kg_consent_partner:{'ja':{page:2,x:298,y:63}}
    },
    tables:{
      kg_children_current:{page:2,maxRows:5,rowY:[570,550,530,510,490],columns:{
        name:{x:49,width:143,size:7.7},birthDate:{x:193,width:62,size:7.5,transform:'date'},gender:{x:260,width:39,size:7.2},familyOffice:{x:306,width:258,size:7.5}
      }},
      kg_children_other:{page:2,maxRows:4,rowY:[405,385,365,345],columns:{
        name:{x:49,width:143,size:7.7},birthDate:{x:193,width:62,size:7.5,transform:'date'},gender:{x:260,width:39,size:7.2},recipient:{x:305,width:124,size:7.3},familyOffice:{x:435,width:129,size:7.3}
      }}
    }
  },

  child_benefit_child_annex:{
    text:{
      kgan_applicant_name:{page:0,x:61,y:775,width:210,size:8.2},
      kgan_kindergeld_number:{page:0,x:61,y:746,width:210,size:8.2},
      kgan_application_date:{page:0,x:308,y:668,width:88,size:8.4,transform:'date'},
      kgan_sequence_number:{page:0,x:120,y:638,width:55,size:8.4},
      kgan_child_tax_id:{page:0,x:61,y:550,width:210,size:7.3,font:'courier',transform:'digits',charStep:13.9},
      kgan_child_last_name:{page:0,x:61,y:514,width:300,size:8.3},
      kgan_child_title:{page:0,x:370,y:514,width:170,size:8.3},
      kgan_child_first_name:{page:0,x:61,y:481,width:300,size:8.3},
      kgan_child_birth_name:{page:0,x:370,y:481,width:170,size:8.3},
      kgan_child_birth_date:{page:0,x:61,y:448,width:70,size:8.2,transform:'date'},
      kgan_child_birth_place:{page:0,x:137,y:448,width:175,size:8.2},
      kgan_child_gender:{page:0,x:319,y:448,width:48,size:7.7},
      kgan_child_nationality:{page:0,x:371,y:448,width:165,size:8.0},
      kgan_child_other_address:{page:0,x:61,y:414,width:484,size:8.0,maxLines:2,lineHeight:9},
      kgan_child_other_address_reason:{page:0,x:61,y:375,width:484,size:7.8,maxLines:2,lineHeight:8.8},
      kgan_other_person_last_name:{page:0,x:79,y:137,width:195,size:7.8},
      kgan_other_person_first_name:{page:0,x:291,y:137,width:145,size:7.8},
      kgan_other_person_birth_date:{page:0,x:500,y:137,width:65,size:7.8,transform:'date'},
      kgan_other_person_address:{page:0,x:79,y:104,width:486,size:7.6,maxLines:2,lineHeight:8.4},
      kgan_other_person_nationality:{page:0,x:79,y:69,width:195,size:7.7},
      kgan_other_person_notes:{page:0,x:291,y:69,width:274,size:7.2,maxLines:2,lineHeight:8.2},

      kgan_adult_period_from:{page:1,x:443,y:715,width:55,size:7.7,transform:'date'},
      kgan_adult_period_to:{page:1,x:529,y:715,width:55,size:7.7,transform:'date'},
      kgan_adult_education_name:{page:1,x:98,y:662,width:310,size:7.7,maxLines:2,lineHeight:8.6},
      kgan_degree:{page:1,x:96,y:239,width:310,size:7.5,maxLines:2,lineHeight:8.4},
      kgan_degree_end:{page:1,x:421,y:239,width:80,size:7.6,transform:'date'},
      kgan_career_goal:{page:1,x:96,y:210,width:474,size:7.6},
      kgan_employment_period:{page:1,x:421,y:146,width:145,size:7.5},
      kgan_employer_1:{page:1,x:113,y:97,width:455,size:7.3,maxLines:2,lineHeight:8.1},
      kgan_employer_2:{page:1,x:113,y:47,width:455,size:7.3,maxLines:2,lineHeight:8.1},
      kgan_weekly_hours:{page:1,x:421,y:28,width:55,size:8.0},

      kgan_prior_recipient:{page:2,x:79,y:607,width:282,size:7.5},
      kgan_prior_recipient_birth:{page:2,x:374,y:607,width:75,size:7.5,transform:'date'},
      kgan_prior_period:{page:2,x:450,y:607,width:115,size:7.5},
      kgan_prior_office:{page:2,x:79,y:581,width:362,size:7.3,maxLines:2,lineHeight:8.1},
      kgan_prior_number:{page:2,x:450,y:581,width:115,size:7.4},
      kgan_public_person:{page:2,x:79,y:396,width:350,size:7.5},
      kgan_public_person_birth:{page:2,x:450,y:396,width:90,size:7.5,transform:'date'},
      kgan_foreign_recipient:{page:2,x:79,y:253,width:295,size:7.5},
      kgan_foreign_recipient_birth:{page:2,x:450,y:253,width:95,size:7.5,transform:'date'},
      kgan_foreign_benefit_type:{page:2,x:79,y:226,width:230,size:7.5},
      kgan_foreign_amount:{page:2,x:360,y:226,width:80,size:7.5,transform:'money'},
      kgan_foreign_period:{page:2,x:450,y:226,width:115,size:7.5},
      kgan_foreign_office:{page:2,x:79,y:202,width:360,size:7.2,maxLines:2,lineHeight:8},
      kgan_foreign_reference:{page:2,x:450,y:202,width:115,size:7.4},

      kgan_work_person:{page:3,x:79,y:651,width:350,size:7.5},
      kgan_work_period:{page:3,x:450,y:651,width:115,size:7.5},
      kgan_work_employer:{page:3,x:79,y:625,width:486,size:7.3,maxLines:2,lineHeight:8.1},
      kgan_work_employer_address:{page:3,x:79,y:599,width:486,size:7.3,maxLines:2,lineHeight:8.1},
      kgan_work_country:{page:3,x:79,y:573,width:486,size:7.5},
      kgan_signature_date:{page:3,x:59,y:402,width:115,size:8.2,transform:'date'}
    },
    checks:{
      kgan_child_gender:{'männlich':{page:0,x:321,y:505},'weiblich':{page:0,x:338,y:505},'divers':{page:0,x:353,y:505},'keine Angabe':{page:0,x:365,y:505}},
      kgan_relation_applicant:{'leibliches Kind':{page:0,x:247,y:277},'Adoptivkind':{page:0,x:317,y:277},'Pflegekind':{page:0,x:388,y:277},'Stiefkind':{page:0,x:458,y:277},'Enkelkind':{page:0,x:529,y:277}},
      kgan_relation_partner:{'leibliches Kind':{page:0,x:247,y:248},'Adoptivkind':{page:0,x:317,y:248},'Pflegekind':{page:0,x:388,y:248},'Stiefkind':{page:0,x:458,y:248},'Enkelkind':{page:0,x:529,y:248}},
      kgan_relation_other:{'leibliches Kind':{page:0,x:247,y:218},'Adoptivkind':{page:0,x:317,y:218},'Pflegekind':{page:0,x:388,y:218},'Stiefkind':{page:0,x:458,y:218},'Enkelkind':{page:0,x:529,y:218}},
      kgan_adult_evidence:{'sind beigefügt':{page:1,x:289,y:747},'liegen bereits vor':{page:1,x:369,y:747},'werden nachgereicht':{page:1,x:465,y:747}},
      kgan_adult_status:{
        'Schul-, Hochschul- oder Berufsausbildung':{page:1,x:88,y:699},'sonstige Ausbildungsmaßnahme':{page:1,x:88,y:616},
        'Ausbildungsplatzmangel':{page:1,x:88,y:533},'Freiwilligendienst':{page:1,x:88,y:493},
        'Übergangszeit bis vier Monate':{page:1,x:88,y:376},'arbeitsuchend und ohne Beschäftigung':{page:1,x:88,y:350}
      },
      kgan_completed_training:{'ja':{page:1,x:424,y:279},'nein':{page:1,x:480,y:279}},
      kgan_employed:{'ja':{page:1,x:424,y:198},'nein':{page:1,x:480,y:198}},
      kgan_employment_type:{'Minijob':{page:1,x:104,y:159},'andere Erwerbstätigkeit':{page:1,x:104,y:134},'weitere Erwerbstätigkeit':{page:1,x:104,y:90}},
      kgan_disability:{'ja':{page:2,x:457,y:741},'nein':{page:2,x:514,y:741}},
      kgan_prior_benefit:{'ja':{page:2,x:87,y:634},'nein':{page:2,x:297,y:634}},
      kgan_public_service:{'ja':{page:2,x:87,y:463},'nein':{page:2,x:297,y:463}},
      kgan_federal_institution:{'ja':{page:2,x:457,y:446},'nein':{page:2,x:514,y:446}},
      kgan_ba_jobcenter:{'ja':{page:2,x:457,y:424},'nein':{page:2,x:514,y:424}},
      kgan_foreign_benefit:{'ja':{page:2,x:87,y:279},'nein':{page:2,x:297,y:279}},
      kgan_work_abroad:{'ja':{page:3,x:457,y:739},'nein':{page:3,x:514,y:739}},
      kgan_foreign_state_service:{'ja':{page:3,x:457,y:716},'nein':{page:3,x:514,y:716}},
      kgan_seconded:{'ja':{page:3,x:457,y:693},'nein':{page:3,x:514,y:693}},
    }
  },
  child_benefit_diversion:{
    text:{
      kga_kindergeld_number:{page:0,x:61,y:786,width:205,size:9},
      kga_tax_id:{page:0,x:62,y:742,width:205,size:8,transform:'digits',charStep:17},
      kga_phone:{page:0,x:389,y:714,width:160,size:9},
      kga_last_name:{page:0,x:60,y:576,width:205,size:9},
      kga_first_name:{page:0,x:273,y:576,width:205,size:9},
      kga_birth:{page:0,x:483,y:576,width:70,size:9,transform:'date'},
      kga_address:{page:0,x:60,y:524,width:490,size:9,maxLines:2,lineHeight:10},
      kga_iban:{page:0,x:59,y:398,width:490,size:7.3,font:'courier',transform:'compact',charStep:15.5},
      kga_bic:{page:0,x:59,y:372,width:150,size:8,font:'courier',transform:'compact',charStep:13.7},
      kga_bank:{page:0,x:224,y:372,width:325,size:8.5},
      kga_account_holder:{page:0,x:59,y:330,width:490,size:9},
      kga_father:{page:1,x:95,y:685,width:455,size:8.5,maxLines:2,lineHeight:10},
      kga_mother:{page:1,x:95,y:634,width:455,size:8.5,maxLines:2,lineHeight:10},
      kga_other_recipient:{page:1,x:265,y:579,width:285,size:8.5},
      kga_family_office:{page:1,x:142,y:545,width:220,size:8.5},
      kga_current_kg_number:{page:1,x:423,y:545,width:127,size:8.5},
      kga_father_support_amount:{page:1,x:267,y:514,width:92,size:8.5,transform:'money'},
      kga_mother_support_amount:{page:1,x:267,y:468,width:92,size:8.5,transform:'money'},
      kga_signature_date:{page:1,x:45,y:245,width:120,size:9,transform:'date'}
    },
    checks:{
      kga_own_flat:{'ja':{page:0,x:466,y:501},'nein':{page:0,x:516,y:501}},
      kga_same_house_separate_flat:{'ja':{page:0,x:466,y:473},'nein':{page:0,x:516,y:473}},
      kga_eligibility:{
        'Schulausbildung':{page:0,x:60,y:265},'Berufsausbildung':{page:0,x:60,y:249},'Studium':{page:0,x:60,y:233},
        'Ausbildungsplatzsuche':{page:0,x:60,y:217},'Freiwilligendienst':{page:0,x:60,y:201},
        'arbeitsuchend und ohne Beschäftigung':{page:0,x:60,y:185},'Übergangszeit bis vier Monate':{page:0,x:60,y:169},
        'Behinderung – außerstande, sich selbst zu unterhalten':{page:0,x:60,y:152}
      },
      kga_evidence:{'beigefügt':{page:0,x:60,y:104},'liegen bereits vor':{page:0,x:60,y:88},'werden nachgereicht':{page:0,x:60,y:72}},
      kga_current_recipient:{'Vater':{page:1,x:168,y:617},'Mutter':{page:1,x:168,y:594},'sonstige Person':{page:1,x:168,y:571}},
      kga_father_support:{'kein Unterhalt':{page:1,x:119,y:528},'Unterhalt wird geleistet':{page:1,x:119,y:512}},
      kga_mother_support:{'kein Unterhalt':{page:1,x:119,y:482},'Unterhalt wird geleistet':{page:1,x:119,y:466}}
    }
  }
};
function coordinateMappedAppFieldIds(reportId){const m=OFFICIAL_COORDINATE_MAPS[reportId];return new Set(m?[...Object.keys(m.text||{}),...Object.keys(m.checks||{}),...Object.keys(m.tables||{})]:[])}
function cleanPdfText(v){return String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()}
function coordinateValue(v,transform){let s=cleanPdfText(v);if(transform==='date')s=normalizePdfDate(s);if(transform==='digits')s=s.replace(/\D/g,'');if(transform==='compact')s=s.replace(/\s+/g,'');if(transform==='money'&&s)s=normalizePdfValue(Number(String(s).replace(/\./g,'').replace(',','.'))||s);return s}
function fitCoordinateFont(font,text,width,preferred,min=5.5){let size=preferred||9;while(size>min&&font.widthOfTextAtSize(text,size)>width)size-=.25;return size}
function wrapCoordinateText(font,text,width,size,maxLines=1){const words=cleanPdfText(text).split(' ').filter(Boolean),lines=[];let line='';for(const word of words){const test=line?line+' '+word:word;if(font.widthOfTextAtSize(test,size)<=width)line=test;else{if(line)lines.push(line);line=word;if(lines.length>=maxLines-1)break}}if(line&&lines.length<maxLines)lines.push(line);return lines}
function drawCoordinateText(page,font,courier,spec,value,debug,label){if(!page||!font||!courier||!spec||!Number.isFinite(spec.x)||!Number.isFinite(spec.y))return;const selected=spec.font==='courier'?courier:font;let text=coordinateValue(value,spec.transform);if(!text&&!debug)return;/* Manche Vordrucke bringen bereits einen Musterwert mit (etwa ein Erzeugungsdatum oder eine
   vorberechnete Null). 'clear' deckt die Stelle vorher weiss ab, damit nicht zwei Angaben
   uebereinander stehen. */
if(spec.clear&&text)page.drawRectangle({x:spec.x-1,y:spec.y-2.5,width:(spec.width||150)+2,height:(spec.size||9)+5,color:PDFLib.rgb(1,1,1)});/* Manche Vordrucke haben kein eigenes Feld fuer eine Angabe; dann wird sie mit einem kurzen
   Vorspann an eine vorhandene Zeile gehaengt, damit sie ohne Beschriftung lesbar bleibt. */
if(spec.prefix&&text)text=spec.prefix+text;const size=fitCoordinateFont(selected,text,spec.width||150,spec.size||9);if(spec.charStep&&text){[...text].forEach((ch,i)=>page.drawText(ch,{x:spec.x+i*spec.charStep,y:spec.y,size,font:selected,color:PDFLib.rgb(0,0,0)}))}else{const lines=wrapCoordinateText(selected,text,spec.width||150,size,spec.maxLines||1);lines.forEach((line,i)=>page.drawText(line,{x:spec.x,y:spec.y-i*(spec.lineHeight||size+1),size,font:selected,color:PDFLib.rgb(0,0,0)}))}if(debug){page.drawRectangle({x:spec.x,y:spec.y-2-(spec.maxLines||1)*(spec.lineHeight||size+1),width:spec.width||150,height:(spec.maxLines||1)*(spec.lineHeight||size+1)+4,borderColor:PDFLib.rgb(1,0,0),borderWidth:.45});page.drawText(String(label||''),{x:spec.x,y:spec.y+size+2,size:4.5,font,color:PDFLib.rgb(1,0,0)})}}
function drawCoordinateCheck(page,font,spec,debug,label){if(!page||!font||!spec||!Number.isFinite(spec.x)||!Number.isFinite(spec.y))return;page.drawText('X',{x:spec.x+1.5,y:spec.y+1.2,size:8.5,font,color:PDFLib.rgb(0,0,0)});if(debug){page.drawRectangle({x:spec.x,y:spec.y,width:12,height:12,borderColor:PDFLib.rgb(1,0,0),borderWidth:.45});page.drawText(String(label||''),{x:spec.x+14,y:spec.y+3,size:4.5,font,color:PDFLib.rgb(1,0,0)})}}
async function createCoordinatePdf(reportId,options={}){const cfg=OFFICIAL_PDF_TEMPLATES[reportId],map=OFFICIAL_COORDINATE_MAPS[reportId];if(!map)throw new Error('Keine Koordinatenzuordnung vorhanden.');const reportData=options.reportData||null,getValue=(id)=>id.startsWith('stamm.')?(typeof window!=='undefined'&&window.__stammwertV262?window.__stammwertV262(id.slice(6)):''):(reportData?.fields?.[id]?.value??reportFieldValue(reportId,id));const pdf=await PDFLib.PDFDocument.load(await embeddedPdfBytes(cfg.elementId),{ignoreEncryption:true});/* XFA/Adobe-Designer-Daten vor dem Beschreiben entfernen: Sie werden für den koordinatenbasierten Export nicht benötigt und können pdf-lib beim Speichern mit undefinierten Objektreferenzen abbrechen lassen. */try{const form=pdf.getForm();if(typeof form.hasXFA==='function'&&form.hasXFA()&&typeof form.deleteXFA==='function')form.deleteXFA()}catch(xfaError){console.warn('XFA-Bereinigung übersprungen',xfaError)}/* Unicode-faehige Schrift, sonst scheitert der Export an jedem Namen ausserhalb von WinAnsi. */
const schriften=(typeof window!=='undefined'&&window.unifiedDocumentFonts)?await window.unifiedDocumentFonts(pdf):null;
const font=schriften?.regular||await pdf.embedFont(PDFLib.StandardFonts.Helvetica),courier=schriften?.unicode?schriften.regular:await pdf.embedFont(PDFLib.StandardFonts.Courier),pages=pdf.getPages(),log={filled:[],missing:[]};/* Passt eine Angabe nicht in die vorgesehenen Zeilen, wird sie NICHT gekuerzt: der Fall wird
   gemeldet und der Export bricht ab, damit nichts unbemerkt fehlt. */
const zuLang=[];
for(const [appId,spec] of Object.entries(map.text||{})){const value=getValue(appId);drawCoordinateText(pages[spec.page],font,courier,spec,value,!!options.debug,appId);if(!isEmpty(value)){log.filled.push(appId);if(!spec.charStep){const f=spec.font==='courier'?courier:font;const roh=cleanPdfText(coordinateValue(value,spec.transform));const gr=fitCoordinateFont(f,roh,spec.width||150,spec.size||9);const zeilen=wrapCoordinateText(f,roh,spec.width||150,gr,spec.maxLines||1);const norm=(t)=>String(t).replace(/\s+/g,' ').trim();if(norm(zeilen.join(' '))!==norm((spec.prefix||'')+roh))zuLang.push({label:schemaField(appId,reportId)?.label||appId,text:roh})}}}/* Eine gewaehlte Option ohne Kreuzposition wuerde spurlos verschwinden. Solche Faelle werden
   gesammelt und lassen den Export scheitern, statt die Angabe stillschweigend zu schlucken. */
const ohnePosition=[];
for(const [appId,choices] of Object.entries(map.checks||{})){const raw=getValue(appId),vals=Array.isArray(raw)?raw:[raw];for(const val of vals){const spec=choices[val];if(spec){drawCoordinateCheck(pages[spec.page],font,spec,!!options.debug,appId+': '+val);log.filled.push(appId)}/* null bedeutet: dieser Wert wird im Vordruck bewusst durch ein LEERES Kaestchen ausgedrueckt. */else if(spec!==null&&!isEmpty(val))ohnePosition.push({label:schemaField(appId,reportId)?.label||appId,text:String(val)})}}
  /* Zwei Bauformen: 'rowY' fuellt die Zeilen der Reihe nach (freies Zeilenraster). 'zeilen' ordnet
   jeder Zeile ueber den Wert einer Spalte eine feste Position zu - dafuer, dass viele Vordrucke
   keine freie Liste haben, sondern vorgedruckte Kategorien. 'zuordnenNach' darf mehrere Spalten
   nennen; die erste, die eine Zeile trifft, gewinnt (z. B. erst die Kategorie, sonst die Art).
   '*' ist die Auffangzeile. Treffen mehrere Posten dieselbe Zeile, werden sie zusammengefasst:
   Betraege addiert, Beschriftungen verbunden - so, wie man den Vordruck von Hand ausfuellen wuerde.
   Passt ein Posten in keine Zeile, bricht der Export mit Hinweis ab, statt ihn zu verschlucken. */
for(const [appId,table] of Object.entries(map.tables||{})){
  const field=schemaField(appId,reportId),def=OFFICIAL_STRUCTURED_TABLES[field?.tableKey];
  const rows=officialStructuredRows(getValue(appId),def).filter(r=>!isEmpty(r)).slice(0,table.maxRows||Infinity);
  const gruppen=new Map();
  rows.forEach((row,i)=>{
    let y,zeileSpec=null;
    if(table.zeilen){
      const spalten=[].concat(table.zuordnenNach||'type');
      let treffer;
      for(const spalte of spalten){
        const schluessel=String(row?.[spalte]||'').trim();
        if(schluessel&&table.zeilen[schluessel]!==undefined){treffer=table.zeilen[schluessel];break}
      }
      if(treffer===undefined)treffer=table.zeilen['*'];
      if(treffer===undefined){
        ohnePosition.push({label:field?.label||appId,text:Object.values(row||{}).map(v=>String(v??'').trim()).filter(Boolean).join(' · ')});
        return;
      }
      y=treffer.y; zeileSpec=treffer;
    }else{
      y=(table.rowY||[])[i];
      if(y===undefined){ohnePosition.push({label:field?.label||appId,text:Object.values(row||{}).map(v=>String(v??'').trim()).filter(Boolean).join(' · ')});return}
    }
    if(!gruppen.has(y))gruppen.set(y,{zeileSpec,posten:[]});
    gruppen.get(y).posten.push(row);
  });

  for(const [y,{zeileSpec,posten}] of gruppen){
    /* Einzelne Zeilen weichen im Vordruck ab (laengere Beschriftung, fehlende Spalte). Sie duerfen
       die Spalten ueberschreiben; `false` bedeutet: diese Spalte gibt es in dieser Zeile nicht. */
    const abweichung=(zeileSpec&&zeileSpec.spalten)||{};
    for(const [col,spec0] of Object.entries(table.columns||{})){
      if(abweichung[col]===false)continue;
      const spec={...spec0,...(abweichung[col]||{}),page:table.page,y};
      let wert;
      if(spec.transform==='money'){
        const summe=posten.reduce((s,r)=>s+(Number(String(r?.[col]??'').replace(/\./g,'').replace(',','.'))||0),0);
        wert=summe?summe:'';
      }else{
        wert=[...new Set(posten.map(r=>String(r?.[col]??'').trim()).filter(Boolean))].join(' · ');
      }
      drawCoordinateText(pages[table.page],font,courier,spec,wert,!!options.debug,appId+'@'+y+'.'+col);
    }
  }
  if(rows.length)log.filled.push(appId);
}
  /* Was der Vordruck nicht fassen kann, kommt auf ein Beiblatt - genau so, wie die Formulare es
   selbst vorsehen ("Für weitere Mitteilungen bitte Beiblatt verwenden!"). Das ist kein Ersatz für
   die Zuordnung: der Vordruck wird vollstaendig befuellt, das Beiblatt traegt nur, was daneben
   keinen Platz hat, jeweils unter seiner Feldbezeichnung. */
  /* Tabellen (Array von Objekten) fuer das Beiblatt lesbar machen: je Zeile die nicht-leeren
     Werte mit ' · ' verbinden, Zeilen mit Zeilenumbruch. */
  const __cfWertText=(wert)=>{
    if(Array.isArray(wert))return wert.map(z=>(z&&typeof z==='object')
      ?Object.values(z).filter(v=>!isEmpty(v)).join(' · '):String(z)).filter(Boolean).join('\n');
    if(wert&&typeof wert==='object')return Object.entries(wert).filter(([,v])=>!isEmpty(v)).map(([k,v])=>k+': '+v).join('\n');
    return String(wert==null?'':wert);
  };
  const beiblatt=[...zuLang,...ohnePosition];
  if(!reportData){
    const zugeordnet=officialMappedAppFieldIds(reportId);
    for(const feld of allSchemaFields(reportId)){
      if(zugeordnet.has(feld.id))continue;
      /* Unterschriftsfelder tragen boolesche Schaltwerte - auf dem Beiblatt haetten sie nichts verloren. */
      if(feld.type==='signatureOwn'||feld.type==='signatureExternal')continue;
      const wert=reportFieldValue(reportId,feld.id);
      if(isEmpty(wert))continue;
      beiblatt.push({label:feld.label||feld.id,text:__cfWertText(wert)});
    }
  }
  if(beiblatt.length)await zeichneBeiblatt(pdf,font,schriften?.bold||font,reportId,beiblatt);
  const bytes=await pdf.save({useObjectStreams:false});return {bytes,log,unmapped:[],beiblatt:beiblatt.map(e=>e.label)}}

/* Beiblatt: A4-Seiten im Stil des Vordrucks, jede Angabe unter ihrer Bezeichnung. */
async function zeichneBeiblatt(pdf,font,fett,reportId,eintraege){
  const titel=REPORTS.find(r=>r.id===reportId)?.title||reportId;
  const person=[state.caseData?.person?.fullName,state.caseData?.care?.fileNumber].filter(Boolean).join(' · ');
  const RAND=56,BREITE=595-2*RAND,ZEILE=12.5;
  let seite=null,y=0,nummer=0;
  const neueSeite=()=>{
    seite=pdf.addPage([595,842]);nummer++;y=842-RAND;
    seite.drawText(`Beiblatt zum Vordruck „${titel}"`,{x:RAND,y,size:12,font:fett});y-=15;
    if(person){seite.drawText(person,{x:RAND,y,size:9,font});y-=12}
    seite.drawText('Angaben, für die der Vordruck keinen Platz vorsieht.',{x:RAND,y,size:8.5,font});y-=6;
    seite.drawLine({start:{x:RAND,y},end:{x:RAND+BREITE,y},thickness:.6});y-=18;
  };
  neueSeite();
  for(const {label,text} of eintraege){
    const zeilen=wrapCoordinateText(font,text,BREITE,9.5,400);
    if(y-(zeilen.length+2)*ZEILE<RAND+20)neueSeite();
    seite.drawText(String(label),{x:RAND,y,size:9.5,font:fett});y-=ZEILE;
    for(const zeile of zeilen){seite.drawText(zeile,{x:RAND,y,size:9.5,font});y-=ZEILE}
    y-=6;
  }
  for(let i=0;i<nummer;i++){
    const s=pdf.getPages()[pdf.getPageCount()-nummer+i];
    s.drawText(`Beiblatt Seite ${i+1} von ${nummer}`,{x:595-RAND-110,y:RAND-14,size:7.5,font});
  }
}
async function downloadCoordinateTestPdf(reportId){const ziel=reportId||currentReport;try{toast('Koordinaten-Test-PDF wird erzeugt …');const result=await createCoordinatePdf(ziel,{debug:false});downloadPdfBytes(result.bytes,exportBaseName(ziel)+' Koordinatentest.pdf');toast('Koordinaten-Test-PDF wurde erstellt. Es enthält die aktuell eingetragenen Werte zur visuellen Positionskontrolle.')}catch(e){console.error('Koordinatentest fehlgeschlagen',e);toast('Koordinatentest fehlgeschlagen: '+(e?.message||String(e)))}}

const __serverVorlagenCache=new Map();
async function embeddedPdfBytes(elementId){
  /* Eigenformular-Vordruck (Formulareditor): Bytes liegen nicht in einem Vorlagen-Block, sondern
     serverseitig unter /api/formular-vorlagen/<id> bzw. - Lokal/Aussendienst - eingebettet im
     __cfPdfEmbed-Speicher. Der Editor legt frisch Hochgeladenes zusaetzlich in den Sitzungs-Cache,
     damit die Vorschau sofort ohne Netzweg erscheint. */
  if(typeof elementId==='string'&&elementId.indexOf('customtpl:')===0){
    const formId=elementId.slice('customtpl:'.length);
    const cache=(window.__cfPdfBytesCache=window.__cfPdfBytesCache||new Map());
    if(cache.has(formId))return cache.get(formId);
    /* Offline (Lokal/Aussendienst): die Bytes stehen als eingebetteter pdf-base64-Block
       (cfpdf:<id>) oder - falls ein Boot-Skript sie schon hydriert hat - in __cfPdfEmbed. */
    const embedEl=document.getElementById('cfpdf:'+formId);
    const embed=(embedEl?embedEl.textContent.trim():'')||(window.__cfPdfEmbed&&window.__cfPdfEmbed[formId])||'';
    if(embed){const raw=atob(embed),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);cache.set(formId,bytes);return bytes;}
    if(/^https?:$/.test(location.protocol)){
      let antwort=null;
      try{antwort=await fetch('/api/formular-vorlagen/'+encodeURIComponent(formId),{credentials:'same-origin'})}catch(_e){}
      if(!antwort||!antwort.ok)throw new Error('Der PDF-Vordruck dieses Formulars konnte nicht geladen werden.');
      const bytes=new Uint8Array(await antwort.arrayBuffer());
      cache.set(formId,bytes);
      return bytes;
    }
    throw new Error('Für dieses Eigenformular ist kein PDF-Vordruck hinterlegt.');
  }
  const el=document.getElementById(elementId);
  const t=el?el.textContent.trim():'';
  if(t){const raw=atob(t),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes}
  /* Schlanke Online-Auslieferung (PDF-Umbauplan Phase 2, 13.08.2026): der Server leert die
     Vorlagen-Bloecke beim Ausliefern (Marker data-server-template) und liefert die Vorlage
     einzeln erst im Exportmoment. Einmal geholte Bytes bleiben im Sitzungs-Cache. Unter
     file:// (Lokal-/Aussendienstdatei) sind die Bloecke immer befuellt - dieser Zweig ist
     dort nie erreichbar. */
  if(el&&el.hasAttribute('data-server-template')&&/^https?:$/.test(location.protocol)){
    if(__serverVorlagenCache.has(elementId))return __serverVorlagenCache.get(elementId);
    let antwort=null;
    try{antwort=await fetch('/api/pdf-vorlagen/'+encodeURIComponent(elementId),{credentials:'same-origin'})}catch(_e){}
    if(!antwort||!antwort.ok)throw new Error('Die PDF-Vorlage konnte nicht vom Server geladen werden. Bitte Verbindung prüfen und erneut versuchen.');
    const bytes=new Uint8Array(await antwort.arrayBuffer());
    __serverVorlagenCache.set(elementId,bytes);
    return bytes;
  }
  throw new Error('Eingebettete PDF-Vorlage fehlt.');
}
function reportFieldValue(reportId,id){return state.reports?.[reportId]?.fields?.[id]?.value??''}
function normalizePdfDate(v){if(v===undefined||v===null||v==='')return '';const m=String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[3]}.${m[2]}.${m[1]}`:String(v)}
function normalizePdfValue(value){if(typeof value==='number'&&Number.isFinite(value))return String(Math.round(value*100)/100).replace('.',',');return normalizePdfDate(value)}
function setPdfText(form,name,value,log){if(value===undefined||value===null||String(value).trim()==='')return;try{form.getTextField(name).setText(normalizePdfValue(value));log.filled.push(name)}catch(e){log.missing.push(name)}}
function setPdfCheck(form,name,on,log){if(!on)return;try{form.getCheckBox(name).check();log.filled.push(name)}catch(e){log.missing.push(name)}}
function setPdfRadio(form,name,value,log){if(!value)return;try{const r=form.getRadioGroup(name),opts=r.getOptions(),needle=String(value).toLowerCase();const hit=opts.find(o=>o.toLowerCase()===needle)||opts.find(o=>o.toLowerCase().startsWith(needle))||opts.find(o=>o.toLowerCase().includes(needle));if(hit){r.select(hit);log.filled.push(name)}else log.missing.push(`${name} (${value})`)}catch(e){log.missing.push(name)}}
function officialMappedAppFieldIds(reportId){return new Set([...Object.keys(OFFICIAL_FIELD_MAPS[reportId]||{}),...Object.keys(OFFICIAL_RADIO_MAPS[reportId]||{}),...Object.keys(OFFICIAL_CHECK_MAPS[reportId]||{}),...Object.keys(OFFICIAL_TABLE_MAPS[reportId]||{}),...coordinateMappedAppFieldIds(reportId)])}
function officialMappedPdfFieldNames(reportId){const names=[];Object.values(OFFICIAL_FIELD_MAPS[reportId]||{}).forEach(x=>names.push(x));Object.values(OFFICIAL_RADIO_MAPS[reportId]||{}).flat().forEach(x=>names.push(x));Object.values(OFFICIAL_CHECK_MAPS[reportId]||{}).forEach(m=>Object.values(m).forEach(x=>names.push(x)));Object.values(OFFICIAL_TABLE_MAPS[reportId]||{}).forEach(t=>Object.values(t.columns||{}).forEach(a=>names.push(...a)));(OFFICIAL_DERIVED_CHECKS[reportId]||[]).forEach(x=>names.push(x.pdfName));return [...new Set(names)]}
function officialTemplateDiagnostics(reportId){
  const cfg=OFFICIAL_TEMPLATE_REGISTRY[reportId],schema=allSchemaFields(reportId),mappedIds=officialMappedAppFieldIds(reportId),mappedPdf=officialMappedPdfFieldNames(reportId),inventory=reportId==='citizen_benefit_continuation'?WBA_PDF_FIELD_INVENTORY:[],inventoryNames=new Set(inventory.map(x=>x.name));
  const requiredMissing=schema.filter(f=>f.required&&isEmpty(reportFieldValue(reportId,f.id))).map(f=>f.label);
  const filledUnmapped=schema.filter(f=>!mappedIds.has(f.id)&&!isEmpty(reportFieldValue(reportId,f.id))).map(f=>f.label);
  const schemaUnmapped=schema.filter(f=>!mappedIds.has(f.id)).map(f=>f.label);
  const invalidPdfNames=inventory.length?mappedPdf.filter(n=>!inventoryNames.has(n)):[];
  const pdfUnused=inventory.length?inventory.filter(f=>!mappedPdf.includes(f.name)).map(f=>f.name):[];
  const formatWarnings=[];
  const period=String(reportFieldValue(reportId,'wba_period_end')||'').trim();if(reportId==='citizen_benefit_continuation'&&period&&!/^(0[1-9]|1[0-2])\.\d{4}$/.test(period))formatWarnings.push('Ende des Bewilligungszeitraums muss im Format MM.JJJJ angegeben werden.');
  const postal=String(reportFieldValue(reportId,'wba_postal')||'').trim();if(reportId==='citizen_benefit_continuation'&&postal&&!/^\d{5}$/.test(postal))formatWarnings.push('Die Postleitzahl sollte fünfstellig sein.');
  if(reportId==='citizen_benefit_continuation'){
    const tableRules=[['wba_employment_details','wba_employment_income','Erwerbseinkommen'],['wba_deductions_details','wba_deductions_changed','Werbungskosten / Absetzungen'],['wba_allowances_details','wba_allowances','Aufwandsentschädigungen'],['wba_social_income_details','wba_social_income','Sozialleistungen'],['wba_unreported_details','wba_unreported_changes','nicht mitgeteilte Änderungen']];
    for(const [tableId,answerId,label] of tableRules){const map=OFFICIAL_TABLE_MAPS[reportId]?.[tableId],rows=officialTableRowsForExport(reportId,tableId),raw=officialStructuredRows(reportFieldValue(reportId,tableId),OFFICIAL_STRUCTURED_TABLES[schemaField(tableId,reportId)?.tableKey]).filter(r=>!isEmpty(r)),answer=String(reportFieldValue(reportId,answerId)||'').toLowerCase();if(raw.length>(map?.maxRows||Infinity))formatWarnings.push(`${label}: ${raw.length} Zeilen vorhanden, aber die amtliche Vorlage bietet nur ${map.maxRows}.`);if(answer==='ja'&&!rows.length)formatWarnings.push(`${label}: „ja“ ausgewählt, aber keine Tabellenzeile ausgefüllt.`);if(answer==='nein'&&rows.length)formatWarnings.push(`${label}: Tabellenangaben vorhanden, obwohl „nein“ ausgewählt ist.`);for(let i=0;i<rows.length;i++){const missing=Object.keys(map.columns||{}).filter(c=>isEmpty(rows[i]?.[c]));if(missing.length)formatWarnings.push(`${label}, Zeile ${i+1}: nicht alle Spalten sind ausgefüllt.`)}}
    const alone=String(reportFieldValue(reportId,'wba_lives_alone')||'').toLowerCase(),houseRows=officialTableRowsForExport(reportId,'wba_household_members');if(alone==='nein'&&!houseRows.length)formatWarnings.push('Wohnen Sie allein?: „nein“ ausgewählt, aber keine mitwohnende Person eingetragen.');if(alone==='ja'&&houseRows.length)formatWarnings.push('Mitwohnende Personen sind eingetragen, obwohl „Wohnen Sie allein?“ mit „ja“ beantwortet wurde.');
  }
  if(reportId==='child_benefit_application'){
    const tax=String(reportFieldValue(reportId,'kg_tax_id')||'').replace(/\D/g,'');if(tax&&tax.length!==11)formatWarnings.push('Die steuerliche Identifikationsnummer der antragstellenden Person muss 11 Ziffern enthalten.');
    const ptax=String(reportFieldValue(reportId,'kg_partner_tax_id')||'').replace(/\D/g,'');if(ptax&&ptax.length!==11)formatWarnings.push('Die steuerliche Identifikationsnummer der Partnerperson muss 11 Ziffern enthalten.');
    const iban=String(reportFieldValue(reportId,'kg_iban')||'').replace(/\s/g,'');if(iban&&!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(iban))formatWarnings.push('Die IBAN ist formal nicht plausibel.');
    if(reportFieldValue(reportId,'kg_account_holder_type')==='andere Person'&&isEmpty(reportFieldValue(reportId,'kg_account_holder')))formatWarnings.push('Die abweichende kontoinhabende Person ist nicht angegeben.');
    if(reportFieldValue(reportId,'kg_marital_status')&&!['ledig'].includes(reportFieldValue(reportId,'kg_marital_status'))&&isEmpty(reportFieldValue(reportId,'kg_marital_since')))formatWarnings.push('Beim Familienstand fehlt die Angabe „seit“.');
    const rows1=officialStructuredRows(reportFieldValue(reportId,'kg_children_current'),OFFICIAL_STRUCTURED_TABLES.kgCurrentChildren).filter(r=>!isEmpty(r));
    const rows2=officialStructuredRows(reportFieldValue(reportId,'kg_children_other'),OFFICIAL_STRUCTURED_TABLES.kgOtherChildren).filter(r=>!isEmpty(r));
    if(Number(reportFieldValue(reportId,'kg_attachments_count')||0)<1)formatWarnings.push('Für einen Kindergeldantrag ist grundsätzlich mindestens eine Anlage Kind erforderlich.');
    rows1.forEach((r,i)=>{if(!r.name||!r.birthDate||!r.gender||!r.familyOffice)formatWarnings.push(`Bereits berücksichtigtes Kind, Zeile ${i+1}: nicht alle Spalten sind ausgefüllt.`)});
    rows2.forEach((r,i)=>{if(!r.name||!r.birthDate||!r.gender||!r.recipient||!r.familyOffice)formatWarnings.push(`Weiteres eigenes Kind, Zeile ${i+1}: nicht alle Spalten sind ausgefüllt.`)});
    if(reportFieldValue(reportId,'kg_consent_partner')==='ja'&&isEmpty(reportFieldValue(reportId,'kg_partner_consent_date')))formatWarnings.push('Zur Einverständniserklärung fehlt das Datum.');
  }
  if(reportId==='child_benefit_diversion'){const tax=String(reportFieldValue(reportId,'kga_tax_id')||'').replace(/\D/g,'');if(tax&&tax.length!==11)formatWarnings.push('Die steuerliche Identifikationsnummer muss 11 Ziffern enthalten.');const iban=String(reportFieldValue(reportId,'kga_iban')||'').replace(/\s/g,'');if(iban&&!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test(iban))formatWarnings.push('Die IBAN ist formal nicht plausibel.');if(reportFieldValue(reportId,'kga_father_support')==='Unterhalt wird geleistet'&&isEmpty(reportFieldValue(reportId,'kga_father_support_amount')))formatWarnings.push('Beim Vater fehlt die Höhe des geleisteten Unterhalts.');if(reportFieldValue(reportId,'kga_mother_support')==='Unterhalt wird geleistet'&&isEmpty(reportFieldValue(reportId,'kga_mother_support_amount')))formatWarnings.push('Bei der Mutter fehlt die Höhe des geleisteten Unterhalts.');if(reportFieldValue(reportId,'kga_current_recipient')==='sonstige Person'&&isEmpty(reportFieldValue(reportId,'kga_other_recipient')))formatWarnings.push('Die sonstige kindergeldbeziehende Person ist nicht benannt.');}
  return {cfg,schemaTotal:schema.length,mappedApp:mappedIds.size,mappedPdf:mappedPdf.length,pdfTotal:cfg?.pdfFieldCount||inventory.length||0,requiredMissing,filledUnmapped,schemaUnmapped,invalidPdfNames,pdfUnused,formatWarnings,ready:!!cfg?.ready};
}
function officialDiagnosticsHTML(reportId){const d=officialTemplateDiagnostics(reportId),pct=d.schemaTotal?Math.round(d.mappedApp/d.schemaTotal*100):0,problems=[...d.requiredMissing,...d.formatWarnings,...d.invalidPdfNames];return `<div class="official-template-status"><h4>Amtliche Originalvorlage · ${esc(d.cfg?.version||'')}</h4><div class="official-status-grid"><div class="official-status-item"><strong>${d.mappedApp}/${d.schemaTotal}</strong><span>Arbeitsfelder zugeordnet (${pct} %)</span></div><div class="official-status-item"><strong>${d.cfg?.mode==='flat'?d.mappedApp:(d.mappedPdf+'/'+(d.pdfTotal||'—'))}</strong><span>${d.cfg?.mode==='flat'?'Koordinatenfelder aktiv':'PDF-Felder aktiv genutzt'}</span></div><div class="official-status-item"><strong>${d.requiredMissing.length}</strong><span>fehlende Pflichtangaben</span></div><div class="official-status-item"><strong>${d.filledUnmapped.length}</strong><span>ausgefüllt, aber nicht zugeordnet</span></div></div><div class="official-status-line ${problems.length||d.filledUnmapped.length?'warn':'ok'}">${problems.length||d.filledUnmapped.length?'Die Vorlage kann exportiert werden, benötigt aber noch Prüfung bzw. Ergänzungen.':'Alle derzeit prüfbaren Pflichtangaben und Zuordnungen sind plausibel.'}</div><details class="official-status-details"><summary>Technische Details anzeigen</summary><ul><li>Vorlage: ${esc(d.cfg?.fileName||'—')}</li><li>Mapping-Version: ${esc(String(d.cfg?.mappingVersion||0))}</li><li>Status: ${esc(d.cfg?.status==='visually-tested'?'visuell geprüft':(d.cfg?.status||'—'))}; visueller Gesamttest: ${d.cfg?.tested?'ja':'noch ausstehend'}</li>${d.requiredMissing.length?`<li>Fehlende Pflichtfelder: ${esc(d.requiredMissing.join(', '))}</li>`:''}${d.formatWarnings.length?`<li>Formatwarnungen: ${esc(d.formatWarnings.join(' '))}</li>`:''}${d.filledUnmapped.length?`<li>Ausgefüllte, noch nicht zugeordnete Arbeitsfelder: ${esc(d.filledUnmapped.join(', '))}</li>`:''}${d.invalidPdfNames.length?`<li>Fehlerhafte PDF-Feldnamen im Mapping: ${esc(d.invalidPdfNames.join(', '))}</li>`:''}<li>Noch nicht zugeordnete Arbeitsfelder insgesamt: ${d.schemaUnmapped.length}</li><li>Noch nicht aktiv genutzte PDF-Felder: ${d.pdfUnused.length}</li></ul>${d.cfg?.mode==='flat'?'<div class="button-row official-debug-actions"><button type="button" class="btn light" onclick="downloadCoordinateTestPdf()">Koordinaten-Test-PDF</button></div>':''}</details></div>`}
function nonEmptyUnmappedFields(reportId){const mapped=officialMappedAppFieldIds(reportId);return allSchemaFields(reportId).filter(f=>!mapped.has(f.id)&&!isEmpty(reportFieldValue(reportId,f.id))).map(f=>f.label)}
async function createOfficialPdf(reportId){
  if(!window.__reportSwapDepth?.[reportId])window.__housingReportSyncV259?.sync(reportId,{save:false});
  const cfg=OFFICIAL_PDF_TEMPLATES[reportId];if(!cfg?.ready)throw new Error(cfg?.note||'Vorlage ist noch nicht freigegeben.');if(!window.PDFLib)throw new Error('PDF-Bibliothek konnte nicht geladen werden.');if(cfg.mode==='flat')return createCoordinatePdf(reportId);
  const pdf=await PDFLib.PDFDocument.load(await embeddedPdfBytes(cfg.elementId),{ignoreEncryption:true});const form=pdf.getForm(),log={filled:[],missing:[]};
  for(const [appId,pdfName] of Object.entries(OFFICIAL_FIELD_MAPS[reportId]||{}))setPdfText(form,pdfName,reportFieldValue(reportId,appId),log);
  fillOfficialTables(form,reportId,log);
  for(const [appId,names] of Object.entries(OFFICIAL_RADIO_MAPS[reportId]||{}))for(const name of names)setPdfRadio(form,name,reportFieldValue(reportId,appId),log);
  for(const [appId,map] of Object.entries(OFFICIAL_CHECK_MAPS[reportId]||{})){const val=reportFieldValue(reportId,appId),vals=Array.isArray(val)?val:[val];for(const v of vals){const pdfName=map[v];if(pdfName)setPdfCheck(form,pdfName,true,log)}}
  for(const rule of OFFICIAL_DERIVED_CHECKS[reportId]||[])setPdfCheck(form,rule.pdfName,!isEmpty(reportFieldValue(reportId,rule.appId)),log);
  try{const apFont=window.__unifiedAppearanceFont?await window.__unifiedAppearanceFont(pdf):null;if(apFont)form.updateFieldAppearances(apFont);else form.updateFieldAppearances()}catch(e){}
  const bytes=await pdf.save({useObjectStreams:false});return {bytes,log,unmapped:nonEmptyUnmappedFields(reportId)};
}
function downloadPdfBytes(bytes,name){const blob=new Blob([bytes],{type:'application/pdf'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  /* D54: siehe downloadText - erst im Dokument haengend erreicht der Klick die Abgriffe. */
  /* KEIN Merkmal "Datei nachweislich gespeichert" - bewusst und dauerhaft ENTFERNT (2026-07-27).
     Drei Ausbaustufen haben versucht, an einem Export-Historieneintrag festzuhalten, ob seine
     Datei wirklich geschrieben wurde (Export-Marke -> eindeutige Laufkennung -> Rendezvous mit
     dem Speicherweg). Jede Stufe hat gemessen ein FALSCHES "gespeichert" erzeugt:
       1. jeder beliebige a[download]-Klick konnte das Ergebnis erben;
       2. jeder gleichnamige Historieneintrag konnte es erben;
       3. auch mit eindeutiger Laufkennung blieben zwei Wege offen:
          (a) ZWEI FENSTER / ZWEI NUTZER am selben Fall - die Beweisfuehrung ist fensterlokal,
              der Gegenstand der Behauptung (die Export- und Versandhistorie) ist der GETEILTE
              Falldatensatz. Das Entwerten wirkte nur im eigenen Fenster; die laufende
              Anmeldung des anderen Fensters trug Sekunden spaeter ein - der Eintrag wies sich
              als Druckausgabe aus (kein Dateiname, keine Endung) und behauptete trotzdem, die
              Datei sei gespeichert. Solo-Fenster, Mail-Pop-out und die ausdruecklich gewollte
              Online-Echtzeit-Kollaboration sind genau dieser Betrieb, kein Randfall;
          (b) der Altpfad runSelectedExport band erst 700 ms nach dem Export - in dieser Zeit
              konnte der Nutzer Dokument oder Ausgabeart wechseln (gemessen falsch bei einem
              Wechsel nach 100/400/690 ms).
     Ein faelschlich gesetztes "gespeichert" in einer Betreuungsakte ist schlimmer als gar
     keines, und das Merkmal hatte nie einen Leser. BITTE NICHT ERNEUT CLIENTSEITIG BAUEN:
     der ehrliche Weg waere ein SERVERSEITIGER Beleg - die Ablage-Route quittiert die
     Historien-Id, der Server setzt das Merkmal. Der ist weder fensterlokal noch zeitkritisch. */
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}


let selectedKgPackageAnnexIds=new Set();
function kgAnnexSources(){
  const result=[];
  const current=state.reports?.child_benefit_child_annex;
  if(current){const child=current.fields?.kgan_child_first_name?.value||current.fields?.kgan_child_last_name?.value||'aktuelle Anlage Kind';result.push({id:'current',label:String(child),meta:'aktueller Bearbeitungsstand',data:current})}
  const archives=(state.archives||[]).filter(a=>a.reportId==='child_benefit_child_annex'&&a.data?.fields);
  archives.forEach((a,i)=>{const child=[a.data.fields?.kgan_child_first_name?.value,a.data.fields?.kgan_child_last_name?.value].filter(Boolean).join(' ')||`archivierte Anlage ${i+1}`;result.push({id:'archive:'+a.id,label:child,meta:`archiviert am ${new Date(a.archivedAt||Date.now()).toLocaleDateString('de-DE')}`,data:a.data})});
  return result;
}
function ensureKgPackageSelection(){const sources=kgAnnexSources();const valid=new Set(sources.map(x=>x.id));selectedKgPackageAnnexIds=new Set([...selectedKgPackageAnnexIds].filter(x=>valid.has(x)));if(!selectedKgPackageAnnexIds.size&&sources[0])selectedKgPackageAnnexIds.add(sources[0].id)}
function kgPackageSelectorHTML(){ensureKgPackageSelection();const sources=kgAnnexSources();if(!sources.length)return '<div class="kg-package-box"><h4>Anlagen Kind</h4><p>Es ist noch keine Anlage Kind vorhanden. Öffne zunächst das Dokument „Anlage Kind“, fülle es aus und archiviere bei Bedarf weitere Anlagen.</p></div>';return `<div class="kg-package-box"><h4>Anlagen Kind auswählen</h4><p>Der aktuelle Bearbeitungsstand und archivierte Anlagen können gemeinsam mit dem KG-1-Hauptantrag in eine PDF übernommen werden.</p><div class="kg-package-list">${sources.map(x=>`<label class="kg-package-item"><input type="checkbox" data-kg-annex="${escAttr(x.id)}" ${selectedKgPackageAnnexIds.has(x.id)?'checked':''} onchange="toggleKgPackageAnnex('${escAttr(x.id)}',this.checked)"><span><strong>${esc(x.label)}</strong><small>${esc(x.meta)}</small></span></label>`).join('')}</div><div class="kg-package-count" id="kgPackageCount">${selectedKgPackageAnnexIds.size} Anlage(n) ausgewählt</div></div>`}
function toggleKgPackageAnnex(id,on){if(on)selectedKgPackageAnnexIds.add(id);else selectedKgPackageAnnexIds.delete(id);const el=document.getElementById('kgPackageCount');if(el)el.textContent=`${selectedKgPackageAnnexIds.size} Anlage(n) ausgewählt`}
async function appendPdfBytes(target,bytes){const src=await PDFLib.PDFDocument.load(bytes,{ignoreEncryption:true});const pages=await target.copyPages(src,src.getPageIndices());pages.forEach(p=>target.addPage(p))}
async function createKindergeldPackagePdf(){
  ensureKgPackageSelection();const chosen=kgAnnexSources().filter(x=>selectedKgPackageAnnexIds.has(x.id));if(!chosen.length)throw new Error('Bitte mindestens eine Anlage Kind auswählen.');
  const countField=state.reports?.child_benefit_application?.fields?.kg_attachments_count;const old=countField?clone(countField.value):'';if(countField)countField.value=chosen.length;
  try{const main=await createOfficialPdf('child_benefit_application');const out=await PDFLib.PDFDocument.create();await appendPdfBytes(out,main.bytes);for(const item of chosen){const annex=await createCoordinatePdf('child_benefit_child_annex',{reportData:item.data});await appendPdfBytes(out,annex.bytes)}const bytes=await out.save({useObjectStreams:false});return {bytes,count:chosen.length}}finally{if(countField)countField.value=old}
}

let activeExportMode='print';
function openExportDialog(){
  const eo=getExportOptions(currentReport);
  activeExportMode=eo[eo.defaultMode]?eo.defaultMode:(['print','letterhead','original','combined'].find(m=>eo[m])||'print');
  if(currentReport==='child_benefit_application'&&activeExportMode==='package')activeExportMode='package';
  renderExportDialog();
  document.getElementById('modal').classList.remove('hidden');
  // Grafikbug-Fix (Nutzerfund): Das Exportmenü baut sich über mehrere verzögerte Inject-/Rebuild-
  // Schritte auf (bis ~240 ms). Öffnet der Dialog nicht ganz oben (Restscroll aus vorherigem Modal-
  // Inhalt), überlappen die Abschnitte, bis man einmal nach oben scrollt. Deshalb den Scrollcontainer
  // nach jedem Aufbauschritt oben ausrichten und einen Reflow erzwingen.
  const scrollTops=()=>{const mb=document.getElementById('modalBody');const box=document.querySelector('#modal .modal-box');[mb,box].forEach(el=>{if(el){el.scrollTop=0;el.scrollLeft=0}});if(mb)void mb.offsetHeight;};
  scrollTops();requestAnimationFrame(scrollTops);setTimeout(scrollTops,60);setTimeout(scrollTops,180);setTimeout(scrollTops,280);
}
function renderExportDialog(){
  const d=REPORTS.find(x=>x.id===currentReport),eo=getExportOptions(currentReport);
  document.getElementById('modalTitle').textContent=`Export: ${d?.title||'Dokument'}`;
  const modes=[
    ['print','Druckansicht','Wie bisher auf Papier drucken oder über den Browser als PDF speichern.'],
    ['letterhead','Briefkopfversion','Dokumentinhalt im Briefkopf des Betreuungsbüros ausgeben.'],
    ['original','Originalvorlage','In die amtliche Original-PDF-Vorlage übertragen.'],
    ['combined','Anschreiben + Formular','Anschreiben auf Briefkopf und Formular in einem Dokument.']
  ];
  
  const summaryName=activeExportMode==='package'?exportKindergeldPackageBaseName():exportBaseName(currentReport);
  const packageBox=activeExportMode==='package'?kgPackageSelectorHTML():'';
  document.getElementById('modalBody').innerHTML=`<p>Wähle die gewünschte Ausgabeart. Die Einstellungen können für jedes Dokument im ⓘ-Menü gespeichert werden.</p><div class="export-dialog-modes">${modes.map(([id,title,desc])=>{const enabled=id==='package'?true:(eo[id]&&(id!=='original'||eo.originalTemplateReady));return `<button type="button" class="export-choice ${activeExportMode===id?'active':''}" data-export-mode="${id}" ${enabled?'':'disabled'} onclick="selectExportMode('${id}')"><strong>${title}</strong><small>${desc}${id==='original'&&!eo.originalTemplateReady?' Diese Vorlage benötigt noch eine kompatible Feld- oder Koordinatenzuordnung.':''}</small></button>`}).join('')}</div><div class="export-summary"><strong>Dateiname:</strong> ${esc(summaryName)}.pdf<br><strong>Empfänger:</strong> ${esc(resolveExportRecipientLabel(eo))}<br><strong>Betreff:</strong> ${esc(eo.subject)}</div>${packageBox}${activeExportMode!=='package'&&eo.originalTemplateReady?officialDiagnosticsHTML(currentReport):''}${activeExportMode!=='package'&&eo.original&&!eo.originalTemplateReady?'<div class="export-warning">Die Originalvorlage ist als Option hinterlegt, aber noch nicht technisch zugeordnet. Diese Zuordnung erfolgt in Phase 2 formularweise.</div>':''}<div class="button-row"><button class="btn secondary" onclick="closeModal()">Abbrechen</button><button class="btn" onclick="runSelectedExport()">Export starten</button></div>`;
}
function selectExportMode(mode){activeExportMode=mode;renderExportDialog()}
function exportKindergeldPackageBaseName(){const now=new Date(),stamp=String(now.getFullYear()).slice(-2)+String(now.getMonth()+1).padStart(2,'0')+String(now.getDate()).padStart(2,'0');return `${stamp} Kindergeldantrag und Anlagen Kind ${fullName()||''}`.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim()}
// Einheitliches Zeit-/Namensschema für Dateinamen: YYMMDD HHMM Name Vorname [Empfänger] Dokument[ variante].
function fileTimestamp(){const d=new Date();return `${yymmdd()} ${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}`}
function fileNamePerson(){const p=state?.caseData?.person||{};const n=[p.lastName,p.firstName].filter(Boolean).join(' ').trim();return n||fullName()||'Fall'}
function exportBaseName(id,recipient){
  const d=REPORTS.find(x=>x.id===id);
  return `${fileTimestamp()} ${fileNamePerson()}${recipient?' '+recipient:''} ${d?.title||'Dokument'}`.replace(/[\\/:*?"<>|]+/g,' ').replace(/\s+/g,' ').trim();
}
// v159 – Dateinamens-Kennzeichnung "s" für Exporte mit eigener Unterschrift (Christoph Zepp).
// Deckt die drei parallelen Signatur-Konfigurationen der Anwendung ab: die einfache
// Dokumentoption (getDocumentOptions.ownSignature, für Druck/Originalvorlage), die
// Phase-3-Konfiguration (letterSignature/formSignature, für Anschreiben+Formular-Pakete)
// sowie die Rechnungslegungs-Konfiguration (Sacc: ownSignature/signatureMode).
function exportHasOwnSignature(id,cfg){
  if(cfg&&typeof cfg.signatureMode!=='undefined')return cfg.signatureMode==='digital'||cfg.ownSignature===true;
  if(cfg&&typeof cfg.formSignature!=='undefined')return cfg.formSignature==='additional'||cfg.letterSignature===true;
  const docOpt=typeof getDocumentOptions==='function'?getDocumentOptions(id):null;
  return !!(docOpt&&docOpt.ownSignature);
}
// Mode-bewusste Variante: 'letterhead' exportiert NUR das Anschreiben (kein Formular/Signaturblatt),
// daher zählt dort ausschließlich cfg.letterSignature. 'combined' zählt Anschreiben ODER
// Formular-Signaturblock. Alle anderen Modi (print/original/…) nutzen die einfache Dokumentoption.
function exportModeHasOwnSignature(id,mode,cfg){
  if(mode==='combined')return exportHasOwnSignature(id,cfg);
  if(mode==='letterhead')return !!(cfg&&cfg.letterSignature===true);
  return exportHasOwnSignature(id,null);
}
function withSignatureSuffix(nameWithoutExt,hasSignature){
  return hasSignature?`${nameWithoutExt} s`:nameWithoutExt;
}
function resolveExportRecipientLabel(eo){
  const c=state.caseData?.care||{};
  if(eo.recipientType==='court')return [c.courtName,c.courtStreet||c.courtPostbox,[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean).join(', ')||'Betreuungsgericht';
  if(eo.recipientType==='authority')return 'zuständige Behörde laut Dokument';
  if(eo.recipientType==='manual')return 'manuell festgelegter Empfänger';
  return 'beim Export auswählen';
}
function exportRecipientHTML(eo){
  const c=state.caseData?.care||{};
  if(eo.recipientType==='court')return [c.courtName,c.courtStreet||(c.courtPostbox?`Postfach ${c.courtPostbox}`:''),[c.courtPostal,c.courtCity].filter(Boolean).join(' ')].filter(Boolean).map(esc).join('<br>')||'Amtsgericht / Betreuungsgericht';
  return esc(resolveExportRecipientLabel(eo));
}
function buildLetterheadHTML(eo,includeForm){
  const d=REPORTS.find(x=>x.id===currentReport),p=state.caseData?.person||{},c=state.caseData?.care||{};
  const form=document.getElementById('printArea')?.cloneNode(true);
  if(form){
    form.querySelectorAll('.no-print,.issues').forEach(x=>x.remove());
    form.querySelectorAll('input,textarea,select').forEach(el=>{const s=document.createElement('span');s.textContent=el.type==='checkbox'?(el.checked?'☒':'☐'):(el.value||'');el.replaceWith(s)});
  }
  const body=esc(eo.body).replace(/\n\n/g,'</p><p>').replace(/\n/g,'<br>');
  const personAddress=p.address||[p.street,p.houseNumber,[p.postalCode,p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  /* Briefkopf-Editor P3 (06.09.2026): Kopf, Absenderzeile, Infoblock und Fußzeile aus der
     Briefkopf-Karte (Helfer im Block unified-document-print-layout-v230), CI-Farbe statt Türkis;
     Rückfall = bisheriges Markup, falls die Helfer fehlen. */
  const bkK={reportId:currentReport};
  const bkKarte=(typeof window.__briefkopfEffektiv==='function')?window.__briefkopfEffektiv():null;
  const bkKopf=(typeof window.__briefkopfKopfHTML==='function')?window.__briefkopfKopfHTML(bkK):`<div class="export-letterhead-header">${esc(OFFICE.name)} (Rechtliche Betreuung)</div>`;
  const bkAbsender=(typeof window.__briefkopfSenderLineHTML==='function')?window.__briefkopfSenderLineHTML(bkK):`${esc(OFFICE.name)}, ${esc(OFFICE.address)}`;
  const bkInfo=(typeof window.__briefkopfInfoHTML==='function')?window.__briefkopfInfoHTML(bkK):esc((window.__docPlaceDate?window.__docPlaceDate():{text:todayDE()}).text);
  const bkFuss=(typeof window.__briefkopfFussHTML==='function')?window.__briefkopfFussHTML(bkK):`${esc(officeNameWithDegree())}<br>${esc(OFFICE.address)} | ${esc(OFFICE.phone)} | ${esc(OFFICE.email)}<br>${esc(OFFICE.bank)} | IBAN: ${esc(OFFICE.iban)} | BIC ${esc(OFFICE.bic)}<br>USt.Nr.: ${esc(OFFICE.tax)}`;
  const bkStil=`--bk-ci:${bkKarte?bkKarte.farbe:'#1f4e78'};--bk-grau:${bkKarte?bkKarte.grau:'#59636b'}`;
  const bkLinie=bkKarte&&bkKarte.absender&&bkKarte.absender.linie===false?' style="text-decoration:none"':'';
  const page=`<section class="export-letterhead ${includeForm?'export-page-break':''}" style="${bkStil}">${bkKopf}<div class="export-sender-line"${bkLinie}>${bkAbsender}</div><div class="export-address">${exportRecipientHTML(eo)}</div><div class="export-date">${bkInfo}</div><div class="export-case-block">Betreuungssache ${esc(fullName())}<br>geboren am ${esc(p.birthDate||'')}<br>${personAddress?`wohnhaft in ${esc(personAddress)}<br>`:''}${c.courtName?`Betreuungsgericht ${esc(c.courtName)}; `:''}${c.fileNumber?`Az.: ${esc(c.fileNumber)}`:''}</div><div class="export-body"><p>Sehr geehrte Damen und Herren,</p><p>${body}</p></div><div class="export-letterhead-footer">${bkFuss}</div></section>`;
  return page+(includeForm&&form?`<section class="export-cloned-form">${form.outerHTML}</section>`:'');
}
function openPrintableExport(html,title){
  const w=window.open('','_blank');
  if(!w){toast('Das Exportfenster wurde vom Browser blockiert. Bitte Pop-ups erlauben.');return false}
  w.document.open();
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${Array.from(document.querySelectorAll('style')).map(s=>s.textContent).join('\n')}body{margin:0;background:#fff}.export-cloned-form .paper{box-shadow:none;margin:0 auto}@page{size:A4;margin:0}</style></head><body>${html}<script>setTimeout(()=>window.print(),350)<\/script>

<style id="v15753-accounting-filter-controls">
#modalBody[data-accounting-unified="1"] .accu-filter-details{margin-top:7px;border:1px solid #cbd8e0;border-radius:7px;background:#fff;overflow:hidden}
#modalBody[data-accounting-unified="1"] .accu-filter-details summary{cursor:pointer;list-style:none;padding:7px 10px;font-size:10px;font-weight:700;color:#365d76;display:flex;justify-content:space-between;align-items:center}
#modalBody[data-accounting-unified="1"] .accu-filter-details summary::-webkit-details-marker{display:none}
#modalBody[data-accounting-unified="1"] .accu-filter-details summary:before{content:'›';margin-right:7px}
#modalBody[data-accounting-unified="1"] .accu-filter-details[open] summary:before{transform:rotate(90deg)}
#modalBody[data-accounting-unified="1"] .accu-filter-details summary span{margin-left:auto;font-size:9px;color:#667b89}
#modalBody[data-accounting-unified="1"] .accu-filter-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px 10px;padding:10px;border-top:1px solid #d8e2e8;background:#f7fafc}
#modalBody[data-accounting-unified="1"] .accu-filter-grid label{font-size:9px;font-weight:700;color:#52697a}
#modalBody[data-accounting-unified="1"] .accu-filter-grid select{width:100%;height:32px;margin-top:3px;border:1px solid #afc2cf;border-radius:6px;background:#fff;padding:0 7px}
#modalBody[data-accounting-unified="1"] .accu-filter-reset{display:flex;align-items:end}
#modalBody[data-accounting-unified="1"] .accu-filter-reset button{width:100%;height:32px;border:1px solid #b7cbd9;border-radius:6px;background:#fff;color:#24577a;font-size:10px;font-weight:700}
@media(max-width:760px){#modalBody[data-accounting-unified="1"] .accu-filter-grid{grid-template-columns:1fr 1fr}}
</style>


</body></html>`);
  w.document.close();
  return true;
}
async function runSelectedExport(){
  if(!window.__reportSwapDepth?.[currentReport])window.__housingReportSyncV259?.sync(currentReport,{save:false});
  if(getDocumentOptions(currentReport).signatureId==='caregiver'){
    const signature=await window.__sigStore?.ensureCaregiver?.(window.__activeServerCaseId||'',true);
    if(!signature){toast('Für den hinterlegten Betreuer ist keine Unterschrift verfügbar.');return}
  }
  const eo=getExportOptions(currentReport),d=REPORTS.find(x=>x.id===currentReport),ridV176=currentReport,modeV176=activeExportMode;/* v176: Bericht und Ausgabeart JETZT einfangen - genau dort, wo auch Empfaengerangaben und Dokumenttitel eingefangen werden. Alles Weitere in dieser Funktion arbeitet an DIESEM Dokument, auch nach einem await und auch im Zeitgeber unten. */
  if(activeExportMode==='original'&&!eo.originalTemplateReady){toast('Die Originalvorlage ist für dieses Dokument noch nicht eingerichtet.');return}
  closeModal();
  let started=false;
  if(activeExportMode==='print'){printCurrentReport();started=true}
  else if(activeExportMode==='letterhead'){started=openPrintableExport(buildLetterheadHTML(eo,false),exportBaseName(ridV176))}
  else if(activeExportMode==='combined'){started=openPrintableExport(buildLetterheadHTML(eo,true),exportBaseName(ridV176))}
  else if(activeExportMode==='package'){try{toast('Kindergeld-Paket wird zusammengeführt …');const result=await createKindergeldPackagePdf();downloadPdfBytes(result.bytes,exportKindergeldPackageBaseName()+'.pdf');started=true;toast(`Kindergeld-Paket mit ${result.count} Anlage(n) wurde erstellt.`)}catch(e){toast('Kindergeld-Paket konnte nicht erzeugt werden: '+e.message);return}}
  else if(activeExportMode==='original'){try{const diagnostic=officialTemplateDiagnostics(ridV176);toast('Amtliche PDF wird erzeugt …');const result=await createOfficialPdf(ridV176);downloadPdfBytes(result.bytes,withSignatureSuffix(exportBaseName(ridV176),exportHasOwnSignature(ridV176,null))+'.pdf');started=true;const warnings=diagnostic.requiredMissing.length+diagnostic.formatWarnings.length+result.unmapped.length+result.log.missing.length+((result.log.unscharf||[]).length);if(warnings)toast(`PDF erstellt, aber mit ${warnings} Prüfhinweis(en). Bitte das Ergebnis vor dem Versand vollständig kontrollieren.`);else toast('Amtliche PDF wurde ohne erkannte Zuordnungsfehler erstellt.')}catch(e){toast('Originalvorlage konnte nicht erzeugt werden: '+e.message);return}}
  if(started)setTimeout(()=>showPostExportDialog(eo,d,{exportMode:modeV176,reportId:ridV176}),700);
}
function showPostExportDialog(eo,d){
  document.getElementById('modalTitle').textContent='Export und Versand';
  const exportedTitle=activeExportMode==='package'?'Kindergeldantrag und Anlagen Kind':(d?.title||'');
  const intro=['original','package'].includes(activeExportMode)?'Die PDF wurde erstellt und heruntergeladen. Du kannst nun den Versand vorbereiten.':'Die Ausgabe wurde im Druckdialog geöffnet. Nach dem Speichern oder Drucken kannst du den Versand vorbereiten.';
  document.getElementById('modalBody').innerHTML=`<p>${intro}</p><div class="export-summary"><strong>Dokument:</strong> ${esc(exportedTitle)}<br><strong>Empfänger:</strong> ${esc(resolveExportRecipientLabel(eo))}<br><strong>Betreff:</strong> ${esc(eo.subject)}</div><div class="post-export-actions"><button class="btn light" onclick="copyExportMessage()">Kopieren</button><button class="btn" onclick="openPreparedMail()">Mail</button><button class="btn light" onclick="openEboInbox()">eBO-Posteingang ↗</button><button class="btn light" onclick="openSimpleFaxInbox()">Fax-Posteingang ↗</button></div><div class="export-warning">Eine lokale Browserdatei kann die erzeugte PDF nicht automatisch an eine E-Mail, Simple-Fax oder eBO.connect anhängen. Bitte die gespeicherte Datei dort als Anlage hinzufügen.</div>`;
  document.getElementById('modal').classList.remove('hidden');
}
function openPreparedMail(){
  const eo=getExportOptions(currentReport);
  const url=`mailto:${encodeURIComponent(eo.recipientEmail||'')}?subject=${encodeURIComponent(eo.subject)}&body=${encodeURIComponent(eo.body)}`;
  window.location.href=url;
}
async function copyRecipientFaxNumber(){
  const fax=String(getExportOptions(currentReport).recipientFax||'').trim();
  if(!fax){toast('Für dieses Dokument ist noch keine Faxnummer des Empfängers hinterlegt.');return false}
  try{await navigator.clipboard.writeText(fax);toast(`Faxnummer ${fax} wurde kopiert.`);return true}catch(e){
    const ta=document.createElement('textarea');ta.value=fax;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');toast(`Faxnummer ${fax} wurde kopiert.`);return true}catch(_){toast('Faxnummer konnte nicht automatisch kopiert werden.');return false}finally{ta.remove()}
  }
}
function openSimpleFaxInbox(){window.open(getExportGlobal().simpleFaxInboxUrl,'_blank','noopener')}
function openSimpleFaxLogin(){window.open(getExportGlobal().simpleFaxLoginUrl,'_blank','noopener')}
function showGlobalServiceSettings(){
  if(!document.getElementById('einSvcEinbettHost')&&!window.__adSnapshotId&&window.openEinstellungenApp)
    return window.openEinstellungenApp('versand');
  const host=document.getElementById('einSvcEinbettHost')||document.getElementById('modalBody');
  if(!host)return;
  const online=window.__appMode==='online',admin=online&&!!window.__currentUser?.isAdmin;
  const g=getExportGlobal(),sources=window.__officeCredentials?.sendSources||{};
  const canEdit=!online||admin||!!window.__currentUser?.canManageCredentials;
  const escA=escAttr;
  const cards=[['simplefax','Simple-Fax','globalSimpleFax','simpleFax'],['ebo','eBO.connect','globalEbo','ebo']].map(([service,label,prefix,key])=>{
    const locked=online&&!admin&&(sources[service]==='admin'||!canEdit);
    const meta=admin?(window.__sendSettingsAdmin||{})[service]:null;
    const from=meta||{username:g[key+'Username'],loginUrl:g[key+'LoginUrl'],inboxUrl:g[key+'InboxUrl'],composeUrl:g[key+'ComposeUrl'],hasPassword:!!g[key+'Password']};
    const fields=[['Username','Benutzername','username'],['Password','Passwort','password'],['LoginUrl','Anmeldeadresse','loginUrl'],['InboxUrl','Posteingang','inboxUrl']];
    if(service==='simplefax')fields.push(['ComposeUrl','Neues Fax','composeUrl']);
    const scope=admin?'Bürovorgabe für alle Nutzer':locked?'Vom Büro vorgegeben':online?'Eigene Werte, solange das Büro nichts vorgibt':'An diesem Arbeitsplatz';
    return '<div class="export-options-card" data-send-service="'+service+'"><h3>'+label+'</h3><p class="set-hilfe">'+scope+'</p><div class="export-config-grid">'+fields.map(([suffix,title,field])=>{
      const password=field==='password',value=password?(online?'':g[key+'Password']||''):(from[field]||'');
      return '<div'+(suffix.endsWith('Url')?' class="wide"':'')+'><label for="'+prefix+suffix+'">'+title+'</label><input id="'+prefix+suffix+'" type="'+(password?'password':'text')+'" value="'+escA(value)+'"'+(password?' autocomplete="new-password" placeholder="'+(from.hasPassword?'Gespeichert – leer lassen zum Beibehalten':'Kein Passwort gespeichert')+'"':'')+(locked?' disabled':'')+'></div>';
    }).join('')+'</div>'+(admin&&meta?'<button type="button" class="btn light" style="margin-top:10px" onclick="removeOfficeSendCredentials(\''+service+'\')">Bürovorgabe entfernen</button>':'')+'</div>';
  }).join('');
  host.innerHTML='<p class="set-hilfe">'+(admin?'Hier gespeicherte Versandwege gelten direkt als Admin-Vorgabe. Pro Dienst hat eine gesetzte Bürovorgabe Vorrang.':online?'Eine gesetzte Bürovorgabe gilt automatisch. Ohne Bürovorgabe können berechtigte Nutzer eigene Werte speichern.':'Zugangsdaten für Fax und eBO an diesem Arbeitsplatz.')+'</p>'+cards
    +'<p id="sendSettingsStatus" role="status" class="set-hilfe"></p><div class="doc-info-actions"><button type="button" class="btn" onclick="saveGlobalServiceSettings()"'+(canEdit?'':' disabled')+'>Speichern</button></div>';
  if(host.id==='modalBody'){document.getElementById('modalTitle').textContent='Versandwege';document.getElementById('modal').classList.remove('hidden');}
}
window.__loadSendSettings=async function(){
  if(window.__appMode!=='online')return;
  await window.__reloadOfficeCredentials();
  window.__sendSettingsAdmin=null;
  window.__sendSettingsOwn=null;
  const admin=!!window.__currentUser?.isAdmin;
  if(!admin&&!window.__currentUser?.canManageCredentials)return;
  const res=await fetch(admin?'/api/admin/send-credentials':'/api/my-settings/send',{credentials:'same-origin'});
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'Versandwege konnten nicht geladen werden.');
  if(admin)window.__sendSettingsAdmin=Object.fromEntries((data.services||[]).map(value=>[value.service,value]));
  else window.__sendSettingsOwn=data.value||{};
};
function collectGlobalServiceSettings(){
  const g=getExportGlobal();
  for(const [prefix,key] of [['globalSimpleFax','simpleFax'],['globalEbo','ebo']]){
    for(const suffix of ['Username','Password','LoginUrl','InboxUrl','ComposeUrl']){
      const el=document.getElementById(prefix+suffix);
      if(el)g[key+suffix]=suffix==='Password'?el.value:el.value.trim();
    }
  }
  if(window.__appMode!=='online'){state.ui=state.ui||{};state.ui.exportGlobal=g;}
  return g;
}
async function saveGlobalServiceSettings(){
  const embedded=!!document.getElementById('einSvcEinbettHost');
  const status=document.getElementById('sendSettingsStatus');
  const button=(document.getElementById('einSvcEinbettHost')||document.getElementById('modalBody'))?.querySelector('[onclick="saveGlobalServiceSettings()"]');
  if(button)button.disabled=true;
  try{
    const g=collectGlobalServiceSettings();
    if(window.__appMode==='online'){
      const admin=!!window.__currentUser?.isAdmin;
      if(!admin&&!window.__currentUser?.canManageCredentials)throw new Error('Keine Berechtigung, Versandwege zu ändern.');
      const own={...(window.__sendSettingsOwn||{})};
      for(const [service,key] of [['ebo','ebo'],['simplefax','simpleFax']]){
        if(!admin&&window.__officeCredentials?.sendSources?.[service]==='admin')continue;
        const value={username:g[key+'Username']||'',password:g[key+'Password']||'',loginUrl:g[key+'LoginUrl']||'',inboxUrl:g[key+'InboxUrl']||'',composeUrl:g[key+'ComposeUrl']||''};
        if(admin){
          const response=await fetch('/api/admin/send-credentials/'+service,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
          if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Speichern fehlgeschlagen.');}
        }else own[service]={...value,password:value.password||own[service]?.password||''};
      }
      if(!admin){
        const response=await fetch('/api/my-settings/send',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value:own})});
        if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Speichern fehlgeschlagen.');}
      }
      // Online credentials belong only to the session cache, never to a case or localStorage.
      for(const key of Object.keys(state.ui?.exportGlobal||{}))if(/^(ebo|simpleFax)/.test(key))delete state.ui.exportGlobal[key];
      await window.__loadSendSettings();
      showGlobalServiceSettings();
    }else saveState();
    const message=window.__appMode==='online'&&window.__currentUser?.isAdmin?'Versandwege als Bürovorgabe gespeichert.':'Versandwege gespeichert.';
    const currentStatus=document.getElementById('sendSettingsStatus');if(currentStatus)currentStatus.textContent=message;
    if(!embedded)closeModal();toast(message);
    window.updateServiceAccountsIndicator?.();
    return true;
  }catch(error){if(status)status.textContent=error.message;toast(error.message);return false;}
  finally{if(button)button.disabled=false;}
}
async function removeOfficeSendCredentials(service){
  const status=document.getElementById('sendSettingsStatus');
  try{
    const response=await fetch('/api/admin/send-credentials/'+encodeURIComponent(service),{method:'DELETE',credentials:'same-origin'});
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Entfernen fehlgeschlagen.');}
    await window.__loadSendSettings();showGlobalServiceSettings();toast('Bürovorgabe entfernt.');
  }catch(error){if(status)status.textContent=error.message;toast(error.message);}
}

function openEboInbox(){window.open(getExportGlobal().eboInboxUrl,'_blank','noopener')}
function openEboLogin(){window.open(getExportGlobal().eboLoginUrl,'_blank','noopener')}
async function copyExportMessage(){
  const eo=getExportOptions(currentReport),txt=`Betreff: ${eo.subject}\n\n${eo.body}`;
  try{await navigator.clipboard.writeText(txt);toast('Betreff und Nachricht kopiert.')}catch(e){toast('Kopieren war nicht möglich.')}
}
function printCurrentReport(){openExportDialog()}
function safeName(v){return String(v||'').replace(/[^a-z0-9äöüß_-]+/gi,'_').replace(/^_+|_+$/g,'')}
function esc(v){return String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function escAttr(v){return esc(v).replace(/\n/g,'&#10;')}


/* ===== Version 0.3: nachgelagerte Funktionsüberschreibungen ===== */
const FIELD_PLACEHOLDERS={
  initial:{
    planned_housing_changes:'Folgende Veränderungen sind geplant:',
    housing_notes:'Bemerkungen zur Wohnsituation:',
    treating_doctors:'Behandelnder Arzt / behandelnde Ärztinnen und Ärzte:',
    severe_diseases:'Schwerwiegende Krankheiten:',
    treatment_care:'Behandlungen und Pflege:',
    resources:'Fähigkeiten der betreuten Person / Ressourcen:',
    impairments:'Beeinträchtigungen und Schwierigkeiten:',
    health_notes:'Weitere Bemerkungen zu Gesundheit, Behandlung und Versorgung:',
    relatives:'Angehörige der betreuten Person – sofern möglich mit Anschriften:',
    family_situation:'Familiäre Situation, Verhältnis zu Angehörigen, Umgang und Kontakt:',
    social_contacts:'Weitere soziale Kontakte und wichtige Bezugspersonen:',
    relationship:'Verhältnis des Betreuers zur betreuten Person:',
    social_notes:'Weitere Bemerkungen zur sozialen Situation:',
    daily_life:'Die Alltagssituation gestaltet sich wie folgt:',
    goals:'Folgende Ziele sollen durch die Betreuung erreicht werden – möglichst mit ungefährer Zeitvorgabe:',
    measures:'Folgende Maßnahmen wurden bereits eingeleitet oder sind geplant:',
    against_will:'Mussten Sie gegen den Willen der betreuten Person handeln? Falls ja: in welcher Angelegenheit und aus welchem Grund?',
    special_matters:'Besondere Angelegenheiten, die zu regeln sein werden:',
    goal_notes:'Weitere Bemerkungen zu Zielen und Maßnahmen:',
    wishes_care:'Welche Wünsche und Erwartungen hinsichtlich der Betreuung hat die betreute Person benannt?',
    wishes_assets:'Welche Wünsche und Erwartungen hinsichtlich der Vermögensverwaltung hat die betreute Person benannt?',
    desired_outcome:'Was soll aus Sicht der betreuten Person erreicht werden?',
    prevent_outcome:'Was soll aus Sicht der betreuten Person verhindert werden?',
    unfulfillable_wishes:'Welche Wünsche können nicht erfüllt werden und aus welchen Gründen?',
    self_managed_assets:'Welchen Teil ihres Vermögens wird die betreute Person selbst verwalten?',
    contact_notes:'Weitere Bemerkungen zu den Kontakten:'
  },
  annual_assets:{
    personal_impression:'Wie ist Ihr persönlicher Eindruck von der betreuten Person?',
    care_need_reason:'Begründen Sie die weitere Erforderlichkeit, eine Aufhebung oder eine Änderung der Aufgabenbereiche:',
    contact_description:'Wie gestalten sich Ihre Kontakte? In welchem Umfang konnten die Angelegenheiten mit der betreuten Person besprochen werden?',
    acquisitions:'Welche Sachen, Immobilien oder Rechte wurden im Berichtszeitraum erworben oder geerbt? Falls keine: „Keine.“',
    legal_activities:'Welche genehmigungs- oder anzeigepflichtigen Rechtsgeschäfte oder sonstigen Tätigkeiten wurden vorgenommen?',
    goals:'Gibt es Ziele für die Betreuung, z. B. zur Förderung der Selbstständigkeit?',
    measures:'Welche Maßnahmen wurden zur Umsetzung dieser Ziele ergriffen und geplant?',
    against_will:'Mussten Sie gegen den Willen der betreuten Person handeln? Falls ja: wann, wobei und warum?',
    other_report:'Was ist sonst noch zu berichten?',
    view_contacts:'Wie beurteilt die betreute Person die persönlichen Kontakte mit Ihnen?',
    view_goals:'Wie beurteilt die betreute Person die Betreuungsziele und die getroffenen Maßnahmen?',
    view_need:'Hält die betreute Person die Betreuung weiterhin für erforderlich?'
  },
  annual_noassets:{
    personal_impression:'Wie ist Ihr persönlicher Eindruck von der betreuten Person?',
    care_need_reason:'Begründen Sie die weitere Erforderlichkeit, eine Aufhebung oder eine Änderung der Aufgabenbereiche:',
    contact_description:'Wie gestalten sich Ihre Kontakte? In welchem Umfang konnten die Angelegenheiten mit der betreuten Person besprochen werden?',
    goals:'Gibt es Ziele für die Betreuung, z. B. zur Förderung der Selbstständigkeit?',
    measures:'Welche Maßnahmen wurden zur Umsetzung dieser Ziele ergriffen und geplant?',
    against_will:'Mussten Sie gegen den Willen der betreuten Person handeln? Falls ja: wann, wobei und warum?',
    other_report:'Was ist sonst noch zu berichten?',
    view_contacts:'Wie beurteilt die betreute Person die persönlichen Kontakte mit Ihnen?',
    view_goals:'Wie beurteilt die betreute Person die Betreuungsziele und die getroffenen Maßnahmen?',
    view_need:'Hält die betreute Person die Betreuung weiterhin für erforderlich?'
  },
  accounting:{
    asset_explanations:'Erläuterungen zu den zu Beginn und am Ende des Rechnungszeitraums aufgeführten Vermögenswerten:',
    personal_circumstances:'Bericht zu Unterbringung, Führung, besonderen Vorkommnissen, Tätigkeit, Gesundheitszustand und weiteren persönlichen Verhältnissen:'
  },
  closing:{
    changes_since_last:'Seit dem letzten Jahresbericht hat sich in den persönlichen Verhältnissen Folgendes geändert – z. B. Umzug, Krankheit, Stimmung oder Kontakte:',
    possible_heirs:'Nur wenn die betreute Person verstorben ist: Wer kommt als Erbe in Betracht? Bitte Vorname, Name und Anschrift angeben.',
    documents_recipient:'An wen wurden die im Rahmen der Betreuung erlangten Unterlagen herausgegeben? Bitte Vorname, Name und Anschrift angeben.',
    documents_pending_reason:'Warum wurden die Unterlagen noch nicht herausgegeben?',
    assets_recipient:'An wen wurde das verwaltete Vermögen herausgegeben? Bitte Vorname, Name und Anschrift angeben.',
    assets_pending_reason:'Warum wurde das verwaltete Vermögen noch nicht herausgegeben?'
  }
};
const COMMON_FIELD_PLACEHOLDERS={
  goals:'Welche konkreten Ziele bestehen für die Betreuung?',
  measures:'Welche Maßnahmen wurden zur Umsetzung dieser Ziele ergriffen oder geplant?',
  against_will:'War ein Handeln gegen den Willen der betreuten Person erforderlich? Bitte näher erläutern.',
  personal_impression:'Wie ist Ihr persönlicher Eindruck von der betreuten Person?',
  care_need_reason:'Bitte begründen Sie Ihre Einschätzung.',
  contact_description:'Wie gestalten sich die Kontakte und die Besprechung der Angelegenheiten?',
  other_report:'Welche weiteren Entwicklungen oder Vorkommnisse sind berichtenswert?'
};
function fieldPlaceholder(f){
  return FIELD_PLACEHOLDERS[currentReport]?.[f.id]||COMMON_FIELD_PLACEHOLDERS[f.id]||(f.type==='textarea'?`${f.label}:`:f.type==='text'&&!f.sourcePath?f.label:'');
}
function isEmpty(v){
  if(v===undefined||v===null)return true;
  if(typeof v==='string')return v.trim()==='';
  if(Array.isArray(v))return v.length===0||v.every(isEmpty);
  if(typeof v==='object')return Object.values(v).every(isEmpty);
  return false;
}
function setReportValue(reportId,id,value,source='manual',reviewed=true,rerender=false,skipSave=false){
  const r=state.reports[reportId],old=r.fields[id]||{};
  const empty=isEmpty(value),manualClear=source==='manual'&&empty;
  const storedSource=empty?'empty':source;
  r.fields[id]={...old,value,source:storedSource,reviewed:empty?true:reviewed,cleared:manualClear?true:false,updatedAt:new Date().toISOString()};
  /* V1.59.2 (Nachtrags-Audit N1): den GESCHRIEBENEN Bericht fuer den Server-Sync anmelden, nicht
     nur den gerade geoeffneten (siehe __reportSyncTouch im Online-Sync-Block). Auch bei
     skipSave=true, denn geaendert wurde der Bericht in jedem Fall. */
  try{if(typeof window!=='undefined'&&typeof window.__reportSyncTouch==='function')window.__reportSyncTouch(reportId)}catch(_e){}
  r.meta.updatedAt=new Date().toISOString();if(!skipSave)saveState();if(rerender)renderReport();try{if(window.__reportSwapMerken)window.__reportSwapMerken(reportId,function(z){z.fields=z.fields||{};z.fields[id]={...(z.fields[id]||{}),value:value,source:storedSource,reviewed:empty?true:reviewed,cleared:manualClear?true:false,updatedAt:new Date().toISOString()}})}catch(_e){}   /* v174 ZETTELKASTEN: waehrend einer Rekonstruktion schreibt die Zeile oben in die KOPIE des alten Standes - hier wird die Eingabe fuer das ECHTE Blatt gemerkt und nach dem Ruecktausch nachgetragen. */
}
function renderField(f){
  const entry=state.reports[currentReport].fields[f.id]||{value:'',source:'empty',reviewed:true,promptNotes:''},v=entry.value,source=isEmpty(v)?'empty':(entry.source||'empty'),requiredState=f.required?(isEmpty(v)?'required-field required-empty':'required-field required-complete'):'',cls=`field ${f.full?'full':''} ${source==='ai'&&!entry.reviewed?'ai-unreviewed':''} ${requiredState}`;
  const badge=`<span class="source-badge source-${source}" data-sourcebadge="${f.id}" title="${SOURCE_TITLES[source]||''}">${SOURCE_LABELS[source]||'?'}</span>`;
  const ph=fieldPlaceholder(f);let control='';
  if(f.type==='richtext')control=renderRichTextControl(f,v);
  else if(f.type==='textarea')control=`<textarea id="field_${f.id}" data-field="${f.id}" class="${f.tall?'tall':''}" placeholder="${escAttr(ph)}" ${f.required?'required':''}>${esc(v||'')}</textarea>`;
  else if(f.type==='select')control=`<select id="field_${f.id}" data-field="${f.id}" ${f.required?'required':''}>${(f.options||[]).map(o=>`<option ${String(v)===String(o)?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
  else if(f.type==='checks')control=`<div id="field_${f.id}" class="option-list" data-checkfield="${f.id}">${(f.options||[]).map(o=>`<label><input type="checkbox" value="${escAttr(o)}" ${(Array.isArray(v)&&v.includes(o))?'checked':''}> ${esc(o)}</label>`).join('')}</div>`;
  else if(f.type==='assetTable')control=renderAssetTable(f,v);else if(f.type==='incomeTable')control=renderIncomeTable(f,v);else if(f.type==='assetComparison')control=renderAssetComparison(f,v);else if(f.type==='transactionTable')control=renderTransactions(f,v);else if(f.type==='remunerationTable')control=renderRemunerationTable(f,v);else if(f.type==='officialTable')control=renderOfficialStructuredTable(f,v);
  else control=`<input id="field_${f.id}" data-field="${f.id}"${f.combo?` data-combo="${escAttr(f.combo)}" autocomplete="off"`:''} type="${f.type==='number'?'number':f.type==='date'?'date':'text'}" step="${f.type==='number'?'0.01':''}" value="${escAttr(v??'')}" ${f.required?'required':''} ${ph?`placeholder="${escAttr(ph)}"`:''}>`;
  const notes=fieldSupportsPromptNotes(f)?`<div class="prompt-note no-print"><label for="promptnote_${f.id}">Stichpunkte / Zusatzinformationen für die KI</label><textarea id="promptnote_${f.id}" data-promptnote="${f.id}" placeholder="Interne Stichpunkte – werden in den KI-Prompt aufgenommen, aber nicht in die PDF-Ausgabe.">${esc(entry.promptNotes||'')}</textarea></div>`:'';
  return `<div class="${cls}" data-wrap="${f.id}"><label class="main-label" for="field_${f.id}">${badge}<span>${esc(f.label)}${f.required?' *':''}</span></label>${control}${f.hint?`<div class="hint">${esc(f.hint)}</div>`:''}${notes}</div>`;
}
function updateRequiredFieldUI(id){
  const field=allSchemaFields(currentReport).find(f=>f.id===id);
  if(!field?.required)return;
  const wrap=document.querySelector(`[data-wrap="${CSS.escape(id)}"]`);
  if(!wrap)return;
  const empty=isEmpty(state.reports[currentReport]?.fields?.[id]?.value);
  wrap.classList.add('required-field');
  wrap.classList.toggle('required-empty',empty);
  wrap.classList.toggle('required-complete',!empty);
}
function updateFieldSourceUI(id,source='manual',reviewed=true){
  const entry=state.reports[currentReport]?.fields?.[id];
  const effective=entry&&isEmpty(entry.value)?'empty':(entry?.source||source);
  const badge=document.querySelector(`[data-sourcebadge="${CSS.escape(id)}"]`);
  if(badge){for(const c of [...badge.classList])if(c.startsWith('source-')&&c!=='source-badge')badge.classList.remove(c);badge.classList.add(`source-${effective}`);badge.textContent=SOURCE_LABELS[effective]||'?';badge.title=SOURCE_TITLES[effective]||''}
  const wrap=document.querySelector(`[data-wrap="${CSS.escape(id)}"]`);if(wrap)wrap.classList.toggle('ai-unreviewed',effective==='ai'&&!(entry?.reviewed??reviewed));
  updateRequiredFieldUI(id);
}
function autoGrowReportTextarea(textarea){
  if(!textarea||textarea.tagName!=='TEXTAREA')return;
  textarea.classList.add('report-textarea-autogrow');
  textarea.style.height='auto';
  const minimum=parseFloat(getComputedStyle(textarea).minHeight)||0;
  textarea.style.height=`${Math.max(minimum,textarea.scrollHeight+2)}px`;
}
function bindReportTextareaAutogrow(root=document){
  root.querySelectorAll('#printArea textarea[data-field],#printArea textarea[data-promptnote]').forEach(textarea=>{
    autoGrowReportTextarea(textarea);
    if(textarea.dataset.reportAutogrowBound==='1')return;
    textarea.dataset.reportAutogrowBound='1';
    textarea.addEventListener('input',()=>autoGrowReportTextarea(textarea));
  });
}
function bindReportInputs(){
  document.querySelectorAll('[data-field]').forEach(el=>el.addEventListener('input',()=>{
    const id=el.dataset.field;
    const value=el.type==='number'?(el.value===''?'':Number(el.value)):el.value;
    setReportValue(currentReport,id,value,'manual',true,false);
    if(currentReport==='free_document'&&id==='free_subject'){
      ensureExportOptions();
      state.ui.exportOptions.free_document=state.ui.exportOptions.free_document||{};
      state.ui.exportOptions.free_document.subject=String(value||'').trim()||defaultExportSubject('free_document');
      saveState();
    }
    updateFieldSourceUI(id);renderValidationOnly();if(currentReport==='accounting')updateAccountingTotals();if(currentReport==='remuneration')updateRemuneration();
  }));
  document.querySelectorAll('[data-richfield]').forEach(el=>{
    const save=()=>{const id=el.dataset.richfield,html=sanitizeRichHtml(el.innerHTML);setReportValue(currentReport,id,html,'manual',true,false);updateFieldSourceUI(id);renderValidationOnly()};
    el.addEventListener('input',save);el.addEventListener('blur',()=>{const clean=sanitizeRichHtml(el.innerHTML);if(clean!==el.innerHTML)el.innerHTML=clean;save()});
  });
  document.querySelectorAll('[data-checkfield] input').forEach(el=>el.addEventListener('change',()=>{const wrap=el.closest('[data-checkfield]'),id=wrap.dataset.checkfield,vals=[...wrap.querySelectorAll('input:checked')].map(x=>x.value);setReportValue(currentReport,id,vals,'manual',true,false);updateFieldSourceUI(id);renderValidationOnly()}));
  document.querySelectorAll('[data-table]').forEach(el=>el.addEventListener('input',()=>{const id=el.dataset.table;updateTableCell(el);updateFieldSourceUI(id)}));
  document.querySelectorAll('[data-promptnote]').forEach(el=>el.addEventListener('input',()=>{const id=el.dataset.promptnote,r=state.reports[currentReport],old=r.fields[id]||{value:'',source:'empty',reviewed:true};r.fields[id]={...old,promptNotes:el.value,updatedAt:new Date().toISOString()};r.meta.updatedAt=new Date().toISOString();saveState()}));
  document.querySelectorAll('[data-meta]').forEach(el=>el.addEventListener('input',()=>{const metaKey=el.dataset.meta;state.reports[currentReport].meta[metaKey]=el.value;if(currentReport==='accounting'&&['periodFrom','periodTo'].includes(metaKey)&&typeof accReport==='function'){try{const a=accReport(),key=metaKey;a[key]=typeof accDate==='function'?(accDate(el.value)||''):el.value}catch(_e){}}if(['periodFrom','periodTo'].includes(metaKey)&&window.__housingReportSyncV259?.isSupported(currentReport)){const result=window.__housingReportSyncV259.sync(currentReport,{save:false});for(const id of result?.fields||[]){const entry=state.reports[currentReport]?.fields?.[id],control=document.getElementById(`field_${id}`);if(control&&!control.matches('[data-checkfield]'))control.value=entry?.value||'';const checks=document.querySelector(`[data-checkfield="${CSS.escape(id)}"]`);if(checks)checks.querySelectorAll('input').forEach(box=>{box.checked=Array.isArray(entry?.value)&&entry.value.includes(box.value)});try{updateFieldSourceUI(id)}catch(_e){}}try{renderValidationOnly()}catch(_e){}}saveState()}));
  document.querySelectorAll('[data-casebind]').forEach(el=>{el.addEventListener('input',()=>{if(el.dataset.casebind==='care.courtPostalCity'){const m=el.value.match(/^\s*(\d{5})\s+(.+)$/);if(m){state.caseData.care.courtPostal=m[1];state.caseData.care.courtCity=m[2]}else if(!el.value.trim()){state.caseData.care.courtPostal='';state.caseData.care.courtCity=''}}else setPath(state.caseData,el.dataset.casebind,el.value);refreshCourtCompleteness();saveState();updateCaseHeader()});el.addEventListener('change',()=>{if(el.dataset.casebind.startsWith('care.court')&&!state.caseData.care.courtAddressComplete)ensureCourtAddressOnline(true)})});
  bindReportTextareaAutogrow();
}
let reportTextareaResizeFrame=0;
window.addEventListener('resize',()=>{
  cancelAnimationFrame(reportTextareaResizeFrame);
  reportTextareaResizeFrame=requestAnimationFrame(()=>bindReportTextareaAutogrow());
});
/* 13.08.2026: EINZIGE Quelle fuer die Ort/Datum-Angabe eines Dokuments - zuerst die im
   Unterschriftsbereich editierten Werte (report.meta.signaturePlace/signatureDate), sonst
   Buero-Ort (OFFICE.city bzw. aus der Bueroanschrift) plus heutiges Datum. Wird von der
   Bildschirm-Signaturzeile, den Brief-/Briefkopf-PDFs, dem unified-Druck-Layout (v230/v231)
   und dem HTML-Briefkopf gelesen, damit ueberall derselbe Stand exportiert wird. */
window.__docPlaceDate=function(reportId){
  let place='',dateDE='';
  try{
    const meta=state.reports?.[reportId||currentReport]?.meta||{};
    place=(meta.signaturePlace!=null&&String(meta.signaturePlace).trim()!=='')?String(meta.signaturePlace).trim():String(OFFICE.city||'').trim();
    if(!place){const m=String(OFFICE.address||'').match(/(?:^|,|\s)\d{5}\s+([^,]+)\s*$/);place=m?m[1].trim():''}
    const dm=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(meta.signatureDate||''));
    dateDE=dm?`${dm[3]}.${dm[2]}.${dm[1]}`:todayDE();
  }catch(_error){dateDE=todayDE()}
  return {place,dateDE,text:[place,dateDE].filter(Boolean).join(', ')};
};
function renderSignature(){
  const options=getDocumentOptions(currentReport);
  let html='';
  // Drei Zustände: 'none' → gar kein Bereich (wie früher „aus"); 'blank' → Bereich MIT Linie, ohne Bild
  // (zum eigenhändigen Unterschreiben nach dem Druck); sonst → gewählte Unterschrift einsetzen.
  const sigUrl=docSignatureDataUrl(currentReport);
  if(options.signatureId==='caregiver'&&!sigUrl&&window.__sigStore?.ensureCaregiver){
    const reportId=currentReport,caseId=window.__activeServerCaseId||'';
    window.__sigStore.ensureCaregiver(caseId).then(signature=>{
      if(!signature||currentReport!==reportId||getDocumentOptions(reportId).signatureId!=='caregiver')return;
      const zone=document.querySelector('[data-doc-end-signature]');
      if(zone){const tmp=document.createElement('div');tmp.innerHTML=renderSignature();zone.replaceWith(tmp.firstElementChild)}
    }).catch(()=>{});
  }
  if(options.signatureId!=='none'){
    /* 13.08.2026 (Nutzerwunsch): Ort und Datum der Unterschriftszeile sind in ALLEN Dokumenten
       aenderbar - Standard ist der Ort aus den Buerostammdaten (OFFICE.city, kein hartkodierter
       Klarort mehr) plus das heutige Datum. Werte leben in report.meta (signaturePlace/
       signatureDate). Der Druck-/Briefkopftext steht in einem eigenen Span (sig-pd-print),
       die Eingaben (Ortsfeld + Datumswaehler) sind no-print - Bildschirm, Druck und der
       Briefkopf-Klon aus buildLetterheadHTML zeigen so denselben Stand. */
    window.__sigPlaceDateInput=function(el,key){
      try{
        const meta=state.reports[currentReport].meta;
        meta[key]=el.value;
        el.setAttribute('value',el.value);
        const box=el.closest('.signature-place-date'),print=box&&box.querySelector('.sig-pd-print');
        if(print){
          const platz=meta.signaturePlace!=null?meta.signaturePlace:(OFFICE.city||'');
          const iso=meta.signatureDate||new Date().toISOString().slice(0,10);
          const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
          print.textContent=[platz,m?`${m[3]}.${m[2]}.${m[1]}`:iso].filter(Boolean).join(', ');
        }
        saveState();
      }catch(_e){}
    };
    const sigMeta=state.reports[currentReport]?.meta||{};
    const sigPlace=sigMeta.signaturePlace!=null?sigMeta.signaturePlace:(OFFICE.city||'');
    const sigDateIso=sigMeta.signatureDate||new Date().toISOString().slice(0,10);
    const sigDateDE=(m=>m?`${m[3]}.${m[2]}.${m[1]}`:sigDateIso)(/^(\d{4})-(\d{2})-(\d{2})$/.exec(sigDateIso));
    html+=`<div class="signature-row"><div><div class="signature-place-date"><span class="sig-pd-print">${esc([sigPlace,sigDateDE].filter(Boolean).join(', '))}</span><span class="sig-pd-edit no-print"><input class="sig-pd-place" value="${escAttr(sigPlace)}" placeholder="Ort" oninput="window.__sigPlaceDateInput(this,'signaturePlace')"><span>,&nbsp;</span><input type="date" class="sig-pd-date" value="${escAttr(sigDateIso)}" oninput="window.__sigPlaceDateInput(this,'signatureDate')"></span></div><div class="signature-line">Ort, Datum</div></div><div>${sigUrl?`<img class="signature-img" src="${escAttr(sigUrl)}" alt="Unterschrift ${escAttr(OFFICE.name)}">`:'<div class="signature-blank-space"></div>'}<div class="signature-line">${esc(documentSignatureLabel())}</div></div></div>`;
  }
  for(let i=1;i<=options.foreignSignatures;i++){
    html+=`<div class="foreign-signature-row"><div><div class="signature-line">Ort, Datum</div><div class="foreign-signature-date-label">&nbsp;</div></div><div><div class="signature-line">Unterschrift ${i}${options.foreignSignatures>1?' von '+options.foreignSignatures:''}</div><div class="foreign-signature-label">Name / Funktion der unterschreibenden Person</div></div></div>`;
  }
  // Wechsler direkt an der Unterschrift (Nutzerwunsch) – dieselbe Auswahl wie im Dokumentoptionen-
  // Modal (docSignaturePick), nur ohne den Umweg dorthin. no-print; die Fremd-Zeilen bleiben ohne
  // Wechsler (dort wird nie ein Bild eingesetzt). Der Wrapper [data-doc-end-signature] erlaubt dem
  // Setter ein gezieltes Neuzeichnen ohne renderReport() (kein Scrollsprung am Dokumentende).
  if(window.__sigStore&&window.__sigStore.pickerHTML){
    html+=`<div class="sig-pick-row no-print"><span class="sig-pick-lab">Unterschrift:</span>${window.__sigStore.pickerHTML(options.signatureId,"window.__docEndSigPick(this.value)",'','',{blankValue:'blank',withNone:true,withDeferred:true,withCaregiver:true})}</div>`;
  }
  return `<div data-doc-end-signature>`+html+`<div class="internal-note no-print">Herkunftskennzeichen: S = Stammdaten, M = manuell, KI = KI-Import, V = Vorbericht, BW = Bedarfe & Wille. Leere Felder wechseln zurück auf „–“. Diese Kennzeichnungen erscheinen nicht im PDF.</div></div>`;
}
/* Auswahl am Dokumentende speichern – SPIEGELT saveDocumentInfoOptions (~3744): signatureId + der
   Legacy-Spiegel ownSignature, bestehende Optionen (foreignSignatures usw.) bleiben unangetastet.
   Danach nur die Unterschriftszone neu zeichnen, nicht das ganze Dokument. */
window.__docEndSigPick=async function(v){
  try{
    ensureDocumentOptions();
    const id=currentReport;
    if(String(v)==='caregiver'&&window.__sigStore?.ensureCaregiver){
      const signature=await window.__sigStore.ensureCaregiver(window.__activeServerCaseId||'',true);
      if(!signature)toast('Für den hinterlegten Betreuer ist noch keine Unterschrift verfügbar.');
    }
    if(String(v)==='defer'&&window.__deferredSignatureChoices)delete window.__deferredSignatureChoices[id];
    const signatureId=String(v||'blank');
    state.ui.documentOptions[id]={...(state.ui.documentOptions[id]||{}),signatureId,ownSignature:!['none','blank','defer'].includes(signatureId)};
    saveState();
    const zone=document.querySelector('[data-doc-end-signature]');
    if(zone){const tmp=document.createElement('div');tmp.innerHTML=renderSignature();zone.replaceWith(tmp.firstElementChild);}
  }catch(_e){}
};

let courtLookupPending=false;
function courtOfficialSearchUrl(){
  const c=state.caseData.care,query=[c.courtName,c.courtCity].filter(Boolean).join(' ');
  return `https://www.justizadressen.nrw.de/de/justiz/behoerden?ort=${encodeURIComponent(state.caseData.care.courtCity||query)}&plz=${encodeURIComponent(state.caseData.care.courtPostal||'')}&typ=2`;
}
function applyCourtAddress(address,source){
  const c=state.caseData.care;
  if(address.name)c.courtName=address.name;
  if(address.street)c.courtStreet=address.street;
  c.courtPostbox=address.postbox||'';
  if(address.postal)c.courtPostal=String(address.postal);
  if(address.city)c.courtCity=address.city;
  c.courtAddressSource=source;refreshCourtCompleteness();saveState();updateCaseHeader();
}
function parseOfficialCourtPage(html,courtName){
  const doc=new DOMParser().parseFromString(html,'text/html'),wanted=norm(courtName),heads=[...doc.querySelectorAll('h1,h2,h3,h4,h5,h6,strong')];
  let head=heads.find(x=>norm(x.textContent)===wanted)||heads.find(x=>norm(x.textContent).includes(wanted));if(!head)return null;
  let block=head.parentElement?.innerText||head.textContent||'';
  if(block.length<40&&head.parentElement?.parentElement)block=head.parentElement.parentElement.innerText||block;
  const m=block.match(/Lieferanschrift\s+(.+?)\s+(\d{5})\s+([^\n]+?)(?=\s+Postanschrift|\s+Kontakt|$)/is);
  if(!m)return null;return {name:head.textContent.trim(),street:m[1].replace(/\s+/g,' ').trim(),postal:m[2],city:m[3].replace(/\s+/g,' ').trim()};
}
async function lookupCourtViaOfficialDirectory(){
  const c=state.caseData.care;if(!c.courtName)return null;
  const url=`https://www.justizadressen.nrw.de/de/justiz/behoerden?ort=${encodeURIComponent(c.courtCity||c.courtName.replace(/^Amtsgericht\s+/i,''))}&plz=${encodeURIComponent(c.courtPostal||'')}&typ=2`;
  const response=await fetch(url,{headers:{'Accept':'text/html'}});if(!response.ok)throw new Error(`Justizportal HTTP ${response.status}`);
  return parseOfficialCourtPage(await response.text(),c.courtName);
}
async function lookupCourtViaNominatim(){
  const c=state.caseData.care;if(!c.courtName)return null;
  const q=[c.courtName,c.courtCity,'Deutschland'].filter(Boolean).join(', '),url=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=de&limit=7&q=${encodeURIComponent(q)}`;
  const response=await fetch(url,{headers:{'Accept-Language':'de'}});if(!response.ok)throw new Error(`Adresssuche HTTP ${response.status}`);
  const rows=await response.json();if(!Array.isArray(rows)||!rows.length)return null;
  const wanted=norm(c.courtName),cityWanted=norm(c.courtCity);const score=r=>{const n=norm(`${r.name||''} ${r.display_name||''}`);let s=0;if(n.includes(wanted))s+=100;if(n.includes('amtsgericht'))s+=40;if(cityWanted&&n.includes(cityWanted))s+=25;if(r.type==='courthouse'||r.category==='amenity')s+=15;return s};
  const r=[...rows].sort((a,b)=>score(b)-score(a))[0],a=r.address||{};const road=a.road||a.pedestrian||a.square||a.place||a.building,house=a.house_number||'',postal=a.postcode||'',city=a.city||a.town||a.municipality||a.village||a.county||'';
  if(!road||!postal||!city)return null;return {name:c.courtName,street:[road,house].filter(Boolean).join(' '),postal,city};
}
async function ensureCourtAddressOnline(silent=false){
  refreshCourtCompleteness();const c=state.caseData.care;if(c.courtAddressComplete||!c.courtName||courtLookupPending)return c.courtAddressComplete;
  if(!navigator.onLine){if(!silent)toast('Keine Internetverbindung für die Gerichtsadresssuche.');return false}
  courtLookupPending=true;const buttons=document.querySelectorAll('[data-courtlookup]');buttons.forEach(b=>b.disabled=true);
  try{
    let result=null,source='';
    try{result=await lookupCourtViaOfficialDirectory();if(result)source='Online-Recherche: Justizportal des Bundes und der Länder'}catch(e){console.info('Amtliche Gerichtsadresssuche nicht direkt abrufbar:',e)}
    if(!result){result=await lookupCourtViaNominatim();if(result)source='Online-Recherche (OpenStreetMap) – bitte mit dem Justizportal prüfen'}
    if(result){applyCourtAddress(result,source);if(!silent)toast('Gerichtsadresse wurde online ermittelt und eingetragen.');if(!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview();else renderReport();return true}
    if(!silent)toast('Die Gerichtsadresse konnte online nicht automatisch ermittelt werden. Das amtliche Verzeichnis kann über den Link geöffnet werden.');return false;
  }catch(e){console.warn(e);if(!silent)toast('Online-Suche nicht möglich: '+e.message);return false}
  finally{courtLookupPending=false;document.querySelectorAll('[data-courtlookup]').forEach(b=>b.disabled=false)}
}
const _matchCourtAddress_v02=matchCourtAddress;
matchCourtAddress=function(){_matchCourtAddress_v02();refreshCourtCompleteness();if(!state.caseData.care.courtAddressComplete)setTimeout(()=>ensureCourtAddressOnline(true),0)};
const _renderCaseReview_v02=renderCaseReview;
renderCaseReview=function(){
  _renderCaseReview_v02();
  const blocks=[...document.querySelectorAll('#caseReview .review-block')],block=blocks.find(x=>x.querySelector('h4')?.textContent.trim()==='Betreuungsverfahren');
  if(block){const c=state.caseData.care,actions=document.createElement('div');actions.className='court-lookup-actions';actions.innerHTML=`<button type="button" data-courtlookup onclick="ensureCourtAddressOnline(false)">${c.courtAddressComplete?'Gerichtsadresse online prüfen':'Gerichtsadresse online ermitteln'}</button><a href="${courtOfficialSearchUrl()}" target="_blank" rel="noopener">Amtliches Gerichtsverzeichnis öffnen</a>`;block.appendChild(actions)}document.querySelectorAll('#caseReview [data-casepath^="care.court"]').forEach(el=>el.addEventListener('change',()=>{if(!state.caseData.care.courtAddressComplete)ensureCourtAddressOnline(true)}));
};


/* ===== Version 0.4: Fallwechsel, Herkunftskennzeichen und Dateinamen ===== */
const REPORT_FILE_SHORT_NAMES={
  initial:'Anfangsbericht',
  annual_assets:'Jahresbericht',
  annual_noassets:'Jahresbericht',
  accounting:'Rechnungslegung',
  closing:'Schlussbericht',
  remuneration:'Betreuervergütung',
  self_management:'Selbstverwaltungserklärung',
  discharge:'Entlastungserklärung',
  rent_certificate:'Mietbescheinigung',
  rent_certificate_jc:'Mietbescheinigung Jobcenter',
  citizen_benefit_initial:'Bürgergeld Hauptantrag',
  citizen_benefit_continuation:'Bürgergeld Weiterbewilligung',
  advance_directive:'Patientenverfügung',
  power_of_attorney:'Vorsorgevollmacht',
  funeral_directive:'Totenfürsorgeverfügung',
  child_benefit_application:'Kindergeld Antrag',
  child_benefit_child_annex:'Kindergeld Anlage Kind',
  child_benefit_diversion:'Kindergeld Abzweigungsantrag'
};
function yymmdd(){const d=new Date();return String(d.getFullYear()).slice(-2)+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')}
function currentReportBaseName(){return `${yymmdd()} ${REPORT_FILE_SHORT_NAMES[currentReport]||'Bericht'}`}
function projectBaseName(){return `${fileTimestamp()} ${fileNamePerson()} Sicherung`}

function clearSourceClasses(badge){
  if(!badge)return;
  [...badge.classList].filter(c=>c.startsWith('source-')&&c!=='source-badge').forEach(c=>badge.classList.remove(c));
  if(!badge.classList.contains('source-badge'))badge.classList.add('source-badge');
}
updateFieldSourceUI=function(id,source='manual',reviewed=true){
  const entry=state.reports[currentReport]?.fields?.[id];
  const effective=entry&&isEmpty(entry.value)?'empty':(entry?.source||source);
  const badge=document.querySelector(`[data-sourcebadge="${CSS.escape(id)}"]`);
  if(badge){
    clearSourceClasses(badge);
    badge.classList.add(`source-${effective}`);
    badge.textContent=SOURCE_LABELS[effective]||'?';
    badge.title=SOURCE_TITLES[effective]||'';
  }
  const wrap=document.querySelector(`[data-wrap="${CSS.escape(id)}"]`);
  if(wrap)wrap.classList.toggle('ai-unreviewed',effective==='ai'&&!(entry?.reviewed??reviewed));
};

function syncStartBrand(){
  const source=document.querySelector('#workspaceBrandSource img');
  const hero=document.getElementById('heroLogo');
  if(source&&hero&&!hero.innerHTML.trim())hero.innerHTML=source.outerHTML;
}

function caseIdentityFromData(data=state.caseData){
  const p=data?.person||{},c=data?.care||{};
  // fmtDEDate() vereinheitlicht das Geburtsdatum auf TT.MM.JJJJ, da state.caseData.person.birthDate
  // als ISO-Datum gespeichert wird, caseIdentityFromMasterRows() aus der Excel-Zeile aber bereits
  // TT.MM.JJJJ liefert. Ohne diese Angleichung galt jede erneute Stammdaten-Excel-Einlesung
  // fälschlich als "anderer Fall" und löschte Archiv sowie Versandprotokoll (resetReportsForNewCase()).
  return norm([p.firstName,p.lastName,fmtDEDate(p.birthDate),c.fileNumber].filter(Boolean).join('|'));
}
function caseIdentityFromMasterRows(master){
  let first='',last='',birth='',file='';
  const pH=XLSX.header(master,['Vorname','Nachname']);
  if(pH){const v=master[pH.r+1]||[];first=v[pH.norm.indexOf('vorname')]||'';last=v[pH.norm.indexOf('nachname')]||''}
  const bH=XLSX.header(master,['Geburtsdatum','Geburtsort']);
  if(bH){const v=master[bH.r+1]||[];birth=fmtDEDate(v[bH.norm.indexOf('geburtsdatum')])}
  const court=XLSX.findCell(master,'Betreuungsgericht');
  if(court)file=String(court.row[court.c+2]||'');
  return norm([first,last,birth,file].filter(Boolean).join('|'));
}
function clearMasterSourcedReportFields(){
  ensureState();
  for(const report of Object.values(state.reports||{})){
    for(const [id,entry] of Object.entries(report.fields||{})){
      if(entry?.source==='master')delete report.fields[id];
    }
  }
}
function resetReportsForNewCase(){
  state.reports={};
  state.archives=[];
  ensureState();
}
function refreshVisibleAfterImport(){
  updateCaseHeader();
  if(document.getElementById('startPage').classList.contains('hidden'))renderReport();
  else renderCaseReview();
  if(typeof updateStartImportRowState==='function')updateStartImportRowState();
}
window.__startWizardDone=window.__startWizardDone||{buero:false,backup:false,credentials:false,calendarTodo:false};
function startWizardReady(){
  // Nutzerwunsch: "wenn mind. die Stammdaten importiert sind" - bei einem Mehrfall-Import (ZIP/
  // Ordner mit mehreren Faellen) landet am Ende zwar ein Stammdatenblatt in state.files.master
  // (der zuletzt importierte Fall), aber dieser konkrete Fall hat nicht zwingend einen ausgefuellten
  // Namen/Aktenzeichen (z.B. eine noch leere Vorlage unter mehreren echten Faellen) - caseHasData()
  // allein war dadurch zu streng und liess "Weiter" trotz sichtbar gruener Buttons grau bleiben.
  // Bewusst als Oder-Verknuepfung: JEDES der drei Signale (Stammdatenblatt gelesen, Datensicherung
  // geladen, oder eine wirklich identifizierbare Person/Aktenzeichen) reicht aus.
  // Nutzerfund: nach einem Neuladen bleibt state.files.master/.address als Dateiname bestehen (Teil
  // des persistierten JSON-Zustands), das eigentliche Excel-Archiv (parsedMasterArchive/
  // parsedAddressArchive) geht dabei aber IMMER verloren (nicht serialisierbar - siehe
  // updateStartImportRowState()). "Weiter" blieb dadurch faelschlich gruen/aktiv (ueber den
  // caseHasData()-Fallback unten), obwohl die Datei(en) tatsaechlich erneut eingelesen werden muessten -
  // vom Nutzer explizit gemeldet ("Weiter muss grau werden"). Ein "veraltetes" Archiv (Dateiname
  // bekannt, aber kein Archiv mehr im Speicher) blockiert "Weiter" jetzt gezielt - AUSSER eine
  // Datensicherung (JSON) wurde bereits in dieser Sitzung geladen (window.__startWizardDone.backup),
  // das bleibt ein bewusst archivunabhaengiger Weg weiterzuarbeiten.
  if(typeof window.startWizardArchiveStale==='function'&&window.startWizardArchiveStale()&&!(window.__startWizardDone&&window.__startWizardDone.backup))return false;
  return !!(state.files&&state.files.master)||!!(window.__startWizardDone&&window.__startWizardDone.backup)||!!state.ui?.localCaseId||caseHasData();
}
window.startWizardArchiveStale=function(){
  const staleMaster=!!(state.files&&state.files.master)&&state.files.masterOrigin!=='embedded'&&!parsedMasterArchive?.archive;
  const staleAddress=!!(state.files&&state.files.address)&&state.files.addressOrigin!=='embedded'&&!parsedAddressArchive?.archive;
  return staleMaster||staleAddress;
};
function updateStartImportRowState(){
  // Nutzerfund: nach einem Neuladen (v.a. beobachtet in Safari) bleibt state.files.master/.address als
  // Dateiname bestehen (Teil des persistierten JSON-Zustands), aber parsedMasterArchive/
  // parsedAddressArchive (die eigentliche, für den Excel-Rückschreib-Export benötigte ZIP-Archiv-
  // Referenz) kann NIE über einen Reload hinweg erhalten bleiben (nicht serialisierbar). Die Buttons
  // zeigten dadurch fälschlich weiterhin "erledigt" (grün), obwohl kein Excel-Export mehr möglich ist,
  // ohne die Datei erneut auszuwählen - hier korrigiert, indem zusätzlich das tatsächlich geladene
  // Archiv geprüft wird (dieselbe Bedingung wie masterWorkbookIsCurrentV15772 beim Schließen-Status).
  const mb=document.getElementById('startImportMasterBtn');if(mb)mb.classList.toggle('done',!!(state.files&&state.files.master&&parsedMasterArchive?.archive));
  const ab=document.getElementById('startImportAddressBtn');if(ab)ab.classList.toggle('done',!!(state.files&&state.files.address&&parsedAddressArchive?.archive));
  const ctb=document.getElementById('startImportCalendarTodoBtn');if(ctb)ctb.classList.toggle('done',!!(window.__startWizardDone&&window.__startWizardDone.calendarTodo));
  const bb=document.getElementById('startImportBueroBtn');if(bb)bb.classList.toggle('done',!!window.__startWizardDone.buero);
  const kb=document.getElementById('startImportBackupBtn');if(kb)kb.classList.toggle('done',!!window.__startWizardDone.backup);
  const cb=document.getElementById('startImportCredentialsBtn');if(cb)cb.classList.toggle('done',!!(window.__startWizardDone&&window.__startWizardDone.credentials));
  const nb=document.getElementById('startWizardNextBtn');
  if(nb){const ready=startWizardReady();nb.disabled=!ready;nb.classList.toggle('ready',ready)}
}
window.__startWizardNext=function(){
  if(!startWizardReady())return;
  window.__startWizardConfirmed=true;
  // Bugfund: waehrend des Reinladeassistenten (Schritt "1. Dateien einlesen") ruft jeder Import
  // updateCaseHeader() auf, das den Fallnamen zwar korrekt in #startMiniName/#startMiniMeta setzt,
  // aber am eigenen Ende IMMER buildStartNav() aufruft - und dessen !reveal-Zweig (solange noch nicht
  // bestaetigt) genau diese beiden Felder wieder auf '' zuruecksetzt (siehe dortiger Code). Ein reines
  // buildStartNav() hier reicht daher NICHT: dessen reveal=true-Zweig baut nur die Dokumentnavigation
  // neu auf, fasst #startMiniName/#startMiniMeta aber nie an - sie blieben dadurch dauerhaft leer
  // (nur die Chevron-Sidebar-Kopfzeile, wie vom Nutzer per Screenshot gemeldet). updateCaseHeader()
  // setzt den Namen zuerst korrekt und ruft buildStartNav() danach selbst auf (jetzt mit reveal=true).
  updateCaseHeader();
};

importMaster=async function(file,prebook){
  setImportStatus('Stammdatenblatt wird gelesen ...');
  const book=prebook||await XLSX.workbook(file);
  const get=async part=>{const sh=book.sheets.find(x=>norm(x.name).includes(norm(part)));return sh?await XLSX.sheet(book,sh):[]};
  const master=await get('stammdaten'),history=await get('betreuungsverlauf'),assets=await get('vermogensaufstellung'),life=await get('lebensunterhalt'),reporting=await get('berichterstattung'),planning=await get('bedarfe & wille');
  const oldKey=caseIdentityFromData(),incomingKey=caseIdentityFromMasterRows(master),hadCase=caseHasData();
  const changed=!!(hadCase&&oldKey&&incomingKey&&oldKey!==incomingKey);
  const preservedContacts=changed?[]:clone(state.caseData.contacts||[]);
  const preservedAddressFile=changed?'':(state.files.address||'');
  if(changed)resetReportsForNewCase(); else clearMasterSourcedReportFields();
  state.caseData=newState().caseData;
  state.caseData.contacts=preservedContacts;
  if(changed){state.files.address='';parsedAddressArchive=null}else state.files.address=preservedAddressFile;
  extractMaster(master,history,assets,life,reporting,planning);
  state.files.master=file.name;
  state.ui=state.ui||{};
  state.ui.caseLoaded=true;
  parsedMasterArchive=book;
  saveState();
  refreshVisibleAfterImport();
  buildStartNav();
  const note=changed?' Der vorherige Fall und sämtliche zugehörigen Formularinhalte wurden aus Sicherheitsgründen vollständig ersetzt.':'';
  setImportStatus(`Stammdatenblatt „${file.name}“ erfolgreich eingelesen.${note}`,'ok');
  toast(changed?'Neuer Fall geladen – alte Formularinhalte wurden entfernt.':'Stammdaten und stammdatenbasierte Formularfelder wurden aktualisiert.');
};

importAddress=async function(file,prebook){
  setImportStatus('Adressverzeichnis wird gelesen ...');
  const book=prebook||await XLSX.workbook(file),sheet=book.sheets.find(x=>norm(x.name).includes('adress'));
  if(!sheet)throw new Error('Kein Adressverzeichnis erkannt.');
  const rows=await XLSX.sheet(book,sheet);
  clearMasterSourcedReportFields();
  extractAddresses(rows);
  state.files.address=file.name;
  parsedAddressArchive=book;
  matchCourtAddress();
  seedAllReports();
  saveState();
  refreshVisibleAfterImport();
  setImportStatus(`Adressverzeichnis „${file.name}“ erfolgreich eingelesen und alle abhängigen Formularfelder aktualisiert.`,'ok');
  toast('Adressverzeichnis und abhängige Formularfelder wurden aktualisiert.');
};

exportProject=function(){
  const copy=clone(state);copy.exportedAt=new Date().toISOString();
  downloadText(`${projectBaseName()}.json`,JSON.stringify(copy,null,2),'application/json');
};
printCurrentReport=function(){
  const oldTitle=document.title,rawTitle=(typeof exportBaseName==='function'?exportBaseName(currentReport):currentReportBaseName());
  const newTitle=(typeof withSignatureSuffix==='function'&&typeof exportHasOwnSignature==='function')?withSignatureSuffix(rawTitle,exportHasOwnSignature(currentReport,null)):rawTitle;
  const progress=document.getElementById('phase6Progress');
  const wasProgressVisible=!!progress&&!progress.classList.contains('hidden');
  if(progress)progress.classList.add('hidden');
  document.title=newTitle;
  document.documentElement.setAttribute('data-print-export','1');
  void document.documentElement.offsetHeight;
  let restored=false;
  const restore=()=>{if(restored)return;restored=true;document.title=oldTitle;document.documentElement.removeAttribute('data-print-export');if(progress&&wasProgressVisible)progress.classList.remove('hidden');window.removeEventListener('afterprint',restore)};
  window.addEventListener('afterprint',restore,{once:true});
  window.print();
  setTimeout(restore,15000);
};

const _showPrompt_v04=showPrompt;
showPrompt=function(){
  _showPrompt_v04();
  const btn=[...document.querySelectorAll('#modalBody button')].find(b=>b.textContent.includes('Als TXT speichern'));
  if(btn)btn.setAttribute('onclick',`downloadText('${yymmdd()} KI-Prompt ${REPORT_FILE_SHORT_NAMES[currentReport]||'Bericht'}.txt',document.getElementById('promptText').value)`);
};


/* ===== Version 0.5: Archivansicht und bevorzugte Vorlagen ===== */
function ensureArchiveSettings(){
  state.ui=state.ui||{};
  state.ui.archiveFavorites=state.ui.archiveFavorites||{};
}
function compatibleArchiveReportIds(reportId){
  if(['annual_assets','annual_noassets'].includes(reportId))return ['annual_assets','annual_noassets'];
  if(reportId==='closing')return ['closing'];
  return [reportId];
}
function archivesForReport(reportId){
  const ids=compatibleArchiveReportIds(reportId);
  return (state.archives||[]).filter(a=>ids.includes(a.reportId)).slice().sort((a,b)=>new Date(b.archivedAt||0)-new Date(a.archivedAt||0));
}
function favoriteArchiveId(reportId){ensureArchiveSettings();return state.ui.archiveFavorites[reportId]||''}
function findArchiveById(id){return (state.archives||[]).find(a=>a.id===id)}
function formatArchiveDate(value){
  const d=new Date(value);if(Number.isNaN(d.getTime()))return 'Datum unbekannt';
  return d.toLocaleString('de-DE',{dateStyle:'medium',timeStyle:'short'});
}
function archiveDisplayName(a){
  const report=REPORTS.find(r=>r.id===a.reportId);
  const period=[a.periodFrom,a.periodTo].filter(Boolean).join(' bis ');
  return `${report?.title||a.title||'Bericht'}${period?' – '+period:''}`;
}
function openArchiveView(reportId=currentReport){
  ensureArchiveSettings();
  // Bürobezogene Dokumente sind fallunabhängig und werden NICHT in der fallbezogenen Archivauswahl
  // geführt (Nutzerwunsch) - sie sind über die Ansicht „Büroweit" im Fall-Umschalter erreichbar.
  const archDocs=REPORTS.filter(r=>!/^buero_/.test(r.id));
  const archRid=archDocs.some(r=>r.id===reportId)?reportId:(archDocs[0]&&archDocs[0].id);
  document.getElementById('modalTitle').textContent='Archivierte Formulare';
  document.getElementById('modalBody').innerHTML=`<div class="archive-toolbar"><div><label for="archiveReportSelect">Dokument</label><select id="archiveReportSelect" onchange="renderArchiveView(this.value)">${archDocs.map(r=>`<option value="${r.id}" ${r.id===archRid?'selected':''}>${esc(r.title)}</option>`).join('')}</select></div><button class="btn" type="button" onclick="archiveCurrentFromView()">Aktuellen Stand archivieren</button></div><div id="archiveViewBody"></div>`;
  document.getElementById('modal').classList.remove('hidden');
  renderArchiveView(archRid);
}
function renderArchiveView(reportId){
  ensureArchiveSettings();
  const body=document.getElementById('archiveViewBody');if(!body)return;
  const list=archivesForReport(reportId),fav=favoriteArchiveId(reportId);
  if(!list.length){body.innerHTML='<div class="archive-empty">Für dieses Dokument sind noch keine archivierten Fassungen vorhanden.</div>';return}
  body.innerHTML=`<div class="archive-list">${list.map(a=>{
    const isFav=a.id===fav;
    return `<div class="archive-item ${isFav?'favorite':''}"><button class="archive-star" type="button" title="${isFav?'Bevorzugte Vorlage':'Als bevorzugte Vorlage festlegen'}" onclick="selectFavoriteArchive('${escAttr(reportId)}','${escAttr(a.id)}')">${isFav?'★':'☆'}</button><div><div class="archive-title">${esc(archiveDisplayName(a))}</div><div class="archive-meta">Archiviert: ${esc(formatArchiveDate(a.archivedAt))}${a.sourceFile?` · Datei: ${esc(a.sourceFile)}`:''}${isFav?' · bevorzugte Vorlage':''}</div></div><div class="archive-actions"><button type="button" onclick="applyArchiveById('${escAttr(a.id)}')">Als Vorlage übernehmen</button><button type="button" onclick="downloadArchive('${escAttr(a.id)}')">JSON</button><button type="button" class="danger" onclick="deleteArchive('${escAttr(a.id)}','${escAttr(reportId)}')">Löschen</button></div></div>`
  }).join('')}</div><div class="archive-note">Der Stern kennzeichnet die bevorzugte Fassung. Sie wird automatisch für „Vorbericht übernehmen“ und als Kontext des KI-Prompts verwendet.</div>`;
}
function archiveCurrentFromView(){
  const selected=document.getElementById('archiveReportSelect')?.value||currentReport;
  if(selected!==currentReport){toast('Zum Archivieren muss das betreffende Dokument zuerst im linken Menü geöffnet werden.');return}
  archiveCurrent();renderArchiveView(selected);
}
function selectFavoriteArchive(reportId,id){
  ensureArchiveSettings();
  const archive=findArchiveById(id);if(!archive)return;
  state.ui.archiveFavorites[reportId]=id;
  saveState();renderArchiveView(reportId);
  if(reportId===currentReport||(['annual_assets','annual_noassets'].includes(reportId)&&['annual_assets','annual_noassets'].includes(currentReport))){
    applyArchiveAsTemplate(archive,true);
  }else toast('Bevorzugte Archivfassung gespeichert. Sie wird bei diesem Dokument künftig automatisch als Vorlage genutzt.');
}
function applyArchiveAsTemplate(source,showToast=false){
  if(!source){if(showToast)toast('Archivfassung nicht gefunden.');return}

  // Freidokumente besitzen kein klassisches Feld-Mapping. Hier wird der
  // vollständige formatierte Dokumenttext direkt aus der Archivfassung
  // übernommen. Dadurch funktionieren auch Tabellen, Bilder, Listen und
  // sonstige Rich-Text-Formatierungen weiterhin als Vorlage.
  if(currentReport==='free_document'){
    const archivedEntry=source.data?.fields?.free_text;
    const archivedText=archivedEntry?.value;
    if(!isEmpty(archivedText)){
      const targetReport=state.reports?.free_document;
      if(targetReport){
        const oldEntry=targetReport.fields?.free_text||{};
        targetReport.fields=targetReport.fields||{};
        targetReport.fields.free_text={
          ...oldEntry,
          value:clone(archivedText),
          source:'previous',
          reviewed:true,
          updatedAt:new Date().toISOString(),
          // Interne KI-Stichpunkte gehören zur Vorlage, sofern sie in der
          // Archivfassung vorhanden waren; ansonsten bleiben bestehende
          // Stichpunkte erhalten.
          promptNotes:typeof archivedEntry?.promptNotes==='string'
            ? archivedEntry.promptNotes
            : (oldEntry.promptNotes||'')
        };
        // Betreffzeile des Schreibens (free_reference) gehoert zum Brief und wird mit
        // wiederhergestellt (sofern die Archivfassung eine hatte); free_subject (Standard-
        // Betreff) bleibt bewusst unangetastet.
        const archivedRef=source.data?.fields?.free_reference?.value;
        if(typeof archivedRef==='string'){
          targetReport.fields.free_reference={...(targetReport.fields.free_reference||{}),value:archivedRef,source:'previous',reviewed:true,updatedAt:new Date().toISOString()};
        }
        targetReport.meta=targetReport.meta||{};
        targetReport.meta.updatedAt=new Date().toISOString();
        saveState();
        renderReport();
        if(showToast)toast('Der vollständige Dokumenttext der Archivfassung wurde als Vorlage übernommen.');
        return;
      }
    }
    if(showToast)toast('Die Archivfassung enthält keinen Dokumenttext, der übernommen werden kann.');
    return;
  }

  const mapping={
    initial:{residence:'residence',current_stay:'current_stay',stay_type:'stay_type',planned_changes:'planned_changes',housing_notes:'housing_notes',doctors:'doctors',serious_illnesses:'serious_illnesses',treatment_care:'treatment_care',resources:'resources',impairments:'impairments',relatives:'relatives',family_situation:'family_situation',social_contacts:'social_contacts',relationship:'relationship',daily_life:'daily_life',goals:'goals',measures:'measures',special_matters:'special_matters',wishes_care:'wishes_care',desired_outcomes:'desired_outcomes',prevent_outcomes:'prevent_outcomes'},
    annual_assets:{residence:'residence',home_placement:'home_placement',closed_unit:'closed_unit',care_providers:'care_providers',personal_impression:'personal_impression',contact_frequency:'contact_frequency',contact_description:'contact_description',goals:'goals',measures:'measures'},
    annual_noassets:{residence:'residence',home_placement:'home_placement',closed_unit:'closed_unit',care_providers:'care_providers',personal_impression:'personal_impression',contact_frequency:'contact_frequency',contact_description:'contact_description',goals:'goals',measures:'measures'},
    accounting:{asset_comparison:'asset_comparison',monthly_income:'monthly_income'},
    closing:{changes_since_last:'other_report'}
  }[currentReport]||{};
  let count=0;
  for(const [target,src] of Object.entries(mapping)){
    const sourceEntry=source.data?.fields?.[src]||{},managed=sourceEntry.managedParts?.housingTimelineV259;
    let val=currentReport==='closing'&&src==='other_report'&&managed?managed.base:sourceEntry.value;
    if(target==='care_providers'&&managed)val=managed.base||[];
    else if(target==='care_providers'&&!managed)val=[];
    if(!isEmpty(val)){setReportValue(currentReport,target,clone(val),'previous',true,false);count++}
  }
  if(currentReport==='accounting'){
    const arr=clone(source.data?.fields?.asset_comparison?.value||[]).map(x=>({category:x.category,begin:x.end,end:''}));
    if(arr.length){setReportValue(currentReport,'asset_comparison',arr,'previous',true,false);count++}
  }
  /* Wohnstatus und Wohnverlaufsblock gehoeren zum NEUEN Berichtszeitraum und
     werden daher nicht als eingefrorene Archivwerte weitergefuehrt. */
  if(['annual_assets','annual_noassets'].includes(currentReport))for(const id of ['residence','home_placement','closed_unit','care_providers']){const entry=state.reports?.[currentReport]?.fields?.[id];if(entry?.source==='previous')entry.source='housingReport'}
  window.__housingReportSyncV259?.sync(currentReport,{save:false});saveState();renderReport();
  if(showToast)toast(count?`${count} Angabe(n) aus der bevorzugten Archivfassung übernommen.`:'In der Archivfassung wurden keine zuordenbaren Angaben gefunden.');
}
function applyArchiveById(id){
  const a=findArchiveById(id);if(!a)return;
  applyArchiveAsTemplate(a,true);closeModal();
}
function downloadArchive(id){
  const a=findArchiveById(id);if(!a)return;
  // Nutzerwunsch: „YYMMDD HHMM Vorname Nachname Empfänger Dokumentenname" (+ „ s" bei eigener Signatur).
  let recipient='';
  try{
    const eo=state.ui&&state.ui.exportOptions&&state.ui.exportOptions[a.reportId];
    if(eo){
      if(eo.recipientType==='manual'&&eo.manualRecipient)recipient=String(eo.manualRecipient.institution||eo.manualRecipient.person||'').trim();
      else if(eo.recipientType==='contact'&&eo.recipientContactKey&&typeof findContact==='function'){const c=findContact(eo.recipientContactKey);if(c)recipient=String(c.institution||[c.firstName,c.lastName].filter(Boolean).join(' ')).trim();}
    }
    if(!recipient)recipient=String(state.caseData&&state.caseData.care&&state.caseData.care.courtName||'').trim();
  }catch(_e){}
  const base=(typeof exportBaseName==='function')?exportBaseName(a.reportId,recipient):`${yymmdd()} ${REPORT_FILE_SHORT_NAMES[a.reportId]||'Bericht'}`;
  const nameNoExt=(typeof withSignatureSuffix==='function'&&typeof exportHasOwnSignature==='function')?withSignatureSuffix(base,exportHasOwnSignature(a.reportId,null)):base;
  downloadText(`${nameNoExt}.json`,JSON.stringify(a,null,2),'application/json');
}
function deleteArchive(id,reportId){
  const a=findArchiveById(id);if(!a)return;
  if(!confirm(`Archivfassung „${archiveDisplayName(a)}“ wirklich löschen?`))return;
  state.archives=state.archives.filter(x=>x.id!==id);
  ensureArchiveSettings();
  for(const [key,value] of Object.entries(state.ui.archiveFavorites))if(value===id)delete state.ui.archiveFavorites[key];
  saveState();renderArchiveView(reportId);toast('Archivfassung gelöscht.');
}
const _latestArchiveFor_v05=latestArchiveFor;
latestArchiveFor=function(reportId){
  ensureArchiveSettings();
  const candidates=archivesForReport(reportId);
  const preferredIds=[state.ui.archiveFavorites[reportId]];
  if(['annual_assets','annual_noassets'].includes(reportId))preferredIds.push(state.ui.archiveFavorites.annual_assets,state.ui.archiveFavorites.annual_noassets);
  const preferred=candidates.find(a=>preferredIds.includes(a.id));
  return preferred||candidates[0]||null;
};
const _archiveCurrent_v05=archiveCurrent;
archiveCurrent=function(){
  const before=new Set((state.archives||[]).map(a=>a.id));
  _archiveCurrent_v05();
  ensureArchiveSettings();
  const added=(state.archives||[]).find(a=>!before.has(a.id));
  if(added&&!state.ui.archiveFavorites[currentReport]){state.ui.archiveFavorites[currentReport]=added.id;saveState();}
};


/* ===== Version 0.14: sichere JSON-Backups und Schließwarnung ===== */
const BACKUP_DB_NAME='BetreuungsbueroZeppBackupDB';
const BACKUP_STORE='handles';
const BACKUP_KEY='projectBackupHandle';
let backupFileHandle=null;
let backupDirty=false;
let backupWriting=false;
let backupTimer=null;
let backupLastSavedAt='';
let backupInitialized=false;

function backupPayload(){
  const copy=clone(state);
  copy.exportedAt=new Date().toISOString();
  copy.backupMeta={
    ...(copy.backupMeta||{}),
    automatic:true,
    fileName:`${projectBaseName()}.json`,
    savedAt:new Date().toISOString()
  };
  return JSON.stringify(copy,null,2);
}
function openBackupDB(){
  return new Promise((resolve,reject)=>{
    if(!('indexedDB' in window)){resolve(null);return}
    const req=indexedDB.open(BACKUP_DB_NAME,1);
    req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(BACKUP_STORE))db.createObjectStore(BACKUP_STORE)};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function storeBackupHandle(handle){
  try{
    const db=await openBackupDB();if(!db)return;
    await new Promise((resolve,reject)=>{const tx=db.transaction(BACKUP_STORE,'readwrite');tx.objectStore(BACKUP_STORE).put(handle,BACKUP_KEY);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
    db.close();
  }catch(e){console.warn('Backup-Dateihandle konnte nicht gespeichert werden.',e)}
}
async function loadBackupHandle(){
  try{
    const db=await openBackupDB();if(!db)return null;
    const handle=await new Promise((resolve,reject)=>{const tx=db.transaction(BACKUP_STORE,'readonly');const req=tx.objectStore(BACKUP_STORE).get(BACKUP_KEY);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)});
    db.close();return handle;
  }catch(e){console.warn('Backup-Dateihandle konnte nicht geladen werden.',e);return null}
}
async function ensureBackupPermission(handle,request=false){
  if(!handle)return false;
  try{
    const options={mode:'readwrite'};
    if(await handle.queryPermission(options)==='granted')return true;
    if(request&&await handle.requestPermission(options)==='granted')return true;
  }catch(e){console.warn(e)}
  return false;
}
async function writeBackupToHandle(showMessage=false){
  if(!backupFileHandle||backupWriting)return false;
  if(!(await ensureBackupPermission(backupFileHandle,false)))return false;
  backupWriting=true;
  try{
    const writable=await backupFileHandle.createWritable();
    await writable.write(backupPayload());
    await writable.close();
    backupDirty=false;
    backupLastSavedAt=new Date().toISOString();
    if(showMessage)toast(`Datensicherung gespeichert: ${backupFileHandle.name}`);
    return true;
  }catch(e){console.warn('Automatische Datensicherung fehlgeschlagen.',e);return false}
  finally{backupWriting=false}
}
function scheduleAutomaticBackup(){
  backupDirty=true;
  clearTimeout(backupTimer);
  backupTimer=setTimeout(()=>{writeBackupToHandle(false)},1200);
}
async function chooseAndSaveBackup(){
  const suggested=`${projectBaseName()}.json`;
  if('showSaveFilePicker' in window){
    try{
      backupFileHandle=await window.showSaveFilePicker({
        suggestedName:suggested,
        types:[{description:'JSON-Datensicherung',accept:{'application/json':['.json']}}]
      });
      if(!(await ensureBackupPermission(backupFileHandle,true)))throw new Error('Schreibzugriff wurde nicht erteilt.');
      await storeBackupHandle(backupFileHandle);
      backupDirty=true;
      await writeBackupToHandle(true);
      return;
    }catch(e){
      if(e&&e.name==='AbortError')return;
      console.warn(e);
      toast('Der direkte Speicherpfad konnte nicht verwendet werden. Die Datensicherung wird als Download angeboten.');
    }
  }
  const copy=clone(state);copy.exportedAt=new Date().toISOString();
  downloadText(suggested,JSON.stringify(copy,null,2),'application/json');
  backupDirty=false;backupLastSavedAt=new Date().toISOString();
}
exportProject=chooseAndSaveBackup;

const _saveState_v14=saveState;
saveState=function(){
  _saveState_v14();
  if(backupInitialized)scheduleAutomaticBackup();
};

async function initializeBackupSystem(){
  backupFileHandle=await loadBackupHandle();
  backupInitialized=true;
  backupDirty=false;
  if(backupFileHandle&&await ensureBackupPermission(backupFileHandle,false)){
    setTimeout(()=>writeBackupToHandle(false),300);
  }
}

window.addEventListener('beforeunload',event=>{
  if(!backupDirty)return;
  event.preventDefault();
  event.returnValue='';
});
window.addEventListener('pagehide',()=>{
  if(backupDirty&&backupFileHandle)writeBackupToHandle(false);
});

document.addEventListener('DOMContentLoaded',initializeBackupSystem,{once:true});


/* ===== Version 0.22: Einrichtung und Wechsel der Betreuung ===== */
REPORT_GROUPS.splice(1,0,{id:'appointment',title:'Einrichtung und Wechsel der Betreuung'});
REPORTS.push(
  {id:'care_application_person',title:'Betreuungsantrag – Erklärung der betreuten Person',icon:'BA',group:'appointment',template:'251202 Betreuungsantrag Betreuter.pdf (1 Seite)'},
  {id:'care_application_zepp',title:'Betreuungsantrag – Übernahmebereitschaft Betreuer',icon:'BÜ',group:'appointment',template:'Eigene Bürovorlage (1 Seite)'},
  {id:'care_change_person',title:'Betreuerwechsel – Einverständnis der betreuten Person',icon:'WE',group:'appointment',template:'251202 Betreuerwechsel Betreuter.pdf (1 Seite)'},
  {id:'care_change_zepp',title:'Betreuerwechsel – Übernahmebereitschaft Betreuer',icon:'WÜ',group:'appointment',template:'Eigene Bürovorlage (1 Seite)'}
);

SCHEMAS.care_application_person={sections:[
 {title:'Erklärung zur Einrichtung einer rechtlichen Betreuung',fields:[
  {id:'cap_person_name',label:'Name der erklärenden Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'cap_birth_date',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},
  {id:'cap_address',label:'Anschrift der erklärenden Person',type:'text',required:true,sourcePath:'person.address',full:true},
  {id:'cap_statement',label:'Erklärung',type:'textarea',required:true,full:true,min:80,deriveKey:'careApplicationStatement'},
  {id:'cap_place',label:'Ort',type:'text',sourcePath:'person.city',combo:'sd_ort'},
  {id:'cap_date',label:'Datum',type:'date',deriveKey:'todayIso'},
  {id:'cap_signature_note',label:'Unterschrift der erklärenden Person',type:'text',placeholder:'Eigenhändige Unterschrift nach dem Ausdruck'}
 ]}
]};

SCHEMAS.care_application_zepp={sections:[
 {title:'Betreuungssache und Übernahmebereitschaft',fields:[
  {id:'caz_court',label:'Betreuungsgericht',type:'text',required:true,sourcePath:'care.courtName'},
  {id:'caz_file_number',label:'Aktenzeichen',type:'text',sourcePath:'care.fileNumber'},
  {id:'caz_court_address',label:'Anschrift des Betreuungsgerichts',type:'textarea',sourcePath:'care.courtPostalAddress',full:true,promptNotes:false},
  {id:'caz_person_name',label:'Betreute Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'caz_birth_date',label:'Geburtsdatum',type:'text',sourcePath:'person.birthDate'},
  {id:'caz_person_address',label:'Anschrift der betreuten Person',type:'text',required:true,sourcePath:'person.address',full:true},
  {id:'caz_known',label:'Die Person ist mir bekannt',type:'select',options:['','ja','nein'],required:true,deriveKey:'documentedPersonalContact'},
  {id:'caz_consent',label:'Einverständnis mit der Übernahme durch Betreuer',type:'select',options:['','ja','nein','noch nicht geklärt'],required:true},
  {id:'caz_additional',label:'Ergänzende Hinweise',type:'textarea',ai:true,full:true,min:20}
 ]}
]};

SCHEMAS.care_change_person={sections:[
 {title:'Einverständniserklärung zum Betreuerwechsel',fields:[
  {id:'ccp_person_name',label:'Name der erklärenden Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'ccp_birth_date',label:'Geburtsdatum',type:'date',sourcePath:'person.birthDate'},
  {id:'ccp_address',label:'Anschrift',type:'text',required:true,sourcePath:'person.address',full:true},
  {id:'ccp_statement',label:'Erklärung',type:'textarea',required:true,full:true,min:60,defaultValue:'Hiermit erkläre ich, dass ich mit der Übernahme meiner Betreuung durch die für diesen Fall zuständige Betreuungsperson einverstanden bin.'},
  {id:'ccp_place',label:'Ort',type:'text',combo:'sd_ort'},
  {id:'ccp_date',label:'Datum',type:'date'},
  {id:'ccp_signature_note',label:'Unterschrift der betreuten Person',type:'text',placeholder:'Eigenhändige Unterschrift nach dem Ausdruck'}
 ]}
]};

SCHEMAS.care_change_zepp={sections:[
 {title:'Betreuungssache und Übernahmebereitschaft beim Betreuerwechsel',fields:[
  {id:'ccz_court',label:'Betreuungsgericht',type:'text',required:true,sourcePath:'care.court'},
  {id:'ccz_court_address',label:'Anschrift des Betreuungsgerichts',type:'textarea',sourcePath:'care.courtAddress',full:true},
  {id:'ccz_file_number',label:'Aktenzeichen',type:'text',required:true,sourcePath:'care.fileNumber'},
  {id:'ccz_person_name',label:'Betreute Person',type:'text',required:true,sourcePath:'person.fullName'},
  {id:'ccz_birth_date',label:'Geburtsdatum',type:'date',sourcePath:'person.birthDate'},
  {id:'ccz_person_address',label:'Anschrift der betreuten Person',type:'text',required:true,sourcePath:'person.address',full:true},
  {id:'ccz_known',label:'Die Person ist mir bekannt',type:'select',options:['','ja','nein'],required:true,deriveKey:'documentedPersonalContact'},
  {id:'ccz_consent',label:'Einverständnis mit der Übernahme durch die neue Betreuungsperson',type:'select',options:['','ja','nein','noch nicht geklärt'],required:true},
  {id:'ccz_previous_caregiver',label:'Bisherige Betreuerin / bisheriger Betreuer',type:'text'},
  {id:'ccz_change_reason',label:'Anlass oder Begründung des Betreuerwechsels',type:'textarea',ai:true,full:true,min:40},
  {id:'ccz_additional',label:'Ergänzende Hinweise',type:'textarea',ai:true,full:true,min:20},
  {id:'ccz_place_date',label:'Ort und Datum',type:'text'}
 ]}
]};

Object.assign(REPORT_FILE_SHORT_NAMES,{
  care_application_person:'Betreuungsantrag Erklärung',
  care_application_zepp:'Betreuungsantrag Übernahmebereitschaft',
  care_change_person:'Betreuerwechsel Einverständnis',
  care_change_zepp:'Betreuerwechsel Übernahmebereitschaft'
});

/* Für die vier kurzen Erklärungen werden Standardtexte beim ersten Öffnen vorbelegt. */
const _ensureState_v22=ensureState;
ensureState=function(){
  _ensureState_v22();
  const defaults={
    care_application_person:{cap_statement:'Hiermit erkläre ich, dass ich dringend Unterstützung in Form einer rechtlichen Betreuung zur Bewältigung meiner Lebensherausforderungen benötige. Ich bitte um Einrichtung einer rechtlichen Betreuung und möchte, dass diese Betreuung durch die für diesen Fall zuständige Betreuungsperson übernommen wird.'},
    care_change_person:{ccp_statement:'Hiermit erkläre ich, dass ich mit der Übernahme meiner Betreuung durch die für diesen Fall zuständige Betreuungsperson einverstanden bin.'},
    care_change_zepp:{}
  };
  for(const [rid,vals] of Object.entries(defaults)){
    const report=state.reports?.[rid];if(!report)continue;
    for(const [fid,val] of Object.entries(vals)){
      if(!report.fields[fid]||isEmpty(report.fields[fid].value)) report.fields[fid]={value:val,source:'manual',reviewed:true};
    }
  }
};

/* Dateievents */
document.getElementById('folderFiles').addEventListener('change',e=>handleFolderFiles(e.target.files));
document.getElementById('folderOrZipFiles').addEventListener('change',e=>handleFolderFiles(e.target.files));
document.getElementById('masterFile').addEventListener('change',async e=>{
  const files=[...e.target.files];if(!files.length)return;
  if(files.length===1){try{await importMasterAnyFormat(files[0])}catch(err){setImportStatus('Stammdatenimport fehlgeschlagen: '+err.message,'bad')}return}
  // Nutzerwunsch Runde 16: mehrere Stammdaten-Dateien auf einmal auswählen können (mehrere
  // erkannte Fälle) - nutzt dieselbe XLSX>ODS>CSV-Priorisierung + Namensmuster-Zuordnung wie
  // Ordner-/ZIP-Import (siehe classifyMasterAddressCandidates/caseKeyFromFilenameV161).
  try{
    const candidates=(await classifyMasterAddressCandidates(files,window.caseKeyFromFilenameV161)).filter(c=>c.isMaster);
    const distinctKeys=[...new Set(candidates.map(c=>c.key).filter(Boolean))];
    let count=0;
    for(const key of distinctKeys){const c=candidates.find(x=>x.key===key);if(c){await importMasterCandidate(c);count++}}
    const unmatched=candidates.filter(c=>!c.key).length;
    setImportStatus(`${count} Stammdaten-Datei(en) eingelesen.${unmatched?` ${unmatched} Datei(en) ohne erkennbares Namensmuster übersprungen.`:''}`,count?'ok':'bad');
    if(count)toast(`${count} Stammdaten-Dateien wurden eingelesen.`);
  }catch(err){setImportStatus('Stammdatenimport fehlgeschlagen: '+err.message,'bad')}
});
document.getElementById('addressFile').addEventListener('change',async e=>{
  const files=[...e.target.files];if(!files.length)return;
  if(files.length===1){try{await importAddressAnyFormat(files[0])}catch(err){setImportStatus('Adressimport fehlgeschlagen: '+err.message,'bad')}return}
  try{
    const candidates=(await classifyMasterAddressCandidates(files,window.caseKeyFromFilenameV161)).filter(c=>c.isAddress);
    const distinctKeys=[...new Set(candidates.map(c=>c.key).filter(Boolean))];
    let count=0;
    for(const key of distinctKeys){const c=candidates.find(x=>x.key===key);if(c){await importAddressCandidate(c);count++}}
    const unmatched=candidates.filter(c=>!c.key).length;
    setImportStatus(`${count} Adressverzeichnis-Datei(en) eingelesen.${unmatched?` ${unmatched} Datei(en) ohne erkennbares Namensmuster übersprungen.`:''}`,count?'ok':'bad');
    if(count)toast(`${count} Adressverzeichnisse wurden eingelesen.`);
  }catch(err){setImportStatus('Adressimport fehlgeschlagen: '+err.message,'bad')}
});
document.getElementById('bueroFileStart').addEventListener('change',async e=>{
  const files=[...e.target.files];if(!files.length)return;
  // Grosse Buero-Runde: neben .xlsx auch der CSV-Satz (mehrere Dateien, je Blatt eine) und die
  // Mehrblatt-ODS der Gesamtsicherung - alle drei Formate landen in denselben Import-Kern.
  const markWizard=()=>{try{if(window.__startWizardDone)window.__startWizardDone.buero=true;if(typeof updateStartImportRowState==='function')updateStartImportRowState()}catch(_e){}};
  try{
    const csvs=files.filter(f=>/\.csv$/i.test(f.name));
    if(csvs.length){
      await window.__bueroorgImportCsvFiles(csvs);
      setImportStatus(`Büroorganisation aus ${csvs.length} CSV-Datei(en) eingelesen.`,'ok');
      markWizard();return;
    }
    const f=files[0];
    if(/\.ods$/i.test(f.name)){
      await window.__bueroorgImportOds(new Uint8Array(await f.arrayBuffer()));
      setImportStatus(`Büroorganisation aus „${f.name}“ (ODS) eingelesen.`,'ok');
      markWizard();return;
    }
    const book=await XLSX.workbook(f);
    if(!await window.__classifyBueroverwaltungWorkbook(book)){setImportStatus(`„${f.name}“ wurde nicht als Büroorganisations-Arbeitsmappe erkannt.`,'bad');return}
    await window.__importBueroverwaltungWorkbook(f,book);
    setImportStatus(`Büroorganisation aus „${f.name}“ erfolgreich eingelesen.`,'ok');
    toast('Büroorganisation wurde aktualisiert.');
  }catch(err){console.error(err);setImportStatus('Büroorganisation-Import fehlgeschlagen: '+(err.message||err),'bad')}
});
async function handleProjectFilesChangeV163(files){
  const list=[...files];if(!list.length)return;
  if(list.length===1){importProject(list[0]);return}
  // Nutzerwunsch Runde 16: mehrere Datensicherungen (JSON) auf einmal auswählen -> mehrere Fälle.
  // importProject ist ein hartes state-Replace ohne eigene Registry-Anbindung (anders als
  // importMaster/importAddress, siehe case-registry-v161) - deshalb hier nach jedem erfolgreichen
  // Import ein manueller updateActiveCaseSnapshot()-Aufruf, bevor die nächste Datei state erneut
  // ersetzt (sonst würde der jeweils vorherige Fall beim Überschreiben von state verloren gehen).
  let count=0;
  for(const f of list){
    try{
      const ok=await importProject(f);
      if(ok!==false){try{if(typeof updateActiveCaseSnapshot==='function')updateActiveCaseSnapshot()}catch(_e){}count++}
    }catch(err){console.warn(f.name,err)}
  }
  setImportStatus(`${count} von ${list.length} Datensicherung(en) eingelesen.`,count?'ok':'bad');
  if(count)toast(`${count} Fälle aus Datensicherungen eingelesen.`);
}
document.getElementById('projectFileStart').addEventListener('change',e=>handleProjectFilesChangeV163(e.target.files));
document.getElementById('projectFile').addEventListener('change',e=>handleProjectFilesChangeV163(e.target.files));
document.getElementById('aiJsonFile').addEventListener('change',e=>{const f=e.target.files[0];if(f)importAIJSON(f);e.target.value=''});
document.getElementById('previousReportFile').addEventListener('change',e=>{const f=e.target.files[0];if(f)importPreviousReport(f);e.target.value=''});

ensureState();state.ui=state.ui||{};if(state.ui.caseLoaded===undefined)state.ui.caseLoaded=!!(fullName()&&(state.files?.master||state.caseData?.care?.fileNumber));deriveCaseData();renderCaseReview();if(caseHasData()){
  // Nutzerfund: das Excel-Archiv (parsedMasterArchive/parsedAddressArchive) kann einen Neuladen nie
  // ueberstehen (siehe startWizardArchiveStale()) - die bisherige, immer gruene "wiederhergestellt"-
  // Meldung war dadurch irrefuehrend, sobald tatsaechlich ein Neuladen stattgefunden hat (Nutzer
  // meldete dies explizit). Zeigt jetzt stattdessen eine orangene Warnung mit klarer Handlungsanweisung.
  if(typeof window.startWizardArchiveStale==='function'&&window.startWizardArchiveStale())
    setImportStatus('Ein lokal gespeicherter Fall wurde gefunden. Bitte Daten-Dateien neu einlesen.','warn');
  else
    setImportStatus('Ein lokal gespeicherter Fall wurde wiederhergestellt. Bitte Stammdaten kontrollieren.','ok')
}

document.addEventListener('DOMContentLoaded',()=>{syncStartBrand();buildStartNav();updateCaseHeader();buildStartNav()});


/* ===== Version 0.23: Statusindikator für Gerichtsadressprüfung ===== */
function courtVerificationStatus(){
  const value=state?.caseData?.care?.courtVerificationStatus;
  return ['verified','error','neutral'].includes(value)?value:'neutral';
}
function courtVerificationMeta(status=courtVerificationStatus()){
  if(status==='verified')return {symbol:'✓',label:'Geprüft',title:'Gerichtsadresse wurde erfolgreich online verifiziert.'};
  if(status==='error')return {symbol:'−',label:'Fehler',title:'Die Gerichtsadresse konnte nicht verifiziert werden.'};
  return {symbol:'•',label:'Nicht geprüft',title:'Die Gerichtsadresse wurde noch nicht online geprüft.'};
}
function setCourtVerificationStatus(status,save=true){
  if(!state?.caseData?.care)return;
  state.caseData.care.courtVerificationStatus=['verified','error'].includes(status)?status:'neutral';
  state.caseData.care.courtVerificationCheckedAt=status==='neutral'?'':new Date().toISOString();
  if(save)saveState();
  updateCourtVerificationIndicator();
}
function resetCourtVerificationStatus(){
  setCourtVerificationStatus('neutral');
}
function updateCourtVerificationIndicator(){
  const status=courtVerificationStatus(),meta=courtVerificationMeta(status);
  document.querySelectorAll('[data-courtverify]').forEach(el=>{
    el.className=`court-verify-indicator ${status}`;
    el.textContent=meta.symbol;
    el.title=meta.title;
    el.setAttribute('aria-label',meta.label);
  });
  document.querySelectorAll('[data-courtverify-label]').forEach(el=>{el.textContent=meta.label;el.title=meta.title});
}
function courtVerificationHTML(){
  const status=courtVerificationStatus(),meta=courtVerificationMeta(status);
  return `<span class="court-verify-label" data-courtverify-label title="${escAttr(meta.title)}">${esc(meta.label)}</span><span class="court-verify-indicator ${status}" data-courtverify role="status" aria-label="${escAttr(meta.label)}" title="${escAttr(meta.title)}">${meta.symbol}</span>`;
}

// Die ursprüngliche Funktion bricht bei bereits vollständigen Adressen ab. Diese Fassung
// kann durch force=true eine tatsächliche erneute Online-Prüfung durchführen.
ensureCourtAddressOnline=async function(silent=false,force=false){
  refreshCourtCompleteness();
  const c=state.caseData.care;
  if(!c.courtName||courtLookupPending)return false;
  if(c.courtAddressComplete&&!force)return c.courtAddressComplete;
  if(!navigator.onLine){
    setCourtVerificationStatus('error');
    if(!silent)toast('Keine Internetverbindung für die Gerichtsadresssuche.');
    return false;
  }
  courtLookupPending=true;
  document.querySelectorAll('[data-courtlookup]').forEach(b=>b.disabled=true);
  try{
    let result=null,source='';
    try{
      result=await lookupCourtViaOfficialDirectory();
      if(result)source='Online-Recherche: Justizportal des Bundes und der Länder';
    }catch(e){console.info('Amtliche Gerichtsadresssuche nicht direkt abrufbar:',e)}
    if(!result){
      result=await lookupCourtViaNominatim();
      if(result)source='Online-Recherche (OpenStreetMap) – bitte mit dem Justizportal prüfen';
    }
    if(result){
      applyCourtAddress(result,source);
      setCourtVerificationStatus('verified');
      if(!silent)toast('Gerichtsadresse wurde online verifiziert und eingetragen.');
      if(!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview();else renderReport();
      return true;
    }
    setCourtVerificationStatus('error');
    if(!silent)toast('Die Gerichtsadresse konnte online nicht verifiziert werden. Das amtliche Verzeichnis kann über den Link geöffnet werden.');
    return false;
  }catch(e){
    console.warn(e);
    setCourtVerificationStatus('error');
    if(!silent)toast('Online-Suche nicht möglich: '+e.message);
    return false;
  }finally{
    courtLookupPending=false;
    document.querySelectorAll('[data-courtlookup]').forEach(b=>b.disabled=false);
    updateCourtVerificationIndicator();
  }
};

// Gerichtsbereich auf der Startseite mit Prüfindikator neu rendern.
const _renderCaseReview_v23=renderCaseReview;
renderCaseReview=function(){
  _renderCaseReview_v23();
  const blocks=[...document.querySelectorAll('#caseReview .review-block')];
  const block=blocks.find(x=>x.querySelector('h4')?.textContent.trim()==='Betreuungsverfahren');
  if(block){
    const old=block.querySelector('.court-lookup-actions');
    if(old)old.remove();
    const c=state.caseData.care,actions=document.createElement('div');
    actions.className='court-lookup-actions';
    actions.innerHTML=`<button type="button" data-courtlookup onclick="ensureCourtAddressOnline(false,true)">${c.courtAddressComplete?'Gerichtsadresse online prüfen':'Gerichtsadresse online ermitteln'}</button>${courtVerificationHTML()}<a href="${courtOfficialSearchUrl()}" target="_blank" rel="noopener">Amtliches Gerichtsverzeichnis öffnen</a>`;
    block.appendChild(actions);
  }
  document.querySelectorAll('#caseReview [data-casepath^="care.court"]').forEach(el=>{
    el.addEventListener('input',resetCourtVerificationStatus);
    el.addEventListener('change',resetCourtVerificationStatus);
  });
  updateCourtVerificationIndicator();
};

// Änderungen an Gerichtsangaben innerhalb eines Formulars setzen den Prüfstatus wieder neutral.
document.addEventListener('input',e=>{
  const el=e.target;
  if(el?.dataset?.casebind?.startsWith('care.court'))resetCourtVerificationStatus();
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el?.dataset?.casebind?.startsWith('care.court'))resetCourtVerificationStatus();
});

// Bei neu eingelesenen Falldaten ist die Adresse zunächst nicht online geprüft.
const _importMasterWorkbook_v23=typeof importMasterWorkbook==='function'?importMasterWorkbook:null;
if(_importMasterWorkbook_v23){
  importMasterWorkbook=async function(...args){
    const result=await _importMasterWorkbook_v23.apply(this,args);
    setCourtVerificationStatus('neutral');
    if(!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview();
    return result;
  };
}
const _importAddressWorkbook_v23=typeof importAddressWorkbook==='function'?importAddressWorkbook:null;
if(_importAddressWorkbook_v23){
  importAddressWorkbook=async function(...args){
    const result=await _importAddressWorkbook_v23.apply(this,args);
    setCourtVerificationStatus('neutral');
    if(!document.getElementById('startPage').classList.contains('hidden'))renderCaseReview();
    return result;
  };
}


/* ===== Version 0.35: reparierte dynamische KI-Modellauswahl ===== */
function readEmbeddedAIConfig(){
  try{return JSON.parse(document.getElementById('embeddedAIConfig')?.textContent||'{}')}catch(e){return {}}
}
const AI_PROVIDERS=['openai','anthropic','gemini','ionos','poe','langdock','deutschlandgpt','ollama'];
const AI_OPENAI_COMPATIBLE_PROVIDERS=['ionos','poe','langdock','deutschlandgpt'];
function aiProviderDefaults(id){
  return {
    poe:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://api.poe.com/v1'},
    langdock:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://api.langdock.com/openai/eu/v1'},
    deutschlandgpt:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://api.deutschlandgpt.de/v1'}
  }[id]||null;
}
function aiOpenAICompatibleProvider(id){return AI_OPENAI_COMPATIBLE_PROVIDERS.includes(id)}
function defaultAIConfig(){
  const e=readEmbeddedAIConfig();
  return {
    provider:e.provider||'openai',sendOriginalExcel:e.sendOriginalExcel===true,autoDownloadJson:e.autoDownloadJson!==false,autoApplyInterviewSuggestions:e.autoApplyInterviewSuggestions===true,performanceMode:e.performanceMode||'balanced',
    // Nutzerwunsch: je KI-Baustein wählbar, ob Originaldateien (PDF/Bild/Excel) nativ an die KI gehen
    // ('original') oder nur lokal extrahierter Text/OCR/JSON ('text'). Default = bisheriges Verhalten
    // (phase 'analysis' sendete nativ, alles andere Text) -> formFill/bankStatement 'original', Rest 'text'.
    moduleFiles:{formFill:'original',bankStatement:'original',statements:'original',receipts:'text',bankingInvoice:'text',inbox:'text',health:'text',livelihood:'text',deadlines:'text',approvals:'text',planningDocument:'text',intake:'text',caseChat:'text',mailChat:'text',documentChat:'text',schuldenregulierung:'text',transcription:'original',...(e.moduleFiles||{})},
    // routerMode 'manual' = bisheriges Verhalten (aktiver Anbieter); 'auto' = KI-Router waehlt je
    // Aufgabe Anbieter+Modell (Prioritaet/Preis-Leistung/Datenschutz, siehe ai-router-script-v1).
    routerMode:e.routerMode||'manual',
    /* 2026-07-26: verhindert den stillen Anbieterwechsel bei Internet-Recherche (s.u. im
       providerCall-Wrapper). Default AUS = bisheriges Verhalten. */
    noProviderSwitchOnSearch:!!e.noProviderSwitchOnSearch,
    // priority je Anbieter: 3=Hoch, 2=Normal, 1=Niedrig, 0=nicht automatisch verwenden.
    openai:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://api.openai.com/v1/responses',...(e.openai||{})},
    anthropic:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://api.anthropic.com/v1/messages',...(e.anthropic||{})},
    gemini:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://generativelanguage.googleapis.com/v1beta/models',...(e.gemini||{})},
    ionos:{apiKey:'',model:'',models:[],priority:2,endpoint:'https://openai.inference.de-txl.ionos.com/v1',...(e.ionos||{})},
    poe:{...aiProviderDefaults('poe'),...(e.poe||{})},
    langdock:{...aiProviderDefaults('langdock'),...(e.langdock||{})},
    deutschlandgpt:{...aiProviderDefaults('deutschlandgpt'),...(e.deutschlandgpt||{})},
    // highPerformance: "Hochleistungs-Backend verfuegbar" - nur dann setzt der Router Ollama auch
    // fuer grosse/anspruchsvolle Aufgaben ein (dann bevorzugt mit dem staerksten Modell).
    ollama:{apiKey:'',model:'',models:[],priority:2,highPerformance:false,endpoint:'http://localhost:11434',...(e.ollama||{})},
    status:{...(e.status||{})}
  };
}
function ensureAIConfig(){
  state.ui=state.ui||{};
  const d=defaultAIConfig(),c=state.ui.aiDirect||{};
  state.ui.aiDirect={...d,...c,moduleFiles:{...d.moduleFiles,...(c.moduleFiles||{})},openai:{...d.openai,...(c.openai||{})},anthropic:{...d.anthropic,...(c.anthropic||{})},gemini:{...d.gemini,...(c.gemini||{})},ionos:{...d.ionos,...(c.ionos||{})},poe:{...d.poe,...(c.poe||{})},langdock:{...d.langdock,...(c.langdock||{})},deutschlandgpt:{...d.deutschlandgpt,...(c.deutschlandgpt||{})},ollama:{...d.ollama,...(c.ollama||{})},status:{...d.status,...(c.status||{})}};
  delete state.ui.aiDirect.copilot;
  delete state.ui.aiDirect.status.copilot;
  if(!AI_PROVIDERS.includes(state.ui.aiDirect.provider))state.ui.aiDirect.provider='openai';
  if(!['manual','auto'].includes(state.ui.aiDirect.routerMode))state.ui.aiDirect.routerMode='manual';
  for(const p of AI_PROVIDERS){
    const pc=state.ui.aiDirect[p];
    if(!Array.isArray(pc.models))pc.models=[];
    // Whitespace (Leerzeichen/Zeilenumbruch/Tab) IM API-Schlüssel entfernen – ein solcher Wert macht den
    // Authorization-Header ungültig; Safari bricht dann mit „Load failed" ab (Chrome: „Failed to fetch").
    // Deckt auch Schlüssel ab, die NICHT über saveAISettings kamen (z. B. per Online-Login gelieferte
    // Büro-KI-Config). API-Schlüssel enthalten nie Whitespace – das Entfernen ist verlustfrei.
    if(typeof pc.apiKey==='string'&&/\s/.test(pc.apiKey))pc.apiKey=pc.apiKey.replace(/\s+/g,'');
    if(!aiProviderCredentialPresentRaw(p,pc)){pc.model='';pc.models=[];state.ui.aiDirect.status[p]='neutral'}
    else if(pc.models.length){state.ui.aiDirect.status[p]='verified'}
  }
  return state.ui.aiDirect;
}
/* Nutzerchat (Nutzerwunsch 2026-08-12): Das Chat-Dock lebt in einer eigenen IIFE am Ende des
   Realtime-Blocks und kommt an dieses Scope nicht heran - fuer @KI braucht es aber die LIVE-
   Konfiguration (state.ui.aiDirect), nicht den eingebetteten Seed. Schmaler Fensterexport. */
window.__uchatAiConfig=function(){try{return ensureAIConfig()}catch(_e){return null}};
const AI_PROVIDER_PAGES={
  openai:{access:'https://platform.openai.com/api-keys',docs:'https://platform.openai.com/docs/quickstart'},
  anthropic:{access:'https://platform.claude.com/settings/keys',docs:'https://docs.anthropic.com/en/docs/get-started'},
  gemini:{access:'https://aistudio.google.com/app/apikey',docs:'https://ai.google.dev/gemini-api/docs/api-key'},
  ionos:{access:'https://cloud.ionos.com/managed/ai-model-hub',docs:'https://docs.ionos.com/cloud/ai/ai-model-hub'},
  poe:{access:'https://poe.com/api_key',docs:'https://creator.poe.com/docs/accessing-other-bots-on-poe'},
  langdock:{access:'https://app.langdock.com/settings/api-keys',docs:'https://docs.langdock.com/api-endpoints/openai-compatible-endpoint'},
  deutschlandgpt:{access:'https://app.deutschlandgpt.de',docs:'https://app.deutschlandgpt.de'},
  ollama:{access:'https://ollama.com/download',docs:'https://docs.ollama.com/api/introduction'}
};
function openAIProviderPage(kind='access'){
  const provider=ensureAIConfig().provider||'openai',url=AI_PROVIDER_PAGES[provider]?.[kind];
  if(!url){toast('Für diesen Anbieter ist keine Seite hinterlegt.');return}
  const win=window.open(url,'_blank','noopener,noreferrer');
  if(win)win.opener=null;else toast('Der Browser hat den neuen Tab blockiert. Bitte Pop-ups für diese Datei erlauben.');
}
function providerLabel(id){return {openai:'ChatGPT (OpenAI)',anthropic:'Claude (Anthropic)',gemini:'Gemini (Google)',ionos:'IONOS AI Model Hub',poe:'Poe',langdock:'Langdock',deutschlandgpt:'DeutschlandGPT',ollama:'Ollama (Self-hosted)'}[id]||id}
/* Hat das BÜRO für diesen Anbieter einen Schlüssel hinterlegt? (Nutzerentscheidung 30.08.2026:
   dann gilt er für alle, und das persönliche Feld entfällt.) Nur online - im Lokalbetrieb gibt
   es keine Büro-Vorgabe. */
window.__aiBueroSchluessel=function(provider){
  try{
    if(window.__appMode!=='online')return false;
    /* Gegen die HERKUNFTS-Liste des Servers prüfen, nicht gegen aiConfig: dort steht nach dem
       Zusammenführen auch der eigene Schlüssel, und die Oberfläche behauptete dann fälschlich
       „vom Büro hinterlegt" (Prüfstand-Fund 30.08.2026). */
    const liste=window.__officeCredentials&&window.__officeCredentials.aiBueroAnbieter;
    return Array.isArray(liste)&&liste.indexOf(provider)>=0;
  }catch(_e){return false}
};
window.__aiIstAdmin=function(){try{return !!(window.__currentUser&&window.__currentUser.isAdmin)}catch(_e){return false}};
function providerCapabilityText(id){
  if(id==='openai')return 'OpenAI: Standardmäßig wird ein kompakter JSON-Kontext übertragen. Die vollständigen XLSX-Dateien können optional zusätzlich mitgesendet werden.';
  if(id==='gemini')return 'Gemini: Standardmäßig wird ein kompakter JSON-Kontext übertragen. Die vollständigen XLSX-Dateien können optional zusätzlich mitgesendet werden.';
  if(id==='anthropic')return 'Claude: XLSX wird von der Claude-Dokumenteingabe nicht nativ unterstützt. Daher werden die lokal extrahierten Inhalte der Arbeitsmappen im Prompt übermittelt.';
  if(id==='ionos')return 'IONOS AI Model Hub: DSGVO-konforme Verarbeitung ausschließlich in deutschen Rechenzentren, Eingaben werden nicht zum Training verwendet. Die lokal extrahierten Inhalte werden im Prompt übermittelt (OpenAI-kompatible Schnittstelle).';
  if(id==='poe')return 'Poe: OpenAI-kompatible Schnittstelle. Die lokal extrahierten Inhalte werden im Prompt übermittelt; Originaldateien werden nicht nativ an Poe übergeben.';
  if(id==='langdock')return 'Langdock: OpenAI-kompatible Schnittstelle. Die lokal extrahierten Inhalte werden im Prompt übermittelt; die konkrete Datenverarbeitung richtet sich nach eurem Langdock-Vertrag.';
  if(id==='deutschlandgpt')return 'DeutschlandGPT: OpenAI-kompatible Schnittstelle mit editierbarem API-Endpunkt. Die lokal extrahierten Inhalte werden im Prompt übermittelt.';
  return 'Ollama: Die Verarbeitung erfolgt über den konfigurierten lokalen Server. Die lokal extrahierten Inhalte der Arbeitsmappen werden in den Prompt eingebettet.';
}
function aiStatusMeta(provider){
  const s=ensureAIConfig().status?.[provider]||'neutral';
  if(s==='verified')return {cls:'verified',symbol:'✓',label:'Verbindung geprüft'};
  if(s==='error')return {cls:'error',symbol:'−',label:'Verbindungsfehler'};
  if(s==='busy')return {cls:'busy',symbol:'…',label:'Anfrage läuft'};
  return {cls:'',symbol:'•',label:'Nicht geprüft'};
}
function updateAIMenuUI(){
  const c=ensureAIConfig(),p=c.provider||'openai',m=aiStatusMeta(p);
  document.querySelectorAll('[data-ai-provider]').forEach(el=>el.value=p);
  document.querySelectorAll('[data-ai-status]').forEach(el=>{el.className=`ai-status-indicator ${m.cls}`;el.textContent=m.symbol;el.title=m.label});
  document.querySelectorAll('[data-ai-status-label]').forEach(el=>el.textContent=m.label);
}
function setAIProvider(provider){const c=ensureAIConfig();c.provider=provider;c.status[provider]=c.status[provider]||'neutral';saveState();updateAIMenuUI()}
function setAIStatus(provider,status){const c=ensureAIConfig();c.status[provider]=status;saveState();updateAIMenuUI()}
function aiProviderCredentialPresentRaw(provider,pc){
  pc=pc||{};
  if(provider==='ollama')return !!String(pc.endpoint||'').trim();
  const office=window.__appMode==='online'&&window.__officeCredentials?.aiConfig?.[provider];
  return !!String(pc.apiKey||(office&&office.apiKey)||'').trim();
}
function aiProviderKeyConfigured(provider){const c=ensureAIConfig(),pc=c[provider]||{};return aiProviderCredentialPresentRaw(provider,pc)&&c.status?.[provider]==='verified'&&!!String(pc.model||'').trim()}
function modelOptionLabel(id){return String(id||'').replace(/^models\//,'')}
/* Modell-Auswahllisten zeigen nur die ZWEI NEUESTEN VERSIONSSTUFEN JE FAMILIE
   (Nutzerauftrag 04.09.2026). Familie = Modelllinie einschliesslich Groessenvariante, damit die
   Spanne schnell/guenstig bis stark erhalten bleibt: opus, sonnet und haiku zaehlen getrennt,
   ebenso gpt / gpt-mini / gpt-nano / gpt-pro sowie gemini-pro / gemini-flash / gemini-flash-lite.
   Beispiel OpenAI: gpt bleibt bei 5.2 und 5.1, gpt-mini bei 5.1-mini und 5-mini.

   Der Filter arbeitet ZWEISTUFIG, und die erste Stufe ist der Grund dafuer: Nur nach Variante zu
   gruppieren liess Nachzuegler stehen, die in ihrer duenn besetzten Familie zufaellig zu den zwei
   neuesten gehoerten - gpt-3.5-turbo, o1 und o1-mini blieben so in der Liste. Deshalb erst je
   LINIE (gpt, o, gemini, claude-opus, ...) die zwei neuesten HAUPTVERSIONEN bestimmen, und erst
   innerhalb dieser je VARIANTE die zwei neuesten Versionsstufen. Die o-Reihe zaehlt eigenstaendig,
   weil ihre Nummerierung nichts mit der von gpt zu tun hat.

   ZWEI Entwurfsentscheidungen, die man beim Aendern kennen muss:
   1. Der Filter sitzt AUSSCHLIESSLICH in den Anzeige-Funktionen, niemals in
      availableModelOptions(). Denn initializeAIModeModels() prueft damit per models.includes(),
      ob ein GESPEICHERTES Profilmodell noch existiert - filterte man dort, wuerde eine bewusst
      gewaehlte aeltere Einstellung beim naechsten Aufruf stillschweigend ueberschrieben.
   2. Fail-open: Was sich nicht sicher einordnen laesst (Ollama-Tags wie llama3.1:70b, eigene
      OpenAI-kompatible Endpunkte), bleibt ungefiltert stehen. Lieber ein Modell zu viel in der
      Liste als ein fehlendes, das jemand braucht. Ebenso bleibt die aktuell ausgewaehlte
      Kennung immer sichtbar, sonst zeigte das Auswahlfeld etwas anderes an als gespeichert ist. */
function modellFamilieVersionV262(rohId){
  let s=String(rohId||'').toLowerCase().replace(/^models\//,'').trim();
  if(!s)return null;
  s=s.replace(/[-@:_](?:\d{8}|\d{4}-\d{2}-\d{2})(?!\d)/g,'');
  s=s.replace(/[-.](?:latest|preview|exp|experimental|beta|alpha|rc\d*)\b/g,'');
  let m=/^(?:claude-)?(opus|sonnet|haiku)-(\d+)(?:[-.](\d+))?/.exec(s);
  if(m)return{linie:'claude-'+m[1],variante:'',version:[+m[2],m[3]?+m[3]:0]};
  m=/^claude-(\d+)(?:[-.](\d+))?-(opus|sonnet|haiku)/.exec(s);
  if(m)return{linie:'claude-'+m[3],variante:'',version:[+m[1],m[2]?+m[2]:0]};
  m=/^gemini-(\d+)(?:\.(\d+))?(?:-(.+))?$/.exec(s);
  if(m)return{linie:'gemini',variante:m[3]||'',version:[+m[1],m[2]?+m[2]:0]};
  m=/^o(\d+)(?:-(.+))?$/.exec(s);
  if(m)return{linie:'o',variante:m[2]||'',version:[+m[1],0]};
  m=/^(?:chat)?gpt-(\d+)(?:\.(\d+))?o?(?:-(.+))?$/.exec(s);
  if(m)return{linie:'gpt',variante:m[3]||'',version:[+m[1],m[2]?+m[2]:0]};
  return null;
}
function neuesteModellgenerationenV262(models,immerBehalten){
  const liste=(models||[]).filter(Boolean);
  if(liste.length<2)return liste.slice();
  const behalten=new Set(),erkannt=[],hauptversionen=new Map();
  for(const id of liste){
    const t=modellFamilieVersionV262(id);
    if(!t){behalten.add(id);continue}
    erkannt.push({id,t});
    if(!hauptversionen.has(t.linie))hauptversionen.set(t.linie,new Set());
    hauptversionen.get(t.linie).add(t.version[0]);
  }
  // Stufe 1 je LINIE: nur die zwei neuesten Hauptversionen ueberhaupt kommen in Frage.
  const erlaubt=new Map();
  for(const [linie,majors] of hauptversionen)erlaubt.set(linie,[...majors].sort((a,b)=>b-a).slice(0,2));
  // Stufe 2 je VARIANTE: davon die zwei neuesten Versionsstufen.
  const familien=new Map();
  for(const e of erkannt){
    if(!erlaubt.get(e.t.linie).includes(e.t.version[0]))continue;
    const schluessel=e.t.linie+'\u0000'+e.t.variante;
    if(!familien.has(schluessel))familien.set(schluessel,[]);
    familien.get(schluessel).push({id:e.id,stufe:e.t.version[0]*10000+e.t.version[1]});
  }
  for(const eintraege of familien.values()){
    const neueste=[...new Set(eintraege.map(x=>x.stufe))].sort((a,b)=>b-a).slice(0,2);
    for(const x of eintraege)if(neueste.includes(x.stufe))behalten.add(x.id);
  }
  for(const id of [].concat(immerBehalten||[]))if(id&&liste.includes(id))behalten.add(id);
  return liste.filter(id=>behalten.has(id));
}
/* BUEROFREIGABE der KI-Modelle (Nutzerauftrag 04.09.2026): Welche Modelle stehen den Nutzern
   ueberhaupt zur Auswahl, wenn das Buero kein festes Modell vorgibt? Online kommt die Liste im
   Login-Paket mit (office_ai_config.allowed_models), im Lokal-Modus aus den Lokal-Vorgaben.
   Leere Liste = keine Einschraenkung, also das bisherige Verhalten.

   WICHTIG - die Abgrenzung zu neuesteModellgenerationenV262(): Die Freigabe ist eine Richtlinie
   und bestimmt die tatsaechliche VERFUEGBARKEIT. Sie gehoert deshalb genau hierher, wo auch
   initializeAIModeModels() per models.includes() prueft - eine Bueroentscheidung SOLL ein nicht
   mehr freigegebenes Profilmodell ersetzen. Der Generationenfilter ist dagegen reine
   Anzeige-Kosmetik und bleibt draussen, weil er sonst gespeicherte Einstellungen umschriebe.

   KEINE echte Schranke: Die App ruft die Anbieter direkt aus dem Browser auf (Schluessel kommen
   beim Login mit), der Server sieht diese Aufrufe nie. Die Freigabe steuert, was zur Auswahl
   steht - sie haelt niemanden auf, der die Browser-Konsole bedient. */
function bueroErlaubteModelleV262(provider){
  try{
    const p=provider||((typeof ensureAIConfig==='function')?(ensureAIConfig().provider||'openai'):'');
    if(!p)return [];
    const quelle=(window.__appMode==='online')
      ?(window.__officeCredentials&&window.__officeCredentials.aiConfig&&window.__officeCredentials.aiConfig[p])
      :(window.__localDefaults&&window.__localDefaults.ai&&window.__localDefaults.ai[p]);
    const liste=quelle&&quelle.allowedModels;
    return Array.isArray(liste)?liste.filter(x=>typeof x==='string'&&x.trim()):[];
  }catch(_e){return []}
}
/* Anzeige-Liste eines Auswahlfelds. Hat das Buero ausdruecklich freigegeben, gilt GENAU diese
   Auswahl - der Generationenfilter tritt zurueck, sonst versteckte er ein bewusst freigegebenes
   aelteres Modell gleich wieder. */
function modellAuswahlAnzeigeV262(models,selected,provider){
  return bueroErlaubteModelleV262(provider).length
    ?(models||[]).filter(Boolean)
    :neuesteModellgenerationenV262(models,selected);
}
/* Ankreuzliste fuer die Admin-Maske. Der Admin legt hier die Richtlinie fest und sieht deshalb
   bewusst ALLE Modelle des Anbieters, auch aeltere Generationen - sonst koennte er ein aelteres
   Modell nie freigeben. Bereits freigegebene Kennungen kommen auch dann vor, wenn der Anbieter
   sie aktuell nicht listet; sonst verschwaende eine bestehende Richtlinie unbemerkt. */
function aiModellFreigabeHTMLV262(provider,pc,klasse,vorauswahl){
  /* `vorauswahl` MUSS angegeben werden, wo die Haken nicht aus der wirksamen Buerofreigabe
     stammen: Die Lokal-Vorgaben-Maske bearbeitet einen GESPEICHERTEN Entwurf, und ein Admin
     kann sie im Online-Betrieb oeffnen - bueroErlaubteModelleV262() laese dort die falsche
     Quelle (Online-Richtlinie statt Lokal-Vorgabe). */
  const erlaubt=Array.isArray(vorauswahl)
    ?vorauswahl.filter(x=>typeof x==='string'&&x.trim())
    :bueroErlaubteModelleV262(provider);
  const kandidaten=[...new Set([...(Array.isArray(pc&&pc.models)?pc.models:[]),...erlaubt])];
  if(!kandidaten.length)return '<div class="ai-freigabe-leer">Noch keine Modellliste geladen – bitte zuerst „Verbindung testen“.</div>';
  return '<div class="ai-freigabe-liste">'+kandidaten.map(m=>
    `<label class="ai-freigabe-zeile"><input type="checkbox" class="${klasse||'ai-freigabe-box'}" value="${escAttr(m)}" ${erlaubt.includes(m)?'checked':''}> ${escapeHTMLText(modelOptionLabel(m))}</label>`
  ).join('')+'</div>';
}
function availableModelOptions(provider,pc){
  const alle=Array.isArray(pc?.models)?pc.models.filter(Boolean):[];
  const erlaubt=bueroErlaubteModelleV262(provider);
  if(!erlaubt.length)return alle;
  const gefiltert=alle.filter(m=>erlaubt.includes(m));
  /* Greift die Freigabe ins Leere (der Anbieter hat sein Sortiment umgestellt), lieber die volle
     Liste zeigen als ein leeres Auswahlfeld, mit dem niemand mehr arbeiten kann. */
  return gefiltert.length?gefiltert:alle;
}
function saveAIModelSelection(value){
  const c=ensureAIConfig(),p=c.provider||'openai',pc=c[p]||{};
  if(Array.isArray(pc.models)&&pc.models.includes(value)){
    pc.model=value;c[p]=pc;c.status[p]='verified';saveState();updateAIMenuUI();
    const status=document.getElementById('aiConfigProgress');
    if(status){status.classList.remove('hidden');status.innerHTML=`<strong>Status:</strong> ${escapeHTMLText(`Modell ausgewählt: ${modelOptionLabel(value)}.`)}`;}
  }
}
function escapeHTMLText(v){return esc(String(v??''))}
function showAISettings(){
  /* Online abgeloest (27.08.2026): der eigenstaendige Dialog ist im Bereich
     „KI-Direktverbindung" aufgegangen. Die Wirt-Pruefung MUSS zuerst kommen - das Menue
     rendert ueber genau diese Funktion in seinen Wirt, sonst gaebe es eine Endlosschleife. */
  if(!document.getElementById('einAiEinbettHost')&&!window.__adSnapshotId&&window.openEinstellungenApp)
    return window.openEinstellungenApp('ki');
  const c=ensureAIConfig(),p=c.provider||'openai',pc=c[p]||{};
  const authLabel=p==='ollama'?'Optionales Bearer-Token':'API-Schlüssel';
  const authValue=pc.apiKey||'';
  const endpoint=pc.endpoint||'';
  /* Einbettung ins einheitliche Einstellungsmenue (Bereich „KI-Direktverbindung"):
     einAiEinbettHost als Wirt, sonst wie bisher das geteilte Modal. Der Anbieterwechsel
     ruft showAISettings() erneut auf - der Wirt wird dann wieder gefunden. */
  const wirt=document.getElementById('einAiEinbettHost');
  if(!wirt){
    document.getElementById('modalBody')?.removeAttribute('data-v15721-export');
    document.getElementById('modalTitle').textContent='KI-Direktverbindung konfigurieren';
  }
  (wirt||document.getElementById('modalBody')).innerHTML=`
    <div class="ai-security-warning">${window.__aiIstAdmin&&window.__aiIstAdmin()&&window.__appMode==='online'
      ?'Schlüssel, die Sie hier eintragen, gelten für das <strong>ganze Büro</strong> und liegen verschlüsselt auf dem Server.'
      :(window.__aiBueroSchluessel&&window.__aiBueroSchluessel(p)?'Für diesen Anbieter gilt der <strong>Schlüssel des Büros</strong> – er wird zentral verwaltet.':'Ihr Schlüssel wird <strong>nur in diesem Browser</strong> gespeichert.')}</div>
    <div style="margin:0 0 10px"><button type="button" class="btn secondary" style="width:100%;justify-content:center" onclick="window.__aiShowPromptLibPersonal()">Promptbibliothek – eigene Prompt-Vorgaben (persönlich)</button></div>
    <div class="ai-config-grid">
      <div class="full ai-router-row"><label>Anbieterwahl je Aufgabe</label><select id="aiCfgRouterMode" onchange="saveAIRouterMode(this.value)"><option value="manual">Manuell (immer der unten gewählte Anbieter)</option><option value="auto">Automatik – KI-Router wählt je Aufgabe (Preis/Leistung/Datenschutz)</option></select><small class="ai-capability-note">${c.routerMode==='auto'?`Der Router wählt je Aufgabe aus allen konfigurierten Anbietern nach Priorität, Aufgabenkomplexität, Kosten und Datenschutz (lokal/Deutschland bevorzugt bei Dokumentenversand). Die manuelle Modellauswahl unten gilt als Vorgabe je Anbieter.${window.__aiLastRoute?` Zuletzt geroutet: ${escapeHTMLText(window.__aiLastRoute.phase)} → ${escapeHTMLText(providerLabel(window.__aiLastRoute.provider))} (${escapeHTMLText(modelOptionLabel(window.__aiLastRoute.model||'Standardmodell'))})`:''}`:'Es wird immer der unten ausgewählte Anbieter mit den eingestellten Modellen verwendet.'}</small></div>
      <div><label>Anbieter</label><select id="aiCfgProvider" onchange="setAIProvider(this.value);showAISettings()"><option value="openai">ChatGPT (OpenAI)</option><option value="anthropic">Claude (Anthropic)</option><option value="gemini">Gemini (Google)</option><option value="ionos">IONOS AI Model Hub</option><option value="poe">Poe</option><option value="langdock">Langdock</option><option value="deutschlandgpt">DeutschlandGPT</option><option value="ollama">Ollama (Self-hosted)</option></select></div>
      <div><label>Leistungsmodus</label><select id="aiCfgPerformanceMode" onchange="saveAIPerformanceMode(this.value)"><option value="quick">Schnell</option><option value="balanced">Ausgewogen</option><option value="quality">Maximale Qualität</option></select></div>
      <div><label>Priorität im Automatikmodus (dieser Anbieter)</label><select id="aiCfgPriority" onchange="saveAIProviderPriority(this.value)"><option value="3">Hoch</option><option value="2">Normal</option><option value="1">Niedrig</option><option value="0">Nicht automatisch verwenden</option></select></div>
      ${p==='ollama'?`<div class="full"><label style="display:flex;align-items:center;gap:8px;margin:0"><input id="aiCfgOllamaHighPerf" type="checkbox" ${pc.highPerformance?'checked':''} onchange="saveAIOllamaHighPerf(this.checked)"> Hochleistungs-Backend verfügbar</label></div>`:''}
      <div class="full ai-mode-models">${renderAIModeModelSelectors(p,pc,c.performanceMode)}</div>
      ${(window.__aiIstAdmin&&window.__aiIstAdmin()&&window.__appMode==='online')
        /* ADMIN (30.08.2026, "Funktionen zusammenführen"): dieses Feld IST der Büro-Schlüssel.
           Die frühere zweite Maske "Zugänge des Büros" ist entfallen - eingetragen wird hier,
           gespeichert wird büroweit (PUT /api/admin/ai-config). Leer lassen = unverändert. */
        ?`<div class="full"><label>${authLabel} – gilt für das ganze Büro</label><input id="aiCfgKey" type="password" value="" placeholder="${window.__aiBueroSchluessel&&window.__aiBueroSchluessel(p)?'•••••••• (gesetzt, unverändert lassen = leer)':'kein Büro-Schlüssel gesetzt'}" autocomplete="off">
          <div class="button-row" style="margin-top:6px">${window.__aiBueroSchluessel&&window.__aiBueroSchluessel(p)?`<button type="button" class="btn light" onclick="window.__aiBueroKeyZeigen('${p}')">Aktuellen Key anzeigen</button><button type="button" class="btn light" onclick="window.__aiBueroKeyEntfernen('${p}')">Büro-Schlüssel entfernen</button>`:''}</div></div>
      <div class="full"><label>API-Endpunkt / Serveradresse</label><input id="aiCfgEndpoint" value="${escAttr(endpoint)}"></div>
      <div class="full ai-freigabe-feld"><label>Freigegebene Modelle – gilt für das ganze Büro</label>
        <small class="ai-capability-note">Kein Haken = keine Einschränkung; alle Modelle des Anbieters stehen zur Auswahl. Sobald mindestens ein Haken gesetzt ist, sehen alle nur noch diese Modelle. Die Liste erscheint nach „Verbindung testen“.</small>
        ${aiModellFreigabeHTMLV262(p,pc,'ai-freigabe-box')}</div>`
        :window.__aiBueroSchluessel&&window.__aiBueroSchluessel(p)
        /* Büro-Schlüssel vorhanden: KEIN totes Eingabefeld (Nutzerentscheidung 30.08.2026) -
           er gilt ohnehin, ein gesperrtes leeres Feld lud nur zum Hineinschreiben ein. */
        ?`<div class="full ai-buero-hinweis">Der Schlüssel für <strong>${escapeHTMLText(providerLabel(p))}</strong> ist vom Büro hinterlegt und gilt für alle. Geändert wird er von der Bürovertretung.</div>`
        :`<div class="full"><label>${authLabel}</label><input id="aiCfgKey" type="password" value="${escAttr(authValue)}" autocomplete="off"><small class="ai-capability-note">Das Büro hat für diesen Anbieter keinen Schlüssel hinterlegt – Ihr eigener gilt nur für Sie.</small></div>
      <div class="full"><label>API-Endpunkt / Serveradresse</label><input id="aiCfgEndpoint" value="${escAttr(endpoint)}"></div>`}
      <div class="full ai-optbox"><label><input id="aiCfgSendExcel" type="checkbox" ${c.sendOriginalExcel?'checked':''}> Originale Excel-Arbeitsmappen (Stammdaten/Adressverzeichnis) an die Formular-Analyse mitsenden, soweit der Anbieter dies unterstützt</label><small class="ai-capability-note">Optional. Nur aktivieren, wenn die Originaldateien für die konkrete KI-Auswertung benötigt werden.</small></div>
      <div class="full ai-optbox"><label><input id="aiCfgAutoApplyInterview" type="checkbox" ${c.autoApplyInterviewSuggestions?'checked':''}> Dokumenten-KI-Chat: generierte Rückfrage-Vorschläge direkt übernehmen, ohne jeden Vorschlag manuell zu bestätigen</label><small class="ai-capability-note">Wenn die nächste Eingabe den zuletzt automatisch übernommenen Wert korrigiert, wird zuerst dieses Feld überarbeitet und danach die aktuelle Rückfrage fortgesetzt.</small></div>
      <div class="full ai-optbox"><label><input id="aiCfgNoSwitch" type="checkbox" ${c.noProviderSwitchOnSearch?'checked':''} onchange="saveAINoProviderSwitch(this.checked)"> Bei Internet-Recherche nicht automatisch auf einen anderen Anbieter wechseln</label><small class="ai-capability-note">Anbieter ohne eigene Websuche (IONOS, Poe, Langdock, DeutschlandGPT, Ollama) können nicht recherchieren. Ohne diesen Haken wechselt die Software für solche Anfragen still auf ChatGPT, Claude oder Gemini – der Prompt samt Fallkontext geht dann dorthin. Mit Haken bleibt der gewählte Anbieter, und die Recherche entfällt für diese Anfrage.</small></div>
      <div class="full" style="border-top:1px solid var(--line);padding-top:10px;margin-top:2px">
        <label style="display:block;font-weight:600;margin:0 0 2px">Welche Daten gehen je KI-Baustein an den Anbieter?</label>
        <small class="ai-capability-note" style="display:block;margin-bottom:9px">„Originaldatei" sendet PDF/Bild/Excel direkt an die KI; bei Transkriptionen wird die ausgewählte Audio- oder Videodatei als Originalmedium übertragen. Dokument- und Medienversand ist nur bei dafür geeigneten Anbietern sinnvoll. „Nur Text/OCR" sendet ausschließlich den lokal extrahierten Text. Bausteine, die ohnehin nur Kennzahlen/JSON senden (z. B. Plausibilitätsprüfung, Zuordnungen, Klassifikation), sind hier nicht aufgeführt.</small>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px 14px">
          ${[['formFill','Formular-Analyse & Dokumentausfüllung','Formular ausfüllen aus Stammdaten & Zusatzunterlagen',true],['bankStatement','Kontoauszug-Erkennung','Kontoauszüge für die Rechnungslegung einlesen',false],['statements','Büro-Finanzen: Kontoauszug-Erkennung','Kontoauszüge für die Büro-Finanzen einlesen',false],['receipts','Beleg-/Rechnungserkennung','Belege & Rechnungen für die Rechnungslegung erfassen',false],['bankingInvoice','Banking: Rechnungserkennung','Rechnungen für Überweisungen und Intervall-Zahlungen auswerten',true],['inbox','Dokumentenerkennung Posteingang','Eingehende Post automatisch verschlagworten',true],['health','Gesundheitsinfos aus Dokument','Gesundheitsangaben aus Attesten & Berichten übernehmen',false],['livelihood','Lebensunterhalt: Bescheide & Kontoauszüge','Leistungen, laufende Einkünfte und Änderungen aus Bescheiden, Bankauszügen und Kontoübersichten erkennen',false],['deadlines','Fristen-Erkennung aus Dokumenten','Fristen aus Schreiben & Bescheiden erkennen',false],['approvals','Genehmigungen: Dokument prüfen','Genehmigungspflicht eines Vorgangs einschätzen',false],['planningDocument','Bedarfe & Wille: Dokument erkennen','Wünsche, Ziele, Bedarfe, Maßnahmen, Prüfaufträge und Entscheidungen aus Dokumenten erkennen',true],['schuldenregulierung','Schuldenregulierung: Gläubigerschreiben','Gläubiger, Summen, Raten, Bankverbindung & Zahlungen aus Inkasso-/Gläubigerpost erkennen',false],['intake','Fallbeginn: Unterlagen des Vorbetreuers','Massen-Upload beim Fallbeginn auswerten',true],['caseChat','KI-Fallbesprechung (Anhänge)','Rückfragen zum Fall inkl. angehängter Dokumente',true],['mailChat','E-Mail: KI-Assistent & @KI-Befehl','KI-Chat im Mail-Editor und @KI-Anweisungen im Mailtext (inkl. Gesprächs-Anlagen)',true],['documentChat','Datei-Explorer: KI-Chat','Leseansicht-Chat über alle aktivierten Dokumente',true],['transcription','Transkription: Audio & Video','Audio- und Videodateien zur Transkription an OpenAI oder Gemini übertragen',false,'media']].map(m=>{const cur=(c.moduleFiles&&c.moduleFiles[m[0]])||'text';const fixedMedia=m[4]==='media';return `<div style="display:flex;flex-direction:column;gap:5px;border:1px solid var(--line);border-radius:8px;padding:9px 11px">
            <span style="font-size:12.5px;font-weight:700;line-height:1.25">${escapeHTMLText(m[1])}${m[3]?` <span title="Dieser Baustein fragt beim Ausführen, ob ausnahmsweise die Originaldateien mitgesendet werden sollen." style="font-weight:600;color:var(--accent,#2f6fb0);font-size:10.5px;white-space:nowrap">· fragt bei Bedarf</span>`:''}</span>
            <span style="font-size:11px;color:#8593a0;line-height:1.3;min-height:28px">${escapeHTMLText(m[2])}</span>
            ${fixedMedia?`<select disabled title="Für eine Transkription muss die ausgewählte Medien-Originaldatei übertragen werden." style="font-size:12.5px;height:32px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:#f3f6f8;color:#485b6b;opacity:1"><option selected>Originaldatei (Audio/Video erforderlich)</option></select>`:`<select onchange="window.__aiSetModuleData('${m[0]}',this.value)" style="font-size:12.5px;height:32px;padding:0 8px;border:1px solid var(--line);border-radius:6px;background:#fff">
              <option value="text" ${cur!=='original'?'selected':''}>Nur Text / OCR / JSON</option>
              <option value="original" ${cur==='original'?'selected':''}>Originaldatei (PDF/Bild/Excel)</option>
            </select>`}
          </div>`}).join('')}
        </div>
      </div>
      <div class="full ai-capability-note">Die KI-Antwort und das Bearbeitungsprotokoll können nach Abschluss des Workflows gemeinsam als ZIP-Datei gespeichert werden.</div>
    </div>
    <div class="ai-capability-note">${escapeHTMLText(providerCapabilityText(p))}</div>
    ${p==='ollama'?`<div class="ai-capability-note">Hochleistungs-Backend verfügbar: Ist der Haken gesetzt, nutzt der Automatikmodus für anspruchsvolle Aufgaben (Dokumentausfüllung, Briefentwürfe) das stärkste Ollama-Modell; ohne Haken meidet der KI-Router Ollama bei großen Aufgaben.</div>`:''}
    <div class="button-row ai-config-actions"><button class="btn" onclick="saveAISettings()">Speichern</button><button class="btn light" onclick="testAIConnection()">Verbindung testen</button><button class="btn light" onclick="openAIProviderPage('access')">API-Zugang öffnen ↗</button><button class="btn light" onclick="openAIProviderPage('docs')">API-Dokumentation ↗</button><button class="btn secondary" style="margin-left:auto" onclick="closeModal()">Schließen</button></div>
    <div id="aiConfigProgress" class="ai-progress hidden"></div>`;
  document.getElementById('aiCfgProvider').value=p;
  const pm=document.getElementById('aiCfgPerformanceMode');if(pm)pm.value=c.performanceMode||'balanced';
  const rm=document.getElementById('aiCfgRouterMode');if(rm)rm.value=c.routerMode||'manual';
  const pr=document.getElementById('aiCfgPriority');if(pr)pr.value=String(pc.priority??2);
  if(!wirt)document.getElementById('modal').classList.remove('hidden');
}
function saveAIRouterMode(mode){const c=ensureAIConfig();c.routerMode=mode==='auto'?'auto':'manual';saveState();updateAIMenuUI();showAISettings()}
function saveAINoProviderSwitch(checked){const c=ensureAIConfig();c.noProviderSwitchOnSearch=!!checked;saveState();}
function saveAIProviderPriority(value){const c=ensureAIConfig(),p=c.provider||'openai',pc=c[p]||(c[p]={});const v=parseInt(value,10);pc.priority=[0,1,2,3].includes(v)?v:2;saveState()}
function saveAIOllamaHighPerf(checked){const c=ensureAIConfig();c.ollama=c.ollama||{};c.ollama.highPerformance=!!checked;saveState()}
async function saveAISettings(silent=false){
  const c=ensureAIConfig(),p=document.getElementById('aiCfgProvider')?.value||c.provider,pc=c[p]||{};
  c.provider=p;pc.endpoint=document.getElementById('aiCfgEndpoint')?.value.trim()||pc.endpoint||'';
  const oldCredential=String(pc.apiKey||'');
  // ALLE Whitespaces entfernen (nicht nur trim): beim Einfuegen langer Schluessel landen leicht
  // Zeilenumbrueche/Leerzeichen MITTEN im Wert - ein solcher Header laesst fetch() mit einem
  // nichtssagenden Netzwerkfehler ("Load failed"/"Failed to fetch") scheitern. API-Schluessel
  // enthalten nie Whitespace, das Entfernen ist daher verlustfrei.
  const keyField=document.getElementById('aiCfgKey');
  const bureau=window.__appMode==='online'&&window.__aiIstAdmin&&window.__aiIstAdmin();
  const newCredential=keyField?keyField.value.replace(/\s+/g,''):oldCredential;
  if(!bureau)pc.apiKey=newCredential;
  const selected=document.getElementById('aiCfgModel')?.value||'';
  if(c.status[p]==='verified'&&oldCredential===newCredential&&Array.isArray(pc.models)&&pc.models.includes(selected))pc.model=selected;
  if((!bureau&&oldCredential!==newCredential)||(bureau&&newCredential)){pc.model='';pc.models=[];c.status[p]='neutral'}
  c.performanceMode=document.getElementById('aiCfgPerformanceMode')?.value||c.performanceMode||'balanced';
  pc.profileModels=pc.profileModels||{};for(const key of ['quick','balancedAnalysis','balancedInterview','balancedDraft','balancedExtract','quality']){const el=document.getElementById('aiCfgMode_'+key);if(el?.value)pc.profileModels[key]=el.value;}
  pc.model=resolveAIModelForPhase(c,'analysis');
  c[p]=pc;c.sendOriginalExcel=!!document.getElementById('aiCfgSendExcel')?.checked;c.autoDownloadJson=!!document.getElementById('aiCfgAutoDownload')?.checked;c.autoApplyInterviewSuggestions=!!document.getElementById('aiCfgAutoApplyInterview')?.checked;
  if(c.status[p]!=='verified'){pc.model='';pc.models=[]}
  try{
    if(bureau){
      const bodyAdm={endpoint:pc.endpoint||''};
      if(newCredential)bodyAdm.apiKey=newCredential;
      if(document.querySelector('.ai-freigabe-liste'))
        bodyAdm.allowedModels=[...document.querySelectorAll('.ai-freigabe-box:checked')].map(x=>x.value);
      const response=await fetch('/api/admin/ai-config/'+encodeURIComponent(p),{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(bodyAdm)});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'KI-Zugangsdaten konnten nicht gespeichert werden.');
      await window.__reloadOfficeCredentials();
      // Büro-Schlüssel bleiben im Sitzungscache; das Formular und der Fall speichern sie nicht.
      const current=ensureAIConfig();current[p].apiKey='';
      if(keyField){keyField.value='';keyField.placeholder=window.__aiBueroSchluessel(p)?'•••••••• (gespeichert)':'kein Büro-Schlüssel gesetzt';}
    }else if(window.__appMode==='online'&&window.__einKiDarfEigene&&window.__einKiDarfEigene()){
      const value=JSON.parse(JSON.stringify(c));delete value.status;
      const response=await fetch('/api/my-settings/ai',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'KI-Zugangsdaten konnten nicht gespeichert werden.');
    }
    saveState();updateAIMenuUI();
    if(window.__einKiIndikator)window.__einKiIndikator(true);
    if(!silent){showAISettings();aiProgress('KI-Zugangsdaten gespeichert. Bitte Verbindung testen, um Modelle zu laden.');}
    return ensureAIConfig();
  }catch(error){aiProgress(error.message||'Speichern fehlgeschlagen.',true);return null;}

}
/* Büro-Schlüssel anzeigen/entfernen (Admin, 30.08.2026) - die Maske ist seit dem
   Zusammenlegen die einzige Bedienstelle der Büro-Zugänge. */
window.__aiBueroKeyZeigen=async function(provider){
  try{
    const r=await fetch('/api/admin/ai-config/'+encodeURIComponent(provider)+'/reveal',{credentials:'same-origin'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const d=await r.json();
    const f=document.getElementById('aiCfgKey');
    if(f){f.type='text';f.value=d.apiKey||'';f.placeholder='';}
  }catch(_e){aiProgress('Der Schlüssel konnte nicht geladen werden.',true);}
};
window.__aiBueroKeyEntfernen=async function(provider){
  if(!confirm('Büro-Schlüssel für diesen Anbieter entfernen? Danach gilt für alle Mitarbeitenden wieder der jeweils eigene Schlüssel.'))return;
  try{
    const r=await fetch('/api/admin/ai-config/'+encodeURIComponent(provider),{method:'DELETE',credentials:'same-origin'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    await window.__reloadOfficeCredentials();
    if(typeof showAISettings==='function')showAISettings();
    toast('Büro-Schlüssel entfernt.');
  }catch(_e){aiProgress('Der Büro-Schlüssel konnte nicht entfernt werden.',true);}
};
function aiProgress(text,isError=false){const el=document.getElementById('aiConfigProgress')||document.getElementById('aiDirectProgress');if(el){el.classList.remove('hidden');el.innerHTML=`<strong>${isError?'Fehler':'Status'}:</strong> ${escapeHTMLText(text)}`}}
/* ===== KI-Netz-Fallback (Nutzerproblem 2026-07-19: Safari „Load failed" für ALLE KI-Module) =====
   Der DIREKTE Browser-Zugriff auf die KI-Schnittstellen kann an der Umgebung scheitern
   (Inhaltsblocker, iCloud Privat-Relay, Firewall, DNS) - fetch wirft dann einen NETZWERK-Fehler
   ohne HTTP-Status (Safari: „Load failed"). Dieser Wrapper versucht die Anfrage in dem Fall
   ersatzweise über den eigenen Server (POST /api/ai-relay, Host-Whitelist dort). HTTP-Fehler
   (401/404/429 …) sind KEIN Netzwerkfehler und werden unverändert durchgereicht. Lokale Ziele
   (Ollama) und der Lokal-Modus bleiben beim Direktzugriff. */
window.__aiFetch=async function(url,opts){
  url=String(url||'').trim();opts=opts||{};
  try{return await fetch(url,opts);}
  catch(err){
    const local=/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(url);
    if(local||(window.__appMode||'')!=='online')throw err;
    let rel=null;
    try{
      rel=await fetch('/api/ai-relay',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:url,method:(opts.method||'GET'),headers:opts.headers||{},body:(typeof opts.body==='string')?opts.body:null})});
    }catch(_e2){throw err}
    if(rel.status===404){throw new Error(((err&&err.message)||err)+' – Der Browser blockiert offenbar den Direktzugriff auf die KI-Schnittstelle (Safari-Inhaltsblocker, iCloud Privat-Relay oder Firewall prüfen). Die Server-Umleitung steht erst nach einem Server-Neustart bereit.');}
    const d=await rel.json().catch(()=>null);
    if(!rel.ok||!d||typeof d.status!=='number'){throw new Error('KI-Schnittstelle weder direkt noch über die Server-Umleitung erreichbar: '+((d&&d.error)||((err&&err.message)||err)));}
    try{console.warn('KI-Aufruf lief über die Server-Umleitung (/api/ai-relay) – Direktzugriff scheiterte:',(err&&err.message)||err);}catch(_e3){}
    return {ok:d.status>=200&&d.status<300,status:d.status,text:async()=>String(d.body||''),json:async()=>JSON.parse(d.body||'null')};
  }
};
async function testAIConnection(){
  let c=await saveAISettings(true);
  if(!c)return;
  const p=c.provider;
  /* setAIStatus rekonstruiert die Konfiguration. Danach deshalb stets die aktuelle
     Zustandsreferenz erneut laden, damit die Modellliste nicht in einem veralteten
     Objekt landet. */
  setAIStatus(p,'busy');
  c=ensureAIConfig();
  aiProgress('Verbindung wird geprüft und verfügbare Modelle werden geladen …');
  try{
    let pc=c[p];let r,data,models=[];
    /* Kein eigener Schlüssel im Feld/Browser? Dann mit dem BÜRO-Schlüssel testen (der gilt ja
       auch zur Laufzeit). Damit lädt "Verbindung testen" die Modellliste auch für Mitarbeitende
       ohne Feld und für Admins nach einem Neuladen der Seite. NUR transient - pc wird nicht
       verändert, der Büro-Schlüssel landet nicht im Browser-Speicher. (30.08.2026) */
    let bueroKeyImTest=false;
    if(!(pc&&String(pc.apiKey||'').trim())&&window.__appMode==='online'){
      const off=window.__officeCredentials&&window.__officeCredentials.aiConfig&&window.__officeCredentials.aiConfig[p];
      if(off&&off.apiKey){pc=Object.assign({},pc,{apiKey:off.apiKey,endpoint:(pc&&pc.endpoint)||off.endpoint||''});bueroKeyImTest=true;}
    }
    if(p==='openai'){
      r=await window.__aiFetch('https://api.openai.com/v1/models',{headers:{Authorization:`Bearer ${pc.apiKey}`}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,450));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(id=>/^(gpt-|o[1-9]|chatgpt-)/i.test(id)&&!/(audio|realtime|transcribe|tts|image|search|moderation|embedding)/i.test(id)).sort();
    }else if(p==='anthropic'){
      r=await window.__aiFetch('https://api.anthropic.com/v1/models',{headers:{'x-api-key':pc.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,450));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(Boolean).sort();
    }else if(p==='gemini'){
      r=await window.__aiFetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(pc.apiKey)}`);
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,450));data=await r.json();
      models=(data.models||[]).filter(x=>(x.supportedGenerationMethods||[]).includes('generateContent')).map(x=>x.name).filter(Boolean).sort();
    }else if(aiOpenAICompatibleProvider(p)){
      const base=(pc.endpoint||aiProviderDefaults(p)?.endpoint||'https://openai.inference.de-txl.ionos.com/v1').replace(/\/$/,'');
      r=await window.__aiFetch(`${base}/models`,{headers:{Authorization:`Bearer ${pc.apiKey}`}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,450));data=await r.json();
      models=(data.data||[]).map(x=>x.id).filter(Boolean).sort();
    }else{
      r=await window.__aiFetch(`${pc.endpoint.replace(/\/$/,'')}/api/tags`,{headers:pc.apiKey?{Authorization:`Bearer ${pc.apiKey}`}:{}});
      if(!r.ok)throw new Error(`${r.status} ${await r.text()}`.slice(0,450));data=await r.json();
      models=(data.models||[]).map(x=>x.name||x.model).filter(Boolean).sort();
    }
    if(!models.length)throw new Error('Verbindung erfolgreich, aber es wurden keine nutzbaren Modelle gefunden.');
    // Race-Fix: ensureAIConfig() weist state.ui.aiDirect bei JEDEM Aufruf ein NEUES Objekt zu.
    // Waehrend des obigen `await fetch(...)` koennen Hintergrundaufrufe (im Online-Modus u.a.
    // Realtime-Sync/Indikator-Poller) ensureAIConfig() aufrufen und damit die vor dem Fetch
    // gehaltene Referenz `c`/`pc` von der LIVE-Konfiguration abkoppeln - die geladenen Modelle
    // landeten sonst in einem verwaisten Objekt und saveState() persistierte den leeren Stand
    // (Symptom: "N Modelle geladen", aber die Auswahl-Dropdowns bleiben leer). Deshalb hier die
    // aktuelle Konfiguration neu holen, BEVOR die Modelle geschrieben werden.
    c=ensureAIConfig();pc=c[p]||(c[p]={});
    pc.models=(window.__aiSortModels?window.__aiSortModels([...new Set(models)]):[...new Set(models)]);
    pc.model=pc.models.includes(pc.model)?pc.model:pc.models[0];
    initializeAIModeModels(p,pc);
    pc.model=resolveAIModelForPhase(c,'analysis');
    c[p]=pc;c.status[p]='verified';saveState();updateAIMenuUI();
    /* Erfolg des BUERO-Schluessels dem Server melden (30.08.2026): erst damit wird der
       Haken im Einstellungsmenue gruen - fuer alle Geraete, nicht nur diesen Browser.
       Nur wenn wirklich der Buero-Schluessel getestet wurde; ein privater Test sagt
       nichts ueber die Buero-Verbindung. Fire-and-forget - der Test selbst ist fertig. */
    if(bueroKeyImTest){
      try{
        fetch('/api/my-settings/ai-geprueft',{method:'POST',credentials:'same-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:p})})
          .then(function(){if(window.__einKiIndikator)window.__einKiIndikator(true);})
          .catch(function(){});
      }catch(_g){}
    }
    aiProgress(`${pc.models.length} Modell(e) geladen. Aktuell ausgewählt: ${modelOptionLabel(pc.model)}.`);
    showAISettings();
    const prog=document.getElementById('aiConfigProgress');if(prog){prog.classList.remove('hidden');prog.innerHTML=`<strong>Status:</strong> ${escapeHTMLText(`${pc.models.length} Modell(e) geladen. Bitte gewünschtes Modell auswählen und speichern.`)}`}
  }catch(e){
    const c2=ensureAIConfig(),pc2=c2[p]||{};pc2.model='';pc2.models=[];c2[p]=pc2;c2.status[p]='error';saveState();updateAIMenuUI();
    // "Load failed" (Safari) / "Failed to fetch" (Chrome) sind nichtssagende Netzwerkfehler des
    // Browsers - dem Nutzer stattdessen die tatsaechlich pruefbaren Ursachen nennen.
    let msg=String(e&&e.message||e);
    if(/load failed|failed to fetch|networkerror|network error/i.test(msg)){
      msg=`Netzwerkfehler ("${msg}"): Die Anfrage an den KI-Anbieter kam nicht durch. Mögliche Ursachen: keine Internetverbindung, ein Inhalts-/Werbeblocker oder eine Firewall blockiert die API-Adresse, oder der API-Schlüssel enthielt beim Einfügen einen Zeilenumbruch (wird jetzt beim Speichern automatisch bereinigt - bitte Schlüssel erneut einfügen und noch einmal testen).`;
    }
    aiProgress(msg,true);
  }
}
function configuredAIConfigForEmbedding(){const c=clone(ensureAIConfig());delete c.status;return c}
// Nutzerwunsch Runde 14: ersetzt die bisherigen ZWEI separaten "In HTML-Datei einbetten"-Buttons
// (KI-Direktverbindung, Export- und Versandkonten - je downloadConfiguredHTML()/
// downloadConfiguredServiceHTML(), beide entfernt) durch EINEN gebündelten Export ueber
// Admin-Panel -> "Zugangsdatenexport (HTML)", der ALLE lokal gespeicherten Zugangsdaten auf einmal
// einbettet - inkl. der seither hinzugekommenen Karten-Einstellungen (Google/HERE API-Key), die
// bisher ueberhaupt keinen Embed-Mechanismus hatten. Der Aufrufbutton lebt im Admin-Panel (nur dort
// sichtbar, wenn NICHT im Online-Modus - im Online-Modus werden Zugangsdaten zentral serverseitig
// vom Admin verwaltet, eine lokale HTML-Kopie mit eingebetteten Schluesseln waere dort ohne Nutzen
// und potenziell irrefuehrend, siehe adminShellHTML()). Bürostammdaten (Adresse/Bankverbindungen/
// Mitarbeitende) sind bewusst NICHT enthalten - das sind Geschaeftsdaten, keine Zugangsdaten/
// Anmeldeinformationen.
function downloadAllCredentialsHTML(){
  /* Vorführung: kein Ausliefern der Anwendung als Datei (Nutzerentscheid 30.08.2026). */
  if(window.__demoModus){try{toast('In der Vorführung werden keine Programmdateien ausgeliefert.')}catch(_e){}return;}
  // Bewusst NUR lesende Zugriffe (ensureAIConfig()/getExportGlobal() lesen ausschliesslich aus
  // state.ui, ohne DOM-Formularfelder anzufassen) - anders als saveAISettings()/
  // collectGlobalServiceSettings(), die aus den Eingabefeldern der jeweiligen (hier NICHT
  // geoeffneten) Dialoge lesen. Dieser Button haengt im Admin-Panel, also OHNE dass die
  // KI-Direktverbindung-/Export-und-Versandkonten-Dialoge offen sind - ein erster Implementierungs-
  // versuch rief faelschlich saveAISettings(true)/collectGlobalServiceSettings() auf, was die
  // fehlenden Formularfelder als leer gelesen und die bereits gespeicherten Zugangsdaten damit
  // STILLSCHWEIGEND UEBERSCHRIEBEN haette (echter, beim Testen gefundener Datenverlust-Bug).
  const aiCfg=configuredAIConfigForEmbedding();
  const g=getExportGlobal();
  const map=(window.bueroLocal&&window.bueroLocal.mapSettings)?window.bueroLocal.mapSettings:{activeProvider:'osm',googleMapsApiKey:'',hereApiKey:''};
  const cloneDoc=document.documentElement.cloneNode(true);
  const aiNode=cloneDoc.querySelector('#embeddedAIConfig');if(aiNode)aiNode.textContent=JSON.stringify(aiCfg);
  const sfNode=cloneDoc.querySelector('#embeddedSimpleFaxConfig');if(sfNode)sfNode.textContent=JSON.stringify({username:g.simpleFaxUsername,password:g.simpleFaxPassword,loginUrl:g.simpleFaxLoginUrl,inboxUrl:g.simpleFaxInboxUrl,composeUrl:g.simpleFaxComposeUrl});
  const eboNode=cloneDoc.querySelector('#embeddedEboConfig');if(eboNode)eboNode.textContent=JSON.stringify({username:g.eboUsername,password:g.eboPassword,loginUrl:g.eboLoginUrl,inboxUrl:g.eboInboxUrl});
  const mapNode=cloneDoc.querySelector('#embeddedMapConfig');if(mapNode)mapNode.textContent=JSON.stringify({activeProvider:map.activeProvider,googleMapsApiKey:map.googleMapsApiKey,hereApiKey:map.hereApiKey});
  cloneDoc.querySelectorAll('#modal,.toast').forEach(el=>el.classList.add('hidden'));
  const cm=cloneDoc.querySelector('#modal');if(cm){const mt=cm.querySelector('#modalTitle');if(mt)mt.textContent='';const mb=cm.querySelector('#modalBody');if(mb)mb.innerHTML='';}
  const content='<!doctype html>\n'+cloneDoc.outerHTML;
  downloadText(`Betreuungsbuero_Dokumentenserver_mit_Zugangsdaten_${yymmdd()}.html`,content,'text/html');
  toast('Neue HTML-Datei mit allen gespeicherten Zugangsdaten (KI, Simple-Fax, eBO.connect, Karten-Einstellungen) heruntergeladen.');
}
window.downloadAllCredentialsHTML=downloadAllCredentialsHTML;
function fileToDataURL(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(file)})}
function base64Payload(fileEntry){if(!fileEntry?.dataUrl)return null;return {name:fileEntry.name||'datei.xlsx',mime:fileEntry.mime||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',dataUrl:fileEntry.dataUrl,data:String(fileEntry.dataUrl).split(',')[1]||''}}
async function rememberImportedWorkbook(kind,file){
  /* v186: Der Inhalt geht in die Ablage, im Fallzustand bleibt die Kennung. Nur wenn die
     Ablage nicht zu erreichen ist, bleibt er wie früher eingebettet - lieber voller
     Browser-Speicher als eine verlorene Datei. */
  try{
    state.files=state.files||{};
    const alt=state.files[`${kind}Binary`]||null;
    const mime=file.type||'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const dataUrl=await fileToDataURL(file);
    let eintrag;
    try{ const ref=wbRef(kind); await wbPut(ref,dataUrl); eintrag={name:file.name,mime:mime,size:file.size,ref:ref}; wbDa[kind]=true; }
    catch(ablage){ console.warn('Arbeitsmappen-Ablage nicht erreichbar - die Datei bleibt im Browser-Speicher:',ablage);
                   eintrag={name:file.name,mime:mime,size:file.size,dataUrl:dataUrl}; }
    state.files[`${kind}Binary`]=eintrag;
    wbProbeStand='';
    if(alt&&alt.ref&&alt.ref!==eintrag.ref){try{await wbDel(alt.ref);}catch(_e){}}
    saveState();
  }catch(e){console.warn('Excel-Datei konnte nicht für KI-Direktübertragung gespeichert werden:',e)}
}
/* ===== v186: Arbeitsmappen aus dem Browser-Schlüsselspeicher auslagern =====
   Gemessen: eine eingelesene Excel-Mappe belegte 1,57 MB von Safaris 5-MB-Kontingent -
   drei Viertel eines ganzen Falls. Gebraucht wird sie nur, um sie der KI als Originaldatei
   mitzuschicken. Deshalb: Inhalt nach IndexedDB, im Fallzustand bleibt die Kennung.
   Vorbild ist der OCR-Volltext des Fallbeginns (ciOcrDb/ciOcrPut, Zeile 62051 ff.). */
const WB_DB='betreuungsbuero-workbooks', WB_STORE='files';
const wbDa={master:undefined,address:undefined};   /* zuletzt geprüfte Auffindbarkeit */
let wbProbeStand='', wbMigriereLaeuft=false;
function wbDb(){return new Promise((resolve,reject)=>{
  if(!window.indexedDB)return reject(new Error('IndexedDB ist nicht verfügbar.'));
  const req=window.indexedDB.open(WB_DB,1);
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(WB_STORE))db.createObjectStore(WB_STORE,{keyPath:'ref'});};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error||new Error('Arbeitsmappen-Ablage konnte nicht geöffnet werden.'));
});}
function wbTx(modus,arbeit){return wbDb().then(db=>new Promise((resolve,reject)=>{
  const tx=db.transaction(WB_STORE,modus),r=arbeit(tx.objectStore(WB_STORE));let out=null;
  if(r)r.onsuccess=()=>{out=r.result;};
  tx.oncomplete=()=>resolve(out);
  tx.onerror=()=>reject(tx.error||new Error('Arbeitsmappen-Ablage: Schreibvorgang fehlgeschlagen.'));
  tx.onabort=()=>reject(tx.error||new Error('Arbeitsmappen-Ablage: Vorgang abgebrochen.'));
}));}
function wbRef(kind){return 'wb-'+kind+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);}
function wbPut(ref,dataUrl){return wbTx('readwrite',st=>st.put({ref:ref,dataUrl:dataUrl,at:new Date().toISOString()}));}
function wbGet(ref){return wbTx('readonly',st=>st.get(ref));}
function wbDel(ref){return wbTx('readwrite',st=>st.delete(ref));}
function wbEintrag(kind){try{return (state&&state.files&&state.files[kind+'Binary'])||null;}catch(_e){return null;}}
/* Synchron - der Dialogtext darf nicht auf die Ablage warten. Bekannt-fehlend gewinnt,
   sonst optimistisch: genau so verhielt sich der alte Code mit eingebettetem dataUrl. */
function wbVorhanden(kind){const e=wbEintrag(kind);if(!e)return false;
  if(e.dataUrl)return true; if(!e.ref)return false; return wbDa[kind]!==false;}
async function wbPayload(kind){const e=wbEintrag(kind);if(!e)return null;
  if(e.dataUrl)return base64Payload(e);
  if(!e.ref)return null;
  try{const row=await wbGet(e.ref);wbDa[kind]=!!(row&&row.dataUrl);
      return (row&&row.dataUrl)?base64Payload({name:e.name,mime:e.mime,dataUrl:row.dataUrl}):null;}
  catch(_x){wbDa[kind]=false;return null;}}
/* Nachsehen, ob der Inhalt zu einer Kennung überhaupt noch da ist - nach einer Wiederherstellung
   auf einem anderen Rechner ist er es nicht. Läuft nur, wenn sich die Kennungen geändert haben. */
async function wbProbe(){
  const schl=['master','address'].map(k=>{const e=wbEintrag(k);return (e&&e.ref)||'';}).join('|');
  if(schl===wbProbeStand)return; wbProbeStand=schl;
  for(const k of ['master','address']){const e=wbEintrag(k);
    if(!e||!e.ref||e.dataUrl){wbDa[k]=undefined;continue;}
    try{const row=await wbGet(e.ref);wbDa[k]=!!(row&&row.dataUrl);}catch(_x){wbDa[k]=false;}}}
/* Selbstheilung für den Bestand: findet eingebettete Mappen und lagert sie aus. */
async function wbMigriere(){
  if(wbMigriereLaeuft)return; 
  const e1=wbEintrag('master'),e2=wbEintrag('address');
  if(!(e1&&e1.dataUrl)&&!(e2&&e2.dataUrl)){try{await wbProbe();}catch(_p){}return;}
  wbMigriereLaeuft=true;
  try{let geaendert=false;
    for(const k of ['master','address']){const e=wbEintrag(k);
      if(!e||!e.dataUrl)continue;
      const ref=wbRef(k); await wbPut(ref,e.dataUrl);
      e.ref=ref; delete e.dataUrl; wbDa[k]=true; geaendert=true;}
    if(geaendert){wbProbeStand='';saveState();}
  }catch(err){console.warn('Arbeitsmappe konnte nicht ausgelagert werden - sie bleibt vorerst im Browser-Speicher:',err);}
  finally{wbMigriereLaeuft=false;}}
window.__wbVorhanden=wbVorhanden; window.__wbPayload=wbPayload; window.__wbMigriere=wbMigriere;
/* Kein Umhüllen von saveState: das wird an elf Stellen neu zugewiesen, teils ersetzend.
   Ein ruhiger Takt erwischt jeden Weg - lokales Laden, Online-Laden, JSON-Wiederherstellung,
   Fallwechsel - und kostet nichts, wenn nichts auszulagern ist (zwei Feldabfragen). */
try{setTimeout(function(){wbMigriere();},1500);setInterval(function(){wbMigriere();},15000);}catch(_e){}
const _importMaster_v29=importMaster;importMaster=async function(file,prebook){const result=await _importMaster_v29(file,prebook);await rememberImportedWorkbook('master',file);return result};
const _importAddress_v29=importAddress;importAddress=async function(file,prebook){const result=await _importAddress_v29(file,prebook);await rememberImportedWorkbook('address',file);return result};
// directAIOutputSchema/directPrompt: die v0.42-Fassungen wurden durch die v0.43-Fassungen weiter
// unten ersetzt (schlankerer compactAIContext() statt extractedWorkbookContext() als Kontextquelle
// fuer directPrompt), die ihrerseits fuer die Rechnungslegung um zusaetzliche Regeln erweitert
// werden (siehe die directPrompt-Ergaenzung im Rechnungslegungs-Abschnitt weiter unten). Bleibt
// benoetigt: extractedWorkbookContext() wird noch von compactAIContext() verwendet.
function extractedWorkbookContext(){return {stammdaten:promptCaseContext(),adressverzeichnis:{gericht:state.caseData.care?.courtName||'',strasse:state.caseData.care?.courtStreet||'',postfach:state.caseData.care?.courtPostbox||'',plz:state.caseData.care?.courtPostal||'',ort:state.caseData.care?.courtCity||'',quelle:state.caseData.care?.courtAddressSource||''},dateien:{stammdaten:state.files.master||'',adressverzeichnis:state.files.address||''}}}
function stripCodeFence(s){return String(s||'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim()}
function parseJSONAnswer(text){const clean=stripCodeFence(text);try{return JSON.parse(clean)}catch(e){const a=clean.indexOf('{'),b=clean.lastIndexOf('}');if(a>=0&&b>a)return JSON.parse(clean.slice(a,b+1));throw new Error('Die KI-Antwort enthält kein lesbares JSON.')}}
function openAIOutputText(data){if(typeof data.output_text==='string')return data.output_text;return (data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text||'').join('')}
async function callOpenAI(prompt,schema,cfg,files){
  const content=[{type:'input_text',text:prompt}];if(cfg.sendOriginalExcel)for(const f of files)if(f){if(window.__aiIsImage&&window.__aiIsImage(f)&&f.dataUrl)content.unshift({type:'input_image',image_url:f.dataUrl});else content.unshift({type:'input_file',filename:f.name,file_data:f.dataUrl});}
  const _oaBody={model:cfg.openai.model,input:[{role:'user',content}],text:{format:{type:'json_schema',name:'betreuungsformular',strict:true,schema}}};
  if(cfg._webSearch)_oaBody.tools=[{type:'web_search'}]; /* Internet-Recherche (Responses-API Hosted-Tool) */
  const r=await window.__aiFetch(cfg.openai.endpoint||'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${cfg.openai.apiKey}`},body:JSON.stringify(_oaBody)});
  if(!r.ok)throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0,600)}`);return parseJSONAnswer(openAIOutputText(await r.json()));
}
async function callAnthropic(prompt,schema,cfg){
  const body={model:cfg.anthropic.model,max_tokens:8000,messages:[{role:'user',content:prompt}],tools:[{name:'submit_form_fields',description:'Gibt ausschließlich die ausgefüllten Formularfelder als strukturiertes JSON zurück.',input_schema:schema}],tool_choice:{type:'tool',name:'submit_form_fields'}};
  if(cfg._webSearch){body.tools.unshift({type:'web_search_20250305',name:'web_search',max_uses:5});body.tool_choice={type:'auto'};} /* Internet-Recherche; erzwungenes Tool aufheben, damit die Suche laufen kann */
  const r=await window.__aiFetch(cfg.anthropic.endpoint||'https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':cfg.anthropic.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify(body)});
  if(!r.ok)throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0,600)}`);const d=await r.json(),tool=(d.content||[]).find(x=>x.type==='tool_use'&&x.name==='submit_form_fields');if(tool?.input)return tool.input;const text=(d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join('');if(cfg._webSearch)return {reply:String(text).trim()};return parseJSONAnswer(text);
}
async function geminiRequest(prompt,schema,cfg,files,withFiles){
  const parts=[{text:prompt}];if(withFiles&&cfg.sendOriginalExcel)for(const f of files)if(f)parts.unshift({inlineData:{mimeType:f.mime,data:f.data}});
  const url=`${(cfg.gemini.endpoint||'https://generativelanguage.googleapis.com/v1beta/models').replace(/\/$/,'')}/${encodeURIComponent(cfg.gemini.model)}:generateContent?key=${encodeURIComponent(cfg.gemini.apiKey)}`;
  const _geBody=cfg._webSearch
    ?{contents:[{role:'user',parts}],tools:[{google_search:{}}]} /* Grounding mit Google Suche; responseJsonSchema entfällt (nicht mit Grounding kombinierbar) */
    :{contents:[{role:'user',parts}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema}};
  const r=await window.__aiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(_geBody)});
  if(!r.ok)throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0,600)}`);const d=await r.json(),text=(d.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('');if(cfg._webSearch)return {reply:String(text).trim()};return parseJSONAnswer(text);
}
async function callGemini(prompt,schema,cfg,files){try{return await geminiRequest(prompt,schema,cfg,files,true)}catch(e){if(cfg.sendOriginalExcel&&files.some(Boolean)){console.warn('Gemini-Dateiübertragung fehlgeschlagen; Wiederholung ohne Originaldateien.',e);return await geminiRequest(prompt+'\n\nHinweis: Die Original-XLSX-Dateien konnten vom Anbieter nicht verarbeitet werden. Verwende die oben enthaltenen lokal extrahierten Inhalte.',schema,cfg,files,false)}throw e}}
async function callOllama(prompt,schema,cfg){
  const url=`${(cfg.ollama.endpoint||'http://localhost:11434').replace(/\/$/,'')}/api/chat`,headers={'Content-Type':'application/json'};if(cfg.ollama.apiKey)headers.Authorization=`Bearer ${cfg.ollama.apiKey}`;
  const r=await window.__aiFetch(url,{method:'POST',headers,body:JSON.stringify({model:cfg.ollama.model,messages:[{role:'user',content:prompt}],stream:false,format:schema,options:{temperature:0.1}})});if(!r.ok)throw new Error(`Ollama ${r.status}: ${(await r.text()).slice(0,600)}`);const d=await r.json();return parseJSONAnswer(d.message?.content||d.response||'')
}
// OpenAI-kompatible chat/completions-APIs (IONOS, Poe, Langdock, DeutschlandGPT).
// Strukturierte Ausgabe: zuerst response_format json_schema versuchen; lehnt das Backend
// response_format ab (400), Wiederholung mit Schema im Prompt + json_object; scheitert
// auch das, letzter Versuch ganz ohne response_format (parseJSONAnswer extrahiert robust).
async function callOpenAICompatible(prompt,schema,cfg,provider){
  provider=provider||'ionos';
  const fallback=provider==='ionos'?'https://openai.inference.de-txl.ionos.com/v1':(aiProviderDefaults(provider)?.endpoint||'');
  const pc=cfg[provider]||{},o=cfg._requestOptions||{};
  const base=String(pc.endpoint||fallback||'').trim().replace(/\/$/,'');
  if(!base)throw new Error(`${providerLabel(provider)}: Bitte zuerst den API-Endpunkt eintragen.`);
  const url=`${base}/chat/completions`;
  const headers={'Content-Type':'application/json',Authorization:`Bearer ${pc.apiKey}`};
  async function send(mode){
    let content=prompt,responseFormat;
    if(mode==='schema')responseFormat={type:'json_schema',json_schema:{name:'betreuungsformular',strict:true,schema}};
    else{
      content=`${prompt}\n\nAntworte AUSSCHLIESSLICH mit einem einzelnen JSON-Objekt (kein Markdown, kein Text davor/danach), das exakt diesem JSON-Schema entspricht:\n${JSON.stringify(schema)}`;
      if(mode==='json')responseFormat={type:'json_object'};
    }
    const body={model:pc.model,messages:[{role:'user',content}],temperature:0.1};
    if(o.maxOutput)body.max_tokens=o.maxOutput;
    if(responseFormat)body.response_format=responseFormat;
    const r=await window.__aiFetch(url,{method:'POST',headers,body:JSON.stringify(body)});
    if(!r.ok){const err=new Error(`${providerLabel(provider)} ${r.status}: ${(await r.text()).slice(0,600)}`);err.status=r.status;throw err}
    const d=await r.json();
    try{if(window.__aiRecordUsage)window.__aiRecordUsage(provider,d.usage,pc.model);}catch(_e){}
    return parseJSONAnswer(d.choices?.[0]?.message?.content||'');
  }
  try{return await send('schema')}
  catch(e){
    if(e.status!==400)throw e;
    try{return await send('json')}
    catch(e2){if(e2.status!==400)throw e2;return await send('plain')}
  }
}
let aiInterviewSession=null;
function aiFieldMap(){const m=new Map();allSchemaFields(currentReport).forEach(f=>m.set(f.id,f));return m}
function aiSetStage(stage,progress,label){
  const bar=document.getElementById('aiWorkProgress');if(bar)bar.style.width=Math.max(0,Math.min(100,progress))+'%';
  document.querySelectorAll('.ai-stage-chip').forEach((el,i)=>{const n=Number(el.dataset.stage);el.classList.toggle('active',n===stage);el.classList.toggle('done',n<stage)});
  const counter=document.getElementById('aiWorkCounter');if(counter&&label)counter.textContent=label;
  try{window.__workToast&&window.__workToast.update('ki-workflow',{title:'KI arbeitet',message:label||'KI-Vorgang läuft …',progress:(Number(progress)||0)/100});}catch(_e){}
}
function aiToggleInput(enabled,placeholder='Antwort eingeben …'){const c=document.getElementById('aiChatControls'),t=document.getElementById('aiChatInput'),b=document.getElementById('aiChatSend'),k=document.getElementById('aiChatSkip');if(c)c.setAttribute('aria-disabled',enabled?'false':'true');if(t){t.disabled=!enabled;t.placeholder=placeholder;if(enabled)setTimeout(()=>t.focus(),50)}if(b)b.disabled=!enabled;if(k)k.disabled=!enabled}
function prepareDirectAI(){
  const c=ensureAIConfig(),p=c.provider;if(!aiProviderKeyConfigured(p)){showAISettings();toast('Bitte zunächst den Zugang konfigurieren.');return}const qs=openQuestions();if(!qs.length){toast('Für dieses Formular sind derzeit keine offenen KI-Felder vorhanden.');return}
  const master=window.__wbVorhanden('master'),address=window.__wbVorhanden('address'),sendFiles=c.sendOriginalExcel&&['openai','gemini'].includes(p);
  document.getElementById('modalTitle').textContent='Formular direkt mit KI vervollständigen';
  document.getElementById('modalBody').innerHTML=`<p>Der generierte Prompt wird an <strong>${escapeHTMLText(providerLabel(p))}</strong> gesendet. Anschließend führt dich der KI-Arbeitsdialog durch noch offene Angaben.</p><ul class="ai-transfer-list"><li>${qs.length} offene Formularangabe(n)</li><li>Aktuelle Falldaten und vorhandene Formulareingaben</li><li>Falldokumentation im Berichtszeitraum</li><li>Interne KI-Stichpunkte und bevorzugter Vorbericht</li><li>${sendFiles?(master||address?'Originale Excel-Dateien werden mitgesendet.':'Originaldateien sind nicht mehr im Browser verfügbar; es werden die extrahierten Inhalte gesendet.'):'Die lokal extrahierten Inhalte der Excel-Dateien werden gesendet.'}</li></ul><div class="ai-security-warning">Dabei können besonders schützenswerte Betreuungs-, Gesundheits-, Vermögens- oder Sozialdaten an den ausgewählten Anbieter übertragen werden.</div><div class="button-row"><button class="btn" onclick="runDirectAI()">KI-Arbeitsdialog starten</button><button class="btn secondary" onclick="closeModal()">Abbrechen</button></div>`;
  document.getElementById('modal').classList.remove('hidden');
}
async function providerCall(prompt,schema,c,files=[]){const p=c.provider;if(p==='openai')return await callOpenAI(prompt,schema,c,files);if(p==='anthropic')return await callAnthropic(prompt,schema,c);if(p==='gemini')return await callGemini(prompt,schema,c,files);if(aiOpenAICompatibleProvider(p))return await callOpenAICompatible(prompt,schema,c,p);return await callOllama(prompt,schema,c)}
function parseInitialAIResult(obj){
  const payload=obj?.fields||obj,fmap=aiFieldMap(),resolved=[],pending=[],unknown=[];
  if(!payload||typeof payload!=='object')throw new Error('Die Antwort enthält kein fields-Objekt.');
  for(const [id,raw] of Object.entries(payload)){const f=fmap.get(id);if(!f){unknown.push(id);continue}const item=raw&&typeof raw==='object'?raw:{value:String(raw||''),needs_input:!String(raw||'').trim(),question:''},checked=normalizeAIFieldValue(f,item.value);if(checked.ok&&!item.needs_input)resolved.push({id,field:f,value:checked.value,item});else{let fallback=`Welche Angabe soll im Feld „${f.label||id}“ eingetragen werden?`;if(f.type==='select')fallback=`Welche Auswahl trifft zu: ${(f.options||[]).filter(Boolean).join(', ')}?`;else if(f.type==='checks')fallback=`Welche der folgenden Optionen trifft bzw. treffen zu: ${(f.options||[]).filter(Boolean).join(', ')}?`;else if(f.type==='date')fallback=`Welches Datum soll bei „${f.label||id}“ eingetragen werden?`;else if(f.type==='number')fallback=`Welche Zahl soll bei „${f.label||id}“ eingetragen werden?`;pending.push({id,field:f,question:String(item.question||fallback),item})}}
  return {resolved,pending,unknown}
}
function applyResolvedItems(items){let count=0;for(const x of items){if(x.value){setReportValue(currentReport,x.id,x.value,'ai',false,false);count++}}saveState();renderReport();return count}
// runDirectAI: die urspruengliche v0.43-Fassung wurde durch die v0.44-Fassung weiter unten
// (Unterstuetzung fuer eine reichhaltigere Interview-Session) und diese wiederum durch die
// v45-Fassung (Zusatzunterlagen waehrend des Workflows) ersetzt - hier bewusst nicht mehr
// dupliziert, siehe die aktive Zuweisung "runDirectAI=async function(){...}" weiter unten.
function askNextAIQuestion(){const s=aiInterviewSession;if(!s)return;if(s.index>=s.pending.length){aiCompleteSession();return}const x=s.pending[s.index],n=s.index+1,total=s.pending.length;aiSetStage(4,72+Math.round((s.index/Math.max(1,total))*22),`Rückfrage ${n} von ${total}`);aiAddActivity(`Rückfrage zu „${x.field.label||x.id}“ (${x.field.type}) wird gestellt.`);aiAddMessage('assistant',x.question);const ph=x.field.type==='select'?'Passende Auswahl oder kurze Antwort eingeben …':x.field.type==='checks'?'Eine oder mehrere passende Optionen eingeben …':x.field.type==='date'?'Datum oder umgangssprachliche Zeitangabe eingeben …':x.field.type==='number'?'Zahl oder kurze Erläuterung eingeben …':'Antwort gern in eigenen Worten eingeben …';aiToggleInput(true,ph)}
function interviewSchema(field){const value=field?.type==='checks'?{type:'array',items:{type:'string',enum:(field.options||[]).filter(Boolean)},description:aiFieldInstruction(field)}:{type:'string',description:aiFieldInstruction(field)};if(field?.type==='select')value.enum=['',...(field.options||[]).filter(Boolean)];return {type:'object',properties:{value,needs_clarification:{type:'boolean'},follow_up_question:{type:'string'}},required:['value','needs_clarification','follow_up_question'],additionalProperties:false}}
// submitAIInterviewAnswer/acceptAIProposal: die v0.43-Fassungen wurden durch die v0.44-Fassungen
// weiter unten ersetzt (reichhaltigere Antwortprotokollierung: source/raw/Zeitstempel), siehe
// dort. reviseAIProposal wird von keiner spaeteren Version ueberschrieben und bleibt aktiv.
function reviseAIProposal(){const s=aiInterviewSession,p=s?.currentProposal;if(!p)return;const input=document.getElementById('aiChatInput');aiAddMessage('assistant','Wie soll ich den Vorschlag ändern? Beschreibe kurz, was anders formuliert oder ergänzt werden soll.');p.x.question=`Überarbeite den bisherigen Vorschlag „${p.value}“. Was soll geändert oder ergänzt werden?`;if(input)input.value='';aiToggleInput(true,'Änderungswunsch eingeben …')}
// skipAIQuestion/aiCompleteSession: die v0.43-Fassungen wurden durch die v0.44-Fassungen weiter
// unten ersetzt; aiCompleteSession erhaelt zusaetzlich einen v45-Wrapper (aiCompleteSessionBeforeV45)
// fuer die dortige Zusatzunterlagen-Logik. finishAIInterview bleibt unveraendert aktiv.
function finishAIInterview(){
  // Dokumenten-Chat archivieren (Nutzerwunsch 2026-07-17): das Interview-Gespräch dieses Dokuments
  // landet als Dokument-Eintrag in der Verlaufs-Liste der KI-Fallbesprechung (Dokument+Fall).
  try{
    const s=aiInterviewSession;
    if(s&&Array.isArray(s.chatLog)&&s.chatLog.length&&typeof window.__caseChatArchiveInterview==='function'){
      const def=REPORTS.find(r=>r.id===currentReport);
      window.__caseChatArchiveInterview(currentReport,def?def.title:currentReport,s.chatLog);
    }
  }catch(_e){}
  closeModal();renderReport()
}


/* ===== Version 0.43: Leistungsmodi, kompakter JSON-Kontext und schnellere KI-Aufrufe ===== */
// Runde 13: Groessenangaben in Open-Source-Modellnamen (IONOS/Ollama, z. B. "Llama-3.3-70B")
// mitberuecksichtigen - sonst landete bei diesen Anbietern das kleinste Modell im Qualitaets-Slot.
// Runde 16: kuratierte Modellempfehlungen je Anbieter, jeweils "bestes/aktuellstes zuerst" -
// beruecksichtigt die neuesten Modell-Veroeffentlichungen (Stand Anfang 2026). Der Abgleich erfolgt
// als Teilstring gegen die tatsaechlich vom Anbieter gelieferte Modell-Liste (case-insensitiv), damit
// leichte Namensabweichungen/Versions-Suffixe kein Problem sind und nicht existierende Namen einfach
// uebersprungen werden. Greift KEIN Eintrag, faellt die Auswahl auf die allgemeine Muster-Heuristik
// (aiLikely*Model) zurueck. "quality" = staerkstes Modell fuer Analyse/Briefentwurf, "fast" = guenstig/
// schnell fuer Extraktion/Chat.
const AI_MODEL_PREFERENCES={
  openai:{quality:['gpt-5.2','gpt-5.1','gpt-5-pro','gpt-5','o3-pro','o3','gpt-4.1','gpt-4o'],
          fast:['gpt-5.1-mini','gpt-5-mini','gpt-5-nano','o4-mini','gpt-4.1-mini','gpt-4o-mini','gpt-4.1-nano']},
  anthropic:{quality:['opus-4-6','opus-4-5','claude-opus-4','claude-opus','sonnet-4-5','claude-sonnet-4','claude-sonnet'],
             fast:['haiku-4-5','claude-haiku-4','claude-haiku','haiku']},
  gemini:{quality:['gemini-3-pro','gemini-2.5-pro','gemini-3','gemini-2.0-pro','gemini-exp','-pro'],
          fast:['gemini-3-flash','gemini-2.5-flash-lite','gemini-2.5-flash','gemini-2.0-flash','flash-lite','flash']},
  ionos:{quality:['llama-3.3-70b','meta-llama-3.1-405b','mistral-large','qwen2.5-72b','deepseek-r1','llama-3.1-70b','-70b','405b','large'],
         fast:['llama-3.1-8b','mistral-small','qwen2.5-7b','ministral','-8b','-7b']},
  ollama:{quality:['llama3.3','llama-3.3','qwen3','deepseek-r1','qwen2.5:72b','mixtral','gemma3:27b','command-r-plus','70b'],
          fast:['llama3.2','qwen2.5:7b','qwen2.5:3b','gemma3:4b','phi4-mini','phi4','mistral','llama3.1:8b','8b','7b','3b']}
};
function aiPreferredModelV161(provider,kind,models){
  const prefs=(AI_MODEL_PREFERENCES[provider]||{})[kind];if(!prefs||!models.length)return '';
  const low=models.map(m=>String(m).toLowerCase());
  for(const p of prefs){const i=low.findIndex(m=>m.includes(p.toLowerCase()));if(i>=0)return models[i];}
  return '';
}
function aiLikelyFastModel(models,provider){return aiPreferredModelV161(provider,'fast',models)||models.find(x=>/(mini|flash|haiku|lite|small|nano|ministral|[-:.][134678]b\b|[-:.]1\.5b\b|0\.5b)/i.test(x))||models[0]||''}
function aiLikelyQualityModel(models,provider){return aiPreferredModelV161(provider,'quality',models)||models.find(x=>/(opus|sonnet|[-\/]pro\b|pro-|gpt-5(?!.*(?:mini|nano))|gpt-4\.1(?!.*mini)|\bo3\b|\bo4\b(?!.*mini)|deepseek-r1|magistral|command-r-plus|large|70b|72b|120b|235b|405b|gpt-oss|maverick)/i.test(x))||models[0]||''}
function initializeAIModeModels(provider,pc){
  const models=availableModelOptions(provider,pc);pc.profileModels=pc.profileModels||{};
  const fast=aiLikelyFastModel(models,provider),quality=aiLikelyQualityModel(models,provider),base=models.includes(pc.model)?pc.model:(quality||fast);
  if(!models.includes(pc.profileModels.quick))pc.profileModels.quick=fast;
  if(!models.includes(pc.profileModels.balancedAnalysis))pc.profileModels.balancedAnalysis=base;
  if(!models.includes(pc.profileModels.balancedInterview))pc.profileModels.balancedInterview=fast;
  // Neue Phasen (Runde 13): Briefentwurf (Textqualitaet -> starkes Modell) und
  // Dokumentenerkennung (strukturierte Extraktion -> schnelles Modell reicht meist).
  if(!models.includes(pc.profileModels.balancedDraft))pc.profileModels.balancedDraft=base;
  if(!models.includes(pc.profileModels.balancedExtract))pc.profileModels.balancedExtract=fast;
  if(!models.includes(pc.profileModels.quality))pc.profileModels.quality=quality;
}
function resolveAIModelForPhase(c,phase='analysis'){
  c=c||ensureAIConfig();const p=c.provider||'openai',pc=c[p]||{},mode=c.performanceMode||'balanced';initializeAIModeModels(p,pc);
  if(mode==='quick')return pc.profileModels.quick||pc.model||'';
  if(mode==='quality')return pc.profileModels.quality||pc.model||'';
  if(phase==='interview'||phase==='chat')return pc.profileModels.balancedInterview||pc.model||'';
  if(phase==='draft')return pc.profileModels.balancedDraft||pc.profileModels.balancedAnalysis||pc.model||'';
  if(phase==='extract')return pc.profileModels.balancedExtract||pc.profileModels.balancedAnalysis||pc.model||'';
  return pc.profileModels.balancedAnalysis||pc.model||'';
}
function aiModeModelOptions(pc,selected){const models=modellAuswahlAnzeigeV262(availableModelOptions('',pc),selected,'');if(!models.length)return '<option value="">Zuerst Verbindung testen</option>';return models.map(m=>`<option value="${escAttr(m)}" ${m===selected?'selected':''}>${escapeHTMLText(modelOptionLabel(m))}</option>`).join('')}
function renderAIModeModelSelectors(provider,pc,mode){
  initializeAIModeModels(provider,pc);const disabled=availableModelOptions(provider,pc).length?'':'disabled';
  const act=t=>mode===t?' ai-profile-card-active':'';
  const badge=t=>mode===t?'<span class="ai-profile-badge">Aktiv</span>':'';
  const field=(lbl,id,sel)=>`<div class="ai-profile-field"><label>${lbl}</label><select id="${id}" ${disabled}>${aiModeModelOptions(pc,sel)}</select></div>`;
  return `<div class="ai-profile-grid">
    <div class="ai-profile-card ai-tier-quick${act('quick')}"><div class="ai-profile-head"><span class="ai-profile-dot"></span><strong>Schnell</strong>${badge('quick')}</div><small>Kurze Ausgabe, niedriger Verarbeitungsaufwand</small>${field('Modell','aiCfgMode_quick',pc.profileModels?.quick)}</div>
    <div class="ai-profile-card ai-tier-balanced${act('balanced')}"><div class="ai-profile-head"><span class="ai-profile-dot"></span><strong>Ausgewogen</strong>${badge('balanced')}</div><small>Modell je Aufgabenart wählbar</small>${field('Analyse &amp; Dokumentausfüllung','aiCfgMode_balancedAnalysis',pc.profileModels?.balancedAnalysis)}${field('Chat &amp; Interview','aiCfgMode_balancedInterview',pc.profileModels?.balancedInterview)}${field('Briefentwurf','aiCfgMode_balancedDraft',pc.profileModels?.balancedDraft)}${field('Dokumentenerkennung (Posteingang/Belege)','aiCfgMode_balancedExtract',pc.profileModels?.balancedExtract)}</div>
    <div class="ai-profile-card ai-tier-quality${act('quality')}"><div class="ai-profile-head"><span class="ai-profile-dot"></span><strong>Maximale Qualität</strong>${badge('quality')}</div><small>Dasselbe Qualitätsmodell für Analyse und Interview</small>${field('Modell','aiCfgMode_quality',pc.profileModels?.quality)}</div>
  </div>`;
}
function saveAIPerformanceMode(mode){const c=ensureAIConfig();c.performanceMode=['quick','balanced','quality'].includes(mode)?mode:'balanced';const pc=c[c.provider]||{};pc.model=resolveAIModelForPhase(c,'analysis');saveState();showAISettings()}
function aiRequestOptions(cfg,phase='analysis'){
  const mode=cfg.performanceMode||'balanced';
  if(mode==='quick')return {maxOutput:phase==='interview'?240:1800,reasoning:'low'};
  if(mode==='quality')return {maxOutput:phase==='interview'?600:5000,reasoning:'medium'};
  return {maxOutput:phase==='interview'?350:3000,reasoning:'low'};
}
function compactAIContext(){
  const qs=openQuestions(),ids=new Set(qs.map(f=>f.id)),report=state.reports[currentReport]||{fields:{},meta:{}},def=REPORTS.find(r=>r.id===currentReport),year=(report.meta?.periodTo||'').match(/\d{4}/)?.[0];
  const notes={};for(const f of qs){const n=report.fields?.[f.id]?.promptNotes;if(fieldSupportsPromptNotes(f)&&String(n||'').trim())notes[f.id]=n}
  const existing={};for(const [id,e] of Object.entries(report.fields||{})){if(!isEmpty(e?.value)&&ids.has(id))existing[id]=e.value}
  const history=(state.caseData.history||[]).filter(x=>!year||String(x.year)===year).slice(-60);
  const prior=latestArchiveFor(currentReport),priorFields={};if(prior?.data?.fields)for(const id of ids){const v=prior.data.fields[id]?.value;if(!isEmpty(v))priorFields[id]=v}
  return {document:{id:currentReport,title:def?.title||currentReport,period:report.meta||{}},case:promptCaseContext(),court:extractedWorkbookContext().adressverzeichnis,existing,notes,history,prior:priorFields,openFields:qs.map(f=>({id:f.id,label:f.label,type:f.type,options:(f.options||[]).filter(Boolean)}))};
}
function directAIOutputSchema(){
  const props={};for(const f of openQuestions()){let value=f.type==='checks'?{type:'array',items:{type:'string',enum:(f.options||[]).filter(Boolean)}}:{type:'string'};if(f.type==='select')value.enum=['',...(f.options||[]).filter(Boolean)];props[f.id]={type:'object',properties:{value,needs_input:{type:'boolean'},question:{type:'string'}},required:['value','needs_input','question'],additionalProperties:false}}
  return {type:'object',properties:{fields:{type:'object',properties:props,required:Object.keys(props),additionalProperties:false}},required:['fields'],additionalProperties:false};
}
function directPrompt(){return window.__aiTpl('doc.fill')+`${JSON.stringify(compactAIContext())}`};

const _providerCall_v43=providerCall;
providerCall=async function(prompt,schema,c,files=[],phase='analysis'){
  const cfg=clone(c),p=cfg.provider,pc=cfg[p]||{};pc.model=resolveAIModelForPhase(cfg,phase);cfg[p]=pc;
  const opts=aiRequestOptions(cfg,phase);cfg._requestOptions=opts;return await _providerCall_v43(prompt,schema,cfg,files);
};
const _callOpenAI_v43=callOpenAI;
callOpenAI=async function(prompt,schema,cfg,files){
  const content=[{type:'input_text',text:prompt}];if(cfg.sendOriginalExcel)for(const f of files)if(f){if(window.__aiIsImage&&window.__aiIsImage(f)&&f.dataUrl)content.unshift({type:'input_image',image_url:f.dataUrl});else content.unshift({type:'input_file',filename:f.name,file_data:f.dataUrl});}
  const o=cfg._requestOptions||{},body={model:cfg.openai.model,input:[{role:'user',content}],max_output_tokens:o.maxOutput,text:{format:{type:'json_schema',name:'betreuungsformular',strict:true,schema}}};
  if(/^(gpt-5|o[1-9])/i.test(cfg.openai.model||''))body.reasoning={effort:o.reasoning||'low'};
  const r=await window.__aiFetch(cfg.openai.endpoint||'https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${cfg.openai.apiKey}`},body:JSON.stringify(body)});
  if(!r.ok)throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0,600)}`);return parseJSONAnswer(openAIOutputText(await r.json()));
};
callAnthropic=async function(prompt,schema,cfg){const o=cfg._requestOptions||{};const body={model:cfg.anthropic.model,max_tokens:o.maxOutput||3000,messages:[{role:'user',content:prompt}],tools:[{name:'submit_form_fields',description:'Gibt ausschließlich die ausgefüllten Formularfelder als strukturiertes JSON zurück.',input_schema:schema}],tool_choice:{type:'tool',name:'submit_form_fields'}};const r=await window.__aiFetch(cfg.anthropic.endpoint||'https://api.anthropic.com/v1/messages',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':cfg.anthropic.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},body:JSON.stringify(body)});if(!r.ok)throw new Error(`Anthropic ${r.status}: ${(await r.text()).slice(0,600)}`);const d=await r.json(),tool=(d.content||[]).find(x=>x.type==='tool_use'&&x.name==='submit_form_fields');if(tool?.input)return tool.input;return parseJSONAnswer((d.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(''))};
geminiRequest=async function(prompt,schema,cfg,files,withFiles){const parts=[{text:prompt}];if(withFiles&&cfg.sendOriginalExcel)for(const f of files)if(f)parts.unshift({inlineData:{mimeType:f.mime,data:f.data}});const url=`${(cfg.gemini.endpoint||'https://generativelanguage.googleapis.com/v1beta/models').replace(/\/$/,'')}/${encodeURIComponent(cfg.gemini.model)}:generateContent?key=${encodeURIComponent(cfg.gemini.apiKey)}`;const o=cfg._requestOptions||{};const r=await window.__aiFetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cfg._webSearch?{contents:[{role:'user',parts}],tools:[{google_search:{}}],generationConfig:{maxOutputTokens:o.maxOutput||3000}}:{contents:[{role:'user',parts}],generationConfig:{maxOutputTokens:o.maxOutput||3000,responseMimeType:'application/json',responseJsonSchema:schema}})});if(!r.ok)throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0,600)}`);const d=await r.json(),text=(d.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('');if(cfg._webSearch){try{window.__aiRecordUsage&&window.__aiRecordUsage('gemini',(d.usageMetadata&&d.usageMetadata.totalTokenCount)||0);}catch(_e){}var _gt=String(text).trim();try{var _gc=window.__aiFormatCitations(window.__aiGeminiCitations(d));if(_gc)_gt+=_gc;}catch(_e){}return {reply:_gt};}return parseJSONAnswer(text)};

const _ensureAIConfig_v43=ensureAIConfig;
ensureAIConfig=function(){const c=_ensureAIConfig_v43();if(!c.excelDefaultMigratedV43){c.sendOriginalExcel=false;c.excelDefaultMigratedV43=true}if(typeof c.autoApplyInterviewSuggestions!=='boolean')c.autoApplyInterviewSuggestions=false;if(!['quick','balanced','quality'].includes(c.performanceMode))c.performanceMode='balanced';for(const p of (window.AI_PROVIDERS||AI_PROVIDERS)){const pc=c[p]||{};if(pc.models?.length)initializeAIModeModels(p,pc)}return c};

/* Konfiguration nach State-Initialisierung und beim Rendern synchronisieren. */
ensureAIConfig();updateAIMenuUI();
const _saveState_v29=saveState;saveState=function(){_saveState_v29();updateAIMenuUI()};


/* ===== Version 0.44: optionales KI-Abschlusspaket aus JSON und Bearbeitungsprotokoll ===== */
const _ensureAIConfig_v44=ensureAIConfig;
ensureAIConfig=function(){
  const c=_ensureAIConfig_v44();
  if(!c.workflowDownloadsMigratedV44){c.autoDownloadJson=false;c.workflowDownloadsMigratedV44=true;saveStateBaseOnly?.()}
  c.autoDownloadJson=false;
  return c;
};

function saveStateBaseOnly(){
  const payload=JSON.stringify(stateForBrowserStorage());
  try{localStorage.setItem(STORAGE_KEY,payload)}
  catch(e){
    if(window.__appMode==='online'){
      try{localStorage.removeItem(STORAGE_KEY);localStorage.setItem(STORAGE_KEY,payload);return}catch(retryError){e=retryError}
    }
    console.warn('Status konnte nicht direkt gespeichert werden.',e);
  }
}
function aiProviderFileLabel(id){return {openai:'OpenAI',anthropic:'Anthropic',gemini:'Gemini',ionos:'IONOS',poe:'Poe',langdock:'Langdock',deutschlandgpt:'DeutschlandGPT',ollama:'Ollama'}[id]||providerLabel(id)||id}
function aiWorkflowTimestamp(date=new Date()){
  const yy=String(date.getFullYear()).slice(-2),mo=String(date.getMonth()+1).padStart(2,'0'),da=String(date.getDate()).padStart(2,'0');
  const hh=String(date.getHours()).padStart(2,'0'),mi=String(date.getMinutes()).padStart(2,'0');
  return `${yy}${mo}${da} ${hh}${mi}`;
}
function aiSafeFileSegment(value){return String(value||'').replace(/[<>:"/\\|?*\x00-\x1F]/g,'-').replace(/\s+/g,' ').trim()||'Dokument'}
function aiPlainTextFromHTML(html){const el=document.createElement('div');el.innerHTML=html||'';return (el.innerText||el.textContent||'').replace(/\s+/g,' ').trim()}
function aiLogTimestamp(){return new Date().toISOString()}
function aiAddActivity(text,busy=false){
  const log=document.getElementById('aiActivityLog');
  if(log){const el=document.createElement('div');el.className='ai-activity-item';el.innerHTML=`<span class="ai-activity-dot"></span><span>${busy?'<span class="ai-spinner"></span>':''}${escapeHTMLText(text)}</span>`;log.appendChild(el);log.scrollTop=log.scrollHeight}
  if(aiInterviewSession){aiInterviewSession.activityLog=aiInterviewSession.activityLog||[];aiInterviewSession.activityLog.push({at:aiLogTimestamp(),text:String(text||''),busy:!!busy})}
}
function aiAddMessage(role,text,html=''){
  const log=document.getElementById('aiChatLog');let el=null;
  if(log){el=document.createElement('div');el.className=`ai-msg ${role}`;if(html)el.innerHTML=html;else el.textContent=text;log.appendChild(el);log.scrollTop=log.scrollHeight}
  /* Token-/Kostenanzeige des Arbeitsdialogs nachziehen - dieselbe Quelle wie #caseChatTok in
     der Fallbesprechung. Der Platz dafuer war im dc2-Kopf vorhanden, wurde aber nie befuellt. */
  try{const _wt=document.getElementById('aiWorkTok');if(_wt)_wt.textContent=(window.__aiUsageTotalLine&&window.__aiUsageTotalLine())||'';}catch(_e){}
  if(aiInterviewSession){aiInterviewSession.chatLog=aiInterviewSession.chatLog||[];aiInterviewSession.chatLog.push({at:aiLogTimestamp(),role:String(role||'system'),text:String(text||aiPlainTextFromHTML(html)||'')})}
  return el;
}
function aiWorkbenchHTML(){return `<div class="ai-workbench">
  <div class="ai-workbench-head"><div class="ai-workbench-title">KI-Arbeitsdialog</div><div id="aiWorkCounter" class="ai-workbench-counter">Vorbereitung</div></div>
  <div><div class="ai-progress-track"><div id="aiWorkProgress" class="ai-progress-bar"></div></div><div class="ai-stage-row" style="margin-top:8px"><span class="ai-stage-chip active" data-stage="1">Analyse</span><span class="ai-stage-chip" data-stage="2">Formulierung</span><span class="ai-stage-chip" data-stage="3">Prüfung</span><span class="ai-stage-chip" data-stage="4">Interview</span><span class="ai-stage-chip" data-stage="5">Abschluss</span></div></div>
  <div class="ai-workbench-main"><section class="ai-activity"><div class="ai-panel-title">Aktueller Arbeitsstand</div><div id="aiActivityLog" class="ai-activity-log"></div></section><section class="ai-chat"><div class="ai-panel-title">Gespräch und Rückfragen</div><div id="aiChatLog" class="ai-chat-log"></div><div id="aiChatControls" class="ai-chat-controls" aria-disabled="true"><textarea id="aiChatInput" placeholder="Die KI bereitet die Rückfragen vor …" disabled></textarea><div class="ai-chat-button-stack"><button id="aiChatSend" class="btn" onclick="submitAIInterviewAnswer()" disabled>Antwort senden</button><button id="aiChatSkip" class="btn secondary" onclick="skipAIQuestion()" disabled>Frage überspringen</button></div></div></section></div>
  <div class="button-row"><button class="btn secondary" onclick="closeModal()">Fenster schließen</button><button id="aiExportBtn" class="btn light hidden" onclick="downloadAIWorkflowPackage()">JSON &amp; Protokoll sichern</button><button id="aiFinishBtn" class="btn hidden" onclick="finishAIInterview()">Zum Formular</button></div></div>`}

async function runDirectAI(){
  const c=ensureAIConfig(),p=c.provider,files=[await window.__wbPayload('master'),await window.__wbPayload('address')].filter(Boolean),prompt=directPrompt(),schema=directAIOutputSchema();
  const def=REPORTS.find(r=>r.id===currentReport),started=new Date();
  aiInterviewSession={
    config:clone(c),provider:p,reportId:currentReport,reportName:def?.title||currentReport,caseName:fullName(),startedAt:started.toISOString(),completedAt:null,
    performanceMode:c.performanceMode||'balanced',analysisModel:resolveAIModelForPhase(c,'analysis'),interviewModel:resolveAIModelForPhase(c,'interview'),
    pending:[],index:0,resolvedCount:0,skipped:0,currentProposal:null,answerHistory:[],skippedFields:[],activityLog:[],chatLog:[],initialResponse:null,initialResolved:[],unknownKeys:[]
  };
  setAIStatus(p,'busy');document.getElementById('modalBody').innerHTML=aiWorkbenchHTML();aiSetStage(1,6,'Formular wird analysiert');aiAddActivity(`${openQuestions().length} offene Felder erkannt.`);aiAddActivity('Stammdaten und vorhandene Formulareingaben werden zugeordnet.',true);aiAddMessage('system','Die KI arbeitet jetzt am Dokument. Das Fenster kann währenddessen geöffnet bleiben.');
  try{
    aiSetStage(1,18,'Kontext wird geprüft');
    const obj=await providerCall(prompt,schema,c,files,'analysis');
    const s=aiInterviewSession;s.initialResponse=clone(obj);
    aiSetStage(2,48,'Formulierungen werden übernommen');aiAddActivity('KI-Antwort empfangen. Formulierungen werden validiert.');
    const parsed=parseInitialAIResult(obj),count=applyResolvedItems(parsed.resolved);
    s.initialResolved=parsed.resolved.map(x=>({id:x.id,label:x.field?.label||x.id,value:clone(x.value)}));s.unknownKeys=[...parsed.unknown];s.pending=parsed.pending;s.resolvedCount=count;
    aiAddActivity(`${count} Feld(er) konnten ohne Rückfrage fachlich formuliert werden.`);if(parsed.unknown.length)aiAddActivity(`${parsed.unknown.length} Antwortschlüssel konnten nicht zugeordnet werden.`);
    aiSetStage(3,66,'Offene Angaben werden ermittelt');aiAddActivity('Pflicht- und Kontextangaben werden auf verbleibende Lücken geprüft.');
    if(!parsed.pending.length){aiCompleteSession();return}
    aiSetStage(4,72,`${parsed.pending.length} Rückfrage(n) offen`);aiAddActivity('Das Abschlussinterview wird vorbereitet.');aiAddMessage('assistant',`Ich konnte ${count} Feld(er) bereits ausfüllen. Für ${parsed.pending.length} weitere Angabe(n) brauche ich noch deine Unterstützung. Du kannst gern knapp oder salopp antworten; ich formuliere daraus anschließend eine fachlich geeignete Eintragung.`);askNextAIQuestion();
  }catch(e){console.error(e);setAIStatus(p,'error');aiSetStage(1,0,'Fehler');aiAddActivity(e.message);aiAddMessage('system',`Fehler: ${e.message}`);toast('KI-Direktanfrage fehlgeschlagen.')}
}

function aiInterviewAutoApplyEnabled(){const s=aiInterviewSession;return !!(s?.config?.autoApplyInterviewSuggestions||ensureAIConfig().autoApplyInterviewSuggestions)}
function aiProposalShownValue(value){return Array.isArray(value)?value.join(', '):value}
function aiProposalHTML(value){return `<div class="ai-proposal"><div class="ai-proposal-label">Vorgeschlagene Eintragung</div><div>${escapeHTMLText(aiProposalShownValue(value))}</div><div class="ai-action-row"><button class="btn" onclick="acceptAIProposal()">Übernehmen</button><button class="btn light" onclick="reviseAIProposal()">Ändern</button><button class="btn secondary" onclick="skipAIQuestion()">Überspringen</button></div></div>`}
function aiCommitInterviewProposal(p,opt={}){
  const s=aiInterviewSession;if(!s||!p)return;
  setReportValue(currentReport,p.x.id,p.value,'ai',false,false);saveState();renderReport();
  if(opt.countResolved!==false)s.resolvedCount++;
  s.answerHistory.push({at:aiLogTimestamp(),id:p.x.id,label:p.x.field?.label||p.x.id,question:p.x.question,answer:p.answer,value:clone(p.value),source:p.source||'provider',providerResponse:p.raw||null,autoApplied:!!opt.autoApplied,revisionOf:p.revisionOf||null});
  if(opt.autoApplied){s.lastAutoApplied={x:p.x,value:clone(p.value),answer:p.answer,source:p.source||'provider',raw:p.raw||null,indexAfter:s.index+1,at:aiLogTimestamp()};}
  s.currentProposal=null;if(opt.advance!==false)s.index++;
  const label=p.x.field?.label||p.x.id;
  aiAddActivity(`„${label}“ wurde ${opt.autoApplied?'automatisch ':''}übernommen.`);
  aiAddMessage('system',`${opt.autoApplied?'Automatisch übernommen':'Eintragung übernommen'}: ${label} = ${aiProposalShownValue(p.value)}`);
  askNextAIQuestion();
}
function aiMaybeCorrectionOfLastAuto(answer){
  const s=aiInterviewSession;if(!aiInterviewAutoApplyEnabled()||!s?.lastAutoApplied||s.currentProposal)return false;
  if(s.index!==s.lastAutoApplied.indexAfter)return false;
  return /(^|\b)(vorher|vorherige[rsn]?|letzte[rsn]?|gerade übernommen|nein[, ]|doch|statt|falsch|korrigier|änder|aendere|überarbeit|ueberarbeit|passt nicht|nicht gut|so nicht)\b/i.test(String(answer||''));
}
async function aiReviseLastAutoApplied(answer){
  const s=aiInterviewSession,last=s?.lastAutoApplied;if(!s||!last)return false;
  const x=last.x;aiToggleInput(false,'Vorherige Eintragung wird überarbeitet …');aiAddActivity(`Vorherige Eintragung „${x.field?.label||x.id}“ wird anhand der neuen Eingabe überarbeitet.`,true);
  const prompt=window.__aiTpl('doc.interview')+`

DOKUMENT: ${REPORTS.find(r=>r.id===currentReport)?.title||currentReport}
Feld: ${x.field?.label||x.id}
Feldtyp: ${x.field?.type}
${aiFieldInstruction(x.field)}
Bisherige Antwort des Betreuers: ${last.answer||''}
Bisher automatisch übernommener Wert: ${aiProposalShownValue(last.value)}
Korrektur/Änderungswunsch des Betreuers: ${answer}

Überarbeite ausschließlich dieses vorherige Feld. Ermittle daraus den fachlich korrekten Feldwert, ohne Tatsachen zu erfinden. Bei Freitext formuliere sachlich, präzise und hochwertig. Bei Auswahlfeldern gib exakt eine zulässige Option zurück. Bei Mehrfachauswahlfeldern gib ein Array mit einer oder mehreren exakt zulässigen Optionen zurück. Bei Datumsfeldern gib YYYY-MM-DD zurück. Bei Zahlenfeldern gib nur die Zahl zurück. Wenn die Korrektur nicht verwertbar ist, setze needs_clarification=true und stelle genau eine kurze Folgefrage.`;
  try{
    const obj=await providerCall(prompt,interviewSchema(x.field),s.config,[],'interview'),checked=normalizeAIFieldValue(x.field,obj.value);
    if(obj.needs_clarification||!checked.ok){aiAddMessage('assistant',obj.follow_up_question||`Bitte beschreibe die Korrektur zum vorherigen Feld noch etwas genauer. ${aiFieldInstruction(x.field)}`);aiToggleInput(true,'Korrektur zum vorherigen Feld eingeben …');return true}
    setReportValue(currentReport,x.id,checked.value,'ai',false,false);saveState();renderReport();
    s.answerHistory.push({at:aiLogTimestamp(),id:x.id,label:x.field?.label||x.id,question:x.question,answer,value:clone(checked.value),source:'provider',providerResponse:clone(obj),autoApplied:true,revisionOf:'lastAutoApplied'});
    s.lastAutoApplied={x,value:clone(checked.value),answer,source:'provider',raw:clone(obj),indexAfter:s.index,at:aiLogTimestamp()};
    aiAddActivity(`„${x.field?.label||x.id}“ wurde nachträglich korrigiert.`);
    aiAddMessage('system',`Vorheriges Feld angepasst: ${x.field?.label||x.id} = ${aiProposalShownValue(checked.value)}`);
    askNextAIQuestion();
    return true;
  }catch(e){aiAddMessage('system',`Die Korrektur konnte nicht verarbeitet werden: ${e.message}`);aiToggleInput(true);return true}
}
async function submitAIInterviewAnswer(){
  const s=aiInterviewSession,input=document.getElementById('aiChatInput');if(!s||!input)return;const answer=input.value.trim();if(!answer)return;const x=s.pending[s.index];if(!x){aiCompleteSession();return}
  aiAddMessage('user',answer);input.value='';
  if(aiMaybeCorrectionOfLastAuto(answer)){await aiReviseLastAutoApplied(answer);return}
  aiToggleInput(false,'Antwort wird fachlich formuliert …');aiAddActivity(`Antwort zu „${x.field.label||x.id}“ wird fachlich aufbereitet.`,true);
  if(['select','checks','date','number'].includes(x.field.type)){
    const local=normalizeAIFieldValue(x.field,answer);
    if(local.ok){const value=local.value;s.currentProposal={x,value,answer,source:'local',raw:null};if(aiInterviewAutoApplyEnabled()){aiCommitInterviewProposal(s.currentProposal,{autoApplied:true});return}const shown=x.field.type==='date'?`${value} (${new Date(value+'T12:00:00').toLocaleDateString('de-DE')})`:value;aiAddMessage('assistant','',aiProposalHTML(shown));aiToggleInput(false,'Bitte Vorschlag auswählen …');return}
  }
  const prompt=window.__aiTpl('doc.interview')+`

DOKUMENT: ${REPORTS.find(r=>r.id===currentReport)?.title||currentReport}
Feld: ${x.field.label||x.id}
Feldtyp: ${x.field.type}
${aiFieldInstruction(x.field)}
Rückfrage: ${x.question}
Antwort des Betreuers: ${answer}

Ermittle daraus den fachlich korrekten Feldwert, ohne Tatsachen zu erfinden. Bei Freitext formuliere sachlich, präzise und hochwertig. Bei Auswahlfeldern gib exakt eine zulässige Option zurück. Bei Mehrfachauswahlfeldern gib ein Array mit einer oder mehreren exakt zulässigen Optionen zurück. Bei Datumsfeldern interpretiere auch relative und umgangssprachliche Angaben wie „gestern“, „letzten Freitag“, „2.1.26“ oder „2. Januar 2026“ und gib anschließend YYYY-MM-DD zurück. Bei Zahlenfeldern extrahiere den Zahlenwert auch aus Antworten mit Einheiten oder Zusätzen wie „ca. 420 Euro“ und gib nur die Zahl zurück. Wenn die Antwort mehrdeutig, unvollständig oder nicht in das erwartete Format überführbar ist, setze needs_clarification=true und stelle genau eine kurze gezielte Folgefrage. Andernfalls setze needs_clarification=false.`;
  try{
    const obj=await providerCall(prompt,interviewSchema(x.field),s.config,[],'interview'),checked=normalizeAIFieldValue(x.field,obj.value);
    if(obj.needs_clarification||!checked.ok){x.question=obj.follow_up_question||`Bitte nenne einen gültigen Wert. ${aiFieldInstruction(x.field)}`;aiAddMessage('assistant',x.question);aiToggleInput(true);return}
    s.currentProposal={x,value:checked.value,answer,source:'provider',raw:clone(obj)};
    if(aiInterviewAutoApplyEnabled()){aiCommitInterviewProposal(s.currentProposal,{autoApplied:true});return}
    aiAddMessage('assistant','',aiProposalHTML(s.currentProposal.value));aiToggleInput(false,'Bitte Vorschlag auswählen …');
  }catch(e){aiAddMessage('system',`Die Antwort konnte nicht verarbeitet werden: ${e.message}`);aiToggleInput(true)}
}
function acceptAIProposal(){
  const s=aiInterviewSession,p=s?.currentProposal;if(!p)return;aiCommitInterviewProposal(p,{autoApplied:false});
}
function skipAIQuestion(){
  const s=aiInterviewSession,p=s?.currentProposal,x=p?.x||s?.pending[s?.index];if(!s||!x)return;s.skipped++;s.skippedFields=s.skippedFields||[];s.skippedFields.push({at:aiLogTimestamp(),id:x.id,label:x.field?.label||x.id,question:x.question});s.currentProposal=null;s.index++;aiAddActivity(`„${x.field.label||x.id}“ wurde übersprungen.`);aiAddMessage('system','Frage übersprungen.');askNextAIQuestion();
}
function aiCompleteSession(){
  const s=aiInterviewSession;if(!s)return;if(!s.completedAt)s.completedAt=new Date().toISOString();setAIStatus(s.provider,'verified');aiSetStage(5,100,'Bearbeitung abgeschlossen');aiToggleInput(false,'Interview abgeschlossen');aiAddActivity('Abschlussprüfung durchgeführt.');aiAddMessage('assistant',`Die Bearbeitung ist abgeschlossen. Insgesamt wurden ${s.resolvedCount} Feld(er) ergänzt${s.skipped?`, ${s.skipped} Frage(n) übersprungen`:''}. Bitte prüfe die KI-markierten Angaben vor der Verwendung des Dokuments.`);
  const b=document.getElementById('aiFinishBtn');if(b)b.classList.remove('hidden');const e=document.getElementById('aiExportBtn');if(e)e.classList.remove('hidden');toast(`${s.resolvedCount} KI-Angabe(n) ergänzt.`)
}
function aiWorkflowExportData(){
  const s=aiInterviewSession;if(!s)throw new Error('Kein abgeschlossener KI-Workflow vorhanden.');
  const report=state.reports?.[s.reportId]||{},usedIds=new Set([...(s.initialResolved||[]).map(x=>x.id),...(s.answerHistory||[]).map(x=>x.id)]),finalFields={};
  for(const id of usedIds){const e=report.fields?.[id];if(e)finalFields[id]={value:clone(e.value),origin:e.origin||'ai'};}
  return {
    export:{format:'Betreuungsbüro KI-Workflow',version:'1.0',createdAt:new Date().toISOString()},
    metadata:{caseName:s.caseName||'',documentId:s.reportId,documentName:s.reportName,provider:aiProviderFileLabel(s.provider),performanceMode:s.performanceMode,analysisModel:s.analysisModel,interviewModel:s.interviewModel,startedAt:s.startedAt,completedAt:s.completedAt},
    summary:{resolvedFields:s.resolvedCount,skippedQuestions:s.skipped,pendingQuestionsAtStart:(s.pending||[]).length,unknownResponseKeys:s.unknownKeys||[]},
    initialAIResponse:s.initialResponse,
    initiallyAppliedFields:s.initialResolved||[],
    interview:s.answerHistory||[],
    skipped:s.skippedFields||[],
    finalAIFields:finalFields
  };
}
function aiWorkflowProtocolText(){
  const s=aiInterviewSession,data=aiWorkflowExportData(),lines=[];const fmt=x=>x?new Date(x).toLocaleString('de-DE'):'';
  lines.push('KI-BEARBEITUNGSPROTOKOLL','');
  lines.push(`Fall: ${data.metadata.caseName||'—'}`,`Formular: ${data.metadata.documentName}`,`KI-Anbieter: ${data.metadata.provider}`,`Leistungsmodus: ${data.metadata.performanceMode}`,`Analysemodell: ${data.metadata.analysisModel||'—'}`,`Interviewmodell: ${data.metadata.interviewModel||'—'}`,`Beginn: ${fmt(data.metadata.startedAt)}`,`Abschluss: ${fmt(data.metadata.completedAt)}`,'');
  lines.push('ZUSAMMENFASSUNG',`Ergänzte Felder: ${data.summary.resolvedFields}`,`Übersprungene Fragen: ${data.summary.skippedQuestions}`,`Rückfragen zu Beginn: ${data.summary.pendingQuestionsAtStart}`,'');
  const events=[];(s.activityLog||[]).forEach(x=>events.push({...x,type:'Arbeitsstand'}));(s.chatLog||[]).forEach(x=>events.push({...x,type:'Chat'}));events.sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  lines.push('CHRONOLOGISCHER VERLAUF');for(const ev of events){const role=ev.type==='Chat'?({assistant:'KI',user:'Betreuer',system:'System'}[ev.role]||ev.role):'Arbeitsstand';lines.push(`[${fmt(ev.at)}] ${role}: ${ev.text}`)}
  lines.push('','ÜBERNOMMENE INTERVIEWANGABEN');if(!(s.answerHistory||[]).length)lines.push('Keine.');else for(const x of s.answerHistory){lines.push(`- ${x.label}: Antwort „${x.answer}“ → Eintragung „${Array.isArray(x.value)?x.value.join(', '):x.value}“`)}
  lines.push('','ÜBERSPRUNGENE FRAGEN');if(!(s.skippedFields||[]).length)lines.push('Keine.');else for(const x of s.skippedFields){lines.push(`- ${x.label}: ${x.question}`)}
  lines.push('','Hinweis: KI-generierte Angaben müssen vor Verwendung des Dokuments fachlich geprüft werden.');return lines.join('\n');
}
function aiCRC32(bytes){
  if(!aiCRC32.table){const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1);t[n]=c>>>0}aiCRC32.table=t}
  let c=0xFFFFFFFF;for(const b of bytes)c=aiCRC32.table[(c^b)&0xFF]^(c>>>8);return (c^0xFFFFFFFF)>>>0;
}
function aiDosDateTime(date){const y=Math.max(1980,date.getFullYear());return {time:((date.getHours()&31)<<11)|((date.getMinutes()&63)<<5)|((Math.floor(date.getSeconds()/2))&31),date:(((y-1980)&127)<<9)|(((date.getMonth()+1)&15)<<5)|(date.getDate()&31)}}
function aiConcatBytes(parts){let len=0;for(const p of parts)len+=p.length;const out=new Uint8Array(len);let off=0;for(const p of parts){out.set(p,off);off+=p.length}return out}
function aiCreateStoredZip(files){
  const enc=new TextEncoder(),locals=[],centrals=[];let offset=0;const now=aiDosDateTime(new Date());
  for(const file of files){const name=enc.encode(file.name),data=typeof file.data==='string'?enc.encode(file.data):file.data,crc=aiCRC32(data),local=new Uint8Array(30+name.length+data.length),lv=new DataView(local.buffer);lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x0800,true);lv.setUint16(8,0,true);lv.setUint16(10,now.time,true);lv.setUint16(12,now.date,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);lv.setUint16(28,0,true);local.set(name,30);local.set(data,30+name.length);locals.push(local);
    const central=new Uint8Array(46+name.length),cv=new DataView(central.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x0800,true);cv.setUint16(10,0,true);cv.setUint16(12,now.time,true);cv.setUint16(14,now.date,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);central.set(name,46);centrals.push(central);offset+=local.length;
  }
  const centralSize=centrals.reduce((n,p)=>n+p.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(4,0,true);ev.setUint16(6,0,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);ev.setUint16(20,0,true);return new Blob([aiConcatBytes([...locals,...centrals,end])],{type:'application/zip'});
}
function aiDownloadBlob(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)}
function downloadAIWorkflowPackage(){
  try{
    const s=aiInterviewSession;if(!s)throw new Error('Kein KI-Workflow vorhanden.');const stamp=aiWorkflowTimestamp(s.completedAt?new Date(s.completedAt):new Date()),provider=aiSafeFileSegment(aiProviderFileLabel(s.provider)),form=aiSafeFileSegment(REPORT_FILE_SHORT_NAMES[s.reportId]||s.reportName||'Formular'),base=aiSafeFileSegment(`${stamp} ${provider} ${form}`),folder=`${base}/`;
    const jsonName=`${base} JSON.json`,protocolName=`${base} Protokoll.txt`,json=JSON.stringify(aiWorkflowExportData(),null,2),protocol=aiWorkflowProtocolText(),zip=aiCreateStoredZip([{name:folder+jsonName,data:json},{name:folder+protocolName,data:protocol}]);
    aiDownloadBlob(`${base}.zip`,zip);aiAddActivity('KI-JSON und Bearbeitungsprotokoll wurden als ZIP-Datei gespeichert.');toast('KI-Abschlusspaket wurde gespeichert.');
  }catch(e){console.error(e);toast(`Download fehlgeschlagen: ${e.message}`)}
}

/* Automatische Rohdaten-Downloads sind ab dieser Version deaktiviert. */
ensureAIConfig().autoDownloadJson=false;saveStateBaseOnly();



