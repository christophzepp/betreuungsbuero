import {field as f,section as s} from './care-fields.ts';
const common=[f('title','Titel'),f('description','Beschreibung','long'),f('responsible','Verantwortlich'),f('priority','Priorität','text',['normal','high']),f('status','Bearbeitungsstatus','text',['draft','open','done','cancelled'])];
export const careFollowUpSections=[
 s('linked-tasks','wuensche','Aufgaben aus der Betreuungsplanung','followUps.tasks',true,[...common,f('itemType','Aufgabenart','text',['task','followup']),f('startDate','Beginn','date'),f('dueDate','Fällig am','date')]),
 s('linked-deadlines','wuensche','Fristen aus der Betreuungsplanung','followUps.deadlines',true,[...common,f('baseDate','Bezugsdatum','date'),f('dueDate','Fristdatum','date'),f('category','Kategorie'),f('institution','Institution'),f('remindDays','Erinnerungstage','integer')]),
 s('linked-calendar','wuensche','Terminentwürfe aus der Betreuungsplanung','followUps.calendar',true,[...common.filter(field=>field.key!=='status'),f('status','Bearbeitungsstatus','text',['draft','cancelled']),f('date','Termindatum','date'),f('startTime','Beginn (HH:MM)'),f('endTime','Ende (HH:MM)'),f('timeZone','Zeitzone (IANA)'),f('location','Ort'),f('onlineUrl','Besprechungsadresse'),f('allDay','Ganztägig','flag')]),
];
export const isCareFollowUp=(section:string)=>careFollowUpSections.some(s=>s.id===section);
