import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {cases} from '@betreuungsbuero/application/cases';
import {postgresCases} from '@betreuungsbuero/persistence/postgres-cases';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {startServer} from './harness/server.ts';
test('AP14: native forms and JSON share authorized catalogue commands',{timeout:60000},async t=>{
  const db=await fixture(),service=cases(postgresCases(db.writerPool));
  const app=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,undefined,undefined,undefined,service);
  t.after(async()=>{await app.close();await db.close();});
  const request=(path:string,init:RequestInit={})=>fetch(app.origin+path,{redirect:'manual',...init});
  const login=async(actor:string)=>(await request('/_demo/session',{method:'POST',headers:{origin:app.origin,'content-type':'application/x-www-form-urlencoded'},body:'actor='+actor})).headers.get('set-cookie')!.split(';')[0];
  const cookie=await login('editor'),reader=await login('reader'),csrf=(await(await request('/api/v2/offline-session',{headers:{cookie}})).json()).csrf;
  const headers={cookie,origin:app.origin,'x-csrf-token':csrf,'content-type':'application/json'};
  const cid=randomUUID(),mid=randomUUID(),body={caseId:cid,fields:{title:'HTTP AP14 <script>alert(1)</script>',fileNumber:'SYNTHETIC'}};
  await t.test('list, count, filtered export, direct routes and documentation deny foreign cases',async()=>{
    assert.equal((await request('/api/v2/cases')).status,401);
    for(const path of ['/api/v2/cases','/api/v2/cases/export']){
      const r=await request(path+'?state=all',{headers:{cookie:reader}});assert.equal(r.status,200);assert.match(r.headers.get('cache-control')!,/no-store/);
      const p=await r.json();assert.equal(p.total,1);assert.deepEqual(p.items.map((x:{caseId:string})=>x.caseId),[caseId]);assert.doesNotMatch(JSON.stringify(p),/Beta|healthInfo|medications/);
    }
    for(const path of [`/api/v2/cases/${otherCaseId}`,`/faelle/${otherCaseId}/uebersicht`,`/faelle/${otherCaseId}/dokumentation`])assert.equal((await request(path,{headers:{cookie:reader}})).status,404);
    assert.equal((await request('/fall-anlegen',{headers:{cookie:reader}})).status,403);
    assert.equal((await request('/api/v2/cases?limit=1000',{headers:{cookie}})).status,422);
  });
  await t.test('create JSON, ignored response, replay and receipt resolve to one case',async()=>{
    const send=()=>request('/api/v2/cases',{method:'POST',headers:{...headers,'idempotency-key':mid},body:JSON.stringify(body)});
    const first=await send();assert.equal(first.status,200);await first.body?.cancel();
    const replay=await(await send()).json(),receipt=await(await request(`/api/v2/cases/${cid}/receipts/${mid}`,{headers:{cookie}})).json();assert.deepEqual(replay,receipt);
    const html=await(await request(`/faelle/${cid}/uebersicht?mutation=${mid}`,{headers:{cookie}})).text();assert.match(html,/Auf dem Server bestätigt/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>alert/);
    assert.equal((await request(`/api/v2/cases/${caseId}/receipts/${mid}`,{headers:{cookie}})).status,404);
  });
  await t.test('method, CSRF, strict bodies, duplicate JSON keys and missing OCC revision are rejected',async()=>{
    for(const [status,extra,text] of [[403,{'x-csrf-token':''},JSON.stringify(body)],[422,{},JSON.stringify({...body,canManage:true})],[422,{},'{"caseId":"'+cid+'","caseId":"'+cid+'","fields":{}}']] as const){assert.equal((await request('/api/v2/cases',{method:'POST',headers:{...headers,'idempotency-key':randomUUID(),...extra},body:text})).status,status);}
    assert.equal((await request(`/api/v2/cases/${cid}`,{method:'PATCH',headers,body:JSON.stringify({fields:body.fields,archived:true})})).status,428);
    assert.equal((await request('/api/v2/cases',{method:'DELETE',headers,body:'{}'})).status,405);
  });
  const form=()=>new URLSearchParams({csrf,caseId:cid,mutationId:randomUUID(),revision:'1',title:'Native retained input',fileNumber:'Native AZ',archived:'true'});
  const post=(f:URLSearchParams,extra={})=>request(`/faelle/${cid}/verwalten`,{method:'POST',headers:{cookie,origin:app.origin,'content-type':'application/x-www-form-urlencoded',...extra},body:f});
  await t.test('native archive uses same receipt, stale form retains identity and fields, duplicate fields cannot write',async()=>{
    const f=form(),response=await post(f);assert.equal(response.status,303);assert.match(response.headers.get('location')!,new RegExp(f.get('mutationId')!));
    const stale=form(),failed=await post(stale);assert.equal(failed.status,412);const html=await failed.text();assert.match(html,/Native retained input/);assert.ok(html.includes(stale.get('mutationId')!));assert.match(html,/disabled/);
    const dup=form();dup.append('title','ambiguous');assert.equal((await post(dup)).status,422);
    const current=await service.read('editor',cid);assert.equal(current.revision,2);assert.ok(current.archivedAt);
  });
  await t.test('session loss retains all submitted fields; revoked rights block exports and old receipt',async()=>{
    const expired=await post(form(),{cookie:''});assert.equal(expired.status,401);const html=await expired.text();assert.match(html,/Native retained input/);assert.match(html,/Native AZ/);assert.match(html,/erneut anmelden/);
    await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[cid]);
    assert.equal((await request(`/api/v2/cases/${cid}/receipts/${mid}`,{headers:{cookie}})).status,404);
    assert.equal((await(await request('/api/v2/cases/export?q=Native',{headers:{cookie}})).json()).total,0);
  });
});
