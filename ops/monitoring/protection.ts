export type ProtectionInput={now:number;profile:'single-server'|'redundant';backupVerifiedAt:number|null;backupCreatedAt:number|null;backupMaximumAgeMs:number;services:{name:string;ready:boolean}[];replica?:{databaseSynchronous:boolean;documentsSynchronous:boolean;fenced:boolean;restoreRehearsed:boolean};};
export function protectionStatus(input:ProtectionInput){
 if(!Number.isFinite(input.now)||!Number.isSafeInteger(input.backupMaximumAgeMs)||input.backupMaximumAgeMs<=0||!['single-server','redundant'].includes(input.profile)||!Array.isArray(input.services)||!input.services.length||input.services.some(s=>!/^[a-z][a-z0-9-]{0,39}$/.test(s.name)||typeof s.ready!=='boolean'))throw Error('PROTECTION_INPUT_INVALID');
 const findings:string[]=[];
 const verified=input.backupVerifiedAt,created=input.backupCreatedAt;
 if(verified===null||created===null)findings.push('BACKUP_UNVERIFIED');
 else if(!Number.isFinite(verified)||!Number.isFinite(created)||verified>input.now||created>input.now||verified<created)findings.push('BACKUP_TIME_INVALID');
 else {if(input.now-created>input.backupMaximumAgeMs)findings.push('BACKUP_TOO_OLD');if(input.now-verified>input.backupMaximumAgeMs)findings.push('BACKUP_VERIFICATION_TOO_OLD');}
 for(const service of input.services)if(!service.ready)findings.push('SERVICE_UNAVAILABLE:'+service.name);
 if(input.profile==='redundant'){
  if(!input.replica?.databaseSynchronous)findings.push('DATABASE_REPLICA_UNCONFIRMED');
  if(!input.replica?.documentsSynchronous)findings.push('DOCUMENT_REPLICA_UNCONFIRMED');
  if(!input.replica?.fenced)findings.push('FAILOVER_FENCING_UNCONFIRMED');
  if(!input.replica?.restoreRehearsed)findings.push('FAILOVER_REHEARSAL_MISSING');
 }
 return {schemaVersion:1,profile:input.profile,status:findings.length?'attention':'ready',findings,checkedAt:new Date(input.now).toISOString(),guaranteedRpoMs:null,guaranteedRtoMs:null};
}
// Emit only changed states. The caller persists this digest atomically after delivery.
export function protectionEvent(previous:string|undefined,current:ReturnType<typeof protectionStatus>){const state=JSON.stringify({profile:current.profile,status:current.status,findings:current.findings});return {state,event:state===previous?null:{kind:current.status==='ready'?'protection-recovered':'protection-attention',...current}};}
