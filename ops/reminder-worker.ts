import {Pool} from 'pg';
import {privateJson} from './identity-config.ts';
import {respondToSupervisor} from './supervision/heartbeat.ts';
import {commKeys} from '@betreuungsbuero/contracts/communication';
import {schedulingReminders} from '@betreuungsbuero/application/scheduling-reminders';
import {postgresReminders} from '@betreuungsbuero/persistence/scheduling-reminders';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {reminderMail,type ReminderMailConfig} from './reminders/mail.ts';
import {installReminders} from './reminders/install.ts';
respondToSupervisor();let pool:Pool|undefined;
try{
 const command=process.argv[2]??'run',path=process.env.REMINDER_WORKER_CONFIG;if(!path)throw Error('REMINDER_CONFIG_REQUIRED');
 const config=await privateJson(path) as {database:Record<string,unknown>;mailConfigFile?:string;writerRole?:string};
 commKeys(config,['database','mailConfigFile','writerRole'],['database']);if(!config.database||typeof config.database!=='object'||Array.isArray(config.database))throw Error('REMINDER_DATABASE');
 pool=new Pool({...config.database,max:2,connectionTimeoutMillis:5000,statement_timeout:15000});
 if(command==='install'){if(typeof config.writerRole!=='string')throw Error('REMINDER_ROLE');console.log(JSON.stringify(await installReminders(pool,config.writerRole)));}
 else{
  if(typeof config.mailConfigFile!=='string'||!config.mailConfigFile)throw Error('REMINDER_MAIL_CONFIG');
  const mail=reminderMail(await privateJson(config.mailConfigFile) as ReminderMailConfig),service=schedulingReminders(postgresScheduling(pool),postgresReminders(pool),mail.send);
  const run=async()=>{const result={accepted:0,unconfirmed:0,backlog:0,failed:0,timeIssues:0,missedWindow:0,firstScan:0};for(const subscription of mail.subscriptions){try{const r=await service.once(subscription);result.accepted+=r.accepted;result.unconfirmed+=r.unconfirmed;result.backlog+=r.backlog;result.timeIssues+=r.timeIssues;if(r.timeIssues)result.failed++;result.missedWindow+=Number(r.missedWindow);result.firstScan+=Number(r.firstScan);}catch{result.failed++;}}return result;};
  if(command==='once'){const r=await run();console.log(JSON.stringify(r));if(r.failed||r.backlog||r.missedWindow)process.exitCode=2;}
  else if(command==='run'){
   let stopping=false;const stop=()=>{stopping=true;};process.once('SIGINT',stop);process.once('SIGTERM',stop);process.send?.({ready:false});
   while(!stopping){const r=await run();process.send?.({ready:!(r.failed||r.backlog||r.missedWindow)});console.log(JSON.stringify(r));if(!stopping)await new Promise<void>(resolve=>{const timer=setTimeout(done,30000);function done(){clearTimeout(timer);process.removeListener('SIGINT',done);process.removeListener('SIGTERM',done);resolve();}process.once('SIGINT',done);process.once('SIGTERM',done);});}
  }else throw Error('REMINDER_COMMAND');
 }
}catch{console.error('REMINDER_WORKER_NOT_READY');process.exitCode=1;}finally{await pool?.end();}
