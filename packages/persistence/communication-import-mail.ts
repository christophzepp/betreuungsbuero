import {communicationValue} from '@betreuungsbuero/contracts/communication';
import type {CommunicationImportPlan,CommunicationImportPolicy} from './communication-import-model.ts';
import {accountDefaults,accountPreferences} from '@betreuungsbuero/contracts/communication-account';
import {scalar} from './migration-values.ts';
export function projectCommunicationMail(p:CommunicationImportPlan,policy:CommunicationImportPolicy,id:(source:string,key:string)=>string){
 const fail=(code:string)=>new Error('COMMUNICATION_IMPORT_'+code);p.mailReturns=[];
 for(const item of p.items.filter(i=>i.value.kind==='account')){const r=item.raw;if(item.value.data.preferences){accountPreferences(item.value.data.preferences);item.value.data.preferences.maintenanceEnabled=false;continue;}const f=r.folder_prefs_json?JSON.parse(String(r.folder_prefs_json)):{};
  if(['color','signature','signature_source','reply_to','trash_retention_days','junk_retention_days','sync_window_days','cache_retention_days'].some(k=>r[k]!=null)||f.sortMode!==undefined||f.order!==undefined)item.value.data.preferences=accountPreferences({...accountDefaults,trashRetentionDays:Number(r.trash_retention_days??0),junkRetentionDays:Number(r.junk_retention_days??0),syncWindowDays:Number(r.sync_window_days??0),cacheRetentionDays:Number(r.cache_retention_days??0),color:r.color??accountDefaults.color,signature:r.signature??'',signatureSource:r.signature_source??'office',replyTo:r.reply_to??'',folderSort:f.sortMode??'alpha',folderOrder:f.order??[]});item.value=communicationValue(item.value);
 }
 for(const row of p.raw.filter(r=>r.table==='mail_snoozes')){const r=Object.fromEntries(Object.entries(row.values).map(([k,v])=>[k,scalar(v)])),key='mail_snoozes:'+r.id,account=p.items.find(i=>i.legacyKey==='mail_accounts:'+r.account_id),actor=policy.actors[String(r.owner_user_id)],targetFolder=policy.returnTargets?.[key],date=String(policy.timestamps[key]??r.wake_at??'');
  if(!r.id||!account||!actor||account.value.data.channel!=='email'||account.value.visibility==='private'&&account.owner!==actor||!targetFolder||typeof targetFolder!=='string'||targetFolder.length>1000||/[\r\n\0]/.test(targetFolder))throw fail('MAIL_RETURN_MAPPING_REQUIRED');
  if(!r.folder||!r.message_id||String(r.folder).length>1000||String(r.message_id).length>1000||/[\r\n\0]/.test(String(r.folder)+String(r.message_id))||r.folder===targetFolder||!Number.isFinite(Date.parse(date))||!/(Z|[+-]\d\d:\d\d)$/.test(date))throw fail('MAIL_RETURN_IDENTITY_REQUIRED');
  p.mailReturns.push({id:id(p.sourceIdentity,key),accountId:account.id,actor,folder:String(r.folder),targetFolder,messageId:String(r.message_id),dueAt:new Date(date).toISOString(),status:'paused',token:null});
 }
 if(new Set(p.mailReturns.map(j=>j.accountId+'\0'+j.folder+'\0'+j.messageId)).size!==p.mailReturns.length)throw fail('MAIL_RETURN_DUPLICATE');
}
