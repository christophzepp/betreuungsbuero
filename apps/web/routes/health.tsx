import { DraftTools } from '../drafts/tools.tsx';
import { PageError } from '@betreuungsbuero/ui/page-error';
import { FollowUpStatus } from '@betreuungsbuero/ui/follow-up';
import { formRevision } from '@betreuungsbuero/contracts/values';
import { randomUUID } from 'node:crypto';
import { data, redirect, useLoaderData, useActionData } from 'react-router';
import type { LoaderFunctionArgs, ActionFunctionArgs } from 'react-router';
import { Fault } from '@betreuungsbuero/contracts';
import { appContext, publicFailure, readBody, verifyWrite } from '@betreuungsbuero/http-context';
import { NativeNote } from '@betreuungsbuero/ui/native-note';
export function meta() { return [{ title: 'Gesundheitsnotiz · Technikversuch 0.8' }]; }
export async function loader({ params, request, context }: LoaderFunctionArgs) {
  const ctx = appContext(context);
  try {
    const record = await ctx.notes.read(ctx.actor, params.caseId!);
    const mutation = new URL(request.url).searchParams.get('mutation');
    const status = mutation ? await ctx.notes.status(ctx.actor, params.caseId!, mutation) : null;
    const receipt = status?.receipt ?? null;
    return { draftIdentity: { actor: ctx.actor, installationId: ctx.installationId ?? '' }, caseAccess: true, record, receipt, followUp: status?.followUp, mutationId: randomUUID(), csrf: ctx.csrf, caseId: params.caseId!, failure: null };
  } catch (error) { const failure = publicFailure(error, ctx); return data({ draftIdentity: { actor: ctx.actor, installationId: ctx.installationId ?? '' }, record: null, receipt: null, followUp: null, mutationId: randomUUID(), csrf: ctx.csrf, caseId: params.caseId!, failure }, failure.status); }
}
export async function action({ params, request, context }: ActionFunctionArgs) {
  const ctx = appContext(context);
  let draft = '', mutationId = '', revision = '';
  try {
    if (request.method !== 'POST') throw new Fault(405, 'METHOD_NOT_ALLOWED', 'Diese Methode wird nicht unterstützt.');
    if (!request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) throw new Fault(415, 'CONTENT_TYPE', 'Ungültiges Formularformat.');
    const form = new URLSearchParams(await readBody(request, 262144));
    draft = (form.get('note') ?? '').slice(0, 8001); mutationId = form.get('mutationId') ?? ''; revision = form.get('revision') ?? '';
    verifyWrite(request, ctx, form.get('csrf'));
    if ([...form.keys()].sort().join(',') !== 'csrf,mutationId,note,revision') throw new Fault(422, 'INVALID_INPUT', 'Ungültige Formularfelder.');
    const receipt = await ctx.notes.change(ctx.actor, { schemaVersion: 1, caseId: params.caseId, mutationId, expectedRevision: formRevision(revision), note: draft });
    return redirect(`/faelle/${params.caseId}/gesundheit?mutation=${receipt.mutationId}`, 303);
  } catch (error) {
    const failure = publicFailure(error, ctx);
    return data({ error: failure.body, draft, mutationId, revision, locked: [401, 403, 409, 412, 429, 500, 503].includes(failure.status) }, failure.status);
  }
}
export default function HealthNote() {
  const { draftIdentity, record, receipt, followUp, mutationId, csrf, caseId, failure } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  if (!record && !result) return <PageError status={failure?.status} message={failure?.body.message} traceId={failure?.body.traceId} path={`/faelle/${caseId}/gesundheit`} />;
  const draftKey = `${caseId}:${result?.mutationId || mutationId}`;
  return <section>
    <p className="eyebrow">Fall · {record?.title ?? 'Zugriff nicht bestätigt'}</p><h1>Gesundheitsnotiz</h1>
    <p>Dieser Versuch bearbeitet ein einzelnes Feld. Weitere Gesundheitsdaten bleiben gespeichert.</p>
    {receipt && !result && <p className="success" role="status">Auf dem Server bestätigt · Revision {receipt.revision}</p>}
    {receipt && !result && followUp && <><FollowUpStatus job={followUp} /><a href={`/faelle/${caseId}/vorgaenge/${receipt.mutationId}`}>Folgeauftrag prüfen</a></>}
    {result && <aside role="alert"><strong>{result.error.message}</strong><p>Vorgang: {result.mutationId} · Fehlerkennung: {result.error.traceId}</p>
      {result.error.current && <><h2>Aktueller Serverstand (Revision {result.error.current.revision})</h2><pre>{result.error.current.note}</pre><p>Der eigene Entwurf steht weiterhin im Formular. Zum Vergleichen können Sie den <a href={`/faelle/${caseId}/gesundheit`} target="_blank" rel="noreferrer">Serverstand in einem neuen Tab öffnen</a>.</p></>}
      {result.error.retryable && <a href={`/faelle/${caseId}/vorgaenge/${encodeURIComponent(result.mutationId)}`} target="_blank" rel="noreferrer">Quittung in neuem Tab prüfen</a>}
    </aside>}
    <p><a href="/aussendienst/">Verschlüsselten Außendienstversuch öffnen</a></p>
    <p><a href={`/faelle/${caseId}/dokumentation`}>Dokumentation öffnen</a></p>
    <form method="post" id="health-form" data-unsaved={result ? "true" : undefined}>
      <input type="hidden" name="csrf" value={csrf} />
      <input type="hidden" name="mutationId" value={result?.mutationId || mutationId} />
      <input type="hidden" name="revision" value={result?.revision || record?.revision} />
      <label htmlFor="note">Notiz</label><NativeNote key={draftKey} draftKey={draftKey} initialNote={result?.draft ?? record?.note ?? ''} readOnly={!record?.canWrite} />
      <p>Ausgangsversion: {result?.revision || record?.revision}. {record?.canWrite ? 'Änderungen werden auf dem Server geprüft.' : 'Dieser Testzugang darf nur lesen.'}</p>
      <button disabled={!record?.canWrite || result?.locked}>Auf dem Server speichern</button>
    </form>
    {record?.canWrite && !result && <DraftTools key={draftKey} formId="health-form" identity={draftIdentity} target={{ caseId, kind: 'health', entryId: null }} revision={record.revision} base={{ note: record.note }} />}

  </section>;
}

export { RouteError as ErrorBoundary } from '../route-error.tsx';
