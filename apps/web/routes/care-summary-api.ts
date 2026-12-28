import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
import {summaryQuery} from '@betreuungsbuero/contracts/care-summary';
export async function loader({request,params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 return data(await careContext(ctx).summary(ctx.actor,params.caseId!,summaryQuery(new URL(request.url).searchParams)));
}catch(error){const f=publicFailure(error,ctx);return data(f.body,f.status);}}
