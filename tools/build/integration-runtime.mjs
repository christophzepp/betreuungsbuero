import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {installIntegrations} from './ops/integration-install.js';
export async function integrationRuntimeProof({app,owner,fetch,headers,cookie,csrf,role}){
 assert.deepEqual(await installIntegrations(owner,role),{installed:false,version:1});const id=randomUUID(),rev=(await owner.query('SELECT revision FROM poc_identity_state')).rows[0].revision;
 const result=await fetch(app.listenOrigin+'/integrationen',{method:'POST',headers:{...headers,cookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,id,mutationId:randomUUID(),expectedRevision:String(rev),action:'issue',label:'Compiled synthetic AP23',channel:'api',days:'1',scopes:'cases:read',allCases:'on',caseIds:'',origins:''})});const html=await result.text();assert.equal(result.status,200,html.slice(0,500));const token=/<textarea id="integration-token"[^>]*>([^<]+)<\/textarea>/.exec(html)?.[1];assert.match(token??'',/^bb23\./);const auth={host:headers.host,authorization:'Bearer '+token,'x-bb-integration-version':'1'};
 const capabilities=await fetch(app.listenOrigin+'/api/v2/integrations/capabilities',{headers:auth});assert.equal(capabilities.status,200);assert.equal((await capabilities.json()).apiVersion,2);
 const read=await fetch(app.listenOrigin+'/api/v2/integrations/execute',{method:'POST',headers:{...auth,'content-type':'application/json'},body:JSON.stringify({operation:'cases.list',input:{}})});assert.equal(read.status,200,await read.clone().text());assert.ok(Array.isArray((await read.json()).items));const legacy=await fetch(app.listenOrigin+'/api/ext/todos',{method:'POST',headers:{host:headers.host}});assert.equal(legacy.status,426);
 const metadata=await(await fetch(app.listenOrigin+'/integrationen',{headers:{...headers,cookie}})).text();assert.ok(!metadata.includes(token));assert.ok(!JSON.stringify((await owner.query('SELECT * FROM poc_integration_tokens')).rows).includes(token));
 return {compiledOnly:true,additiveUpgrade:true,nativeTokenIssue:true,scopedVersionedRead:true,legacyClientBlocked:true,tokenHashOnly:true};
}
