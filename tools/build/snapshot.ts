import {sources,hash} from './files.ts';
import {mkdir,copyFile,writeFile,lstat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {execFileSync} from 'node:child_process';
// Explicit source allowlist; no database, environment files, credentials, evidence archives or node_modules.
const destination=resolve(process.argv[2]??'');if(!process.argv[2])throw Error('SNAPSHOT_DESTINATION_REQUIRED');
try{await lstat(destination);throw Error('SNAPSHOT_DESTINATION_EXISTS');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
const inputs=sources(process.cwd());await mkdir(destination,{recursive:true});
for(const input of inputs){const target=join(destination,input.path);await mkdir(dirname(target),{recursive:true});await copyFile(resolve(input.path),target);}
if(JSON.stringify(sources(destination))!==JSON.stringify(inputs))throw Error('SNAPSHOT_SOURCE_CHANGED_DURING_COPY');
execFileSync('git',['init','--quiet'],{cwd:destination});execFileSync('git',['config','core.autocrlf','false'],{cwd:destination});execFileSync('git',['add','-f','.'],{cwd:destination});execFileSync('git',['-c','user.name=Isolated source proof','-c','user.email=proof@example.invalid','-c','commit.gpgsign=false','commit','--quiet','-m','AP00/AP01/AP02/AP04/AP09 source candidate'],{cwd:destination});
await writeFile(join(destination,'snapshot-proof.json'),JSON.stringify({sourceIdentity:hash(JSON.stringify(inputs)),files:inputs.length,commit:execFileSync('git',['rev-parse','HEAD'],{cwd:destination,encoding:'utf8'}).trim()},null,2)+'\n');
console.log(destination);
