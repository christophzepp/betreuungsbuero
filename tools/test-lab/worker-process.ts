import {fork} from 'node:child_process';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import type {PoolConfig} from 'pg';
export async function startTestWorker(db:{jobOptions:PoolConfig;artifactDirectory:string}){
  const config=db.artifactDirectory+'-worker.json';await writeFile(config,JSON.stringify({database:db.jobOptions,artifacts:db.artifactDirectory,folders:db.artifactDirectory+'-folders',concurrency:2}),{mode:0o600});
  const child=fork(new URL('../../ops/worker-main.ts',import.meta.url),['run'],{execArgv:['--import','tsx'],env:{...process.env,AP11_WORKER_CONFIG:config},stdio:['ignore','ignore','pipe','ipc']});
  const exit=once(child,'exit'),timer=setTimeout(()=>child.kill('SIGKILL'),15000);
  try{await Promise.race([once(child,'message'),exit.then(()=>{throw new Error('Test worker did not start');})]);}finally{clearTimeout(timer);}
  return {async close(){if(child.exitCode!==null||child.signalCode!==null)return;child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),10000);try{await exit;}finally{clearTimeout(timer);}}};
}
