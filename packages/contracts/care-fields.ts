// Reviewed field definitions, not caller-provided JSON paths. Existing extra keys remain stored.
export type CareValue = string | boolean | number | string[];
export type CareField = { key: string; label: string; kind: 'text' | 'long' | 'date' | 'money' | 'flag' | 'list' | 'integer' | 'modules'; choices?: readonly string[]; labels?: Record<string,string>; max: number };
export type CareSection = { id: string; area: string; label: string; path: string[]; list: boolean; fields: CareField[] };
export const field = (key: string, label: string, kind: CareField['kind'] = 'text', choices?: readonly string[]): CareField => ({ key, label, kind, choices, max: kind === 'long' ? 8000 : 500 });
export const section = (id: string, area: string, label: string, path: string, list: boolean, fields: CareField[]): CareSection => ({ id, area, label, path: path.split('.'), list, fields });
export const addressFields = [field('institution','Einrichtung'),field('street','Straße'),field('houseNumber','Hausnummer'),field('houseLetter','Zusatz'),field('postalCode','Postleitzahl'),field('city','Ort'),field('postbox','Postfach'),field('foreignCity','Auslandsort'),field('country','Land')];
export const periodFields = [field('entryDate','Beginn','date'),field('endDate','Ende','date'),field('status','Status'),field('details','Einzelheiten','long')];
export const benefitFields = [field('category','Kategorie'),field('basis','Rechtsgrundlage'),field('benefitName','Leistung'),field('applicationDate','Antrag / Beginn','date'),field('validUntil','Gültig bis','date'),field('provider','Leistungsträger'),field('fileNumber','Aktenzeichen'),field('frequency','Zahlungsfrequenz'),field('total','Gesamtbetrag','money'),field('monthly','Monatlicher Betrag','money')];
