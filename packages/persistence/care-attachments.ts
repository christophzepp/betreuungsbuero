import type {Pool} from 'pg';
import {Fault} from '@betreuungsbuero/contracts';
import type {CareAttachmentCommand,CareAttachments} from '@betreuungsbuero/contracts/care-attachments';
import type {CareRepository} from '@betreuungsbuero/application/care';
import {careReference,careSection} from '@betreuungsbuero/contracts/care';
import {commitMutation} from './mutation.ts';
export async function attachmentRead(pool:Pool,read:CareRepository['read'],actor:string,id:string,section:string,entry:string,after:string):Promise<CareAttachments>{
 const page=await read(actor,id,section,entry,0);if(!page.record||entry==='new'||careSection(section).list&&section!=='documentation'&&!careReference(entry))throw new Fault(422,'INVALID_INPUT','Bitte den Facheintrag zuerst speichern und erneut öffnen.');
 const files=(await pool.query(`SELECT v.document_id AS "documentId",v.id AS "versionId",v.spec->>'filename' filename,v.state='available' AS available FROM poc_care_attachments c JOIN poc_document_versions v ON v.id=c.version_id AND v.case_id=c.case_id JOIN poc_access a ON a.case_id=c.case_id AND a.actor=$1 WHERE c.case_id=$2 AND c.section=$3 AND c.entry=$4 ORDER BY v.id LIMIT 501`,[actor,id,section,entry])).rows;
 if(files.length>500)throw new Fault(422,'ATTACHMENT_LIMIT','Bitte die umfangreiche Anlagensammlung gesondert prüfen.');
 const choices=(await pool.query(`SELECT d.id AS "documentId",v.id AS "versionId",v.spec->>'filename' filename,true AS available FROM poc_documents d JOIN poc_document_versions v ON v.id=d.head JOIN poc_access a ON a.case_id=d.case_id AND a.actor=$1 WHERE d.case_id=$2 AND v.state='available' AND ($3::uuid IS NULL OR d.id>$3) ORDER BY d.id LIMIT 26`,[actor,id,after||null])).rows;
 const history=(await pool.query(`SELECT h.action,h.actor,h.at,h.revision,v.spec->>'filename' filename FROM poc_care_attachment_history h JOIN poc_document_versions v ON v.case_id=h.case_id AND v.id=h.version_id JOIN poc_access a ON a.case_id=h.case_id AND a.actor=$1 WHERE h.case_id=$2 AND h.section=$3 AND h.entry=$4 ORDER BY h.at DESC,h.mutation_id DESC LIMIT 25`,[actor,id,section,entry])).rows.map(h=>({...h,at:h.at.toISOString()}));
 const more=choices.length>25;if(more)choices.pop();return {history,revision:page.revision,entry,canWrite:page.canWrite,files,choices,next:more?choices.at(-1).documentId:null};
}
export async function attachmentChange(pool:Pool,actor:string,c:CareAttachmentCommand){
 return commitMutation(pool,{actor,caseId:c.caseId,mutationId:c.mutationId,operation:'care.attachment.v1',payload:[c.expectedRevision,c.section,c.entry,c.action,c.versionId]},async db=>{
  const {rows}=await db.query('SELECT public.poc_care_attachment($1,$2,$3,$4,$5,$6,$7,$8) revision',[actor,c.caseId,c.expectedRevision,c.section,c.entry,c.action,c.versionId,c.mutationId]);
  if(rows[0].revision===null)throw new Fault(412,'REVISION_CONFLICT','Der Facheintrag wurde inzwischen geändert. Ihre Auswahl bleibt erhalten.');
  const clock=(await db.query('SELECT clock_timestamp() now')).rows[0].now;
  return {receipt:{caseId:c.caseId,mutationId:c.mutationId,revision:rows[0].revision,status:'committed' as const,committedAt:clock.toISOString(),operation:'care.attachment.v1' as const,section:c.section,entry:c.entry,versionId:c.versionId,action:c.action},eventType:c.section==='documentation'?'documentation.changed':'care.changed',event:{caseId:c.caseId,revision:rows[0].revision,...(c.section==='documentation'?{entryId:c.entry}:{})}};
 });
}
