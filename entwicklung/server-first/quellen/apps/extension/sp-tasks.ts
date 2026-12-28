import {spPluginClient} from '@betreuungsbuero/contracts/integration-client';
import {scheduleQuery,scheduleValue,type ScheduleEntry} from '@betreuungsbuero/contracts/scheduling';
import {uuidPattern} from '@betreuungsbuero/contracts/values';

type Task={id:string;projectId:string;title:string;dueDay?:string|null;isDone:boolean};
export type SpApi={
 getTasks():Promise<Task[]>;
 getAllProjects():Promise<{id:string;title:string;isArchived?:boolean}[]>;
 addTask(task:{projectId:string;title:string;dueDay:string|null;isIgnoreShortSyntax:true}):Promise<string>;
 persistDataSynced(data:string,key:string):Promise<void>;
 loadSyncedData(key:string):Promise<string|null|undefined>;
};
type Action='import'|'complete'|'waiting'|'review';
export type Choice={title:string;due:string;action:Action;apply():Promise<void>};
async function digest(...values:unknown[]){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(values)));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
const changed=()=>Error('Aufgaben oder Rechte haben sich geändert. Bitte neu laden.');
export function spTasks(api:SpApi,base:string,token:string,request:typeof fetch=fetch){
 const client=spPluginClient(base,token,request);
 let busy=false;
 async function snapshot(projectId:string,caseId:string,from:string,through:string,after:string){
  const query=scheduleQuery({caseId,kind:'task',from,through,after});
  if(!caseId||!projectId||!(await api.getAllProjects()).some(p=>p.id===projectId&&!p.isArchived))throw changed();
  const c=await client.capabilities();
  if(c.channel!=='sp-plugin'||!Array.isArray(c.scopes)||!c.scopes.includes('schedule:read')
    ||(!c.allCases&&!c.caseIds?.includes(caseId)))throw changed();
  const page=await client.tasks(query);
  if(!Number.isSafeInteger(page.revision)||!Array.isArray(page.entries)||page.entries.length>100||
     (page.next!==null&&(!uuidPattern.test(page.next)||page.next===after)))throw changed();
  const entries:ScheduleEntry[]=page.entries.filter((e:ScheduleEntry)=>{
   const v=scheduleValue(e.value);
   return uuidPattern.test(e.id)&&v.kind==='task'&&v.caseId===caseId&&v.visibility==='public'&&v.status==='open'
    &&!e.deleted&&!e.linkChanged&&['local','synced'].includes(e.syncState)&&!v.recurrence
    &&(!v.endDate||v.endDate>=from&&v.endDate<=through);
  });
  return {entries,revision:page.revision,next:page.next as string|null,
   writable:page.canWrite===true&&c.scopes.includes('schedule:write')};
 }
 async function page(projectId:string,caseId:string,from:string,through:string,after=''){
  const read=()=>snapshot(projectId,caseId,from,through,after);
  const remote=await read(),tasks=await api.getTasks();
  const choices:Choice[]=[];
  for(const entry of remote.entries){
   const {title,endDate:due}=entry.value;
   const key='bb2-'+await digest(new URL(base).origin,caseId,entry.id);
   const signature=await digest(projectId,entry.sourceId,title,due);
   async function state(local:Task[]):Promise<Action>{
    const raw=await api.loadSyncedData(key);
    const matches=local.filter(t=>t.projectId===projectId&&t.title===title&&(t.dueDay||'')===due);
    if(!raw)return matches.length?'review':'import';
    const link=JSON.parse(raw);
    if(!link||link.signature!==signature||!link.id||matches.length!==1||matches[0].id!==link.id)return 'review';
    return matches[0].isDone===true&&entry.canWrite&&remote.writable?'complete':'waiting';
   }
   const action=await state(tasks);
   choices.push({title,due,action,async apply(){
    if(busy||action==='review'||action==='waiting')throw changed();
    busy=true;
    try{
     const now=await read(),current=now.entries.find(e=>e.id===entry.id);
     if(!current||now.revision!==remote.revision||current.sourceId!==entry.sourceId||
        current.value.title!==title||current.value.endDate!==due||await state(await api.getTasks())!==action)throw changed();
     if(action==='import'){
      // Reserve before host mutation. A lost acknowledgement must not cause another import.
      await api.persistDataSynced(JSON.stringify({signature,id:null}),key);
      const id=await api.addTask({projectId,title,dueDay:due||null,isIgnoreShortSyntax:true});
      if(typeof id!=='string'||!id)throw changed();
      await api.persistDataSynced(JSON.stringify({signature,id}),key);
     }else{
      if(!now.writable||!current.canWrite)throw changed();
      await client.saveTask({id:entry.id,sourceId:entry.sourceId,action:'save',mutationId:crypto.randomUUID(),
       expectedRevision:now.revision,value:{...current.value,status:'done'}});
     }
    }finally{busy=false;}
   }});
  }
  return {choices,next:remote.next};
 }
 return {page};
}
