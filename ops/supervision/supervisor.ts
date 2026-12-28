import {spawn,type ChildProcess} from 'node:child_process';
export type ServiceCommand={id:string;args:string[];env:NodeJS.ProcessEnv};
export type RestartPolicy={baseDelayMs:number;maxDelayMs:number;limit:number;windowMs:number;shutdownMs:number;heartbeatIntervalMs?:number;heartbeatTimeoutMs?:number};
type State={command:ServiceCommand;child?:ChildProcess;timer?:ReturnType<typeof setTimeout>;watchdog?:ReturnType<typeof setInterval>;attempts:number[];failures:number;status:'starting'|'ready'|'degraded'|'restarting'|'failed'|'stopped';};
export function supervise(commands:ServiceCommand[],policy:RestartPolicy,onState:()=>void=()=>{}){
 if(!commands.length||new Set(commands.map(c=>c.id)).size!==commands.length||commands.some(c=>!/^[a-z][a-z0-9-]{0,39}$/.test(c.id))||!policy||![policy.baseDelayMs,policy.maxDelayMs,policy.limit,policy.windowMs,policy.shutdownMs].every(v=>Number.isSafeInteger(v)&&v>0)||policy.baseDelayMs>policy.maxDelayMs||policy.maxDelayMs>policy.windowMs||policy.limit>100||policy.shutdownMs>120000)throw Error('SUPERVISOR_CONFIG');
 const heartbeatIntervalMs=policy.heartbeatIntervalMs??5000,heartbeatTimeoutMs=policy.heartbeatTimeoutMs??30000;
 if(!Number.isInteger(heartbeatIntervalMs)||heartbeatIntervalMs<20||!Number.isInteger(heartbeatTimeoutMs)||heartbeatTimeoutMs<=heartbeatIntervalMs||heartbeatTimeoutMs>300000)throw Error('SUPERVISOR_CONFIG');
 const states:State[]=commands.map(command=>({command,attempts:[],failures:0,status:'starting'}));let stopping=false,stopPromise:Promise<void>|undefined;
 function start(state:State){
  if(stopping)return;
  const now=Date.now();state.attempts=state.attempts.filter(at=>now-at<policy.windowMs);
  if(state.attempts.length>=policy.limit){state.status='failed';onState();return;}
  state.attempts.push(now);state.status='starting';
  const child=spawn(process.execPath,state.command.args,{env:state.command.env,stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});state.child=child;onState();
  let lastPong=now,sequence=0,pending=0,acknowledged=0;
  child.on('message',message=>{if(stopping||state.child!==child||!message||typeof message!=='object')return;if('ready' in message&&typeof message.ready==='boolean'){state.status=message.ready?'ready':'degraded';onState();}if('pong' in message&&typeof message.pong==='number'&&Number.isSafeInteger(message.pong)&&message.pong>acknowledged&&message.pong<=pending){lastPong=Date.now();acknowledged=message.pong;}});
  state.watchdog=setInterval(()=>{if(stopping)return;if(Date.now()-lastPong>heartbeatTimeoutMs||state.status==='starting'&&Date.now()-now>heartbeatTimeoutMs){state.status='restarting';onState();child.kill('SIGKILL');return;}if(child.connected){pending=++sequence;child.send({ping:pending},()=>{});}},heartbeatIntervalMs);
  let handled=false;const exited=()=>{if(handled)return;handled=true;clearInterval(state.watchdog);state.child=undefined;
   if(stopping){state.status='stopped';onState();return;}
   // A long-lived process starts a fresh backoff; a rapid crash never spins indefinitely.
   state.failures=Date.now()-now>=policy.windowMs?1:state.failures+1;state.status='restarting';onState();
   state.timer=setTimeout(()=>start(state),Math.min(policy.maxDelayMs,policy.baseDelayMs*2**Math.min(state.failures-1,20)));
  };child.once('error',exited);child.once('exit',exited);
 }
 return {
  start(){for(const state of states)if(!state.child&&!state.timer&&state.status==='starting')start(state);},
  snapshot(){return {schemaVersion:1,checkedAt:new Date().toISOString(),stopping,services:states.map(s=>({name:s.command.id,status:s.status,ready:s.status==='ready',attempts:s.attempts.length}))};},
  stop(){if(stopPromise)return stopPromise;stopping=true;
   stopPromise=Promise.all(states.map(async state=>{clearTimeout(state.timer);clearInterval(state.watchdog);const child=state.child;if(!child){state.status='stopped';return;}
    await new Promise<void>(resolve=>{const timer=setTimeout(()=>child.kill('SIGKILL'),policy.shutdownMs);child.once('exit',()=>{clearTimeout(timer);resolve();});child.kill('SIGTERM');});state.status='stopped';
   })).then(()=>{onState();});return stopPromise;
  },
 };
}
