import { DraftTools } from '../drafts/tools.tsx';
import { PageError } from '@betreuungsbuero/ui/page-error';
import { FollowUpStatus } from '@betreuungsbuero/ui/follow-up';
import type { FollowUp } from '@betreuungsbuero/contracts/mutation-status';
import { formRevision } from '@betreuungsbuero/contracts/values';
import { randomUUID } from 'node:crypto';
import { data, redirect, useLoaderData, useActionData, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import type { DocumentationFields, DocumentationReceipt, DocumentationView } from '@betreuungsbuero/contracts/documentation';
import { appContext, documentationContext, publicFailure, readBody, verifyWrite } from '@betreuungsbuero/http-context';
import { DocumentationFieldsForm, emptyDocumentation } from '@betreuungsbuero/ui/documentation-form';
export function meta() { return [{ title: 'Dokumentation · Technikversuch 0.8' }]; }
export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  let record: DocumentationView | null = null, receipt: DocumentationReceipt | null = null;
  let followUp: FollowUp | null = null;
  let failure: ReturnType<typeof publicFailure> | null = null;
  try {
    const entries = documentationContext(ctx);
    record = await entries.read(ctx.actor, params.caseId!, params.entryId!);
    const mutation = new URL(request.url).searchParams.get('mutation');
    if (mutation) { const status = await entries.status(ctx.actor, params.caseId!, params.entryId!, mutation); receipt = status.receipt; followUp = status.followUp; }
  } catch (error) { failure = publicFailure(error, ctx); }
  // Return denied loader data so the submitted draft survives an expired session/action failure.
  return data({ draftIdentity: { actor: ctx.actor, installationId: ctx.installationId ?? '' }, caseAccess: !!record && !failure, record, receipt, followUp, failure, csrf: ctx.csrf, caseId: params.caseId!, entryId: params.entryId!, mutationId: randomUUID() }, failure?.status ?? 200);
}
export async function action({ params, request, context }: ActionFunctionArgs) {
  const ctx = appContext(context);
  let fields: DocumentationFields = emptyDocumentation, mutationId = '', revision = '';
  try {
    if (request.method !== 'POST') throw new Fault(405, 'METHOD_NOT_ALLOWED', 'Diese Methode wird nicht unterstützt.');
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) throw new Fault(415, 'CONTENT_TYPE', 'Ungültiges Formularformat.');
    // URL encoding can expand each allowed Unicode character to nine ASCII bytes.
    const form = new URLSearchParams(await readBody(request, 262144));
    fields = { freeDetail: form.get('freeDetail') ?? '', note: form.get('note') ?? '', reportRelevant: form.has('reportRelevant'),
      topicCodes: form.getAll('topicCodes'), reportTargets: form.getAll('reportTargets') };
    mutationId = form.get('mutationId') ?? ''; revision = form.get('revision') ?? '';
    verifyWrite(request, ctx, form.get('csrf'));
    const scalar = ['csrf', 'mutationId', 'revision', 'freeDetail', 'note'];
    if (scalar.some(key => form.getAll(key).length !== 1) || [...form.keys()].some(key => ![...scalar, 'reportRelevant', 'topicCodes', 'reportTargets'].includes(key))
      || form.getAll('reportRelevant').length > 1 || (form.has('reportRelevant') && form.get('reportRelevant') !== 'yes')) throw new Fault(422, 'INVALID_INPUT', 'Ungültige Formularfelder.');
    const receipt = await documentationContext(ctx).change(ctx.actor, { schemaVersion: 1, caseId: params.caseId, entryId: params.entryId,
      mutationId, expectedRevision: formRevision(revision), changes: fields });
    return redirect(`/faelle/${params.caseId}/dokumentation/${params.entryId}?mutation=${receipt.mutationId}`, 303);
  } catch (error) {
    const failure = publicFailure(error, ctx);
    return data({ fields, mutationId, revision, failure, locked: [401, 403, 404, 409, 412, 429, 500, 503].includes(failure.status) }, failure.status);
  }
}
export default function DocumentationEntry() {
  const loaded = useLoaderData<typeof loader>(), result = useActionData<typeof action>();
  const { record, receipt, caseId, entryId, csrf } = loaded;
  const failure = result?.failure ?? loaded.failure;
  const conflict = result?.failure.body.conflict;
  const comparison = conflict && 'fields' in conflict.current ? conflict.current : record;
  if (!record && !result) return <PageError status={failure?.status} message={failure?.body.message} traceId={failure?.body.traceId} path={`/faelle/${caseId}/dokumentation/${entryId}`} />;
  const fields = result?.fields ?? record!.fields, mutationId = result?.mutationId || loaded.mutationId;
  const draftKey = `${caseId}:${entryId}:${mutationId}`, disabled = !record?.canWrite || result?.locked === true || !!loaded.failure;
  return <section><p className="eyebrow">Fall · {record?.title ?? 'Zugriff nicht bestätigt'}</p><h1>Dokumentation bearbeiten</h1>
    {receipt && !failure && !result && <p className="success" role="status">Vorgang auf dem Server bestätigt · Revision {receipt.revision}</p>}
    {receipt && !failure && !result && loaded.followUp && <><FollowUpStatus job={loaded.followUp} /><a href={`/faelle/${caseId}/vorgaenge/${receipt.mutationId}?entry=${entryId}`}>Folgeauftrag prüfen</a></>}
    {failure && <aside role="alert"><strong>{failure.body.message}</strong><p>Vorgang: {mutationId} · Fehlerkennung: {failure.body.traceId}</p>
      {failure.body.retryable && result && <a href={`/faelle/${caseId}/vorgaenge/${encodeURIComponent(mutationId)}?entry=${entryId}`} target="_blank" rel="noreferrer">Quittung in neuem Tab prüfen</a>}
      {failure.status === 412 && comparison && <><h2>Aktueller Serverstand · Revision {comparison.revision}</h2><p>Vorgangstext</p><pre>{comparison.fields.freeDetail}</pre>
        <p>Interne Notiz</p><pre>{comparison.fields.note}</pre><p>Berichtsfreigabe: {comparison.fields.reportRelevant ? 'Ja' : 'Nein'} · Themen: {comparison.fields.topicCodes.join(', ') || 'keine'} · Berichtsziele: {comparison.fields.reportTargets.join(', ') || 'keine'}</p><p>Ihr Entwurf bleibt im Formular. Zum Abgleich den <a href={`/faelle/${caseId}/dokumentation/${entryId}`} target="_blank" rel="noreferrer">Serverstand in einem neuen Tab öffnen</a>.</p></>}
    </aside>}
    {record && <p>Datum: {record.date || 'nicht angegeben'} · Gegenüber: {record.actor || 'nicht angegeben'} · Anlagenverweise: {record.attachmentCount}. Diese Angaben bleiben erhalten.</p>}
    <form method="post" id="documentation-form" data-unsaved={result ? "true" : undefined}>
      <input type="hidden" name="csrf" value={csrf} /><input type="hidden" name="revision" value={result?.revision || record?.revision || ''} /><input type="hidden" name="mutationId" value={mutationId} />
      <DocumentationFieldsForm key={draftKey} fields={fields} draftKey={draftKey} disabled={disabled} />
      <p>Ausgangsversion: {result?.revision || record?.revision}. {record?.canWrite ? '' : 'Dieser Zugang darf nicht schreiben.'}</p>
      <button disabled={disabled}>Dokumentation auf dem Server speichern</button>
    </form>
    {record?.canWrite && !result && !loaded.failure && <DraftTools key={draftKey} formId="documentation-form" identity={loaded.draftIdentity} target={{ caseId, kind: 'documentation', entryId }} revision={record.revision} base={record.fields} />}

    <p><a href="/aussendienst/#dokumentation" target="_blank" rel="noreferrer">Dokumentation für Außendienst vorbereiten</a></p>
    <p><a href={`/faelle/${caseId}/auszuege`} target="_blank" rel="noreferrer">Gespeicherte Dokumentation als PDF ausgeben</a></p>
    <p><a href={`/faelle/${caseId}/gesundheit`}>Zur Gesundheitsnotiz</a></p>
  </section>;
}

export { RouteError as ErrorBoundary } from '../route-error.tsx';
