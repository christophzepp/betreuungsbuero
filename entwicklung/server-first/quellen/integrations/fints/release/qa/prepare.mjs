// Piped into a disposable container. Only the freshly created QA volume is mounted.
import {mkdir,readFile,writeFile,chown,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
let input='';for await(const chunk of process.stdin)input+=chunk;
const {config,worker,key,owner}=JSON.parse(input);
const write=async(name,value)=>{
 const file='/qa/'+name;await writeFile(file,typeof value==='string'?value:JSON.stringify(value),{mode:0o600,flag:'wx'});
 await chown(file,1000,1000);
};
await chown('/qa',1000,1000);
for(const dir of ['documents','artifacts','folders']){
 const name='/qa/'+dir;await mkdir(name,{mode:0o700});await chown(name,1000,1000);
}
await write('installation.json',config);await write('worker.json',worker);await write('master.key',key);
const sums=await readFile('../SHA256SUMS','utf8');
const inventory={schemaVersion:1,sourceIdentity:createHash('sha256').update(sums).digest('hex'),
 environment:{node:process.version},artifacts:[]};
for(const line of sums.trimEnd().split('\n')){
 const m=/^([a-f0-9]{64})  runtime\/(.+)$/.exec(line);if(!m)continue;
 const [,sha256,path]=m;
 if(path.startsWith('/')||path.split('/').includes('..'))throw Error('Unsafe release manifest path');
 inventory.artifacts.push({path,sha256,bytes:(await stat(path)).size});
}
await write('release-inputs.json',inventory);
const shared={masterKeyFile:config.masterKeyFile,pgBin:'/usr/lib/postgresql/16/bin'};
await write('backup.json',{...shared,database:owner,documents:config.documents,artifacts:config.artifacts,runtime:resolve('.'),
 buildManifest:'/qa/release-inputs.json',destination:'/qa/snapshot',archive:'/qa/snapshot'});
const database={...owner,database:'qa_restored'};
await write('restore.json',{...shared,database,archive:'/qa/snapshot',destination:'/qa/restored'});
await write('quarantine.json',{...config,database:{...config.database,database:'qa_restored'},
 documents:'/qa/restored/documents',artifacts:'/qa/restored/artifacts'});
