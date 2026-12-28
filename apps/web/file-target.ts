import type {AppContext} from '@betreuungsbuero/http-context';
import type {FileEntry} from '@betreuungsbuero/contracts/files';
import {esc,hidden,choice,field} from './file-html.ts';
export async function fileScopes(ctx:AppContext,current:string){const page=ctx.cases?await ctx.cases.list(ctx.actor,{q:'',state:'all',year:'',cursor:'',limit:100}):null,options:[string,string][]=[['office','Bürodateien'],...(page?.items??[]).map(c=>[c.caseId,c.title+(c.fileNumber?' · '+c.fileNumber:'')] as [string,string])];if(!options.some(([id])=>id===current)&&current!=='office'){const c=await ctx.cases!.read(ctx.actor,current);options.push([current,c.title]);}return options;}
export async function fileTarget(ctx:AppContext,e:FileEntry,selected=''){
 const id=e.scope==='office'?selected:e.scope,record=id?await ctx.cases!.read(ctx.actor,id):null;let choose='';
 if(e.scope==='office'&&e.canWrite&&!e.deleted){const cases=(await fileScopes(ctx,'office')).filter(([id])=>id!=='office');choose='<form method="get" action="/dateien">'+hidden('scope',e.scope)+hidden('entry',e.id)+choice('target','Zielfall für die geprüfte Übernahme',id,[['','Bitte wählen'],...cases])+'<button>Übernahme für diesen Fall vorbereiten</button></form>';}
 return {id:record?.caseId??'',revision:record?.revision??0,choose,fields:record?'<p>Übernahmeziel: '+esc(record.title)+'</p>'+hidden('targetCaseId',record.caseId)+hidden('expectedCaseRevision',record.revision):'<p>Für die Fachübernahme zuerst einen freigegebenen Zielfall wählen.</p>'};
}

export async function fileFolders(ctx:AppContext,scope:string,current:string){const entries=[];let after='';do{const page=await ctx.files!.read(ctx.actor,scope,after,'folders');entries.push(...page.entries);after=page.next??'';}while(after&&entries.length<1000);const options:[string,string][]=[['','Wurzelordner'],...entries.map(e=>[e.id,e.value.name] as [string,string])];if(current&&!options.some(([id])=>id===current)){const folder=await ctx.files!.entry(ctx.actor,scope,current);options.push([current,folder.value.name]);}return options;}
