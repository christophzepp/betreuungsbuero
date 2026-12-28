import {Pool,type PoolConfig} from 'pg';
import {mkdir,readFile,realpath,lstat} from 'node:fs/promises';
import {join,resolve,dirname,basename} from 'node:path';
import {mapFiles,copyVerified,proof,regular,tree,safePath,privateWrite,verifyAuthentication,syncTree,pathsOverlap} from '../backup/files.ts';
import {fingerprints,identifier,pgTool,tables,localDatabase} from '../backup/postgres.ts';
import {verifyReferences} from '../backup/references.ts';
import type {BackupManifest} from '../backup/snapshot.ts';
export async function verifyBackup(directory:string,key:Uint8Array):Promise<BackupManifest>{
 const root=await realpath(directory),file=await regular(join(root,'manifest.json'));let body:string;
 try{if((await file.stat()).size>32*1024*1024)throw Error('BACKUP_MANIFEST_LIMIT');body=await file.readFile('utf8');}finally{await file.close();}
 const macFile=await regular(join(root,'manifest.hmac'));let mac:string;try{if((await macFile.stat()).size!==65)throw Error('BACKUP_MAC_INVALID');mac=(await macFile.readFile('utf8')).trim();}finally{await macFile.close();}
 verifyAuthentication(body,mac,key);const m=JSON.parse(body) as BackupManifest;
 if(m.schemaVersion!==1||m.mode!=='quiesced-logical'||!Array.isArray(m.files)||!Array.isArray(m.tables)||!Array.isArray(m.roles)||m.keyRequired!==true||m.configurationIncluded!==false||!/^[a-f0-9]{64}$/.test(m.sourceIdentity))throw Error('BACKUP_MANIFEST_INVALID');
 const names=new Set<string>();
 for(const f of m.files){safePath(root,f.path);if(names.has(f.path)||!Number.isSafeInteger(f.bytes)||f.bytes<0||!/^[a-f0-9]{64}$/.test(f.sha256)||!(/^(documents|artifacts|runtime)\//.test(f.path)||f.path==='database.dump'))throw Error('BACKUP_MANIFEST_INVALID');names.add(f.path);}
 await mapFiles(m.files,async f=>{
  const p=await proof(join(root,f.path),f.path);
  if(p.bytes!==f.bytes||p.sha256!==f.sha256)throw Error('BACKUP_FILE_INTEGRITY');
 });
 if(!names.has('database.dump')||!names.has('runtime/package.json'))throw Error('BACKUP_MANIFEST_INCOMPLETE');
 const all=await tree(root);if(all.length!==names.size+2||all.some(n=>!names.has(n)&&n!=='manifest.json'&&n!=='manifest.hmac'))throw Error('BACKUP_UNLISTED_FILE');
 return m;
}
export type RestoreInput={archive:string;destination:string;database:PoolConfig;pgBin:string;key:Uint8Array};
export async function restore(input:RestoreInput){
 localDatabase(input.database);
 const archive=await realpath(input.archive),manifest=await verifyBackup(archive,input.key),parent=await realpath(dirname(resolve(input.destination))),destination=join(parent,basename(input.destination));
 if(pathsOverlap(destination,archive))throw Error('RESTORE_PATH_OVERLAP');
 try{await lstat(destination);throw Error('RESTORE_DESTINATION_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 const pool=new Pool({...input.database,max:2}),db=await pool.connect();
 try{
  if((await tables(db)).length||(await db.query("SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND prokind IN ('f','p') UNION ALL SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace UNION ALL SELECT 1 FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%' LIMIT 1")).rowCount)throw Error('RESTORE_DATABASE_NOT_EMPTY');
  if((await db.query('SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() LIMIT 1')).rowCount)throw Error('RESTORE_DATABASE_IN_USE');
  // No clean/drop option: an existing application database can never be overwritten.
  for(const role of manifest.roles){if(!/^[a-z_][a-z0-9_]{0,62}$/.test(role))throw Error('RESTORE_ROLE_INVALID');const row=(await db.query('SELECT * FROM pg_roles WHERE rolname=$1',[role])).rows[0];
   if(row){if(row.rolsuper||row.rolcreaterole||row.rolcreatedb||row.rolreplication||row.rolbypassrls||(await db.query('SELECT 1 FROM pg_auth_members WHERE member=$1 OR roleid=$1 LIMIT 1',[row.oid])).rowCount)throw Error('RESTORE_ROLE_UNSAFE');}
   else await db.query('CREATE ROLE '+identifier(role)+' NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS');
  }
  await mkdir(destination,{mode:0o700});for(const name of ['documents','artifacts','runtime'])await mkdir(join(destination,name),{mode:0o700});
  for(const name of ['documents','artifacts'])await privateWrite(join(destination,name,'.restore-quarantine'),manifest.id+'\n');
  await mapFiles(manifest.files,f=>copyVerified(safePath(archive,f.path),safePath(destination,f.path),f.path,f));
  await privateWrite(join(destination,'manifest.json'),await readFile(join(archive,'manifest.json'),'utf8'));await privateWrite(join(destination,'manifest.hmac'),await readFile(join(archive,'manifest.hmac'),'utf8'));
  await pgTool(input.pgBin,'pg_restore',input.database,['--single-transaction','--exit-on-error','--no-owner','--dbname='+String(input.database.database),join(destination,'database.dump')]);
  const verified=await verifyRestored(pool,destination,manifest);
  await privateWrite(join(destination,'restore-proof.json'),JSON.stringify(verified,null,2)+'\n');await syncTree(destination);return verified;
 }finally{db.release();await pool.end();}
}
export async function verifyRestored(pool:Pool,root:string,manifest:BackupManifest){
 const db=await pool.connect();try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const actual=await fingerprints(db);
  if(JSON.stringify(actual)!==JSON.stringify(manifest.tables))throw Error('RESTORE_TABLE_MISMATCH');
  const refs=await verifyReferences(db,{documents:join(root,'documents'),artifacts:join(root,'artifacts')});if(JSON.stringify(refs)!==JSON.stringify(manifest.references))throw Error('RESTORE_REFERENCE_MISMATCH');
  await mapFiles(manifest.files,async f=>{
   const p=await proof(safePath(root,f.path),f.path);
   if(p.sha256!==f.sha256||p.bytes!==f.bytes)throw Error('RESTORE_FILE_MISMATCH');
  });
  await db.query('COMMIT');return {schemaVersion:1,backupId:manifest.id,sourceIdentity:manifest.sourceIdentity,verified:true,quarantined:true,activated:false,tables:actual.length,rows:actual.reduce((n,t)=>n+t.rows,0),files:manifest.files.length,references:refs.length};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
