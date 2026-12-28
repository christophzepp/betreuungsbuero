import type {Pool} from 'pg';import {Fault} from '@betreuungsbuero/contracts';import {scheduleStoredValue,type ScheduleFieldHistory} from '@betreuungsbuero/contracts/scheduling-field-history';
export async function schedulingFieldHistory(pool:Pool,actor:string,id:string,before=0):Promise<ScheduleFieldHistory[]>{
 if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Fortsetzung des Organisationsfeldverlaufs.');
 const result=await pool.query(`SELECT coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (
 SELECT h.revision,h.action,h.at,guard.allowed,CASE WHEN guard.allowed THEN h.after_value END AS fields FROM public.poc_schedule_history h
 LEFT JOIN public.poc_schedule_sources hs ON hs.id::text=h.after_value->>'source_id'
 CROSS JOIN LATERAL (SELECT coalesce(h.after_value->>'id'=i.id::text AND hs.id IS NOT NULL AND hs.enabled AND (hs.visibility='public' OR hs.owner=$1)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences hp WHERE hp.actor=$1 AND hp.source_id=hs.id AND NOT hp.enabled)
 AND public.poc_identity_schedule_can($1,'source-'||hs.kind,false)
 AND public.poc_schedule_allowed($1,h.after_value->'value',h.after_value->>'owner',false)
 AND jsonb_typeof(h.after_value->'exceptions')='object'
 AND NOT EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(h.after_value->'exceptions')='object' THEN h.after_value->'exceptions' ELSE '{}' END) ex WHERE ex.value<>'null'::jsonb AND NOT coalesce(public.poc_schedule_allowed($1,ex.value,h.after_value->>'owner',false),false)),false) AS allowed) guard
 WHERE h.id=i.id AND ($3=0 OR h.revision<$3) ORDER BY h.revision DESC LIMIT 50
 ) x),'[]') AS events FROM public.poc_schedule_items i JOIN public.poc_schedule_sources s ON s.id=i.source_id
 WHERE i.id=$2 AND EXISTS(SELECT 1 FROM public.poc_schedule_grants g WHERE g.actor=$1 AND g.can_view)
 AND public.poc_schedule_allowed($1,i.value,i.owner,false) AND (s.visibility='public' OR s.owner=$1)
 AND s.enabled AND public.poc_identity_schedule_can($1,'source-'||s.kind,false)
 AND NOT EXISTS(SELECT 1 FROM public.poc_schedule_preferences p WHERE p.actor=$1 AND p.source_id=s.id AND NOT p.enabled)`,[actor,id,before]);
 const row=result.rows[0];if(!row)throw new Fault(404,'NOT_FOUND','Organisationseintrag oder ausgewählte Quelle nicht verfügbar.');if(row.events.some((e:any)=>e.allowed!==true))throw new Fault(403,'WRITE_FORBIDDEN','Mindestens ein früherer Organisationsstand ist mit Ihren heutigen Rechten nicht freigegeben. Es wird kein unvollständiger Feldverlauf ausgegeben.');
 return row.events.map((e:any)=>({revision:e.revision,action:e.action,at:new Date(e.at).toISOString(),...scheduleStoredValue(e.fields)}));
}
