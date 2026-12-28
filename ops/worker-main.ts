import {Pool} from 'pg';
import {respondToSupervisor} from './supervision/heartbeat.ts';
respondToSupervisor();
import {readFile,stat} from 'node:fs/promises';
import {workerRuntime} from './worker-runtime.ts';
import {assertJobRole} from '@betreuungsbuero/persistence/jobs';
let pool:Pool|undefined;
try {
  const path=process.env.AP11_WORKER_CONFIG;if(!path)throw new Error('WORKER_NOT_CONFIGURED');
  const info=await stat(path);if(process.platform!=='win32'&&(info.mode&0o077))throw new Error('WORKER_CONFIG_PRIVATE');
  const config=JSON.parse(await readFile(path,'utf8'));pool=new Pool({...config.database,max:4,connectionTimeoutMillis:5000});await assertJobRole(pool);
  const runtime=await workerRuntime(pool,config),command=process.argv[2]??'run';
  if(command==='once'){await runtime.once();}
  else if(command==='pause'||command==='resume'){await runtime.queue.control(command==='pause');console.log(JSON.stringify({paused:command==='pause'}));}
  else if(command==='status'){console.log(JSON.stringify(await runtime.queue.status(process.argv[3])));}
  else if(command==='reconcile'){console.log(JSON.stringify({resolved:await runtime.reconcile(process.argv[3])}));}
  else if(command==='run'){
    runtime.start();process.send?.({ready:true});let stopping=false;
    await new Promise<void>(resolve=>{const stop=()=>{if(stopping)return;stopping=true;const timer=setTimeout(()=>void runtime.stop(true),60000);void runtime.stop().finally(()=>{clearTimeout(timer);resolve();});};process.once('SIGTERM',stop);process.once('SIGINT',stop);});
  }else throw new Error('WORKER_COMMAND');
}catch{console.error(JSON.stringify({status:'failed',code:'WORKER_NOT_READY'}));process.exitCode=1;}
finally{await pool?.end();}
