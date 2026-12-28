import { followUpJobs } from '@betreuungsbuero/persistence/follow-up';
import { caseFolders } from '@betreuungsbuero/persistence/case-folders';
import { drainingPool } from '../../tools/test-lab/draining-pool.ts';
import type { PoolConfig } from 'pg';
process.once('message', async (input: { options: PoolConfig; root: string; hold: boolean }) => {
  const db = drainingPool(input.options), jobs = followUpJobs(db.pool, 1000);
  try {
    const job = await jobs.claim(); if (!job) throw new Error('No queued job');
    await caseFolders(input.root).ensureCaseFolder(job.payload.caseId);
    if (input.hold) { process.send?.({ phase: 'effect-durable', id: job.id, token: job.token }); return; }
    const completed = await jobs.finish(job.id, job.token);
    await db.close(); process.send?.({ phase: 'completed', id: job.id, completed }); process.disconnect();
  } catch { await db.close(); process.send?.({ phase: 'failed' }); process.disconnect(); process.exitCode = 1; }
});
