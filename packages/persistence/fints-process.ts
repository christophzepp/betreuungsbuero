import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile,stat} from 'node:fs/promises';
import {dirname,isAbsolute,join} from 'node:path';
import {tmpdir} from 'node:os';
import {isIP} from 'node:net';
import {lookup} from 'node:dns/promises';
import {Fault} from '@betreuungsbuero/contracts';
import type {BankDialog,BankReply,FintsTransport} from '@betreuungsbuero/application/fints-ports';
import {providerAddresses} from './provider-network.ts';

export type FintsConfig = {java:string;jar:string;productId:string;endpoints?:Record<string,string>};
const invalid=()=>new Error('FINTS_CONFIG_INVALID');
const unavailable=()=>new Fault(502,'BANK_CONNECTION_FAILED','Der FinTS-Dialog ist nicht verfügbar. Bitte den Bankstatus prüfen.');
function endpoint(value:string) {
  const u=new URL(value);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||!u.hostname.includes('.')||
    isIP(u.hostname)||!/^[a-z0-9.-]+$/.test(u.hostname)||u.hostname.endsWith('.')||u.hostname.endsWith('.local'))throw invalid();
  return u.href;
}
export function fintsConfig(raw:unknown):FintsConfig {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(k=>!['java','jar','productId','endpoints'].includes(k)))throw invalid();
  const c=raw as FintsConfig;
  if(typeof c.productId!=='string'||c.productId.toUpperCase()==='EIGENE_PRODUKTKENNUNG'||!/^[a-z0-9_-]{1,25}$/i.test(c.productId)||typeof c.java!=='string'||!isAbsolute(c.java)||
    typeof c.jar!=='string'||!isAbsolute(c.jar)||!c.jar.endsWith('.jar'))throw invalid();
  if(c.endpoints!==undefined){
    if(!c.endpoints||typeof c.endpoints!=='object'||Array.isArray(c.endpoints))throw invalid();
    for(const [blz,url] of Object.entries(c.endpoints)){
      if(!/^\d{8}$/.test(blz)||typeof url!=='string')throw invalid();
      if(url)endpoint(url); // A disabled directory entry is an explicit operator decision.
    }
  }
  return c;
}
export function bankDirectory(properties:string,overrides:FintsConfig['endpoints']={}) {
  const banks=new Map<string,string>();
  const labels=new Map<string,{name:string;city:string}>();
  const label=(s='')=>s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,200);
  for(const row of properties.replace(/^\uFEFF/,'').split(/\r?\n/)){
    if(!/^\d{8}=/.test(row))continue;
    const blz=row.slice(0,8),fields=row.slice(9).split('|'),url=fields[5]?.trim();
    labels.set(blz,{name:label(fields[0]),city:label(fields[1])});
    if(!url)continue;
    try{banks.set(blz,endpoint(url));}catch{/* Ignore obsolete non-HTTPS entries. */}
  }
  for(const [blz,url] of Object.entries(overrides)){
    if(!/^\d{8}$/.test(blz))throw invalid();
    if(url)banks.set(blz,endpoint(url));else banks.delete(blz);
  }
  const lookup=(blz:string)=>{
    const bank=banks.get(blz);
    if(!bank)throw new Fault(422,'BANK_CONFIG_INVALID','Für diese Bankleitzahl fehlt ein bestätigter FinTS-Zugang. Bitte das Bankverzeichnis prüfen.');
    return new URL(bank);
  };
  // The searchable view mirrors the same approved destinations, including local overrides.
  const rows=[...banks.keys()].sort().map(blz=>({blz,host:lookup(blz).hostname,...(labels.get(blz)??{name:'',city:''})}));
  return Object.assign(lookup,{directory:()=>rows.map(row=>({...row}))});
}

// A short-lived JVM per interactive dialogue. Login credentials pass only over a
// private pipe. Pin the approved DNS answer without disabling TLS host checks.
export async function fintsProcess(config:FintsConfig):Promise<FintsTransport>{
  const {java,jar,productId,endpoints}=fintsConfig(config);
  const catalog=join(dirname(jar),'blz.properties');
  for(const file of [java,jar,catalog]){
    const s=await stat(file);
    if(!s.isFile()||process.platform!=='win32'&&(s.mode&0o002)!==0||file===catalog&&s.size>4000000)throw invalid();
  }
  const bank=bankDirectory(await readFile(catalog,'utf8'),endpoints);
  return {
    directory:bank.directory,
    host:blz=>bank(blz).hostname,
    async open(request){
      const url=bank(request.blz),host=url.hostname;
      const addresses=await providerAddresses(host,443,lookup,{privateTargets:[]}).catch(()=>{throw unavailable();});
      const dir=await mkdtemp(join(tmpdir(),'bb-fints-')),hosts=join(dir,'hosts');
      try{
        await writeFile(hosts,addresses.map(a=>a.address+' '+host+'\n').join(''),{mode:0o600,flag:'wx'});
        const child=spawn(java,['-Xmx192m','-XX:-HeapDumpOnOutOfMemoryError','-XX:-CreateCoredumpOnCrash',
          '-Djava.awt.headless=true','-Djava.io.tmpdir='+dir,'-Djdk.net.hosts.file='+hosts,
          '-Duser.timezone=Europe/Berlin','-Dfile.encoding=UTF-8','-jar',jar],
          {cwd:dir,shell:false,windowsHide:true,env:{LANG:'C',...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})},stdio:['pipe','pipe','ignore']});
        child.once('close',()=>void rm(dir,{recursive:true,force:true}).catch(()=>{}));
        const dialog=pipeDialog(child,JSON.stringify({...request,productId,version:'0.8',url:url.href}),
          request.action==='sync'?180000:60000);
        return dialog;
      }catch{await rm(dir,{recursive:true,force:true}).catch(()=>{});throw unavailable();}
    }
  };
}

import type {ChildProcessByStdio} from 'node:child_process';
import type {Readable,Writable} from 'node:stream';
function pipeDialog(child:ChildProcessByStdio<Writable,Readable,null>,initial:string,timeout:number):BankDialog{
  let waiting:{resolve:(reply:BankReply)=>void;reject:(reason:Error)=>void}|undefined;
  let closed=false,timer:NodeJS.Timeout|undefined,bytes=0,chunks:Buffer[]=[];
  function close(){
    if(closed)return;
    closed=true;clearTimeout(timer);initial='';chunks=[];
    const pending=waiting;waiting=undefined;pending?.reject(unavailable());
    child.stdin.destroy();child.stdout.destroy();
    if(child.exitCode===null&&!child.killed)child.kill('SIGKILL');
  }
  child.on('error',close);child.on('close',close);child.stdin.on('error',close);child.stdout.on('error',close);
  child.stdout.on('data',(chunk:Buffer)=>{
    bytes+=chunk.length;
    if(!waiting||bytes>16*1024*1024)return close();
    chunks.push(chunk);
    const index=chunk.indexOf(10);
    if(index<0)return;
    if(index!==chunk.length-1)return close();
    try{
      const data:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(!data||typeof data!=='object'||!('type' in data)||!['result','error','challenge'].includes(String(data.type)))return close();
      clearTimeout(timer);bytes=0;chunks=[];
      const pending=waiting;waiting=undefined;pending.resolve(data as BankReply);
    }catch{close();}
  });
  return {close,receive(answer){
    if(closed||waiting||((answer===undefined)!==!!initial))return Promise.reject(unavailable());
    return new Promise<BankReply>((resolve,reject)=>{
      waiting={resolve,reject};timer=setTimeout(close,timeout);timer.unref();
      child.stdin.write((initial||JSON.stringify({answer}))+'\n');initial='';
    });
  }};
}
