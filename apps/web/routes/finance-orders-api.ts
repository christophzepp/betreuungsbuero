import {data,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeJson} from '../finance-http.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='after'||q.getAll(k).length!==1))throw financeInvalid();return data(await financeContext(ctx).orders(ctx.actor,params.caseId!,q.get('after')??''));}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 const {body,expectedRevision,mutationId}=await financeJson(request,ctx);if(Object.keys(body).some(k=>!['id','action','account','payments','note','recurrence'].includes(k)))throw financeInvalid();
 const receipt=await financeContext(ctx).order(ctx.actor,{...body,caseId:params.caseId!,expectedRevision,mutationId});
 // The internal send token never leaves the application boundary.
 const {claimToken:_,...publicReceipt}=receipt;return data(publicReceipt);
 }catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
