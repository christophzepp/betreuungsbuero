import {lstat,mkdir,readdir,realpath,rm,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {verifiedCatalog} from './sealed.ts';
import {backupSafety} from './safety.ts';
import {authenticate,digest,proof,syncDirectory,verifyAuthentication} from './files.ts';

export type RetentionPolicy={
 minimumCopies:number; minimumAgeDays:number; protectedBackupIds:string[];
 // Absent/unknown means that outstanding work cannot be mapped to its recovery points.
 offlineBackupIds?:string[]|null;
};
type Copy={name:string;backupId:string;createdAt:string;sourceIdentity:string;identity:string};
type Checked={copy:Copy;protectedObjects:Set<string>;unassigned:string[]};
type Plan={schemaVersion:2;kind:'backup-retention';plannedAt:string;policy:RetentionPolicy;
 inventory:Copy[];keep:string[];remove:string[];offlineReviewRequired:boolean;fileHolds:{name:string;count:number}[]};
export type SignedRetentionPlan={plan:Plan;authentication:string};

function ids(values:string[]){
 if(!Array.isArray(values)||values.length>10000||values.some(id=>typeof id!=='string'||!uuidPattern.test(id)))throw Error('BACKUP_RETENTION_POLICY');
 return [...new Set(values.map(id=>id.toLowerCase()))].sort();
}
function policy(value:RetentionPolicy){
 if(!value||!Number.isInteger(value.minimumCopies)||value.minimumCopies<2||value.minimumCopies>10000||
   !Number.isInteger(value.minimumAgeDays)||value.minimumAgeDays<1||value.minimumAgeDays>36500||
   Object.keys(value).some(k=>!['minimumCopies','minimumAgeDays','protectedBackupIds','offlineBackupIds'].includes(k)))throw Error('BACKUP_RETENTION_POLICY');
 return {minimumCopies:value.minimumCopies,minimumAgeDays:value.minimumAgeDays,protectedBackupIds:ids(value.protectedBackupIds),
  offlineBackupIds:value.offlineBackupIds==null?null:ids(value.offlineBackupIds)};
}
async function inventory(root:string,key:Uint8Array,now:number):Promise<Checked[]>{
 const result:Checked[]=[],standards=new Map<string,string>();
 let installation:string|undefined;
 for(const name of (await readdir(root)).sort()){
  if(name==='.maintenance-lock')continue;
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(name))throw Error('BACKUP_RETENTION_UNKNOWN_ENTRY');
  const path=join(root,name),stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('BACKUP_RETENTION_UNKNOWN_ENTRY');
  const checked=await verifiedCatalog(path,key),stamp=Date.parse(checked.createdAt);
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString()!==checked.createdAt||stamp>now+300000)throw Error('BACKUP_RETENTION_FUTURE_COPY');
  const safe=backupSafety(checked);
  installation??=safe.installation;
  if(installation!==safe.installation)throw Error('BACKUP_RETENTION_INSTALLATION');
  const id=checked.id.toLowerCase(),previous=standards.get(id);
  if(previous&&previous!==safe.manifest)throw Error('BACKUP_RETENTION_DUPLICATE_ID');
  standards.set(id,safe.manifest);
  const identity=digest(JSON.stringify(await Promise.all(['header.json','catalog.enc'].map(n=>proof(join(path,n),n)))));
  const copy={name,backupId:id,createdAt:checked.createdAt,sourceIdentity:checked.sourceIdentity,identity};
  result.push({copy,protectedObjects:safe.objects,unassigned:safe.unassigned});
 }
 return result;
}
function planFor(checked:Checked[],rules:RetentionPolicy,now:number):Plan{
 if(!Number.isFinite(now))throw Error('BACKUP_RETENTION_TIME');
 const copies=checked.map(c=>c.copy);
 const ordered=[...copies].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.name.localeCompare(b.name,'en'));
 const seen=new Set(ordered.map(c=>c.backupId));
 const held=new Set([...rules.protectedBackupIds,...rules.offlineBackupIds??[]]);
 for(const id of held)if(!seen.has(id))throw Error('BACKUP_RETENTION_MISSING_HOLD');
 const latest=new Set([...seen].slice(0,rules.minimumCopies));
 const offlineReviewRequired=rules.offlineBackupIds==null;
 const keep:string[]=[],remove:string[]=[],fileHolds:Plan['fileHolds']=[];
 // An orphan may be a committed transfer whose database transaction was lost.
 // Count only independent retained recovery points with exactly the same bytes and path.
 const preserved=new Map<string,number>(),counted=new Set<string>();
 for(const {copy,protectedObjects} of checked){
  const keepCopy=offlineReviewRequired||latest.has(copy.backupId)||held.has(copy.backupId)||
    now-Date.parse(copy.createdAt)<rules.minimumAgeDays*86400000;
  if(!keepCopy)continue;
  keep.push(copy.name);
  if(counted.has(copy.backupId))continue;
  counted.add(copy.backupId);
  for(const id of protectedObjects)preserved.set(id,(preserved.get(id)??0)+1);
 }
 const protectedNames=new Set(keep);
 for(const {copy,unassigned} of checked){
  if(protectedNames.has(copy.name))continue;
  const count=unassigned.filter(id=>(preserved.get(id)??0)<rules.minimumCopies).length;
  if(count){fileHolds.push({name:copy.name,count});keep.push(copy.name);}
  else remove.push(copy.name);
 }
 return {schemaVersion:2,kind:'backup-retention',plannedAt:new Date(now).toISOString(),policy:rules,
  inventory:copies,keep:keep.sort(),remove,offlineReviewRequired,fileHolds};
}
async function locked<T>(directory:string,work:(root:string)=>Promise<T>){
 if(!(await lstat(directory)).isDirectory())throw Error('BACKUP_RETENTION_UNKNOWN_ENTRY');
 const root=await realpath(directory),lock=join(root,'.maintenance-lock');
 try{await mkdir(lock,{mode:0o700});}catch{throw Error('BACKUP_RETENTION_BUSY');}
 try{return await work(root);}finally{await rmdir(lock);await syncDirectory(root);}
}
const signedBody=(p:Plan)=>'retention.v2\0'+JSON.stringify(p);
export async function planRetention(root:string,key:Uint8Array,rules:RetentionPolicy,now=Date.now()):Promise<SignedRetentionPlan>{
 const normalized=policy(rules);
 return locked(root,async directory=>{
  const plan=planFor(await inventory(directory,key,now),normalized,now);
  return {plan,authentication:authenticate(signedBody(plan),key)};
 });
}
export async function applyRetention(root:string,key:Uint8Array,signed:SignedRetentionPlan,approvedAuthentication:string,now=Date.now(),currentPolicy?:RetentionPolicy){
 if(!signed||typeof signed.authentication!=='string'||approvedAuthentication!==signed.authentication)throw Error('BACKUP_RETENTION_APPROVAL');
 verifyAuthentication(signedBody(signed.plan),signed.authentication,key);
 const p=signed.plan;
 if(p.schemaVersion!==2||p.kind!=='backup-retention'||!Number.isFinite(now)||!Number.isFinite(Date.parse(p.plannedAt))||
  now<Date.parse(p.plannedAt)||now-Date.parse(p.plannedAt)>3600000)throw Error('BACKUP_RETENTION_PLAN_EXPIRED');
 if(p.offlineReviewRequired)throw Error('BACKUP_RETENTION_OFFLINE_REVIEW');
 if(currentPolicy===undefined)throw Error('BACKUP_RETENTION_CURRENT_POLICY_REQUIRED');
 if(JSON.stringify(policy(currentPolicy))!==JSON.stringify(p.policy))throw Error('BACKUP_RETENTION_POLICY_CHANGED');
 return locked(root,async directory=>{
  const current=await inventory(directory,key,now),expected=planFor(current,policy(p.policy),Date.parse(p.plannedAt));
  if(JSON.stringify(expected)!==JSON.stringify(p))throw Error('BACKUP_RETENTION_CHANGED');
  const removed:string[]=[];
  for(const name of p.remove){
   await rm(join(directory,name),{recursive:true});await syncDirectory(directory);removed.push(name);
  }
  return {removed,kept:p.keep.length,completed:true};
 });
}
