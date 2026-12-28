import {uuidPattern} from '@betreuungsbuero/contracts';
import {careSection,careDisplay,careReference,careLink,parseCareCommand,type CarePage,type CareReceipt,type CareValue} from '@betreuungsbuero/contracts/care';
import {careFormChanges} from '@betreuungsbuero/contracts/care-form';
import {requireValue} from './model.ts';
import {same} from './draft-state.ts';
import type {DraftOperations} from './draft-controller.ts';
export type CareFields=Record<string,string>;
export type CareTarget={kind:'care';caseId:string;section:string;entryId:string};
type Pending={id:string;revision:number;sequence:number;entry:string;action:'add'|'change';changes:Record<string,CareValue>;values:CareFields};
export type CareDraft={version:4;target:CareTarget;entry:string;revision:number;base:CareFields;values:CareFields;sequence:number;pending:Pending|null;receipt:CareReceipt|null;history:Pending[]};
const keys=(v:object)=>Object.keys(v).sort().join(',');
function entry(value:unknown,section:string,bound:boolean){
  requireValue(typeof value==='string');const spec=careSection(section);
  requireValue(spec.list?(value==='new'||(section==='documentation'?uuidPattern.test(value):careReference(value)||new RegExp(bound?'^(0|[1-9][0-9]{0,8})@[1-9][0-9]{0,9}$':'^(0|[1-9][0-9]{0,8})$').test(value))):value==='');
}
function fields(value:unknown,section:string):CareFields{
  requireValue(value&&typeof value==='object'&&!Array.isArray(value));const allowed=careSection(section).fields;
  for(const [key,v] of Object.entries(value))requireValue(allowed.some(f=>f.key===key)&&typeof v==='string'&&v.length<=100000&&!v.includes('\0'));
  return structuredClone(value) as CareFields;
}
export function careDraftValues(page:CarePage):CareFields{
  return Object.fromEntries(careSection(page.section).fields.flatMap(f=>{const v=page.record?.values[f.key];
    return v!==null&&typeof v==='object'&&(!Array.isArray(v)||v.some(x=>typeof x!=='string'))?[]:[[f.key,careDisplay(v)]];
  }));
}
export function parseCareDraft(value:unknown):CareDraft{
  const w=value as CareDraft;
  requireValue(w&&typeof w==='object'&&keys(w)==='base,entry,history,pending,receipt,revision,sequence,target,values,version'&&w.version===4);
  const t=w.target;requireValue(t&&keys(t)==='caseId,entryId,kind,section'&&t.kind==='care'&&uuidPattern.test(t.caseId));careSection(t.section);
  if(t.entryId.startsWith('new:'))requireValue(careSection(t.section).list&&uuidPattern.test(t.entryId.slice(4)));else entry(t.entryId,t.section,true);
  entry(w.entry,t.section,true);
  if(careReference(t.entryId)||t.section==='documentation'&&!t.entryId.startsWith('new:'))requireValue(w.entry===t.entryId,'Der Entwurf gehört zu einem anderen Eintrag.');
  if(w.entry.includes('@'))requireValue(Number(w.entry.split('@')[1])===w.revision);
  requireValue(Number.isSafeInteger(w.revision)&&w.revision>0&&w.revision<=2147483647&&Number.isSafeInteger(w.sequence)&&w.sequence>=0);
  fields(w.base,t.section);fields(w.values,t.section);
  requireValue(Array.isArray(w.history)&&w.history.length<=8&& (w.pending===null||!!w.pending&&typeof w.pending==='object'));
  for(const p of [...w.history,...(w.pending?[w.pending]:[])]){
    requireValue(p&&keys(p)==='action,changes,entry,id,revision,sequence,values'&&['add','change'].includes(p.action)&&Number.isSafeInteger(p.sequence)&&p.sequence>=0&&p.sequence<=w.sequence);
    parseCareCommand({caseId:t.caseId,section:t.section,entry:p.entry,action:p.action,changes:p.changes,expectedRevision:p.revision,mutationId:p.id});fields(p.values,t.section);
  }
  if(w.pending)requireValue(w.pending.revision===w.revision&&w.pending.entry===w.entry.split('@')[0]);
  requireValue(w.receipt===null||!!w.receipt&&typeof w.receipt==='object');
  if(w.receipt){const r=w.receipt;requireValue(r.operation==='care.change.v1'&&r.status==='committed'&&r.caseId===t.caseId&&r.section===t.section&&uuidPattern.test(r.mutationId)&&r.revision===w.revision&&['add','change'].includes(r.action)&&typeof r.committedAt==='string'&&Number.isFinite(Date.parse(r.committedAt))&&(r.identity===undefined||careReference(`ref:${r.identity}`))&&careLink(r.entry,r.revision,t.section,r.identity)===w.entry);}
  requireValue(JSON.stringify(w).length<=500000,'Dieser Entwurf ist zu groß für die lokale Wiederherstellung. Die sichtbaren Eingaben bleiben erhalten.');return structuredClone(w);
}
export function initialCareDraft(target:CareTarget,revision:number,base:CareFields,current=base):CareDraft{
  return parseCareDraft({version:4,target,entry:target.entryId.startsWith('new:')?'new':target.entryId,revision,base,values:current,sequence:0,pending:null,receipt:null,history:[]});
}
export const careDraftOperations:DraftOperations<CareDraft>={
  unsettled:w=>!!w.pending||!same(w.values,w.base),
  edit:(w,values)=>({...w,values:fields(values,w.target.section),sequence:w.sequence+1}),
  freeze(w){if(w.pending)return w;
    const changes=careFormChanges(w.target.section,w.values,w.base),action=w.entry==='new'?'add':'change';
    const p:Pending={id:crypto.randomUUID(),revision:w.revision,sequence:w.sequence,entry:w.entry.split('@')[0],action,changes,values:structuredClone(w.values)};
    return parseCareDraft({...w,pending:p});
  },
  accept(w,value){const r=value as CareReceipt,p=w.pending!,t=w.target;
    requireValue(p&&r&&r.operation==='care.change.v1'&&r.status==='committed'&&r.caseId===t.caseId&&r.section===t.section&&r.mutationId===p.id&&r.action===p.action&&typeof r.committedAt==='string'&&Number.isFinite(Date.parse(r.committedAt)),'Die Quittung gehört nicht zu diesem Auftrag.');
    entry(r.entry,t.section,false);requireValue(r.entry!=='new'&&(p.action==='add'||r.entry===p.entry));
    requireValue(Number.isSafeInteger(r.revision)&&(t.section==='documentation'?r.revision===(p.action==='add'?1:p.revision+1):r.revision>p.revision));
    requireValue(r.identity===undefined||careReference(`ref:${r.identity}`));
    if(careReference(r.entry)&&r.identity)requireValue(r.entry===`ref:${r.identity}`);
    const resource=careLink(r.entry,r.revision,t.section,r.identity);
    return parseCareDraft({...w,entry:resource,revision:r.revision,base:p.values,values:w.sequence===p.sequence?p.values:w.values,pending:null,receipt:r});
  },
  rebase(w,current){requireValue(w.pending&&w.history.length<8,'Der Entwurfsverlauf ist voll. Bitte zuerst eine Rettungsdatei sichern.');
    // Positional legacy entries may have shifted. They can only be compared at their bound revision.
    requireValue(!w.entry.includes('@')||Number(w.entry.split('@')[1])===current.revision,'Die Liste wurde verändert. Der Entwurf bleibt gesichert; bitte den ursprünglichen Eintrag gesondert zuordnen.');
    const values={...current.values,...Object.fromEntries(Object.entries(w.values).filter(([key,v])=>v!==w.base[key]))};
    return parseCareDraft({...w,revision:current.revision,base:current.values,values,pending:null,receipt:null,history:[...w.history,w.pending]});
  },
};
