import {data,type LoaderFunctionArgs} from 'react-router';
import {appContext,communicationContext,publicFailure} from '@betreuungsbuero/http-context';
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{return data(await communicationContext(ctx).receipt(ctx.actor,params.mutationId??''));}catch(e){const f=publicFailure(e,ctx);return data(f.body,f.status);}}
