import type {SchedulingWorkbook} from '@betreuungsbuero/contracts/scheduling-workbook';import {appendWorkbookSheet,workbookTextParts} from './workbook-sheet.ts';
export function schedulingPersonalSheets(entries:Map<string,Buffer>,model:SchedulingWorkbook){
 const p=model.personal;if(!p)return;const head=[['Eigene gespeicherte Quelleneinstellungen heute sichtbarer Quellen'],['Auch ausgeschaltete und persönlich abgewählte Quellen. Fehlende Einstellungen bleiben abwesend; nichts wird aktiviert.'],['Organisationsstand',String(model.revision),'Zugang',p.actor]];
 const current=[...head,['Datenart','Quellenkennung','Art','Gespeicherte Auswahl','Standard aktuell verwendbar']],history=[...head,['Revision','Zeitpunkt','Aktion','Quellenkennung','Vorher','Nachher','Unbekannte Felder ausgelassen','Speicherform']],proof=[...head,['Datenart','Teil','JSON']];
 for(const row of p.preferences)current.push(['Quellenauswahl',row.sourceId,'',String(row.enabled),'']);for(const row of p.defaults)current.push(['Standardquelle',row.sourceId,row.kind,'',String(row.available)]);
 for(const row of p.history)history.push([String(row.revision),row.at,row.action,row.sourceId,JSON.stringify(row.before),JSON.stringify(row.after),String(row.omittedUnknownFields),row.preferenceStorage??'Quellenverweis']);
 for(const key of ['preferences','defaults','history'] as const)workbookTextParts(JSON.stringify(p[key])).forEach((part,i)=>proof.push([key,String(i+1),part]));
 appendWorkbookSheet(entries,'schedule-personal','Eigene Quelleneinstellungen',current);appendWorkbookSheet(entries,'schedule-personal-history','Quellenauswahlverlauf',history);appendWorkbookSheet(entries,'schedule-personal-proof','Quellenauswahlnachweis',proof);
}
