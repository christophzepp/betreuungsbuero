import {financeQueryKeys} from '@betreuungsbuero/contracts/finance-query';
import {data,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeJson} from '../finance-http.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>!['entry','parent','cursor',...financeQueryKeys].includes(k)||q.getAll(k).length!==1))throw financeInvalid();
 const s=financeContext(ctx),id=params.caseId!,section=params.section!;
 if(section==='debt-import'){if(q.size)throw financeInvalid();return data(await s.debtSources(ctx.actor,id));}
 if(section==='debt-overview'){if([...q.keys()].some(k=>!['cursor','q','year','category','status'].includes(k)))throw financeInvalid();await s.read(ctx.actor,id,'debts');return data(await s.overview(ctx.actor,Object.fromEntries(financeQueryKeys.filter(k=>q.has(k)).map(k=>[k,q.get(k)])),q.get('cursor')??''));}
 const page=await s.read(ctx.actor,params.caseId!,params.section!,q.get('parent')??'',q.get('entry')??'',q.get('cursor')??'0',Object.fromEntries(financeQueryKeys.filter(k=>q.has(k)).map(k=>[k,q.get(k)])));return data(page,{headers:{ETag:`"${page.revision}"`}});
 }catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 const {body,expectedRevision,mutationId}=await financeJson(request,ctx);const s=financeContext(ctx),caseId=params.caseId!,section=params.section!;
 if(section==='debt-import'){if(Object.keys(body).sort().join(',')!=='begin,creditor,day,end,reason')throw financeInvalid();return data(await s.importDebt(ctx.actor,{...body,caseId,expectedRevision,mutationId}));}
 if(section==='assignments'){if(body.action==='preview'&&Object.keys(body).join(',')==='action')return data(await s.assignments(ctx.actor,caseId,expectedRevision));if(body.action!=='confirm'||Object.keys(body).sort().join(',')!=='action,entry,providerAccountKey,reason')throw financeInvalid();return data(await s.assign(ctx.actor,{caseId,expectedRevision,mutationId,entry:body.entry as string,providerAccountKey:body.providerAccountKey as string,reason:body.reason as string}));}
 if(Object.keys(body).sort().join(',')!=='action,changes,entry,parent,reason')throw financeInvalid();return data(await financeContext(ctx).change(ctx.actor,{...body,caseId:params.caseId!,section:params.section!,expectedRevision,mutationId}));
 }catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
