import type {OfficeWorkbook} from '@betreuungsbuero/contracts/office-workbook';
import {officeLabels,officeFields} from '@betreuungsbuero/contracts/office';
import {appendWorkbookSheet,workbookTextParts} from './workbook-sheet.ts';
export function officeRemovedSheets(entries:Map<string,Buffer>,model:OfficeWorkbook){
 if(!model.removedIncluded)return;
 const meta=[['Entfernte Büroeinträge – ausdrücklich ausgewählt'],['Nur aktuell lesbare, aus der laufenden Liste entfernte Einträge. Keine Wiederherstellung, keine neue Buchung und keine Einrechnung in die laufenden Summen. Nachweisdateien sind nicht enthalten.'],['Bürostand',String(model.revision)]];
 const values=[...meta,['Bereich','Kennung','Revision','Status','Feld','Teil','Wert']],proof=[...meta,['Bereich','Kennung','Datenart','Teil','JSON']];
 for(const section of model.sections)for(const record of section.removed??[]){const item=record.item;if(!item.deleted)throw Error('OFFICE_REMOVED_WORKBOOK_STATE');for(const [key,value]of Object.entries(item.value)){const label=officeFields[section.kind].find(f=>f.key===key)?.label??key;workbookTextParts(typeof value==='string'?value:JSON.stringify(value)).forEach((part,n)=>values.push([officeLabels[section.kind],item.id,String(item.revision),'Aus aktueller Liste entfernt',label,String(n+1),part]));}for(const key of ['item','evidence','payments','history','references','fieldHistory'] as const){if(record[key]!==undefined)workbookTextParts(JSON.stringify(record[key])).forEach((part,n)=>proof.push([section.kind,item.id,key,String(n+1),part]));}}
 appendWorkbookSheet(entries,'office-removed-values','Entfernte Büroeinträge',values);appendWorkbookSheet(entries,'office-removed-proof','Entfernungsnachweis',proof);
}
