import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {hibiscusHttp,hibiscusAmount} from '@betreuungsbuero/persistence/hibiscus-http';
import {hibiscusCall,hibiscusResponse,XmlDecimal} from '@betreuungsbuero/persistence/hibiscus-xml';
import {hibiscusReader} from '@betreuungsbuero/application/hibiscus-reader';
const text=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
const xml=(v:unknown):string=>'<value>'+(Array.isArray(v)?'<array><data>'+v.map(xml).join('')+'</data></array>':v&&typeof v==='object'?'<struct>'+Object.entries(v).map(([k,x])=>'<member><name>'+k+'</name>'+xml(x)+'</member>').join('')+'</struct>':'<string>'+text(String(v??''))+'</string>')+'</value>';
const response=(v:unknown)=>'<?xml version="1.0"?><methodResponse><params><param>'+xml(v)+'</param></params></methodResponse>';
test('AP16 Hibiscus XML preserves lexical money and rejects malformed, duplicate or expansive XML',()=>{
 const amount=hibiscusResponse('<methodResponse><params><param><value><double>90071992547409.91</double></value></param></params></methodResponse>');
 assert.equal(hibiscusAmount(amount,'decimal-comma'),'90071992547409.91');assert.equal(hibiscusAmount(new XmlDecimal('1.2e1'),'decimal-point'),'12.00');assert.throws(()=>hibiscusAmount(new XmlDecimal('1.001'),'decimal-point'));
 assert.equal(hibiscusAmount('1.234,56','decimal-comma'),'1234.56');assert.equal(hibiscusAmount('1,234.56','decimal-point'),'1234.56');assert.equal(hibiscusAmount('-0,00','decimal-comma'),'0.00');
 for(const n of [0.1,'1,234','not-money','NaN'])assert.throws(()=>hibiscusAmount(n,'decimal-comma'));
 const doc=response([{name:'A & <B>',id:'12345678901234567890'}]);assert.equal((hibiscusResponse(doc) as any[])[0].name,'A & <B>');
 for(const bad of ['<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]>'+doc,doc+doc,doc.replace('</struct>','<member><name>name</name>'+xml('overwrite')+'</member></struct>'),doc.replace('A &amp;','A &unknown;'),doc.replace('</param>',''),response({__proto__:'bad'}).replace('<struct>','<struct><member><name>__proto__</name>'+xml('bad')+'</member>')])assert.throws(()=>hibiscusResponse(bad));
 assert.match(hibiscusCall('hibiscus.xmlrpc.umsatz.list',[{konto_id:'7'}]),/<name>konto_id<\/name>/);
});
test('AP16 real HTTP Hibiscus adapter bounds one request, retains amounts, dates and purposes and never follows redirects',async t=>{
 let calls:string[]=[],mode='success';
 const server=http.createServer(async(req,res)=>{
  let body='';for await(const b of req)body+=b.toString();calls.push(body);
  assert.equal(req.headers.authorization,'Basic '+Buffer.from('admin:synthetic-test-password').toString('base64'));
  if(mode==='redirect'){res.writeHead(302,{location:'http://127.0.0.1:1/'}).end();return;}
  if(mode==='timeout')return;
  if(mode==='large'){res.end('x'.repeat(4096));return;}
  if(mode==='fault'){res.end('<methodResponse><fault>'+xml({faultCode:'403',faultString:'private upstream content'})+'</fault></methodResponse>');return;}
  res.setHeader('Content-Type','text/xml');res.end(response(body.includes('konto.find')?[{id:'7',iban:'DE89370400440532013000',waehrung:'EUR',saldo:'1.234,56',saldo_datum:'01.10.2026'}]:[{id:'123',konto_id:'7',betrag:'-0,10',datum:'01.10.2026',valuta:'30.09.2026',empfaenger_name:'Künstliche Person',zweck:'Zeile 1',zweck2:'Zeile 2'}]));
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise<void>(resolve=>{server.closeAllConnections();server.close(()=>resolve());}));
 const address=server.address() as {port:number};const config={url:`http://127.0.0.1:${address.port}`,username:'admin',password:'synthetic-test-password',amountFormat:'decimal-comma' as const,timeoutMs:1000,responseBytes:2048};
 const provider=hibiscusReader(hibiscusHttp(config,{allowLoopback:true}));const batch=await provider.readTransactions('hibiscus:7');assert.equal(batch.transactions[0].amount,'-0.10');assert.equal(batch.transactions[0].bookingDate,'2026-10-01');assert.equal(batch.transactions[0].purpose,'Zeile 1 Zeile 2');assert.equal(calls.length,2);
 const accounts=await provider.listAccounts!();assert.equal(accounts[0].balance,'1234.56');
 for(const m of ['redirect','large','fault','timeout']){mode=m;const before:number=calls.length;await assert.rejects(hibiscusReader(hibiscusHttp({...config,timeoutMs:100},{allowLoopback:true})).readTransactions('hibiscus:7'),(e:any)=>e.status===502&&!e.message.includes('private'));assert.equal(calls.length,before+1);}
 assert.throws(()=>hibiscusHttp({...config,url:'http://bank.example.invalid'}));assert.throws(()=>hibiscusHttp({...config,url:'https://user:secret@bank.example.invalid'}));
});
test('AP16 TLS verification and protected configuration fail closed without provider credentials in errors',async t=>{
 const {readFile,mkdtemp,writeFile,rm,chmod,symlink}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),https=await import('node:https');
 const fixture=JSON.parse(await readFile(new URL('./fixtures/ap16-synthetic-tls.json',import.meta.url),'utf8'));
 let calls=0;const server=https.createServer(fixture,(_req,res)=>{calls++;res.end(response([{id:'7',iban:'DE89370400440532013000',waehrung:'EUR',saldo:'1,00',saldo_datum:'01.10.2026'}]));});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise<void>(resolve=>{server.closeAllConnections();server.close(()=>resolve());}));
 const config={url:`https://127.0.0.1:${(server.address() as {port:number}).port}`,username:'synthetic',password:'never-real-test-password',amountFormat:'decimal-comma' as const};
 await assert.rejects(hibiscusHttp(config,{allowLoopback:true}).listAccounts!(),(e:any)=>e.status===502&&!e.message.includes(config.password));assert.equal(calls,0);
 assert.equal((await hibiscusHttp({...config,ca:fixture.cert},{allowLoopback:true}).listAccounts!()).length,1);assert.equal(calls,1);
 const dir=await mkdtemp(join(tmpdir(),'ap16-config-'));t.after(()=>rm(dir,{recursive:true,force:true}));const path=join(dir,'config.json');await writeFile(path,JSON.stringify(config),{mode:0o600});
 const {financeRuntime}=await import('../ops/finance-runtime.ts');
 const unusedPool={} as import('pg').Pool;assert.ok(await financeRuntime(unusedPool,path));
 await writeFile(path,JSON.stringify({...config,unknown:true}));await assert.rejects(financeRuntime(unusedPool,path),/FINANCE_CONFIG_INVALID/);
 if(process.platform!=='win32'){await chmod(path,0o644);await assert.rejects(financeRuntime(unusedPool,path),/FINANCE_CONFIG_PERMISSIONS/);await symlink(path,join(dir,'link.json'));await assert.rejects(financeRuntime(unusedPool,join(dir,'link.json')));}
 assert.equal(calls,1);
});
