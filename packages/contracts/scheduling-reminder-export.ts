import {scheduleInvalid} from './scheduling.ts';import {validDay} from './values.ts';
export type ScheduleReminderHistory={revision:number;day:string;at:string};
export type ScheduleReminderExport={actor:string;days:string[];history:ScheduleReminderHistory[]};
export function reminderExportDay(value:unknown){if(typeof value!=='string'||!validDay(value))throw scheduleInvalid('Ein gespeicherter Erinnerungstag ist nicht eindeutig lesbar.');return value;}
