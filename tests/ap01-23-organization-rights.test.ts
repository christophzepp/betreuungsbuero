import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {identityFixture} from './helpers/identity-fixture.ts';
import {scheduling} from '@betreuungsbuero/application/scheduling';
import {postgresScheduling} from '@betreuungsbuero/persistence/scheduling';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import {blankSchedule} from '../apps/web/scheduling-html.ts';
import {identityAuthorize} from '../apps/server/identity-policy.ts';
import {installCarePermissions} from '../ops/care-permissions-install.ts';
const source='17171717-0000-4000-8000-000000000002',calendar='17171717-0000-4000-8000-000000000001';
const query={caseId:'',from:'2026-10-01',through:'2026-10-31',kind:'',after:''};
test('AP01–23 organization permissions distinguish calendar, tasks and deadlines in queries, writes and replay',async t=>{
 const f=await identityFixture(t),s=scheduling(postgresScheduling(f.db.writerPool)),permissions={...emptyPermissions(),editCases:true,menuTasks:true};await f.user('7',{onlineAllowed:true,permissions});
 const user=await f.services.identity.user('7');assert.doesNotThrow(()=>identityAuthorize(user,'/organisation','GET',new URLSearchParams({kind:'task'})));assert.throws(()=>identityAuthorize(user,'/organisation','GET',new URLSearchParams({kind:'event'})));
 const revision=async()=>(await s.read('100',query)).revision;
 for(const kind of ['event','deadline'] as const)await s.change('100',{id:randomUUID(),mutationId:randomUUID(),expectedRevision:await revision(),action:'save',sourceId:kind==='event'?calendar:source,value:{...blankSchedule('','2026-10-04'),kind,title:'PRIVATE-KIND-'+kind}});
 const c={id:randomUUID(),mutationId:randomUUID(),expectedRevision:await revision(),action:'save',sourceId:source,value:{...blankSchedule('','2026-10-04'),kind:'task',title:'Allowed task'}};
 const receipt=await s.change('7',c);assert.deepEqual(await s.change('7',c),receipt);const visible=await s.read('7',query);assert.equal(visible.entries.length,1);assert.equal(visible.sources.length,1);assert.doesNotMatch(JSON.stringify(visible),/PRIVATE-KIND/);
 await assert.rejects(s.change('7',{...c,id:randomUUID(),mutationId:randomUUID(),expectedRevision:await revision(),value:{...c.value,kind:'deadline'}}),(e:any)=>e.status===403);
 await f.user('7',{onlineAllowed:true,permissions:{...permissions,menuTasks:false,menuDeadlines:true}});
 assert.equal((await s.read('7',query)).entries[0].value.kind,'deadline');await assert.rejects(s.entry('7',c.id),(e:any)=>e.status===404);await assert.rejects(s.receipt('7',c.mutationId),(e:any)=>e.status===404);await assert.rejects(s.change('7',c),(e:any)=>[403,404].includes(e.status));
 await assert.rejects(f.db.writerPool.query('SELECT poc_schedule_change_before_organization($1,$2,NULL)',['7',c]),(e:any)=>e.code==='42501');
});

test('AP01–23 organization guard upgrade preserves existing entries and receipts and is repeatable',async t=>{
 const f=await identityFixture(t),db=f.db.pool,role=(await f.db.writerPool.query('SELECT current_user name')).rows[0].name,s=scheduling(postgresScheduling(f.db.writerPool));
 const c={id:randomUUID(),mutationId:randomUUID(),expectedRevision:1,action:'save',sourceId:source,value:{...blankSchedule('','2026-10-04'),kind:'task',title:'Before additive upgrade'}};
 const receipt=await s.change('100',c),before=(await db.query('SELECT * FROM poc_schedule_items')).rows;
 for(const name of ['poc_schedule_allowed','poc_schedule_change']){const p=(await db.query("SELECT pg_get_function_identity_arguments(oid) args FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=$1",[name+'_before_organization'])).rows[0];await db.query(`DROP FUNCTION public.${name}(${p.args})`);await db.query(`ALTER FUNCTION public.${name}_before_organization(${p.args}) RENAME TO ${name}`);await db.query(`GRANT EXECUTE ON FUNCTION public.${name}(${p.args}) TO "${role}"`);}
 await db.query('DROP FUNCTION public.poc_identity_schedule_can(text,text,boolean),public.poc_identity_care_allowed(text,text,boolean)');
 assert.deepEqual(await installCarePermissions(db,role),{installed:true});assert.deepEqual(await installCarePermissions(db,role),{installed:false});assert.deepEqual((await db.query('SELECT * FROM poc_schedule_items')).rows,before);assert.deepEqual(await s.change('100',c),receipt);
});
test('AP01–23 organization write waits for a concurrent identity revocation and cannot commit afterwards',async t=>{
 const f=await identityFixture(t),s=scheduling(postgresScheduling(f.db.writerPool));await f.user('7',{onlineAllowed:true,permissions:{...emptyPermissions(),editCases:true,menuTasks:true}});
 const revision=(await s.read('7',query)).revision,lock=await f.db.pool.connect();try{await lock.query('BEGIN');await lock.query("UPDATE poc_identity_users SET permissions=jsonb_set(permissions,'{menuTasks}','false') WHERE id='7'");
  const rejected=assert.rejects(s.change('7',{id:randomUUID(),mutationId:randomUUID(),expectedRevision:revision,action:'save',sourceId:source,value:{...blankSchedule('','2026-10-04'),kind:'task',title:'Must not write'}}),(e:any)=>e.status===403);
  await new Promise(r=>setTimeout(r,80));await lock.query('COMMIT');await rejected;
 }finally{await lock.query('ROLLBACK');lock.release();}
 assert.equal((await f.db.pool.query('SELECT revision FROM poc_schedule_state')).rows[0].revision,revision);
});
