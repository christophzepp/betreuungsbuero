import type {Pool} from 'pg';import {Fault} from '@betreuungsbuero/contracts';import {scheduleId} from '@betreuungsbuero/contracts/scheduling';import {reminderExportDay,type ScheduleReminderHistory} from '@betreuungsbuero/contracts/scheduling-reminder-export';
const target=`FROM public.poc_schedule_items i JOIN public.poc_schedule_sources s ON s.id=i.source_id WHERE i.id=$2
 AND EXISTS(SELECT 1 FROM public.poc_schedule_grants g WHERE g.actor=$1 AND g.can_view)
 AND public.poc_schedule_allowed($1,i.value,i.owner,false) AND (s.visibility='public' OR s.owner=$1)
 AND s.enabled AND public.poc_identity_schedule_can($1,'source-'||s.kind,false)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences p WHERE p.actor=$1 AND p.source_id=s.id AND NOT p.enabled)`;
function required(row:any){if(!row)throw new Fault(404,'NOT_FOUND','Organisationseintrag oder ausgewählte Quelle nicht verfügbar.');return row;}
export async function schedulingReminderDays(pool:Pool,actor:string,id:string,after=''):Promise<string[]>{scheduleId(id);if(after!=='')reminderExportDay(after);const r=await pool.query(`SELECT coalesce((SELECT jsonb_agg(a.day ORDER BY a.day) FROM (SELECT day::text FROM public.poc_schedule_reminders WHERE actor=$1 AND item_id=i.id AND ($3='' OR day>NULLIF($3,'')::date) ORDER BY day LIMIT 50) a),'[]') days ${target}`,[actor,id,after]);return required(r.rows[0]).days.map(reminderExportDay);}
export async function schedulingReminderHistory(pool:Pool,actor:string,id:string,before=0):Promise<ScheduleReminderHistory[]>{
 scheduleId(id);if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Fortsetzung der Erinnerungsbestätigungen.');
 const result=await pool.query(`SELECT coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (
 SELECT h.revision,h.at,guard.allowed,CASE WHEN guard.allowed THEN h.after_value->>'reminderDay' END AS "day" FROM public.poc_schedule_history h
 LEFT JOIN public.poc_schedule_sources hs ON hs.id::text=h.after_value->>'source_id'
 CROSS JOIN LATERAL (SELECT coalesce(h.after_value->>'id'=i.id::text AND hs.id IS NOT NULL AND hs.enabled AND (hs.visibility='public' OR hs.owner=$1)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences hp WHERE hp.actor=$1 AND hp.source_id=hs.id AND NOT hp.enabled)
 AND public.poc_identity_schedule_can($1,'source-'||hs.kind,false)
 AND public.poc_schedule_allowed($1,h.after_value->'value',h.after_value->>'owner',false)
 AND jsonb_typeof(h.after_value->'exceptions')='object'
 AND NOT EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(h.after_value->'exceptions')='object' THEN h.after_value->'exceptions' ELSE '{}' END) ex WHERE ex.value<>'null'::jsonb AND NOT coalesce(public.poc_schedule_allowed($1,ex.value,h.after_value->>'owner',false),false)),false) allowed) guard
 WHERE h.id=i.id AND h.actor=$1 AND h.action='ack' AND ($3=0 OR h.revision<$3) ORDER BY h.revision DESC LIMIT 50
 ) x),'[]') events ${target}`,[actor,id,before]);const row=required(result.rows[0]);if(row.events.some((e:any)=>e.allowed!==true))throw new Fault(403,'WRITE_FORBIDDEN','Mindestens eine frühere eigene Erinnerungsbestätigung ist heute nicht lesbar. Es wird kein verkürzter Verlauf ausgegeben.');return row.events.map((e:any)=>({revision:e.revision,day:reminderExportDay(e.day),at:new Date(e.at).toISOString()}));
}
