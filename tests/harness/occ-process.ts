import express from 'express';
import { startServer } from '@betreuungsbuero/server/server';
import { healthNotes } from '@betreuungsbuero/application/health-note';
import { documentationEntries } from '@betreuungsbuero/application/documentation';
import { legacyAdapters } from '@betreuungsbuero/application/legacy-adapter';
import { postgresNotes } from '@betreuungsbuero/persistence/postgres-note';
import { postgresDocumentation } from '@betreuungsbuero/persistence/postgres-documentation';
import { publicFailure, type AppContext } from '@betreuungsbuero/http-context';
import { drainingPool } from '../../tools/test-lab/draining-pool.ts';
import type { PoolConfig } from 'pg';
// Separate OS process and login identity, one shared isolated database. Never shipped in runtime.
process.once('message', async (input: { options: PoolConfig; actor: string }) => {
  const managed = drainingPool(input.options), notes = healthNotes(postgresNotes(managed.pool)), documentation = documentationEntries(postgresDocumentation(managed.pool));
  const legacy = legacyAdapters(notes, documentation), holds = new Map<string, () => void>();
  async function delay<T>(token: string, value: T): Promise<T> {
    await new Promise<void>(resolve => { holds.set(token, resolve); process.send?.({ held: token }); });
    holds.delete(token); return value;
  }
  const app = await startServer(notes, 0, documentation, undefined, undefined, {
    authenticate: req => req.headers['x-test-auth'] === 'ap07' ? { actor: input.actor, csrf: 'test-csrf' } : undefined,
    configure(app) {
      app.use((req, res, next) => {
        const token = req.headers['x-test-delay'];
        if (typeof token === 'string') {
          const ctx = res.locals.poc as AppContext;
          ctx.notes = { ...notes, read: async (...args) => delay(token, await notes.read(...args)), change: async (...args) => delay(token, await notes.change(...args)) };
        }
        next();
      });
      app.patch('/api/cases/:caseId/stammdaten', (_req, res) => res.status(200).json({ unsafeLegacyHandlerReached: true }));
      app.post('/_compat/:caseId/note', express.json(), async (req, res) => {
        try {
          const receipt = await legacy.health(input.actor, { caseId: req.params.caseId, mutationId: String(req.headers['idempotency-key']),
            expectedRevision: req.headers['if-match'] ? Number(String(req.headers['if-match']).slice(1, -1)) : null as unknown as number }, req.body);
          res.json(receipt);
        } catch (error) { const f = publicFailure(error, res.locals.poc); res.status(f.status).json(f.body); }
      });
      app.post('/_unsafe/:caseId/note', async (req, res) => {
        try { await managed.pool.query("UPDATE poc_cases SET data=jsonb_set(data,'{healthInfo,notes}','\"bypassed\"') WHERE id=$1", [req.params.caseId]); res.json({ bypassed: true }); }
        catch (error) { res.status(403).json({ code: (error as { code: string }).code }); }
      });
    },
  });
  process.on('message', async (message: { release?: string; stop?: boolean }) => {
    if (message.release) holds.get(message.release)?.();
    if (message.stop) { for (const release of holds.values()) release(); await app.close(); await managed.close(); process.disconnect(); }
  });
  process.send?.({ origin: app.origin, pid: process.pid, actor: input.actor });
});
