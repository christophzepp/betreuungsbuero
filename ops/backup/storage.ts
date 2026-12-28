import {lstat} from 'node:fs/promises';
import {join} from 'node:path';
import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {copyVerified,mapFiles,tree} from './files.ts';
import {assertRestoreReleased} from '../restore/gate.ts';

type Area='documents'|'artifacts';
const id=uuidPattern.source.slice(1,-1);
const part=new RegExp('^(?:office/)?staging/'+id+'\\.blob\\.'+id+'\\.part$');
const blob=new RegExp('^(?:office/)?objects/'+id+'\\.blob$');
const scratch=new RegExp('^(?:'+id+'\\.'+id+'\\.tmp|(?:pdf-v1|file-annotations-v1)/(?:objects|exports/'+id+')/\\.'+id+')$');
const artifact=new RegExp('^(?:'+id+'\\.pdf|(?:pdf-v1|file-annotations-v1)/(?:objects/[a-f0-9]{64}\\.(?:bin|cjs)|exports/'+id+'/(?:output\\.pdf|manifest\\.json|snapshot\\.json)))$');

async function committed(root:string,kind:Area){
 await assertRestoreReleased(root);
 const names=await tree(root),result:string[]=[];
 for(const name of names){
  if(kind==='documents'){
   if(part.test(name))continue;
   if(!blob.test(name))throw Error('BACKUP_UNEXPECTED_DOCUMENT_FILE');
  }else{
   if(scratch.test(name))continue;
   if(!artifact.test(name))throw Error('BACKUP_UNEXPECTED_ARTIFACT_FILE');
  }
  result.push(name);
 }
 return result;
}

// If a file appeared, was replaced or disappeared while pg_dump or the copy
// ran, the application's maintenance window was not effective.
export async function storageState(root:string,kind:Area){
 return mapFiles(await committed(root,kind),async name=>{
  const info=await lstat(join(root,name),{bigint:true});
  if(!info.isFile()||info.isSymbolicLink())throw Error('BACKUP_NOT_REGULAR');
  return {name,identity:[info.dev,info.ino,info.size,info.mtimeNs,info.ctimeNs,info.nlink].join(':')};
 });
}
export async function copyStorage(source:string,kind:Area,target:string,state:Awaited<ReturnType<typeof storageState>>){
 return mapFiles(state,({name})=>copyVerified(join(source,name),join(target,kind,name),kind+'/'+name));
}
export async function unchangedStorage(source:string,kind:Area,prior:Awaited<ReturnType<typeof storageState>>){
 const current=await storageState(source,kind);
 if(JSON.stringify(prior)!==JSON.stringify(current))throw Error('BACKUP_STORAGE_CHANGED');
}
