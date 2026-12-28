import {ServiceResourceError,verifyServiceResources} from './supervision/service-resources.ts';
import {masterKeyFile} from '@betreuungsbuero/persistence/identity-crypto';
import {privateJson} from './identity-config.ts';
import {verifySealed} from './backup/sealed.ts';
import {protectionStatus,protectionEvent,type ProtectionInput} from './monitoring/protection.ts';
import {privateWrite,syncDirectory} from './backup/files.ts';
import {rename,realpath} from 'node:fs/promises';
import {dirname,basename,join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {deliverProtectionAlerts} from './monitoring/outbox.ts';
import {alarmMail,type AlarmMailConfig} from './monitoring/mail.ts';
try{
 await verifyServiceResources();
 if(!process.argv[2])throw Error('MONITOR_CONFIG');
 const config=await privateJson(process.argv[2]) as {masterKeyFile:string;archive:string;profile:ProtectionInput['profile'];backupMaximumAgeMs:number;heartbeatFile:string;heartbeatMaximumAgeMs:number;expectedServices:string[];stateFile:string;notification?:{configFile:string;outboxFile:string}};
 if(!config||!Array.isArray(config.expectedServices)||!config.expectedServices.length||new Set(config.expectedServices).size!==config.expectedServices.length||!Number.isSafeInteger(config.heartbeatMaximumAgeMs)||config.heartbeatMaximumAgeMs<5000||config.heartbeatMaximumAgeMs>300000)throw Error('MONITOR_CONFIG');
 let key:Buffer|undefined,backup:Awaited<ReturnType<typeof verifySealed>>|undefined;
 try{key=await masterKeyFile(config.masterKeyFile);backup=await verifySealed(config.archive,key);}catch{/* A missing key or unreadable archive is an explicit unhealthy protection state. */}finally{key?.fill(0);}
 const now=Date.now();let heartbeat:{checkedAt:string;services:{name:string;ready:boolean}[]}|undefined;
 try{heartbeat=await privateJson(config.heartbeatFile) as typeof heartbeat;}catch{/* Missing or private-file failure remains unavailable. */}
 const age=now-Date.parse(heartbeat?.checkedAt??''),fresh=Number.isFinite(age)&&age>=0&&age<=config.heartbeatMaximumAgeMs;
 const current=protectionStatus({now,profile:config.profile,backupCreatedAt:backup?Date.parse(backup.createdAt):null,backupVerifiedAt:backup?now:null,backupMaximumAgeMs:config.backupMaximumAgeMs,services:config.expectedServices.map(name=>({name,ready:fresh&&Array.isArray(heartbeat?.services)&&heartbeat.services.some(s=>s.name===name&&s.ready===true)}))});
 // Redundant mode stays unconfirmed until real replica/fencing probes are connected.
 let previous:string|undefined;try{const value=await privateJson(config.stateFile) as {state:string};previous=value.state;}catch{}
 const result=protectionEvent(previous,current);let notification:Awaited<ReturnType<typeof deliverProtectionAlerts>>|undefined;
 if(config.notification){
  if(typeof config.notification.configFile!=='string'||typeof config.notification.outboxFile!=='string'||resolve(config.notification.outboxFile)===resolve(config.stateFile))throw Error('MONITOR_CONFIG');
  notification=await deliverProtectionAlerts(config.notification.outboxFile,current,alarmMail(await privateJson(config.notification.configFile) as AlarmMailConfig));
 }
 console.log(JSON.stringify({protection:current,event:result.event,notification:notification??{configured:false}}));
 const parent=await realpath(dirname(resolve(config.stateFile))),target=join(parent,basename(config.stateFile)),temporary=target+'.'+randomUUID();await privateWrite(temporary,JSON.stringify({state:result.state})+'\n');await rename(temporary,target);await syncDirectory(parent);
 if(current.status!=='ready'||notification?.pending)process.exitCode=2;
}catch(error){console.error(error instanceof ServiceResourceError?error.message:'MONITOR_NOT_READY');process.exitCode=1;}
