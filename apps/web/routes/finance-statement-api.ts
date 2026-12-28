import {StatementReview} from '@betreuungsbuero/contracts/finance-statement';
import {data,type ActionFunctionArgs} from 'react-router';
import {appContext,financeContext,publicFailure} from '@betreuungsbuero/http-context';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {financeJson} from '../finance-http.ts';
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);try{
 const {body,expectedRevision,mutationId}=await financeJson(request,ctx,8*1024*1024);if(Object.keys(body).filter(k=>k!=='decisions').sort().join(',')!=='entry,text')throw financeInvalid();
 return data(await financeContext(ctx).importStatement(ctx.actor,{...body,caseId:params.caseId!,expectedRevision,mutationId}));
 }catch(error){
  const f=publicFailure(error,ctx);
  if(error instanceof StatementReview)return data({...f.body,review:{incoming:error.incoming,candidates:error.candidates}},
    {status:409,headers:{'Cache-Control':'private, no-store'}});
  return data(f.body,f.status);
 }}
