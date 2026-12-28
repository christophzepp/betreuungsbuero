import {redirect,type LoaderFunctionArgs,type ActionFunctionArgs} from 'react-router';
import {appContext,verifyWrite,publicFailure,readBody,type AppContext} from '@betreuungsbuero/http-context';
import {Fault} from '@betreuungsbuero/contracts';
import {financeInvalid} from '@betreuungsbuero/contracts/finance';
import {bankWindow} from '@betreuungsbuero/contracts/finance-bank';
import type {CenterKey} from '@betreuungsbuero/contracts/banking-center';
import {topics} from '@betreuungsbuero/application/banking-center';
import {esc} from '../finance-html.ts';
import {bankExport} from '../bank-export.ts';
import {dashboard,statuses,tabs,type Filter} from '../banking-html.ts';

function page(body:string,status=200){
 return new Response(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Banking-Zentrale · Betreuungsbüro</title>
 <meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/banking.css">
 <link rel="stylesheet" href="/finanz-stil.css?themeOnly=1"></head><body><main>${body}</main></body></html>`,{status,headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}});
}
function api(ctx:AppContext){
 if(!ctx.actor||!ctx.csrf)throw new Fault(401,'AUTH_REQUIRED','Bitte anmelden.');
 if(!ctx.banking)throw new Fault(403,'WRITE_FORBIDDEN','Für die Banking-Zentrale fehlen Finanz- oder Bankrechte.');
 return ctx.banking;
}
function failure(ctx:AppContext,error:unknown){
 const f=publicFailure(error,ctx);return page(`<h1>Banking-Zentrale</h1><p role="alert">${esc(f.body.message)}</p>
 <a href="/banking">Auswahl prüfen</a> · <a href="/start">Arbeitsplatz</a>`,f.status);
}
function filter(q:URLSearchParams):Filter{
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(new Date());
 const val=(k:string)=>q.get(k)??'';
 if([...q.keys()].some(k=>!['tab','topic','status','from','through','area','days','floor','page','term','saved'].includes(k)||q.getAll(k).length!==1))throw financeInvalid();
 const tab=(val('tab')||'overview') as Filter['tab'],topic=val('topic'),status=val('status'),area=val('area'),term=val('term').trim();
 const days=Number(val('days')||7),floor=(val('floor')||'0.00').replace(',','.'),p=Number(val('page')||1);
 if(!Object.hasOwn(tabs,tab)||topic&&!Object.hasOwn(topics,topic)||status&&!Object.hasOwn(statuses,status)||
  !['','cases','office'].includes(area)||term.length>80||!Number.isInteger(days)||days<1||days>365||
  !/^-?(0|[1-9]\d{0,10})(\.\d{1,2})?$/.test(floor)||!Number.isInteger(p)||p<1||p>100000)throw financeInvalid();
 return {tab,today,topic,status,area,term,days,floor,page:p,...bankWindow({from:val('from')||today.slice(0,4)+'-01-01',through:val('through')||today})};
}
export async function loader({request,context}:LoaderFunctionArgs){
 const ctx=appContext(context);
 try{
  const c=api(ctx),q=new URL(request.url).searchParams;
  if(q.has('export')){
   if([...q.keys()].sort().join(',')!=='cid,entry,export,from,office,through'||!['true','false'].includes(q.get('office')!))throw financeInvalid();
   const w=bankWindow({from:q.get('from'),through:q.get('through')});
   const key={cid:q.get('cid')!,entry:q.get('entry')!,office:q.get('office')==='true'};
   const result=await c.export(ctx.actor,key,w);
   return await bankExport(ctx,q.get('export')!,'Umsätze · '+result.title,{transactions:result.rows},
     key.office?'office':key.cid,result.revision,w);
  }
  const f=filter(q);
  const items=f.tab==='directory'?[]:await c.list(ctx.actor,{from:f.from,through:f.through},f.today);
  const directory=['connect','directory'].includes(f.tab)?c.directory(ctx.actor):[];
  return page(dashboard(items,directory,f,ctx.csrf,c.direct,c.office,q.get('saved')==='1',!!ctx.files&&ctx.allowCaseCopySearch===true));
 }catch(e){return failure(ctx,e);}
}
function parse(raw:string):CenterKey{
 try{
  const k=JSON.parse(raw);
  if(!k||Object.keys(k).sort().join(',')!=='cid,entry,iban,office,revision,seq'||typeof k.seq!=='string'||typeof k.iban!=='string')throw financeInvalid();
  return k;
 }catch{throw financeInvalid();}
}
export async function action({context,request}:ActionFunctionArgs){
 const ctx=appContext(context);
 try{
  const c=api(ctx),q=new URL(request.url).searchParams;filter(q);
  if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='application/x-www-form-urlencoded')throw financeInvalid();
  const f=new URLSearchParams(await readBody(request,100000));
  verifyWrite(request,ctx,f.get('csrf'));
  if([...f.keys()].some(k=>k!=='account'&&f.getAll(k).length!==1))throw financeInvalid();
  const keys=f.getAll('account').map(parse);
  f.delete('csrf');f.delete('account');
  if(f.get('op')==='group'&&f.size===2&&f.has('alias'))await c.group(ctx.actor,keys,f.get('alias')!);
  else if(keys.length===1)await c.change(ctx.actor,keys[0],Object.fromEntries(f));
  else throw financeInvalid();
  q.set('saved','1');return redirect('/banking?'+q);
 }catch(e){return failure(ctx,e);}
}
