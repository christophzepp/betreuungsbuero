import { createHash,randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open,realpath,lstat,mkdir,link,unlink,readdir } from 'node:fs/promises';
import { join,resolve,sep } from 'node:path';
export async function hashFile(path:string) {
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
  try { const hash=createHash('sha256');let bytes=0;for await(const chunk of file.createReadStream({autoClose:false})){hash.update(chunk);bytes+=chunk.length;}return {sha256:hash.digest('hex'),bytes}; }
  finally {await file.close();}
}
export async function containedFile(root:string,relative:string) {
  if(!relative||relative.includes('\\')||relative.startsWith('/')||relative.split('/').some(x=>!x||x==='.'||x==='..'))throw new Error('UNSAFE_DOCUMENT_PATH');
  const base=await realpath(root),path=resolve(base,relative);
  if(!path.startsWith(base+sep))throw new Error('UNSAFE_DOCUMENT_PATH');
  let part=base;for(const name of relative.split('/')){part=join(part,name);if((await lstat(part)).isSymbolicLink())throw new Error('UNSAFE_DOCUMENT_PATH');}
  if(!(await lstat(path)).isFile())throw new Error('MISSING_DOCUMENT');return path;
}
export async function syncDirectory(path:string) {
 if(process.platform==='win32'){
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('UNSAFE_DOCUMENT_PATH');
  return;
 }
 const dir=await open(path,constants.O_RDONLY|constants.O_DIRECTORY|constants.O_NOFOLLOW);try{await dir.sync();}finally{await dir.close();}}
export async function durableText(path:string,text:string){const file=await open(path,'wx',0o600);try{await file.writeFile(text);await file.sync();}finally{await file.close();}await syncDirectory(resolve(path,'..'));}
export async function* snapshotFiles(root:string,prefix=''):AsyncIterable<string>{
  const entries=await readdir(join(root,prefix),{withFileTypes:true});entries.sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
  for(const entry of entries){const path=prefix+entry.name;if(entry.isDirectory())yield* snapshotFiles(root,path+'/');else yield path;}
}
export async function migrationObjects(root:string) {
  await mkdir(root,{mode:0o700});await syncDirectory(resolve(root,'..'));
  return {
    async write(chunks:AsyncIterable<Uint8Array>,expected?:{sha256:string;bytes:number}) {
      const temporary=join(root,randomUUID()+'.part'),file=await open(temporary,'wx',0o600),hash=createHash('sha256');let bytes=0;
      try {for await(const chunk of chunks){bytes+=chunk.byteLength;hash.update(chunk);await file.writeFile(chunk);}await file.sync();}finally{await file.close();}
      const sha256=hash.digest('hex');if(expected&&(expected.sha256!==sha256||expected.bytes!==bytes))throw new Error('DOCUMENT_MISMATCH');
      const target=join(root,sha256);
      try{await link(temporary,target);}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;const old=await hashFile(target);if(old.sha256!==sha256||old.bytes!==bytes)throw new Error('OBJECT_INTEGRITY');}
      await syncDirectory(root);await unlink(temporary);await syncDirectory(root);return {sha256,bytes};
    },
  };
}
export async function* fileChunks(path:string) {const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);try{yield* file.createReadStream({autoClose:false,highWaterMark:65536});}finally{await file.close();}}
