import {Fault} from '@betreuungsbuero/contracts';
import {caseQuery} from '@betreuungsbuero/contracts/cases';
import {integrationCall,integrationCase,integrationOperations,type IntegrationGrant} from '@betreuungsbuero/contracts/integrations';
import {scheduleCommand,keys} from '@betreuungsbuero/contracts/scheduling';
import {fileCommand} from '@betreuungsbuero/contracts/files';
import {parseCareCommand,careSection} from '@betreuungsbuero/contracts/care';
import {parseFinance} from '@betreuungsbuero/contracts/finance';
import {parseChange} from '@betreuungsbuero/contracts';
import {parseDocumentationChange} from '@betreuungsbuero/contracts/documentation';
import type {AppContext} from '@betreuungsbuero/http-context';
import {casesContext,careContext,financeContext,filesContext,schedulingContext,documentationContext} from '@betreuungsbuero/http-context';
import {identityAuthorize} from './identity-policy.ts';
const only=(v:unknown,allowed:string[],required=allowed)=>{keys(v,allowed,required);};
export const denied=()=>new Fault(403,'WRITE_FORBIDDEN','Schnittstellenfreigabe oder Berechtigung fehlt.');
export async function integrationPermission(ctx:AppContext,g:IntegrationGrant,scope:string,path:string,write=false){
 if(!g.scopes.includes(scope)||!ctx.identity)throw denied();const user=await ctx.identity.user(g.actor);if(!user.active||!user.onlineAllowed)throw denied();identityAuthorize(user,path,write?'POST':'GET');
}
export async function integrationExecute(ctx:AppContext,g:IntegrationGrant,raw:unknown,validateOnly=false):Promise<any>{
 const c=integrationCall(raw),v=c.input,op=c.operation,meta=integrationOperations[op],actor=g.actor;
 const path=op.startsWith('care.')?`/api/v2/cases/${v.caseId}/care/${careSection(v.section).id}`:op.startsWith('files.')?'/api/v2/files':op.startsWith('schedule.')?'/api/v2/scheduling':op.startsWith('finance.')?'/api/v2/cases/finance':op.startsWith('health.')?'/api/v2/cases/health':op.startsWith('documentation.')?'/api/v2/cases/documentation':'/api/v2/cases';
 if(op!=='receipt')await integrationPermission(ctx,g,meta.scope,path,meta.write);
 if(meta.write){const target=v.caseId??v.scope??v.value?.caseId;if(target&&target!=='office'){integrationCase(g,target);if(!(await casesContext(ctx).read(actor,target)).canWrite)throw denied();}if(v.scope&&!(await filesContext(ctx).read(actor,v.scope)).canWrite)throw denied();}
 if(op==='cases.list'){
  const q=caseQuery(new URLSearchParams(v));if(g.allCases)return casesContext(ctx).list(actor,q);
  
  const rows=[];for(const id of g.caseIds){try{const row=await casesContext(ctx).read(actor,id);if((q.state==='all'||q.state==='archived'===!!row.archivedAt)&&(!q.year||row.archivedAt?.startsWith(q.year))&&(!q.q||(row.title+' '+row.fileNumber).toLowerCase().includes(q.q.toLowerCase())))rows.push(row);}catch(e){if(!(e instanceof Fault)||![403,404].includes(e.status))throw e;}}
  rows.sort((a,b)=>a.caseId.localeCompare(b.caseId));const offset=q.cursor?rows.findIndex(r=>r.caseId===q.cursor)+1:0;if(q.cursor&&!offset)throw new Fault(412,'REVISION_CONFLICT','Fallauswahl geändert; Liste erneut lesen.');const items=rows.slice(offset,offset+q.limit);return {items,total:rows.length,next:offset+q.limit<rows.length?items.at(-1)!.caseId:null,canManage:false};
 }
 if(op==='cases.read'){only(v,['caseId']);integrationCase(g,v.caseId);return casesContext(ctx).read(actor,v.caseId);}
 if(['care.read','health.read','finance.read'].includes(op))integrationCase(g,v.caseId);
 if(op==='health.read'){only(v,['caseId']);return ctx.notes.read(actor,v.caseId);}
 if(op==='care.read'){only(v,['caseId','section','entry','cursor'],['caseId','section']);return careContext(ctx).read(actor,v.caseId,v.section,v.entry,v.cursor);}
 if(op==='finance.read'){only(v,['caseId','section','parent','entry','cursor','query'],['caseId','section']);return financeContext(ctx).read(actor,v.caseId,v.section,v.parent,v.entry,v.cursor,v.query);}
 if(op==='files.read'){only(v,['scope','after','view','search','parent'],['scope']);integrationCase(g,v.scope);return filesContext(ctx).read(actor,v.scope,v.after,v.view,v.search,v.parent);}
 if(op==='schedule.read'){integrationCase(g,v.caseId||'office');if(!v.caseId&&!g.allCases)throw denied();const page=await schedulingContext(ctx).read(actor,v);const sources=new Set(page.entries.map(e=>e.sourceId));return {...page,canManage:false,canWrite:page.canWrite&&g.scopes.includes('schedule:write'),sources:page.sources.filter(s=>s.provider==='local'||sources.has(s.id)).map(({account:_,remote:__,...source})=>source),defaults:Object.fromEntries(Object.entries(page.defaults).filter(([,id])=>page.sources.some(s=>s.id===id&&(s.provider==='local'||sources.has(id)))))};}
 if(op==='receipt'){
  only(v,['domain','caseId','mutationId'],['domain','mutationId']);const domain=String(v.domain),scope=domain==='files'?'documents:write':domain==='schedule'?'schedule:write':domain==='finance'?'finance:write':'cases:write';
  await integrationPermission(ctx,g,scope,domain==='files'?'/api/v2/files':domain==='schedule'?'/api/v2/scheduling':'/api/v2/cases/'+domain,true);
  if(['care','health','finance'].includes(domain))integrationCase(g,v.caseId);
  if(domain==='care')return careContext(ctx).receipt(actor,v.caseId,v.mutationId);
  if(domain==='health')return ctx.notes.receipt(actor,v.caseId,v.mutationId);
  if(domain==='finance')return financeContext(ctx).receipt(actor,v.caseId,v.mutationId);
  if(domain==='files'){const r=await filesContext(ctx).receipt(actor,v.mutationId);integrationCase(g,r.scope);return r;}
  if(domain==='schedule'){const r=await schedulingContext(ctx).receipt(actor,v.mutationId);integrationCase(g,(await schedulingContext(ctx).entry(actor,r.id)).value.caseId||'office');return r;}
  throw new Fault(422,'INVALID_INPUT','Quittungsbereich prüfen.');
 }
 let run:()=>Promise<unknown>;
 if(op==='care.change'){const command=parseCareCommand(v);integrationCase(g,command.caseId);run=()=>careContext(ctx).change(actor,command);}
 else if(op==='health.change'){const command=parseChange(v);integrationCase(g,command.caseId);run=()=>ctx.notes.change(actor,command);}
 else if(op==='finance.change'){const command=parseFinance(v);integrationCase(g,command.caseId);run=()=>financeContext(ctx).change(actor,command);}
 else if(op==='documentation.change'){const command=parseDocumentationChange(v);integrationCase(g,command.caseId);run=()=>documentationContext(ctx).change(actor,command);}
 else if(op==='files.change'){const command=fileCommand(v);integrationCase(g,command.scope);if(!['save','remove','restore','favorite','folders','annotation','annotationRemove'].includes(command.action))throw denied();run=()=>filesContext(ctx).change(actor,command);}
 else if(op==='files.reserve'||op==='files.finalize'){only(v,op==='files.reserve'?['scope','id','versionId','spec']:['scope','id','versionId']);integrationCase(g,v.scope);if(g.channel==='mcp')throw denied();run=()=>op==='files.reserve'?filesContext(ctx).reserve(actor,v.scope,v.id,v.versionId,v.spec):filesContext(ctx).finalize(actor,v.scope,v.id,v.versionId);}
 else if(op==='schedule.change'){
  const command=scheduleCommand(v);if(!['save','remove','exception','restore','ack'].includes(command.action))throw denied();
  try{integrationCase(g,(await schedulingContext(ctx).entry(actor,command.id)).value.caseId||'office');}catch(e){if(!(e instanceof Fault)||e.status!==404||command.action!=='save')throw e;}
  if(command.value)integrationCase(g,command.value.caseId||'office');if(command.exception)integrationCase(g,command.exception.caseId||'office');run=()=>schedulingContext(ctx).change(actor,command);
 }else throw new Fault(422,'INVALID_INPUT','Schnittstellenoperation prüfen.');
 if(validateOnly){if(!meta.write)throw denied();return {validated:true};}return run();
}
