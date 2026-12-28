import {execFile,fork} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {fixture} from '../test-lab/fixture.ts';
export async function reminderRuntimeProof(root:string,parent:string,env:NodeJS.ProcessEnv,db:Awaited<ReturnType<typeof fixture>>){
 const config=join(parent,'reminder-runtime.json'),mail=join(parent,'reminder-mail.json'),entry=join(root,'ops/reminder-worker.js');
 const run=async(command:string)=>JSON.parse((await promisify(execFile)(process.execPath,[entry,command],{cwd:root,env:{...env,REMINDER_WORKER_CONFIG:config},timeout:15000})).stdout);
 await writeFile(config,JSON.stringify({database:db.adminOptions,writerRole:'poc_writer'}),{mode:0o600});
 if(!(await run('install')).installed||(await run('install')).installed)throw Error('Compiled reminder installation failed');
 await writeFile(mail,JSON.stringify({smtp:{type:'smtp',accountId:'17171717-0000-4000-8000-000000000099',connector:'reminders',host:'smtp.example.invalid',port:465,secure:true,user:'synthetic',password:'SYNTHETIC_NO_NETWORK'},from:'reminders@example.invalid',origin:'https://office.example.invalid',subscriptions:[{actor:'runtime-reminders',to:'synthetic@example.invalid',catchupHours:48}]}),{mode:0o600});
 await db.pool.query("INSERT INTO poc_schedule_grants VALUES('runtime-reminders',true,false,false)");
 await writeFile(config,JSON.stringify({database:db.options,mailConfigFile:mail}),{mode:0o600});
 const first=await run('once'),second=await run('once');
 if(first.failed||first.backlog||first.accepted||first.firstScan!==1||second.firstScan!==0||second.failed)throw Error('Compiled reminder scan failed');
 const child=fork(entry,['run'],{cwd:root,env:{...env,REMINDER_WORKER_CONFIG:config},execArgv:[],stdio:['ignore','ignore','pipe','ipc']}),exit=once(child,'exit'),timer=setTimeout(()=>child.kill('SIGKILL'),15000);let degraded=false;
 try{
  await Promise.race([new Promise<void>(resolve=>child.on('message',(m:any)=>{if(m?.ready===false)degraded=true;if(m?.ready===true)resolve();})),exit.then(()=>{throw Error('Compiled reminder process exited before readiness');})]);
  child.kill('SIGTERM');const [code]=await exit;if(code!==0||!degraded)throw Error('Compiled reminder lifecycle failed');
 }finally{clearTimeout(timer);if(child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await exit;}}
 return {standaloneProcess:true,restrictedWriter:true,repeatableInstallation:true,checkpoint:true,readiness:true,gracefulShutdown:true,externalMailSent:false};
}
