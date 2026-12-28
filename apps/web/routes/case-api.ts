import type { LoaderFunctionArgs,ActionFunctionArgs } from 'react-router';
import { appContext,casesContext,publicFailure } from '@betreuungsbuero/http-context';
import { caseInput } from '../case-http.ts';
export async function loader({params,context}:LoaderFunctionArgs) {
  const ctx=appContext(context);
  try{return Response.json(await casesContext(ctx).read(ctx.actor,params.caseId!));}
  catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}
}
export async function action({request,params,context}:ActionFunctionArgs) {
  const ctx=appContext(context);
  try{return Response.json(await casesContext(ctx).change(ctx.actor,await caseInput(request,ctx,params.caseId!)));}
  catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}
}
