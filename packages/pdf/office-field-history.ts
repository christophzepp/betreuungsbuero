import type {OfficeWorkbook} from '@betreuungsbuero/contracts/office-workbook';
import {officeLabels,officeFields} from '@betreuungsbuero/contracts/office';
import {appendWorkbookSheet,workbookTextParts} from './workbook-sheet.ts';
export function officeFieldHistorySheet(entries:Map<string,Buffer>,model:OfficeWorkbook){
 if(!model.fieldHistoryIncluded)return;
 const rows:string[][]=[['Frühere gespeicherte Bürofeldwerte'],['Nur bekannte Felder heutiger Verträge; fehlende frühere Felder bleiben abwesend. Unbekannte Rohfelder, historische Rechnungsdateien sind nicht Bestandteil dieser Auswahl. Entfernte Einträge erscheinen nur bei zusätzlicher ausdrücklicher Auswahl.'],['Bürostand',String(model.revision)],['Bereich','Kennung','Ereignisrevision','Bearbeitet von','Zeitpunkt','Aktion','Zugeordneter Zugang','Status','Gelöscht','Nummer','Gespeicherter Betrag','Unbekannte Felder ausgelassen','Feld','Teil','Wert']];
 for(const section of model.sections)for(const record of [...section.records,...(section.removed??[])])for(const e of record.fieldHistory??[]){const base=[officeLabels[section.kind],record.item.id,String(e.revision),e.actor,e.at,e.action,e.owner,e.state,e.deleted?'Ja':'Nein',e.number,e.total,String(e.omittedUnknownFields)];for(const [key,value]of Object.entries(e.value)){const label=officeFields[section.kind].find(f=>f.key===key)?.label??({kind:'Bereich',lines:'Rechnungspositionen',calculation:'Berechnungsgrundlage',trainings:'Fortbildungen'} as Record<string,string>)[key]??key;workbookTextParts(typeof value==='string'?value:JSON.stringify(value)).forEach((text,n)=>rows.push([...base,label,String(n+1),text]));}}
 appendWorkbookSheet(entries,'office-field-history','Bürofeldverlauf',rows);
}
