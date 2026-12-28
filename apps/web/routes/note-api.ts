import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
import { patchInput } from '@betreuungsbuero/http-context/patch';
import { appContext, publicFailure } from '@betreuungsbuero/http-context';
export async function loader({ params, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try { return Response.json(await ctx.notes.read(ctx.actor, params.caseId!)); }
  catch (error) { const f = publicFailure(error, ctx); return Response.json(f.body, { status: f.status }); }
}
export async function action({ params, request, context }: ActionFunctionArgs) {
  const ctx = appContext(context);
  try {
    const input = await patchInput(request, ctx, 'note');
    return Response.json(await ctx.notes.change(ctx.actor, { schemaVersion: input.schemaVersion, caseId: params.caseId, mutationId: input.mutationId, expectedRevision: input.expectedRevision, ...input.changes }));
  } catch (error) { const f = publicFailure(error, ctx); return Response.json(f.body, { status: f.status }); }
}
