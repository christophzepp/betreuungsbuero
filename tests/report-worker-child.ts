import { Pool } from 'pg';
import { reportJobs } from '@betreuungsbuero/persistence/report-jobs';
import { reportArtifacts, renderReport } from '@betreuungsbuero/pdf/artifacts';
import { reportWorker } from '@betreuungsbuero/application/report-worker';
process.once('message', async (input: { options: ConstructorParameters<typeof Pool>[0]; directory: string; stopAt: 'claim' | 'file' | 'none' }) => {
  const pool = new Pool(input.options), jobs = reportJobs(pool), artifacts = reportArtifacts(input.directory);
  const pause = () => new Promise<never>(() => { setInterval(() => {}, 1000); });
  const worker = reportWorker(jobs, { ...artifacts, async write(snapshot, bytes) {
    const manifest = await artifacts.write(snapshot, bytes);
    if (input.stopAt === 'file') { process.send?.('file-written'); await pause(); }
    return manifest;
  } }, async snapshot => {
    if (input.stopAt === 'claim') { process.send?.('claimed'); await pause(); }
    return renderReport(snapshot);
  });
  try { await worker.once(); process.send?.('done'); } finally { await pool.end(); process.disconnect(); }
});
