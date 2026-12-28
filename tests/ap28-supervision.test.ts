import {test} from 'node:test';
import assert from 'node:assert/strict';
import {supervise,type RestartPolicy} from '../ops/supervision/supervisor.ts';
import {protectionStatus,protectionEvent,type ProtectionInput} from '../ops/monitoring/protection.ts';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const policy:RestartPolicy={baseDelayMs:20,maxDelayMs:80,limit:3,windowMs:10000,shutdownMs:100};
const until=async(predicate:()=>boolean)=>{const deadline=Date.now()+5000;while(!predicate()){if(Date.now()>deadline)throw Error('Expected supervisor transition did not occur');await new Promise(r=>setTimeout(r,20));}};
test('AP11/AP28 real child crashes restart with a bounded budget; stopped supervisors never restart',async t=>{
 const runner=supervise([{id:'test-worker',args:['-e','process.send({ready:true});setTimeout(()=>process.exit(1),40)'],env:{}}],policy);t.after(()=>runner.stop());runner.start();await until(()=>runner.snapshot().services[0].status==='failed');
 assert.equal(runner.snapshot().services[0].attempts,3);await runner.stop();assert.equal(runner.snapshot().services[0].status,'stopped');await new Promise(r=>setTimeout(r,100));assert.equal(runner.snapshot().services[0].attempts,3);
});
test('AP11/AP28 graceful shutdown has a forced deadline even for an unresponsive child',async t=>{
 const runner=supervise([{id:'test-server',args:['-e','process.on("SIGTERM",()=>{});process.send({ready:true});setInterval(()=>{},1000)'],env:{}}],policy);t.after(()=>runner.stop());runner.start();await until(()=>runner.snapshot().services[0].ready);const start=Date.now();await runner.stop();assert.ok(Date.now()-start<3000);assert.equal(runner.snapshot().stopping,true);assert.equal(runner.snapshot().services[0].status,'stopped');
 assert.throws(()=>supervise([] as any,policy),/CONFIG/);assert.throws(()=>supervise([{id:'ok',args:[],env:{}}],{} as any),/CONFIG/);
});
test('AP28 protection alerts distinguish aged backups, missing services and unproven redundancy without invented RPO guarantees',()=>{
 const now=Date.now(),base:ProtectionInput={now,profile:'single-server',backupCreatedAt:now-100,backupVerifiedAt:now,backupMaximumAgeMs:5000,services:[{name:'server',ready:true}]};
 const healthy=protectionStatus(base);assert.equal(healthy.status,'ready');assert.equal(healthy.guaranteedRpoMs,null);assert.equal(healthy.guaranteedRtoMs,null);
 const event=protectionEvent(undefined,healthy);assert.ok(event.event);assert.equal(protectionEvent(event.state,{...healthy,checkedAt:new Date(now+500).toISOString()}).event,null);
 const old=protectionStatus({...base,backupCreatedAt:now-10000,services:[{name:'server',ready:false}]});assert.deepEqual(old.findings,['BACKUP_TOO_OLD','SERVICE_UNAVAILABLE:server']);assert.equal(protectionEvent(event.state,old).event?.kind,'protection-attention');
 assert.deepEqual(protectionStatus({...base,backupVerifiedAt:null}).findings,['BACKUP_UNVERIFIED']);assert.deepEqual(protectionStatus({...base,backupCreatedAt:now+1}).findings,['BACKUP_TIME_INVALID']);
 const redundant=protectionStatus({...base,profile:'redundant'});assert.equal(redundant.findings.length,4);assert.equal(redundant.status,'attention');
 assert.equal(protectionStatus({...base,profile:'redundant',replica:{databaseSynchronous:true,documentsSynchronous:true,fenced:true,restoreRehearsed:true}}).status,'ready');
});
test('AP11/AP28 an unresponsive process is restarted while responding peers remain ready',async t=>{
 const responsive='process.on("message",m=>process.send({pong:m.ping}));process.send({ready:true});setInterval(()=>{},1000)',runner=supervise([{id:'hung',args:['-e','process.send({ready:true});setInterval(()=>{},1000)'],env:{}},{id:'healthy',args:['-e',responsive],env:{}}],{...policy,heartbeatIntervalMs:30,heartbeatTimeoutMs:300});t.after(()=>runner.stop());runner.start();
 await until(()=>runner.snapshot().services[0].status==='failed');assert.equal(runner.snapshot().services[0].attempts,3);assert.equal(runner.snapshot().services[1].ready,true);assert.equal(runner.snapshot().services[1].attempts,1);
});
test('AP11/AP28 the actual heartbeat responder does not prevent a drained worker from exiting',async t=>{
 const entry=new URL('../ops/supervision/heartbeat.ts',import.meta.url).href;
 const code=`import {respondToSupervisor} from ${JSON.stringify(entry)};respondToSupervisor();const timer=setInterval(()=>{},1000);process.on('SIGTERM',()=>clearInterval(timer));process.send({ready:true});`;
 const child=spawn(process.execPath,['--import','tsx','--input-type=module','-e',code],{stdio:['ignore','ignore','pipe','ipc']});t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');});const exited=once(child,'exit');await once(child,'message');child.send({ping:1});assert.deepEqual((await once(child,'message'))[0],{pong:1});child.kill('SIGTERM');const timer=setTimeout(()=>child.kill('SIGKILL'),1500);try{assert.deepEqual(await exited,[0,null]);}finally{clearTimeout(timer);}
});

test('AP11/AP17 the live supervisor exposes a delivery backlog as degraded and notices recovery without restarting a responsive worker',async t=>{
 const code='process.on("message",m=>process.send({pong:m.ping}));process.send({ready:false});setTimeout(()=>process.send({ready:true}),700);setInterval(()=>{},1000)';
 const runner=supervise([{id:'reminders',args:['-e',code],env:{}}],{...policy,heartbeatIntervalMs:30,heartbeatTimeoutMs:300});t.after(()=>runner.stop());runner.start();
 await until(()=>runner.snapshot().services[0].status==='degraded');assert.equal(runner.snapshot().services[0].ready,false);await until(()=>runner.snapshot().services[0].ready);assert.equal(runner.snapshot().services[0].attempts,1);
});
