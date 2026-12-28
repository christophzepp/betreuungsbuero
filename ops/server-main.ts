import {installedServerFromFile} from './server-runtime.ts';
import {respondToSupervisor} from './supervision/heartbeat.ts';
respondToSupervisor();
const path=process.argv[2];if(!path)throw Error('INSTALLED_SERVER_ARGUMENTS: private-installation.json');
try{const server=await installedServerFromFile(path);process.send?.({ready:true,origin:server.origin});console.log('INSTALLATION_SERVER_READY');let closing=false;const close=()=>{if(closing)return;closing=true;void server.close().catch(()=>{process.exitCode=1;});};process.once('SIGTERM',close);process.once('SIGINT',close);}catch{console.error('INSTALLATION_SERVER_NOT_STARTED: Konfiguration, Datenbankrolle und Schlüssel prüfen.');process.exitCode=1;}
