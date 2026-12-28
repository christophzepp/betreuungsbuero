import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {Pool,PoolConfig} from 'pg';
import {migrationSnapshot,migrationTarget,migrationPolicy} from '../test-lab/migration-fixture.ts';
const exec=promisify(execFile);
// Execute the actual compiled CLI with production dependencies, without tsx or sources.
export async function migrationRuntime(root:string,parent:string,env:NodeJS.ProcessEnv,admin:Pool,options:PoolConfig){
  const snapshot=await migrationSnapshot(join(parent,'sqlite-snapshot')),target=await migrationTarget(admin,options);
  try{
    const config=join(parent,'migration-target.json'),policy=join(parent,'migration-policy.json'),output=join(parent,'migration-output');
    const {host,port,user,password,database}=target.config;
    await writeFile(config,JSON.stringify({host,port,user,password,database}),{mode:0o600});
    await writeFile(policy,JSON.stringify(migrationPolicy),{mode:0o600});
    const args=['--snapshot',snapshot,'--target',config,'--policy',policy,'--output',output];
    const cli=join(root,'packages/persistence/migration-cli.js');
    const imported=JSON.parse((await exec(process.execPath,[cli,'import',...args],{cwd:root,env,timeout:60000})).stdout);
    const compared=JSON.parse((await exec(process.execPath,[cli,'compare',...args],{cwd:root,env,timeout:60000})).stdout);
    if(imported.status!=='verified'||compared.status!=='verified'||imported.productionApproved!==false||compared.issues!==0)throw new Error('Compiled migration proof failed');
    return {importStatus:imported.status,compareStatus:compared.status,rows:imported.rows,tables:imported.tables,productionApproved:false};
  }finally{await target.close();}
}
