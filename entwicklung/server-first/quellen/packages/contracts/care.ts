import {careSections,careLinkedSections,careReportIds} from './care-catalogue.ts';
export {careSections,careAreas,carePlanningModules,careLinkedSections} from './care-catalogue.ts';
import {Fault} from './errors.ts';
import {uuidPattern,validDay,maxRevision} from './values.ts';
import type {Receipt} from './health-note.ts';
import type {CareField,CareSection,CareValue} from './care-fields.ts';
export type {CareField,CareSection,CareValue} from './care-fields.ts';
export const isCareReport=(section:string)=>careReportIds.includes(section);
export type CareProposal={key:string;value:string;source:string;protected:boolean;tooLong:boolean};
export function careSection(id:string):CareSection {const s=careSections.find(s=>s.id===id);if(!s)throw new Fault(404,'NOT_FOUND','Dieser Fachbereich ist nicht vorhanden.');return s;}
export type CareCommand={caseId:string;mutationId:string;expectedRevision:number;section:string;entry:string;action:'change'|'add'|'remove'|'copy'|'import'|'need'|'prefill'|'link';changes:Record<string,CareValue>};
export type CareReceipt=Receipt & {operation:'care.change.v1';action:CareCommand['action'];section:string;entry:string;identity?:string;result?:{section:string;entry:string;identity:string}};
export type CareRecord={entry:string;legacyId:string|null;identity?:string;readOnlyReason?:string;values:Record<string,unknown>;origins:Record<string,{source:string}>;extraFields:number};
export type CarePage={legacyCaseId?:string;caseId:string;title:string;revision:number;canWrite:boolean;section:string;items:{entry:string;label:string}[];total:number;next:string|null;record:CareRecord|null;proposals?:CareProposal[];proposalToken?:string;proposalError?:string;reportSources?:{id:string;label:string}[];periodProposal?:{from:string;to:string;reason:string};linkedEntries?:{section:string;entry:string;label:string;available:boolean}[];totals?:{income:string|null;expenses:string|null;available:string|null}};
export type CareHistory={revision:number;at:string;actor:string;action:string;entry:string;source:string;changes:Record<string,{before:unknown;after:unknown}>};
export function careInvalid(message='Bitte die Angaben prüfen.'){return new Fault(422,'INVALID_INPUT',message);}
export function validCareValue(f:CareField,v:unknown):v is CareValue {
  if(f.kind==='flag')return typeof v==='boolean';
  if(f.kind==='integer')return Number.isSafeInteger(v)&&Number(v)>=0&&Number(v)<=100000;
  if(f.kind==='modules')return Array.isArray(v)&&v.length<=f.choices!.length&&v.every(x=>typeof x==='string'&&f.choices!.includes(x))&&new Set(v).size===v.length;
  if(f.kind==='list')return Array.isArray(v)&&v.length<=100&&v.every(x=>typeof x==='string'&&x.length<=500&&!!x.trim()&&!x.includes('\0'))&&new Set(v).size===v.length;
  if(typeof v!=='string'||v.length>f.max||v.includes('\0'))return false;
  if(f.kind==='date')return v===''||validDay(v);
  if(f.kind==='money')return v===''||/^-?(?:0|[1-9][0-9]{0,14})\.[0-9]{2}$/.test(v);
  return !f.choices||v===''||f.choices.includes(v);
}
export function parseCareCommand(value:unknown):CareCommand {
  if(!value||typeof value!=='object'||Array.isArray(value))throw careInvalid();
  const v=value as CareCommand;
  if(Object.keys(v).sort().join(',')!=='action,caseId,changes,entry,expectedRevision,mutationId,section'||!uuidPattern.test(v.caseId)||!uuidPattern.test(v.mutationId)||!Number.isSafeInteger(v.expectedRevision)||v.expectedRevision<1||v.expectedRevision>maxRevision)throw careInvalid();
  const spec=careSection(v.section);
  if(!['add','change','remove','copy','import','need','prefill','link'].includes(v.action)||typeof v.entry!=='string'||!(spec.list?(v.action==='add'?v.entry==='new':(spec.id==='documentation'?uuidPattern.test(v.entry):(/^(?:0|[1-9][0-9]{0,8})$/.test(v.entry)||careReference(v.entry)))):v.entry===''&&(v.action==='change'||v.action==='prefill'&&isCareReport(v.section))))throw careInvalid();
  if(!v.changes||typeof v.changes!=='object'||Array.isArray(v.changes)||Object.keys(v.changes).length>100||['remove','copy','import','need'].includes(v.action)&&Object.keys(v.changes).length)throw careInvalid();
  if(v.action==='copy'&&spec.id!=='planning'||v.action==='import'&&spec.id!=='benefits'||v.action==='need'&&spec.id!=='abilities')throw careInvalid();
  if(v.action==='link'){if(v.section!=='planning'||Object.keys(v.changes).join(',')!=='targetSection'||typeof v.changes.targetSection!=='string'||!Object.hasOwn(careLinkedSections,v.changes.targetSection))throw careInvalid();return {...v,caseId:v.caseId.toLowerCase(),mutationId:v.mutationId.toLowerCase()};}
  if(v.action==='prefill'){if(!isCareReport(v.section)||Object.keys(v.changes).join(',')!=='previewHash'||typeof v.changes.previewHash!=='string'||!/^[a-f0-9]{64}$/.test(v.changes.previewHash))throw careInvalid();return {...v,caseId:v.caseId.toLowerCase(),mutationId:v.mutationId.toLowerCase()};}
  for(const [key,x] of Object.entries(v.changes)){const f=spec.fields.find(f=>f.key===key);if(!f||!validCareValue(f,x))throw careInvalid(`Ungültige Angabe: ${f?.label??key}.`);}
  return {...v,caseId:v.caseId.toLowerCase(),mutationId:v.mutationId.toLowerCase()};
}
export function careOffset(value:string){if(!/^(?:0|[1-9][0-9]{0,8})$/.test(value))throw careInvalid();return Number(value);}
export function careDisplay(value:unknown):string {return value===null||value===undefined?'':Array.isArray(value)?value.join('\n'):typeof value==='object'?'[Historischer strukturierter Wert – bleibt unverändert]':String(value);}

export function careOriginLabel(source:string){if(source==='manual')return 'Manuell festgelegt';if(source.startsWith('income:'))return 'Lebensunterhalt';if(source.startsWith('care:'))return careSections.find(s=>s.id===source.split(':')[1])?.label??'Betreuungsbereich';return ({stammdaten:'Stammdaten',gesundheit:'Gesundheit',versicherung:'Versicherung',wohnen:'Wohnen',aufgabenkreise:'Aufgabenkreise'} as Record<string,string>)[source]??'Vorbelegung';}

export const careReference=(entry:string)=>typeof entry==='string'&&entry.startsWith('ref:')&&entry===entry.toLowerCase()&&uuidPattern.test(entry.slice(4));
export function careLink(entry:string,revision:number,section:string,identity?:string){return entry===''||entry==='new'||section==='documentation'||!careSection(section).list?entry:identity&&careReference(`ref:${identity}`)?`ref:${identity}`:careReference(entry)?entry:`${entry}@${revision}`;}
