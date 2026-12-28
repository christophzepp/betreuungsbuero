import type {Pool} from 'pg';import {Fault} from '@betreuungsbuero/contracts';
import {schedulePersonalHistoryValues,type SchedulePersonalState,type SchedulePersonalHistory} from '@betreuungsbuero/contracts/scheduling-personal-export';
const visible="(s.visibility='public' OR s.owner=$1) AND public.poc_identity_schedule_can($1,'source-'||s.kind,false)";
const grant="FROM public.poc_schedule_grants g WHERE g.actor=$1 AND g.can_view";
function required(row:any){if(!row)throw new Fault(403,'WRITE_FORBIDDEN','Persönliche Organisationseinstellungen sind nicht freigegeben.');return row;}
export async function schedulingPersonalState(pool:Pool,actor:string):Promise<SchedulePersonalState>{
 const result=await pool.query(`SELECT
 coalesce((SELECT jsonb_agg(x ORDER BY x."sourceId") FROM (SELECT p.source_id "sourceId",p.enabled FROM public.poc_schedule_preferences p JOIN public.poc_schedule_sources s ON s.id=p.source_id WHERE p.actor=$1 AND ${visible}) x),'[]') preferences,
 coalesce((SELECT jsonb_agg(x ORDER BY x.kind) FROM (SELECT d.kind,d.source_id "sourceId",(s.enabled AND s.writable AND coalesce(p.enabled,true)) available FROM public.poc_schedule_defaults d JOIN public.poc_schedule_sources s ON s.id=d.source_id LEFT JOIN public.poc_schedule_preferences p ON p.actor=d.actor AND p.source_id=s.id WHERE d.actor=$1 AND ${visible}) x),'[]') defaults ${grant}`,[actor]);
 return required(result.rows[0]);
}
export async function schedulingPersonalHistory(pool:Pool,actor:string,before=0):Promise<SchedulePersonalHistory[]>{
 if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Fortsetzung der persönlichen Quelleneinstellungen.');
 const result=await pool.query(`SELECT coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (
 SELECT h.revision,h.actor,h.id "sourceId",h.action,h.at,guard.allowed,CASE WHEN guard.allowed THEN h.before_value END "before",CASE WHEN guard.allowed THEN h.after_value END "after"
 FROM public.poc_schedule_history h JOIN public.poc_schedule_sources s ON s.id=h.id
 CROSS JOIN LATERAL (SELECT coalesce(h.action='preference' OR (
 h.after_value->>'id'=s.id::text AND h.after_value->>'kind'=s.kind AND h.after_value->>'visibility' IN ('public','private')
 AND (h.after_value->>'visibility'='public' OR h.after_value->>'owner'=$1)
 AND (h.before_value IS NULL OR EXISTS(SELECT 1 FROM public.poc_schedule_sources previous WHERE previous.id::text=h.before_value->>'source_id' AND previous.kind=h.before_value->>'kind'
 AND (previous.visibility='public' OR previous.owner=$1) AND public.poc_identity_schedule_can($1,'source-'||previous.kind,false)))
 ),false) allowed) guard
 WHERE h.actor=$1 AND h.action IN ('preference','default') AND ${visible} AND ($2=0 OR h.revision<$2) ORDER BY h.revision DESC LIMIT 50
 ) x),'[]') events ${grant}`,[actor,before]);
 const row=required(result.rows[0]);if(row.events.some((e:any)=>e.allowed!==true))throw new Fault(403,'WRITE_FORBIDDEN','Ein früherer persönlicher Quellenstand ist heute nicht lesbar. Es wird kein verkürzter Verlauf ausgegeben.');
 return row.events.map((e:any)=>({revision:e.revision,actor:e.actor,sourceId:e.sourceId,action:e.action,at:new Date(e.at).toISOString(),...schedulePersonalHistoryValues(actor,e.sourceId,e.action,e.before,e.after)}));
}
