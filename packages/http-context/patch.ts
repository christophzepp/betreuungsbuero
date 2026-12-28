import { Fault } from '@betreuungsbuero/contracts';
import { parseJson } from '@betreuungsbuero/contracts/json';
import { notePatch, documentationPatch } from '@betreuungsbuero/contracts/definitions';
import { readBody, verifyWrite, type AppContext } from './context.ts';
export async function patchInput(request: Request, ctx: AppContext, kind: 'note' | 'documentation') {
  verifyWrite(request, ctx, request.headers.get('x-csrf-token'));
  if (request.method !== 'PATCH') throw new Fault(405, 'METHOD_NOT_ALLOWED', 'Diese Methode wird nicht unterstützt.');
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new Fault(415, 'CONTENT_TYPE', 'JSON erforderlich.');
  const match = request.headers.get('if-match');
  if (!match) throw new Fault(428, 'REVISION_REQUIRED', 'Die Ausgangsversion fehlt.');
  if (!/^"[1-9]\d*"$/.test(match) || !Number.isSafeInteger(Number(match.slice(1, -1)))) throw new Fault(422, 'INVALID_REVISION', 'Ungültige Ausgangsversion.');
  const value = parseJson(await readBody(request, kind === 'note' ? 65536 : 262144));
  let body;
  try { body = (kind === 'note' ? notePatch : documentationPatch).parse(value); }
  catch { throw new Fault(422, 'INVALID_INPUT', 'Ungültige Änderungsfelder.'); }
  return { schemaVersion: body.schemaVersion, changes: body.changes, mutationId: request.headers.get('idempotency-key'), expectedRevision: Number(match.slice(1, -1)) };
}
