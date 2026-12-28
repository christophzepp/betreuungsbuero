import type {CommunicationImportPlan,CommunicationImportPolicy} from './communication-import-model.ts';
import {scalar} from './migration-values.ts';
export function projectCommunicationPreferences(p:CommunicationImportPlan,policy:CommunicationImportPolicy){
 const fail=(s:string)=>new Error('COMMUNICATION_IMPORT_'+s),timestamp=(key:string,value:unknown)=>{const date=String(policy.timestamps[key]??value??'');if(!date)return '';if(!Number.isFinite(Date.parse(date))||!/(Z|[+-]\d\d:\d\d)$/.test(date))throw fail('PREFERENCE_TIMESTAMP_REQUIRED');return new Date(date).toISOString();};
 p.preferences=[];p.readMarkers=[];
 for(const row of p.raw.filter(r=>r.table==='addressbook_preferences')){const r=Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)])),actor=policy.actors[String(r.user_id)],key='addressbook_preferences:'+r.user_id+':'+r.scope+':'+r.contact_id,contact=p.items.find(i=>i.legacyKey===(r.scope==='office'?'office_contacts:':r.scope==='case'?'case_contacts:':'invalid:')+r.contact_id);
  if(!actor||!contact||contact.value.kind!=='contact'||contact.value.visibility==='private'&&actor!==contact.owner)throw fail('PREFERENCE_MAPPING_REQUIRED');
  if(!['0','1'].includes(String(r.favorite)))throw fail('PREFERENCE_VALUE');
  if(r.scope==='case'&&String(contact.raw.case_id)!==String(r.case_id))throw fail('PREFERENCE_CASE_MAPPING');
  p.preferences.push({actor,id:contact.id,favorite:String(r.favorite)==='1',lastUsedAt:timestamp(key,r.last_used_at)});
 }
 for(const row of p.raw.filter(r=>r.table==='chat_participants')){const r=Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)]));if(!r.last_read_at)continue;const actor=policy.actors[String(r.user_id)],thread=p.items.find(i=>i.legacyKey==='chat_conversations:'+r.conversation_id),at=timestamp('chat_participants:'+r.conversation_id+':'+r.user_id,r.last_read_at);
  if(!actor||!thread||!thread.value.data.participants.includes(actor))throw fail('READ_MARKER_MAPPING');
  const messages=p.items.filter(i=>i.value.kind==='message'&&i.value.data.threadId===thread.id&&Date.parse(i.updatedAt)<=Date.parse(at)).sort((a,b)=>Date.parse(a.updatedAt)-Date.parse(b.updatedAt)||a.id.localeCompare(b.id));
  p.readMarkers.push({actor,threadId:thread.id,messageId:messages.at(-1)?.id??null,at});
 }
 if(new Set(p.preferences.map(r=>r.actor+':'+r.id)).size!==p.preferences.length||new Set(p.readMarkers.map(r=>r.actor+':'+r.threadId)).size!==p.readMarkers.length)throw fail('PREFERENCE_DUPLICATE');
}
