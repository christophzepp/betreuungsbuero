import {scheduleInvalid,scheduleId,type ScheduleSource} from './scheduling.ts';
export type ScheduleSourceHistory={revision:number;actor:string;action:'source';at:string;fields:Partial<ScheduleSource>&{owner?:string};omittedUnknownFields:number};
export function scheduleStoredSource(input:unknown){
 if(!input||typeof input!=='object'||Array.isArray(input))throw scheduleInvalid('Ein früherer Quellenstand ist nicht eindeutig lesbar.');const raw=input as Record<string,unknown>;scheduleId(raw.id);if(!['event','task'].includes(String(raw.kind))||!['public','private'].includes(String(raw.visibility)))throw scheduleInvalid('Die frühere Quellenzuordnung ist unvollständig.');
 const fields:Record<string,unknown>={};let omittedUnknownFields=0;for(const [key,value]of Object.entries(raw)){
  if(['id','provider','account','remote','kind','name','visibility','owner'].includes(key)){if(typeof value!=='string'||value.length>10000||value.includes('\0'))throw scheduleInvalid('Ein früheres Quellenfeld ist nicht als begrenzter Text gespeichert.');fields[key]=value;}
  else if(['enabled','writable'].includes(key)){if(typeof value!=='boolean')throw scheduleInvalid('Ein früherer Quellenzustand ist nicht als Wahrheitswert gespeichert.');fields[key]=value;}
  else omittedUnknownFields++;
 }
 return {fields:fields as ScheduleSourceHistory['fields'],omittedUnknownFields};
}
