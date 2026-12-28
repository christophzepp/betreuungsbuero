import { data, useLoaderData } from 'react-router';
import type { LoaderFunctionArgs } from 'react-router';
import { resources } from '@betreuungsbuero/resources/server';
import { appContext, publicFailure } from '@betreuungsbuero/http-context';
export async function loader({ params, context, request }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  let catalog;
  try { await ctx.notes.read(ctx.actor, params.caseId!); catalog = await resources.catalog(); }
  catch (error) { const failure = publicFailure(error, ctx); throw data(failure.body, failure.status); }
  const templates = catalog.resources.filter(item => item.kind === 'template').map(({ id, label, url }) => ({ id, label, url }));
  const selected = new URL(request.url).searchParams.get('vorlage');
  if (selected && !templates.some(item => item.id === selected)) throw data({ message: 'Diese Vorlage ist nicht verfügbar.', traceId: ctx.traceId }, 404);
  return { caseAccess: true, templates, selected, caseId:params.caseId };
}
export default function Templates() {
  const { templates, selected, caseId } = useLoaderData<typeof loader>();
  const current = templates.find(item => item.id === selected);
  return <section className="report-page"><h1>Originalvordrucke</h1><p><a href={`/faelle/${caseId}/pdf-ausgaben`}>PDF mit gespeichertem Datenstand erstellen</a></p><p>Wähle einen vorhandenen Vordruck. Die Datei wird erst beim Herunterladen geladen.</p>
    <form method="get"><label htmlFor="vorlage">Vordruck</label><select id="vorlage" name="vorlage" defaultValue={selected ?? templates[0]?.id}>
      {templates.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
    </select><button type="submit">Auswählen</button></form>
    {current && <p><a href={current.url} download>Vordruck herunterladen: {current.label}</a></p>}
  </section>;
}
export { RouteError as ErrorBoundary } from '../route-error.tsx';
