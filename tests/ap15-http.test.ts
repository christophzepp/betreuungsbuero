import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixture,caseId} from '../tools/test-lab/fixture.ts';
import {care} from '@betreuungsbuero/application/care';
import {postgresCare} from '@betreuungsbuero/persistence/postgres-care';
import {healthNotes} from '@betreuungsbuero/application/health-note';
import {postgresNotes} from '@betreuungsbuero/persistence/postgres-note';
import {startServer} from './harness/server.ts';
test('AP15: JSON and native forms retain drafts, enforce strict commands and share receipts',{timeout:60000},async t=>{
  const db=await fixture();const app=await startServer(healthNotes(postgresNotes(db.writerPool)),0,undefined,undefined,undefined,undefined,undefined,undefined,undefined,care(postgresCare(db.writerPool)));
  t.after(async()=>{await app.close();await db.close();});
  const req=(path:string,init:RequestInit={})=>fetch(app.origin+path,{redirect:'manual',...init});
  const cookie=(await req('/_demo/session',{method:'POST',headers:{origin:app.origin,'content-type':'application/x-www-form-urlencoded'},body:'actor=editor'})).headers.get('set-cookie')!.split(';')[0];
  const csrf=(await(await req('/api/v2/offline-session',{headers:{cookie}})).json()).csrf;
  const api=`/api/v2/cases/${caseId}/care/person`,native=`/faelle/${caseId}/betreuung/person`;
  const headers={cookie,origin:app.origin,'x-csrf-token':csrf,'content-type':'application/json','idempotency-key':randomUUID(),'if-match':'"1"'};
  await t.test('duplicate JSON keys, arbitrary fields, wrong method/origin and missing revision cannot write',async()=>{
    for(const [wanted,extra,body] of [[422,{},'{"entry":"","action":"change","changes":{"firstName":"a","firstName":"b"}}'],[422,{},JSON.stringify({entry:'',action:'change',changes:{unknown:'x'}})],[403,{origin:'https://other.invalid'},'{}']] as const){assert.equal((await req(api,{method:'POST',headers:{...headers,...extra},body})).status,wanted);}
    const {['if-match']:ignored,...missing}=headers;assert.equal((await req(api,{method:'POST',headers:missing,body:JSON.stringify({entry:'',action:'change',changes:{}})})).status,428);
    assert.equal((await req(api,{method:'DELETE',headers,body:'{}'})).status,405);
  });
  const form=()=>new URLSearchParams({csrf,mutationId:randomUUID(),revision:'1',entry:'',action:'change','field.firstName':'Eigener Entwurf <b>Test</b>'});
  const post=(f:URLSearchParams,session=cookie)=>req(native,{method:'POST',headers:{cookie:session,origin:app.origin,'content-type':'application/x-www-form-urlencoded'},body:f});
  await t.test('expired session retains all fields, revision and operation without disclosing fresh data',async()=>{
    const f=form(),r=await post(f,'');assert.equal(r.status,401);const html=await r.text();assert.match(html,/Eigener Entwurf &lt;b&gt;Test&lt;\/b&gt;/);assert.ok(html.includes(f.get('mutationId')!));assert.match(html,/erneut anmelden/);
  });
  await t.test('native success has a durable receipt; stale/invalid forms remain visible and cannot overwrite',async()=>{
    const f=form(),r=await post(f);assert.equal(r.status,303);assert.ok(r.headers.get('location')!.includes(f.get('mutationId')!));
    const receipt=await(await req(`/api/v2/cases/${caseId}/care-receipts/${f.get('mutationId')}`,{headers:{cookie}})).json();assert.equal(receipt.status,'committed');
    const conflict=await post(form());assert.equal(conflict.status,412);const html=await conflict.text();assert.match(html,/inzwischen geändert/);assert.match(html,/Eigener Entwurf/);
    const invalid=form();invalid.append('field.firstName','duplicate');assert.equal((await post(invalid)).status,422);
  });
  await t.test('revoked access blocks read/history/receipt but preserves failed submitted form fields',async()=>{
    await db.pool.query("DELETE FROM poc_access WHERE actor='editor' AND case_id=$1",[caseId]);
    assert.equal((await req(api,{headers:{cookie}})).status,404);assert.equal((await req(api+'/history',{headers:{cookie}})).status,404);
    const failed=await post(form());assert.equal(failed.status,404);assert.match(await failed.text(),/Eigener Entwurf/);
  });
});
