import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile,fork} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fixture} from '../tools/test-lab/fixture.ts';
import {drainingPool} from '../tools/test-lab/draining-pool.ts';
import {migrationTarget,migrationSnapshot,migrationPolicy} from '../tools/test-lab/migration-fixture.ts';
import {migrateSqlite} from '@betreuungsbuero/persistence/migration-run';
test('AP10: real CLI imports, independently compares, and blocks a corrupted target without leaking values',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const snapshot=await migrationSnapshot(join(db.artifactDirectory,'source'));target=await migrationTarget(db.pool,db.adminOptions);
  const {host,port,user,password,database}=target.config,configPath=join(db.artifactDirectory,'target.json'),policyPath=join(db.artifactDirectory,'policy.json'),output=join(db.artifactDirectory,'output');
  await writeFile(configPath,JSON.stringify({host,port,user,password,database}),{mode:0o600});await writeFile(policyPath,JSON.stringify(migrationPolicy));
  const args=['--snapshot',snapshot,'--policy',policyPath,'--target',configPath,'--output',output];
  const run=(mode:string)=>promisify(execFile)(process.execPath,['--import','tsx','packages/persistence/migration-cli.ts',mode,...args],{timeout:30000});
  const imported=await run('import');assert.equal(JSON.parse(imported.stdout).status,'verified');assert.doesNotMatch(imported.stdout,/DO_NOT_LOG/);
  assert.equal(JSON.parse((await run('compare')).stdout).issues,0);
  await target.pool.query("UPDATE sf_cases SET data='{}'::jsonb");
  await assert.rejects(()=>run('compare'),(error:unknown)=>{const e=error as {code:number;stdout:string;stderr:string};assert.equal(e.code,2);assert.equal(JSON.parse(e.stdout).status,'blocked');assert.doesNotMatch(e.stdout+e.stderr,/DO_NOT_LOG/);return true;});
  assert.equal((await target.pool.query('SELECT state FROM sf_migration_run')).rows[0].state,'blocked');
});
test('AP10: SIGKILL during import leaves an unapproved run and no partial rows; source survives restart',{timeout:60000},async t=>{
  const db=await fixture();let target:Awaited<ReturnType<typeof migrationTarget>>|undefined;t.after(async()=>{await target?.close();await db.close();});await mkdir(db.artifactDirectory);
  const snapshot=await migrationSnapshot(join(db.artifactDirectory,'source')),output=join(db.artifactDirectory,'output');target=await migrationTarget(db.pool,db.adminOptions);
  const child=fork(fileURLToPath(new URL('./harness/migration-process.ts',import.meta.url)),[],{execArgv:['--import','tsx'],stdio:['ignore','ignore','pipe','ipc']});
  let errors='';child.stderr!.on('data',x=>errors+=String(x));const message=once(child,'message'),exit=once(child,'exit'),timer=setTimeout(()=>child.kill('SIGKILL'),15000);
  child.send({config:target.config,snapshot,policy:JSON.stringify(migrationPolicy),output});
  try{const [result]=await Promise.race([message,exit.then(()=>{throw new Error(errors||'Child exited early');})]);assert.equal(result.held,true,JSON.stringify(result));}
  finally{clearTimeout(timer);child.kill('SIGKILL');await exit;}
  const config=target.config;await target.close();await db.restart();target={...target,...drainingPool(config)};
  assert.equal((await target.pool.query('SELECT count(*)::int n FROM sf_source_rows')).rows[0].n,0);
  assert.equal((await target.pool.query('SELECT state FROM sf_migration_run')).rows[0].state,'importing');
  await assert.rejects(()=>migrateSqlite(target!.pool,{snapshot,policy:JSON.stringify(migrationPolicy),output:output+'-retry'}),/TARGET_NOT_EMPTY/);
  const manifest=JSON.parse(await readFile(join(snapshot,'snapshot.json'),'utf8'));
  assert.deepEqual(await readFile(join(output,'objects',manifest.databaseSha256)),await readFile(join(snapshot,'source.sqlite')));
});
