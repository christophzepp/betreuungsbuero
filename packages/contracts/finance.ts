import type {FinanceQuery,FinanceDocument} from './finance-query.ts';
import {Fault} from './errors.ts';
import {uuidPattern,validDay,maxRevision} from './values.ts';
import {financeSections,type FinanceField} from './finance-fields.ts';
import type {Receipt} from './health-note.ts';
export {financeSections,type FinanceField,type FinanceSection} from './finance-fields.ts';
export const financeInvalid=(message='Bitte die Finanzangaben prüfen.')=>new Fault(422,'INVALID_INPUT',message);
export function financeSection(id:string){const spec=financeSections.find(s=>s.id===id);if(!spec)throw new Fault(404,'NOT_FOUND','Finanzbereich nicht verfügbar.');return spec;}
export type FinanceCommand={caseId:string;mutationId:string;expectedRevision:number;section:string;parent:string;entry:string;action:'add'|'change'|'remove'|'series';changes:Record<string,string|boolean>;reason:string};
export type FinanceReceipt=Receipt & {operation:'finance.change.v1'|'finance.snapshot.v1'|'finance.sync.v1'|'finance.debt-import.v1'|'finance.statement.v1'|'finance.order.v1'|'finance.order-result.v1';entry:string;section:string};
export type FinanceRecord={entry:string;values:Record<string,unknown>;legacyId:string|null;readOnly:boolean;receiptDocumentId?:string};
export type FinancePage={warnings?:string[];payoff?:string;caseId:string;title:string;revision:number;canWrite:boolean;section:string;parent:string;fields:FinanceField[];items:{entry:string;label:string}[];record:FinanceRecord|null;next:string|null;total:number;totals:Record<string,string|null>;query?:FinanceQuery;selectionTotals?:Record<string,string|null>;allCount?:number;receiptChoices?:FinanceDocument[];receiptNext?:string|null};
export const financeTarget=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&(/^(?:0|[1-9][0-9]{0,8})$/.test(v)||/^ref:[0-9a-f-]{36}$/.test(v)&&uuidPattern.test(v.slice(4)));
export function validFinanceValue(f:FinanceField,v:unknown){
 if(f.kind==='flag')return typeof v==='boolean';
 if(typeof v!=='string'||v.length>f.max||v.includes('\0'))return false;
 if(v==='')return !f.required;
 if(f.key==='receiptVersion')return uuidPattern.test(v);
 if(f.kind==='money')return v.trim()===v&& /^-?(?:0|[1-9][0-9]{0,14})\.[0-9]{2}$/.test(v)&&v!=='-0.00';
 if(f.kind==='date')return validDay(v);
 return (!f.choices||f.choices.includes(v))&&(!f.required||!!v.trim());
}
export function parseFinance(value:unknown):FinanceCommand{
 if(!value||typeof value!=='object'||Array.isArray(value))throw financeInvalid();const c=value as FinanceCommand;
 if(Object.keys(c).sort().join(',')!=='action,caseId,changes,entry,expectedRevision,mutationId,parent,reason,section'||!uuidPattern.test(c.caseId)||!uuidPattern.test(c.mutationId)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw financeInvalid();
 const s=financeSection(c.section);
 if(!['add','change','remove','series'].includes(c.action)||(c.action==='add'?c.entry!=='new':!financeTarget(c.entry))||(s.id==='payments'?!financeTarget(c.parent):c.parent!=='')||typeof c.reason!=='string'||c.reason.length>2000||c.reason.includes('\0')||c.action!=='add'&&!c.reason.trim())throw financeInvalid('Für Korrekturen und Wiederholungen ist eine Begründung erforderlich.');
 if(!c.changes||typeof c.changes!=='object'||Array.isArray(c.changes)||Object.keys(c.changes).length>40)throw financeInvalid();
 if(c.action==='series'){if(c.section!=='cash'||Object.keys(c.changes).join(',')!=='through'||!validDay(c.changes.through))throw financeInvalid();}
 else {if(c.action==='remove'&&Object.keys(c.changes).length)throw financeInvalid();for(const [key,v] of Object.entries(c.changes)){const f=s.fields.find(f=>f.key===key);if(!f||!validFinanceValue(f,v))throw financeInvalid(`Ungültige Angabe: ${f?.label??key}.`);}
 if(c.action==='add')for(const f of s.fields)if(f.required&&!Object.hasOwn(c.changes,f.key))throw financeInvalid(`Angabe fehlt: ${f.label}.`);}
 return {...c,caseId:c.caseId.toLowerCase(),mutationId:c.mutationId.toLowerCase()};
}
