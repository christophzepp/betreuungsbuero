import {deadlineWarnings,scheduleInvalid,scheduleKinds, type ScheduleValue} from './scheduling.ts';
import {validDay} from './values.ts';
export type ScheduleStoredFields={officeDeadline?:boolean;sourceId:string;owner:string;value:Partial<ScheduleValue>;exceptions:Record<string,Partial<ScheduleValue>|null>;deleted:boolean;syncState:string;remoteId:string;externalUid:string;etag:string};
export type ScheduleFieldHistory={revision:number;action:string;at:string;fields:ScheduleStoredFields;omittedUnknownFields:number};
// Known saved values remain exact; missing older fields are not filled with current defaults.
export function scheduleStoredValue(input:unknown){
 let omittedUnknownFields=0;const object=(v:unknown):Record<string,unknown>=>{if(!v||typeof v!=='object'||Array.isArray(v))throw scheduleInvalid('Ein früherer Organisationsstand benötigt eine ausdrückliche Formatzuordnung.');return v as Record<string,unknown>;};
 function project(raw:unknown){const source=object(raw),value:Record<string,unknown>={};if(!scheduleKinds.includes(source.kind as any)||!['public','private'].includes(source.visibility as string)||typeof source.caseId!=='string')throw scheduleInvalid('Die frühere Organisationszuordnung ist nicht eindeutig.');
  const text=['contactId','kind','title','description','location','url','color','caseId','visibility','status','priority','startDate','endDate','startTime','endTime','timeZone','disambiguation','reminderTime'];
  for(const [key,v]of Object.entries(source)){
   if(text.includes(key)){if(typeof v!=='string')throw scheduleInvalid('Ein früheres Organisationsfeld ist nicht als Text gespeichert.');value[key]=v;}
   else if(key==='allDay'){if(typeof v!=='boolean')throw scheduleInvalid();value[key]=v;}
   else if(key==='reminderMinutes'){if(v!==null&&!Number.isSafeInteger(v))throw scheduleInvalid();value[key]=v;}
   else if(key==='attachments'){if(!Array.isArray(v)||v.length>1000||v.some(x=>typeof x!=='string'))throw scheduleInvalid();value[key]=v.slice();}
   else if(key==='warnings')value[key]=deadlineWarnings(v);
   else if(key==='recurrence'){if(v===null){value[key]=null;continue;}const rule=object(v),out:Record<string,unknown>={};for(const [k,x]of Object.entries(rule)){if(['freq','until'].includes(k)){if(typeof x!=='string')throw scheduleInvalid();out[k]=x;}else if(['interval','count'].includes(k)){if(!Number.isSafeInteger(x))throw scheduleInvalid();out[k]=x;}else omittedUnknownFields++;}value[key]=out;}
   else omittedUnknownFields++;
  }return value as Partial<ScheduleValue>;
 }
 const source=object(input),value=project(source.value),exceptions:Record<string,Partial<ScheduleValue>|null>={};for(const [day,raw]of Object.entries(object(source.exceptions))){if(!validDay(day))throw scheduleInvalid('Ein früherer Serientag ist nicht eindeutig.');exceptions[day]=raw===null?null:project(raw);}
 for(const k of ['source_id','owner','sync_state','remote_id','external_uid','etag'])if(typeof source[k]!=='string')throw scheduleInvalid('Die Metadaten des früheren Organisationsstands sind unvollständig.');if(typeof source.deleted!=='boolean')throw scheduleInvalid();
 return {fields:{...(typeof source.office_deadline==='boolean'?{officeDeadline:source.office_deadline}:{}),sourceId:source.source_id as string,owner:source.owner as string,value,exceptions,deleted:source.deleted,syncState:source.sync_state as string,remoteId:source.remote_id as string,externalUid:source.external_uid as string,etag:source.etag as string},omittedUnknownFields};
}
