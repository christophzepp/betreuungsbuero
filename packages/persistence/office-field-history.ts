import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {officeHistoryValue,type OfficeFieldHistoryEntry} from '@betreuungsbuero/contracts/office-field-history';
export async function officeFieldHistory(pool:Pool,actor:string,id:string,before=0):Promise<OfficeFieldHistoryEntry[]>{
 if(!Number.isSafeInteger(before)||before<0||before>2147483647)throw new Fault(422,'INVALID_INPUT','Ungültige Fortsetzung des Bürofeldverlaufs.');
 const result=await pool.query(`SELECT i.kind,coalesce((SELECT jsonb_agg(x ORDER BY x.revision DESC) FROM (
 SELECT h.revision,h.actor,h.action,h.at::text,
 public.poc_office_check($1,jsonb_populate_record(NULL::public.poc_office_items,h.item),false) AND h.item->>'id'=i.id::text AND h.item->>'kind'=i.kind AS allowed,
 CASE WHEN public.poc_office_check($1,jsonb_populate_record(NULL::public.poc_office_items,h.item),false) AND h.item->>'id'=i.id::text AND h.item->>'kind'=i.kind
 THEN jsonb_build_object('owner',h.item->'owner','state',h.item->'state','deleted',h.item->'deleted','number',h.item->'number','total',h.item->>'total','value',h.item->'value') ELSE NULL END AS fields
 FROM public.poc_office_history h WHERE h.id=i.id AND ($3=0 OR h.revision<$3) ORDER BY h.revision DESC LIMIT 50
 ) x),'[]') AS events FROM public.poc_office_items i WHERE i.id=$2 AND public.poc_office_check($1,i,false)`,[actor,id,before]);
 const row=result.rows[0];if(!row)throw new Fault(404,'NOT_FOUND','Büroeintrag nicht gefunden oder nicht freigegeben.');
 if(row.events.some((e:any)=>e.allowed!==true))throw new Fault(403,'WRITE_FORBIDDEN','Mindestens ein früherer Bürostand ist mit Ihren heutigen Rechten nicht freigegeben. Es wird kein unvollständiger Feldverlauf ausgegeben.');
 return row.events.map((e:any)=>{const f=e.fields;if(!f||typeof f.owner!=='string'||typeof f.state!=='string'||typeof f.deleted!=='boolean'||typeof f.number!=='string'||typeof f.total!=='string'||f.value?.kind!==row.kind)throw new Fault(412,'REVISION_CONFLICT','Der gespeicherte Bürofeldverlauf ist nicht eindeutig lesbar.');return {revision:e.revision,actor:e.actor,action:e.action,at:e.at,owner:f.owner,state:f.state,deleted:f.deleted,number:f.number,total:f.total,...officeHistoryValue(f.value)};});
}
