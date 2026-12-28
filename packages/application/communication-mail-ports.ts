import type {CommunicationEntry} from '@betreuungsbuero/contracts/communication';
import type {MailMessage,MailBatch,MailCommand} from '@betreuungsbuero/contracts/communication-mail';
export interface MailProvider{
 purge?(account:CommunicationEntry,message:MailMessage,before:string):Promise<void>;
 locate?(account:CommunicationEntry,folder:string,messageId:string):Promise<MailMessage[]>;
 check?(account:CommunicationEntry,message:MailMessage,command:MailCommand):Promise<boolean>;
 folders(account:CommunicationEntry):Promise<{id:string;name:string}[]>;
 sync(account:CommunicationEntry,folder:string,cursor:string):Promise<MailBatch>;
 change(account:CommunicationEntry,message:MailMessage,action:'mailSeen'|'mailFlag'|'mailMove',value:string|boolean):Promise<void>;
 attachment(account:CommunicationEntry,message:MailMessage,part:string):Promise<AsyncIterable<Uint8Array>>;
}
