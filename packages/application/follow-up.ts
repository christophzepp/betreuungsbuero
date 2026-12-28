export type FollowUpJob = { id: string; token: string; eventType: string; payload: { caseId: string; revision: number }; attempts: number };
export interface FollowUpJobs {
  claim(): Promise<FollowUpJob | null>;
  finish(id: string, token: string): Promise<boolean>;
  fail(id: string, token: string, code: 'FOLLOW_UP_FAILED' | 'FOLLOW_UP_UNSUPPORTED', permanent: boolean): Promise<boolean>;
}
export interface FollowUpEffects { ensureCaseFolder(caseId: string): Promise<void> }
export function followUpWorker(jobs: FollowUpJobs, effects: FollowUpEffects) {
  let stopping = false, loop: Promise<void> | null = null;
  async function once() {
    const job = await jobs.claim(); if (!job) return false;
    if (!['health.note.changed', 'documentation.changed', 'document.changed', 'case.created', 'case.changed','care.changed','case.finance.changed','case.finance.snapshot','case.finance.bank-synced','case.finance.debt-imported'].includes(job.eventType)) {
      await jobs.fail(job.id, job.token, 'FOLLOW_UP_UNSUPPORTED', true); return true;
    }
    try { await effects.ensureCaseFolder(job.payload.caseId); await jobs.finish(job.id, job.token); }
    catch { await jobs.fail(job.id, job.token, 'FOLLOW_UP_FAILED', false); }
    return true;
  }
  return { once, start() {
    if (loop) return; stopping = false;
    loop = (async () => { while (!stopping) {
      try { if (await once()) continue; } catch { /* Lease and pending job survive database/worker failures. */ }
      await new Promise(resolve => setTimeout(resolve, 250));
    } })();
  }, async stop() { stopping = true; await loop; loop = null; } };
}
