import type {Pool,PoolClient} from 'pg';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import type {DocumentStore} from '@betreuungsbuero/application/document-ports';
import {canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
import {fileImportId,type FileImportPlan} from './file-import-project.ts';
import {photoLinks,projectDoku,requireLink,refKey,type Reference} from './doku-attachment-project.ts';

type Binding=Reference&{versionId:string};
type Policy={version:1;actor:string;bindings:Binding[]};
type Input={sourceImport:string;snapshot:string};
type Store=Pick<DocumentStore,'inspect'>;
const hash=(v:unknown)=>digest(canonical(v));
const sha=(v:unknown)=>typeof v==='string'&&v.length===64&&/^[a-f0-9]+$/.test(v);

async function source(db:PoolClient,{snapshot,sourceImport}:Input){
 requireLink(sha(sourceImport),'SOURCE_ID');
 const owner=await db.query(`SELECT count(*)::int n FROM pg_class WHERE relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user)
   AND oid IN ('public.poc_file_imports'::regclass,'public.poc_care_imports'::regclass,'public.poc_care_attachments'::regclass)`);
 requireLink(owner.rows[0].n===3,'OWNER_REQUIRED');
 const row=(await db.query(`SELECT f.plan files,c.plan care,i.installation_id installation,f.source_identity origin
  FROM public.poc_file_imports f JOIN public.poc_care_imports c ON c.identity=f.care_identity AND c.source_identity=f.source_identity
  CROSS JOIN public.poc_installation i WHERE f.identity=$1 AND i.environment='production'`,[sourceImport])).rows[0];
 requireLink(row&&hash(row.files)===sourceImport,'SOURCE');
 const files:FileImportPlan=row.files,care:CareImportPlan=row.care;
 requireLink(files.version===1&&care.version===1&&hash(care)===files.careIdentity&&
   row.origin===files.sourceIdentity&&row.origin===care.sourceIdentity,'CARE_SOURCE');
 const refs=projectDoku(care,files,await photoLinks(snapshot,files.sourceIdentity));
 requireLink(Buffer.byteLength(canonical(refs))<=32*1024*1024,'INVENTORY_LIMIT');
 return {files,installation:row.installation as string,refs};
}
async function preview<T>(pool:Pool,run:(db:PoolClient)=>Promise<T>){
 const db=await pool.connect();
 try{
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const result=await run(db);
  await db.query('COMMIT');
  return result;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
export function listDoku(pool:Pool,input:Input){
 return preview(pool,async db=>(await source(db,input)).refs);
}

async function project(db:PoolClient,input:Input,policy:Policy,store:Store,approved?:string){
 const {refs,files,installation}=await source(db,input);
 requireLink(policy&&Object.keys(policy).sort().join()==='actor,bindings,version'&&policy.version===1&&
   typeof policy.actor==='string'&&/^[-a-zA-Z0-9_]{1,80}$/.test(policy.actor)&&
   Array.isArray(policy.bindings)&&policy.bindings.length>0&&policy.bindings.length<=500,'POLICY');
 const {actor}=policy,selected=new Set<string>(),targets=new Set<string>();
 const checked=new Map<string,Awaited<ReturnType<Store['inspect']>>>();
 const records=new Map(refs.choices.map(r=>[refKey(r),r])),counts=new Map<string,number>();
 const entries=[];
 for(const b of policy.bindings){
  requireLink(b&&Object.keys(b).sort().join()==='entry,legacyCase,slot,versionId','BINDING');
  const k=refKey(b),r=records.get(k);
  requireLink(r&&!selected.has(k),'REFERENCE');
  selected.add(k);
  const target=canonical([r.caseId,r.entryId,b.versionId]);
  requireLink(!targets.has(target)&&r.versions.some(v=>v.versionId===b.versionId),'VERSION');
  targets.add(target);
  const v=files.versions.find(x=>x.id===b.versionId)!;
  const file=files.items.find(x=>x.id===r.fileId)!;
  const mutation=fileImportId(files.sourceIdentity,'doku:'+k);
  // A slot already processed by this import cannot be attached again, even
  // if someone detached the file or selected a different version afterwards.
  const row=(await db.query(`SELECT d.revision,d.data,f.revision AS file_revision,f.value,f.owner,u.manifest,u.receipt,
    h.revision AS previous,h.actor,h.version_id,p.source,
    (SELECT count(*)::int FROM public.poc_care_attachments a WHERE a.case_id=d.case_id
      AND a.section='documentation' AND a.entry=d.id::text) total,
    (SELECT a.mutation_id FROM public.poc_care_attachments a WHERE a.case_id=d.case_id
      AND a.section='documentation' AND a.entry=d.id::text AND a.version_id=v.id) attached
   FROM public.poc_legacy_cases c JOIN public.poc_legacy_documentation l ON c.case_id=l.case_id
   JOIN public.poc_documentation d ON d.id=l.entry_id AND d.case_id=c.case_id
   JOIN public.poc_documents x ON x.case_id=c.case_id AND x.id=$5 AND x.head=$6
   JOIN public.poc_file_items f ON f.scope=c.case_id::text AND f.id=x.id AND NOT f.deleted
   JOIN public.poc_document_versions v ON v.case_id=c.case_id AND v.document_id=x.id AND v.id=$7
   JOIN public.poc_file_uploads u ON u.scope=f.scope AND u.id=f.id AND u.version_id=v.id
   LEFT JOIN public.poc_care_attachment_history h ON h.case_id=d.case_id AND h.section='documentation'
     AND h.entry=d.id::text AND h.mutation_id=$11 AND h.action='attach'
   LEFT JOIN public.poc_care_documentation_history p ON p.case_id=d.case_id AND p.entry_id=d.id
     AND p.revision=h.revision AND p.mutation_id=h.mutation_id AND p.actor=h.actor
   WHERE c.legacy_id=$1 AND c.case_id=$2 AND l.legacy_id=$3 AND l.entry_id=$4 AND d.care_removed_at IS NULL
    AND c.import_identity=$8 AND v.state='available' AND u.state='available' AND u.spec=v.spec AND v.spec=$9
    AND u.manifest=v.manifest AND u.actor=v.actor AND v.actor=f.owner AND public.poc_catalog_case(c.case_id)
    AND public.poc_file_allowed($10,f.scope,f.id,true) AND public.poc_identity_can($10,'login')
    AND public.poc_identity_care_allowed($10,'documentation',true)
    AND public.poc_identity_care_allowed($10,'report-initial',true)`,
   [r.legacyCase,r.caseId,r.entry,r.entryId,r.fileId,file.head,v.id,files.careIdentity,v.spec,actor,mutation])).rows;
  requireLink(row.length===1,'TARGET_OR_RIGHTS');
  const a=row[0];
  requireLink(hash(a.data)===r.dataHash&&hash(a.value)===hash(file.value)&&a.owner===file.owner,'TARGET_CHANGED');
  requireLink(hash(a.receipt)===hash({status:'committed',versionId:v.id,scope:r.caseId,id:r.fileId,
    importIdentity:input.sourceImport,committedAt:v.at}),'RECEIPT');
  const manifest=checked.get(v.id)??await store.inspect(v.id,v.spec);
  requireLink(hash(manifest)===hash(a.manifest),'MANIFEST');
  checked.set(v.id,manifest);
  const previous=a.previous!==null;
  if(previous)requireLink(approved&&a.source==='legacy-attachment:'+approved&&a.actor===actor&&
   a.version_id===v.id&&a.attached===mutation,'ALREADY_PROCESSED');
  else requireLink(a.attached===null,'ALREADY_ATTACHED');
  const group=canonical([r.caseId,r.entryId]),offset=counts.get(group)??0;
  requireLink(previous||a.total+offset<500,'LIMIT');
  counts.set(group,offset+1);
  entries.push({caseId:r.caseId,entryId:r.entryId,fileId:r.fileId,versionId:v.id,sha256:v.spec.sha256,
   filename:v.spec.filename,mutation,fileRevision:a.file_revision as number,
   expectedRevision:(previous?a.previous-1:a.revision+offset) as number,previous});
 }
 const plan={sourceImport:input.sourceImport,installation,policy,entries:entries.map(({previous,...e})=>e),
    blocked:refs.blocked.length,unselected:refs.choices.length-selected.size};
 const replay=entries.every(e=>e.previous);
 requireLink(replay||entries.every(e=>!e.previous),'PARTIAL_REPLAY');
 return {identity:hash(plan),plan,replay};
}

export function prepareDoku(pool:Pool,input:Input,policy:Policy,store:Store){
 const copy=structuredClone(policy),sourceInput={...input};
 return preview(pool,db=>project(db,sourceInput,copy,store));
}
export async function applyDoku(pool:Pool,input:Input,policy:Policy,store:Store,expected:string){
 requireLink(sha(expected),'PREVIEW');
 const copy=structuredClone(policy),sourceInput={...input},db=await pool.connect();
 try{
  await db.query('BEGIN');
  await db.query('SET LOCAL synchronous_commit=on');
  await db.query("SET LOCAL lock_timeout='5s'");
  await assertDurability(db);
  await db.query(`LOCK TABLE public.poc_care_imports,public.poc_file_imports,public.poc_installation,
    public.poc_legacy_cases,public.poc_legacy_documentation,public.poc_cases,public.poc_documentation,
    public.poc_file_items,public.poc_documents,public.poc_document_versions,public.poc_file_uploads,
    public.poc_care_attachments,public.poc_care_attachment_history,public.poc_care_documentation_history,
    public.poc_access,public.poc_file_grants,public.poc_identity_users IN SHARE ROW EXCLUSIVE MODE`);
  const {identity,plan,replay}=await project(db,sourceInput,copy,store,expected);
  requireLink(identity===expected,'PREVIEW_CHANGED');
  if(!replay)for(const e of plan.entries){
   const r=await db.query(`SELECT public.poc_care_attachment($1,$2,$3,'documentation',$4,'attach',$5,$6) revision`,
     [copy.actor,e.caseId,e.expectedRevision,e.entryId,e.versionId,e.mutation]);
   requireLink(r.rows[0].revision===e.expectedRevision+1,'REVISION');
   const marked=await db.query(`UPDATE public.poc_care_documentation_history SET source=$1
     WHERE case_id=$2 AND entry_id=$3 AND revision=$4 AND mutation_id=$5 AND actor=$6
     AND before_value=after_value AND EXISTS (SELECT 1 FROM public.poc_care_attachments WHERE case_id=$2
      AND section='documentation' AND entry=$3::uuid::text AND mutation_id=$5 AND version_id=$7)`,
     ['legacy-attachment:'+identity,e.caseId,e.entryId,e.expectedRevision+1,e.mutation,copy.actor,e.versionId]);
   requireLink(marked.rowCount===1,'HISTORY');
  }
  await db.query('COMMIT');
  return {status:replay?'already-imported':'imported',identity,imported:plan.entries.length,blocked:plan.blocked,unselected:plan.unselected};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
