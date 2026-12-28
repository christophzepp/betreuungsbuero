import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as secureRequest,type RequestOptions} from 'node:https';
import {request as plainRequest} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {TLSSocket} from 'node:tls';
import {randomUUID} from 'node:crypto';
import {identityFixture,identityPassword} from './helpers/identity-fixture.ts';
import {startInstalledServer} from '../ops/server-runtime.ts';
// Test-only loopback TLS terminator. The public fixture certificate is explicitly trusted by this test only.
async function tlsFixture(t:import('node:test').TestContext){
 let app:Awaited<ReturnType<typeof startInstalledServer>>|undefined,closeProxy:(()=>Promise<void>)|undefined;t.after(async()=>{await closeProxy?.();await app?.close();});
 const f=await identityFixture(t),tls=JSON.parse(await readFile(new URL('./fixtures/ap16-synthetic-tls.json',import.meta.url),'utf8')); 
 const proxy=createServer({key:tls.key,cert:tls.cert,minVersion:'TLSv1.2'},(req,res)=>{if(!app){res.writeHead(503).end();return;}const upstream=plainRequest(app.listenOrigin+req.url,{method:req.method,headers:req.headers},reply=>{res.writeHead(reply.statusCode!,reply.headers);reply.pipe(res);});upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end();});req.on('aborted',()=>upstream.destroy());res.on('close',()=>upstream.destroy());req.pipe(upstream);});
 await new Promise<void>((resolve,reject)=>{proxy.once('error',reject);proxy.listen(0,'127.0.0.1',resolve);});const address=proxy.address();assert.ok(address&&typeof address==='object');const origin='https://127.0.0.1:'+address.port;
 closeProxy=async()=>{proxy.closeAllConnections();await new Promise<void>(resolve=>proxy.close(()=>resolve()));};
 const directory=f.db.artifactDirectory;await mkdir(directory);const masterKeyFile=join(directory,'master.key');await writeFile(masterKeyFile,f.master.toString('hex'),{mode:0o600});for(const sub of ['documents','artifacts'])await mkdir(join(directory,sub));
 app=await startInstalledServer({installationId:f.installation.installation_id,environment:'production',origin,port:0,masterKeyFile,documents:join(directory,'documents'),artifacts:join(directory,'artifacts'),database:f.db.options,providers:{communication:[],bank:'',calendar:''},tests:[]});
 const read=(path:string,options:RequestOptions&{body?:string}={})=>new Promise<{response:Response;protocol:string;authorized:boolean}>((resolve,reject)=>{const req=secureRequest(origin+path,{ca:tls.cert,...options},res=>{const socket=res.socket as TLSSocket,protocol=socket.getProtocol()??'',authorized=socket.authorized;const chunks:Buffer[]=[];res.on('data',chunk=>chunks.push(chunk));res.on('error',reject);res.on('end',()=>{const headers=new Headers();for(let i=0;i<res.rawHeaders.length;i+=2)headers.append(res.rawHeaders[i],res.rawHeaders[i+1]);resolve({response:new Response(Buffer.concat(chunks),{status:res.statusCode,headers}),protocol,authorized});});});req.on('error',reject);req.end(options.body);});
 return {...f,app,origin,read};
}
const cookies=(r:Response)=>r.headers.getSetCookie().filter(v=>!/(?:^|;\s*)Max-Age=0(?:;|$)/i.test(v)).map(v=>v.split(';')[0]).join('; ');
test('AP22 installed application validates real TLS, exact hosts, secure login, CSRF, session rotation and revocation through a terminating proxy',async t=>{
 const {read,origin,app}=await tlsFixture(t);await assert.rejects(read('/',{ca:undefined}),/certificate|self.signed/i);await assert.rejects(read('/',{servername:'wrong-office.invalid'}),/altnames|Hostname|IP does not match/i);
 const first=await read('/');assert.equal(first.authorized,true);assert.ok(['TLSv1.2','TLSv1.3'].includes(first.protocol));const page=first.response;assert.equal(page.status,200);const html=await page.text(),challenge=/name="challenge" value="([^"]+)"/.exec(html)![1];
 for(const header of page.headers.getSetCookie()){assert.match(header,/^__Host-bb_login=/);assert.match(header,/; Secure/);assert.match(header,/; HttpOnly/);assert.match(header,/; Path=\//);assert.match(header,/; SameSite=Strict/);assert.doesNotMatch(header,/Domain=/i);}
 assert.equal((await read('/',{servername:'',headers:{host:'foreign.invalid','x-forwarded-host':new URL(origin).host,'x-forwarded-proto':'https'}})).response.status,400);
 // A forwarded header must not turn an otherwise anonymous request into an authenticated one.
 assert.equal((await read('/api/v2/offline-session',{headers:{forwarded:'for=127.0.0.1;proto=https;host=foreign.invalid','x-forwarded-user':'100','x-forwarded-for':'203.0.113.5'}})).response.status,401);
 const form=new URLSearchParams({challenge,username:'admin22',password:identityPassword}).toString(),login=(site:string,extra:Record<string,string>={})=>read('/anmelden',{method:'POST',headers:{origin:site,cookie:cookies(page),'content-type':'application/x-www-form-urlencoded',...extra},body:form});
 assert.equal((await login('https://foreign.invalid')).response.status,403);const good=(await login(origin)).response;assert.equal(good.status,303);assert.equal(good.headers.get('location'),'/start');const cookie=cookies(good);assert.ok(cookie.includes('__Host-bb_session='));assert.ok(!cookie.includes('Domain='));const session=await(await read('/api/v2/offline-session',{headers:{cookie}})).response.json();assert.equal(session.actor,'100');assert.equal(session.offlinePolicy.allowed,false);
 const office=(await read('/buero-bank',{headers:{cookie}})).response;
 assert.equal(office.status,200);assert.match(await office.text(),/Onlinebanking im Büro/);assert.match(office.headers.get('cache-control')??'',/no-store/);
 const state=await(await read('/api/v2/identity/settings',{headers:{cookie}})).response.json(),command={scope:'office',kind:'timeZone',value:{timeZone:'Europe/Berlin'}},headers={cookie,origin,'content-type':'application/json','x-csrf-token':session.csrf,'if-match':'"'+state.revision+'"','idempotency-key':randomUUID()};
 assert.equal((await read('/api/v2/identity/settings',{method:'POST',headers:{...headers,origin:'https://foreign.invalid'},body:JSON.stringify(command)})).response.status,403);const committed=(await read('/api/v2/identity/settings',{method:'POST',headers,body:JSON.stringify(command)})).response;assert.equal(committed.status,200,await committed.clone().text());
 const repeat=(await read('/api/v2/identity/settings',{method:'POST',headers,body:JSON.stringify(command)})).response;assert.equal(repeat.status,200);assert.deepEqual(await repeat.json(),await committed.json());
 const nextPage=(await read('/anmelden')).response,nextHtml=await nextPage.text(),nextChallenge=/name="challenge" value="([^"]+)"/.exec(nextHtml)![1];const rotated=(await read('/anmelden',{method:'POST',headers:{origin,cookie:cookie+'; '+cookies(nextPage),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({challenge:nextChallenge,username:'admin22',password:identityPassword}).toString()})).response;assert.equal(rotated.status,303);assert.notEqual(cookies(rotated),cookie);assert.equal((await read('/api/v2/offline-session',{headers:{cookie}})).response.status,401);
 const freshCookie=cookies(rotated),fresh=await(await read('/api/v2/offline-session',{headers:{cookie:freshCookie}})).response.json();const out=(await read('/abmelden',{method:'POST',headers:{origin,cookie:freshCookie,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf:fresh.csrf}).toString()})).response;assert.equal(out.status,303);assert.equal((await read('/api/v2/offline-session',{headers:{cookie:freshCookie}})).response.status,401);
 assert.equal(new URL(app.listenOrigin).hostname,'127.0.0.1');assert.equal((await fetch(app.listenOrigin+'/anmelden')).status,400);
});
