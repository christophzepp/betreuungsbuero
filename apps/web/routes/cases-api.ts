import type { LoaderFunctionArgs,ActionFunctionArgs } from 'react-router';
import { appContext,casesContext,publicFailure } from '@betreuungsbuero/http-context';
import { caseQuery } from '@betreuungsbuero/contracts/cases';
import { caseInput } from '../case-http.ts';
export async function loader({request,context}:LoaderFunctionArgs) {
  const ctx=appContext(context);
  try {return Response.json(await casesContext(ctx).list(ctx.actor,caseQuery(new URL(request.url).searchParams)));}
  catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}
}
export async function action({request,context}:ActionFunctionArgs) {
  const ctx=appContext(context);
  try{return Response.json(await casesContext(ctx).create(ctx.actor,await caseInput(request,ctx)));}
  catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}
}
