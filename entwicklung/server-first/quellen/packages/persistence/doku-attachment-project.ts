import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {fileImportId,type FileImportPlan} from './file-import-project.ts';
import {canonical,digest,scalar} from './migration-values.ts';
import {sqliteSnapshot} from './migration-source.ts';

type LegacyLink={entry:string;slot:string;file:string;detail:string};
type Fields=Record<string,unknown>;
export type Reference={legacyCase:string;entry:string;slot:string};
const key=(entry:string,slot:string)=>canonical([entry,slot]);
export const refKey=(r:Reference)=>canonical([r.legacyCase,r.entry,r.slot]);
export function requireLink(test:unknown,code:string):asserts test{
 if(!test)throw Error('DOKU_IMPORT_'+code);
}
function object(v:unknown):v is Fields{return !!v&&typeof v==='object'&&!Array.isArray(v);}
function id(v:unknown):v is string{return typeof v==='string'&&v.trim().length>0&&v.length<=500&&!v.includes('\0');}

// Previously imported AP19 plans do not include doc_links. Read only the original,
// sealed AP10 snapshot. Its identity must still match both approved imports.
export async function photoLinks(root:string,source:string){
 const s=await sqliteSnapshot(root);
 try{
  requireLink(s.sourceIdentity===source,'SNAPSHOT');
  const table=(await s.reader.tables()).find(t=>t.name==='doc_links'),links:LegacyLink[]=[];
  if(!table)return links;
  const cols=table.columns.map(c=>c.name);
  requireLink(['module','owner_id','slot','file_id'].every(k=>cols.includes(k)),'LINK_COLUMNS');
  let bytes=0;
  for await(const row of s.reader.rows('doc_links')){
   const read=(name:string)=>scalar(row.cells[cols.indexOf(name)]);
   if(read('module')!=='doku-photo')continue;
   const entry=read('owner_id'),slot=read('slot'),file=read('file_id'),detail=cols.includes('detail_json')?read('detail_json'):'{}';
   requireLink(id(entry)&&id(slot)&&id(file)&&typeof detail==='string','LINK_SHAPE');
   bytes+=Buffer.byteLength(detail);
   requireLink(links.length<100000&&bytes<=16*1024*1024,'LINK_LIMIT');
   links.push({entry,slot,file,detail});
  }
  return links;
 }finally{await s.close();}
}
function matches(link:LegacyLink,r:Reference){
 try{
  const d=parseJson(link.detail);
  if(!object(d))return;
  for(const [k,v] of [['caseId',r.legacyCase],['entryId',r.entry],['photoId',r.slot],['fileId',link.file]]){
   if(Object.hasOwn(d,k)&&d[k]!==v)return;
  }
  return d;
 }catch{return;}
}

export function projectDoku(care:CareImportPlan,files:FileImportPlan,links:LegacyLink[]){
 const bySlot=new Map<string,LegacyLink>(),used=new Set<string>(),owners=new Map<string,number>();
 for(const link of links){
  const k=key(link.entry,link.slot);
  requireLink(!bySlot.has(k),'DUPLICATE_LINK');
  bySlot.set(k,link);
 }
 for(const c of care.cases)for(const d of c.documentation)owners.set(d.legacyId,(owners.get(d.legacyId)??0)+1);
 const items=new Map(files.items.map(i=>[i.legacyKey,i]));
 requireLink(items.size===files.items.length,'DUPLICATE_FILE');
 const versions=new Map<string,typeof files.versions>();
 for(const v of files.versions){
  const list=versions.get(v.fileId)??[];
  list.push(v);versions.set(v.fileId,list);
 }
 const blocked:(Reference&{reason:string})[]=[];
 let references=0;
 const choices:(Reference&{caseId:string;entryId:string;fileId:string;legacyFile:string;dataHash:string;
  versions:{versionId:string;sha256:string;bytes:number;filename:string;at:string}[]})[]=[];
 for(const c of care.cases)for(const d of c.documentation){
  const data=d.data;
  function collect(slot:string,photo?:Fields){
   const ref={legacyCase:c.legacyId,entry:d.legacyId,slot},k=key(ref.entry,slot);
   const hold=(reason:string)=>{blocked.push({...ref,reason});};
   if(data.id!==undefined&&data.id!==ref.entry)return hold('entry');
   if(slot&&owners.get(ref.entry)!==1)return hold('ambiguous-owner');
   const link=slot?bySlot.get(k):undefined;
   if(slot&&!link)return hold('missing-link');
   if(link)used.add(k);
   const detail=link?matches(link,ref):{};
   if(!detail)return hold('conflicting-link');
   const legacyFile=link?link.file:data.fileId;
   if(!id(legacyFile)||photo?._pending||photo?.dataUrl||
      (photo?.fileId!==undefined&&photo.fileId!==legacyFile))return hold('unconfirmed');
   const file=items.get('doc_files:'+legacyFile);
   if(!file||file.scope!==c.runtimeId||file.value.kind!=='file'||file.value.visibility!=='office'||file.deleted||
      file.id!==fileImportId(files.sourceIdentity,file.legacyKey))return hold('unavailable-file');
   const candidates=(versions.get(file.id)??[]).filter(v=>v.scope===c.runtimeId&&
     v.id===fileImportId(files.sourceIdentity,'version:'+v.legacyKey)&&
     (!photo||photo.size===v.spec.bytes)&&
     [photo?.sha256,detail.sha256].every(x=>x===undefined||x===v.spec.sha256));
   if(!candidates.length)return hold('no-matching-version');
   references+=candidates.length;
   requireLink(references<=100000,'INVENTORY_LIMIT');
   choices.push({...ref,caseId:c.runtimeId,entryId:d.runtimeId,fileId:file.id,legacyFile,dataHash:digest(canonical(data)),
    versions:candidates.map(v=>({versionId:v.id,sha256:v.spec.sha256,bytes:v.spec.bytes,filename:v.spec.filename,at:v.at}))});
  }
  if(data.fileId!==undefined&&data.fileId!==null&&data.fileId!=='')collect('');
  const photos=data.photos??[];
  requireLink(Array.isArray(photos),'PHOTOS');
  const seen=new Set<string>();
  for(const p of photos){
   requireLink(object(p)&&id(p.id)&&!seen.has(p.id),'PHOTO_ID');
   seen.add(p.id);collect(p.id,p);
  }
 }
 for(const l of links)if(!used.has(key(l.entry,l.slot)))blocked.push({legacyCase:'',entry:l.entry,slot:l.slot,reason:'orphan'});
 return {choices,blocked};
}
