import {test} from 'node:test';import assert from 'node:assert/strict';import {mixedCrashProof} from '../tools/test-lab/mixed-crash-proof.ts';
test('AP28 synthetic HTTP document bytes, committed notes, receipts and work queue survive immediate PostgreSQL abort and recovery', {timeout:90000},async()=>{const p=await mixedCrashProof('small');assert.equal(p.recovery.confirmedMutations,10);assert.equal(p.recovery.documentVersions,4);assert.equal(p.recovery.documentBytes,262144);assert.equal(p.recovery.acknowledgedMutationsLost,0);assert.equal(p.recovery.automaticRecoveryObserved,true);assert.equal(p.background.completedJobs,10);assert.equal(p.background.pendingJobsRecovered,2);assert.equal(p.background.exactCaseFolders,true);assert.equal(p.timings.upload.count,4);assert.equal(p.timings.download.count,4);});

test('AP11 continuous mixed load keeps one server, checks stale writes and never counts short proof as 72 hours', {timeout:90000},async()=>{
 const {continuousLoad}=await import('../tools/test-lab/continuous-load.ts');
 const {mkdtemp,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os'),{join}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'continuous-load-')),out=join(dir,'short');
 try{
  const result=await continuousLoad('short',out);
  assert.equal(result.calendarReads,4);assert.equal(result.caseSwitches,2);assert.equal(result.caseSearches,4);assert.equal(result.deniedReads,2);
  assert.equal(result.confirmed,4);assert.equal(result.conflicts,2);assert.equal(result.documentsSent,2);
  assert.equal(result.reached72Hours,false);assert.equal(result.independentAcceptance,false);
  assert.equal((await readFile(join(out,'samples.ndjson'),'utf8')).trim().split('\n').length,2);
  await assert.rejects(continuousLoad('short',out),{code:'EEXIST'});
 }finally{await rm(dir,{recursive:true,force:true});}
});
