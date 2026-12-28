import {fileAnnotationJob} from './file-export-runtime.ts';
import {pdfTemplateJob} from './pdf-runtime.ts';
import {assertRestoreReleased} from './restore/gate.ts';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import type {Pool} from 'pg';
import {jobWorker,type JobHandler} from '@betreuungsbuero/application/jobs';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
import {reportWorker} from '@betreuungsbuero/application/report-worker';
import {reportJobs} from '@betreuungsbuero/persistence/report-jobs';
import {reportArtifacts,renderReport} from '@betreuungsbuero/pdf/artifacts';
import {followUpWorker} from '@betreuungsbuero/application/follow-up';
import {followUpJobs} from '@betreuungsbuero/persistence/follow-up';
import {caseFolders} from '@betreuungsbuero/persistence/case-folders';
import {runJobProcess} from '../apps/worker/process.ts';
import {fileURLToPath} from 'node:url';
export type WorkerConfig={artifacts:string;folders:string;concurrency:number;importRoot?:string;ocrEntry?:string;providers?:Record<string,string>};
export async function workerRuntime(pool:Pool,config:WorkerConfig){
  await assertRestoreReleased(config.artifacts,config.folders);
  if(!Number.isInteger(config.concurrency)||config.concurrency<1||config.concurrency>8)throw new Error('WORKER_CONFIG');
  await mkdir(config.folders,{recursive:true,mode:0o700});const queue=jobQueue(pool);
  const processHandler=(entry:string,env:Record<string,string>={}):JobHandler=>async(job,signal)=>{
    const raw=await runJobProcess(entry,{id:job.id,effectKey:job.effectKey,kind:job.kind,payload:job.payload,mode:'execute'},signal,{heapMb:256,timeoutMs:55000,outputBytes:65536},env);
    const result=JSON.parse(raw);if(typeof result.result!=='string'||!result.result||result.result.length>512)throw new Error('JOB_RESULT_INVALID');return result.result;
  };
  const handlers:Partial<Record<import('@betreuungsbuero/contracts/jobs').JobKind,JobHandler>>={
    pdf:async(job,signal)=>{if(job.payload.exportKind==='annotations')return fileAnnotationJob(pool,config.artifacts)(job,signal);if(job.payload.exportKind==='template')return pdfTemplateJob(pool,config.artifacts)(job,signal);const id=String(job.payload.exportId);await reportWorker(reportJobs(pool,30000,id,job),reportArtifacts(config.artifacts),snapshot=>renderReport(snapshot,signal)).once();
      if((await pool.query('SELECT status FROM poc_report_exports WHERE id=$1',[id])).rows[0]?.status!=='ready')throw new Error('PDF_PENDING');return 'report:'+id;},
    folder:async job=>{const id=String(job.payload.jobId);await followUpWorker(followUpJobs(pool,30000,id),caseFolders(config.folders)).once();
      if((await pool.query('SELECT state FROM poc_outbox WHERE job_id=$1',[id])).rows[0]?.state!=='completed')throw new Error('FOLDER_PENDING');return 'folder:'+id;},
  };
  if(config.importRoot)handlers.import=processHandler(fileURLToPath(new URL(import.meta.url.endsWith('.ts')?'./import-job.ts':'./import-job.js',import.meta.url)),{AP11_IMPORT_ROOT:resolve(config.importRoot)});
  if(config.ocrEntry)handlers.ocr=processHandler(resolve(config.ocrEntry));
  if(config.providers&&Object.keys(config.providers).length)handlers.provider=async(job,signal)=>{const entry=config.providers?.[job.service];if(!entry)throw new Error('PROVIDER_NOT_CONFIGURED');return processHandler(resolve(entry))(job,signal);};
  const workers=Array.from({length:config.concurrency},()=>jobWorker(queue,handlers));
  return {queue,async once(){return Promise.all(workers.map(w=>w.once()));},start(){workers.forEach(w=>w.start());},async stop(force=false){await Promise.all(workers.map(w=>w.stop(force)));},
    async reconcile(id:string){const row=(await pool.query("SELECT * FROM poc_jobs WHERE id=$1 AND kind='provider' AND state='unknown'",[id])).rows[0];
      const entry=row&&config.providers?.[row.service];if(!entry)return false;
      const raw=await runJobProcess(resolve(entry),{mode:'status',effectKey:row.effect_key,payload:row.payload},new AbortController().signal,{heapMb:128,timeoutMs:10000,outputBytes:65536});
      const result=JSON.parse(raw);return result.state==='succeeded'&&typeof result.result==='string'?queue.reconcile(id,result.result):false;
    },
  };
}
