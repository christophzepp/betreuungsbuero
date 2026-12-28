import {join} from 'node:path';
import {access} from 'node:fs/promises';
import {migrationCli} from '@betreuungsbuero/persistence/migration-cli';
try{
  let raw='';for await(const chunk of process.stdin){raw+=chunk;if(raw.length>65536)throw new Error();}
  const job=JSON.parse(raw),p=job.payload,root=process.env.AP11_IMPORT_ROOT;
  if(!root||![job.id,p.snapshot,p.policy,p.target].every(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$(?![\s\S])/.test(v)))throw new Error();
  const output=join(root,job.id);let mode='import';try{await access(join(output,'result.json'));mode='compare';}catch{/* No completed archive yet. */}
  const result=await migrationCli([mode,'--snapshot',join(root,p.snapshot),'--policy',join(root,p.policy),'--target',join(root,p.target),'--output',output]);
  if(result.status!=='verified')throw new Error();console.log(JSON.stringify({result:'import:'+job.id}));
}catch{console.error('IMPORT_NOT_VERIFIED');process.exitCode=1;}
