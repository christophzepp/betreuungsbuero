import { parseJson } from '@betreuungsbuero/contracts/json';
import { retryAdvice, type RetryAction } from '@betreuungsbuero/contracts/retry';
export class MutationTransferError extends Error {
  public action: RetryAction;
  constructor(public status: number, public retryAfterMs = 0) {
    const advice = retryAdvice(status); super(advice.message); this.action = advice.action;
  }
}
async function request(url: string, init?: RequestInit) {
  try { return await fetch(url, { credentials: 'same-origin', cache: 'no-store', redirect: 'error', ...init }); }
  catch { throw new MutationTransferError(0); }
}
function rejected(response: Response) {
  const header = response.headers.get('retry-after');
  const delay = header && /^\d+$/.test(header) ? Number(header) * 1000 : header ? Date.parse(header) - Date.now() : 1000;
  return new MutationTransferError(response.status, response.status === 429 ? Math.max(1000, Math.min(Number.isFinite(delay) ? delay : 1000, 300000)) : 0);
}
async function json(response: Response) {
  try {
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Not JSON');
    return parseJson(await response.text());
  } catch { throw new MutationTransferError(0); }
}
// At most one write per user action. An uncertain retry first resolves the original receipt.
// A 404 is not proof of rollback: it only permits replaying the identical immutable command.
export async function transmitMutation<R>(input: { url: string; receiptUrl: string; mutationId: string; expectedRevision: number;
  csrf: string; signal?: AbortSignal; method?: 'PATCH' | 'POST'; body: unknown; resolveFirst: boolean; accept: (value: unknown) => R }): Promise<R> {
  const accept = (value: unknown) => { try { return input.accept(value); } catch { throw new MutationTransferError(0); } };
  if (input.resolveFirst) {
    const response = await request(input.receiptUrl, { signal: input.signal });
    if (response.status === 200) return accept(await json(response));
    if (response.status !== 404) throw rejected(response);
    const missing = await json(response) as { code?: string };
    if (missing?.code !== 'RECEIPT_NOT_FOUND') throw rejected(response);
  }
  const response = await request(input.url, { method: input.method ?? 'PATCH', signal: input.signal, headers: { 'Content-Type': 'application/json',
    'If-Match': `"${input.expectedRevision}"`, 'Idempotency-Key': input.mutationId, 'X-CSRF-Token': input.csrf }, body: JSON.stringify(input.body) });
  if (response.status !== 200) throw rejected(response);
  return accept(await json(response));
}
