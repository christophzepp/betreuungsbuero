import {spawn} from 'node:child_process';
import {isAbsolute} from 'node:path';
export type ProcessLimits={heapMb:number;timeoutMs:number;outputBytes:number};
export function runJobProcess(entry:string,input:unknown,signal:AbortSignal,limits:ProcessLimits,environment:Record<string,string>={}){
  if(!isAbsolute(entry)||!Number.isInteger(limits.heapMb)||limits.heapMb<64||limits.heapMb>1024||!Number.isInteger(limits.timeoutMs)||limits.timeoutMs<100||limits.timeoutMs>3600000||!Number.isInteger(limits.outputBytes)||limits.outputBytes<1024||limits.outputBytes>8*1024*1024)throw new Error('PROCESS_LIMITS');
  const bytes=Buffer.from(JSON.stringify(input));if(bytes.length>65536)throw new Error('JOB_INPUT_LIMIT');
  return new Promise<string>((resolve,reject)=>{
    if(signal.aborted){reject(new Error('JOB_ABORTED'));return;}
    // Entry and environment belong to trusted installation configuration, never to job payloads.
    const child=spawn(process.execPath,[`--max-old-space-size=${limits.heapMb}`,entry],{env:{PATH:process.env.PATH,...environment},stdio:['pipe','pipe','pipe'],windowsHide:true});
    let size=0,failed=false;const chunks:Buffer[]=[];
    const kill=()=>{failed=true;child.kill('SIGKILL');};const timer=setTimeout(kill,limits.timeoutMs);signal.addEventListener('abort',kill,{once:true});
    child.stdout.on('data',(data:Buffer)=>{size+=data.length;if(size>limits.outputBytes)kill();else chunks.push(data);});
    // Drain but never forward provider/renderer stderr: it may contain input values or credentials.
    child.stderr.on('data',(data:Buffer)=>{size+=data.length;if(size>limits.outputBytes)kill();});
    child.once('error',()=>{failed=true;});
    child.once('close',code=>{clearTimeout(timer);signal.removeEventListener('abort',kill);if(failed||code!==0)reject(new Error('JOB_PROCESS_FAILED'));else resolve(Buffer.concat(chunks).toString('utf8'));});
    child.stdin.on('error',()=>{});child.stdin.end(bytes);
  });
}
