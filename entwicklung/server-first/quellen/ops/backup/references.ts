import type {PoolClient} from 'pg';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pdfCanonical} from '@betreuungsbuero/contracts/pdf-export';
import {mapFiles,proof,digest,safePath,type FileProof} from './files.ts';
import {documentReferences} from './document-references.ts';
export type StorageRoots={documents:string;artifacts:string};
export async function verifyReferences(db:PoolClient,roots:StorageRoots){
 const referenced=new Map<string,FileProof>();
 async function verify(root:keyof StorageRoots,path:string,bytes:unknown,sha256:unknown){
  if(!Number.isSafeInteger(Number(bytes))||Number(bytes)<0||typeof sha256!=='string'||!/^[a-f0-9]{64}$/.test(sha256))throw Error('BACKUP_REFERENCE_INVALID');
  const p=await proof(safePath(roots[root],path),root+'/'+path);
  if(p.bytes!==Number(bytes)||p.sha256!==sha256)throw Error('BACKUP_REFERENCE_INTEGRITY');referenced.set(p.path,p);
 }
 const {objects}=await documentReferences(db);
 for(const [path,ref] of objects)if(ref.required)await verify('documents',path,ref.bytes,ref.sha256);
 for(const row of (await db.query("SELECT id,manifest FROM poc_report_exports WHERE status='ready'")).rows)await verify('artifacts',row.id+'.pdf',row.manifest.bytes,row.manifest.sha256);
 const rows=(await db.query("SELECT id,snapshot,recipe,status,manifest,'pdf-v1' storage FROM poc_pdf_exports")).rows;
 if((await db.query("SELECT to_regclass('public.poc_file_exports') IS NOT NULL present")).rows[0].present)rows.push(...(await db.query("SELECT id,snapshot,recipe,status,manifest,'file-annotations-v1' storage FROM poc_file_exports")).rows);
 for(const row of rows){
  const prefix=row.storage+'/exports/'+row.id+'/';
  for(const [key,suffix] of [['renderer','.cjs'],['mapping','.bin'],['font','.bin'],['template','.bin'],['lock','.bin']] as const){
   const sha=row.recipe[key];if(sha===null&&key==='template')continue;
   if(typeof sha!=='string'||!/^[a-f0-9]{64}$/.test(sha))throw Error('BACKUP_RECIPE_INVALID');
   const path=row.storage+'/objects/'+sha+suffix,p=await proof(safePath(roots.artifacts,path),'artifacts/'+path);
   if(p.sha256!==sha)throw Error('BACKUP_RECIPE_INTEGRITY');referenced.set(p.path,p);
  }
  if(row.status==='ready'){
   await verify('artifacts',prefix+'output.pdf',row.manifest.bytes,row.manifest.sha256);
   for(const [name,value] of [['snapshot',row.snapshot],['manifest',row.manifest]] as const){const bytes=Buffer.from(pdfCanonical(value));await verify('artifacts',prefix+name+'.json',bytes.length,digest(bytes));}
   if(row.manifest.recipeHash!==digest(pdfCanonical(row.recipe))||row.manifest.snapshotHash!==digest(pdfCanonical(row.snapshot)))throw Error('BACKUP_PDF_DATABASE_MISMATCH');
  }
 }
 return [...referenced.values()].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function runtimeInputs(root:string,manifestFile:string){
 const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
 if(manifest.schemaVersion!==1||!/^[a-f0-9]{64}$/.test(manifest.sourceIdentity)||!Array.isArray(manifest.artifacts)||!manifest.artifacts.length)throw Error('BACKUP_BUILD_MANIFEST_INVALID');
 const files=manifest.artifacts as FileProof[],seen=new Set<string>();
 for(const entry of files){safePath(root,entry.path);if(seen.has(entry.path))throw Error('BACKUP_BUILD_DUPLICATE');seen.add(entry.path);}
 await mapFiles(files,async entry=>{
  const actual=await proof(safePath(root,entry.path),entry.path);
  if(actual.bytes!==entry.bytes||actual.sha256!==entry.sha256)throw Error('BACKUP_RUNTIME_MISMATCH');
 });
 for(const required of ['package.json','package-lock.json','ops/server-main.js','assets/resources/index.json'])if(!seen.has(required))throw Error('BACKUP_RUNTIME_INCOMPLETE');
 return {sourceIdentity:manifest.sourceIdentity as string,files:manifest.artifacts as FileProof[],node:manifest.environment.node as string};
}
