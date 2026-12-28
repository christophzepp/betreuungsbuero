import {continuousCases} from './continuous-cases.ts';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,appendFile} from 'node:fs/promises';
import {cpus,totalmem} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {monitorEventLoopDelay} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {startServer} from '../../apps/server/server.ts';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {documents} from '@betreuungsbuero/application/documents';
import {postgresDocuments} from '@betreuungsbuero/persistence/postgres-documents';
import {documentFiles} from '@betreuungsbuero/persistence/document-files';
import {workerRuntime} from '../../ops/worker-runtime.ts';
import {sources,hash} from '../build/files.ts';
import {fixture,originalData} from './fixture.ts';

const hour=3600000;
const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
export async function continuousLoad(profile:'short'|'office'|'reserve'|'72h',directory:string){
 if(!['short','office','reserve','72h'].includes(profile))throw Error('LOAD_PROFILE');
 const full=profile==='72h',duration=full?72*hour:0,interval=full?30000:0;
 const actors=profile==='short'?2:profile==='reserve'?20:10;
 const targetRounds=profile==='short'?2:6;
 const identity=()=>hash(JSON.stringify(sources(process.cwd()))),sourceIdentity=identity();
 const manifest=JSON.parse(await readFile('test-results/build-manifest.json','utf8'));
 assert.equal(manifest.sourceIdentity,sourceIdentity);
 assert.equal(manifest.identicalConsecutiveBuilds,true);
 await mkdir(directory);
 const marker=join(directory,'samples.ndjson');
 const sessions=Array.from({length:actors},(_,i)=>({caseId:randomUUID(),csrf:randomUUID(),actor:'load-'+i,cookie:'s='+randomUUID()}));
 const db=await fixture(),lag=monitorEventLoopDelay({resolution:20});
 let server:Awaited<ReturnType<typeof startServer>>|undefined,worker:Awaited<ReturnType<typeof workerRuntime>>|undefined;
 let rounds=0,confirmed=0,conflicts=0,documentsSent=0,maxGapMs=0,peakRss=0;
 const files:{index:number;path:string;sha:string}[]=[];
 let documentBytes=0,largeUploads=0,maxPending=0,uploadRetries=0,writeRetries=0;
 const notes=new Map<string,string>();
 try{
  await mkdir(db.artifactDirectory);
  const store=await documentFiles(db.artifactDirectory);
  for(const s of sessions){
   await db.pool.query('INSERT INTO poc_cases(id,title,data) VALUES($1,$2,$3)',[s.caseId,'Dauerlauf',originalData]);
   await db.pool.query('INSERT INTO poc_access(actor,case_id,can_write) VALUES($1,$2,true)',[s.actor,s.caseId]);
  }
  const visits=await continuousCases(db,sessions);
  server=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,
   {authenticate:r=>sessions.find(s=>r.headers.cookie===s.cookie)},documents(postgresDocuments(db.writerPool),store));
  worker=await workerRuntime(db.jobPool,{artifacts:db.artifactDirectory,folders:join(db.artifactDirectory,'case-folders'),concurrency:2});
  worker.start();
  const origin=server.origin;
  const call=async(index:number,path:string,method='GET',body?:BodyInit,headers:Record<string,string>={},status=200)=>{
   const s=sessions[index];
   for(let attempt=0;;attempt++){
   const response=await fetch(origin+path,{method,headers:{cookie:s.cookie,origin,'x-csrf-token':s.csrf,...headers},
    body,redirect:'error',signal:AbortSignal.timeout(30000)});
   const bytes=Buffer.from(await response.arrayBuffer());
   // The server explicitly rejected this request before admitting it.
   // Preserve the exact request and idempotency key. Never retry a timeout.
   if(response.status===429&&['POST','PATCH','PUT'].includes(method)&&attempt<8){
    if(method==='PUT')uploadRetries++;else writeRetries++;
    await delay(Math.min(1000,50*2**attempt));
    continue;
   }
   assert.equal(response.status,status);
   return bytes;
   }
  };
  const json=async(...args:Parameters<typeof call>)=>JSON.parse((await call(...args)).toString());
  const mime={'content-type':'application/json'};
  const startedAt=new Date().toISOString(),start=performance.now();
  let last=start;
  lag.enable();
  do{
   const begin=performance.now();
   maxGapMs=Math.max(maxGapMs,begin-last);
   last=begin;
   if(full&&maxGapMs>90000)throw Error('LOAD_SAMPLE_GAP');
   const batch=await Promise.allSettled(sessions.map(async(s,i)=>{
    await visits.visit(i,rounds);
    const prefix='/api/v2/cases/'+s.caseId,path=prefix+'/health/note',before=await json(i,path);
    if(rounds)assert.equal(before.note,notes.get(s.caseId));
    const note='Dauerlauf '+i+' '+rounds,mutationId=randomUUID();
    const update=(id:string)=>[i,path,'PATCH',JSON.stringify({schemaVersion:1,changes:{note}}),
     {...mime,'if-match':'"'+before.revision+'"','idempotency-key':id}] as const;
    const receipt=await json(...update(mutationId));
    assert.equal(receipt.status,'committed');assert.equal(receipt.mutationId,mutationId);
    assert.equal(receipt.revision,before.revision+1);
    confirmed++;notes.set(s.caseId,note);
    if(rounds%5===0){
     assert.deepEqual(await json(...update(mutationId)),receipt);
     await call(...update(randomUUID()),412);conflicts++;
    }
    if(rounds%20===0){
     const version=randomUUID(),url=prefix+'/documents/'+randomUUID()+'/versions/'+version;
     const large=profile!=='short'&&i===0&&rounds%360===0;
     const bytes=Buffer.alloc(large?8*1024*1024:65536,i+1);bytes.writeUInt32LE(rounds);
     const sha=digest(bytes);
     await json(i,url,'POST',JSON.stringify({schemaVersion:1,filename:'probe.bin',bytes:bytes.length,sha256:sha,baseVersionId:null}),mime);
     await call(i,url,'PUT',bytes,{'content-type':'application/octet-stream'});
     const saved=await json(i,url+'/finalize','POST');
     assert.equal(saved.status,'committed');assert.equal(saved.mutationId,version);
     assert.equal(digest(await call(i,url+'/content')),sha);
     files.push({index:i,path:url+'/content',sha});documentsSent++;documentBytes+=bytes.length;if(large)largeUploads++;
    }
   }));
   for(const r of batch)if(r.status==='rejected')throw r.reason;
   rounds++;
   const elapsedMs=performance.now()-start,requestBatchMs=performance.now()-begin;
   const memory=process.memoryUsage();
   peakRss=Math.max(peakRss,memory.rss);
   const jobs=(await db.pool.query("SELECT count(*)::int total,count(*) FILTER(WHERE state='succeeded')::int done,count(*) FILTER(WHERE state IN('unknown','failed'))::int errors FROM poc_jobs")).rows[0];
   assert.equal(jobs.errors,0);
   maxPending=Math.max(maxPending,jobs.total-jobs.done);
   await appendFile(marker,JSON.stringify({rounds,elapsedMs,at:new Date().toISOString(),requestBatchMs,confirmed,conflicts,
    ...visits.totals,uploadRetries,writeRetries,documentsSent,documentBytes,largeUploads,jobs,memory,lagMs:lag.max/1e6})+'\n');
   lag.reset();
   if(!full&&rounds>=targetRounds||full&&elapsedMs>=duration)break;
   await delay(Math.max(0,interval-requestBatchMs));
  }while(true);
  const elapsedMs=performance.now()-start;
  assert.ok(elapsedMs>=duration);
  if(full)assert.ok(rounds>=8500&&Math.abs(Date.now()-Date.parse(startedAt)-elapsedMs)<90000);
  const stop=performance.now()+60000;
  while(true){
   const {total,done}=(await db.pool.query("SELECT count(*)::int total,count(*) FILTER(WHERE state='succeeded')::int done FROM poc_jobs")).rows[0];
   assert.equal(total,confirmed+documentsSent);
   if(total===done)break;
   if(performance.now()>stop)throw Error('LOAD_QUEUE_TIMEOUT');
   await delay(100);
  }
  for(const [i,s] of sessions.entries())assert.equal((await json(i,'/api/v2/cases/'+s.caseId+'/health/note')).note,notes.get(s.caseId));
  for(const file of files)assert.equal(digest(await call(file.index,file.path)),file.sha);
  assert.equal(identity(),sourceIdentity);
  assert.equal(confirmed,actors*rounds);
  assert.equal(documentsSent,actors*Math.ceil(rounds/20));
  assert.equal(conflicts,actors*Math.ceil(rounds/5));
  assert.equal(visits.totals.deniedReads,conflicts);
  assert.equal(visits.totals.calendarReads,confirmed);
  assert.equal(visits.totals.caseSearches,confirmed);
  assert.equal(visits.totals.caseSwitches,confirmed-actors);
  const result={profile,actors,...visits.totals,uploadRetries,writeRetries,documentBytes,largeUploads,maxPending,sourceIdentity,startedAt,elapsedMs,maxGapMs,rounds,confirmed,conflicts,documentsSent,peakRss,
   host:{platform:process.platform,node:process.version,cpu:cpus()[0].model,ram:totalmem()},sampleSha256:digest(await readFile(marker)),
   reached72Hours:full&&elapsedMs>=72*hour,independentAcceptance:false,
   limits:'Synthetic HTTP, one continuous process and database. Resource trend requires review. No UI, external providers, PDF or OCR.'};
  await writeFile(join(directory,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  return result;
 }finally{lag.disable();try{await worker?.stop();}finally{try{await server?.close();}finally{await db.close();}}}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const profile=process.argv[2];
 if(profile!=='short'&&profile!=='office'&&profile!=='reserve'&&profile!=='72h')throw Error('Choose short, office, reserve or 72h');
 console.log(await continuousLoad(profile,resolve('test-results','load-'+profile+'-'+randomUUID())));
}
