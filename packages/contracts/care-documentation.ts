import {field as f,section as s} from './care-fields.ts';
// Stored in the normalized documentation table, never in a competing case JSON array.
export const careDocumentation=s('documentation','dokumentation','Falldokumentation','documentationEntries',true,[
  f('date','Datum','date'),f('year','Jahr'),f('occurredAt','Zeitpunkt'),f('actorGroup','Beteiligte: Gruppe'),f('actor','Beteiligte Person'),f('type','Art'),f('detail','Betreff'),f('contactType','Kontaktform'),f('eventKind','Ereignisart'),f('participants','Beteiligtenkennungen','list'),f('countsAsPersonalContact','Als persönlichen Kontakt zählen','flag'),
  f('freeDetail','Vorgangstext','long'),f('note','Interne Notiz','long'),f('reportRelevant','Für Berichte freigegeben','flag'),f('topicCodes','Themenkennungen','list'),f('reportTargets','Berichtsziele','list'),
]);
