import type { LoaderFunctionArgs } from 'react-router';
import { appContext, documentationContext, publicFailure } from '@betreuungsbuero/http-context';
export async function loader({ params, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try { return Response.json(await documentationContext(ctx).receipt(ctx.actor, params.caseId!, params.entryId!, params.mutationId!)); }
  catch (error) { const f = publicFailure(error, ctx); return Response.json(f.body, { status: f.status }); }
}
