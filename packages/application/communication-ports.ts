import type {CommunicationEntry,CommunicationCommand,CommunicationReceipt,CommunicationAttachment} from '@betreuungsbuero/contracts/communication';
import type {DocumentStore} from './document-ports.ts';
export type CommunicationResult={state:'accepted'|'delivered'|'rejected';providerId:string;evidence:string};
export type CommunicationSnapshot={revision:number;entries:CommunicationEntry[];next:string|null;canWrite:boolean;canManage:boolean};
export interface CommunicationRepository{
 contactActivity(actor:string,id:string,after:string):Promise<import('@betreuungsbuero/contracts/communication-activity').ContactActivityPage>;
 contactPreference(actor:string,c:{id:string;action:'contactPreference';mutationId:string;expectedRevision:number;favorite:boolean;used:boolean}):Promise<CommunicationReceipt>;
 importContacts(actor:string,c:{action:'importContacts';id:string;mutationId:string;expectedRevision:number;items:{id:string;value:import('@betreuungsbuero/contracts/communication').CommunicationValue}[]}):Promise<CommunicationReceipt>;
 documentCopies(actor:string,id:string):Promise<{caseId:string;documentId:string;versionId:string;name:string}[]>;
 due(limit:number):Promise<{id:string;actor:string;confirmedWarnings?:string[]}[]>;
 messages(actor:string,thread:string,after:string):Promise<{entries:CommunicationEntry[];next:string|null}>;
 read(actor:string,kind:string,after:string,filter?:Record<string,any>):Promise<CommunicationSnapshot>;entry(actor:string,id:string,write?:boolean):Promise<CommunicationEntry>;
 change(actor:string,c:CommunicationCommand,token?:string):Promise<CommunicationReceipt&{claimToken?:string}>;
 receipt(actor:string,id:string):Promise<CommunicationReceipt>;
 claim(actor:string,id:string,token:string):Promise<boolean>;
 finish(id:string,token:string,result:CommunicationResult):Promise<void>;
 attachments(actor:string,id:string):Promise<CommunicationAttachment[]>;
 history(actor:string,id:string):Promise<{action:string;at:string;revision:number}[]>;
}
export type CommunicationProvider={prepare(account:CommunicationEntry):void;send(account:CommunicationEntry,entry:CommunicationEntry,attachments:CommunicationAttachment[],open:(id:string)=>ReturnType<DocumentStore['open']>):Promise<CommunicationResult|null>;reconcile(account:CommunicationEntry,entry:CommunicationEntry):Promise<CommunicationResult|null>};
