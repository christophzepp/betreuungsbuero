import type {LoaderFunctionArgs} from 'react-router';
import {appContext,careContext,publicFailure} from '@betreuungsbuero/http-context';
export async function loader({params,context}:LoaderFunctionArgs){const ctx=appContext(context);try{
 return Response.json(await careContext(ctx).attachmentReceipt(ctx.actor,params.caseId!,params.mutationId!));
}catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}}
