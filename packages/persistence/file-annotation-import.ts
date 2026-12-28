import type {Pool,PoolClient} from 'pg';
import {readFile} from 'node:fs/promises';
import {canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
import type {FileImportPlan} from './file-import-project.ts';
import {projectAnnotations,type AnnotationImportPolicy} from './file-annotation-project.ts';
export type AnnotationImportPlan={version:1;sourceImport:string;sourceIdentity:string;expectedRevision:number;policy:AnnotationImportPolicy;entries:ReturnType<typeof projectAnnotations>['entries'];unselectedLegacyIds:string[]};
export type PreparedAnnotations={identity:string;plan:AnnotationImportPlan};
const fail=(code:string)=>{throw Error('ANNOTATION_IMPORT_'+code);};
async function owner(db:PoolClient){const r=await db.query("SELECT count(*)::int n FROM pg_class WHERE oid IN('public.poc_file_items'::regclass,'public.poc_file_imports'::regclass,'public.poc_file_annotations'::regclass) AND relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)");if(r.rows[0].n!==3)fail('OWNER_REQUIRED');}
async function project(db:PoolClient,sourceImport:string,policy:AnnotationImportPolicy):Promise<PreparedAnnotations>{
 if(!/^[a-f0-9]{64}$/.test(sourceImport))fail('SOURCE_ID');const row=(await db.query('SELECT * FROM public.poc_file_imports WHERE identity=$1',[sourceImport])).rows[0];if(!row||digest(canonical(row.plan))!==sourceImport)fail('SOURCE_CHANGED');const source=row.plan as FileImportPlan;if(source.version!==1||!Array.isArray(source.raw)||!Array.isArray(source.versions)||!Array.isArray(source.items)||row.source_identity!==source.sourceIdentity)fail('SOURCE_SHAPE');
 const projected=projectAnnotations(source,policy);for(const entry of projected.entries){
  const table=entry.scope==='office'?'poc_file_uploads':'poc_document_versions',scope=entry.scope==='office'?'scope':'case_id::text',file=entry.scope==='office'?'id':'document_id',version=entry.scope==='office'?'version_id':'id';
  const available=(await db.query(`SELECT 1 FROM public.${table} WHERE ${scope}=$1 AND ${file}=$2 AND ${version}=$3 AND state='available' AND spec->>'sha256'=$4`,[entry.scope,entry.fileId,entry.versionId,entry.sha256])).rowCount;if(!available)fail('TARGET_VERSION_CHANGED');
  if(!(await db.query('SELECT 1 FROM public.poc_file_items WHERE scope=$1 AND id=$2 AND NOT deleted',[entry.scope,entry.fileId])).rowCount)fail('TARGET_FILE_CHANGED');
  if((await db.query('SELECT 1 FROM public.poc_file_annotations WHERE id=$1',[entry.id])).rowCount)fail('TARGET_ANNOTATION_EXISTS');
 }
 const expectedRevision=(await db.query('SELECT revision FROM public.poc_file_state')).rows[0].revision;if(expectedRevision+projected.entries.length>=2147483647)fail('REVISION_LIMIT');const plan:AnnotationImportPlan={version:1,sourceImport,sourceIdentity:source.sourceIdentity,expectedRevision,policy:structuredClone(policy),...projected};const encoded=canonical(plan);if(Buffer.byteLength(encoded)>8*1024*1024)fail('PREVIEW_LIMIT');return {identity:digest(encoded),plan};
}
export async function prepareAnnotations(pool:Pool,sourceImport:string,policy:AnnotationImportPolicy){const db=await pool.connect();try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await owner(db);const prepared=await project(db,sourceImport,policy);await db.query('COMMIT');return prepared;}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}}
export async function applyAnnotations(pool:Pool,prepared:PreparedAnnotations,expected:string){
 if(!prepared||!/^[a-f0-9]{64}$/.test(expected)||prepared.identity!==expected||digest(canonical(prepared.plan))!==expected)fail('PREVIEW_CHANGED');const db=await pool.connect();try{
  await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertDurability(db);await owner(db);
  await db.query('LOCK TABLE public.poc_file_state,public.poc_file_items,public.poc_file_imports,public.poc_file_annotations,public.poc_file_uploads,public.poc_document_versions IN EXCLUSIVE MODE');
  await db.query(await readFile(new URL('./file-annotation-import.sql',import.meta.url),'utf8'));
  const prior=(await db.query('SELECT result FROM public.poc_file_annotation_imports WHERE identity=$1',[expected])).rows[0];if(prior){await db.query('COMMIT');return {...prior.result,status:'already-imported'};}
  const current=await project(db,prepared.plan.sourceImport,prepared.plan.policy);if(current.identity!==expected)fail('TARGET_CHANGED');let revision=current.plan.expectedRevision;
  for(const e of current.plan.entries){revision++;await db.query('INSERT INTO public.poc_file_annotations(id,scope,file_id,version_id,page,body,geometry,actor,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[e.id,e.scope,e.fileId,e.versionId,e.page,e.body,e.geometry,e.actor,e.createdAt]);const after={action:'annotationImport',importIdentity:expected,sourceImport:current.plan.sourceImport,annotation:e};await db.query("INSERT INTO public.poc_file_history(revision,scope,id,actor,action,before_value,after_value) VALUES($1,$2,$3,$4,'annotationImport',NULL,$5)",[revision,e.scope,e.fileId,e.actor,after]);await db.query('INSERT INTO public.poc_file_outbox VALUES($1,$2,$3)',[revision,e.scope,e.fileId]);}
  await db.query('UPDATE public.poc_file_state SET revision=$1',[revision]);const result={identity:expected,imported:current.plan.entries.length,unselectedOriginals:current.plan.unselectedLegacyIds.length,revision,status:'imported'};await db.query('INSERT INTO public.poc_file_annotation_imports(identity,source_import,plan,result) VALUES($1,$2,$3,$4)',[expected,current.plan.sourceImport,current.plan,result]);await db.query('COMMIT');return result;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
