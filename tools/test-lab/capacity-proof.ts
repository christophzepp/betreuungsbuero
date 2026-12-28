import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { cpus, totalmem, platform, release, arch } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { hash, sources } from '../build/files.ts';
import { startTestWorker } from './worker-process.ts';
import { fixture, originalData } from './fixture.ts';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
const output = process.argv[2] || 'test-results/capacity.json';
const identity = () => hash(JSON.stringify(sources(process.cwd())));
const sourceIdentity = identity();
await mkdir(dirname(output), {recursive:true});
const db = await fixture(), service = healthNotes(postgresNotes(db.writerPool));
let worker: Awaited<ReturnType<typeof startTestWorker>> | undefined;
let retries = 0;
const confirmed: {actor:string; caseId:string; mutationId:string; note:string}[] = [];
const lag = monitorEventLoopDelay({ resolution: 10 }); lag.enable();
const readTimes: number[] = [], writeTimes: number[] = [];
const ids = Array.from({ length: 2000 }, () => randomUUID());
const actors = Array.from({ length: 10 }, (_, i) => `synthetic-${i}`);
function summary(values: number[]) {
  const sorted = [...values].sort((a,b) => a-b);
  const q = (p: number) => Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(3));
  return { count: values.length, p50Ms: q(.5), p95Ms: q(.95), p99Ms: q(.99), maxMs: q(1) };
}
try {
  await db.pool.query('TRUNCATE poc_cases CASCADE');
  await db.pool.query('INSERT INTO poc_cases(id,title,data) SELECT id, $2, $3 FROM unnest($1::uuid[]) AS id', [ids, 'Künstlicher Lastfall', originalData]);
  await db.pool.query('INSERT INTO poc_access(actor,case_id,can_write) SELECT a,id,true FROM unnest($1::text[]) a CROSS JOIN unnest($2::uuid[]) id', [actors, ids]);
  for (let i = 0; i < 20; i++) await service.read(actors[0], ids[i]);
  worker = await startTestWorker(db);
  const start = performance.now();
  const attempts = await Promise.allSettled(actors.map(async (actor, user) => {
    for (let step = 0; step < 100; step++) {
      const id = ids[user * 200 + step];
      let now = performance.now(); const view = await service.read(actor, id); readTimes.push(performance.now() - now);
      if (step % 5 === 0) {
        const command = {schemaVersion: 1, caseId: id, expectedRevision: view.revision, mutationId: randomUUID(), note: 'Künstliche Laständerung ' + user + '-' + step};
        now = performance.now();
        for (;;) {
          try {
            const receipt = await service.change(actor, command);
            if (receipt.status !== 'committed' || receipt.revision !== 2 || receipt.mutationId !== command.mutationId) throw new Error('Unconfirmed load mutation');
            confirmed.push({actor, caseId:id, mutationId:command.mutationId, note:command.note});
            break;
          } catch (error) {
            const failure = error as {status?:number; code?:string};
            if (failure?.status !== 429 || failure.code !== 'RATE_LIMITED' || performance.now() - now >= 60000) throw error;
            retries++;
            await sleep(50);
          }
        }
        writeTimes.push(performance.now() - now);
      }
    }
  }));
  const elapsedMs = performance.now() - start;
  const failed = attempts.find(result => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  lag.disable();
  const deadline = performance.now() + 90000;
  for (;;) {
    const jobs = (await db.pool.query('SELECT state, count(*)::int AS n FROM poc_jobs GROUP BY state')).rows;
    if (jobs.some(row => ['failed','unknown'].includes(row.state))) throw new Error('Load follow-up failed');
    if (jobs.length === 1 && jobs[0].state === 'succeeded' && jobs[0].n === 200) break;
    if (performance.now() > deadline) throw new Error('Load follow-up timed out');
    await sleep(100);
  }
  const drainMs = performance.now() - start - elapsedMs;
  await worker.close(); worker = undefined;
  await db.restart();
  const recovered = healthNotes(postgresNotes(db.writerPool));
  for (const {actor, caseId, mutationId, note} of confirmed) {
    const row = await recovered.read(actor, caseId);
    const receipt = await recovered.receipt(actor, caseId, mutationId);
    if (row.revision !== 2 || row.note !== note || receipt.revision !== 2 || receipt.mutationId !== mutationId || receipt.status !== 'committed') throw new Error('Load recovery failed');
  }
  const counts = (await db.pool.query(`SELECT
    (SELECT count(*)::int FROM poc_cases) AS cases, (SELECT count(*)::int FROM poc_cases WHERE revision=2) AS changed,
    (SELECT count(*)::int FROM poc_audit) AS audit, (SELECT count(*)::int FROM poc_receipts) AS receipts,
    (SELECT count(*)::int FROM poc_outbox) AS outbox, (SELECT count(*)::int FROM poc_outbox WHERE state='completed') AS completed,
    (SELECT count(*)::int FROM poc_jobs) AS jobs, (SELECT count(*)::int FROM poc_jobs WHERE state='succeeded') AS succeeded`)).rows[0];
  if (readTimes.length !== 1000 || writeTimes.length !== 200 || counts.cases !== 2000 ||
      [counts.changed,counts.audit,counts.receipts,counts.outbox,counts.completed,counts.jobs,counts.succeeded].some(n => n !== 200)) throw new Error('Load invariants failed');
  const settings = (await db.pool.query("SELECT version(),current_setting('fsync') AS fsync,current_setting('synchronous_commit') AS synchronous_commit,current_setting('full_page_writes') AS full_page_writes")).rows[0];
  if (sourceIdentity !== identity()) throw new Error('Load test sources changed');
  await writeFile(output, JSON.stringify({ generatedAt: new Date().toISOString(), node: process.version, sourceIdentity,
    host: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0].model, cores: cpus().length, totalMemoryBytes: totalmem() },
    sourceSha256: createHash('sha256').update(await readFile(import.meta.filename)).digest('hex'),
    profile: { cases: 2000, concurrentActors: 10, poolConnections: 8, syntheticCaseJsonBytes: Buffer.byteLength(JSON.stringify(originalData)), documents: 0, warmupReads: 20 },
    elapsedMs, drainMs, confirmedWritesAfterRestart: confirmed.length, backpressure: {retries, includedInWriteLatency:true},
    read: summary(readTimes), write: summary(writeTimes), counts, postgres: settings,
    eventLoop: { meanMs: lag.mean / 1e6, p99Ms: lag.percentile(99) / 1e6 }, processRssBytes: process.memoryUsage().rss,
    conclusion: 'Bounded application/PostgreSQL experiment on this host. Excludes HTTP/browser latency, documents, PDF load, cold start and production durability. Not a minimum-hardware or SLO acceptance.',
  }, null, 2) + '\n');
} finally { lag.disable(); try { await worker?.close(); } finally { await db.close(); } }
