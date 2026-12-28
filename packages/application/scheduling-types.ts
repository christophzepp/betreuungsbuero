import type {SchedulePersonalState,SchedulePersonalHistory} from '@betreuungsbuero/contracts/scheduling-personal-export';
import type {ScheduleReminderHistory} from '@betreuungsbuero/contracts/scheduling-reminder-export';
import type {ScheduleSourceHistory} from '@betreuungsbuero/contracts/scheduling-source-history';
import type {ScheduleFieldHistory} from '@betreuungsbuero/contracts/scheduling-field-history';
import type {ScheduleEntry,ScheduleSource,ScheduleValue,ScheduleReceipt,ScheduleQuery,ScheduleCommand} from '@betreuungsbuero/contracts/scheduling';
import type {ScheduleRemote,ScheduleReview,ScheduleReviewChoice} from '@betreuungsbuero/contracts/scheduling-review';
export interface ScheduleReviewRepository{store(actor:string,itemId:string,revision:number,id:string,remote:ScheduleRemote):Promise<ScheduleReview>;read(actor:string,id:string):Promise<ScheduleReview>;choose(actor:string,c:ScheduleReviewChoice):Promise<ScheduleReceipt>;}
export type SchedulePage={warningAcks?:{id:string;day:string;at:string;actor:string}[];revision:number;defaults:Record<string,string>;canWrite:boolean;canManage:boolean;sources:(ScheduleSource&{selected:boolean})[];entries:ScheduleEntry[];next:string|null;acknowledged:{id:string;day:string}[];links:{caseId:string;section:string;id:string;revision:number;value:Record<string,unknown>;publishedId:string|null}[]};
export interface ScheduleRepository{
 caseLabels?(actor:string,ids:string[]):Promise<Map<string,string>>;
 warningRoles?(actor:string,ids:string[]):Promise<Map<string,'responsible'|'deputy'>>;
 personalState?(actor:string):Promise<SchedulePersonalState>;
 personalHistory?(actor:string,before?:number):Promise<SchedulePersonalHistory[]>;
 reminderDays?(actor:string,id:string,after?:string):Promise<string[]>;
 reminderHistory?(actor:string,id:string,before?:number):Promise<ScheduleReminderHistory[]>;
 sourceHistory?(actor:string,id:string,before?:number):Promise<ScheduleSourceHistory[]>;
 fieldHistory?(actor:string,id:string,before?:number):Promise<ScheduleFieldHistory[]>;
 providerReviews?:ScheduleReviewRepository;
 read(actor:string,q:ScheduleQuery):Promise<SchedulePage>;entry(actor:string,id:string):Promise<ScheduleEntry>;
 change(actor:string,c:ScheduleCommand,token?:string):Promise<ScheduleReceipt&{claimToken?:string}>;
 claim(actor:string,id:string,token:string):Promise<{source:ScheduleSource;entry:ScheduleEntry}|null>;
 target(actor:string,id:string):Promise<{source:ScheduleSource;entry:ScheduleEntry}>;
 finish(id:string,token:string,result:{remoteId:string;etag:string;conflict?:boolean;retry?:boolean}):Promise<void>;
 history(actor:string,id:string,before?:number):Promise<{revision:number;action:string;at:string}[]>;
 receipt(actor:string,id:string):Promise<ScheduleReceipt>;
}
export type ProviderResult={remoteId:string;etag:string;conflict?:boolean;retry?:boolean};
export interface ScheduleProvider{review?(source:ScheduleSource,entry:ScheduleEntry):Promise<ScheduleRemote>;prepare?(source:ScheduleSource,entry:ScheduleEntry):void;write(source:ScheduleSource,entry:ScheduleEntry):Promise<ProviderResult>;reconcile?(source:ScheduleSource,entry:ScheduleEntry):Promise<ProviderResult|null>;}
