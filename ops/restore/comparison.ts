import {lstat,realpath} from 'node:fs/promises';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {verifyBackup} from './restore.ts';
import {verifiedCatalog} from '../backup/sealed.ts';
import {pathsOverlap,type FileProof} from '../backup/files.ts';
import type {BackupManifest} from '../backup/snapshot.ts';

function check(value:unknown):asserts value{if(!value)throw Error('RESTORE_COMPARISON_STOPPED');}
function valid(hash:string){return typeof hash==='string'&&hash.length===64&&/^[a-f0-9]+$/.test(hash);}
function index<T>(values:T[],key:(value:T)=>string){
 const map=new Map<string,T>();
 for(const value of values){
  const k=key(value);
  check(typeof k==='string'&&k.length&&!map.has(k));
  map.set(k,value);
 }
 return map;
}
type Proof={sha256:string};
function differences<T extends Proof>(a:Map<string,T>,b:Map<string,T>,include:(key:string)=>boolean=()=>true){
 let added=0,removed=0,changed=0;
 for(const [k,v] of a){
  if(!include(k))continue;
  const newer=b.get(k);
  if(!newer)removed++;
  else if(newer.sha256!==v.sha256)changed++;
 }
 for(const k of b.keys())if(include(k)&&!a.has(k))added++;
 return {added,removed,changed};
}
function inventory(m:BackupManifest){
 check(uuidPattern.test(m.id)&&new Date(m.createdAt).toISOString()===m.createdAt&&valid(m.sourceIdentity));
 const tables=index(m.tables,t=>t.name);
 for(const t of tables.values())check(valid(t.sha256)&&Number.isSafeInteger(t.rows)&&t.rows>=0);
 for(const name of ['public.poc_installation','public.poc_cases','public.poc_access','public.poc_identity_state'])check(tables.has(name));
 check(tables.get('public.poc_installation')!.rows===1);
 const files=index(m.files,f=>f.path),refs=index(m.references,f=>f.path);
 for(const f of refs.values()){
  const copy=files.get(f.path);
  check(/^(documents|artifacts)\//.test(f.path)&&copy&&copy.sha256===f.sha256&&copy.bytes===f.bytes);
 }
 const roles=index(m.roles,r=>r);
 return {tables,files,refs,roles};
}
const rights=(k:string)=>/^public\.poc_(?:access|identity_.*|case_managers|case_assignments|.*_grants|integration_tokens|secret_values)$/.test(k);
const nonzero=(v:ReturnType<typeof differences>)=>v.added+v.changed+v.removed>0;
export function compare(old:BackupManifest,latest:BackupManifest){
 const a=inventory(old),b=inventory(latest);
 check(old.id!==latest.id&&old.createdAt<latest.createdAt);
 // The installation row includes environment and offline settings. Changes
 // make automatic matching ambiguous even if the underlying office is the same.
 check(a.tables.get('public.poc_installation')!.sha256===b.tables.get('public.poc_installation')!.sha256);
 for(const [name,oldTable] of a.tables){
  const current=b.tables.get(name);
  if(current?.sha256===oldTable.sha256)check(current.rows===oldTable.rows);
 }
 const tables=differences(a.tables,b.tables);
 const permissions=differences(a.tables,b.tables,rights);
 const requiredRolesChanged=a.roles.size!==b.roles.size||[...a.roles.keys()].some(k=>!b.roles.has(k));
 const group=(prefix:string)=>differences<FileProof>(a.files,b.files,k=>k.startsWith(prefix+'/'));
 const references=differences(a.refs,b.refs);
 const documents=group('documents'),artifacts=group('artifacts'),runtime=group('runtime');
 const programChanged=old.sourceIdentity!==latest.sourceIdentity||nonzero(runtime);
 const databaseVersionChanged=old.postgres!==latest.postgres;
 const review=nonzero(tables)||nonzero(references)||nonzero(documents)||nonzero(artifacts)||
   programChanged||requiredRolesChanged||databaseVersionChanged;
 return {schemaVersion:1,status:review?'reconciliation-required':'no-observed-difference',
  tables,permissions,requiredRolesChanged,documents,artifacts,references,runtime,programChanged,databaseVersionChanged,
  accessReviewRequired:true,activationAllowed:false,changed:false};
}
export async function inspect(oldPath:string,latestPath:string,masterPath:string,sealed=false){
 for(const path of [oldPath,latestPath])check((await lstat(path)).isDirectory());
 const [a,b,keyPath]=await Promise.all([oldPath,latestPath,masterPath].map(path=>realpath(path)));
 check(!pathsOverlap(a,b)&&!pathsOverlap(a,keyPath)&&!pathsOverlap(b,keyPath));
 const info=await lstat(masterPath);
 check(info.isFile()&&info.nlink===1);
 const key=await masterKeyFile(keyPath);
 const verify=sealed?verifiedCatalog:verifyBackup;
 try{return compare(await verify(a,key),await verify(b,key));}
 finally{key.fill(0);}
}
