import type {BankSourceRow} from './finance-bank-import-project.ts';
import type {Pool} from 'pg';
import type {CareImportMapping,CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {parseCareImportMapping} from '@betreuungsbuero/contracts/care-import';
import {projectCareImport,type CareImportTables} from '@betreuungsbuero/domain/care-import-project';
import {postgresMigrationReader,assertIsolatedTarget} from './migration-target.ts';
import {scalar,canonical,digest} from './migration-values.ts';
import {sqliteSnapshot} from './migration-source.ts';
import {compareMigration} from './migration-compare.ts';
import {verifyProjection,verifyArchive,verifyObjects} from './migration-verify.ts';
import {readPolicy} from './migration-policy.ts';
const tables=['cases','users','case_access','case_reports','case_doku_entries','case_contacts','office_contacts','addressbook_links','addressbook_history','betreuung_overview_entries','office_json'];
const userKeys=['id','is_admin','allow_local','allow_online','can_view_cases','can_edit_cases','can_view_documents','can_edit_documents','can_view_finance','can_edit_finance','allow_case_management','permissions_json'];
export async function prepareCareImport(pool:Pool,options:{snapshot:string;policy:string;objects:string;mapping:CareImportMapping;includeBankArchive?:boolean;includeScheduleArchive?:boolean;includeCommunicationArchive?:boolean;includeFileArchive?:boolean}):Promise<{identity:string;plan:CareImportPlan;bankRows?:BankSourceRow[];scheduleRows?:BankSourceRow[];communicationRows?:BankSourceRow[];fileRows?:BankSourceRow[]}>{
 const mapping=parseCareImportMapping(options.mapping),policy=readPolicy(options.policy);
 if(policy.caseJson.table!=='cases'||policy.caseJson.id!=='id'||policy.caseJson.column!=='stammdaten_json')throw new Error('CARE_IMPORT_POLICY_UNSUPPORTED');
 const source=await sqliteSnapshot(options.snapshot);let db;
 try{db=await pool.connect();}catch(error){await source.close();throw error;}
 try{await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');await assertIsolatedTarget(db);await db.query('LOCK TABLE sf_source_tables,sf_source_rows,sf_source_objects,sf_cases,sf_document_references,sf_migration_run IN SHARE MODE');
  const run=(await db.query('SELECT * FROM sf_migration_run')).rows[0];if(run?.state!=='verified'||run.source_identity!==mapping.sourceIdentity||source.sourceIdentity!==mapping.sourceIdentity||run.policy_identity!==digest(canonical(policy)))throw new Error('CARE_IMPORT_SOURCE_NOT_VERIFIED');
  const reader=postgresMigrationReader(db);
  for(const stream of [compareMigration(source.reader,reader),verifyProjection(source.reader,db,policy),verifyArchive(db,options.objects,source.manifest.databaseSha256),verifyObjects(reader,options.objects)])for await(const _issue of stream)throw new Error('CARE_IMPORT_SOURCE_MISMATCH');
  const definitions=await reader.tables(),values:CareImportTables={},sourceRows:CareImportPlan['sourceRows']=[];let sourceBytes=0;
  for(const name of tables){const spec=definitions.find(t=>t.name===name);values[name]=[];if(!spec)continue;
   for await(const row of reader.rows(name)){const item=Object.fromEntries(spec.columns.flatMap((c,i)=>name==='users'&&!userKeys.includes(c.name)?[]:[[c.name,scalar(row.cells[i])]]));
    if(name==='office_json'&&item.key!=='kontaktmonitor')continue;
    sourceBytes+=Buffer.byteLength(JSON.stringify(item));if(sourceBytes>128*1024*1024||sourceRows.length>=1000000)throw new Error('CARE_IMPORT_REVIEW_LIMIT');
    values[name].push(item);sourceRows.push({table:name,ordinal:row.ordinal,values:item});
   }
  }
  const bankRows:BankSourceRow[]=[];
  if(options.includeBankArchive)for(const name of ['bank_accounts_discovered','bank_transactions','bank_payment_orders','bank_recurring_payments']){const spec=definitions.find(t=>t.name===name);if(!spec)continue;for await(const row of reader.rows(name)){const values=Object.fromEntries(spec.columns.map((c,i)=>[c.name,row.cells[i]]));sourceBytes+=Buffer.byteLength(JSON.stringify(values));if(sourceBytes>128*1024*1024||bankRows.length>=1000000)throw new Error('CARE_IMPORT_REVIEW_LIMIT');bankRows.push({table:name,ordinal:row.ordinal,values});}}
  const scheduleRows:BankSourceRow[]=[];
  if(options.includeScheduleArchive)for(const name of ['calendar_events','todos','calendar_connections','connection_calendars','user_ui_prefs','calendar_event_attachments','todo_attachments',
    'calendar_reminder_ack','calendar_reminder_settings','calendar_plan_links','office_json']){const spec=definitions.find(t=>t.name===name);if(!spec)continue;for await(const row of reader.rows(name)){
   const columns=spec.columns.map((c,i)=>({name:c.name,cell:row.cells[i]})).filter(c=>name!=='calendar_connections'||['id','provider','display_name','account_label','enabled','owner_user_id','visibility','calendar_url','todo_url','calendar_id','task_list_id'].includes(c.name));
   // Private provider replies, device keys and push subscriptions do not enter a schedule preview.
   const safe=columns.filter(c=>name!=='calendar_plan_links'||['kind','local_id','case_id','source_type','source_id','status','connection_id','calendar_ref','external_uid','managed'].includes(c.name));
   const values=Object.fromEntries(safe.map(c=>[c.name,c.cell]));
   if(name==='office_json'&&scalar(values.key)!=='system_time')continue;
   if(name==='user_ui_prefs'&&scalar(values.pref_key)!=='calendar-sources')continue;
   sourceBytes+=Buffer.byteLength(JSON.stringify(values));if(sourceBytes>128*1024*1024||scheduleRows.length>=1000000)throw new Error('CARE_IMPORT_REVIEW_LIMIT');scheduleRows.push({table:name,ordinal:row.ordinal,values});
  }}
  const communicationRows:BankSourceRow[]=[];
  if(options.includeCommunicationArchive)for(const name of ['case_contacts','office_contacts','addressbook_links','addressbook_history','addressbook_merges','addressbook_sync_bindings','addressbook_views','addressbook_preferences','addressbook_case_favorites','mail_accounts','mail_drafts','mail_templates','mail_prefs','mail_rules','mail_snoozes','mail_cache','chat_conversations','chat_participants','chat_messages','chat_attachments','chat_user_status','office_json']){const spec=definitions.find(t=>t.name===name);if(!spec)continue;for await(const row of reader.rows(name)){
   const columns=spec.columns.map((c,i)=>({name:c.name,cell:row.cells[i]})).filter(c=>name!=='mail_accounts'||['id','label','kind','email','from_name','owner_user_id','visibility','folder_prefs_json','created_at','updated_at','graph_connection_id','signature','signature_source','reply_to','sort_order','trash_retention_days','junk_retention_days','sync_window_days','cache_retention_days','color'].includes(c.name));
   const values=Object.fromEntries(columns.map(c=>[c.name,c.cell]));if(name==='office_json'&&scalar(values.key)!=='ai_chats')continue;
   sourceBytes+=Buffer.byteLength(JSON.stringify(values));if(sourceBytes>128*1024*1024||communicationRows.length>=1000000)throw new Error('CARE_IMPORT_REVIEW_LIMIT');communicationRows.push({table:name,ordinal:row.ordinal,values});
  }}
  const fileRows:BankSourceRow[]=[];
  if(options.includeFileArchive)for(const name of ['doc_folders','doc_files','doc_versions','doc_annotations','doc_tags','doc_user_prefs','office_json']){const spec=definitions.find(t=>t.name===name);if(!spec)continue;for await(const row of reader.rows(name)){const values=Object.fromEntries(spec.columns.map((c,i)=>[c.name,row.cells[i]]));if(name==='office_json'&&!['buero_docs','bueroDocs','betreuungsbuero.bueroDocs.v1'].includes(String(scalar(values.key))))continue;sourceBytes+=Buffer.byteLength(JSON.stringify(values));if(sourceBytes>128*1024*1024||fileRows.length>=1000000)throw new Error('CARE_IMPORT_REVIEW_LIMIT');fileRows.push({table:name,ordinal:row.ordinal,values});}}
  const plan:CareImportPlan={...projectCareImport(values,mapping),mappingIdentity:digest(canonical(mapping)),sourceRows};await db.query('COMMIT');return {identity:digest(canonical(plan)),plan,...(options.includeBankArchive?{bankRows}:{}),...(options.includeScheduleArchive?{scheduleRows}:{}),...(options.includeCommunicationArchive?{communicationRows}:{}),...(options.includeFileArchive?{fileRows}:{})};
 }finally{await db.query('ROLLBACK').catch(()=>{});db.release();await source.close();}
}
