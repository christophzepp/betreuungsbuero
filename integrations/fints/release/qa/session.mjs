// This proxy is only reachable on container loopback. The TLS fixture is trusted for this request only.
import assert from 'node:assert/strict';
import {createServer,request} from 'node:https';
import {request as upstream} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
let input='';for await(const chunk of process.stdin)input+=chunk;
const {tls,password,legacy,caseId,entry}=JSON.parse(input);
const {origin,port}=JSON.parse(await readFile('/qa/installation.json','utf8'));
const server=createServer({...tls,minVersion:'TLSv1.2'},(req,res)=>{
 const call=upstream({host:'127.0.0.1',port,path:req.url,headers:req.headers,method:req.method},r=>{
  res.writeHead(r.statusCode,r.headers);r.pipe(res);
 });
 call.once('error',()=>{res.writeHead(502);res.end();});req.pipe(call);
});
await new Promise((ok,fail)=>{server.once('error',fail);server.listen(Number(new URL(origin).port),'127.0.0.1',ok);});
const read=(path,headers={},body)=>new Promise((ok,fail)=>{
 const call=request(origin+path,{ca:tls.cert,method:body?'POST':'GET',headers,timeout:15000},res=>{
  assert.equal(res.socket.authorized,true);
  let text='';res.setEncoding('utf8');res.on('data',x=>text+=x);
  res.once('end',()=>ok({status:res.statusCode,text,headers:res.headers,
    cookie:(res.headers['set-cookie']??[]).filter(s=>!s.includes('Max-Age=0')).map(s=>s.split(';')[0]).join('; ')}));
 });
 call.once('error',fail);call.once('timeout',()=>call.destroy(Error('HTTPS timeout')));call.end(body);
});
try{
 const root=await read('/');assert.equal(root.status,200);
 const challenge=/name="challenge" value="([^"]+)"/.exec(root.text)?.[1];assert.ok(challenge);
 assert.equal((await read('/api/v2/offline-session')).status,401);
 const login=await read('/anmelden',{origin,cookie:root.cookie,'content-type':'application/x-www-form-urlencoded'},
  new URLSearchParams({username:'syntheticqa',password,challenge}).toString());
 assert.equal(login.status,303);assert.equal(login.headers.location,'/start');assert.ok(login.cookie.includes('__Host-bb_session='));
 const cookie=login.cookie;
 const pages=['/start','/buero-bank','/faelle/'+caseId+'/finanzen/accounts',
  '/faelle/'+caseId+'/finanzen/bank?entry='+encodeURIComponent(entry),
  '/faelle/'+caseId+'/onlinebanking?entry='+encodeURIComponent(entry)];
 if(!legacy)pages.push('/banking','/buero/transaction?bankarchiv=1');
 for(const path of pages){
  const page=await read(path,{cookie});assert.equal(page.status,200,'Expected HTTP 200 on '+path+' got '+page.status);
  if(path==='/buero-bank')assert.match(page.text,/Onlinebanking im Büro/);
  if(path==='/banking')assert.match(page.text,/Banking|Bankkonten|Bankzugänge|Bankingzentrale/i);
  if(path.includes('/finanzen/bank?'))assert.match(page.text,/synthetic booking/);
  if(path.includes('/onlinebanking?'))assert.match(page.text,/FinTS|Bankzugang/i);
  if(path==='/buero-bank'||path==='/banking')assert.match(page.headers['cache-control']??'',/no-store/);
 }
 const session=JSON.parse((await read('/api/v2/offline-session',{cookie})).text);
 if(!legacy){
  const office='Synthetic office bank';
  const create=await read('/buero-bank',{origin,cookie,'content-type':'application/x-www-form-urlencoded'},
    new URLSearchParams({action:'add',csrf:session.csrf,id:randomUUID(),holder:'QA office',institution:office,
      iban:'DE89370400440532013000',category:'geschaeftlich'}).toString());
  assert.equal(create.status,303,'Expected a new office account');
  const area=async scope=>{
   const page=await read('/banking?area='+scope,{cookie});assert.equal(page.status,200);return page.text;
  };
  const both=await area(''),cases=await area('cases'),desk=await area('office');
  assert.match(both,/Synthetic bank/);assert.ok(both.includes(office));
  assert.match(cases,/Synthetic bank/);assert.ok(!cases.includes(office));
  assert.doesNotMatch(desk,/Synthetic bank/);assert.ok(desk.includes(office));
  const history=await read('/banking?tab=review&area=cases&from=2004-01-01&through=2004-01-31',{cookie});
  assert.equal(history.status,200);assert.match(history.text,/1 Buchung/);
  const query=new URLSearchParams({cid:caseId,office:'false',entry,from:'2004-01-01',through:'2004-01-31',export:'csv'});
  const exportRows=()=>read('/banking?'+query,{cookie});
  const csv=await exportRows();assert.equal(csv.status,200);assert.match(csv.headers['content-type'],/^text\/csv/);
  assert.match(csv.text,/synthetic booking/);assert.match(csv.text,/2004-01-02/);
  query.set('from','2004-01-03');const empty=await exportRows();
  assert.equal(empty.status,200);assert.doesNotMatch(empty.text,/synthetic booking/);
  query.set('office','true');assert.ok([403,404,409,422].includes((await exportRows()).status));
  console.log('Office onboarding, case separation, historical period and CSV export passed');
 }
 const settings=JSON.parse((await read('/api/v2/identity/settings',{cookie})).text);
 const headers={cookie,origin,'content-type':'application/json','x-csrf-token':session.csrf,'if-match':'"'+settings.revision+'"','idempotency-key':randomUUID()};
 const body=JSON.stringify({scope:'office',kind:'timeZone',value:{timeZone:'Europe/Berlin'}});
 assert.equal((await read('/api/v2/identity/settings',{...headers,origin:'https://foreign.invalid'},body)).status,403);
 assert.equal((await read('/api/v2/identity/settings',headers,body)).status,200);
 assert.equal((await read('/api/v2/identity/settings',headers,body)).status,200);
 console.log('HTTPS session, permissions, CSRF, replay and '+pages.length+' authenticated pages passed');
}finally{server.closeAllConnections();server.close();}
