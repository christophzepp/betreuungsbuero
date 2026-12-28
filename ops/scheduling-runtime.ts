import {schedulingWorkbook} from '@betreuungsbuero/pdf/scheduling-workbook';
import {Fault} from '@betreuungsbuero/contracts';
import {googleCalendarConfiguration,googleCalendarScheduling,type GoogleCalendarConfiguration} from '@betreuungsbuero/persistence/scheduling-google';
import {openProjectConfiguration,openProjectScheduling,type OpenProjectConfiguration} from '@betreuungsbuero/persistence/scheduling-openproject';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import type {Pool} from 'pg';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {scheduleId,keys} from '@betreuungsbuero/contracts/scheduling';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {caldavScheduling,type CaldavConfiguration} from '@betreuungsbuero/persistence/scheduling-caldav';
export async function schedulingRuntime(pool:Pool,configFile?:string){
 if(!configFile)return scheduling(postgresScheduling(pool),undefined,schedulingWorkbook);
 const file=await open(configFile,constants.O_RDONLY|constants.O_NOFOLLOW);let configs:unknown;
 try{const stat=await file.stat();if(!stat.isFile()||stat.size>65536||process.platform!=='win32'&&(stat.mode&0o077)!==0)throw Error('SCHEDULING_CONFIG_PERMISSIONS');const raw=parseJson(await file.readFile('utf8'));
  if(!Array.isArray(raw)||raw.length>100)throw Error('SCHEDULING_CONFIG_INVALID');configs=raw;
 }finally{await file.close();}
 return schedulingFromConfig(pool,configs);
}

export function schedulingFromConfig(pool:Pool,configs:unknown){
 if(!Array.isArray(configs)||configs.length>100)throw Error('SCHEDULING_CONFIG_INVALID');const caldav:CaldavConfiguration[]=[],projects:OpenProjectConfiguration[]=[],google:GoogleCalendarConfiguration[]=[],ids=new Set<string>();
 for(const v of configs){if(v?.provider==='google'){google.push(googleCalendarConfiguration(v));}else if(v?.provider==='openproject'){const c=openProjectConfiguration(v);projects.push(c);}else{keys(v,['sourceId','collectionUrl','authorization']);scheduleId(v.sourceId);if(typeof v.collectionUrl!=='string'||typeof v.authorization!=='string')throw Error('SCHEDULING_CONFIG_INVALID');caldav.push(v as CaldavConfiguration);}if(ids.has(v.sourceId))throw Error('SCHEDULING_CONFIG_DUPLICATE');ids.add(v.sourceId);}
 const calendar=caldavScheduling(caldav),project=openProjectScheduling(projects),googleCalendar=googleCalendarScheduling(google),provider=(source:{provider:string})=>source.provider==='google'?googleCalendar:source.provider==='openproject'?project:calendar;
 return scheduling(postgresScheduling(pool),{review:(s,e)=>{const review=provider(s).review;if(!review)throw new Fault(503,'SCHEDULING_UNAVAILABLE','Dieser Anbieter unterstützt hier noch keinen Wertevergleich.');return review(s,e);},prepare:(s,e)=>provider(s).prepare!(s,e),write:(s,e)=>provider(s).write(s,e),reconcile:(s,e)=>provider(s).reconcile!(s,e)},schedulingWorkbook);
}
