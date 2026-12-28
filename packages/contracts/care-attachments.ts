import type {Receipt} from './health-note.ts';
import {uuidPattern} from './values.ts';
import {careSection,careReference,careInvalid} from './care.ts';
export type CareAttachmentCommand={caseId:string;section:string;entry:string;expectedRevision:number;mutationId:string;action:'attach'|'detach';versionId:string};
export type CareAttachmentReceipt=Receipt&{operation:'care.attachment.v1';section:string;entry:string;versionId:string;action:'attach'|'detach'};
export type CareAttachmentFile={documentId:string;versionId:string;filename:string;available:boolean};
export type CareAttachments={revision:number;entry:string;canWrite:boolean;files:CareAttachmentFile[];choices:CareAttachmentFile[];next:string|null;history:{action:string;actor:string;at:string;filename:string;revision:number}[]};
export function parseAttachment(value:unknown):CareAttachmentCommand{
 const c=value as CareAttachmentCommand;if(!c||typeof c!=='object'||Object.keys(c).sort().join(',')!=='action,caseId,entry,expectedRevision,mutationId,section,versionId'||!uuidPattern.test(c.caseId)||!uuidPattern.test(c.versionId)||!uuidPattern.test(c.mutationId)||!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483647||!['attach','detach'].includes(c.action))throw careInvalid();
 const spec=careSection(c.section);if(typeof c.entry!=='string'||(spec.list?c.section==='documentation'?!uuidPattern.test(c.entry):!careReference(c.entry):c.entry!==''))throw careInvalid('Bitte den Facheintrag zuerst speichern und erneut öffnen.');
 return {...c,caseId:c.caseId.toLowerCase(),versionId:c.versionId.toLowerCase(),mutationId:c.mutationId.toLowerCase()};
}
