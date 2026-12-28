import {permissionKeys,profileFields} from './identity.ts';
import {officeProfileFields,letterheadFields} from './settings.ts';
import {officeKinds,officeFields} from './office.ts';
import {contactFields} from './communication.ts';
import {financeSections} from './finance-fields.ts';
import {careSections} from './care.ts';
import { modules } from './module-catalog.ts';
export type Field = { id: string; owner: string; scope: 'case' | 'documentation' | 'document-version' | 'care-report' | 'care-attachment' | 'care-followup' | 'schedule-value' | 'schedule-source' | 'schedule-metadata' | 'communication' | 'file-value' | 'file-operation' | 'pdf-export' | 'office' | 'identity' | 'settings' | 'integration'; path: string; rule: string; write: 'command' | 'derived' | 'legacy-only' };
const previousFields: Field[] = [
 ...['owner','carer','substitute'].map(path=>({id:'case.assignment.'+path,owner:'case',scope:'case' as const,path:'assignment.'+path,rule:'Normalized poc_case_assignments; known identity, case manager, OCC, retained history and receipt; never creates access grants',write:'command' as const})),
 ...['channel','label','scopes','caseIds','allCases','office','origins','days','revoke','proposal'].map(path=>({id:'integration.'+path,owner:'integrations',scope:'integration' as const,path,rule:'AP23 bounded grant or immutable proposal; current identity and case rights, explicit actor, revision, stable mutation ID; no bearer export',write:'command' as const})),
 ...['expiresAt','revoked','receipt'].map(path=>({id:'integration.'+path,owner:'integrations',scope:'integration' as const,path,rule:'AP23 derived validity and confirmed durable domain receipt',write:'derived' as const})),
 ...['id','username','displayName','active','onlineAllowed','administrator',...permissionKeys.map(k=>'permissions.'+k),...profileFields.map(k=>'profile.'+k),'caseGrant','role','device','password'].map(path=>({id:'identity.'+path,owner:'identity',scope:'identity' as const,path,rule:'AP22 explicit current authority, identity revision and receipt; no automatic local-to-online promotion; passwords never returned',write:'command' as const})),
 ...[...officeProfileFields.map(k=>'profile.'+k),...letterheadFields.map(k=>'letterhead.'+k),'theme','timeZone','policy.offlineHours','policy.deviceRule','policy.backupRule','policy.backupHours','policy.retention.backups','policy.retention.documentVersions','policy.retention.audit','policy.retention.offlineCopies','policy.operatingProfile','policy.operatingEvidence','policy.offlineEvidence','policy.exportFields','logo','secret'].map(path=>({id:'settings.'+path,owner:'settings',scope:'settings' as const,path,rule:'AP22 typed office/person setting; separate permissions, installation proof limits, encrypted secrets and explicit export allowlist',write:'command' as const})),

 ...officeKinds.flatMap(kind=>officeFields[kind].map(f=>({id:'office.'+kind+'.'+f.key,owner:'office-'+kind,scope:'office' as const,path:kind+'.'+f.key,rule:'AP21 typed command; independent office/case rights, validity, revision and stable receipt',write:'command' as const}))),
 ...['invoice.lines','invoice.calculation','qualification.trainings','evidence','payment','tripStatus'].map(path=>({id:'office.'+path,owner:'office',scope:'office' as const,path,rule:'AP21 explicit bounded command; immutable published values and evidence',write:'command' as const})),
 ...['number','snapshot','history','outputs','prefill','personName'].map(path=>({id:'office.'+path,owner:'office',scope:'office' as const,path,rule:'AP21 atomic allocation, preserved source and immutable publication',write:'derived' as const})),
 ...['templateId','source','values','signature','historicalSupplement'].map(k=>({id:'pdf.export.'+k,owner:'documents',scope:'pdf-export' as const,path:k,rule:'AP20 immutable export command; explicit source revision, installed mapping and signature selection; case/source grant',write:'command' as const})),
 ...['snapshot','recipe','manifest'].map(k=>({id:'pdf.export.'+k,owner:'documents',scope:'pdf-export' as const,path:k,rule:'AP20 captured data, content-addressed assets, fenced worker result and hash verification',write:'derived' as const})),
 ...['kind','name','parentId','description','tags','html','archive','visibility'].map(k=>({id:'file.'+k,owner:'documents',scope:'file-value' as const,path:k,rule:'AP19 file value; immutable scope, versioned edits',write:'command' as const})),
 ...['paths','threadId','attachmentId','communicationMutationId','reportSection','favorite','sourceScope','sourceId','sourceRevision','proposalId','origin','text','versionId','targetCaseId','entryId','date','approvedText','annotationId','page','geometry'].map(k=>({id:'file.operation.'+k,owner:'documents',scope:'file-operation' as const,path:k,rule:'Explicit AP19 proposal/annotation/adoption command with current source/target grants',write:'command' as const})),
  {id:'care.attachment.versionId',owner:'documents',scope:'care-attachment',path:'versionId',rule:'CareAttachmentCommand; immutable AP09 version in the same case; attach/detach with source revision, durable receipt and history; byte deletion prohibited',write:'command'},
  { id: 'case.catalog.title', owner: 'case', scope: 'case', path: 'catalog.title', rule: 'CaseFields.title; 1–200 UTF-16 units; display label only', write: 'command' },
  { id: 'case.catalog.fileNumber', owner: 'case', scope: 'case', path: 'catalog.fileNumber', rule: 'CaseFields.fileNumber; 0–100 UTF-16 units', write: 'command' },
  { id: 'case.catalog.archived', owner: 'case', scope: 'case', path: 'catalog.archived', rule: 'ChangeCase.archived; management capability and case write grant required', write: 'command' },
  { id: 'case.catalog.archivedAt', owner: 'case', scope: 'case', path: 'catalog.archivedAt', rule: 'UTC transition timestamp; retained on rename, cleared on restore; not a legacy archive import', write: 'derived' },
  { id: 'case.health.note', owner: 'health', scope: 'case', path: 'healthInfo.notes', rule: 'ChangeNote.note', write: 'command' },
  ...['filename','bytes','sha256','baseVersionId'].map(name => ({ id: `document.version.${name}`, owner: 'documents', scope: 'document-version' as const, path: `spec.${name}`, rule: `UploadSpec.${name}; immutable after reservation`, write: 'command' as const })),
  ...['state','manifest','receipt'].map(name => ({ id: `document.version.${name}`, owner: 'documents', scope: 'document-version' as const, path: name, rule: 'Durable storage verification and transactional finalize only', write: 'derived' as const })),
  ...['firstName', 'lastName', 'birthDate'].map(name => ({ id: `case.person.${name}`, owner: 'case', scope: 'case' as const, path: `person.${name}`, rule: name === 'birthDate' ? 'legacy-date; preserve until AP-15' : 'legacy-text; preserve', write: 'legacy-only' as const })),
  ...['freeDetail', 'note', 'reportRelevant', 'topicCodes', 'reportTargets'].map(name => ({ id: `documentation.${name}`, owner: 'documentation', scope: 'documentation' as const, path: name, rule: `DocumentationFields.${name}`, write: 'command' as const })),
  { id: 'documentation.reportSummary', owner: 'documentation', scope: 'documentation', path: 'reportSummary', rule: 'reportRelevant ? freeDetail : empty; never internal note', write: 'derived' },
  ...['date', 'occurredAt', 'actor', 'photos', 'contactLink'].map(name => ({ id: `documentation.${name}`, owner: 'documentation', scope: 'documentation' as const, path: name, rule: 'legacy value; preserve; not writable through edit.v1', write: 'legacy-only' as const })),
];
const careFields: Field[] = careSections.flatMap(section=>section.fields.map(f=>({
  id:`care.${section.id}.${f.key}`,owner:section.path[0]==='followUps'?section.path[1]:section.area,scope:section.path[0]==='followUps'?'care-followup' as const:section.path[0]==='reports'?'care-report' as const:section.id==='documentation'?'documentation' as const:'case' as const,
  path:section.path[0]==='followUps'?[section.path[1],'[]',f.key].join('.'):section.path[0]==='reports'?[section.path[1],...(f.key.startsWith('meta.')?f.key.split('.'):['fields',f.key.split('.')[0],f.key.endsWith('.promptNotes')?'promptNotes':'value'])].join('.'):section.id==='documentation'?f.key:[...section.path,...(section.list?[section.id==='custom-provisions'?'{custom-key}':'[]']:[]),f.key].join('.'),
  rule:`${f.kind==='date'?'legacy-date; preserve raw imports; ':''}Care ${section.id}.${f.key}; ${f.kind}; merge only selected field; preserve unknown keys and manual origin`,write:'command' as const,
})));
const financeFields:Field[]=financeSections.flatMap(s=>s.fields.map(f=>({id:`finance.${s.id}.${f.key}`,owner:'case-finance',scope:'case' as const,path:[...(s.id==='payments'?['schuldenregulierung','[]','payments']:s.path),'[]',f.key].join('.'),rule:`Finance ${s.id}.${f.key}; ${f.kind==='date'?'legacy-date; ':''}${f.kind}; field command with case revision; exact decimal EUR; immutable history`,write:'command' as const})));
const schedulingFields:Field[]=[
 ...['contactId','kind','title','description','location','url','color','caseId','visibility','status','priority','startDate','endDate','startTime','endTime','timeZone','disambiguation','allDay','recurrence','reminderMinutes','reminderTime','attachments'].map(path=>({id:'schedule.value.'+path,owner:'calendar',scope:'schedule-value' as const,path,rule:'ScheduleValue; actor/source/case rights; explicit civil dates and timezone; revision + idempotency; same-case immutable attachments',write:'command' as const})),
 ...['id','provider','account','remote','kind','name','enabled','writable','visibility'].map(path=>({id:'schedule.source.'+path,owner:'calendar',scope:'schedule-source' as const,path,rule:'ScheduleSource; source manager only; identity immutable; no credentials in domain data',write:'command' as const})),
 ...['exceptions','sourceId','preferences','defaults','reminderAcknowledgements','followupLink'].map(path=>({id:'schedule.metadata.'+path,owner:'calendar',scope:'schedule-metadata' as const,path,rule:'Named ScheduleCommand; atomic revision, history, outbox and actor-bound receipt',write:'command' as const})),
 ...['syncState','remoteId','externalUid','etag'].map(path=>({id:'schedule.metadata.'+path,owner:'calendar',scope:'schedule-metadata' as const,path,rule:'Verified import or conditional provider result only; no generic writer',write:'derived' as const})),
];
const communicationFields:Field[]=[
 ...contactFields.map(k=>({id:'communication.contact.'+k,owner:'contacts',scope:'communication' as const,path:'contact.data.'+k,rule:'Communication contact command; explicit case adoption, revision and history; original source retained',write:'command' as const})),
 ...['kind','caseId','visibility','title','account.data','account.preferences','account.faxPortalUrl','mailReturnCommand','draft.data','thread.data','message.data','attachment','approvedDocumentation','template.data','profile.data','view.data','rule.data','addressbook.data','assistant.data','mailboxCommand','chatCommand','carddavCommand','contactSyncCommand','confirmedWarnings','documentCopy','schedule'].map(k=>({id:'communication.'+k,owner:'communication',scope:'communication' as const,path:k,rule:'CommunicationCommand; bounded validated value; scope immutable; safe escaped display; no credentials',write:'command' as const})),
 ...['state','providerId','providerEvidence','sourceId','mail.data','mailCursor','mailReturnState','cardBinding','contactBindings','contactActivity','chatReadState','aiProvenance'].map(k=>({id:'communication.'+k,owner:'communication',scope:'communication' as const,path:k,rule:'Durable dispatch transition or verified import; unknown never retries automatically',write:'derived' as const})),
];
export const fields:Field[]=[...communicationFields,...schedulingFields,...financeFields,...previousFields.map(f=>{const next=careFields.find(n=>n.scope===f.scope&&n.path===f.path);return next?{...f,rule:next.rule,write:next.write}:f;}),...careFields.filter(f=>!previousFields.some(n=>n.scope===f.scope&&n.path===f.path))];
export const dictionary = { version: '1.25.0', modules, fields, unknownFields: 'retain raw archive; report path without value; migration blocked until reviewed',
  identity: 'Existing identifiers are preserved. New v2 identifiers are UUIDs; legacy identifiers require an explicit import mapping, never a guessed replacement.',
  money: 'New EUR amounts: signed decimal string, exactly two decimals, at most 15 integral digits; BigInt minor units. Legacy currencies, units and strings remain unchanged until reviewed.',
  dates: 'Civil days: YYYY-MM-DD, year 0001–9999, no zone conversion. Instants: canonical UTC milliseconds plus explicit original IANA zone. No local server-time defaults.',
  compatibility: 'Existing v2 URLs, schemaVersion=1 and v0.7 storage remain. Full legacy module migrations and provider adoption are AP-14–23; no generic blob writer is added.' };
export function checkDictionary(entries: Field[] = fields) {
  const ids = new Set<string>(), paths = new Set<string>();
  for (const field of entries) {
    const path = `${field.scope}:${field.path}`;
    if (!field.id || !field.owner || !field.path || ids.has(field.id) || paths.has(path)) throw new Error(`Duplicate or incomplete field definition: ${field.id}`);
    // A parent and child cannot both be writable representations of the same value.
    if (field.write === 'command' && entries.some(other => other !== field && other.scope === field.scope && other.write === 'command'
      && (field.path.startsWith(other.path + '.') || other.path.startsWith(field.path + '.')))) throw new Error(`Overlapping write ownership: ${path}`);
    ids.add(field.id); paths.add(path);
  }
  return { version: dictionary.version, fields: entries.length, modules: modules.length };
}
