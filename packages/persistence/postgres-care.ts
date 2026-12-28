import {careTableItem} from '@betreuungsbuero/contracts/care-table';
import {legacyCareItem} from '@betreuungsbuero/contracts/care-legacy-table';
import {guardedCare} from './care-guard.ts';
import {isCareFollowUp} from '@betreuungsbuero/contracts/care-followups';
import {careFollowUpRead} from './care-followups.ts';
import type {CareAttachmentReceipt} from '@betreuungsbuero/contracts/care-attachments';
import {attachmentRead,attachmentChange} from './care-attachments.ts';
import {retireLinkedCare} from './care-linked.ts';
import {isCareReport} from '@betreuungsbuero/contracts/care-reports';
import {careReportRead,careReportHistory,careReportChange} from './care-reports.ts';
import {careSummary} from './care-summary.ts';
import {careAction} from './care-actions.ts';
import {careDashboard} from './care-dashboard.ts';
import {careDocumentationRead,careDocumentationChange,careDocumentationHistory} from './care-documentation.ts';
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {careReference,careSection,type CareCommand,type CareReceipt} from '@betreuungsbuero/contracts/care';
import type {CareRepository} from '@betreuungsbuero/application/care';
import {careDerivations,validateCareResult,at,object,type Stored} from '@betreuungsbuero/domain/care-derived';
import {careMirrors,careMirrorSource} from '@betreuungsbuero/domain/care-mirrors';
import {commitMutation,readReceipt} from './mutation.ts';
import {careRead,careHistory} from './care-read.ts';
async function write(db:PoolClient,actor:string,c:CareCommand,source:string){
  const {rows}=await db.query(`SELECT * FROM public.${isCareFollowUp(c.section)?'poc_apply_care_followup':'poc_apply_care'}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[actor,c.caseId,c.expectedRevision,c.section,c.entry,c.action,c.changes,c.mutationId,randomUUID(),source]);
  if(!rows[0])throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Eingaben bleiben erhalten; bitte den aktuellen Stand vergleichen.');
  return rows[0] as {revision:number;entry:string;record:Stored|null};
}
function merged(previous:unknown,changes:CareCommand['changes']):Stored{
  const result=structuredClone(object(previous));for(const [key,value] of Object.entries(changes)){
    const path=key.split('.');let target=result;for(const part of path.slice(0,-1)){if(target[part]===undefined)target[part]={};target=object(target[part]);}target[path.at(-1)!]=value;
  }return result;
}
export function postgresCare(pool:Pool):CareRepository{return guardedCare(pool,{
  importLegacyTable:(actor,c)=>commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.legacy-table.v1',payload:[c.expectedRevision,c.section,c.records]},async db=>{let revision=c.expectedRevision,applied;for(const changes of c.records){applied=await applyCareChange(db,actor,legacyCareItem(c,changes,revision));revision=applied.receipt.revision;}return {receipt:{...applied!.receipt,operation:'care.legacy-table.v1' as const},eventType:'care.changed',event:{caseId:c.caseId,revision}};}),
  tableReceipt:(actor,id,mutation)=>readReceipt(pool,actor,id,mutation,'care.table.v1'),
  importTable:(actor,c)=>commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.table.v1',payload:[c.expectedRevision,c.section,c.records]},async db=>{let revision=c.expectedRevision,applied;for(const item of c.records){applied=await applyCareChange(db,actor,careTableItem(c,item,revision));revision=applied.receipt.revision;}return {receipt:{...applied!.receipt,operation:'care.table.v1' as const},eventType:'care.changed',event:{caseId:c.caseId,revision}};}),
  attachments:(actor,id,section,entry,after)=>attachmentRead(pool,postgresCare(pool).read,actor,id,section,entry,after),
  attach:(actor,c)=>attachmentChange(pool,actor,c),
  attachmentReceipt:(actor,id,mutation)=>readReceipt<CareAttachmentReceipt>(pool,actor,id,mutation,'care.attachment.v1'),
  async legacyCase(actor,legacyId){const row=(await pool.query('SELECT l.case_id FROM poc_legacy_cases l JOIN poc_access a ON a.case_id=l.case_id AND a.actor=$1 WHERE l.legacy_id=$2 AND public.poc_catalog_case(l.case_id)',[actor,legacyId])).rows[0];if(!row)throw new Fault(404,'NOT_FOUND','Der Fall ist nicht verfügbar.');return row.case_id;},
  summary:(actor,id,query)=>careSummary(pool,actor,id,query),
  dashboard:(actor,query)=>careDashboard(pool,actor,query),
  async read(actor,id,section,entry,cursor){const page=await (isCareFollowUp(section)?careFollowUpRead(pool,actor,id,section,entry,cursor):isCareReport(section)?careReportRead(pool,actor,id,section):section==='documentation'?careDocumentationRead(pool,actor,id,entry,cursor):careRead(pool,actor,id,section,entry,cursor));
    const legacy=(await pool.query('SELECT l.legacy_id FROM poc_legacy_cases l JOIN poc_access a ON a.case_id=l.case_id AND a.actor=$1 WHERE l.case_id=$2',[actor,id])).rows[0];return {...page,...(legacy?{legacyCaseId:legacy.legacy_id}:{})};},
  receipt:(actor,id,mutation)=>readReceipt<CareReceipt>(pool,actor,id,mutation,'care.change.v1'),
  history:(actor,id,section,before)=>isCareReport(section)?careReportHistory(pool,actor,id,section,before):section==='documentation'?careDocumentationHistory(pool,actor,id,before):careHistory(pool,actor,id,section,before),
  async change(actor,c){
    if(isCareReport(c.section))return careReportChange(pool,actor,c);
    if(c.section==='documentation')return careDocumentationChange(pool,actor,c);
    return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.change.v1',payload:[c.expectedRevision,c.section,c.entry,c.action,c.changes]},async db=>{
      return applyCareChange(db,actor,c);
    });
  },
});}

export async function applyCareChange(db:PoolClient,actor:string,c:CareCommand){
      const read=isCareFollowUp(c.section)?careFollowUpRead:careRead;
      const current=await read(db,actor,c.caseId,c.section,'',0);
      if(current.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Ihre Eingaben bleiben erhalten.');
      await read(db,actor,c.caseId,c.section,c.entry,0);
      const stored=await db.query('SELECT public.poc_care_snapshot($1,$2) AS data',[actor,c.caseId]);
      const data=stored.rows[0].data as Stored,spec=careSection(c.section);
      const collection=isCareFollowUp(c.section)?(await db.query("SELECT coalesce(jsonb_agg(data ORDER BY id),'[]') value FROM poc_care_followups WHERE case_id=$1 AND section=$2",[c.caseId,c.section])).rows[0].value:spec.list?(await db.query('SELECT public.poc_care_collection($1,$2) value',[data,c.section])).rows[0].value:null;
      const index=spec.list&&c.entry!=='new'?(await db.query('SELECT public.poc_care_index($1,$2) value',[JSON.stringify(collection),c.entry])).rows[0].value:null;
      const previous=spec.list?collection[index]:at(data,spec.path);
      if(c.action!=='remove')validateCareResult(data,{...c,entry:index===null?c.entry:String(index)},merged(c.action==='add'?null:previous,c.changes));
      const special=['import','need','link'].includes(c.action);
      const applied:Awaited<ReturnType<typeof write>>&{result?:CareReceipt['result'];targetRecord?:Stored|null}=special?await careAction(db,actor,c,data,object(previous),write):await write(db,actor,c,'manual');let revision=applied.revision;
      const derivationCommand=c.action==='link'?{...c,section:applied.result!.section,entry:applied.result!.entry,action:'add' as const,changes:{}}:{...c,entry:index===null?c.entry:String(index)};
      for(const derived of special&&c.action!=='link'?[]:careDerivations(data,derivationCommand,applied.targetRecord??applied.record??object(previous))){
        const result=await write(db,actor,{...c,...derived,expectedRevision:revision},derived.source);revision=result.revision;
      }
      revision=await retireLinkedCare(db,actor,c,object(previous),revision,write);
      const clock=await db.query("SELECT clock_timestamp() AS now,to_char(clock_timestamp() AT TIME ZONE 'Europe/Berlin','YYYY-MM-DD') AS today");
      const mirrors=applied.record?careMirrors(applied.result?.section??c.section,applied.targetRecord??applied.record,clock.rows[0].today):[];
      for(const mirror of mirrors)await db.query('SELECT public.poc_care_mirror($1,$2,$3,$4,$5,$6,$7)',[actor,c.caseId,mirror.source,mirror.legacyKey,randomUUID(),mirror.fields,c.mutationId]);
      const mirrorSource=mirrors[0]?.source??careMirrorSource(applied.result?.section??c.section,applied.targetRecord??applied.record??object(previous));
      if(mirrorSource){const obsolete=await db.query("SELECT source FROM public.poc_care_mirrors WHERE case_id=$1 AND (source=$2 OR starts_with(source,$2||':part:')) AND NOT (source=ANY($3::text[]))",[c.caseId,mirrorSource,mirrors.map(m=>m.source)]);
        for(const row of obsolete.rows)await db.query('SELECT public.poc_care_retire_mirror($1,$2,$3,$4)',[actor,c.caseId,row.source,c.mutationId]);}
      const receipt:CareReceipt={caseId:c.caseId,mutationId:c.mutationId,revision,section:c.section,entry:applied.entry,...(applied.result?{result:applied.result}:{}),operation:'care.change.v1',action:c.action,...(careReference(`ref:${applied.record?.__sfCareIdentity}`)?{identity:String(applied.record!.__sfCareIdentity)}:{}),status:'committed',committedAt:clock.rows[0].now.toISOString()};
      return {receipt,eventType:'care.changed',event:{caseId:c.caseId,revision}};
}
