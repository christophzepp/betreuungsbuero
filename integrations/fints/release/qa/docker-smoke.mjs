// Synthetic release check. Supply a staged package, never a deployment's configuration.
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,join,basename} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {Pool} from 'pg';
const here=fileURLToPath(new URL('.',import.meta.url));
const root=resolve(here,'../../../..'),paths=process.argv.slice(2).filter(x=>x!=='--legacy');
assert.ok(paths.length<=2&&!paths.some(p=>p.startsWith('--')),'Expected package and optional fixture source');
const release=resolve(paths[0]??'dist/banking-0.8'),seed=resolve(paths[1]??root),legacy=process.argv.includes('--legacy');
assert.equal(basename(release),'banking-0.8');
for(const file of ['Dockerfile','SHA256SUMS','runtime/ops/identity-admin.js','fints/fints.jar'])await readFile(join(release,file));
const fromSeed=path=>import(pathToFileURL(join(seed,path)).href);
const {installWriterRole,installFollowUpRole}=await fromSeed('tools/test-lab/writer-role.ts');
const {installJobRole}=await fromSeed('tools/test-lab/job-role.ts');
const {bootstrapIdentity}=await fromSeed('ops/identity-install.ts');
const {postgresFinance}=await fromSeed('packages/persistence/postgres-finance.ts');
const pg='postgres:16-bookworm@sha256:13549a9e842d6c688c77087e518976f54fa998fb961eeb642e9f86ff0af27caa';
const label='sf-qa-'+randomUUID(),db=label+'-pg',server=label+'-web',worker=label+'-worker';
const volume=label+'-data',image=label+':candidate',tools=label+':tools';
const password=randomBytes(32).toString('hex'),adminPassword=randomUUID()+'!aA',master=randomBytes(32);
const owner={host:'127.0.0.1',user:'postgres',port:5432,database:'qa_initial',password};
const filter=value=>String(value??'').replaceAll(password,'[redacted]').replaceAll(adminPassword,'[redacted]').replaceAll(master.toString('hex'),'[redacted]');
const docker=(args,{input,env={},mayFail=false,timeout=120000}={})=>{
 const result=spawnSync('docker',args,{env:{...process.env,...env},input,encoding:'utf8',timeout,maxBuffer:16*1024*1024});
 if(result.status!==0&&!mayFail)throw Error('docker '+args[0]+' failed: '+filter(result.error||result.stderr||result.stdout).slice(-1800));
 return mayFail?result:result.stdout.trim();
};
async function retry(fn,reason){
 let failure;
 for(let i=0;i<80;i++){try{if(await fn())return;}catch(e){failure=e;}await delay(400);}
 throw Error(reason+(failure?' '+filter(failure.message):''));
}
const network=['--network','container:'+db];
const storage=['--mount','type=volume,source='+volume+',target=/qa,volume-nocopy'];
const hardening=['--read-only','--cap-drop=ALL','--security-opt=no-new-privileges:true','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=256m,mode=1777'];
const run=(args,options)=>docker(['run','--rm',...network,...hardening,...storage,...args],options);
const initialized=[],built=[];
let pool,writer,volumeMade=false;
function stop(name){if(initialized.includes(name))docker(['stop','--time','12',name],{mayFail:true});}
try{
 const endpoint=process.env.DOCKER_HOST||docker(['context','inspect','--format','{{.Endpoints.docker.Host}}']);
 assert.ok(endpoint.startsWith('unix://'),'Use a local Docker Engine with a Unix socket');
 console.log('Building isolated release images');
 docker(['build','--quiet','--tag',image,release],{timeout:480000});built.push(image);
 docker(['build','--quiet','--tag',tools,'-'],{input:'FROM '+image+' AS app\nFROM '+pg+'\n'+
  'COPY --from=app /usr/local/bin/node /usr/local/bin/node\nCOPY --from=app /opt/betreuungsbuero /opt/betreuungsbuero\n'+
  'WORKDIR /opt/betreuungsbuero/runtime\nUSER 1000:1000\nENTRYPOINT []\n',timeout:240000});built.push(tools);
 docker(['volume','create','--label','probe='+label,volume]);volumeMade=true;
 docker(['run','--detach','--name',db,'--label','probe='+label,'--publish','127.0.0.1::5432',
  '--tmpfs','/var/lib/postgresql/data:rw,size=768m','-e','POSTGRES_DB=qa_initial','-e','POSTGRES_PASSWORD',
  '-e','POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256',pg],{env:{POSTGRES_PASSWORD:password}});
 initialized.push(db);
 const port=Number(docker(['port',db,'5432/tcp']).match(/^127\.0\.0\.1:(\d+)$/)?.[1]);assert.ok(port);
 pool=new Pool({...owner,port,connectionTimeoutMillis:2500});
 await retry(async()=>{await pool.query('SELECT 1');return true;},'PostgreSQL unavailable');
 await pool.query('CREATE DATABASE qa_restored TEMPLATE template0');
 await pool.query(await readFile(join(seed,'packages/persistence/schema.sql'),'utf8'));
 const writerRole=await installWriterRole(pool);await installFollowUpRole(pool);const job=await installJobRole(pool);
 await bootstrapIdentity(pool,{id:'100',username:'syntheticqa',displayName:'Synthetic QA',password:adminPassword},master);
 const caseId=randomUUID(),iban='DE12500105170648489890';
 await pool.query("INSERT INTO poc_cases(id,title,data) VALUES($1,'Synthetic case',$2)",[caseId,{healthInfo:{notes:''}}]);
 await pool.query("INSERT INTO poc_access(actor,case_id,can_write) VALUES('100',$1,true) ON CONFLICT DO NOTHING",[caseId]);
 const database={...owner,...writerRole};writer=new Pool({...database,port});
 const repo=postgresFinance(writer),providerKey='hibiscus:1';
 const {entry}=await repo.change('100',{caseId,section:'accounts',parent:'',entry:'new',action:'add',reason:'',expectedRevision:1,
  mutationId:randomUUID(),changes:{institution:'Synthetic bank',iban,providerKey}});
 await repo.bankSync('100',{caseId,entry,mutationId:randomUUID(),expectedRevision:2},
  {providerAccountKey:providerKey,transactions:[{id:'hx:qa',bookingDate:'2004-01-02',valueDate:'2004-01-02',currency:'EUR',amount:'7.25',counterparty:'QA',purpose:'synthetic booking'}]});
 await writer.end();writer=null;
 const installationId=(await pool.query('SELECT installation_id FROM poc_installation')).rows[0].installation_id;
 const config={installationId,environment:'production',origin:'https://127.0.0.1:28443',port:28500,
  masterKeyFile:'/qa/master.key',documents:'/qa/documents',artifacts:'/qa/artifacts',database,
  providers:{communication:[],calendar:'',bank:''},tests:[],fints:{productId:'TEST',java:'/opt/java-21/bin/java',jar:'/opt/betreuungsbuero/fints/fints.jar'}};
 const workerConfig={database:{...owner,...job},artifacts:config.artifacts,folders:'/qa/folders',concurrency:1};
 docker(['run','--rm','--interactive','--network','none','--read-only','--user','0:0',...storage,image,'node','--input-type=module','-e',
  await readFile(join(here,'prepare.mjs'),'utf8')],{input:JSON.stringify({config,worker:workerConfig,key:master.toString('hex'),owner})});
 console.log('Disposable PostgreSQL 16 seeded with synthetic office identity, case account and transaction');
 // Remove one grant within this disposable database to exercise a real rights upgrade.
 await pool.query('REVOKE EXECUTE ON FUNCTION public.poc_fints_check(text,uuid,text) FROM poc_writer');
 const pgEnv={PGHOST:owner.host,PGUSER:owner.user,PGDATABASE:owner.database,PGPASSWORD:password};
 for(let i=0;i<2;i++)run([...Object.keys(pgEnv).flatMap(k=>['-e',k]),image,'node','ops/identity-admin.js','upgrade-rights','poc_writer'],{env:pgEnv});
 assert.equal((await pool.query("SELECT has_function_privilege('poc_writer','public.poc_fints_check(text,uuid,text)','EXECUTE') AS ok")).rows[0].ok,true);
 if(!legacy)assert.equal((await pool.query("SELECT has_function_privilege('poc_writer','public.poc_hibiscus_office_history(text,integer)','EXECUTE') AS ok")).rows[0].ok,true);
 console.log('Packaged upgrade-rights passed twice');
 for(const [name,extra] of [[server,[image,'node','ops/server-main.js','/qa/installation.json']],
  [worker,['-e','AP11_WORKER_CONFIG=/qa/worker.json',image,'node','ops/worker-main.js','run']]]){
  docker(['run','--detach','--init','--name',name,'--label','probe='+label,...network,...storage,...hardening,...extra]);initialized.push(name);
 }
 await retry(()=>docker(['logs',server]).includes('INSTALLATION_SERVER_READY'),'Server did not start');
 const tls=JSON.parse(await readFile(join(root,'tests/fixtures/ap16-synthetic-tls.json'),'utf8'));
 console.log(docker(['exec','--interactive',server,'node','--input-type=module','-e',await readFile(join(here,'session.mjs'),'utf8')],
  {input:JSON.stringify({tls,password:adminPassword,legacy,caseId,entry})}));
 await retry(async()=>Number((await pool.query("SELECT count(*) n FROM poc_outbox WHERE payload->>'caseId'=$1 AND state='completed'",[caseId])).rows[0].n)>=2,'Worker did not complete queued jobs');
 console.log('Worker processed both queued case jobs');
 stop(worker);stop(server);
 const backup=(operation,file='backup')=>JSON.parse(run(['--tmpfs','/var/lib/postgresql/data',tools,'node','ops/backup-main.js',operation,'/qa/'+file+'.json'],{timeout:480000}));
 const created=backup('create'),verified=backup('verify');assert.ok(created.created&&verified.verified&&created.backupId===verified.backupId);
 const restored=backup('restore','restore');assert.ok(restored.verified&&restored.quarantined&&!restored.activated);
 assert.equal(restored.backupId,created.backupId);
 const target=new Pool({...owner,port,database:'qa_restored'});
 try{
  assert.equal((await target.query("SELECT data->>'purpose' value FROM poc_bank_transactions WHERE source_id='hx:qa'")).rows[0].value,'synthetic booking');
  if(!legacy)assert.equal((await target.query("SELECT institution FROM poc_office_bank_accounts WHERE iban='DE89370400440532013000'")).rows[0].institution,'Synthetic office bank');
 }finally{await target.end();}
 // Verify the exact reason for the quarantine separately. The installed
 // server intentionally emits a generic error for startup failures.
 run([image,'node','--input-type=module','-e',`import assert from 'node:assert/strict';
   import {readFile} from 'node:fs/promises';
   import {assertRestoreReleased} from './ops/restore/gate.js';
   for(const kind of ['documents','artifacts']){
    const dir='/qa/restored/'+kind;
    assert.equal((await readFile(dir+'/.restore-quarantine','utf8')).trim(),process.argv[1]);
    await assert.rejects(assertRestoreReleased(dir),/RESTORE_QUARANTINED/);
   }`,created.backupId]);
 const blocked=run([image,'node','ops/server-main.js','/qa/quarantine.json'],{mayFail:true,timeout:12000});
 assert.equal(blocked.status,1);assert.match(blocked.stderr,/INSTALLATION_SERVER_NOT_STARTED/);
 assert.ok(!blocked.stdout.includes('INSTALLATION_SERVER_READY'));
 console.log('Backup, verification and isolated restore passed. Quarantine active. Tables '+restored.tables+', rows '+restored.rows+', files '+restored.files);
}catch(e){
 for(const name of [server,worker])if(initialized.includes(name))console.error(filter(docker(['logs','--tail','5',name],{mayFail:true}).stderr).slice(-500));
 throw e;
}finally{
 await writer?.end();await pool?.end();
 for(const name of initialized.reverse())docker(['rm','-f','-v',name],{mayFail:true});
 if(volumeMade)docker(['volume','rm',volume],{mayFail:true});
 for(const name of built.reverse())docker(['image','rm',name],{mayFail:true});
 master.fill(0);
}
