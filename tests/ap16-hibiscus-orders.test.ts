import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {hibiscusReader} from '@betreuungsbuero/application/hibiscus-reader';
import {hibiscusHttp} from '@betreuungsbuero/persistence/hibiscus-http';
const encode=(v:unknown):string=>'<value>'+(Array.isArray(v)?'<array><data>'+v.map(encode).join('')+'</data></array>':v&&typeof v==='object'?'<struct>'+Object.entries(v).map(([k,x])=>`<member><name>${k}</name>${encode(x)}</member>`).join('')+'</struct>':'<string>'+String(v)+'</string>')+'</value>';
const response=(v:unknown)=>'<methodResponse><params><param>'+encode(v)+'</param></params></methodResponse>';
test('AP16 Hibiscus dated reads and opt-in payment adapter use documented fields and retain uncertain responses',async t=>{
 const iban='DE12500105170648489890',calls:string[]=[];let result:unknown='123',outside=false;
 const server=http.createServer(async(req,res)=>{let body='';for await(const b of req)body+=b;calls.push(body);res.end(response(body.includes('konto.find')?[{id:'7',iban,waehrung:'EUR',saldo:'0,00'}]:body.includes('umsatz.list')?[{id:'1',konto_id:'7',betrag:'0,01',datum:outside?'01.09.2026':'02.10.2026',valuta:'02.10.2026'}]:result));});await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise<void>(r=>{server.closeAllConnections();server.close(()=>r());}));
 const config={url:`http://127.0.0.1:${(server.address() as {port:number}).port}`,username:'test',password:'synthetic',amountFormat:'decimal-comma' as const};
 assert.equal(hibiscusReader(hibiscusHttp(config,{allowLoopback:true})).submitOrders,undefined);const provider=hibiscusReader(hibiscusHttp({...config,enablePayments:true},{allowLoopback:true}));
 await provider.readTransactions('hibiscus:7',{from:'2026-10-01',through:'2026-10-31'});assert.match(calls.at(-1)!,/<name>datum:min<\/name><value><string>2026-10-01/);outside=true;await assert.rejects(provider.readTransactions('hibiscus:7',{from:'2026-10-01',through:'2026-10-31'}));
 const payment={id:randomUUID(),date:'2026-10-02',name:'Test',iban:'DE89370400440532013000',bic:'COBADEFFXXX',amount:'0.01',purpose:'Test',debtorName:'Fall',debtorIban:iban,debtorBic:''};
 assert.deepEqual(await provider.submitOrders!('hibiscus:7',[payment]),{providerId:'123'});const body=calls.at(-1)!;for(const key of ['konto','name','buchungen','betrag','blz','kontonummer','verwendungszweck','endtoendid','pmtinfid'])assert.ok(body.includes('<name>'+key+'</name>'));assert.match(body,/<string>0,01<\/string>/);assert.doesNotMatch(body,/konto_id|empfaenger_konto/);
 result='Fehler: sensitive detail';const before=calls.length;await assert.rejects(provider.submitOrders!('hibiscus:7',[payment]),(e:any)=>e.status===502&&!e.message.includes('sensitive'));assert.equal(calls.length,before+2);
});
