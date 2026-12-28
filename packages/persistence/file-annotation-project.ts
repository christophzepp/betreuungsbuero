import {fileGeometry,type FileGeometry} from '@betreuungsbuero/contracts/file-geometry';
import {fileId,fileText} from '@betreuungsbuero/contracts/files';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {validInstant} from '@betreuungsbuero/contracts/values';
import {fileImportId,type FileImportPlan} from './file-import-project.ts';
import {canonical,digest,scalar} from './migration-values.ts';
export type AnnotationBinding={legacyId:string;versionId:string;actor:string;createdAt:string;geometry?:FileGeometry};
export type AnnotationImportPolicy={version:1;bindings:AnnotationBinding[]};
export type AnnotationProjection={id:string;legacyId:string;scope:string;fileId:string;versionId:string;sha256:string;actor:string;createdAt:string;page:number;body:string;geometry:FileGeometry;sourceAuthor:string;sourceRowHash:string;manualGeometry:boolean};
function fail(code:string):never{throw Error('ANNOTATION_IMPORT_'+code);}
export function projectAnnotations(source:FileImportPlan,policy:AnnotationImportPolicy){
 if(!policy||Object.keys(policy).sort().join()!=='bindings,version'||policy.version!==1||!Array.isArray(policy.bindings)||policy.bindings.length<1||policy.bindings.length>1000)fail('POLICY');
 const raw=source.raw.filter(r=>r.table==='doc_annotations').map(row=>({original:row,values:Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)]))}));
 const ids=raw.map(r=>String(r.values.id));if(new Set(ids).size!==ids.length)fail('SOURCE_DUPLICATE');const chosen=new Set<string>(),entries:AnnotationProjection[]=[];
 for(const b of policy.bindings){
  if(!b||Object.keys(b).some(k=>!['legacyId','versionId','actor','createdAt','geometry'].includes(k))||typeof b.legacyId!=='string'||!b.legacyId||chosen.has(b.legacyId)||typeof b.actor!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(b.actor)||typeof b.createdAt!=='string'||!validInstant(b.createdAt))fail('BINDING');fileId(b.versionId);chosen.add(b.legacyId);
  const found=raw.find(r=>String(r.values.id)===b.legacyId);if(!found)fail('SOURCE_MISSING');const r=found.values,file=source.items.find(f=>f.legacyKey==='doc_files:'+r.file_id),version=source.versions.find(v=>v.id===b.versionId&&v.fileId===file?.id&&v.scope===file?.scope);if(!file||!version)fail('VERSION_MAPPING');
  let geometry:FileGeometry;if(!['Kommentar','Markierung','Zeichnung','Signatur'].includes(String(r.art)))fail('KIND');if(b.geometry){geometry=fileGeometry(b.geometry);const type='type' in geometry?geometry.type:'rect',expected={Kommentar:'pin',Markierung:'rect',Zeichnung:'path',Signatur:'signature'}[String(r.art)];if(type!==expected)fail('GEOMETRY_KIND');}else{
   let g:Record<string,any>;try{g=parseJson(String(r.geo_json)) as Record<string,any>;}catch{fail('GEOMETRY');}if(!g||typeof g!=='object'||Array.isArray(g))fail('GEOMETRY');
   if(r.art==='Kommentar')geometry=fileGeometry({type:'pin',x:g.x??0,y:g.y??0,color:g.farbe||'#e5a50a'});
   else if(r.art==='Markierung')geometry=fileGeometry({x:g.x,y:g.y,width:g.w,height:g.h,color:g.farbe||'#fde68a'});
   else if(r.art==='Zeichnung')geometry=fileGeometry({type:'path',points:g.punkte,color:g.farbe||'#c65b4a',dashed:g.strich==='dash'});
   else fail(r.art==='Signatur'?'SIGNATURE_GEOMETRY_REQUIRED':'KIND');
  }
  const page=Number(r.page);if(!Number.isInteger(page)||page<1||page>100000||typeof r.text!=='string')fail('SOURCE_VALUES');fileText(r.text,20000);
  entries.push({id:fileImportId(source.sourceIdentity,'annotation:'+b.legacyId),legacyId:b.legacyId,scope:file.scope,fileId:file.id,versionId:b.versionId,sha256:version.spec.sha256,actor:b.actor,createdAt:new Date(b.createdAt).toISOString(),page,body:r.text as string,geometry,sourceAuthor:String(r.author??''),sourceRowHash:digest(canonical(found.original)),manualGeometry:!!b.geometry});
 }
 return {entries:entries.sort((a,b)=>a.id.localeCompare(b.id)),unselectedLegacyIds:ids.filter(id=>!chosen.has(id)).sort()};
}
