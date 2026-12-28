import {communicationValue,commId,commText} from '@betreuungsbuero/contracts/communication';
import {exportContactVcard} from '@betreuungsbuero/contracts/communication-vcard';
import {scalar} from './migration-values.ts';
import type {CommunicationImportPlan,CommunicationImportPolicy} from './communication-import-model.ts';
export function projectCommunicationBindings(p:CommunicationImportPlan,policy:CommunicationImportPolicy,makeId:(source:string,key:string)=>string){
 const fail=(s:string)=>new Error('COMMUNICATION_IMPORT_'+s);p.contactBindings=[];
 for(const row of p.raw.filter(r=>r.table==='addressbook_sync_bindings')){const r=Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)])),key='addressbook_sync_bindings:'+r.id,sourceKey='addressbook_sources:'+r.connection_id+':'+String(r.addressbook_ref??''),provider=policy.contactProviders?.[key],actor=policy.actors[String(r.owner_user_id)],contact=p.items.find(i=>i.legacyKey===(r.scope==='office'?'office_contacts:':r.scope==='case'?'case_contacts:':'invalid:')+r.contact_id);
  if(!r.id||!contact||!actor||!['carddav','google','microsoft'].includes(provider??''))throw fail('CONTACT_BINDING_MAPPING_REQUIRED');
  let source=p.items.find(i=>i.legacyKey===sourceKey);if(!source){const value=communicationValue(policy.values[sourceKey]),owner=policy.actors[sourceKey],at=policy.timestamps[sourceKey];if(value.kind!=='addressbook'||!owner||!/^[-a-zA-Z0-9_]{1,80}$/.test(owner)||!at||!Number.isFinite(Date.parse(at))||!/(Z|[+-]\d\d:\d\d)$/.test(at))throw fail('CONTACT_SOURCE_MAPPING_REQUIRED');value.data.enabled=false;source={id:makeId(p.sourceIdentity,sourceKey),legacyKey:sourceKey,owner,value,state:'draft',providerId:'',updatedAt:at,raw:{connection_id:r.connection_id,addressbook_ref:r.addressbook_ref}};p.items.push(source);}
  if(source.value.visibility==='private'&&source.owner!==actor||contact.value.visibility==='private'&&contact.owner!==actor||(contact.value.caseId?source.value.visibility!=='private':contact.value.visibility!==source.value.visibility))throw fail('CONTACT_BINDING_SCOPE');
  if(contact.value.caseId&&String(contact.raw.case_id)!==String(r.case_id))throw fail('CONTACT_BINDING_CASE');
  const baseline=communicationValue(policy.values[key]);if(baseline.kind!=='contact'||baseline.caseId)throw fail('CONTACT_BASELINE_MAPPING_REQUIRED');const uid=String(r.external_uid??''),originalEtag=String(r.etag??'');commText(uid,1500);commText(originalEtag,1000);if(/[\r\n]/.test(originalEtag))throw fail('CONTACT_ETAG');let href='',etag='';
  if(provider==='carddav'){href=String(r.href??'');if(!href){const base=new URL(String(r.addressbook_ref));if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw fail('CONTACT_DAV_SCOPE');if(!base.pathname.endsWith('/'))base.pathname+='/';href=new URL(encodeURIComponent(uid||commId(r.id))+'.vcf',base).href;}etag=originalEtag;if(etag&&!/^"[^"\r\n]+"$/.test(etag))throw fail('CONTACT_STRONG_ETAG_REQUIRED');}
  else{href=uid?'/'+provider+'/contacts/'+encodeURIComponent(uid):'urn:betreuungsbuero:contact:'+commId(r.id);etag=originalEtag?'"cloud-'+Buffer.from(originalEtag).toString('base64url')+'"':'';}
  if(!commText(href,2000)||/[\r\n]/.test(href))throw fail('CONTACT_HREF');
  // Import never turns a previous opt-in into a new provider write. Unknown creates retain their old marker.
  p.contactBindings.push({id:contact.id,sourceId:source.id,href,etag,vcard:exportContactVcard(baseline),status:!uid||['creating','uncertain'].includes(String(r.status))?'unknown':'conflict',actor});
 }
 if(new Set(p.contactBindings.map(b=>b.sourceId+'\0'+b.href)).size!==p.contactBindings.length||new Set(p.contactBindings.map(b=>b.id+'\0'+b.sourceId)).size!==p.contactBindings.length)throw fail('CONTACT_BINDING_DUPLICATE');
}
