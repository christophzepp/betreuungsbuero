import type {IdentityHistoryReader} from './identity-history.ts';
import {usersWorkbookOutput} from './identity-workbook.ts';import type {IdentityWorkbook} from '@betreuungsbuero/contracts/identity-workbook';
import {Fault} from '@betreuungsbuero/contracts';
import {identityCommand,identityId,username,passwordInput,type IdentityUser,type IdentitySession,type IdentityCommand,type IdentityReceipt,type IdentityDevice} from '@betreuungsbuero/contracts/identity';
import {scheduleId,keys} from '@betreuungsbuero/contracts/scheduling';
export type IdentityAdminPage={revision:number;users:IdentityUser[];roles:{id:string;name:string;permissions:IdentityUser['permissions'];revision:number}[];devices:IdentityDevice[];cases:{actor:string;caseId:string;canWrite:boolean}[];history:unknown[]};
export interface IdentityRepository extends IdentityHistoryReader{
 attempt(key:string,limit:10|100):Promise<boolean>;credentials(username:string):Promise<{id:string;hash:string;credentialRevision:number}|null>;
 createSession(actor:string,revision:number,id:string,tokenHash:string,csrf:string):Promise<boolean>;session(hash:string,touch?:boolean):Promise<IdentitySession|null>;logout(hash:string):Promise<void>;
 user(actor:string):Promise<IdentityUser>;admin(actor:string):Promise<IdentityAdminPage>;change(actor:string,c:IdentityCommand):Promise<IdentityReceipt>;receipt(actor:string,id:string):Promise<IdentityReceipt>;
 password(actor:string,target:string,oldHash:string,newHash:string,id:string,revision:number,fingerprint:string):Promise<IdentityReceipt>;
 device(actor:string,id:string,name:string,type:'office'|'private',tokenHash:string):Promise<IdentityDevice>;deviceRead(actor:string,tokenHash:string):Promise<IdentityDevice|null>;
}
export interface PasswordCrypto{hash(password:string):Promise<string>;verify(password:string,hash:string):Promise<boolean>;digest(value:string):string;proof(value:string):string;token():string;}
export function identity(repo:IdentityRepository,crypto:PasswordCrypto,renderWorkbook?:(m:IdentityWorkbook)=>Promise<Uint8Array>){
 const denied=()=>new Fault(401,'AUTH_REQUIRED','Benutzername oder Passphrase nicht bestätigt.');
 return {
  async originalWorkbook(actor:string,ids:unknown,includeHistory=false){if(!renderWorkbook)throw new Fault(503,'SECRET_UNAVAILABLE','Die Arbeitsmappenausgabe ist nicht eingerichtet.');return usersWorkbookOutput(repo,actor,ids,renderWorkbook,includeHistory);},
  async login(input:unknown,peer:string){keys(input,['username','password']);const name=username(input.username),password=input.password;if(typeof password!=='string'||password.length<1||password.length>1024)throw denied();
   const peerAllowed=await repo.attempt(crypto.digest('peer:'+peer),100),userAllowed=peerAllowed&&await repo.attempt(crypto.digest('user:'+name.toLowerCase()),10);if(!userAllowed)throw new Fault(429,'RATE_LIMITED','Zu viele Anmeldeversuche. Bitte später erneut versuchen.');
   const candidate=await repo.credentials(name);const valid=await crypto.verify(password,candidate?.hash??'');if(!candidate||!valid)throw denied();const token=crypto.token(),csrf=crypto.token();if(!await repo.createSession(candidate.id,candidate.credentialRevision,globalThis.crypto.randomUUID(),crypto.digest(token),csrf))throw denied();return {token,csrf};
  },
  session:(token:string,touch=true)=>/^[A-Za-z0-9_-]{43}$/.test(token)?repo.session(crypto.digest(token),touch):Promise.resolve(null),
  logout:(token:string)=>repo.logout(crypto.digest(token)),
  user:(actor:string)=>repo.user(identityId(actor)),admin:(actor:string)=>repo.admin(identityId(actor)),
  change:(actor:string,input:unknown)=>repo.change(identityId(actor),identityCommand(input)),
  receipt:(actor:string,id:string)=>repo.receipt(identityId(actor),scheduleId(id)),
  async password(actor:string,input:unknown){keys(input,['target','currentPassword','password','mutationId','expectedRevision']);const target=identityId(input.target),id=scheduleId(input.mutationId),password=passwordInput(input.password),revision=input.expectedRevision;if(!Number.isSafeInteger(revision)||Number(revision)<1||typeof input.currentPassword!=='string'||input.currentPassword.length>1024)throw new Fault(422,'INVALID_INPUT','Passwortänderung prüfen.');const who=await repo.user(actor);if(target!==actor&&!who.administrator)throw new Fault(403,'WRITE_FORBIDDEN','Nur die Administration kann fremde Passphrasen ersetzen.');
   const fingerprint=crypto.proof(JSON.stringify({actor,...input}));try{return await repo.password(actor,target,'','',id,Number(revision),fingerprint);}catch(e){if(!(e instanceof Fault)||e.code!=='PASSWORD_CHECK_REQUIRED')throw e;}
   if(!await repo.attempt(crypto.digest('password:'+actor),10))throw new Fault(429,'RATE_LIMITED','Zu viele Versuche. Bitte später erneut versuchen.');
   const current=await repo.credentials(who.username);if(target===actor&&(!current||!await crypto.verify(input.currentPassword,current.hash)))throw denied();return repo.password(actor,target,current?.hash??'',await crypto.hash(password),id,Number(revision),fingerprint);
  },
  async registerDevice(actor:string,input:unknown){keys(input,['name','type','id'],['name','type']);const id=input.id===undefined?globalThis.crypto.randomUUID():scheduleId(input.id);if(typeof input.name!=='string'||!input.name.trim()||input.name.length>200||!['office','private'].includes(String(input.type)))throw new Fault(422,'INVALID_INPUT','Gerätenamen und Typ angeben.');const token=crypto.proof('device:'+actor+':'+id);const device=await repo.device(actor,id,input.name,input.type as 'office'|'private',crypto.digest(token));return {device,token};},
  device:(actor:string,token:string)=>repo.deviceRead(actor,crypto.digest(token)),
 };
}
export type Identity=ReturnType<typeof identity>;
