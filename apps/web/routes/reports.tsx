import { PageError } from '@betreuungsbuero/ui/page-error';
import { randomUUID } from 'node:crypto';
import { data, redirect, useActionData, useLoaderData, type LoaderFunctionArgs, type ActionFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { targetOptions, type ReportRecord } from '@betreuungsbuero/contracts/report';
import { appContext, reportsContext, publicFailure, readBody, verifyWrite } from '@betreuungsbuero/http-context';
export function meta() { return [{ title: 'Dokumentationsauszug · Technikversuch 0.8' }]; }
export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try {
    const service = reportsContext(ctx), c = await service.access(ctx.actor, params.caseId!);
    const exportId = new URL(request.url).searchParams.get('auszug');
    const record: ReportRecord | null = exportId ? await service.read(ctx.actor, params.caseId!, exportId) : null;
    return data({ caseAccess: true, title: c.title as string, caseId: params.caseId!, csrf: ctx.csrf, exportId: randomUUID(), record, failure: null });
  } catch (error) {
    const failure = publicFailure(error, ctx);
    return data({ title: '', caseId: params.caseId!, csrf: '', exportId: '', record: null, failure }, failure.status);
  }
}
export async function action({ params, request, context }: ActionFunctionArgs) {
  const ctx = appContext(context); let values = { exportId: '', target: '', from: '', to: '' };
  try {
    if (request.method !== 'POST') throw new Fault(405, 'METHOD_NOT_ALLOWED', 'Diese Methode wird nicht unterstützt.');
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) throw new Fault(415, 'CONTENT_TYPE', 'Ungültiges Formularformat.');
    const form = new URLSearchParams(await readBody(request, 4096));
    values = { exportId: form.get('exportId') ?? '', target: form.get('target') ?? '', from: form.get('from') ?? '', to: form.get('to') ?? '' };
    verifyWrite(request, ctx, form.get('csrf'));
    const keys = ['csrf', 'exportId', 'target', 'from', 'to'];
    if ([...form.keys()].some(key => !keys.includes(key)) || keys.some(key => form.getAll(key).length !== 1)) throw new Fault(422, 'INVALID_INPUT', 'Ungültige Formularfelder.');
    await reportsContext(ctx).enqueue(ctx.actor, { ...values, caseId: params.caseId });
    return redirect(`/faelle/${params.caseId}/auszuege?auszug=${values.exportId}`, 303);
  } catch (error) { const failure = publicFailure(error, ctx); return data({ values, failure }, failure.status); }
}
export default function ReportsPage() {
  const loaded = useLoaderData<typeof loader>(), result = useActionData<typeof action>(), { record, caseId } = loaded;
  const failure = result?.failure ?? loaded.failure;
  if (loaded.failure) return <PageError status={loaded.failure.status} message={loaded.failure.body.message} traceId={loaded.failure.body.traceId} path={`/faelle/${caseId}/auszuege`} />;
  const values = result?.values, exportId = values?.exportId || loaded.exportId;
  return <section className="report-page"><p className="eyebrow">Fall · {loaded.title}</p><h1>Dokumentationsauszug</h1>
    <p>Der Auszug enthält die gespeicherten, für das gewählte Berichtsziel freigegebenen Texte. Offene Eingaben zuerst in der Dokumentation speichern. Dies ist kein vollständiger Gerichtsbericht.</p>
    {failure && <aside role="alert"><strong>{failure.body.message}</strong><p>Vorgang: {exportId}</p>
      <a href={`?auszug=${exportId}`}>Stand dieses Auszugs prüfen</a> · <a href={`/faelle/${caseId}/auszuege`}>Neue Auswahl öffnen</a></aside>}
    {record && <aside role="status"><h2>{record.status === 'ready' ? 'PDF auf dem Server bestätigt' : record.status === 'pending' ? 'PDF-Auftrag gespeichert – Erstellung läuft' : 'PDF-Erstellung fehlgeschlagen'}</h2>
      <p>Datenstand: {record.snapshot.capturedAt} · {record.snapshot.entries.length} freigegebene Einträge.</p>
      <p>{targetOptions.find(([key]) => key === record.snapshot.target)?.[1]} · {record.snapshot.from} bis {record.snapshot.to}</p>
      {record.status === 'ready' ? <p><a href={`/api/v2/cases/${caseId}/exports/${record.snapshot.exportId}/pdf`} download>PDF herunterladen</a> · <a href={`/api/v2/cases/${caseId}/exports/${record.snapshot.exportId}/manifest`}>Nachweis herunterladen</a></p>
        : <p><a href={`?auszug=${record.snapshot.exportId}`}>Auftragsstand aktualisieren</a>. Es steht keine bestätigte Datei zum Download bereit. Den Stand erneut prüfen oder eine neue Auswahl öffnen.</p>}
    </aside>}
    <form method="post" key={exportId}>
      <input type="hidden" name="csrf" value={loaded.csrf} /><input type="hidden" name="exportId" value={exportId} />
      <label>Berichtsziel<select name="target" defaultValue={values?.target || 'initial.contact_notes'}>{targetOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Von<input name="from" type="date" required defaultValue={values?.from || ''} /></label>
      <label>Bis<input name="to" type="date" required defaultValue={values?.to || ''} /></label>
      <button>PDF aus Serverstand erstellen</button>
    </form>
    <p><a href={`/faelle/${caseId}/vordrucke`}>Originalvordruck herunterladen</a></p>
    <p><a href={`/faelle/${caseId}/dokumentation/33333333-3333-4333-8333-333333333333`}>Zur Dokumentation</a></p>
  </section>;
}

export { RouteError as ErrorBoundary } from '../route-error.tsx';
