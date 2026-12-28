import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { Fault, type Receipt } from '@betreuungsbuero/contracts';
import type { CreateCase } from '@betreuungsbuero/contracts/cases';
import { assertOccRole, databaseFault } from './occ.ts';
import { checkAccess } from './mutation.ts';
// Creation has no pre-existing case grant. The office capability is locked first;
// case, creator grant, receipt, audit and outbox commit in one transaction.
export async function commitCaseCreation(pool: Pool, actor: string, command: CreateCase): Promise<Receipt> {
  const caseId = command.caseId.toLowerCase(), mutationId = command.mutationId.toLowerCase();
  const { title, fileNumber } = command.fields, operation = 'case.create.v1';
  const fingerprint = createHash('sha256').update(JSON.stringify([operation,caseId,title,fileNumber])).digest('hex');
  const db = await pool.connect();
  try {
    await db.query('BEGIN'); await db.query('SET LOCAL synchronous_commit=on'); await db.query("SET LOCAL lock_timeout='5s'");
    await assertOccRole(db); await db.query('SELECT public.poc_lock_case_manager($1)',[actor]);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([actor,mutationId])]);
    const previous = await db.query('SELECT fingerprint,receipt FROM poc_receipts WHERE actor=$1 AND mutation_id=$2',[actor,mutationId]);
    if (previous.rows[0]) {
      if (previous.rows[0].fingerprint !== fingerprint) throw new Fault(409,'KEY_REUSED','Diese Vorgangskennung gehört zu einer anderen Änderung.');
      await checkAccess(db,actor,caseId,true); await db.query('COMMIT'); return previous.rows[0].receipt;
    }
    await db.query('SELECT public.poc_create_case($1,$2,$3,$4)',[actor,caseId,title,fileNumber]);
    const clock = await db.query('SELECT clock_timestamp() AS now'), jobId=randomUUID();
    const receipt: Receipt = { caseId,mutationId,status:'committed',revision:1,committedAt:clock.rows[0].now.toISOString(),followUp:{jobId,status:'pending'} };
    await db.query('INSERT INTO poc_receipts(actor,mutation_id,case_id,fingerprint,receipt,operation) VALUES($1,$2,$3,$4,$5,$6)',[actor,mutationId,caseId,fingerprint,receipt,operation]);
    await db.query('INSERT INTO poc_audit VALUES($1,$2,$3,1)',[actor,mutationId,caseId]);
    await db.query('INSERT INTO poc_outbox(actor,mutation_id,event_type,payload,job_id) VALUES($1,$2,$3,$4,$5)',[actor,mutationId,'case.created',{caseId,revision:1},jobId]);
    await db.query('COMMIT'); return receipt;
  } catch(error) {
    try { await db.query('ROLLBACK'); } catch { /* Leave an interrupted commit unconfirmed. */ }
    if ((error as {code?:string}).code==='23505') throw new Fault(409,'KEY_REUSED','Die Fallkennung oder Vorgangskennung ist bereits vergeben.');
    throw databaseFault(error);
  } finally { db.release(); }
}
