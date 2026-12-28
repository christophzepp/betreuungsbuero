import {field as f,section as s,addressFields,periodFields} from './care-fields.ts';
import {directives} from './care-master.ts';
const eventFields=[f('from','Beginn','date'),f('to','Ende','date'),f('note','Notiz','long'),f('recommendation','Empfehlung','long')];
const income=[f('category','Kategorie'),f('description','Bezeichnung','long'),f('frequency','Zahlungsfrequenz'),f('total','Gesamtbetrag','money'),f('monthly','Monatlicher Betrag','money')];
export const healthHousingSections=[
  s('health','gesundheit','Gesundheitsangaben','healthInfo',false,[f('careLevel','Pflegegrad'),f('insurance','Krankenkasse'),f('insuranceNumber','Versichertennummer'),f('bloodType','Blutgruppe'),f('allergies','Allergien','long'),f('diagnosesNotes','Diagnosehinweise','long'),f('notes','Gesundheitsnotiz','long')]),
  s('directives','gesundheit','Vorsorgedokumente','healthInfo',false,directives.flatMap(([label,status,location])=>[f(status,`${label}: Status`),f(location,`${label}: Aufbewahrungsort`)])),
  s('diagnoses','gesundheit','Diagnosen','healthInfo.diagnoses',true,[f('icd','ICD'),f('text','Diagnose','long'),f('since','Seit','date')]),
  s('medications','gesundheit','Medikamente','healthInfo.medications',true,[f('name','Medikament'),f('dose','Dosierung'),f('schedule','Einnahme')]),
  s('doctors','gesundheit','Ärztliche Kontakte','healthInfo.doctors',true,[f('name','Name'),f('field','Fachgebiet'),f('phone','Telefon'),f('email','E-Mail')]),
  s('emergency','gesundheit','Notfallkontakte','healthInfo.emergency',true,[f('name','Name'),f('relation','Beziehung'),f('phone','Telefon'),f('email','E-Mail')]),
  s('appointments','gesundheit','Arzttermine','healthInfo.appointments',true,[f('doctor','Arzt / Ärztin'),f('reason','Anlass'),...eventFields]),
  s('hospital','gesundheit','Krankenhausaufenthalte','healthInfo.hospital',true,[f('clinic','Klinik'),f('reason','Anlass'),...eventFields]),
  s('procedures','gesundheit','Behandlungen und Eingriffe','healthInfo.procedures',true,[f('procedure','Behandlung'),f('doctor','Behandelnde Person'),...eventFields]),
  s('income','lebensunterhalt','Einnahmen','livelihood.income',true,[...income,f('provider','Leistungsträger'),f('fileNumber','Aktenzeichen'),f('validFrom','Gültig ab','date'),f('validTo','Gültig bis','date'),f('basis','Rechtsgrundlage')]),
  s('expenses','lebensunterhalt','Ausgaben','livelihood.expenses',true,[...income,f('creditor','Gläubiger'),f('status','Status / Stadium'),f('ratenzahlungBis','Ratenzahlungsvereinbarung bis','date')]),
  s('housing','wohnen','Wohnverhältnisse und Kosten','accommodation',false,[f('type','Wohnform'),f('monthlyCost','Grundmiete','money'),f('serviceCosts','Nebenkosten','money'),f('electricityCosts','Stromkosten','money'),f('gasCosts','Heizkosten / Gas','money'),f('heating','Heizungsart'),f('hotWaterPreparation','Warmwasserbereitung')]),
  s('housing-legacy','wohnen','Ergänzende Bestandsfelder der Wohnkosten','accommodation',false,[f('basicRent','Grundmiete (Bestandsfeld)','money'),f('heatingCosts','Heizkosten (Bestandsfeld)','money'),f('heatingType','Heizungsart (Bestandsfeld)'),f('hotWater','Warmwasser (Bestandsfeld)'),f('totalHousingCost','Gesamtwohnkosten (Bestandsfeld)','money')]),
  s('residence','wohnen','Tatsächlicher Aufenthalt','accommodation.currentResidence',false,[f('sameAsRegistered','Entspricht der Meldeanschrift','flag'),f('type','Art des Aufenthalts'),...addressFields]),
  ...[['housing-security','Wohnraumsicherheit','housingSecurityEntries'],['accessibility','Barrierefreiheit','accessibilityEntries'],['housing-problems','Wohnprobleme','currentProblemEntries'],['housing-support','Unterstützung beim Wohnen','supportEntries']].map(([id,label,key])=>s(id,'wohnen',label,`accommodation.${key}`,true,[...periodFields,...(key==='supportEntries'?[f('forms','Unterstützungsformen','list')]:[])])),
];
