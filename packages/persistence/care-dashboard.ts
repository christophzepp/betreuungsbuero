import type {Pool} from 'pg';
import {uuidPattern} from '@betreuungsbuero/contracts';
import {careInvalid} from '@betreuungsbuero/contracts/care';
import type {CareDashboardQuery,CareDashboardPage} from '@betreuungsbuero/contracts/care-dashboard';
const fields={court:'courtName',authority:'authorityName',startDate:'startDate',takeoverDate:'takeoverDate',reviewDate:'reviewDate',nextAccountingDue:'nextAccountingDue',preliminaryOrderDate:'preliminaryOrderDate',homePlacement:'homePlacement'};
const binding=(actor:string,q:CareDashboardQuery)=>[actor,q.kind,q.q,q.state,q.from,q.to,q.asOf,q.due];
function cursor(actor:string,q:CareDashboardQuery){if(!q.cursor)return null;try{const c=JSON.parse(Buffer.from(q.cursor,'base64url').toString('utf8'));
  if(!Array.isArray(c)||c.length!==9||JSON.stringify(c.slice(0,8))!==JSON.stringify(binding(actor,q))||!uuidPattern.test(c[8]))throw careInvalid();return c[8];
}catch{throw careInvalid();}}
export async function careDashboard(pool:Pool,actor:string,q:CareDashboardQuery):Promise<CareDashboardPage>{
  const after=cursor(actor,q),pattern='%'+q.q.replace(/[\\%_]/g,'\\$&')+'%';
  const {rows}=await pool.query(`WITH visible AS MATERIALIZED (
    SELECT c.id AS "caseId",a.can_write AS "canWrite",c.title,c.catalog_file_number AS "fileNumber",left(c.data#>>'{person,firstName}',200) AS "firstName",left(c.data#>>'{person,lastName}',200) AS "lastName",
    ${Object.entries(fields).map(([key,path])=>`left(c.data#>>'{care,${path}}',500) AS "${key}"`).join(',')},
    coalesce(c.data#>'{contactProfile,active}','true')<>'false'::jsonb AS active,
    CASE WHEN c.data#>>'{contactProfile,turnusDays}' ~ '^[1-9][0-9]{0,3}$' THEN (c.data#>>'{contactProfile,turnusDays}')::integer ELSE NULL END AS "turnusDays",
    coalesce(public.poc_care_day(c.data#>>'{contactProfile,baseline}'),public.poc_care_day(c.data#>>'{care,startDate}')) AS baseline,
    greatest(CASE WHEN public.poc_care_day(c.data#>>'{contactProfile,lastContact}')<=$6::date THEN public.poc_care_day(c.data#>>'{contactProfile,lastContact}') END,
    (SELECT max(coalesce(public.poc_care_day(d.data->>'date'),public.poc_care_day(d.data->>'occurredAt'))) FROM public.poc_documentation d
      WHERE d.case_id=c.id AND d.care_removed_at IS NULL AND coalesce(public.poc_care_day(d.data->>'date'),public.poc_care_day(d.data->>'occurredAt'))<=$6::date
      AND coalesce(d.data->'countsAsPersonalContact','null')<>'false'::jsonb
      AND (d.data->'countsAsPersonalContact'='true'::jsonb OR coalesce(d.data->>'eventKind','')<>'contact' AND (d.data->>'source'='kontaktmonitor' OR d.data->>'type' LIKE 'Persönlicher Kontakt%'))
      AND (NOT d.data?'participants' OR jsonb_typeof(d.data->'participants')='array' AND d.data->'participants' @> '["cared_person"]'::jsonb))) AS "lastContact",
    coalesce((SELECT jsonb_agg(jsonb_build_object('type',left(e->>'aenderungsart',500),'handover',left(e->>'uebergabeAn',500))) FROM (SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.data->'careOverviewEntries')='array' THEN c.data->'careOverviewEntries' ELSE '[]' END) e
      WHERE ($4='' OR nullif(e->>'periodEnd','') IS NULL OR public.poc_care_day(e->>'periodEnd')>=NULLIF($4,'')::date) AND ($5='' OR public.poc_care_day(e->>'periodStart')<=NULLIF($5,'')::date) LIMIT 25) limited),'[]') AS changes
    FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1
    WHERE public.poc_catalog_case(c.id) AND (c.title ILIKE $2 OR c.catalog_file_number ILIKE $2)
    AND ($3='all' OR ($3='archived')=(c.catalog_archived_at IS NOT NULL))
  ), calculated AS (
    SELECT *,CASE WHEN active AND "turnusDays" BETWEEN 1 AND 3650 THEN coalesce("lastContact",baseline)+"turnusDays" ELSE NULL END AS "dueDate" FROM visible
  ), filtered AS MATERIALIZED (
    SELECT *,"dueDate"-($6::date) AS "remainingDays" FROM calculated
    WHERE $7='all' OR $7='unknown' AND "dueDate" IS NULL OR $7='overdue' AND "dueDate"<$6::date OR $7='soon' AND "dueDate" BETWEEN $6::date AND $6::date+7
  ) SELECT (SELECT count(*)::integer FROM filtered) AS total,
    coalesce((SELECT jsonb_agg(p ORDER BY p."caseId") FROM (SELECT * FROM filtered WHERE $8::uuid IS NULL OR "caseId">$8 ORDER BY "caseId" LIMIT 26) p),'[]') AS items`,[actor,pattern,q.state,q.from,q.to,q.asOf,q.due,after]);
  const page=rows[0],more=page.items.length>25;if(more)page.items.pop();
  // Do not include hidden sibling-area values in JSON/SSR hydration data.
  const items=page.items.map((r:Record<string,unknown>)=>q.kind==='contacts'?{...r,authority:'',firstName:'',lastName:'',startDate:'',takeoverDate:'',reviewDate:'',nextAccountingDue:'',preliminaryOrderDate:'',homePlacement:'',changes:[]}:{...r,lastContact:null,baseline:null,turnusDays:null,active:false,dueDate:null,remainingDays:null});
  return {items,total:page.total,next:more?Buffer.from(JSON.stringify([...binding(actor,q),page.items.at(-1).caseId])).toString('base64url'):null};
}
