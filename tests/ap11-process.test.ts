import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir,access,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {jobQueue} from '@betreuungsbuero/persistence/jobs';
import {jobWorker} from '@betreuungsbuero/application/jobs';
import {runJobProcess} from '../apps/worker/process.ts';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
const entry=fileURLToPath(new URL('./harness/workload.mjs',import.meta.url));
test('AP11: CPU work lives in a bounded child; normal save commits while the heavy process is still busy',{timeout:30000},async t=>{
  const db=await fixture();t.after(()=>db.close());await mkdir(db.artifactDirectory);const started=join(db.artifactDirectory,'started'),release=join(db.artifactDirectory,'release'),q=jobQueue(db.jobPool);
  await q.enqueue('ocr','synthetic','heavy',{mode:'wait',started,release});let finished=false;
  const worker=jobWorker(q,{ocr:async(job,signal)=>{const result=JSON.parse(await runJobProcess(entry,job,signal,{heapMb:64,timeoutMs:10000,outputBytes:4096}));finished=true;return result.result;}},{leaseMs:1000});
  const running=worker.once();for(let n=0;n<200;n++){try{await access(started);break;}catch{await new Promise(r=>setTimeout(r,10));}}await access(started);
  try{const receipt=await postgresNotes(db.writerPool).change('editor',{schemaVersion:1,caseId,mutationId:randomUUID(),expectedRevision:1,note:'Saved during CPU work'});assert.equal(receipt.status,'committed');assert.equal(finished,false);}
  finally{await writeFile(release,'release');await running;}assert.equal(finished,true);
});
test('AP11: child output, heap and time budgets fail safely; no raw child diagnostics escape',{timeout:30000},async()=>{
  for(const mode of ['overflow','heap'])await assert.rejects(()=>runJobProcess(entry,{payload:{mode}},new AbortController().signal,{heapMb:64,timeoutMs:5000,outputBytes:4096}),/JOB_PROCESS_FAILED/);
  await assert.rejects(()=>runJobProcess(entry,{payload:{mode:'spin'}},new AbortController().signal,{heapMb:64,timeoutMs:100,outputBytes:4096}),/JOB_PROCESS_FAILED/);
  const abort=new AbortController();abort.abort();await assert.rejects(()=>runJobProcess(entry,{payload:{}},abort.signal,{heapMb:64,timeoutMs:1000,outputBytes:4096}),/JOB_ABORTED/);
});
