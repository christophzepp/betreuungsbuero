import {fork,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {mkdir,writeFile,cp} from 'node:fs/promises';
import {join} from 'node:path';
import type {fixture} from '../test-lab/fixture.ts';
import {migrationSnapshot,migrationPolicy,migrationTarget} from '../test-lab/migration-fixture.ts';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
export async function workerRuntimeProof(root:string,parent:string,env:NodeJS.ProcessEnv,db:Awaited<ReturnType<typeof fixture>>){
  const importRoot=join(parent,'worker-import');await mkdir(importRoot);await migrationSnapshot(join(importRoot,'snapshot'));
  const target=await migrationTarget(db.pool,db.adminOptions),{host,port,user,password,database}=target.config;
  try{
    await writeFile(join(importRoot,'target'),JSON.stringify({host,port,user,password,database}),{mode:0o600});await writeFile(join(importRoot,'policy'),JSON.stringify(migrationPolicy),{mode:0o600});
    const ocrEntry=join(parent,'synthetic-ocr-adapter.mjs');await cp('tests/harness/workload.mjs',ocrEntry);
    const config=join(parent,'worker.json');await writeFile(config,JSON.stringify({database:db.jobOptions,artifacts:db.artifactDirectory,folders:db.artifactDirectory+'-folders',concurrency:2,importRoot,ocrEntry}),{mode:0o600});
    const q=jobQueue(db.jobPool),ocr=await q.enqueue('ocr','synthetic','compiled-ocr',{}),migration=await q.enqueue('import','isolated','compiled-import',{snapshot:'snapshot',policy:'policy',target:'target'});
    const caseId='11111111-1111-4111-8111-111111111111';
    await db.pool.query("UPDATE poc_documentation SET data=jsonb_set(jsonb_set(data,'{reportRelevant}','true'),'{reportSummary}','\"Synthetic compiled worker\"') WHERE case_id=$1",[caseId]);
    await cp('tools/build/worker-enqueue.mjs',join(root,'worker-enqueue.mjs'));
    const report=JSON.parse((await promisify(execFile)(process.execPath,['worker-enqueue.mjs'],{cwd:root,env:{...env,AP11_TEST_DATABASE:JSON.stringify(db.options),AP11_TEST_ARTIFACTS:db.artifactDirectory},timeout:10000})).stdout);
    const pdf=(await db.pool.query('SELECT id FROM poc_jobs WHERE effect_key=$1',['report:'+report.id])).rows[0].id;
    const child=fork(join(root,'ops/worker-main.js'),['run'],{cwd:root,env:{...env,AP11_WORKER_CONFIG:config},execArgv:[],stdio:['ignore','ignore','pipe','ipc']}),exit=once(child,'exit');
    const timer=setTimeout(()=>child.kill('SIGKILL'),60000);
    try{
      await Promise.race([once(child,'message'),exit.then(()=>{throw new Error('Compiled worker startup failed');})]);
      const ids=[ocr,migration,pdf];let states:string[]=[];
      for(let n=0;n<500;n++){states=await Promise.all(ids.map(async id=>(await q.status(id))?.state??'missing'));if(states.every(s=>s==='succeeded'))break;if(states.some(s=>s==='failed'||s==='unknown'))throw new Error('Compiled job failed: '+states.join(','));await new Promise(r=>setTimeout(r,100));}
      if(!states.every(s=>s==='succeeded'))throw new Error('Compiled worker deadline');await q.control(true);child.kill('SIGTERM');const [code]=await exit;if(code!==0)throw new Error('Worker did not drain');
      return {standaloneProcess:true,pdf:true,ocrProcessAdapter:true,isolatedSqliteImport:true,drained:true,realOcrEngine:false};
    }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await exit;}}
  }finally{await target.close();}
}
