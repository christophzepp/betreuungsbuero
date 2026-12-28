import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { patchInput } from '@betreuungsbuero/http-context/patch';
import { appContext, documentationContext, publicFailure } from '@betreuungsbuero/http-context';
export async function loader({ params, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try { return Response.json(await documentationContext(ctx).read(ctx.actor, params.caseId!, params.entryId!)); }
  catch (error) { const f = publicFailure(error, ctx); return Response.json(f.body, { status: f.status }); }
}
export async function action({ params, request, context }: ActionFunctionArgs) {
  const ctx = appContext(context);
  try {
    const input = await patchInput(request, ctx, 'documentation');
    return Response.json(await documentationContext(ctx).change(ctx.actor, { ...input, caseId: params.caseId, entryId: params.entryId }));
  } catch (error) { const f = publicFailure(error, ctx); return Response.json(f.body, { status: f.status }); }
}
