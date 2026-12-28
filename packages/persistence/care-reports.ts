import {carePermission} from './care-permissions.ts';
import {createHash} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import {careSection,type CarePage,type CareCommand,type CareReceipt,type CareHistory} from '@betreuungsbuero/contracts/care';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {reportProjection,careReportProposals,careReportSources} from '@betreuungsbuero/domain/care-reports';
import {commitMutation} from './mutation.ts';
async function proposalPermissions(db:Pool|PoolClient,actor:string,section:string){
 const dependencies=section==='report-initial'?['person','health','housing','planning','income','abilities','documentation','contact-profile']:section==='report-court_approval'?['approvals']:['documentation'];
 for(const sid of dependencies)await carePermission(db,actor,sid);
}
async function source(db:Pool|PoolClient,actor:string,id:string,section:string){
 const {rows}=await db.query(`SELECT c.title,c.revision,c.data,a.can_write,r.data AS report,r.section AS report_section,
 (SELECT coalesce(jsonb_agg(d.data),'[]') FROM (SELECT data-ARRAY['note','photos','contactLink']::text[] AS data FROM public.poc_documentation WHERE case_id=c.id AND care_removed_at IS NULL ORDER BY id LIMIT 1001) d) documentation
 FROM public.poc_cases c JOIN public.poc_access a ON a.case_id=c.id AND a.actor=$1 LEFT JOIN public.poc_care_reports r ON r.case_id=c.id AND r.section=$3 WHERE c.id=$2 AND public.poc_catalog_case(c.id)`,[actor,id,section]);requireCaseGrant(rows[0]);
 if(rows[0].report_section&&rows[0].report===null)throw new Fault(503,'CARE_DATA_UNSUPPORTED','Der gespeicherte Bericht hat ein unbekanntes Format.');
 return rows[0];
}
const token=(id:string,section:string,revision:number,proposals:unknown)=>createHash('sha256').update(JSON.stringify([id,section,revision,proposals])).digest('hex');
function propose(row:{data:Record<string,unknown>;report:Record<string,unknown>|null;documentation:Record<string,unknown>[]},section:string){
 if(row.documentation.length>1000)throw new Fault(422,'REPORT_LIMIT','Die Berichtsvorbereitung überschreitet die geprüfte Zahl von Dokumentationseinträgen.');
 return careReportProposals(section,row.data,row.report??{},row.documentation);
}
export async function careReportRead(db:Pool|PoolClient,actor:string,id:string,section:string):Promise<CarePage>{const row=await source(db,actor,id,section),report=row.report??{},record=reportProjection(report,section);let proposals:CarePage['proposals']=[],proposalError:string|undefined,reportSources:CarePage['reportSources']=section==='report-court_approval'?[]:undefined;
 try{await proposalPermissions(db,actor,section);if(reportSources){const sources=careReportSources(row.data,record.values['meta.approvalId']);reportSources=sources.filter(s=>sources.filter(x=>x.id===s.id).length===1).map(({id,label})=>({id,label}));}proposals=propose(row,section);}catch(error){if(!(error instanceof Fault)||!['CARE_DATA_UNSUPPORTED','REPORT_LIMIT','WRITE_FORBIDDEN'].includes(error.code))throw error;proposalError=error.message;}
 return {caseId:id,title:row.title,revision:row.revision,canWrite:row.can_write,section,items:[],total:0,next:null,record,proposals,...(reportSources?{reportSources}:{}),proposalError,proposalToken:proposalError?undefined:token(id,section,row.revision,proposals)};
}
export async function careReportChange(pool:Pool,actor:string,c:CareCommand){return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.change.v1',payload:[c.expectedRevision,c.section,c.entry,c.action,c.changes]},async db=>{
 if(c.action==='prefill')await db.query('SELECT public.poc_lock_care_report_source($1,$2)',[actor,c.caseId]);
 const row=await source(db,actor,c.caseId,c.section);if(row.revision!==c.expectedRevision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Bitte die Vorbelegung erneut vergleichen.');
 let changes=c.changes;
 if(c.section==='report-court_approval'&&c.action==='change'&&changes['meta.approvalId']){
  await proposalPermissions(db,actor,c.section);
  const selected=changes['meta.approvalId'];
  if(careReportSources(row.data,selected).filter(s=>s.id===selected).length!==1)
   throw new Fault(422,'INVALID_INPUT','Die Genehmigung ist nicht eindeutig verfügbar. Bitte eine aktuelle Quelle auswählen.');
 }
 if(c.action==='prefill'){
  await proposalPermissions(db,actor,c.section);const proposals=propose(row,c.section);
  if(c.changes.previewHash!==token(c.caseId,c.section,row.revision,proposals))throw new Fault(412,'REVISION_CONFLICT','Die Vorbelegung hat sich inzwischen geändert. Bitte die aktuelle Vorschau erneut vergleichen.');
  if(proposals.some(p=>!p.protected&&p.tooLong))throw new Fault(422,'REPORT_LIMIT','Eine Vorbelegung ist zu lang. Bitte den vollständigen Vorschlag prüfen; es wurde nichts gekürzt oder übernommen.');
  const current=reportProjection(row.report??{},c.section).values;
  changes=Object.fromEntries(proposals.filter(p=>!p.protected&&p.value!==String(current[p.key]??'')).map(p=>[p.key,p.value]));
  if(!Object.keys(changes).length)throw new Fault(422,'INVALID_INPUT','Es gibt keine ungeschützten Änderungen zur Übernahme.');
 }
 const {rows}=await db.query('SELECT public.poc_apply_care_report($1,$2,$3,$4,$5,$6,$7) revision',[actor,c.caseId,c.expectedRevision,c.section,changes,c.action==='prefill'?'care-report':'manual',c.mutationId]);
 if(!rows[0].revision)throw new Fault(412,'REVISION_CONFLICT','Der Fall wurde inzwischen geändert. Bitte erneut vergleichen.');
 const clock=await db.query('SELECT clock_timestamp() now');const receipt:CareReceipt={caseId:c.caseId,section:c.section,entry:'',operation:'care.change.v1',action:c.action,mutationId:c.mutationId,revision:rows[0].revision,status:'committed',committedAt:clock.rows[0].now.toISOString()};
 return {receipt,eventType:'care.changed',event:{caseId:c.caseId,revision:receipt.revision}};
});}
export async function careReportHistory(pool:Pool,actor:string,id:string,section:string,before:number):Promise<CareHistory[]>{
 const access=await pool.query('SELECT can_write FROM public.poc_access WHERE actor=$1 AND case_id=$2 AND public.poc_catalog_case(case_id)',[actor,id]);requireCaseGrant(access.rows[0]);
 const keys=careSection(section).fields.map(f=>({key:f.key,path:f.key.startsWith('meta.')?f.key.split('.'):['fields',f.key.split('.')[0],f.key.endsWith('.promptNotes')?'promptNotes':'value']}));
 const {rows}=await pool.query(`SELECT h.revision,h.at,h.actor,h.action,h.entry,h.source,(SELECT coalesce(jsonb_object_agg(k.key,jsonb_build_object('before',h.before_value#>k.path,'after',h.after_value#>k.path)),'{}') FROM jsonb_to_recordset($5) AS k(key text,path text[]) WHERE h.before_value#>k.path IS DISTINCT FROM h.after_value#>k.path) changes FROM public.poc_care_history h JOIN public.poc_access a ON a.case_id=h.case_id AND a.actor=$1 WHERE h.case_id=$2 AND h.section=$3 AND ($4=0 OR h.revision<$4) ORDER BY h.revision DESC LIMIT 10`,[actor,id,section,before,JSON.stringify(keys)]);return rows.map(r=>({...r,at:r.at.toISOString()}));
}
