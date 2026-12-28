import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
  return data(await careContext(ctx).receipt(ctx.actor,params.caseId!,params.mutationId!));
}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
