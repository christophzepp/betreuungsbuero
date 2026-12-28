import {deadlineWarnings,type DeadlineWarnings} from './scheduling-warnings.ts';
export {deadlineWarnings,defaultDeadlineWarnings,holidayRegions,type DeadlineWarnings} from './scheduling-warnings.ts';
import {Fault} from './health-note.ts';
import {uuidPattern,validDay,validInstant,maxRevision,validZone} from './values.ts';
export const scheduleKinds=['event','task','deadline','followup'] as const;
export type ScheduleKind=typeof scheduleKinds[number];
export type Recurrence={freq:'daily'|'weekly'|'monthly'|'yearly';interval:number;count:number;until:string};
export type ScheduleValue={warnings?:DeadlineWarnings;contactId?:string;kind:ScheduleKind;title:string;description:string;location:string;url:string;color:string;caseId:string;visibility:'public'|'private';status:'open'|'done'|'cancelled';priority:'normal'|'high';startDate:string;endDate:string;startTime:string;endTime:string;timeZone:string;disambiguation:'reject'|'earlier'|'later';allDay:boolean;recurrence:Recurrence|null;reminderMinutes:number|null;reminderTime:string;attachments:string[]};
export type ScheduleSource={id:string;provider:'local'|'caldav'|'google'|'microsoft'|'vikunja'|'openproject';account:string;remote:string;kind:'event'|'task';name:string;enabled:boolean;writable:boolean;visibility:'public'|'private'};
export type ScheduleEntry={timeBlock?:boolean;blockParent?:string;officeDeadline?:boolean;id:string;sourceId:string;owner:string;value:ScheduleValue;exceptions:Record<string,ScheduleValue|null>;deleted:boolean;syncState:'local'|'pending'|'unknown'|'synced'|'conflict';remoteId:string;externalUid?:string;etag:string;canWrite:boolean;linkChanged?:boolean};
export type ScheduleReceipt={mutationId:string;revision:number;status:'committed';committedAt:string;id:string};
export type ScheduleLink={caseId:string;section:string;id:string;expectedCaseRevision:number};
export type ScheduleSlot=Pick<ScheduleValue,'startDate'|'endDate'|'startTime'|'endTime'|'timeZone'|'disambiguation'>;
export type ScheduleCommand={parentId?:string;slot?:ScheduleSlot;confirmed?:true;mutationId:string;expectedRevision:number;action:'reserveTime'|'moveTime'|'releaseTime'|'source'|'preference'|'default'|'save'|'remove'|'exception'|'restore'|'publish'|'dispatch'|'reconcile'|'resolve'|'ack'|'officeDeadline'|'ackWarning';at?:string;id:string;source?:ScheduleSource;sourceId?:string;value?:ScheduleValue;enabled?:boolean;day?:string;exception?:ScheduleValue|null;link?:ScheduleLink;note?:string};
export const scheduleInvalid=(message='Organisationsangaben prüfen.')=>new Fault(422,'INVALID_INPUT',message);
export function keys(v:unknown,allowed:string[],required=allowed):asserts v is Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k))||required.some(k=>!Object.hasOwn(v,k)))throw scheduleInvalid();}
export function scheduleText(v:unknown,max=2000){if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\uD800-\uDFFF]/u.test(v))throw scheduleInvalid();return v;}
export function scheduleId(v:unknown){if(typeof v!=='string'||!uuidPattern.test(v))throw scheduleInvalid();return v.toLowerCase();}
export function scheduleValue(value:unknown):ScheduleValue{
 const fields=['kind','title','description','location','url','color','caseId','visibility','status','priority','startDate','endDate','startTime','endTime','timeZone','disambiguation','allDay','recurrence','reminderMinutes','reminderTime','attachments'];keys(value,[...fields,'contactId','warnings'],fields);const v=structuredClone(value) as ScheduleValue;if(v.contactId!==undefined)v.contactId=scheduleId(v.contactId);
 for(const k of fields.filter(k=>!['allDay','recurrence','reminderMinutes','attachments'].includes(k)))scheduleText(v[k as keyof ScheduleValue],k==='description'?20000:2000);
 if(!scheduleKinds.includes(v.kind)||!v.title.trim()||v.title.length>240||!['public','private'].includes(v.visibility)||!['open','done','cancelled'].includes(v.status)||!['normal','high'].includes(v.priority)||!['reject','earlier','later'].includes(v.disambiguation)||typeof v.allDay!=='boolean')throw scheduleInvalid();
 if(v.caseId)v.caseId=scheduleId(v.caseId);if(v.color&&!/^#[\da-f]{6}$/i.test(v.color))throw scheduleInvalid();if(v.url){let u:URL;try{u=new URL(v.url);}catch{throw scheduleInvalid();}if(u.protocol!=='https:'||u.username||u.password)throw scheduleInvalid('Besprechungsadresse muss HTTPS verwenden.');v.url=u.href;}
 for(const day of [v.startDate,v.endDate])if(day&&!validDay(day))throw scheduleInvalid('Kalendertag prüfen.');
 if(v.endDate&&v.startDate>v.endDate||v.kind==='event'&&(!v.startDate||!v.endDate)||v.kind!=='event'&&!v.allDay)throw scheduleInvalid('Beginn und Ende prüfen; Aufgaben verwenden Kalendertage.');
 for(const time of [v.startTime,v.endTime,v.reminderTime])if(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw scheduleInvalid('Uhrzeit prüfen.');
 // The deadline belongs to its civil day. endTime is an optional cut-off, never a time block.
 if(v.kind==='deadline'&&v.endTime&&(!v.endDate||!v.timeZone||v.startTime))
  throw scheduleInvalid('Für eine Frist nur Fälligkeitstag, Fristzeit und Zeitzone angeben. Beginn um bleibt leer.');
 if(v.kind==='followup'&&v.endTime&&(!v.endDate||!validZone(v.timeZone)||v.startTime||v.recurrence!==null||v.disambiguation!=='reject'))
  throw scheduleInvalid('Für eine Wiedervorlage mit Uhrzeit einen eindeutigen Fälligkeitstag mit Zeitzone wählen. Serien und doppelte Ortszeiten werden nicht unterstützt.');
 if(v.allDay&&(v.startTime||v.endTime&&v.kind!=='deadline'&&v.kind!=='followup')||!v.allDay&&(!v.startTime||!v.endTime||!v.timeZone))throw scheduleInvalid('Ganztägige Daten und Uhrzeiten dürfen nicht vermischt werden.');
 if(v.timeZone){try{new Intl.DateTimeFormat('en',{timeZone:v.timeZone});}catch{throw scheduleInvalid('IANA-Zeitzone prüfen.');}}
 if(v.recurrence!==null){keys(v.recurrence,['freq','interval','count','until']);const r=v.recurrence;if(!['daily','weekly','monthly','yearly'].includes(r.freq)||!Number.isInteger(r.interval)||r.interval<1||r.interval>366||!Number.isInteger(r.count)||r.count<0||r.count>10000||typeof r.until!=='string'||r.until&&!validDay(r.until)||r.count&&r.until||!v.startDate||r.until&&r.until<v.startDate)throw scheduleInvalid('Wiederholungsregel prüfen.');}
 if(v.reminderMinutes!==null&&(!Number.isInteger(v.reminderMinutes)||v.reminderMinutes<0||v.reminderMinutes>525600||!(v.startDate||v.endDate)||!v.timeZone||v.allDay&&!v.reminderTime))throw scheduleInvalid('Erinnerung benötigt Datum, Zeitzone und bei Ganztag eine Uhrzeit.');
 if(Object.hasOwn(v,'warnings')){
  if(v.kind!=='deadline'||!v.endDate||!v.timeZone||v.reminderMinutes!==null)
   throw scheduleInvalid('Fristwarnungen benötigen eine Frist mit Fälligkeit, Zeitzone und ohne zusätzlichen Minutenvorlauf.');
  v.warnings=deadlineWarnings(v.warnings);
 }
 if(!Array.isArray(v.attachments)||v.attachments.length>20||new Set(v.attachments).size!==v.attachments.length)throw scheduleInvalid();v.attachments=v.attachments.map(scheduleId);if(v.attachments.length&&!v.caseId)throw scheduleInvalid('Belege benötigen einen ausdrücklich zugeordneten Fall.');return v;
}
export function scheduleSource(v:unknown):ScheduleSource{keys(v,['id','provider','account','remote','kind','name','enabled','writable','visibility']);const s=structuredClone(v) as ScheduleSource;s.id=scheduleId(s.id);for(const k of ['account','remote','name'] as const)if(!scheduleText(s[k],k==='remote'?2000:240).trim())throw scheduleInvalid();if(!['local','caldav','google','microsoft','vikunja','openproject'].includes(s.provider)||!['event','task'].includes(s.kind)||!['public','private'].includes(s.visibility)||typeof s.enabled!=='boolean'||typeof s.writable!=='boolean'||s.provider==='local'&&(s.account!=='office'||s.remote!==s.kind))throw scheduleInvalid();return s;}
export function scheduleCommand(value:unknown):ScheduleCommand{
 keys(value,['mutationId','expectedRevision','action','id','source','sourceId','value','enabled','day','exception','link','note','at','parentId','slot','confirmed'],['mutationId','expectedRevision','action','id']);const c=structuredClone(value) as ScheduleCommand;c.id=scheduleId(c.id);c.mutationId=scheduleId(c.mutationId);
 if(!Number.isSafeInteger(c.expectedRevision)||c.expectedRevision<1||c.expectedRevision>=maxRevision)throw scheduleInvalid();
 const args:Record<ScheduleCommand['action'],string[]>={reserveTime:['parentId','sourceId','slot','confirmed'],moveTime:['slot','confirmed'],releaseTime:['confirmed'],source:['source'],preference:['enabled'],default:[],save:['sourceId','value'],remove:[],exception:['day','exception'],restore:['day'],publish:['sourceId','value','link'],dispatch:[],reconcile:[],resolve:['note'],ack:['day'],officeDeadline:['enabled'],ackWarning:['day','at']};
 const fields=args[c.action];if(!fields)throw scheduleInvalid();keys(c,['mutationId','expectedRevision','action','id',...fields]);
 if(Object.hasOwn(c,'parentId'))c.parentId=scheduleId(c.parentId);
 if(Object.hasOwn(c,'confirmed')&&c.confirmed!==true)throw scheduleInvalid('Zeitblock ausdrücklich bestätigen.');
 if(Object.hasOwn(c,'slot'))keys(c.slot,['startDate','endDate','startTime','endTime','timeZone','disambiguation']);
 if(Object.hasOwn(c,'source')){c.source=scheduleSource(c.source);if(c.id!==c.source.id)throw scheduleInvalid();}if(Object.hasOwn(c,'sourceId'))c.sourceId=scheduleId(c.sourceId);if(Object.hasOwn(c,'value'))c.value=scheduleValue(c.value);if(Object.hasOwn(c,'exception')&&c.exception!==null)c.exception=scheduleValue(c.exception);
 if(c.action==='ackWarning'&&(typeof c.at!=='string'||!validInstant(c.at)))throw scheduleInvalid('Warnzeit prüfen.');
 if((c.action==='preference'||c.action==='officeDeadline')&&typeof c.enabled!=='boolean'||c.day!==undefined&&!validDay(c.day)||c.action==='resolve'&&!scheduleText(c.note,2000).trim())throw scheduleInvalid();
 if(c.link){keys(c.link,['caseId','section','id','expectedCaseRevision']);c.link.caseId=scheduleId(c.link.caseId);c.link.id=scheduleId(c.link.id);if(!['linked-tasks','linked-deadlines','linked-calendar'].includes(c.link.section)||!Number.isSafeInteger(c.link.expectedCaseRevision)||c.link.expectedCaseRevision<1||c.value?.caseId!==c.link.caseId)throw scheduleInvalid();}
 return c;
}
export type ScheduleQuery={from:string;through:string;caseId:string;kind:string;after:string};
export function scheduleQuery(v:unknown):ScheduleQuery{keys(v,['from','through','caseId','kind','after']);const q=v as ScheduleQuery;if(!validDay(q.from)||!validDay(q.through)||q.from>q.through||Date.parse(q.through)-Date.parse(q.from)>366*86400000||q.caseId&&!uuidPattern.test(q.caseId)||q.kind&&!scheduleKinds.includes(q.kind as ScheduleKind)||q.after&&!uuidPattern.test(q.after))throw scheduleInvalid('Zeitraum (höchstens 366 Tage) und Filter prüfen.');return q;}
