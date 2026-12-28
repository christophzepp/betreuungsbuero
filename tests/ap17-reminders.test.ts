import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer,type Socket} from 'node:net';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {schedulingReminders} from '@betreuungsbuero/application/scheduling-reminders';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {postgresReminders} from '@betreuungsbuero/persistence/scheduling-reminders';
import {occurrences} from '@betreuungsbuero/domain/scheduling-recurrence';
import type {ScheduleValue} from '@betreuungsbuero/contracts/scheduling';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {installReminders} from '../ops/reminders/install.ts';
import {reminderMail} from '../ops/reminders/mail.ts';
const sourceId='17171717-0000-4000-8000-000000000001',route='f'.repeat(64),subscription={actor:'editor',route,catchupHours:48};
function value():ScheduleValue{const day=new Date().toISOString().slice(0,10);return {kind:'event',title:'SENSITIVE_SYNTHETIC_TITLE',description:'SENSITIVE_SYNTHETIC_DESCRIPTION',location:'SENSITIVE_SYNTHETIC_ADDRESS',url:'',color:'',caseId,visibility:'public',status:'open',priority:'normal',startDate:day,endDate:day,startTime:'',endTime:'',timeZone:'UTC',disambiguation:'reject',allDay:true,recurrence:null,reminderMinutes:0,reminderTime:'00:00',attachments:[]};}
async function setup(t:{after(fn:()=>Promise<void>):void}){const db=await fixture();t.after(()=>db.close());await installReminders(db.pool,'poc_writer');assert.deepEqual(await installReminders(db.pool,'poc_writer'),{installed:false});await db.pool.query("INSERT INTO poc_schedule_grants VALUES('editor',true,true,true),('reader',true,false,false),('other',true,true,false)");
 const repo=()=>postgresScheduling(db.writerPool),queue=()=>postgresReminders(db.writerPool);
 const change=async(action:string,id:string,fields={})=>scheduling(repo()).change('editor',{action,id,mutationId:randomUUID(),expectedRevision:(await db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,...fields});
 const add=async(v=value())=>{const id=randomUUID();await change('save',id,{sourceId,value:v});return id;};
 return {db,repo,queue,change,add};
}

test('AP17 durable reminders survive SMTP uncertainty and database restart without acknowledging work or re-sending accepted occurrences',async t=>{
 const {db,repo,queue,add}=await setup(t),id=await add(),seen:string[]=[];let fail=true;
 const send=async(d:{id:string})=>{seen.push(d.id);if(fail)throw Error('Reply lost');return 'accepted' as const;};
 let service=schedulingReminders(repo(),queue(),send);const first=await service.once(subscription);assert.equal(first.unconfirmed,1);assert.equal(first.backlog,1);assert.equal(first.firstScan,true);
 await db.restart();fail=false;await db.pool.query("UPDATE poc_schedule_deliveries SET next_attempt=clock_timestamp()-interval '1 second'");service=schedulingReminders(repo(),queue(),send);
 const second=await service.once(subscription);assert.equal(second.accepted,1);assert.equal(second.backlog,0);assert.equal(second.firstScan,false);assert.equal(seen[0],seen[1]);assert.equal((await service.once(subscription)).accepted,0);assert.equal(seen.length,2);
 assert.equal((await db.pool.query('SELECT count(*) n FROM poc_schedule_reminders')).rows[0].n,'0');assert.equal((await repo().entry('editor',id)).value.status,'open');
 await assert.rejects(db.writerPool.query("UPDATE poc_schedule_deliveries SET state='accepted'"),(e:any)=>e.code==='42501');
 await db.pool.query("UPDATE poc_schedule_delivery_scans SET at=clock_timestamp()-interval '3 days'");assert.equal((await service.once(subscription)).missedWindow,true);
});

test('AP17 reminders recheck present rights, acknowledgements, enabled sources and exact event content before claiming a durable delivery',async t=>{
 const {db,repo,queue,add,change}=await setup(t),q=queue();
 async function staged(){const id=await add(),entry=await repo().entry('editor',id),o=occurrences(entry,entry.value.startDate,entry.value.endDate)[0];await q.stage('editor',route,entry,o);const row=(await db.pool.query('SELECT id FROM poc_schedule_deliveries WHERE item_id=$1',[id])).rows[0];return {id,delivery:row.id,day:o.day};}
 const edited=await staged();await change('save',edited.id,{sourceId,value:{...value(),title:'Later title'}});assert.equal(await q.claim(edited.delivery,randomUUID()),null);
 const ack=await staged();await change('ack',ack.id,{day:ack.day});assert.equal(await q.claim(ack.delivery,randomUUID()),null);
 const disabled=await staged();await change('preference',sourceId,{enabled:false});assert.equal(await q.claim(disabled.delivery,randomUUID()),null);await change('preference',sourceId,{enabled:true});
 const revoked=await staged();await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);assert.equal(await q.claim(revoked.delivery,randomUUID()),null);
 await db.pool.query("INSERT INTO poc_access(case_id,actor,can_write) VALUES($1,'editor',true)",[caseId]);const inactive=await staged();
 await db.pool.query("INSERT INTO poc_identity_users(id,username,display_name,active,online_allowed,administrator,revision) VALUES('editor','editor','Synthetisch',false,true,true,1)");assert.equal(await q.claim(inactive.delivery,randomUUID()),null);
 assert.equal((await db.pool.query("SELECT count(*) n FROM poc_schedule_deliveries WHERE state<>'cancelled'")).rows[0].n,'0');
 let sends=0;await schedulingReminders(repo(),q,async()=>{sends++;return 'accepted';}).once({actor:'other',route,catchupHours:48});assert.equal(sends,0);
});

test('AP17 two workers cannot claim the same reminder; expired crash leases retain the Message-ID and reject late receipts',async t=>{
 const {db,repo,queue,add}=await setup(t),id=await add(),entry=await repo().entry('editor',id),q=queue();await q.stage('editor',route,entry,occurrences(entry,entry.value.startDate,entry.value.endDate)[0]);const [pending]=await q.pending('editor',route),a=randomUUID(),b=randomUUID();
 const claims=await Promise.all([q.claim(pending,a),q.claim(pending,b)]);assert.equal(claims.filter(Boolean).length,1);const old=claims[0]?a:b;
 await db.pool.query("UPDATE poc_schedule_deliveries SET lease_until=clock_timestamp()-interval '1 second' WHERE id=$1",[pending]);const current=randomUUID(),again=await q.claim(pending,current);assert.equal(again!.id,pending);
 await assert.rejects(q.finish(pending,old,true));await q.finish(pending,current,true);assert.equal(await q.backlog('editor',route),0);assert.equal((await q.pending('editor',route)).length,0);
});

test('AP17 real SMTP reminders contain no case text, keep their Message-ID after a lost response, and reject an unconfigured recipient',async t=>{
 const {db,repo,queue,add}=await setup(t);await add();const sockets=new Set<Socket>(),messages:string[]=[];let lose=true;
 const server=createServer(socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));socket.write('220 synthetic SMTP\r\n');let buffer='',message='',data=false;socket.on('data',chunk=>{buffer+=chunk.toString();for(;;){const n=buffer.indexOf('\r\n');if(n<0)break;const line=buffer.slice(0,n);buffer=buffer.slice(n+2);if(data){if(line==='.') {messages.push(message);message='';data=false;if(lose)socket.destroy();else socket.write('250 queued\r\n');}else message+=line+'\r\n';continue;}if(line.startsWith('EHLO'))socket.write('250-synthetic\r\n250 AUTH PLAIN\r\n');else if(line.startsWith('AUTH'))socket.write('235 accepted\r\n');else if(line==='DATA'){data=true;socket.write('354 data\r\n');}else if(line==='QUIT')socket.end('221 bye\r\n');else socket.write('250 ok\r\n');}});});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));t.after(async()=>{for(const s of sockets)s.destroy();await new Promise<void>(r=>server.close(()=>r()));});
 const config={smtp:{type:'smtp' as const,accountId:randomUUID(),connector:'reminders',host:'127.0.0.1',port:(server.address() as {port:number}).port,secure:false,user:'synthetic',password:'SYNTHETIC_SECRET'},from:'reminders@example.invalid',origin:'https://office.example.invalid',subscriptions:[{actor:'editor',to:'editor@example.invalid',catchupHours:48}]};
 assert.throws(()=>reminderMail(config),/SMTP_CONFIG/);const mail=reminderMail(config,{allowLoopback:true,timeoutMs:1000}),service=schedulingReminders(repo(),queue(),mail.send);
 assert.equal((await service.once(mail.subscriptions[0])).unconfirmed,1);lose=false;await db.pool.query("UPDATE poc_schedule_deliveries SET next_attempt=clock_timestamp()-interval '1 second'");assert.equal((await service.once(mail.subscriptions[0])).accepted,1);
 assert.equal(messages.length,2);assert.equal(messages[0].match(/Message-ID: ([^\r\n]+)/i)![1],messages[1].match(/Message-ID: ([^\r\n]+)/i)![1]);assert.doesNotMatch(messages.join(''),/SENSITIVE_SYNTHETIC|SYNTHETIC_SECRET|Content-Disposition: attachment/);assert.match(messages[1],/To: editor@example.invalid/);
 const d=(await db.pool.query('SELECT * FROM poc_schedule_deliveries')).rows[0];await assert.rejects(mail.send({id:d.id,actor:'other',route:d.route,itemId:d.item_id,day:d.day,remindAt:d.remind_at.toISOString()}),/RECIPIENT_CHANGED/);
 await mail.send({id:randomUUID(),actor:'editor',route:d.route,itemId:d.item_id,day:d.day,remindAt:d.remind_at.toISOString(),critical:true});
 assert.equal(messages.length,3);assert.match(messages[2],/Subject: Kritische Frist/i);
 assert.doesNotMatch(messages[2],/SENSITIVE_SYNTHETIC|SYNTHETIC_SECRET|Content-Disposition: attachment|entry=/);
 assert.ok(!messages[2].includes(d.item_id));
});

test('AP17 reminder scans cross page boundaries and drain a bounded batch without losing or duplicating the remaining occurrence',async t=>{
 const {db,repo,queue}=await setup(t),ids=Array.from({length:101},()=>randomUUID());
 await db.pool.query("INSERT INTO poc_schedule_items(id,source_id,owner,value) SELECT unnest($1::uuid[]),$2,'editor',$3::jsonb",[ids,sourceId,JSON.stringify(value())]);
 const sent=new Set<string>(),service=schedulingReminders(repo(),queue(),async d=>{assert.ok(!sent.has(d.id));sent.add(d.id);return 'accepted';});
 const first=await service.once(subscription);assert.equal(first.staged,101);assert.equal(first.accepted,100);assert.equal(first.backlog,1);
 const second=await service.once(subscription);assert.equal(second.accepted,1);assert.equal(second.backlog,0);assert.equal(sent.size,101);assert.equal((await service.once(subscription)).accepted,0);
});
