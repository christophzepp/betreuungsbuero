import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createAppContext,type AppContext} from '@betreuungsbuero/http-context';
import {officeFixture,officeFixtureValue} from './helpers/office-fixture.ts';
import {loader,action} from '../apps/web/routes/office.ts';
import {loader as jsonRead,action as jsonWrite} from '../apps/web/routes/office-api.ts';
import {identityFixture} from './helpers/identity-fixture.ts';
import {officeRuntime} from '../ops/office-runtime.ts';
import {emptyPermissions} from '@betreuungsbuero/contracts/identity';
import {officeRegisterInstall} from '../ops/office-register-install.ts';

const status=(n:number)=>(e:any)=>e.status===n;
const person={code:'MA 33',account:'driver',active:true};
const command=(revision:number)=>({action:'assignPerson',id:randomUUID(),mutationId:randomUUID(),person,expectedRevision:revision});

test('AP21 assignments participate in the office transaction, protect history and retain inactive codes',async t=>{
 const {db,service,revision,change,save}=await officeFixture(t),c=command(await revision());
 const r=await service.change('editor',c);
 assert.equal(r.revision,c.expectedRevision+1);
 assert.deepEqual(await service.change('editor',c),r);
 assert.deepEqual(await service.receipt('editor',r.mutationId),r);
 await assert.rejects(service.change('editor',{...c,person:{...person,code:'MA 34'}}),status(409));
 await assert.rejects(service.change('editor',command(1)),status(412));
 const dir=await service.assignments('editor',r.id);
 assert.deepEqual(dir.persons,[{...person,id:c.id,name:'Doris Fahrerin'}]);
 assert.equal(dir.history.length,1);assert.equal(dir.history[0].prior,null);
 assert.deepEqual(dir.history[0].current,dir.persons[0]);
 assert.equal(dir.history[0].actor,'editor');
 assert.equal((await db.pool.query("SELECT count(*) n FROM poc_office_outbox WHERE kind='person' AND item_id=$1",[r.id])).rows[0].n,'1');
 for(const duplicate of [{...person,code:'MA 34'},{...person,account:'editor'},{...person,code:'ma 33',account:'editor'}]){
  await assert.rejects(change('assignPerson',randomUUID(),{person:duplicate}),status(409));
  await assert.rejects(change('assignPerson',c.id,{person:duplicate}),status(409));
 }
 for(const invalid of [{...person,code:'MA 35',account:'editor',active:false},{...person,name:'forged'},{...person,code:'=Bad'},{...person,code:'MA 35',account:'unknown'},{...person,code:'  '}])
  await assert.rejects(change('assignPerson',randomUUID(),{person:invalid}),status(422));
 assert.equal(await revision(),r.revision);
 const budget=await save('budget',{personCode:person.code},'editor',c.id);
 assert.equal((await service.detail('editor',budget)).history.length,1);
 await db.pool.query("UPDATE poc_office_grants SET display_name='Neuer Name' WHERE actor='driver'");
 const update=await change('assignPerson',c.id,{person});
 assert.equal((await service.detail('editor',budget)).item.personName,'Neuer Name');
 const renamed=await service.assignments('editor',c.id);
 assert.equal(renamed.history[0].prior?.name,'Doris Fahrerin');
 assert.equal(renamed.history[0].current.name,'Neuer Name');
 assert.deepEqual((await service.assignments('editor',c.id,update.revision)).history,dir.history);
 await change('assignPerson',c.id,{person:{...person,active:false}});
 assert.deepEqual(await service.assignmentChoices('editor'),[]);
 await assert.rejects(save('budget',{personCode:person.code}),status(422));
 await change('save',budget,{owner:'editor',value:officeFixtureValue('budget',{personCode:person.code,amount:'42.00'})});
 assert.equal((await service.detail('editor',budget)).item.personName,'Neuer Name');
 await change('assignPerson',c.id,{person});
 await db.pool.query("UPDATE poc_office_grants SET enabled=false WHERE actor='driver'");
 assert.deepEqual(await service.assignmentChoices('editor'),[]);
 await assert.rejects(save('budget',{personCode:person.code}),status(422));
 await assert.rejects(change('assignPerson',c.id,{person}),status(422));
 await change('assignPerson',c.id,{person:{...person,active:false}});
});

test('AP21 current rights gate management, pseudonym choices, receipt replay and SQL access',async t=>{
 const {db,service,revision,save}=await officeFixture(t),c=command(await revision());
 const receipt=await service.change('editor',c);
 const budget=await save('budget',{personCode:person.code},'editor',c.id);
 for(const right of ['manage','person_names','finance_view','finance_write','enabled']){
  await db.pool.query(`UPDATE poc_office_grants SET ${right}=false WHERE actor='editor'`);
  await assert.rejects(service.assignments('editor',c.id),status(403));
  await assert.rejects(service.change('editor',c),status(403));
  await assert.rejects(service.receipt('editor',receipt.mutationId),status(404));
  if(right==='person_names'){
   assert.deepEqual(await service.assignmentChoices('editor'),[{code:person.code}]);
   assert.equal((await service.detail('editor',budget)).item.personName,undefined);
  }
  await db.pool.query(`UPDATE poc_office_grants SET ${right}=true WHERE actor='editor'`);
 }
 assert.throws(()=>service.assignments(null),status(401));
 await assert.rejects(service.assignmentChoices('reader'),status(403));
 for(const sql of ["UPDATE poc_office_people SET name='forged'","DELETE FROM poc_office_person_history","SELECT poc_office_assign_person('editor','{}',1)"])
  await assert.rejects(db.writerPool.query(sql),{code:'42501'});
 await assert.rejects(db.writerPool.query("SELECT poc_office_change('editor',$1)",[{...command(await revision()),person:{...person,name:'forged'}}]),{code:'P0422'});
 const conn=await db.pool.connect();
 try{
  await conn.query('BEGIN');
  await conn.query("UPDATE poc_office_grants SET person_names=false WHERE actor='editor'");
  const pending=service.change('editor',command(await revision()));
  await conn.query('COMMIT');
  await assert.rejects(pending,status(403));
 }finally{conn.release();}
});

test('AP21 installed AP22 accounts project name, finance and menu rights without leaking account links',async t=>{
 const {db,user}=await identityFixture(t),s=officeRuntime(db.writerPool);
 const permissions={...emptyPermissions(),viewFinance:true,editFinance:true,menuOfficeOrganization:true,menuOfficeFinance:true};
 await user('7',{onlineAllowed:true,permissions});
 const c={...command(1),person:{...person,account:'7'}};
 await s.change('100',c);
 const budget={id:randomUUID(),action:'save',owner:'7',value:officeFixtureValue('budget',{personCode:person.code}),mutationId:randomUUID(),expectedRevision:2};
 await s.change('7',budget);
 assert.deepEqual(await s.assignmentChoices('7'),[{code:person.code}]);
 assert.equal((await s.detail('7',budget.id)).item.personName,undefined);
 await user('7',{onlineAllowed:true,permissions:{...permissions,financePersonNames:true}});
 assert.deepEqual(await s.assignmentChoices('7'),[{code:person.code,name:'Person 7'}]);
 assert.equal((await s.detail('7',budget.id)).item.personName,'Person 7');
 await assert.rejects(s.assignments('7'),status(403));
 await assert.rejects(s.change('7',c),status(403));
 for(const key of ['menuOfficeOrganization','menuOfficeFinance','viewFinance']){
  await user('7',{onlineAllowed:true,permissions:{...permissions,financePersonNames:true,[key]:false}});
  await assert.rejects(s.assignmentChoices('7'),status(403));
  await assert.rejects(s.detail('7',budget.id),status(404));
  await assert.rejects(s.receipt('7',budget.mutationId),status(404));
  await assert.rejects(s.originalWorkbook('7',['budget']),status(403));
  await assert.rejects(s.change('7',budget),status(403));
 }
 await user('7',{onlineAllowed:false,permissions});
 assert.deepEqual(await s.assignmentChoices('100'),[]);
});

test('AP21 additive upgrade preserves the previous office directory and is repeatable',async t=>{
 const {db,service,revision}=await officeFixture(t);
 const c=command(await revision());await service.change('editor',c);
 const conn=await db.pool.connect();
 try{
  await conn.query('BEGIN');
  await conn.query(`DROP FUNCTION poc_office_assign_person(text,jsonb,integer);
    DROP TABLE poc_office_person_history;
    ALTER TABLE poc_office_people DROP COLUMN id,DROP COLUMN active`);
  assert.equal(await officeRegisterInstall(conn),true);
  assert.equal(await officeRegisterInstall(conn),false);
  const old=(await conn.query('SELECT * FROM poc_office_people')).rows[0];
  assert.equal(old.active,true);assert.equal(old.name,'Doris Fahrerin');assert.equal(old.code,person.code);
  await conn.query("SELECT poc_office_change('editor',$1)",[{...command(2),id:old.id,person:{...person,active:false}}]);
  assert.equal((await conn.query('SELECT prior FROM poc_office_person_history')).rows[0].prior.name,old.name);
 }finally{await conn.query('ROLLBACK');conn.release();}
});

test('AP21 native forms and JSON bind identity, revision and protected assignment selection',async t=>{
 const {service,db}=await officeFixture(t);
 const origin='https://office.invalid',csrf=randomUUID();
 const args=(url:string,init?:RequestInit,actor='editor')=>({
  context:createAppContext({actor,office:service,csrf,origin,traceId:'synthetic',closeUnreadBody:()=>{}} as AppContext),
  request:new Request(origin+url,init),params:{kind:'budget'},unstable_pattern:'/buero/:kind',url:new URL(origin+url),pattern:'/buero/:kind'
 });
 const read=(query:string,actor='editor')=>loader(args('/buero/budget'+query,undefined,actor));
 const post=(body:URLSearchParams,actor='editor')=>action(args('/buero/budget',{body,method:'POST',headers:{origin}},actor));
 assert.match(await(await read('')).text(),/Mitarbeiterkennungen verwalten/);
 const blank=await(await read('?person=new')).text();
 const hidden=(key:string)=>blank.match(new RegExp(`name="${key}" value="([^"]*)"`))![1];
 const form=new URLSearchParams({csrf,action:'assignPerson',id:hidden('id'),mutationId:hidden('mutationId'),revision:hidden('revision'),code:person.code,account:person.account,active:'true'});
 const bad=new URLSearchParams(form);bad.set('csrf','invalid');assert.equal((await post(bad)).status,403);
 assert.equal((await post(form,'reader')).status,403);
 const result=await post(form);assert.equal(result.status,302);
 const href=result.headers.get('location')!;
 assert.match(await(await loader(args(href))).text(),/Zuordnung bestätigt/);
 assert.match(await(await read('?entry=new')).text(),/MA 33 · Doris Fahrerin/);
 const api='/api/v2/office/budget';
 const active=await jsonRead(args(api+'?directory=assignments&person='+hidden('id')));
 assert.ok('data' in active);assert.match(JSON.stringify(active.data),/Doris Fahrerin/);
 const headers={origin,'content-type':'application/json','x-csrf-token':csrf,'idempotency-key':randomUUID(),'if-match':'"2"'};
 const res=await jsonWrite(args(api,{method:'POST',headers,body:JSON.stringify({id:hidden('id'),action:'assignPerson',person:{...person,active:false}})}));
 assert.equal((res.data as {revision:number}).revision,3);
 const choices=await jsonRead(args(api+'?directory=codes'));assert.ok('data' in choices);assert.deepEqual(choices.data,[]);
 await db.pool.query("UPDATE poc_office_grants SET person_names=false WHERE actor='editor'");
 const denied=await read('?person=list');assert.equal(denied.status,403);
 assert.doesNotMatch(await denied.text(),/Doris Fahrerin/);
 assert.doesNotMatch(await(await read('')).text(),/Mitarbeiterkennungen verwalten/);
 assert.equal((await post(form)).status,403);
});
