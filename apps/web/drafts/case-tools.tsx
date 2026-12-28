import {initialCaseDraft,parseCaseDraft,caseDraftOperations,type CaseTarget,type CaseFields} from '@betreuungsbuero/offline/case-draft';
import {caseDraftPorts} from '@betreuungsbuero/offline/case-draft-transport';
import {DraftWorkbench} from './workbench.tsx';
export function CaseDraftTools({target,revision,base,identity}:{target:CaseTarget;revision:number;base:CaseFields;identity:{actor:string|null;installationId:string}}){
 return <DraftWorkbench formId="case-form" target={target} identity={identity} initial={v=>initialCaseDraft(target,revision,base,v)} parse={parseCaseDraft} state={caseDraftOperations} ports={caseDraftPorts}
  read={form=>{const v=new FormData(form);return {title:String(v.get('title')??''),fileNumber:String(v.get('fileNumber')??''),archived:v.get('archived')==='true'};}}
  show={(form,v)=>{for(const key of ['title','fileNumber','archived'] as const){const input=form.elements.namedItem(key);if(input instanceof HTMLInputElement||input instanceof HTMLSelectElement)input.value=String(v[key]);}}}
  onStart={()=>{if(target.create){const url=new URL(location.href);url.searchParams.set('draft',target.caseId);history.replaceState(history.state,'',url);}}}
  savedUrl={()=>`/faelle/${target.caseId}/uebersicht`}/>;
}
