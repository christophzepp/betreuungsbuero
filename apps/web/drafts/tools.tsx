import {initialDraft,parseFormDraft,editDraft,freezeDraft,acceptReceipt,rebaseDraft,unsettled,type Target,type Values} from '@betreuungsbuero/offline/draft-state';
import {draftSession,currentDraft,sendDraft} from '@betreuungsbuero/offline/draft-transport';
import {readFields,showFields} from './fields.ts';
import {DraftWorkbench} from './workbench.tsx';
export function DraftTools({formId,target,revision,base,identity}:{identity:{actor:string|null;installationId:string};formId:string;target:Target;revision:number;base:Values}){
 return <DraftWorkbench formId={formId} target={target} identity={identity} initial={current=>initialDraft(target,revision,base,current)} parse={parseFormDraft}
  read={form=>readFields(form,target)} show={showFields} ports={{session:draftSession,current:w=>currentDraft(w.target),send:sendDraft}}
  state={{edit:editDraft,freeze:freezeDraft,accept:acceptReceipt,rebase:(w,c)=>rebaseDraft(w,c.revision,c.values),unsettled}}/>;
}
