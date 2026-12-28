import {actorId} from './access.ts';
import {commKeys,commId,communicationValue,communicationInvalid,type CommunicationValue} from '@betreuungsbuero/contracts/communication';
import type {CommunicationRepository} from './communication-ports.ts';
export type ContactBatch={action:'importContacts';id:string;mutationId:string;expectedRevision:number;items:{id:string;value:CommunicationValue}[]};
export function importContacts(repo:CommunicationRepository,actor:string|null,input:unknown){
 commKeys(input,['action','id','mutationId','expectedRevision','items']);const c=structuredClone(input) as ContactBatch;c.id=commId(c.id);c.mutationId=commId(c.mutationId);
 if(c.action!=='importContacts'||!Number.isInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483547||!Array.isArray(c.items)||!c.items.length||c.items.length>100)throw communicationInvalid('Höchstens 100 geprüfte Kontakte gemeinsam übernehmen.');
 c.items=c.items.map(item=>{commKeys(item,['id','value']);const id=commId(item.id),value=communicationValue(item.value);if(value.kind!=='contact'||value.caseId||value.visibility!=='private')throw communicationInvalid('Sammelimport zunächst in das persönliche Adressbuch übernehmen.');return {id,value};});
 if(c.id!==c.items[0].id||new Set(c.items.map(i=>i.id)).size!==c.items.length)throw communicationInvalid();
 return repo.importContacts(actorId(actor),c);
}

export function contactPreference(repo:CommunicationRepository,actor:string|null,input:unknown){commKeys(input,['id','action','mutationId','expectedRevision','favorite','used']);const c=structuredClone(input) as {id:string;action:'contactPreference';mutationId:string;expectedRevision:number;favorite:boolean;used:boolean};c.id=commId(c.id);c.mutationId=commId(c.mutationId);if(c.action!=='contactPreference'||!Number.isInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483647||typeof c.favorite!=='boolean'||typeof c.used!=='boolean')throw communicationInvalid();return repo.contactPreference(actorId(actor),c);}
