import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
export async function installJobRole(pool:Pool){
  const password=randomUUID();await pool.query(`CREATE ROLE poc_job_worker LOGIN PASSWORD '${password}';
    GRANT USAGE ON SCHEMA public TO poc_job_worker;
    GRANT SELECT ON poc_file_exports,poc_pdf_exports TO poc_job_worker;
    GRANT EXECUTE ON FUNCTION poc_file_export_finish(uuid,uuid,uuid,jsonb),poc_pdf_finish(uuid,uuid,uuid,jsonb) TO poc_job_worker;
    GRANT SELECT ON poc_jobs,poc_job_control,poc_report_exports,poc_outbox TO poc_job_worker;
    GRANT EXECUTE ON FUNCTION poc_enqueue_job(text,text,text,jsonb),poc_claim_job(integer),poc_job_step(uuid,uuid,text,text,integer),poc_schedule_tick(),poc_control_jobs(boolean,integer,integer,integer),poc_reconcile_job(uuid,text) TO poc_job_worker;
    GRANT EXECUTE ON FUNCTION poc_finish_report_job(uuid,uuid,uuid,uuid,jsonb) TO poc_job_worker;
    GRANT UPDATE(status,manifest,failure,attempts,lease_token,lease_until) ON poc_report_exports TO poc_job_worker;
    GRANT UPDATE(state,attempts,available_at,lease_token,lease_until,completed_at,failure) ON poc_outbox TO poc_job_worker;`);
  return {user:'poc_job_worker',password};
}
