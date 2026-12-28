import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { FollowUpJobs } from '@betreuungsbuero/application/follow-up';
export function followUpJobs(pool: Pool, leaseMs = 30000, onlyId:string|null = null): FollowUpJobs {
  if (!Number.isInteger(leaseMs) || leaseMs < 100 || leaseMs > 300000) throw new Error('Invalid follow-up lease');
  return {
    async claim() {
      await pool.query(`UPDATE poc_outbox SET state='failed',failure='FOLLOW_UP_ATTEMPTS_EXHAUSTED',lease_token=NULL,lease_until=NULL
        WHERE state='running' AND attempts>=5 AND lease_until<clock_timestamp()`);
      const token = randomUUID();
      const { rows } = await pool.query(`WITH next AS (
        SELECT job_id FROM poc_outbox WHERE attempts<5 AND ($3::uuid IS NULL OR job_id=$3) AND
          ((state='pending' AND available_at<=clock_timestamp()) OR (state='running' AND lease_until<clock_timestamp()))
        ORDER BY available_at,job_id FOR UPDATE SKIP LOCKED LIMIT 1
      ) UPDATE poc_outbox o SET state='running',lease_token=$1,lease_until=clock_timestamp()+($2 * interval '1 millisecond'),attempts=attempts+1
        FROM next WHERE o.job_id=next.job_id RETURNING o.job_id AS id,o.event_type AS "eventType",o.payload,o.attempts`, [token, leaseMs,onlyId]);
      return rows[0] ? { ...rows[0], token } : null;
    },
    async finish(id, token) {
      const { rowCount } = await pool.query(`UPDATE poc_outbox SET state='completed',completed_at=clock_timestamp(),failure=NULL,lease_token=NULL,lease_until=NULL
        WHERE job_id=$1 AND lease_token=$2 AND state='running' AND lease_until>clock_timestamp()`, [id, token]);
      return rowCount === 1;
    },
    async fail(id, token, code, permanent) {
      const { rowCount } = await pool.query(`UPDATE poc_outbox SET state=CASE WHEN $4 OR attempts>=5 THEN 'failed' ELSE 'pending' END,
        failure=$3,available_at=clock_timestamp()+(power(2,attempts-1) * interval '1 second'),lease_token=NULL,lease_until=NULL
        WHERE job_id=$1 AND lease_token=$2 AND state='running' AND lease_until>clock_timestamp()`, [id, token, code, permanent]);
      return rowCount === 1;
    },
  };
}
