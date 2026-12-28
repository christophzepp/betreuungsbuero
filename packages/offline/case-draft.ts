import {uuidPattern,maxRevision} from '@betreuungsbuero/contracts/values';
import type {Receipt} from '@betreuungsbuero/contracts';
import {caseFields} from '@betreuungsbuero/contracts/cases';
import {requireValue} from './model.ts';
import {same} from './draft-state.ts';
import type {DraftOperations} from './draft-controller.ts';
export type CaseTarget={kind:'case';caseId:string;create:boolean};
export type CaseFields={title:string;fileNumber:string;archived:boolean};
type Pending={id:string;revision:number;sequence:number;values:CaseFields};
export type CaseDraft={version:5;target:CaseTarget;revision:number;base:CaseFields;values:CaseFields;sequence:number;pending:Pending|null;receipt:Receipt|null;history:Pending[]};
const keys=(value:object)=>Object.keys(value).sort().join(',');
const revision=(value:number)=>Number.isSafeInteger(value)&&value>=0&&value<=maxRevision;
function fields(value:unknown):CaseFields{
 const f=value as CaseFields;requireValue(f&&keys(f)==='archived,fileNumber,title'&&typeof f.archived==='boolean');
 for(const v of [f.title,f.fileNumber])requireValue(typeof v==='string'&&v.length<=10000&&!v.includes('\0'));
 return {title:f.title,fileNumber:f.fileNumber,archived:f.archived};
}
function valid(values:CaseFields){caseFields.parse({title:values.title,fileNumber:values.fileNumber});}
export function parseCaseDraft(value:unknown):CaseDraft{
 const w=value as CaseDraft;requireValue(w&&keys(w)==='base,history,pending,receipt,revision,sequence,target,values,version'&&w.version===5);
 const t=w.target;requireValue(t&&keys(t)==='caseId,create,kind'&&t.kind==='case'&&uuidPattern.test(t.caseId)&&typeof t.create==='boolean');
 requireValue(revision(w.revision)&&(t.create||w.revision>0)&&Number.isSafeInteger(w.sequence)&&w.sequence>=0);
 fields(w.base);fields(w.values);requireValue(Array.isArray(w.history)&&w.history.length<=8&&(w.pending===null||!!w.pending));
 for(const p of [...w.history,...(w.pending?[w.pending]:[])]){
  requireValue(p&&keys(p)==='id,revision,sequence,values'&&uuidPattern.test(p.id)&&revision(p.revision)&&(t.create||p.revision>0)&&Number.isSafeInteger(p.sequence)&&p.sequence>=0&&p.sequence<=w.sequence);
  valid(fields(p.values));if(p.revision===0)requireValue(!p.values.archived);
 }
 if(w.pending)requireValue(w.pending.revision===w.revision);
 requireValue(w.receipt===null||!!w.receipt);
 if(w.receipt){const r=w.receipt;requireValue(r.caseId===t.caseId&&r.status==='committed'&&uuidPattern.test(r.mutationId)&&r.revision===w.revision&&r.revision>0&&typeof r.committedAt==='string'&&Number.isFinite(Date.parse(r.committedAt)));}
 return structuredClone(w);
}
export function initialCaseDraft(target:CaseTarget,revision:number,base:CaseFields,current=base):CaseDraft{return parseCaseDraft({version:5,target,revision,base,values:current,sequence:0,pending:null,receipt:null,history:[]});}
export const caseDraftOperations:DraftOperations<CaseDraft>={
 unsettled:w=>!!w.pending||!same(w.values,w.base),
 edit:(w,v)=>({...w,values:fields(v),sequence:w.sequence+1}),
 freeze(w){if(w.pending)return w;valid(w.values);return parseCaseDraft({...w,pending:{id:crypto.randomUUID(),revision:w.revision,sequence:w.sequence,values:structuredClone(w.values)}});},
 accept(w,value){const p=w.pending,r=value as Receipt;requireValue(p&&r&&r.status==='committed'&&r.caseId===w.target.caseId&&r.mutationId===p.id&&r.revision===p.revision+1,'Die Quittung gehört nicht zu diesem Fallvorgang.');
  return parseCaseDraft({...w,revision:r.revision,base:p.values,values:w.sequence===p.sequence?p.values:w.values,pending:null,receipt:r});
 },
 rebase(w,current){requireValue(w.pending&&w.revision>0&&w.history.length<8,'Die Fallanlage darf nicht auf einen anderen bestehenden Fall übertragen werden. Bitte die Quittung prüfen oder den Entwurf sichern.');
  const v=fields(current.values),values={...v,...Object.fromEntries(Object.entries(w.values).filter(([key,value])=>value!==w.base[key as keyof CaseFields]))};
  return parseCaseDraft({...w,revision:current.revision,base:v,values,pending:null,receipt:null,history:[...w.history,w.pending]});
 }
};
