import {projectCommunicationBindings} from './communication-import-contacts.ts';
import {projectCommunicationMail} from './communication-import-mail.ts';
import {projectCommunicationPreferences} from './communication-import-preferences.ts';
import {caseContactFields} from '@betreuungsbuero/contracts/communication-contact';
import type {Pool} from 'pg';
import type {CareImportPlan} from '@betreuungsbuero/contracts/care-import';
import {communicationValue,attachmentValue,commId,type CommunicationValue,type CommunicationAttachment} from '@betreuungsbuero/contracts/communication';
import type {DocumentStore} from '@betreuungsbuero/application/document-ports';
import {prepareCareImport} from './care-import-source.ts';
import type {BankSourceRow} from './finance-bank-import-project.ts';
import {scalar,canonical,digest} from './migration-values.ts';
import {assertDurability} from './postgres-durability.ts';
import type {CommunicationImportPolicy,CommunicationImportPlan} from './communication-import-model.ts';
export type {CommunicationImportPolicy,CommunicationImportPlan} from './communication-import-model.ts';
import {projectCommunicationAi} from './communication-import-ai.ts';
export const communicationImportId=(source:string,key:string)=>{const h=digest(source+':communication:'+key);return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const fail=(code:string)=>new Error('COMMUNICATION_IMPORT_'+code);
export function projectCommunicationImport(care:{identity:string;plan:CareImportPlan},raw:BankSourceRow[],policy:CommunicationImportPolicy):CommunicationImportPlan{
 if(policy?.version!==1||Object.keys(policy).filter(k=>!['returnTargets','contactProviders'].includes(k)).sort().join(',')!=='actors,attachments,timestamps,values,version'||!policy.timestamps||!policy.actors||!policy.values||!policy.attachments)throw fail('POLICY');
 const p:CommunicationImportPlan={version:1,sourceIdentity:care.plan.sourceIdentity,careIdentity:care.identity,policy,raw,items:[],attachments:[],links:[]};
 const kinds:Record<string,CommunicationValue['kind']>={case_contacts:'contact',office_contacts:'contact',mail_accounts:'account',mail_drafts:'draft',chat_conversations:'thread',chat_messages:'message',mail_templates:'template',mail_prefs:'profile',addressbook_views:'view',mail_rules:'rule'};
 for(const row of raw){if(!kinds[row.table])continue;const r=Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)])),key=row.table+':'+(row.table==='addressbook_views'?String(r.user_id)+':':'')+String(r.id??r.user_id??'');if(!r.id&&!r.user_id)throw fail('SOURCE_ID');
  // Every active projection is explicit: opaque historical composers and AI references are never guessed.
  if(!policy.values[key])throw fail('VALUE_MAPPING_REQUIRED');const value=communicationValue(policy.values[key]);if(value.kind!==kinds[row.table])throw fail('KIND_MAPPING');
  const mappedCase=r.case_id?care.plan.cases.find(c=>c.legacyId===String(r.case_id))?.runtimeId:'';if(r.case_id&&!mappedCase||mappedCase&&value.caseId!==mappedCase||value.caseId&&!care.plan.cases.some(c=>c.runtimeId===value.caseId))throw fail('CASE_MAPPING');
  const legacyActor=String(r.owner_user_id??r.user_id??r.sender_user_id??r.ai_requested_by??r.created_by??r.updated_by??''),owner=policy.actors[legacyActor];if(!owner||!/^[-a-zA-Z0-9_]{1,80}$/.test(owner))throw fail('ACTOR_MAPPING');
  if(r.visibility==='private'&&value.visibility!=='private'||['mail_drafts','mail_prefs','addressbook_views'].includes(row.table)&&value.visibility!=='private')throw fail('PRIVATE_SCOPE');
  const updatedAt=String(policy.timestamps[key]??r.updated_at??r.created_at??'');if(!updatedAt||!Number.isFinite(Date.parse(updatedAt))||!/(Z|[+-]\d\d:\d\d)$/.test(updatedAt))throw fail('EXPLICIT_TIMESTAMP_REQUIRED');
  let state:'draft'|'unknown'|'accepted'='draft',providerId='';
  if(row.table==='chat_conversations'){
   const members=raw.filter(x=>x.table==='chat_participants'&&String(scalar(x.values.conversation_id))===String(r.id)).map(x=>policy.actors[String(scalar(x.values.user_id))]);
   if(members.some(x=>!x)||value.visibility!=='private'||!members.length||JSON.stringify([...new Set(members)].sort())!==JSON.stringify([...value.data.participants].sort()))throw fail('PARTICIPANT_MAPPING');
  }
  if(row.table==='chat_messages'){
   const refs=JSON.parse(String(r.refs_json??'[]'));if(refs.length&&canonical(value.data.references)!==canonical(refs))throw fail('REFERENCE_PROJECTION_REQUIRED');
   if(r.kind!==undefined&&r.kind!=='user'){const provenance=value.data.provenance;if(!['ki','ai'].includes(String(r.kind))||!provenance||provenance.kind!=='legacy-ai'||provenance.legacyKind!==r.kind||provenance.requestedBy!==policy.actors[String(r.ai_requested_by)]||r.body!==value.data.text)throw fail('AI_PROVENANCE_PROJECTION_REQUIRED');}
   else if(value.data.provenance)throw fail('HUMAN_SOURCE_AS_AI');
  }
  if(['mail_accounts','mail_rules'].includes(row.table))value.data.enabled=false; // Reauthorize transports after import; no credential is moved through this plan.
  if(row.table==='mail_drafts'){let composer;try{composer=JSON.parse(String(r.data_json));}catch{throw fail('DRAFT_SOURCE');}if(composer.__sentReceipt){state='accepted';providerId=String(composer.__sentReceipt.messageId??composer.__sentReceipt.dispatchId??'');if(!providerId)throw fail('PROVIDER_ID_REQUIRED');}else if(r.kind!=='draft'||composer.__attempts||composer.dispatchId)state='unknown';}
  p.items.push({id:communicationImportId(p.sourceIdentity,key),legacyKey:key,owner,value,state,providerId,updatedAt,raw:r});
 }
 projectCommunicationAi(care,p,policy,communicationImportId);
 for(const row of raw.filter(r=>r.table==='addressbook_links')){const copy=p.items.find(i=>i.legacyKey==='case_contacts:'+String(scalar(row.values.case_contact_id))),central=p.items.find(i=>i.legacyKey==='office_contacts:'+String(scalar(row.values.office_contact_id)));const shared=(v:CommunicationValue)=>Object.fromEntries(Object.entries(v.data).filter(([k])=>!caseContactFields.includes(k)));if(!copy||!central||!copy.value.caseId||central.value.caseId||copy.value.visibility!=='office'||central.value.visibility!=='office'||canonical(shared(copy.value))!==canonical(shared(central.value)))throw fail('CENTRAL_LINK_PROJECTION_REQUIRED');p.links.push({id:copy.id,centralId:central.id});}
 for(const row of raw.filter(r=>r.table==='chat_attachments')){const r={id:scalar(row.values.id),message_id:scalar(row.values.message_id),size:scalar(row.values.size)},a=policy.attachments['chat_attachments:'+r.id];if(!a)throw fail('ATTACHMENT_MAPPING_REQUIRED');const parsed=attachmentValue(structuredClone(a)),message=p.items.find(i=>i.legacyKey==='chat_messages:'+r.message_id);if(!message||parsed.parentId!==message.id||String(parsed.bytes)!==String(r.size)||row.values.data?.type!=='blob'||row.values.data.sha256!==parsed.sha256||row.values.data.bytes!==parsed.bytes)throw fail('ATTACHMENT_MAPPING');p.attachments.push(parsed);}
 for(const i of p.items){if(i.value.kind==='draft'&&i.value.data.accountId&&!p.items.some(a=>a.id===i.value.data.accountId&&a.value.kind==='account'))throw fail('ACCOUNT_MAPPING');if(i.value.kind==='message'){const thread=p.items.find(a=>a.id===i.value.data.threadId&&a.value.kind==='thread');if(!thread||thread.value.caseId!==i.value.caseId||thread.value.visibility!==i.value.visibility)throw fail('THREAD_MAPPING');}}
 projectCommunicationBindings(p,policy,communicationImportId);
 projectCommunicationPreferences(p,policy);
 projectCommunicationMail(p,policy,communicationImportId);
 if(new Set(p.items.map(i=>i.id)).size!==p.items.length||new Set(p.attachments.map(a=>a.id)).size!==p.attachments.length)throw fail('DUPLICATE_ID');return p;
}
export const communicationImportIdentity=(p:CommunicationImportPlan)=>digest(canonical(p));
export async function prepareCommunicationImport(pool:Pool,options:Parameters<typeof prepareCareImport>[1],policy:CommunicationImportPolicy){const care=await prepareCareImport(pool,{...options,includeCommunicationArchive:true});const plan=projectCommunicationImport(care,care.communicationRows??[],policy);return {identity:communicationImportIdentity(plan),plan};}
export async function applyCommunicationImport(pool:Pool,prepared:{identity:string;plan:CommunicationImportPlan},expected:string,store:DocumentStore){
 const p=prepared.plan;if(!/^[a-f0-9]{64}$/.test(expected)||prepared.identity!==expected||communicationImportIdentity(p)!==expected)throw fail('PREVIEW_CHANGED');
 for(const a of p.attachments)await store.inspect(commId(a.id),{schemaVersion:1,filename:a.name,bytes:a.bytes,sha256:a.sha256,baseVersionId:null});
 const db=await pool.connect();try{await db.query('BEGIN');await db.query('SET LOCAL synchronous_commit=on');await assertDurability(db);
  if((await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner WHERE c.oid IN ('public.poc_comm_items'::regclass,'public.poc_comm_imports'::regclass) AND r.rolname=current_user")).rows[0].n!==2)throw fail('OWNER_REQUIRED');
  await db.query('LOCK TABLE poc_comm_state,poc_comm_items,poc_comm_attachments,poc_comm_contact_links,poc_comm_contact_preferences,poc_comm_chat_read,poc_comm_mail_returns,poc_comm_carddav,poc_comm_imports IN EXCLUSIVE MODE');const summary={identity:expected,items:p.items.length,attachments:p.attachments.length,rawRows:p.raw.length,links:p.links?.length??0};if((await db.query('SELECT 1 FROM poc_comm_imports WHERE identity=$1',[expected])).rowCount){await db.query('COMMIT');return {...summary,status:'already-imported'};}
  if(!(await db.query('SELECT 1 FROM poc_care_imports WHERE identity=$1 AND source_identity=$2',[p.careIdentity,p.sourceIdentity])).rowCount)throw fail('CARE_SOURCE_MISMATCH');if((await db.query('SELECT revision FROM poc_comm_state')).rows[0].revision!==1||(await db.query('SELECT 1 FROM poc_comm_items LIMIT 1')).rowCount)throw fail('TARGET_NOT_EMPTY');
  for(const i of p.items)await db.query('INSERT INTO poc_comm_items(id,owner,value,state,provider_id,updated_at,legacy_raw) VALUES($1,$2,$3,$4,$5,$6,$7)',[i.id,i.owner,i.value,i.state,i.providerId,i.updatedAt,i.raw]);for(const a of p.attachments)await db.query('INSERT INTO poc_comm_attachments VALUES($1,$2,$3,$4,$5)',[a.id,a.parentId,a.name,a.bytes,a.sha256]);
  for(const link of p.links??[])await db.query('INSERT INTO poc_comm_contact_links VALUES($1,$2)',[link.id,link.centralId]);
  for(const pref of p.preferences??[])await db.query('INSERT INTO poc_comm_contact_preferences VALUES($1,$2,$3,$4)',[pref.actor,pref.id,pref.favorite,pref.lastUsedAt||null]);
  for(const marker of p.readMarkers??[])await db.query('INSERT INTO poc_comm_chat_read(thread_id,actor,message_id,read_at) VALUES($1,$2,$3,$4)',[marker.threadId,marker.actor,marker.messageId,marker.at]);
  for(const b of p.contactBindings??[])await db.query('INSERT INTO poc_comm_carddav(id,source_id,href,etag,vcard,status,actor) VALUES($1,$2,$3,$4,$5,$6,$7)',[b.id,b.sourceId,b.href,b.etag,b.vcard,b.status,b.actor]);
  for(const j of p.mailReturns??[])await db.query('INSERT INTO poc_comm_mail_returns VALUES($1,$2,$3,$4,$5,$6,$7,\'paused\',NULL)',[j.id,j.accountId,j.actor,j.folder,j.targetFolder,j.messageId,j.dueAt]);
  await db.query('INSERT INTO poc_comm_imports VALUES($1,$2,$3,$4,clock_timestamp())',[expected,p.sourceIdentity,p.careIdentity,JSON.stringify(p)]);await db.query('UPDATE poc_comm_state SET revision=2 WHERE id');if(Number((await db.query('SELECT count(*) n FROM poc_comm_items')).rows[0].n)!==p.items.length)throw fail('COUNT_MISMATCH');await db.query('COMMIT');return {...summary,status:'imported'};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{db.release();}
}
