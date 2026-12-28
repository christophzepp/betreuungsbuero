import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {constants} from 'node:fs';
import {open,mkdir,lstat,readdir,realpath} from 'node:fs/promises';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
import path from 'node:path';

// Independent files share a small IO budget. Preserve catalog order and drain
// started work before the caller rolls back, removes staging, or clears a key.
export async function mapFiles<T,U>(items:readonly T[],work:(item:T,index:number)=>Promise<U>):Promise<U[]>{
 const results=new Array<U>(items.length);
 let next=0,failed=false,error:unknown;
 async function worker(){
  while(!failed&&next<items.length){
   const index=next++;
   try{results[index]=await work(items[index],index);}
   catch(cause){if(!failed){failed=true;error=cause;}}
  }
 }
 await Promise.all(Array.from({length:Math.min(4,items.length)},worker));
 if(failed)throw error;
 return results;
}

export type FileProof={path:string;bytes:number;sha256:string};
export const digest=(data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex');
export function containsPath(root:string,target:string,syntax=path){const part=syntax.relative(root,target);return part===''||(!syntax.isAbsolute(part)&&part!=='..'&&!part.startsWith('..'+syntax.sep));}
export const pathsOverlap=(a:string,b:string,syntax=path)=>containsPath(a,b,syntax)||containsPath(b,a,syntax);
export function safePath(root:string,path:string){
 if(!path||path.includes('\\')||path.includes(':')||path.includes('\0')||isAbsolute(path)||path.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('BACKUP_PATH_INVALID');
 const target=resolve(root,path);if(relative(root,target).startsWith('..'))throw Error('BACKUP_PATH_INVALID');return target;
}
export async function regular(path:string){
 const resolved=resolve(path);let parent=dirname(resolved);
 while(parent!==dirname(parent)){if((await lstat(parent)).isSymbolicLink())throw Error('BACKUP_SYMLINK');parent=dirname(parent);}
 const stat=await lstat(resolved);if(!stat.isFile()||stat.isSymbolicLink())throw Error('BACKUP_NOT_REGULAR');
 return open(resolved,constants.O_RDONLY|constants.O_NOFOLLOW);
}
export async function proof(path:string,name:string):Promise<FileProof>{
 const file=await regular(path);try{const before=await file.stat(),h=createHash('sha256');let bytes=0;
  for await(const chunk of file.createReadStream({autoClose:false})){h.update(chunk);bytes+=chunk.length;}
  const after=await file.stat();if(bytes!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs)throw Error('BACKUP_FILE_CHANGED');
  return {path:name,bytes,sha256:h.digest('hex')};
 }finally{await file.close();}
}
export async function copyVerified(source:string,target:string,name:string,expected?:Omit<FileProof,'path'>):Promise<FileProof>{
 await mkdir(dirname(target),{recursive:true,mode:0o700});const input=await regular(source);
 let output:Awaited<ReturnType<typeof open>>|undefined;
 try{output=await open(target,'wx',0o600);const before=await input.stat(),h=createHash('sha256');let bytes=0;
  for await(const chunk of input.createReadStream({autoClose:false})){h.update(chunk);bytes+=chunk.length;await output.writeFile(chunk);}
  const after=await input.stat(),result={path:name,bytes,sha256:h.digest('hex')};
  if(bytes!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||expected&&(bytes!==expected.bytes||result.sha256!==expected.sha256))throw Error('BACKUP_FILE_INTEGRITY');
  await output.sync();return result;
 }finally{await Promise.all([input.close(),output?.close()]);}
}
export async function tree(root:string,prefix=''):Promise<string[]>{
 const stat=await lstat(root);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('BACKUP_DIRECTORY_INVALID');
 const result:string[]=[];
 const items=await readdir(root,{withFileTypes:true});
 for(const info of items.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
  const path=join(root,info.name),key=prefix+info.name;
  if(info.isSymbolicLink())throw Error('BACKUP_SYMLINK');
  if(info.isDirectory())result.push(...await tree(path,key+'/'));else if(info.isFile())result.push(key);else throw Error('BACKUP_SPECIAL_FILE');
 }return result;
}
export async function privateWrite(path:string,body:string){const file=await open(path,'wx',0o600);try{await file.writeFile(body);await file.sync();}finally{await file.close();}}
export async function syncDirectory(path:string){if(process.platform==='win32')return;const file=await open(path,'r');try{await file.sync();}finally{await file.close();}}
export async function syncTree(path:string){for(const info of await readdir(path,{withFileTypes:true})){const child=join(path,info.name);if(info.isSymbolicLink())throw Error('BACKUP_SYMLINK');if(info.isDirectory())await syncTree(child);}await syncDirectory(path);}
export function authenticate(body:string,key:Uint8Array){if(key.length!==32)throw Error('BACKUP_KEY_INVALID');return createHmac('sha256',key).update('betreuungsbuero-backup.v1\0').update(body).digest('hex');}
export function verifyAuthentication(body:string,mac:string,key:Uint8Array){if(!/^[a-f0-9]{64}$/.test(mac)||!timingSafeEqual(Buffer.from(authenticate(body,key),'hex'),Buffer.from(mac,'hex')))throw Error('BACKUP_AUTHENTICATION_FAILED');}
export async function distinctRoots(paths:string[]){const roots=await Promise.all(paths.map(p=>realpath(p)));for(let i=0;i<roots.length;i++)for(let j=i+1;j<roots.length;j++)if(pathsOverlap(roots[i],roots[j]))throw Error('BACKUP_ROOTS_OVERLAP');return roots;}
