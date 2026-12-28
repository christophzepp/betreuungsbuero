import {ServiceResourceError,verifyServiceResources} from './supervision/service-resources.ts';
import {realpath,rename,mkdir} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {privateJson} from './identity-config.ts';
import {privateWrite,regular,syncDirectory} from './backup/files.ts';
import {supervise,type ServiceCommand,type RestartPolicy} from './supervision/supervisor.ts';
try{
 await verifyServiceResources();
 if(!process.argv[2])throw Error('SUPERVISOR_CONFIG');
 const config=await privateJson(process.argv[2]) as {runtimeRoot:string;services:{id:string;kind:'server'|'worker'|'communication'|'reminders';configFile:string;heapMb:number}[];restart:RestartPolicy;heartbeatFile:string};
 if(!config||!Array.isArray(config.services)||config.services.length>16)throw Error('SUPERVISOR_CONFIG');
 const root=await realpath(config.runtimeRoot),commands:ServiceCommand[]=[];
 for(const service of config.services){
  const entries={server:'server-main.js',worker:'worker-main.js',communication:'communication-worker.js',reminders:'reminder-worker.js'};
  if(!Object.hasOwn(entries,service.kind)||!Number.isInteger(service.heapMb)||service.heapMb<128||service.heapMb>8192)throw Error('SUPERVISOR_CONFIG');
  const entry=join(root,'ops',entries[service.kind]),file=await regular(entry);await file.close();const privateConfig=await realpath(service.configFile);await privateJson(privateConfig);
  const env:NodeJS.ProcessEnv={PATH:process.env.PATH,LANG:process.env.LANG,TZ:process.env.TZ,SystemRoot:process.env.SystemRoot,TEMP:process.env.TEMP,TMP:process.env.TMP};
  if(service.kind==='worker')env.AP11_WORKER_CONFIG=privateConfig;if(service.kind==='communication')env.COMMUNICATION_WORKER_CONFIG=privateConfig;if(service.kind==='reminders')env.REMINDER_WORKER_CONFIG=privateConfig;
  commands.push({id:service.id,args:['--max-old-space-size='+service.heapMb,entry,...(service.kind==='server'?[privateConfig]:['run'])],env});
 }
 const parent=await realpath(dirname(resolve(config.heartbeatFile))),heartbeat=join(parent,config.heartbeatFile.split(/[\\/]/).at(-1)!);
 let writing=Promise.resolve(),failed=false;const write=()=>{const snapshot=runtime.snapshot();writing=writing.then(async()=>{const temporary=heartbeat+'.'+randomUUID();await privateWrite(temporary,JSON.stringify(snapshot)+'\n');await rename(temporary,heartbeat);await syncDirectory(parent);}).catch(()=>{failed=true;console.error('SUPERVISOR_HEARTBEAT_FAILED');});};
 const runtime=supervise(commands,config.restart,write);runtime.start();const timer=setInterval(write,5000);write();
 await new Promise<void>(resolve=>{let stopping=false;const stop=()=>{if(stopping)return;stopping=true;clearInterval(timer);void runtime.stop().then(async()=>{await writing;resolve();});};process.once('SIGTERM',stop);process.once('SIGINT',stop);});
 if(failed)process.exitCode=1;
}catch(error){console.error(error instanceof ServiceResourceError?error.message:'SUPERVISOR_NOT_READY');process.exitCode=1;}
