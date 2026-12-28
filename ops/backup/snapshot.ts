import {Pool,type PoolConfig} from 'pg';
import {mkdir,rename,realpath,lstat,chmod} from 'node:fs/promises';
import {join,dirname,basename,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {mapFiles,copyVerified,proof,privateWrite,syncDirectory,syncTree,authenticate,distinctRoots,pathsOverlap,type FileProof} from './files.ts';
import {tables,qualified,fingerprints,requiredRoles,pgTool,localDatabase,type TableProof} from './postgres.ts';
import {verifyReferences,runtimeInputs,type StorageRoots} from './references.ts';
import {storageState,copyStorage,unchangedStorage} from './storage.ts';
export type BackupManifest={schemaVersion:1;id:string;createdAt:string;sourceIdentity:string;node:string;postgres:string;roles:string[];tables:TableProof[];references:FileProof[];files:FileProof[];keyRequired:true;configurationIncluded:false;mode:'quiesced-logical';};
export type BackupInput=StorageRoots&{database:PoolConfig;pgBin:string;runtime:string;buildManifest:string;destination:string;key:Uint8Array};
export async function backup(input:BackupInput){
 localDatabase(input.database);
 const [documents,artifacts,runtime]=await distinctRoots([input.documents,input.artifacts,input.runtime]);
 const parent=await realpath(dirname(resolve(input.destination))),destination=join(parent,basename(input.destination));
 for(const root of [documents,artifacts,runtime])if(pathsOverlap(root,destination))throw Error('BACKUP_DESTINATION_OVERLAP');
 try{await lstat(destination);throw Error('BACKUP_DESTINATION_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const build=await runtimeInputs(runtime,input.buildManifest),temporary=destination+'.partial-'+randomUUID();await mkdir(temporary,{mode:0o700});
 const pool=new Pool({...input.database,max:1}),db=await pool.connect();
 try{
  const names=await tables(db);
  if(!names.includes('public.poc_identity_state'))throw Error('BACKUP_SCHEMA_UNSUPPORTED');
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await db.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='15min'");
  // Acquire write barriers before taking the first repeatable-read snapshot.
  await db.query('LOCK TABLE '+names.map(qualified).join(',')+' IN SHARE MODE');
  if(JSON.stringify(await tables(db))!==JSON.stringify(names))throw Error('BACKUP_SCHEMA_CHANGED');
  const documentState=await storageState(documents,'documents'),artifactState=await storageState(artifacts,'artifacts');
  const snapshot=String((await db.query('SELECT pg_export_snapshot() id')).rows[0].id);
  const references=await verifyReferences(db,{documents,artifacts}),tableProofs=await fingerprints(db),roles=await requiredRoles(db);
  const dump=join(temporary,'database.dump');
  await pgTool(input.pgBin,'pg_dump',input.database,['--format=custom','--compress=0','--snapshot='+snapshot,'--file='+dump]);
  await chmod(dump,0o600);
  const files:FileProof[]=[await proof(dump,'database.dump')];
  for(const file of await copyStorage(documents,'documents',temporary,documentState))files.push(file);
  for(const file of await copyStorage(artifacts,'artifacts',temporary,artifactState))files.push(file);
  const program=await mapFiles(build.files,file=>copyVerified(join(runtime,file.path),join(temporary,'runtime',file.path),'runtime/'+file.path,file));
  for(const file of program)files.push(file);
  // A file that was verified before the dump must be the exact copy being committed.
  const copies=new Map(files.map(f=>[f.path,f]));
  for(const ref of references){const copy=copies.get(ref.path);if(!copy||copy.bytes!==ref.bytes||copy.sha256!==ref.sha256)throw Error('BACKUP_REFERENCE_COPY_CHANGED');}
  const manifest:BackupManifest={schemaVersion:1,id:randomUUID(),createdAt:new Date().toISOString(),sourceIdentity:build.sourceIdentity,node:build.node,postgres:String((await db.query('SHOW server_version')).rows[0].server_version),roles,tables:tableProofs,references,files:files.sort((a,b)=>a.path<b.path?-1:1),keyRequired:true,configurationIncluded:false,mode:'quiesced-logical'};
  const body=JSON.stringify(manifest,null,2)+'\n';await privateWrite(join(temporary,'manifest.json'),body);await privateWrite(join(temporary,'manifest.hmac'),authenticate(body,input.key)+'\n');
  for(const name of ['documents','artifacts','runtime'])await mkdir(join(temporary,name),{recursive:true,mode:0o700});
  await syncTree(temporary);
  await unchangedStorage(documents,'documents',documentState);
  await unchangedStorage(artifacts,'artifacts',artifactState);
  await db.query('COMMIT');await rename(temporary,destination);await syncDirectory(parent);
  return manifest;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();await pool.end();}
}
