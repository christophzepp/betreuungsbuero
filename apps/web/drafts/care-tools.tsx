import {careFormValues} from '@betreuungsbuero/contracts/care-form';
import {careSection} from '@betreuungsbuero/contracts/care';
import {initialCareDraft,parseCareDraft,careDraftOperations,type CareTarget,type CareFields} from '@betreuungsbuero/offline/care-draft';
import {careDraftPorts} from '@betreuungsbuero/offline/care-draft-transport';
import {CareDraftRelocation} from './care-relocation.tsx';
import {DraftWorkbench} from './workbench.tsx';
function read(form:HTMLFormElement,section:string):CareFields{return careFormValues(section,new FormData(form));}
function show(form:HTMLFormElement,fields:CareFields){
  for(const f of form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>('[name^="field."]'))f.disabled=!Object.hasOwn(fields,f.name.slice(6));
  for(const [key,value] of Object.entries(fields)){
  const controls=[...form.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].filter(f=>f.name==='field.'+key);
  if(controls.length){for(const f of controls)f.checked=value.split('\n').includes(f.value);continue;}
  const f=form.elements.namedItem('field.'+key);if(!(f instanceof HTMLInputElement||f instanceof HTMLTextAreaElement||f instanceof HTMLSelectElement))continue;
  if(f instanceof HTMLSelectElement&&![...f.options].some(o=>o.value===value))f.add(new Option(`${value} (wiederhergestellt)`,value));f.value=value;
}}
export function CareDraftTools({target,base,revision,identity}:{target:CareTarget;base:CareFields;revision:number;identity:{actor:string|null;installationId:string}}){
 return <DraftWorkbench care formId="care-form" target={target} identity={identity} initial={current=>initialCareDraft(target,revision,base,current)} parse={parseCareDraft}
 read={form=>read(form,target.section)} show={show} ports={careDraftPorts} state={careDraftOperations}
 onStart={()=>{const url=new URL(location.href);if(target.entryId.startsWith('new:'))url.searchParams.set('draft',target.entryId.slice(4));else if(target.entryId)url.searchParams.set('entry',target.entryId);history.replaceState(history.state,'',url);}}
 savedUrl={w=>`/faelle/${target.caseId}/betreuung/${target.section}?entry=${encodeURIComponent(w.entry)}`}
 compare={c=>careSection(target.section).fields.filter(f=>c.work.values[f.key]!==c.conflict!.values[f.key]||c.work.base[f.key]!==c.work.values[f.key]).map(f=><div key={f.key}><h3>{f.label}</h3><p>Basis</p><pre>{c.work.base[f.key]}</pre><p>Eigener Entwurf</p><pre>{c.work.values[f.key]}</pre><p>Serverstand · Revision {c.conflict!.revision}</p><pre>{c.conflict!.values[f.key]}</pre></div>)}
 extra={(c,run)=><CareDraftRelocation controller={c} run={run}/>}/>;
}
