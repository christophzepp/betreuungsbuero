import {data,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careInvalid} from '@betreuungsbuero/contracts/care';
import {careInput} from '../care-http.ts';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
  const query=new URL(request.url).searchParams;
  if([...query.keys()].some(k=>!['entry','cursor'].includes(k)||query.getAll(k).length!==1))throw careInvalid();
  const value=await careContext(ctx).read(ctx.actor,params.caseId!,params.section!,query.get('entry')??'',query.get('cursor')??'0');
  return data(value,{headers:{ETag:`"${value.revision}"`}});
}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
export async function action({request,params,context}:ActionFunctionArgs){const ctx=appContext(context);try{
  return data(await careContext(ctx).change(ctx.actor,await careInput(request,ctx,params.caseId!,params.section!)));
}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
