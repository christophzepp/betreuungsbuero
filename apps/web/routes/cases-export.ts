import type { LoaderFunctionArgs } from 'react-router';
import { appContext,casesContext,publicFailure } from '@betreuungsbuero/http-context';
import { caseQuery } from '@betreuungsbuero/contracts/cases';
export async function loader({request,context}:LoaderFunctionArgs) {
  const ctx=appContext(context);
  try {const page=await casesContext(ctx).list(ctx.actor,caseQuery(new URL(request.url).searchParams));
    return Response.json(page,{headers:{'Content-Disposition':'attachment; filename="fallliste.json"'}});}
  catch(error){const f=publicFailure(error,ctx);return Response.json(f.body,{status:f.status});}
}
