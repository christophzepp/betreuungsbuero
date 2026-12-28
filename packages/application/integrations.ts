import {Fault} from '@betreuungsbuero/contracts';
import {integrationIssue,integrationCall,type IntegrationGrant,type IntegrationCall} from '@betreuungsbuero/contracts/integrations';
import {keys,scheduleId} from '@betreuungsbuero/contracts/scheduling';
import type {PasswordCrypto} from './identity.ts';
export interface IntegrationRepository {
 list(actor:string):Promise<{revision:number;tokens:IntegrationGrant[]}>;
 change(actor:string,c:Record<string,unknown>):Promise<unknown>;
 withGrant<T>(token:string,run:(grant:IntegrationGrant)=>Promise<T>):Promise<T>;
 propose(token:string,id:string,c:IntegrationCall):Promise<any>;
 proposal(actor:string,id:string):Promise<any>;
 approve<T>(actor:string,id:string,run:(g:IntegrationGrant,c:IntegrationCall)=>Promise<T>):Promise<T>;
}
export function integrations(repo:IntegrationRepository,crypto:Pick<PasswordCrypto,'proof'|'digest'>){
 const tokenFor=(actor:string,id:string)=>'bb23.'+id+'.'+crypto.proof('integration:'+actor+':'+id);
 const token=(v:string)=>{if(!/^bb23\.[a-f0-9-]{36}\.[a-f0-9]{64}$/.test(v))throw new Fault(401,'AUTH_REQUIRED','Schnittstellenzugang fehlt oder ist ungültig.');return v;};
 return {
  list:(actor:string)=>repo.list(actor),
  async change(actor:string,input:unknown){keys(input,['action','id','mutationId','expectedRevision','value'],['action','id','mutationId','expectedRevision']);const id=scheduleId(input.id),mutationId=scheduleId(input.mutationId);if(!Number.isSafeInteger(input.expectedRevision)||Number(input.expectedRevision)<1||Number(input.expectedRevision)>=2147483647)throw new Fault(422,'INVALID_REVISION','Ausgangsrevision prüfen.');
   const c:Record<string,unknown>={...input,id,mutationId};if(c.action==='issue'){const value=integrationIssue(input.value);if(value.actor!==actor||value.id!==id)throw new Fault(403,'WRITE_FORBIDDEN','Zugänge nur für das eigene Konto anlegen.');const bearer=tokenFor(actor,id),receipt=await repo.change(actor,{...c,value,hash:crypto.digest(bearer),fingerprint:crypto.proof(JSON.stringify(c))});return {receipt,token:bearer};}
   if(c.action!=='revoke'||Object.hasOwn(c,'value'))throw new Fault(422,'INVALID_INPUT','Schnittstellenaktion prüfen.');return {receipt:await repo.change(actor,{...c,fingerprint:crypto.proof(JSON.stringify(c))})};
  },
  withGrant:<T>(bearer:string,run:(grant:IntegrationGrant)=>Promise<T>)=>repo.withGrant(token(bearer),run),
  propose:(bearer:string,id:string,c:unknown)=>repo.propose(token(bearer),scheduleId(id),integrationCall(c)),
  proposal:(actor:string,id:string)=>repo.proposal(actor,scheduleId(id)),
  approve:<T>(actor:string,id:string,run:(g:IntegrationGrant,c:IntegrationCall)=>Promise<T>)=>repo.approve(actor,scheduleId(id),run),
 };
}
export type Integrations=ReturnType<typeof integrations>;
