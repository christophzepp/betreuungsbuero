import {uuidPattern} from '@betreuungsbuero/contracts/values';
import {digest} from './files.ts';
import type {BackupManifest} from './snapshot.ts';

// Account for every immutable file, even if a writer did not finish its transaction.
// Keys stay in memory and must not be copied into an operator log or retention plan.
export function backupSafety(m:BackupManifest){
 const invalid=()=>Error('BACKUP_RETENTION_AMBIGUOUS');
 if(typeof m.id!=='string'||!uuidPattern.test(m.id)||!Array.isArray(m.tables)||!Array.isArray(m.references))throw invalid();
 const installation=m.tables.filter(t=>t.name==='public.poc_installation');
 if(installation.length!==1||installation[0].rows!==1||!(/^[a-f0-9]{64}$/).test(installation[0].sha256))throw invalid();
 const refs=new Map(m.references.map(f=>[f.path,f]));
 if(refs.size!==m.references.length)throw invalid();
 const objects=new Set<string>(),unassigned:string[]=[];
 for(const file of m.files){
  if(!/^(?:documents|artifacts)\//.test(file.path))continue;
  const id=digest(JSON.stringify([file.path,file.bytes,file.sha256]));
  objects.add(id);
  const known=refs.get(file.path);
  if(!known)unassigned.push(id);
  else if(known.bytes!==file.bytes||known.sha256!==file.sha256)throw invalid();
  else refs.delete(file.path);
 }
 if(refs.size!==0)throw invalid();
 return {installation:installation[0].sha256,objects,unassigned,manifest:digest(JSON.stringify(m))};
}
