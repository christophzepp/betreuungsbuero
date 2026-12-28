import {open,rename,unlink,realpath} from 'node:fs/promises';
import {dirname,basename,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {privateJson} from '../identity-config.ts';
import {privateWrite,syncDirectory} from '../backup/files.ts';
import {protectionEvent, type protectionStatus} from './protection.ts';
import {uuidPattern,validInstant} from '@betreuungsbuero/contracts/values';
export type ProtectionStatus=ReturnType<typeof protectionStatus>;
export type ProtectionAlert={id:string;kind:'protection-attention'|'protection-recovered';status:ProtectionStatus};
type State={version:1;observed:string|null;pending:ProtectionAlert[];lastAccepted:{id:string;at:string}|null};
export type AlertSender=(alert:ProtectionAlert)=>Promise<'accepted'>;
function validAlert(value:ProtectionAlert){
 const s=value?.status;
 if(!value||!uuidPattern.test(value.id)||!['protection-attention','protection-recovered'].includes(value.kind)||!s||s.schemaVersion!==1||!['single-server','redundant'].includes(s.profile)||!['ready','attention'].includes(s.status)||!validInstant(s.checkedAt)||!Array.isArray(s.findings)||s.findings.length>120||s.findings.some(f=>typeof f!=='string'||f.length>120||!/^[A-Z_]+(?::[a-z][a-z0-9-]{0,39})?$/.test(f))||s.guaranteedRpoMs!==null||s.guaranteedRtoMs!==null||value.kind!==(s.status==='ready'?'protection-recovered':'protection-attention')||(s.status==='ready')!==!s.findings.length)throw Error('MONITOR_OUTBOX_INVALID');
}
function parse(value:unknown):State{
 const s=value as State;if(!s||s.version!==1||s.observed!==null&&typeof s.observed!=='string'||typeof s.observed==='string'&&s.observed.length>20000||!Array.isArray(s.pending)||s.pending.length>1000||new Set(s.pending.map(a=>a.id)).size!==s.pending.length||s.lastAccepted!==null&&(!s.lastAccepted||!uuidPattern.test(s.lastAccepted.id)||!validInstant(s.lastAccepted.at)))throw Error('MONITOR_OUTBOX_INVALID');
 for(const a of s.pending)validAlert(a);return s;
}
async function store(path:string,state:State){
 const temporary=path+'.'+randomUUID();try{await privateWrite(temporary,JSON.stringify(state)+'\n');await rename(temporary,path);await syncDirectory(dirname(path));}finally{await unlink(temporary).catch(()=>{});}
}
// Persist before SMTP. After a lost acceptance or local receipt failure, replay uses the same Message-ID.
export async function deliverProtectionAlerts(file:string,current:ProtectionStatus,send:AlertSender){
 validAlert({id:randomUUID(),kind:current.status==='ready'?'protection-recovered':'protection-attention',status:current});
 const parent=await realpath(dirname(resolve(file))),target=join(parent,basename(file)),lock=target+'.lock',handle=await open(lock,'wx',0o600);
 try{
  await handle.writeFile(JSON.stringify({pid:process.pid})+'\n');await handle.sync();await syncDirectory(parent);
  let state:State;try{state=parse(await privateJson(target,16*1024*1024));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;state={version:1,observed:null,pending:[],lastAccepted:null};}
  const event=protectionEvent(state.observed??undefined,current);if(event.event){
   if(state.pending.length>=1000)throw Error('MONITOR_OUTBOX_FULL');
   state.pending.push({id:randomUUID(),kind:current.status==='ready'?'protection-recovered':'protection-attention',status:current});state.observed=event.state;await store(target,state);
  }
  let accepted=0;while(state.pending.length&&accepted<10){const alert=state.pending[0];
   try{if(await send(structuredClone(alert))!=='accepted')throw Error('MONITOR_SEND_UNCONFIRMED');}catch{return {accepted,pending:state.pending.length,unconfirmed:true};}
   state.pending.shift();state.lastAccepted={id:alert.id,at:new Date().toISOString()};await store(target,state);accepted++;
  }
  return {accepted,pending:state.pending.length,unconfirmed:false};
 }finally{await handle.close();await unlink(lock);await syncDirectory(parent);}
}
