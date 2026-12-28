import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {careSection,type CarePage,type CareCommand,type CareReceipt,type CareHistory} from '@betreuungsbuero/contracts/care';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {commitMutation} from './mutation.ts';
export async function careDocumentationRead(pool:Pool,actor:string,id:string,entry:string,cursor:number):Promise<CarePage>{
  const meta=await pool.query(`SELECT c.title,c.revision,a.can_write FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 WHERE c.id=$2 AND public.poc_catalog_case(c.id)`,[actor,id]);
  requireCaseGrant(meta.rows[0]);const m=meta.rows[0],spec=careSection('documentation');
  if(entry){
    const rows=entry==='new'?[{data:{},revision:m.revision}]:(await pool.query(`SELECT d.data,d.revision,l.legacy_id FROM public.poc_documentation d LEFT JOIN public.poc_legacy_documentation l ON l.case_id=d.case_id AND l.entry_id=d.id JOIN public.poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND d.id=$3 AND care_removed_at IS NULL`,[actor,id,entry])).rows;
    requireCaseGrant(rows[0]);const r=rows[0];
    return {caseId:id,title:m.title,revision:r.revision,canWrite:m.can_write,section:spec.id,items:[],total:0,next:null,record:{entry,legacyId:entry==='new'?null:r.legacy_id??entry,origins:{},values:Object.fromEntries(spec.fields.map(f=>[f.key,r.data[f.key]??null])),extraFields:Object.keys(r.data).filter(k=>!spec.fields.some(f=>f.key===k)).length}};
  }
  const {rows}=await pool.query(`WITH visible AS MATERIALIZED(SELECT d.id,left(coalesce(nullif(concat_ws(' · ',nullif(d.data->>'date',''),nullif(d.data->>'type',''),nullif(d.data->>'detail',''),nullif(d.data->>'freeDetail','')),''),'Dokumentation '||d.id::text),240) AS label FROM public.poc_documentation d JOIN public.poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND d.care_removed_at IS NULL)
    SELECT (SELECT count(*)::integer FROM visible) AS total,coalesce((SELECT jsonb_agg(p) FROM (SELECT id::text AS entry,label FROM visible ORDER BY id LIMIT 25 OFFSET $3) p),'[]') AS items`,[actor,id,cursor]);
  return {caseId:id,title:m.title,revision:m.revision,canWrite:m.can_write,section:spec.id,record:null,items:rows[0].items,total:rows[0].total,next:cursor+25<rows[0].total?String(cursor+25):null};
}
export async function careDocumentationChange(pool:Pool,actor:string,c:CareCommand):Promise<CareReceipt>{
  return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.change.v1',payload:[c.expectedRevision,c.section,c.entry,c.action,c.changes]},async db=>{
    const entry=c.action==='add'?randomUUID():c.entry;
    const {rows}=await db.query('SELECT public.poc_care_documentation($1,$2,$3,$4,$5,$6,$7) AS revision',[actor,c.caseId,entry,c.expectedRevision,c.action,c.changes,c.mutationId]);
    if(rows[0].revision===null)throw new Fault(412,'REVISION_CONFLICT','Der Dokumentationseintrag wurde inzwischen geändert. Ihre Eingaben bleiben erhalten.');
    const clock=await db.query('SELECT clock_timestamp() AS now');
    const receipt:CareReceipt={caseId:c.caseId,mutationId:c.mutationId,revision:rows[0].revision,section:c.section,entry,operation:'care.change.v1',action:c.action,status:'committed',committedAt:clock.rows[0].now.toISOString()};
    return {receipt,eventType:'documentation.changed',event:{caseId:c.caseId,entryId:entry,revision:receipt.revision}};
  });
}
export async function careDocumentationHistory(pool:Pool,actor:string,id:string,before:number):Promise<CareHistory[]>{
  const {rows}=await pool.query(`SELECT h.sequence::integer AS revision,h.at,h.actor,h.action,h.entry_id AS entry,h.source,
    coalesce((SELECT jsonb_object_agg(k,jsonb_build_object('before',before_value->k,'after',after_value->k)) FROM unnest($4::text[]) k WHERE before_value->k IS DISTINCT FROM after_value->k),'{}') AS changes
    FROM public.poc_care_documentation_history h JOIN public.poc_access a ON a.case_id=h.case_id AND a.actor=$1 WHERE h.case_id=$2 AND ($3=0 OR h.sequence<$3) AND public.poc_catalog_case(h.case_id) ORDER BY h.sequence DESC LIMIT 10`,[actor,id,before,careSection('documentation').fields.map(f=>f.key)]);
  await careDocumentationRead(pool,actor,id,'',0);return rows.map(r=>({...r,at:r.at.toISOString()}));
}
