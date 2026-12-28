import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { ReportSnapshot } from '@betreuungsbuero/contracts/report';
export function reportJobs(pool: Pool, leaseMs = 30000, onlyId:string|null = null, fence?:{id:string;token:string}) {
  if (!Number.isInteger(leaseMs) || leaseMs < 100 || leaseMs > 300000) throw new Error('Invalid worker lease');
  return {
    async claim(): Promise<{ id: string; token: string; snapshot: ReportSnapshot; recipe: string; attempts: number } | null> {
      // A crashed worker eventually exhausts its attempts; no false ready state.
      await pool.query(`UPDATE poc_report_exports SET status='failed',failure='PDF_ATTEMPTS_EXHAUSTED'
        WHERE status='pending' AND attempts>=3 AND lease_until<clock_timestamp()`);
      const token = randomUUID();
      const { rows } = await pool.query(`WITH next AS (
        SELECT id FROM poc_report_exports WHERE status='pending' AND attempts<3 AND ($3::uuid IS NULL OR id=$3)
          AND (lease_until IS NULL OR lease_until<clock_timestamp()) ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1
      ) UPDATE poc_report_exports e SET lease_token=$1,lease_until=clock_timestamp()+($2 * interval '1 millisecond'),attempts=attempts+1
        FROM next WHERE e.id=next.id RETURNING e.id,e.snapshot,e.recipe,e.attempts`, [token, leaseMs,onlyId]);
      return rows[0] ? { ...rows[0], token } : null;
    },
    async finish(id: string, token: string, manifest: Record<string, unknown>) {
      if(fence)return (await pool.query('SELECT public.poc_finish_report_job($1,$2,$3,$4,$5) ok',[fence.id,fence.token,id,token,manifest])).rows[0].ok as boolean;
      const { rowCount } = await pool.query(`UPDATE poc_report_exports SET status='ready',manifest=$3,lease_until=NULL,lease_token=NULL,failure=NULL
        WHERE id=$1 AND lease_token=$2 AND status='pending' AND lease_until>clock_timestamp()`, [id, token, manifest]);
      return rowCount === 1;
    },
    async fail(id: string, token: string, code: string, permanent: boolean) {
      await pool.query(`UPDATE poc_report_exports SET status=CASE WHEN $4 OR attempts>=3 THEN 'failed' ELSE 'pending' END,
        failure=$3,lease_until=clock_timestamp()+interval '1 second',lease_token=NULL
        WHERE id=$1 AND lease_token=$2 AND status='pending' AND lease_until>clock_timestamp()`, [id, token, code, permanent]);
    },
  };
}
