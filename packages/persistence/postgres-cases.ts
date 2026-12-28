import {chronicleOriginal} from './case-chronicle-original.ts';
import {caseChronicle} from './case-chronicle.ts';
import {caseAssignments} from './case-assignments.ts';
import type { MutationStatus } from '@betreuungsbuero/contracts/mutation-status';
import type { Receipt } from '@betreuungsbuero/contracts';
import type { Pool, PoolClient } from 'pg';
import { Fault, uuidPattern } from '@betreuungsbuero/contracts';
import { invalid, type CaseRow, type CaseQuery } from '@betreuungsbuero/contracts/cases';
import type { CaseRepository } from '@betreuungsbuero/application/cases';
import { requireCaseGrant } from '@betreuungsbuero/application/access';
import { commitMutation } from './mutation.ts';
import { commitCaseCreation } from './case-create.ts';
import {carePermission} from './care-permissions.ts';
const columns = `c.id AS "caseId",c.title,c.catalog_file_number AS "fileNumber",c.catalog_archived_at AS "archivedAt",c.revision,(a.can_write AND public.poc_case_capability($1,'editCases')) AS "canWrite"`;
const scope = `FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 WHERE public.poc_catalog_case(c.id) AND public.poc_case_capability($1,'viewCases')`;
const manager = `EXISTS(SELECT 1 FROM public.poc_case_managers WHERE actor=$1)`;
function row(value: Omit<CaseRow,'archivedAt'> & {archivedAt: Date | null}): CaseRow { return {...value,archivedAt:value.archivedAt?.toISOString()??null}; }
async function read(db: Pool | PoolClient, actor: string, id: string) {
  const {rows} = await db.query(`SELECT ${columns},${manager} AS "canManage" ${scope} AND c.id=$2`,[actor,id]);
  requireCaseGrant(rows[0]); return {...row(rows[0]),canManage:rows[0].canManage as boolean};
}
function binding(actor: string,q: CaseQuery) { return [3,actor,q.q,q.state,q.year,q.sort??'id',q.master??'all',q.content??'all',q.responsible??'']; }
function after(actor: string,q: CaseQuery) {
  if (!q.cursor) return null;
  try { const value=JSON.parse(Buffer.from(q.cursor,'base64url').toString('utf8')),unfiltered=(q.master??'all')==='all'&&(q.content??'all')==='all'&&!q.responsible;
    if(Array.isArray(value)&&value.length===6&&JSON.stringify(value.slice(0,5))===JSON.stringify([1,actor,q.q,q.state,q.year])&&(q.sort??'id')==='id'&&unfiltered&&uuidPattern.test(value[5]))return {key:value[5],id:value[5]};
    const old=Array.isArray(value)&&value.length===8&&JSON.stringify(value.slice(0,6))===JSON.stringify([2,actor,q.q,q.state,q.year,q.sort??'id'])&&unfiltered;
    if (!Array.isArray(value)||!old&&(value.length!==11||JSON.stringify(value.slice(0,9))!==JSON.stringify(binding(actor,q)))||typeof value.at(-2)!=='string'||value.at(-2).length>4000||!uuidPattern.test(value.at(-1))) throw invalid();
    return {key:value.at(-2) as string,id:value.at(-1) as string};
  } catch { throw invalid(); }
}
async function caseStatus(pool: Pool, actor: string, id: string, mutation: string): Promise<MutationStatus<Receipt>> {
  const {rows}=await pool.query(`SELECT r.receipt,o.job_id,o.state,o.attempts,o.failure,o.available_at
    FROM poc_receipts r JOIN poc_access a ON a.case_id=r.case_id AND a.actor=$1
    JOIN poc_outbox o ON o.actor=r.actor AND o.mutation_id=r.mutation_id
    WHERE r.actor=$1 AND r.case_id=$2 AND r.mutation_id=$3 AND r.operation IN ('case.create.v1','case.change.v1','case.assignment.v1') AND public.poc_catalog_case(r.case_id) AND public.poc_case_capability($1,'viewCases')`,[actor,id,mutation]);
  if(!rows[0])throw new Fault(404,'RECEIPT_NOT_FOUND','Für diesen Fallvorgang liegt keine freigegebene Quittung vor. Ein laufender Auftrag ist damit nicht ausgeschlossen.');
  const r=rows[0];
  return {schemaVersion:1,receipt:r.receipt,followUp:{jobId:r.job_id,kind:'case-folder',status:r.state==='pending'&&r.attempts>0?'retrying':r.state,
    attempts:r.attempts,errorCode:r.failure,nextAttemptAt:r.state==='pending'?r.available_at.toISOString():null}};
}
export function postgresCases(pool: Pool): CaseRepository {
  return {
    ...caseAssignments(pool),
    chronicleOriginal:(actor,id,source,entry,revision)=>chronicleOriginal(pool,actor,id,source,entry,revision),
    chronicle:(actor,id,q)=>caseChronicle(pool,actor,id,q),
    read: (actor,id) => read(pool,actor,id),
    create: (actor,command) => commitCaseCreation(pool,actor,command),
    async list(actor,q) {
      if(q.master&&q.master!=='all')await carePermission(pool,actor,'person');
      if(q.content&&q.content!=='all'){await carePermission(pool,actor,'documentation');await carePermission(pool,actor,'report-initial');}
      const cursor=after(actor,q), pattern='%'+q.q.replace(/[\\%_]/g,'\\$&')+'%',sort=q.sort??'id';
      // Locale-independent German primary ordering, with immutable IDs as tie breakers.
      const key=sort==='name'?`lower(replace(replace(regexp_replace(normalize(c.title,NFKD),U&'[\\0300-\\036f]','','g'),'ß','ss'),'ẞ','SS'))`:sort==='updated'?`coalesce((SELECT max(r.receipt->>'committedAt') FROM poc_receipts r WHERE r.case_id=c.id),'')`:sort==='archived'?`coalesce(to_char(c.catalog_archived_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US'),'')`:'c.id::text';
      const descending=sort==='updated'||sort==='archived',order=`"sortKey" COLLATE "C" ${descending?'DESC':'ASC'},"caseId"`;
      const where=`${scope} AND (c.title ILIKE $2 OR c.catalog_file_number ILIKE $2 OR public.poc_case_assignment_matches($1,c.id,$2))
        AND ($3='all' OR ($3='archived')=(c.catalog_archived_at IS NOT NULL))
        AND ($4='' OR extract(year FROM c.catalog_archived_at AT TIME ZONE 'UTC')::text=$4)
        AND ($8='all' OR ($8='filled')=coalesce(jsonb_typeof(c.data->'person')='object' AND c.data->'person'<>'{}',false))
        AND ($10='%%' OR public.poc_case_assignment_matches($1,c.id,$10))
        AND ($9='all' OR $9=CASE WHEN c.data?'reports' AND jsonb_typeof(c.data->'reports') NOT IN('array','object') OR c.data?'exportHistory' AND jsonb_typeof(c.data->'exportHistory')<>'array' THEN 'unknown'
          WHEN EXISTS(SELECT 1 FROM poc_documentation d WHERE d.case_id=c.id AND d.care_removed_at IS NULL) OR EXISTS(SELECT 1 FROM poc_care_reports r WHERE r.case_id=c.id) OR EXISTS(SELECT 1 FROM poc_report_exports r WHERE r.case_id=c.id) OR coalesce(c.data->'reports','[]') NOT IN ('[]'::jsonb,'{}'::jsonb) OR coalesce(c.data->'exportHistory','[]')<>'[]'::jsonb THEN 'filled' ELSE 'empty' END)`;
      // One statement, one snapshot: authorization precedes both the count and the bounded page.
      const {rows}=await pool.query(`WITH visible AS MATERIALIZED (SELECT ${columns},${key} AS "sortKey" ${where})
        SELECT (SELECT count(*)::int FROM visible) AS total,${manager} AS "canManage",
        coalesce((SELECT jsonb_agg(p ORDER BY p."sortKey" COLLATE "C" ${descending?'DESC':'ASC'},p."caseId") FROM (SELECT * FROM visible WHERE ($5::text IS NULL OR "sortKey" COLLATE "C" ${descending?'<':'>'} $5 OR "sortKey" COLLATE "C"=$5 AND "caseId">$6) ORDER BY ${order} LIMIT $7) p),'[]') AS items`,[actor,pattern,q.state,q.year,cursor?.key??null,cursor?.id??null,q.limit+1,q.master??'all',q.content??'all','%'+(q.responsible??'').replace(/[\\%_]/g,'\\$&')+'%']);
      const items=rows[0].items as (CaseRow&{sortKey:string})[],more=items.length>q.limit;
      if(more)items.pop();
      return {items:items.map(({sortKey:_,...item})=>item),total:rows[0].total,canManage:rows[0].canManage,next:more?Buffer.from(JSON.stringify([...binding(actor,q),items.at(-1)!.sortKey,items.at(-1)!.caseId])).toString('base64url'):null};
    },
    async change(actor,command) {
      const {caseId,mutationId,expectedRevision,fields,archived}=command;
      await read(pool,actor,caseId);
      // Metadata changes share the whole-case OCC revision with other case writers.
      return commitMutation(pool,{actor,caseId,mutationId,operation:'case.change.v1',payload:[expectedRevision,fields.title,fields.fileNumber,archived]},async db=>{
        await read(db,actor,caseId);
        const changed=await db.query('SELECT public.poc_change_case($1,$2,$3,$4,$5,$6) AS revision',[actor,caseId,expectedRevision,fields.title,fields.fileNumber,archived]);
        if(changed.rows[0].revision===null)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Angaben bleiben erhalten; bitte den aktuellen Stand vergleichen.');
        const clock=await db.query('SELECT clock_timestamp() AS now');
        return {receipt:{caseId,mutationId,status:'committed',revision:changed.rows[0].revision,committedAt:clock.rows[0].now.toISOString()},eventType:'case.changed',event:{caseId,revision:changed.rows[0].revision}};
      });
    },
    status: (actor,id,mutation) => caseStatus(pool,actor,id,mutation),
    receipt: async (actor,id,mutation) => (await caseStatus(pool,actor,id,mutation)).receipt,
    async documentation(actor,id,cursor) {
      await carePermission(pool,actor,'documentation');
      await read(pool,actor,id);
      const {rows}=await pool.query(`SELECT d.id AS "entryId",left(d.data->>'date',40) AS date,left(d.data->>'actor',200) AS actor,left(d.data->>'reportSummary',240) AS summary
        FROM poc_documentation d JOIN poc_access a ON a.case_id=d.case_id AND a.actor=$1
        WHERE d.case_id=$2 AND d.care_removed_at IS NULL AND public.poc_catalog_case(d.case_id) AND ($3::uuid IS NULL OR d.id>$3) ORDER BY d.id LIMIT 26`,[actor,id,cursor||null]);
      const more=rows.length>25;if(more)rows.pop();return {items:rows,next:more?rows.at(-1).entryId:null};
    },
  };
}
