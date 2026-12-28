import {Fault} from '@betreuungsbuero/contracts';
import {commKeys,commText,commId,communicationInvalid,type CommunicationReceipt} from '@betreuungsbuero/contracts/communication';
import {actorId} from './access.ts';
import type {CommunicationRepository} from './communication-ports.ts';
import type {MailProvider} from './communication-mail-ports.ts';
export type MailReturnCommand={id:string;jobId:string;mutationId:string;expectedRevision:number;action:'mailReturnSave'|'mailReturnWake'|'mailReturnCheck'|'mailReturnCancel';folder?:string;targetFolder?:string;messageId?:string;dueAt?:string;enabled?:boolean};
export type MailReturn={id:string;accountId:string;actor:string;folder:string;targetFolder:string;messageId:string;dueAt:string;status:'armed'|'paused'|'unknown'|'confirmed'|'cancelled';token:string|null};
export interface MailReturnRepository{
 returnList(actor:string,id:string):Promise<MailReturn[]>;
 returnDue(limit:number):Promise<MailReturn[]>;
 returnState(actor:string,id:string,job:string):Promise<MailReturn|null>;
 returnChange(actor:string,c:MailReturnCommand,token?:string):Promise<CommunicationReceipt&{claimToken?:string}>;
 returnFinish(actor:string,id:string,job:string,token:string):Promise<void>;
}
export function mailReturnCommand(input:unknown){
 const base=['id','jobId','mutationId','expectedRevision','action'],fields=['folder','targetFolder','messageId','dueAt','enabled'];commKeys(input,[...base,...fields],base);const c=structuredClone(input) as MailReturnCommand;
 if(!['mailReturnSave','mailReturnWake','mailReturnCheck','mailReturnCancel'].includes(c.action))throw communicationInvalid();commKeys(c,c.action==='mailReturnSave'?[...base,...fields]:base);c.id=commId(c.id);c.jobId=commId(c.jobId);c.mutationId=commId(c.mutationId);if(!Number.isInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483647)throw communicationInvalid();
 if(c.action==='mailReturnSave'){for(const k of ['folder','targetFolder','messageId'] as const)if(!commText(c[k],1000)||/[\r\n]/.test(c[k]!))throw communicationInvalid();if(c.folder===c.targetFolder||typeof c.enabled!=='boolean'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(c.dueAt??'')||!Number.isFinite(Date.parse(c.dueAt!)))throw communicationInvalid();}return c;
}
export function communicationMailReturn(repo:CommunicationRepository,returns:MailReturnRepository,provider?:MailProvider){
 const unavailable=()=>new Fault(503,'COMMUNICATION_UNAVAILABLE','Rückholen benötigt einen eingerichteten Postfachadapter.');
 async function account(who:string,id:string,active=false){const a=await repo.entry(who,commId(id),true);if(a.deleted||a.value.kind!=='account'||a.value.data.channel!=='email'||active&&!a.value.data.enabled)throw new Fault(404,'NOT_FOUND','Postfach nicht verfügbar.');return a;}
 return {async list(actor:string|null,id:string){const who=actorId(actor);await account(who,id);return (await returns.returnList(who,id)).map(({token:_,...job})=>job);},async change(actor:string|null,input:unknown){const who=actorId(actor),c=mailReturnCommand(input);try{await repo.receipt(who,c.mutationId);const {claimToken:_,...receipt}=await returns.returnChange(who,c);return receipt;}catch(e){if(!(e instanceof Fault)||e.status!==404)throw e;}
  const a=await account(who,c.id,['mailReturnWake','mailReturnCheck'].includes(c.action));if(c.action==='mailReturnSave'||c.action==='mailReturnCancel')return returns.returnChange(who,c);
  if(!provider?.locate)throw unavailable();const token=crypto.randomUUID(),r=await returns.returnChange(who,c,token),{claimToken,...receipt}=r,job=await returns.returnState(who,c.id,c.jobId);if(!job)throw new Fault(404,'NOT_FOUND','Rückholauftrag nicht verfügbar.');
  if(c.action==='mailReturnWake'&&claimToken!==token)return receipt;
  if(job.status!=='unknown'||!job.token)return receipt;
  try{const source=await provider.locate(a,job.folder,job.messageId),target=await provider.locate(a,job.targetFolder,job.messageId);
   if(source.length===0&&target.length===1){await returns.returnFinish(who,c.id,c.jobId,job.token);return receipt;}
   if(c.action==='mailReturnWake'&&source.length===1&&target.length===0){await account(who,c.id,true);await provider.change(a,source[0],'mailMove',job.targetFolder);const remaining=await provider.locate(a,job.folder,job.messageId),arrived=await provider.locate(a,job.targetFolder,job.messageId);if(remaining.length===0&&arrived.length===1)await returns.returnFinish(who,c.id,c.jobId,token);}
  }catch{/* Unknown stays durable. Reading status never repeats a move. */}return receipt;
 }};
}
