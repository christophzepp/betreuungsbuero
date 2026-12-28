'use strict';

// XRepository, urn:xoev-de:xjustiz:codeliste:gds.sachgebiet_2.6
const areas = {
  "001": "Adoptionssachen",
  "002": "Baulandsachen",
  "003": "Beratungshilfesachen",
  "004": "Betreuungssachen",
  "010": "Familiensachen",
  "012": "Genossenschaftsregister",
  "013": "Grundbuchsachen",
  "014": "Güterrechtssachen",
  "015": "Handelsregister",
  "016": "Handelssachen",
  "017": "Hinterlegungssachen",
  "018": "Insolvenzsachen",
  "022": "Landwirtschaftssachen",
  "023": "Mahnsachen",
  "025": "Nachlasssachen",
  "026": "OWi-Sachen",
  "027": "Pachtsachen",
  "028": "Partnerschaftsregister",
  "030": "Schiffsregistersachen",
  "032": "Schuldnerverzeichnissachen",
  "034": "Sonstige Sachen",
  "035": "Spruchstellenverfahren",
  "037": "Strafsachen",
  "039": "Unbekannt",
  "040": "Urkundsachen",
  "041": "Vereinsregister",
  "042": "Vermögensverzeichnissachen",
  "043": "Verteilungsverfahren",
  "044": "Verwaltungssachen",
  "045": "Vormundschaftssachen",
  "047": "Zivilsachen",
  "048": "Zwangsversteigerungssachen",
  "049": "Zwangsverwaltungssachen",
  "050": "Zwangsvollstreckungssachen",
  "051": "Ordnungsgeld nach § 335 HGB",
  "053": "Arbeitsgerichtssachen",
  "054": "Finanzgerichtssachen",
  "055": "Sozialgerichtssachen",
  "056": "Verwaltungsgerichtssachen",
  "057": "Gesellschaftsregister",
  "058": "Unterbringungssachen",
  "059": "Stiftungsregister",
  "060": "Verfassungsgerichtssachen"
};

// Im Betreuungsbüro angebotene Einträge aus gds.ereignis_1.14 und _1.15.
// Weitere und historische Codes bleiben als Nummer sichtbar.
const events = {
  "121": "Ergänzende Mitteilung",
  "123": "Eilantrag",
  "215": "Rücknahme Antrag/Schreiben",
  "004": "Stellungnahme auf gerichtlichen Hinweis",
  "016": "Antrag",
  "021": "Aktenzeichenmitteilung",
  "029": "Ergänzende Unterlage",
  "082": "Stellungnahme zum Schriftsatz",
  "084": "Sachstandsanfrage"
};

function formatXJustizSubject({ subjectArea, eventCodes = [], subject } = {}) {
  const label = (map, code, fallback) => Object.hasOwn(map, code) ? map[code] : fallback + ' ' + code;
  return [
    subjectArea && label(areas, subjectArea, 'Sachgebiet'),
    ...eventCodes.map(code => label(events, code, 'Ereignis')),
    subject
  ].filter(Boolean).join(' · ');
}

module.exports = { areas, formatXJustizSubject };
