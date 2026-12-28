import type {LoaderFunctionArgs,ActionFunctionArgs} from 'react-router';
import {appContext,casesContext,officeToday,publicFailure,type AppContext} from '@betreuungsbuero/http-context';
import {warningSummary} from '../scheduling-warnings.ts';
import {caseQuery} from '@betreuungsbuero/contracts/cases';
import {esc} from '../finance-html.ts';
import {caseBatch} from '../case-batch.ts';
import {caseListHtml,caseListBody,caseBatchHtml,type Batch} from '../case-list-html.ts';
async function render(ctx:AppContext,request:Request,batch:Batch|null=null,error:string|null=null,status=200){
 if(!ctx.actor)return caseListHtml('Arbeitsplatz','<p>Bitte melden Sie sich an, um freigegebene Fälle zu öffnen.</p><a href="/">Zur Anmeldung</a>',status,undefined,undefined,ctx.origin);
 const query=caseQuery(new URL(request.url).searchParams),page=await casesContext(ctx).list(ctx.actor,query);
 let warnings='';
 if(ctx.scheduling)try{warnings=warningSummary(await ctx.scheduling.attention(ctx.actor,await officeToday(ctx)),true);}
 catch(e){if(publicFailure(e,ctx).status!==403)warnings='<p role="alert">Fristwarnungen konnten nicht geladen werden. <a href="/organisation">Kalender prüfen</a></p>';}
 return caseListHtml('Fallliste',warnings+(ctx.banking?'<nav><a href="/banking">Banking-Zentrale</a></nav>':'')+caseListBody(page,query,ctx.csrf,batch,error,!!ctx.officeBank),status,ctx.shell,request.method==='GET'&&!new URL(request.url).search?'/start':undefined,ctx.origin);
}
export async function loader({request,context}:LoaderFunctionArgs){const ctx=appContext(context);try{return await render(ctx,request);}catch(error){const f=publicFailure(error,ctx);return caseListHtml('Fallliste prüfen','<p role="alert">'+esc(f.body.message)+'</p>',f.status);}}
export async function action({request,context}:ActionFunctionArgs){const ctx=appContext(context);let batch:Batch|null=null,error:string|null=null,status=200;
 try{caseQuery(new URL(request.url).searchParams);batch=await caseBatch(request,ctx);}catch(e){const f=publicFailure(e,ctx);error=f.body.message;status=f.status;}
 try{return await render(ctx,request,batch,error,status);}catch(e){const f=publicFailure(e,ctx);return caseListHtml('Fallliste prüfen',(batch?caseBatchHtml(batch,ctx.csrf):'')+'<p role="alert">'+esc(f.body.message)+'</p>',f.status);}
}
