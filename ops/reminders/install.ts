import {readFile} from 'node:fs/promises';
import type {Pool} from 'pg';
export const reminderFunctions=['poc_schedule_delivery_backlog(text,text)','poc_schedule_delivery_stage(text,text,uuid,date,timestamptz,jsonb)','poc_schedule_delivery_pending(text,text)','poc_schedule_delivery_claim(uuid,uuid)','poc_schedule_delivery_finish(uuid,uuid,boolean)','poc_schedule_delivery_checkpoint(text,text,timestamptz)'];
export async function installReminders(owner:Pool,writerRole:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(writerRole))throw Error('REMINDER_ROLE');const db=await owner.connect();
 try{await db.query('BEGIN');await db.query("SELECT pg_advisory_xact_lock(hashtextextended('scheduling-reminders-v1',0))");
  if(!(await db.query("SELECT to_regprocedure('public.poc_identity_schedule_can(text,text,boolean)') present")).rows[0].present)throw Error('REMINDER_IDENTITY_REQUIRED');
  const present=(await db.query("SELECT to_regclass('public.poc_schedule_deliveries') present")).rows[0].present;
  if(!(await db.query("SELECT to_regclass('public.poc_schedule_warning_acks') present")).rows[0].present)throw Error('REMINDER_DEADLINE_UPGRADE_REQUIRED');
  if(!(await db.query("SELECT to_regprocedure('public.poc_schedule_warning_role(text,uuid)') present")).rows[0].present)throw Error('REMINDER_DEADLINE_UPGRADE_REQUIRED');
  const sql=await readFile(new URL('../../packages/persistence/scheduling-reminders.sql',import.meta.url),'utf8');
  if(!present)await db.query(sql);
  for(const signature of reminderFunctions)if(!(await db.query('SELECT to_regprocedure($1) present',['public.'+signature])).rows[0].present)throw Error('REMINDER_SCHEMA_INCOMPLETE');
  const upgrade=present&&(await db.query("SELECT obj_description('public.poc_schedule_delivery_claim(uuid,uuid)'::regprocedure,'pg_proc') IS DISTINCT FROM 'deadline-warning-recipient-v2' needed")).rows[0].needed;
  if(upgrade){
   const migration=sql.match(/-- begin warning delivery upgrade([\s\S]+?)-- end warning delivery upgrade/);
   if(!migration)throw Error('REMINDER_SCHEMA_INCOMPLETE');
   await db.query(migration[1]);
  }
  await db.query(`GRANT EXECUTE ON FUNCTION ${reminderFunctions.map(f=>'public.'+f).join(',')} TO "${writerRole}"`);await db.query('COMMIT');return {installed:!present||Boolean(upgrade)};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
