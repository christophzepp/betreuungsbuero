'use strict';
// Nur die private Gegenstelle des isolierten Entwicklungslabors. Keine konfigurierbare
// Fremd-URL, keine Weiterleitungen, kein Proxy und kein Pfad zu einem Justizsystem.
const fs=require('node:fs');
const http=require('node:http');
const {Readable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {X509Certificate,randomBytes,createHmac,timingSafeEqual}=require('node:crypto');
const {hash,check}=require('./exchange');
const {zipChunks}=require('./bundle');
const {createTestDirectory}=require('./safe-directory');
const host=()=>process.env.EBO_LAB_HOST||'osci';
const enabled=()=>process.env.EBO_LAB==='isolated-test' && process.env.DEMO_PACKAGE_BUILD!=='1' &&
  ['osci','127.0.0.1'].includes(host()) && !!process.env.EBO_LAB_TOKEN_FILE && !!process.env.EBO_LAB_DIRECTORY;
function settings(){
  check(enabled(),'Der isolierte OSCI-Testdienst ist deaktiviert.',409);
  const token=fs.readFileSync(process.env.EBO_LAB_TOKEN_FILE,'utf8').trim();
  check(/^[A-Za-z0-9._~+/-]{32,256}={0,2}$/.test(token),'Ungültige Testkonfiguration.',503);
  return {token,hostname:host(),port:8091};
}
function directory() {
  check(enabled(),'Testverzeichnis deaktiviert.',409);
  const load=()=>JSON.parse(fs.readFileSync(process.env.EBO_LAB_DIRECTORY,'utf8'));
  const {senderId,intermediaries}=load();
  check(/^DE\.Test\./i.test(senderId),'Nur Testkennungen zulässig.',409);
  return createTestDirectory({senderId,intermediaries,read(request) {
    const list=load().records;
    check(list.every(v=>/^DE\.Test\./i.test(v.safeId)),'Nur Testkennungen zulässig.',409);
    return {request,complete:true,records:list.filter(v=>v.safeId===request.safeId)};
  }});
}
const busy=()=>Object.assign(new Error('Testdienst vorübergehend nicht verfügbar.'),{temporary:true});
const uncertain=()=>Object.assign(new Error('Keine eindeutige Antwort des Testdienstes.'),{uncertain:true});
function valid(ok) {
  if(!ok)throw new Error('Unvollständige oder abweichende Testantwort.');
}
function verify(entry,proof){
  valid(proof?.demo===true&&proof.sent===false&&proof.xjustizId===entry.messageId);
  valid(/^OSCI-DEMO-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(proof.messageId));
  for (const k of ['creation','reception']){
    valid(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(proof[k]));
    valid(new Date(proof[k]).toISOString()===proof[k].replace('Z','.000Z'));
  }
  valid(Date.parse(proof.creation)<=Date.parse(proof.reception));
  const keys=['originator','author','reader','addressee','manager','vhnSigner'];
  valid(keys.every(k=>/^[a-f0-9]{64}$/.test(proof.roles?.[k]))&&new Set(keys.map(k=>proof.roles[k])).size===keys.length);
  const claims=proof.files.map(f=>f.bytes+'/'+f.sha256).sort();
  const actual=entry.files.filter(f=>!f.receipt).map(f=>f.size+'/'+f.sha256).sort();
  valid(actual.length===claims.length&&actual.every((s,i)=>s===claims[i]));
  const evidence=proof.evidence;
  for (const key of ['store','pickup','manager']) {
    const v=evidence?.[key];
    valid(typeof v==='string'&&v.length>=128&&v.length<2*1024*1024&&Buffer.from(v,'base64').toString('base64')===v);
    if(key!=='manager')valid(hash(Buffer.from(v,'base64'))===evidence[key+'Sha256']);
  }
  const manager=new X509Certificate(Buffer.from(evidence.manager,'base64'));
  valid(manager.raw.equals(Buffer.from(evidence.manager,'base64'))&&hash(manager.raw)===proof.roles.manager&&evidence.store!==evidence.pickup);
  return proof;
}
function length(files){
  // Klassische Stored-Einträge mit zwei Dateinamen und ohne Extrafelder.
  return files.reduce((n,f)=>n+76+2*Buffer.byteLength(f.name)+f.size,22);
}
async function request(path,files,read) {
  const {token,hostname,port}=settings();
  const signal=AbortSignal.timeout(files?240000:3500);
  const nonce=randomBytes(32).toString('hex');
  const headers=files?{Authorization:'Bearer '+token,'X-Ebo-Nonce':nonce,'Content-Type':'application/zip','Content-Length':length(files)}:{};
  const stream=http.request({hostname,port,path,headers,method:files?'POST':'GET',agent:false,signal});
  let connected=false,localError;
  stream.once('socket',s=>s.once('connect',()=>{connected=true;}));
  const response=new Promise((resolve,reject)=>{
    stream.once('response',resolve);
    stream.once('error',reject);
  });
  function readChecked(file) {
    try {return read(file);}catch(e){localError=e;throw e;}
  }
  const send=files?pipeline(Readable.from(zipChunks(files,readChecked),{objectMode:false}),stream,{signal}):Promise.resolve(stream.end());
  let res;
  try {[res]=await Promise.all([response,send]);}
  catch(e) {
    stream.destroy();
    if(localError)throw localError;
    if(!connected&&['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ENETUNREACH'].includes(e.code))throw busy();
    throw uncertain();
  }
  if(res.statusCode!==200){
    res.destroy();
    if([429,503].includes(res.statusCode))throw busy();
    if(res.statusCode>=500)throw uncertain();
    throw new Error('Der Testdienst hat den Auftrag abgewiesen.');
  }
  const chunks=[];let total=0;
  try {
    for await(const part of res) {
      valid((total+=part.length)<=4*1024*1024);chunks.push(part);
    }
    const raw=Buffer.concat(chunks);
    if(files) {
      const signature=res.headers['x-ebo-mac'];
      valid(typeof signature==='string'&&/^[a-f0-9]{64}$/.test(signature));
      const expected=createHmac('sha256','Bearer '+token).update(nonce+'\n').update(raw).digest();
      valid(timingSafeEqual(expected,Buffer.from(signature,'hex')));
    }
    return JSON.parse(raw.toString('utf8'));
  }catch{throw uncertain();}
}
async function health() {
  if(!enabled())return 'off';
  try {
    const r=await request('/health');
    return r?.ok===true&&r.demo===true&&r.sent===false?'ready':'error';
  }catch{return 'error';}
}
async function run(entry,read){
  const files=entry.files.filter(f=>!f.receipt);
  const proof=await request('/roundtrip',files,read);
  try {return verify(entry,proof);}catch{throw uncertain();}
}
module.exports={enabled,health,directory,verify,run,length};
