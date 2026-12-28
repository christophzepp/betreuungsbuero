import {mkdir,realpath} from 'node:fs/promises';
import {resolve,join,dirname,basename} from 'node:path';
import {privateJson} from './identity-config.ts';
import {privateWrite,syncTree,syncDirectory} from './backup/files.ts';
import {serviceFiles,type ServiceInstallation} from './supervision/service-files.ts';
try{
 const [configFile,destination]=process.argv.slice(2);if(!configFile||!destination)throw Error('SERVICE_ARGUMENTS');
 const files=serviceFiles(await privateJson(configFile) as ServiceInstallation),parent=await realpath(dirname(resolve(destination))),target=join(parent,basename(destination));await mkdir(target,{mode:0o700});
 for(const [name,body] of Object.entries(files))await privateWrite(join(target,name),body);await syncTree(target);await syncDirectory(parent);
 console.log(JSON.stringify({generated:Object.keys(files),installed:false,activated:false}));
}catch{console.error('SERVICE_FILES_NOT_CREATED');process.exitCode=1;}
