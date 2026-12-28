import type {Job,JobKind,JobView,WorkerLimits} from '@betreuungsbuero/contracts/jobs';
export interface JobQueue {
  claim(leaseMs:number):Promise<Job|null>;
  heartbeat(job:Job,leaseMs:number):Promise<boolean>;
  dispatch(job:Job):Promise<boolean>;
  finish(job:Job,result:string):Promise<boolean>;
  fail(job:Job,permanent:boolean):Promise<boolean>;
  enqueue(kind:JobKind,service:string,effectKey:string,payload:Record<string,unknown>):Promise<string>;
  status(id:string):Promise<JobView|null>;
  control(paused:boolean,limits?:WorkerLimits):Promise<void>;
  tick():Promise<number>;
  reconcile(id:string,result:string):Promise<boolean>;
}
export type JobHandler=(job:Job,signal:AbortSignal)=>Promise<string>;
export function jobWorker(queue:JobQueue,handlers:Partial<Record<JobKind,JobHandler>>,options:{leaseMs?:number;timeoutMs?:number;pollMs?:number}={}) {
  const leaseMs=options.leaseMs??30000,timeoutMs=options.timeoutMs??60000,pollMs=options.pollMs??250;
  if(!Number.isInteger(leaseMs)||leaseMs<300||leaseMs>300000||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>3600000||!Number.isInteger(pollMs)||pollMs<10||pollMs>10000)throw new Error('WORKER_LIMITS');
  let stopping=false,loop:Promise<void>|undefined,active:AbortController|undefined;
  async function once(){
    if(stopping)return false;const job=await queue.claim(leaseMs);if(!job)return false;
    if(stopping){await queue.fail(job,false);return false;}
    const controller=new AbortController();active=controller;let lost=false,beating=false;
    const heartbeat=setInterval(async()=>{if(beating)return;beating=true;try{if(!await queue.heartbeat(job,leaseMs)){lost=true;controller.abort();}}catch{lost=true;controller.abort();}finally{beating=false;}},Math.floor(leaseMs/3));
    const timeout=setTimeout(()=>controller.abort(),timeoutMs);
    try {
      const handler=handlers[job.kind];if(!handler){await queue.fail(job,true);return true;}
      if(job.kind==='provider'&&!await queue.dispatch(job)){lost=true;return true;}
      if(controller.signal.aborted)throw new Error('JOB_ABORTED');
      const aborted=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('JOB_ABORTED')),{once:true}));
      const result=await Promise.race([handler(job,controller.signal),aborted]);
      if(!lost&&!controller.signal.aborted)await queue.finish(job,result);
    }catch{if(!lost)await queue.fail(job,false).catch(()=>{});}
    finally{clearTimeout(timeout);clearInterval(heartbeat);active=undefined;}
    return true;
  }
  return {once,start(){if(loop)return;stopping=false;loop=(async()=>{while(!stopping){try{await queue.tick();if(await once())continue;}catch{/* Durable state survives database outages. */}await new Promise(r=>setTimeout(r,pollMs));}})();},
    async stop(force=false){stopping=true;if(force)active?.abort();await loop;loop=undefined;},get busy(){return !!active;}};
}
