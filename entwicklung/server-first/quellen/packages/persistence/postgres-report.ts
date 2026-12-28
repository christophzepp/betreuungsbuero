import {databaseFault} from './occ.ts';
import {assertDurability} from './postgres-durability.ts';
import { requireCaseGrant } from '@betreuungsbuero/application/access';
import type { Pool, PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { Fault } from '@betreuungsbuero/contracts';
import { targetOptions, type ReportRecord, type ReportRequest, type ReportSnapshot } from '@betreuungsbuero/contracts/report';
import { selectReportEntries } from '@betreuungsbuero/domain/report-selection';
async function access(db: Pool | PoolClient, actor: string, caseId: string) {
  const grant = await db.query('SELECT * FROM public.poc_lock_grant($1,$2)', [actor, caseId]);
  requireCaseGrant(grant.rows[0]);
  const { rows } = await db.query('SELECT c.title,c.revision FROM poc_cases c JOIN poc_access a ON a.case_id=c.id WHERE c.id=$1 AND a.actor=$2', [caseId, actor]);
  requireCaseGrant(rows[0]);
  return rows[0];
}
export function postgresReports(pool: Pool) {
  return {
    async quarantine(actor: string, caseId: string, exportId: string) {
      await pool.query(`UPDATE poc_report_exports e SET status='failed',failure='DOCUMENT_INTEGRITY'
        FROM poc_access a WHERE e.id=$1 AND e.case_id=$2 AND a.case_id=e.case_id AND a.actor=$3 AND e.status='ready'`, [exportId,caseId,actor]);
    },
    access: (actor: string, caseId: string) => access(pool, actor, caseId),
    async reserve(actor: string, request: ReportRequest, recipe: string | null = null): Promise<{ record: ReportRecord; created: boolean }> {
      const db = await pool.connect();
      try {
        await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await db.query("SET LOCAL lock_timeout='5s'");
        await db.query('SET LOCAL synchronous_commit=on');
        await assertDurability(db);
        const c = await access(db, actor, request.caseId);
        const fingerprint = createHash('sha256').update(JSON.stringify([actor, request])).digest('hex');
        const existing = await db.query('SELECT * FROM poc_report_exports WHERE id=$1', [request.exportId]);
        if (existing.rows[0]) {
          const old = existing.rows[0];
          if (old.fingerprint !== fingerprint) throw new Fault(409, 'EXPORT_KEY_REUSED', 'Diese Auszugskennung gehört zu einer anderen Auswahl. Bitte die Auszugsseite neu öffnen.');
          await db.query('COMMIT'); return { record: old, created: false };
        }
        const { rows } = await db.query('SELECT id,revision,data FROM poc_documentation WHERE case_id=$1 AND care_removed_at IS NULL ORDER BY id LIMIT 1001', [request.caseId]);
        const entries = selectReportEntries(rows, request);
        const clock = await db.query('SELECT transaction_timestamp() AS now');
        const snapshot: ReportSnapshot = { schemaVersion: 1, ...request, title: c.title, targetLabel: targetOptions.find(([key]) => key === request.target)![1], caseRevision: c.revision, author: actor,
          capturedAt: clock.rows[0].now.toISOString(), selectionVersion: 'documentation-selection.v2', entries,
          considered: rows.map(row => ({ entryId: row.id, revision: row.revision })) };
        await db.query('INSERT INTO poc_report_exports(id,case_id,fingerprint,snapshot,recipe) VALUES($1,$2,$3,$4,$5)', [request.exportId, request.caseId, fingerprint, snapshot, recipe]);
        await db.query('COMMIT'); return { record: { snapshot, status: 'pending', manifest: null, failure: null }, created: true };
      } catch (error) { await db.query('ROLLBACK').catch(() => {}); throw databaseFault(error); }
      finally { db.release(); }
    },
    async read(actor: string, caseId: string, exportId: string): Promise<ReportRecord> {
      const { rows } = await pool.query(`SELECT e.snapshot,e.status,e.manifest,e.failure FROM poc_report_exports e
        JOIN poc_access a ON a.case_id=e.case_id WHERE e.id=$1 AND e.case_id=$2 AND a.actor=$3`, [exportId, caseId, actor]);
      requireCaseGrant(rows[0]);
      return rows[0];
    },
  };
}
