import type {SchedulePersonalExport} from './scheduling-personal-export.ts';
import type {ScheduleReminderExport} from './scheduling-reminder-export.ts';
import type {ScheduleSourceHistory} from './scheduling-source-history.ts';
import type {ScheduleFieldHistory} from './scheduling-field-history.ts';
import type {ScheduleEntry,ScheduleSource} from './scheduling.ts';
export type SchedulingWorkbookRecord={entry:ScheduleEntry;history:{revision:number;action:string;at:string}[];fieldHistory?:ScheduleFieldHistory[];reminders?:ScheduleReminderExport};
export type SchedulingWorkbook={revision:number;personal?:SchedulePersonalExport;remindersIncluded?:true;sourceHistory?:Record<string,ScheduleSourceHistory[]>;sources:(ScheduleSource&{selected:boolean})[];records:SchedulingWorkbookRecord[];fieldHistoryIncluded?:true;removedIncluded?:true;removed?:SchedulingWorkbookRecord[]};
