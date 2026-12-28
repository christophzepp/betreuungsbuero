import type {Pool} from 'pg';import {Fault} from '@betreuungsbuero/contracts';import {scheduleId} from '@betreuungsbuero/contracts/scheduling';import {scheduleStoredSource,type ScheduleSourceHistory} from '@betreuungsbuero/contracts/scheduling-source-history';
export async function schedulingSourceHistory(pool:Pool,actor:string,id:string,before=0):Promise<ScheduleSourceHistory[]>{
 scheduleId(id);if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Fortsetzung des Quellenverlaufs.');
 const result=await pool.query(`SELECT coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (
 SELECT h.revision,h.actor,h.action,h.at,guard.allowed,CASE WHEN guard.allowed THEN h.after_value END fields FROM public.poc_schedule_history h
 CROSS JOIN LATERAL (SELECT coalesce(h.after_value->>'id'=s.id::text AND jsonb_typeof(h.after_value)='object'
 AND h.after_value->>'visibility' IN ('public','private') AND h.after_value->>'kind' IN ('event','task')
 AND public.poc_identity_schedule_can($1,'source-'||(h.after_value->>'kind'),false)
 AND (h.after_value->>'visibility'='public' OR coalesce(h.after_value->>'owner',h.before_value->>'owner',CASE WHEN h.before_value->>'id' IS NULL THEN h.actor END)=$1),false) allowed) guard
 WHERE h.id=s.id AND h.action='source' AND ($3=0 OR h.revision<$3) ORDER BY h.revision DESC LIMIT 50
 ) x),'[]') events FROM public.poc_schedule_sources s
 WHERE s.id=$2 AND s.enabled AND (s.visibility='public' OR s.owner=$1)
 AND EXISTS(SELECT 1 FROM public.poc_schedule_grants g WHERE g.actor=$1 AND g.can_view)
 AND public.poc_identity_schedule_can($1,'source-'||s.kind,false)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences p WHERE p.actor=$1 AND p.source_id=s.id AND NOT p.enabled)`,[actor,id,before]);
 const row=result.rows[0];if(!row)throw new Fault(404,'NOT_FOUND','Gewählte Quelle ist nicht verfügbar.');if(row.events.some((e:any)=>e.allowed!==true))throw new Fault(403,'WRITE_FORBIDDEN','Mindestens ein früherer Quellenstand ist mit Ihren heutigen Rechten nicht freigegeben. Es wird kein verkürzter Verlauf ausgegeben.');return row.events.map((e:any)=>({revision:e.revision,actor:e.actor,action:e.action,at:new Date(e.at).toISOString(),...scheduleStoredSource(e.fields)}));
}
