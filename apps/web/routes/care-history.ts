import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {careInvalid} from '@betreuungsbuero/contracts/care';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
  const q=new URL(request.url).searchParams;if([...q.keys()].some(k=>k!=='before'||q.getAll(k).length!==1))throw careInvalid();
  return data(await careContext(ctx).history(ctx.actor,params.caseId!,params.section!,q.get('before')??'0'));
}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
