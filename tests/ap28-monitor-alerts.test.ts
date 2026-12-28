import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer,type Socket} from 'node:net';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {protectionStatus} from '../ops/monitoring/protection.ts';
import {deliverProtectionAlerts} from '../ops/monitoring/outbox.ts';
import {alarmMail} from '../ops/monitoring/mail.ts';
const status=(healthy:boolean)=>protectionStatus({now:Date.now(),profile:'single-server',backupCreatedAt:healthy?Date.now()-100:null,backupVerifiedAt:healthy?Date.now():null,backupMaximumAgeMs:5000,services:[{name:'server',ready:healthy}]});
test('AP28 monitoring outbox persists before delivery, preserves identity after lost response and does not suppress recovery',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'monitor-')),path=join(dir,'state.json');t.after(()=>rm(dir,{recursive:true,force:true}));const sent:string[]=[],bad=status(false),good=status(true);
 assert.deepEqual(await deliverProtectionAlerts(path,bad,async a=>{sent.push(a.id);const disk=JSON.parse(await readFile(path,'utf8'));assert.equal(disk.pending[0].id,a.id);throw Error('response lost');}),{accepted:0,pending:1,unconfirmed:true});
 assert.deepEqual(await deliverProtectionAlerts(path,bad,async a=>{sent.push(a.id);return 'accepted';}),{accepted:1,pending:0,unconfirmed:false});assert.equal(sent[0],sent[1]);
 await deliverProtectionAlerts(path,{...bad,checkedAt:new Date().toISOString()},async()=>{assert.fail('unchanged state must not notify');});
 let waiting!:()=>void;const gate=new Promise<void>(r=>waiting=r),pending=deliverProtectionAlerts(path,good,async()=>{await gate;return 'accepted';});
 for(let i=0;i<100;i++){const disk=JSON.parse(await readFile(path,'utf8'));if(disk.pending.length)break;await new Promise(r=>setTimeout(r,5));}
 await assert.rejects(deliverProtectionAlerts(path,bad,async()=>{assert.fail('concurrent delivery');}),(e:any)=>e.code==='EEXIST');waiting();assert.equal((await pending).accepted,1);
 const original=await readFile(path,'utf8');await writeFile(path,'{"version":999}',{mode:0o600});await assert.rejects(deliverProtectionAlerts(path,bad,async()=>{assert.fail('corrupt queue');}),/INVALID/);assert.equal(await readFile(path,'utf8'),'{"version":999}');await writeFile(path,original,{mode:0o600});
 const r=await deliverProtectionAlerts(path,bad,async()=>{throw Error('offline');});assert.equal(r.pending,1);const kinds:string[]=[];await deliverProtectionAlerts(path,good,async a=>{kinds.push(a.kind);return 'accepted';});assert.deepEqual(kinds,['protection-attention','protection-recovered']);
});
test('AP28 actual SMTP alarm transport retains one Message-ID across an unknown response and reports acceptance rather than delivery',async t=>{
 const sockets=new Set<Socket>(),messages:string[]=[];let lose=true;
 const server=createServer(socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));socket.write('220 synthetic SMTP\r\n');let buffer='',message='',data=false;socket.on('data',chunk=>{buffer+=chunk.toString();for(;;){const n=buffer.indexOf('\r\n');if(n<0)break;const line=buffer.slice(0,n);buffer=buffer.slice(n+2);if(data){if(line==='.') {messages.push(message);message='';data=false;if(lose)socket.destroy();else socket.write('250 queued\r\n');}else message+=line+'\r\n';continue;}if(line.startsWith('EHLO'))socket.write('250-synthetic\r\n250 AUTH PLAIN\r\n');else if(line.startsWith('AUTH'))socket.write('235 accepted\r\n');else if(line==='DATA'){data=true;socket.write('354 data\r\n');}else if(line==='QUIT')socket.end('221 bye\r\n');else socket.write('250 ok\r\n');}});});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{for(const s of sockets)s.destroy();await new Promise<void>(r=>server.close(()=>r()));});
 const dir=await mkdtemp(join(tmpdir(),'monitor-mail-'));t.after(()=>rm(dir,{recursive:true,force:true}));const config={smtp:{type:'smtp' as const,accountId:randomUUID(),connector:'monitor',host:'127.0.0.1',port:(server.address() as {port:number}).port,secure:false,user:'synthetic',password:'SYNTHETIC_SECRET_NEVER_IN_MAIL'},from:'monitor@example.invalid',to:'operator@example.invalid'};
 assert.throws(()=>alarmMail(config),/SMTP_CONFIG/);const send=alarmMail(config,{allowLoopback:true,timeoutMs:1000}),path=join(dir,'outbox.json'),bad=status(false);
 assert.equal((await deliverProtectionAlerts(path,bad,send)).unconfirmed,true);lose=false;assert.deepEqual(await deliverProtectionAlerts(path,bad,send),{accepted:1,pending:0,unconfirmed:false});assert.equal(messages.length,2);assert.equal(messages[0].match(/Message-ID: ([^\r\n]+)/i)![1],messages[1].match(/Message-ID: ([^\r\n]+)/i)![1]);
 assert.match(messages[1],/To: operator@example.invalid/);assert.doesNotMatch(messages.join(''),/SYNTHETIC_SECRET|Content-Disposition: attachment/);assert.doesNotMatch(await readFile(path,'utf8'),/SYNTHETIC_SECRET|operator@example/);
});
test('AP28 missing backup key remains an observable unhealthy state rather than stopping before protection evaluation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'monitor-cli-'));t.after(()=>rm(dir,{recursive:true,force:true}));const file=join(dir,'config.json'),heartbeat=join(dir,'heartbeat.json');await writeFile(heartbeat,JSON.stringify({checkedAt:new Date().toISOString(),services:[{name:'server',ready:true}]}),{mode:0o600});
 await writeFile(file,JSON.stringify({masterKeyFile:join(dir,'missing-key'),archive:join(dir,'missing-archive'),profile:'single-server',backupMaximumAgeMs:60000,heartbeatFile:heartbeat,heartbeatMaximumAgeMs:300000,expectedServices:['server'],stateFile:join(dir,'state.json')}),{mode:0o600});
 try{await promisify(execFile)(process.execPath,['--import','tsx','ops/monitoring-main.ts',file]);assert.fail('unhealthy monitor must return attention');}catch(e:any){assert.equal(e.code,2);const report=JSON.parse(e.stdout);assert.deepEqual(report.protection.findings,['BACKUP_UNVERIFIED']);assert.equal(report.notification.configured,false);assert.doesNotMatch(e.stdout,/missing-key|missing-archive/);}
});
