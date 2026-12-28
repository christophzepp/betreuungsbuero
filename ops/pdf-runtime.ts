import type {Pool} from 'pg';
import type {JobHandler} from '@betreuungsbuero/application/jobs';
import {pdfExports} from '@betreuungsbuero/application/pdf-exports';
import {postgresPdfExports} from '@betreuungsbuero/persistence/pdf-exports';
import {pdfExportStore} from '@betreuungsbuero/pdf/export-store';
export function pdfRuntime(pool:Pool,directory:string){return pdfExports(postgresPdfExports(pool),pdfExportStore(directory));}
export function pdfTemplateJob(pool:Pool,directory:string):JobHandler{return async(job,signal)=>{
 const row=(await pool.query('SELECT * FROM poc_pdf_exports WHERE id=$1 AND job_id=$2',[job.payload.exportId,job.id])).rows[0];if(!row)throw new Error('PDF_EXPORT_MISSING');const store=pdfExportStore(directory);
 if(row.status==='ready'){await store.open(row.id,row.manifest);return 'template:'+row.id;}
 if(row.status!=='pending')throw new Error('PDF_EXPORT_FAILED');const result=await store.render(row.snapshot,row.recipe,signal);if(signal.aborted)throw new Error('PDF_ABORTED');const manifest=await store.save(row.snapshot,row.recipe,result);
 if(!(await pool.query('SELECT poc_pdf_finish($1,$2,$3,$4) AS ok',[job.id,job.token,row.id,manifest])).rows[0].ok)throw new Error('PDF_LEASE_LOST');return 'template:'+row.id;
};}
