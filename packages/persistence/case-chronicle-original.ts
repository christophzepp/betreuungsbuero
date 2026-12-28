import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {invalid} from '@betreuungsbuero/contracts/cases';
const originalFields=['id','title','action','label','date','createdAt','sentAt','when','actor','actorGroup','type','detail','description','note','contact','contactType','status','documentTitle','filename','recipient','recipientEmail','recipientFax','subject','preparedChannel','confirmedChannels'];
export async function chronicleOriginal(pool:Pool,actor:string,id:string,source:string,entry:string,revision:string){
 if(!['history','exportHistory'].includes(source)||!/^(0|[1-9][0-9]{0,7})$/.test(entry)||!/^[1-9][0-9]{0,9}$/.test(revision))throw invalid();
 const {rows}=await pool.query(`SELECT c.revision,coalesce((SELECT jsonb_object_agg(k,v.data->k) FROM unnest($6::text[]) k WHERE v.data?k),'{}') AS fields,
 (SELECT count(*)::int FROM jsonb_object_keys(v.data) k WHERE NOT (k=ANY($6::text[]))) AS additional
 FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1
 CROSS JOIN LATERAL (SELECT (CASE WHEN jsonb_typeof(c.data->$3)='array' THEN c.data->$3 ELSE '[]'::jsonb END)->($4::int) data) v
 WHERE c.id=$2 AND public.poc_catalog_case(c.id) AND public.poc_case_capability($1,'viewCases') AND public.poc_case_capability($1,'viewDocuments')
 AND CASE WHEN $3='history' THEN public.poc_case_capability($1,'viewFinance') AND public.poc_case_capability($1,'viewBankData') AND NOT EXISTS(SELECT 1 FROM poc_care_fields s WHERE NOT public.poc_identity_care_allowed($1,s.section,false)) ELSE public.poc_case_capability($1,'menuCaseFileSendHistory') END
 AND jsonb_typeof(v.data)='object' AND coalesce(v.data->>'visibility','')<>'private' AND coalesce(v.data->>'private','false')<>'true' AND $5::bigint>0`,[actor,id,source,entry,revision,originalFields]);
 if(!rows[0])throw new Fault(404,'NOT_FOUND','Der ursprüngliche Vorgang ist nicht freigegeben oder nicht vorhanden.');
 if(String(rows[0].revision)!==revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde geändert. Den Vorgang erneut aus der aktuellen Chronik öffnen.');
 // Bound individual legacy strings/objects without changing their stored source.
 const fields=Object.fromEntries(Object.entries(rows[0].fields).map(([key,value])=>[key,(typeof value==='string'?value:JSON.stringify(value)).slice(0,20000)]));
 return {fields,additional:rows[0].additional as number};
}
