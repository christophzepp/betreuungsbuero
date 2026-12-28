import { data, useLoaderData, type LoaderFunctionArgs } from 'react-router';
import { appContext, documentationContext, publicFailure } from '@betreuungsbuero/http-context';
import { FollowUpStatus } from '@betreuungsbuero/ui/follow-up';
export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const ctx = appContext(context), entryId = new URL(request.url).searchParams.get('entry');
  try {
    const status = entryId ? await documentationContext(ctx).status(ctx.actor, params.caseId!, entryId, params.mutationId!)
      : await ctx.notes.status(ctx.actor, params.caseId!, params.mutationId!);
    return data({ caseAccess: true, status, failure: null });
  } catch (error) { const f = publicFailure(error, ctx); return data({ status: null, failure: f.body }, f.status); }
}
export default function MutationPage() {
  const { status, failure } = useLoaderData<typeof loader>();
  return <section><h1>Speicherbestätigung und Folgeauftrag</h1>
    {status ? <><p role="status">Auf dem Server bestätigt · Revision {status.receipt.revision}</p>
      <p>Vorgang: {status.receipt.mutationId}</p><FollowUpStatus job={status.followUp} /></>
      : <p role="alert">{failure?.message} Keine neue Vorgangskennung erzeugen, solange der Ausgang ungeklärt ist.</p>}
    <a href="">Status neu prüfen</a>
  </section>;
}

export { RouteError as ErrorBoundary } from '../route-error.tsx';
