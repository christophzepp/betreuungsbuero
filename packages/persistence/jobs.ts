import type {Pool} from 'pg';
import type {JobQueue} from '@betreuungsbuero/application/jobs';
import type {Job} from '@betreuungsbuero/contracts/jobs';
import {assertDurability} from './postgres-durability.ts';
export async function assertJobRole(pool:Pool){
  await assertDurability(pool);
  const row=(await pool.query(`SELECT r.rolsuper OR r.rolcreaterole OR r.rolbypassrls OR has_table_privilege(current_user,'public.poc_jobs','INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_any_column_privilege(current_user,'public.poc_jobs','INSERT,UPDATE') unsafe,
    has_table_privilege(current_user,'public.poc_job_control','SELECT') AND has_function_privilege(current_user,'public.poc_claim_job(integer)','EXECUTE')
    AND has_function_privilege(current_user,'public.poc_job_step(uuid,uuid,text,text,integer)','EXECUTE') ready
    FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
  if(row?.unsafe!==false||row.ready!==true)throw new Error('WORKER_ROLE_NOT_READY');
}
export function jobQueue(pool:Pool):JobQueue {
  async function durable(sql:string,values:unknown[]=[]){const db=await pool.connect();try{await assertDurability(db);return await db.query(sql,values);}finally{db.release();}}
  async function step(job:Job,action:string,value:string|null=null,ms=30000){return (await durable('SELECT public.poc_job_step($1,$2,$3,$4,$5) ok',[job.id,job.token,action,value,ms])).rows[0].ok as boolean;}
  return {
    async claim(ms){const j=(await durable('SELECT * FROM public.poc_claim_job($1)',[ms])).rows[0];return j?{id:j.id,token:j.lease_token,kind:j.kind,service:j.service,effectKey:j.effect_key,payload:j.payload,attempts:j.attempts}:null;},
    heartbeat:(job,ms)=>step(job,'heartbeat',null,ms),dispatch:job=>step(job,'dispatch'),finish:(job,result)=>step(job,'finish',result),fail:(job,permanent)=>step(job,permanent?'permanent':'fail'),
    async enqueue(kind,service,key,payload){return (await durable('SELECT public.poc_enqueue_job($1,$2,$3,$4) id',[kind,service,key,payload])).rows[0].id;},
    async status(id){return (await pool.query('SELECT id,kind,service,state,attempts,failure,result FROM public.poc_jobs WHERE id=$1',[id])).rows[0]??null;},
    async control(paused,limits){await durable('SELECT public.poc_control_jobs($1,$2,$3,$4)',[paused,limits?.maxRunning,limits?.maxHeavy,limits?.maxQueued]);},
    async tick(){return (await durable('SELECT public.poc_schedule_tick() n')).rows[0].n;},
    async reconcile(id,result){return (await durable('SELECT public.poc_reconcile_job($1,$2) ok',[id,result])).rows[0].ok;},
  };
}
