import {carePermission} from './care-permissions.ts';
import {isCareReport} from '@betreuungsbuero/contracts/care-reports';
import {legacyLetter,capturedLetterhead} from './pdf-legacy-text.ts';
import type {Pool,PoolClient} from 'pg';
import {createHash} from 'node:crypto';
import {Fault} from '@betreuungsbuero/contracts';
import {pdfCanonical,type PdfExportRecord,type PdfSnapshot} from '@betreuungsbuero/contracts/pdf-export';
import type {PdfExportRepository} from '@betreuungsbuero/application/pdf-exports';
import {requireCaseGrant} from '@betreuungsbuero/application/access';
import {pdfPayload} from '@betreuungsbuero/domain/pdf-payload';
import {financeTemplateData} from '@betreuungsbuero/domain/finance-template';
import {assertDurability} from './postgres-durability.ts';
import {databaseFault} from './occ.ts';
const hash=(v:unknown)=>createHash('sha256').update(pdfCanonical(v)).digest('hex');
async function access(db:Pool|PoolClient,actor:string,id:string,lock=false){
 if(lock)requireCaseGrant((await db.query('SELECT * FROM public.poc_lock_grant($1,$2)',[actor,id])).rows[0],true);
 const r=(await db.query(`SELECT c.title,c.revision,a.can_write,
  public.poc_identity_care_allowed($1,'report-initial',true) AS document_write
  FROM poc_cases c JOIN poc_access a ON a.case_id=c.id AND a.actor=$1 WHERE c.id=$2`,[actor,id])).rows[0];
 requireCaseGrant(r);
 return {title:r.title,revision:r.revision,canWrite:r.can_write&&r.document_write};
}
function record(row:any):PdfExportRecord{return {snapshot:row.snapshot,recipe:row.recipe,status:row.status==='pending'&&row.job_state==='failed'?'failed':row.status,manifest:row.manifest,failure:row.failure??(row.job_state==='failed'?'PDF_RENDER_FAILED':null)};}
// Manual documents and derivatives share the AP15 viewCases/viewDocuments
// permission pair, in addition to the current case and archive grants.
const visible=(who:string,caseId:string,id:string)=>`public.poc_pdf_visible(${who},${caseId},${id})
 AND public.poc_identity_care_allowed(${who},'report-initial',false)`;
export function postgresPdfExports(pool:Pool):PdfExportRepository{return {
 access:(actor,id)=>access(pool,actor,id),
 async reserve(actor,request,template,recipe){const db=await pool.connect();try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await db.query("SET LOCAL lock_timeout='5s'");await assertDurability(db);const c=await access(db,actor,request.caseId,true),fingerprint=hash([actor,request]);
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['pdf:'+request.exportId]);const old=(await db.query('SELECT e.*,j.state AS job_state FROM poc_pdf_exports e JOIN poc_jobs j ON j.id=e.job_id WHERE e.id=$1',[request.exportId])).rows[0];
  if(old){if(old.fingerprint!==fingerprint)throw new Fault(409,'PDF_ID_REUSED','Diese Ausgabekennung gehört zu einer anderen Auswahl.');if(!(await db.query(`SELECT ${visible('$1','$2','$3')} AS visible FROM poc_pdf_exports e WHERE id=$3`,[actor,request.caseId,request.exportId])).rows[0]?.visible)throw new Fault(404,'NOT_FOUND','Ausgabe nicht freigegeben.');await db.query('COMMIT');return record(old);}
  const section='report-'+template.reportId;
  await carePermission(db,actor,isCareReport(section)?section:'report-initial',true);
  if(c.revision!==request.caseRevision)throw new Fault(412,'PDF_SOURCE_CHANGED','Der Fall wurde geändert. Auswahl mit dem aktuellen Stand vergleichen.');let source:Record<string,unknown>={};
  if(request.source.kind==='finance'){const s=(await db.query('SELECT *,day::text AS day_text FROM poc_finance_snapshots WHERE case_id=$1 AND id=$2 AND (NOT data ? \'bankPeriod\' OR public.poc_bank_report_visible($3,case_id))',[request.caseId,request.source.id,actor])).rows[0];if(!s)throw new Fault(404,'NOT_FOUND','Finanzstand nicht gefunden.');source=financeTemplateData({snapshotId:s.id,caseId:request.caseId,sourceRevision:s.revision,day:s.day_text,title:s.data.title??s.label},s.data);}
  if(request.source.kind==='archive'){const s=(await db.query("SELECT value,revision FROM poc_file_items WHERE scope=$1 AND id=$2 AND NOT deleted AND poc_file_allowed($3,$1,id,false)",[request.caseId,request.source.id,actor])).rows[0];if(!s)throw new Fault(404,'NOT_FOUND','Formulararchiv nicht verfügbar.');if(s.revision!==request.source.revision)throw new Fault(412,'PDF_SOURCE_CHANGED','Der archivierte Formularstand wurde geändert.');if(s.value.kind!=='archive')throw new Fault(422,'PDF_SOURCE_INVALID','Bitte einen Formularstand wählen.');source=s.value.archive;}
  if(request.source.kind==='report'){
   const stored=(await db.query(`SELECT r.section,r.data,c.data#>$2::text[] AS embedded
    FROM poc_cases c LEFT JOIN poc_care_reports r ON r.case_id=c.id AND r.section=$3 WHERE c.id=$1`,
    [request.caseId,['reports',template.reportId],section])).rows[0];
   // A saved AP15 report is authoritative even when manually cleared.
   const raw=stored?.section?stored.data:stored?.embedded;
   if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Fault(422,'PDF_SOURCE_INVALID','Für diesen Vordruck ist noch kein gültiger Fallbericht erfasst.');
   source={reportId:template.reportId,data:raw};
  }
  const payload=pdfPayload(template,request,legacyLetter(source));
  if(request.includeLetterhead){
    const settings=(await db.query("SELECT public.poc_settings_read($1)#>'{values,letterhead}' AS header",[actor])).rows[0];
    payload.letterhead=capturedLetterhead(settings.header);
  }
  const capturedAt=(await db.query('SELECT transaction_timestamp() AS now')).rows[0].now.toISOString(),snapshot:PdfSnapshot={schemaVersion:1,exportId:request.exportId,caseId:request.caseId,caseRevision:c.revision,actor,title:c.title,capturedAt,templateId:template.id,source:request.source,sourceHash:hash(payload.letterhead?{source,letterhead:payload.letterhead}:source),payload};
  await db.query('SELECT poc_pdf_reserve($1,$2,$3,$4,$5)',[actor,request,snapshot,recipe,fingerprint]);await db.query('COMMIT');return {snapshot,recipe,status:'pending',manifest:null,failure:null};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});if(['40001','23505'].includes((e as any).code)){const old=(await pool.query(`SELECT e.*,j.state AS job_state FROM poc_pdf_exports e JOIN poc_jobs j ON j.id=e.job_id WHERE e.id=$1 AND e.case_id=$2 AND ${visible('$3','$2','$1')}`,[request.exportId,request.caseId,actor])).rows[0];if(old){if(old.fingerprint!==hash([actor,request]))throw new Fault(409,'PDF_ID_REUSED','Diese Ausgabekennung gehört zu einer anderen Auswahl.');return record(old);}}if((e as any).code==='40001'||(e as any).code==='P0412')throw new Fault(412,'PDF_SOURCE_CHANGED','Der Ausgangsstand wurde gleichzeitig geändert. Bitte den Stand prüfen.');throw databaseFault(e);}finally{db.release();}},
 async read(actor,caseId,id){const r=(await pool.query(`SELECT e.*,j.state AS job_state FROM poc_pdf_exports e JOIN poc_jobs j ON j.id=e.job_id WHERE e.id=$1 AND e.case_id=$2 AND ${visible('$3','$2','$1')}`,[id,caseId,actor])).rows[0];requireCaseGrant(r);return record(r);},
 async list(actor,caseId,before){await access(pool,actor,caseId);const r=await pool.query(`SELECT e.id,e.snapshot->>'templateId' AS \"templateId\",e.snapshot->>'capturedAt' AS \"capturedAt\",CASE WHEN e.status='pending' AND j.state='failed' THEN 'failed' ELSE e.status END AS status FROM poc_pdf_exports e JOIN poc_jobs j ON j.id=e.job_id WHERE e.case_id=$1 AND ($3::uuid IS NULL OR e.id<$3) AND ${visible('$2','$1','e.id')} ORDER BY e.id DESC LIMIT 50`,[caseId,actor,before??null]);return r.rows;},
 async quarantine(actor,caseId,id){await pool.query('SELECT poc_pdf_quarantine($1,$2,$3)',[actor,caseId,id]);},
 };}
