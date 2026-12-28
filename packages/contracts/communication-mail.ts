import {commKeys,commText,commId,communicationInvalid} from './communication-values.ts';
export type MailAttachment={part:string;name:string;bytes:number;contentType:string};
export type MailMessage={remoteId:string;epoch:string;folder:string;messageId:string;from:string[];to:string[];cc:string[];replyTo:string[];subject:string;text:string;html:string;date:string;seen:boolean;flagged:boolean;attachments:MailAttachment[];receivedAt?:string;bodyTruncated?:boolean};
export type MailBatch={cursor:string;messages:MailMessage[];more:boolean;removed?:string[]};
export type MailCommand={id:string;mutationId:string;expectedRevision:number;action:'mailPurge'|'mailCheck'|'mailWatch'|'mailSync'|'mailSeen'|'mailFlag'|'mailMove'|'mailSnooze'|'mailAttach';retention?:boolean;ruleId?:string;folder?:string;restart?:boolean;enabled?:boolean;until?:string;part?:string;targetId?:string;attachmentId?:string};
export function mailCommand(value:unknown):MailCommand{
 commKeys(value,['id','mutationId','expectedRevision','action','retention','ruleId','folder','restart','enabled','until','part','targetId','attachmentId'],['id','mutationId','expectedRevision','action']);const c=structuredClone(value) as MailCommand;c.id=commId(c.id);c.mutationId=commId(c.mutationId);
 if(!Number.isInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=2147483647)throw communicationInvalid();
 const fields={mailPurge:[],mailCheck:[],mailWatch:['folder','enabled'],mailSync:['folder','restart'],mailSeen:['enabled'],mailFlag:['enabled'],mailMove:['folder'],mailSnooze:['until'],mailAttach:['part','targetId','attachmentId']};if(!Object.hasOwn(fields,c.action))throw communicationInvalid();const required=['id','mutationId','expectedRevision','action',...fields[c.action]];commKeys(c,[...required,'ruleId',...(c.action==='mailSync'?['retention']:[])],required);if(c.retention!==undefined&&typeof c.retention!=='boolean')throw communicationInvalid();if(c.ruleId)c.ruleId=commId(c.ruleId);
 if(c.folder!==undefined&&(!commText(c.folder,1000)||/[\r\n\0]/.test(c.folder)))throw communicationInvalid();if(c.action==='mailSync'&&typeof c.restart!=='boolean'||['mailWatch','mailSeen','mailFlag'].includes(c.action)&&typeof c.enabled!=='boolean')throw communicationInvalid();
 if(c.until!==undefined&&c.until!==''&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(c.until)||!Number.isFinite(Date.parse(c.until))||Date.parse(c.until)<=Date.now()))throw communicationInvalid('Wiedervorlage benötigt einen Zeitpunkt in der Zukunft.');
 if(c.part!==undefined&&!commText(c.part,1000))throw communicationInvalid();if(c.targetId)c.targetId=commId(c.targetId);if(c.attachmentId)c.attachmentId=commId(c.attachmentId);return c;
}
export function mailMessage(value:unknown):MailMessage{
 commKeys(value,['remoteId','epoch','folder','messageId','from','to','cc','replyTo','subject','text','html','date','seen','flagged','attachments','bodyTruncated','receivedAt'],['remoteId','epoch','folder','messageId','from','to','cc','replyTo','subject','text','html','date','seen','flagged','attachments']);const m=value as MailMessage;
 for(const k of ['remoteId','epoch','folder','messageId','subject','text','html','date'] as const)commText(m[k],k==='text'||k==='html'?60000:1000);
 if(m.receivedAt!==undefined&&(!commText(m.receivedAt,100)||!Number.isFinite(Date.parse(m.receivedAt))))throw communicationInvalid();
 if(m.bodyTruncated!==undefined&&typeof m.bodyTruncated!=='boolean')throw communicationInvalid();if(!m.remoteId||!m.epoch||!m.folder||m.date&&!Number.isFinite(Date.parse(m.date))||typeof m.seen!=='boolean'||typeof m.flagged!=='boolean')throw communicationInvalid();
 for(const k of ['from','to','cc','replyTo'] as const){if(!Array.isArray(m[k])||m[k].length>100)throw communicationInvalid();m[k].forEach(x=>commText(x,1000));}
 if(!Array.isArray(m.attachments)||m.attachments.length>100)throw communicationInvalid();for(const a of m.attachments){commKeys(a,['part','name','bytes','contentType']);if(!commText(a.part,1000)||!commText(a.name,240)||/[\r\n/\\]/.test(a.name)||!Number.isSafeInteger(a.bytes)||a.bytes<0)throw communicationInvalid();commText(a.contentType,240);}return m;
}
