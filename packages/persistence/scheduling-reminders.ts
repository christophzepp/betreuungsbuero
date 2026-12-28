import type {Pool} from 'pg';
import type {ReminderQueue} from '@betreuungsbuero/application/scheduling-reminders';
import {assertOccRole,databaseFault} from './occ.ts';
export function postgresReminders(pool:Pool):ReminderQueue {
 async function call(name:string,args:unknown[]){
  const db=await pool.connect();
  try{
   await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertOccRole(db);
   // Never claim a pending message with a pre-upgrade function that does not
   // recheck the currently assigned recipients and deputy validity dates.
   if(name==='poc_schedule_delivery_claim'||name==='poc_schedule_delivery_checkpoint'){
    const schema=await db.query("SELECT obj_description('public.poc_schedule_delivery_claim(uuid,uuid)'::regprocedure,'pg_proc')='deadline-warning-recipient-v2' current_version");
    if(!schema.rows[0].current_version)throw Error('REMINDER_DEADLINE_UPGRADE_REQUIRED');
   }
   const r=await db.query(`SELECT public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')}) value`,args);
   await db.query('COMMIT');return r.rows.map(r=>r.value);
  }catch(e){await db.query('ROLLBACK').catch(()=>{});throw databaseFault(e);}finally{db.release();}
 }
 return {
  async stage(actor,route,entry,occurrence){await call('poc_schedule_delivery_stage',[actor,route,entry.id,occurrence.day,occurrence.reminder,JSON.stringify({value:entry.value,exceptions:entry.exceptions})]);},
  async backlog(actor,route){return (await call('poc_schedule_delivery_backlog',[actor,route]))[0];},
  pending:(actor,route)=>call('poc_schedule_delivery_pending',[actor,route]),
  async claim(id,token){return (await call('poc_schedule_delivery_claim',[id,token]))[0]??null;},
  async finish(id,token,accepted){await call('poc_schedule_delivery_finish',[id,token,accepted]);},
  async checkpoint(actor,route,at){const before=(await call('poc_schedule_delivery_checkpoint',[actor,route,at]))[0];return before?.toISOString()??null;}
 };
}
