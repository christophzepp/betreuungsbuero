import {Fault} from './health-note.ts';
import {keys,scheduleId,scheduleText} from './scheduling.ts';
import {permissionKeys,emptyPermissions,type Permissions} from './identity-permissions.ts';
export {permissionKeys,emptyPermissions};
export type {Permissions,Permission} from './identity-permissions.ts';
export type IdentityUser={id:string;username:string;displayName:string;active:boolean;onlineAllowed:boolean;administrator:boolean;permissions:Permissions;profile:Record<string,string>;revision:number;passwordConfigured:boolean;legacy:boolean};
export type IdentitySession={id:string;actor:string;csrf:string;deviceId:string|null;expiresAt:string;user:IdentityUser};
export const profileFields=['salutation','firstName','lastName','email','phone','mobile','jobTitle','initials','employeeCode','joinedAt','leftAt','notes','calendarColor'] as const;
export const identityInvalid=(text='Zugangsangaben prüfen.')=>new Fault(422,'INVALID_INPUT',text);
export function identityId(v:unknown){if(typeof v!=='string'||!v.trim()||v.length>200||/[\u0000-\u001f\u007f]/.test(v))throw identityInvalid();return v;}
export function username(v:unknown){if(typeof v!=='string'||v!==v.trim()||v.length<1||v.length>100||/[\s\u0000-\u001f\u007f]/.test(v))throw identityInvalid('Benutzername ohne Leerzeichen angeben.');return v;}
export function permissions(v:unknown):Permissions{keys(v,[...permissionKeys]);for(const k of permissionKeys)if(typeof v[k]!=='boolean')throw identityInvalid('Jedes Recht ausdrücklich setzen.');return v as Permissions;}
export function identityProfile(v:unknown){keys(v,[...profileFields]);for(const k of profileFields)scheduleText(v[k],k==='notes'?10000:1000);if(v.calendarColor&&!/^#[a-fA-F0-9]{6}$/.test(String(v.calendarColor)))throw identityInvalid('Kalenderfarbe als #RRGGBB angeben.');return v as Record<string,string>;}
export const blankProfile=()=>Object.fromEntries(profileFields.map(k=>[k,'']));
export function passwordInput(v:unknown){if(typeof v!=='string'||[...v].length<15||v.length>1024)throw identityInvalid('Neue Passphrase mit mindestens 15 Zeichen und höchstens 1024 Zeichen wählen.');return v;}
export type IdentityCommand={id:string;mutationId:string;expectedRevision:number;action:'selfProfile'|'user'|'caseGrant'|'role'|'revokeSessions'|'device';value:Record<string,unknown>};
export function identityCommand(input:unknown):IdentityCommand{
 keys(input,['id','mutationId','expectedRevision','action','value']);const c=structuredClone(input) as IdentityCommand;identityId(c.id);scheduleId(c.mutationId);if(!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1)throw identityInvalid();
 if(c.action==='selfProfile'){identityProfile(c.value);}
 else if(c.action==='user'){if(c.id==='office')throw identityInvalid('Diese Kontokennung ist reserviert.');keys(c.value,['username','displayName','active','onlineAllowed','administrator','permissions','profile']);username(c.value.username);if(!scheduleText(c.value.displayName,200).trim())throw identityInvalid();for(const k of ['active','onlineAllowed','administrator'])if(typeof c.value[k]!=='boolean')throw identityInvalid();permissions(c.value.permissions);identityProfile(c.value.profile);}
 else if(c.action==='caseGrant'){keys(c.value,['caseId','access']);scheduleId(c.value.caseId);if(!['none','read','write'].includes(String(c.value.access)))throw identityInvalid();}
 else if(c.action==='role'){keys(c.value,['name','permissions']);if(!scheduleText(c.value.name,100).trim())throw identityInvalid();permissions(c.value.permissions);}
 else if(c.action==='revokeSessions'){keys(c.value,[]);}
 else if(c.action==='device'){keys(c.value,['owner','name','type','approved','reason']);identityId(c.value.owner);scheduleId(c.id);if(!scheduleText(c.value.name,200).trim()||!['office','private'].includes(String(c.value.type))||typeof c.value.approved!=='boolean'||!scheduleText(c.value.reason,1000).trim())throw identityInvalid('Gerät, Typ und Freigabebegründung angeben.');}
 else throw identityInvalid();return c;
}
export type IdentityReceipt={mutationId:string;id:string;revision:number;status:'committed'};
export type IdentityDevice={id:string;owner:string;name:string;type:'office'|'private';approved:boolean;reason:string;revision:number};
