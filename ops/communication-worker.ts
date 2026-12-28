import {providerNetwork,withProviderNetwork} from '@betreuungsbuero/persistence/provider-network';
import {respondToSupervisor} from './supervision/heartbeat.ts';
respondToSupervisor();
import {Pool} from 'pg';
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {parseJson} from '@betreuungsbuero/contracts/json';
import {commKeys} from '@betreuungsbuero/contracts/communication';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {communicationRuntime} from './communication-runtime.ts';
let pool:Pool|undefined;
try{
 const path=process.env.COMMUNICATION_WORKER_CONFIG;if(!path)throw Error('CONFIG_REQUIRED');
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);let config:Record<string,any>;
 try{const stat=await file.stat();if(!stat.isFile()||stat.size>128000||process.platform!=='win32'&&(stat.mode&0o077))throw Error('CONFIG_PRIVATE');config=parseJson(await file.readFile('utf8')) as Record<string,any>;commKeys(config,['database','attachmentStore','transportConfig','network'],['database','attachmentStore','transportConfig']);if(typeof config.attachmentStore!=='string'||typeof config.transportConfig!=='string')throw Error('CONFIG_INVALID');}finally{await file.close();}
 pool=new Pool({...config.database,max:2,connectionTimeoutMillis:5000});
 const service=await communicationRuntime(pool,await documentFiles(config.attachmentStore),config.transportConfig),command=process.argv[2]??'run';
 const network=providerNetwork(config.network??{privateTargets:[]});const run=async()=>withProviderNetwork(network,async()=>{const scheduled=await service.runScheduled(),mail=await service.runMail(),contacts=await service.runContacts();return {...scheduled,...mail,...contacts,blocked:scheduled.blocked+mail.blocked+contacts.blocked};});
 if(command==='once')console.log(JSON.stringify(await run()));
 else if(command==='run'){let stopped=false;const stop=()=>{stopped=true;};process.once('SIGTERM',stop);process.once('SIGINT',stop);process.send?.({ready:true});while(!stopped){const result=await run();if(result.processed||result.blocked||result.mailboxes||result.rules||result.contacts)console.log(JSON.stringify(result));if(!stopped)await new Promise<void>(resolve=>{const timer=setTimeout(done,5000);function done(){clearTimeout(timer);process.removeListener('SIGTERM',done);process.removeListener('SIGINT',done);resolve();}process.once('SIGTERM',done);process.once('SIGINT',done);});}}
 else throw Error('COMMAND_INVALID');
}catch{console.error(JSON.stringify({status:'failed',code:'COMMUNICATION_WORKER_NOT_READY'}));process.exitCode=1;}finally{await pool?.end();}
