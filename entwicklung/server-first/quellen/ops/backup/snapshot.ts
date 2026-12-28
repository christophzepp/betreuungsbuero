import {Pool,type PoolClient,type PoolConfig} from 'pg';
import {mkdir,rename,realpath,lstat,chmod} from 'node:fs/promises';
import {join,dirname,basename,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {mapFiles,copyVerified,proof,privateWrite,syncDirectory,syncTree,authenticate,distinctRoots,pathsOverlap,type FileProof} from './files.ts';
import {tables,qualified,fingerprints,requiredRoles,pgTool,localDatabase,type TableProof} from './postgres.ts';
import {verifyReferences,runtimeInputs,type StorageRoots} from './references.ts';
import {storageState,copyStorage,unchangedStorage} from './storage.ts';
export type BackupManifest={schemaVersion:1;id:string;createdAt:string;sourceIdentity:string;node:string;postgres:string;roles:string[];tables:TableProof[];references:FileProof[];files:FileProof[];keyRequired:true;configurationIncluded:false;mode:'quiesced-logical';};
export type BackupInput=StorageRoots&{database:PoolConfig;pgBin:string;runtime:string;buildManifest:string;destination:string;key:Uint8Array};
// The write barrier and the repeatable-read snapshot have different lifetimes.
// Establish the reader's view while the barrier is held. Keep ACCESS SHARE
// until pg_dump has imported that exact snapshot, preventing TRUNCATE/DDL.
export async function beginBackupView(barrier:PoolClient,reader:PoolClient){
 const names=await tables(barrier);
 if(!names.includes('public.poc_identity_state'))throw Error('BACKUP_SCHEMA_UNSUPPORTED');
 const list=names.map(qualified).join(',');
 const limits="SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='15min'";
 await barrier.query('BEGIN');
 await barrier.query(limits);
 await barrier.query('LOCK TABLE '+list+' IN SHARE MODE');
 await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 await reader.query(limits);
 await reader.query('LOCK TABLE '+list+' IN ACCESS SHARE MODE');
 if(JSON.stringify(await tables(reader))!==JSON.stringify(names))throw Error('BACKUP_SCHEMA_CHANGED');
 return String((await reader.query('SELECT pg_export_snapshot() id')).rows[0].id);
}
export async function backup(input:BackupInput){
 localDatabase(input.database);
 const [documents,artifacts,runtime]=await distinctRoots([input.documents,input.artifacts,input.runtime]);
 const parent=await realpath(dirname(resolve(input.destination))),destination=join(parent,basename(input.destination));
 for(const root of [documents,artifacts,runtime])if(pathsOverlap(root,destination))throw Error('BACKUP_DESTINATION_OVERLAP');
 try{await lstat(destination);throw Error('BACKUP_DESTINATION_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const build=await runtimeInputs(runtime,input.buildManifest),temporary=destination+'.partial-'+randomUUID();await mkdir(temporary,{mode:0o700});
 // Copy and sync the immutable, manifest-bound runtime before blocking case writes.
 // The copied program is independent of the database snapshot and will be authenticated with it.
 const program=await mapFiles(build.files,file=>copyVerified(join(runtime,file.path),join(temporary,'runtime',file.path),'runtime/'+file.path,file));
 await syncTree(join(temporary,'runtime'));
 const pool=new Pool({...input.database,max:2});
 let db:PoolClient|undefined,barrier:PoolClient|undefined;
 try{
  db=await pool.connect();
  barrier=await pool.connect();
  const snapshot=await beginBackupView(barrier,db);
  const createdAt=new Date().toISOString();
  const documentState=await storageState(documents,'documents'),artifactState=await storageState(artifacts,'artifacts');
  const references=await verifyReferences(db,{documents,artifacts}),roles=await requiredRoles(db);
  const files:FileProof[]=[];
  for(const file of await copyStorage(documents,'documents',temporary,documentState))files.push(file);
  for(const file of await copyStorage(artifacts,'artifacts',temporary,artifactState))files.push(file);
  for(const file of program)files.push(file);
  // A file that was verified before the dump must be the exact copy being committed.
  const copies=new Map(files.map(f=>[f.path,f]));
  for(const ref of references){const copy=copies.get(ref.path);if(!copy||copy.bytes!==ref.bytes||copy.sha256!==ref.sha256)throw Error('BACKUP_REFERENCE_COPY_CHANGED');}
  await unchangedStorage(documents,'documents',documentState);
  await unchangedStorage(artifacts,'artifacts',artifactState);
  await barrier.query('COMMIT');
  barrier.release();barrier=undefined;
  const tableProofs=await fingerprints(db);
  const dump=join(temporary,'database.dump');
  await pgTool(input.pgBin,'pg_dump',input.database,['--format=custom','--compress=0','--snapshot='+snapshot,'--file='+dump]);
  await chmod(dump,0o600);
  files.push(await proof(dump,'database.dump'));
  const manifest:BackupManifest={schemaVersion:1,id:randomUUID(),createdAt,sourceIdentity:build.sourceIdentity,node:build.node,postgres:String((await db.query('SHOW server_version')).rows[0].server_version),roles,tables:tableProofs,references,files:files.sort((a,b)=>a.path<b.path?-1:1),keyRequired:true,configurationIncluded:false,mode:'quiesced-logical'};
  const body=JSON.stringify(manifest,null,2)+'\n';await privateWrite(join(temporary,'manifest.json'),body);await privateWrite(join(temporary,'manifest.hmac'),authenticate(body,input.key)+'\n');
  for(const name of ['documents','artifacts','runtime'])await mkdir(join(temporary,name),{recursive:true,mode:0o700});
  await syncTree(join(temporary,'documents'));await syncTree(join(temporary,'artifacts'));
  await syncDirectory(temporary);
  await unchangedStorage(documents,'documents',documentState);
  await unchangedStorage(artifacts,'artifacts',artifactState);
  await db.query('COMMIT');await rename(temporary,destination);await syncDirectory(parent);
  return manifest;
 }finally{
  // Closing either connection also rolls back a partially initialized transaction.
  barrier?.release(true);db?.release(true);await pool.end();
 }
}
