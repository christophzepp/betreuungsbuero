import {providerAddresses} from './provider-network.ts';
import {hibiscusPaymentCall} from './hibiscus-payment.ts';
import {bankWindow} from '@betreuungsbuero/contracts/finance-bank';
import http from 'node:http';
import https from 'node:https';
import {Fault} from '@betreuungsbuero/contracts';
import {validDay} from '@betreuungsbuero/contracts/values';
import type {HibiscusReadTransport} from '@betreuungsbuero/application/hibiscus-reader';
import {hibiscusCall,hibiscusResponse,XmlDecimal} from './hibiscus-xml.ts';
export type HibiscusConfiguration = {
  url:string;username:string;password:string;amountFormat:'decimal-comma'|'decimal-point';
  enablePayments?:boolean;ca?:string;timeoutMs?:number;responseBytes?:number;serverResultLimit?:number;
};
const failure=()=>new Fault(502,'BANK_CONNECTION_FAILED','Der Bankanbieter konnte nicht sicher gelesen werden.');
function day(value:unknown){
  if(typeof value!=='string')throw failure();const v=value.trim(),m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(v),iso=m?`${m[3]}-${m[2]}-${m[1]}`:v;
  if(!validDay(iso))throw failure();return iso;
}
export function hibiscusAmount(value:unknown,format:HibiscusConfiguration['amountFormat']){
  if(value instanceof XmlDecimal){
    const m=/^([-+]?)([0-9]+)(?:\.([0-9]*))?(?:[eE]([-+]?[0-9]+))?$/.exec(value.lexical);if(!m||value.lexical.length>128)throw failure();
    const digits=(m[2]+(m[3]??'')).replace(/^0+/, '')||'0',scale=(m[3]?.length??0)-Number(m[4]??0);
    if(Math.abs(scale)>100||scale>2&&digits.slice(-(scale-2)).replaceAll('0',''))throw failure();
    const adjusted=scale>2?digits.slice(0,-(scale-2))||'0':digits+'0'.repeat(2-scale),cents=BigInt(adjusted);if(cents>99999999999999999n)throw failure();
    return `${m[1]==='-'&&cents?'-':''}${cents/100n}.${String(cents%100n).padStart(2,'0')}`;
  }
  if(typeof value!=='string'||value.length>128)throw failure();let v=value.trim();
  const valid=format==='decimal-comma'?/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/:/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
  if(!valid.test(v))throw failure();v=format==='decimal-comma'?v.replaceAll('.','').replace(',','.'):v.replaceAll(',','');
  const negative=v.startsWith('-');if(negative)v=v.slice(1);const [whole,fraction='']=v.split('.');const cents=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  if(cents>99999999999999999n)throw failure();return `${negative&&cents?'-':''}${cents/100n}.${String(cents%100n).padStart(2,'0')}`;
}
export function hibiscusHttp(config:HibiscusConfiguration,options:{allowLoopback?:boolean}={}):HibiscusReadTransport {
  config={...config};
  const invalid=()=>new Fault(422,'BANK_CONFIG_INVALID','Bankverbindung oder Betragsformat ist ungültig.');
  if(config.enablePayments!==undefined&&typeof config.enablePayments!=='boolean')throw invalid();
  if(typeof config.url!=='string'||typeof config.username!=='string'||typeof config.password!=='string'||config.ca!==undefined&&typeof config.ca!=='string')throw invalid();
  let url:URL;try{url=new URL(config.url);}catch{throw invalid();}
  const host=url.hostname.replace(/^\[|\]$/g,''),loopback=host==='127.0.0.1'||host==='::1';
  if(!['https:','http:'].includes(url.protocol)||url.protocol==='http:'&&!loopback||url.username||url.password||url.search||url.hash||!config.username||config.username.includes(':')||!config.password||!['decimal-comma','decimal-point'].includes(config.amountFormat))throw new Fault(422,'BANK_CONFIG_INVALID','Bankverbindung oder Betragsformat ist ungültig.');
  const timeout=config.timeoutMs??30000,limit=config.responseBytes??8*1024*1024,serverLimit=config.serverResultLimit??10000;
  if(!Number.isSafeInteger(timeout)||timeout<10||timeout>120000||!Number.isSafeInteger(limit)||limit<256||limit>8*1024*1024||!Number.isSafeInteger(serverLimit)||serverLimit<2||serverLimit>100000)throw failure();
  if(!/\/xmlrpc\/?$/.test(url.pathname))url.pathname=url.pathname.replace(/\/$/,'')+'/xmlrpc/';if(!url.pathname.endsWith('/'))url.pathname+='/';
  async function callRaw(body:string){
    const addresses=await providerAddresses(host,Number(url.port||(url.protocol==='https:'?443:80)),undefined,options.allowLoopback&&loopback?{privateTargets:[{host,port:Number(url.port||(url.protocol==='https:'?443:80)),addresses:[host]}]}:undefined).catch(()=>{throw failure();});
    const bytes=await new Promise<Buffer>((resolve,reject)=>{
      const req=(url.protocol==='https:'?https:http).request(url,{method:'POST',agent:false,rejectUnauthorized:true,lookup:(_host,options,callback)=>options.all?(callback as any)(null,addresses):callback(null,addresses[0].address,addresses[0].family),...(config.ca?{ca:config.ca}:{}),headers:{'Content-Type':'text/xml; charset=utf-8','Content-Length':Buffer.byteLength(body),Authorization:'Basic '+Buffer.from(config.username+':'+config.password).toString('base64')}},res=>{
        if(res.statusCode!==200||res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'||Number(res.headers['content-length']??0)>limit){res.destroy();reject(failure());return;}
        const chunks:Buffer[]=[];let size=0;res.on('data',(b:Buffer)=>{size+=b.length;if(size>limit){res.destroy();reject(failure());}else chunks.push(b);});
        res.on('error',()=>reject(failure()));res.on('aborted',()=>reject(failure()));res.on('end',()=>resolve(Buffer.concat(chunks)));
      });
      const timer=setTimeout(()=>req.destroy(failure()),timeout);timer.unref();req.once('close',()=>clearTimeout(timer));req.on('error',()=>reject(failure()));req.end(body);
    });
    let text:string;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw failure();}
    return hibiscusResponse(text);
  }
  async function call(method:Parameters<typeof hibiscusCall>[0],params:Record<string,string>[]=[]){
    const result=await callRaw(hibiscusCall(method,params));if(!Array.isArray(result)||result.length>=serverLimit||result.length>5000)throw new Fault(502,'BANK_RESPONSE_LIMIT','Der Bankanbieter-Auszug könnte abgeschnitten sein. Zeitraum oder Anbietereinstellung prüfen.');
    return result.map((v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw failure();return v as Record<string,unknown>;});
  }
  async function listAccounts(){return (await call('hibiscus.xmlrpc.konto.find')).map(r=>{
    if(typeof r.id!=='string'||!/^\d+$/.test(r.id)||typeof r.waehrung!=='string')throw failure();
    return {...r,iban:String(r.iban??''),saldo:r.saldo===null||r.saldo===''?null:hibiscusAmount(r.saldo,config.amountFormat),saldo_datum:r.saldo_datum?day(r.saldo_datum):'',id:r.id,waehrung:r.waehrung};
  });}
  return {listAccounts,...(config.enablePayments?{submitOrders:async (providerAccountKey:string,payments:import('@betreuungsbuero/contracts/finance-payment').PaymentDraft[])=>{
    if(!/^hibiscus:[1-9][0-9]*$/.test(providerAccountKey))throw failure();const id=providerAccountKey.slice(9),accounts=(await listAccounts()).filter(a=>a.id===id);
    if(accounts.length!==1||accounts[0].waehrung!=='EUR'||payments.some(p=>p.debtorIban!==String(accounts[0].iban??'').replace(/\s/g,'').toUpperCase()))throw failure();
    const result=await callRaw(hibiscusPaymentCall(id,payments,config.amountFormat));if(typeof result!=='string'||! /^[1-9][0-9]*$/.test(result))throw failure();return {providerId:result};
  }}:{}),async listTransactions(accountId,window){
    if(!/^[1-9][0-9]*$/.test(accountId))throw failure();const accounts=await listAccounts(),matches=accounts.filter(a=>a.id===accountId);if(matches.length!==1||matches[0].waehrung!=='EUR')throw failure();
    if(window)bankWindow(window);
    const rows=(await call('hibiscus.xmlrpc.umsatz.list',[{konto_id:accountId,...(window?{'datum:min':window.from,'datum:max':window.through}:{})}])).map(r=>({...r,betrag:hibiscusAmount(r.betrag,config.amountFormat),datum:day(r.datum),valuta:day(r.valuta),waehrung:matches[0].waehrung}));
    if(window&&rows.some(r=>r.datum<window.from||r.datum>window.through))throw failure();return rows;
  }};
}
