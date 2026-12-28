import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {integrationFixture} from './helpers/integration-fixture.ts';
import {identityPassword} from './helpers/identity-fixture.ts';
import {caseId,otherCaseId} from '../tools/test-lab/fixture.ts';
import {blankFile} from '@betreuungsbuero/contracts/files';
const rpc=(origin:string,token:string,method:string,params:unknown={},id:string|false='1',extra={})=>fetch(origin+'/mcp',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18',...extra},body:JSON.stringify({jsonrpc:'2.0',...(id===false?{}:{id}),method,params})});
test('AP23 MCP only proposes writes; review requires the same user and CSRF; duplicate approval commits once',async t=>{const f=await integrationFixture(t),{token}=await f.issue('mcp'),params={protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'synthetic',version:'1'}};assert.equal((await rpc(f.server.origin,token,'initialize',params)).status,200);const negotiated=await(await rpc(f.server.origin,token,'initialize',{...params,protocolVersion:'2025-11-25'})).json();assert.equal(negotiated.result.protocolVersion,'2025-06-18');assert.equal((await rpc(f.server.origin,token,'tools/list',{},'1',{'mcp-protocol-version':'2025-11-25'})).status,400);const tools=await(await rpc(f.server.origin,token,'tools/list')).json();assert.deepEqual(tools.result.tools.map((x:any)=>x.name),['bb_read','bb_propose']);for(const tool of tools.result.tools){const schema=tool.inputSchema;assert.equal(schema.type,'object');assert.ok(schema.oneOf.length);const refs=JSON.stringify(schema).matchAll(/\"\$ref\":\"#\/\$defs\/([^\"]+)\"/g);for(const ref of refs)assert.ok(schema.$defs[ref[1]]);assert.ok(!JSON.stringify(schema).includes('#/components/'));}assert.ok(tools.result.tools[1].inputSchema.oneOf.some((b:any)=>b.properties.operation.const==='health.change'));assert.equal((await rpc(f.server.origin,token,'notifications/initialized',{},false)).status,202);assert.equal((await rpc(f.server.origin,token,'tools/list',{},'1',{origin:'https://evil.invalid'})).status,403);
 const command={operation:'health.change',input:{schemaVersion:1,caseId,expectedRevision:1,mutationId:randomUUID(),note:'MCP: <script>synthetischer Vorschlag</script>'}},args={name:'bb_propose',arguments:command};const answer=await(await rpc(f.server.origin,token,'tools/call',args)).json();assert.equal(answer.result.isError,false,JSON.stringify(answer));const proposal=JSON.parse(answer.result.content[0].text);assert.equal(proposal.status,'approval_required');assert.equal((await f.db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision,1);assert.deepEqual(JSON.parse((await(await rpc(f.server.origin,token,'tools/call',args)).json()).result.content[0].text),proposal);const cannotWrite=await(await rpc(f.server.origin,token,'tools/call',{name:'bb_read',arguments:command})).json();assert.equal(cannotWrite.result.isError,true);
 const login=await f.services.identity.login({username:'admin22',password:identityPassword},'mcp-test'),s=await f.services.identity.session(login.token),cookie='bb_session='+login.token,url=f.server.origin+'/integrationen/vorschlaege/'+proposal.proposalId;
 assert.equal((await fetch(url)).status,401);const page=await(await fetch(url,{headers:{cookie}})).text();assert.match(page,/&lt;script&gt;/);assert.doesNotMatch(page,/<script>/);const approve=(csrf:string)=>fetch(url,{method:'POST',headers:{cookie,origin:f.server.origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf})});assert.equal((await approve('bad')).status,403);assert.equal((await approve(s!.csrf)).status,200);assert.equal((await approve(s!.csrf)).status,200);assert.equal((await f.db.pool.query('SELECT revision FROM poc_cases WHERE id=$1',[caseId])).rows[0].revision,2);assert.equal(JSON.parse((await(await rpc(f.server.origin,token,'tools/call',args)).json()).result.content[0].text).status,'committed');assert.equal((await f.call(token,{operation:'health.read',input:{caseId}})).status,403);await f.services.identity.change('100',{id:'100',action:'caseGrant',value:{caseId,access:'none'},mutationId:randomUUID(),expectedRevision:await f.revision()});assert.equal((await fetch(url,{headers:{cookie}})).status,404);assert.equal((await approve(s!.csrf)).status,404);assert.equal((await(await rpc(f.server.origin,token,'tools/call',args)).json()).result.isError,true);
});
test('AP23 MCP stale or revoked proposals cannot silently rebase or outlive their token',async t=>{const f=await integrationFixture(t),grant=await f.issue('mcp'),c={operation:'health.change',input:{schemaVersion:1,caseId,expectedRevision:1,mutationId:randomUUID(),note:'alt'}};await f.services.integrations.propose(grant.token,c.input.mutationId,c);await f.db.pool.query("UPDATE poc_integration_proposals SET expires_at=clock_timestamp()-interval '1 second'");await assert.rejects(f.services.integrations.approve('100',c.input.mutationId,async()=>({status:'bad'})),(e:any)=>e.status===412);await f.db.pool.query("UPDATE poc_integration_proposals SET expires_at=clock_timestamp()+interval '1 hour'");await f.services.integrations.change('100',{action:'revoke',id:grant.id,expectedRevision:await f.revision(),mutationId:randomUUID()});await assert.rejects(f.services.integrations.proposal('100',c.input.mutationId),(e:any)=>e.status===401);await assert.rejects(f.services.integrations.proposal('someone-else',c.input.mutationId),(e:any)=>e.status===404);});
test('AP23 WebDAV immutable version upload retries are safe, unconditional overwrites and stale ETags are rejected',async t=>{const f=await integrationFixture(t),{token}=await f.issue('webdav',{scopes:['documents:read','documents:write']}),id=randomUUID(),version=randomUUID();await f.files.change('100',{scope:caseId,id,action:'save',expectedRevision:(await f.files.read('100',caseId)).revision,mutationId:randomUUID(),value:{...blankFile(),name:'AP23 Datei.txt'}});const url=f.server.origin+'/dav/v2/'+caseId+'/'+id,auth={authorization:'Bearer '+token};assert.equal((await fetch(url,{method:'PUT',headers:auth,body:'test'})).status,428);
 const put=()=>fetch(url,{method:'PUT',headers:{...auth,'if-none-match':'*','idempotency-key':version},body:'test'});assert.equal((await put()).status,204);assert.equal((await put()).status,204);const downloaded=await fetch(url,{headers:auth});assert.equal(await downloaded.text(),'test');assert.equal(downloaded.headers.get('etag'),'"'+version+'"');const prop=await fetch(url,{method:'PROPFIND',headers:{...auth,depth:'0'}});assert.equal(prop.status,207);assert.match(await prop.text(),/AP23 Datei.txt/);assert.equal((await fetch(url,{method:'PROPFIND',headers:{...auth,depth:'infinity'}})).status,422);const newer=randomUUID();assert.equal((await fetch(url,{method:'PUT',headers:{...auth,'if-match':'"'+version+'"','idempotency-key':newer},body:'neu'})).status,204);assert.equal((await fetch(url,{method:'PUT',headers:{...auth,'if-match':'"'+version+'"','idempotency-key':randomUUID()},body:'fremd'})).status,412);assert.equal((await fetch(url.replace(caseId,otherCaseId),{headers:auth})).status,403);assert.equal((await fetch(url,{method:'DELETE',headers:auth})).status,405);assert.equal((await f.files.details('100',caseId,id)).versions.length,2);const old=await f.files.download('100',caseId,id,version);let text='';for await(const b of old.stream)text+=b;assert.equal(text,'test');});
test('AP23 lost proposal confirmation after domain commit recovers the original receipt without a second effect',async t=>{const f=await integrationFixture(t),g=await f.issue('mcp'),id=randomUUID(),c={operation:'health.change',input:{schemaVersion:1,caseId,expectedRevision:1,mutationId:id,note:'Einmal übernommen'}};await f.services.integrations.propose(g.token,id,c);await f.db.pool.query("CREATE FUNCTION public.ap23_confirmation_failure() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic acknowledgement loss';END$$; CREATE TRIGGER ap23_confirmation_failure BEFORE UPDATE ON poc_integration_proposals FOR EACH ROW EXECUTE FUNCTION public.ap23_confirmation_failure()");await assert.rejects(f.services.integrations.approve('100',id,(g,c)=>f.notes.change(g.actor,c.input)),/acknowledgement loss/);assert.equal((await f.notes.read('100',caseId)).revision,2);await f.db.pool.query('DROP TRIGGER ap23_confirmation_failure ON poc_integration_proposals; DROP FUNCTION public.ap23_confirmation_failure()');const receipts=await Promise.all(Array.from({length:8},()=>f.services.integrations.approve('100',id,(g,c)=>f.notes.change(g.actor,c.input))));assert.ok(receipts.every(r=>r.revision===2&&r.mutationId===id));assert.equal((await f.notes.read('100',caseId)).revision,2);});

test('AP23 DAV collection traversal validates each parent, live scope, channel, bounded depth and release state',async t=>{
 const f=await integrationFixture(t),g=await f.issue('webdav',{scopes:['documents:read','documents:write']});
 const root=f.server.origin+'/dav/v2/'+caseId+'/',auth={authorization:'Bearer '+g.token};
 async function save(name:string,parentId='',kind:'folder'|'file'='file'){
  const id=randomUUID();
  await f.files.change('100',{scope:caseId,id,action:'save',expectedRevision:(await f.files.read('100',caseId)).revision,
   mutationId:randomUUID(),value:{...blankFile(kind),name,parentId}});
  return id;
 }
 const folder=await save('Dokumente & Briefe','','folder'),other=await save('Sonstiges','','folder');
 const item=await save('Beleg <A>.txt',folder);
 await save('Entwurf',folder);
 const file=root+folder+'/'+item;
 const prop=(url:string,depth='1',token=g.token,body='')=>fetch(url,{method:'PROPFIND',headers:{authorization:'Bearer '+token,depth},body});
 assert.equal((await fetch(root,{method:'OPTIONS'})).status,204);
 const version=randomUUID();
 assert.equal((await fetch(file,{method:'PUT',headers:{...auth,'if-none-match':'*','idempotency-key':version},body:'Beleg'})).status,204);
 const top=await prop(root);
 assert.equal(top.status,207);
 assert.match(top.headers.get('cache-control')||'',/no-store/);
 const list=await top.text();
 assert.match(list,/Dokumente &amp; Briefe/);
 assert.ok(list.includes(folder+'/')&&!list.includes(item));
 assert.doesNotMatch(await (await prop(root,'0')).text(),/Briefe/);
 const nested=await (await prop(root+folder+'/')).text();
 assert.match(nested,/Beleg &lt;A&gt;.txt/);
 assert.doesNotMatch(nested,/Entwurf/);
 assert.ok(nested.includes(folder+'/'+item)&&nested.includes(version));
 assert.equal(await (await fetch(file,{headers:auth})).text(),'Beleg');
 assert.equal((await fetch(root+other+'/'+item,{headers:auth})).status,404);
 assert.equal((await prop(root,'infinity')).status,422);
 assert.equal((await prop(root,'0',g.token,'x'.repeat(4097))).status,413);
 assert.equal((await prop(root.replace(caseId,otherCaseId))).status,403);
 assert.equal((await prop(root,'1',(await f.issue('api',{scopes:['documents:read']})).token)).status,403);
 assert.equal((await prop(root,'1',(await f.issue('webdav',{scopes:['cases:read']})).token)).status,403);
 assert.equal((await fetch(root+folder,{method:'DELETE',headers:auth})).status,405);
 await f.services.integrations.change('100',{id:g.id,action:'revoke',mutationId:randomUUID(),expectedRevision:await f.revision()});
 assert.ok([401,403].includes((await prop(root)).status));
});

test('AP23 DAV resumes only matching file versions and serves exact byte boundaries after scope checks',async t=>{
 const origin='https://dav.example.org';
 const f=await integrationFixture(t),g=await f.issue('webdav',{origins:[origin],scopes:['documents:read','documents:write']});
 const id=randomUUID(),version=randomUUID(),etag='"'+version+'"';
 await f.files.change('100',{scope:caseId,id,action:'save',expectedRevision:(await f.files.read('100',caseId)).revision,
  mutationId:randomUUID(),value:{...blankFile(),name:'Teilabruf.txt'}});
 const url=f.server.origin+'/dav/v2/'+caseId+'/'+id;
 const auth={authorization:'Bearer '+g.token};
 const read=(headers:Record<string,string>,method='GET')=>fetch(url,{method,headers:{...auth,...headers}});
 const data=Buffer.from('Prüfdaten'.repeat(24000));
 assert.equal((await fetch(url,{method:'PUT',headers:{...auth,'if-none-match':'*','idempotency-key':version},body:data})).status,204);
 const options=await read({origin,'access-control-request-method':'GET','access-control-request-headers':'Range,If-Range'},'OPTIONS');
 assert.equal(options.status,204);assert.match(options.headers.get('access-control-allow-headers')||'',/\bRange,If-Range\b/);
 const cross=await read({origin,range:'bytes=0-5','if-range':etag});
 assert.equal(cross.status,206);assert.match(cross.headers.get('access-control-expose-headers')||'',/Content-Range/);
 assert.equal((await cross.arrayBuffer()).byteLength,6);
 assert.equal((await read({origin:'https://other.example.org',range:'bytes=1-'})).status,403);
 const head=await read({range:'bytes=5-6'},'HEAD');
 assert.equal(head.status,200);assert.equal(head.headers.get('accept-ranges'),'bytes');
 assert.equal(head.headers.get('content-length'),String(data.length));assert.equal(await head.text(),'');
 for(const [range,start,end] of [['0-0',0,0],['65533-65539',65533,65539],['-10',data.length-10,data.length-1],
  ['177777-',177777,data.length-1],['239990-999999',239990,data.length-1]] as const){
  const res=await read({range:'bytes='+range,'if-range':etag});
  assert.equal(res.status,206);
  assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+end+'/'+data.length);
  assert.equal(res.headers.get('content-length'),String(end-start+1));
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),data.subarray(start,end+1));
 }
 for(const range of ['bytes=-0','bytes='+data.length+'-']){
  const res=await read({range});
  assert.equal(res.status,416);assert.equal(res.headers.get('content-range'),'bytes */'+data.length);
  assert.equal(await res.text(),'');
 }
 assert.equal((await read({'if-none-match':'W/'+etag})).status,304);
 assert.equal((await read({'if-match':'W/'+etag})).status,412);
 const complete=await read({range:'bytes=1-3,6-7'});
 assert.equal(complete.status,200);assert.deepEqual(Buffer.from(await complete.arrayBuffer()),data);
 const next=randomUUID();
 assert.equal((await fetch(url,{method:'PUT',headers:{...auth,'if-match':etag,'idempotency-key':next},body:'Neue Fassung'})).status,204);
 const changed=await read({range:'bytes=2-','if-range':etag});
 assert.equal(changed.status,200);assert.equal(changed.headers.get('etag'),'"'+next+'"');assert.equal(await changed.text(),'Neue Fassung');
 assert.equal((await read({'if-match':etag,range:'bytes=2-'})).status,412);
 await f.services.integrations.change('100',{id:g.id,action:'revoke',mutationId:randomUUID(),expectedRevision:await f.revision()});
 const denied=await read({range:'bytes=1-2'});
 assert.ok([401,403].includes(denied.status));assert.equal(denied.headers.get('content-range'),null);
});
