import {postgresFilePageCount} from './file-page-count.ts';
import type {CommunicationCommand} from '@betreuungsbuero/contracts/communication';
import {postgresFileTree} from './file-tree.ts';
import {postgresFileExplorer} from './file-explorer.ts';
import {scalar} from './migration-values.ts';
import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {FileEntry,FileValue} from '@betreuungsbuero/contracts/files';
import type {FileRepository,FileUpload} from '@betreuungsbuero/application/file-ports';
import {assertOccRole,databaseFault} from './occ.ts';
const fallback=`jsonb_build_object('kind','file','name',v.spec->>'filename','parentId','','description','','tags','[]'::jsonb,'html','','archive','{}'::jsonb,'visibility','office')`;
const catalogParts=[`SELECT i.scope,i.id,i.owner,i.value,i.deleted,i.revision,CASE WHEN i.scope='office' THEN o.version_id ELSE d.head END head FROM public.poc_file_items i LEFT JOIN public.poc_documents d ON d.case_id::text=i.scope AND d.id=i.id LEFT JOIN public.poc_file_office_heads o ON o.id=i.id AND i.scope='office'`,`SELECT d.case_id::text,d.id,v.actor,${fallback},false,0,d.head FROM public.poc_documents d JOIN public.poc_document_versions v ON v.id=d.head WHERE NOT EXISTS(SELECT 1 FROM public.poc_file_items i WHERE i.scope=d.case_id::text AND i.id=d.id)`];
const catalog=catalogParts.join(' UNION ALL ');
// Fetch the visible head metadata in the same statement as the authorized row.
const metadata=`,coalesce(v.spec->>'bytes',u.spec->>'bytes') bytes,
 to_char(coalesce(v.created_at,u.created_at) AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS') "versionDate"`;
const versions=` LEFT JOIN public.poc_document_versions v ON v.id=f.head AND f.scope<>'office'
 LEFT JOIN public.poc_file_uploads u ON u.version_id=f.head AND f.scope='office'`;
export function postgresFiles(pool:Pool):FileRepository{
 function fileFault(e:unknown){
  const code=(e as {code?:string}).code;
  if(code==='P0412')return new Fault(412,'DOCUMENT_CONFLICT','Der Stand wurde geändert. Aktuelle Fassung prüfen. Eingaben bleiben erhalten.');
  if(code==='P0480'||code==='23505')return new Fault(409,'KEY_REUSED','Der Vorgang steht im Konflikt mit einem vorhandenen Stand. Quelle, Name und Kennung prüfen.');
  return databaseFault(e);
 }
 async function query(sql:string,args:unknown[]=[]){try{return await pool.query(sql,args);}catch(e){throw fileFault(e);}}
 async function entry(actor:string,scope:string,id:string,write=false,versionInfo=false){const rows=(await query(`WITH files AS(${catalog}) SELECT f.*,(SELECT pages FROM public.poc_file_page_counts WHERE scope=f.scope AND id=f.id AND version_id=f.head) "pageCount",coalesce((SELECT favorite FROM public.poc_file_explorer_items WHERE actor=$1 AND scope=f.scope AND id=f.id),(SELECT favorite FROM public.poc_file_preferences WHERE actor=$1 AND scope=f.scope AND id=f.id),false) favorite,public.poc_file_allowed($1,f.scope,f.id,true) AS "canWrite"${versionInfo?metadata:''} FROM files f${versionInfo?versions:''} WHERE f.scope=$2 AND f.id=$3 AND public.poc_file_allowed($1,f.scope,f.id,$4)`,[actor,scope,id,write])).rows;if(!rows[0])throw new Fault(404,'NOT_FOUND','Datei nicht gefunden oder nicht freigegeben.');return rows[0] as FileEntry;}
 async function uploadAction(actor:string,scope:string,id:string,versionId:string,action:string,payload:unknown=null){await assertOccRole(pool);return (await query('SELECT public.poc_file_upload($1,$2,$3,$4,$5,$6) result',[actor,scope,id,versionId,action,payload])).rows[0].result as FileUpload;}
 const result:FileRepository={
 pageCounts:postgresFilePageCount(pool),tree:postgresFileTree(pool),...postgresFileExplorer(pool,catalog,(...args)=>result.read(...args)),entry,
 async read(actor,scope,after,view,search,parent='*',versionInfo=false){if(parent&&parent!=='*'){const f=await entry(actor,scope,parent);if(f.value.kind!=='folder'||f.deleted)throw new Fault(404,'NOT_FOUND','Ordner nicht verfügbar.');}const filter=`WHERE f.scope=$2 AND public.poc_file_allowed($1,f.scope,f.id,false) AND ($3='' OR f.id>nullif($3,'')::uuid) AND f.deleted=($4='trash') AND ($6='*' OR f.value->>'parentId'=$6) AND ($4 NOT IN('archive','editor','inbox','folders') OR $4='archive' AND f.value->>'kind'='archive' OR $4='folders' AND f.value->>'kind'='folder' OR $4='editor' AND f.value->>'kind'='editor' OR $4='inbox' AND (f.value->'tags' ? 'posteingang' OR f.head IS NULL AND f.value->>'kind'<>'folder')) AND ($5='' OR EXISTS(SELECT 1 FROM public.poc_file_proposals fp WHERE fp.scope=f.scope AND fp.file_id=f.id AND strpos(lower(fp.body),lower($5))>0) OR strpos(lower((f.value->>'name')||' '||(f.value->>'description')||' '||(f.value->'tags')::text),lower($5))>0)`,candidates=catalogParts.map(part=>`(SELECT f.scope,f.id,f.owner,f.value||jsonb_build_object('html','','archive','{}'::jsonb) value,CASE WHEN f.value->>'kind'='archive' AND f.value#>>'{archive,reportId}' ~ '^[a-z0-9_]{1,100}$' THEN f.value#>>'{archive,reportId}' END AS "archiveReportId",f.deleted,f.revision,f.head FROM (${part}) f(scope,id,owner,value,deleted,revision,head) ${filter} ORDER BY f.id LIMIT 101)`).join(' UNION ALL ');const rows=(await query(`WITH candidates AS MATERIALIZED (${candidates}),page AS MATERIALIZED (SELECT * FROM candidates ORDER BY id LIMIT 101) SELECT (SELECT revision FROM public.poc_file_state) revision,public.poc_file_scope($1,$2,true) "canWrite",coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.id) FILTER(WHERE p.id IS NOT NULL),'[]') entries FROM (SELECT f.*,(SELECT pages FROM public.poc_file_page_counts WHERE scope=f.scope AND id=f.id AND version_id=f.head) "pageCount",coalesce((SELECT favorite FROM public.poc_file_explorer_items WHERE actor=$1 AND scope=f.scope AND id=f.id),(SELECT favorite FROM public.poc_file_preferences WHERE actor=$1 AND scope=f.scope AND id=f.id),false) favorite,public.poc_file_allowed($1,f.scope,f.id,true) AS "canWrite"${versionInfo?metadata:''} FROM page f${versionInfo?versions:''}) p WHERE public.poc_file_scope($1,$2,false)`,[actor,scope,after,view,search,parent])).rows[0];if(!(await query('SELECT public.poc_file_scope($1,$2,false) allowed',[actor,scope])).rows[0].allowed)throw new Fault(403,'WRITE_FORBIDDEN','Dateibereich nicht freigegeben.');const items=rows.entries as FileEntry[],more=items.length>100;if(more)items.pop();return {revision:rows.revision,entries:items,next:more?items.at(-1)!.id:null,canWrite:rows.canWrite};},
 async change(actor,c){
  if(c.action==='chatLink')return result.commitChat(actor,c);
  await assertOccRole(pool);
  return (await query('SELECT public.poc_file_change($1,$2) receipt',[actor,c])).rows[0].receipt;
 },
 async commitChat(actor,link,attach?:CommunicationCommand){
  // The immutable bytes are already staged. Only the transaction makes the
  // attachment visible and publishes its provenance, receipts and events.
  const db=await pool.connect();
  try{
   await db.query('BEGIN');
   await db.query('SET LOCAL synchronous_commit=on');
   await db.query("SET LOCAL lock_timeout='5s'");
   await assertOccRole(db);
   if(!attach){
    // The standalone API links an existing attachment. Replay the exact attach
    // command so a different receipt from the same thread cannot stand in for it.
    const access=await db.query(`SELECT public.poc_comm_allowed($1,$2,true)
      AND public.poc_file_allowed($1,$3,$4,true) AS allowed`,[actor,link.threadId,link.scope,link.id]);
    if(!access.rows[0].allowed)throw new Fault(403,'WRITE_FORBIDDEN','Chat oder Datei ist nicht freigegeben.');
    const prior=await db.query(`SELECT jsonb_build_object(
      'action','attach','id',a.parent_id,'mutationId',r.mutation_id,
      'expectedRevision',(r.receipt->>'revision')::integer-1,
      'attachment',jsonb_build_object('id',a.id,'parentId',a.parent_id,'name',a.name,'bytes',a.bytes,'sha256',a.sha256)
     ) AS command FROM public.poc_comm_receipts r JOIN public.poc_comm_attachments a ON a.parent_id::text=r.receipt->>'id'
     WHERE r.actor=$1 AND r.mutation_id=$2 AND a.parent_id=$3 AND a.id=$4`,[actor,link.communicationMutationId,link.threadId,link.attachmentId]);
    if(!prior.rowCount)throw new Fault(422,'INVALID_INPUT','Anhang und Chatquittung prüfen.');
    attach=prior.rows[0].command;
   }
   await db.query('SELECT public.poc_comm_change($1,$2,NULL)',[actor,attach]);
   if(link.scope!=='office'){
    const version=await db.query(`SELECT 1 FROM public.poc_lock_document($1)
      WHERE case_id=$2 AND document_id=$3 AND state='available'`,[link.versionId,link.scope,link.id]);
    if(!version.rowCount)throw new Fault(422,'INVALID_INPUT','Die ausgewählte Dokumentversion ist nicht mehr verfügbar.');
   }
   const {rows}=await db.query('SELECT public.poc_file_change($1,$2) receipt',[actor,link]);
   await db.query('COMMIT');
   return rows[0].receipt;
  }catch(error){
   await db.query('ROLLBACK').catch(()=>{});
   throw fileFault(error);
  }finally{db.release();}
 },
 async receipt(actor,mutationId){const r=(await query('SELECT receipt FROM poc_file_receipts WHERE actor=$1 AND mutation_id=$2',[actor,mutationId])).rows[0]?.receipt;if(!r)throw new Fault(404,'NOT_FOUND','Quittung nicht gefunden.');await entry(actor,r.scope,r.id);return r;},
 async duplicates(actor,scope){if(!(await query('SELECT public.poc_file_scope($1,$2,false) allowed',[actor,scope])).rows[0].allowed)throw new Fault(403,'WRITE_FORBIDDEN','Dateibereich nicht freigegeben.');return (await query(`WITH files AS(${catalog}),scoped AS(SELECT f.id,f.value->>'name' name,coalesce(v.spec->>'sha256',u.spec->>'sha256') sha256 FROM files f LEFT JOIN poc_document_versions v ON v.id=f.head LEFT JOIN poc_file_uploads u ON u.version_id=f.head AND u.scope=f.scope AND u.id=f.id WHERE f.scope=$2 AND NOT f.deleted AND public.poc_file_allowed($1,f.scope,f.id,false) AND coalesce(v.state,u.state)='available') SELECT sha256,jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY id) entries FROM scoped WHERE sha256 IS NOT NULL GROUP BY sha256 HAVING count(*)>1 ORDER BY sha256 LIMIT 100`,[actor,scope])).rows;},
 async source(actor,scope,id){await entry(actor,scope,id);const row=(await query("SELECT identity,source_identity,plan FROM poc_file_imports WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(plan->'items') item WHERE item->>'id'=$1 AND item->>'scope'=$2)",[id,scope])).rows[0];if(!row)return null;const item=row.plan.items.find((x:any)=>x.id===id),legacyId=item.legacyKey.split(':').slice(1).join(':'),rows=row.plan.raw.filter((r:any)=>r.table+':'+String(scalar(r.values.id))===item.legacyKey||['doc_versions','doc_annotations'].includes(r.table)&&String(scalar(r.values.file_id))===legacyId).map((r:any)=>({table:r.table,ordinal:r.ordinal,values:Object.fromEntries(Object.entries(r.values).map(([k,v])=>[k,scalar(v as any)]))}));await entry(actor,scope,id);return {identity:row.identity,sourceIdentity:row.source_identity,legacyKey:item.legacyKey,rows,originalArchive:item.value.archive};},
 async proposal(actor,scope,id,proposalId){await entry(actor,scope,id);return (await query('SELECT * FROM poc_file_proposals WHERE scope=$1 AND file_id=$2 AND id=$3',[scope,id,proposalId])).rows[0];},
 async details(actor,scope,id,cursors={},collection=''){await entry(actor,scope,id);const result:any={next:{},history:[],proposals:[],annotations:[],versions:[]};
 const definitions:Record<string,[string,string,string]>={history:['poc_file_history','id','revision'],proposals:['poc_file_proposals','file_id','id'],annotations:['poc_file_annotations','file_id','id'],versions:[scope==='office'?'poc_file_uploads':'poc_document_versions',scope==='office'?'id':'document_id',scope==='office'?'version_id':'id']};
 for(const [name,[table,fid,key]] of Object.entries(definitions)){if(collection&&name!==collection)continue;const before=cursors[name]??'';if(before&&(name==='history'?!/^[1-9][0-9]{0,9}$/.test(before):!/^[a-f0-9-]{36}$/.test(before)))throw new Fault(422,'INVALID_INPUT','Fortsetzung prüfen.');const where=table==='poc_document_versions'?'case_id::text':'scope',alias=name==='versions'&&scope==='office'?',version_id AS id':'';const order=key+(name==='history'?' DESC':' ASC');const rows=(await query(`WITH page AS MATERIALIZED (SELECT *${alias} FROM public.${table} WHERE ${where}=$1 AND ${fid}=$2 AND ($3='' OR ${name==='history'?key+" < nullif($3,'')::integer":key+'::text > $3'}) ORDER BY ${order} LIMIT 101),bounded AS (SELECT candidate.*,row_number() OVER w AS _position,sum(octet_length(to_jsonb(candidate)::text)) OVER w AS _bytes FROM page AS candidate WINDOW w AS (ORDER BY ${order} ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)) SELECT *,_position < (SELECT count(*) FROM page) AS _more FROM bounded WHERE _position<=100 AND (_position=1 OR _bytes<=1048576) ORDER BY ${order}`,[scope,id,before])).rows;if(rows.at(-1)?._more)result.next[name]=String(rows.at(-1)![key]);result[name]=rows.map(({_position,_bytes,_more,...row})=>row);}
 for(const proposal of result.proposals)if(proposal.adoption){const allowed=(await query('SELECT 1 FROM poc_access WHERE actor=$1 AND case_id=$2',[actor,proposal.adoption.caseId])).rowCount;if(!allowed)proposal.adoption={restricted:true};}
 for(const history of result.history){const target=history.after_value?.targetCaseId;if(target&&!(await query('SELECT 1 FROM poc_access WHERE actor=$1 AND case_id=$2',[actor,target])).rowCount)history.after_value={action:history.action,restricted:true};const chat=history.after_value?.threadId;if(chat&&!(await query('SELECT public.poc_comm_allowed($1,$2,false) allowed',[actor,chat])).rows[0].allowed)history.after_value={action:history.action,restricted:true};}
 await entry(actor,scope,id);return result;
 },
 reserve:(actor,scope,id,versionId,spec)=>uploadAction(actor,scope,id,versionId,'reserve',spec),
 upload:(actor,scope,id,versionId)=>uploadAction(actor,scope,id,versionId,'read'),
 async stage(actor,scope,id,versionId,manifest){await uploadAction(actor,scope,id,versionId,'stage',manifest);},
 finish:(actor,scope,id,versionId,receipt)=>uploadAction(actor,scope,id,versionId,'finish',receipt),
 async block(scope,id,versionId){await query('SELECT public.poc_file_block($1,$2,$3)',[scope,id,versionId]);},
 };return result;
}
