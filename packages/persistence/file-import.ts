import type {Pool} from 'pg';
import type {DocumentStore} from '@betreuungsbuero/application/document-ports';
import {prepareCareImport} from './care-import-source.ts';
import {projectFileImport,type FileImportPlan,type FileImportPolicy} from './file-import-project.ts';
import {canonical,digest,scalar} from './migration-values.ts';
import {containedFile,fileChunks} from './migration-files.ts';
import {assertDurability} from './postgres-durability.ts';
export {projectFileImport,fileImportId,type FileImportPolicy,type FileImportPlan} from './file-import-project.ts';
export async function prepareFileImport(pool:Pool,options:Parameters<typeof prepareCareImport>[1],policy:FileImportPolicy){const care=await prepareCareImport(pool,{...options,includeFileArchive:true}),plan=projectFileImport(care,care.fileRows??[],policy);return {identity:digest(canonical(plan)),plan};}
export async function applyFileImport(pool:Pool,prepared:{identity:string;plan:FileImportPlan},expected:string,objects:string,stores:{case:DocumentStore;office:DocumentStore}){
 const p=prepared.plan,fail=(code:string)=>new Error('FILE_IMPORT_'+code);if(!/^[a-f0-9]{64}$/.test(expected)||prepared.identity!==expected||digest(canonical(p))!==expected)throw fail('PREVIEW_CHANGED');
 const db=await pool.connect();try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertDurability(db);
  if((await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_file_items'::regclass,'public.poc_file_imports'::regclass) AND r.rolname=current_user")).rows[0].n!==2)throw fail('OWNER_REQUIRED');
  await db.query('LOCK TABLE poc_file_state,poc_file_items,poc_file_imports,poc_documents,poc_document_versions IN EXCLUSIVE MODE');const summary={identity:expected,items:p.items.length,versions:p.versions.length,rawRows:p.raw.length};if((await db.query('SELECT 1 FROM poc_file_imports WHERE identity=$1',[expected])).rowCount){await db.query('COMMIT');return {...summary,status:'already-imported'};}
  if(!(await db.query('SELECT 1 FROM poc_care_imports WHERE identity=$1 AND source_identity=$2',[p.careIdentity,p.sourceIdentity])).rowCount)throw fail('CARE_SOURCE_MISMATCH');if((await db.query('SELECT revision FROM poc_file_state')).rows[0].revision!==1||(await db.query('SELECT 1 FROM poc_file_items LIMIT 1')).rowCount||(await db.query('SELECT 1 FROM poc_documents LIMIT 1')).rowCount)throw fail('TARGET_NOT_EMPTY');
  for(const i of p.items)await db.query('INSERT INTO poc_file_items(scope,id,owner,value,deleted,revision) VALUES($1,$2,$3,$4,$5,2)',[i.scope,i.id,i.owner,i.value,i.deleted]);
  for(const v of p.versions){const row=p.raw.find(r=>r.table+':'+scalar(r.values.id)===v.legacyKey);if(!row||Number(scalar(row.values.size))!==v.spec.bytes||scalar(row.values.sha256)!==v.spec.sha256)throw fail('SOURCE_VERSION_MISMATCH');const store=v.scope==='office'?stores.office:stores.case,manifest=await store.stage(v.id,v.spec,fileChunks(await containedFile(objects,v.spec.sha256)));await store.inspect(v.id,v.spec);
   const receipt={status:'committed',versionId:v.id,scope:v.scope,id:v.fileId,importIdentity:expected,committedAt:v.at};await db.query("INSERT INTO poc_file_uploads(scope,id,version_id,actor,spec,state,manifest,receipt,created_at) VALUES($1,$2,$3,$4,$5,'available',$6,$7,$8)",[v.scope,v.fileId,v.id,v.owner,v.spec,manifest,receipt,v.at]);
   if(v.scope==='office')await db.query('INSERT INTO poc_file_office_heads VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET version_id=excluded.version_id',[v.fileId,v.id]);else{await db.query('INSERT INTO poc_documents(case_id,id,head,revision) VALUES($1,$2,$3,1) ON CONFLICT(case_id,id) DO UPDATE SET head=excluded.head,revision=poc_documents.revision+1',[v.scope,v.fileId,v.id]);await db.query("INSERT INTO poc_document_versions(id,case_id,document_id,actor,spec,fingerprint,state,manifest,created_at) VALUES($1,$2,$3,$4,$5,$6,'available',$7,$8)",[v.id,v.scope,v.fileId,v.owner,v.spec,digest(JSON.stringify(v.spec)),manifest,v.at]);}
  }
  await db.query('INSERT INTO poc_file_imports(identity,source_identity,care_identity,plan) VALUES($1,$2,$3,$4)',[expected,p.sourceIdentity,p.careIdentity,JSON.stringify(p)]);await db.query('UPDATE poc_file_state SET revision=2');if(Number((await db.query('SELECT count(*) n FROM poc_file_items')).rows[0].n)!==p.items.length)throw fail('COUNT_MISMATCH');await db.query('COMMIT');return {...summary,status:'imported'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
