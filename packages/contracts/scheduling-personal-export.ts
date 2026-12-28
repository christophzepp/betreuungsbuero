import {scheduleId,scheduleInvalid} from './scheduling.ts';
import {scheduleStoredSource} from './scheduling-source-history.ts';
export type SchedulePersonalChoice={kind:'event'|'task';sourceId:string};
export type SchedulePersonalState={preferences:{sourceId:string;enabled:boolean}[];defaults:(SchedulePersonalChoice&{available:boolean})[]};
export type SchedulePersonalHistory={revision:number;actor:string;sourceId:string;action:'preference'|'default';at:string;before:boolean|SchedulePersonalChoice|null;after:boolean|SchedulePersonalChoice;omittedUnknownFields:number;preferenceStorage?:'boolean'|'concatenated-boolean-v1';storedAfter?:boolean|[boolean,Record<string,never>,Record<string,never>]};
export type SchedulePersonalExport=SchedulePersonalState&{actor:string;history:SchedulePersonalHistory[]};
const invalid=()=>scheduleInvalid('Eine persönliche Quelleneinstellung ist nicht eindeutig lesbar.');
function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw invalid();return value as Record<string,unknown>;}
function choice(kind:unknown,sourceId:unknown):SchedulePersonalChoice{if(kind!=='event'&&kind!=='task')throw invalid();scheduleId(sourceId);return {kind,sourceId:sourceId as string};}
export function schedulePersonalHistoryValues(actor:string,id:string,action:'preference'|'default',before:unknown,after:unknown){
 scheduleId(id);let prior:SchedulePersonalHistory['before']=null,omittedUnknownFields=0;
 if(before!==null){const raw=record(before);if(raw.actor!==actor)throw invalid();const known=action==='preference'?['actor','source_id','enabled']:['actor','kind','source_id'];omittedUnknownFields+=Object.keys(raw).filter(k=>!known.includes(k)).length;
  if(action==='preference'){if(raw.source_id!==id||typeof raw.enabled!=='boolean')throw invalid();prior=raw.enabled;}else prior=choice(raw.kind,raw.source_id);
 }
 if(action==='preference'){
  if(typeof after==='boolean')return {before:prior,after,omittedUnknownFields,preferenceStorage:'boolean' as const,storedAfter:after};
  // The original writer concatenates two empty JSON objects onto the scalar.
  if(!Array.isArray(after)||after.length!==3||typeof after[0]!=='boolean'||after.slice(1).some(v=>!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==0))throw invalid();
  return {before:prior,after:after[0],omittedUnknownFields,preferenceStorage:'concatenated-boolean-v1' as const,storedAfter:structuredClone(after) as [boolean,Record<string,never>,Record<string,never>]};
 }
 if(action!=='default')throw invalid();const source=scheduleStoredSource(after);if(source.fields.id!==id)throw invalid();const next=choice(source.fields.kind,id);if(prior&&typeof prior==='object'&&prior.kind!==next.kind)throw invalid();return {before:prior,after:next,omittedUnknownFields:omittedUnknownFields+source.omittedUnknownFields};
}
