import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,realpath,lstat,rename,rm,open} from 'node:fs/promises';
import {join,dirname,resolve,basename} from 'node:path';
import type {BackupManifest} from './snapshot.ts';
import {verifyBackup} from '../restore/restore.ts';
import {mapFiles,tree,proof,regular,safePath,pathsOverlap,privateWrite,syncTree,syncDirectory,digest,verifyAuthentication,type FileProof} from './files.ts';
import {archiveKey,sealBytes,openBytes,sealFile,openFile} from './sealed-crypto.ts';

type Header={schemaVersion:1;kind:'encrypted-backup';id:string;salt:string};
type Catalog={schemaVersion:1;backupId:string;createdAt:string;sourceIdentity:string;files:FileProof[]};
const objectName=(index:number)=>String(index).padStart(8,'0')+'.enc';
async function bounded(path:string,limit:number){const file=await regular(path);try{if((await file.stat()).size>limit)throw Error('BACKUP_METADATA_LIMIT');return await file.readFile();}finally{await file.close();}}
async function newTarget(source:string,destination:string){
 const parent=await realpath(dirname(resolve(destination))),target=join(parent,basename(destination));
 if(pathsOverlap(source,target))throw Error('BACKUP_DESTINATION_OVERLAP');
 try{await lstat(target);throw Error('BACKUP_DESTINATION_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
 // Claim the destination atomically. It contains no valid header until all bytes are durable.
 await mkdir(target,{mode:0o700});return {parent,target};
}
export async function sealBackup(archive:string,destination:string,master:Uint8Array){
 const source=await realpath(archive),manifest=await verifyBackup(source,master);
 const header:Header={schemaVersion:1,kind:'encrypted-backup',id:randomUUID(),salt:randomBytes(32).toString('hex')};
 const key=archiveKey(master,header.salt),context=JSON.stringify(header),{parent,target}=await newTarget(source,destination);
 let completed=false;
 try{
  const verified=new Map(manifest.files.map(f=>[f.path,f]));
  const names=await tree(source);
  if(names.length!==verified.size+2)throw Error('BACKUP_CATALOG_MISMATCH');
  const files=await mapFiles(names,async (name,i)=>{
   const path=safePath(source,name),object=objectName(i);
   // sealFile checks the streamed bytes against the authenticated manifest.
   const expected=verified.get(name)??(['manifest.json','manifest.hmac'].includes(name)?await proof(path,name):undefined);
   if(!expected)throw Error('BACKUP_CATALOG_MISMATCH');
   await sealFile(path,join(target,object),key,context+'\0'+object,expected);
   return expected;
  });
  // The encrypted catalog hides document names, hashes, source identity and backup date.
  const catalog:Catalog={schemaVersion:1,backupId:manifest.id,createdAt:manifest.createdAt,sourceIdentity:manifest.sourceIdentity,files};
  const out=await open(join(target,'catalog.enc'),'wx',0o600);try{await out.writeFile(sealBytes(Buffer.from(JSON.stringify(catalog)),key,context+'\0catalog'));await out.sync();}finally{await out.close();}
  await syncTree(target);await privateWrite(join(target,'header.partial'),context+'\n');
  await rename(join(target,'header.partial'),join(target,'header.json'));await syncDirectory(target);await syncDirectory(parent);
  const checked=await verifySealed(target,master);completed=true;return checked;
 }finally{key.fill(0);if(!completed)await rm(target,{recursive:true,force:true});}
}
async function readCatalog(archive:string,master:Uint8Array){
 const root=await realpath(archive);let header:Header;
 try{header=JSON.parse((await bounded(join(root,'header.json'),2048)).toString('utf8'));}catch{throw Error('BACKUP_HEADER_INVALID');}
 if(header.schemaVersion!==1||header.kind!=='encrypted-backup'||!/^[-a-f0-9]{36}$/.test(header.id)||!/^[a-f0-9]{64}$/.test(header.salt)||Object.keys(header).sort().join(',')!=='id,kind,salt,schemaVersion')throw Error('BACKUP_HEADER_INVALID');
 const key=archiveKey(master,header.salt),context=JSON.stringify(header);
 try{const catalog=JSON.parse(openBytes(await bounded(join(root,'catalog.enc'),64*1024*1024),key,context+'\0catalog').toString('utf8')) as Catalog;
  if(catalog.schemaVersion!==1||!/^[-a-f0-9]{36}$/.test(catalog.backupId)||!Number.isFinite(Date.parse(catalog.createdAt))||!/^[a-f0-9]{64}$/.test(catalog.sourceIdentity)||!Array.isArray(catalog.files)||catalog.files.length<3||catalog.files.length>100000)throw Error('BACKUP_CATALOG_INVALID');
  const names=new Set<string>();for(const f of catalog.files){safePath(root,f.path);const normalized=f.path.toLowerCase();if(names.has(normalized)||!Number.isSafeInteger(f.bytes)||f.bytes<0||f.bytes>Number.MAX_SAFE_INTEGER-28||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error('BACKUP_CATALOG_INVALID');names.add(normalized);}
  for(const required of ['manifest.json','manifest.hmac','database.dump','runtime/package.json'])if(!names.has(required))throw Error('BACKUP_CATALOG_INVALID');
  const expected=new Set(['header.json','catalog.enc',...catalog.files.map((_,i)=>objectName(i))]),actual=await tree(root);
  if(actual.length!==expected.size||actual.some(n=>!expected.has(n)))throw Error('BACKUP_CIPHERTEXT_INVENTORY');
  const metadata=async(name:string,limit:number)=>{const index=catalog.files.findIndex(f=>f.path===name),entry=catalog.files[index];if(!entry||entry.bytes>limit)throw Error('BACKUP_METADATA_LIMIT');const clear=openBytes(await bounded(join(root,objectName(index)),limit+28),key,context+'\0'+objectName(index));if(clear.length!==entry.bytes||digest(clear)!==entry.sha256)throw Error('BACKUP_FILE_INTEGRITY');return clear.toString('utf8');};
  const body=await metadata('manifest.json',32*1024*1024),mac=(await metadata('manifest.hmac',65)).trim();verifyAuthentication(body,mac,master);
  const manifest=JSON.parse(body);if(manifest.schemaVersion!==1||manifest.mode!=='quiesced-logical'||manifest.id!==catalog.backupId||manifest.createdAt!==catalog.createdAt||manifest.sourceIdentity!==catalog.sourceIdentity||!Array.isArray(manifest.files))throw Error('BACKUP_CATALOG_MISMATCH');
  const original=catalog.files.filter(f=>!['manifest.json','manifest.hmac'].includes(f.path)).sort((a,b)=>a.path<b.path?-1:1);
  if(JSON.stringify(original)!==JSON.stringify(manifest.files))throw Error('BACKUP_CATALOG_MISMATCH');
  return {root,key,context,catalog,manifest:manifest as BackupManifest};
 }catch(e){key.fill(0);throw e;}
}
export async function verifiedCatalog(archive:string,master:Uint8Array){
 const {root,key,context,catalog,manifest}=await readCatalog(archive,master);
 try{await mapFiles(catalog.files,(file,i)=>openFile(join(root,objectName(i)),undefined,key,context+'\0'+objectName(i),file));
  return manifest;
 }finally{key.fill(0);}
}
export async function verifySealed(archive:string,master:Uint8Array){
 const m=await verifiedCatalog(archive,master);
 return {schemaVersion:1 as const,encrypted:true as const,verified:true as const,backupId:m.id,createdAt:m.createdAt,sourceIdentity:m.sourceIdentity,files:m.files.length+2};
}
export async function unsealBackup(archive:string,destination:string,master:Uint8Array){
 const {root,key,context,catalog}=await readCatalog(archive,master);let target:string|undefined,completed=false;
 try{const fresh=await newTarget(root,destination);target=fresh.target;
  // Stage every plaintext file under a random directory, then authenticate the original backup.
  const staging=join(target,'.opening-'+randomUUID());await mkdir(staging,{mode:0o700});
  await mapFiles(catalog.files,async (file,i)=>{
   const path=safePath(staging,file.path);
   await mkdir(dirname(path),{recursive:true,mode:0o700});
   await openFile(join(root,objectName(i)),path,key,context+'\0'+objectName(i),file);
  });
  const manifest=await verifyBackup(staging,master);if(manifest.id!==catalog.backupId||manifest.sourceIdentity!==catalog.sourceIdentity||manifest.createdAt!==catalog.createdAt)throw Error('BACKUP_CATALOG_MISMATCH');
  // A restore cannot use the destination before the complete authenticated subtree exists.
  await syncTree(staging);await rename(staging,join(target,'verified'));await syncDirectory(target);await syncDirectory(fresh.parent);completed=true;
  return {verified:true,backupId:manifest.id,archive:join(target,'verified'),activated:false};
 }finally{key.fill(0);if(target&&!completed)await rm(target,{recursive:true,force:true});}
}
