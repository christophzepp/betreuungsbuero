import {careInvalid} from './care.ts';
import type {LegacyCell,LegacyGrid} from './care-legacy-shapes.ts';
export const legacySame=(a:string,b:string)=>a.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'')===b.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ß/g,'ss').replace(/[^a-z0-9]/g,'');
const fields=(pairs:string[][])=>Object.fromEntries(pairs.map(([key,...labels])=>[key,labels]));
export const abilityLabels:Record<string,string>={communication:'Kommunikation und Verständigung',orientation:'Orientierung und Entscheidungsfindung',mobility:'Mobilität',health_selfcare:'Gesundheit und Selbstversorgung',housing_household:'Wohnen und Haushaltsführung',daily_social:'Alltag und soziale Teilhabe',work_education:'Arbeit und Bildung',authorities_law:'Behörden und Recht',finance_assets:'Finanzen und Vermögen'};
export const planningLabels:Record<string,string>={wish:'Wunsch',goal:'Ziel',need:'Bedarf',measure:'Maßnahme',decision:'Entscheidung',review:'Prüfung'};
export const extraCareGrids:Record<string,LegacyGrid[]>={
 planning:[{sheet:'10 - Bedarfe & Wille',header:['ID','Art','Titel'],list:true,labels:{type:planningLabels},json:['links'],fields:fields([
 ['type','Art'],['title','Titel'],['area','Lebensbereich'],['status','Status'],['description','Beschreibung'],['priority','Priorität'],['responsible','Verantwortlich'],['targetDate','Zieldatum'],['reviewDate','Prüftermin / Wiedervorlage'],['source','Quelle'],['progress','Fortschritt (%)'],['favorite','Favorit'],
 ['smart.formulation','SMART-Gesamtformulierung'],['smart.specific','SMART - Spezifisch'],['smart.measurable','SMART - Messbar'],['smart.attractive','SMART - Attraktiv'],['smart.realistic','SMART - Realistisch'],['smart.timeBound','SMART - Terminiert'],['decision.question','Entscheidungsfrage'],['decision.will','Geäußerter Wille'],['decision.options','Erörterte Optionen'],['decision.support','Erforderliche Unterstützung'],['decision.result','Ergebnis'],['decision.reasoning','Begründung'],['decision.decisionDate','Entscheidungsdatum'],['links','Schnellzugriffe (JSON)']])}],
 abilities:[{sheet:'11 - Fähigkeiten & Alltag',header:['Bereich','Fähigkeiten und Ressourcen'],list:true,hintKey:'domain',end:['Gestaltung der Alltagssituation'],labels:{domain:abilityLabels},fields:fields([['domain','Bereich'],['resources','Fähigkeiten und Ressourcen'],['impairments','Beeinträchtigungen und Schwierigkeiten'],['source','Quelle / Grundlage'],['assessedAt','Stand'],['reviewDate','Wiedervorlage am'],['active','Einschätzung aktuell'],['includeInReports','Für Berichte'],['linkedNeedIds','Verknüpfte Bedarfe']])}],
 ...Object.fromEntries([['housing-security','Wohnsicherheit','Barrierefreiheit'],['accessibility','Barrierefreiheit','Aktuelle Probleme'],['housing-problems','Aktuelle Probleme','Unterstützungsformen'],['housing-support','Unterstützungsformen','']].map(([id,anchor,end])=>[id,[{sheet:'12 - Wohnen',header:['Von','Bis','Status','Details'],anchor,list:true,...(end?{end:[end]}:{}),fields:fields([['entryDate','Von'],['endDate','Bis'],['status','Status'],['details','Details'],...(id==='housing-support'?[['forms','Unterstützungsformen']]:[])])}]])),
};
export const verticalCare:Record<string,{sheet:string;start:string;end?:string;fields:Record<string,string>}>={
 'daily-life':{sheet:'11 - Fähigkeiten & Alltag',start:'Gestaltung der Alltagssituation',end:'Wunschäußerung',fields:{summary:'Zusammenfassung des aktuellen Alltags',routine:'Tagesablauf und Routinen',household:'Haushaltsführung',selfCare:'Selbstversorgung',occupation:'Beschäftigung / Tagesstruktur',socialParticipation:'Soziale Teilhabe und Interessen',assistance:'Regelmäßige Unterstützung',source:'Quelle / Grundlage',assessedAt:'Stand',reviewDate:'Wiedervorlage am',includeInReports:'Für Berichte'}},
 'wish-expression':{sheet:'11 - Fähigkeiten & Alltag',start:'Wunschäußerung',fields:{status:'Einschätzung',reason:'Begründung',support:'Erforderliche Unterstützung',communicationMethods:'Kommunikationswege',source:'Quelle / Grundlage',assessedAt:'Stand',reviewDate:'Wiedervorlage am',includeInReports:'Für Berichte'}},
};
export function legacyLabelRow(rows:LegacyCell[][],label:string,start=0,end=rows.length){const matches=rows.flatMap((r,i)=>i>=start&&i<end&&r?.[0]&&legacySame(r[0].text,label)?[i]:[]);if(matches.length!==1)throw careInvalid('Tabellenzeile fehlt oder ist mehrdeutig: '+label);return matches[0];}
export function legacyGridHeader(rows:LegacyCell[][],grid:LegacyGrid){
 const anchor=grid.anchor?legacyLabelRow(rows,grid.anchor):-2;
 const matches=rows.flatMap((r,i)=>(!grid.anchor||i===anchor+1)&&r?.[grid.firstColumn??0]&&legacySame(r[grid.firstColumn??0].text,grid.header[0])&&grid.header.every(label=>r.some(c=>c&&legacySame(c.text,label)))?[i]:[]);
 if(matches.length!==1)throw careInvalid('Die Kopfzeile fehlt oder ist mehrdeutig: '+grid.header.join(', '));return matches[0];
}
export function legacyVerticalRows(rows:LegacyCell[][],layout:typeof verticalCare[string]){const start=legacyLabelRow(rows,layout.start)+1,end=layout.end?legacyLabelRow(rows,layout.end,start):rows.length;return Object.entries(layout.fields).map(([key,label])=>({key,row:legacyLabelRow(rows,label,start,end)}));}
export function legacyNumberedColumns(row:LegacyCell[],label:string){
 const cols=row.flatMap((cell,col)=>cell?.text.startsWith(label+' ')?[{col,text:cell.text}]:[]);
 if(!cols.length||cols.length>100||cols.some((v,i)=>v.text!==label+' '+(i+1)||i>0&&v.col!==cols[i-1].col+1))throw careInvalid('Nummerierte Vorlagenspalten sind unvollständig oder mehrdeutig: '+label);
 return cols.map(v=>v.col);
}
