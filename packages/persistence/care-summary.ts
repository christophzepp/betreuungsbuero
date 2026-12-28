import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {careSections,careLink} from '@betreuungsbuero/contracts/care';
import type {SummaryQuery,CareSummary} from '@betreuungsbuero/contracts/care-summary';
import {summaryEntries} from '@betreuungsbuero/domain/care-summary';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
export async function careSummary(pool:Pool,actor:string,id:string,query:SummaryQuery):Promise<CareSummary>{
 const sections=careSections.filter(s=>s.area===query.area);
 const {rows}=await pool.query(`SELECT c.title,c.revision,a.can_write,f.section,
  CASE WHEN f.path[1]='followUps' THEN false WHEN f.is_list THEN jsonb_typeof(public.poc_care_collection(c.data,f.section))<>'array'
   ELSE c.data#>f.path IS NOT NULL AND jsonb_typeof(c.data#>f.path)<>'object' END AS unsupported,
  (SELECT jsonb_build_object('count',count(*),'malformed',bool_or(jsonb_typeof(v.value)<>'object'),'entries',coalesce(jsonb_agg(jsonb_build_object('entry',CASE WHEN f.is_list THEN (v.ordinality-1)::text ELSE '' END,
   'identity',v.value->>'__sfCareIdentity','values',(SELECT jsonb_object_agg(k,v.value#>string_to_array(k,'.')) FROM jsonb_object_keys(f.fields) k))), '[]'))
   FROM (SELECT * FROM jsonb_array_elements(CASE WHEN f.path[1]='followUps' THEN (SELECT coalesce(jsonb_agg(data ORDER BY id),'[]') FROM poc_care_followups WHERE case_id=c.id AND section=f.section) WHEN f.is_list THEN CASE WHEN jsonb_typeof(public.poc_care_collection(c.data,f.section))='array' THEN public.poc_care_collection(c.data,f.section) ELSE '[]' END
    ELSE jsonb_build_array(coalesce(c.data#>f.path,'{}')) END) WITH ORDINALITY LIMIT 501) v) AS projected
  FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 CROSS JOIN public.poc_care_fields f
  WHERE c.id=$2 AND f.section=ANY($3::text[]) AND public.poc_catalog_case(c.id)`,[actor,id,sections.map(s=>s.id)]);
 requireCaseGrant(rows[0]);
 if(rows.some(r=>r.unsupported||r.projected.malformed))throw new Fault(503,'CARE_DATA_UNSUPPORTED','Ein gespeicherter Fachabschnitt hat ein unbekanntes Format. Bitte die Einzelansicht prüfen.');
 if(rows.some(r=>r.projected.count>500)||JSON.stringify(rows).length>500000)throw new Fault(422,'REPORT_LIMIT','Die Fachübersicht überschreitet die geprüfte Größe. Bitte die einzelnen Fachabschnitte öffnen.');
 return {caseId:id,title:rows[0].title,revision:rows[0].revision,query,sections:sections.map(s=>{const row=rows.find(r=>r.section===s.id)!;
  const entries=row.projected.entries.map((v:{entry:string;identity?:string;values:Record<string,unknown>})=>({...v,entry:careLink(v.entry,row.revision,s.id,v.identity)}));
  return {id:s.id,label:s.label,entries:summaryEntries(s.id,entries,query)};
 })};
}
