import {careSection,careInvalid} from '@betreuungsbuero/contracts/care';
import {careWorkbookSections,type LegacyCareExport} from '@betreuungsbuero/contracts/care-legacy-export';
import {appendWorkbookSheet,workbookTextParts} from './workbook-sheet.ts';
export function appendCareHistorySheets(entries:Map<string,Buffer>,model:LegacyCareExport){
 const history=model.history!;if(history.length!==careWorkbookSections.length||careWorkbookSections.some(s=>history.filter(h=>h.section===s).length!==1)||history.reduce((sum,h)=>sum+h.entries.length,0)>10000||Buffer.byteLength(JSON.stringify(history))>4*1024*1024)throw careInvalid('Unvollständiger oder zu großer Betreuungsverlauf.');
 const meta=[['Betreuungsverlauf'],['Gespeicherte Feldänderungen; keine Dateien oder unbekannten Rohfelder. Dokumentation hat eine eigene laufende Verlaufsnummer, nicht die Fallrevision.'],['Fall',model.caseId,'Fallrevision',String(model.revision)]],rows=[...meta,['Bereich','Eintrag','Verlaufsnummer','Zugangskennung','Zeitpunkt','Aktion','Herkunft','Feld','Teil','Vorher JSON','Nachher JSON']];
 for(const group of history){const spec=careSection(group.section);if(!group.entries.length)rows.push([spec.label,'','Keine gespeicherten Änderungen']);
  for(const record of group.entries){const changes=Object.entries(record.changes);for(const [key,value]of changes.length?changes:[['',{before:null,after:null}] as const]){const label=key?spec.fields.find(f=>f.key===key)?.label:'Keine Fachfeldabweichung';if(!label)throw careInvalid('Unbekanntes Feld im Betreuungsverlauf.');const before=workbookTextParts(JSON.stringify(value.before)),after=workbookTextParts(JSON.stringify(value.after));
    for(let i=0;i<Math.max(before.length,after.length);i++){rows.push([spec.label,record.entry,String(record.revision),record.actor,record.at,record.action,record.source,label,String(i+1),before[i]??'',after[i]??'']);if(rows.length>50000)throw careInvalid('Der Betreuungsverlauf überschreitet 50.000 Tabellenzeilen.');}
   }
  }
 }
 appendWorkbookSheet(entries,'care-history','Betreuungsverlauf',rows);
 const proof={schemaVersion:1,caseId:model.caseId,revision:model.revision,sections:history};appendWorkbookSheet(entries,'care-history-proof','Verlaufsnachweis',[...meta,['Format','Teil','JSON'],...workbookTextParts(JSON.stringify(proof)).map((text,i)=>['care-history-workbook.v1',String(i+1),text])]);
}
