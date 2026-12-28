import { Fault } from '@betreuungsbuero/contracts';
import type { ReportSnapshot } from '@betreuungsbuero/contracts/report';
import type { ReportJobs, ReportArtifacts } from './report-ports.ts';
export function reportWorker(jobs: ReportJobs, artifacts: ReportArtifacts, render: (snapshot: ReportSnapshot) => Promise<Buffer>) {
  let stopping = false, loop: Promise<void> | null = null;
  async function once() {
    const job = await jobs.claim(); if (!job) return false;
    try {
      if (job.recipe !== await artifacts.recipe()) throw new Fault(409, 'PDF_RECIPE_CHANGED', 'Die festgehaltene Renderfassung ist nicht verfügbar.');
      const bytes = await render(job.snapshot);
      const manifest = await artifacts.write(job.snapshot, bytes);
      if (job.recipe !== await artifacts.recipe()) throw new Fault(409, 'PDF_RECIPE_CHANGED', 'Die Renderfassung wurde während der Erstellung verändert.');
      await jobs.finish(job.id, job.token, manifest);
    } catch (error) {
      const permanent = error instanceof Fault && error.status < 500;
      await jobs.fail(job.id, job.token, error instanceof Fault ? error.code : 'PDF_WORKER_FAILURE', permanent);
    }
    return true;
  }
  return { once, start() {
    if (loop) return;
    stopping = false;
    loop = (async () => { while (!stopping) {
      try { if (await once()) continue; } catch { /* The durable lease/queue remains authoritative; retry after database recovery. */ }
      await new Promise(resolve => setTimeout(resolve, 250));
    } })();
  }, async stop() { stopping = true; await loop; loop = null; } };
}
