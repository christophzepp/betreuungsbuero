import {readFile} from 'node:fs/promises';import type {PoolClient} from 'pg';
export async function schedulingReviewInstall(db:PoolClient,role:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('IDENTITY_ROLE_INVALID');
 if(!(await db.query("SELECT pg_has_role(current_user,relowner,'MEMBER') owner FROM pg_class WHERE oid='public.poc_schedule_state'::regclass")).rows[0].owner)throw Error('SCHEDULE_REVIEW_OWNER_REQUIRED');
 const needed=!(await db.query("SELECT to_regclass('public.poc_schedule_reviews') IS NOT NULL present")).rows[0].present;if(needed)await db.query(await readFile(new URL('../packages/persistence/scheduling-review.sql',import.meta.url),'utf8'));
 const blocks=!(await db.query("SELECT to_regprocedure('public.poc_schedule_block_change(text,jsonb)') IS NOT NULL present")).rows[0].present;
 const protectedTimes=!(await db.query("SELECT obj_description(to_regprocedure('public.poc_schedule_review_choose(text,jsonb)'),'pg_proc')='AP17 followup-time-v1' present")).rows[0].present;
 if(blocks||protectedTimes){
  const sql=await readFile(new URL('../packages/persistence/scheduling-review.sql',import.meta.url),'utf8');
  for(const name of ['protected choices',...(blocks?['time blocks']:[])]){
   const migration=sql.split('-- begin '+name+'\n')[1]?.split('-- end '+name)[0];
   if(!migration)throw Error('SCHEDULE_BLOCK_UPGRADE_MISSING');
   await db.query(migration);
  }
 }
 const deadlineUpgrade=!(await db.query("SELECT to_regclass('public.poc_schedule_warning_acks') IS NOT NULL present")).rows[0].present;
 const regional=!(await db.query("SELECT to_regprocedure('public.poc_schedule_warning_role(text,uuid)') IS NOT NULL AND obj_description(to_regprocedure('public.poc_schedule_validate(jsonb)'),'pg_proc')='AP17 followup-time-v1' present")).rows[0].present;
 if(deadlineUpgrade||regional){
  const sql=await readFile(new URL('../packages/persistence/scheduling-deadlines.sql',import.meta.url),'utf8');
  const migration=sql.match(/-- begin regional warning upgrade([\s\S]+?)-- end regional warning upgrade/);
  if(!migration)throw Error('SCHEDULE_WARNING_UPGRADE_MISSING');
  await db.query(deadlineUpgrade?sql:migration[1]);
 }
 await db.query(`GRANT EXECUTE ON FUNCTION public.poc_schedule_warning_role(text,uuid) TO "${role}"`);
 await db.query(`GRANT SELECT ON public.poc_schedule_warning_acks TO "${role}";
  GRANT EXECUTE ON FUNCTION public.poc_schedule_block_change(text,jsonb),public.poc_schedule_deadline_change(text,jsonb),public.poc_schedule_review_read(text,uuid),public.poc_schedule_review_store(text,uuid,integer,uuid,jsonb),public.poc_schedule_review_choose(text,jsonb) TO "${role}"`);return needed||blocks||protectedTimes||deadlineUpgrade||regional;
}
