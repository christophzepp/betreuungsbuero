import {careSection,careInvalid,validCareValue,type CareValue,type CarePage,type CareCommand} from './care.ts';
import {uuidPattern,maxRevision} from './values.ts';
export type CareTableCommand={caseId:string;section:string;expectedRevision:number;mutationId:string;records:{entry:string;changes:Record<string,CareValue>}[]};
export function careTableSection(id:string){const s=careSection(id);if(['documentation','linked-tasks','linked-deadlines','linked-calendar'].includes(id)||s.area==='berichtsvorbereitung')throw careInvalid('Dieser Bereich wird über sein Fachformular bearbeitet.');return s;}
export function parseCareTable(v:unknown):CareTableCommand{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='caseId,expectedRevision,mutationId,records,section')throw careInvalid();const c=v as CareTableCommand;
 if(!uuidPattern.test(c.caseId)||!uuidPattern.test(c.mutationId)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision||!Array.isArray(c.records)||!c.records.length||c.records.length>100)throw careInvalid();
 const s=careTableSection(c.section),seen=new Set<string>();for(const r of c.records){if(!r||Object.keys(r).sort().join(',')!=='changes,entry'||typeof r.entry!=='string'||seen.has(r.entry)||!(s.list?/^(?:[0-9]+|ref:[a-f0-9-]{36})$/.test(r.entry):r.entry==='')||!r.changes||typeof r.changes!=='object'||Array.isArray(r.changes)||!Object.keys(r.changes).length)throw careInvalid();seen.add(r.entry);for(const [key,value] of Object.entries(r.changes)){const f=s.fields.find(f=>f.key===key);if(!f||!validCareValue(f,value))throw careInvalid('Ungültige Tabellenangabe: '+key);}}
 return structuredClone(c);
}
export const tableCell=(v:unknown)=>typeof v==='boolean'?(v?'Ja':'Nein'):Array.isArray(v)?v.join('\n'):v===null||v===undefined?'':typeof v==='object'?'[Strukturierter Bestandswert – im Fachformular prüfen]':String(v);
export function careTableRows(pages:CarePage[]){const p=pages[0];if(!p||pages.some(v=>v.caseId!==p.caseId||v.section!==p.section||v.revision!==p.revision||!v.record))throw careInvalid('Der Fall wurde während der Ausgabe geändert. Bitte erneut exportieren.');const spec=careTableSection(p.section);
 return [['Betreuungsbüro Fachangaben','1'],['Fall',p.caseId],['Abschnitt',p.section],['Revision',String(p.revision)],['Eintrag','Feld','Bezeichnung','Wert'],...pages.flatMap(page=>spec.fields.map(f=>[page.record!.identity?'ref:'+page.record!.identity:page.record!.entry,f.key,f.label,tableCell(page.record!.values[f.key])]))];
}
export function careTableChanges(rows:string[][],pages:CarePage[],mutationId:string):CareTableCommand{
 const original=careTableRows(pages);if(rows.length!==original.length||rows.slice(0,5).some((r,i)=>JSON.stringify(r)!==JSON.stringify(original[i])))throw careInvalid('Fall, Abschnitt, Ausgangsversion und Zeilenstruktur müssen dem aktuellen Export entsprechen.');
 const p=pages[0],spec=careTableSection(p.section),records=new Map<string,Record<string,CareValue>>();
 for(let i=5;i<rows.length;i++){const r=rows[i],o=original[i];if(r.length!==4||r.slice(0,3).some((v,j)=>v!==o[j]))throw careInvalid('Kennungen, Feldnamen und Reihenfolge bitte unverändert lassen.');if(r[3]===o[3])continue;const f=spec.fields.find(f=>f.key===r[1])!,text=r[3];let value:CareValue=text;
  if(f.kind==='flag'){if(!['Ja','Nein'].includes(text))throw careInvalid('Für '+f.label+' Ja oder Nein verwenden.');value=text==='Ja';}else if(f.kind==='list'||f.kind==='modules')value=text?text.split(/\r?\n/):[];else if(f.kind==='integer'){if(!/^(0|[1-9][0-9]*)$/.test(text))throw careInvalid('Ganze Zahl erforderlich: '+f.label);value=Number(text);}
  if(!validCareValue(f,value))throw careInvalid('Ungültige Angabe: '+f.label);const changes=records.get(r[0])??{};changes[f.key]=value;records.set(r[0],changes);
 }
 if(!records.size)throw careInvalid('Die Tabelle enthält keine geänderten Fachangaben.');
 return parseCareTable({caseId:p.caseId,section:p.section,expectedRevision:p.revision,mutationId,records:[...records].map(([entry,changes])=>({entry,changes}))});
}
export const careTableItem=(c:CareTableCommand,r:CareTableCommand['records'][number],revision:number):CareCommand=>({caseId:c.caseId,section:c.section,mutationId:c.mutationId,expectedRevision:revision,entry:r.entry,changes:r.changes,action:'change'});
