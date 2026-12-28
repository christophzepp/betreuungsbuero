import {careInvalid,careSection,validCareValue,type CarePage,type CareValue} from './care.ts';
import type {LegacyWorkbook} from './care-legacy-table.ts';
import {careWorkbookSections} from './care-legacy-export.ts';
import {uuidPattern} from './values.ts';
import {parseCareTable,type CareTableCommand} from './care-table.ts';
import {parseJson} from './json.ts';

export const careProofEntry=(page:CarePage)=>page.record!.identity?'ref:'+page.record!.identity:page.record!.entry;

/** The proof sheet edits one existing section. The styled sheets are not a second source of changes. */
export function careWorkbookProofChanges(book:LegacyWorkbook,pages:CarePage[],mutationId:string):CareTableCommand {
  const page=pages[0],sheets=book.sheets.filter(s=>s.name==='Exportnachweis');
  if(!page||!careWorkbookSections.includes(page.section)||sheets.length!==1)throw careInvalid('Ein aktueller Export mit genau einem Blatt „Exportnachweis“ ist erforderlich.');
  const rows=Array.from(sheets[0].rows,source=>{
    const row=source??[];
    if(row.length>5||row.some(c=>c&&c.kind!=='text'))throw careInvalid('Im Nachweisblatt sind nur Textzellen erlaubt. Formeln werden nicht übernommen.');
    return Array.from({length:5},(_,i)=>row[i]?.text??'');
  });
  const matches=(index:number,values:string[])=>JSON.stringify(rows[index])===JSON.stringify([...values,...Array(5-values.length).fill('')]);
  if(!matches(0,['Betreuungsbüro – Exportnachweis','care-original-workbook.v1'])||!matches(1,['Fallkennung',page.caseId])||!matches(2,['Revision',String(page.revision)])||!matches(6,['Abschnitt','Eintrag','Feld','Teil','JSON'])||rows[3]?.[0]!=='Fall'||rows[4]?.[0]!=='Umfang'||rows[5]?.[0]!=='Angaben')throw careInvalid('Fallkennung, Revision und Aufbau müssen zum aktuellen Export gehören. Bitte erneut exportieren.');
  const groups=new Map<string,{section:string;entry:string;field:string;pieces:Map<number,string>;length:number}>();
  for(const row of rows.slice(7)){
    if(row.every(v=>v===''))continue;
    const [section,entry,field,part,json]=row;
    if(!careWorkbookSections.includes(section)||!careSection(section).fields.some(f=>f.key===field)||!(/^[1-9][0-9]{0,2}$/.test(part))||!json||json.length>32767)throw careInvalid('Unbekannter Abschnitt, Feldname oder ungültiger JSON-Teil im Nachweisblatt.');
    const spec=careSection(section);
    if(!(spec.list?(section==='documentation'?uuidPattern.test(entry):/^(?:0|[1-9][0-9]{0,8}|ref:[a-f0-9-]{36})$/.test(entry)):entry===''))throw careInvalid('Ungültige Eintragskennung im Nachweisblatt.');
    const key=JSON.stringify([section,entry,field]),group=groups.get(key)??{section,entry,field,pieces:new Map<number,string>(),length:0};
    if(group.pieces.has(Number(part)))throw careInvalid('Ein JSON-Teil ist doppelt vorhanden.');
    group.length+=json.length;if(group.length>1024*1024)throw careInvalid('Ein Nachweiswert ist zu groß.');
    group.pieces.set(Number(part),json);groups.set(key,group);
  }
  const values=new Map<string,Map<string,unknown>>();
  for(const group of groups.values()){
    const parts=[...group.pieces].sort(([a],[b])=>a-b);
    if(parts.some(([part],i)=>part!==i+1))throw careInvalid('Die JSON-Teile müssen bei 1 beginnen und lückenlos sein.');
    let value:unknown;try{value=parseJson(parts.map(([,s])=>s).join(''));}catch{throw careInvalid('Ein Nachweiswert enthält ungültiges JSON.');}
    if(group.section!==page.section)continue;
    const record=values.get(group.entry)??new Map<string,unknown>();record.set(group.field,value);values.set(group.entry,record);
  }
  const entries=pages.map(p=>{
    if(p.caseId!==page.caseId||p.section!==page.section||p.revision!==page.revision||!p.record)throw careInvalid('Der Fall wurde während der Prüfung geändert.');
    return careProofEntry(p);
  });
  if(new Set(entries).size!==pages.length||values.size!==pages.length||entries.some(entry=>!values.has(entry)))throw careInvalid('Eintragskennungen stimmen nicht überein. Einträge bitte im Fachformular anlegen oder entfernen.');
  const records:CareTableCommand['records']=[],spec=careSection(page.section);
  for(const p of pages){
    const entry=careProofEntry(p),record=values.get(entry)!,original=p.record!.values,changes:Record<string,CareValue>={};
    if(record.size!==Object.keys(original).length||Object.keys(original).some(key=>!record.has(key)))throw careInvalid('Felder fehlen oder wurden ergänzt. Feldnamen und Eintragskennungen bitte unverändert lassen.');
    for(const [key,value] of record){
      if(JSON.stringify(value)===JSON.stringify(original[key]))continue;
      const field=spec.fields.find(f=>f.key===key);
      if(!field||!validCareValue(field,value))throw careInvalid('Ungültiger Nachweiswert: '+(field?.label??key));
      changes[key]=value;
    }
    if(Object.keys(changes).length)records.push({entry,changes});
  }
  if(!records.length)throw careInvalid('Das Nachweisblatt enthält keine geänderten Angaben für diesen Abschnitt.');
  return parseCareTable({caseId:page.caseId,section:page.section,expectedRevision:page.revision,mutationId,records});
}
